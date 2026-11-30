import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import util from "./util.js";

/**
 * Map `@nwutils` architectures to the architecture names `rpm` uses in a
 * package's `BuildArch` and `.rpm` file name.
 * @type {Record<string, string>}
 */
const RPM_ARCH_KV = {
  ia32: "i686",
  x64: "x86_64",
  arm64: "aarch64",
};

/**
 * Shared libraries a NW.js app loads at runtime, as RPM package names, so the
 * package manager pulls them in when the app is installed. The RPM names for
 * the same libraries electron-builder depends on for Electron.
 * @type {string[]}
 */
const DEFAULT_REQUIRES = [
  "gtk3",
  "libnotify",
  "nss",
  "libXScrnSaver",
  "libXtst",
  "xdg-utils",
  "at-spi2-core",
  "libdrm",
  "mesa-libgbm",
];

/**
 * @typedef  {object}                   RpmOptions
 * @property {string}                   appDir         Path to a built NW.js Linux application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "linux"`.
 * @property {string}                   appName        Name of the application. Must match the `app.name` used to build `appDir` - the executable and desktop entry are expected at `<appDir>/<appName>` and `<appDir>/<appName>.desktop`. Must not contain `/` or control characters.
 * @property {string}                   version        Version of the application, eg. `"1.2.0"`. Written to the package's `Version`; must not contain `-`, which separates it from the release.
 * @property {"ia32" | "x64" | "arm64"} [arch]         Target architecture. Defaults to the host architecture.
 * @property {string}                   [outDir]       Directory the resulting `.rpm` file is written to. Defaults to the parent directory of `appDir`.
 * @property {string}                   [release = "1"] Package release, for the `Release` field.
 * @property {string}                   [summary]      One line package summary. Defaults to `appName`.
 * @property {string}                   [description]  Package description. Defaults to `summary`.
 * @property {string}                   [license = "Proprietary"] Package license, for the `License` field.
 * @property {string}                   [url]          Project URL, for the `URL` field.
 * @property {string[]}                 [requires]     RPM package names the app depends on, for `Requires`. Defaults to the shared libraries a NW.js app needs.
 * @property {string}                   [icon]         Path to a `.png` or `.svg` icon. Defaults to the `Icon` value read from `<appDir>/<appName>.desktop`.
 * @property {string[]}                 [protocols]    Experimental. Custom URL schemes the app handles, eg. `["myapp"]` for `myapp://` links.
 * @property {{ url: string, key: string }} [dnf]  Experimental. Register a dnf/yum repository on install, so the app updates with `dnf`. `url` is the repository's base URL and `key` the path to its public key file. A `%post` writes the repository and a `%postun` removes it on uninstall.
 * @property {string}                   [rpmbuildPath = "rpmbuild"] Path to the `rpmbuild` binary.
 */

/**
 * Package a built NW.js Linux application as an RPM `.rpm` package.
 *
 * This composes with `@nwutils/builder`: run it against the `outDir` (and
 * `app.name`) that `@nwutils/builder` produced for `platform: "linux"`. The
 * package installs the app under `/opt/<appName>`, with a launcher in
 * `/usr/bin`, a desktop entry and a hicolor icon. It is built with `rpmbuild`,
 * so the host needs the `rpm` tooling installed, the way the DMG packager needs
 * a MacOS host.
 * @async
 * @function
 * @param  {RpmOptions}  options
 * @returns {Promise<string>}  Path to the resulting `.rpm` file.
 * @experimental
 */
