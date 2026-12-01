import child_process from "node:child_process";

import util from "./util.js";

/**
 * @typedef  {object}   NotarizeMacOptions
 * @property {string}   file              Path to the signed artifact to notarize - a `.dmg`, `.pkg`, or a `.zip` of a `.app`. `notarytool` won't take a bare `.app`.
 * @property {string}   [apiKey]          Path to the App Store Connect API key (`.p8`). Use this trio, or the Apple ID trio below.
 * @property {string}   [apiKeyId]        App Store Connect API key id.
 * @property {string}   [apiIssuer]       App Store Connect API issuer id.
 * @property {string}   [appleId]         Apple ID email. Use this trio, or the API key trio above.
 * @property {string}   [applePassword]   App-specific password for `appleId`.
 * @property {string}   [teamId]          Apple Developer team id.
 * @property {boolean}  [wait=true]       Wait for notarization to finish (`--wait`), so a failure is caught before stapling.
 * @property {boolean}  [staple=true]     Staple the notarization ticket to `file` after it is accepted, so Gatekeeper validates offline. A `.zip` can't be stapled.
 * @property {string}   [xcrunPath="xcrun"] Path to `xcrun`, which runs `notarytool` and `stapler`.
 */

/**
 * Notarize a signed MacOS artifact with Apple and staple the ticket to it.
 *
 * Notarization uploads the artifact to Apple, which checks it is signed with
 * a Developer ID identity and the hardened runtime, then issues a ticket.
 * Stapling attaches the ticket so Gatekeeper accepts the app without a network
 * check. `notarytool` and `stapler` ship with Xcode, so this runs on a MacOS
 * host with Xcode installed.
 *
 * Pass either the App Store Connect API key trio (`apiKey`, `apiKeyId`,
 * `apiIssuer`) or the Apple ID trio (`appleId`, `applePassword`, `teamId`).
 * @async
 * @function
 * @param  {NotarizeMacOptions}  options
 * @returns {Promise<string>}  Path to the notarized `file`.
 * @experimental
 */
async function notarizeMac({
  file,
  apiKey,
  apiKeyId,
  apiIssuer,
  appleId,
  applePassword,
  teamId,
  wait = true,
  staple = true,
  xcrunPath = "xcrun",
}) {
  if (typeof file !== "string" || file === "") {
    throw new Error(
      `Expected "options.file" to be a path to a signed .dmg, .pkg or .zip. Received: ${JSON.stringify(file)}`,
    );
  }
  if ((await util.fileExists(file)) === false) {
    throw new Error(`"options.file" does not exist: ${file}`);
  }

  /* Build the submit arguments, which also validates that one credential set was given. */
  const submitArgs = notarytoolArgs({
    file,
    apiKey,
    apiKeyId,
    apiIssuer,
    appleId,
    applePassword,
    teamId,
    wait,
  });

  /* Upload to Apple and, with `wait`, block until it is accepted or rejected. */
  run(xcrunPath, submitArgs);

  /* A stapled ticket lets Gatekeeper validate the app offline; a `.zip` can't hold one. */
  if (staple === true && file.endsWith(".zip") === false) {
    run(xcrunPath, ["stapler", "staple", file]);
  }

  return file;
}

/**
 * Build the `xcrun notarytool submit` arguments, picking the credential set.
 * @param {object}            options
 * @param {string}            options.file
 * @param {string|undefined}  options.apiKey
 * @param {string|undefined}  options.apiKeyId
 * @param {string|undefined}  options.apiIssuer
 * @param {string|undefined}  options.appleId
 * @param {string|undefined}  options.applePassword
 * @param {string|undefined}  options.teamId
 * @param {boolean}           options.wait
 * @returns {string[]}
 */
function notarytoolArgs({
  file,
  apiKey,
  apiKeyId,
  apiIssuer,
  appleId,
  applePassword,
  teamId,
  wait,
}) {
  const args = ["notarytool", "submit", file];
  /* The API key trio is preferred: it has no 2FA and no per-upload password. */
  if (
    apiKey !== undefined &&
    apiKeyId !== undefined &&
    apiIssuer !== undefined
  ) {
    args.push("--key", apiKey, "--key-id", apiKeyId, "--issuer", apiIssuer);
  } else if (
    appleId !== undefined &&
    applePassword !== undefined &&
    teamId !== undefined
  ) {
    args.push(
      "--apple-id",
      appleId,
      "--password",
      applePassword,
      "--team-id",
      teamId,
    );
  } else {
    /* Neither full credential set was given, so Apple can't be reached. */
    throw new Error(
      'Expected either the API key trio ("apiKey", "apiKeyId", "apiIssuer") or the Apple ID trio ("appleId", "applePassword", "teamId").',
    );
  }
  /* Wait so a rejection is caught here, before stapling a ticket that doesn't exist. */
  if (wait === true) {
    args.push("--wait");
  }
  return args;
}

/**
 * Run `xcrun`, turning a missing tool into an error that says so.
 * @param {string} xcrunPath
 * @param {string[]} args
 * @returns {void}
 */
function run(xcrunPath, args) {
  try {
    child_process.execFileSync(xcrunPath, args, { stdio: "inherit" });
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") {
      throw new Error(
        `Could not find ${JSON.stringify(xcrunPath)}. "xcrun", "notarytool" and "stapler" ship with Xcode, so apps are notarized on a MacOS host with Xcode installed. Otherwise pass its path as "options.xcrunPath".`,
        { cause: error },
      );
    }
    throw error;
  }
}

export default notarizeMac;
export { notarytoolArgs };
