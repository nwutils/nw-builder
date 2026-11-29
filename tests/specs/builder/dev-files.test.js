import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";

import util from "../../../packages/builder/src/util.js";

describe("builder/util/removeDevFiles", function () {
  /** Stand-in for the built app's directory. @type {string} */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nwbuild-"));

  beforeEach(function () {
    /* A fresh app with runtime files, a dev file, and installed deps. */
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "test"), { recursive: true });
    fs.mkdirSync(path.join(dir, "node_modules", "dep"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "app", version: "1.0.0", main: "index.html" }),
    );
    fs.writeFileSync(path.join(dir, "index.html"), "");
    fs.writeFileSync(path.join(dir, "src", "app.js"), "");
    fs.writeFileSync(path.join(dir, "test", "spec.js"), "");
    fs.writeFileSync(path.join(dir, "node_modules", "dep", "index.js"), "");
  });

  after(function () {
    /* Leave nothing behind in the system's temp directory. */
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("drops files npm would not publish, honouring the files field", function () {
    /* Only index.html ships, so src and test are development files. */
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "app",
        version: "1.0.0",
        main: "index.html",
        files: ["index.html"],
      }),
    );
    util.removeDevFiles({ dir });
    /* The published file and manifest stay. */
    assert.equal(fs.existsSync(path.join(dir, "index.html")), true);
    assert.equal(fs.existsSync(path.join(dir, "package.json")), true);
    /* The unpublished files and their now-empty directories go. */
    assert.equal(fs.existsSync(path.join(dir, "src")), false);
    assert.equal(fs.existsSync(path.join(dir, "test")), false);
  });

  it("keeps node_modules, which the install restores", function () {
    util.removeDevFiles({ dir });
    /* node_modules is never npm's to publish, but the app needs it. */
    assert.equal(
      fs.existsSync(path.join(dir, "node_modules", "dep", "index.js")),
      true,
    );
  });
});
