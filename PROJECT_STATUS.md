# 9wolf Project Status

## GitHub repository

- Canonical repository: [kaiserhamid302-tech/9wolf-app](https://github.com/kaiserhamid302-tech/9wolf-app), private.
- `main` and `development` hold the 9wolf source based on the reviewed Apache 2.0 Vega cutoff. The separate public `kaiserhamid302-tech/9wolf` repository was left unchanged because its history contains later Vega source.
- Build and update instructions are in [`README.md`](README.md); keep changes on `development` and merge reviewed work into `main`.

## Source and licensing

- The imported app source matches Vega release commit `9ccc0c8` (2026-10-02); checked files include `package.json`, `app.config.js`, the app entry, provider manager, and sandbox runtime.
- Vega's upstream notice says this release and earlier releases remain under Apache License 2.0. The upstream `main` branch later switched to PolyForm Noncommercial; do not import code after the Apache cutoff without a separate licence review.
- The imported `LICENSE` is Apache 2.0. The cutoff commit did not contain a `NOTICE` file. Keep the license and source attribution with redistributed builds.
- `Zenda-Cross/vega-providers` has no `LICENSE` file; its `package.json` declares ISC, but coverage of the complete community repository and bundled third-party code is unclear. Its manifest lists many community providers, including disabled entries and branded subscription-service mirrors. Do not preload or redistribute those provider scripts without a clear licence and lawful source review.
- `iptv-org/iptv` and `iptv-org/api` declare The Unlicense; `iptv-org/epg` also declares The Unlicense. Those software/data licences do not guarantee that every linked stream is authorized, reachable, or playable.

## Existing app inventory

- Existing navigation: Home, Search, Watch List, Downloads, and Settings. A Live TV tab has now been added.
- Existing source includes provider source management, manifest/install/update handling, search/details/episode/stream-resolution calls, provider settings, diagnostics, and a WebView Worker sandbox with mediated RPC.
- Existing source includes a multi-control video player, downloads, history/watchlist persistence, external player handoff, casting, and Android TV support. Source presence is not proof that each feature passes on a device.
- Existing tests cover provider fetch/URL guards/rate limiting/RPC/diagnostics, player state, downloads, and storage. The current full-suite result is recorded below; several old suites still cannot load native modules or ESM dependencies in Jest.
- Live TV now loads the public M3U/API catalogue, merges channel metadata, filters NSFW entries, and provides search, country/category/language filters, favorites, and recent channels.
- The Live TV player has a guarded direct-stream handoff and does not add live sessions to VOD continue-watching history. All catalogue entries are currently disabled for playback pending explicit third-party usage rights.
- EPG lookup parses the EPG repository's current guide directory and XMLTV schedules, with an allowlist of reviewed guide hosts and a two-day guide freshness limit.

## Live TV source findings

- The iptv-org GitHub Pages API exposes channel, stream, country, category, and language JSON datasets; the main M3U playlist is also available.
- The API repository's own README describes public playlist links but does not promise every stream is stable or authorized. Do not mark all entries as verified playback.
- `iptv-org/epg` publishes a `GUIDES.md` directory of community guide endpoints. `https://broadcastatlas.com/guide.xml` was reachable and contained a current Al Jazeera English schedule in the audit; other guides may be stale or incomplete. The repo's EPG tools are also documented for generating guides from channel/provider sources.
- Al Jazeera and ABC News Australia HLS endpoints were reachable, but this is not authorization. Al Jazeera's [published terms](https://www.aljazeera.com/terms-and-conditions/) limit use to personal, non-commercial purposes and prohibit third-party copying or broadcasting without prior written permission; ABC's applicable playback rights were not confirmed.
- No Live TV stream URL is currently enabled for in-app playback. The network integration test verifies the public catalogue and EPG only, not HLS playback.

## Inputs and blockers

- The user-provided 9wolf icon is available at `attached_assets/0_39231_1795866698026.png` (1254 × 1254).
- The user could not upload the Vega APK and asked to use the official GitHub source instead. APK-specific visual comparison is therefore not available; source inspection cannot verify the exact rendered screens or interaction states.
- The imported app's prior Android identity and branding were replaced with 9wolf. A new Expo account/project has not yet been connected, and the old Expo project ID must not be reused.
- Android identity is `com.ninewolf.app`; name, scheme, icon, and splash branding now use 9wolf. The old Expo project ID was removed.
- The GitHub API integration still reports as not connected; the private `kaiserhamid302-tech/9wolf-app` repository was created through the authenticated GitHub CLI. No fresh Expo project/EAS link, APK, emulator run, or Walton XANON X91 device test is verified.

## Verification status

- Source/license provenance: verified against GitHub API file hashes and commit history.
- APK comparison: not performed (APK unavailable).
- Dependency install completed after updating the out-of-sync upstream lockfile; `npm ci --dry-run` passes.
- TypeScript check passes. Android and iOS JavaScript exports each bundle 2,465 modules successfully.
- Live TV parser, catalogue merge, EPG parser, local storage, and rights-checked player handoff tests pass (9 tests). The external network integration test passes (1 test).
- Full Jest run: 46 suites pass, 6 suites fail to load because of native MMKV bindings, React Navigation ESM, or CSS transform setup; one opt-in network test is skipped in the normal run. The full ESLint run still reports existing repository-wide lint errors; targeted lint on the new Live TV modules and tests passes.
- Provider lifecycle tests cover framework code only. No community provider script has been installed or individually verified, due unclear repository-wide licensing and safety.
- APK build, Android playback, emulator/device tests, and APK comparison remain incomplete.
- No APK has been built, no public deployment has been made, and no store submission has been made.
