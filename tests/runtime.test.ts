import { beforeEach, describe, expect, mock, test } from "bun:test"
import type { Entity } from "cs_script/point_script"
import { asEntity, entities, FakeEntity, FakePointTemplate, fakeNative, fired } from "./native-mock.js"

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

/** View a wrapped entity as its dynamic-input surface (what the Proxy provides at runtime). */
type DynamicInputs = Record<string, (value?: unknown, params?: unknown) => void>
const inputsOf = (entity: Entity): DynamicInputs => wrap(entity) as unknown as DynamicInputs

beforeEach(() => {
    fired.length = 0
    entities.length = 0
})

describe("wrap proxy", () => {
    test("unknown methods fire entity inputs via EntFireAtTarget", () => {
        const entity = asEntity(new FakeEntity("door_1", "func_door"))
        const inputs = inputsOf(entity)
        inputs.Open()
        inputs.SetSpeed(250)
        expect(fired).toEqual([
            { target: entity, input: "Open", value: undefined, caller: undefined, activator: undefined, delay: undefined },
            { target: entity, input: "SetSpeed", value: 250, caller: undefined, activator: undefined, delay: undefined }
        ])
    })

    test("a lone FireParams object is treated as params, not value", () => {
        const entity = asEntity(new FakeEntity("relay", "logic_relay"))
        inputsOf(entity).Trigger({ delay: 1.5 })
        expect(fired).toEqual([{ target: entity, input: "Trigger", value: undefined, caller: undefined, activator: undefined, delay: 1.5 }])
    })

    test("value + params both work", () => {
        const entity = asEntity(new FakeEntity("relay", "logic_relay"))
        inputsOf(entity).SetMessage("hi", { delay: 2 })
        expect(fired).toEqual([{ target: entity, input: "SetMessage", value: "hi", caller: undefined, activator: undefined, delay: 2 }])
    })

    test("vector values pass through, angle objects become strings", () => {
        const entity = asEntity(new FakeEntity("thing"))
        const inputs = inputsOf(entity)
        inputs.SetVelocity(new Vec3(1, 2, 3))
        inputs.SetAngles(new Euler(10, 20, 30))
        const [velocity, angles] = fired
        expect(velocity?.value).toEqual(new Vec3(1, 2, 3))
        expect(angles?.value).toBe("10 20 30")
    })

    test("base methods convert to Vec3/Euler", () => {
        const wrapped = wrap(asEntity(new FakeEntity("thing")))
        const origin = wrapped.GetAbsOrigin()
        expect(origin).toBeInstanceOf(Vec3)
        expect(origin.add(new Vec3(1, 0, 0)).x).toBe(2)
        expect(wrapped.GetAbsAngles()).toBeInstanceOf(Euler)
    })

    test("native methods on the raw entity are forwarded", () => {
        const wrapped = wrap(asEntity(new FakeEntity("thing"))) as unknown as { GetHealth(): number }
        expect(wrapped.GetHealth()).toBe(100)
    })

    test("wrapping is cached: wrap(e) === wrap(e)", () => {
        const entity = asEntity(new FakeEntity("thing"))
        expect(wrap(entity)).toBe(wrap(entity))
    })

    test("instanceof TypedEntity works through the proxy", () => {
        const wrapped = wrap(asEntity(new FakeEntity("thing")))
        expect(wrapped instanceof TypedEntity).toBe(true)
    })

    test("Kill() always fires the Kill input via the I/O system, never the native method", () => {
        const entity = asEntity(new FakeEntity("thing"))
        wrap(entity).Kill()
        wrap(entity).Kill({ delay: 5 })
        expect(fired).toEqual([
            { target: entity, input: "Kill", value: undefined, caller: undefined, activator: undefined, delay: undefined },
            { target: entity, input: "Kill", value: undefined, caller: undefined, activator: undefined, delay: 5 }
        ])
    })

    test("the native Kill stays reachable via .raw", () => {
        const entity = asEntity(new FakeEntity("thing"))
        wrap(entity).raw.Kill()
        expect(fired).toEqual([{ input: "__nativeKill", target: entity }])
    })

    test("SetHealth() uses the native method, SetHealth(health, params) fires the input", () => {
        const entity = asEntity(new FakeEntity("thing"))
        wrap(entity).SetHealth(50)
        wrap(entity).SetHealth(25, { delay: 2 })
        expect(fired).toEqual([
            { input: "__nativeSetHealth", target: entity, value: 50 },
            { target: entity, input: "SetHealth", value: 25, caller: undefined, activator: undefined, delay: 2 }
        ])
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
        const [first] = relays
        first?.Trigger()
        expect(fired.at(0)?.input).toBe("Trigger")
    })

    test("EntFireAtName converts angle values", () => {
        Instance.EntFireAtName({ name: "foo", input: "SetAngles", value: new Euler(1, 2, 3) })
        expect(fired).toEqual([{ name: "foo", input: "SetAngles", value: "1 2 3", caller: undefined, activator: undefined, delay: undefined }])
    })

    test("ConnectOutput unwraps typed entities", () => {
        const entity = new FakeEntity("relay", "logic_relay")
        entities.push(entity)
        const relay = Instance.FindEntityByClass("logic_relay")
        if (!relay) throw new Error("relay not found")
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

        const result = Instance.ForceSpawnTemplate({ template: "my_template", origin: new Vec3(5, 5, 5), angles: new Euler(0, 90, 0) })
        expect(result).toBeDefined()
        if (!result) return
        expect(Object.keys(result).sort()).toEqual(["allEntities", "child_door", "child_particle"])
        expect(result.allEntities).toHaveLength(3)
        const children = result as unknown as { child_particle?: unknown }
        expect(children.child_particle instanceof TypedEntity).toBe(true)
        // origin passed through, angle converted to QAngle
        expect(template.lastSpawnArgs.at(0)).toEqual(new Vec3(5, 5, 5))
        expect(template.lastSpawnArgs.at(1)).toEqual({ pitch: 0, yaw: 90, roll: 0 })
    })

    test("ForceSpawnTemplate returns undefined for a missing template", () => {
        const result = Instance.ForceSpawnTemplate({ template: "nope" })
        expect(result).toBeUndefined()
    })
})
