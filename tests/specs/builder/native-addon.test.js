import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import util from "../../../packages/builder/src/util.js";

describe("builder/util/nativeAddonEnv", function () {
  let cacheDir = "";

  before(async function () {
    cacheDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "nwbuild-"));
    await fs.promises.mkdir(path.join(cacheDir, "node-v0.121.0"));
  });

  after(async function () {
    await fs.promises.rm(cacheDir, { recursive: true, force: true });
  });

  it("points npm at the Node headers in cacheDir", function () {
    assert.deepEqual(
      util.nativeAddonEnv({
        version: "0.121.0",
        platform: "linux",
        arch: "x64",
        cacheDir,
        hostPlatform: "linux",
      }),
      {
        env: {
          npm_config_nodedir: path.join(cacheDir, "node-v0.121.0"),
          npm_config_target: "0.121.0",
          npm_config_arch: "x64",
          npm_config_target_arch: "x64",
          npm_config_build_from_source: "true",
        },
      },
    );
  });

  it("skips versions before 0.111.3", function () {
    const result = util.nativeAddonEnv({
      version: "0.111.2",
      platform: "linux",
      arch: "x64",
      cacheDir,
      hostPlatform: "linux",
    });
    assert.match(
      /** @type {{ reason: string }} */ (result).reason,
      /0\.111\.3/,
    );
  });

  it("skips another platform", function () {
    const result = util.nativeAddonEnv({
      version: "0.121.0",
      platform: "win",
      arch: "x64",
      cacheDir,
      hostPlatform: "linux",
    });
    assert.ok("reason" in result);
  });

  it("skips when the Node headers were not got", function () {
    const result = util.nativeAddonEnv({
      version: "0.120.0",
      platform: "linux",
      arch: "x64",
      cacheDir,
      hostPlatform: "linux",
    });
    assert.match(
      /** @type {{ reason: string }} */ (result).reason,
      /Node headers not found/,
    );
  });
});
