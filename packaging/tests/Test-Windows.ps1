$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$testRoot = Join-Path $env:TEMP ('cta-windows-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
try {
  $appSource = Join-Path $root 'packaging\ConnectToAsideApp.cs'
  $helperSources = @((Join-Path $root 'packaging\StartupSettings.cs'), (Join-Path $root 'packaging\AutoUpdate.cs'))
  $icon = Join-Path $root 'packaging\assets\connect-to-aside.ico'
  & $csc /nologo /target:winexe /platform:x64 /codepage:65001 "/win32icon:$icon" "/resource:$icon,ConnectToAside.ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Management.dll /reference:System.Web.Extensions.dll "/out:$testRoot\ConnectToAside.exe" $appSource $helperSources
  if ($LASTEXITCODE -ne 0) { throw 'Tray application compilation failed.' }
  & $csc /nologo /target:exe /platform:x64 /codepage:65001 /main:TrayStatusTests /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Management.dll /reference:System.Web.Extensions.dll "/out:$testRoot\TrayStatusTests.exe" $appSource $helperSources (Join-Path $PSScriptRoot 'TrayStatusTests.cs')
  if ($LASTEXITCODE -ne 0) { throw 'Tray test compilation failed.' }
  $result = Start-Process "$testRoot\TrayStatusTests.exe" -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput "$testRoot\stdout.txt" -RedirectStandardError "$testRoot\stderr.txt"
  Get-Content "$testRoot\stdout.txt"
  if ($result.ExitCode -ne 0) { throw "Tray status harness failed with code $($result.ExitCode)." }
  & (Join-Path $PSScriptRoot 'ProfilePath.Tests.ps1')
  Write-Output 'PASS: Windows application compiled; isolated tray and portable profile harnesses passed'
} finally {
  $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
  $temporaryRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if ($resolvedTestRoot.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
  }
}
