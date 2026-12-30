# Developing the framework

## How it works

- **FGD → types**: `scripts/generate-entities.ts` parses `csgo.fgd` (and everything it includes) from your CS2 install and generates one interface per entity class - inputs become methods, outputs become a typed union. These are compile-time only; at runtime a tiny `Proxy` turns unknown method calls into the native `FireInput`, so the shipped bundle stays small.
- **vmap → types**: `.vmap` files are Valve binary DMX (`dmx encoding binary 9 format vmap`). The framework decodes them directly (50MB maps parse in ~200ms), extracts every entity's `targetname`/`classname` and resolves `point_template` `Template01..64` references, then writes `scripts/vscripts/maps.generated.d.ts`, which plugs into the framework's types via declaration merging.
- **Bundling**: plain rollup with `@rollup/plugin-typescript`, `cs_script/point_script` marked external - the same proven setup used by hand-rolled cs_script projects.

## Working on it

```sh
bun install
bun run generate:entities   # re-parse the CS2 FGDs (run after game updates)
bun run build               # tsc -> dist
bun test                    # unit tests (FGD parser, runtime wrapper)
bun scripts/debug-vmap.ts <file.vmap>   # inspect a vmap's DMX structure
```

## Releasing

CI (`.github/workflows/ci.yml`) lints, tests and builds every push and pull request. On pushes to `main` it additionally publishes to npm - but only when `version` in `package.json` is not already on the registry. So releasing is just: bump the version, merge to `main`.

Publishing uses npm [trusted publishing](https://docs.npmjs.com/trusted-publishers), so there is no npm token to store or renew. npm only accepts publishes from the workflow file it was told about, so renaming `ci.yml` means setting it up again:

```sh
npx npm@11.15.0 trust github cs_script-extended --repo Peterclark1996/cs_script-extended --file ci.yml --allow-publish
```
