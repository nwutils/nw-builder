import child_process from "node:child_process";
import console from "node:console";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import * as resedit from "resedit";
// pe-library is a direct dependency of resedit
import * as peLibrary from "pe-library";
import * as tar from "tar";

import util from "./util.js";
import setOsxConfig from "./osx.js";

/**
 * References:
 * https://specifications.freedesktop.org/desktop-entry-spec/desktop-entry-spec-latest.html
 * @typedef  {object}   LinuxRc               Linux configuration options
 * @property {string}   name                  Name of the application
 * @property {string}   genericName           Generic name of the application
 * @property {boolean}  noDisplay             If true the application is not displayed
 * @property {string}   comment               Tooltip for the entry, for example "View sites on the Internet".
 * @property {string}   icon                  Icon to display in file manager, menus, etc.
 * @property {boolean}  hidden                TBD
 * @property {string[]} onlyShowIn            A list of strings identifying the desktop environments that should (/not) display a given desktop entry
 * @property {string[]} notShowIn             A list of strings identifying the desktop environments that should (/not) display a given desktop entry
 * @property {boolean}  dBusActivatable       A boolean value specifying if D-Bus activation is supported for this application
 * @property {string}   tryExec               Path to an executable file on disk used to determine if the program is actually installed
 * @property {string}   exec                  Program to execute, possibly with arguments. Written to `Exec` as-is, so quote a path containing spaces or other reserved characters.
 * @property {string}   path                  If entry is of type Application, the working directory to run the program in.
 * @property {boolean}  terminal              Whether the program runs in a terminal window.
 * @property {string[]} actions               Identifiers for application actions.
 * @property {string[]} mimeType              The MIME type(s) supported by this application.
 * @property {string[]} categories            Categories in which the entry should be shown in a menu
 * @property {string[]} implements            A list of interfaces that this application implements.
 * @property {string[]} keywords              A list of strings which may be used in addition to other metadata to describe this entry.
 * @property {boolean}  startupNotify         If true, it is KNOWN that the application will send a "remove" message when started with the DESKTOP_STARTUP_ID environment variable set. If false, it is KNOWN that the application does not work with startup notification at all.
 * @property {string}   startupWMClass        If specified, it is known that the application will map at least one window with the given string as its WM class or WM name hin
 * @property {boolean}  prefersNonDefaultGPU  If true, the application prefers to be run on a more powerful discrete GPU if available.
 * @property {string}   singleMainWindow      If true, the application has a single main window, and does not support having an additional one opened.
 * @property {string[]} [protocols]           Experimental. Custom URL schemes the app handles, eg. `["myapp"]` for `myapp://` links. Adds `x-scheme-handler/<scheme>` to `MimeType`, and `%U` to `Exec` so the URL reaches the app.
 */

/**
 * References:
 * https://developer.apple.com/documentation/bundleresources/information_property_list
 * @typedef  {object} OsxRc                           OSX resource configuration options
 * @property {string} name                            The name of the application
 * @property {string} icon                            The path to the icon file. It should be a .icns file.
 * @property {string} LSApplicationCategoryType       The category that best describes your app for the App Store.
 * @property {string} CFBundleIdentifier              A unique identifier for a bundle usually in reverse DNS format.
 * @property {string} CFBundleName                    A user-visible short name for the bundle.
 * @property {string} CFBundleDisplayName             The user-visible name for the bundle.
 * @property {string} CFBundleSpokenName              A replacement for the app name in text-to-speech operations.
 * @property {string} CFBundleVersion                 The version of the build that identifies an iteration of the bundle.
 * @property {string} CFBundleShortVersionString      The release or version number of the bundle.
 * @property {string} NSHumanReadableCopyright        A human-readable copyright notice for the bundle.
 * @property {string} NSLocalNetworkUsageDescription  A human-readable description of why the application needs access to the local network.
 * @property {string[]} [protocols]                   Experimental. Custom URL schemes the app handles, eg. `["myapp"]` for `myapp://` links. Written to `Info.plist` as `CFBundleURLTypes`; MacOS registers them once the app has been opened.
 * @property {boolean} LSFileQuarantineEnabled        Whether the app is subject to Gatekeeper file quarantine. See https://github.com/nwjs/nw.js/issues/7646
 */

