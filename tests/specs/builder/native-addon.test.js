import assert from "node:assert/strict";
import { describe, it } from "node:test";

import util from "../../../packages/builder/src/util.js";

describe("builder/util/nativeAddonEnv", function () {
  it("sets the npm config for NW.js 0.113.0 or later", function () {
    assert.deepEqual(
      util.nativeAddonEnv({
        version: "0.113.0",
        platform: "linux",
        arch: "x64",
        hostPlatform: "linux",
      }),
      {
        env: {
          npm_config_target: "0.113.0",
          npm_config_disturl: "https://dl.nwjs.io",
          npm_config_arch: "x64",
          npm_config_target_arch: "x64",
          npm_config_build_from_source: "true",
        },
      },
    );
  });

  it("skips versions before 0.113.0", function () {
    const result = util.nativeAddonEnv({
      version: "0.112.1",
      platform: "linux",
      arch: "x64",
      hostPlatform: "linux",
    });
    assert.match(/** @type {{ reason: string }} */ (result).reason, /0\.113\.0/);
  });

  it("skips another platform", function () {
    const result = util.nativeAddonEnv({
      version: "0.121.0",
      platform: "win",
      arch: "x64",
      hostPlatform: "linux",
    });
    assert.ok("reason" in result);
  });

  it("uses dl.nwjs.io for a file mirror", function () {
    const result = util.nativeAddonEnv({
      version: "0.121.0",
      platform: "osx",
      arch: "arm64",
      downloadUrl: "file:///mirror",
      hostPlatform: "darwin",
    });
    assert.equal(
      /** @type {{ env: Record<string, string> }} */ (result).env
        .npm_config_disturl,
      "https://dl.nwjs.io",
    );
  });
});
