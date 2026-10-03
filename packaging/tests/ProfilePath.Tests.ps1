$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\secure-tunnel\update-tunnel-profile.ps1')
$testRoot = Join-Path $env:TEMP ('cta-profile-test-' + [guid]::NewGuid().ToString('N'))
try {
  New-Item -ItemType Directory -Path "$testRoot\new install\runtime", "$testRoot\new install\app\dist" -Force | Out-Null
  Set-Content "$testRoot\new install\runtime\node.exe" 'fixture'
  Set-Content "$testRoot\new install\app\dist\cli.js" 'fixture'
  $profilePath = Join-Path $testRoot 'profile.yaml'
  $profileText = "config_version: 1`r`ncontrol_plane:`r`n  tunnel_id: fixture`r`n  api_key: env:FIXTURE_KEY`r`nhealth:`r`n  listen_addr: 127.0.0.1:9999`r`nmcp:`r`n  commands:`r`n    - channel: extra`r`n      command: untouched`r`n    - channel: main`r`n      command: old-path`r`nlog:`r`n  level: warn`r`n"
  [IO.File]::WriteAllText($profilePath, $profileText)
  Update-TunnelProfileCommand $profilePath "$testRoot\new install"
  $updated = [IO.File]::ReadAllText($profilePath)
  $commandLine = ($updated -split "`r`n" | Where-Object { $_ -match '^      command: ' } | Select-Object -Last 1)
  $command = ($commandLine -replace '^      command: ', '') | ConvertFrom-Json
  $expected = '"' + "$testRoot/new install/runtime/node.exe".Replace('\', '/') + '" "' + "$testRoot/new install/app/dist/cli.js".Replace('\', '/') + '" stdio'
  if ($command -cne $expected) { throw 'Current install command was not selected.' }
  if ($updated.Replace($commandLine, '      command: old-path') -cne $profileText) { throw 'Other profile settings changed.' }
  Update-TunnelProfileCommand $profilePath "$testRoot\new install"
  if ([IO.File]::ReadAllText($profilePath) -cne $updated) { throw 'Second reconciliation changed the profile.' }
  foreach ($invalid in @($profileText.Replace('channel: main', 'channel: other'), $profileText.Replace('command: old-path', "command: |`r`n        old-path"), $profileText.Replace('log:', "    - channel: main`r`n      command: duplicate`r`nlog:"))) {
    [IO.File]::WriteAllText($profilePath, $invalid)
    $rejected = $false
    try { Update-TunnelProfileCommand $profilePath "$testRoot\new install" } catch { $rejected = $true }
    if (-not $rejected -or [IO.File]::ReadAllText($profilePath) -cne $invalid) { throw 'Unsupported profile was not preserved and rejected.' }
  }
  Write-Output 'PASS: moved-install command, preserved settings, idempotence, missing/duplicate main and multiline rejection'
} finally {
  $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
  $temporaryRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if ($resolvedTestRoot.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
  }
}
