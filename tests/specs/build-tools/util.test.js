import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  argsGn,
  assertSupported,
  depsVar,
  gclientFile,
  gypDefines,
  msvsGypEnv,
  ninjaJobArgs,
  packageTargets,
  parseVersion,
  platformInfo,
  remainingMs,
  run,
  stepsLeft,
} from "../../../packages/build-tools/src/util.js";

describe("build-tools util", () => {
  it("reads pinned revisions from NW's DEPS", () => {
    const deps = `vars = {
  'nw_src_revision': '807bce6bcce7d8615e5155ab4e87ce7dc89461fd',
  "nw_node_revision": "49e4fcd01e589d9e51e0b4087b04416a373ee25e",
}`;
    assert.equal(
      depsVar(deps, "nw_src_revision"),
      "807bce6bcce7d8615e5155ab4e87ce7dc89461fd",
    );
    assert.equal(
      depsVar(deps, "nw_node_revision"),
      "49e4fcd01e589d9e51e0b4087b04416a373ee25e",
    );
    assert.equal(depsVar(deps, "nw_v8_revision"), undefined);
  });

  it("accepts only real NW.js versions", () => {
    assert.equal(parseVersion("0.120.0"), "0.120.0");
    assert.equal(parseVersion("v0.120.0"), "0.120.0");
    assert.equal(parseVersion("0.120.0-beta1"), "0.120.0-beta1");
    for (const bad of [
      "--upload-pack=touch /tmp/x",
      "0.120",
      "0.120.0 --x",
      "latest",
      "",
      "0.120.0-",
    ]) {
      assert.throws(() => parseVersion(bad), /Invalid NW.js version/, bad);
    }
  });

  it("writes the .gclient file NW's sync.py uses, with a small checkout", () => {
    const file = gclientFile("abc123");
    assert.match(file, /^solutions = \[/);
    assert.match(
      file,
      /"url": "https:\/\/github.com\/nwjs\/chromium.src.git@abc123"/,
    );
    assert.match(file, /"deps_file": "content\/nw\/DEPS"/);
    assert.match(file, /"managed": False/);
    assert.match(file, /"checkout_configuration": "small"/);
  });

  it("builds Node.js where NW's copy_node reads it", () => {
    assert.equal(platformInfo("linux").nodeOut, "out/Release");
    assert.equal(platformInfo("darwin").nodeOut, "out/Release");
    assert.equal(platformInfo("win32").nodeOut, "out/Release_x64");
  });

  it("checks out with LF line endings on Windows", () => {
    const env = platformInfo("win32").toolsEnv;
    assert.equal(env.GIT_CONFIG_COUNT, "1");
    assert.equal(env.GIT_CONFIG_KEY_0, "core.autocrlf");
    assert.equal(env.GIT_CONFIG_VALUE_0, "false");
  });

  it("builds every packaged file, and the SDK tools only for the SDK", () => {
    const normal = packageTargets("normal");
    assert.equal(normal[0], "nwjs");
    assert.ok(normal.includes("components/resources:about_credits_nw"));
    assert.ok(normal.includes("third_party/angle:libEGL"));
    assert.ok(!normal.includes("v8:nwjc"));
    assert.ok(!normal.some((t) => t.includes("chromedriver")));
    const sdk = packageTargets("sdk", "linux");
    assert.ok(sdk.includes("v8:nwjc"));
    assert.ok(sdk.includes("chrome/test/chromedriver:chromedriver_server"));
    assert.ok(sdk.includes("third_party/breakpad:minidump_stackwalk"));
    assert.ok(
      packageTargets("sdk", "darwin").includes(
        "third_party/breakpad:minidump_stackwalk",
      ),
    );
    // Breakpad has no minidump_stackwalk target on Windows.
    const winSdk = packageTargets("sdk", "win32");
    assert.ok(winSdk.includes("chrome/test/chromedriver:chromedriver_server"));
    assert.ok(!winSdk.some((t) => t.includes("minidump_stackwalk")));
  });

  it("writes GN args for each flavor", () => {
    const normal = argsGn({ arch: "x64", flavor: "normal", platform: "linux" });
    assert.match(normal, /^is_debug = false$/m);
    assert.match(normal, /^is_component_ffmpeg = true$/m);
    assert.match(normal, /^target_cpu = "x64"$/m);
    assert.match(normal, /^nwjs_sdk = false$/m);
    assert.match(normal, /^symbol_level = 0$/m);
    assert.match(normal, /^treat_warnings_as_errors = false$/m);
    assert.doesNotMatch(normal, /cc_wrapper/);
    assert.doesNotMatch(normal, /use_clang_modules/);
    const sdk = argsGn({
      arch: "x64",
      flavor: "sdk",
      ccWrapper: "sccache",
      platform: "linux",
    });
    assert.match(sdk, /^nwjs_sdk = true$/m);
    assert.match(sdk, /^cc_wrapper = "sccache"$/m);
    assert.match(sdk, /^use_clang_modules = false$/m);
    // Clang header modules are off with a compiler cache on every platform.
    const mac = argsGn({
      arch: "arm64",
      flavor: "sdk",
      ccWrapper: "sccache",
      platform: "darwin",
    });
    assert.match(mac, /^use_clang_modules = false$/m);
    // On Windows, the system module can't be shared with V8's generators.
    const win = argsGn({ arch: "x64", flavor: "sdk", platform: "win32" });
    assert.match(win, /^use_clang_modules = false$/m);
    // Without a compiler cache, macOS keeps Chromium's default.
    const arm = argsGn({ arch: "arm64", flavor: "sdk", platform: "darwin" });
    assert.match(arm, /^target_cpu = "arm64"$/m);
    assert.doesNotMatch(arm, /use_clang_modules/);
  });

  it("matches the Node.js GYP defines to the flavor", () => {
    assert.match(
      gypDefines({ arch: "x64", flavor: "normal" }),
      /(^| )nwjs_sdk=0( |$)/,
    );
    assert.match(
      gypDefines({ arch: "x64", flavor: "sdk" }),
      /(^| )nwjs_sdk=1( |$)/,
    );
    assert.match(
      gypDefines({ arch: "x64", flavor: "sdk" }),
      /(^| )building_nw=1( |$)/,
    );
    // arm64 flows through to both target_arch and host_arch.
    assert.match(
      gypDefines({ arch: "arm64", flavor: "sdk" }),
      /(^| )target_arch=arm64( |$)/,
    );
    assert.match(
      gypDefines({ arch: "arm64", flavor: "sdk" }),
      /(^| )host_arch=arm64( |$)/,
    );
  });

  it("passes ninja only the parallelism flags given", () => {
    assert.deepEqual(ninjaJobArgs({}), []);
    assert.deepEqual(ninjaJobArgs({ jobs: 32 }), ["-j", "32"]);
    assert.deepEqual(ninjaJobArgs({ jobs: 32, maxLoad: 4 }), [
      "-j",
      "32",
      "-l",
      "4",
    ]);
  });

  it("counts the steps ninja has left", () => {
    assert.equal(
      stepsLeft("ninja: Entering directory `out/nw'\nninja: no work to do.\n"),
      0,
    );
    assert.equal(
      stepsLeft("[1/52310] CXX obj/a.o\n[2/52310] CXX obj/b.o\n"),
      52310,
    );
    assert.equal(stepsLeft(""), 0);
  });

  it("computes the time left before a deadline", () => {
    assert.equal(remainingMs(undefined), Infinity);
    assert.equal(remainingMs(10_000, 4_000), 6_000);
    assert.equal(remainingMs(1_000, 4_000), 0);
  });

  it("allows the wired-up platforms and rejects the rest", () => {
    // Linux, Windows and macOS build for both x64 and arm64.
    assert.doesNotThrow(() => assertSupported("linux", "x64"));
    assert.doesNotThrow(() => assertSupported("linux", "arm64"));
    assert.doesNotThrow(() => assertSupported("win32", "x64"));
    assert.doesNotThrow(() => assertSupported("win32", "arm64"));
    assert.doesNotThrow(() => assertSupported("darwin", "x64"));
    assert.doesNotThrow(() => assertSupported("darwin", "arm64"));
    // An unknown platform or CPU is still rejected.
    assert.throws(() => assertSupported("sunos", "x64"), /not supported yet/);
    assert.throws(() => assertSupported("linux", "ppc64"), /not supported yet/);
  });

  it(
    "stops a command at the deadline",
    { skip: process.platform === "win32" },
    async () => {
      const started = Date.now();
      const result = await run("sleep", ["30"], {
        cwd: ".",
        env: process.env,
        stopAt: Date.now() + 300,
      });
      assert.equal(result, "stopped");
      assert.ok(Date.now() - started < 10_000);
    },
  );

  it(
    "stops what a wrapper runs, not just the wrapper",
    { skip: process.platform === "win32" },
    async () => {
      // Like depot_tools' ninja, a bash script: the wrapper ignores the
      // interrupt and waits for the tool it started, which must be stopped.
      const wrapper = [
        'process.on("SIGINT", () => {});',
        'require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "inherit" }).on("exit", () => process.exit());',
      ].join("\n");
      const started = Date.now();
      const result = await run(process.execPath, ["-e", wrapper], {
        cwd: ".",
        env: process.env,
        stopAt: Date.now() + 500,
      });
      assert.equal(result, "stopped");
      assert.ok(Date.now() - started < 10_000);
    },
  );

  it(
    "kills a command that ignores the interrupt",
    { skip: process.platform === "win32" },
    async () => {
      const started = Date.now();
      const result = await run(
        process.execPath,
        ["-e", 'process.on("SIGINT", () => {}); setTimeout(() => {}, 30000);'],
        {
          cwd: ".",
          env: process.env,
          stopAt: Date.now() + 500,
          graceMs: 300,
        },
      );
      assert.equal(result, "stopped");
      assert.ok(Date.now() - started < 10_000);
    },
  );

  it(
    "finishes a command before the deadline",
    { skip: process.platform === "win32" },
    async () => {
      assert.equal(
        await run("true", [], {
          cwd: ".",
          env: process.env,
          stopAt: Date.now() + 60_000,
        }),
        "done",
      );
      await assert.rejects(
        run("false", [], { cwd: ".", env: process.env }),
        /exit code 1/,
      );
    },
  );

  it("skips a command once the deadline has passed", async () => {
    assert.equal(
      await run("node", ["-e", "process.exit(1)"], {
        cwd: ".",
        env: process.env,
        stopAt: 1,
      }),
      "stopped",
    );
  });

  it("finds Visual Studio for GYP from vswhere's output", () => {
    const vs2026 = {
      installationPath:
        "C:\\Program Files\\Microsoft Visual Studio\\18\\Enterprise",
      installationVersion: "18.12.12412.261",
      // VS 2026 reports its major version here, not its year.
      catalog: { productLineVersion: "18" },
    };
    assert.deepEqual(msvsGypEnv(JSON.stringify([vs2026])), {
      GYP_MSVS_OVERRIDE_PATH:
        "C:\\Program Files\\Microsoft Visual Studio\\18\\Enterprise",
      GYP_MSVS_VERSION: "2026",
    });
    assert.equal(
      msvsGypEnv(
        JSON.stringify([
          { installationPath: "C:\\VS", installationVersion: "17.14.1" },
        ]),
      ).GYP_MSVS_VERSION,
      "2022",
    );
    assert.throws(
      () =>
        msvsGypEnv(
          JSON.stringify([
            { installationPath: "C:\\VS", installationVersion: "19.0.1" },
          ]),
        ),
      /not one GYP knows/,
    );
    assert.throws(() => msvsGypEnv("[]"), /no Visual Studio/);
  });
});
