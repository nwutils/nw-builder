import console from "node:console";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import process from "node:process";
import url from "node:url";

import { validateProtocols } from "@nwutils/builder";
import { desktopExecArg } from "@nwutils/packager";
import * as GlobModule from "glob";

/**
 * Linux/Windows/OSX specific application configuration. Every property maps
 * to a `LinuxRc`/`WinRc`/`OsxRc` field from `@nwutils/builder`, kept optional
 * here since which ones are required depends on `options.platform` - that is
 * checked at runtime by `validate()`.
 * @typedef  {object}   AppOptions
 * @property {string}   [name]                            Name of the application
 * @property {string}   [icon]                             Path to icon file
 * @property {string[] | string} [protocols]               Experimental. Custom URL schemes the app handles, eg. `["myapp"]`. A comma separated string from the CLI is split into a list.
 * @property {string}   [genericName]                      Generic name of the application
 * @property {boolean}  [noDisplay]                        If true the application is not displayed
 * @property {string}   [comment]                          Tooltip for the entry
 * @property {string | boolean} [hidden]                   Whether the entry is hidden
 * @property {string[]} [onlyShowIn]                       Desktop environments that should display this entry
 * @property {string[]} [notShowIn]                        Desktop environments that should not display this entry
 * @property {boolean}  [dBusActivatable]                  If true D-Bus activation is supported
 * @property {string}   [tryExec]                          Executable used to determine if the program is installed
 * @property {string}   [exec]                             Program to execute, possibly with arguments
 * @property {string}   [path]                             Working directory to run the program in
 * @property {boolean}  [terminal]                         Whether the program runs in a terminal window
 * @property {string[]} [actions]                          Identifiers for application actions
 * @property {string[]} [mimeType]                         MIME type(s) supported by this application
 * @property {string[]} [categories]                       Menu categories the entry should be shown in
 * @property {string[]} [implements]                       Interfaces this application implements
 * @property {string[]} [keywords]                         Additional strings used to describe this entry
 * @property {boolean}  [startupNotify]                    Whether the application supports startup notification
 * @property {string}   [startupWMClass]                   WM class or WM name hint the application maps
 * @property {boolean}  [prefersNonDefaultGPU]             If true prefers running on a discrete GPU
 * @property {string}   [singleMainWindow]                 If true the application has a single main window
 * @property {string}   [version]                          Version of the application
 * @property {string}   [comments]                         Additional diagnostic information
 * @property {string}   [company]                          Company that produced the file
 * @property {string}   [fileDescription]                  File description presented to users
 * @property {string}   [fileVersion]                      Version number of the file
 * @property {string}   [internalName]                     Internal name of the file
 * @property {string}   [legalCopyright]                   Copyright notices that apply to the file
 * @property {string}   [legalTrademark]                   Trademarks that apply to the file
 * @property {string}   [originalFilename]                 Original name of the file
 * @property {string}   [privateBuild]                     Information about a private build
 * @property {string}   [productName]                      Name of the product the file is distributed with
 * @property {string}   [productVersion]                   Version of the product the file is distributed with
 * @property {string}   [specialBuild]                     How this build differs from the standard version
 * @property {number}   [languageCode]                     Language identifier (LCID) of the file
 * @property {"asInvoker" | "highestAvailable" | "requireAdministrator"} [requestedExecutionLevel] Experimental. Privileges the app asks Windows for when it starts
 * @property {string}   [LSApplicationCategoryType]        App Store category
 * @property {string}   [CFBundleIdentifier]               Unique bundle identifier, usually reverse DNS
 * @property {string}   [CFBundleName]                     User-visible short name for the bundle
 * @property {string}   [CFBundleDisplayName]              User-visible name for the bundle
 * @property {string}   [CFBundleSpokenName]                Replacement app name for text-to-speech
 * @property {string}   [CFBundleShortVersionString]       Release or version number of the bundle
 * @property {string}   [CFBundleVersion]                  Build version that identifies a bundle iteration
 * @property {string}   [NSHumanReadableCopyright]         Human-readable copyright notice
 * @property {string}   [NSLocalNetworkUsageDescription]   Why the app needs local network access
 * @property {boolean}  [LSFileQuarantineEnabled]          Whether files this app creates are quarantined
 */

/**
 * Minimal shape of the `package.json` fields read while resolving options.
 * @typedef  {object}          PackageManifest
 * @property {string}          [name]         Package name
 * @property {string}          [version]      Package version
 * @property {string}          [author]       Package author
 * @property {string}          [description]  Package description
 * @property {string}          [homepage]     Project homepage URL
 * @property {string}          [license]      Package license, eg. an SPDX identifier
 * @property {{icon?: string}} [window]       NW.js manifest `window` configuration
 * @property {object}          [nwbuild]      `nwbuild` options embedded in the manifest
 */

/**
 * Version specific NW.js release metadata, as found in the `versions` array
 * of the manifest at `manifestUrl`.
 * @typedef  {object}   ReleaseInfo
 * @property {string}   version  NW.js version, eg. `"v0.115.0"`
 * @property {string[]} flavors  Flavors this release is published for
 * @property {string[]} files    Supported `<platform>-<arch>` combinations
 */

/**
 * The versions manifest NW.js releases are published to.
 * @typedef  {object}        VersionsManifest
 * @property {string}        latest    Latest published version
 * @property {string}        stable    Latest stable version
 * @property {string}        lts       Latest LTS version
 * @property {ReleaseInfo[]} versions  Every published release
 */

