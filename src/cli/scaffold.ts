import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))

const frameworkVersion = (): string => {
    try {
        const packageJson = JSON.parse(fs.readFileSync(path.join(here, "..", "..", "package.json"), "utf8")) as { version?: string }
        return packageJson.version ?? "latest"
    } catch {
        return "latest"
    }
}

const SCRIPTS: Record<string, string> = {
    dev: "bun run typegen && bun run --parallel typegen:watch rollup:watch",
    build: "bun run typegen && rollup -c",
    typegen: "cs_script-extended typegen",
    "typegen:watch": "cs_script-extended typegen --watch",
    "rollup:watch": "rollup -c --watch"
}

/** Scripts written by older versions, which call CLI commands that no longer exist. */
const LEGACY_SCRIPTS: Record<string, string> = {
    dev: "cs_script-extended dev",
    build: "cs_script-extended build"
}

const TSCONFIG = {
    compilerOptions: {
        target: "ES2022",
        useDefineForClassFields: true,
        lib: ["ES2022"],
        module: "ESNext",
        skipLibCheck: true,
        moduleResolution: "bundler",
        verbatimModuleSyntax: true,
        moduleDetection: "force",
        noEmit: true,
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noFallthroughCasesInSwitch: true,
        noUncheckedIndexedAccess: true
    },
    include: ["scripts/vscripts"]
}

const ROLLUP_CONFIG = `import commonjs from "@rollup/plugin-commonjs"
import { nodeResolve } from "@rollup/plugin-node-resolve"
import typescript from "@rollup/plugin-typescript"

// Add an entry here for every point_script you have. The output .js file is
// what your point_script entity's "cs_script" field should reference.
const targets = [
    {
        input: "scripts/vscripts/main.ts",
        output: "scripts/vscripts/build/main.js"
    }
]

export default targets.map(({ input, output }) => ({
    input,
    output: {
        file: output,
        format: "esm"
    },
    external: ["cs_script/point_script"],
    plugins: [
        typescript({ tsconfig: "./tsconfig.json" }),
        // Bundle one copy of @s2ze/math, shared by your scripts and cs_script-extended
        nodeResolve({ dedupe: ["@s2ze/math"] }),
        commonjs()
    ],
    onwarn: (warning, defaultHandler) => {
        if (warning.code === "CIRCULAR_DEPENDENCY") return
        if (warning.code === "UNRESOLVED_IMPORT") {
            // CS2 only allows importing "cs_script/point_script" - anything else left
            // as a bare import in the output crashes the script at load time.
            throw new Error(
                \`\${warning.message}. CS2 scripts can only import "cs_script/point_script", \` +
                    \`so every other module must be installed and bundled. Try: bun add \${warning.exporter}\`
            )
        }
        defaultHandler(warning)
    }
}))
`

const SAMPLE_SCRIPT = `import { Console, Instance } from "cs_script-extended"

// cs_script-extended mirrors "cs_script/point_script": Instance, Entities, Console and GameRules
// work exactly as they do there, plus:
//   - entity/template names from your .vmap files are suggested as you type
//   - Entities.FindByClass("logic_relay") returns LogicRelay entities with all inputs as methods
//   - Instance.ForceSpawnTemplate({ template: "..." }) spawns point_templates with typed results
//   - vectors/angles use Vec3/Euler from @s2ze/math

Console.Log("Hello from cs_script-extended!")

Instance.OnRoundStart(() => {
    Console.Log("Round started!")
})
`

interface ScaffoldResult {
    created: string[]
    updated: string[]
}

/** The subset of package.json this scaffold reads and writes. Unknown fields are preserved. */
interface PackageJson {
    name?: string
    private?: boolean
    type?: string
    scripts?: Record<string, string>
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
    [key: string]: unknown
}

