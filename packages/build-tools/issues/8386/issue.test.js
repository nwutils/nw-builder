import { describe, it } from "node:test";

/*
 * Windows only, and it needs a UI Automation client in another process, so
 * this can't run in the Linux CI. To check by hand on Windows: start app/
 * over another window. From another process, call
 * IUIAutomation::ElementFromPoint at a transparent point of the overlay (below
 * the white box), for example in PowerShell:
 *
 *   Add-Type -AssemblyName UIAutomationClient
 *   [Windows.Automation.AutomationElement]::FromPoint(
 *     [Windows.Point]::new(<x>, <y>)).Current.Name
 *
 * Without the patch it names the overlay; with it, it names the window
 * beneath, as WindowFromPoint does. Remove --disable-features=UiaProvider from
 * app/package.json and the overlay is returned again.
 */
describe("nwjs/nw.js#8386: transparent overlays catch UIA ElementFromPoint", () => {
  it(
    "lets --disable-features=UiaProvider turn off the native UIA provider",
    { skip: "Windows only, needs an external UI Automation client" },
    () => {},
  );
});
