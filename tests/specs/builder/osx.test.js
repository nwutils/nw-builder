import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after, before, describe, it } from "node:test";

import * as nw from "nw";
import { build, parse } from "plist";

import setOsxConfig from "../../../packages/builder/src/osx.js";
import util from "../../../packages/nw-builder/src/util.js";

import rootManifest from "../../../package.json" with { type: "json" };

const repoRoot = path.resolve(import.meta.dirname, "..", "..", "..");

describe(
  "bld/setOsxConfig",
  { skip: process.platform !== "darwin" },
  async function () {
    const outDir = path.join(repoRoot, "tests/fixtures/builder/macos");
    const appPath = path.join(outDir, "Demo.app");
    const releaseInfo = await util.getReleaseInfo(
      rootManifest.devDependencies.nw.split("^")[1],
      util.PLATFORM_KV["darwin"],
      util.ARCH_KV["arm64"],
      path.join(repoRoot, "node_modules/nw"),
      "https://nwjs.io/versions.json",
    );
    const chromiumVersion = releaseInfo.components.chromium;
    const helperAlertsPath = path.join(
      appPath,
      "Contents",
      "Frameworks",
      "nwjs Framework.framework",
      "Versions",
      chromiumVersion,
      "Helpers",
      "Demo Helper (Alerts).app",
    );
    const helperGPUPath = path.join(
      appPath,
      "Contents",
      "Frameworks",
      "nwjs Framework.framework",
      "Versions",
      chromiumVersion,
      "Helpers",
      "Demo Helper (GPU).app",
    );
    const helperRendererPath = path.join(
      appPath,
      "Contents",
      "Frameworks",
      "nwjs Framework.framework",
      "Versions",
      chromiumVersion,
      "Helpers",
      "Demo Helper (Renderer).app",
    );
    const helperPath = path.join(
      appPath,
      "Contents",
      "Frameworks",
      "nwjs Framework.framework",
      "Versions",
      chromiumVersion,
      "Helpers",
      "Demo Helper.app",
    );

    before(async function () {
      /* Copy the cached NW.js into a specific `outDir`. */
      const nwDir = await nw.findpath("all", { flavor: "sdk" });
      await fs.promises.cp(nwDir, outDir, { recursive: true, force: true });

      /* Rename relevant bundles' plists and executables. */
      await setOsxConfig({
        version: releaseInfo.version,
        app: {
          name: "Demo",
          LSApplicationCategoryType: "public.app-category.utilities",
          CFBundleIdentifier: "io.nwutils.demo",
          CFBundleName: "Demo",
          CFBundleDisplayName: "Demo",
          CFBundleSpokenName: "Demo",
          CFBundleVersion: "0.0.0",
          CFBundleShortVersionString: "0.0.0",
          NSHumanReadableCopyright: "Copyright (c) 2024 NW.js Utilities",
          NSLocalNetworkUsageDescription:
            "This test application needs to access the local network for testing purposes.",
          LSFileQuarantineEnabled: false,
          protocols: ["nwbuilder-demo", "nwbuilder-demo2"],
        },
        outDir: outDir,
        releaseInfo: {
          components: {
            chromium: chromiumVersion,
          },
        },
      });
    });

    after(async function () {
      await fs.promises.rm(outDir, {
        recursive: true,
        force: true,
      });
    });

    it("renames the .app files correctly", async function () {
      const appPathExists = await util.fileExists(appPath);
      assert.strictEqual(appPathExists, true);

      const helperAlertsPathExists = await util.fileExists(helperAlertsPath);
      assert.strictEqual(helperAlertsPathExists, true);

      const helperGPUPathExists = await util.fileExists(helperGPUPath);
      assert.strictEqual(helperGPUPathExists, true);

      const helperRendererPathExists =
        await util.fileExists(helperRendererPath);
      assert.strictEqual(helperRendererPathExists, true);

      const helperPathExists = await util.fileExists(helperPath);
      assert.strictEqual(helperPathExists, true);
    });

    it("renames every helper the way Chromium looks them up", async function () {
      const helpersDir = path.dirname(helperPath);
      const helpers = await fs.promises.readdir(helpersDir);
      assert.deepStrictEqual(
        helpers.filter((name) => name.startsWith("nwjs Helper")),
        [],
      );
      /* Chromium starts `<main executable> Helper<suffix>.app/Contents/MacOS/<same>`. */
      for (const helper of helpers.filter((name) => name.endsWith(".app"))) {
        const executable = path.join(
          helpersDir,
          helper,
          "Contents",
          "MacOS",
          helper.replace(/\.app$/, ""),
        );
        assert.strictEqual(await util.fileExists(executable), true, executable);
      }
    });

    it("registers custom URL schemes in Info.plist", async function () {
      const infoPlist = parse(
        await fs.promises.readFile(
          path.join(appPath, "Contents", "Info.plist"),
          "utf-8",
        ),
      );
      assert.deepStrictEqual(/** @type {any} */ (infoPlist).CFBundleURLTypes, [
        {
          CFBundleURLName: "io.nwutils.demo",
          CFBundleURLSchemes: ["nwbuilder-demo", "nwbuilder-demo2"],
        },
      ]);
    });

    it("renames the executables correctly", async function () {
      const appExePath = path.join(appPath, "Contents", "MacOS", "Demo");
      const appExePathExists = await util.fileExists(appExePath);
      assert.strictEqual(appExePathExists, true);

      const helperAlertsExePath = path.join(
        helperAlertsPath,
        "Contents",
        "MacOS",
        "Demo Helper (Alerts)",
      );
      const helperAlertsExePathExists =
        await util.fileExists(helperAlertsExePath);
      assert.strictEqual(helperAlertsExePathExists, true);

      const helperGPUExePath = path.join(
        helperGPUPath,
        "Contents",
        "MacOS",
        "Demo Helper (GPU)",
      );
      const helperGPUExePathExists = await util.fileExists(helperGPUExePath);
      assert.strictEqual(helperGPUExePathExists, true);

      const helperRendererExePath = path.join(
        helperRendererPath,
        "Contents",
        "MacOS",
        "Demo Helper (Renderer)",
      );
      const helperRendererExePathExists = await util.fileExists(
        helperRendererExePath,
      );
      assert.strictEqual(helperRendererExePathExists, true);

      const helperExePath = path.join(
        helperPath,
        "Contents",
        "MacOS",
        "Demo Helper",
      );
      const helperExePathExists = await util.fileExists(helperExePath);
      assert.strictEqual(helperExePathExists, true);
    });

    it("", async function () {
      const ContentsInfoPlistPath = path.resolve(
        appPath,
        "Contents",
        "Info.plist",
      );
      const ContentsInfoPlistJson = parse(
        await fs.promises.readFile(ContentsInfoPlistPath, "utf-8"),
      );
      assert.strictEqual(
        ContentsInfoPlistJson.LSApplicationCategoryType,
        "public.app-category.utilities",
      );
      assert.strictEqual(
        ContentsInfoPlistJson.CFBundleIdentifier,
        "io.nwutils.demo",
      );
      assert.strictEqual(ContentsInfoPlistJson.CFBundleName, "Demo");
      assert.strictEqual(ContentsInfoPlistJson.CFBundleDisplayName, "Demo");
      assert.strictEqual(ContentsInfoPlistJson.CFBundleSpokenName, "Demo");
      assert.strictEqual(ContentsInfoPlistJson.CFBundleVersion, "0.0.0");
      assert.strictEqual(
        ContentsInfoPlistJson.CFBundleShortVersionString,
        "0.0.0",
      );
      assert.strictEqual(ContentsInfoPlistJson.CFBundleExecutable, "Demo");
      assert.strictEqual(
        ContentsInfoPlistJson.NSLocalNetworkUsageDescription,
        "This test application needs to access the local network for testing purposes.",
      );
      assert.strictEqual(ContentsInfoPlistJson.LSFileQuarantineEnabled, false);

      const HelperAlertsAppJson = parse(
        await fs.promises.readFile(
          path.resolve(helperAlertsPath, "Contents", "Info.plist"),
          "utf-8",
        ),
      );

      assert.strictEqual(
        HelperAlertsAppJson.CFBundleDisplayName,
        "Demo Helper (Alerts)",
      );
      assert.strictEqual(
        HelperAlertsAppJson.CFBundleName,
        "Demo Helper (Alerts)",
      );
      assert.strictEqual(
        HelperAlertsAppJson.CFBundleIdentifier,
        "io.nwutils.demo.helper.alert",
      );
      assert.strictEqual(
        HelperAlertsAppJson.CFBundleExecutable,
        "Demo Helper (Alerts)",
      );
      assert.strictEqual(HelperAlertsAppJson.LSFileQuarantineEnabled, false);

      const HelperGpuAppJson = parse(
        await fs.promises.readFile(
          path.resolve(helperGPUPath, "Contents", "Info.plist"),
          "utf-8",
        ),
      );

      assert.strictEqual(
        HelperGpuAppJson.CFBundleDisplayName,
        "Demo Helper (GPU)",
      );
      assert.strictEqual(HelperGpuAppJson.CFBundleName, "Demo Helper (GPU)");
      assert.strictEqual(
        HelperGpuAppJson.CFBundleIdentifier,
        "io.nwutils.demo.helper.gpu",
      );
      assert.strictEqual(
        HelperGpuAppJson.CFBundleExecutable,
        "Demo Helper (GPU)",
      );
      assert.strictEqual(HelperGpuAppJson.LSFileQuarantineEnabled, false);

      const HelperRendererAppJson = parse(
        await fs.promises.readFile(
          path.resolve(helperRendererPath, "Contents", "Info.plist"),
          "utf-8",
        ),
      );

      assert.strictEqual(
        HelperRendererAppJson.CFBundleDisplayName,
        "Demo Helper (Renderer)",
      );
      assert.strictEqual(
        HelperRendererAppJson.CFBundleName,
        "Demo Helper (Renderer)",
      );
      assert.strictEqual(
        HelperRendererAppJson.CFBundleIdentifier,
        "io.nwutils.demo.helper.renderer",
      );
      assert.strictEqual(
        HelperRendererAppJson.CFBundleExecutable,
        "Demo Helper (Renderer)",
      );
      assert.strictEqual(HelperRendererAppJson.LSFileQuarantineEnabled, false);

      const HelperAppJson = parse(
        await fs.promises.readFile(
          path.resolve(helperPath, "Contents", "Info.plist"),
          "utf-8",
        ),
      );

      assert.strictEqual(HelperAppJson.CFBundleDisplayName, "Demo Helper");
      assert.strictEqual(HelperAppJson.CFBundleName, "Demo Helper");
      assert.strictEqual(
        HelperAppJson.CFBundleIdentifier,
        "io.nwutils.demo.helper",
      );
      assert.strictEqual(HelperAppJson.CFBundleExecutable, "Demo Helper");
      assert.strictEqual(HelperAppJson.LSFileQuarantineEnabled, false);
    });
  },
);

