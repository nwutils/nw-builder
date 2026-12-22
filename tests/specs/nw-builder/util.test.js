import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import util from "../../../packages/nw-builder/src/util.js";

const repoRoot = path.resolve(import.meta.dirname, "..", "..", "..");

describe("util/log", function () {
  it("shows only error message if log level is error", async function () {
    assert.strictEqual(
      util.log("error", "error", "Lorem ipsum"),
      "[ ERROR ] Lorem ipsum",
    );
  });

  it("shows only error message if log level is debug", async function () {
    assert.strictEqual(util.log("debug", "error", "Lorem ipsum"), "");
  });

  it("throws error if message severity is invalid", async function () {
    assert.throws(() => util.log("debuggy", "error", "Lorem ipsum"));
  });

  it("throws error if user defined log level is invalid", async function () {
    assert.throws(() => util.log("debug", "errory", "Lorem ipsum"));
  });
});

describe("util/validate", function () {
  it("throws error on invalid mode", async function () {
    await assert.rejects(util.validate({ mode: "gety" }, {}), Error);
  });

  it("throws error if releases info is undefined", async function () {
    await assert.rejects(util.validate({ mode: "get" }, undefined), Error);
  });

  it("throws error on invalid flavor", async function () {
    await assert.rejects(
      util.validate(
        { mode: "get", flavor: "notsdk" },
        { flavours: ["normal"] },
      ),
      Error,
    );
  });

  it("throws error on invalid platform", async function () {
    await assert.rejects(
      util.validate(
        { mode: "get", flavor: "normal", platform: "linox" },
        { flavours: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error on invalid architecture", async function () {
    await assert.rejects(
      util.validate(
        { mode: "get", flavor: "normal", platform: "linux", arch: "x64000" },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error on invalid download url", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "get",
          flavor: "normal",
          platform: "linux",
          arch: "x64",
          downloadUrl: null,
        },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error on invalid manifest url", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "get",
          flavor: "normal",
          platform: "linux",
          arch: "x64",
          downloadUrl: "file://path/to/fs",
          manifestUrl: null,
        },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error on invalid cache directory", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "get",
          flavor: "normal",
          platform: "linux",
          arch: "x64",
          downloadUrl: "file://path/to/fs",
          manifestUrl: "http://path/to/manifest",
          cacheDir: null,
        },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error on invalid cache flag", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "get",
          flavor: "normal",
          platform: "linux",
          arch: "x64",
          downloadUrl: "file://path/to/fs",
          manifestUrl: "http://path/to/manifest",
          cacheDir: "./path/to/cache",
          cache: "true",
        },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error on invalid ffmpeg flag", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "get",
          flavor: "normal",
          platform: "linux",
          arch: "x64",
          downloadUrl: "file://path/to/fs",
          manifestUrl: "http://path/to/manifest",
          cacheDir: "./path/to/cache",
          cache: true,
          ffmpeg: "true",
        },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  describe("pkgDir and zip in package mode", function () {
    /**
     * Parse and validate package mode options, like a real call does.
     * @param {Record<string, unknown>} overrides  Options to override before parsing.
     * @param {Record<string, unknown>} [afterParse]  Options to override after parsing.
     * @returns {Promise<void>}
     */
    async function validatePackage(overrides, afterParse = {}) {
      const options = await util.parse(
        {
          mode: "package",
          platform: "linux",
          arch: "x64",
          srcDir: "./",
          outDir: path.resolve("out", "linux-x64"),
          ...overrides,
        },
        { name: "Demo", version: "1.0.0" },
      );
      return util.validate(
        { ...options, ...afterParse },
        { flavors: ["normal"], files: ["linux-x64"] },
      );
    }

    it("accepts pkgDir as the parent of outDir", async function () {
      await validatePackage({ pkgDir: path.resolve("out") });
    });

    it("accepts pkgDir outside of outDir", async function () {
      await validatePackage({ pkgDir: path.resolve("dist") });
    });

    it("accepts a sibling of outDir whose name starts with ..", async function () {
      await validatePackage({ pkgDir: path.resolve("out", "..linux-x64") });
    });

    it("accepts the default pkgDir", async function () {
      await validatePackage({});
    });

    it("throws error when pkgDir is outDir", async function () {
      await assert.rejects(
        validatePackage({ pkgDir: path.resolve("out", "linux-x64") }),
        /must not be options\.outDir or inside it/,
      );
    });

    it("throws error when pkgDir is inside outDir", async function () {
      await assert.rejects(
        validatePackage({ pkgDir: path.resolve("out", "linux-x64", "pkg") }),
        /must not be options\.outDir or inside it/,
      );
    });

    it("throws error when pkgDir is not a string", async function () {
      await assert.rejects(
        validatePackage({}, { pkgDir: 1 }),
        /Expected options\.pkgDir to be a string/,
      );
    });

    it("throws error when zip is enabled in package mode", async function () {
      await assert.rejects(
        validatePackage({ zip: "zip" }),
        /options\.zip is not supported in package mode/,
      );
    });
  });

  it("throws error on invalid format in package mode", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "package",
          flavor: "normal",
          platform: "linux",
          arch: "x64",
          downloadUrl: "file://path/to/fs",
          manifestUrl: "http://path/to/manifest",
          cacheDir: "./path/to/cache",
          cache: true,
          ffmpeg: false,
          logLevel: "info",
          shaSum: true,
          srcDir: "./",
          argv: [],
          glob: true,
          outDir: "./out",
          managedManifest: false,
          nativeAddon: false,
          zip: false,
          format: "exe",
        },
        { flavors: ["normal"], files: ["linux-x64"] },
      ),
      Error,
    );
  });

  it("throws error when format AppImage is used on a non-linux platform", async function () {
    await assert.rejects(
      util.validate(
        {
          mode: "package",
          flavor: "normal",
          platform: "win",
          arch: "x64",
          downloadUrl: "file://path/to/fs",
          manifestUrl: "http://path/to/manifest",
          cacheDir: "./path/to/cache",
          cache: true,
          ffmpeg: false,
          logLevel: "info",
          shaSum: true,
          srcDir: "./",
          argv: [],
          glob: true,
          outDir: "./out",
          managedManifest: false,
          nativeAddon: false,
          zip: false,
          format: "AppImage",
        },
        { flavors: ["normal"], files: ["win-x64"] },
      ),
      Error,
    );
  });

  describe("format nsis", function () {
    /**
     * Parse options the way `nwbuild()` does, then validate them.
     * @param {Record<string, unknown>} [overrides]
     * @param {Record<string, unknown>} [pkg]  The application's package.json.
     * @returns {Promise<void>}
     */
    async function validateNsis(
      overrides = {},
      pkg = { name: "Demo", version: "1.0.0" },
    ) {
      const options = await util.parse(
        {
          mode: "package",
          platform: "win",
          arch: "x64",
          srcDir: "./",
          app: { icon: "./icon.ico" },
          ...overrides,
        },
        pkg,
      );
      return util.validate(options, {
        flavors: ["normal"],
        files: ["win-x64", "linux-x64"],
      });
    }

    it("accepts valid options", async function () {
      await validateNsis({});
    });

    it("throws before building on an invalid protocol", async function () {
      await assert.rejects(
        validateNsis({ app: { icon: "./icon.ico", protocols: ["https"] } }),
        /belongs to the browser or the OS/,
      );
    });

    it("throws on a non-win platform", async function () {
      await assert.rejects(
        validateNsis({ platform: "linux", format: "nsis" }),
        /options.format "nsis" requires options.platform to be "win"/,
      );
    });

    it("throws before building when there is no version", async function () {
      await assert.rejects(
        validateNsis({}, { name: "Demo" }),
        /options.format "nsis" needs the application's version/,
      );
    });

    it("throws on an empty nsis string option", async function () {
      await assert.rejects(
        validateNsis({ nsis: { appId: "" } }),
        /Expected options.nsis.appId to be a non-empty string/,
      );
    });

    it("throws on AppImage-only options", async function () {
      await assert.rejects(
        validateNsis({ sign: true }),
        /options.sign is only supported with options.format "AppImage"/,
      );
      await assert.rejects(
        validateNsis({ updateInformation: true }),
        /options.updateInformation is only supported with options.format "AppImage"/,
      );
    });

    it("accepts publish, which the packager validates", async function () {
      await validateNsis({
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
      });
    });

    it("throws on a non-boolean nsis shortcut option", async function () {
      await assert.rejects(
        validateNsis({ nsis: { desktopShortcut: "yes" } }),
        /Expected options.nsis.desktopShortcut to be a boolean/,
      );
    });
  });

  describe("format dmg", function () {
    /**
     * Parse options the way `nwbuild()` does, then validate them.
     * @param {Record<string, unknown>} [overrides]
     * @param {Record<string, unknown>} [pkg]  The application's package.json.
     * @returns {Promise<void>}
     */
    async function validateDmg(
      overrides = {},
      pkg = { name: "Demo", version: "1.0.0" },
    ) {
      const options = await util.parse(
        {
          mode: "package",
          platform: "osx",
          arch: "arm64",
          srcDir: "./",
          app: {
            icon: "./icon.icns",
            LSApplicationCategoryType: "public.app-category.utilities",
            NSHumanReadableCopyright: "(c) ACME",
          },
          ...overrides,
        },
        pkg,
      );
      return util.validate(options, {
        flavors: ["normal"],
        files: ["osx-arm64", "win-x64"],
      });
    }

    it("accepts valid options, including publish", async function () {
      await validateDmg({
        dmg: { signIdentity: "-" },
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
      });
    });

    it("throws on a non-osx platform", async function () {
      await assert.rejects(
        validateDmg({ platform: "win", arch: "x64", format: "dmg" }),
        /options.format "dmg" requires options.platform to be "osx"/,
      );
    });

    it("throws on an empty dmg string option", async function () {
      await assert.rejects(
        validateDmg({ dmg: { signIdentity: "" } }),
        /Expected options.dmg.signIdentity to be a non-empty string/,
      );
    });

    it("throws before building when publish is set without a version", async function () {
      await assert.rejects(
        validateDmg(
          {
            publish: { provider: "github", owner: "nwutils", repo: "demo" },
          },
          { name: "Demo" },
        ),
        /options.format "dmg" with options.publish needs the application's version/,
      );
    });

    it("throws on AppImage-only options", async function () {
      await assert.rejects(
        validateDmg({ sign: true }),
        /Use options.dmg.signIdentity to sign a MacOS app/,
      );
      await assert.rejects(
        validateDmg({ updateInformation: true }),
        /options.updateInformation is only supported with options.format "AppImage"/,
      );
    });
  });
});

