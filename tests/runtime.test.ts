import { beforeEach, describe, expect, mock, test } from "bun:test"
import type { Entity } from "cs_script/point_script"
import {
    asEntity,
    controllers,
    emit,
    entities,
    eventHandlers,
    FakeCustomHudLayout,
    FakeEntity,
    FakePlayerPawn,
    FakePointTemplate,
    fakeNative,
    fired,
    StubEntity,
    traceState
} from "./native-mock.js"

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
    C4: class extends StubEntity {},
    CSGrenadeProjectileBase: class extends StubEntity {},
    CSPlantedC4: class extends StubEntity {},
    CSPlayerCamera: class extends StubEntity {},
    CustomPlayerCamera: class extends StubEntity {},
    CustomCameraMode: { DISABLED: 0, CONTROLLED: 1, CONTROLLED_POSITION: 2, FOLLOW_POSITION: 3 },
    CustomHudLayout: class extends StubEntity {},
    CSGrenadeType: { HE: 0, FLASHBANG: 1, MOLOTOV: 2, INCENDIARY: 3, DECOY: 4, SMOKE: 5 },
    CSMoveType: { INVALID: -1, NONE: 0, WALK: 1, FLYGRAVITY: 2, VPHYSICS: 3, NOCLIP: 4, OBSERVER: 5, LADDER: 6, CUSTOM: 7 },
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
type InfoTarget = import("../src/generated/entities.js").InfoTarget
const { Instance } = await import("../src/runtime/instance.js")
const { Vec3, Euler } = await import("@s2ze/math")

/** View a wrapped entity as its dynamic-input surface (what the Proxy provides at runtime). */
type DynamicInputs = Record<string, (value?: unknown, params?: unknown) => void>
const inputsOf = (entity: Entity): DynamicInputs => wrap(entity) as unknown as DynamicInputs