/**
 * `nwbuild` options, partially or fully resolved. Every field is optional
 * and loosely typed as supplied by the caller or CLI (eg. `cache` may arrive
 * as the string `"true"`) - `parse()` normalizes them in place.
 * @typedef  {object}                                                Options
 * @property {"get" | "run" | "build" | "package"}                  [mode]             Choose between get, run, build or package mode (package mode is experimental)
 * @property {string}                                                [version]          Runtime version
 * @property {"normal" | "sdk"}                                      [flavor]           Runtime flavor
 * @property {"linux" | "osx" | "win"}                               [platform]         Host platform
 * @property {"ia32" | "x64" | "arm64"}                              [arch]             Host architecture
 * @property {string}                                                [downloadUrl]      Download server
 * @property {string}                                                [manifestUrl]      Versions manifest URI
 * @property {string}                                                [cacheDir]         Directory to cache NW binaries
 * @property {boolean | string}                                      [cache]            If true the existing cache is used
 * @property {boolean | string}                                      [ffmpeg]           If true the community ffmpeg is used
 * @property {"error" | "warn" | "info" | "debug"}                  [logLevel]          Specify level of logging
 * @property {boolean | string}                                      [shaSum]           If true, shasum is enabled
 * @property {boolean | string}                                      [nativeAddon]      Get Node native addons
 * @property {import("@nwutils/builder").CompileEntry[]}             [compile]          Experimental. JS files in the app to compile with `nwjc`
 * @property {"AppImage" | "deb" | "rpm" | "msix" | "nsis" | "dmg"} [format]            Experimental. Packaged output format, used in package mode. `"deb"`, `"rpm"` and `"msix"` are not implemented yet.
 * @property {DebOptions}                                            [deb]              Experimental. Debian `.deb` package options, used in package mode
 * @property {RpmOptions}                                            [rpm]              Experimental. RPM `.rpm` package options, used in package mode
 * @property {boolean | string}                                      [sign]              If true, sign the AppImage, used in package mode
 * @property {string}                                                [signKey]           GPG key to sign the AppImage with, used in package mode
 * @property {import("@nwutils/packager").PublishOptions}            [publish]           Experimental. Where releases are published, used in package mode
 * @property {boolean | string}                                      [updateInformation] Experimental. AppImage zsync update information, used in package mode
 * @property {string}                                                [manifestKey]       Experimental. GPG key id to sign the update info file with, used in package mode
 * @property {NsisOptions}                                           [nsis]              Experimental. NSIS installer options, used in package mode
 * @property {DmgOptions}                                            [dmg]               Experimental. DMG options, used in package mode
 * @property {string[]}                                              [argv]             CLI arguments passed to the NW.js process in run mode
 * @property {boolean | string}                                      [glob]             If true file globbing is enabled when parsing srcDir
 * @property {string | string[]}                                     [srcDir]           File paths to application code
 * @property {string}                                                [outDir]           Directory to store build artifacts
 * @property {string}                                                [pkgDir]           Directory to store packages, used in package mode. Defaults to the parent of outDir
 * @property {boolean | string}                                      [zip]              If truthy, the outDir directory is compressed
 * @property {boolean | string | Record<string, unknown>}           [managedManifest]   Managed manifest mode
 * @property {AppOptions}                                            [app]              Platform specific app metadata
 * @property {boolean}                                                [cli]              If true the CLI is used to parse options
 */

/**
 * NSIS installer options that have no equivalent in `options.app`. Values
 * may arrive as strings from the CLI - `parse()` normalizes the booleans.
 * @typedef  {object}            NsisOptions
 * @property {string}            [appId]              Name of the registry key the installation is recorded under. Defaults to `app.name`. Keep it the same across releases.
 * @property {string}            [license]            Path to a `.txt` or `.rtf` license file the user has to accept.
 * @property {boolean | string}  [desktopShortcut]    If true, create a desktop shortcut. Defaults to true.
 * @property {boolean | string}  [startMenuShortcut]  If true, create a Start Menu shortcut. Defaults to true.
 * @property {string}            [makensisPath]       Path to the NSIS compiler. Defaults to `makensis` on the `PATH`.
 * @property {import("@nwutils/packager").WindowsSignOptions} [sign]  Experimental. Code sign the executable and installer with an Authenticode certificate.
 */

/**
 * The `app` options to pass to `@nwutils/builder`. On Linux, `app.exec` is a
 * path (see `parse()`), but the builder writes it into the desktop entry's
 * `Exec` as-is, where a space or other reserved character would split it into
 * several arguments: quote it the way the desktop entry spec requires.
 * @param  {Options}    options  Options after `parse()`.
 * @returns {AppOptions}          `app` options for `@nwutils/builder`.
 */
function builderApp(options) {
  const app = options.app ?? {};
  if (options.platform !== "linux" || typeof app.exec !== "string") {
    return app;
  }
  return { ...app, exec: desktopExecArg(app.exec) };
}

/**
 * Map resolved options to the options `@nwutils/packager`'s `nsis()` takes,
 * besides `appDir`, `appName` and `arch`. Installer metadata comes from the
 * Windows `options.app` values `@nwutils/builder` also writes into the
 * executable, so both agree.
 * @param  {Options}  options  Options after `parse()`.
 * @returns {{version: string, icon: string | undefined, publisher: string | undefined, copyright: string | undefined, appId: string | undefined, license: string | undefined, desktopShortcut: boolean, startMenuShortcut: boolean, makensisPath: string | undefined, sign: import("@nwutils/packager").WindowsSignOptions | undefined, manifestKey: string | undefined, publish: import("@nwutils/packager").PublishOptions | undefined, protocols: string[] | undefined}} Options for `nsis()`.
 */
function nsisOptions(options) {
  const app = options.app ?? {};
  const nsis = options.nsis ?? {};

  const version = app.productVersion ?? app.version;
  if (typeof version !== "string" || version === "") {
    throw new Error(
      'options.format "nsis" needs the application\'s version. Set "version" in package.json, or options.app.productVersion.',
    );
  }

  return {
    version,
    /* The installer icon has to be a `.ico` file, but `app.icon` is often the window's `.png` icon. */
    icon:
      typeof app.icon === "string" &&
      path.extname(app.icon).toLowerCase() === ".ico"
        ? app.icon
        : undefined,
    publisher: app.company === "" ? undefined : app.company,
    copyright: app.legalCopyright,
    appId: nsis.appId,
    license: nsis.license,
    desktopShortcut: /** @type {boolean} */ (nsis.desktopShortcut ?? true),
    startMenuShortcut: /** @type {boolean} */ (nsis.startMenuShortcut ?? true),
    makensisPath: nsis.makensisPath,
    sign: nsis.sign,
    manifestKey: options.manifestKey,
    publish: options.publish,
    /* parse() has already split a CLI string into a list. */
    protocols: /** @type {string[] | undefined} */ (app.protocols),
  };
}

/**
 * DMG options that have no equivalent in `options.app`.
 * @typedef  {object}  DmgOptions
 * @property {string}  [signIdentity]  Experimental. Code signing identity the app is signed with, or `"-"` to sign ad-hoc. Not signed by default.
 * @property {string}  [volumeName]    Name of the volume the DMG mounts as. Defaults to `app.name`.
 * @property {string}  [hdiutilPath]   Path to `hdiutil`. Defaults to `hdiutil` on the `PATH`.
 * @property {string}  [dittoPath]     Path to `ditto`. Defaults to `ditto` on the `PATH`.
 * @property {string}  [codesignPath]  Path to `codesign`. Defaults to `codesign` on the `PATH`.
 */

/**
 * Map resolved options to the options `@nwutils/packager`'s `dmg()` takes,
 * besides `appDir`, `appName` and `arch`. The version comes from the MacOS
 * `options.app` value `@nwutils/builder` also writes into `Info.plist`, so both
 * agree.
 * @param  {Options}  options  Options after `parse()`.
 * @returns {{version: string | undefined, volumeName: string | undefined, signIdentity: string | undefined, hdiutilPath: string | undefined, dittoPath: string | undefined, codesignPath: string | undefined, publish: import("@nwutils/packager").PublishOptions | undefined, manifestKey: string | undefined}} Options for `dmg()`.
 */
