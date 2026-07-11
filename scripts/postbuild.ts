/** Post-build sanity checks for the published package layout. */
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(here, "..", "dist")

const fail = (message: string): never => {
    console.error(`postbuild: ${message}`)
    process.exit(1)
}

const cli = fs.readFileSync(path.join(dist, "cli", "index.js"), "utf8")
if (!cli.startsWith("#!/usr/bin/env node")) fail("dist/cli/index.js lost its shebang")

// tsc drops triple-slash references when emitting declarations, so re-inject the
// point_script.d.ts reference that makes the ambient "cs_script/point_script" module
// visible to consumers of this package.
const indexDtsPath = path.join(dist, "runtime", "index.d.ts")
const reference = '/// <reference path="../../types/point_script.d.ts" />'
const indexDts = fs.readFileSync(indexDtsPath, "utf8")
if (!indexDts.includes(reference)) fs.writeFileSync(indexDtsPath, `${reference}\n${indexDts}`, "utf8")

if (!fs.existsSync(path.join(here, "..", "types", "point_script.d.ts"))) fail("types/point_script.d.ts is missing")

console.log("postbuild: ok")