beforeEach(() => {
    fired.length = 0
    entities.length = 0
    controllers.length = 0
    traceState.hitEntity = undefined
    for (const event of Object.keys(eventHandlers)) delete eventHandlers[event]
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
        inputsOf(entity).RunScriptCode("hi", { delay: 2 })
        expect(fired).toEqual([{ target: entity, input: "RunScriptCode", value: "hi", caller: undefined, activator: undefined, delay: 2 }])
    })

    test("vector values pass through, angle objects become strings", () => {
        const entity = asEntity(new FakeEntity("thing"))
        wrap(entity).Input("SetVelocity", new Vec3(1, 2, 3))
        wrap(entity).Input("SetAngles", new Euler(10, 20, 30))
        const [velocity, angles] = fired
        expect(velocity?.value).toEqual(new Vec3(1, 2, 3))
        expect(angles?.value).toBe("10 20 30")
    })

    test("a member that is not an FGD input of the class is a custom property on the raw entity", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        const wrapped = wrap(asEntity(pawn)) as unknown as { planks?: number; state?: string; Open?: unknown }
        // never set: reads as undefined, exactly like a vanilla entity variable - so `?? 0` works
        expect(wrapped.planks).toBeUndefined()
        expect("planks" in wrapped).toBe(false)
        wrapped.planks = (wrapped.planks ?? 0) + 1
        wrapped.planks = (wrapped.planks ?? 0) + 1
        expect(wrapped.planks).toBe(2)
        // stored on the raw entity, so it is there for anyone holding the native entity too
        expect((pawn as unknown as { planks?: number }).planks).toBe(2)
        expect("planks" in wrapped).toBe(true)
        // and it survives looking the entity up again
        expect((wrap(asEntity(pawn)) as unknown as { planks?: number }).planks).toBe(2)
        // "player" is not an FGD class, so even an input-sounding name is just an unset property here
        expect(wrapped.Open).toBeUndefined()
        expect(fired).toEqual([])
        delete (wrapped as { planks?: number }).planks
        expect(wrapped.planks).toBeUndefined()
    })

    test("only names the FGD declares as inputs of the class fire an input", () => {
        const door = wrap(asEntity(new FakeEntity("door_1", "func_door"))) as unknown as Record<string, unknown>
        expect(typeof door.Open).toBe("function")
        expect(typeof door.Close).toBe("function")
        expect(door.planks).toBeUndefined()
        expect(door.SomethingMadeUp).toBeUndefined()
        ;(door.Open as () => void)()
        expect(fired.map(record => record.input)).toEqual(["Open"])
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

    test("ConnectOutput callbacks get the raw activator (so instanceof works) and a Vec3 value", () => {
        const relay = new FakeEntity("relay", "logic_relay")
        const pawn = new FakePlayerPawn("pawn", "player")
        let seen: { activator?: unknown; caller?: unknown; value?: unknown } | undefined
        Instance.ConnectOutput(wrap(asEntity(relay)), "OnTrigger", data => {
            seen = data
        })
        emit("output:OnTrigger", { activator: pawn, caller: relay, value: { x: 1, y: 2, z: 3 } })
        expect(seen?.activator).toBe(pawn)
        expect(seen?.activator).toBeInstanceOf(StubEntity)
        expect(seen?.activator).not.toBeInstanceOf(TypedEntity)
        expect(seen?.caller).toBe(relay)
        expect(seen?.value).toEqual(new Vec3(1, 2, 3))
    })

    test("ForceSpawnTemplate maps spawned entities by pre-fixup name", () => {
        const template = new FakePointTemplate("my_template", "point_template")
        template.spawnResult = [
            new FakeEntity("child_particle_37", "info_particle_system"),
            new FakeEntity("child_door_37", "func_door"),
            new FakeEntity("", "prop_dynamic")
        ]
        entities.push(template)

        const result = Instance.ForceSpawnTemplate({ template: "my_template", origin: new Vec3(5, 5, 5), angles: new Euler(0, 90, 0) })
        expect(result).toBeDefined()
        if (!result) return
        expect(Object.keys(result).sort()).toEqual(["allEntities", "child_door", "child_door_37", "child_particle", "child_particle_37"])
        expect(result.allEntities).toHaveLength(3)
        expect(result.allEntities.every(entity => entity instanceof TypedEntity)).toBe(true)
        const children = result as unknown as { child_particle?: unknown }
        expect(children.child_particle instanceof TypedEntity).toBe(true)
        // allEntities shares wrappers with the named children
        expect(result.allEntities).toContain(children.child_particle)
        // origin passed through, angle converted to QAngle
        expect(template.lastSpawnArgs.at(0)).toEqual(new Vec3(5, 5, 5))
        expect(template.lastSpawnArgs.at(1)).toEqual({ pitch: 0, yaw: 90, roll: 0 })
    })

    test('ForceSpawnTemplate strips the Source 1 style "&0001" fixup too', () => {
        const template = new FakePointTemplate("legacy_template", "point_template")
        template.spawnResult = [new FakeEntity("child_door&0001", "func_door")]
        entities.push(template)

        const result = Instance.ForceSpawnTemplate({ template: "legacy_template" })
        expect(Object.keys(result ?? {}).sort()).toEqual(["allEntities", "child_door", "child_door&0001"])
    })

    test("ForceSpawnTemplate keeps names a template with fixup off spawned verbatim", () => {
        const template = new FakePointTemplate("preserved_template", "point_template")
        const door = new FakeEntity("door_1", "func_door")
        template.spawnResult = [door]
        entities.push(template)

        const result = Instance.ForceSpawnTemplate({ template: "preserved_template" })
        // "door_1" is indistinguishable from a fixed-up "door", so both keys are offered and the
        // name the template actually spawned is the one that is guaranteed to be right.
        const children = result as unknown as { door_1?: { raw?: unknown }; door?: { raw?: unknown } }
        expect(children.door_1?.raw).toBe(asEntity(door))
        expect(children.door?.raw).toBe(asEntity(door))
    })

    test("ForceSpawnTemplate returns every entity sharing a name as an array", () => {
        const template = new FakePointTemplate("barricade_template", "point_template")
        const planks = [37, 38, 39, 40, 41, 42].map(id => new FakeEntity(`plank_${id}`, "prop_dynamic"))
        const hammer = new FakeEntity("hammer_43", "prop_physics")
        template.spawnResult = [...planks, hammer]
        entities.push(template)

        const result = Instance.ForceSpawnTemplate({ template: "barricade_template" })
        const children = result as unknown as { plank?: { raw?: unknown }[]; hammer?: { raw?: unknown }; plank_39?: { raw?: unknown } }
        expect(Array.isArray(children.plank)).toBe(true)
        expect(children.plank?.map(plank => plank.raw)).toEqual(planks.map(asEntity))
        expect(children.plank?.every(plank => plank instanceof TypedEntity)).toBe(true)
        // a name only one entity carries is still a single wrapper, and the raw fixed-up names stay singles
        expect(children.hammer?.raw).toBe(asEntity(hammer))
        expect(children.plank_39?.raw).toBe(asEntity(planks[2]))
    })

    test("ForceSpawnTemplate groups identical names when the template's fixup is off", () => {
        const template = new FakePointTemplate("raw_template", "point_template")
        const planks = [new FakeEntity("plank", "prop_dynamic"), new FakeEntity("plank", "prop_dynamic")]
        template.spawnResult = planks
        entities.push(template)

        const result = Instance.ForceSpawnTemplate({ template: "raw_template" })
        const children = result as unknown as { plank?: { raw?: unknown }[] }
        expect(children.plank?.map(plank => plank.raw)).toEqual(planks.map(asEntity))
    })

    test("ForceSpawnTemplate treats an empty spawn result as a failure", () => {
        const template = new FakePointTemplate("empty_template", "point_template")
        template.spawnResult = []
        entities.push(template)
        expect(Instance.ForceSpawnTemplate({ template: "empty_template" })).toBeUndefined()
    })

    test("ForceSpawnTemplate returns undefined for a missing template", () => {
        const result = Instance.ForceSpawnTemplate({ template: "nope" })
        expect(result).toBeUndefined()
    })
})

