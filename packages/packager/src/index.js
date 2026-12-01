import appImage from "./appImage.js";
import deb from "./deb.js";
import rpm from "./rpm.js";
import msix from "./msix.js";
import dmg from "./dmg.js";
import nsis from "./nsis.js";
import util from "./util.js";

/**
 * Supported packaged output formats.
 *
 * `AppImage`, `deb` and `rpm` package a Linux build. `MSIX` and `NSIS`
 * package a Windows build. `dmg` packages a MacOS build. `"AppImage"`,
 * `"nsis"` and `"dmg"` are implemented today - `"deb"`, `"rpm"` and `"msix"`
 * are not implemented yet, and are accepted so this option doesn't need to
 * change shape once they land.
 * @typedef {"AppImage" | "deb" | "rpm" | "msix" | "nsis" | "dmg"} PackageFormat
 */

/**
 * Where releases are published, for packagers that support self updating.
 * @typedef {import("./appImage.js").PublishOptions} PublishOptions
 * @typedef {import("./windowsSign.js").WindowsSignOptions} WindowsSignOptions
 */

/**
 * Package a built NW.js application.
 * @async
 * @function
 * @param  {{format: PackageFormat} & Record<string, any>}  options  `format`, plus the options the matching packager (eg. `appImage`, `nsis` or `dmg`) expects.
 * @returns {Promise<string>}  Path to the resulting packaged artifact.
 * @experimental
 */
async function packager({ format, ...options }) {
  switch (format) {
    case "AppImage":
      return appImage(/** @type {any} */ (options));
    case "nsis":
      return nsis(/** @type {any} */ (options));
    case "dmg":
      return dmg(/** @type {any} */ (options));
    case "deb":
      return deb(/** @type {any} */ (options));
    case "rpm":
      return rpm(/** @type {any} */ (options));
    case "msix":
      return msix(/** @type {any} */ (options));
    default:
      throw new Error(
        `Expected options.format to be one of "AppImage", "deb", "rpm", "msix", "nsis" or "dmg". Got ${JSON.stringify(format)}.`,
      );
  }
}

export default packager;

/* Lets nw-builder quote a path for a desktop entry's `Exec` with the same rules. */
const { desktopExecArg } = util;
export { desktopExecArg };
export { default as aptRepo } from "./aptRepo.js";
export { default as dnfRepo } from "./dnfRepo.js";
export { default as signWindows } from "./windowsSign.js";
export { default as signMac } from "./signMac.js";
export { default as notarizeMac } from "./notarizeMac.js";
export { default as publish } from "./publish.js";
