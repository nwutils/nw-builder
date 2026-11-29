import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";

import util from "../../../packages/builder/src/util.js";

describe("builder/util/removeSdkTools", function () {
  /** Stand-in for the built app's output directory. @type {string} */
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "nwbuild-"));

  beforeEach(function () {
    /* A fresh output each time, with every SDK tool and a runtime file. */
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    for (const name of ["nwjc", "chromedriver", "nw", "nwjc.exe"]) {
      fs.writeFileSync(path.join(outDir, name), "");
    }
  });

  after(function () {
    /* Leave nothing behind in the system's temp directory. */
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  it("deletes the SDK tools on Linux and keeps the runtime", function () {
    util.removeSdkTools({ outDir, platform: "linux" });
    /* The dev tools must not ship. */
    assert.equal(fs.existsSync(path.join(outDir, "nwjc")), false);
    assert.equal(fs.existsSync(path.join(outDir, "chromedriver")), false);
    /* The runtime must stay. */
    assert.equal(fs.existsSync(path.join(outDir, "nw")), true);
  });

  it("deletes the .exe tools on Windows", function () {
    util.removeSdkTools({ outDir, platform: "win" });
    /* Windows names the tool nwjc.exe. */
    assert.equal(fs.existsSync(path.join(outDir, "nwjc.exe")), false);
    /* A tool without the .exe suffix is left alone on Windows. */
    assert.equal(fs.existsSync(path.join(outDir, "nwjc")), true);
  });

  it("does not throw when a tool is absent", function () {
    /* A second call finds the tools already gone. */
    util.removeSdkTools({ outDir, platform: "linux" });
    assert.doesNotThrow(() =>
      util.removeSdkTools({ outDir, platform: "linux" }),
    );
  });
});
