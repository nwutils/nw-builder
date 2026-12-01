import assert from "node:assert/strict";
import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after, before, describe, it } from "node:test";

import signMac from "../../../packages/packager/src/signMac.js";

/*
 * This runs the real `codesign`, so it only runs on MacOS, and only when the
 * workflow has put a self-signed code signing identity in a build keychain and
 * named it in `CODESIGN_IDENTITY` - see .github/workflows/ci-packager.yml. A
 * self-signed identity can't be notarized (only Apple-issued Developer ID
 * identities can), but it proves the inside-out signing, the hardened runtime
 * and the entitlements that notarization would check.
 */
const identity = process.env.CODESIGN_IDENTITY;
const keychain = process.env.CODESIGN_KEYCHAIN;

describe(
  "packager/signMac real codesign test suite",
  { skip: process.platform !== "darwin" || identity === undefined },
  function () {
    /** @type {string} */
    let tmpDir;
    /** @type {string} */
    let appDir;

    before(async function () {
      tmpDir = await fs.promises.mkdtemp(
        path.join(os.tmpdir(), "nwutils-signmac-real-"),
      );
      appDir = path.join(tmpDir, "app");
      /* A main app with one nested helper app, like a NW.js build's helpers. */
      await writeBundle(path.join(appDir, "Demo.app"), "Demo");
      await writeBundle(
        path.join(appDir, "Demo.app", "Contents", "Frameworks", "Helper.app"),
        "Helper",
      );
      /* The JIT entitlement Chromium needs under the hardened runtime. */
      await fs.promises.writeFile(
        path.join(tmpDir, "entitlements.plist"),
        [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
          '<plist version="1.0"><dict>',
          "<key>com.apple.security.cs.allow-jit</key><true/>",
          "</dict></plist>",
          "",
        ].join("\n"),
      );
    });

    after(async function () {
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    });

    it("signs the app and its helper with the hardened runtime and entitlements", async function () {
      const bundlePath = await signMac({
        appDir,
        appName: "Demo",
        signIdentity: /** @type {string} */ (identity),
        entitlements: path.join(tmpDir, "entitlements.plist"),
        /* A timestamp needs Apple's server; skip it so the test doesn't depend on the network. */
        timestamp: false,
        keychain,
      });
      const helperPath = path.join(
        bundlePath,
        "Contents",
        "Frameworks",
        "Helper.app",
      );

      /* The whole bundle, helpers included, verifies as a valid signature. */
      child_process.execFileSync(
        "codesign",
        ["--verify", "--strict", "--deep", "--verbose=2", bundlePath],
        { stdio: "ignore" },
      );
      /* The helper is signed in its own right, before the app that contains it. */
      child_process.execFileSync("codesign", ["--verify", helperPath], {
        stdio: "ignore",
      });

      /* `codesign --display` prints to stderr, so read both streams. */
      const display = (args) => {
        const result = child_process.spawnSync("codesign", args, {
          encoding: "utf8",
        });
        return `${result.stdout ?? ""}${result.stderr ?? ""}`;
      };

      /* The main executable carries the hardened runtime flag. */
      assert.match(
        display([
          "--display",
          "--verbose=2",
          path.join(bundlePath, "Contents", "MacOS", "Demo"),
        ]),
        /runtime/,
      );

      /* The app carries the entitlement it was signed with. */
      assert.match(
        display(["--display", "--entitlements", "-", bundlePath]),
        /com\.apple\.security\.cs\.allow-jit/,
      );
    });
  },
);

/**
 * Write a minimal `.app` bundle: an `Info.plist` and a real Mach-O executable,
 * which entitlements embed into (a script's signature can't carry them).
 * @param {string} bundlePath  Path to the `.app` to create.
 * @param {string} name        Executable name, written to `CFBundleExecutable`.
 * @returns {Promise<void>}
 */
async function writeBundle(bundlePath, name) {
  const contents = path.join(bundlePath, "Contents");
  await fs.promises.mkdir(path.join(contents, "MacOS"), { recursive: true });
  await fs.promises.writeFile(
    path.join(contents, "Info.plist"),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0"><dict>',
      `<key>CFBundleExecutable</key><string>${name}</string>`,
      `<key>CFBundleIdentifier</key><string>io.github.nwutils.${name.toLowerCase()}</string>`,
      `<key>CFBundleName</key><string>${name}</string>`,
      "<key>CFBundlePackageType</key><string>APPL</string>",
      "</dict></plist>",
      "",
    ].join("\n"),
  );
  /* A real Mach-O binary stands in for the NW.js executable so entitlements embed into its signature. */
  await fs.promises.copyFile(
    "/usr/bin/true",
    path.join(contents, "MacOS", name),
  );
  await fs.promises.chmod(path.join(contents, "MacOS", name), 0o755);
}
