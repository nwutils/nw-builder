import assert from "node:assert/strict";
import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after, before, describe, it } from "node:test";

import get from "@nwutils/getter";

import build from "../../../packages/builder/src/main.js";
import util from "../../../packages/nw-builder/src/util.js";

import rootManifest from "../../../package.json" with { type: "json" };

/*
 * End to end: builds a real NW.js MacOS app and starts it. NW.js crashes on
 * launch when it can't find the renamed Helper apps, so a page that loads shows
 * that the executable, the Helper apps and the manifest agree on their names.
 */
describe(
  "builder launches renamed apps on MacOS",
  { skip: process.platform !== "darwin" },
  function () {
    const version = rootManifest.devDependencies.nw.split("^")[1];
    const arch = util.ARCH_KV[process.arch];
    const manifest = {
      name: "launch-demo",
      version: "1.0.0",
      main: "index.html",
    };
    const nwOptions = {
      version,
      flavor: "normal",
      platform: "osx",
      arch,
      downloadUrl: "https://dl.nwjs.io",
      manifestUrl: "https://nwjs.io/versions.json",
      cacheDir: "",
      cache: true,
      ffmpeg: false,
      nativeAddon: false,
      shaSum: true,
    };
    let tmpDir = "";
    /** @type {any} */
    let releaseInfo;

    before(async function () {
      tmpDir = await fs.promises.mkdtemp(
        path.join(os.tmpdir(), "nwbuilder-launch-"),
      );
      await fs.promises.mkdir(path.join(tmpDir, "src"));
      await fs.promises.writeFile(
        path.join(tmpDir, "src", "package.json"),
        JSON.stringify(manifest),
      );
      await fs.promises.writeFile(
        path.join(tmpDir, "src", "index.html"),
        `<script>
          window.onload = () => {
            require("fs").writeFileSync(process.env.LAUNCH_RECORD, "loaded");
            nw.App.quit();
          };
        </script>`,
      );
      /* Not shared: test files run in parallel, and downloads to one cache corrupt each other. */
      nwOptions.cacheDir = path.join(tmpDir, "cache");
      await get(nwOptions);
      releaseInfo = await util.getReleaseInfo(
        version,
        "osx",
        arch,
        nwOptions.cacheDir,
        nwOptions.manifestUrl,
      );
    });

    after(async function () {
      child_process.spawnSync("pkill", ["-f", tmpDir]);
      await fs.promises.rm(tmpDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 1000,
      });
    });

    for (const [label, managedManifest] of /** @type {const} */ ([
      ["without managedManifest", false],
      ["with a managedManifest object", manifest],
    ])) {
      it(label, { timeout: 180_000 }, async function () {
        const outDir = path.join(tmpDir, "out");
        const recordFile = path.join(tmpDir, `${label}.txt`);
        await build({
          ...nwOptions,
          srcDir: path.join(tmpDir, "src"),
          outDir,
          glob: false,
          managedManifest,
          app: /** @type {any} */ ({
            /* The names differ, as they do in most apps. */
            name: "launch-demo",
            CFBundleIdentifier: "io.nwutils.launch",
            CFBundleName: "Launch Demo",
            CFBundleDisplayName: "Launch Demo",
            CFBundleSpokenName: "Launch Demo",
            CFBundleVersion: "1.0.0",
            CFBundleShortVersionString: "1.0.0",
            LSFileQuarantineEnabled: false,
          }),
          releaseInfo,
        });

        const appPath = path.join(outDir, "launch-demo.app");
        /* Building edits the bundle, which breaks NW.js' signature: re-sign ad-hoc so MacOS runs it. */
        child_process.execFileSync("codesign", [
          "--force",
          "--deep",
          "--sign",
          "-",
          appPath,
        ]);

        const result = child_process.spawnSync(
          path.join(appPath, "Contents", "MacOS", "launch-demo"),
          [`--user-data-dir=${path.join(tmpDir, `${label} data`)}`],
          {
            encoding: "utf-8",
            env: { ...process.env, LAUNCH_RECORD: recordFile },
            killSignal: "SIGKILL",
            maxBuffer: 64 * 1024 * 1024,
            timeout: 90_000,
          },
        );
        assert.strictEqual(
          fs.existsSync(recordFile),
          true,
          `The app exited with ${result.status ?? result.signal} before its page loaded:\n${(result.stderr ?? "").slice(-3000)}`,
        );
      });
    }
  },
);
