import child_process from "node:child_process";
import console from "node:console";
import fs from "node:fs";
import path from "node:path";

import bld from "@nwutils/builder";
import get from "@nwutils/getter";
import pkg from "@nwutils/packager";
import run from "@nwutils/runner";

import util from "./util.js";

/**
 * @typedef {object} Options Configuration options
 * @property {"get" | "run" | "build" | "package"} [mode="build"]                            Choose between get, run, build or package mode (package mode is experimental)
 * @property {"latest" | "stable" | string}        [version="latest"]                        Runtime version
 * @property {"normal" | "sdk"}                    [flavor="normal"]                         Runtime flavor
 * @property {"linux" | "osx" | "win"}             [platform]                                Host platform
 * @property {"ia32" | "x64" | "arm64"}            [arch]                                    Host architecture
 * @property {"https://dl.nwjs.io" | string}       [downloadUrl="https://dl.nwjs.io"]        Download server
 * @property {"https://nwjs.io/versions.json" | string} [manifestUrl="https://nwjs.io/versions.json"] Versions manifest URI, https or file path
 * @property {"./cache" | string}                  [cacheDir="./cache"]                      Directory to cache NW binaries
 * @property {string | string[]}                   [srcDir="./"]                             File paths to application code
 * @property {"./out" | string}                    [outDir="./out"]                          Directory to store build artifacts
 * @property {string}                              [pkgDir]                                  Directory to store packages, used in package mode. Defaults to the parent of `outDir`. Must not be `outDir` or inside it.
 * @property {import("./util.js").AppOptions}      [app]                                     Refer to Linux/Windows Specific Options under Getting Started in the docs
 * @property {boolean}                             [cache=true]                              If true the existing cache is used. Otherwise it removes and redownloads it.
 * @property {boolean}                             [ffmpeg=false]                            If true the chromium ffmpeg is replaced by community version
 * @property {boolean}                             [glob=true]                               If true file globbing is enabled when parsing srcDir.
 * @property {"error" | "warn" | "info" | "debug"} [logLevel="info"]                         Specify level of logging.
 * @property {boolean}                             [shaSum = true]                           If true, shasum is enabled. Otherwise, disabled.
 * @property {boolean | "zip" | "tar" | "tgz"}     [zip=false]                               If true, "zip", "tar" or "tgz" the outDir directory is compressed.
 * @property {boolean | string | Record<string, unknown>} [managedManifest = false]           Managed manifest mode
 * @property {boolean}                             [nativeAddon = false]                     Get Node headers. Experimental: in build and package mode, also rebuild Node native addons against NW.js 0.111.3 or later.
 * @property {import("@nwutils/builder").CompileEntry[]} [compile = []]                       Experimental. JS files in the app to compile with `nwjc`, used in build and package mode. The SDK is got to compile them, and the app still ships the chosen `flavor`.
 * @property {boolean}                             [cli=false]                               If true the CLI is used to parse options. This option is used internally.
 * @property {string[]}                            [argv = []]                               CLI arguments passed to the NW.js process in run mode
 * @property {"AppImage" | "deb" | "rpm" | "msix" | "nsis" | "dmg"} [format]                  Experimental. Packaged output format, used in package mode. Defaults to `"AppImage"` on Linux, `"nsis"` on Windows and `"dmg"` on MacOS. Only `"AppImage"`, `"deb"`, `"rpm"`, `"nsis"` and `"dmg"` are implemented today - `"msix"` is not implemented yet.
 * @property {boolean}                             [sign=false]                              If true, embed a GPG signature in the AppImage, used in package mode.
 * @property {string}                              [signKey]                                 ID of the GPG key to sign the AppImage with, used in package mode. Requires `sign`.
 * @property {import("@nwutils/packager").PublishOptions} [publish]                         Experimental. Where releases are published, used in package mode. Makes the AppImage, NSIS installation or DMG app self updatable with `@nwutils/updater`.
 * @property {boolean | string}                    [updateInformation]                       Experimental. AppImage zsync update information, used in package mode. `true` derives it from `publish`.
 * @property {string}                              [manifestKey]                             Experimental. GPG key id to sign the update info file with, used in package mode.
 * @property {import("./util.js").DmgOptions}      [dmg]                                     Experimental. DMG options, used in package mode. Build on a MacOS host. With `publish`, the version comes from `app.CFBundleShortVersionString`.
 * @property {import("./util.js").NsisOptions}     [nsis]                                    Experimental. NSIS installer options, used in package mode. The installer's version, publisher, copyright and `.ico` icon come from `app`.
 */

