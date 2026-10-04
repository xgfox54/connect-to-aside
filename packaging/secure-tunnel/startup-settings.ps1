param(
  [ValidateSet('status','enable','disable')][string]$Mode = 'status',
  [string]$AppDir = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'
$exe = Join-Path ([IO.Path]::GetFullPath($AppDir)) 'ConnectToAside.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Connect to Aside 설치 파일을 찾을 수 없습니다. 설치 후 다시 시도하세요.' }
$runPath = 'Software\Microsoft\Windows\CurrentVersion\Run'
$approvalPath = 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$valueName = 'ConnectToAside'
$command = '"' + $exe + '" --startup'
$base = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryView]::Registry64)
$run = $null
$approval = $null
try {
  if ($Mode -eq 'status') {
    $run = $base.OpenSubKey($runPath)
    $approval = $base.OpenSubKey($approvalPath)
  } else {
    $run = $base.CreateSubKey($runPath)
    $approval = $base.CreateSubKey($approvalPath)
    if ($Mode -eq 'enable') {
      $run.SetValue($valueName, $command, [Microsoft.Win32.RegistryValueKind]::String)
      $approval.SetValue($valueName, [byte[]](2,0,0,0,0,0,0,0,0,0,0,0), [Microsoft.Win32.RegistryValueKind]::Binary)
    } else {
      $run.DeleteValue($valueName, $false)
      $approval.DeleteValue($valueName, $false)
    }
  }
  $registered = if ($run) { [string]$run.GetValue($valueName, '') } else { '' }
  $approved = $null
  if ($approval) { $approved = $approval.GetValue($valueName, $null) }
  $blocked = $approved -is [byte[]] -and $approved.Length -gt 0 -and ($approved[0] -eq 3 -or $approved[0] -eq 7)
  @{ supported = $true; enabled = ($registered -eq $command -and -not $blocked) } | ConvertTo-Json -Compress
} finally {
  if ($run) { $run.Dispose() }
  if ($approval) { $approval.Dispose() }
  $base.Dispose()
}
