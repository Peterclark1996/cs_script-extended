import * as fs from "node:fs"
import * as path from "node:path"
import { type FgdClass, type FgdInput, type FgdOutput, parseFgd } from "./parser.js"

/** Class kinds that describe entities that can actually exist in a map. */
const CONCRETE_KINDS = new Set([
    "PointClass",
    "SolidClass",
    "NPCClass",
    "KeyFrameClass",
    "MoveClass",
    "FilterClass",
    "PathClass",
    "PathNodeClass",
    "CableClass"
])

export interface ResolvedEntityClass {
    name: string
    kind: string
    description?: string
    /** Inputs flattened across the FGD inheritance chain (derived overrides base). */
    inputs: FgdInput[]
    /** Outputs flattened across the FGD inheritance chain. */
    outputs: FgdOutput[]
}

interface Registry {
    /** All classes by name, including BaseClass entries (needed for inheritance). */
    classes: Map<string, FgdClass>
    excluded: Set<string>
}

const mergeClass = (registry: Registry, cls: FgdClass): void => {
    const existing = registry.classes.get(cls.name)
    if (existing && cls.isOverride) {
        for (const base of cls.bases) if (!existing.bases.includes(base)) existing.bases.push(base)
        for (const input of cls.inputs) {
            existing.inputs = existing.inputs.filter(x => x.name !== input.name)
            existing.inputs.push(input)
        }
        for (const output of cls.outputs) {
            existing.outputs = existing.outputs.filter(x => x.name !== output.name)
            existing.outputs.push(output)
        }
        if (cls.description) existing.description = cls.description
        if (CONCRETE_KINDS.has(existing.kind) === false && cls.kind !== "OverrideClass") existing.kind = cls.kind
        return
    }
    registry.classes.set(cls.name, cls)
}

const loadFileInto = (registry: Registry, filePath: string, searchDirs: string[], visited: Set<string>): void => {
    const normalized = path.normalize(filePath).toLowerCase()
    if (visited.has(normalized)) return
    visited.add(normalized)

    const source = fs.readFileSync(filePath, "utf8")
    const parsed = parseFgd(source)

    const dirsForIncludes = [path.dirname(filePath), ...searchDirs]
    for (const include of parsed.includes) {
        const resolved = dirsForIncludes.map(dir => path.join(dir, include)).find(candidate => fs.existsSync(candidate))
        if (resolved) loadFileInto(registry, resolved, searchDirs, visited)
    }

    for (const cls of parsed.classes) mergeClass(registry, cls)
    for (const excluded of parsed.excludes) registry.excluded.add(excluded)
}

/**
 * Load an FGD file (following @include) and flatten inheritance into concrete entity classes.
 */
export const loadFgd = (rootFiles: string[], searchDirs: string[]): ResolvedEntityClass[] => {
    const registry: Registry = { classes: new Map(), excluded: new Set() }
    const visited = new Set<string>()
    for (const file of rootFiles) loadFileInto(registry, file, searchDirs, visited)

    const resolveFlat = (cls: FgdClass, seen: Set<string>): { inputs: FgdInput[]; outputs: FgdOutput[] } => {
        const inputs: FgdInput[] = []
        const outputs: FgdOutput[] = []
        const apply = (name: string) => {
            if (seen.has(name)) return
            seen.add(name)
            const base = registry.classes.get(name)
            if (!base) return
            for (const b of base.bases) apply(b)
            for (const input of base.inputs) {
                const idx = inputs.findIndex(x => x.name === input.name)
                if (idx >= 0) inputs.splice(idx, 1)
                inputs.push(input)
            }
            for (const output of base.outputs) {
                const idx = outputs.findIndex(x => x.name === output.name)
                if (idx >= 0) outputs.splice(idx, 1)
                outputs.push(output)
            }
        }
        for (const b of cls.bases) apply(b)
        for (const input of cls.inputs) {
            const idx = inputs.findIndex(x => x.name === input.name)
            if (idx >= 0) inputs.splice(idx, 1)
            inputs.push(input)
        }
        for (const output of cls.outputs) {
            const idx = outputs.findIndex(x => x.name === output.name)
            if (idx >= 0) outputs.splice(idx, 1)
            outputs.push(output)
        }
        return { inputs, outputs }
    }

    const result: ResolvedEntityClass[] = []
    for (const cls of registry.classes.values()) {
        if (!CONCRETE_KINDS.has(cls.kind)) continue
        if (registry.excluded.has(cls.name)) continue
        const { inputs, outputs } = resolveFlat(cls, new Set([cls.name]))
        result.push({ name: cls.name, kind: cls.kind, description: cls.description, inputs, outputs })
    }
    result.sort((a, b) => a.name.localeCompare(b.name))
    return result
}
