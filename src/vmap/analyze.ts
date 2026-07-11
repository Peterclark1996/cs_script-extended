import * as fs from "node:fs"
import * as path from "node:path"
import { parseDmx, type DmxElement } from "./dmx.js"

export interface MapAnalysis {
    /** Files that contributed to this analysis. */
    sources: string[]
    /** targetname -> set of classnames seen with that name */
    entities: Map<string, Set<string>>
    /** template targetname -> (child entity targetname -> classnames) */
    templates: Map<string, Map<string, Set<string>>>
}

const entityPropertiesOf = (element: DmxElement): Record<string, unknown> | undefined => {
    const props = element.attributes["entity_properties"]
    if (props && typeof props === "object" && !Array.isArray(props) && "attributes" in props) {
        return (props as DmxElement).attributes as Record<string, unknown>
    }
    return undefined
}

const addEntity = (analysis: MapAnalysis, name: string, classname: string): void => {
    let classnames = analysis.entities.get(name)
    if (!classnames) {
        classnames = new Set()
        analysis.entities.set(name, classnames)
    }
    classnames.add(classname)
}

/** Analyze a single parsed vmap buffer. */
export const analyzeVmap = (buffer: Buffer, source: string, analysis?: MapAnalysis): MapAnalysis => {
    const result: MapAnalysis = analysis ?? { sources: [], entities: new Map(), templates: new Map() }
    result.sources.push(source)

    const dmx = parseDmx(buffer)
    const templateElements: Record<string, unknown>[] = []

    for (const element of dmx.elements) {
        const props = entityPropertiesOf(element)
        if (!props) continue
        const classname = typeof props["classname"] === "string" ? props["classname"] : undefined
        if (!classname) continue
        const targetname = typeof props["targetname"] === "string" ? props["targetname"] : undefined
        if (targetname) addEntity(result, targetname, classname)
        if (classname === "point_template" && targetname) templateElements.push(props)
    }

    for (const props of templateElements) {
        const templateName = props["targetname"] as string
        let children = result.templates.get(templateName)
        if (!children) {
            children = new Map()
            result.templates.set(templateName, children)
        }
        for (let i = 1; i <= 64; i++) {
            const key = `Template${String(i).padStart(2, "0")}`
            const target = props[key]
            if (typeof target !== "string" || target === "") continue

            const addChild = (childName: string, classnames: Set<string>) => {
                let existing = children.get(childName)
                if (!existing) {
                    existing = new Set()
                    children.set(childName, existing)
                }
                for (const cn of classnames) existing.add(cn)
            }

            if (target.endsWith("*")) {
                const prefix = target.slice(0, -1)
                for (const [name, classnames] of result.entities) {
                    if (name.startsWith(prefix)) addChild(name, classnames)
                }
            } else {
                const classnames = result.entities.get(target)
                if (classnames) addChild(target, classnames)
                else children.set(target, new Set())
            }
        }
    }

    return result
}

/** Analyze every .vmap file in a folder (non-recursive) into one merged result. */
export const analyzeMapsFolder = (mapsDir: string): MapAnalysis => {
    const analysis: MapAnalysis = { sources: [], entities: new Map(), templates: new Map() }
    if (!fs.existsSync(mapsDir)) return analysis
    const files = fs
        .readdirSync(mapsDir)
        .filter(file => file.toLowerCase().endsWith(".vmap"))
        .sort()
    for (const file of files) {
        const fullPath = path.join(mapsDir, file)
        try {
            analyzeVmap(fs.readFileSync(fullPath), file, analysis)
        } catch (error) {
            console.warn(`[cs_script-extended] Failed to parse ${file}: ${error instanceof Error ? error.message : error}`)
        }
    }
    return analysis
}
