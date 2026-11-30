import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import * as tar from "tar";

import deb from "../../../packages/packager/src/deb.js";

const fixturesDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "fixtures",
  "packager",
);
const appFixtureDir = path.join(fixturesDir, "app");

/**
 * Parse an `ar` archive into its members, the container format of a `.deb`.
 * @param {Buffer} buffer
 * @returns {{ name: string, data: Buffer }[]}
 */
function parseAr(buffer) {
  assert.equal(buffer.subarray(0, 8).toString(), "!<arch>\n");
  const members = [];
  let offset = 8;
  while (offset < buffer.length) {
    const header = buffer.subarray(offset, offset + 60);
    const name = header.subarray(0, 16).toString().trim();
    const size = Number.parseInt(header.subarray(48, 58).toString().trim(), 10);
    const data = buffer.subarray(offset + 60, offset + 60 + size);
    members.push({ name, data });
    offset += 60 + size + (size % 2);
  }
  return members;
}

/**
 * List the entry paths inside a `.tar.gz`, given its bytes.
 * @param {Buffer} data
 * @returns {Promise<string[]>}
 */
async function listTarball(data) {
  const tmp = path.join(os.tmpdir(), `nwutils-deb-test-${Date.now()}.tar.gz`);
  await fs.promises.writeFile(tmp, data);
  /** @type {string[]} */
  const paths = [];
  try {
    await tar.list({ file: tmp, onentry: (entry) => paths.push(entry.path) });
  } finally {
    await fs.promises.rm(tmp, { force: true });
  }
  return paths;
}

/**
 * Read one file's contents from a `.tar.gz`, given its bytes.
 * @param {Buffer} data   The tarball's bytes.
 * @param {string} entry  The entry path to read, eg. "./postinst".
 * @returns {Promise<string>}
 */
async function readFromTarball(data, entry) {
  const dir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "nwutils-deb-test-"),
  );
  const tmp = path.join(dir, "archive.tar.gz");
  await fs.promises.writeFile(tmp, data);
  try {
    await tar.extract({ file: tmp, cwd: dir });
    return await fs.promises.readFile(path.join(dir, entry), "utf8");
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

describe("packager/deb", function () {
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
      path.join(os.tmpdir(), "nwutils-packager-deb-test-"),
    );
    appDir = path.join(tmpDir, "app");
    outDir = path.join(tmpDir, "out");
    await fs.promises.cp(appFixtureDir, appDir, { recursive: true });
    /* The desktop entry the builder would have written, pointing at the icon. */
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
      maintainer: "Jane Doe <jane@example.com>",
      arch: "x64",
      outDir,
    };
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws when appDir does not exist", async function () {
    await assert.rejects(
      deb({ ...base, appDir: path.join(tmpDir, "nope") }),
      /does not exist/,
    );
  });

  it("throws when the executable is missing", async function () {
    await assert.rejects(
      deb({ ...base, appName: "NotDemo" }),
      /Expected the NW.js executable to exist/,
    );
  });

  it("throws on a version that does not start with a digit", async function () {
    await assert.rejects(
      deb({ ...base, version: "v1" }),
      /starting with a digit/,
    );
  });

  it("throws without a maintainer", async function () {
    await assert.rejects(
      deb({ ...base, maintainer: undefined }),
      /options.maintainer/,
    );
  });

  it("throws on an unsupported arch", async function () {
    await assert.rejects(deb({ ...base, arch: "mips" }), /options.arch/);
  });

  it("builds a .deb named package_version_arch", async function () {
    const out = await deb(base);
    assert.equal(out, path.join(outDir, "demo_1.2.0_amd64.deb"));
    assert.equal(fs.existsSync(out), true);
  });

  it("lays out an ar archive of debian-binary, control and data", async function () {
    const members = parseAr(
      await fs.promises.readFile(path.join(outDir, "demo_1.2.0_amd64.deb")),
    );
    assert.deepEqual(
      members.map((member) => member.name),
      ["debian-binary", "control.tar.gz", "data.tar.gz"],
    );
    /* The first member states the .deb format version. */
    assert.equal(members[0].data.toString(), "2.0\n");
  });

  it("writes a control file and md5sums", async function () {
    const members = parseAr(
      await fs.promises.readFile(path.join(outDir, "demo_1.2.0_amd64.deb")),
    );
    const control = members.find((member) => member.name === "control.tar.gz");
    const paths = await listTarball(control.data);
    assert.ok(paths.includes("./control"));
    assert.ok(paths.includes("./md5sums"));
  });

  it("installs the app, launcher, desktop entry and icon", async function () {
    const members = parseAr(
      await fs.promises.readFile(path.join(outDir, "demo_1.2.0_amd64.deb")),
    );
    const data = members.find((member) => member.name === "data.tar.gz");
    const paths = await listTarball(data.data);
    /* The app installs under /opt, with a launcher on PATH. */
    assert.ok(paths.includes("./opt/Demo/Demo"));
    assert.ok(paths.includes("./usr/bin/demo"));
    /* The desktop entry and icon go where the desktop finds them. */
    assert.ok(paths.includes("./usr/share/applications/demo.desktop"));
    /* The fixture icon is 400x400, so it lands in a sized hicolor directory. */
    assert.ok(
      paths.some((entry) =>
        /icons\/hicolor\/\d+x\d+\/apps\/demo\.png$/.test(entry),
      ),
    );
  });

  it("throws on an apt url that is not http(s)", async function () {
    await assert.rejects(
      deb({ ...base, apt: { url: "ftp://example.com", key: "k.asc" } }),
      /options.apt.url/,
    );
  });

  it("ships an apt source and maintainer scripts when apt is set", async function () {
    /* A placeholder public key; deb only copies it into the package. */
    const keyPath = path.join(tmpDir, "repo.asc");
    await fs.promises.writeFile(
      keyPath,
      "-----BEGIN PGP PUBLIC KEY BLOCK-----\nx\n-----END PGP PUBLIC KEY BLOCK-----\n",
    );
    const aptOut = path.join(tmpDir, "apt-out");
    await deb({
      ...base,
      outDir: aptOut,
      apt: { url: "https://example.com/apt", key: keyPath },
    });
    const members = parseAr(
      await fs.promises.readFile(path.join(aptOut, "demo_1.2.0_amd64.deb")),
    );
    const control = members.find((member) => member.name === "control.tar.gz");
    const data = members.find((member) => member.name === "data.tar.gz");

    /* The maintainer scripts register and unregister the source. */
    const controlPaths = await listTarball(control.data);
    assert.ok(controlPaths.includes("./postinst"));
    assert.ok(controlPaths.includes("./postrm"));
    /* The repo key ships so the source can be `signed-by` it. */
    assert.ok(
      (await listTarball(data.data)).includes(
        "./usr/share/keyrings/demo-keyring.asc",
      ),
    );
    /* The postinst writes the source list, signed by the shipped key. */
    const postinst = await readFromTarball(control.data, "postinst");
    assert.match(
      postinst,
      /deb \[signed-by=\/usr\/share\/keyrings\/demo-keyring\.asc\] https:\/\/example\.com\/apt \.\//,
    );
  });
});
