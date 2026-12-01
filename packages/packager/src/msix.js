import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import signWindows from "./windowsSign.js";
import util from "./util.js";

/**
 * Map `@nwutils` architectures to the `ProcessorArchitecture` values an MSIX
 * manifest uses and the architecture in the `.msix` file name.
 * @type {Record<string, string>}
 */
const MSIX_ARCH_KV = {
  ia32: "x86",
  x64: "x64",
  arm64: "arm64",
};

/**
 * @typedef  {object}                   MsixOptions
 * @property {string}                   appDir         Path to a built NW.js Windows application, ie. the `outDir` produced by `@nwutils/builder` for `platform: "win"`.
 * @property {string}                   appName        Name of the application. Must match the `app.name` used to build `appDir` - the executable is expected at `<appDir>/<appName>.exe`.
 * @property {string}                   version        Version, eg. `"1.2.0"`. Written to the manifest as `X.X.X.X`.
 * @property {string}                   publisher      Package `Identity` publisher, as a distinguished name, eg. `"CN=Example Corp"`. Must match the subject of the certificate the MSIX is signed with, or Windows refuses to install it.
 * @property {string}                   logo           Path to a square `.png` used for the package and tile logos.
 * @property {"ia32" | "x64" | "arm64"} [arch]         Target architecture. Defaults to the host architecture.
 * @property {string}                   [outDir]       Directory the resulting `.msix` file is written to. Defaults to the parent directory of `appDir`.
 * @property {string}                   [identityName] Package `Identity` name (letters, digits, periods and dashes). Defaults to a name derived from `appName`.
 * @property {string}                   [displayName]  Display name shown to users. Defaults to `appName`.
 * @property {string}                   [publisherDisplayName] Human-readable publisher name. Defaults to `publisher`.
 * @property {string}                   [description]  Application description. Defaults to `displayName`.
 * @property {import("./windowsSign.js").WindowsSignOptions} [sign] Sign the `.msix` with signtool. The certificate's subject must equal `publisher`.
 * @property {string}                   [makeappxPath = "makeappx"] Path to the Windows SDK `makeappx` tool.
 */

/**
 * Package a built NW.js Windows application as an MSIX.
 *
 * This composes with `@nwutils/builder`: run it against the `outDir` (and
 * `app.name`) produced for `platform: "win"`. It writes an `AppxManifest.xml`
 * and packs the app with the Windows SDK's `makeappx`, so it needs a Windows
 * host with the SDK installed, the way the DMG packager needs MacOS. An MSIX
 * must be signed to install; pass `sign`, with a certificate whose subject
 * matches `publisher`.
 * @async
 * @function
 * @param  {MsixOptions}  options
 * @returns {Promise<string>}  Path to the resulting `.msix` file.
 * @experimental
 */
