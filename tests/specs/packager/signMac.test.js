import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import signMac, {
  codesignArgs,
  collectNestedBundles,
} from "../../../packages/packager/src/signMac.js";

describe("packager/signMac/codesignArgs", function () {
  it("signs with the hardened runtime, a timestamp and entitlements", function () {
    const args = codesignArgs({
      signIdentity: "Developer ID Application: ACME (TEAMID)",
      runtime: true,
      timestamp: true,
      entitlements: "/tmp/ent.plist",
      keychain: undefined,
      target: "/tmp/Demo.app",
    });
    assert.deepEqual(args, [
      "--force",
      "--sign",
      "Developer ID Application: ACME (TEAMID)",
      "--options",
      "runtime",
      "--timestamp",
      "--entitlements",
      "/tmp/ent.plist",
      "/tmp/Demo.app",
    ]);
  });

  it("omits the runtime, timestamp, entitlements and keychain when unset", function () {
    const args = codesignArgs({
      signIdentity: "-",
      runtime: false,
      timestamp: false,
      entitlements: undefined,
      keychain: undefined,
      target: "/tmp/Demo.app",
    });
    assert.deepEqual(args, ["--force", "--sign", "-", "/tmp/Demo.app"]);
  });

  it("passes a keychain when given", function () {
    const args = codesignArgs({
      signIdentity: "-",
      runtime: false,
      timestamp: false,
      entitlements: undefined,
      keychain: "/tmp/build.keychain",
      target: "/tmp/Demo.app",
    });
    assert.deepEqual(args, [
      "--force",
      "--sign",
      "-",
      "--keychain",
      "/tmp/build.keychain",
      "/tmp/Demo.app",
    ]);
  });
});

describe("packager/signMac/collectNestedBundles", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {string} */
  let bundlePath;

  before(async function () {
    tmpDir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "nwutils-signmac-nested-"),
    );
    bundlePath = path.join(tmpDir, "Demo.app");
    const frameworks = path.join(bundlePath, "Contents", "Frameworks");
    /* A framework, a helper app, and a helper nested inside the framework. */
    await fs.promises.mkdir(
      path.join(frameworks, "nwjs Framework.framework", "Helpers", "x.app"),
      { recursive: true },
    );
    await fs.promises.mkdir(path.join(frameworks, "nwjs Helper.app"), {
      recursive: true,
    });
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  it("returns nested bundles deepest first", async function () {
    const nested = await collectNestedBundles(bundlePath);
    /* The helper inside the framework must come before the framework itself. */
    const deepHelper = path.join(
      bundlePath,
      "Contents",
      "Frameworks",
      "nwjs Framework.framework",
      "Helpers",
      "x.app",
    );
    const framework = path.join(
      bundlePath,
      "Contents",
      "Frameworks",
      "nwjs Framework.framework",
    );
    assert.ok(nested.indexOf(deepHelper) < nested.indexOf(framework));
    assert.ok(
      nested.includes(
        path.join(bundlePath, "Contents", "Frameworks", "nwjs Helper.app"),
      ),
    );
  });

  it("returns nothing for an app with no Frameworks directory", async function () {
    const bare = path.join(tmpDir, "Bare.app");
    await fs.promises.mkdir(path.join(bare, "Contents", "MacOS"), {
      recursive: true,
    });
    assert.deepEqual(await collectNestedBundles(bare), []);
  });
});

describe("packager/signMac", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {object} */
  let base;

  before(async function () {
    tmpDir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "nwutils-signmac-"),
    );
    const appDir = path.join(tmpDir, "app");
    await fs.promises.mkdir(
      path.join(appDir, "Demo.app", "Contents", "MacOS"),
      { recursive: true },
    );
    base = { appDir, appName: "Demo", signIdentity: "-" };
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws without a signing identity", async function () {
    await assert.rejects(
      signMac({ ...base, signIdentity: "" }),
      /options.signIdentity/,
    );
  });

  it("throws when the app bundle is missing", async function () {
    await assert.rejects(
      signMac({ ...base, appName: "NotDemo" }),
      /app bundle to exist/,
    );
  });
});