describe("native methods reached through a wrapper", () => {
    test("entities they return are wrapped, so vectors on those are Vec3/Euler", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        entities.push(pawn)
        const player = Instance.FindEntityByClass("player")
        if (!player) throw new Error("player not found")

        const camera = player.GetCustomCamera()
        expect(camera).toBeInstanceOf(TypedEntity)
        expect(camera.raw).toBe(asEntity(pawn.camera))
        expect(camera.GetAbsOrigin()).toBeInstanceOf(Vec3)
        expect(camera.GetAbsOrigin()).toEqual(new Vec3(1, 2, 3))
        // the same camera comes back as the same wrapper
        expect(player.GetCustomCamera()).toBe(camera)
    })

    test("vectors and angles they return are converted", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        entities.push(pawn)
        const player = Instance.FindEntityByClass("player")
        if (!player) throw new Error("player not found")
        // TypedEntity's own conversions
        expect(player.GetEyeAngles()).toBeInstanceOf(Euler)
        expect(player.GetEyePosition()).toEqual(new Vec3(7, 8, 9))
        // plain values pass through
        expect(player.GetPlayerSlot()).toBe(3)
    })

    test("arrays of entities they return are wrapped element-wise", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        const weapons = (wrap(asEntity(pawn)) as unknown as { GetWeapons: () => { raw?: unknown }[] }).GetWeapons()
        expect(weapons).toHaveLength(2)
        expect(weapons.every(weapon => weapon instanceof TypedEntity)).toBe(true)
        expect(weapons.map(weapon => weapon.raw)).toEqual(pawn.weapons.map(asEntity))
    })

    test("wrappers passed into them are unwrapped, including inside a config object", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        const weapon = new FakeEntity("ak", "weapon_ak47")
        const wrappedPawn = wrap(asEntity(pawn)) as unknown as { DropWeapon: (target: unknown) => void }
        wrappedPawn.DropWeapon(wrap(asEntity(weapon)))
        wrappedPawn.DropWeapon({ followEntity: wrap(asEntity(weapon)), offset: new Vec3(1, 2, 3) })
        expect(fired[0]?.value).toBe(asEntity(weapon))
        expect(fired[1]?.value).toEqual({ followEntity: asEntity(weapon), offset: new Vec3(1, 2, 3) })
    })

    test("wrapping a wrapper returns the same wrapper", () => {
        const entity = asEntity(new FakeEntity("door_1", "func_door"))
        const wrapped = wrap(entity)
        expect(Instance.Wrap(wrapped)).toBe(wrapped)
        expect(Instance.Wrap(entity)).toBe(wrapped)
    })

    test("trace hits are wrapped", () => {
        const wall = new FakeEntity("wall", "func_brush")
        traceState.hitEntity = wall
        const pawn = new FakePlayerPawn("pawn", "player")
        const result = Instance.TracePlayer({ start: new Vec3(0, 0, 0), end: new Vec3(0, 0, 64), player: wrap(asEntity(pawn)) })
        expect(result.hitEntity).toBeInstanceOf(TypedEntity)
        expect(result.hitEntity?.raw).toBe(asEntity(wall))
    })
})