/**
 * References:
 * https://learn.microsoft.com/en-us/windows/win32/msi/version
 * https://learn.microsoft.com/en-gb/windows/win32/sbscs/application-manifests
 * https://learn.microsoft.com/en-us/visualstudio/deployment/trustinfo-element-clickonce-application?view=vs-2022#requestedexecutionlevel
 * https://learn.microsoft.com/en-gb/windows/win32/menurc/versioninfo-resource
 * @typedef {object} WinRc              Windows configuration options. More info
 * @property {string} name              The name of the application
 * @property {string} version           The version of the application
 * @property {string} comments          Additional information that should be displayed for diagnostic purposes.
 * @property {string} company           Company that produced the file—for example, Microsoft Corporation or Standard Microsystems Corporation, Inc. This string is required.
 * @property {string} fileDescription   File description to be presented to users. This string may be displayed in a list box when the user is choosing files to install. For example, Keyboard Driver for AT-Style Keyboards. This string is required.
 * @property {string} fileVersion       Version number of the file. For example, 3.10 or 5.00.RC2. This string is required.
 * @property {string} icon              The path to the icon file. It should be a .ico file.
 * @property {string} internalName      Internal name of the file, if one exists—for example, a module name if the file is a dynamic-link library. If the file has no internal name, this string should be the original filename, without extension. This string is required.
 * @property {string} legalCopyright    Copyright notices that apply to the file. This should include the full text of all notices, legal symbols, copyright dates, and so on. This string is optional.
 * @property {string} legalTrademark    Trademarks and registered trademarks that apply to the file. This should include the full text of all notices, legal symbols, trademark numbers, and so on. This string is optional.
 * @property {string} originalFilename  Original name of the file, not including a path. This information enables an application to determine whether a file has been renamed by a user. The format of the name depends on the file system for which the file was created. This string is required.
 * @property {string} privateBuild      Information about a private version of the file—for example, Built by TESTER1 on \\TESTBED. This string should be present only if VS_FF_PRIVATEBUILD is specified in the fileflags parameter of the root block.
 * @property {string} productName       Name of the product with which the file is distributed. This string is required.
 * @property {string} productVersion    Version of the product with which the file is distributed—for example, 3.10 or 5.00.RC2. This string is required.
 * @property {string} specialBuild      Text that specifies how this version of the file differs from the standard version—for example, Private build for TESTER1 solving mouse problems on M250 and M250E computers. This string should be present only if VS_FF_SPECIALBUILD is specified in the fileflags parameter of the root block.
 * @property {number} languageCode      Language identifier (LCID) of the file, defined by Microsoft, see: https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oe376/6c085406-a698-4e12-9d4d-c3b0ee3dbc4a
 * @property {string[]} [protocols]     Experimental. Custom URL schemes the app handles, eg. `["myapp"]`. Windows only registers them on install, so they take effect through `@nwutils/packager`'s NSIS installer.
 * @property {"asInvoker" | "highestAvailable" | "requireAdministrator"} [requestedExecutionLevel] Experimental. Privileges the app asks Windows for when it starts, written to the executable's application manifest. `"requireAdministrator"` shows a UAC prompt on every launch. Defaults to NW.js' `"asInvoker"`.
 */

/**
 * @typedef {string | { path: string, module?: boolean }} CompileEntry
 * A JS file in the app to compile with `nwjc`, relative to the app's root. A
 * `.mjs` file is compiled as an ES module and a `.cjs` as a script; set
 * `module` to override, eg. for a `.js` ES module. A module is loaded with
 * `win.evalNWBinModule()`, a script with `win.evalNWBin()`.
 */

