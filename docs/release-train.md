# Ethic Brawl release train

The committed Ethic Brawl package is 1.9.3; this integration updates its vendored Arcade Runtime to 1.14.0 without cutting a release. Phase 7 does not create a tag, push, publication, or deployment.

| Current candidate | Next patch | Next minor |
|---:|---:|---:|
| 1.9.3 | 1.9.4 | 1.10.0 |

The next patch is restricted to correctness-only maintenance and release-evidence corrections discovered after candidate closure. The next minor may incorporate physical-device calibration evidence; sustained Chromium/Firefox browser-session evidence is already green, but renderer defaults remain an explicit game-owned decision and Canvas2D remains authoritative.

```sh
pnpm release:plan:check
pnpm test:run
pnpm typecheck
pnpm build
pnpm lint
pnpm assets:check
pnpm bundle:check
pnpm test:e2e
pnpm desktop:package
pnpm desktop:smoke
pnpm desktop:appimage
pnpm release:check
```

The bundle gate treats the Pixi bridge as an optional capability. The default Canvas import graph must remain below 400 KiB / 409,600 bytes and must not contain or preload native-renderer assets; the optional Pixi closure remains separately budgeted.

The sprite gate remains fail-closed for hard structural/runtime errors. Visual-review warnings remain explicit evidence rather than being silently discarded: the 1.9.2 candidate has 299 declared assets, 0 hard errors, and 266 warning-bearing assets including 30 `missing_optional`. Those warnings are non-blocking only while production validation proves there is no player-facing runtime dependency.

The AppImage release workflow requires an existing annotated `vX.Y.Z` tag whose version exactly matches `package.json`, checks out that tag detached, validates release-train and Runtime provenance, builds with electron-builder `--publish never`, extracts and smoke-tests the exact artifact, verifies its embedded icon/desktop identity, records a SHA-256 checksum, and only then reaches its separately explicit GitHub Release upload steps. Phase 7 validates that contract locally without creating the tag or invoking publication.