describe("entity movement", () => {
    test("Move() uses the native Move and converts angles to a QAngle", () => {
        const entity = asEntity(new FakeEntity("mover"))
        wrap(entity).Move({ position: new Vec3(1, 2, 3), angles: new Euler(0, 90, 0) })
        expect(fired).toEqual([
            {
                input: "__nativeMove",
                target: entity,
                value: { position: new Vec3(1, 2, 3), angles: { pitch: 0, yaw: 90, roll: 0 }, velocity: undefined, angularVelocity: undefined }
            }
        ])
    })

    test('Move() accepts a "pitch yaw roll" string like Teleport does', () => {
        const entity = asEntity(new FakeEntity("mover"))
        wrap(entity).Move({ angles: "0 45 0" })
        expect(fired.at(0)?.value).toEqual({ position: undefined, angles: { pitch: 0, yaw: 45, roll: 0 }, velocity: undefined, angularVelocity: undefined })
    })

    test("GetMoveType/SetMoveType forward to the native entity", () => {
        const entity = asEntity(new FakeEntity("mover"))
        const wrapped = wrap(entity)
        wrapped.SetMoveType(4)
        expect(fired).toEqual([{ input: "__nativeSetMoveType", target: entity, value: 4 }])
        expect(wrapped.GetMoveType()).toBe(4)
    })
})

describe("native Entity compatibility", () => {
    test("an FGD entity interface can be passed where a native Entity is expected", () => {
        const takesNativeEntity = (entity: Entity) => entity.GetEntityName()
        // What `Instance.FindEntitiesByName("graveyard_tomb")` hands back: the FGD interface for the
        // classname the vmap gives that name. It has to satisfy plain `Entity` params in user code.
        const fromMap = wrap(asEntity(new FakeEntity("graveyard_tomb"))) as unknown as InfoTarget
        const native: Entity = fromMap
        expect(takesNativeEntity(native)).toBe("graveyard_tomb")
    })

    test("GetLocalVelcoity mirrors the deprecated native spelling", () => {
        expect(wrap(asEntity(new FakeEntity("mover"))).GetLocalVelcoity()).toEqual(new Vec3(4, 5, 6))
    })

    test("the deprecated positional Teleport overload forwards to the native Teleport", () => {
        const entity = asEntity(new FakeEntity("tp"))
        wrap(entity).Teleport({ x: 1, y: 2, z: 3 }, { pitch: 0, yaw: 90, roll: 0 }, null)
        expect(fired).toEqual([
            {
                input: "__nativeTeleport",
                target: entity,
                value: { position: { x: 1, y: 2, z: 3 }, angles: { pitch: 0, yaw: 90, roll: 0 }, velocity: undefined }
            }
        ])
    })

    test("the object Teleport form is unaffected by the positional overload", () => {
        const entity = asEntity(new FakeEntity("tp"))
        wrap(entity).Teleport({ position: new Vec3(1, 2, 3), angles: "0 45 0" })
        expect(fired).toEqual([
            {
                input: "__nativeTeleport",
                target: entity,
                value: { position: new Vec3(1, 2, 3), angles: { pitch: 0, yaw: 45, roll: 0 }, velocity: undefined, angularVelocity: undefined }
            }
        ])
    })

    test("Teleport() with no arguments still fires the Teleport input", () => {
        const entity = asEntity(new FakeEntity("tp", "point_teleport"))
        wrap(entity).Teleport(undefined, { delay: 2 })
        expect(fired).toEqual([{ target: entity, input: "Teleport", value: undefined, caller: undefined, activator: undefined, delay: 2 }])
    })
})

