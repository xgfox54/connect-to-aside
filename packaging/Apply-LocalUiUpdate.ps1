param(
    [string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'Programs\connect to aside'),
    [switch]$NoLaunch
)
$ErrorActionPreference = 'Stop'
$installRoot = [IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\') + '\'
$payloadRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'payload')).TrimEnd('\') + '\'
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Raw | ConvertFrom-Json
$installedPackage = Get-Content -LiteralPath (Join-Path $installRoot 'app\package.json') -Raw | ConvertFrom-Json
if ($installedPackage.version -ne $manifest.baseVersion) { throw 'This local UI update requires Connect to Aside 1.2.6.' }
foreach ($entry in $manifest.dependencies.PSObject.Properties) {
    if ($installedPackage.dependencies.($entry.Name) -ne $entry.Value) { throw 'Installed dependencies do not match this local update.' }
}
$active = @(Get-CimInstance Win32_Process | Where-Object {
    ($_.Name -eq 'ConnectToAside.exe' -and $_.ExecutablePath -eq (Join-Path $installRoot 'ConnectToAside.exe')) -or
    ($_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine.IndexOf($installRoot.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase) -ge 0)
})
if ($active.Count -gt 0) { throw 'Close Connect to Aside using its tray Exit command, then run this update again.' }
$files = @($manifest.files)
if ($files.Count -eq 0) { throw 'The update has no files.' }
foreach ($file in $files) {
    $source = [IO.Path]::GetFullPath((Join-Path $payloadRoot $file.path))
    $target = [IO.Path]::GetFullPath((Join-Path $installRoot $file.path))
    if (!$source.StartsWith($payloadRoot, [StringComparison]::OrdinalIgnoreCase) -or !$target.StartsWith($installRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid update path.' }
    if ($file.path -ne 'ConnectToAside.exe' -and $file.path -notmatch '^app[\\/]dist[\\/].+\.js$') { throw 'Unexpected update file type.' }
    if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $file.sha256) { throw 'Update file integrity check failed.' }
}
$backupRoot = Join-Path $env:LOCALAPPDATA ('ConnectToAsideCodeBackups\ui-' + [guid]::NewGuid().ToString('N'))
$existing = @{}
foreach ($file in $files) {
    $target = Join-Path $installRoot $file.path
    if (Test-Path -LiteralPath $target) {
        $backup = Join-Path $backupRoot $file.path
        New-Item -ItemType Directory -Path (Split-Path -Parent $backup) -Force | Out-Null
        Copy-Item -LiteralPath $target -Destination $backup
        $existing[$file.path] = $backup
    }
}
$changed = New-Object 'System.Collections.Generic.List[string]'
try {
    foreach ($file in $files) {
        $target = Join-Path $installRoot $file.path
        $changed.Add($file.path)
        New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $payloadRoot $file.path) -Destination $target -Force
        if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $file.sha256) { throw 'Installed file integrity check failed.' }
    }
} catch {
    foreach ($relative in $changed) {
        $target = Join-Path $installRoot $relative
        if ($existing.ContainsKey($relative)) { Copy-Item -LiteralPath $existing[$relative] -Destination $target -Force }
        elseif (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force }
    }
    throw 'Update failed. Previous program files were restored.'
}
Write-Output ('PASS: local UI update applied; code backup: ' + $backupRoot)
if (!$NoLaunch) { Start-Process -FilePath (Join-Path $installRoot 'ConnectToAside.exe') -ArgumentList '--startup' -WorkingDirectory $installRoot -WindowStyle Hidden }
