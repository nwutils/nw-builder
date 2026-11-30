import child_process from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import util from "./util.js";

/**
 * @typedef  {object}  WindowsSignOptions
 * @property {string}  file             Path to the PE file to sign, eg. an `.exe`, `.dll` or `.msi`.
 * @property {string}  certificateFile  Path to the code signing certificate as a PKCS#12 file (`.p12` or `.pfx`).
 * @property {string}  [password]       Password for `certificateFile`. Defaults to the `CSC_KEY_PASSWORD` environment variable.
 * @property {string}  [timestampUrl]   RFC 3161 timestamp server URL, eg. `"http://timestamp.digicert.com"`. When set, the signature stays valid after the certificate expires. Needs network access.
 * @property {string}  [name]           Description of the signed content, shown in the User Account Control prompt.
 * @property {"sha256" | "sha384" | "sha512"} [hash = "sha256"] Digest algorithm for the signature.
 * @property {string}  [osslsigncodePath = "osslsigncode"] Path to the `osslsigncode` binary, used off Windows.
 * @property {string}  [signtoolPath]   Path to Microsoft's `signtool`. Used on Windows; defaults to `signtool` on the `PATH` there.
 */

/**
 * Authenticode sign a Windows PE file in place. On Windows it uses Microsoft's
 * `signtool`; on other platforms, `osslsigncode`, so a Windows build can be
 * signed from Linux or MacOS.
 * @async
 * @function
 * @param  {WindowsSignOptions}  options
 * @returns {Promise<string>}  Path to the signed file (the same `file`).
 * @experimental
 */
async function signWindows({
  file,
  certificateFile,
  password = process.env.CSC_KEY_PASSWORD,
  timestampUrl,
  name,
  hash = "sha256",
  osslsigncodePath = "osslsigncode",
  signtoolPath,
}) {
  if (typeof file !== "string" || file === "") {
    throw new Error(
      `Expected "options.file" to be a non-empty string. Received: ${JSON.stringify(file)}`,
    );
  }
  const resolvedFile = path.resolve(file);
  if ((await util.fileExists(resolvedFile)) === false) {
    throw new Error(`"options.file" does not exist: ${resolvedFile}`);
  }

  if (typeof certificateFile !== "string" || certificateFile === "") {
    throw new Error(
      `Expected "options.certificateFile" to be a path to a PKCS#12 certificate. Received: ${JSON.stringify(certificateFile)}`,
    );
  }
  const resolvedCertificate = path.resolve(certificateFile);
  if ((await util.fileExists(resolvedCertificate)) === false) {
    throw new Error(
      `"options.certificateFile" does not exist: ${resolvedCertificate}`,
    );
  }

  if (typeof password !== "string" || password === "") {
    throw new Error(
      'Expected a certificate password in "options.password" or the CSC_KEY_PASSWORD environment variable.',
    );
  }

  if (hash !== "sha256" && hash !== "sha384" && hash !== "sha512") {
    throw new Error(
      `Expected "options.hash" to be "sha256", "sha384" or "sha512". Received: ${JSON.stringify(hash)}`,
    );
  }

  /* On Windows, sign with Microsoft's signtool; elsewhere, osslsigncode. */
  if (process.platform === "win32" || signtoolPath !== undefined) {
    child_process.execFileSync(
      signtoolPath ?? "signtool",
      [
        "sign",
        "/fd",
        hash,
        "/f",
        resolvedCertificate,
        "/p",
        password,
        /* A timestamp keeps the signature valid past the certificate's expiry. */
        ...(timestampUrl === undefined
          ? []
          : ["/tr", timestampUrl, "/td", hash]),
        ...(name === undefined ? [] : ["/d", name]),
        resolvedFile,
      ],
      { stdio: "inherit" },
    );
    return resolvedFile;
  }

  /*
   * osslsigncode cannot sign in place, so it writes to a temporary file that
   * then replaces the original.
   */
  const signedFile = `${resolvedFile}.signed`;
  child_process.execFileSync(
    osslsigncodePath,
    [
      "sign",
      "-pkcs12",
      resolvedCertificate,
      "-pass",
      password,
      "-h",
      hash,
      ...(timestampUrl === undefined ? [] : ["-ts", timestampUrl]),
      ...(name === undefined ? [] : ["-n", name]),
      "-in",
      resolvedFile,
      "-out",
      signedFile,
    ],
    { stdio: "inherit" },
  );
  await fs.promises.rename(signedFile, resolvedFile);
  return resolvedFile;
}

/**
 * Build signing options from the environment, so a Windows build can be signed
 * in CI without passing a `sign` option. Reads `CSC_LINK` (a path to a PKCS#12
 * certificate, or its base64 for a secret) and `CSC_KEY_PASSWORD`. Returns
 * `undefined` when `CSC_LINK` is not set, ie. no signing.
 * @async
 * @function
 * @param  {string}  tmpDir  Directory a base64 `CSC_LINK` is decoded into.
 * @returns {Promise<{ certificateFile: string, password: string | undefined } | undefined>}
 * @experimental
 */
async function windowsSignFromEnv(tmpDir) {
  const link = process.env.CSC_LINK;
  if (link === undefined || link === "") {
    return undefined;
  }
  /** `CSC_LINK` is a file path, or base64-encoded PKCS#12 for a CI secret. @type {string} */
  let certificateFile = path.resolve(link);
  if ((await util.fileExists(certificateFile)) === false) {
    certificateFile = path.resolve(tmpDir, "certificate.p12");
    await fs.promises.writeFile(certificateFile, Buffer.from(link, "base64"));
  }
  return { certificateFile, password: process.env.CSC_KEY_PASSWORD };
}

export default signWindows;
export { windowsSignFromEnv };
