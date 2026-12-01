import assert from "node:assert/strict";
import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after, before, describe, it } from "node:test";

import msix, {
  buildAppxManifest,
} from "../../../packages/packager/src/msix.js";

const fixturesDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "fixtures",
  "packager",
);
const appFixtureDir = path.join(fixturesDir, "app");

/**
 * Locate the Windows SDK's `makeappx`, on the `PATH` or in the SDK, so the
 * pack test runs on a Windows runner and skips elsewhere.
 * @returns {string | undefined}
 */
function findMakeappx() {
  try {
    child_process.execFileSync("makeappx", ["/?"], { stdio: "ignore" });
    return "makeappx";
  } catch (error) {
    /* A non-ENOENT error means makeappx ran (usage/non-zero exit), so it exists. */
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT") {
      return "makeappx";
    }
  }
  if (process.platform !== "win32") {
    return undefined;
  }
  const bases = [
    process.env["ProgramFiles(x86)"],
    process.env.ProgramFiles,
  ].filter((base) => typeof base === "string");
  for (const base of bases) {
    const binDir = path.join(base, "Windows Kits", "10", "bin");
    if (fs.existsSync(binDir) === false) {
      continue;
    }
    for (const version of fs.readdirSync(binDir).sort().reverse()) {
      for (const arch of ["x64", "arm64", "x86"]) {
        const candidate = path.join(binDir, version, arch, "makeappx.exe");
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return undefined;
}

const makeappx = findMakeappx();

describe("packager/msix/buildAppxManifest", function () {
  it("writes the identity, full-trust app and logos", function () {
    const manifest = buildAppxManifest({
      identityName: "com.example.Demo",
      publisher: "CN=Example Corp",
      version: "1.2.0.0",
      arch: "x64",
      displayName: "Demo",
      publisherDisplayName: "Example Corp",
      description: "A demo",
      executable: "Demo.exe",
      appId: "comexampleDemo",
    });
    assert.match(
      manifest,
      /<Identity Name="com\.example\.Demo" Publisher="CN=Example Corp" Version="1\.2\.0\.0" ProcessorArchitecture="x64" \/>/,
    );
    /* A NW.js app is a full-trust desktop app. */
    assert.match(manifest, /EntryPoint="Windows\.FullTrustApplication"/);
    assert.match(manifest, /Executable="Demo\.exe"/);
    assert.match(manifest, /<rescap:Capability Name="runFullTrust" \/>/);
    assert.match(
      manifest,
      /Square150x150Logo="Assets\\Square150x150Logo\.png"/,
    );
  });

  it("escapes XML special characters", function () {
    const manifest = buildAppxManifest({
      identityName: "Demo",
      publisher: "CN=A & B",
      version: "1.0.0.0",
      arch: "x64",
      displayName: "A <b>",
      publisherDisplayName: "A & B",
      description: "x",
      executable: "Demo.exe",
      appId: "Demo",
    });
    assert.match(manifest, /Publisher="CN=A &amp; B"/);
    assert.match(manifest, /<DisplayName>A &lt;b&gt;<\/DisplayName>/);
  });
});

describe("packager/msix", function () {
  /** @type {string} */
  let tmpDir;
  /** Options a real pack needs, reused across tests. @type {object} */
  let base;

  before(async function () {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "nwutils-msix-"));
    const appDir = path.join(tmpDir, "app");
    await fs.promises.cp(appFixtureDir, appDir, { recursive: true });
    /* The fixture ships Demo.exe as an "MZ" stub; makeappx packs it regardless. */
    await fs.promises.writeFile(path.join(appDir, "Demo.exe"), "MZ");
    base = {
      appDir,
      appName: "Demo",
      version: "1.2.0",
      publisher: "CN=Example Corp",
      logo: path.join(appDir, "icon.png"),
      arch: "x64",
      outDir: path.join(tmpDir, "out"),
      makeappxPath: makeappx,
    };
  });

  after(async function () {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws when the executable is missing", async function () {
    await assert.rejects(
      msix({ ...base, appName: "NotDemo" }),
      /Expected the NW.js executable to exist/,
    );
  });

  it("throws without a publisher", async function () {
    await assert.rejects(
      msix({ ...base, publisher: undefined }),
      /options.publisher/,
    );
  });

  it("throws without a logo", async function () {
    await assert.rejects(msix({ ...base, logo: undefined }), /options.logo/);
  });

  it("throws on an unsupported arch", async function () {
    await assert.rejects(msix({ ...base, arch: "mips" }), /options.arch/);
  });

  it(
    "packs an .msix with makeappx",
    { skip: makeappx === undefined },
    async function () {
      const out = await msix(base);
      assert.equal(out, path.join(base.outDir, "Demo-x64.msix"));
      /* makeappx wrote a zip (MSIX is OPC/zip; the signature "PK" starts it). */
      const header = await fs.promises.readFile(out);
      assert.equal(header.subarray(0, 2).toString(), "PK");
    },
  );
});