function dmgOptions(options) {
  const app = options.app ?? {};
  const dmg = options.dmg ?? {};

  const version = app.CFBundleShortVersionString ?? app.CFBundleVersion;
  if (
    options.publish !== undefined &&
    (typeof version !== "string" || version === "")
  ) {
    throw new Error(
      'options.format "dmg" with options.publish needs the application\'s version. Set "version" in package.json, or options.app.CFBundleShortVersionString.',
    );
  }

  return {
    version,
    volumeName: dmg.volumeName,
    signIdentity: dmg.signIdentity,
    hdiutilPath: dmg.hdiutilPath,
    dittoPath: dmg.dittoPath,
    codesignPath: dmg.codesignPath,
    publish: options.publish,
    manifestKey: options.manifestKey,
  };
}

/**
 * Debian package options that have no equivalent in `options.app` or the
 * manifest. `maintainer`, `description` and `homepage` fall back to the
 * manifest's `author`, `description` and `homepage` when not set here.
 * @typedef  {object}   DebOptions
 * @property {string}   [maintainer]   Package maintainer, as `Name <email>`. Defaults to the manifest's `author`.
 * @property {string}   [description]  Package description. Defaults to the manifest's `description`.
 * @property {string}   [homepage]     Project URL. Defaults to the manifest's `homepage`.
 * @property {string}   [section]      Archive section, for the `Section` field.
 * @property {"required" | "important" | "standard" | "optional" | "extra"} [priority] Package priority.
 * @property {string[]} [depends]      Debian package names the app depends on. Defaults to the shared libraries a NW.js app needs.
 * @property {{ url: string, key: string, suite?: string }} [apt]  Ship an apt source so the installed app updates with `apt`.
 */

/**
 * Map resolved options to the options `@nwutils/packager`'s `deb()` takes,
 * besides `appDir`, `appName` and `arch`. The version comes from the manifest,
 * and `maintainer`, `description` and `homepage` fall back to it too, so a deb
 * built from a normal npm package needs no extra configuration.
 * @param  {Options}          options   Options after `parse()`.
 * @param  {PackageManifest | undefined}  manifest  The app's `package.json`.
 * @returns {{version: string | undefined, maintainer: string | undefined, description: string | undefined, homepage: string | undefined, section: string | undefined, priority: string | undefined, depends: string[] | undefined, apt: { url: string, key: string, suite?: string } | undefined, icon: string | undefined, protocols: string[] | undefined}} Options for `deb()`.
 */
function debOptions(options, manifest) {
  const app = options.app ?? {};
  const deb = options.deb ?? {};
  return {
    version: manifest?.version,
    maintainer: deb.maintainer ?? manifest?.author,
    description: deb.description ?? manifest?.description,
    homepage: deb.homepage ?? manifest?.homepage,
    section: deb.section,
    priority: deb.priority,
    depends: deb.depends,
    apt: deb.apt,
    icon: app.icon,
    /* parse() has already split a CLI string into a list. */
    protocols: /** @type {string[] | undefined} */ (app.protocols),
  };
}

/**
 * RPM package options that have no equivalent in `options.app` or the
 * manifest. `summary`, `description`, `license` and `url` fall back to the
 * manifest's `description`, `license` and `homepage` when not set here.
 * @typedef  {object}   RpmOptions
 * @property {string}   [summary]      One line summary. Defaults to the manifest's `description`.
 * @property {string}   [description]  Package description. Defaults to `summary`.
 * @property {string}   [license]      Package license. Defaults to the manifest's `license`.
 * @property {string}   [url]          Project URL. Defaults to the manifest's `homepage`.
 * @property {string}   [release]      Package release, for the `Release` field.
 * @property {string[]} [requires]     RPM package names the app depends on. Defaults to the shared libraries a NW.js app needs.
 * @property {{ url: string, key: string }} [dnf]  Register a dnf/yum repository so the installed app updates with `dnf`.
 */

/**
 * Map resolved options to the options `@nwutils/packager`'s `rpm()` takes,
 * besides `appDir`, `appName` and `arch`. The version comes from the manifest,
 * and the metadata fields fall back to it, so an rpm built from a normal npm
 * package needs no extra configuration.
 * @param  {Options}          options   Options after `parse()`.
 * @param  {PackageManifest | undefined}  manifest  The app's `package.json`.
 * @returns {{version: string | undefined, summary: string | undefined, description: string | undefined, license: string | undefined, url: string | undefined, release: string | undefined, requires: string[] | undefined, dnf: { url: string, key: string } | undefined, icon: string | undefined, protocols: string[] | undefined}} Options for `rpm()`.
 */
function rpmOptions(options, manifest) {
  const app = options.app ?? {};
  const rpm = options.rpm ?? {};
  return {
    version: manifest?.version,
    summary: rpm.summary ?? manifest?.description,
    description: rpm.description ?? rpm.summary ?? manifest?.description,
    license: rpm.license ?? manifest?.license,
    url: rpm.url ?? manifest?.homepage,
    release: rpm.release,
    requires: rpm.requires,
    dnf: rpm.dnf,
    icon: app.icon,
    /* parse() has already split a CLI string into a list. */
    protocols: /** @type {string[] | undefined} */ (app.protocols),
  };
}

/**
 * Get manifest (array of NW release metadata) from URL.
 * @param  {string}                      manifestUrl  Versions manifest URI, https or file path
 * @returns {string | Promise<string>} - Manifest object
 */
function getManifest(manifestUrl) {
  let chunks = "";

  if (manifestUrl && manifestUrl.startsWith("file://")) {
    const filePath = url.fileURLToPath(manifestUrl);
    return fs.readFileSync(filePath, "utf-8");
  }

  return new Promise((resolve) => {
    const req = https.get(manifestUrl, (response) => {
      response.on("data", (chunk) => {
        chunks += chunk;
      });

      response.on("error", (e) => {
        console.error(e);
        resolve("");
      });

      response.on("end", () => {
        resolve(chunks);
      });
    });
    req.on("error", (e) => {
      console.error(e);
      resolve("");
    });
  });
}

/**
 * Get version specific release metadata.
 * @param  {string} version      NW version
 * @param  {string} platform     NW platform
 * @param  {string} arch         NW architecture
 * @param  {string} cacheDir     Directory to store NW binaries
 * @param  {string} manifestUrl  Versions manifest URI, https or file path
 * @returns {Promise<ReleaseInfo | undefined>}       Version specific release info
 */
