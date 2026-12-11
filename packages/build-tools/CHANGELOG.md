# Changelog

## [0.4.0](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.3.1...@nwutils/build-tools-v0.4.0) (2026-12-11)


### Features

* **build-tools:** add --jobs and --max-load for ninja ([#1806](https://github.com/nwutils/nw-builder/issues/1806)) ([d38df17](https://github.com/nwutils/nw-builder/commit/d38df174da74de3abc822fe406f5b83e51dae90a))


### Bug Fixes

* **build-tools:** build the Windows targets and Node.js NW.js expects ([#1803](https://github.com/nwutils/nw-builder/issues/1803)) ([b0a304e](https://github.com/nwutils/nw-builder/commit/b0a304ea9fb15bab3cec5127177c59433451b4b6))
* **build-tools:** check out with LF line endings on Windows ([#1805](https://github.com/nwutils/nw-builder/issues/1805)) ([8ee1f32](https://github.com/nwutils/nw-builder/commit/8ee1f325e9972b26bb2b85e06227fae688e036fc))
* **build-tools:** find Visual Studio for Node's GYP on Windows ([#1800](https://github.com/nwutils/nw-builder/issues/1800)) ([66d5d2f](https://github.com/nwutils/nw-builder/commit/66d5d2f62b0460f2f4aae1e9bd3b02de7b3e021b))
* **build-tools:** give GYP the Visual Studio year, not its major version ([#1802](https://github.com/nwutils/nw-builder/issues/1802)) ([0334825](https://github.com/nwutils/nw-builder/commit/0334825f9750ec6660133d04ef7ac18570be61a7))
* **build-tools:** turn off Clang header modules on Windows and with s… ([#1804](https://github.com/nwutils/nw-builder/issues/1804)) ([f71591d](https://github.com/nwutils/nw-builder/commit/f71591db678663e55f931cba7fdb4510aac2be89))

## [0.3.1](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.3.0...@nwutils/build-tools-v0.3.1) (2026-12-06)


### Chores

* **build-tools:** restore the UiaProvider kill-switch on Windows ([#1796](https://github.com/nwutils/nw-builder/issues/1796)) ([fcd0f49](https://github.com/nwutils/nw-builder/commit/fcd0f498e031a642bebbb60b44b9705be36437f2))
* **build-tools:** show hidden windows on the first show() on Windows ([#1798](https://github.com/nwutils/nw-builder/issues/1798)) ([d91142c](https://github.com/nwutils/nw-builder/commit/d91142c2aa3f1d48560183d8ba1e2ee8cb5d43c5))

## [0.3.0](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.2.0...@nwutils/build-tools-v0.3.0) (2026-12-04)


### Features

* **build-tools:** add macOS build and run platforms in parallel ([#1793](https://github.com/nwutils/nw-builder/issues/1793)) ([900c1aa](https://github.com/nwutils/nw-builder/commit/900c1aa17f4bd9b6ec4f47df29cd8eca536773ea))

## [0.2.0](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.1.5...@nwutils/build-tools-v0.2.0) (2026-12-04)


### Features

* **build-tools:** build NW.js for Windows x64 ([#1792](https://github.com/nwutils/nw-builder/issues/1792)) ([125a41a](https://github.com/nwutils/nw-builder/commit/125a41a131f44244629bce806e3c313b66873b7e))


### Chores

* **build-tools:** set the 8333 patches' author ([#1790](https://github.com/nwutils/nw-builder/issues/1790)) ([99d447d](https://github.com/nwutils/nw-builder/commit/99d447d3c10c918fc86a228abbf077a7b580bf3e))

## [0.1.5](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.1.4...@nwutils/build-tools-v0.1.5) (2026-12-03)


### Chores

* **build-tools:** fix 8333 nw.js patch build ([#1788](https://github.com/nwutils/nw-builder/issues/1788)) ([d9783d8](https://github.com/nwutils/nw-builder/commit/d9783d884f452ae0d8a81d117432728c72b8e9dd)), closes [#1786](https://github.com/nwutils/nw-builder/issues/1786)

## [0.1.4](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.1.3...@nwutils/build-tools-v0.1.4) (2026-12-03)


### Chores

* **build-tools:** fix 8333 Chromium patch build ([#1786](https://github.com/nwutils/nw-builder/issues/1786)) ([6571a11](https://github.com/nwutils/nw-builder/commit/6571a11fecf573ecbf341fd8d4054779f9277993)), closes [#1785](https://github.com/nwutils/nw-builder/issues/1785)

## [0.1.3](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.1.2...@nwutils/build-tools-v0.1.3) (2026-12-03)


### Chores

* **build-tools:** fix Node modules in the DOM with NWESM ([#1785](https://github.com/nwutils/nw-builder/issues/1785)) ([392b690](https://github.com/nwutils/nw-builder/commit/392b690318209cc25f2cc1da783741bf7b681638))

## [0.1.2](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.1.1...@nwutils/build-tools-v0.1.2) (2026-11-30)


### Bug Fixes

* restore the original license, mark certain features experimental, update roadmap ([#1756](https://github.com/nwutils/nw-builder/issues/1756)) ([bdaa396](https://github.com/nwutils/nw-builder/commit/bdaa396143c2a378e532f9c9f41b36a18782323a))


### Chores

* **build-tools:** draw window icons in Chromium's Wayland SetIcon ([#1752](https://github.com/nwutils/nw-builder/issues/1752)) ([3d9092a](https://github.com/nwutils/nw-builder/commit/3d9092ade523ab6a18e573bbe4bd8e27e89fb1cd))
* **deps:** bump the npm group across 1 directory with 5 updates ([#1760](https://github.com/nwutils/nw-builder/issues/1760)) ([3c31c1e](https://github.com/nwutils/nw-builder/commit/3c31c1e5bccc49da5f78e7488cb33a389e73dbd1))

## [0.1.1](https://github.com/nwutils/nw-builder/compare/@nwutils/build-tools-v0.1.0...@nwutils/build-tools-v0.1.1) (2026-11-24)


### Chores

* **build-tools:** build NW.js when a build-tools release is created ([#1750](https://github.com/nwutils/nw-builder/issues/1750)) ([a8f3626](https://github.com/nwutils/nw-builder/commit/a8f362668c011f206ad03a64495010e1421f6a5b))
* **build-tools:** explain the build fixes ([#1745](https://github.com/nwutils/nw-builder/issues/1745)) ([3aa2d5c](https://github.com/nwutils/nw-builder/commit/3aa2d5c36684a8d5d739aac687f7a455097f80d4))
* **build-tools:** nwjs/nw.js[#8336](https://github.com/nwutils/nw-builder/issues/8336) scary save file picker title ([#1749](https://github.com/nwutils/nw-builder/issues/1749)) ([4e54fe1](https://github.com/nwutils/nw-builder/commit/4e54fe121c1c22ea99aa977a20d6c95dcda240ec))
* **build-tools:** nwjs/nw.js[#8358](https://github.com/nwutils/nw-builder/issues/8358) global hotkeys stop after kiosk mode on MacOS ([#1748](https://github.com/nwutils/nw-builder/issues/1748)) ([20270c0](https://github.com/nwutils/nw-builder/commit/20270c0731bcfdede866bbfdb7d7e1dc826aca1a))
* **build-tools:** nwjs/nw.js[#8384](https://github.com/nwutils/nw-builder/issues/8384) credits are missing ([#1746](https://github.com/nwutils/nw-builder/issues/1746)) ([c7ebb92](https://github.com/nwutils/nw-builder/commit/c7ebb9218c4b77a384ac95cdb54dd8980fad5b38))
* **build-tools:** nwjs/nw.js[#8392](https://github.com/nwutils/nw-builder/issues/8392) headless crash without --user-data-dir ([#1743](https://github.com/nwutils/nw-builder/issues/1743)) ([a131576](https://github.com/nwutils/nw-builder/commit/a131576b4ba32b33bc18be32eacb5f70bf396cdd))
* **build-tools:** nwjs/nw.js[#8393](https://github.com/nwutils/nw-builder/issues/8393) set base_dir for nwdirectory instead ([#1751](https://github.com/nwutils/nw-builder/issues/1751)) ([7234ff4](https://github.com/nwutils/nw-builder/commit/7234ff45751ca1fd2304b4c45dc0125798992fcf))

## 0.1.0 (2026-11-22)


### Features

* **build-tools:** compile NW.js from source on Linux x64 ([#1726](https://github.com/nwutils/nw-builder/issues/1726)) ([89b7a94](https://github.com/nwutils/nw-builder/commit/89b7a947d6ffc1059550cb1ca33b844a441f079f))


### Bug Fixes

* **build-tools:** link node_js2c with Chromium's libc++ ([#1735](https://github.com/nwutils/nw-builder/issues/1735)) ([405b95e](https://github.com/nwutils/nw-builder/commit/405b95ece0bf80b3ef722fdc3024c36869eabace))
* **build-tools:** nwjs/nw.js[#8393](https://github.com/nwutils/nw-builder/issues/8393) crash when picking a folder with nwdirectory ([#1727](https://github.com/nwutils/nw-builder/issues/1727)) ([ae026a1](https://github.com/nwutils/nw-builder/commit/ae026a18ac0a812bce75bd8ac3eb3e660c53a907))
* **build-tools:** patch NW's missing commit id dependency ([#1729](https://github.com/nwutils/nw-builder/issues/1729)) ([303e1b0](https://github.com/nwutils/nw-builder/commit/303e1b0bec2d0ead55d29b75c232d991cfc82793))
* **build-tools:** point NW's Node.js build at the bullseye sysroot ([#1730](https://github.com/nwutils/nw-builder/issues/1730)) ([bb06dcd](https://github.com/nwutils/nw-builder/commit/bb06dcd1cda9f24f9d0b5a5aed855337febc14cb))
* **build-tools:** stop the whole build at the deadline ([#1728](https://github.com/nwutils/nw-builder/issues/1728)) ([ffea232](https://github.com/nwutils/nw-builder/commit/ffea2325903c0682d73b0492f6f80cd777f3d64a))


### Chores

* **build-tools:** credit and simplify the NW.js patches ([#1731](https://github.com/nwutils/nw-builder/issues/1731)) ([a05b558](https://github.com/nwutils/nw-builder/commit/a05b55823339505c5b6d2564af3c44840904e4ff))
* **build-tools:** drop code comments from the patches ([#1739](https://github.com/nwutils/nw-builder/issues/1739)) ([d715dba](https://github.com/nwutils/nw-builder/commit/d715dba4da435488fdb303d4b44e8b4ab4f19a12))
* **build-tools:** shorten the patch messages and comments ([#1738](https://github.com/nwutils/nw-builder/issues/1738)) ([b8afacb](https://github.com/nwutils/nw-builder/commit/b8afacb2297d6c33da8e30e7f16b36a58344671d))
* **docs:** contributor guide, JSDoc lint and docs skills ([#1734](https://github.com/nwutils/nw-builder/issues/1734)) ([eb4b220](https://github.com/nwutils/nw-builder/commit/eb4b220fa3ee17bdb8ff1ddf102ee03d2ca4762d))
* **test:** nwjs/nw.js[#8397](https://github.com/nwutils/nw-builder/issues/8397) window icon larger than 128px on Wayland ([#1737](https://github.com/nwutils/nw-builder/issues/1737)) ([ec2eb7d](https://github.com/nwutils/nw-builder/commit/ec2eb7ddbeb5d5480fc28a874616735abfb35be8))
