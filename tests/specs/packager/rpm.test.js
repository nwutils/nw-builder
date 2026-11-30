import assert from "node:assert/strict";
import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import rpm from "../../../packages/packager/src/rpm.js";

const fixturesDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "fixtures",
  "packager",
);
const appFixtureDir = path.join(fixturesDir, "app");

/**
 * Whether a command line tool is available, so the tests that need it skip
 * where it is not, eg. on non-Linux CI.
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

const hasRpmbuild = hasTool("rpmbuild");
const hasRpm = hasTool("rpm");

describe("packager/rpm", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {string} */
  let appDir;
  /** @type {string} */
  let outDir;
  /** Options a real build needs, reused across tests. @type {object} */
  let base;

  before(async function () {
    tmpDir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "nwutils-packager-rpm-test-"),
    );
    appDir = path.join(tmpDir, "app");
    outDir = path.join(tmpDir, "out");
    await fs.promises.cp(appFixtureDir, appDir, { recursive: true });
    await fs.promises.writeFile(
      path.join(appDir, "Demo.desktop"),
      [
        "[Desktop Entry]",
        "Type=Application",
        "Name=Demo",
        `Icon=${path.join(appDir, "icon.png")}`,
        "",
      ].join("\n"),
    );
    base = {
      appDir,
      appName: "Demo",
      version: "1.2.0",
      arch: "x64",
      outDir,
      license: "MIT",
      requires: [],
    };
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws when appDir does not exist", async function () {
    await assert.rejects(
      rpm({ ...base, appDir: path.join(tmpDir, "nope") }),
      /does not exist/,
    );
  });

  it("throws when the executable is missing", async function () {
    await assert.rejects(
      rpm({ ...base, appName: "NotDemo" }),
      /Expected the NW.js executable to exist/,
    );
  });

  it("throws on a version containing a hyphen", async function () {
    await assert.rejects(rpm({ ...base, version: "1.2-3" }), /without "-"/);
  });

  it("throws on an unsupported arch", async function () {
    await assert.rejects(rpm({ ...base, arch: "mips" }), /options.arch/);
  });

  it(
    "builds an .rpm named name-version-release.arch",
    { skip: hasRpmbuild === false },
    async function () {
      const out = await rpm(base);
      assert.equal(out, path.join(outDir, "demo-1.2.0-1.x86_64.rpm"));
      assert.equal(fs.existsSync(out), true);
    },
  );

  it(
    "writes a queryable package that installs the app, launcher, desktop and icon",
    { skip: hasRpmbuild === false || hasRpm === false },
    async function () {
      const out = await rpm(base);
      /* rpm can read the metadata back. */
      const info = child_process.execFileSync(
        "rpm",
        ["-qp", "--queryformat", "%{NAME} %{VERSION} %{ARCH}", out],
        { encoding: "utf8" },
      );
      assert.equal(info, "demo 1.2.0 x86_64");
      /* The package owns the app tree, the launcher, the desktop entry and the icon. */
      const list = child_process
        .execFileSync("rpm", ["-qpl", out], { encoding: "utf8" })
        .split("\n");
      assert.ok(list.includes("/opt/Demo/Demo"));
      assert.ok(list.includes("/usr/bin/demo"));
      assert.ok(list.includes("/usr/share/applications/demo.desktop"));
      assert.ok(
        list.some((entry) =>
          /\/usr\/share\/icons\/hicolor\/\d+x\d+\/apps\/demo\.png$/.test(entry),
        ),
      );
    },
  );

  it("throws on a dnf url that is not http(s)", async function () {
    await assert.rejects(
      rpm({ ...base, dnf: { url: "ftp://example.com", key: "k.asc" } }),
      /options.dnf.url/,
    );
  });

  it(
    "registers a dnf repository with %post when dnf is set",
    { skip: hasRpmbuild === false || hasRpm === false },
    async function () {
      /* A placeholder public key; rpm only copies it into the package. */
      const keyPath = path.join(tmpDir, "repo.asc");
      await fs.promises.writeFile(
        keyPath,
        "-----BEGIN PGP PUBLIC KEY BLOCK-----\nx\n-----END PGP PUBLIC KEY BLOCK-----\n",
      );
      const out = await rpm({
        ...base,
        outDir: path.join(tmpDir, "dnf-out"),
        dnf: { url: "https://example.com/dnf", key: keyPath },
      });
      /* The repo key ships so the registered source can trust it. */
      const list = child_process
        .execFileSync("rpm", ["-qpl", out], { encoding: "utf8" })
        .split("\n");
      assert.ok(list.includes("/etc/pki/rpm-gpg/demo.asc"));
      /* The %post writes the repo, signed-by the shipped key. */
      const scripts = child_process.execFileSync(
        "rpm",
        ["-qp", "--scripts", out],
        { encoding: "utf8" },
      );
      assert.match(scripts, /\/etc\/yum\.repos\.d\/demo\.repo/);
      assert.match(scripts, /baseurl=https:\/\/example\.com\/dnf/);
      assert.match(scripts, /gpgkey=file:\/\/\/etc\/pki\/rpm-gpg\/demo\.asc/);
      /* The %postun removes the repo on uninstall. */
      assert.match(scripts, /rm -f \/etc\/yum\.repos\.d\/demo\.repo/);
    },
  );
});