describe("bld/setOsxConfig helper layouts", function () {
  const chromiumVersion = "1.2.3.4";
  const baseHelpers = ["", " (Alerts)", " (GPU)", " (Renderer)"];
  const aperitifHelpers = [
    " (Aperitif)",
    " (Aperitif Alerts)",
    " (Aperitif GPU)",
    " (Aperitif Renderer)",
  ];

  for (const { version, suffixes } of [
    { version: "0.119.0", suffixes: baseHelpers },
    { version: "0.122.0", suffixes: [...baseHelpers, ...aperitifHelpers] },
    { version: "0.123.0", suffixes: baseHelpers },
  ]) {
    it(`updates the main and helper apps of NW.js ${version}`, async function (t) {
      const outDir = await fs.promises.mkdtemp(
        path.join(os.tmpdir(), "nwutils-osx-"),
      );
      t.after(() => fs.promises.rm(outDir, { recursive: true, force: true }));

      /**
       * Write the parts of an app bundle that `setOsxConfig` changes.
       * @param {string} appDir Path to the `.app`
       * @param {string} name   Executable name
       */
      async function writeApp(appDir, name) {
        await fs.promises.mkdir(path.join(appDir, "Contents", "MacOS"), {
          recursive: true,
        });
        await fs.promises.writeFile(
          path.join(appDir, "Contents", "MacOS", name),
          "",
        );
        await fs.promises.writeFile(
          path.join(appDir, "Contents", "Info.plist"),
          build({ CFBundleExecutable: name }),
        );
      }

      const nwjsApp = path.join(outDir, "nwjs.app");
      const helpersDir = path.join(
        "Contents",
        "Frameworks",
        "nwjs Framework.framework",
        "Versions",
        chromiumVersion,
        "Helpers",
      );
      await writeApp(nwjsApp, "nwjs");
      for (const suffix of suffixes) {
        const name = `nwjs Helper${suffix}`;
        await writeApp(path.join(nwjsApp, helpersDir, `${name}.app`), name);
      }
      const enLproj = path.join(nwjsApp, "Contents", "Resources", "en.lproj");
      await fs.promises.mkdir(enLproj, { recursive: true });
      await fs.promises.writeFile(path.join(enLproj, "InfoPlist.strings"), "");

      await setOsxConfig({
        version,
        app: /** @type {any} */ ({
          name: "Demo",
          CFBundleIdentifier: "io.nwutils.demo",
        }),
        outDir,
        releaseInfo: { components: { chromium: chromiumVersion } },
      });

      const demoApp = path.join(outDir, "Demo.app");
      const apps = [
        { dir: demoApp, name: "Demo" },
        ...suffixes.map((suffix) => ({
          dir: path.join(demoApp, helpersDir, `Demo Helper${suffix}.app`),
          name: `Demo Helper${suffix}`,
        })),
      ];
      for (const { dir, name } of apps) {
        const infoPlist = /** @type {any} */ (
          parse(
            await fs.promises.readFile(
              path.join(dir, "Contents", "Info.plist"),
              "utf-8",
            ),
          )
        );
        assert.strictEqual(infoPlist.CFBundleExecutable, name);
        assert.strictEqual(
          fs.existsSync(path.join(dir, "Contents", "MacOS", name)),
          true,
        );
      }
      assert.strictEqual(
        (await fs.promises.readdir(path.join(demoApp, helpersDir))).length,
        suffixes.length,
      );
    });
  }
});
