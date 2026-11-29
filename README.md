# nw-builder

Develop, build, package and update NW.js applications for Linux, MacOS and Windows.

| Package                                          | Description                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| [nw-builder](packages/nw-builder)                | Build NW.js desktop applications for MacOS, Windows and Linux.        |
| [@nwutils/builder](packages/builder)             | Build NW.js applications for Linux, MacOS and Windows.                |
| [@nwutils/cli](packages/cli)                     | Command line interface for building NW.js applications.               |
| [@nwutils/doctor](packages/doctor)               | Configure NW.js environments for Linux, MacOS and Windows.            |
| [@nwutils/getter](packages/getter)               | Get NW.js and related binaries for Linux, MacOS and Windows.          |
| [@nwutils/runner](packages/runner)               | Run NW.js and related binaries for Linux, MacOS and Windows.          |
| [@nwutils/packager](packages/packager)           | Package NW.js and related binaries for Linux, MacOS and Windows.      |
| [@nwutils/build-tools](packages/build-tools)     | Compile NW.js from source with fixes for NW.js issues, and test them. |
| [@nwutils/upstream-diff](packages/upstream-diff) | Understand how NW.js changes upstream behaviour.                      |

Packages and options marked **experimental** are new and may change or be removed in a minor release: [@nwutils/packager](packages/packager), [@nwutils/doctor](packages/doctor), [@nwutils/cli](packages/cli), nw-builder's package mode, `app.protocols` and `app.requestedExecutionLevel`.

## Development

```sh
npm install
npm run lint
npm run type
npm test
```

Each command fans out across every package in `./packages`. To work against a single package, use npm's `--workspace` flag, e.g. `npm test --workspace=@nwutils/getter`.

`npm run lint` also checks that JSDoc matches the code. With Claude Code, run `/sync-docs` before opening a pull request to update JSDoc descriptions and READMEs for your changes ([skills](.claude/skills)).
