# nw-builder

Develop, build, package and update NW.js applications for Linux, MacOS and Windows.

| Package                                          | Description                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| [nw-builder](packages/nw-builder)                | Build NW.js desktop applications for MacOS, Windows and Linux.        |
| [@nwutils/builder](packages/builder)             | Build NW.js applications for Linux, MacOS and Windows.                |
| [@nwutils/cli](packages/cli)                     | Command line interface for building NW.js applications.               |
| [@nwutils/doctor](packages/doctor)               | Configure NW.js environments for Linux, MacOS and Windows.            |
| [@nwutils/getter](packages/getter)               | Get NW.js and related binaries for Linux, MacOS and Windows.          |
| [@nwutils/runner](packages/runner)               | Run NW.js and related binaries for Linux, MacOS and Windows.          |
| [@nwutils/packager](packages/packager)           | Package NW.js and related binaries for Linux, MacOS and Windows.      |
| [@nwutils/build-tools](packages/build-tools)     | Compile NW.js from source with fixes for NW.js issues, and test them. |
| [@nwutils/upstream-diff](packages/upstream-diff) | Understand how NW.js changes upstream behaviour.                      |

Packages and options marked **experimental** are new and may change or be removed in a minor release: [@nwutils/packager](packages/packager), [@nwutils/doctor](packages/doctor), [@nwutils/cli](packages/cli), nw-builder's package mode, `app.protocols` and `app.requestedExecutionLevel`.

## Roadmap

The goal is a one-command build, sign, package and publish for NW.js apps. Each package is completed first; [nw-builder](packages/nw-builder) exposes the features once they are done. [`@nwutils/updater`](https://www.npmjs.com/package/@nwutils/updater) is used alongside the packager to update installed apps.

### Features

#### Stage 1: Reliable builds

- **runner**
  - [ ] Run a built app from `outDir`, not only the source, to check a build before packaging it.
- **builder**
  - [ ] Rebuild native Node modules for the target NW.js version (`npm rebuild --target=<version> --disturl=https://dl.nwjs.io/`, NW.js 0.111.3 and later).
  - [ ] Warn when native modules are built for another platform than the host.
  - [ ] Leave out the SDK's `nwjc`, `payload` and `chromedriver`, which NW.js says not to ship.
  - [ ] Install production dependencies only, and leave out development files.
- **packager**
  - [ ] `deb` and `rpm` packages (accepted as formats today, not yet built).
- **updater**
  - [ ] Update apps installed from `deb` and `rpm` packages.

#### Stage 2: Trusted releases

- **packager**
  - [ ] Sign and notarize MacOS apps outside the DMG step: hardened runtime, entitlements, stapling, NW.js' helper apps.
  - [ ] Sign Windows executables and installers (`signtool`, Azure Trusted Signing).
  - [ ] Read signing credentials from environment variables, and sign automatically when they're set.
- **updater**
  - [ ] Sign update manifests and verify them, and the downloaded update, before installing.

#### Stage 3: Distribution

- **getter**
  - [ ] Download NW.js for several platforms and architectures in one call.
- **runner**
  - [ ] Start a ChromeDriver session against the app, for end-to-end tests.
- **builder**
  - [ ] Build for several platforms and architectures in one run.
  - [ ] MacOS universal apps (x64 and arm64 in one bundle).
  - [ ] Hooks before and after building (e.g. `afterBuild`).
- **packager**
  - [ ] Upload packages and update files to GitHub Releases or a generic server (`publish`).
  - [ ] `msix` and a portable Windows executable.
  - [ ] Flatpak, Snap and Pacman packages.
  - [ ] Hooks before and after packaging and signing, and artifact name templates.
- **updater**
  - [ ] Differential (delta) updates.
  - [ ] Staged rollouts.

#### Stage 4: NW.js-specific features

- **getter**
  - [ ] Download NW.js' Mac App Store builds.
- **builder**
  - [ ] Compile app code with `nwjc` and leave out the sources (per platform and NW.js version, loaded with `win.evalNWBin()`).
  - [ ] A single-file executable on Windows and Linux (`package.nw` appended to the binary).
  - [ ] File associations: MacOS `CFBundleDocumentTypes` and Linux MIME types.
- **packager**
  - [ ] Mac App Store: sign with parent and child entitlements and build the `.pkg` (as `build_mas.py` does).
  - [ ] File associations in the Windows installer.
  - [ ] Content verification: sign app files into `verified_contents.json` for NW.js builds with your own key ([build-tools](packages/build-tools)).

#### Stage 5: nw-builder

- [ ] Expose every feature above through one configuration and one command.
- [ ] `--publish` that builds, signs, packages and uploads for every configured platform.
- [ ] Check signing credentials, native-module toolchains and packaging tools with [`@nwutils/doctor`](packages/doctor).

### Bugs

- **getter**
  - [ ] `ffmpeg: true` always fails: NW.js' and the community ffmpeg checksums are both cached at `cacheDir/shasum/<version>.txt`, so the ffmpeg check parses NW.js' plain-text file as JSON. Its checksum URL (`api.github.com/.../releases/tags/<version>/SHASUMS256.txt`) also needs checking.
  - [ ] A failed or interrupted download leaves a partial file in the cache. The next run reuses it, so the checksum check fails until the cache is deleted by hand. The same happens to a partial `SHASUMS256.txt`.
  - [ ] An archive that fails its checksum stays in the cache instead of being downloaded again.
  - [ ] Downloads have no timeout, so a stalled connection hangs forever.
  - [ ] Ctrl+C during a download exits with code 0, and the getter takes over `SIGINT` for programs that use it.
- **runner**
  - [ ] `mode: "run"` fails with default options ("Glob option is not supported"): `glob` defaults to `true`. Run mode should default it to `false`.
- **builder**
  - [ ] Building deletes `outDir` without checking it, so an `outDir` of `.`, the project root, or a folder containing `srcDir` deletes the source code.
  - [ ] The Linux `.desktop` file only works on the build machine: `Icon` is an absolute path into the build output, and `Exec` is left out unless `app.exec` is set.
  - [ ] `app.icon` is resolved from the current directory on Windows, but from inside the built app on Linux.
- **nw-builder**
  - [ ] The CLI's `--nodeAddon` option does nothing: everything else reads `nativeAddon`.
  - [ ] When `versions.json` can't be fetched and isn't cached, the real error is hidden and later steps fail on an undefined release.
  - [ ] The CLI doesn't wait for `nwbuild()`, so a failure is printed twice.

## Development

```sh
npm install
npm run lint
npm run type
npm test
```

Each command fans out across every package in `./packages`. To work against a single package, use npm's `--workspace` flag, e.g. `npm test --workspace=@nwutils/getter`.

`npm run lint` also checks that JSDoc matches the code. With Claude Code, run `/sync-docs` before opening a pull request to update JSDoc descriptions and READMEs for your changes ([skills](.claude/skills)).
