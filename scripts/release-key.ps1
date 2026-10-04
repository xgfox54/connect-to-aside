# Release signing key for automatic updates (ASCII only for Windows PowerShell 5.1).
#   -Mode new     create the key once; the private key is stored encrypted with Windows DPAPI for this user only
#   -Mode sign    sign a file (SHA256SUMS.txt) -> <file>.sig
#   -Mode backup  write a passphrase-encrypted copy of the key to -Out (asks for the passphrase)
# Lose the key and installed apps can no longer verify new releases; keep an encrypted backup off this PC.
param(
  [ValidateSet('new', 'sign', 'backup')][string]$Mode = 'sign',
  [string]$File,
  [string]$Out
)
$ErrorActionPreference = 'Stop'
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

if ($Mode -eq 'new') {
  if (Test-Path -LiteralPath $keyFile) { throw "A release signing key already exists at $keyFile; refusing to replace it." }
  $pair = (& node $helper keygen) | ConvertFrom-Json
  New-Item -ItemType Directory -Force -Path $keyDir | Out-Null
  $protected = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::ASCII.GetBytes($pair.privatePem), $null, $scope)
  [IO.File]::WriteAllBytes($keyFile, $protected)
  & icacls $keyDir /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null
  "public key: $($pair.publicKey)"
} elseif ($Mode -eq 'sign') {
  if (-not $File) { throw '-File is required' }
  Read-PrivateKey | & node $helper sign $File
  if ($LASTEXITCODE -ne 0) { throw 'signing failed' }
} else {
  if (-not $Out) { throw '-Out is required' }
  $first = Read-Host -AsSecureString 'Backup passphrase (12+ characters)'
  $second = Read-Host -AsSecureString 'Repeat passphrase'
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($first))
  $again = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($second))
  if ($plain -ne $again) { throw 'Passphrases do not match' }
  ((Read-PrivateKey) + [Environment]::NewLine + $plain) | & node $helper backup $Out
  if ($LASTEXITCODE -ne 0) { throw 'backup failed' }
}
