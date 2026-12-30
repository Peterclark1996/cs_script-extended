# Commands

| Command | What it does |
| --- | --- |
| `bunx cs_script-extended` | Set up the current addon folder (`init` also works) |
| `bun run dev` | Watch maps + scripts, regenerate types and rebuild on change |
| `bun run build` | One-shot type generation + bundle |
| `bun run typegen` | Regenerate map types only |

These are `package.json` scripts added by setup, and you can change them freely. The CLI itself only does setup and `typegen`; bundling is plain rollup, so `build` runs `typegen` and then `rollup -c`.

`dev` runs `cs_script-extended typegen --watch` and `rollup -c --watch` side by side using `bun run --parallel`, which needs bun 1.3.9 or newer.

Options for `cs_script-extended typegen`: `--watch` (regenerate whenever a map is saved), `--maps <dir>` (default `./maps`), `--out <file>` (default `./scripts/vscripts/maps.generated.d.ts`).

If your project still calls `cs_script-extended dev` or `cs_script-extended build`, which no longer exist, run `bunx cs_script-extended` again to replace those scripts.
