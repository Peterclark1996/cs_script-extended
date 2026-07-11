#!/usr/bin/env node
/**
 * The cs_script-extended CLI.
 *
 *   bunx cs_script-extended init     - set up a CS2 addon project (package.json, tsconfig, rollup, sample script)
 *   bun run dev                      - watch maps + scripts, regenerate types and rebuild on change
 *   bun run build                    - one-shot type generation + bundle
 *   bun run typegen                  - regenerate map types only
 */
import { spawn, spawnSync } from "node:child_process"
import * as fs from "node:fs"
import { createRequire } from "node:module"
import * as path from "node:path"
import { scaffoldProject } from "./scaffold.js"
import { resolveTypegenPaths, runTypegen } from "./typegen.js"

const projectDir = process.cwd()

const args = process.argv.slice(2)
const command = args[0]

const flagValue = (flag: string): string | undefined => {
    const index = args.indexOf(flag)
    return index >= 0 ? args[index + 1] : undefined
}

const resolvedFlag = (flag: string): string | undefined => {
    const value = flagValue(flag)
    return value === undefined ? undefined : path.resolve(projectDir, value)
}

const typegenOptions = {
    projectDir,
    mapsDir: resolvedFlag("--maps"),
    outFile: resolvedFlag("--out")
}

const rollupEntry = (): string => {
    // Resolve rollup's CLI entry point from the user's project and run it with the
    // current runtime (bun or node) - avoids platform-specific .bin shim differences.
    const require = createRequire(path.join(projectDir, "package.json"))
    try {
        return require.resolve("rollup/dist/bin/rollup")
    } catch {
        console.error("[cs_script-extended] rollup is not installed. Run `bun install` first (or `bunx cs_script-extended init`).")
        process.exit(1)
    }
}

const runRollup = (watch: boolean): void => {
    const rollupArgs = [rollupEntry(), "-c", ...(watch ? ["--watch"] : [])]
    const child = spawn(process.execPath, rollupArgs, {
        cwd: projectDir,
        stdio: "inherit"
    })
    child.on("exit", code => {
        if (!watch) process.exit(code ?? 0)
    })
}

const safeTypegen = (): void => {
    try {
        runTypegen(typegenOptions)
    } catch (error) {
        console.error(`[cs_script-extended] typegen failed: ${error instanceof Error ? error.message : error}`)
    }
}

const watchMaps = (): void => {
    const { mapsDir } = resolveTypegenPaths(typegenOptions)
    if (!fs.existsSync(mapsDir)) {
        console.warn(`[cs_script-extended] No maps folder at ${mapsDir} - map type generation disabled.`)
        return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    fs.watch(mapsDir, (_eventType, filename) => {
        if (!filename || !filename.toLowerCase().endsWith(".vmap")) return
        // Debounce: Hammer writes the file in several chunks while saving.
        if (timer) clearTimeout(timer)
        timer = setTimeout(safeTypegen, 750)
    })
    console.log(`[cs_script-extended] Watching ${mapsDir} for map changes`)
}

switch (command) {
    // Running with no command at all (`bunx cs_script-extended`) sets up the project.
    case undefined:
    case "init": {
        console.log(`[cs_script-extended] Setting up ${projectDir}`)
        const result = scaffoldProject(projectDir)
        for (const file of result.created) console.log(`    created ${file}`)
        for (const file of result.updated) console.log(`    updated ${file}`)

        console.log("[cs_script-extended] Installing dependencies with bun...")
        const install = spawnSync("bun", ["install"], { cwd: projectDir, stdio: "inherit", shell: process.platform === "win32" })
        if (install.status !== 0) {
            console.error("[cs_script-extended] bun install failed. Install bun from https://bun.sh and run `bun install` manually.")
            process.exit(1)
        }

        safeTypegen()
        console.log("")
        console.log("Done! Next steps:")
        console.log("    1. bun run dev")
        console.log("    2. Point a point_script entity at scripts/vscripts/build/main.js")
        console.log("    3. Edit scripts/vscripts/main.ts - saving rebuilds automatically")
        break
    }
    case "typegen": {
        runTypegen(typegenOptions)
        break
    }
    case "dev": {
        safeTypegen()
        watchMaps()
        runRollup(true)
        break
    }
    case "build": {
        safeTypegen()
        runRollup(false)
        break
    }
    default: {
        console.log("cs_script-extended - a TypeScript framework for CS2 cs_script mapping")
        console.log("")
        console.log("Usage:")
        console.log("    cs_script-extended           set up the current addon folder (same as init)")
        console.log("    cs_script-extended init      set up the current addon folder")
        console.log("    cs_script-extended dev       watch maps + scripts, rebuild on change")
        console.log("    cs_script-extended build     one-shot build")
        console.log("    cs_script-extended typegen   regenerate map types from ./maps/*.vmap")
        console.log("")
        console.log("Options:")
        console.log("    --maps <dir>   maps folder (default: ./maps)")
        console.log("    --out <file>   generated types file (default: ./scripts/vscripts/maps.generated.d.ts)")
        process.exit(command === "help" || command === "--help" || command === "-h" ? 0 : 1)
    }
}