export const scaffoldProject = (projectDir: string): ScaffoldResult => {
    const result: ScaffoldResult = { created: [], updated: [] }
    const version = frameworkVersion()

    // package.json - create or merge non-destructively
    const packageJsonPath = path.join(projectDir, "package.json")
    const isNew = !fs.existsSync(packageJsonPath)
    const packageJson: PackageJson = isNew ? {} : (JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as PackageJson)

    if (isNew) {
        packageJson.name = path
            .basename(projectDir)
            .toLowerCase()
            .replace(/[^a-z0-9-_]/g, "-")
    }
    packageJson.private = packageJson.private ?? true
    packageJson.type = "module"

    const scripts = packageJson.scripts ?? {}
    packageJson.scripts = scripts
    for (const [name, command] of Object.entries(LEGACY_SCRIPTS)) {
        if (scripts[name] === command) delete scripts[name]
    }
    for (const [name, command] of Object.entries(SCRIPTS)) scripts[name] = scripts[name] ?? command

    const dependencies = packageJson.dependencies ?? {}
    packageJson.dependencies = dependencies
    dependencies["cs_script-extended"] = dependencies["cs_script-extended"] ?? `^${version}`
    dependencies["@s2ze/math"] = dependencies["@s2ze/math"] ?? "^2.20.2"
    // @s2ze/math imports @s2ze/debug at runtime but only declares it as a devDependency,
    // so it must be installed explicitly for the bundler to resolve it.
    dependencies["@s2ze/debug"] = dependencies["@s2ze/debug"] ?? "^2.20.3"
    dependencies["@s2ze/scheduler"] = dependencies["@s2ze/scheduler"] ?? "^2.20.3"
    dependencies["@s2ze/types"] = dependencies["@s2ze/types"] ?? "^2.20.3"

    const devDependencies = packageJson.devDependencies ?? {}
    packageJson.devDependencies = devDependencies
    const wantedDevDeps: Record<string, string> = {
        "@rollup/plugin-commonjs": "^28.0.9",
        "@rollup/plugin-node-resolve": "^16.0.3",
        "@rollup/plugin-typescript": "^12.3.0",
        rollup: "^4.59.0",
        tslib: "^2.8.1",
        typescript: "^5.9.3"
    }
    for (const [name, range] of Object.entries(wantedDevDeps)) devDependencies[name] = devDependencies[name] ?? range

    fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 4)}\n`, "utf8")
    result[isNew ? "created" : "updated"].push("package.json")

    // tsconfig.json
    const tsconfigPath = path.join(projectDir, "tsconfig.json")
    if (!fs.existsSync(tsconfigPath)) {
        fs.writeFileSync(tsconfigPath, `${JSON.stringify(TSCONFIG, null, 4)}\n`, "utf8")
        result.created.push("tsconfig.json")
    }

    // rollup.config.js
    const rollupPath = path.join(projectDir, "rollup.config.js")
    if (!fs.existsSync(rollupPath)) {
        fs.writeFileSync(rollupPath, ROLLUP_CONFIG, "utf8")
        result.created.push("rollup.config.js")
    }

    // sample script (only when the scripts folder has no .ts files yet)
    const vscriptsDir = path.join(projectDir, "scripts", "vscripts")
    fs.mkdirSync(vscriptsDir, { recursive: true })
    const hasScripts = fs.readdirSync(vscriptsDir).some(file => file.endsWith(".ts") && !file.endsWith(".d.ts"))
    if (!hasScripts) {
        fs.writeFileSync(path.join(vscriptsDir, "main.ts"), SAMPLE_SCRIPT, "utf8")
        result.created.push("scripts/vscripts/main.ts")
    }

    // .gitignore
    const gitignorePath = path.join(projectDir, ".gitignore")
    if (!fs.existsSync(gitignorePath)) {
        fs.writeFileSync(gitignorePath, "node_modules\n", "utf8")
        result.created.push(".gitignore")
    } else {
        const gitignore = fs.readFileSync(gitignorePath, "utf8")
        if (!gitignore.split(/\r?\n/).includes("node_modules")) {
            fs.writeFileSync(gitignorePath, `${gitignore.trimEnd()}\nnode_modules\n`, "utf8")
            result.updated.push(".gitignore")
        }
    }

    return result
}