async function msix({
  appDir,
  appName,
  version,
  publisher,
  logo,
  arch,
  outDir,
  identityName,
  displayName,
  publisherDisplayName,
  description,
  sign,
  makeappxPath = "makeappx",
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

  if (typeof version !== "string" || /^[0-9]/.test(version) === false) {
    throw new Error(
      `Expected "options.version" to be a version string starting with a digit, eg. "1.2.0". Received: ${JSON.stringify(version)}`,
    );
  }

  if (typeof publisher !== "string" || publisher === "") {
    throw new Error(
      `Expected "options.publisher" to be the package publisher as a distinguished name, eg. "CN=Example Corp". It must match the signing certificate's subject. Received: ${JSON.stringify(publisher)}`,
    );
  }

  if (typeof logo !== "string" || logo === "") {
    throw new Error(
      `Expected "options.logo" to be a path to a square .png logo. Received: ${JSON.stringify(logo)}`,
    );
  }
  const resolvedLogo = path.resolve(logo);
  if ((await util.fileExists(resolvedLogo)) === false) {
    throw new Error(`"options.logo" does not exist: ${resolvedLogo}`);
  }

  const resolvedArch =
    /** @type {"ia32" | "x64" | "arm64" | undefined} */ (arch) ??
    /** @type {"ia32" | "x64" | "arm64"} */ (
      /** @type {unknown} */ (process.arch)
    );
  /* `Object.hasOwn` so inherited keys such as "constructor" aren't mistaken for architectures. */
  const msixArch = Object.hasOwn(MSIX_ARCH_KV, resolvedArch)
    ? MSIX_ARCH_KV[resolvedArch]
    : undefined;
  if (msixArch === undefined) {
    throw new Error(
      `Expected "options.arch" to be "ia32", "x64" or "arm64". Received: ${JSON.stringify(arch)}`,
    );
  }

  const resolvedAppDir = path.resolve(appDir);
  const executablePath = path.resolve(resolvedAppDir, `${appName}.exe`);
  if ((await util.fileExists(executablePath)) === false) {
    throw new Error(
      `Expected the NW.js executable to exist at ${executablePath}. Does "options.appName" match the "app.name" used to build "options.appDir" for "platform: \\"win\\""?`,
    );
  }

  /* Identity names allow letters, digits, periods and dashes only. */
  const resolvedIdentityName =
    identityName ?? appName.replace(/[^A-Za-z0-9.-]/g, "-");

  const resolvedOutDir = path.resolve(outDir ?? path.dirname(resolvedAppDir));
  await fs.promises.mkdir(resolvedOutDir, { recursive: true });

  const layoutDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "nwutils-packager-"),
  );

  try {
    /* The layout `makeappx` packs: the app, the manifest and the assets. */
    await fs.promises.cp(resolvedAppDir, layoutDir, {
      recursive: true,
      force: true,
      verbatimSymlinks: true,
    });

    /*
     * The manifest references three logos. Ship the one provided logo under
     * each name; Windows scales it. A real app should supply sized assets.
     */
    const assetsDir = path.resolve(layoutDir, "Assets");
    await fs.promises.mkdir(assetsDir, { recursive: true });
    for (const name of [
      "StoreLogo.png",
      "Square150x150Logo.png",
      "Square44x44Logo.png",
    ]) {
      await fs.promises.cp(resolvedLogo, path.resolve(assetsDir, name), {
        force: true,
      });
    }

    await fs.promises.writeFile(
      path.resolve(layoutDir, "AppxManifest.xml"),
      buildAppxManifest({
        identityName: resolvedIdentityName,
        publisher,
        /* MSIX versions are four parts; pad a shorter one with zeros. */
        version: [...version.split(".").slice(0, 4), "0", "0", "0", "0"]
          .slice(0, 4)
          .join("."),
        arch: msixArch,
        displayName: displayName ?? appName,
        publisherDisplayName: publisherDisplayName ?? publisher,
        description: description ?? displayName ?? appName,
        executable: `${appName}.exe`,
        appId: resolvedIdentityName.replace(/[^A-Za-z0-9]/g, ""),
      }),
    );

    const msixFilePath = path.resolve(
      resolvedOutDir,
      `${appName}-${msixArch}.msix`,
    );
    try {
      child_process.execFileSync(
        makeappxPath,
        ["pack", "/o", "/d", layoutDir, "/p", msixFilePath],
        { stdio: "inherit" },
      );
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") {
        throw new Error(
          `Could not find "makeappx" at ${JSON.stringify(makeappxPath)}. Install the Windows SDK (which provides "makeappx" and "signtool") and run on a Windows host, or pass its path as "options.makeappxPath".`,
          { cause: error },
        );
      }
      throw error;
    }

    /* An MSIX must be signed to install, with a certificate whose subject is `publisher`. */
    if (sign !== undefined) {
      await signWindows({ ...sign, file: msixFilePath });
    }

    return msixFilePath;
  } finally {
    await fs.promises.rm(layoutDir, { recursive: true, force: true });
  }
}

/**
 * Build the `AppxManifest.xml` for a full-trust desktop MSIX of a NW.js app.
 * @param {object} options
 * @param {string} options.identityName
 * @param {string} options.publisher
 * @param {string} options.version                Four-part version, eg. `"1.2.0.0"`.
 * @param {string} options.arch
 * @param {string} options.displayName
 * @param {string} options.publisherDisplayName
 * @param {string} options.description
 * @param {string} options.executable
 * @param {string} options.appId
 * @returns {string}
 */
function buildAppxManifest({
  identityName,
  publisher,
  version,
  arch,
  displayName,
  publisherDisplayName,
  description,
  executable,
  appId,
}) {
  /* Escape a value for an XML attribute or text node. */
  const xml = (/** @type {string} */ value) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"',
    '         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"',
    '         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities">',
    `  <Identity Name="${xml(identityName)}" Publisher="${xml(publisher)}" Version="${xml(version)}" ProcessorArchitecture="${xml(arch)}" />`,
    "  <Properties>",
    `    <DisplayName>${xml(displayName)}</DisplayName>`,
    `    <PublisherDisplayName>${xml(publisherDisplayName)}</PublisherDisplayName>`,
    "    <Logo>Assets\\StoreLogo.png</Logo>",
    "  </Properties>",
    "  <Dependencies>",
    '    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.22621.0" />',
    "  </Dependencies>",
    "  <Resources>",
    '    <Resource Language="en-us" />',
    "  </Resources>",
    "  <Capabilities>",
    '    <rescap:Capability Name="runFullTrust" />',
    "  </Capabilities>",
    "  <Applications>",
    `    <Application Id="${xml(appId)}" Executable="${xml(executable)}" EntryPoint="Windows.FullTrustApplication">`,
    `      <uap:VisualElements DisplayName="${xml(displayName)}" Description="${xml(description)}" BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" />`,
    "    </Application>",
    "  </Applications>",
    "</Package>",
    "",
  ].join("\n");
}

export default msix;
export { buildAppxManifest };
