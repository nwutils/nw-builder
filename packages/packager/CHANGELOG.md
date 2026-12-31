# Changelog

## [0.11.2](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.11.1...@nwutils/packager-v0.11.2) (2026-12-31)


### Chores

* **deps:** bump the npm group with 5 updates ([#1823](https://github.com/nwutils/nw-builder/issues/1823)) ([4f262f5](https://github.com/nwutils/nw-builder/commit/4f262f55e8bdc4de6ccff9733563f98b12c762e9))

## [0.11.1](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.11.0...@nwutils/packager-v0.11.1) (2026-12-24)


### Chores

* **deps:** bump the npm group with 5 updates ([#1808](https://github.com/nwutils/nw-builder/issues/1808)) ([273c69d](https://github.com/nwutils/nw-builder/commit/273c69d7289bc737b3815d3f062370c54b72117b))
* **deps:** bump the npm group with 6 updates ([#1822](https://github.com/nwutils/nw-builder/issues/1822)) ([88c9d20](https://github.com/nwutils/nw-builder/commit/88c9d206840f2fa7a70de605213b5e7477f0cfe5))
* **deps:** bump the npm group with 7 updates ([#1812](https://github.com/nwutils/nw-builder/issues/1812)) ([602f5b4](https://github.com/nwutils/nw-builder/commit/602f5b41dedc4ee097baebcb0901dc8b2e1f1f12))

## [0.11.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.10.0...@nwutils/packager-v0.11.0) (2026-12-03)


### Features

* **packager:** build MSIX packages ([#1777](https://github.com/nwutils/nw-builder/issues/1777)) ([33472c0](https://github.com/nwutils/nw-builder/commit/33472c06ec7cb07d1723f66f34e94e86823317c7))
* **packager:** sign and notarize MacOS apps ([#1778](https://github.com/nwutils/nw-builder/issues/1778)) ([f059d1d](https://github.com/nwutils/nw-builder/commit/f059d1d3a841054ab2d1ab9cb4d4061c2613ed1c))
* **packager:** sign the update manifest ([#1774](https://github.com/nwutils/nw-builder/issues/1774)) ([b6eb476](https://github.com/nwutils/nw-builder/commit/b6eb476adf9c79121f20a5dda709f0e60fb8969e))
* **packager:** upload releases with publish ([#1776](https://github.com/nwutils/nw-builder/issues/1776)) ([123af95](https://github.com/nwutils/nw-builder/commit/123af95d71ccca8888e7c6c1743f460389d18289))


### Chores

* **deps:** bump tar from 7.5.23 to 8.0.5 ([#1783](https://github.com/nwutils/nw-builder/issues/1783)) ([d6d30a0](https://github.com/nwutils/nw-builder/commit/d6d30a0f4e724492a47eb9b4322ab8af7f064359))

## [0.10.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.9.0...@nwutils/packager-v0.10.0) (2026-11-30)


### Features

* **packager:** Authenticode sign Windows builds ([#1771](https://github.com/nwutils/nw-builder/issues/1771)) ([c9f039e](https://github.com/nwutils/nw-builder/commit/c9f039e5d77ea33506bbb89e40dd7f5e04eb586f))
* **packager:** build Debian package ([#1765](https://github.com/nwutils/nw-builder/issues/1765)) ([6ecba50](https://github.com/nwutils/nw-builder/commit/6ecba50a99c615b83c76856867ca10ddfb6ad2fd))
* **packager:** build RPM package ([#1768](https://github.com/nwutils/nw-builder/issues/1768)) ([8299aeb](https://github.com/nwutils/nw-builder/commit/8299aeb865b2ac6a73d7ebf3aa8bcfbca398c553))
* **packager:** generate a dnf repository ([#1769](https://github.com/nwutils/nw-builder/issues/1769)) ([1b5d356](https://github.com/nwutils/nw-builder/commit/1b5d356709427e99e67d679f4d910aa8ba703684))
* **packager:** generate an apt repository ([#1766](https://github.com/nwutils/nw-builder/issues/1766)) ([112371f](https://github.com/nwutils/nw-builder/commit/112371fea036859942d389505f3b1eb57ea89873))
* **packager:** register a dnf repository from an rpm ([#1770](https://github.com/nwutils/nw-builder/issues/1770)) ([aa8ef78](https://github.com/nwutils/nw-builder/commit/aa8ef7832ed1199e10203e7fdcf94ff57750bb4e))
* **packager:** register an apt source from a deb ([#1767](https://github.com/nwutils/nw-builder/issues/1767)) ([ff0e961](https://github.com/nwutils/nw-builder/commit/ff0e961c1f0b14851277e08335040588ae4f5ec5))
* **packager:** sign Windows builds from env credentials ([#1772](https://github.com/nwutils/nw-builder/issues/1772)) ([b1c413b](https://github.com/nwutils/nw-builder/commit/b1c413b895460eb173b9481df984495a7f2484b8))


### Bug Fixes

* restore the original license, mark certain features experimental, update roadmap ([#1756](https://github.com/nwutils/nw-builder/issues/1756)) ([bdaa396](https://github.com/nwutils/nw-builder/commit/bdaa396143c2a378e532f9c9f41b36a18782323a))

## [0.9.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.8.0...@nwutils/packager-v0.9.0) (2026-11-10)


### Features

* register custom URL protocols (deep links) ([#1718](https://github.com/nwutils/nw-builder/issues/1718)) ([8592578](https://github.com/nwutils/nw-builder/commit/8592578fdc694c6abbd1300807c94a1d5fa0aa48))


### Bug Fixes

* **packager:** escape quotes and backticks in NSIS strings ([#1714](https://github.com/nwutils/nw-builder/issues/1714)) ([6aa7309](https://github.com/nwutils/nw-builder/commit/6aa730989491d8d845fa81b15272c0d5e722d588))
* **packager:** make the AppImage staging directory world-readable ([#1712](https://github.com/nwutils/nw-builder/issues/1712)) ([6b05733](https://github.com/nwutils/nw-builder/commit/6b05733045dc1969f5a24c3bca7a98dc24a53943))

## [0.8.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.7.0...@nwutils/packager-v0.8.0) (2026-10-16)


### Features

* support DMG installer and self updatable ([#1699](https://github.com/nwutils/nw-builder/issues/1699)) ([3ca09a2](https://github.com/nwutils/nw-builder/commit/3ca09a276d04c17139c272408b8ad9e76e2d1676))

## [0.7.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.6.0...@nwutils/packager-v0.7.0) (2026-10-16)


### Features

* **packager:** make NSIS self updateble ([#1693](https://github.com/nwutils/nw-builder/issues/1693)) ([1fcfe56](https://github.com/nwutils/nw-builder/commit/1fcfe562eb3075a102f03557ba389003a173728d))

## [0.6.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.5.0...@nwutils/packager-v0.6.0) (2026-10-16)


### Features

* **packager:** implement NSIS installer ([#1688](https://github.com/nwutils/nw-builder/issues/1688)) ([20f6292](https://github.com/nwutils/nw-builder/commit/20f6292f1c8b605d3898db44a6fb91c10d970b5e))

## [0.5.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.4.0...@nwutils/packager-v0.5.0) (2026-10-03)


### Features

* **packager:** sign AppImage ([#1677](https://github.com/nwutils/nw-builder/issues/1677)) ([f7c5c71](https://github.com/nwutils/nw-builder/commit/f7c5c71485ecdbd3bb2464920ae9a50f1de014fd))
* **packager:** update AppImage ([#1678](https://github.com/nwutils/nw-builder/issues/1678)) ([0c02ed4](https://github.com/nwutils/nw-builder/commit/0c02ed496fdca904c4ff20c6b8b0cb6b653aca02))


### Chores

* **deps:** extract devDeps into root package.json ([27250a4](https://github.com/nwutils/nw-builder/commit/27250a487f8a8f4406ca55cefdc5faeb2ade1600))

## [0.4.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.3.0...@nwutils/packager-v0.4.0) (2026-09-08)


### Features

* **packager:** add options.format to specify output type ([#1654](https://github.com/nwutils/nw-builder/issues/1654)) ([d63c41c](https://github.com/nwutils/nw-builder/commit/d63c41c9a5a3509d0b8ea6fff836d19016ff41dd))
* **packager:** support AppImage ([#1650](https://github.com/nwutils/nw-builder/issues/1650)) ([0e5c0b4](https://github.com/nwutils/nw-builder/commit/0e5c0b4b59e668e21f6a3569d987b4e6903dfadf))


### Bug Fixes

* update package.json URLs ([2038ded](https://github.com/nwutils/nw-builder/commit/2038ded45f9b400ead698e91031ae8985a35d8ea))


### Chores

* add @nwutils/packager to monorepo ([c303a27](https://github.com/nwutils/nw-builder/commit/c303a272c07d92efd251c72667c404e27a9ac45e))
* release main ([#1649](https://github.com/nwutils/nw-builder/issues/1649)) ([40cb724](https://github.com/nwutils/nw-builder/commit/40cb7249ce5f7f509e20a5c0fb0059162d62a7b5))
* release main ([#1651](https://github.com/nwutils/nw-builder/issues/1651)) ([460c86d](https://github.com/nwutils/nw-builder/commit/460c86d2958b678e8bdb914ac304cd3efbfa192f))
* release main ([#1655](https://github.com/nwutils/nw-builder/issues/1655)) ([bdbca59](https://github.com/nwutils/nw-builder/commit/bdbca59a6cc60f1a957669206d2eb1a5323cddbb))

## [0.3.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.2.1...@nwutils/packager-v0.3.0) (2026-09-08)


### Features

* **packager:** add options.format to specify output type ([#1654](https://github.com/nwutils/nw-builder/issues/1654)) ([d63c41c](https://github.com/nwutils/nw-builder/commit/d63c41c9a5a3509d0b8ea6fff836d19016ff41dd))

## [0.2.1](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.2.0...@nwutils/packager-v0.2.1) (2026-09-07)


### Bug Fixes

* update package.json URLs ([2038ded](https://github.com/nwutils/nw-builder/commit/2038ded45f9b400ead698e91031ae8985a35d8ea))

## [0.2.0](https://github.com/nwutils/nw-builder/compare/@nwutils/packager-v0.1.0...@nwutils/packager-v0.2.0) (2026-09-07)


### Features

* **packager:** support AppImage ([#1650](https://github.com/nwutils/nw-builder/issues/1650)) ([0e5c0b4](https://github.com/nwutils/nw-builder/commit/0e5c0b4b59e668e21f6a3569d987b4e6903dfadf))


### Chores

* add @nwutils/packager to monorepo ([c303a27](https://github.com/nwutils/nw-builder/commit/c303a272c07d92efd251c72667c404e27a9ac45e))