async function getReleaseInfo(version, platform, arch, cacheDir, manifestUrl) {
  let releaseData = undefined;
  let manifestPath;
  if (platform === "osx" && arch === "arm64") {
    manifestPath = path.resolve(cacheDir, "manifest.mac.arm.json");
  } else {
    manifestPath = path.resolve(cacheDir, "manifest.json");
  }

  try {
    const data = await getManifest(manifestUrl);
    if (data.length) {
      await fs.promises.writeFile(manifestPath, data);
    }

    /** @type {VersionsManifest} */
    const manifest = JSON.parse(
      await fs.promises.readFile(manifestPath, "utf8"),
    );
    if (version === "latest" || version === "stable" || version === "lts") {
      // Remove leading "v" from version string
      version = manifest[version].slice(1);
    }

    releaseData = manifest.versions.find(
      (release) => release.version === `v${version}`,
    );
  } catch {
    console.error(
      "The version manifest does not exist/was not downloaded. Please try again in some time.",
    );
  }
  return releaseData;
}

/** @type {Record<"darwin" | "linux" | "win32", "linux" | "osx" | "win">} */
const PLATFORM_KV = {
  darwin: "osx",
  linux: "linux",
  win32: "win",
};

/** @type {Record<"x64" | "ia32" | "arm64", "x64" | "ia32" | "arm64">} */
const ARCH_KV = {
  x64: "x64",
  ia32: "ia32",
  arm64: "arm64",
};

const EXE_NAME = {
  win: "nw.exe",
  osx: "nwjs.app/Contents/MacOS/nwjs",
  linux: "nw",
};

/**
 * Glob files.
 * @async
 * @function
 * @param  {object}            options         - glob file options
 * @param  {string | string[]} options.srcDir  - app src dir
 * @param  {boolean}           options.glob    - glob flag
 * @returns {Promise<string[] | string>}        - Returns array of file paths, or `srcDir` as-is when `glob` is false
 */
async function globFiles({ srcDir, glob }) {
  let files;
  let patterns;
  if (glob) {
    files = [];
    if (Array.isArray(srcDir)) {
      patterns = srcDir;
    } else {
      patterns = srcDir.split(" ");
    }

    const include = patterns.filter((p) => !p.startsWith("!"));
    const ignore = patterns
      .filter((p) => p.startsWith("!"))
      .map((p) => p.substring(1));
    let filePath = await GlobModule.glob(include, { ignore });
    files.push(...filePath);
  } else {
    files = srcDir;
  }
  return files;
}

/**
 * Get Node manifest.
 * @async
 * @function
 * @param  {object}             options         - node manifest options
 * @param  {string | string []} options.srcDir  - src dir
 * @param  {boolean}            options.glob    - glob flag
 * @returns {Promise<{path: string, json: PackageManifest | undefined}>}      - Node manifest
 */
async function getNodeManifest({ srcDir, glob }) {
  /** @type {{path: string, json: PackageManifest | undefined}} */
  let manifest = {
    path: "",
    json: undefined,
  };
  let files;
  if (glob === true) {
    files = /** @type {string[]} */ (await globFiles({ srcDir, glob }));
    for (const file of files) {
      if (
        path.basename(file) === "package.json" &&
        manifest.json === undefined
      ) {
        manifest.path = file;
        manifest.json = JSON.parse(await fs.promises.readFile(file, "utf8"));
      }
    }
  } else {
    const srcDirPath = /** @type {string} */ (srcDir);
    manifest.path = path.resolve(srcDirPath, "package.json");
    manifest.json = JSON.parse(
      await fs.promises.readFile(
        path.resolve(srcDirPath, "package.json"),
        "utf8",
      ),
    );
  }

  if (manifest.json === undefined) {
    throw new Error("package.json not found in srcDir file glob patterns.");
  }

  return manifest;
}

/**
 * Function to convert `'true'` and `'false'` into `true` and `false`.
 * `commander` does not do the conversion automatically.
 * @template {string | boolean | Record<string, unknown> | undefined} T
 * @param {T} option - a boolean type option
 * @returns {T extends "true" ? true : T extends "false" ? false : T} `true`, `false` or file path
 */
function str2Bool(option) {
  if (option === "true") {
    return /** @type {T extends "true" ? true : T extends "false" ? false : T} */ (
      true
    );
  } else if (option === "false") {
    return /** @type {T extends "true" ? true : T extends "false" ? false : T} */ (
      false
    );
  } else {
    return /** @type {T extends "true" ? true : T extends "false" ? false : T} */ (
      option
    );
  }
}

/**
 * Parse options.
 * @param  {Options | undefined} options  Options
 * @param  {PackageManifest}     pkg      Package.json as JSON
 * @returns {Promise<Options>} Options
 */