async function rpm({
  appDir,
  appName,
  version,
  arch,
  outDir,
  release = "1",
  summary,
  description,
  license = "Proprietary",
  url,
  requires = DEFAULT_REQUIRES,
  icon,
  protocols,
  dnf,
  rpmbuildPath = "rpmbuild",
}) {
  if (typeof appDir !== "string" || appDir === "") {
    throw new Error(
      `Expected "options.appDir" to be a non-empty string. Received: ${JSON.stringify(appDir)}`,
    );
  }
  if ((await util.fileExists(appDir)) === false) {
    throw new Error(`"options.appDir" does not exist: ${appDir}`);
  }

  if (typeof appName !== "string" || appName === "") {
    throw new Error(
      `Expected "options.appName" to be a non-empty string. Received: ${JSON.stringify(appName)}`,
    );
  }
  /*
   * `appName` names files inside `appDir`: a path separator or `..` would
   * reach outside it, and a control character could corrupt the package.
   */
  const hasControlCharacter = [...appName].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
  if (
    appName.includes("/") ||
    hasControlCharacter ||
    appName === "." ||
    appName === ".."
  ) {
    throw new Error(
      `Expected "options.appName" to be a file name without "/" or control characters. Received: ${JSON.stringify(appName)}`,
    );
  }

  /* `-` separates Version from Release in an RPM, so it cannot appear in either. */
  if (typeof version !== "string" || version === "" || version.includes("-")) {
    throw new Error(
      `Expected "options.version" to be a version string without "-", eg. "1.2.0". Received: ${JSON.stringify(version)}`,
    );
  }
  if (typeof release !== "string" || release === "" || release.includes("-")) {
    throw new Error(
      `Expected "options.release" to be a string without "-". Received: ${JSON.stringify(release)}`,
    );
  }

  if (Array.isArray(requires) === false) {
    throw new Error(
      `Expected "options.requires" to be an array of RPM package names. Received: ${JSON.stringify(requires)}`,
    );
  }

  util.validateProtocols(protocols);

  if (dnf !== undefined) {
    validateDnf(dnf);
  }

  const resolvedArch =
    /** @type {"ia32" | "x64" | "arm64" | undefined} */ (arch) ??
    /** @type {"ia32" | "x64" | "arm64"} */ (
      /** @type {unknown} */ (process.arch)
    );
  /* `Object.hasOwn` so inherited keys such as "constructor" aren't mistaken for architectures. */
  const rpmArch = Object.hasOwn(RPM_ARCH_KV, resolvedArch)
    ? RPM_ARCH_KV[resolvedArch]
    : undefined;
  if (rpmArch === undefined) {
    throw new Error(
      `Expected "options.arch" to be "ia32", "x64" or "arm64". Received: ${JSON.stringify(arch)}`,
    );
  }

  const resolvedAppDir = path.resolve(appDir);
  const executablePath = path.resolve(resolvedAppDir, appName);
  if ((await util.fileExists(executablePath)) === false) {
    throw new Error(
      `Expected the NW.js executable to exist at ${executablePath}. Does "options.appName" match the "app.name" used to build "options.appDir"?`,
    );
  }

  const desktopFilePath = path.resolve(resolvedAppDir, `${appName}.desktop`);
  if ((await util.fileExists(desktopFilePath)) === false) {
    throw new Error(
      `Expected a desktop entry file to exist at ${desktopFilePath}. Build "options.appDir" with "@nwutils/builder" for "platform: \\"linux\\"" first.`,
    );
  }
  const desktopEntry = util.parseDesktopEntry(
    await fs.promises.readFile(desktopFilePath, "utf-8"),
  );

  const resolvedIcon = icon ?? desktopEntry.Icon;
  if (resolvedIcon === undefined || resolvedIcon === "") {
    throw new Error(
      'RPM packaging requires an icon. Pass "options.icon", or ensure the "Icon" key in the desktop entry file points at an existing file.',
    );
  }
  const resolvedIconPath = path.resolve(resolvedIcon);
  if ((await util.fileExists(resolvedIconPath)) === false) {
    throw new Error(`"options.icon" does not exist: ${resolvedIconPath}`);
  }

  /* RPM package names are lowercase and limited to a small character set. */
  const packageName = appName
    .toLowerCase()
    .replace(/[^a-z0-9+._-]/g, "-")
    .replace(/^[^a-z0-9]+/, "");
  if (packageName === "") {
    throw new Error(
      `Could not derive an RPM package name from "options.appName" ${JSON.stringify(appName)}. Use a name with letters or digits.`,
    );
  }

  const resolvedOutDir = path.resolve(outDir ?? path.dirname(resolvedAppDir));
  await fs.promises.mkdir(resolvedOutDir, { recursive: true });

  const topDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "nwutils-packager-"),
  );

  try {
    /* The tree that is copied into the build root, laid out as it installs. */
    const stageDir = path.resolve(topDir, "stage");
    const installDir = path.resolve(stageDir, "opt", appName);
    await fs.promises.mkdir(installDir, { recursive: true });
    await fs.promises.cp(resolvedAppDir, installDir, {
      recursive: true,
      force: true,
      verbatimSymlinks: true,
    });

    /* A launcher script, not a symlink, so the package builds on any host. */
    const binDir = path.resolve(stageDir, "usr", "bin");
    await fs.promises.mkdir(binDir, { recursive: true });
    const launcherPath = path.resolve(binDir, packageName);
    await fs.promises.writeFile(
      launcherPath,
      [
        "#!/bin/sh",
        /* Single quoted, so the path is never expanded or split by the shell. */
        `exec ${util.shellQuote(`/opt/${appName}/${appName}`)} "$@"`,
        "",
      ].join("\n"),
    );
    await fs.promises.chmod(launcherPath, 0o755);

    const iconExtension = path.extname(resolvedIconPath).toLowerCase();
    /* SVG icons are scalable; a PNG goes in the `<size>x<size>` directory for its pixel size. */
    let iconSizeDir = "scalable";
    if (iconExtension !== ".svg") {
      const size = pngSize(await fs.promises.readFile(resolvedIconPath));
      iconSizeDir = `${size}x${size}`;
    }
    const iconDir = path.resolve(
      stageDir,
      "usr",
      "share",
      "icons",
      "hicolor",
      iconSizeDir,
      "apps",
    );
    await fs.promises.mkdir(iconDir, { recursive: true });
    const iconFileName = `${packageName}${iconExtension}`;
    await fs.promises.cp(
      resolvedIconPath,
      path.resolve(iconDir, iconFileName),
      { force: true },
    );

    /*
     * `Exec` and `Icon` are rewritten: `Exec` must call the installed
     * launcher, and `Icon` is the installed icon's base name. `Categories`
     * is filled in only when absent, since a desktop entry needs one but
     * `@nwutils/builder`'s is optional.
     */
    /** @type {Record<string, string>} */
    const installedDesktopEntry = {
      ...desktopEntry,
      Name: desktopEntry.Name ?? appName,
      Exec: util.desktopExecArg(packageName),
      Icon: packageName,
      Categories: desktopEntry.Categories || "Utility;",
    };
    if (protocols !== undefined && protocols.length > 0) {
      /* `%U` passes the opened `<scheme>://` URL to the app as an argument. */
      installedDesktopEntry.Exec += " %U";
      const mimeTypes = (desktopEntry.MimeType ?? "")
        .split(";")
        .filter((mimeType) => mimeType !== "");
      for (const protocol of protocols) {
        const mimeType = `x-scheme-handler/${protocol}`;
        if (mimeTypes.includes(mimeType) === false) {
          mimeTypes.push(mimeType);
        }
      }
      installedDesktopEntry.MimeType = `${mimeTypes.join(";")};`;
    }
    const applicationsDir = path.resolve(
      stageDir,
      "usr",
      "share",
      "applications",
    );
    await fs.promises.mkdir(applicationsDir, { recursive: true });
    await fs.promises.writeFile(
      path.resolve(applicationsDir, `${packageName}.desktop`),
      util.stringifyDesktopEntry(installedDesktopEntry),
    );

    /*
     * The files the package owns. `/opt/<appName>` owns the whole app tree;
     * the launcher, desktop entry and icon are owned as individual files, so
     * the package never claims the system directories they sit in.
     */
    const files = [
      `/opt/${appName}`,
      `/usr/bin/${packageName}`,
      `/usr/share/applications/${packageName}.desktop`,
      `/usr/share/icons/hicolor/${iconSizeDir}/apps/${iconFileName}`,
    ];

    /* With `dnf`, ship the repo key so the registered source can trust it. */
    if (dnf !== undefined) {
      const keyDir = path.resolve(stageDir, "etc", "pki", "rpm-gpg");
      await fs.promises.mkdir(keyDir, { recursive: true });
      await fs.promises.cp(
        path.resolve(dnf.key),
        path.resolve(keyDir, `${packageName}.asc`),
        { force: true },
      );
      files.push(`/etc/pki/rpm-gpg/${packageName}.asc`);
    }

    const specPath = path.resolve(topDir, `${packageName}.spec`);
    await fs.promises.writeFile(
      specPath,
      buildSpec({
        packageName,
        version,
        release,
        rpmArch,
        summary: summary ?? appName,
        description: description ?? summary ?? appName,
        license,
        url,
        requires,
        files,
        dnfUrl: dnf?.url,
      }),
    );

    child_process.execFileSync(
      rpmbuildPath,
      [
        "--define",
        `_topdir ${topDir}`,
        /* Package the staged tree as-is, without rpm's own build steps. */
        "--define",
        `_stagedir ${stageDir}`,
        "-bb",
        specPath,
      ],
      { stdio: "inherit" },
    );

    const builtRpm = path.resolve(
      topDir,
      "RPMS",
      rpmArch,
      `${packageName}-${version}-${release}.${rpmArch}.rpm`,
    );
    const rpmFilePath = path.resolve(
      resolvedOutDir,
      `${packageName}-${version}-${release}.${rpmArch}.rpm`,
    );
    await fs.promises.copyFile(builtRpm, rpmFilePath);

    return rpmFilePath;
  } finally {
    await fs.promises.rm(topDir, { recursive: true, force: true });
  }
}

