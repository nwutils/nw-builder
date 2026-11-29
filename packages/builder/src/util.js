import child_process from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pipeline } from "node:stream/promises";

import * as GlobModule from "glob";
import semver from "semver";
import ZipStream from "zip-stream";

const PLATFORM_KV = {
  darwin: "osx",
  linux: "linux",
  win32: "win",
};

const ARCH_KV = {
  x64: "x64",
  ia32: "ia32",
  arm64: "arm64",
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
 * Recursively list a directory without following symlinks. A directory is
 * yielded before its contents, and entries are sorted so output is stable.
 * @param  {string} absDir  - directory to walk
 * @param  {string} relDir  - path of `absDir` relative to the walk root, using `/`
 * @yields {{ absolute: string, relative: string, stats: fs.Stats }} Each entry.
 * @returns {AsyncGenerator<{ absolute: string, relative: string, stats: fs.Stats }>}
 */
async function* walkDirectory(absDir, relDir) {
  const names = (await fs.promises.readdir(absDir)).sort();
  for (const name of names) {
    const absolute = path.join(absDir, name);
    const relative = relDir === "" ? name : `${relDir}/${name}`;
    const stats = await fs.promises.lstat(absolute);
    yield { absolute, relative, stats };
    if (stats.isDirectory()) {
      yield* walkDirectory(absolute, relative);
    }
  }
}

/**
 * Zip the contents of a directory, so its children sit at the archive root.
 *
 * Matches what `archiver`'s `directory(srcDir, false)` produced: directories
 * get their own entries, symlinks are stored as symlinks (relative to the
 * link's directory) instead of being followed, and each entry keeps its
 * permission bits and mtime. Other file types (sockets, FIFOs) are skipped.
 * @async
 * @function
 * @param  {string} srcDir    - directory to compress
 * @param  {string} destFile  - path of the zip file to write
 * @returns {Promise<void>}   - resolves once the zip file is fully written
 */
async function zipDirectory(srcDir, destFile) {
  const isWin = process.platform === "win32";
  const archive = new ZipStream();
  const written = pipeline(archive, fs.createWriteStream(destFile));

  /**
   * @param {Buffer | fs.ReadStream} source
   * @param {import("zip-stream").FileDataInput} data
   * @returns {Promise<void>}
   */
  const addEntry = (source, data) =>
    new Promise((resolve, reject) => {
      archive.entry(source, data, (error) =>
        error ? reject(error) : resolve(),
      );
    });

  try {
    for await (const { absolute, relative, stats } of walkDirectory(
      srcDir,
      "",
    )) {
      const date = stats.mtime;
      let mode = stats.mode & (isWin ? 0o777 : 0o7777);
      if (stats.isFile()) {
        await addEntry(fs.createReadStream(absolute), {
          name: relative,
          type: "file",
          date,
          mode,
        });
      } else if (stats.isDirectory()) {
        // stat is unreliable for directories on Windows
        if (isWin) mode = 0o755;
        await addEntry(Buffer.alloc(0), {
          name: `${relative}/`,
          type: "directory",
          date,
          mode,
        });
      } else if (stats.isSymbolicLink()) {
        const linkDir = path.dirname(absolute);
        const target = await fs.promises.readlink(absolute);
        const linkname = path
          .relative(linkDir, path.resolve(linkDir, target))
          .replace(/\\/g, "/");
        await addEntry(Buffer.alloc(0), {
          name: relative,
          type: "symlink",
          linkname,
          date,
          mode,
        });
      }
    }
    archive.finalize();
  } catch (error) {
    archive.destroy(/** @type {Error} */ (error));
  }
  await written;
}

/**
 * Copy globbed files into the NW.js project directory.
 *
 * In glob mode the current working directory is the app root: each file keeps
 * its path relative to `cwd`, so `package.json src/**` produces
 * `package.json` and `src/...` at the top of `destDir`. Absolute matches
 * inside `cwd` are placed the same way.
 *
 * A match outside `cwd` (for example from `../app/**`) has no place in that
 * layout, so this rejects before copying anything instead of writing files
 * next to, or outside, `destDir`.
 * @async
 * @function
 * @param  {string[]} files    - paths returned by `globFiles`
 * @param  {string}   destDir  - NW.js project directory (`package.nw` / `app.nw`)
 * @param  {string}   [cwd]    - app root the files are relative to
 * @returns {Promise<void>}
 */
async function copyGlobFiles(files, destDir, cwd = process.cwd()) {
  /** @type {{ src: string, dest: string }[]} */
  const copies = [];
  /** @type {string[]} */
  const outside = [];
  for (const file of files) {
    const src = path.resolve(cwd, file);
    const relative = path.relative(cwd, src);
    // ".." or "../x" escapes cwd; an absolute result means another drive on Windows.
    if (
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      outside.push(file);
      continue;
    }
    copies.push({ src, dest: path.join(destDir, relative) });
  }

  if (outside.length > 0) {
    const shown = outside.slice(0, 5).join(", ");
    const more = outside.length > 5 ? ` and ${outside.length - 5} more` : "";
    throw new Error(
      `srcDir glob matched files outside the current working directory (${cwd}): ${shown}${more}. ` +
        "With glob enabled, paths are kept relative to the current working directory, which becomes the app root, " +
        "so these files have no place in the build. Run nwbuild from the app directory, " +
        'or set glob to false and srcDir to the app directory (for example srcDir: "../app").',
    );
  }

  for (const { src, dest } of copies) {
    const stats = await fs.promises.stat(src);
    if (stats.isDirectory()) {
      continue;
    }
    await fs.promises.cp(src, dest, {
      recursive: true,
      force: true,
    });
  }
}

/**
 * URL schemes an app must not claim: the browser and the OS rely on them.
 * @type {string[]}
 */
const RESERVED_PROTOCOLS = [
  "about",
  "blob",
  "data",
  "file",
  "http",
  "https",
  "javascript",
];

/**
 * Throw unless `protocols` is undefined or an array of distinct custom URL
 * schemes, eg. `["myapp"]` for `myapp://` links. Schemes are lowercase, start
 * with a letter and contain only letters, digits, `+`, `-` and `.`
 * (RFC 3986), which also keeps them safe to write into desktop entries,
 * `Info.plist` and installer scripts.
 * @param {unknown} protocols
 * @returns {void}
 */
function validateProtocols(protocols) {
  if (protocols === undefined) {
    return;
  }
  if (Array.isArray(protocols) === false) {
    throw new Error(
      `Expected "options.app.protocols" to be an array of URL schemes, eg. ["myapp"]. Received: ${JSON.stringify(protocols)}`,
    );
  }
  for (const protocol of protocols) {
    if (
      typeof protocol !== "string" ||
      /^[a-z][a-z0-9+.-]*$/.test(protocol) === false
    ) {
      throw new Error(
        `Expected each of "options.app.protocols" to be a lowercase URL scheme without "://", eg. "myapp". Received: ${JSON.stringify(protocol)}`,
      );
    }
    if (RESERVED_PROTOCOLS.includes(protocol)) {
      throw new Error(
        `"options.app.protocols" must not include ${JSON.stringify(protocol)}, which belongs to the browser or the OS.`,
      );
    }
  }
  if (new Set(protocols).size !== protocols.length) {
    throw new Error(
      `Expected "options.app.protocols" to have no duplicates. Received: ${JSON.stringify(protocols)}`,
    );
  }
}

/**
 * Environment for `npm rebuild` to compile Node native addons against the
 * NW.js Node headers `@nwutils/getter` extracts with `nativeAddon: true`, or
 * the reason the rebuild is skipped. The `npm_config_*` variables follow the
 * ones electron-builder sets for Electron.
 * @param  {object}                   options
 * @param  {string}                   options.version      NW.js version
 * @param  {"linux" | "osx" | "win"}  options.platform     Target platform
 * @param  {"ia32" | "x64" | "arm64"} options.arch         Target arch
 * @param  {string}                   options.cacheDir     Directory the getter extracted the Node headers to
 * @param  {string}                   [options.hostPlatform = process.platform]   Host platform
 * @returns {{ env: Record<string, string> } | { reason: string }}
 * @experimental
 */
function nativeAddonEnv({
  version,
  platform,
  arch,
  cacheDir,
  /* Defaults to the real host, and lets tests pretend to be another one. */
  hostPlatform = process.platform,
}) {
  /* NW.js publishes node-gyp style headers from 0.111.3. */
  if (semver.lt(version, "0.111.3")) {
    return {
      reason: `rebuilding native addons needs NW.js 0.111.3 or later, got ${version}`,
    };
  }
  /* node-gyp uses the host toolchain, so it cannot build for another OS. */
  if (
    PLATFORM_KV[/** @type {"darwin" | "linux" | "win32"} */ (hostPlatform)] !==
    platform
  ) {
    return {
      reason: `native addons cannot be rebuilt for ${platform} on ${hostPlatform}`,
    };
  }
  /** Where `@nwutils/getter` extracts the Node headers. @type {string} */
  const nodeDir = path.resolve(cacheDir, `node-v${version}`);
  /* Without them, node-gyp would build against the host Node.js headers. */
  if (fs.existsSync(nodeDir) === false) {
    return {
      reason: `Node headers not found at ${nodeDir}, get them with \`nativeAddon: true\``,
    };
  }
  return {
    env: {
      /* Compile against NW.js' Node headers instead of the host's. */
      npm_config_nodedir: nodeDir,
      /* node-gyp compiles for this arch, eg. x64 on an arm64 Mac. */
      npm_config_arch: arch,
      /* node-pre-gyp and prebuild-install name the binary after this arch. */
      npm_config_target_arch: arch,
      /* Prebuilt binaries target Node.js, not NW.js, so compile from source. */
      npm_config_build_from_source: "true",
    },
  };
}

/**
 * Compile JS files in the built app with the SDK's `nwjc` into `.bin` files
 * next to them, loaded with `win.evalNWBin()`, and delete the sources.
 * See https://docs.nwjs.io/For%20Users/Advanced/Protect%20JavaScript%20Source%20Code/
 * @param  {object}                   options
 * @param  {import("./main.js").CompileEntry[]} options.files  Files to compile
 * @param  {string}                   options.appDir        Built app's root, eg. `package.nw`
 * @param  {string}                   options.version       NW.js version
 * @param  {"linux" | "osx" | "win"}  options.platform      Target platform
 * @param  {"ia32" | "x64" | "arm64"} options.arch          Target arch
 * @param  {string}                   options.cacheDir      Directory `@nwutils/getter` extracted the SDK to
 * @param  {string}                   [options.hostPlatform = process.platform]  Host platform
 * @param  {string}                   [options.hostArch = process.arch]          Host arch
 * @returns {void}
 * @experimental
 */
function compileSources({
  files,
  appDir,
  version,
  platform,
  arch,
  cacheDir,
  /* Defaults to the real host, and lets tests pretend to be another one. */
  hostPlatform = process.platform,
  /* Defaults to the real host, and lets tests pretend to be another one. */
  hostArch = process.arch,
}) {
  /* Throw instead of skipping, since skipping would ship the sources. */
  if (
    PLATFORM_KV[/** @type {"darwin" | "linux" | "win32"} */ (hostPlatform)] !==
      platform ||
    ARCH_KV[/** @type {"x64" | "ia32" | "arm64"} */ (hostArch)] !== arch
  ) {
    throw new Error(
      `Expected "options.compile" to target the host, since nwjc output only runs on its own platform and arch. Received: ${platform} ${arch} on ${hostPlatform} ${hostArch}`,
    );
  }
  /** Where `@nwutils/getter` extracts the SDK, which alone ships `nwjc`. @type {string} */
  const sdkDir = path.resolve(
    cacheDir,
    `nwjs-sdk-v${version}-${platform}-${arch}`,
  );
  /** `nwjc` sits at the SDK's root, with an `.exe` on Windows. @type {string} */
  const nwjc = path.resolve(sdkDir, platform === "win" ? "nwjc.exe" : "nwjc");
  /* Name the missing SDK, which is clearer than a failed spawn. */
  if (fs.existsSync(nwjc) === false) {
    throw new Error(
      `Expected nwjc at ${nwjc}. Get the NW.js ${version} SDK first.`,
    );
  }
  /* Each file gets its own `.bin`, which the app loads one by one. */
  for (const file of files) {
    /** The path, whether given as a string or an object. @type {string} */
    const filePath = typeof file === "string" ? file : file.path;
    /** Absolute source path, so it can be checked to be inside the app. @type {string} */
    const src = path.resolve(appDir, filePath);
    /** Relative to the app, to catch paths that escape it. @type {string} */
    const rel = path.relative(appDir, src);
    /* The source is deleted below, so never touch files outside the app. */
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(
        `Expected each of "options.compile" to be a file inside the app. Received: ${JSON.stringify(filePath)}`,
      );
    }
    /* Name the missing file, which is clearer than nwjc's own error. */
    if (fs.existsSync(src) === false) {
      throw new Error(
        `Expected each of "options.compile" to exist in the app. Received: ${JSON.stringify(filePath)}`,
      );
    }
    /** The file's extension, to tell an ES module from a script. @type {string} */
    const ext = path.extname(src);
    /** Whether to compile as an ES module: the flag wins, else `.mjs` is a module and `.cjs` a script. @type {boolean} */
    const isModule =
      typeof file === "object" && file.module !== undefined
        ? file.module
        : ext === ".mjs";
    /** `secret.js` becomes `secret.bin`, as in the NW.js docs. @type {string} */
    const bin = path.join(path.dirname(src), `${path.basename(src, ext)}.bin`);
    /* `nwjc <source> <binary>`, as in the NW.js docs. */
    child_process.execFileSync(
      nwjc,
      /* ES modules need `--nw-module`, per the NW.js docs. */
      isModule ? ["--nw-module", src, bin] : [src, bin],
      /* Show nwjc's output, so a syntax error explains itself. */
      { stdio: "inherit" },
    );
    /* Shipping the source next to its `.bin` would defeat compiling it. */
    fs.rmSync(src);
  }
}

