# Used by the installer before files are replaced. Stops only Connect to Aside processes:
# ConnectToAside.exe / node.exe from the install folder and tunnel-client.exe from the user's bridge data folder.
# -CheckOnly exits 10 when any of them is running (0 otherwise); without it the processes are stopped.
param([Parameter(Mandatory = $true)][string]$AppDir, [switch]$CheckOnly)
$ErrorActionPreference = 'SilentlyContinue'
$roots = @()
if (Test-Path -LiteralPath (Join-Path $AppDir 'app\dist\cli.js')) { $roots += [IO.Path]::GetFullPath($AppDir).TrimEnd('\') + '\' }
$roots += (Join-Path $env:USERPROFILE '.connect-to-aside\bin') + '\'
$names = @('ConnectToAside.exe', 'node.exe', 'tunnel-client.exe')
function Find-Ours {
  Get-CimInstance Win32_Process | Where-Object {
    $path = $_.ExecutablePath
    $path -and ($names -contains $_.Name) -and ($roots | Where-Object { $path.StartsWith($_, [StringComparison]::OrdinalIgnoreCase) })
  }
}
$found = @(Find-Ours)
if ($found.Count -eq 0) { exit 0 }
if ($CheckOnly) { exit 10 }
# tray first so it does not restart the tunnel, then tunnel-client, then the bridge
foreach ($name in $names[0], $names[2], $names[1]) {
  $found | Where-Object { $_.Name -eq $name } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep -Milliseconds 500
}
for ($i = 0; $i -lt 40; $i++) {
  if (@(Find-Ours).Count -eq 0) { exit 0 }
  Start-Sleep -Milliseconds 250
}
exit 1
