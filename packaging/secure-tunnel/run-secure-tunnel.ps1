$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$Host.UI.RawUI.WindowTitle = 'Connect to Aside (Secure MCP Tunnel)'
$builtInModules = Join-Path $PSHOME 'Modules'
$env:PSModulePath = "$builtInModules;$env:PSModulePath"
Import-Module (Join-Path $builtInModules 'Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
$data = Join-Path $env:USERPROFILE '.connect-to-aside'
$exe = Join-Path $data 'bin\tunnel-client.exe'
$profile = Join-Path $data 'tunnel-profile.yaml'
$keyFile = Join-Path $data 'tunnel-api-key.dpapi'
if (-not (Test-Path $exe) -or -not (Test-Path $profile) -or -not (Test-Path $keyFile)) {
  Write-Host '먼저 시작 메뉴의 "Connect to Aside Secure Tunnel 설정"을 실행하세요.'
  exit 1
}
$lock = Join-Path $data 'core.lock'
if (Test-Path $lock) {
  $owner = (Get-Content $lock -Raw | ConvertFrom-Json).pid
  $proc = if ($owner) { Get-CimInstance Win32_Process -Filter "ProcessId=$owner" -ErrorAction SilentlyContinue } else { $null }
  if ($proc -and $proc.CommandLine -match ' serve') {
    Write-Host '공개 주소 모드(Connect to Aside 시작)가 실행 중입니다. 그 창을 닫은 뒤 다시 실행하세요.'
    exit 2
  }
  if ($proc -and $proc.CommandLine -match 'cli\.js"?\s+stdio(\s|$)') {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction SilentlyContinue
    if (-not $parent -or $parent.Name -ne 'tunnel-client.exe' -or $parent.CreationDate -gt $proc.CreationDate) {
      # The tunnel that started this bridge has exited. The leftover bridge still holds the lock and would block the new one.
      & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $owner /T /F | Out-Null
      Wait-Process -Id $owner -Timeout 10 -ErrorAction SilentlyContinue
      Write-Host '터널 없이 남아 있던 이전 연결 프로세스를 종료했습니다.'
    }
  }
}
. (Join-Path $PSScriptRoot 'update-tunnel-profile.ps1')
Update-TunnelProfileCommand -ProfilePath $profile -InstallDirectory (Split-Path -Parent $PSScriptRoot)
$secure = Get-Content $keyFile | ConvertTo-SecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:CONTROL_PLANE_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
Write-Host 'Connect to Aside - Secure MCP Tunnel 연결 중'
Write-Host '  이 창을 닫으면 ChatGPT 연결이 끊깁니다.'
Write-Host '  터널 상태: http://127.0.0.1:47920/ui'
Write-Host '  Connect to Aside 관리창: 브라우저에서 http://127.0.0.1:47901'
try {
  & $exe run --profile-file $profile
  exit $LASTEXITCODE
} finally {
  Remove-Item Env:CONTROL_PLANE_API_KEY -ErrorAction SilentlyContinue
}
