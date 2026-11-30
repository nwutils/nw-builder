import child_process from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

import util from "./util.js";

/**
 * @typedef  {object}   AptRepoOptions
 * @property {string[]} debs           Paths to the `.deb` files the repository serves.
 * @property {string}   outDir         Directory the repository is written to.
 * @property {string}   [origin = "NW.js"]  Value of the `Release` file's `Origin` field.
 * @property {string}   [label]        Value of the `Release` file's `Label` field. Defaults to `origin`.
 * @property {boolean}  [sign = false] If true, sign the `Release` file with `gpg`, producing `InRelease` and `Release.gpg`, and export the public key so a client can trust the repository.
 * @property {string}   [signKey]      ID of the `gpg` key to sign with. Defaults to `gpg`'s default secret key. Requires `sign`.
 * @property {string}   [gpgPath = "gpg"]  Path to the `gpg` binary.
 * @property {string}   [dpkgDebPath = "dpkg-deb"]  Path to the `dpkg-deb` binary, used to read each package's control fields.
 */

/**
 * Generate a flat Debian apt repository from one or more `.deb` files, so an
 * installed app can be updated with `apt`. The repository has a `Packages`
 * index and a `Release` file at its root; with `sign`, the `Release` is also
 * written signed as `InRelease` and `Release.gpg`, and the public key is
 * exported next to them.
 *
 * A client trusts and uses it with a source line such as
 * `deb [signed-by=/etc/apt/keyrings/<origin>.gpg] <url> ./`.
 * @async
 * @function
 * @param  {AptRepoOptions}  options
 * @returns {Promise<string>}  Path to the repository directory.
 * @experimental
 */
async function aptRepo({
  debs,
  outDir,
  origin = "NW.js",
  label,
  sign = false,
  signKey,
  gpgPath = "gpg",
  dpkgDebPath = "dpkg-deb",
}) {
  if (Array.isArray(debs) === false || debs.length === 0) {
    throw new Error(
      `Expected "options.debs" to be a non-empty array of .deb paths. Received: ${JSON.stringify(debs)}`,
    );
  }

  if (typeof outDir !== "string" || outDir === "") {
    throw new Error(
      `Expected "options.outDir" to be a non-empty string. Received: ${JSON.stringify(outDir)}`,
    );
  }

  if (typeof sign !== "boolean") {
    throw new Error(
      `Expected "options.sign" to be a boolean. Received: ${JSON.stringify(sign)}`,
    );
  }
  if (signKey !== undefined && sign === false) {
    throw new Error(
      '"options.signKey" was passed but "options.sign" is false. Set "options.sign" to true to sign the repository.',
    );
  }

  const resolvedOutDir = path.resolve(outDir);
  await fs.promises.mkdir(resolvedOutDir, { recursive: true });

  /** Architectures seen across the packages, for the `Release` file. @type {Set<string>} */
  const architectures = new Set();
  /** One `Packages` stanza per `.deb`. @type {string[]} */
  const stanzas = [];

  for (const debPath of debs) {
    const resolvedDeb = path.resolve(debPath);
    if ((await util.fileExists(resolvedDeb)) === false) {
      throw new Error(`"options.debs" entry does not exist: ${resolvedDeb}`);
    }

    const data = await fs.promises.readFile(resolvedDeb);
    const control = readDebControl(resolvedDeb, dpkgDebPath);
    const architecture = fieldValue(control, "Architecture");
    if (architecture !== undefined) {
      architectures.add(architecture);
    }

    /* Serve each `.deb` from the repository root, so the layout is flat. */
    const fileName = path.basename(resolvedDeb);
    await fs.promises.copyFile(
      resolvedDeb,
      path.resolve(resolvedOutDir, fileName),
    );

    /*
     * `Packages` repeats each control stanza, plus where apt finds the file
     * and the hashes it checks the download against.
     */
    stanzas.push(
      [
        control.trimEnd(),
        `Filename: ${fileName}`,
        `Size: ${data.length}`,
        `MD5sum: ${hash(data, "md5")}`,
        `SHA256: ${hash(data, "sha256")}`,
      ].join("\n"),
    );
  }

  /* A blank line separates stanzas, and the file ends with one. */
  const packages = `${stanzas.join("\n\n")}\n`;
  const packagesBuffer = Buffer.from(packages, "utf8");
  const packagesGzBuffer = zlib.gzipSync(packagesBuffer);
  await fs.promises.writeFile(
    path.resolve(resolvedOutDir, "Packages"),
    packagesBuffer,
  );
  await fs.promises.writeFile(
    path.resolve(resolvedOutDir, "Packages.gz"),
    packagesGzBuffer,
  );

  /*
   * `Release` dates the index and carries the hashes of `Packages`, so a
   * signature over `Release` covers every package through the hash chain.
   */
  const release = [
    `Origin: ${origin}`,
    `Label: ${label ?? origin}`,
    `Architectures: ${[...architectures].join(" ")}`,
    "Components: main",
    `Date: ${new Date().toUTCString()}`,
    "SHA256:",
    ` ${hash(packagesBuffer, "sha256")} ${packagesBuffer.length} Packages`,
    ` ${hash(packagesGzBuffer, "sha256")} ${packagesGzBuffer.length} Packages.gz`,
    "",
  ].join("\n");
  const releasePath = path.resolve(resolvedOutDir, "Release");
  await fs.promises.writeFile(releasePath, release);

  if (sign === true) {
    const keyArgs = signKey === undefined ? [] : ["--local-user", signKey];
    /* `InRelease` is the signed index inline; `Release.gpg` is the detached signature. */
    runGpg(gpgPath, [
      ...keyArgs,
      "--batch",
      "--yes",
      "--clear-sign",
      "--output",
      path.resolve(resolvedOutDir, "InRelease"),
      releasePath,
    ]);
    runGpg(gpgPath, [
      ...keyArgs,
      "--batch",
      "--yes",
      "--detach-sign",
      "--armor",
      "--output",
      path.resolve(resolvedOutDir, "Release.gpg"),
      releasePath,
    ]);
    /* Export the public key so a client can be told to trust this repository. */
    const publicKey = runGpg(gpgPath, [
      ...keyArgs,
      "--armor",
      "--export",
      ...(signKey === undefined ? [] : [signKey]),
    ]);
    await fs.promises.writeFile(
      path.resolve(resolvedOutDir, `${slug(origin)}.asc`),
      publicKey,
    );
  }

  return resolvedOutDir;
}