/**
 * Delete the SDK-only tools NW.js says not to ship (`nwjc`, `payload` and
 * `chromedriver`) from a built SDK app. A normal build has none of them.
 * See https://docs.nwjs.io/For%20Users/Package%20and%20Distribute/
 * @param  {object}                   options
 * @param  {string}                   options.outDir    Built app's output directory
 * @param  {"linux" | "osx" | "win"}  options.platform  Target platform
 * @returns {void}
 */
function removeSdkTools({ outDir, platform }) {
  /* Windows names each tool with an `.exe` suffix. */
  const ext = platform === "win" ? ".exe" : "";
  /* The tools sit at the output root, beside `nwjs.app` on MacOS. */
  for (const tool of ["nwjc", "payload", "chromedriver"]) {
    /* `force` makes a tool that is absent, eg. legacy `payload`, a no-op. */
    fs.rmSync(path.resolve(outDir, `${tool}${ext}`), { force: true });
  }
}

/**
 * Delete development files from a built app, keeping only what `npm` would
 * publish, ie. the `files` allowlist or everything not covered by
 * `.npmignore`, plus files npm always includes. Runs before the production
 * install, so `node_modules` is restored afterwards.
 * See https://docs.npmjs.com/cli/commands/npm-pack
 * @param  {object} options
 * @param  {string} options.dir  The built app's directory, with its manifest
 * @returns {void}
 */