/**
 * Main module exported.
 * @async
 * @function
 * @param  {Options}       options  Options
 * @returns {Promise<child_process.ChildProcess | string | null | undefined>} - Returns the NW.js process in run mode, the path to the packaged artifact in package mode, otherwise returns `undefined`.
 */
async function nwbuild(options) {
  let built;
  let releaseInfo;
  /** @type {{path: string, json: import("./util.js").PackageManifest | undefined}} */
  let manifest = {
    path: "",
    json: undefined,
  };

  try {
    /* Parse options */
    options = /** @type {Options} */ (
      await util.parse(options, manifest.json ?? {})
    );
    util.log("debug", "info", "Parse initial options");

    util.log("debug", "info", "Get node manifest...");
    manifest = await util.getNodeManifest({
      srcDir: /** @type {string | string[]} */ (options.srcDir),
      glob: /** @type {boolean} */ (options.glob),
    });
    if (typeof manifest.json?.nwbuild === "object") {
      options = { ...options, ...manifest.json.nwbuild };
    }

    util.log(
      "info",
      /** @type {"debug" | "error" | "info" | "warn"} */ (options.logLevel),
      "Parse final options using node manifest",
    );
    const resolved = /** @type {Required<Options>} */ (
      await util.parse(options, manifest.json ?? {})
    );
    util.log(
      "debug",
      resolved.logLevel,
      `Manifest: ${manifest.path}\n${manifest.json}\n`,
    );

    built = fs.existsSync(resolved.cacheDir);
    if (built === false) {
      await fs.promises.mkdir(resolved.cacheDir, { recursive: true });
    }

    if (resolved.mode === "build") {
      built = fs.existsSync(resolved.outDir);
      if (built === false) {
        await fs.promises.mkdir(resolved.outDir, { recursive: true });
      }
    }

    /* Validate options.version to get the version specific release info */
    util.log("info", resolved.logLevel, "Get version specific release info...");
    releaseInfo = await util.getReleaseInfo(
      resolved.version,
      resolved.platform,
      resolved.arch,
      resolved.cacheDir,
      resolved.manifestUrl,
    );
    util.log(
      "debug",
      resolved.logLevel,
      `Release info:\n${JSON.stringify(releaseInfo, null, 2)}\n`,
    );

    util.log("info", resolved.logLevel, "Validate options.* ...");
    await util.validate(resolved, releaseInfo);
    util.log(
      "debug",
      resolved.logLevel,
      `Options:\n${JSON.stringify(resolved, null, 2)}`,
    );

    /* Remove leading "v" from version string */
    resolved.version = /** @type {import("./util.js").ReleaseInfo} */ (
      releaseInfo
    ).version.slice(1);

    util.log(
      "info",
      resolved.logLevel,
      "Getting NW.js and related binaries...",
    );
    await get({
      version: resolved.version,
      flavor: resolved.flavor,
      platform: resolved.platform,
      arch: resolved.arch,
      downloadUrl: /** @type {"https://dl.nwjs.io"} */ (resolved.downloadUrl),
      manifestUrl: /** @type {"https://nwjs.io/versions.json"} */ (
        resolved.manifestUrl
      ),
      cacheDir: resolved.cacheDir,
      cache: resolved.cache,
      ffmpeg: resolved.ffmpeg,
      nativeAddon: resolved.nativeAddon,
      shaSum: resolved.shaSum,
    });

    /* Only the SDK ships `nwjc`, so get it too when a normal build is compiled. */
    if (
      (resolved.mode === "build" || resolved.mode === "package") &&
      (resolved.compile ?? []).length > 0 &&
      resolved.flavor !== "sdk"
    ) {
      await get({
        version: resolved.version,
        flavor: "sdk",
        platform: resolved.platform,
        arch: resolved.arch,
        downloadUrl: /** @type {"https://dl.nwjs.io"} */ (resolved.downloadUrl),
        manifestUrl: /** @type {"https://nwjs.io/versions.json"} */ (
          resolved.manifestUrl
        ),
        cacheDir: resolved.cacheDir,
        cache: resolved.cache,
        /* `nwjc` needs neither, and the first `get` already handled them. */
        ffmpeg: false,
        nativeAddon: false,
        shaSum: resolved.shaSum,
      });
    }

    if (resolved.mode === "get") {
      // Do nothing else since we have already downloaded the binaries.
      return undefined;
    }

    if (resolved.mode === "run") {
      util.log("info", resolved.logLevel, "Running NW.js in run mode...");
      if (resolved.glob) {
        throw new Error(
          "Glob option is not supported when mode is set to run.",
        );
      }
      const nwProcess = await run({
        version: resolved.version,
        flavor: resolved.flavor,
        platform: resolved.platform,
        arch: resolved.arch,
        srcDir: /** @type {string} */ (resolved.srcDir),
        cacheDir: resolved.cacheDir,
        argv: resolved.argv,
      });
      return nwProcess;
    } else if (resolved.mode === "build" || resolved.mode === "package") {
      util.log(
        "info",
        resolved.logLevel,
        `Build a NW.js application for ${resolved.platform} ${resolved.arch}...`,
      );
      await bld({
        version: resolved.version,
        flavor: resolved.flavor,
        platform: resolved.platform,
        arch: resolved.arch,
        manifestUrl: resolved.manifestUrl,
        srcDir: /** @type {string} */ (resolved.srcDir),
        cacheDir: resolved.cacheDir,
        outDir: resolved.outDir,
        app: /** @type {import("@nwutils/builder").LinuxRc | import("@nwutils/builder").WinRc | import("@nwutils/builder").OsxRc} */ (
          util.builderApp(resolved)
        ),
        glob: resolved.glob,
        managedManifest: resolved.managedManifest,
        /* The getter above got the Node headers the builder rebuilds against. */
        nativeAddon: resolved.nativeAddon,
        /* The SDK got above compiles these. */
        compile: resolved.compile,
        zip: resolved.zip,
        releaseInfo: releaseInfo,
      });
      util.log(
        "info",
        resolved.logLevel,
        `Appliction is available at ${path.resolve(resolved.outDir)}`,
      );

      if (resolved.mode === "package") {
        util.log(
          "info",
          resolved.logLevel,
          `Packaging NW.js application as ${resolved.format}...`,
        );
        let packagePath;
        if (resolved.format === "nsis") {
          const nsisOptions = util.nsisOptions(resolved);
          if (resolved.app.icon && nsisOptions.icon === undefined) {
            util.log(
              "warn",
              resolved.logLevel,
              `The installer uses NSIS' default icon, since options.app.icon isn't a .ico file: ${resolved.app.icon}`,
            );
          }
          packagePath = await pkg({
            format: resolved.format,
            appDir: resolved.outDir,
            outDir: resolved.pkgDir,
            appName: resolved.app.name,
            arch: resolved.arch,
            ...nsisOptions,
          });
        } else if (resolved.format === "deb") {
          packagePath = await pkg({
            format: resolved.format,
            appDir: resolved.outDir,
            outDir: resolved.pkgDir,
            appName: resolved.app.name,
            arch: resolved.arch,
            ...util.debOptions(resolved, manifest.json),
          });
        } else if (resolved.format === "rpm") {
          packagePath = await pkg({
            format: resolved.format,
            appDir: resolved.outDir,
            outDir: resolved.pkgDir,
            appName: resolved.app.name,
            arch: resolved.arch,
            ...util.rpmOptions(resolved, manifest.json),
          });
        } else if (resolved.format === "dmg") {
          packagePath = await pkg({
            format: resolved.format,
            appDir: resolved.outDir,
            outDir: resolved.pkgDir,
            appName: resolved.app.name,
            arch: resolved.arch,
            ...util.dmgOptions(resolved),
          });
        } else {
          packagePath = await pkg({
            format: resolved.format,
            appDir: resolved.outDir,
            outDir: resolved.pkgDir,
            appName: resolved.app.name,
            icon: resolved.app.icon,
            arch: resolved.arch,
            cacheDir: resolved.cacheDir,
            cache: resolved.cache,
            sign: resolved.sign,
            signKey: resolved.signKey,
            version: manifest.json?.version,
            publish: resolved.publish,
            updateInformation: resolved.updateInformation,
            manifestKey: resolved.manifestKey,
            protocols: /** @type {string[] | undefined} */ (
              resolved.app.protocols
            ),
          });
        }
        util.log(
          "info",
          resolved.logLevel,
          `Package is available at ${packagePath}`,
        );
        return packagePath;
      }
    }
  } catch (error) {
    console.error(error);
    throw error;
  }

  return undefined;
}

export default nwbuild;