describe("new cs_script APIs", () => {
    test("Delay forwards to the native Delay and resolves", async () => {
        await Instance.Delay(2.5)
        expect(fired).toEqual([{ input: "__delay", value: 2.5 }])
    })

    test("IsDedicatedServer forwards to the native call", () => {
        expect(Instance.IsDedicatedServer()).toBe(true)
    })

    test("TracePlayer unwraps the player and returns Vec3 results", () => {
        const pawn = new FakeEntity("player_1", "player")
        entities.push(pawn)
        const wrapped = Instance.FindEntityByClass("player")
        if (!wrapped) throw new Error("player not found")
        const result = Instance.TracePlayer({ start: new Vec3(0, 0, 0), end: new Vec3(0, 0, 64), player: wrapped, isDucked: true })
        expect(fired).toEqual([{ input: "__tracePlayer", target: pawn, value: true }])
        expect(result.end).toBeInstanceOf(Vec3)
        expect(result.normal).toBeInstanceOf(Vec3)
        expect(result.end.add(new Vec3(1, 0, 0)).x).toBe(2)
        expect(result.fraction).toBe(0.5)
    })

    test("SpawnGrenadeProjectile converts angles and returns a wrapped projectile", () => {
        const projectile = Instance.SpawnGrenadeProjectile({ type: 5, position: new Vec3(0, 0, 128), angles: new Euler(0, 90, 0) })
        expect(fired.at(0)?.input).toBe("__spawnGrenade")
        expect(fired.at(0)?.value).toEqual({
            type: 5,
            position: new Vec3(0, 0, 128),
            thrower: undefined,
            angles: { pitch: 0, yaw: 90, roll: 0 }
        })
        expect(projectile instanceof TypedEntity).toBe(true)
        expect(projectile.GetAbsOrigin()).toBeInstanceOf(Vec3)
    })

    test("OnGrenadeBounce converts the surface normal to a Vec3 and wraps the entities", () => {
        const projectile = new FakeEntity("nade", "hegrenade_projectile")
        const wall = new FakeEntity("wall", "func_brush")
        let seen: { projectile: { raw?: unknown }; hitEntity: { raw?: unknown }; normal: unknown; bounces: number } | undefined
        Instance.OnGrenadeBounce(event => {
            seen = event
        })
        emit("OnGrenadeBounce", { projectile, hitEntity: wall, normal: { x: 0, y: 0, z: 1 }, bounces: 2 })
        expect(seen?.normal).toBeInstanceOf(Vec3)
        expect(seen?.bounces).toBe(2)
        expect(seen?.projectile).toBeInstanceOf(TypedEntity)
        expect(seen?.projectile.raw).toBe(asEntity(projectile))
        expect(seen?.hitEntity.raw).toBe(asEntity(wall))
    })

    test("OnCustomHudClicked wraps the player and layout and passes the button id through", () => {
        const layout = new FakeCustomHudLayout("welcome_layout", "custom_hud_layout")
        const player = new FakeEntity("controller", "cs_player_controller")
        let seen: { player: { raw?: unknown }; layout: { raw?: unknown }; buttonId: string } | undefined
        Instance.OnCustomHudClicked(event => {
            seen = event
        })
        emit("OnCustomHudClicked", { player, layout, buttonId: "play_button" })
        expect(seen?.buttonId).toBe("play_button")
        expect(seen?.layout).toBeInstanceOf(TypedEntity)
        expect(seen?.layout.raw).toBe(asEntity(layout))
        expect(seen?.player.raw).toBe(asEntity(player))
    })

    test("player events hand out wrapped pawns, with optional entities left undefined", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        const attacker = new FakePlayerPawn("attacker", "player")
        let jumped: { player: { raw?: unknown } } | undefined
        let killed: { player: { raw?: unknown }; attacker?: { raw?: unknown }; weapon?: unknown } | undefined
        Instance.OnPlayerJump(event => {
            jumped = event
        })
        Instance.OnPlayerKill(event => {
            killed = event
        })
        emit("OnPlayerJump", { player: pawn })
        emit("OnPlayerKill", { player: pawn, attacker, weapon: undefined })
        expect(jumped?.player).toBeInstanceOf(TypedEntity)
        expect(jumped?.player.raw).toBe(asEntity(pawn))
        expect(killed?.attacker?.raw).toBe(asEntity(attacker))
        expect(killed?.weapon).toBeUndefined()
    })

    test("GetPlayerController returns a wrapper whose GetPlayerPawn result is wrapped too", () => {
        const pawn = new FakePlayerPawn("pawn", "player")
        const controller = Object.assign(new FakeEntity("controller", "cs_player_controller"), { GetPlayerPawn: () => pawn })
        controllers.push(controller)

        const found = Instance.GetPlayerController(0)
        expect(found).toBeInstanceOf(TypedEntity)
        const foundPawn = found?.GetPlayerPawn()
        expect(foundPawn).toBeInstanceOf(TypedEntity)
        expect(foundPawn?.raw).toBe(asEntity(pawn))
        expect(Instance.GetPlayerController(1)).toBeUndefined()
        expect(Instance.GetAllPlayerControllers()).toHaveLength(1)
    })

    test("a wrapped custom_hud_layout still exposes the native layout methods", () => {
        const layout = new FakeCustomHudLayout("welcome_layout", "custom_hud_layout")
        entities.push(layout)
        const found = Instance.FindEntityByClass("custom_hud_layout")
        if (!found) throw new Error("layout not found")
        found.SetHasClass("dialog", "Dismissed", false)
        found.SetInputCaptureEnabled(0, true)
        expect(fired).toEqual([
            { input: "__setHasClass", target: layout, value: ["dialog", "Dismissed", false] },
            { input: "__setInputCaptureEnabled", target: layout, value: [0, true] }
        ])
    })
})
