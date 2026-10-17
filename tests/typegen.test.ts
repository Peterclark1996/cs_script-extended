import { describe, expect, test } from "bun:test"
import { emitMapTypes } from "../src/typegen/emit-map-types.js"
import { emptyAnalysis } from "../src/vmap/analyze.js"

describe("emitMapTypes", () => {
    test("a template child several entities share is emitted as a tuple with one slot per entity", () => {
        const analysis = emptyAnalysis()
        analysis.sources.push("test.vmap")
        analysis.entities.set("barricade_plank", new Set(["prop_dynamic"]))
        analysis.entities.set("barricade_hammer", new Set(["prop_physics"]))
        analysis.entities.set("barricade_mixed", new Set(["prop_dynamic", "prop_physics"]))
        analysis.entityCounts.set("barricade_plank", 6)
        analysis.entityCounts.set("barricade_hammer", 1)
        analysis.entityCounts.set("barricade_mixed", 2)
        analysis.templates.set(
            "barricade_template",
            new Map([
                ["barricade_plank", new Set(["prop_dynamic"])],
                ["barricade_hammer", new Set(["prop_physics"])],
                ["barricade_mixed", new Set(["prop_dynamic", "prop_physics"])],
                ["barricade_missing", new Set<string>()]
            ])
        )

        const output = emitMapTypes(analysis)
        expect(output).toContain(`"barricade_plank": ["prop_dynamic", "prop_dynamic", "prop_dynamic", "prop_dynamic", "prop_dynamic", "prop_dynamic"]`)
        expect(output).toContain(`"barricade_hammer": "prop_physics"\n`)
        expect(output).toContain(`"barricade_mixed": ["prop_dynamic" | "prop_physics", "prop_dynamic" | "prop_physics"]`)
        expect(output).toContain(`"barricade_missing": string\n`)
        // the entities block is about names, not counts, so it stays a plain classname
        expect(output).toContain(`            "barricade_plank": "prop_dynamic"\n`)
    })
})
