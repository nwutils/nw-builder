import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import * as tar from "tar";

import util from "./util.js";

/**
 * Map `@nwutils` architectures to the architecture names `dpkg` uses in a
 * package's `Architecture` field and `.deb` file name.
 * @type {Record<string, string>}
 */
const DEBIAN_ARCH_KV = {
  ia32: "i386",
  x64: "amd64",
  arm64: "arm64",
};

/**
 * Shared libraries a NW.js app loads at runtime, as Debian package names, so
 * `apt` pulls them in when the app is installed. Mirrors the list
 * electron-builder ships for Electron, which is the same Chromium runtime.
 * @type {string[]}
 */
const DEFAULT_DEPENDS = [
  "libgtk-3-0",
  "libnotify4",
  "libnss3",
  "libxss1",
  "libxtst6",
  "xdg-utils",
  "libatspi2.0-0",
  "libdrm2",
  "libgbm1",
  "libxcb-dri3-0",
];

/**
 * @typedef  {object}                   DebOptions
 * @property {string}                   appDir         Path to a built NW.js Linux application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "linux"`.
 * @property {string}                   appName        Name of the application. Must match the `app.name` used to build `appDir` - the executable and desktop entry are expected at `<appDir>/<appName>` and `<appDir>/<appName>.desktop`. Must not contain `/` or control characters.
 * @property {string}                   version        Version of the application, eg. `"1.2.0"`. Written to the package's `Version` field, so it must start with a digit.
 * @property {string}                   maintainer     Package maintainer, as `Name <email>`. Written to the required `Maintainer` field.
 * @property {"ia32" | "x64" | "arm64"} [arch]         Target architecture. Defaults to the host architecture.
 * @property {string}                   [outDir]       Directory the resulting `.deb` file is written to. Defaults to the parent directory of `appDir`.
 * @property {string}                   [description]  Package description, for the `Description` field. Defaults to `appName`.
 * @property {string}                   [homepage]     Project URL, for the `Homepage` field.
 * @property {string}                   [section = "misc"]      Archive section, for the `Section` field.
 * @property {"required" | "important" | "standard" | "optional" | "extra"} [priority = "optional"] Package priority, for the `Priority` field.
 * @property {string[]}                 [depends]      Debian package names the app depends on, for the `Depends` field. Defaults to the shared libraries a NW.js app needs.
 * @property {string}                   [icon]         Path to a `.png` or `.svg` icon. Defaults to the `Icon` value read from `<appDir>/<appName>.desktop`.
 * @property {string[]}                 [protocols]    Experimental. Custom URL schemes the app handles, eg. `["myapp"]` for `myapp://` links. Adds `x-scheme-handler/<scheme>` to the desktop entry's `MimeType`, and `%U` to its `Exec` so the URL reaches the app.
 * @property {{ url: string, key: string, suite?: string }} [apt]  Experimental. Ship an apt source so the installed app updates with `apt`. `url` is the repository's base URL, `key` the path to its public key file (armored `.asc` or dearmored `.gpg`), and `suite` the suite, defaulting to `"./"` for a flat repository. A `postinst` registers the source and a `postrm` removes it on purge.
 */

/**
 * Package a built NW.js Linux application as a Debian `.deb` package.
 *
 * This composes with `@nwutils/builder`: run it against the `outDir` (and
 * `app.name`) that `@nwutils/builder` produced for `platform: "linux"`. The
 * package installs the app under `/opt/<appName>`, with a launcher in
 * `/usr/bin`, a desktop entry in `/usr/share/applications` and the icon under
 * `/usr/share/icons/hicolor`. It is assembled in pure JavaScript, so it builds
 * on any host, not only Debian based ones.
 * @async
 * @function
 * @param  {DebOptions}  options
 * @returns {Promise<string>}  Path to the resulting `.deb` file.
 * @experimental
 */
