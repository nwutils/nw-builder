import assert from "node:assert/strict";
import child_process from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import zlib from "node:zlib";

import aptRepo from "../../../packages/packager/src/aptRepo.js";

/**
 * Whether a command line tool is available, so the tests that need it can be
 * skipped where it is not, eg. on non-Linux CI.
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

const hasDpkgDeb = hasTool("dpkg-deb");
const hasGpg = hasTool("gpg");

/**
 * Build a minimal `.deb` with `dpkg-deb`, for a repository to serve.
 * @param {string} dir      Directory the `.deb` is written to.
 * @param {string} version  The package version.
 * @returns {string}  Path to the built `.deb`.
 */
function buildDeb(dir, version) {
  const root = path.join(dir, `build-${version}`);
  fs.mkdirSync(path.join(root, "DEBIAN"), { recursive: true });
  fs.mkdirSync(path.join(root, "opt", "nwdemo"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "DEBIAN", "control"),
    [
      "Package: nwdemo",
      `Version: ${version}`,
      "Architecture: amd64",
      "Maintainer: Jane Doe <jane@example.com>",
      "Description: NW demo",
      "",
    ].join("\n"),
  );
  fs.writeFileSync(path.join(root, "opt", "nwdemo", "app"), version);
  const debPath = path.join(dir, `nwdemo_${version}_amd64.deb`);
  child_process.execFileSync(
    "dpkg-deb",
    ["--root-owner-group", "--build", root, debPath],
    { stdio: "ignore" },
  );
  return debPath;
}

describe("packager/aptRepo", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {string} */
  let outDir;

  before(function () {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nwutils-packager-apt-"));
    outDir = path.join(tmpDir, "repo");
  });

  after(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("throws without any .deb", async function () {
    await assert.rejects(aptRepo({ debs: [], outDir }), /non-empty array/);
  });

  it("throws when signKey is set without sign", async function () {
    await assert.rejects(
      aptRepo({ debs: ["x.deb"], outDir, signKey: "k" }),
      /options.sign/,
    );
  });

  it(
    "writes a Packages index and a Release that hashes it",
    { skip: hasDpkgDeb === false },
    async function () {
      const deb = buildDeb(tmpDir, "1.0.0");
      await aptRepo({ debs: [deb], outDir });

      /* The .deb is served from the repository root. */
      assert.ok(fs.existsSync(path.join(outDir, "nwdemo_1.0.0_amd64.deb")));

      const packages = fs.readFileSync(path.join(outDir, "Packages"), "utf8");
      /* The control fields and where apt finds the file and its hash. */
      assert.match(packages, /Package: nwdemo/);
      assert.match(packages, /Filename: nwdemo_1\.0\.0_amd64\.deb/);
      const debData = fs.readFileSync(deb);
      const sha256 = crypto.createHash("sha256").update(debData).digest("hex");
      assert.match(packages, new RegExp(`SHA256: ${sha256}`));

      /* Release must hash Packages, so a signature over it covers the package. */
      const release = fs.readFileSync(path.join(outDir, "Release"), "utf8");
      const packagesSha = crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(outDir, "Packages")))
        .digest("hex");
      assert.match(release, new RegExp(`${packagesSha} \\d+ Packages`));
      assert.match(release, /Architectures: amd64/);
    },
  );

  it(
    "gzips the Packages index to the same contents",
    { skip: hasDpkgDeb === false },
    async function () {
      const deb = buildDeb(tmpDir, "1.0.0");
      await aptRepo({ debs: [deb], outDir });
      const packages = fs.readFileSync(path.join(outDir, "Packages"));
      const gz = zlib.gunzipSync(
        fs.readFileSync(path.join(outDir, "Packages.gz")),
      );
      assert.deepEqual(gz, packages);
    },
  );

  it(
    "signs the Release and exports the public key",
    { skip: hasDpkgDeb === false || hasGpg === false },
    async function () {
      /* An ephemeral, unprotected key in a throwaway GnuPG home. */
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
          "Name-Email: repo-test@example.com",
          "Expire-Date: 0",
          "%commit",
          "",
        ].join("\n"),
      );
      child_process.execFileSync("gpg", ["--batch", "--gen-key", keyParams], {
        env: { ...process.env, GNUPGHOME: gnupgHome },
        stdio: "ignore",
      });

      const deb = buildDeb(tmpDir, "1.0.0");
      const signedOut = path.join(tmpDir, "signed-repo");
      /* aptRepo's own gpg calls inherit this, so they use the throwaway key. */
      const previousHome = process.env.GNUPGHOME;
      process.env.GNUPGHOME = gnupgHome;
      try {
        await aptRepo({
          debs: [deb],
          outDir: signedOut,
          origin: "NWDemo",
          sign: true,
          signKey: "repo-test@example.com",
          gpgPath: "gpg",
        });
      } finally {
        if (previousHome === undefined) {
          delete process.env.GNUPGHOME;
        } else {
          process.env.GNUPGHOME = previousHome;
        }
      }

      /* InRelease is the inline signed index; Release.gpg the detached signature. */
      assert.match(
        fs.readFileSync(path.join(signedOut, "InRelease"), "utf8"),
        /^-----BEGIN PGP SIGNED MESSAGE-----/,
      );
      assert.ok(fs.existsSync(path.join(signedOut, "Release.gpg")));
      /* The public key is exported so a client can be told to trust the repo. */
      assert.match(
        fs.readFileSync(path.join(signedOut, "nwdemo.asc"), "utf8"),
        /BEGIN PGP PUBLIC KEY BLOCK/,
      );
    },
  );
});
