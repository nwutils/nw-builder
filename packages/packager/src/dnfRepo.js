import child_process from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import util from "./util.js";

/**
 * @typedef  {object}   DnfRepoOptions
 * @property {string[]} rpms           Paths to the `.rpm` files the repository serves.
 * @property {string}   outDir         Directory the repository is written to.
 * @property {string}   [origin = "NW.js"]  Names the exported public key file, `<origin>.asc`.
 * @property {boolean}  [sign = false] If true, sign the repository metadata (`repodata/repomd.xml`) with `gpg`, producing `repomd.xml.asc`, and export the public key so a client can verify it with `repo_gpgcheck`.
 * @property {string}   [signKey]      ID of the `gpg` key to sign with. Defaults to `gpg`'s default secret key. Requires `sign`.
 * @property {string}   [gpgPath = "gpg"]  Path to the `gpg` binary.
 * @property {string}   [createrepoPath = "createrepo_c"]  Path to the `createrepo_c` binary, which builds the repository metadata.
 */

/**
 * Generate a dnf/yum repository from one or more `.rpm` files, so an installed
 * app can be updated with `dnf`. `createrepo_c` writes the `repodata`; with
 * `sign`, the metadata is also signed as `repodata/repomd.xml.asc` and the
 * public key exported next to it.
 *
 * A client trusts and uses it with a `.repo` file whose `baseurl` points here,
 * and, when signed, `repo_gpgcheck=1` with `gpgkey` set to the exported key.
 * @async
 * @function
 * @param  {DnfRepoOptions}  options
 * @returns {Promise<string>}  Path to the repository directory.
 * @experimental
 */
async function dnfRepo({
  rpms,
  outDir,
  origin = "NW.js",
  sign = false,
  signKey,
  gpgPath = "gpg",
  createrepoPath = "createrepo_c",
}) {
  if (Array.isArray(rpms) === false || rpms.length === 0) {
    throw new Error(
      `Expected "options.rpms" to be a non-empty array of .rpm paths. Received: ${JSON.stringify(rpms)}`,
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

  /* Serve each `.rpm` from the repository root, so `createrepo_c` indexes them. */
  for (const rpmPath of rpms) {
    const resolvedRpm = path.resolve(rpmPath);
    if ((await util.fileExists(resolvedRpm)) === false) {
      throw new Error(`"options.rpms" entry does not exist: ${resolvedRpm}`);
    }
    await fs.promises.copyFile(
      resolvedRpm,
      path.resolve(resolvedOutDir, path.basename(resolvedRpm)),
    );
  }

  /* `createrepo_c` writes `repodata/` with the package index and its checksums. */
  child_process.execFileSync(createrepoPath, [resolvedOutDir], {
    stdio: "inherit",
  });

  if (sign === true) {
    const keyArgs = signKey === undefined ? [] : ["--local-user", signKey];
    /*
     * Sign the metadata index. Its `repomd.xml` carries the checksums of the
     * other metadata, so one signature over it covers the whole repository.
     */
    child_process.execFileSync(
      gpgPath,
      [
        ...keyArgs,
        "--batch",
        "--yes",
        "--detach-sign",
        "--armor",
        "--output",
        path.resolve(resolvedOutDir, "repodata", "repomd.xml.asc"),
        path.resolve(resolvedOutDir, "repodata", "repomd.xml"),
      ],
      { stdio: "inherit" },
    );
    /* Export the public key so a client can verify the metadata signature. */
    const publicKey = child_process.execFileSync(
      gpgPath,
      [
        ...keyArgs,
        "--armor",
        "--export",
        ...(signKey === undefined ? [] : [signKey]),
      ],
      { encoding: "utf8" },
    );
    await fs.promises.writeFile(
      path.resolve(resolvedOutDir, `${slug(origin)}.asc`),
      publicKey,
    );
  }

  return resolvedOutDir;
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

export default dnfRepo;
