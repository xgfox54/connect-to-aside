# Secure MCP Tunnel setup. Interactive from the Start menu; the installer calls it with -TunnelId and
# -ApiKeyFromEnv, passing the key only through the CTA_SETUP_API_KEY environment variable (never argv).
param([string]$TunnelId, [switch]$DownloadOnly, [switch]$ApiKeyFromEnv, [string]$DataDir)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$failureStage = '준비'
# show a plain one-line reason instead of a PowerShell error record (the installer displays this output)
trap {
  Write-Host ''
  Write-Host ('설정 실패 단계: ' + $failureStage + '. 기존 설정의 보존 여부를 확인한 뒤 다시 시도하세요.')
  exit 1
}
$apiKeyFromInstaller = $null
if ($ApiKeyFromEnv) {
  $apiKeyFromInstaller = $env:CTA_SETUP_API_KEY
  Remove-Item Env:CTA_SETUP_API_KEY -ErrorAction SilentlyContinue
  if (-not $apiKeyFromInstaller) { throw 'API 키가 전달되지 않았습니다. 설치 프로그램 또는 시작 메뉴의 "Connect to Aside Secure Tunnel 설정"으로 다시 시도하세요.' }
}
$builtInModules = Join-Path $PSHOME 'Modules'
$env:PSModulePath = "$builtInModules;$env:PSModulePath"
Import-Module (Join-Path $builtInModules 'Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
$installDir = Split-Path -Parent $PSScriptRoot
$data = if ($DataDir) { $DataDir } else { Join-Path $env:USERPROFILE '.connect-to-aside' }
$bin = Join-Path $data 'bin'
$exe = Join-Path $bin 'tunnel-client.exe'
New-Item -ItemType Directory -Force -Path $bin | Out-Null

Write-Host ''
Write-Host 'Connect to Aside - Secure MCP Tunnel 설정'
Write-Host ''
Write-Host '1/4 OpenAI 공식 tunnel-client 최신 릴리스를 내려받아 SHA-256을 확인합니다.'
$failureStage = '클라이언트 다운로드'
$headers = @{ 'User-Agent' = 'connect-to-aside' }
$rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/openai/tunnel-client/releases/latest' -Headers $headers
$tag = $rel.tag_name
$zipName = "tunnel-client-$tag-windows-amd64.zip"
$zipAsset = $rel.assets | Where-Object { $_.name -eq $zipName }
$sumAsset = $rel.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' }
if (-not $zipAsset -or -not $sumAsset) { throw "release $tag does not contain $zipName and SHA256SUMS.txt" }
$tmp = Join-Path $env:TEMP ('cta-tc-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
  $zip = Join-Path $tmp $zipName
  $sumFile = Join-Path $tmp 'SHA256SUMS.txt'
  Invoke-WebRequest -UseBasicParsing -Uri $zipAsset.browser_download_url -OutFile $zip -Headers $headers
  Invoke-WebRequest -UseBasicParsing -Uri $sumAsset.browser_download_url -OutFile $sumFile -Headers $headers
  $line = Get-Content $sumFile | Where-Object { $_ -match ([regex]::Escape($zipName) + '\s*$') } | Select-Object -First 1
  $expected = if ($line) { ($line -split '\s+')[0].ToLower() } else { '' }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::OpenRead($zip)
  try {
    $actual = [System.BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
  } finally {
    $stream.Dispose()
    $sha.Dispose()
  }
  if (-not $expected -or $actual -ne $expected) { throw "SHA-256 mismatch for $zipName" }
  Expand-Archive -Path $zip -DestinationPath (Join-Path $tmp 'x') -Force
  Copy-Item (Join-Path $tmp 'x\tunnel-client.exe') $exe -Force
  Copy-Item (Join-Path $tmp 'x\LICENSE') (Join-Path $bin 'tunnel-client-LICENSE.txt') -Force
  Set-Content -Path (Join-Path $bin 'tunnel-client-version.txt') -Value "$tag sha256=$actual" -Encoding ASCII
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host "    tunnel-client $tag 설치 완료 (SHA-256 일치)"
if ($DownloadOnly) { return }

Write-Host ''
Write-Host '2/4 https://platform.openai.com/settings/organization/tunnels 에서 만든 터널의 ID(tunnel_ + 32자)를 확인합니다.'
$failureStage = '터널 ID 확인'
$TunnelId = "$TunnelId".Trim().ToLowerInvariant()
while ($TunnelId -notmatch '^tunnel_[0-9a-f]{32}$') {
  if ($ApiKeyFromEnv) { throw "Tunnel ID 형식이 맞지 않습니다: tunnel_ 뒤에 영문 소문자·숫자 32자가 와야 합니다." }
  $TunnelId = (Read-Host '    tunnel_id').Trim().ToLowerInvariant()
}
Write-Host "    $TunnelId"

Write-Host ''
Write-Host '3/4 실행용 API 키(Tunnels: Read + Use)를 이 PC의 현재 Windows 계정으로만 풀 수 있게 암호화(DPAPI)해 저장합니다.'
$failureStage = '실행용 키 확인'
if ($ApiKeyFromEnv) {
  $plain = $apiKeyFromInstaller.Trim()
  $apiKeyFromInstaller = $null
  $secure = ConvertTo-SecureString -String $plain -AsPlainText -Force
  $plain = $null
} else {
  Write-Host '    키를 붙여 넣으세요. 화면에 표시되지 않습니다.'
  $secure = Read-Host '    Runtime API key' -AsSecureString
}
if ($secure.Length -lt 20) { throw '키가 너무 짧습니다. 다시 실행해 주세요.' }
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  if ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).StartsWith('sk-admin-')) { throw '관리자 키는 실행용 키로 사용할 수 없습니다.' }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
$keyFile = Join-Path $data 'tunnel-api-key.dpapi'

Write-Host ''
Write-Host '4/4 tunnel-client 프로필을 만들고 점검합니다.'
$node = (Join-Path $installDir 'runtime\node.exe').Replace('\', '/')
$cli = (Join-Path $installDir 'app\dist\cli.js').Replace('\', '/')
$command = ('"' + $node + '" "' + $cli + '" stdio') | ConvertTo-Json
$profile = Join-Path $data 'tunnel-profile.yaml'
$lines = @(
  'config_version: 1',
  'control_plane:',
  '  base_url: "https://api.openai.com"',
  ('  tunnel_id: "' + $TunnelId + '"'),
  '  api_key: "env:CONTROL_PLANE_API_KEY"',
  'health:',
  '  listen_addr: "127.0.0.1:47920"',
  'admin_ui:',
  '  open_browser: false',
  'log:',
  '  level: info',
  '  format: struct-text',
  'mcp:',
  '  commands:',
  '    - channel: main',
  ('      command: ' + $command)
)
$stage = Join-Path $data ('.tunnel-setup-' + [guid]::NewGuid().ToString('N'))
$stagedKey = Join-Path $stage 'tunnel-api-key.dpapi'
$stagedProfile = Join-Path $stage 'tunnel-profile.yaml'
function Invoke-TunnelCheck([string[]]$Arguments) {
  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = $null
    & $exe @Arguments *> $null
    if ($null -eq $global:LASTEXITCODE) { return -1 }
    return $global:LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}
New-Item -ItemType Directory -Path $stage | Out-Null
try {
  $failureStage = '새 설정 준비'
  ConvertFrom-SecureString -SecureString $secure | Set-Content -LiteralPath $stagedKey -Encoding ASCII
  & icacls $stagedKey /inheritance:r /grant:r "$($env:USERNAME):(R,W)" *> $null
  if ($LASTEXITCODE -ne 0) { throw '암호화된 키 파일의 접근 권한을 설정하지 못했습니다.' }
  [IO.File]::WriteAllLines($stagedProfile, $lines)
  $priorControlKey = [Environment]::GetEnvironmentVariable('CONTROL_PLANE_API_KEY', 'Process')
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $env:CONTROL_PLANE_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    $failureStage = '클라이언트 점검'
    $doctorExit = Invoke-TunnelCheck @('doctor', '--profile-file', $stagedProfile)
    if ($doctorExit -ne 0) { $failureStage = '클라이언트 점검 (종료 코드 ' + $doctorExit + ')'; throw '클라이언트 점검에 실패했습니다.' }
    $failureStage = '터널 접근 확인'
    $accessExit = Invoke-TunnelCheck @('admin', 'tunnels', 'get', $TunnelId)
    if ($accessExit -ne 0) { $failureStage = '터널 접근 확인 (종료 코드 ' + $accessExit + ')'; throw '터널 접근 확인에 실패했습니다.' }
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    if ($null -eq $priorControlKey) { Remove-Item Env:CONTROL_PLANE_API_KEY -ErrorAction SilentlyContinue }
    else { $env:CONTROL_PLANE_API_KEY = $priorControlKey }
    $priorControlKey = $null
  }
  $failureStage = '설정 파일 저장'
  $hadKey = [IO.File]::Exists($keyFile)
  $hadProfile = [IO.File]::Exists($profile)
  $previousKey = if ($hadKey) { [IO.File]::ReadAllBytes($keyFile) } else { $null }
  $previousProfile = if ($hadProfile) { [IO.File]::ReadAllBytes($profile) } else { $null }
  try {
    Move-Item -LiteralPath $stagedKey -Destination $keyFile -Force
    Move-Item -LiteralPath $stagedProfile -Destination $profile -Force
  } catch {
    $rollbackFailed = $false
    try {
      if ($hadKey) { [IO.File]::WriteAllBytes($keyFile, $previousKey) }
      elseif ([IO.File]::Exists($keyFile)) { Remove-Item -LiteralPath $keyFile -Force }
    } catch { $rollbackFailed = $true }
    try {
      if ($hadProfile) { [IO.File]::WriteAllBytes($profile, $previousProfile) }
      elseif ([IO.File]::Exists($profile)) { Remove-Item -LiteralPath $profile -Force }
    } catch { $rollbackFailed = $true }
    if ($rollbackFailed) { $failureStage = '기존 설정 복원'; throw '기존 설정을 모두 복원하지 못했습니다.' }
    throw '설정을 저장하지 못해 기존 파일 상태를 복원했습니다.'
  }
} finally {
  Remove-Item -LiteralPath $stagedKey, $stagedProfile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $stage -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host '설정이 끝났습니다. 시작 메뉴의 "Connect to Aside 시작 (Secure Tunnel)"로 실행하세요.'
