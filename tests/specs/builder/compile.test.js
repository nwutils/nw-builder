import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after, beforeEach, describe, it } from "node:test";

import util from "../../../packages/builder/src/util.js";

describe("builder/util/compileSources", function () {
  /** Stand-in for the getter's cache and the built app. @type {string} */
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nwbuild-"));
  /** Stand-in for the getter's cache. @type {string} */
  const cacheDir = path.join(tmpDir, "cache");
  /** Stand-in for the built app's `package.nw`. @type {string} */
  const appDir = path.join(tmpDir, "package.nw");
  /** Options every test shares, pretending to be a Linux x64 host. @type {object} */
  const base = {
    appDir,
    version: "0.121.0",
    platform: "linux",
    arch: "x64",
    cacheDir,
    hostPlatform: "linux",
    hostArch: "x64",
  };

  beforeEach(function () {
    /* A fresh app each time, since compiling deletes its sources. */
    fs.rmSync(appDir, { recursive: true, force: true });
    fs.mkdirSync(path.join(appDir, "lib"), { recursive: true });
    fs.writeFileSync(path.join(appDir, "secret.js"), "");
    fs.writeFileSync(path.join(appDir, "lib", "mod.js"), "");
    fs.writeFileSync(path.join(appDir, "esm.mjs"), "");
    fs.writeFileSync(path.join(appDir, "common.cjs"), "");
    /* A fake nwjc that records its arguments in the `.bin`, so no SDK download is needed. */
    fs.mkdirSync(path.join(cacheDir, "nwjs-sdk-v0.121.0-linux-x64"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(cacheDir, "nwjs-sdk-v0.121.0-linux-x64", "nwjc"),
      '#!/bin/sh\nfor last; do :; done\necho "$@" > "$last"\n',
      { mode: 0o755 },
    );
  });

  after(function () {
    /* Leave nothing behind in the system's temp directory. */
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  /* The fake nwjc is a shell script, which Windows cannot run. */
  it(
    "compiles each file into a .bin and deletes the source",
    { skip: process.platform === "win32" },
    function () {
      util.compileSources({
        ...base,
        files: ["secret.js", { path: "lib/mod.js", module: true }],
      });
      /* The sources must not ship. */
      assert.equal(fs.existsSync(path.join(appDir, "secret.js")), false);
      assert.equal(fs.existsSync(path.join(appDir, "lib", "mod.js")), false);
      /* A script compiles without `--nw-module`. */
      assert.doesNotMatch(
        fs.readFileSync(path.join(appDir, "secret.bin"), "utf8"),
        /--nw-module/,
      );
      /* A module compiles with `--nw-module`. */
      assert.match(
        fs.readFileSync(path.join(appDir, "lib", "mod.bin"), "utf8"),
        /^--nw-module /,
      );
    },
  );

  /* The fake nwjc is a shell script, which Windows cannot run. */
  it(
    "infers --nw-module from the extension",
    { skip: process.platform === "win32" },
    function () {
      util.compileSources({
        ...base,
        files: ["common.cjs", "esm.mjs", { path: "secret.js", module: true }],
      });
      /* `.cjs` is a script, so no `--nw-module`. */
      assert.doesNotMatch(
        fs.readFileSync(path.join(appDir, "common.bin"), "utf8"),
        /--nw-module/,
      );
      /* `.mjs` is a module, so `--nw-module` even without the flag. */
      assert.match(
        fs.readFileSync(path.join(appDir, "esm.bin"), "utf8"),
        /^--nw-module /,
      );
      /* The explicit flag overrides a `.js` extension. */
      assert.match(
        fs.readFileSync(path.join(appDir, "secret.bin"), "utf8"),
        /^--nw-module /,
      );
    },
  );

  it("throws for another platform or arch", function () {
    /* Windows x64 on a Linux x64 host. */
    assert.throws(
      () => util.compileSources({ ...base, platform: "win", files: [] }),
      /target the host/,
    );
    /* Linux arm64 on a Linux x64 host. */
    assert.throws(
      () => util.compileSources({ ...base, arch: "arm64", files: [] }),
      /target the host/,
    );
  });

  it("throws without the SDK", function () {
    /* A version the stand-in cache has no SDK for. */
    assert.throws(
      () => util.compileSources({ ...base, version: "0.120.0", files: [] }),
      /Get the NW.js 0.120.0 SDK first/,
    );
  });

  it("throws for a file outside the app", function () {
    /* Compiling deletes the source, so this would delete a file outside the app. */
    assert.throws(
      () => util.compileSources({ ...base, files: ["../outside.js"] }),
      /inside the app/,
    );
  });

  it("throws for a missing file", function () {
    /* A file that is not in the stand-in app. */
    assert.throws(
      () => util.compileSources({ ...base, files: ["missing.js"] }),
      /exist in the app/,
    );
  });
});
