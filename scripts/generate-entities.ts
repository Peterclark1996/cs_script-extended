/**
 * Dev-time code generation: parses the CS2 FGD files and produces
 * src/generated/entities.ts - the typed entity interfaces used by the framework - and
 * src/generated/inputs.ts - the runtime table of input names per classname, which is how a
 * wrapper tells an entity input apart from a custom property at runtime.
 *
 * Run with: bun run scripts/generate-entities.ts [path-to-game-dir]
 * where game-dir is ".../Counter-Strike Global Offensive/game" (defaults to the standard Steam path).
 */
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { loadFgd, type ResolvedEntityClass } from "../src/fgd/load.js"
import type { FgdInput } from "../src/fgd/parser.js"

const here = path.dirname(fileURLToPath(import.meta.url))

const gameDir = process.argv[2] ?? "C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game"
const searchDirs = [path.join(gameDir, "csgo"), path.join(gameDir, "core")]
const rootFgd = path.join(gameDir, "csgo", "csgo.fgd")

if (!fs.existsSync(rootFgd)) {
    console.error(`csgo.fgd not found at ${rootFgd}`)
    process.exit(1)
}

/** Members of the runtime TypedEntity class. FGD inputs with these names are handled natively and skipped. */
const BASE_MEMBERS = new Set([
    "raw",
    "FireInput",
    "Input",
    "ConnectOutput",
    "IsValid",
    "GetAbsOrigin",
    "GetLocalOrigin",
    "GetAbsAngles",
    "GetLocalAngles",
    "GetAbsVelocity",
    "GetLocalVelocity",
    "GetAbsAngularVelocity",
    "GetLocalAngularVelocity",
    "GetEyeAngles",
    "GetEyePosition",
    "Teleport",
    "Move",
    "GetMoveType",
    "SetMoveType",
    "GetClassName",
    "GetEntityName",
    "SetEntityName",
    "GetOwner",
    "SetOwner",
    "GetParent",
    "SetParent",
    "GetTeamNumber",
    "GetHealth",
    "SetHealth",
    "GetMaxHealth",
    "SetMaxHealth",
    "IsAlive",
    "IsWorld",
    "GetGroundEntity",
    "TakeDamage",
    "Kill",
    "Remove"
])

const usedTypes = new Set<string>()

const inputParamType = (fgdType: string): string | undefined => {
    switch (fgdType.toLowerCase()) {
        case "void":
            return undefined
        case "integer":
        case "float":
            return "number"
        case "boolean":
        case "bool":
            return "boolean"
        case "vector":
            usedTypes.add("VectorInput")
            return "VectorInput"
        case "qangle":
        case "angle":
            usedTypes.add("AngleInput")
            return "AngleInput"
        case "color255":
            usedTypes.add("ColorInput")
            return "ColorInput"
        case "api":
            usedTypes.add("InputValue")
            return "InputValue"
        case "string":
        case "target_destination":
        case "target_source":
        case "filterclass":
        case "script":
        case "sound":
            return "string"
        default:
            usedTypes.add("InputValue")
            return "InputValue"
    }
}