/**
 * Read a `.deb`'s `control` stanza with `dpkg-deb`, which handles whichever
 * compression (`gzip`, `xz`, `zstd`) the package used for its control member.
 * @param {string} debPath      Path to the `.deb` file.
 * @param {string} dpkgDebPath  Path to the `dpkg-deb` binary.
 * @returns {string}
 */
function readDebControl(debPath, dpkgDebPath) {
  return child_process
    .execFileSync(dpkgDebPath, ["--field", debPath], { encoding: "utf8" })
    .trimEnd();
}

/**
 * Read a single field's value from a control stanza.
 * @param {string} control
 * @param {string} field
 * @returns {string | undefined}
 */
function fieldValue(control, field) {
  for (const line of control.split("\n")) {
    const separator = line.indexOf(":");
    if (separator !== -1 && line.slice(0, separator).trim() === field) {
      return line.slice(separator + 1).trim();
    }
  }
  return undefined;
}

/**
 * Hex digest of `data` under `algorithm`.
 * @param {Buffer} data
 * @param {string} algorithm
 * @returns {string}
 */
function hash(data, algorithm) {
  return crypto.createHash(algorithm).update(data).digest("hex");
}

/**
 * Lowercase `value` to the character set a file name on the repository should
 * use, so the exported key has a predictable name.
 * @param {string} value
 * @returns {string}
 */
function slug(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Run `gpg` and return its stdout, throwing with its output on failure.
 * @param {string} gpgPath
 * @param {string[]} args
 * @returns {string}
 */
function runGpg(gpgPath, args) {
  return child_process.execFileSync(gpgPath, args, { encoding: "utf8" });
}

export default aptRepo;
export { readDebControl };
