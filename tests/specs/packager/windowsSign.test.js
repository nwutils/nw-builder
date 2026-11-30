import assert from "node:assert/strict";
import child_process from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";

import signWindows, {
  windowsSignFromEnv,
} from "../../../packages/packager/src/windowsSign.js";

/**
 * Whether a command line tool is available, so the tests that need it skip
 * where it is not.
 * @param {string} tool
 * @param {string} versionFlag
 * @returns {boolean}
 */
function hasTool(tool, versionFlag) {
  try {
    child_process.execFileSync(tool, [versionFlag], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Run `osslsigncode verify` and return its output, ignoring the non-zero exit
 * it returns for a self-signed certificate's untrusted chain.
 * @param {string} file
 * @returns {string}
 */
function verifySignature(file) {
  const result = child_process.spawnSync("osslsigncode", ["verify", file], {
    encoding: "utf8",
  });
  return `${result.stdout}${result.stderr}`;
}

const canSign =
  hasTool("osslsigncode", "--version") &&
  hasTool("openssl", "version") &&
  hasTool("makensis", "-VERSION");

describe("packager/windowsSign", function () {
  /** @type {string} */
  let tmpDir;
  /** A real PE file to sign. @type {string} */
  let exePath;
  /** A self-signed PKCS#12 certificate. @type {string} */
  let certPath;

  before(function () {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nwutils-packager-sign-"));
    exePath = path.join(tmpDir, "stub.exe");
    certPath = path.join(tmpDir, "cert.p12");
    if (canSign === false) {
      return;
    }
    /* A real PE, since osslsigncode only signs a valid Windows executable. */
    const nsi = path.join(tmpDir, "stub.nsi");
    fs.writeFileSync(nsi, `OutFile "${exePath}"\nSection\nSectionEnd\n`);
    child_process.execFileSync("makensis", ["-V1", nsi], { stdio: "ignore" });
    /* A throwaway self-signed code signing certificate. */
    const key = path.join(tmpDir, "key.pem");
    const cert = path.join(tmpDir, "cert.pem");
    child_process.execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-keyout",
        key,
        "-out",
        cert,
        "-days",
        "1",
        "-nodes",
        "-subj",
        "/CN=Test Signing",
      ],
      { stdio: "ignore" },
    );
    child_process.execFileSync(
      "openssl",
      [
        "pkcs12",
        "-export",
        "-out",
        certPath,
        "-inkey",
        key,
        "-in",
        cert,
        "-passout",
        "pass:test",
      ],
      { stdio: "ignore" },
    );
  });

  after(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("throws when the file does not exist", async function () {
    await assert.rejects(
      signWindows({
        file: path.join(tmpDir, "nope.exe"),
        certificateFile: certPath,
        password: "x",
      }),
      /does not exist/,
    );
  });

  it("throws when the certificate does not exist", async function () {
    await assert.rejects(
      signWindows({
        file: exePath,
        certificateFile: path.join(tmpDir, "nope.p12"),
        password: "x",
      }),
      /certificateFile/,
    );
  });

  it("throws without a password", async function () {
    const previous = process.env.CSC_KEY_PASSWORD;
    delete process.env.CSC_KEY_PASSWORD;
    try {
      await assert.rejects(
        signWindows({ file: exePath, certificateFile: certPath }),
        /password/,
      );
    } finally {
      if (previous !== undefined) {
        process.env.CSC_KEY_PASSWORD = previous;
      }
    }
  });

  it(
    "signs a PE so the signature verifies",
    { skip: canSign === false },
    async function () {
      await signWindows({
        file: exePath,
        certificateFile: certPath,
        password: "test",
        name: "Test App",
      });
      /* osslsigncode confirms the embedded digest matches the file. */
      const output = verifySignature(exePath);
      assert.match(output, /Message digest algorithm\s+: SHA256/);
      assert.match(output, /CN\s*=\s*Test Signing/);
    },
  );

  it(
    "reads the password from CSC_KEY_PASSWORD",
    { skip: canSign === false },
    async function () {
      /* A fresh PE, since signing twice would nest signatures. */
      const nsi = path.join(tmpDir, "stub2.nsi");
      const exe2 = path.join(tmpDir, "stub2.exe");
      fs.writeFileSync(nsi, `OutFile "${exe2}"\nSection\nSectionEnd\n`);
      child_process.execFileSync("makensis", ["-V1", nsi], { stdio: "ignore" });
      const previous = process.env.CSC_KEY_PASSWORD;
      process.env.CSC_KEY_PASSWORD = "test";
      try {
        await signWindows({ file: exe2, certificateFile: certPath });
      } finally {
        if (previous === undefined) {
          delete process.env.CSC_KEY_PASSWORD;
        } else {
          process.env.CSC_KEY_PASSWORD = previous;
        }
      }
      assert.match(verifySignature(exe2), /CN\s*=\s*Test Signing/);
    },
  );
});

describe("packager/windowsSign/windowsSignFromEnv", function () {
  /** @type {string} */
  let tmpDir;
  /** The CSC_LINK / CSC_KEY_PASSWORD to restore after each test. @type {[string | undefined, string | undefined]} */
  let previous;

  before(function () {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nwutils-packager-env-"));
  });

  beforeEach(function () {
    previous = [process.env.CSC_LINK, process.env.CSC_KEY_PASSWORD];
    delete process.env.CSC_LINK;
    delete process.env.CSC_KEY_PASSWORD;
  });

  afterEach(function () {
    for (const [name, value] of [
      ["CSC_LINK", previous[0]],
      ["CSC_KEY_PASSWORD", previous[1]],
    ]) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  after(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns undefined when CSC_LINK is not set", async function () {
    assert.equal(await windowsSignFromEnv(tmpDir), undefined);
  });

  it("reads a certificate file path and password from the environment", async function () {
    const certFile = path.join(tmpDir, "cert-path.p12");
    fs.writeFileSync(certFile, "pkcs12");
    process.env.CSC_LINK = certFile;
    process.env.CSC_KEY_PASSWORD = "secret";
    assert.deepEqual(await windowsSignFromEnv(tmpDir), {
      certificateFile: certFile,
      password: "secret",
    });
  });

  it("decodes a base64 CSC_LINK into a certificate file", async function () {
    process.env.CSC_LINK = Buffer.from("pkcs12-bytes").toString("base64");
    const result = await windowsSignFromEnv(tmpDir);
    /* The decoded certificate holds the original bytes. */
    assert.equal(
      fs.readFileSync(result.certificateFile, "utf8"),
      "pkcs12-bytes",
    );
  });
});