async function deb({
  appDir,
  appName,
  version,
  maintainer,
  arch,
  outDir,
  description,
  homepage,
  section = "misc",
  priority = "optional",
  depends = DEFAULT_DEPENDS,
  icon,
  protocols,
  apt,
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

  /* `Version` must start with a digit, per Debian policy. */
  if (typeof version !== "string" || /^[0-9]/.test(version) === false) {
    throw new Error(
      `Expected "options.version" to be a version string starting with a digit, eg. "1.2.0". Received: ${JSON.stringify(version)}`,
    );
  }

  /* `dpkg` refuses to build a package without a `Maintainer`. */
  if (typeof maintainer !== "string" || maintainer === "") {
    throw new Error(
      `Expected "options.maintainer" to be a non-empty string, eg. "Jane Doe <jane@example.com>". Received: ${JSON.stringify(maintainer)}`,
    );
  }

  if (Array.isArray(depends) === false) {
    throw new Error(
      `Expected "options.depends" to be an array of Debian package names. Received: ${JSON.stringify(depends)}`,
    );
  }

  util.validateProtocols(protocols);

  if (apt !== undefined) {
    validateApt(apt);
  }

  const resolvedArch =
    /** @type {"ia32" | "x64" | "arm64" | undefined} */ (arch) ??
    /** @type {"ia32" | "x64" | "arm64"} */ (
      /** @type {unknown} */ (process.arch)
    );
  /* `Object.hasOwn` so inherited keys such as "constructor" aren't mistaken for architectures. */
  const debianArch = Object.hasOwn(DEBIAN_ARCH_KV, resolvedArch)
    ? DEBIAN_ARCH_KV[resolvedArch]
    : undefined;
  if (debianArch === undefined) {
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
      'Debian packaging requires an icon. Pass "options.icon", or ensure the "Icon" key in the desktop entry file points at an existing file.',
    );
  }
  const resolvedIconPath = path.resolve(resolvedIcon);
  if ((await util.fileExists(resolvedIconPath)) === false) {
    throw new Error(`"options.icon" does not exist: ${resolvedIconPath}`);
  }

  /* Debian package names are lowercase and limited to a small character set. */
  const packageName = appName
    .toLowerCase()
    .replace(/[^a-z0-9+.-]/g, "-")
    .replace(/^[^a-z0-9]+/, "");
  if (packageName === "") {
    throw new Error(
      `Could not derive a Debian package name from "options.appName" ${JSON.stringify(appName)}. Use a name with letters or digits.`,
    );
  }

  const resolvedOutDir = path.resolve(outDir ?? path.dirname(resolvedAppDir));
  await fs.promises.mkdir(resolvedOutDir, { recursive: true });

  const stageDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "nwutils-packager-"),
  );

  try {
    /* `data` holds the installed tree, `control` the package metadata. */
    const dataDir = path.resolve(stageDir, "data");
    const controlDir = path.resolve(stageDir, "control");
    const installDir = path.resolve(dataDir, "opt", appName);
    await fs.promises.mkdir(installDir, { recursive: true });
    await fs.promises.mkdir(controlDir, { recursive: true });

    await fs.promises.cp(resolvedAppDir, installDir, {
      recursive: true,
      force: true,
      verbatimSymlinks: true,
    });

    /* A launcher script, not a symlink, so the package builds on any host. */
    const binDir = path.resolve(dataDir, "usr", "bin");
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
      dataDir,
      "usr",
      "share",
      "icons",
      "hicolor",
      iconSizeDir,
      "apps",
    );
    await fs.promises.mkdir(iconDir, { recursive: true });
    await fs.promises.cp(
      resolvedIconPath,
      path.resolve(iconDir, `${packageName}${iconExtension}`),
      { force: true },
    );

    /*
     * `Exec` and `Icon` are rewritten: `Exec` must call the installed
     * launcher, and `Icon` is the installed icon's base name, not the
     * absolute build-time path. `Categories` is filled in only when absent,
     * since a desktop entry needs one but `@nwutils/builder`'s is optional.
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
      dataDir,
      "usr",
      "share",
      "applications",
    );
    await fs.promises.mkdir(applicationsDir, { recursive: true });
    await fs.promises.writeFile(
      path.resolve(applicationsDir, `${packageName}.desktop`),
      util.stringifyDesktopEntry(installedDesktopEntry),
    );

    /* With `apt`, ship the repo key and register the source, so the app updates with apt. */
    if (apt !== undefined) {
      /* apt's `signed-by` accepts an armored `.asc` or a dearmored `.gpg`. */
      const keyExtension =
        path.extname(apt.key).toLowerCase() === ".gpg" ? ".gpg" : ".asc";
      const keyringName = `${packageName}-keyring${keyExtension}`;
      const keyringDir = path.resolve(dataDir, "usr", "share", "keyrings");
      await fs.promises.mkdir(keyringDir, { recursive: true });
      await fs.promises.cp(
        path.resolve(apt.key),
        path.resolve(keyringDir, keyringName),
        { force: true },
      );
      /* `signed-by` ties the source to this key, so only it can sign updates. */
      const sourceLine = `deb [signed-by=/usr/share/keyrings/${keyringName}] ${apt.url} ${apt.suite ?? "./"}`;
      const listPath = `/etc/apt/sources.list.d/${packageName}.list`;
      /* The source is written on `configure`, which covers both install and upgrade. */
      await writeMaintainerScript(controlDir, "postinst", [
        "#!/bin/sh",
        "set -e",
        'if [ "$1" = "configure" ]; then',
        `  cat > ${listPath} <<'LIST'`,
        sourceLine,
        "LIST",
        "fi",
      ]);
      /* The source is removed only on `purge`, so an upgrade keeps it. */
      await writeMaintainerScript(controlDir, "postrm", [
        "#!/bin/sh",
        "set -e",
        'if [ "$1" = "purge" ]; then',
        `  rm -f ${listPath}`,
        "fi",
      ]);
    }

    /* `Installed-Size` is the data tree's size in kibibytes, per Debian policy. */
    const installedSize = Math.ceil((await directorySize(dataDir)) / 1024);

    const controlFields = {
      Package: packageName,
      Version: version,
      Architecture: debianArch,
      Maintainer: maintainer,
      "Installed-Size": `${installedSize}`,
      Depends: depends.join(", "),
      Section: section,
      Priority: priority,
      Homepage: homepage,
      Description: description ?? appName,
    };
    await fs.promises.writeFile(
      path.resolve(controlDir, "control"),
      stringifyControl(controlFields),
    );

    /* `md5sums` lists every data file, which `dpkg` verifies on install. */
    await fs.promises.writeFile(
      path.resolve(controlDir, "md5sums"),
      await md5sums(dataDir),
    );

    /* `control.tar.gz` must come before `data.tar.gz` in the archive. */
    const controlTarPath = path.resolve(stageDir, "control.tar.gz");
    const dataTarPath = path.resolve(stageDir, "data.tar.gz");
    await createTarball(controlDir, controlTarPath);
    await createTarball(dataDir, dataTarPath);

    const debFilePath = path.resolve(
      resolvedOutDir,
      `${packageName}_${version}_${debianArch}.deb`,
    );
    await writeArArchive(debFilePath, [
      { name: "debian-binary", data: Buffer.from("2.0\n") },
      {
        name: "control.tar.gz",
        data: await fs.promises.readFile(controlTarPath),
      },
      { name: "data.tar.gz", data: await fs.promises.readFile(dataTarPath) },
    ]);

    return debFilePath;
  } finally {
    await fs.promises.rm(stageDir, { recursive: true, force: true });
  }
}