/**
 * @typedef {object} BuildOptions
 * @property {string | "latest" | "stable" | "lts"} [version = "latest"]                        Runtime version
 * @property {"normal" | "sdk"}                     [flavor = "normal"]                         Build flavor
 * @property {"linux" | "osx" | "win"}              [platform]                                  Target platform
 * @property {"ia32" | "x64" | "arm64"}             [arch]                                      Target arch
 * @property {string}                               [manifestUrl = "https://nwjs.io/versions.json"] Versions manifest URI, https or file path
 * @property {string}                               [srcDir = "./src"]                          Source directory
 * @property {string}                               [cacheDir = "./cache"]                      Cache directory
 * @property {string}                               [outDir = "./out"]                          Out directory
 * @property {LinuxRc | WinRc | OsxRc}              [app]                                       Platform specific rc
 * @property {boolean}                              [glob = true]                               File globbing
 * @property {boolean | string | object}            [managedManifest = false]                   Manage manifest
 * @property {boolean}                              [nativeAddon = false]                       Experimental. Rebuild Node native addons in the app's `node_modules` against NW.js 0.111.3 or later, using the Node headers `@nwutils/getter` put in `cacheDir`. Skipped when building for another platform.
 * @property {CompileEntry[]}                       [compile = []]                              Experimental. JS files in the app to compile with the SDK's `nwjc` into `.bin` files, loaded with `win.evalNWBin()`. Their sources are left out. Needs the NW.js SDK in `cacheDir`, and the target platform and arch to match the host.
 * @property {boolean | "zip" | "tar" | "tgz"}      [zip = false]                               Compress built artifacts
 * @property {object}                               [releaseInfo = {}]                          Version specific release metadata.
 */

/**
 * Build NW.js application.
 * @async
 * @function
 * @param  {BuildOptions}  options  - Build options
 * @returns {Promise<void>}
 */
async function build({
  version = "latest",
  flavor = "normal",
  platform = /** @type {"linux" | "osx" | "win"} */ (
    util.PLATFORM_KV[
      /** @type {"darwin" | "linux" | "win32"} */ (process.platform)
    ]
  ),
  arch = /** @type {"ia32" | "x64" | "arm64"} */ (
    util.ARCH_KV[/** @type {"x64" | "ia32" | "arm64"} */ (process.arch)]
  ),
  srcDir = "./src",
  cacheDir = "./cache",
  outDir = "./out",
  app,
  glob = true,
  managedManifest = false,
  nativeAddon = false,
  compile = [],
  zip = false,
  releaseInfo = {},
}) {
  util.validateProtocols(app?.protocols);

  const nwDir = path.resolve(
    cacheDir,
    `nwjs${flavor === "sdk" ? "-sdk" : ""}-v${version}-${platform}-${arch}`,
  );

  await fs.promises.rm(outDir, { force: true, recursive: true });
  await fs.promises.cp(nwDir, outDir, {
    recursive: true,
    verbatimSymlinks: true,
  });

  /* The SDK ships dev tools NW.js says not to distribute; a normal build has none. */
  if (flavor === "sdk") {
    util.removeSdkTools({ outDir, platform });
  }

  const files = await util.globFiles({ srcDir, glob });

  const nwProjectDir = path.resolve(
    outDir,
    platform !== "osx" ? "package.nw" : "nwjs.app/Contents/Resources/app.nw",
  );

  await fs.promises.mkdir(nwProjectDir, { recursive: true });

  if (glob) {
    await util.copyGlobFiles(/** @type {string[]} */ (files), nwProjectDir);
  } else {
    await fs.promises.cp(
      /** @type {string} */ (files),
      path.resolve(nwProjectDir),
      {
        recursive: true,
        verbatimSymlinks: true,
      },
    );
  }

  const builtManifest = JSON.parse(
    await fs.promises.readFile(
      path.resolve(nwProjectDir, "package.json"),
      "utf8",
    ),
  );

  /* Set `product_string` in manifest for MacOS. This is used in renaming the Helper apps. */
  if (platform === "osx") {
    builtManifest.product_string = /** @type {OsxRc} */ (app).name;
    await fs.promises.writeFile(
      path.resolve(nwProjectDir, "package.json"),
      JSON.stringify(builtManifest, null, 2),
    );
  }

  if (
    managedManifest === true ||
    typeof managedManifest === "object" ||
    typeof managedManifest === "string"
  ) {
    await manageManifest({
      nwPkg: builtManifest,
      managedManifest,
      outDir,
      platform,
    });
  }

  /* Rebuild only when asked for and the app has a `node_modules` to rebuild. */
  if (
    nativeAddon === true &&
    fs.existsSync(path.resolve(nwProjectDir, "node_modules"))
  ) {
    /** Environment to rebuild with, or why it is skipped. @type {{ env: Record<string, string> } | { reason: string }} */
    const rebuild = util.nativeAddonEnv({
      version,
      platform,
      arch,
      cacheDir,
    });
    /* Warn, since skipped addons may fail to load in NW.js. */
    if ("reason" in rebuild) {
      console.warn(`Skipping native addon rebuild: ${rebuild.reason}.`);
    } else {
      /* Reruns install scripts, where node-gyp compiles; throws so broken addons are not shipped. */
      child_process.execSync("npm rebuild", {
        cwd: nwProjectDir,
        env: { ...process.env, ...rebuild.env },
        /* Show compiler output, so a failure explains itself. */
        stdio: "inherit",
      });
    }
  }

  /* Compile after native addons, so `nwjc` sees the app as it ships, and before the MacOS app is renamed. */
  if (compile.length > 0) {
    util.compileSources({
      files: compile,
      appDir: nwProjectDir,
      version,
      platform,
      arch,
      cacheDir,
    });
  }

  if (platform === "linux") {
    await setLinuxConfig({ app: /** @type {LinuxRc} */ (app), outDir });
  } else if (platform === "win") {
    await setWinConfig({ app: /** @type {WinRc} */ (app), outDir });
  } else if (platform === "osx") {
    await setOsxConfig({
      version,
      app: /** @type {OsxRc} */ (app),
      outDir,
      releaseInfo,
    });
  }

  if (zip !== false) {
    await compress({ zip, outDir });
  }
}