const pascalCase = (classname: string): string =>
    classname
        .split(/[_\-.]/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join("")

const escapeJsDoc = (text: string): string => text.replace(/\*\//g, "*\\/").replace(/\r?\n/g, " ")

const generate = (classes: ResolvedEntityClass[]): string => {
    const lines: string[] = []
    const interfaceNames = new Map<string, string>()
    const skippedCollisions = new Map<string, number>()

    for (const cls of classes) {
        let interfaceName = pascalCase(cls.name)
        while ([...interfaceNames.values()].includes(interfaceName)) interfaceName += "_"
        interfaceNames.set(cls.name, interfaceName)
    }

    const interfaceNameOf = (classname: string): string => {
        const interfaceName = interfaceNames.get(classname)
        if (interfaceName === undefined) throw new Error(`No interface name generated for classname "${classname}"`)
        return interfaceName
    }

    for (const cls of classes) {
        const interfaceName = interfaceNameOf(cls.name)
        if (cls.description) lines.push(`/** ${escapeJsDoc(cls.description)} */`)
        lines.push(`export interface ${interfaceName} extends TypedEntity {`)
        lines.push(`    readonly __entityClass?: "${cls.name}"`)
        for (const input of cls.inputs) {
            if (BASE_MEMBERS.has(input.name)) {
                skippedCollisions.set(input.name, (skippedCollisions.get(input.name) ?? 0) + 1)
                continue
            }
            if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(input.name)) continue
            if (input.description) lines.push(`    /** ${escapeJsDoc(input.description)} */`)
            const paramType = inputParamType(input.type)
            const optional = input.type.toLowerCase() === "api" ? "?" : ""
            if (paramType === undefined) {
                lines.push(`    ${input.name}(params?: FireParams): void`)
            } else {
                lines.push(`    ${input.name}(value${optional}: ${paramType}, params?: FireParams): void`)
            }
        }
        lines.push("}")
        lines.push("")
    }

    lines.push("export interface EntityClassNameMap {")
    for (const cls of classes) {
        lines.push(`    "${cls.name}": ${interfaceNameOf(cls.name)}`)
    }
    lines.push("}")
    lines.push("")

    lines.push("export interface EntityOutputMap {")
    for (const cls of classes) {
        const outputs = cls.outputs.map(o => `"${o.name}"`)
        lines.push(`    "${cls.name}": ${outputs.length > 0 ? outputs.join(" | ") : "never"}`)
    }
    lines.push("}")
    lines.push("")

    // Every input name, including the ones skipped from the interfaces above because TypedEntity
    // implements them (Kill, SetParent, ...) or because they are not valid identifiers. Input-name
    // suggestions come from here, not from the interface keys.
    lines.push("export interface EntityInputMap {")
    for (const cls of classes) {
        const inputs = [...new Set(cls.inputs.map(input => input.name))].sort().map(name => JSON.stringify(name))
        lines.push(`    "${cls.name}": ${inputs.length > 0 ? inputs.join(" | ") : "never"}`)
    }
    lines.push("}")
    lines.push("")
    lines.push("export type EntityClassName = keyof EntityClassNameMap")
    lines.push("")

    const importedTypes = ["FireParams", ...[...usedTypes].sort(), "TypedEntity"]
    const header = [
        "/* eslint-disable */",
        "// biome-ignore-all lint: generated file",
        "//",
        "// AUTO-GENERATED by scripts/generate-entities.ts from the CS2 FGD files. Do not edit by hand.",
        `// Generated from: ${rootFgd.replace(/\\/g, "/")}`,
        "//",
        `import type { ${importedTypes.join(", ")} } from "../runtime/typed-entity.js"`,
        ""
    ]

    console.log(`Generated ${classes.length} entity classes`)
    if (skippedCollisions.size > 0) {
        console.log("Inputs handled natively by TypedEntity (skipped in generation):")
        for (const [name, count] of skippedCollisions) console.log(`    ${name} (${count} classes)`)
    }

    return [...header, ...lines].join("\n")
}

/**
 * The runtime table: every input name of every class, including the ones TypedEntity handles
 * natively (a wrapper needs the full picture to decide what is an input). Classes sharing an
 * identical input set share one array, which keeps the table small.
 */
const generateInputs = (classes: ResolvedEntityClass[]): string => {
    const setIds = new Map<string, number>()
    const setLines: string[] = []
    const entries: string[] = []
    for (const cls of [...classes].sort((a, b) => a.name.localeCompare(b.name))) {
        const names = [...new Set(cls.inputs.map(input => input.name))].sort()
        const key = names.join("\u0000")
        let id = setIds.get(key)
        if (id === undefined) {
            id = setIds.size
            setIds.set(key, id)
            setLines.push(`const S${id}: readonly string[] = [${names.map(name => JSON.stringify(name)).join(", ")}]`)
        }
        entries.push(`    ${JSON.stringify(cls.name)}: S${id},`)
    }
    return [
        "/* eslint-disable */",
        "// biome-ignore-all lint: generated file",
        "//",
        "// AUTO-GENERATED by scripts/generate-entities.ts from the CS2 FGD files. Do not edit by hand.",
        `// Generated from: ${rootFgd.replace(/\\/g, "/")}`,
        "//",
        "// Input names per entity classname. The wrapper fires an input for a member of this name and",
        "// treats any other unknown member as a custom property stored on the raw entity.",
        "",
        ...setLines,
        "",
        "export const entityInputs: Readonly<Record<string, readonly string[]>> = {",
        ...entries,
        "}",
        ""
    ].join("\n")
}

/**
 * Inputs the game accepts but the FGD does not declare. Appended after FGD resolution, and skipped
 * if the FGD ever starts declaring them.
 */
const SUPPLEMENTARY_INPUTS: Record<string, FgdInput[]> = {
    prop_door_rotating: [{ name: "Color", type: "color255", description: "Set the door's color (R G B)." }]
}

const classes = loadFgd([rootFgd], searchDirs)
for (const cls of classes) {
    for (const input of SUPPLEMENTARY_INPUTS[cls.name] ?? []) {
        if (!cls.inputs.some(existing => existing.name === input.name)) cls.inputs.push(input)
    }
}
const output = generate(classes)
const outPath = path.join(here, "..", "src", "generated", "entities.ts")
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, output, "utf8")
console.log(`Wrote ${outPath} (${(output.length / 1024).toFixed(0)} KB)`)

const inputsOutput = generateInputs(classes)
const inputsPath = path.join(here, "..", "src", "generated", "inputs.ts")
fs.writeFileSync(inputsPath, inputsOutput, "utf8")
console.log(`Wrote ${inputsPath} (${(inputsOutput.length / 1024).toFixed(0)} KB)`)
