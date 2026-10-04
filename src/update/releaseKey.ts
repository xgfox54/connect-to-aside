/**
 * Public keys that sign Connect to Aside releases (Ed25519, base64 SPKI DER).
 * The matching private key stays on the release PC, encrypted with Windows DPAPI (scripts/release-key.ps1).
 * Add a new key here before retiring an old one so installed apps can still verify the next release.
 */
export const RELEASE_PUBLIC_KEYS: readonly string[] = ["MCowBQYDK2VwAyEAxYw0HJXaU63gWhBCwhCmndbnHGhOKtAJBMwbHvPNGbw="];
