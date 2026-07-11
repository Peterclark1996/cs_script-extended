import * as fs from "node:fs"
import * as path from "node:path"
import { emitMapTypes } from "../typegen/emit-map-types.js"
import { analyzeMapsFolder } from "../vmap/analyze.js"

export interface TypegenOptions {
    projectDir: string
    mapsDir?: string
    outFile?: string
}

export const resolveTypegenPaths = (options: TypegenOptions) => ({
    mapsDir: options.mapsDir ?? path.join(options.projectDir, "maps"),
    outFile: options.outFile ?? path.join(options.projectDir, "scripts", "vscripts", "maps.generated.d.ts")
})

/** Analyze the maps folder and write the generated declaration file. Returns true if the file changed. */
export const runTypegen = (options: TypegenOptions): boolean => {
    const { mapsDir, outFile } = resolveTypegenPaths(options)

    const analysis = analyzeMapsFolder(mapsDir)
    const content = emitMapTypes(analysis)

    const existing = fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8") : undefined
    if (existing === content) {
        console.log(`[cs_script-extended] Map types up to date (${analysis.entities.size} entities, ${analysis.templates.size} templates)`)
        return false
    }

    fs.mkdirSync(path.dirname(outFile), { recursive: true })
    fs.writeFileSync(outFile, content, "utf8")
    console.log(
        `[cs_script-extended] Wrote ${path.relative(options.projectDir, outFile)} ` +
            `(${analysis.entities.size} entities, ${analysis.templates.size} templates from ${analysis.sources.length} vmap${analysis.sources.length === 1 ? "" : "s"})`
    )
    return true
}
