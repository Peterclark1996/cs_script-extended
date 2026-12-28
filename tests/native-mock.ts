/** A minimal fake of the cs_script/point_script module for unit tests. */
import type { Entity } from "cs_script/point_script"

export interface FireRecord {
    target?: unknown
    name?: string
    input: string
    value?: unknown
    caller?: unknown
    activator?: unknown
    delay?: number
}

export const fired: FireRecord[] = []

/** Stands in for the native `Entity` class, so `instanceof Entity` works on fakes once the module is mocked. */
export class StubEntity {}

export class FakeEntity extends StubEntity {
    private moveType = 1
    constructor(
        private readonly name: string,
        private readonly classname: string = "info_target"
    ) {
        super()
    }
    IsValid() {
        return true
    }
    GetEntityName() {
        return this.name
    }
    GetClassName() {
        return this.classname
    }
    GetAbsOrigin() {
        return { x: 1, y: 2, z: 3 }
    }
    GetAbsAngles() {
        return { pitch: 10, yaw: 20, roll: 30 }
    }
    GetLocalVelocity() {
        return { x: 4, y: 5, z: 6 }
    }
    GetHealth() {
        return 100
    }
    SetHealth(health: number) {
        fired.push({ input: "__nativeSetHealth", target: this, value: health })
    }
    Teleport(values: unknown) {
        fired.push({ input: "__nativeTeleport", target: this, value: values })
    }
    Move(values: unknown) {
        fired.push({ input: "__nativeMove", target: this, value: values })
    }
    GetMoveType() {
        return this.moveType
    }
    SetMoveType(moveType: number) {
        this.moveType = moveType
        fired.push({ input: "__nativeSetMoveType", target: this, value: moveType })
    }
    Kill() {
        fired.push({ input: "__nativeKill", target: this })
    }
    FireInput(config: Omit<FireRecord, "target" | "name">) {
        fired.push({ target: this, ...config })
    }
}

/** Stands in for the native `BaseModelEntity` class: a fake entity that `instanceof BaseModelEntity` accepts. */
export class StubBaseModelEntity extends FakeEntity {}

/**
 * Present a test fake as a native Entity. The runtime only ever calls the methods
 * the individual test exercises, so the narrowing cast is confined to this helper.
 */
export const asEntity = (fake: FakeEntity): Entity => fake as unknown as Entity

export class FakePointTemplate extends FakeEntity {
    spawnResult: FakeEntity[] = []
    lastSpawnArgs: unknown[] = []
    ForceSpawn(...args: unknown[]) {
        this.lastSpawnArgs = args
        return this.spawnResult
    }
}

/** A pawn-shaped fake: the entity-returning, vector-returning and entity-taking natives the wrapper must convert. */
export class FakePlayerPawn extends FakeEntity {
    readonly camera = new FakeEntity("camera", "custom_player_camera")
    readonly weapons = [new FakeEntity("ak", "weapon_ak47"), new FakeEntity("knife", "weapon_knife")]
    hostage: FakeEntity | undefined
    GetCustomCamera() {
        return this.camera
    }
    GetWeapons() {
        return this.weapons
    }
    GetHostage() {
        return this.hostage
    }
    GetEyeAngles() {
        return { pitch: 1, yaw: 2, roll: 3 }
    }
    GetEyePosition() {
        return { x: 7, y: 8, z: 9 }
    }
    GetPlayerSlot() {
        return 3
    }
    DropWeapon(target: unknown) {
        fired.push({ input: "__dropWeapon", target: this, value: target })
    }
}

export class FakeCustomHudLayout extends FakeEntity {
    SetHasClass(panelId: string, className: string, hasClass?: boolean) {
        fired.push({ input: "__setHasClass", target: this, value: [panelId, className, hasClass] })
    }
    SetInputCaptureEnabled(playerSlot: number, enabled: boolean) {
        fired.push({ input: "__setInputCaptureEnabled", target: this, value: [playerSlot, enabled] })
    }
}

