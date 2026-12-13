param([switch]$Child, [string]$Case, [string]$FixtureRoot, [string]$SetupPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
if ($Child) {
  function Invoke-RestMethod {
    @{ tag_name = 'fixture'; assets = @(
      @{ name = 'tunnel-client-fixture-windows-amd64.zip'; browser_download_url = 'https://fixture.invalid/archive' },
      @{ name = 'SHA256SUMS.txt'; browser_download_url = 'https://fixture.invalid/checksum' }
    ) }
  }
  function Invoke-WebRequest {
    param([switch]$UseBasicParsing, [string]$Uri, [string]$OutFile, $Headers)
    if ($Uri.EndsWith('/archive')) { [IO.File]::WriteAllBytes($OutFile, [byte[]](1, 2, 3)) }
    else {
      $sha = [Security.Cryptography.SHA256]::Create()
      try { $digest = [BitConverter]::ToString($sha.ComputeHash([byte[]](1, 2, 3))).Replace('-', '').ToLowerInvariant() }
      finally { $sha.Dispose() }
      [IO.File]::WriteAllText($OutFile, "$digest  tunnel-client-fixture-windows-amd64.zip")
    }
  }
  function Expand-Archive {
    param([string]$Path, [string]$DestinationPath, [switch]$Force)
    New-Item -ItemType Directory -Path $DestinationPath -Force | Out-Null
    Copy-Item (Join-Path $FixtureRoot 'fake-client.exe') (Join-Path $DestinationPath 'tunnel-client.exe')
    [IO.File]::WriteAllText((Join-Path $DestinationPath 'LICENSE'), 'fixture')
  }
  function Move-Item {
    [CmdletBinding()]
    param([string]$LiteralPath, [string]$Destination, [switch]$Force)
    if ($Case -like 'publish-fail*' -and $Destination -eq (Join-Path $env:CTA_FIXTURE_DATA 'tunnel-profile.yaml')) {
      $keyMoved = (Test-Path -LiteralPath (Join-Path $env:CTA_FIXTURE_DATA 'tunnel-api-key.dpapi')) -and -not (Test-Path -LiteralPath (Join-Path (Split-Path $LiteralPath -Parent) 'tunnel-api-key.dpapi'))
      [IO.File]::WriteAllText((Join-Path $env:CTA_FIXTURE_DATA 'publish-fault.txt'), [string]$keyMoved)
      throw 'fixture publish failure'
    }
    Microsoft.PowerShell.Management\Move-Item @PSBoundParameters
  }
  function Read-Host {
    param([string]$Prompt, [switch]$AsSecureString)
    if (-not $AsSecureString) { throw 'Unexpected interactive prompt.' }
    ConvertTo-SecureString $env:CTA_SETUP_API_KEY -AsPlainText -Force
  }
  $argsForSetup = @{ DataDir = $env:CTA_FIXTURE_DATA; TunnelId = 'tunnel_11111111111111111111111111111111' }
  if ($Case -ne 'interactive-admin') { $argsForSetup.ApiKeyFromEnv = $true }
  & $SetupPath @argsForSetup
  $setupExit = $LASTEXITCODE
  [IO.File]::WriteAllText((Join-Path $env:CTA_FIXTURE_DATA 'environment-restored.txt'), [string]($env:CONTROL_PLANE_API_KEY -ceq $env:CTA_FIXTURE_PRIOR))
  exit $setupExit
}

$testRoot = Join-Path $env:TEMP ('cta-setup-test-' + [guid]::NewGuid().ToString('N'))
$source = Join-Path $PSScriptRoot '..\secure-tunnel\setup-secure-tunnel.ps1'
$results = [Collections.Generic.List[string]]::new()
New-Item -ItemType Directory -Path $testRoot | Out-Null
try {
  $clientCode = @'
using System;
using System.IO;
public static class FakeClient {
  public static int Main(string[] args) {
    string data = Environment.GetEnvironmentVariable("CTA_FIXTURE_DATA");
    string mode = Environment.GetEnvironmentVariable("CTA_FIXTURE_CASE");
    string key = Environment.GetEnvironmentVariable("CONTROL_PLANE_API_KEY");
    Console.WriteLine(key);
    Console.Error.WriteLine(key);
    if (args[0] == "doctor") {
      string live = Path.Combine(data, "tunnel-profile.yaml");
      File.WriteAllText(Path.Combine(data, "doctor-path.txt"), Path.GetFullPath(args[2]) == live ? "live" : "staged");
      if (!File.ReadAllText(args[2]).Contains("env:CONTROL_PLANE_API_KEY")) return 40;
      return mode == "doctor-fail" ? 17 : 0;
    }
    File.WriteAllText(Path.Combine(data, "admin-ran.txt"), "true");
    return mode == "auth-fail" ? 19 : 0;
  }
}
'@
  Add-Type -TypeDefinition $clientCode -OutputAssembly (Join-Path $testRoot 'fake-client.exe') -OutputType ConsoleApplication
  foreach ($scenario in @('doctor-fail', 'auth-fail', 'success', 'publish-fail-existing', 'publish-fail-empty', 'env-admin', 'interactive-admin')) {
    $data = Join-Path $testRoot $scenario
    New-Item -ItemType Directory -Path $data | Out-Null
    $keyFile = Join-Path $data 'tunnel-api-key.dpapi'
    $profileFile = Join-Path $data 'tunnel-profile.yaml'
    $existing = $scenario -ne 'publish-fail-empty'
    $oldSecret = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    if ($existing) {
      $oldSecure = ConvertTo-SecureString $oldSecret -AsPlainText -Force
      ConvertFrom-SecureString $oldSecure | Set-Content -LiteralPath $keyFile -Encoding ASCII
      [IO.File]::WriteAllText($profileFile, "config_version: 1`r`nfixture: previous`r`n")
      $keyBefore = [Convert]::ToBase64String([IO.File]::ReadAllBytes($keyFile))
      $profileBefore = [Convert]::ToBase64String([IO.File]::ReadAllBytes($profileFile))
    }
    $runtimeKey = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    if ($scenario -like '*admin') { $runtimeKey = 'sk-admin-' + $runtimeKey }
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = Join-Path $PSHOME 'powershell.exe'
    $start.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Child -Case "' + $scenario + '" -FixtureRoot "' + $testRoot + '" -SetupPath "' + $source + '"'
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.StandardOutputEncoding = [Text.Encoding]::UTF8
    $start.StandardErrorEncoding = [Text.Encoding]::UTF8
    $start.EnvironmentVariables['CTA_SETUP_API_KEY'] = $runtimeKey
    $start.EnvironmentVariables['CTA_FIXTURE_CASE'] = $scenario
    $start.EnvironmentVariables['CTA_FIXTURE_DATA'] = $data
    $start.EnvironmentVariables['CTA_FIXTURE_PRIOR'] = $oldSecret
    $start.EnvironmentVariables['CONTROL_PLANE_API_KEY'] = $oldSecret
    $process = [Diagnostics.Process]::Start($start)
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit(20000)) { $process.Kill(); throw 'Fixture process timed out.' }
    $output = $stdoutTask.Result + $stderrTask.Result
    $failures = [Collections.Generic.List[string]]::new()
    if ($output.Contains($runtimeKey) -or $output.Contains($oldSecret)) { $failures.Add('secret output') }
    if ($scenario -eq 'success') {
      if ($process.ExitCode -ne 0) { $failures.Add('success exit') }
      $savedSecure = Get-Content -LiteralPath $keyFile | ConvertTo-SecureString
      $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($savedSecure)
      try { if ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) -cne $runtimeKey) { $failures.Add('saved key') } }
      finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
      if (-not [IO.File]::ReadAllText($profileFile).Contains('tunnel_11111111111111111111111111111111')) { $failures.Add('saved profile') }
      if ([IO.File]::ReadAllText((Join-Path $data 'doctor-path.txt')) -ne 'staged') { $failures.Add('staged validation') }
    } else {
      if ($process.ExitCode -eq 0) { $failures.Add('failure exit') }
      if ($existing) {
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($keyFile)) -cne $keyBefore) { $failures.Add('key preservation') }
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($profileFile)) -cne $profileBefore) { $failures.Add('profile preservation') }
      } elseif ((Test-Path -LiteralPath $keyFile) -or (Test-Path -LiteralPath $profileFile)) { $failures.Add('absent pair rollback') }
    }
    if ($scenario -like '*admin' -and (Test-Path -LiteralPath (Join-Path $data 'doctor-path.txt'))) { $failures.Add('admin key accepted') }
    if ($scenario -eq 'doctor-fail' -and (Test-Path -LiteralPath (Join-Path $data 'admin-ran.txt'))) { $failures.Add('auth after doctor failure') }
    if ($scenario -notlike '*admin') {
      $doctorFile = Join-Path $data 'doctor-path.txt'
      if (-not (Test-Path -LiteralPath $doctorFile) -or [IO.File]::ReadAllText($doctorFile) -ne 'staged') { $failures.Add('doctor not staged') }
      if ($scenario -ne 'doctor-fail' -and -not (Test-Path -LiteralPath (Join-Path $data 'admin-ran.txt'))) { $failures.Add('auth not executed') }
    }
    if ([IO.File]::ReadAllText((Join-Path $data 'environment-restored.txt')) -ne 'True') { $failures.Add('environment restore') }
    if ($scenario -like 'publish-fail*') {
      $faultFile = Join-Path $data 'publish-fault.txt'
      if (-not (Test-Path -LiteralPath $faultFile) -or [IO.File]::ReadAllText($faultFile) -ne 'True') { $failures.Add('publish fault not exercised') }
    }
    if ($scenario -eq 'doctor-fail' -and -not $output.Contains('종료 코드 17')) { $failures.Add('doctor exit summary') }
    if ($scenario -eq 'auth-fail' -and -not $output.Contains('종료 코드 19')) { $failures.Add('auth exit summary') }
    if (@(Get-ChildItem -LiteralPath $data -Directory -Filter '.tunnel-setup-*').Count -ne 0) { $failures.Add('staging cleanup') }
    if ($failures.Count) {
      $doctorMarker = 'missing'
      $markerFile = Join-Path $data 'doctor-path.txt'
      if (Test-Path -LiteralPath $markerFile) {
        $marker = [IO.File]::ReadAllText($markerFile)
        if ($marker -in @('live', 'staged')) { $doctorMarker = $marker }
      }
      $results.Add('FAIL: ' + $scenario + ': ' + ($failures -join ', ') + '; exit=' + $process.ExitCode + '; doctor=' + $doctorMarker)
      foreach ($knownStage in @('준비', '클라이언트 다운로드', '터널 ID 확인', '실행용 키 확인', '새 설정 준비', '클라이언트 점검', '터널 접근 확인', '설정 파일 저장', '기존 설정 복원')) {
        if ($output.Contains('설정 실패 단계: ' + $knownStage)) { $results.Add('STAGE: ' + $scenario + ': ' + $knownStage) }
      }
    }
    else { $results.Add('PASS: ' + $scenario) }
    $process.Dispose()
  }
  $results | Write-Output
  if (@($results | Where-Object { $_.StartsWith('FAIL:') }).Count) { exit 1 }
  Write-Output 'PASS: isolated setup transaction, exact prior bytes, encrypted key readback, suppressed child output'
} finally {
  $resolved = [IO.Path]::GetFullPath($testRoot)
  $temporaryRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if ($resolved.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
