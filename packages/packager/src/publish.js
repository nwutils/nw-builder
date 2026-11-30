import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import util from "./util.js";

/**
 * @typedef  {object} PublishFileOptions
 * @property {string[]} files    Paths to the files to upload, eg. the packaged artifact and the `latest*.yml` update info files `@nwutils/packager` wrote next to it.
 * @property {import("./appImage.js").PublishOptions} publish  Where to publish, the same `publish` object used when packaging.
 * @property {string}  [version] Release version, eg. `"1.2.0"`. Required for the `"github"` provider: the release is tagged `v<version>`.
 * @property {string}  [token]   GitHub token, for the `"github"` provider. Defaults to the `GH_TOKEN` or `GITHUB_TOKEN` environment variable.
 * @property {string}  [githubApiUrl = "https://api.github.com"] Base URL of the GitHub API, for the `"github"` provider.
 */

/**
 * Upload packaged artifacts and their update info files to where releases are
 * published, so [`@nwutils/updater`](https://www.npmjs.com/package/@nwutils/updater)
 * can find them. This is a separate step from packaging: package first, then
 * publish the resulting files.
 * @async
 * @function
 * @param  {PublishFileOptions}  options
 * @returns {Promise<void>}
 * @experimental
 */
async function publish({
  files,
  publish: config,
  version,
  token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN,
  githubApiUrl = "https://api.github.com",
}) {
  if (Array.isArray(files) === false || files.length === 0) {
    throw new Error(
      `Expected "options.files" to be a non-empty array of file paths. Received: ${JSON.stringify(files)}`,
    );
  }
  for (const file of files) {
    if ((await util.fileExists(file)) === false) {
      throw new Error(`"options.files" entry does not exist: ${file}`);
    }
  }

  util.validatePublish(config);

  if (config.provider === "github") {
    await publishGitHub({ files, config, version, token, githubApiUrl });
  } else {
    await publishGeneric({ files, config });
  }
}

/**
 * Upload each file to a GitHub release tagged `v<version>`, creating the
 * release when it does not exist and replacing an asset of the same name.
 * @param {object} options
 * @param {string[]} options.files
 * @param {import("./appImage.js").GitHubPublishOptions} options.config
 * @param {string | undefined} options.version
 * @param {string | undefined} options.token
 * @param {string} options.githubApiUrl
 * @returns {Promise<void>}
 */
async function publishGitHub({ files, config, version, token, githubApiUrl }) {
  if (typeof version !== "string" || version === "") {
    throw new Error(
      `Expected "options.version" to be a non-empty string for the "github" provider. Received: ${JSON.stringify(version)}`,
    );
  }
  if (typeof token !== "string" || token === "") {
    throw new Error(
      'Expected a GitHub token in "options.token" or the GH_TOKEN or GITHUB_TOKEN environment variable.',
    );
  }

  const base = `${trimTrailingSlashes(githubApiUrl)}/repos/${config.owner}/${config.repo}`;
  /** Headers every GitHub API request carries. @type {Record<string, string>} */
  const headers = {
    authorization: `Bearer ${token}`,
    accept: "application/vnd.github+json",
    "user-agent": "nwutils-packager",
  };

  const tag = `v${version}`;
  /** The release to upload to, looked up by tag or created. @type {{ id: number, upload_url: string }} */
  let release;
  const existing = await fetch(`${base}/releases/tags/${tag}`, { headers });
  if (existing.ok) {
    release = await existing.json();
  } else if (existing.status === 404) {
    const created = await fetch(`${base}/releases`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ tag_name: tag, name: tag }),
    });
    if (created.ok === false) {
      throw new Error(
        `Could not create a GitHub release for ${tag}: ${created.status} ${await created.text()}`,
      );
    }
    release = await created.json();
  } else {
    throw new Error(
      `Could not look up the GitHub release for ${tag}: ${existing.status} ${await existing.text()}`,
    );
  }

  /* The upload endpoint is a separate host, given as an RFC 6570 template. */
  const uploadBase = release.upload_url.replace(/\{\?[^}]*\}$/, "");
  /** Assets already on the release, so a re-upload replaces the old one. @type {{ id: number, name: string }[]} */
  const assets = await (
    await fetch(`${base}/releases/${release.id}/assets`, { headers })
  ).json();

  for (const file of files) {
    const name = path.basename(file);
    /* Replace an asset of the same name, since GitHub rejects a duplicate. */
    const clash = assets.find((asset) => asset.name === name);
    if (clash !== undefined) {
      await fetch(`${base}/releases/assets/${clash.id}`, {
        method: "DELETE",
        headers,
      });
    }
    const body = await fs.promises.readFile(file);
    const uploaded = await fetch(
      `${uploadBase}?name=${encodeURIComponent(name)}`,
      {
        method: "POST",
        headers: { ...headers, "content-type": "application/octet-stream" },
        body,
      },
    );
    if (uploaded.ok === false) {
      throw new Error(
        `Could not upload ${name} to the GitHub release: ${uploaded.status} ${await uploaded.text()}`,
      );
    }
  }
}

/**
 * Upload each file to a generic server with an HTTP `PUT` to `<url>/<name>`.
 * The server must accept `PUT`, eg. a WebDAV or object store endpoint.
 * @param {object} options
 * @param {string[]} options.files
 * @param {import("./appImage.js").GenericPublishOptions} options.config
 * @returns {Promise<void>}
 */
async function publishGeneric({ files, config }) {
  const base = trimTrailingSlashes(config.url);
  for (const file of files) {
    const name = path.basename(file);
    const body = await fs.promises.readFile(file);
    const response = await fetch(`${base}/${encodeURIComponent(name)}`, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body,
    });
    if (response.ok === false) {
      throw new Error(
        `Could not PUT ${name} to ${base}: ${response.status} ${await response.text()}`,
      );
    }
  }
}

/**
 * Remove trailing slashes from a URL with a linear scan, so joining a path
 * onto it never doubles the slash. A scan rather than a regular expression,
 * which can backtrack on a long run of slashes.
 * @param {string} url
 * @returns {string}
 */
function trimTrailingSlashes(url) {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") {
    end--;
  }
  return url.slice(0, end);
}

export default publish;
