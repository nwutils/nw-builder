import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import notarizeMac, {
  notarytoolArgs,
} from "../../../packages/packager/src/notarizeMac.js";

describe("packager/notarizeMac/notarytoolArgs", function () {
  it("uses the App Store Connect API key trio", function () {
    const args = notarytoolArgs({
      file: "/tmp/Demo.dmg",
      apiKey: "/tmp/key.p8",
      apiKeyId: "KEYID",
      apiIssuer: "ISSUER",
      appleId: undefined,
      applePassword: undefined,
      teamId: undefined,
      wait: true,
    });
    assert.deepEqual(args, [
      "notarytool",
      "submit",
      "/tmp/Demo.dmg",
      "--key",
      "/tmp/key.p8",
      "--key-id",
      "KEYID",
      "--issuer",
      "ISSUER",
      "--wait",
    ]);
  });

  it("uses the Apple ID trio and omits --wait when not waiting", function () {
    const args = notarytoolArgs({
      file: "/tmp/Demo.dmg",
      apiKey: undefined,
      apiKeyId: undefined,
      apiIssuer: undefined,
      appleId: "dev@example.com",
      applePassword: "app-specific",
      teamId: "TEAMID",
      wait: false,
    });
    assert.deepEqual(args, [
      "notarytool",
      "submit",
      "/tmp/Demo.dmg",
      "--apple-id",
      "dev@example.com",
      "--password",
      "app-specific",
      "--team-id",
      "TEAMID",
    ]);
  });

  it("throws when no full credential set is given", function () {
    assert.throws(
      () =>
        notarytoolArgs({
          file: "/tmp/Demo.dmg",
          apiKey: "/tmp/key.p8",
          apiKeyId: undefined,
          apiIssuer: undefined,
          appleId: undefined,
          applePassword: undefined,
          teamId: undefined,
          wait: true,
        }),
      /API key trio|Apple ID trio/,
    );
  });
});

describe("packager/notarizeMac", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {string} */
  let file;

  before(async function () {
    tmpDir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "nwutils-notarize-"),
    );
    file = path.join(tmpDir, "Demo.dmg");
    await fs.promises.writeFile(file, "x");
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws when the file does not exist", async function () {
    await assert.rejects(
      notarizeMac({ file: path.join(tmpDir, "missing.dmg") }),
      /does not exist/,
    );
  });

  it("throws when no credentials are given", async function () {
    await assert.rejects(notarizeMac({ file }), /API key trio|Apple ID trio/);
  });
});