/**
 * Build the RPM spec file that packages the staged tree. `rpmbuild`'s own
 * build, strip and debuginfo steps are disabled, so the prebuilt NW.js files
 * are packaged exactly as they are.
 * @param {object}   options
 * @param {string}   options.packageName
 * @param {string}   options.version
 * @param {string}   options.release
 * @param {string}   options.rpmArch
 * @param {string}   options.summary
 * @param {string}   options.description
 * @param {string}   options.license
 * @param {string}   [options.url]
 * @param {string[]} options.requires
 * @param {string[]} options.files
 * @param {string}   [options.dnfUrl]  When set, a dnf repository to register on install.
 * @returns {string}
 */
function buildSpec({
  packageName,
  version,
  release,
  rpmArch,
  summary,
  description,
  license,
  url,
  requires,
  files,
  dnfUrl,
}) {
  const lines = [
    /* Package the files as they are: no debuginfo, no stripping, no compression of the prebuilt binaries. */
    "%global debug_package %{nil}",
    "%global __os_install_post %{nil}",
    "%global __brp_strip %{nil}",
    "%global __brp_strip_static_archive %{nil}",
    "%global __brp_strip_comment_note %{nil}",
    "",
    `Name: ${packageName}`,
    `Version: ${version}`,
    `Release: ${release}`,
    `Summary: ${summary}`,
    `License: ${license}`,
    `BuildArch: ${rpmArch}`,
    /* Dependencies are listed explicitly, so rpm does not scan the binaries for them. */
    "AutoReqProv: no",
  ];
  if (url !== undefined && url !== "") {
    lines.push(`URL: ${url}`);
  }
  for (const require of requires) {
    lines.push(`Requires: ${require}`);
  }
  lines.push(
    "",
    "%description",
    description,
    "",
    "%install",
    /* Copy the staged tree into the build root the package is made from. */
    'cp -a "%{_stagedir}/." "%{buildroot}/"',
    "",
    "%files",
    ...files,
    "",
  );
  if (dnfUrl !== undefined) {
    /* `%post` writes the repo on install and upgrade; `%postun` removes it only on uninstall ($1 is 0). */
    lines.push(
      "%post",
      `cat > /etc/yum.repos.d/${packageName}.repo <<'REPO'`,
      `[${packageName}]`,
      `name=${summary}`,
      `baseurl=${dnfUrl}`,
      "enabled=1",
      /* Packages are unsigned; the signed repo metadata is verified instead. */
      "gpgcheck=0",
      "repo_gpgcheck=1",
      `gpgkey=file:///etc/pki/rpm-gpg/${packageName}.asc`,
      "REPO",
      "",
      "%postun",
      'if [ "$1" = "0" ]; then',
      `  rm -f /etc/yum.repos.d/${packageName}.repo`,
      "fi",
      "",
    );
  }
  return lines.join("\n");
}

