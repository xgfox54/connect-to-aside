param([string]$TunnelId, [switch]$DownloadOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$builtInModules = Join-Path $PSHOME 'Modules'
$env:PSModulePath = "$builtInModules;$env:PSModulePath"
Import-Module (Join-Path $builtInModules 'Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
$installDir = Split-Path -Parent $PSScriptRoot
$data = Join-Path $env:USERPROFILE '.connect-to-aside'
$bin = Join-Path $data 'bin'
$exe = Join-Path $bin 'tunnel-client.exe'
New-Item -ItemType Directory -Force -Path $bin | Out-Null

Write-Host ''
Write-Host 'connect to aside - Secure MCP Tunnel 설정'
Write-Host ''
Write-Host '1/4 OpenAI 공식 tunnel-client 최신 릴리스를 내려받아 SHA-256을 확인합니다.'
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
Write-Host '2/4 platform.openai.com > Settings > Tunnels 에서 만든 터널의 tunnel_id 를 붙여 넣으세요.'
while ($TunnelId -notmatch '^tunnel_[A-Za-z0-9]+$') { $TunnelId = (Read-Host '    tunnel_id').Trim() }

Write-Host ''
Write-Host '3/4 Runtime API key 를 붙여 넣으세요. 화면에 표시되지 않으며, 이 PC의 현재 Windows 계정으로만 풀 수 있게 암호화해 저장합니다.'
$secure = Read-Host '    Runtime API key' -AsSecureString
if ($secure.Length -lt 20) { throw '키가 너무 짧습니다. 다시 실행해 주세요.' }
$keyFile = Join-Path $data 'tunnel-api-key.dpapi'
ConvertFrom-SecureString -SecureString $secure | Set-Content -Path $keyFile -Encoding ASCII
icacls $keyFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null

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
[IO.File]::WriteAllLines($profile, $lines)
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:CONTROL_PLANE_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  & $exe doctor --profile-file $profile
  if ($LASTEXITCODE -ne 0) { throw 'tunnel-client doctor 실패. 위 진단을 확인하세요.' }
  Write-Host ''
  Write-Host '터널 접근 확인 (조직·워크스페이스 연결 정보):'
  & $exe admin tunnels get $TunnelId
  if ($LASTEXITCODE -ne 0) { throw '터널 접근 확인 실패. 위 오류와 Platform 권한·키를 확인하세요.' }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Item Env:CONTROL_PLANE_API_KEY -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host '설정이 끝났습니다. 시작 메뉴의 "connect to aside 시작 (Secure Tunnel)"로 실행하세요.'
