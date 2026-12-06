import { describe, it } from "node:test";

/*
 * Windows only: the bug needs NW.js started with a hidden show state in its
 * STARTUPINFO, and the check reads the window's WS_VISIBLE style, so this
 * can't run in the Linux CI. To check by hand on Windows, start app/ hidden:
 *
 *   Start-Process nw.exe -ArgumentList <path to app> -WindowStyle Hidden
 *
 * app/ calls show() once, two seconds after load. Without the patch the
 * window never appears; with it, "Shown once" appears.
 */
describe("nwjs/nw.js#8385: first show() leaves a hidden window invisible", () => {
  it(
    "shows a window created hidden on the first show()",
    { skip: "Windows only, needs NW.js started with a hidden show state" },
    () => {},
  );
});
