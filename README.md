# 9wolf

Native Android media application based on the Vega app's Apache-licensed source release. The app identity is 9wolf. Live TV uses a public IPTV catalogue; playback remains disabled until third-party in-app rights are confirmed for a source.

## GitHub repository

The canonical private repository is [kaiserhamid302-tech/9wolf-app](https://github.com/kaiserhamid302-tech/9wolf-app). The existing public `9wolf` repository is separate and is not the source for this Apache-baseline project.

- `main` is the stable branch.
- `development` is the working branch for ongoing changes.
- Keep the source attribution and Apache 2.0 `LICENSE` with redistributed builds.

Clone the development branch to work on the app:

```sh
git clone --branch development https://github.com/kaiserhamid302-tech/9wolf-app.git
cd 9wolf-app
```

Commit and push changes to `development`, then merge reviewed changes into `main`:

```sh
git add .
git commit -m "Describe the change"
git push origin development
```

## Source attribution and licence

- Imported source baseline: [Vega app](https://github.com/vega-org/vega-app), commit `9ccc0c8fc9f92702fd021f1b6f67e26e30988362`.
- The imported baseline is licensed under Apache License 2.0. Keep the repository's `LICENSE` and source attribution with any redistributed build.
- Do not import Vega commits after the Apache-licensed cutoff without a separate licence review; newer upstream commits use different terms.
- The community provider repository has no repository-level licence declaration. Do not redistribute its provider code without permission.

## Development

The app source is in this directory and uses the checked-in `package-lock.json`.

```sh
npm ci
npm run start
```

The app includes native modules that are not available in stock Expo Go. Device testing requires a matching Android development build. The `preview` EAS profile in `eas.json` is intended to create an internally distributed APK; it is not a Google Play submission profile.

EAS Build and EAS Update require a newly authorized Expo project. The old Vega project ID has been removed and must not be reused. OTA updates are limited to compatible JavaScript and asset changes; native changes require a new Android build.

## Content and provider safety

9wolf does not host media. Public playlist entries are not automatically authorized or verified. A reachable stream is not permission to play it in a third-party app; enable a source only when the broadcaster explicitly permits that use and it passes technical review. No stream currently meets both checks. Never bypass DRM, subscriptions, authentication, or access controls.

Provider code is untrusted input and must remain isolated in the app's provider sandbox. A provider manifest or metadata response alone does not prove that a playable stream exists.

## Project status

See [`PROJECT_STATUS.md`](PROJECT_STATUS.md) for source findings, implementation gaps, blockers, and verified test status. An APK comparison was not possible because the Vega APK was not uploaded.
