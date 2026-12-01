import child_process from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import util from "./util.js";

/**
 * @typedef  {object}          SignMacOptions
 * @property {string}          appDir                 Path to a built NW.js MacOS application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "osx"`.
 * @property {string}          appName                Name of the application. Must match the `app.name` used to build `appDir` - the bundle is expected at `<appDir>/<appName>.app`.
 * @property {string}          signIdentity           Code signing identity, eg. `"Developer ID Application: ACME (TEAMID)"`, or `"-"` to sign ad-hoc. Notarization needs a Developer ID identity, not an ad-hoc signature.
 * @property {string}          [entitlements]         Path to the entitlements plist applied to the main executable, eg. the JIT entitlements Chromium needs.
 * @property {string}          [entitlementsInherit]  Path to the entitlements plist applied to the nested helper apps, which inherit the main app's entitlements. Defaults to `entitlements`.
 * @property {boolean}         [hardenedRuntime=true] Sign with the hardened runtime (`--options runtime`), which notarization requires. Forced off for an ad-hoc signature, which can't have it.
 * @property {boolean}         [timestamp]            Add a secure timestamp (`--timestamp`), which notarization requires. Defaults to `true` for a real identity and `false` for an ad-hoc one, which can't have one.
 * @property {string}          [keychain]             Keychain to find `signIdentity` in. Defaults to the search list, so unset unless the identity is in a non-default keychain.
 * @property {string}          [codesignPath="codesign"] Path to `codesign`, which signs the app.
 */

/**
 * Sign a built NW.js MacOS application for distribution and notarization.
 *
 * A NW.js app nests helper apps and a framework under
 * `Contents/Frameworks`. Apple requires each nested bundle to be signed
 * before the bundle that contains it, so this signs inside out - the
 * framework and helper apps first, the main app last - rather than relying on
 * `codesign --deep`, which Apple discourages because it signs in the wrong
 * order and can't apply the helpers' inherited entitlements.
 *
 * `codesign` is part of MacOS, so this runs on a MacOS host. Sign before
 * packaging with `dmg`, unless `dmg`'s `publish` is set, which changes the
 * bundle after signing.
 * @async
 * @function
 * @param  {SignMacOptions}  options
 * @returns {Promise<string>}  Path to the signed `.app` bundle.
 * @experimental
 */