/**
 * Throw unless `apt` is a valid apt source descriptor. `url` and `suite` are
 * written into the source list, so they must be a single safe token each.
 * @param {{ url: unknown, key: unknown, suite?: unknown }} apt
 * @returns {void}
 */
function validateApt(apt) {
  let url;
  try {
    url = new URL(/** @type {string} */ (apt.url));
  } catch {
    url = undefined;
  }
  /* http(s) only, and no whitespace that could break or extend the source line. */
  if (
    url === undefined ||
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    /\s/.test(/** @type {string} */ (apt.url))
  ) {
    throw new Error(
      `Expected "options.apt.url" to be an http(s) URL without whitespace. Received: ${JSON.stringify(apt.url)}`,
    );
  }
  if (typeof apt.key !== "string" || apt.key === "") {
    throw new Error(
      `Expected "options.apt.key" to be a path to the repository's public key. Received: ${JSON.stringify(apt.key)}`,
    );
  }
  if (
    apt.suite !== undefined &&
    (typeof apt.suite !== "string" || /\s/.test(apt.suite))
  ) {
    throw new Error(
      `Expected "options.apt.suite" to be a string without whitespace, eg. "./". Received: ${JSON.stringify(apt.suite)}`,
    );
  }
}

/**
 * Write a Debian maintainer script, which `dpkg` runs during install or
 * removal, and make it executable.
 * @param {string}   dir    The control directory.
 * @param {string}   name   The script name, eg. "postinst".
 * @param {string[]} lines  The script's lines.
 * @returns {Promise<void>}
 */
async function writeMaintainerScript(dir, name, lines) {
  const scriptPath = path.resolve(dir, name);
  await fs.promises.writeFile(scriptPath, `${lines.join("\n")}\n`);
  /* `dpkg` only runs a maintainer script that is executable. */
  await fs.promises.chmod(scriptPath, 0o755);
}