/**
 * Throw unless `dnf` is a valid repository descriptor. `url` is written into
 * the `.repo` file, so it must be a single safe token.
 * @param {{ url: unknown, key: unknown }} dnf
 * @returns {void}
 */
function validateDnf(dnf) {
  let url;
  try {
    url = new URL(/** @type {string} */ (dnf.url));
  } catch {
    url = undefined;
  }
  /* http(s) only, and no whitespace that could break or extend the repo line. */
  if (
    url === undefined ||
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    /\s/.test(/** @type {string} */ (dnf.url))
  ) {
    throw new Error(
      `Expected "options.dnf.url" to be an http(s) URL without whitespace. Received: ${JSON.stringify(dnf.url)}`,
    );
  }
  if (typeof dnf.key !== "string" || dnf.key === "") {
    throw new Error(
      `Expected "options.dnf.key" to be a path to the repository's public key. Received: ${JSON.stringify(dnf.key)}`,
    );
  }
}

/**
 * Read a PNG's pixel width from its IHDR chunk, used to name the icon's
 * hicolor directory. A square icon is assumed, as desktop icons are.
 * @param {Buffer} buffer  The PNG file's bytes.
 * @returns {number}
 */
function pngSize(buffer) {
  /* Bytes 0-7 are the PNG signature, 8-15 the IHDR length and type, 16-19 the width. */
  if (buffer.length < 24 || buffer.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(
      "Expected a PNG icon with an IHDR header. Pass a valid .png or .svg icon.",
    );
  }
  return buffer.readUInt32BE(16);
}

export default rpm;
export { DEFAULT_REQUIRES };
