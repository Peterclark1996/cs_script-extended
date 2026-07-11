import { describe, expect, test } from "bun:test"
import { type FgdClass, type FgdFile, parseFgd } from "../src/fgd/parser.js"

const SAMPLE = `
// comment
@BaseClass = GameEntity
[
    input Kill(void) : "Removes this entity."
    output OnKilled(void) : "Fired when killed."
]

@BaseClass base(GameEntity) = Targetname
[
    targetname(target_source) { sort_priority = 90 } : "Name" : : "The name."
    input SetName(string) : "Renames."
]

@PointClass base(Targetname) iconsprite("editor/logic_relay.vmat") tags( Logic )
    metadata { entity_tool_name = "Relay" nested = [ { a = "=" } ] }
= logic_relay : "A relay." + " More text."
[
    spawnflags(flags) = [ 1 : "Only trigger once" : 0 ]
    startdisabled(boolean) : "Start Disabled" : 0
    input Trigger(void) : "Triggers the relay."
    input SetSpeed(float) : "Sets speed."
    output OnTrigger(void) : "Fired when triggered."
]

@PointClass base(Targetname) = excluded_thing [ input Foo(void) : "x" ]
@exclude excluded_thing
`

const classNamed = (file: FgdFile, name: string): FgdClass => {
    const cls = file.classes.find(candidate => candidate.name === name)
    if (!cls) throw new Error(`class "${name}" not found in parsed FGD`)
    return cls
}

describe("fgd parser", () => {
    test("parses classes, inheritance, inputs, outputs, excludes", () => {
        const file = parseFgd(SAMPLE)
        expect(file.excludes).toEqual(["excluded_thing"])

        const relay = classNamed(file, "logic_relay")
        expect(relay.kind).toBe("PointClass")
        expect(relay.bases).toEqual(["Targetname"])
        expect(relay.description).toBe("A relay. More text.")
        expect(relay.inputs.map(input => input.name)).toEqual(["Trigger", "SetSpeed"])
        expect(relay.inputs.at(1)?.type).toBe("float")
        expect(relay.outputs.map(output => output.name)).toEqual(["OnTrigger"])

        const targetname = classNamed(file, "Targetname")
        expect(targetname.bases).toEqual(["GameEntity"])
        expect(targetname.inputs.map(input => input.name)).toEqual(["SetName"])
    })
})
