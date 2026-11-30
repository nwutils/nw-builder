import assert from "node:assert/strict";
import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import zlib from "node:zlib";

import dnfRepo from "../../../packages/packager/src/dnfRepo.js";

/**
 * Whether a command line tool is available, so the tests that need it skip
 * where it is not.
 * @param {string} tool
 * @returns {boolean}
 */
function hasTool(tool) {
  try {
    child_process.execFileSync(tool, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const hasCreaterepo = hasTool("createrepo_c");
const hasRpmbuild = hasTool("rpmbuild");
const hasGpg = hasTool("gpg");

/**
 * Build a minimal `.rpm` with `rpmbuild`, for a repository to serve.
 * @param {string} topDir   rpmbuild working directory.
 * @param {string} version  The package version.
 * @returns {string}  Path to the built `.rpm`.
 */
function buildRpm(topDir, version) {
  fs.mkdirSync(path.join(topDir, "SPECS"), { recursive: true });
  const spec = path.join(topDir, "SPECS", "nwdemo.spec");
  fs.writeFileSync(
    spec,
    [
      "%global debug_package %{nil}",
      "Name: nwdemo",
      `Version: ${version}`,
      "Release: 1",
      "Summary: NW demo",
      "License: MIT",
      "BuildArch: x86_64",
      "AutoReqProv: no",
      "%description",
      "NW demo.",
      "%install",
      "mkdir -p %{buildroot}/opt/nwdemo",
      `echo ${version} > %{buildroot}/opt/nwdemo/app`,
      "%files",
      "/opt/nwdemo/app",
      "",
    ].join("\n"),
  );
  child_process.execFileSync(
    "rpmbuild",
    ["--define", `_topdir ${topDir}`, "-bb", spec],
    { stdio: "ignore" },
  );
  return path.join(topDir, "RPMS", "x86_64", `nwdemo-${version}-1.x86_64.rpm`);
}

describe("packager/dnfRepo", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {string} */
  let outDir;

  before(function () {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nwutils-packager-dnf-"));
    outDir = path.join(tmpDir, "repo");
  });

  after(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("throws without any .rpm", async function () {
    await assert.rejects(dnfRepo({ rpms: [], outDir }), /non-empty array/);
  });

  it("throws when signKey is set without sign", async function () {
    await assert.rejects(
      dnfRepo({ rpms: ["x.rpm"], outDir, signKey: "k" }),
      /options.sign/,
    );
  });

  it(
    "builds repodata that lists the package",
    { skip: hasCreaterepo === false || hasRpmbuild === false },
    async function () {
      const rpm = buildRpm(path.join(tmpDir, "top"), "1.0.0");
      await dnfRepo({ rpms: [rpm], outDir });

      /* The package is served from the repository root. */
      assert.ok(fs.existsSync(path.join(outDir, "nwdemo-1.0.0-1.x86_64.rpm")));
      /* createrepo_c wrote the metadata index. */
      assert.ok(fs.existsSync(path.join(outDir, "repodata", "repomd.xml")));
      /* primary.xml lists the package, so dnf sees it. */
      const primaryGz = fs
        .readdirSync(path.join(outDir, "repodata"))
        .find((name) => name.endsWith("-primary.xml.gz"));
      const primary = zlib
        .gunzipSync(fs.readFileSync(path.join(outDir, "repodata", primaryGz)))
        .toString();
      assert.match(primary, /<name>nwdemo<\/name>/);
      assert.match(primary, /ver="1\.0\.0"/);
    },
  );

  it(
    "signs the metadata and exports the public key",
    {
      skip:
        hasCreaterepo === false || hasRpmbuild === false || hasGpg === false,
    },
    async function () {
      const gnupgHome = path.join(tmpDir, "gnupg");
      fs.mkdirSync(gnupgHome, { recursive: true, mode: 0o700 });
      const keyParams = path.join(tmpDir, "key");
      fs.writeFileSync(
        keyParams,
        [
          "%no-protection",
          "Key-Type: eddsa",
          "Key-Curve: ed25519",
          "Name-Real: NW Repo Test",
          "Name-Email: dnf-test@example.com",
          "Expire-Date: 0",
          "%commit",
          "",
        ].join("\n"),
      );
      child_process.execFileSync("gpg", ["--batch", "--gen-key", keyParams], {
        env: { ...process.env, GNUPGHOME: gnupgHome },
        stdio: "ignore",
      });

      const rpm = buildRpm(path.join(tmpDir, "top2"), "1.0.0");
      const signedOut = path.join(tmpDir, "signed-repo");
      const previousHome = process.env.GNUPGHOME;
      process.env.GNUPGHOME = gnupgHome;
      try {
        await dnfRepo({
          rpms: [rpm],
          outDir: signedOut,
          origin: "NWDemo",
          sign: true,
          signKey: "dnf-test@example.com",
        });
      } finally {
        if (previousHome === undefined) {
          delete process.env.GNUPGHOME;
        } else {
          process.env.GNUPGHOME = previousHome;
        }
      }

      /* The detached signature over the metadata index. */
      assert.ok(
        fs.existsSync(path.join(signedOut, "repodata", "repomd.xml.asc")),
      );
      /* The public key, for a client's repo_gpgcheck. */
      assert.match(
        fs.readFileSync(path.join(signedOut, "nwdemo.asc"), "utf8"),
        /BEGIN PGP PUBLIC KEY BLOCK/,
      );
    },
  );
});
