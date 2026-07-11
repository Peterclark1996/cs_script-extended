/** A minimal fake of the cs_script/point_script module for unit tests. */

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
    GetHealth() {
        return 100
    }
    Kill() {
        fired.push({ input: "__nativeKill", target: this })
    }
}

export class FakePointTemplate extends FakeEntity {
    spawnResult: FakeEntity[] = []
    lastSpawnArgs: unknown[] = []
    ForceSpawn(...args: unknown[]) {
        this.lastSpawnArgs = args
        return this.spawnResult
    }
}

export const entities: FakeEntity[] = []

export const fakeNative = {
    Msg: (_text: unknown) => {},
    EntFireAtTarget: (config: Record<string, unknown>) => {
        fired.push({ ...config, input: config["input"] as string })
    },
    EntFireAtName: (config: Record<string, unknown>) => {
        fired.push({ ...config, input: config["input"] as string })
    },
    ConnectOutput: (target: unknown, output: string, _callback: unknown) => {
        fired.push({ input: `__connect:${output}`, target })
        return 42
    },
    FindEntityByName: (name: string) => entities.find(entity => entity.GetEntityName() === name),
    FindEntitiesByName: (name: string) => entities.filter(entity => entity.GetEntityName() === name),
    FindEntityByClass: (classname: string) => entities.find(entity => entity.GetClassName() === classname),
    FindEntitiesByClass: (classname: string) => entities.filter(entity => entity.GetClassName() === classname)
}
