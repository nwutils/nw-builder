# @nwutils/builder

[![npm](https://img.shields.io/npm/v/@nwutils/builder/latest)](https://www.npmjs.com/package/@nwutils/builder/v/latest)

Build NW.js applications for Linux, MacOS and Windows.

## Getting Started

1. `npm i` to install third party dependencies

## Usage

```js
import build from "@nwutils/builder";

await build({
  version: "0.115.0",
  flavor: "normal",
  platform: "linux",
  arch: "x64",
  srcDir: "./src",
  cacheDir: "./cache",
  outDir: "./out",
  app: {
    name: "Demo",
  },
  glob: true,
  managedManifest: false,
  nativeAddon: false,
  compile: [],
  zip: false,
  // The release info is from https://nwjs.io/versions.json
  releaseInfo: {
    ...,
    components: {
      "node": "26.7.0",
      "chromium": "152.0.7977.42"
    },
  },
});
```

## Native addons

> [!WARNING]
> Experimental: `nativeAddon` may change or be removed in a minor release.

Get the Node headers with `@nwutils/getter`'s `nativeAddon: true` first. With `nativeAddon: true`, the builder then runs `npm rebuild` in the built app's `node_modules` against the headers in `cacheDir`, so native addons are compiled for NW.js instead of the host Node.js. It needs NW.js 0.111.3 or later, and the target platform must match the host; otherwise the rebuild is skipped with a warning. To check the addons load, run the built app in a ChromeDriver session in CI.

## Compile JS with nwjc

> [!WARNING]
> Experimental: `compile` may change or be removed in a minor release.

`compile` lists JS files in the app, relative to its root, to compile with the SDK's `nwjc`, as in [Protect JavaScript Source Code](https://docs.nwjs.io/For%20Users/Advanced/Protect%20JavaScript%20Source%20Code/). Each `secret.js` becomes `secret.bin` and the source is left out, so the app can still ship the normal flavor.

A `.mjs` file is compiled as an ES module and a `.cjs` as a script. For a `.js` file, set `module` to say which it is (it defaults to a script). A module is loaded with `win.evalNWBinModule()`, a script with `win.evalNWBin()`.

```javascript
build({
  // ...
  compile: ["app.cjs", "lib.mjs", { path: "secret.js", module: true }],
});
```

Load them in the app:

```html
<script>
  nw.Window.get().evalNWBin(null, "secret.bin");
  nw.Window.get().evalNWBinModule(null, "lib.bin", "lib.js");
</script>
<script type="module">
  const lib = await import("./lib.js");
</script>
```

The NW.js SDK of the same version must be in `cacheDir`, eg. got with `@nwutils/getter`'s `flavor: "sdk"`. Compiled code only runs on the NW.js version, platform and arch it was compiled with, so the target must match the host; otherwise the build throws instead of shipping the sources.

## Managed manifest

With `managedManifest`, the built app is prepared for distribution: `devDependencies` are dropped from the manifest, development files are left out (only what `npm` would publish, per the manifest's `files` or `.npmignore`), and production dependencies are installed with the manifest's `packageManager`.

> [!NOTE]
> If the manifest has a `files` allowlist, list the app's runtime files in it, or they are treated as development files and left out.

## API Reference

Options

| Name            | Type                                      | Description                                                                                               |
| --------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| version         | `string \| "latest" \| "stable" \| "lts"` | Runtime version                                                                                           |
| flavor          | `"normal" \| "sdk"`                       | Build flavor                                                                                              |
| platform        | `"linux" \| "osx" \| "win"`               | Target platform                                                                                           |
| arch            | `"ia32" \| "x64" \| "arm64"`              | Target architecture                                                                                       |
| srcDir          | `string`                                  | Source directory                                                                                          |
| cacheDir        | `string`                                  | Directory the target NW.js runtime is cached in (populated ahead of time by `@nwutils/getter`)            |
| outDir          | `string`                                  | Directory to write the built application to                                                               |
| app             | `object`                                  | Platform specific app metadata - see the `nw-builder` docs for the full shape per platform                |
| glob            | `boolean`                                 | If true, `srcDir` is resolved via file globbing rather than copied as-is                                  |
| managedManifest | `boolean \| string \| object`             | Managed manifest mode                                                                                     |
| nativeAddon     | `boolean`                                 | Experimental. Rebuild Node native addons in the app's `node_modules` against NW.js 0.111.3 or later       |
| compile         | `(string \| { path, module })[]`          | Experimental. JS files to compile with `nwjc`, leaving out their sources                                  |
| zip             | `false \| "zip" \| "tar" \| "tgz"`        | Compress the built application                                                                            |
| releaseInfo     | `object`                                  | Version specific release metadata for the target runtime, e.g. `releaseInfo.components.chromium` on MacOS |

## Contributing

### External contributor

- Use Node.js standard libraries whenever possible.
- Prefer to use syncronous APIs over modern APIs which have been introduced in later versions.

### Maintainer

- npm Trusted Publishing with OIDC is used for releases
- A package is released when a maintainer creates a release note for a specific version
