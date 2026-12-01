# @nwutils/packager

[![npm](https://img.shields.io/npm/v/@nwutils/packager/latest)](https://www.npmjs.com/package/@nwutils/packager/v/latest)

Package NW.js applications for Linux, MacOS and Windows.

> [!WARNING]
> Experimental: this package and its options may change or be removed in a minor release.

Supported output formats, selected via `format`:

| Format     | Platform | Status      |
| ---------- | -------- | ----------- |
| `AppImage` | Linux    | Implemented |
| `deb`      | Linux    | Implemented |
| `rpm`      | Linux    | Implemented |
| `msix`     | Windows  | Implemented |
| `nsis`     | Windows  | Implemented |
| `dmg`      | MacOS    | Implemented |

## Getting Started

1. `npm i` to install third party dependencies

## Usage

Build the application.

```js
import build from "@nwutils/builder";
import packager from "@nwutils/packager";

await build({
  version: "0.115.0",
  platform: "linux",
  arch: "x64",
  srcDir: "./src",
  cacheDir: "./cache",
  outDir: "./out",
  app: {
    name: "Demo",
    icon: "icon.png",
    categories: "Utility;",
  },
});
```

### AppImage

```js
const appImagePath = await packager({
  format: "AppImage",
  appDir: "./out",
  appName: "Demo",
  cacheDir: "./cache",
  outDir: "./dist",
  sign: true,
  signKey: "ABCDEF1234567890",
});

console.log(`AppImage written to ${appImagePath}`);
```

Signing needs `gpg` installed on the host and the secret key imported into its
keyring. If the key is protected by a passphrase, set it in the
`APPIMAGETOOL_SIGN_PASSPHRASE` environment variable

### Debian package

```js
const debPath = await packager({
  format: "deb",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  maintainer: "Jane Doe <jane@example.com>",
  outDir: "./dist",
});

console.log(`.deb written to ${debPath}`);
```

The package installs the app under `/opt/<appName>`, with a launcher in
`/usr/bin`, a desktop entry in `/usr/share/applications` and the icon under
`/usr/share/icons/hicolor`. `version` and `maintainer` are required. It is
assembled in pure JavaScript, so it builds on any host, not only Debian based
ones. `depends` defaults to the shared libraries a NW.js app needs; pass it to
override the list. Pass `apt` to make the package register an apt source on
install, so it updates with `apt` (see below).

### Updating Debian packages with apt

A `.deb` installs as root, so it cannot swap itself in place the way an AppImage
does. Instead, serve the packages from an apt repository and let `apt` update
them. `aptRepo` builds a flat, optionally signed repository from one or more
`.deb` files:

```js
import { aptRepo } from "@nwutils/packager";

await aptRepo({
  debs: ["./dist/demo_1.0.0_amd64.deb", "./dist/demo_1.1.0_amd64.deb"],
  outDir: "./dist/apt",
  origin: "Demo",
  sign: true,
  signKey: "repo@example.com",
});
```

It writes a `Packages` index and a `Release` file; with `sign`, it also writes
the signed `InRelease` and `Release.gpg`, and exports the signing key's public
key as `<origin>.asc`. Signing uses the host's `gpg` and the key's private half
never leaves it. Reading each package's control fields uses `dpkg-deb`, so the
host needs it installed.

To register the repository automatically, pass `apt` when building the `.deb`.
The package then ships the repo's public key and, on install, writes an apt
source `signed-by` it, so `apt upgrade` keeps the app current. A `postrm`
removes the source on purge.

```js
await packager({
  format: "deb",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  maintainer: "Jane Doe <jane@example.com>",
  outDir: "./dist",
  apt: { url: "https://example.com/apt", key: "./dist/apt/demo.asc" },
});
```

`key` is the public key `aptRepo` exported (`<origin>.asc`), or a dearmored
`.gpg`. `apt`'s `signed-by` reads an armored `.asc` on apt 2.4 and later
(Ubuntu 22.04+, Debian 12+); for older clients, ship a dearmored `.gpg` key.

Otherwise a user can add the source by hand, once:

```sh
sudo install -m 0644 <origin>.asc /etc/apt/keyrings/demo.asc
echo "deb [signed-by=/etc/apt/keyrings/demo.asc] https://example.com/apt ./" \
  | sudo tee /etc/apt/sources.list.d/demo.list
sudo apt update && sudo apt upgrade
```

### RPM package

Build the application with `platform: "linux"` first, then, on a host with the
`rpm` tooling installed:

```js
const rpmPath = await packager({
  format: "rpm",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  outDir: "./dist",
  license: "MIT",
});
// ./dist/demo-1.2.0-1.x86_64.rpm
```

The package installs the app under `/opt/<appName>`, with a launcher in
`/usr/bin`, a desktop entry and a hicolor icon. It is built with `rpmbuild`, so
the host needs the `rpm`/`rpm-build` tooling (`apt install rpm`,
`dnf install rpm-build`), the way the DMG packager needs a MacOS host. `version`
must not contain `-`, which RPM uses to separate it from the release. `requires`
defaults to the shared libraries a NW.js app needs; pass it to override the list.
Pass `dnf` to make the package register a dnf repository on install, so it
updates with `dnf` (see below).

### Updating RPM packages with dnf

Like a `.deb`, an installed `.rpm` updates through its package manager rather
than in place. `dnfRepo` builds a dnf/yum repository from one or more `.rpm`
files with `createrepo_c`, optionally signing the metadata:

```js
import { dnfRepo } from "@nwutils/packager";

await dnfRepo({
  rpms: ["./dist/demo-1.0.0-1.x86_64.rpm", "./dist/demo-1.1.0-1.x86_64.rpm"],
  outDir: "./dist/dnf",
  origin: "Demo",
  sign: true,
  signKey: "repo@example.com",
});
```

It writes a `repodata` directory with the package index; with `sign`, it also
signs `repodata/repomd.xml` to `repomd.xml.asc` and exports the signing key's
public key as `<origin>.asc`. It needs `createrepo_c` on the host, and `gpg`
when signing.

To register the repository automatically, pass `dnf` when building the `.rpm`.
The package then ships the repo's public key and, on install, writes a `.repo`
with `repo_gpgcheck=1` pointing at it. A `%postun` removes it on uninstall.

```js
await packager({
  format: "rpm",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  outDir: "./dist",
  license: "MIT",
  dnf: { url: "https://example.com/dnf", key: "./dist/dnf/demo.asc" },
});
```

Otherwise a user adds the repository by hand with a `.repo` file. With a signed
repository, set `repo_gpgcheck=1` and point `gpgkey` at the exported key:

```ini
[demo]
name=Demo
baseurl=https://example.com/dnf
enabled=1
gpgcheck=0
repo_gpgcheck=1
gpgkey=https://example.com/dnf/demo.asc
```

```sh
sudo curl -o /etc/yum.repos.d/demo.repo https://example.com/demo.repo
sudo dnf upgrade demo
```

### Self updating AppImages

Set `publish` to where releases are uploaded, and `version` to the app's
version.

- an `app-update.yml` describing `publish` is embedded next to the NW.js
  executable inside the AppImage, so the running app knows where to look
- a `latest-linux.yml` update info file (`latest-linux-<arch>.yml` for
  architectures other than `x64`) with the version, file name, size and SHA-512
  of the AppImage is written next to it in `outDir`

Upload both the AppImage and the update info file to every release.
[`@nwutils/updater`](https://www.npmjs.com/package/@nwutils/updater) reads them
at runtime to check for, download and install updates.

Set `manifestKey` to a GPG key id to also sign the update info file, producing a
detached `latest-linux[-<arch>].yml.asc` next to it (also for `nsis` and `dmg`).
Upload the signature too, so the updater can verify the manifest has not been
tampered with before it trusts the version and hash. The artifact itself is
verified by its own signature (the AppImage's GPG signature, the installer's or
app's code signature).

```js
await packager({
  format: "AppImage",
  appDir: "./out",
  appName: "Demo",
  outDir: "./dist",
  version: "1.2.0",
  publish: { provider: "github", owner: "nwutils", repo: "demo" },
  // Optional: also support zsync based updaters, see below.
  updateInformation: true,
});
// ./dist/Demo-x86_64.AppImage
// ./dist/latest-linux.yml
// ./dist/Demo-x86_64.AppImage.zsync (only with updateInformation)
```

| `publish.provider` | Other keys      | The latest release is looked up at                               |
| ------------------ | --------------- | ---------------------------------------------------------------- |
| `"github"`         | `owner`, `repo` | The latest (non draft, non prerelease) GitHub release's assets   |
| `"generic"`        | `url`           | `<url>/latest-linux.yml`, with the AppImage served from `<url>/` |

`updateInformation` additionally embeds AppImage update information, for zsync
based updaters such as AppImageUpdate, `appimageupdatetool` and AppImage
managers. `true` derives it from `publish`
(`gh-releases-zsync|<owner>|<repo>|latest|<AppImage>.zsync` or
`zsync|<url>/<AppImage>.zsync`); a string is embedded as-is. It needs
`zsyncmake` (usually packaged as `zsync`) installed on the host, and the
`.zsync` file must be uploaded alongside the AppImage.

### NSIS installer

Build the application with `platform: "win"` first, then:

```js
const installerPath = await packager({
  format: "nsis",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  outDir: "./dist",
  icon: "./icon.ico",
  publisher: "ACME",
  license: "./LICENSE.txt",
});
// ./dist/Demo-x64-Setup.exe
```

The installer walks the user through a wizard and installs for the current
user only, into `%LOCALAPPDATA%\Programs\<appName>`, so it never asks for
administrator rights. It adds Start Menu and desktop shortcuts, and registers
an uninstaller in Windows' installed apps list. The uninstaller removes exactly
the files that were installed. Installing a new version first uninstalls the
previous one, matched by `appId`, and stops if that fails. If the application
is running, the installer and uninstaller ask the user to close it first;
in silent mode (`/S`) they exit with an error instead.

The installer refuses to run on Windows machines that can't run `arch`: x64
builds need x64 Windows, or ARM64 Windows 11, which emulates x64.

Run the installer with `/S` to install silently, and `/D=<dir>` (last, unquoted)
to choose the install directory.

It needs the NSIS compiler, `makensis`, installed on the host. It runs on
Linux (`apt install nsis`) and MacOS (`brew install makensis`) too, so a Windows
installer can be built from any platform. On Windows, `choco install nsis`.

### Code signing the installer

Pass `sign` to Authenticode sign the app's executable (before it is packaged, so
the installed app is signed too) and the installer:

```js
await packager({
  format: "nsis",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  outDir: "./dist",
  sign: {
    certificateFile: "./cert.p12",
    password: process.env.CSC_KEY_PASSWORD,
    timestampUrl: "http://timestamp.digicert.com",
  },
});
```

`certificateFile` is a PKCS#12 certificate (`.p12` or `.pfx`); `password`
defaults to the `CSC_KEY_PASSWORD` environment variable. A `timestampUrl` keeps
the signature valid after the certificate expires. On Windows it signs with
Microsoft's `signtool`; on Linux and MacOS, with `osslsigncode`, so a Windows
build can be signed from any host. `signWindows` is also exported to sign a PE
file (`.exe`, `.dll`, `.msi`) on its own.

When `sign` is omitted, the installer is still signed if `CSC_LINK` and
`CSC_KEY_PASSWORD` are set in the environment, so CI can sign without the
certificate appearing in the build script. `CSC_LINK` is a path to the PKCS#12
certificate, or its base64 for a secret:

```sh
export CSC_LINK=$(base64 -w0 cert.p12)
export CSC_KEY_PASSWORD=...
```

### Self updating NSIS installs

Set `publish`, the same way as for [AppImages](#self-updating-appimages):

- an `app-update.yml` describing `publish` is installed next to
  `<appName>.exe`, and removed by the uninstaller
- a `latest.yml` update info file (`latest-<arch>.yml` for architectures other
  than `x64`) with the version, file name, size and SHA-512 of the installer is
  written next to it in `outDir`

```js
await packager({
  format: "nsis",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  outDir: "./dist",
  publish: { provider: "github", owner: "nwutils", repo: "demo" },
});
// ./dist/Demo-x64-Setup.exe
// ./dist/latest.yml
```

Upload both the installer and `latest.yml` to every release.
[`@nwutils/updater`](https://www.npmjs.com/package/@nwutils/updater)'s
`NsisUpdater` downloads the new installer, checks it, and runs it with
`/S /UPDATE`. With `/UPDATE`, the installer waits up to 60 seconds for the
running application to exit instead of asking the user to close it, updates it
silently, and starts the new version. Because it installs for the current user,
updating never asks for administrator rights.

### MSIX

Build the application with `platform: "win"` first, then, on a Windows host with
the Windows SDK installed:

```js
const msixPath = await packager({
  format: "msix",
  appDir: "./out",
  appName: "Demo",
  version: "1.2.0",
  outDir: "./dist",
  publisher: "CN=Example Corp",
  logo: "./logo.png",
  sign: {
    certificateFile: "./cert.p12",
    password: process.env.CSC_KEY_PASSWORD,
  },
});
// ./dist/Demo-x64.msix
```

It writes an `AppxManifest.xml` for a full-trust desktop app and packs it with
the SDK's `makeappx`, so it needs `makeappx` (and, to sign, `signtool`) on the
host - the way the DMG packager needs MacOS. `publisher` is the package's
`Identity` publisher and **must equal the signing certificate's subject**, or
Windows refuses to install the package. `logo` is a square `.png` used for the
package and tile images. An MSIX must be signed to install: pass `sign`, as for
the NSIS installer.

### DMG

Build the application with `platform: "osx"` first, then, on a MacOS host:

```js
const dmgPath = await packager({
  format: "dmg",
  appDir: "./out",
  appName: "Demo",
  arch: "arm64",
  outDir: "./dist",
  signIdentity: "Developer ID Application: ACME (TEAMID)",
});
// ./dist/Demo-arm64.dmg
```

The DMG holds the app next to a link to `/Applications`, so users install it by
dragging the app onto the link. It is made with `hdiutil`, and the app is signed
with `codesign` when `signIdentity` is set (`"-"` signs ad-hoc). Both are part
of MacOS, so DMGs are built on a MacOS host. Notarize the DMG afterwards, eg.
with `xcrun notarytool submit --wait` and `xcrun stapler staple`, so Gatekeeper
lets users open it.

### Self updating DMGs

Set `publish` and `version`. Updates don't use the DMG:

- an `app-update.yml` describing `publish` is added to the app's
  `Contents/Resources`
- a `<appName>-<arch>-mac.zip` of the app, made with `ditto` so permissions,
  symbolic links and the signature survive, is written next to the DMG
- a `latest-mac.yml` update info file (`latest-mac-<arch>.yml` for
  architectures other than `x64`) describing the zip is written next to it

```js
await packager({
  format: "dmg",
  appDir: "./out",
  appName: "Demo",
  arch: "arm64",
  outDir: "./dist",
  version: "1.2.0",
  signIdentity: "Developer ID Application: ACME (TEAMID)",
  publish: { provider: "github", owner: "nwutils", repo: "demo" },
});
// ./dist/Demo-arm64.dmg
// ./dist/Demo-arm64-mac.zip
// ./dist/latest-mac-arm64.yml
```

Upload all three to every release.
[`@nwutils/updater`](https://www.npmjs.com/package/@nwutils/updater)'s
`MacUpdater` downloads the zip, checks it, swaps it in for the running app and
restarts it. Adding `app-update.yml` changes the app, so sign it here with
`signIdentity` rather than before packaging. A signed app only accepts updates
signed by the same team.

### Signing and notarizing MacOS apps

> [!WARNING]
> `signMac` and `notarizeMac` are experimental and may change or be removed in
> a minor release.

`dmg`'s `signIdentity` signs the whole bundle with `codesign --deep`, which is
enough for a simple app but signs in the wrong order and can't give the nested
helper apps their own entitlements. `signMac` signs a NW.js app the way Apple
expects: the framework and helper apps inside `Contents/Frameworks` first, then
the main app, each with the hardened runtime and the entitlements it needs. Run
it on a MacOS host before packaging (or, with `dmg`'s `publish` set, sign the
staged app from `dmg` instead, since `publish` changes the bundle after
signing):

```js
import { signMac, notarizeMac } from "@nwutils/packager";

await signMac({
  appDir: "./out",
  appName: "Demo",
  signIdentity: "Developer ID Application: ACME (TEAMID)",
  entitlements: "./build/entitlements.mac.plist",
});
```

A NW.js app runs Chromium, which needs a JIT entitlement under the hardened
runtime, so the entitlements plist should grant at least:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
</dict></plist>
```

Notarization uploads a signed `.dmg`, `.pkg` or `.zip` to Apple, which checks
it is signed with a Developer ID identity and the hardened runtime, then issues
a ticket `notarizeMac` staples to it so Gatekeeper accepts the app offline. Pass
either the App Store Connect API key trio or the Apple ID trio:

```js
await notarizeMac({
  file: "./dist/Demo-arm64.dmg",
  apiKey: "./AuthKey_ABCD1234.p8",
  apiKeyId: "ABCD1234",
  apiIssuer: "aaaa-bbbb-cccc-dddd",
});
```

`codesign` is part of MacOS; `notarytool` and `stapler` ship with Xcode. A
notarization credential can't be checked without a paid Apple Developer account,
so CI only exercises signing, against a self-signed identity.

### Publishing

Packaging writes the artifact and its update info files locally; `publish`
uploads them to where releases are served, as a separate step. Package first,
then publish the resulting files:

```js
import { publish } from "@nwutils/packager";

await publish({
  files: ["./dist/Demo-x86_64.AppImage", "./dist/latest-linux.yml"],
  publish: { provider: "github", owner: "nwutils", repo: "demo" },
  version: "1.2.0",
});
```

For the `"github"` provider it creates (or reuses) the release tagged
`v<version>` and uploads each file as an asset, replacing one of the same name.
The token comes from `options.token` or the `GH_TOKEN` / `GITHUB_TOKEN`
environment variable. For the `"generic"` provider it `PUT`s each file to
`<url>/<name>`, so the server must accept `PUT` (eg. WebDAV or an object store).

## API Reference

### `packager({ format, ...options })`

| Name   | Type                                                        | Description                                                                      |
| ------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| format | `"AppImage" \| "deb" \| "rpm" \| "msix" \| "nsis" \| "dmg"` | Which packager to run. `"AppImage"`, `"nsis"` and `"dmg"` are implemented today. |
| ...    | -                                                           | The remaining options are passed through to the packager for `format` as-is.     |

Resolves with the path to the resulting packaged artifact.

### `appImage(options)`

Options

| Name              | Type                         | Description                                                                                                                                                   |
| ----------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| appDir            | `string`                     | Path to a built NW.js Linux application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "linux"`                                              |
| appName           | `string`                     | Name of the application. Must match the `app.name` value used to build `appDir`. Must not contain `/` or control characters                                   |
| icon              | `string`                     | Path to a `.png` or `.svg` icon. Defaults to the `Icon` value read from `<appDir>/<appName>.desktop`                                                          |
| arch              | `"ia32" \| "x64" \| "arm64"` | Target architecture. Defaults to the host architecture                                                                                                        |
| outDir            | `string`                     | Directory the resulting `.AppImage` file is written to. Defaults to the parent directory of `appDir`                                                          |
| cacheDir          | `string`                     | Directory used to cache the downloaded `appimagetool` binary. Defaults to `"./cache"`                                                                         |
| cache             | `boolean`                    | If true, reuse a cached `appimagetool` binary. Otherwise redownload it. Defaults to `true`                                                                    |
| appImageToolUrl   | `string`                     | Base URL `appimagetool-<arch>.AppImage` is downloaded from. Defaults to the `AppImage/appimagetool` "continuous" release. Must be https, except for localhost |
| sign              | `boolean`                    | If true, embed a GPG signature in the AppImage. Defaults to `false`                                                                                           |
| signKey           | `string`                     | ID of the GPG key to sign with. Defaults to `gpg`'s default secret key. Requires `sign: true`                                                                 |
| version           | `string`                     | Version of the application. Required with `publish`                                                                                                           |
| publish           | `PublishOptions`             | Where releases are published. Embeds `app-update.yml` and writes `latest-linux[-<arch>].yml` to `outDir`                                                      |
| updateInformation | `boolean \| string`          | AppImage zsync update information. `true` derives it from `publish`. Requires `zsyncmake` on the host                                                         |

Resolves with the path to the resulting `.AppImage` file.

### `nsis(options)`

Options

| Name              | Type                         | Description                                                                                                           |
| ----------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| appDir            | `string`                     | Path to a built NW.js Windows application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "win"`      |
| appName           | `string`                     | Name of the application. Must match the `app.name` value used to build `appDir`. Must be a valid Windows file name    |
| version           | `string`                     | Version of the application, eg. `"1.2.0"`. Required                                                                   |
| arch              | `"ia32" \| "x64" \| "arm64"` | Architecture `appDir` was built for. Defaults to the host architecture                                                |
| outDir            | `string`                     | Directory the resulting `<appName>-<arch>-Setup.exe` file is written to. Defaults to the parent directory of `appDir` |
| icon              | `string`                     | Path to a `.ico` icon for the installer and uninstaller. Defaults to NSIS' own icon                                   |
| appId             | `string`                     | Name of the registry key the installation is recorded under. Defaults to `appName`. Keep it the same across releases  |
| publisher         | `string`                     | Publisher shown in Windows' installed apps list                                                                       |
| copyright         | `string`                     | Copyright notice written into the installer's version information                                                     |
| license           | `string`                     | Path to a `.txt` or `.rtf` license file the user has to accept                                                        |
| desktopShortcut   | `boolean`                    | If true, create a desktop shortcut. Defaults to `true`                                                                |
| startMenuShortcut | `boolean`                    | If true, create a Start Menu shortcut. Defaults to `true`                                                             |
| makensisPath      | `string`                     | Path to the NSIS compiler. Defaults to `makensis` on the `PATH`                                                       |
| publish           | `PublishOptions`             | Where releases are published. Installs `app-update.yml` and writes `latest[-<arch>].yml` to `outDir`                  |

Resolves with the path to the resulting installer `.exe` file.

### `dmg(options)`

Options

| Name         | Type               | Description                                                                                                                         |
| ------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| appDir       | `string`           | Path to a built NW.js MacOS application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "osx"`                      |
| appName      | `string`           | Name of the application. Must match the `app.name` value used to build `appDir`: the bundle is expected at `<appDir>/<appName>.app` |
| arch         | `"x64" \| "arm64"` | Architecture `appDir` was built for. Defaults to the host architecture                                                              |
| outDir       | `string`           | Directory the resulting `<appName>-<arch>.dmg` file is written to. Defaults to the parent directory of `appDir`                     |
| volumeName   | `string`           | Name of the volume the DMG mounts as. Defaults to `appName`                                                                         |
| signIdentity | `string`           | Code signing identity to sign the app with, or `"-"` to sign ad-hoc. Not signed by default                                          |
| version      | `string`           | Version of the application. Required with `publish`                                                                                 |
| publish      | `PublishOptions`   | Where releases are published. Adds `app-update.yml` and writes `<appName>-<arch>-mac.zip` and `latest-mac[-<arch>].yml` to `outDir` |
| hdiutilPath  | `string`           | Path to `hdiutil`. Defaults to `hdiutil` on the `PATH`                                                                              |
| dittoPath    | `string`           | Path to `ditto`. Defaults to `ditto` on the `PATH`                                                                                  |
| codesignPath | `string`           | Path to `codesign`. Defaults to `codesign` on the `PATH`                                                                            |

Resolves with the path to the resulting `.dmg` file.

## Contributing

### External contributor

- Use Node.js standard libraries whenever possible.
- Prefer to use syncronous APIs over modern APIs which have been introduced in later versions.

### Maintainer

- npm trusted publishing is used for releases
- a package is released when a maintainer creates a release note for a specific version
