import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { build as buildPlist } from "plist";

import build from "../../../packages/builder/src/main.js";

describe("builder managedManifest on MacOS", function () {
  const version = "0.123.0";
  const chromiumVersion = "1.2.3.4";
  /** The manifest passed by the user, which has no `product_string`. */
  const manifest = {
    name: "demo",
    version: "1.0.0",
    main: "index.html",
    devDependencies: { "left-out": "1.0.0" },
  };
  let tmpDir = "";
  let srcDir = "";
  let cacheDir = "";
  let manifestPath = "";

  /**
   * Write the parts of an app bundle that the builder changes.
   * @param {string} appDir Path to the `.app`
   * @param {string} name   Executable name
   */
  async function writeApp(appDir, name) {
    const contents = path.join(appDir, "Contents");
    await fs.promises.mkdir(path.join(contents, "MacOS"), { recursive: true });
    await fs.promises.writeFile(path.join(contents, "MacOS", name), "");
    await fs.promises.writeFile(
      path.join(contents, "Info.plist"),
      buildPlist({ CFBundleExecutable: name }),
    );
  }

  before(async function () {
    tmpDir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "nwbuilder-manifest-"),
    );
    srcDir = path.join(tmpDir, "src");
    cacheDir = path.join(tmpDir, "cache");
    manifestPath = path.join(tmpDir, "nw.json");

    await fs.promises.mkdir(srcDir);
    await fs.promises.writeFile(path.join(srcDir, "index.html"), "");
    for (const file of [path.join(srcDir, "package.json"), manifestPath]) {
      await fs.promises.writeFile(file, JSON.stringify(manifest));
    }

    /* Stand-in for a downloaded NW.js, so the test runs on every platform. */
    const nwjsApp = path.join(
      cacheDir,
      `nwjs-v${version}-osx-arm64`,
      "nwjs.app",
    );
    await writeApp(nwjsApp, "nwjs");
    for (const suffix of ["", " (Alerts)", " (GPU)", " (Renderer)"]) {
      const name = `nwjs Helper${suffix}`;
      await writeApp(
        path.join(
          nwjsApp,
          "Contents/Frameworks/nwjs Framework.framework/Versions",
          chromiumVersion,
          "Helpers",
          `${name}.app`,
        ),
        name,
      );
    }
    const enLproj = path.join(nwjsApp, "Contents", "Resources", "en.lproj");
    await fs.promises.mkdir(enLproj, { recursive: true });
    await fs.promises.writeFile(path.join(enLproj, "InfoPlist.strings"), "");
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  for (const mode of ["true", "object", "file path"]) {
    it(`keeps product_string when it is ${mode}`, async function () {
      const object = structuredClone(manifest);
      const outDir = path.join(tmpDir, "out");
      await build({
        version,
        flavor: "normal",
        platform: "osx",
        arch: "arm64",
        srcDir,
        cacheDir,
        outDir,
        glob: false,
        managedManifest:
          mode === "true" ? true : mode === "object" ? object : manifestPath,
        app: /** @type {any} */ ({
          name: "Demo",
          CFBundleIdentifier: "io.nwutils.demo",
        }),
        releaseInfo: { components: { chromium: chromiumVersion } },
      });

      const built = JSON.parse(
        await fs.promises.readFile(
          path.join(outDir, "Demo.app/Contents/Resources/app.nw/package.json"),
          "utf-8",
        ),
      );
      assert.strictEqual(built.product_string, "Demo");
      assert.strictEqual(built.name, "demo");
      assert.strictEqual(built.devDependencies, undefined);
      /* The caller's object is left as it was. */
      assert.deepStrictEqual(object, manifest);
    });
  }
});