export const entities: FakeEntity[] = []
export const controllers: FakeEntity[] = []
/** What the fake traces report as hit; reset between tests. */
export const traceState: { hitEntity: FakeEntity | undefined } = { hitEntity: undefined }
/** The values the fake `Console.GetConvar...` calls report, by convar name; reset between tests. */
export const convars = new Map<string, unknown>()

/** Callbacks registered through the fake `On...` event hooks, so tests can fire them. */
export const eventHandlers: Record<string, ((event: never) => void)[]> = {}

const registerHandler = (event: string, callback: (event: never) => void): void => {
    const existing = eventHandlers[event]
    if (existing) existing.push(callback)
    else eventHandlers[event] = [callback]
}

/** Fire every callback registered for an event, as the game would. */
export const emit = <T>(event: string, payload: T): void => {
    for (const callback of eventHandlers[event] ?? []) (callback as unknown as (event: T) => void)(payload)
}

/** A fake `On...` hook that records its callback under the hook's own name, for `emit`. */
const hook = (event: string) => (callback: (event: never) => void) => registerHandler(event, callback)

const HOOKS = [
    "OnBotControl",
    "OnCustomHudClicked",
    "OnGrenadeBounce",
    "OnHostageKill",
    "OnHostagePickUpAbort",
    "OnPlayerJump",
    "OnPlayerKill",
    "OnPlayerTeamChanged"
] as const

export const fakeNative = {
    ...(Object.fromEntries(HOOKS.map(event => [event, hook(event)])) as Record<(typeof HOOKS)[number], ReturnType<typeof hook>>),
    OnScriptInput: (name: string, callback: (event: never) => void) => registerHandler(`scriptInput:${name}`, callback),
    Delay: (delay: number) => {
        fired.push({ input: "__delay", value: delay })
        return Promise.resolve()
    },
    GetPlayerController: (slot: number) => controllers[slot],
    GetAllPlayerControllers: () => controllers,
    IsDedicatedServer: () => true,
    TracePlayer: (trace: { start: unknown; end?: unknown; player: unknown; isDucked?: boolean }) => {
        fired.push({ input: "__tracePlayer", target: trace.player, value: trace.isDucked })
        return {
            fraction: 0.5,
            end: { x: 1, y: 2, z: 3 },
            didHit: true,
            startedInSolid: false,
            normal: { x: 0, y: 0, z: 1 },
            hitEntity: traceState.hitEntity
        }
    },
    SpawnGrenadeProjectile: (config: Record<string, unknown>) => {
        fired.push({ input: "__spawnGrenade", value: config })
        return new FakeEntity("grenade", "hegrenade_projectile")
    },
    Precache: (config: unknown) => {
        fired.push({ input: "__precache", value: config })
        return { IsLoadedForAll: () => true }
    }
}

export const fakeEntities = {
    FindByName: (name: string) => entities.filter(entity => entity.GetEntityName() === name),
    FindByClass: (classname: string) => entities.filter(entity => entity.GetClassName() === classname),
    FireInput: (config: FireRecord) => {
        fired.push(config)
    },
    ConnectOutput: (config: { target: unknown; output: string; callback: (event: never) => void }) => {
        fired.push({ input: `__connect:${config.output}`, target: config.target })
        registerHandler(`output:${config.output}`, config.callback)
        return 42
    },
    DisconnectOutput: (connectionId: number) => {
        fired.push({ input: "__disconnect", value: connectionId })
    },
    Spawn: (configs: { classname: string; targetname?: string }[]) => {
        fired.push({ input: "__spawn", value: configs })
        return configs.map(config => new FakeEntity(config.targetname ?? "", config.classname))
    }
}

export const fakeConsole = {
    Log: (text: unknown) => {
        fired.push({ input: "__log", value: text })
    },
    GetConvarVector: (name: string) => convars.get(name),
    GetConvarQAngle: (name: string) => convars.get(name),
    ServerCommand: (command: string) => {
        fired.push({ input: "__serverCommand", value: command })
    }
}

export const fakeGameRules = {
    IsWarmupPeriod: () => true
}