/**
 * @param  {object}                        options
 * @param  {Record<string, any>}           options.nwPkg            Manifest built into the output NW.js app
 * @param  {boolean | string | object}     options.managedManifest  Managed manifest mode
 * @param  {string}                        options.outDir            Output directory
 * @param  {"linux" | "osx" | "win"}       options.platform          Target platform
 * @returns {Promise<void>}
 */
const manageManifest = async ({ nwPkg, managedManifest, outDir, platform }) => {
  let manifest = undefined;

  if (managedManifest === true) {
    manifest = nwPkg;
  }

  if (typeof managedManifest === "object") {
    /* Copy, so the caller's object can be reused for other builds. */
    manifest = { ...managedManifest };
  }

  if (typeof managedManifest === "string") {
    manifest = JSON.parse(await fs.promises.readFile(managedManifest, "utf8"));
  }

  if (manifest.devDependencies) {
    manifest.devDependencies = undefined;
  }
  manifest.packageManager = manifest.packageManager ?? "npm@*";
  /* NW.js finds the renamed MacOS Helper apps through `product_string`: without it the app crashes on launch. */
  if (platform === "osx") {
    manifest.product_string = nwPkg.product_string;
  }

  await fs.promises.writeFile(
    path.resolve(
      outDir,
      platform !== "osx" ? "package.nw" : "nwjs.app/Contents/Resources/app.nw",
      "package.json",
    ),
    JSON.stringify(manifest, null, 2),
    "utf8",
  );

  const cwd = path.resolve(
    outDir,
    platform !== "osx" ? "package.nw" : "nwjs.app/Contents/Resources/app.nw",
  );

  /* Leave out development files before installing, so the fresh node_modules survives. */
  util.removeDevFiles({ dir: cwd });

  if (manifest.packageManager.startsWith("npm")) {
    /* `--omit=dev` installs production dependencies only. */
    child_process.execSync("npm install --omit=dev", { cwd });
  } else if (manifest.packageManager.startsWith("yarn")) {
    /* `--production` installs production dependencies only. */
    child_process.execSync("yarn install --production", { cwd });
  } else if (manifest.packageManager.startsWith("pnpm")) {
    /* `--prod` installs production dependencies only. */
    child_process.execSync("pnpm install --prod", { cwd });
  }
};

/**
 * Format a list for a desktop entry: each item followed by `;`, with a `;`
 * inside an item escaped as `\;`.
 * See https://specifications.freedesktop.org/desktop-entry-spec/latest/value-types.html
 * @param  {unknown[]} items
 * @returns {string}
 */
