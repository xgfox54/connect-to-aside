param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$script = Join-Path $root 'packaging\secure-tunnel\startup-settings.ps1'
$workspace = Join-Path $env:TEMP ('cta-startup-test-' + [guid]::NewGuid().ToString('N') + '\작업 공간')
New-Item -ItemType Directory -Path $workspace -Force | Out-Null
New-Item -ItemType File -Path (Join-Path $workspace 'ConnectToAside.exe') | Out-Null
$base = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryView]::Registry64)
$keys = @('Software\Microsoft\Windows\CurrentVersion\Run', 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run')
$backup = @()
foreach ($path in $keys) {
  $key = $base.OpenSubKey($path)
  $present = $key -and $key.GetValueNames() -contains 'ConnectToAside'
  $backup += @{ path = $path; present = $present; value = $(if ($present) { $key.GetValue('ConnectToAside') }); kind = $(if ($present) { $key.GetValueKind('ConnectToAside') }) }
  if ($key) { $key.Dispose() }
}
function Assert($condition, $label) { if (-not $condition) { throw ('FAIL: ' + $label) }; 'PASS: ' + $label }
function State($mode) { (& $script -Mode $mode -AppDir $workspace) | ConvertFrom-Json }
try {
  $enabled = State 'enable'
  Assert ($enabled.supported -and $enabled.enabled) 'enable registers startup'
  $key = $base.OpenSubKey($keys[0])
  try { Assert ($key.GetValue('ConnectToAside') -eq ('"' + (Join-Path $workspace 'ConnectToAside.exe') + '" --startup')) 'quoted Unicode path and hidden-start argument' } finally { $key.Dispose() }
  Assert (State 'status').enabled 'status observes enabled registration'
  $key = $base.OpenSubKey($keys[1], $true)
  try { $key.SetValue('ConnectToAside', [byte[]](3,0,0,0,0,0,0,0,0,0,0,0), [Microsoft.Win32.RegistryValueKind]::Binary) } finally { $key.Dispose() }
  Assert (-not (State 'status').enabled) 'Windows Task Manager disabled state is respected'
  Assert (State 'enable').enabled 'explicit enable clears disabled state'
  Assert (-not (State 'disable').enabled) 'disable unregisters startup'
  foreach ($path in $keys) {
    $key = $base.OpenSubKey($path)
    try { Assert (-not ($key.GetValueNames() -contains 'ConnectToAside')) 'registration value removed' } finally { $key.Dispose() }
  }
  $rejected = $false
  try { & $script -Mode enable -AppDir (Join-Path $workspace 'missing') | Out-Null } catch { $rejected = $true }
  Assert $rejected 'missing program refuses registration'
} finally {
  foreach ($entry in $backup) {
    $key = $base.CreateSubKey($entry.path)
    try {
      if ($entry.present) { $key.SetValue('ConnectToAside', $entry.value, $entry.kind) }
      else { $key.DeleteValue('ConnectToAside', $false) }
    } finally { $key.Dispose() }
  }
  $base.Dispose()
}
