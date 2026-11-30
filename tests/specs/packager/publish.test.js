import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";

import publish from "../../../packages/packager/src/publish.js";

/**
 * Start an HTTP server on a random port and resolve with it.
 * @param {http.RequestListener} handler
 * @returns {Promise<http.Server>}
 */
function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => server.listen(0, () => resolve(server)));
}

/** The port a listening server is on. @param {http.Server} server @returns {number} */
function portOf(server) {
  const address = server.address();
  return typeof address === "object" && address !== null ? address.port : 0;
}

/**
 * Read a request's body.
 * @param {http.IncomingMessage} req
 * @returns {Promise<Buffer>}
 */
function readBody(req) {
  return new Promise((resolve) => {
    /** @type {Buffer[]} */
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

describe("packager/publish", function () {
  /** @type {string} */
  let tmpDir;
  /** @type {string[]} */
  let files;

  before(function () {
    tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "nwutils-packager-publish-"),
    );
    const artifact = path.join(tmpDir, "Demo-x86_64.AppImage");
    const manifest = path.join(tmpDir, "latest-linux.yml");
    fs.writeFileSync(artifact, "artifact-bytes");
    fs.writeFileSync(manifest, "version: 1.2.0\n");
    files = [artifact, manifest];
  });

  after(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("throws without any files", async function () {
    await assert.rejects(
      publish({ files: [], publish: { provider: "generic", url: "http://x" } }),
      /non-empty array/,
    );
  });

  it("throws when a file does not exist", async function () {
    await assert.rejects(
      publish({
        files: [path.join(tmpDir, "nope")],
        publish: { provider: "generic", url: "http://x" },
      }),
      /does not exist/,
    );
  });

  it("PUTs each file to a generic server", async function () {
    /** @type {{ method: string | undefined, url: string | undefined, size: number }[]} */
    const requests = [];
    const server = await listen(async (req, res) => {
      const body = await readBody(req);
      requests.push({ method: req.method, url: req.url, size: body.length });
      res.statusCode = 201;
      res.end("ok");
    });
    try {
      await publish({
        files,
        publish: {
          provider: "generic",
          url: `http://127.0.0.1:${portOf(server)}/releases/`,
        },
      });
    } finally {
      server.close();
    }
    /* Each file is PUT to the base URL under its own name. */
    assert.deepEqual(
      requests.map((request) => `${request.method} ${request.url}`),
      ["PUT /releases/Demo-x86_64.AppImage", "PUT /releases/latest-linux.yml"],
    );
  });

  it("throws when the generic server rejects an upload", async function () {
    const server = await listen((req, res) => {
      res.statusCode = 500;
      res.end("no");
    });
    try {
      await assert.rejects(
        publish({
          files,
          publish: {
            provider: "generic",
            url: `http://127.0.0.1:${portOf(server)}`,
          },
        }),
        /Could not PUT/,
      );
    } finally {
      server.close();
    }
  });

  describe("github provider", function () {
    /** @type {http.Server} */
    let api;
    /** Requests the mock API saw. @type {{ method: string | undefined, url: string | undefined }[]} */
    let seen;
    /** Assets the release already has, returned by the mock. @type {{ id: number, name: string }[]} */
    let existingAssets;

    beforeEach(async function () {
      seen = [];
      existingAssets = [];
      api = await listen(async (req, res) => {
        await readBody(req);
        seen.push({ method: req.method, url: req.url });
        const url = req.url ?? "";
        if (url.endsWith("/releases/tags/v1.2.0")) {
          /* No release yet, so publish creates one. */
          res.statusCode = 404;
          res.end("{}");
        } else if (url.endsWith("/releases") && req.method === "POST") {
          res.statusCode = 201;
          res.end(
            JSON.stringify({
              id: 42,
              upload_url: `http://127.0.0.1:${portOf(api)}/uploads/42/assets{?name,label}`,
            }),
          );
        } else if (
          url.includes("/releases/42/assets") &&
          req.method === "GET"
        ) {
          res.statusCode = 200;
          res.end(JSON.stringify(existingAssets));
        } else {
          res.statusCode = url.includes("/uploads/") ? 201 : 200;
          res.end("{}");
        }
      });
    });

    afterEach(function () {
      api.close();
    });

    it("creates a release and uploads each asset", async function () {
      await publish({
        files,
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
        version: "1.2.0",
        token: "secret",
        githubApiUrl: `http://127.0.0.1:${portOf(api)}`,
      });
      /* It looked up the tag, created the release, then uploaded both files. */
      assert.ok(
        seen.some((r) => r.method === "POST" && r.url?.endsWith("/releases")),
      );
      const uploads = seen.filter((r) => r.url?.includes("/uploads/42/assets"));
      assert.deepEqual(
        uploads.map((r) => r.url),
        [
          "/uploads/42/assets?name=Demo-x86_64.AppImage",
          "/uploads/42/assets?name=latest-linux.yml",
        ],
      );
    });

    it("replaces an asset of the same name", async function () {
      existingAssets = [{ id: 7, name: "latest-linux.yml" }];
      await publish({
        files,
        publish: { provider: "github", owner: "nwutils", repo: "demo" },
        version: "1.2.0",
        token: "secret",
        githubApiUrl: `http://127.0.0.1:${portOf(api)}`,
      });
      /* The clashing asset is deleted before the new one is uploaded. */
      assert.ok(
        seen.some(
          (r) => r.method === "DELETE" && r.url?.endsWith("/releases/assets/7"),
        ),
      );
    });

    it("throws without a version", async function () {
      await assert.rejects(
        publish({
          files,
          publish: { provider: "github", owner: "nwutils", repo: "demo" },
          token: "secret",
          githubApiUrl: `http://127.0.0.1:${portOf(api)}`,
        }),
        /options.version/,
      );
    });

    it("throws without a token", async function () {
      const previous = [process.env.GH_TOKEN, process.env.GITHUB_TOKEN];
      delete process.env.GH_TOKEN;
      delete process.env.GITHUB_TOKEN;
      try {
        await assert.rejects(
          publish({
            files,
            publish: { provider: "github", owner: "nwutils", repo: "demo" },
            version: "1.2.0",
            githubApiUrl: `http://127.0.0.1:${portOf(api)}`,
          }),
          /GitHub token/,
        );
      } finally {
        if (previous[0] !== undefined) process.env.GH_TOKEN = previous[0];
        if (previous[1] !== undefined) process.env.GITHUB_TOKEN = previous[1];
      }
    });
  });
});