const desktopEntryList = (items) =>
  items.map((item) => `${String(item).replaceAll(";", "\\;")};`).join("");

/**
 * @param  {object}  options
 * @param  {LinuxRc} options.app     Linux app configuration
 * @param  {string}  options.outDir  Output directory
 * @returns {Promise<void>}
 */
const setLinuxConfig = async ({ app, outDir }) => {
  if (process.platform === "win32") {
    console.warn(
      "Linux apps built on Windows platform do not preserve all file permissions. See #716",
    );
  }
  /** @type {Record<string, unknown>} */
  let desktopEntryFile = {
    Type: "Application",
    Version: "1.5",
    Name: app.name,
    GenericName: app.genericName,
    NoDisplay: app.noDisplay,
    Comment: app.comment,
    Icon: app.icon ? path.resolve(outDir, "package.nw", app.icon) : "",
    Hidden: app.hidden,
    OnlyShowIn: app.onlyShowIn,
    NotShowIn: app.notShowIn,
    DBusActivatable: app.dBusActivatable,
    TryExec: app.tryExec,
    Exec: app.exec,
    Path: app.path,
    Terminal: app.terminal,
    Actions: app.actions,
    MimeType: app.mimeType,
    Categories: app.categories,
    Implements: app.implements,
    Keywords: app.keywords,
    StartupNotify: app.startupNotify,
    StartupWMClass: app.startupWMClass,
    PrefersNonDefaultGPU: app.prefersNonDefaultGPU,
    SingleMainWindow: app.singleMainWindow,
  };

  const protocols = app.protocols ?? [];
  if (protocols.length > 0) {
    /* `app.mimeType` may be a list, or a string already in desktop entry form. */
    const mimeTypes =
      typeof app.mimeType === "string"
        ? /** @type {string} */ (app.mimeType)
            .split(";")
            .filter((mimeType) => mimeType !== "")
        : [...(app.mimeType ?? [])];
    for (const protocol of protocols) {
      const mimeType = `x-scheme-handler/${protocol}`;
      if (mimeTypes.includes(mimeType) === false) {
        mimeTypes.push(mimeType);
      }
    }
    desktopEntryFile.MimeType = mimeTypes;
    /* `%U` passes the opened `<scheme>://` URL to the app, unless `Exec` already takes files or URLs. */
    if (typeof app.exec === "string" && /%[fFuU]/.test(app.exec) === false) {
      desktopEntryFile.Exec = `${app.exec} %U`;
    }
  }

  await fs.promises.rename(`${outDir}/nw`, `${outDir}/${app.name}`);

  let fileContent = "[Desktop Entry]\n";
  Object.keys(desktopEntryFile).forEach((key) => {
    const value = desktopEntryFile[key];
    if (value !== undefined) {
      fileContent += `${key}=${Array.isArray(value) ? desktopEntryList(value) : value}\n`;
    }
  });
  let filePath = `${outDir}/${app.name}.desktop`;
  await fs.promises.writeFile(filePath, fileContent);
};

/**
 * @param  {object} options
 * @param  {WinRc}  options.app     Windows app configuration
 * @param  {string} options.outDir  Output directory
 * @returns {Promise<void>}
 */
