param([switch]$SkipInstaller, [string]$Version, [string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content -Raw -Encoding UTF8 (Join-Path $root 'package.json') | ConvertFrom-Json
if ($Version -and $Version -ne $pkg.version) { throw 'Version must match package.json; update the manifest and lockfile before packaging.' }
$version = $pkg.version
if ($version -notmatch '^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$') { throw 'Invalid release version.' }
$buildInfo = & node (Join-Path $root 'scripts/release-info.mjs')
if ($LASTEXITCODE -ne 0) { throw 'release source/manifest version validation failed' }
$release = if ($OutputDirectory) { [IO.Path]::GetFullPath($OutputDirectory) } else { Join-Path $root 'release' }
$stageRoot = Join-Path $env:TEMP ('cta-stage-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$stage = Join-Path $stageRoot 'connect-to-aside'
New-Item -ItemType Directory -Force -Path $release | Out-Null
$stageOutput = Join-Path $stageRoot 'artifacts'
New-Item -ItemType Directory -Force -Path $stageOutput | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'app'), (Join-Path $stage 'runtime'), (Join-Path $stage 'docs'), (Join-Path $stage 'licenses'), (Join-Path $stage 'source') | Out-Null

try {
  Push-Location $root
  try {
    & npx tsc -p tsconfig.json
    if ($LASTEXITCODE -ne 0) { throw 'tsc failed' }
  } finally { Pop-Location }

  Copy-Item -Recurse (Join-Path $root 'dist') (Join-Path $stage 'app\dist')
  Copy-Item (Join-Path $root 'package.json'), (Join-Path $root 'package-lock.json') (Join-Path $stage 'app')
  Push-Location (Join-Path $stage 'app')
  try {
    & npm ci --omit=dev --ignore-scripts --no-audit --no-fund | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  } finally { Pop-Location }

  $node = (Get-Command node).Source
  if ((Get-AuthenticodeSignature $node).Status -ne 'Valid') { throw "node.exe signature is not valid: $node" }
  Copy-Item $node (Join-Path $stage 'runtime\node.exe')
  $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  if (-not (Test-Path $csc)) { throw "Windows .NET Framework C# compiler not found: $csc" }
  Copy-Item (Join-Path $root 'packaging\ConnectToAsideApp.cs') (Join-Path $stage 'source')
  Copy-Item (Join-Path $root 'packaging\StartupSettings.cs') (Join-Path $stage 'source')
  Copy-Item (Join-Path $root 'packaging\AutoUpdate.cs') (Join-Path $stage 'source')
  $icon = Join-Path $root 'packaging\assets\connect-to-aside.ico'
  Copy-Item (Join-Path $root 'packaging\assets\*') (Join-Path $stage 'source')
  & $csc /nologo /target:winexe /platform:x64 /codepage:65001 "/win32icon:$icon" "/resource:$icon,ConnectToAside.ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Management.dll /reference:System.Web.Extensions.dll "/out:$(Join-Path $stage 'ConnectToAside.exe')" (Join-Path $stage 'source\ConnectToAsideApp.cs') (Join-Path $stage 'source\StartupSettings.cs') (Join-Path $stage 'source\AutoUpdate.cs')
  if ($LASTEXITCODE -ne 0) { throw 'ConnectToAside.exe build failed' }
  Get-ChildItem (Join-Path $root 'packaging\*.cmd') | Where-Object { $_.Name -ne 'Apply-LocalUiUpdate.cmd' } | Copy-Item -Destination $stage
  Copy-Item (Join-Path $root 'docs\*.md') (Join-Path $stage 'docs')
  foreach ($f in 'README.md','SECURITY.md','PRIVACY.md','THIRD_PARTY_NOTICES.md','CHANGELOG.md') { Copy-Item (Join-Path $root $f) $stage }
  Copy-Item (Join-Path $root 'packaging\licenses\*') (Join-Path $stage 'licenses')
  Copy-Item -Recurse (Join-Path $root 'relay') (Join-Path $stage 'relay')
  Copy-Item -Recurse (Join-Path $root 'packaging\secure-tunnel') (Join-Path $stage 'secure-tunnel')

  $tab = [string][char]9
  $deps = Get-ChildItem (Join-Path $stage 'app\node_modules') -Recurse -Filter package.json -Depth 3 |
    ForEach-Object { try { Get-Content -Raw $_.FullName | ConvertFrom-Json } catch { $null } } |
    Where-Object { $_.name -and $_.version } |
    ForEach-Object { $_.name + '@' + $_.version + $tab + $_.license } | Sort-Object -Unique
  [IO.File]::WriteAllLines((Join-Path $stage 'licenses\npm-dependencies.tsv'), [string[]]$deps, [Text.UTF8Encoding]::new($false))

  $zip = Join-Path $stageOutput "connect-to-aside-$version-windows-x64.zip"
  Compress-Archive -Path $stage -DestinationPath $zip -CompressionLevel Optimal
  $outputs = @($zip)

  if (-not $SkipInstaller) {
    $iscc = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'
    if (-not (Test-Path $iscc)) { throw "Inno Setup not found at $iscc" }
    $previousVersion, $previousStage, $previousOutput = $env:CTA_VERSION, $env:CTA_STAGE, $env:CTA_OUT
    try {
      $env:CTA_VERSION = $version; $env:CTA_STAGE = $stage; $env:CTA_OUT = $stageOutput
      & $iscc /Q (Join-Path $root 'packaging\connect-to-aside.iss')
      if ($LASTEXITCODE -ne 0) { throw 'ISCC failed' }
    } finally {
      $env:CTA_VERSION = $previousVersion; $env:CTA_STAGE = $previousStage; $env:CTA_OUT = $previousOutput
    }
    $outputs += Join-Path $stageOutput "connect-to-aside-setup-$version.exe"
  }
  [IO.File]::WriteAllText((Join-Path $stageOutput 'BUILD.json'), ($buildInfo -join ''), [Text.UTF8Encoding]::new($false))
  $outputs += Join-Path $stageOutput 'BUILD.json'
  $sourceArchive = Join-Path $stageOutput "connect-to-aside-$version-source.tar.gz"
  $tarExe = Join-Path $env:WINDIR 'System32\tar.exe'
  & $tarExe -czf $sourceArchive -C $root src tests scripts packaging docs relay AGENTS.md DESIGN.md README.md SECURITY.md PRIVACY.md THIRD_PARTY_NOTICES.md CHANGELOG.md package.json package-lock.json tsconfig.json vitest.config.ts .gitignore
  if ($LASTEXITCODE -ne 0) { throw 'source archive failed' }
  $outputs += $sourceArchive
  $sums = $outputs | ForEach-Object { "{0}  {1}" -f (Get-FileHash -Algorithm SHA256 $_).Hash.ToLower(), (Split-Path -Leaf $_) }
  [IO.File]::WriteAllLines((Join-Path $stageOutput 'SHA256SUMS.txt'), [string[]]$sums, [Text.UTF8Encoding]::new($false))
  Copy-Item -LiteralPath ($outputs + (Join-Path $stageOutput 'SHA256SUMS.txt')) -Destination $release -Force
  # Installed apps only auto-update to releases whose SHA256SUMS.txt carries the release signature.
  $signingKey = Join-Path $env:USERPROFILE '.connect-to-aside-release\release-signing-key.dpapi'
  if (Test-Path -LiteralPath $signingKey) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'release-key.ps1') -Mode sign -File (Join-Path $release 'SHA256SUMS.txt')
    if ($LASTEXITCODE -ne 0) { throw 'release signing failed' }
  } else {
    Write-Warning 'Release signing key not found: SHA256SUMS.txt is unsigned, so installed apps will not auto-update to this build.'
  }
  $sums
} finally {
  $resolvedStage = [IO.Path]::GetFullPath($stageRoot)
  $temporaryRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if ($resolvedStage.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolvedStage -Recurse -Force -ErrorAction SilentlyContinue
  }
}