describe("util/validate requestedExecutionLevel", function () {
  /**
   * Parse and validate Windows build options, like a real call does.
   * @param {unknown} requestedExecutionLevel  Value to validate.
   * @returns {Promise<void>}
   */
  async function validateLevel(requestedExecutionLevel) {
    const options = await util.parse(
      {
        mode: "build",
        platform: "win",
        arch: "x64",
        srcDir: "./",
        app: { icon: "./icon.ico", requestedExecutionLevel },
      },
      { name: "Demo", version: "1.0.0" },
    );
    return util.validate(options, {
      flavors: ["normal"],
      files: ["win-x64"],
    });
  }

  for (const level of [
    undefined,
    "asInvoker",
    "highestAvailable",
    "requireAdministrator",
  ]) {
    it(`accepts ${JSON.stringify(level)}`, async function () {
      await validateLevel(level);
    });
  }

  it("throws on an invalid level", async function () {
    await assert.rejects(
      validateLevel("admin"),
      /Expected options\.app\.requestedExecutionLevel to be/,
    );
  });
});

describe("util/parse", function () {
  it("splits a comma separated app.protocols from the CLI", async function () {
    const newOptions = await util.parse(
      { app: { protocols: "myapp, other ,," } },
      {},
    );
    assert.deepStrictEqual(newOptions.app.protocols, ["myapp", "other"]);
  });

  // It is the job of the respective `set<platformName>Config` to resolve the app.icon path
  it("defaults app.LSFileQuarantineEnabled to false on osx", async function () {
    for (const [value, expected] of [
      [undefined, false],
      [false, false],
      [true, true],
    ]) {
      const options = await util.parse(
        {
          mode: "build",
          platform: "osx",
          app: { LSFileQuarantineEnabled: value },
        },
        { name: "Demo", version: "1.0.0" },
      );
      assert.strictEqual(options.app.LSFileQuarantineEnabled, expected);
    }
  });

  it("doesnt resolve app.icon", async function () {
    const newOptions = await util.parse({ app: { icon: "." } }, {});
    assert.strictEqual(newOptions.app.icon, ".");
  });

  it("keeps CFBundleVersion and CFBundleShortVersionString apart on osx", async function () {
    for (const { app, build, short } of [
      { app: {}, build: "1.0.0", short: "1.0.0" },
      { app: { CFBundleVersion: "7" }, build: "7", short: "1.0.0" },
      {
        app: { CFBundleShortVersionString: "2.0" },
        build: "1.0.0",
        short: "2.0",
      },
      {
        app: { CFBundleVersion: "7", CFBundleShortVersionString: "2.0" },
        build: "7",
        short: "2.0",
      },
    ]) {
      /* `nwbuild` parses twice: before and after reading the manifest. */
      const options = await util.parse(
        await util.parse({ mode: "build", platform: "osx", app }, {}),
        { name: "Demo", version: "1.0.0" },
      );
      assert.strictEqual(options.app.CFBundleVersion, build);
      assert.strictEqual(options.app.CFBundleShortVersionString, short);
    }
  });

  it("defaults format to AppImage in package mode on linux", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "linux" },
      {},
    );
    assert.strictEqual(newOptions.format, "AppImage");
  });

  it("defaults format to nsis in package mode on win", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "win" },
      {},
    );
    assert.strictEqual(newOptions.format, "nsis");
  });

  it("defaults format to dmg in package mode on osx", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "osx" },
      {},
    );
    assert.strictEqual(newOptions.format, "dmg");
  });

  it("defaults the nsis shortcut options to true", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "win" },
      {},
    );
    assert.deepStrictEqual(newOptions.nsis, {
      desktopShortcut: true,
      startMenuShortcut: true,
    });
  });

  it("converts CLI nsis shortcut strings to booleans and keeps other nsis options", async function () {
    const newOptions = await util.parse(
      {
        mode: "package",
        platform: "win",
        nsis: {
          appId: "com.example.demo",
          desktopShortcut: "false",
          startMenuShortcut: "true",
        },
      },
      {},
    );
    assert.deepStrictEqual(newOptions.nsis, {
      appId: "com.example.demo",
      desktopShortcut: false,
      startMenuShortcut: true,
    });
  });

  it("defaults pkgDir to the parent of outDir in package mode", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "linux", outDir: "./out/linux-x64" },
      {},
    );
    assert.strictEqual(newOptions.pkgDir, path.resolve("out"));
  });

  it("resolves a custom pkgDir in package mode", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "linux", pkgDir: "./dist" },
      {},
    );
    assert.strictEqual(newOptions.pkgDir, path.resolve("dist"));
  });

  it("does not set pkgDir outside of package mode", async function () {
    const newOptions = await util.parse(
      { mode: "build", platform: "linux" },
      {},
    );
    assert.strictEqual(newOptions.pkgDir, undefined);
  });

  it("does not set format outside of package mode", async function () {
    const newOptions = await util.parse(
      { mode: "build", platform: "linux" },
      {},
    );
    assert.strictEqual(newOptions.format, undefined);
  });

  it("defaults sign to false in package mode", async function () {
    const newOptions = await util.parse(
      { mode: "package", platform: "linux" },
      {},
    );
    assert.strictEqual(newOptions.sign, false);
  });

  it("converts CLI sign and updateInformation strings to booleans in package mode", async function () {
    const newOptions = await util.parse(
      {
        mode: "package",
        platform: "linux",
        sign: "true",
        updateInformation: "true",
      },
      {},
    );
    assert.strictEqual(newOptions.sign, true);
    assert.strictEqual(newOptions.updateInformation, true);
  });

  it("keeps signKey, publish and an updateInformation string as-is in package mode", async function () {
    const publish = { provider: "github", owner: "nwutils", repo: "demo" };
    const updateInformation = "zsync|https://example.com/Demo.AppImage.zsync";
    const newOptions = await util.parse(
      {
        mode: "package",
        platform: "linux",
        sign: true,
        signKey: "ABCDEF12",
        publish,
        updateInformation,
      },
      {},
    );
    assert.strictEqual(newOptions.signKey, "ABCDEF12");
    assert.deepStrictEqual(newOptions.publish, publish);
    assert.strictEqual(newOptions.updateInformation, updateInformation);
  });
});

