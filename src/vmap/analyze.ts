import * as fs from "node:fs"
import * as path from "node:path"
import { type DmxElement, parseDmx } from "./dmx.js"

export interface MapAnalysis {
    /** Files that contributed to this analysis. */
    sources: string[]
    /** targetname -> set of classnames seen with that name */
    entities: Map<string, Set<string>>
    /**
     * targetname -> how many entities share that name.
     *
     * Counted per vmap and merged by taking the largest, so a backup copy of a map sitting next
     * to it does not double every count. A name above 1 means a point_template referencing it
     * spawns several entities at once.
     */
    entityCounts: Map<string, number>
    /** template targetname -> (child entity targetname -> classnames) */
    templates: Map<string, Map<string, Set<string>>>
}

export const emptyAnalysis = (): MapAnalysis => ({ sources: [], entities: new Map(), entityCounts: new Map(), templates: new Map() })

const entityPropertiesOf = (element: DmxElement): Record<string, unknown> | undefined => {
    const props = element.attributes.entity_properties
    if (props !== null && props !== undefined && typeof props === "object" && !Array.isArray(props)) {
        return props.attributes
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
    const result: MapAnalysis = analysis ?? emptyAnalysis()
    result.sources.push(source)

    const dmx = parseDmx(buffer)
    const templateElements: { templateName: string; props: Record<string, unknown> }[] = []
    const localCounts = new Map<string, number>()

    for (const element of dmx.elements) {
        const props = entityPropertiesOf(element)
        if (!props) continue
        const classname = typeof props.classname === "string" ? props.classname : undefined
        if (!classname) continue
        const targetname = typeof props.targetname === "string" ? props.targetname : undefined
        if (targetname) {
            addEntity(result, targetname, classname)
            localCounts.set(targetname, (localCounts.get(targetname) ?? 0) + 1)
        }
        if (classname === "point_template" && targetname) templateElements.push({ templateName: targetname, props })
    }

    for (const [name, count] of localCounts) {
        result.entityCounts.set(name, Math.max(result.entityCounts.get(name) ?? 0, count))
    }

    for (const { templateName, props } of templateElements) {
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
    const analysis = emptyAnalysis()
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
