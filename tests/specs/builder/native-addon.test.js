import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import util from "../../../packages/builder/src/util.js";

describe("builder/util/nativeAddonEnv", function () {
  /** Stand-in for the getter's cache, so no download is needed. @type {string} */
  let cacheDir = "";

  before(async function () {
    /* A fresh directory, so no earlier run's headers affect the result. */
    cacheDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "nwbuild-"));
    /* Only 0.121.0 has headers, so other versions test the missing case. */
    await fs.promises.mkdir(path.join(cacheDir, "node-v0.121.0"));
  });

  after(async function () {
    /* Leave nothing behind in the system's temp directory. */
    await fs.promises.rm(cacheDir, { recursive: true, force: true });
  });

  it("points npm at the Node headers in cacheDir", function () {
    /* The full environment, so an added or dropped variable fails the test. */
    assert.deepEqual(
      util.nativeAddonEnv({
        version: "0.121.0",
        platform: "linux",
        arch: "x64",
        cacheDir,
        /* Pretend to be Linux, so the test passes on every CI runner. */
        hostPlatform: "linux",
      }),
      {
        env: {
          npm_config_nodedir: path.join(cacheDir, "node-v0.121.0"),
          npm_config_arch: "x64",
          npm_config_target_arch: "x64",
          npm_config_build_from_source: "true",
        },
      },
    );
  });

  it("skips versions before 0.111.3", function () {
    /** The last release before NW.js published node-gyp style headers. @type {{ env: Record<string, string> } | { reason: string }} */
    const result = util.nativeAddonEnv({
      version: "0.111.2",
      platform: "linux",
      arch: "x64",
      cacheDir,
      hostPlatform: "linux",
    });
    /* The warning names the version needed, so users know what to upgrade to. */
    assert.match(
      /** @type {{ reason: string }} */ (result).reason,
      /0\.111\.3/,
    );
  });

  it("skips another platform", function () {
    /** Windows on Linux, which node-gyp cannot compile for. @type {{ env: Record<string, string> } | { reason: string }} */
    const result = util.nativeAddonEnv({
      version: "0.121.0",
      platform: "win",
      arch: "x64",
      cacheDir,
      hostPlatform: "linux",
    });
    /* Only the skip matters here, not how the reason is worded. */
    assert.ok("reason" in result);
  });

  it("skips when the Node headers were not got", function () {
    /** A version the stand-in cache has no headers for. @type {{ env: Record<string, string> } | { reason: string }} */
    const result = util.nativeAddonEnv({
      version: "0.120.0",
      platform: "linux",
      arch: "x64",
      cacheDir,
      hostPlatform: "linux",
    });
    /* The warning says the headers are missing, so users know to get them. */
    assert.match(
      /** @type {{ reason: string }} */ (result).reason,
      /Node headers not found/,
    );
  });
});
