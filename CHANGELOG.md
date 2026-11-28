# Changelog

## Unreleased

### Repository

- Initialized the private `kaiserhamid302-tech/9wolf-app` repository with the reviewed Apache 2.0 source baseline and `main`/`development` branches.

### Added

- Live TV catalogue from the public iptv-org M3U and API datasets.
- Channel search, country/category/language filters, favorites, and recently watched list.
- XMLTV EPG lookup using allowlisted public guide endpoints.
- A guarded player handoff that remains disabled until broadcaster rights to third-party playback are confirmed.

### Changed

- App display name, icon, splash branding, Android package identity, and external playback titles now use 9wolf.
- OTA update checks use Expo Updates and explain that native changes require a new Android build.

### Verification

- TypeScript check and Android/iOS JavaScript exports pass.
- Nine Live TV unit tests and one opt-in external catalogue/EPG integration test pass.
- No installable APK or Android device playback has been verified yet.
