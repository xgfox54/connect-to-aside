# Release signing key for automatic updates (ASCII only for Windows PowerShell 5.1).
#   -Mode new     create the key once; the private key is stored encrypted with Windows DPAPI for this user only
#   -Mode sign    sign a file (SHA256SUMS.txt) -> <file>.sig
#   -Mode backup  write a passphrase-encrypted copy of the key to -Out (asks for the passphrase)
#   -Mode restore put a backup made with -Mode backup back on this PC (-In <backup file>; asks for the passphrase)
# Lose the key and installed apps can no longer verify new releases; keep an encrypted backup off this PC.
param(
  [ValidateSet('new', 'sign', 'backup', 'restore')][string]$Mode = 'sign',
  [string]$File,
  [string]$Out,
  [string]$In
)
$ErrorActionPreference = 'Stop'
# Windows PowerShell pipes text to programs as ASCII by default, which would turn non-English passphrase letters into '?'.
$OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Security
$keyDir = Join-Path $env:USERPROFILE '.connect-to-aside-release'
$keyFile = Join-Path $keyDir 'release-signing-key.dpapi'
$helper = Join-Path $PSScriptRoot 'release-signing.mjs'
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser

function Read-PrivateKey {
  if (-not (Test-Path -LiteralPath $keyFile)) { throw "No release signing key at $keyFile. Run: release-key.ps1 -Mode new" }
  $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyFile), $null, $scope)
  try { return [Text.Encoding]::ASCII.GetString($bytes) } finally { [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Read-Secret([string]$Prompt) {
  $secure = Read-Host -AsSecureString $Prompt
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Save-PrivateKey([string]$Pem) {
  New-Item -ItemType Directory -Force -Path $keyDir | Out-Null
  $protected = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::ASCII.GetBytes($Pem), $null, $scope)
  [IO.File]::WriteAllBytes($keyFile, $protected)
  & icacls $keyDir /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null
}

if ($Mode -eq 'new') {
  if (Test-Path -LiteralPath $keyFile) { throw "A release signing key already exists at $keyFile; refusing to replace it." }
  $pair = (& node $helper keygen) | ConvertFrom-Json
  Save-PrivateKey $pair.privatePem
  "public key: $($pair.publicKey)"
} elseif ($Mode -eq 'sign') {
  if (-not $File) { throw '-File is required' }
  Read-PrivateKey | & node $helper sign $File
  if ($LASTEXITCODE -ne 0) { throw 'signing failed' }
} elseif ($Mode -eq 'backup') {
  if (-not $Out) { throw '-Out is required' }
  $plain = Read-Secret 'Backup passphrase (12+ characters)'
  if ($plain.Length -lt 12) { throw "The passphrase has $($plain.Length) characters; use at least 12. Nothing was written." }
  $again = Read-Secret 'Repeat passphrase'
  if ($plain -ne $again) { throw 'Passphrases do not match' }
  ((Read-PrivateKey) + [Environment]::NewLine + $plain) | & node $helper backup $Out
  if ($LASTEXITCODE -ne 0) { throw 'backup failed' }
} else {
  if (-not $In) { throw '-In is required' }
  if (Test-Path -LiteralPath $keyFile) { throw "A release signing key already exists at $keyFile; refusing to replace it." }
  $pem = (Read-Secret 'Backup passphrase') | & node $helper restore $In
  if ($LASTEXITCODE -ne 0) { throw 'restore failed: wrong passphrase or damaged backup' }
  Save-PrivateKey (($pem -join [Environment]::NewLine) + [Environment]::NewLine)
  'restored release signing key to ' + $keyFile
}