/**
 * Serialise a Debian `control` file: `Field: value` lines, skipping undefined
 * fields, with a trailing newline.
 * @param {Record<string, string | undefined>} fields
 * @returns {string}
 */
function stringifyControl(fields) {
  let contents = "";
  for (const field of Object.keys(fields)) {
    const value = fields[field];
    if (value !== undefined && value !== "") {
      /* A newline in a field would start a new field or end the stanza. */
      if (/[\r\n]/.test(value)) {
        throw new Error(
          `Debian control field ${JSON.stringify(field)} must not contain line breaks. Received: ${JSON.stringify(value)}`,
        );
      }
      contents += `${field}: ${value}\n`;
    }
  }
  return contents;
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

/**
 * Total size in bytes of every regular file under `dir`.
 * @param {string} dir
 * @returns {Promise<number>}
 */
async function directorySize(dir) {
  const entries = await fs.promises.readdir(dir, {
    recursive: true,
    withFileTypes: true,
  });
  let total = 0;
  for (const entry of entries) {
    if (entry.isFile()) {
      const stats = await fs.promises.stat(
        path.resolve(entry.parentPath, entry.name),
      );
      total += stats.size;
    }
  }
  return total;
}

/**
 * Build the `md5sums` file: one `<md5>  <path>` line per file under `dir`,
 * with the path relative to `dir` and no leading slash, as `dpkg` expects.
 * @param {string} dir  The data directory, ie. the installed tree's root.
 * @returns {Promise<string>}
 */
async function md5sums(dir) {
  const entries = await fs.promises.readdir(dir, {
    recursive: true,
    withFileTypes: true,
  });
  const lines = [];
  for (const entry of entries) {
    if (entry.isFile() === false) {
      continue;
    }
    const absolute = path.resolve(entry.parentPath, entry.name);
    const relative = path.relative(dir, absolute).split(path.sep).join("/");
    const hash = crypto
      .createHash("md5")
      .update(await fs.promises.readFile(absolute))
      .digest("hex");
    lines.push(`${hash}  ${relative}`);
  }
  /* Sorted, so the file is deterministic regardless of readdir order. */
  lines.sort();
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
}

/**
 * Create a gzipped tarball of `dir`'s contents, with every entry owned by
 * root and a fixed timestamp, as a `.deb`'s members must be.
 * @param {string} dir       Directory whose contents are archived at the root.
 * @param {string} filePath  Path the `.tar.gz` is written to.
 * @returns {Promise<void>}
 */
async function createTarball(dir, filePath) {
  await tar.create(
    {
      gzip: true,
      file: filePath,
      cwd: dir,
      /* Own every entry root:root and drop platform-specific noise, since `.deb` contents install as root. */
      portable: true,
      /* A fixed mtime keeps the build reproducible. */
      mtime: new Date(0),
    },
    /* `.` so entries are `./`-prefixed, as dpkg tooling expects of a `.deb`. */
    ["."],
  );
}

/**
 * Write an `ar` archive, the container format of a `.deb`. Each member has a
 * 60-byte header and is padded to an even length.
 * @param {string} filePath  Path the archive is written to.
 * @param {{ name: string, data: Buffer }[]} members  Members, in order.
 * @returns {Promise<void>}
 */
async function writeArArchive(filePath, members) {
  /* The global header that marks the file as an `ar` archive. */
  /** @type {Uint8Array[]} */
  const chunks = [Buffer.from("!<arch>\n")];
  for (const member of members) {
    const header = Buffer.alloc(60, 0x20);
    header.write(member.name, 0, "ascii");
    /* mtime 0, uid 0, gid 0, mode 0644 - the deb tooling ignores these. */
    header.write("0", 16, "ascii");
    header.write("0", 28, "ascii");
    header.write("0", 34, "ascii");
    header.write("100644", 40, "ascii");
    header.write(`${member.data.length}`, 48, "ascii");
    /* The two-byte magic that ends every header. */
    header.write("`\n", 58, "ascii");
    chunks.push(header, member.data);
    /* Members are padded to an even length with a newline. */
    if (member.data.length % 2 === 1) {
      chunks.push(Buffer.from("\n"));
    }
  }
  await fs.promises.writeFile(filePath, Buffer.concat(chunks));
}

export default deb;
export { DEFAULT_DEPENDS };