function removeDevFiles({ dir }) {
  /** The files npm would publish, as `npm pack` reports them. @type {string} */
  const packed = child_process.execSync("npm pack --dry-run --json", {
    cwd: dir,
    encoding: "utf8",
    /* Keep npm's own progress off stdout, so the JSON parses. */
    stdio: ["ignore", "pipe", "ignore"],
  });
  /** The parsed report: an array in npm 10, an object keyed by name in npm 12. @type {unknown} */
  const report = JSON.parse(packed);
  /** The one packed package, whichever shape npm used. @type {{ files: { path: string }[] }} */
  const pkg = Array.isArray(report)
    ? report[0]
    : Object.values(/** @type {Record<string, object>} */ (report))[0];
  /** Publish paths, posix and relative to `dir`, for lookup. @type {Set<string>} */
  const keep = new Set(
    pkg.files.map((/** @type {{ path: string }} */ file) => file.path),
  );
  /** Every file in the app, deepest first so directories empty before removal. @type {string[]} */
  const entries = fs
    .readdirSync(dir, { recursive: true })
    .map((entry) => entry.toString())
    .sort()
    .reverse();
  for (const entry of entries) {
    /** The entry as npm lists it: relative and posix. @type {string} */
    const rel = entry.split(path.sep).join("/");
    /** Absolute path, to stat and remove. @type {string} */
    const abs = path.join(dir, entry);
    /* node_modules is reinstalled next, so never prune it here. */
    if (rel === "node_modules" || rel.startsWith("node_modules/")) {
      continue;
    }
    if (fs.statSync(abs).isDirectory()) {
      /* Remove a directory only once npm published nothing under it. */
      if (fs.readdirSync(abs).length === 0) {
        fs.rmdirSync(abs);
      }
    } else if (keep.has(rel) === false) {
      /* A file npm would not publish is a development file. */
      fs.rmSync(abs);
    }
  }
}

export default {
  PLATFORM_KV,
  ARCH_KV,
  globFiles,
  zipDirectory,
  copyGlobFiles,
  validateProtocols,
  nativeAddonEnv,
  compileSources,
  removeSdkTools,
  removeDevFiles,
};