describe("util/builderApp", function () {
  it("quotes a Linux exec path for the desktop entry", function () {
    assert.deepStrictEqual(
      util.builderApp({
        platform: "linux",
        app: { name: "Demo", exec: "/opt/My App/Demo" },
      }),
      { name: "Demo", exec: '"/opt/My App/Demo"' },
    );
  });

  it("leaves a plain Linux exec path as-is", function () {
    assert.strictEqual(
      util.builderApp({ platform: "linux", app: { exec: "/opt/demo/Demo" } })
        .exec,
      "/opt/demo/Demo",
    );
  });

  it("leaves other platforms alone", function () {
    const app = { name: "Demo", exec: "/opt/My App/Demo" };
    assert.strictEqual(util.builderApp({ platform: "win", app }), app);
  });
});

describe("util/nsisOptions", function () {
  it("maps the Windows app options to installer options", function () {
    assert.deepStrictEqual(
      util.nsisOptions({
        app: {
          version: "1.0.0",
          productVersion: "1.0.0-beta.1",
          company: "ACME",
          legalCopyright: "(c) ACME",
          icon: "./icon.ICO",
          protocols: ["myapp"],
        },
        nsis: {
          appId: "com.example.demo",
          license: "./LICENSE.txt",
          desktopShortcut: false,
          startMenuShortcut: true,
          makensisPath: "/opt/nsis/makensis",
        },
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
      }),
      {
        version: "1.0.0-beta.1",
        icon: "./icon.ICO",
        publisher: "ACME",
        copyright: "(c) ACME",
        appId: "com.example.demo",
        license: "./LICENSE.txt",
        desktopShortcut: false,
        startMenuShortcut: true,
        makensisPath: "/opt/nsis/makensis",
        sign: undefined,
        manifestKey: undefined,
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
        protocols: ["myapp"],
      },
    );
  });

  it("falls back to app.version and the default shortcuts", function () {
    const options = util.nsisOptions({ app: { version: "2.0.0" } });
    assert.strictEqual(options.version, "2.0.0");
    assert.strictEqual(options.desktopShortcut, true);
    assert.strictEqual(options.startMenuShortcut, true);
    assert.strictEqual(options.publisher, undefined);
  });

  it("drops an icon that isn't a .ico file", function () {
    assert.strictEqual(
      util.nsisOptions({ app: { version: "1.0.0", icon: "./icon.png" } }).icon,
      undefined,
    );
  });

  it("throws when there is no version", function () {
    assert.throws(
      () => util.nsisOptions({ app: {} }),
      /needs the application's version/,
    );
  });
});