const setWinConfig = async ({ app, outDir }) => {
  /** @type {Record<string, string>} */
  let versionString = {
    Comments: app.comments,
    CompanyName: app.company,
    FileDescription: app.fileDescription,
    FileVersion: app.fileVersion,
    InternalName: app.internalName,
    LegalCopyright: app.legalCopyright,
    LegalTrademarks: app.legalTrademark,
    OriginalFilename: app.originalFilename,
    PrivateBuild: app.privateBuild,
    ProductName: app.productName,
    ProductVersion: app.productVersion,
    SpecialBuild: app.specialBuild,
  };

  Object.keys(versionString).forEach((option) => {
    if (versionString[option] === undefined) {
      delete versionString[option];
    }
  });

  const outDirAppExe = path.resolve(outDir, `${app.name}.exe`);
  await fs.promises.rename(path.resolve(outDir, "nw.exe"), outDirAppExe);
  const exe = peLibrary.NtExecutable.from(
    await fs.promises.readFile(outDirAppExe),
  );
  const res = peLibrary.NtExecutableResource.from(exe);
  // English (United States)
  const EN_US = 1033;
  if (app.icon) {
    const iconBuffer = await fs.promises.readFile(path.resolve(app.icon));
    const iconFile = resedit.Data.IconFile.from(iconBuffer);
    const iconGroupIDs = resedit.Resource.IconGroupEntry.fromEntries(
      res.entries,
    ).map((entry) => entry.id);
    resedit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      /*  Should be `IDR_MAINFRAME` */
      iconGroupIDs[0],
      EN_US,
      iconFile.icons.map((i) => i.data),
    );
  }
  if (app.requestedExecutionLevel !== undefined) {
    setRequestedExecutionLevel(res.entries, app.requestedExecutionLevel);
  }
  const [vi] = resedit.Resource.VersionInfo.fromEntries(res.entries);
  if (app.languageCode !== EN_US) {
    res.removeResourceEntry(16, 1, EN_US);
    vi.removeAllStringValues({
      lang: EN_US,
      codepage: 1200,
    });
    vi.lang = app.languageCode;
  }
  vi.setFileVersion(app.fileVersion, app.languageCode);
  vi.setProductVersion(app.productVersion, app.languageCode);
  vi.setStringValues(
    {
      lang: app.languageCode,
      codepage: 1200,
    },
    versionString,
  );
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  const outBuffer = Buffer.from(exe.generate());
  await fs.promises.writeFile(outDirAppExe, outBuffer);
};

/** Values Windows accepts for `requestedExecutionLevel`. */
const EXECUTION_LEVELS = [
  "asInvoker",
  "highestAvailable",
  "requireAdministrator",
];

/**
 * Set `requestedExecutionLevel` in the executable's application manifest
 * (`RT_MANIFEST`), which NW.js ships as `asInvoker`.
 * @param  {import("pe-library").Type.ResourceEntry[]} entries  Resource entries of the executable.
 * @param  {string}                                    level    Execution level.
 * @returns {void}
 */
const setRequestedExecutionLevel = (entries, level) => {
  if (!EXECUTION_LEVELS.includes(level)) {
    throw new Error(
      `Expected app.requestedExecutionLevel to be one of ${EXECUTION_LEVELS.map((l) => JSON.stringify(l)).join(", ")}. Got ${JSON.stringify(level)}.`,
    );
  }
  const RT_MANIFEST = 24;
  const manifests = entries.filter((entry) => entry.type === RT_MANIFEST);
  const levelAttribute =
    /(<requestedExecutionLevel\b[^>]*?\blevel\s*=\s*)(["'])[^"']*\2/;
  if (
    manifests.length === 0 ||
    !manifests.every((entry) =>
      levelAttribute.test(Buffer.from(entry.bin).toString("utf8")),
    )
  ) {
    throw new Error(
      "Unable to set app.requestedExecutionLevel: the NW.js executable has no application manifest with a requestedExecutionLevel.",
    );
  }
  for (const entry of manifests) {
    const manifest = Buffer.from(entry.bin)
      .toString("utf8")
      .replace(levelAttribute, `$1$2${level}$2`);
    entry.bin = Uint8Array.from(Buffer.from(manifest, "utf8")).buffer;
  }
};

/**
 * @param  {object}                          options
 * @param  {boolean | "zip" | "tar" | "tgz"} options.zip     Compression format
 * @param  {string}                          options.outDir  Directory to compress
 * @returns {Promise<void>}
 */
const compress = async ({ zip, outDir }) => {
  if (zip === true || zip === "zip") {
    await util.zipDirectory(outDir, `${outDir}.zip`);
  } else if (zip === "tar") {
    await tar.create(
      {
        gzip: false,
        file: `${outDir}.tar`,
      },
      [outDir],
    );
  } else if (zip === "tgz") {
    await tar.create(
      {
        gzip: true,
        file: `${outDir}.tgz`,
      },
      [outDir],
    );
  }

  await fs.promises.rm(outDir, { recursive: true, force: true });
};

export default build;

const { validateProtocols } = util;
export { setRequestedExecutionLevel, validateProtocols };
