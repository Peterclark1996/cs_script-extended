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

export class FakeEntity {
    private moveType = 1
    constructor(
        private readonly name: string,
        private readonly classname: string = "info_target"
    ) {}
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
}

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

export class FakeCustomHudLayout extends FakeEntity {
    SetHasClass(panelId: string, className: string, hasClass?: boolean) {
        fired.push({ input: "__setHasClass", target: this, value: [panelId, className, hasClass] })
    }
    SetInputCaptureEnabled(playerSlot: number, enabled: boolean) {
        fired.push({ input: "__setInputCaptureEnabled", target: this, value: [playerSlot, enabled] })
    }
}

export const entities: FakeEntity[] = []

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

export const fakeNative = {
    Msg: (_text: unknown) => {},
    Delay: (delay: number) => {
        fired.push({ input: "__delay", value: delay })
        return Promise.resolve()
    },
    EntFireAtTarget: (config: FireRecord) => {
        fired.push(config)
    },
    EntFireAtName: (config: FireRecord) => {
        fired.push(config)
    },
    ConnectOutput: (target: unknown, output: string, _callback: unknown) => {
        fired.push({ input: `__connect:${output}`, target })
        return 42
    },
    FindEntityByName: (name: string) => entities.find(entity => entity.GetEntityName() === name),
    FindEntitiesByName: (name: string) => entities.filter(entity => entity.GetEntityName() === name),
    FindEntityByClass: (classname: string) => entities.find(entity => entity.GetClassName() === classname),
    FindEntitiesByClass: (classname: string) => entities.filter(entity => entity.GetClassName() === classname),
    IsDedicatedServer: () => true,
    TracePlayer: (trace: { start: unknown; end?: unknown; player: unknown; isDucked?: boolean }) => {
        fired.push({ input: "__tracePlayer", target: trace.player, value: trace.isDucked })
        return {
            fraction: 0.5,
            end: { x: 1, y: 2, z: 3 },
            didHit: true,
            startedInSolid: false,
            normal: { x: 0, y: 0, z: 1 },
            hitEntity: undefined
        }
    },
    SpawnGrenadeProjectile: (config: Record<string, unknown>) => {
        fired.push({ input: "__spawnGrenade", value: config })
        return new FakeEntity("grenade", "hegrenade_projectile")
    },
    OnGrenadeBounce: (callback: (event: never) => void) => registerHandler("OnGrenadeBounce", callback),
    OnCustomHudClicked: (callback: (event: never) => void) => registerHandler("OnCustomHudClicked", callback)
}