async function signMac({
  appDir,
  appName,
  signIdentity,
  entitlements,
  entitlementsInherit,
  hardenedRuntime = true,
  timestamp,
  keychain,
  codesignPath = "codesign",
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

  if (typeof signIdentity !== "string" || signIdentity === "") {
    throw new Error(
      `Expected "options.signIdentity" to be a code signing identity, eg. "Developer ID Application: ACME (TEAMID)", or "-" for ad-hoc. Received: ${JSON.stringify(signIdentity)}`,
    );
  }

  const bundlePath = path.resolve(appDir, `${appName}.app`);
  if ((await util.fileExists(bundlePath)) === false) {
    throw new Error(
      `Expected the app bundle to exist at ${bundlePath}. Does "options.appName" match the "app.name" used to build "options.appDir" for "platform: \\"osx\\""?`,
    );
  }

  /* An ad-hoc signature can have neither the hardened runtime nor a secure timestamp. */
  const adHoc = signIdentity === "-";
  const runtime = hardenedRuntime === true && adHoc === false;
  const useTimestamp = (timestamp ?? adHoc === false) && adHoc === false;
  /* Helpers inherit the main app's entitlements unless given their own. */
  const inheritEntitlements = entitlementsInherit ?? entitlements;

  /* Sign the deepest nested bundles first, so each is signed before its container. */
  const nested = await collectNestedBundles(bundlePath);
  for (const target of nested) {
    run(
      codesignPath,
      codesignArgs({
        signIdentity,
        runtime,
        timestamp: useTimestamp,
        /* Only app bundles carry entitlements; a framework is signed without them. */
        entitlements: target.endsWith(".app") ? inheritEntitlements : undefined,
        keychain,
        target,
      }),
    );
  }

  /* The main app is signed last, with the app's own entitlements. */
  run(
    codesignPath,
    codesignArgs({
      signIdentity,
      runtime,
      timestamp: useTimestamp,
      entitlements,
      keychain,
      target: bundlePath,
    }),
  );

  return bundlePath;
}

/**
 * Find the `.app` and `.framework` bundles nested under the app's
 * `Contents/Frameworks`, deepest first, so each is signed before its
 * container.
 * @param {string} bundlePath  Path to the `.app` bundle.
 * @returns {Promise<string[]>}  Nested bundle paths, longest (deepest) first.
 */
async function collectNestedBundles(bundlePath) {
  const frameworksDir = path.resolve(bundlePath, "Contents", "Frameworks");
  /* An app with no bundled frameworks (eg. a stripped build) has nothing nested to sign. */
  if ((await util.fileExists(frameworksDir)) === false) {
    return [];
  }
  /** @type {string[]} */
  const bundles = [];
  /* Walk the tree, treating a `.app` or `.framework` as a leaf so its own contents aren't collected. */
  const walk = async (/** @type {string} */ dir) => {
    for (const entry of await fs.promises.readdir(dir, {
      withFileTypes: true,
    })) {
      /* A symbolic link inside a framework is part of its signed contents, not a bundle to sign on its own. */
      if (entry.isDirectory() === false) {
        continue;
      }
      const entryPath = path.resolve(dir, entry.name);
      if (entry.name.endsWith(".app") || entry.name.endsWith(".framework")) {
        bundles.push(entryPath);
        continue;
      }
      await walk(entryPath);
    }
  };
  await walk(frameworksDir);
  /* Longest path first so a bundle nested inside another is signed before it. */
  return bundles.sort((a, b) => b.length - a.length);
}

/**
 * Build the `codesign` arguments for one bundle.
 * @param {object}            options
 * @param {string}            options.signIdentity
 * @param {boolean}           options.runtime       Sign with the hardened runtime.
 * @param {boolean}           options.timestamp     Add a secure timestamp.
 * @param {string|undefined}  options.entitlements  Entitlements plist path, if any.
 * @param {string|undefined}  options.keychain      Keychain to search, if any.
 * @param {string}            options.target        Path to the bundle to sign.
 * @returns {string[]}
 */
function codesignArgs({
  signIdentity,
  runtime,
  timestamp,
  entitlements,
  keychain,
  target,
}) {
  return [
    /* Replace any existing signature, so re-signing a staged copy works. */
    "--force",
    "--sign",
    signIdentity,
    /* Notarization rejects an app without the hardened runtime. */
    ...(runtime === true ? ["--options", "runtime"] : []),
    /* Notarization rejects a signature without a secure timestamp. */
    ...(timestamp === true ? ["--timestamp"] : []),
    /* Grant the entitlements the app (or its helpers) need under the hardened runtime. */
    ...(entitlements !== undefined ? ["--entitlements", entitlements] : []),
    /* Look for the identity in a specific keychain, eg. a CI build keychain. */
    ...(keychain !== undefined ? ["--keychain", keychain] : []),
    target,
  ];
}

/**
 * Run `codesign`, turning a missing tool into an error that says so.
 * @param {string} codesignPath
 * @param {string[]} args
 * @returns {void}
 */
function run(codesignPath, args) {
  try {
    child_process.execFileSync(codesignPath, args, { stdio: "inherit" });
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") {
      throw new Error(
        `Could not find ${JSON.stringify(codesignPath)}. "codesign" is part of MacOS, so apps are signed on a MacOS host. Otherwise pass its path as "options.codesignPath".`,
        { cause: error },
      );
    }
    throw error;
  }
}

export default signMac;
export { codesignArgs, collectNestedBundles };
