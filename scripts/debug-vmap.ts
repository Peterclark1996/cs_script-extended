/** Debug helper: parse a vmap and dump element type stats + a sample CMapEntity. */
import * as fs from "node:fs"
import { type DmxElement, type DmxValue, parseDmx } from "../src/vmap/dmx.js"

const file = process.argv[2]
if (!file) {
    console.error("usage: bun scripts/debug-vmap.ts <file.vmap>")
    process.exit(1)
}

const asElement = (value: DmxValue): DmxElement | undefined =>
    value !== null && value !== undefined && typeof value === "object" && !Array.isArray(value) ? value : undefined

const entityPropertiesOf = (element: DmxElement): Record<string, DmxValue> | undefined => asElement(element.attributes.entity_properties)?.attributes

const started = Date.now()
const dmx = parseDmx(fs.readFileSync(file))
console.log(`Parsed ${dmx.elements.length} elements in ${Date.now() - started}ms (format ${dmx.format} v${dmx.formatVersion})`)

const counts = new Map<string, number>()
for (const el of dmx.elements) counts.set(el.type, (counts.get(el.type) ?? 0) + 1)
console.log([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25))

const entity = dmx.elements.find(el => el.type === "CMapEntity")
if (entity) {
    console.log("\nSample CMapEntity attribute keys:", Object.keys(entity.attributes))
    for (const [key, value] of Object.entries(entity.attributes)) {
        const element = asElement(value)
        if (element) {
            console.log(`  ${key}: element<${element.type}> name="${element.name}" attrs=`, Object.keys(element.attributes).slice(0, 40))
        } else if (Array.isArray(value)) {
            console.log(`  ${key}: array(${value.length})`, JSON.stringify(value.slice(0, 3)).slice(0, 200))
        } else {
            console.log(`  ${key}:`, JSON.stringify(value)?.slice(0, 120))
        }
    }
}

const templates = dmx.elements.filter(el => el.type === "CMapEntity" && entityPropertiesOf(el)?.classname === "point_template")
console.log(`\npoint_template count: ${templates.length}`)
const firstTemplate = templates[0]
if (firstTemplate) {
    console.log("first point_template properties:", JSON.stringify(entityPropertiesOf(firstTemplate), null, 1).slice(0, 1500))
}

const named = dmx.elements.filter(el => el.type === "CMapEntity" && typeof entityPropertiesOf(el)?.targetname === "string")
console.log(`\nnamed entities: ${named.length}`)
console.log(
    named.slice(0, 10).map(el => {
        const props = entityPropertiesOf(el)
        return `${String(props?.targetname)} (${String(props?.classname)})`
    })
)
