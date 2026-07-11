import { beforeEach, describe, expect, mock, test } from "bun:test"
import { FakeEntity, FakePointTemplate, entities, fakeNative, fired } from "./native-mock.js"

class StubEntity {}
mock.module("cs_script/point_script", () => ({
    Instance: fakeNative,
    Entity: StubEntity,
    BaseModelEntity: class extends StubEntity {},
    CSWeaponBase: class extends StubEntity {},
    CSWeaponData: class {},
    CSPlayerController: class extends StubEntity {},
    CSObserverPawn: class extends StubEntity {},
    CSPlayerPawn: class extends StubEntity {},
    PointTemplate: class extends StubEntity {},
    CSRoundEndReason: {},
    CSWeaponType: {},
    CSWeaponAttackType: {},
    CSGearSlot: {},
    CSLoadoutSlot: {},
    CSDamageTypes: {},
    CSDamageFlags: {},
    CSHitGroup: {},
    CSInputs: {}
}))

const { wrap, TypedEntity } = await import("../src/runtime/typed-entity.js")
const { Instance } = await import("../src/runtime/instance.js")
const { Vec3, Euler } = await import("@s2ze/math")

beforeEach(() => {
    fired.length = 0
    entities.length = 0
})

describe("wrap proxy", () => {
    test("unknown methods fire entity inputs via EntFireAtTarget", () => {
        const entity = new FakeEntity("door_1", "func_door") as never
        const wrapped = wrap(entity) as never as Record<string, (...args: unknown[]) => void>
        wrapped["Open"]!()
        wrapped["SetSpeed"]!(250)
        expect(fired).toEqual([
            { target: entity, input: "Open", value: undefined, caller: undefined, activator: undefined, delay: undefined },
            { target: entity, input: "SetSpeed", value: 250, caller: undefined, activator: undefined, delay: undefined }
        ])
    })

    test("a lone FireParams object is treated as params, not value", () => {
        const entity = new FakeEntity("relay", "logic_relay") as never
        const wrapped = wrap(entity) as never as Record<string, (...args: unknown[]) => void>
        wrapped["Trigger"]!({ delay: 1.5 })
        expect(fired).toEqual([{ target: entity, input: "Trigger", value: undefined, caller: undefined, activator: undefined, delay: 1.5 }])
    })

    test("value + params both work", () => {
        const entity = new FakeEntity("relay", "logic_relay") as never
        const wrapped = wrap(entity) as never as Record<string, (...args: unknown[]) => void>
        wrapped["SetMessage"]!("hi", { delay: 2 })
        expect(fired).toEqual([{ target: entity, input: "SetMessage", value: "hi", caller: undefined, activator: undefined, delay: 2 }])
    })

    test("vector values pass through, angle objects become strings", () => {
        const entity = new FakeEntity("thing") as never
        const wrapped = wrap(entity) as never as Record<string, (...args: unknown[]) => void>
        wrapped["SetVelocity"]!(new Vec3(1, 2, 3))
        wrapped["SetAngles"]!(new Euler(10, 20, 30))
        expect((fired[0] as { value: { x: number } }).value.x).toBe(1)
        expect((fired[1] as { value: string }).value).toBe("10 20 30")
    })

    test("base methods convert to Vec3/Euler", () => {
        const wrapped = wrap(new FakeEntity("thing") as never)
        const origin = wrapped.GetAbsOrigin()
        expect(origin).toBeInstanceOf(Vec3)
        expect(origin.add(new Vec3(1, 0, 0)).x).toBe(2)
        expect(wrapped.GetAbsAngles()).toBeInstanceOf(Euler)
    })

    test("native methods on the raw entity are forwarded", () => {
        const wrapped = wrap(new FakeEntity("thing") as never) as never as { GetHealth(): number }
        expect(wrapped.GetHealth()).toBe(100)
    })

    test("wrapping is cached: wrap(e) === wrap(e)", () => {
        const entity = new FakeEntity("thing") as never
        expect(wrap(entity)).toBe(wrap(entity))
    })

    test("instanceof TypedEntity works through the proxy", () => {
        const wrapped = wrap(new FakeEntity("thing") as never)
        expect(wrapped instanceof TypedEntity).toBe(true)
    })

    test("Kill() uses the native method, not an input", () => {
        const entity = new FakeEntity("thing") as never
        wrap(entity).Kill()
        expect(fired).toEqual([{ input: "__nativeKill", target: entity }])
    })
})

describe("Instance wrapper", () => {
    test("FindEntityByName returns a wrapped entity", () => {
        entities.push(new FakeEntity("my_relay", "logic_relay"))
        const found = Instance.FindEntityByName("my_relay")
        expect(found).toBeDefined()
        expect(found instanceof TypedEntity).toBe(true)
    })

    test("FindEntitiesByClass returns wrapped entities", () => {
        entities.push(new FakeEntity("a", "logic_relay"), new FakeEntity("b", "logic_relay"), new FakeEntity("c", "func_door"))
        const relays = Instance.FindEntitiesByClass("logic_relay")
        expect(relays).toHaveLength(2)
        relays[0]!.Trigger()
        expect(fired[0]!.input).toBe("Trigger")
    })

    test("EntFireAtName converts angle values", () => {
        Instance.EntFireAtName({ name: "foo", input: "SetAngles", value: new Euler(1, 2, 3) })
        expect(fired).toEqual([{ name: "foo", input: "SetAngles", value: "1 2 3", caller: undefined, activator: undefined, delay: undefined }])
    })

    test("ConnectOutput unwraps typed entities", () => {
        const entity = new FakeEntity("relay", "logic_relay")
        entities.push(entity)
        const relay = Instance.FindEntityByClass("logic_relay")!
        const id = Instance.ConnectOutput(relay, "OnTrigger", () => {})
        expect(id).toBe(42)
        expect(fired).toEqual([{ input: "__connect:OnTrigger", target: entity }])
    })

    test("ForceSpawnTemplate maps spawned entities by pre-fixup name", () => {
        const template = new FakePointTemplate("my_template", "point_template")
        template.spawnResult = [
            new FakeEntity("child_particle&0001", "info_particle_system"),
            new FakeEntity("child_door&0001", "func_door"),
            new FakeEntity("", "prop_dynamic")
        ]
        entities.push(template)

        const result = Instance.ForceSpawnTemplate({ template: "my_template", origin: new Vec3(5, 5, 5), angle: new Euler(0, 90, 0) }) as never as Record<
            string,
            unknown
        >
        expect(result).toBeDefined()
        expect(Object.keys(result).sort()).toEqual(["allEntities", "child_door", "child_particle"])
        expect((result["allEntities"] as unknown[]).length).toBe(3)
        expect((result["child_particle"] as InstanceType<typeof TypedEntity>) instanceof TypedEntity).toBe(true)
        // origin passed through, angle converted to QAngle
        expect(template.lastSpawnArgs[0]).toEqual(new Vec3(5, 5, 5))
        expect(template.lastSpawnArgs[1]).toEqual({ pitch: 0, yaw: 90, roll: 0 })
    })

    test("ForceSpawnTemplate returns undefined for a missing template", () => {
        const result = Instance.ForceSpawnTemplate({ template: "nope" })
        expect(result).toBeUndefined()
    })
})