export const parse = async (options, pkg) => {
  options = options ?? {};
  options.mode = options.mode ?? "build";

  options.version = options.version ?? "latest";
  options.flavor = options.flavor ?? "normal";
  options.platform =
    options.platform ??
    PLATFORM_KV[/** @type {"darwin" | "linux" | "win32"} */ (process.platform)];
  options.arch =
    options.arch ??
    ARCH_KV[/** @type {"x64" | "ia32" | "arm64"} */ (process.arch)];
  options.downloadUrl = options.downloadUrl ?? "https://dl.nwjs.io";
  options.manifestUrl = options.manifestUrl ?? "https://nwjs.io/versions.json";
  options.cacheDir = options.cacheDir ?? "./cache";
  options.cache = str2Bool(options.cache ?? true);
  options.ffmpeg = str2Bool(options.ffmpeg ?? false);
  options.logLevel = options.logLevel ?? "info";
  options.shaSum = str2Bool(options.shaSum ?? true);
  options.nativeAddon = str2Bool(options.nativeAddon) ?? false;

  if (options.mode === "get") {
    return { ...options };
  }

  if (options.mode === "package") {
    options.format =
      options.format ??
      (options.platform === "linux"
        ? "AppImage"
        : options.platform === "win"
          ? "nsis"
          : options.platform === "osx"
            ? "dmg"
            : undefined);
    options.sign = str2Bool(options.sign ?? false);
    options.updateInformation = str2Bool(options.updateInformation);
    if (options.format === "nsis") {
      options.nsis = options.nsis ?? {};
      options.nsis.desktopShortcut = str2Bool(
        options.nsis.desktopShortcut ?? true,
      );
      options.nsis.startMenuShortcut = str2Bool(
        options.nsis.startMenuShortcut ?? true,
      );
    }
  }

  options.argv = options.argv ?? [];
  options.glob = str2Bool(options.glob) ?? true;
  options.srcDir = options.srcDir ?? (options.glob ? "./*" : ".");

  if (options.mode === "run") {
    return { ...options };
  }

  options.outDir = path.resolve(options.outDir ?? "./out");
  if (options.mode === "package") {
    /* Defaults to the parent of `outDir`, where packages have always been written. */
    options.pkgDir = path.resolve(
      options.pkgDir ?? path.dirname(options.outDir),
    );
  }
  options.zip = str2Bool(options.zip) ?? false;

  options.managedManifest = str2Bool(options.managedManifest) ?? false;

  options.app = options.app ?? {};
  options.app.name = options.app.name ?? pkg.name;
  /* Since the `parse` function is called twice, the first time `pkg` is `{}` and `options.app.name` is `undefined`. */
  if (options.app.name) {
    /* Remove special and control characters from app.name to mitigate potential path traversal. */
    options.app.name = options.app.name.replace(
      /[<>:"/\\|?*\u0000-\u001F]/g,
      "",
    );
  }
  /* Path to where the icon currently is in the filesystem */
  options.app.icon = options.app.icon ?? pkg.window?.icon ?? undefined;
  /* `--app.protocols=a,b` arrives from the CLI as a string. */
  if (typeof options.app.protocols === "string") {
    options.app.protocols = options.app.protocols
      .split(",")
      .map((/** @type {string} */ protocol) => protocol.trim())
      .filter((/** @type {string} */ protocol) => protocol !== "");
  }

  // TODO(#737): move this out
  if (options.platform === "linux") {
    // linux desktop entry file configurations options
    options.app.genericName = options.app.genericName ?? undefined;
    options.app.noDisplay = options.app.noDisplay ?? undefined;
    options.app.comment = options.app.comment ?? undefined;
    options.app.hidden = options.app.hidden ?? undefined;
    options.app.onlyShowIn = options.app.onlyShowIn ?? undefined;
    options.app.notShowIn = options.app.notShowIn ?? undefined;
    options.app.dBusActivatable = options.app.dBusActivatable ?? undefined;
    options.app.tryExec = options.app.tryExec ?? undefined;
    options.app.exec = options.app.exec
      ? path.resolve(options.app.exec)
      : (options.app.name ?? undefined);
    options.app.path = options.app.path ?? options.outDir ?? undefined;
    options.app.terminal = options.app.terminal ?? undefined;
    options.app.actions = options.app.actions ?? undefined;
    options.app.mimeType = options.app.mimeType ?? undefined;
    options.app.categories = options.app.categories ?? undefined;
    options.app.implements = options.app.implements ?? undefined;
    options.app.keywords = options.app.keywords ?? undefined;
    options.app.startupNotify = options.app.startupNotify ?? undefined;
    options.app.startupWMClass = options.app.startupWMClass ?? undefined;
    options.app.prefersNonDefaultGPU =
      options.app.prefersNonDefaultGPU ?? undefined;
    options.app.singleMainWindow = options.app.singleMainWindow ?? undefined;
  }
  if (options.platform === "win") {
    // windows configuration options
    options.app.version = options.app.version ?? pkg.version;
    options.app.comments = options.app.comments ?? undefined;
    options.app.company = options.app.company ?? pkg.author;
    options.app.fileDescription =
      options.app.fileDescription ?? pkg.description;
    options.app.fileVersion =
      options.app.fileVersion ?? options.app.version ?? pkg.version;
    options.app.internalName = options.app.internalName ?? pkg.name;
    options.app.legalCopyright = options.app.legalCopyright ?? undefined;
    options.app.legalTrademark = options.app.legalTrademark ?? undefined;
    options.app.originalFilename =
      options.app.originalFilename ?? options.app.name;
    options.app.privateBuild = options.app.privateBuild ?? undefined;
    options.app.productName = options.app.productName ?? pkg.name;
    options.app.productVersion = options.app.productVersion ?? pkg.version;
    options.app.specialBuild = options.app.specialBuild ?? undefined;
    options.app.languageCode = options.app.languageCode ?? 1033;
  }

  if (options.platform === "osx") {
    options.app.LSApplicationCategoryType =
      options.app.LSApplicationCategoryType ?? undefined;
    options.app.CFBundleIdentifier =
      options.app.CFBundleIdentifier ?? options.app.name;
    options.app.CFBundleName = options.app.CFBundleName ?? pkg.name;
    options.app.CFBundleDisplayName =
      options.app.CFBundleDisplayName ?? pkg.name;
    options.app.CFBundleSpokenName = options.app.CFBundleSpokenName ?? pkg.name;
    options.app.CFBundleShortVersionString =
      options.app.CFBundleVersion ?? pkg.version;
    options.app.CFBundleVersion =
      options.app.CFBundleShortVersionString ?? pkg.version;
    options.app.NSHumanReadableCopyright =
      options.app.NSHumanReadableCopyright ?? undefined;
    options.app.NSLocalNetworkUsageDescription =
      options.app.NSLocalNetworkUsageDescription ?? undefined;
    options.app.LSFileQuarantineEnabled =
      options.app.LSFileQuarantineEnabled ?? false;
  }

  return { ...options };
};

/**
 * Validate options.
 * @param  {Options}                 options      Options
 * @param  {ReleaseInfo | undefined} releaseInfo  Version specific NW release info
 * @returns {Promise<undefined>}                         Return undefined if options are valid
 * @throws {Error}                                         Throw error if options are invalid
 */
export const validate = async (options, releaseInfo) => {
  if (
    options.mode !== "get" &&
    options.mode !== "run" &&
    options.mode !== "build" &&
    options.mode !== "package"
  ) {
    throw new Error(
      `Unknown mode ${options.mode}. Expected "get", "run", "build" or "package".`,
    );
  }
  if (typeof releaseInfo === "undefined") {
    throw new Error(
      "Either the specific version info does not exist or the version manifest itself does not exist. In case of the latter, please check your internet connection and try again later.",
    );
  }
  /* By the time validate() runs, parse() has already defaulted options.flavor. */
  options.flavor = options.flavor ?? "normal";
  if (!releaseInfo.flavors.includes(options.flavor)) {
    throw new Error(
      `${options.flavor} flavor is not supported by this download server.`,
    );
  }
  if (
    options.platform &&
    options.arch &&
    !releaseInfo.files.includes(`${options.platform}-${options.arch}`)
  ) {
    throw new Error(
      `Platform ${options.platform} and architecture ${options.arch} is not supported by this download server.`,
    );
  }
  if (
    typeof options.downloadUrl === "string" &&
    !options.downloadUrl.startsWith("http") &&
    !options.downloadUrl.startsWith("file")
  ) {
    throw new Error(
      "Expected options.downloadUrl to be a string and starts with `http` or `file`.",
    );
  }
  if (
    typeof options.manifestUrl === "string" &&
    !options.manifestUrl.startsWith("https") &&
    !options.manifestUrl.startsWith("file")
  ) {
    throw new Error(
      "Expected options.manifestUrl to be a string and starts with `https` or `file`.",
    );
  }
  if (typeof options.cacheDir !== "string") {
    throw new Error(
      "Expected options.cacheDir to be a string. Got " +
        typeof options.cacheDir,
    );
  }

  if (typeof options.cache !== "boolean") {
    throw new Error(
      "Expected options.cache to be a boolean. Got " + typeof options.cache,
    );
  }
  if (typeof options.ffmpeg !== "boolean") {
    throw new Error(
      "Expected options.ffmpeg to be a boolean. Got " + typeof options.ffmpeg,
    );
  }

  if (
    options.logLevel !== "error" &&
    options.logLevel !== "warn" &&
    options.logLevel !== "info" &&
    options.logLevel !== "debug"
  ) {
    throw new Error(
      "Expected options.logLevel to be 'error', 'warn', 'info' or 'debug'. Got " +
        options.logLevel,
    );
  }

  if (typeof options.shaSum !== "boolean") {
    throw new Error(
      "Expected options.shaSum to be a boolean. Got " + typeof options.shaSum,
    );
  }

  if (options.mode === "get") {
    return undefined;
  }
  if (typeof options.srcDir !== "string" && !Array.isArray(options.srcDir)) {
    throw new Error(
      "Expected options.srcDir to be a string or Array<string>. Got " +
        typeof options.srcDir,
    );
  }
  if (!Array.isArray(options.argv)) {
    throw new Error(
      "Expected options.argv to be an array. Got " + typeof options.argv,
    );
  }
  if (typeof options.glob !== "boolean") {
    throw new Error(
      "Expected options.glob to be a boolean. Got " + typeof options.glob,
    );
  }

  if (options.mode === "run") {
    return undefined;
  }

  if (typeof options.outDir !== "string") {
    throw new Error(
      "Expected options.outDir to be a string. Got " + typeof options.outDir,
    );
  }

  if (
    typeof options.managedManifest !== "boolean" &&
    typeof options.managedManifest !== "object" &&
    typeof options.managedManifest !== "string"
  ) {
    throw new Error(
      "Expected options.managedManifest to be a boolean, object or string. Got " +
        typeof options.managedManifest,
    );
  }

  if (typeof options.managedManifest === "object") {
    if (options.managedManifest.name === undefined) {
      throw new Error("Expected NW.js Manifest to have a `name` property.");
    }
    if (options.managedManifest.main === undefined) {
      throw new Error("Expected NW.js Manifest to have a `main` property.");
    }
  }

  if (typeof options.nativeAddon !== "boolean") {
    throw new Error(
      "Expected options.nativeAddon to be a boolean. Got " +
        typeof options.nativeAddon,
    );
  }

  if (
    typeof options.zip !== "boolean" &&
    options.zip !== "zip" &&
    options.zip !== "tar" &&
    options.zip !== "tgz"
  ) {
    throw new Error(
      "Expected options.zip to be a boolean, `zip`, `tar` or `tgz`. Got " +
        typeof options.zip,
    );
  }

  if (options.mode === "package") {
    if (
      options.format !== "AppImage" &&
      options.format !== "deb" &&
      options.format !== "rpm" &&
      options.format !== "msix" &&
      options.format !== "nsis" &&
      options.format !== "dmg"
    ) {
      throw new Error(
        'Expected options.format to be one of "AppImage", "deb", "rpm", "msix", "nsis" or "dmg". Got ' +
          JSON.stringify(options.format),
      );
    }
    if (options.pkgDir !== undefined && typeof options.pkgDir !== "string") {
      throw new Error(
        "Expected options.pkgDir to be a string. Got " + typeof options.pkgDir,
      );
    }
    /* The builder deletes `outDir` before every build, and the packager reads it. */
    const pkgDirFromOutDir = path.relative(
      path.resolve(options.outDir),
      path.resolve(options.pkgDir ?? path.dirname(options.outDir)),
    );
    if (
      pkgDirFromOutDir === "" ||
      (!path.isAbsolute(pkgDirFromOutDir) &&
        pkgDirFromOutDir !== ".." &&
        !pkgDirFromOutDir.startsWith(".." + path.sep))
    ) {
      throw new Error(
        `options.pkgDir must not be options.outDir or inside it, since outDir is deleted before every build. Got pkgDir ${JSON.stringify(options.pkgDir)} and outDir ${JSON.stringify(options.outDir)}.`,
      );
    }
    /* The builder deletes `outDir` after compressing it, leaving nothing to package. */
    if (options.zip !== false) {
      throw new Error(
        "options.zip is not supported in package mode, since the packager needs the uncompressed outDir.",
      );
    }
    if (options.format === "AppImage" && options.platform !== "linux") {
      throw new Error(
        `options.format "AppImage" requires options.platform to be "linux". Got ${JSON.stringify(options.platform)}.`,
      );
    }
    if (options.format === "nsis") {
      if (options.platform !== "win") {
        throw new Error(
          `options.format "nsis" requires options.platform to be "win". Got ${JSON.stringify(options.platform)}.`,
        );
      }
      const nsis = options.nsis ?? {};
      for (const key of /** @type {const} */ ([
        "appId",
        "license",
        "makensisPath",
      ])) {
        if (
          nsis[key] !== undefined &&
          (typeof nsis[key] !== "string" || nsis[key] === "")
        ) {
          throw new Error(
            `Expected options.nsis.${key} to be a non-empty string. Got ${JSON.stringify(nsis[key])}`,
          );
        }
      }
      for (const key of /** @type {const} */ ([
        "desktopShortcut",
        "startMenuShortcut",
      ])) {
        if (nsis[key] !== undefined && typeof nsis[key] !== "boolean") {
          throw new Error(
            `Expected options.nsis.${key} to be a boolean. Got ${JSON.stringify(nsis[key])}`,
          );
        }
      }
      /* Throws now, before building, if the installer would have no version. */
      nsisOptions(options);
    }
    if (options.format === "dmg") {
      if (options.platform !== "osx") {
        throw new Error(
          `options.format "dmg" requires options.platform to be "osx". Got ${JSON.stringify(options.platform)}.`,
        );
      }
      const dmg = options.dmg ?? {};
      for (const key of /** @type {const} */ ([
        "signIdentity",
        "volumeName",
        "hdiutilPath",
        "dittoPath",
        "codesignPath",
      ])) {
        if (
          dmg[key] !== undefined &&
          (typeof dmg[key] !== "string" || dmg[key] === "")
        ) {
          throw new Error(
            `Expected options.dmg.${key} to be a non-empty string. Got ${JSON.stringify(dmg[key])}`,
          );
        }
      }
      /* Throws now, before building, if a self updating DMG would have no version. */
      dmgOptions(options);
    }
    /* GPG signatures and zsync update information only exist for AppImages. */
    if (options.format !== "AppImage") {
      if (options.sign === true) {
        throw new Error(
          'options.sign is only supported with options.format "AppImage". Use options.dmg.signIdentity to sign a MacOS app.',
        );
      }
      if (
        options.updateInformation !== undefined &&
        options.updateInformation !== false
      ) {
        throw new Error(
          'options.updateInformation is only supported with options.format "AppImage". Other formats self update with options.publish alone.',
        );
      }
    }
  }

  /* By the time validate() runs, parse() has already defaulted options.app to {}. */
  options.app = options.app ?? {};
  /* Every platform, and before NW.js is downloaded or anything is built. */
  validateProtocols(options.app.protocols);

  if (options.platform === "linux") {
    if (options.app.name && typeof options.app.name !== "string") {
      throw new Error(
        "Expected options.app.name to be a string. Got " + options.app.name,
      );
    }
    if (
      options.app.genericName &&
      typeof options.app.genericName !== "string"
    ) {
      throw new Error(
        "Expected options.app.genericName to be a string. Got " +
          options.app.genericName,
      );
    }
    if (options.app.noDisplay && typeof options.app.noDisplay !== "boolean") {
      throw new Error(
        "Expected options.app.noDisplay to be a boolean. Got " +
          options.app.noDisplay,
      );
    }
    if (options.app.comment && typeof options.app.comment !== "string") {
      throw new Error(
        "Expected options.app.comment to be a string. Got " +
          options.app.comment,
      );
    }
    if (options.app.icon && typeof options.app.icon !== "string") {
      throw new Error(
        "Expected options.app.icon to be a string. Got " + options.app.icon,
      );
    }
    if (options.app.hidden && typeof options.app.hidden !== "string") {
      throw new Error(
        "Expected options.app.hidden to be a string. Got " + options.app.hidden,
      );
    }
    if (options.app.onlyShowIn && !Array.isArray(options.app.onlyShowIn)) {
      throw new Error(
        "Expected options.app.onlyShowIn to be an Array<string>. Got " +
          options.app.onlyShowIn,
      );
    }
    if (options.app.notShowIn && !Array.isArray(options.app.notShowIn)) {
      throw new Error(
        "Expected options.app.notShowIn to be an Array<string>. Got " +
          options.app.notShowIn,
      );
    }
    if (
      options.app.dBusActivatable &&
      typeof options.app.dBusActivatable !== "boolean"
    ) {
      throw new Error(
        "Expected options.app.dBusActivatable to be a boolean. Got " +
          options.app.dBusActivatable,
      );
    }
    if (options.app.tryExec && typeof options.app.tryExec !== "string") {
      throw new Error(
        "Expected options.app.tryExec to be a string. Got " +
          options.app.tryExec,
      );
    }
    if (options.app.exec && typeof options.app.exec !== "string") {
      throw new Error(
        "Expected options.app.exec to be a string. Got " + options.app.exec,
      );
    }
    if (options.app.path && typeof options.app.path !== "string") {
      throw new Error(
        "Expected options.app.path to be a string. Got " + options.app.path,
      );
    }
    if (options.app.terminal && typeof options.app.terminal !== "boolean") {
      throw new Error(
        "Expected options.app.terminal to be a boolean. Got " +
          options.app.terminal,
      );
    }
    if (options.app.actions && !Array.isArray(options.app.actions)) {
      throw new Error(
        "Expected options.app.actions to be a Array<string>. Got " +
          options.app.actions,
      );
    }
    if (options.app.mimeType && !Array.isArray(options.app.mimeType)) {
      throw new Error(
        "Expected options.app.mimeType to be a Array<string>. Got " +
          options.app.mimeType,
      );
    }
    if (options.app.categories && !Array.isArray(options.app.categories)) {
      throw new Error(
        "Expected options.app.categories to be a Array<string>. Got " +
          options.app.categories,
      );
    }
    if (options.app.implements && !Array.isArray(options.app.implements)) {
      throw new Error(
        "Expected options.app.implements to be a Array<string>. Got " +
          options.app.implements,
      );
    }
    if (options.app.keywords && !Array.isArray(options.app.keywords)) {
      throw new Error(
        "Expected options.app.keywords to be a Array<string>. Got " +
          options.app.keywords,
      );
    }
    if (
      options.app.startupNotify &&
      typeof options.app.startupNotify !== "boolean"
    ) {
      throw new Error(
        "Expected options.app.startupNotify to be a boolean. Got " +
          options.app.startupNotify,
      );
    }
    if (
      options.app.startupWMClass &&
      typeof options.app.startupWMClass !== "string"
    ) {
      throw new Error(
        "Expected options.app.startupWMClass to be a string. Got " +
          options.app.startupWMClass,
      );
    }
    if (
      options.app.prefersNonDefaultGPU &&
      typeof options.app.prefersNonDefaultGPU !== "boolean"
    ) {
      throw new Error(
        "Expected options.app.prefersNonDefaultGPU to be a boolean. Got " +
          options.app.prefersNonDefaultGPU,
      );
    }
    if (
      options.app.singleMainWindow &&
      typeof options.app.singleMainWindow !== "string"
    ) {
      throw new Error(
        "Expected options.app.singleMainWindow to be a string. Got " +
          options.app.singleMainWindow,
      );
    }
  } else if (options.platform === "osx") {
    if (typeof options.app.name !== "string") {
      throw new Error(
        "Expected options.app.name to be a string. Got " + options.app.name,
      );
    }
    if (typeof options.app.icon !== "string") {
      throw new Error(
        "Expected options.app.icon to be a string. Got " + options.app.icon,
      );
    }
    if (typeof options.app.LSApplicationCategoryType !== "string") {
      throw new Error(
        "Expected options.app.LSApplicationCategoryType to be a string. Got " +
          options.app.LSApplicationCategoryType,
      );
    }
    if (typeof options.app.CFBundleIdentifier !== "string") {
      throw new Error(
        "Expected options.app.CFBundleIdentifier to be a string. Got " +
          options.app.CFBundleIdentifier,
      );
    }
    if (typeof options.app.CFBundleName !== "string") {
      throw new Error(
        "Expected options.app.CFBundleName to be a string. Got " +
          options.app.CFBundleName,
      );
    }
    if (typeof options.app.CFBundleDisplayName !== "string") {
      throw new Error(
        "Expected options.app.CFBundleDisplayName to be a string. Got " +
          options.app.CFBundleDisplayName,
      );
    }
    if (typeof options.app.CFBundleSpokenName !== "string") {
      throw new Error(
        "Expected options.app.CFBundleSpokenName to be a string. Got " +
          options.app.CFBundleSpokenName,
      );
    }
    if (typeof options.app.CFBundleVersion !== "string") {
      throw new Error(
        "Expected options.app.CFBundleVersion to be a string. Got " +
          options.app.CFBundleVersion,
      );
    }
    if (typeof options.app.CFBundleShortVersionString !== "string") {
      throw new Error(
        "Expected options.app.CFBundleShortVersionString to be a string. Got " +
          options.app.CFBundleShortVersionString,
      );
    }
    if (typeof options.app.NSHumanReadableCopyright !== "string") {
      throw new Error(
        "Expected options.app.NSHumanReadableCopyright to be a string. Got " +
          options.app.NSHumanReadableCopyright,
      );
    }
    if (
      options.app.NSLocalNetworkUsageDescription &&
      typeof options.app.NSLocalNetworkUsageDescription !== "string"
    ) {
      throw new Error(
        "Expected options.app.NSLocalNetworkUsageDescription to be a string. Got " +
          options.app.NSLocalNetworkUsageDescription,
      );
    }
    if (
      options.app.LSFileQuarantineEnabled &&
      typeof options.app.LSFileQuarantineEnabled !== "boolean"
    ) {
      throw new Error(
        "Expected options.app.LSFileQuarantineEnabled to be a boolean. Got " +
          options.app.LSFileQuarantineEnabled,
      );
    }
  } else {
    if (typeof options.app.name !== "string") {
      throw new Error(
        "Expected options.app.name to be a string. Got " + options.app.name,
      );
    }
    if (typeof options.app.icon !== "string") {
      throw new Error(
        "Expected options.app.icon to be a string. Got " + options.app.icon,
      );
    }
    if (typeof options.app.version !== "string") {
      throw new Error(
        "Expected options.app.version to be a string. Got " +
          options.app.version,
      );
    }
    if (options.app.comments && typeof options.app.comments !== "string") {
      throw new Error(
        "Expected options.app.comments to be a string. Got " +
          options.app.comments,
      );
    }
    if (options.app.company && typeof options.app.company !== "string") {
      throw new Error(
        "Expected options.app.company to be a string. Got " +
          options.app.company,
      );
    }
    if (
      options.app.fileDescription &&
      typeof options.app.fileDescription !== "string"
    ) {
      throw new Error(
        "Expected options.app.fileDescription to be a string. Got " +
          options.app.fileDescription,
      );
    }
    if (
      options.app.fileVersion &&
      typeof options.app.fileVersion !== "string"
    ) {
      throw new Error(
        "Expected options.app.fileVersion to be a string. Got " +
          options.app.fileVersion,
      );
    }
    if (
      options.app.internalName &&
      typeof options.app.internalName !== "string"
    ) {
      throw new Error(
        "Expected options.app.internalName to be a string. Got " +
          options.app.internalName,
      );
    }
    if (
      options.app.legalCopyright &&
      options.app.legalCopyright &&
      typeof options.app.legalCopyright !== "string"
    ) {
      throw new Error(
        "Expected options.app.legalCopyright to be a string. Got " +
          options.app.legalCopyright,
      );
    }
    if (
      options.app.legalTrademark &&
      typeof options.app.legalTrademark !== "string"
    ) {
      throw new Error(
        "Expected options.app.legalTrademark to be a string. Got " +
          options.app.legalTrademark,
      );
    }
    if (
      options.app.originalFilename &&
      typeof options.app.originalFilename !== "string"
    ) {
      throw new Error(
        "Expected options.app.originalFilename to be a string. Got " +
          options.app.originalFilename,
      );
    }
    if (
      options.app.privateBuild &&
      typeof options.app.privateBuild !== "string"
    ) {
      throw new Error(
        "Expected options.app.privateBuild to be a string. Got " +
          options.app.privateBuild,
      );
    }
    if (
      options.app.productName &&
      typeof options.app.productName !== "string"
    ) {
      throw new Error(
        "Expected options.app.productName to be a string. Got " +
          options.app.productName,
      );
    }
    if (
      options.app.productVersion &&
      typeof options.app.productVersion !== "string"
    ) {
      throw new Error(
        "Expected options.app.productVersion to be a string. Got " +
          options.app.productVersion,
      );
    }
    if (
      options.app.specialBuild &&
      options.app.specialBuild &&
      typeof options.app.specialBuild !== "string"
    ) {
      throw new Error(
        "Expected options.app.specialBuild to be a string. Got " +
          options.app.specialBuild,
      );
    }
    if (
      options.app.legalCopyright &&
      typeof options.app.legalCopyright !== "string"
    ) {
      throw new Error(
        "Expected options.app.legalCopyright to be a string. Got " +
          options.app.legalCopyright,
      );
    }
    if (typeof options.app.languageCode !== "number") {
      throw new Error(
        "Expected options.app.languageCode to be a number. Got " +
          options.app.languageCode,
      );
    }
    if (
      options.app.requestedExecutionLevel !== undefined &&
      !["asInvoker", "highestAvailable", "requireAdministrator"].includes(
        options.app.requestedExecutionLevel,
      )
    ) {
      throw new Error(
        'Expected options.app.requestedExecutionLevel to be "asInvoker", "highestAvailable" or "requireAdministrator". Got ' +
          JSON.stringify(options.app.requestedExecutionLevel),
      );
    }
  }
  return undefined;
};

/**
 * Get path to various NW specific file paths.
 * @async
 * @function
 * @param  {"chromedriver"} type     - NW specific file or directory
 * @param  {{cacheDir: string, flavor: string, version: string, platform: string, arch: string}} options  - nwbuild options
 * @returns {Promise<string>}         - Path to chromedriver
 * @throws {Error}
 */
async function getPath(type, options) {
  if (type === "chromedriver") {
    return path.resolve(
      options.cacheDir,
      `nwjs${options.flavor === "sdk" ? "-sdk" : ""}-v${options.version}-${
        options.platform
      }-${options.arch}`,
      `chromedriver${options.platform === "win" ? ".exe" : ""}`,
    );
  } else {
    throw new Error("Invalid type. Expected `chromedriver` but got ", type);
  }
}

/**
 * Check if file exists at specified path.
 * @param  {string}           filePath  - File path to check existence of
 * @returns {Promise<boolean>}           `true` if exists, otherwise `false`
 */
async function fileExists(filePath) {
  let exists = true;
  try {
    await fs.promises.stat(filePath);
  } catch {
    exists = false;
  }
  return exists;
}

/**
 * Custom logging function
 * @param {'debug' | 'info' | 'warn' | 'error'} severity - severity of message
 * @param {'debug' | 'info' | 'warn' | 'error'} logLevel - log level requested by user
 * @param {string} message - contents of message
 * @throws {Error} - throw error on invalid input
 * @returns {string} - stdout
 */
function log(severity, logLevel, message) {
  if (!["debug", "info", "warn", "error"].includes(severity)) {
    throw new Error(
      `Expected debug, info, warn or error message severity. Got ${severity}`,
    );
  }
  if (!["debug", "info", "warn", "error"].includes(logLevel)) {
    throw new Error(
      `Expected debug, info, warn or error user defined log level. Got ${logLevel}`,
    );
  }

  const sev = {
    debug: 4,
    info: 3,
    warn: 2,
    error: 1,
  };
  let stdout = "";
  const messageSeverity = sev[severity];
  const userDefSeverity = sev[logLevel];

  if (messageSeverity <= userDefSeverity) {
    stdout = `[ ${severity.toUpperCase()} ] ${message}`;
  }

  console.log(stdout);

  return stdout;
}

export default {
  fileExists,
  getReleaseInfo,
  getManifest,
  getPath,
  PLATFORM_KV,
  ARCH_KV,
  EXE_NAME,
  globFiles,
  getNodeManifest,
  parse,
  validate,
  log,
  builderApp,
  nsisOptions,
  dmgOptions,
  debOptions,
  rpmOptions,
};
