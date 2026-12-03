import { deepEqual } from "node:assert";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { launch } from "../../src/testing.js";

/*
 * With --enable-features=NWESM,NWChainImportNode, a page could only reach
 * Node modules through import() of built-ins: static imports of Node modules
 * failed, import() of npm packages failed, and NWESM broke require() of the
 * app's packages. The app imports built-ins and packages every way and
 * reports what each import got.
 */
const expected = {
  "static path": "b.txt",
  "static node:fs": "function",
  "static esm-pkg": "esm-pkg",
  "static cjs-pkg": "cjs-pkg",
  "static from a nested module": "nested",
  "missing package fails": "true",
  "import map still wins": "import map",
  "dynamic path": "b.txt",
  "dynamic esm-pkg": "esm-pkg",
  "dynamic cjs-pkg": "cjs-pkg",
  "require cjs-pkg": "cjs-pkg",
};

describe("nwjs/nw.js#8333: Node modules in the DOM with NWESM", () => {
  /** @type {import("selenium-webdriver").WebDriver | undefined} */
  let driver = undefined;

  before(async () => {
    driver = await launch(path.join(import.meta.dirname, "app"));
  });

  it("imports and requires Node modules", { timeout: 60000 }, async () => {
    const webDriver = /** @type {import("selenium-webdriver").WebDriver} */ (
      driver
    );
    const count = Object.keys(expected).length;
    /* Wait for every case, or 10 seconds for those that never report. */
    await webDriver
      .wait(
        () =>
          webDriver.executeScript(
            `return Object.keys(window.results).length === ${count}`,
          ),
        10000,
      )
      .catch(() => {});
    const { results, errors } =
      /** @type {{ results: Record<string, string>, errors: string[] }} */ (
        await webDriver.executeScript(
          "return { results: window.results, errors: window.errors }",
        )
      );
    deepEqual(results, expected, `Uncaught errors: ${JSON.stringify(errors)}`);
  });

  after(async () => {
    await driver?.quit();
  });
});