describe("util/dmgOptions", function () {
  it("maps the MacOS app options and dmg options", function () {
    assert.deepStrictEqual(
      util.dmgOptions({
        app: { CFBundleShortVersionString: "1.2.0", CFBundleVersion: "42" },
        dmg: {
          signIdentity: "Developer ID Application: ACME (TEAMID)",
          volumeName: "Demo Installer",
          hdiutilPath: "/usr/bin/hdiutil",
          dittoPath: "/usr/bin/ditto",
          codesignPath: "/usr/bin/codesign",
        },
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
      }),
      {
        version: "1.2.0",
        volumeName: "Demo Installer",
        signIdentity: "Developer ID Application: ACME (TEAMID)",
        hdiutilPath: "/usr/bin/hdiutil",
        dittoPath: "/usr/bin/ditto",
        codesignPath: "/usr/bin/codesign",
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
        manifestKey: undefined,
      },
    );
  });

  it("throws when publish is set without a version", function () {
    assert.throws(
      () =>
        util.dmgOptions({
          app: {},
          publish: { provider: "github", owner: "nwutils", repo: "demo" },
        }),
      /needs the application's version/,
    );
  });
});

describe("util/getManifest", function () {
  it("parses local file correctly", async function () {
    const localManifestFile = JSON.parse(
      await util.getManifest(
        `file:///${path.join(repoRoot, "tests/fixtures/nw-builder/util/getManifest_manifest.json")}`,
      ),
    );
    assert.strictEqual(localManifestFile.latest, "v0.106.1");
  });
});
