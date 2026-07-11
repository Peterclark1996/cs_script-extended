import { Euler, Vec3 } from "@s2ze/math"
import type {
    ColorArg,
    CSHitGroup,
    CSPlayerController,
    CSPlayerPawn,
    CSRoundEndReason,
    CSWeaponAttackType,
    CSWeaponBase,
    Entity,
    ModfiyPlayerDamageResult,
    ModifyPlayerDamageEvent,
    BulletTraceResult as NativeBulletTraceResult,
    InputValue as NativeInputValue,
    TraceResult as NativeTraceResult,
    PointTemplate
} from "cs_script/point_script"
import { Instance as Native } from "cs_script/point_script"
import type { EntityClassName } from "../generated/entities.js"
import type {
    EntityNameArg,
    InputNamesForName,
    InputNamesOf,
    OutputNamesOf,
    SpawnedTemplate,
    TemplateNameArg,
    WrappedEntityForClass,
    WrappedEntityForName
} from "./registry.js"
import {
    type AngleInput,
    type AnyEntity,
    type FireParams,
    type InputValue,
    TypedEntity,
    toNativeInputValue,
    toQAngle,
    unwrap,
    type VectorInput,
    wrap
} from "./typed-entity.js"

/** An entity classname: FGD classnames are suggested, but any string is allowed. */
export type EntityClassArg = EntityClassName | (string & {})

export interface EntFireAtNameConfig<N extends EntityNameArg> extends FireParams {
    name: N
    input: InputNamesForName<N> | (string & {})
    value?: InputValue
}

export interface EntFireAtTargetConfig<T extends Entity | TypedEntity> extends FireParams {
    target: T
    input: InputNamesOf<T> | (string & {})
    value?: InputValue
}

export interface TraceConfig {
    start: VectorInput
    end: VectorInput
    /** Specify entities to not trace against. */
    ignoreEntity?: Entity | TypedEntity | (Entity | TypedEntity)[]
    ignorePlayers?: boolean
    /** Trace against hitboxes instead of the larger collision shape for entities with hitboxes (eg. players). */
    traceHitboxes?: boolean
}

export interface TraceResult {
    fraction: number
    end: Vec3
    didHit: boolean
    startedInSolid: boolean
    normal: Vec3
    hitEntity?: Entity
    hitGroup?: CSHitGroup
}

export interface BulletTraceConfig {
    start: VectorInput
    end: VectorInput
    /** The player shooting the bullet. Acts as `ignoreEnt` for traces. */
    shooter: CSPlayerPawn | TypedEntity<CSPlayerPawn>
    /** The starting damage value of the bullet. @default 100 */
    damage?: number
    /** The exponential damage drop off constant from traveling through air. @default .85 */
    rangeModifier?: number
    /** The power to maintain damage during penetration. @default 1 */
    penetration?: number
}

export interface BulletTraceResult {
    hitEntity: Entity
    damage: number
    position: Vec3
    hitGroup: CSHitGroup
}

export interface ForceSpawnTemplateParams<T extends TemplateNameArg> {
    /** The targetname of a point_template in the map. */
    template: T
    origin?: VectorInput
    angle?: AngleInput
}

const convertTraceResult = (result: NativeTraceResult): TraceResult => ({
    fraction: result.fraction,
    end: new Vec3(result.end),
    didHit: result.didHit,
    startedInSolid: result.startedInSolid,
    normal: new Vec3(result.normal),
    hitEntity: result.hitEntity,
    hitGroup: result.hitGroup
})

const convertBulletResult = (result: NativeBulletTraceResult): BulletTraceResult => ({
    hitEntity: result.hitEntity,
    damage: result.damage,
    position: new Vec3(result.position),
    hitGroup: result.hitGroup
})

/** Get the native entity out of a wrapper-or-entity value whose static type is a type parameter. */
const toRawEntity = (target: Entity | TypedEntity): Entity => (target instanceof TypedEntity ? target.raw : target)

const unwrapIgnoreEntity = (value: TraceConfig["ignoreEntity"]): Entity | Entity[] | undefined => {
    if (value === undefined) return undefined
    if (Array.isArray(value)) return value.map(toRawEntity)
    return toRawEntity(value)
}

/** Strip the point_template name fixup suffix: "my_entity&0001" -> "my_entity". */
const stripTemplateSuffix = (name: string): string => {
    const index = name.indexOf("&")
    return index === -1 ? name : name.slice(0, index)
}

/**
 * The extended cs_script Instance.
 *
 * A drop-in replacement for `import { Instance } from "cs_script/point_script"` that adds:
 *  - `Vec3` / `Euler` from `@s2ze/math` for all vector/angle results
 *  - typed entity classes generated from the CS2 FGD (every input is a method)
 *  - entity/template names typed from your actual .vmap files
 *  - `ForceSpawnTemplate` for spawning point_templates with typed results
 *
 * The unmodified native instance is available as `Instance.native`.
 */
export class ExtendedInstance {
    /** The unmodified cs_script Instance. */
    readonly native = Native

    // ------------------------------------------------------------------ debug

    /** Log a message to the console. */
    Msg(text: unknown): void {
        Native.Msg(text)
    }
    /** Print some text to the game window. Only works in dev environments. */
    DebugScreenText(config: { text: unknown; x: number; y: number; duration?: number; color?: ColorArg }): void {
        Native.DebugScreenText(config)
    }
    /** Draw a line in the world. Only works in dev environments. */
    DebugLine(config: { start: VectorInput; end: VectorInput; duration?: number; color?: ColorArg }): void {
        Native.DebugLine(config)
    }
    /** Draw a wire sphere in the world. Only works in dev environments. */
    DebugSphere(config: { center: VectorInput; radius: number; duration?: number; color?: ColorArg }): void {
        Native.DebugSphere(config)
    }
    /** Draw an axis aligned box in the world. Only works in dev environments. */
    DebugBox(config: { mins: VectorInput; maxs: VectorInput; duration?: number; color?: ColorArg }): void {
        Native.DebugBox(config)
    }

    // ------------------------------------------------------------- lifecycle

    /** Called in Tools mode when the script is reloaded due to changes. */
    OnScriptReload<T>(config: { before?: () => T; after?: (memory: T) => void }): void {
        Native.OnScriptReload(config)
    }
    /** Writes save data associated with this workshop addon. */
    SetSaveData(data: string): void {
        Native.SetSaveData(data)
    }
    /** Retrieves the save data associated with this workshop addon. */
    GetSaveData(): string {
        return Native.GetSaveData()
    }
    /** Called at a specified time. Control when this is run using SetNextThink. */
    SetThink(callback: () => void): void {
        Native.SetThink(callback)
    }
    /** Set when the OnThink callback should next be run. */
    SetNextThink(time: number): void {
        Native.SetNextThink(time)
    }
    /** Queue up a callback to be invoked once, after all entities have executed their think functions this tick. */
    QueueAfterThinks(callback: () => void): void {
        Native.QueueAfterThinks(callback)
    }
    /** Called when the point_script entity is activated. */
    OnActivate(callback: () => void): void {
        Native.OnActivate(callback)
    }
    /** Called when input RunScriptInput is triggered on the point_script entity with a parameter value that matches name. */
    OnScriptInput(name: string, callback: (inputData: { caller?: Entity; activator?: Entity }) => void): void {
        Native.OnScriptInput(name, callback)
    }

    // ---------------------------------------------------------------- events

    /** Called when a client finishes the initial connection handshake with the server. */
    OnPlayerConnect(callback: (event: { player: CSPlayerController }) => void): void {
        Native.OnPlayerConnect(callback)
    }
    /** Called when a client finishes loading and is ready to spawn. */
    OnPlayerActivate(callback: (event: { player: CSPlayerController }) => void): void {
        Native.OnPlayerActivate(callback)
    }
    /** Called when a client disconnects from the server. */
    OnPlayerDisconnect(callback: (event: { playerSlot: number }) => void): void {
        Native.OnPlayerDisconnect(callback)
    }
    /** Called when a player respawns, changes team, or is placed back at spawn due to a round restart. */
    OnPlayerReset(callback: (event: { player: CSPlayerPawn }) => void): void {
        Native.OnPlayerReset(callback)
    }
    /** Called when a new round begins. */
    OnRoundStart(callback: () => void): void {
        Native.OnRoundStart(callback)
    }
    /** Called when a team wins a round. */
    OnRoundEnd(callback: (event: { winningTeam: number; reason: CSRoundEndReason }) => void): void {
        Native.OnRoundEnd(callback)
    }
    /** Called at the start of cleanup for a round restart. */
    OnBeginRoundRestart(callback: () => void): void {
        Native.OnBeginRoundRestart(callback)
    }
    /** Called when a player plants the c4. */
    OnBombPlant(callback: (event: { plantedC4: Entity; planter: CSPlayerPawn }) => void): void {
        Native.OnBombPlant(callback)
    }
    /** Called when a player defuses the c4. */
    OnBombDefuse(callback: (event: { plantedC4: Entity; defuser: CSPlayerPawn }) => void): void {
        Native.OnBombDefuse(callback)
    }
    /** Called immediately before a CSPlayerPawn takes damage to armor and health. */
    // biome-ignore lint/suspicious/noConfusingVoidType: mirrors the native cs_script callback signature, where returning nothing keeps the damage unchanged
    OnModifyPlayerDamage(callback: (event: ModifyPlayerDamageEvent) => ModfiyPlayerDamageResult | void): void {
        Native.OnModifyPlayerDamage(callback)
    }
    /** Called when a player has taken damage. */
    OnPlayerDamage(callback: (event: Parameters<Parameters<typeof Native.OnPlayerDamage>[0]>[0]) => void): void {
        Native.OnPlayerDamage(callback)
    }
    /** Called when a player dies. */
    OnPlayerKill(callback: (event: { player: CSPlayerPawn; inflictor?: Entity; attacker?: Entity; weapon?: CSWeaponBase }) => void): void {
        Native.OnPlayerKill(callback)
    }
    /** Called when a player jumps off the ground. */
    OnPlayerJump(callback: (event: { player: CSPlayerPawn }) => void): void {
        Native.OnPlayerJump(callback)
    }
    /** Called when a player hits the ground while falling. */
    OnPlayerLand(callback: (event: { player: CSPlayerPawn }) => void): void {
        Native.OnPlayerLand(callback)
    }
    /** Called when a player sends a chat message. */
    OnPlayerChat(callback: (event: { player: CSPlayerController | undefined; text: string; team: number }) => void): void {
        Native.OnPlayerChat(callback)
    }
    /** Called when a player pings a location. */
    OnPlayerPing(callback: (event: { player: CSPlayerController; position: Vec3 }) => void): void {
        Native.OnPlayerPing(event => callback({ player: event.player, position: new Vec3(event.position) }))
    }
    /** Called when a gun is reloaded. */
    OnGunReload(callback: (event: { weapon: CSWeaponBase }) => void): void {
        Native.OnGunReload(callback)
    }
    /** Called when a gun emits bullets. */
    OnGunFire(callback: (event: { weapon: CSWeaponBase }) => void): void {
        Native.OnGunFire(callback)
    }
    /** Called when a bullet hits a surface. */
    OnBulletImpact(callback: (event: { weapon: CSWeaponBase; position: Vec3; hitEntity: Entity }) => void): void {
        Native.OnBulletImpact(event => callback({ weapon: event.weapon, position: new Vec3(event.position), hitEntity: event.hitEntity }))
    }
    /** Called when a weapon is dropped. */
    OnWeaponDrop(callback: (event: { weapon: CSWeaponBase }) => void): void {
        Native.OnWeaponDrop(callback)
    }
    /** Called when a grenade is thrown. */
    OnGrenadeThrow(callback: (event: { weapon: CSWeaponBase; projectile: Entity }) => void): void {
        Native.OnGrenadeThrow(callback)
    }
    /** Called when a grenade bounces off a surface. */
    OnGrenadeBounce(callback: (event: { projectile: Entity; bounces: number }) => void): void {
        Native.OnGrenadeBounce(callback)
    }
    /** Called when a knife attacks, even if it misses. */
    OnKnifeAttack(callback: (event: { weapon: CSWeaponBase; attackType: CSWeaponAttackType }) => void): void {
        Native.OnKnifeAttack(callback)
    }

    // ------------------------------------------------------------ entity I/O

    /** Fire an input on all entities matching the specified name. Names from your vmaps are suggested. */
    EntFireAtName<N extends EntityNameArg>(config: EntFireAtNameConfig<N>): void {
        Native.EntFireAtName({
            name: config.name,
            input: config.input as string,
            value: toNativeInputValue(config.value),
            caller: unwrap(config.caller),
            activator: unwrap(config.activator),
            delay: config.delay
        })
    }
    /** Fire an input on the specified entity. Inputs are suggested based on the entity's class. */
    EntFireAtTarget<T extends Entity | TypedEntity>(config: EntFireAtTargetConfig<T>): void {
        Native.EntFireAtTarget({
            target: toRawEntity(config.target),
            input: config.input as string,
            value: toNativeInputValue(config.value),
            caller: unwrap(config.caller),
            activator: unwrap(config.activator),
            delay: config.delay
        })
    }
    /** Connect an output of an entity to a callback. For typed entities only the entity's actual FGD outputs are accepted (use `.raw` with `Instance.native.ConnectOutput` for dynamic outputs). */
    ConnectOutput<T extends Entity | TypedEntity>(
        target: T,
        output: OutputNamesOf<T>,
        callback: (inputData: { value?: NativeInputValue; caller?: Entity; activator?: Entity }) => unknown
    ): number | undefined {
        return Native.ConnectOutput(toRawEntity(target), output as string, callback)
    }
    /** Disconnect an output connection created with ConnectOutput. */
    DisconnectOutput(connectionId: number): void {
        Native.DisconnectOutput(connectionId)
    }

    // --------------------------------------------------------------- finding

    /** Find the first entity matching the specified name. Names (and result types) come from your vmaps. */
    FindEntityByName<N extends EntityNameArg>(name: N): WrappedEntityForName<N> | undefined {
        const found = Native.FindEntityByName(name)
        return found ? (wrap(found) as WrappedEntityForName<N>) : undefined
    }
    /** Find all entities matching the specified name. Names (and result types) come from your vmaps. */
    FindEntitiesByName<N extends EntityNameArg>(name: N): WrappedEntityForName<N>[] {
        return Native.FindEntitiesByName(name).map(entity => wrap(entity) as WrappedEntityForName<N>)
    }
    /** Find the first entity of the specified class, as a typed entity with all of its inputs as methods. */
    FindEntityByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C> | undefined {
        const found = Native.FindEntityByClass(className)
        return found ? (wrap(found) as WrappedEntityForClass<C>) : undefined
    }
    /** Find all entities of the specified class, as typed entities with all of their inputs as methods. */
    FindEntitiesByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C>[] {
        return Native.FindEntitiesByClass(className).map(entity => wrap(entity) as WrappedEntityForClass<C>)
    }
    /** Get the player controller in the given slot. */
    GetPlayerController(playerSlot: number): CSPlayerController | undefined {
        return Native.GetPlayerController(playerSlot)
    }
    /** Get all the player controllers. Includes disconnected players. */
    GetAllPlayerControllers(): CSPlayerController[] {
        return Native.GetAllPlayerControllers()
    }

    // ---------------------------------------------------------------- traces

    /** Trace a point along a line and detect collisions. */
    TraceLine(trace: TraceConfig): TraceResult {
        return convertTraceResult(Native.TraceLine({ ...trace, ignoreEntity: unwrapIgnoreEntity(trace.ignoreEntity) }))
    }
    /** Trace a sphere along a line and detect collisions. */
    TraceSphere(trace: { radius: number } & TraceConfig): TraceResult {
        return convertTraceResult(Native.TraceSphere({ ...trace, ignoreEntity: unwrapIgnoreEntity(trace.ignoreEntity) }))
    }
    /** Trace an axis aligned bounding box along a line and detect collisions. */
    TraceBox(trace: { mins: VectorInput; maxs: VectorInput } & TraceConfig): TraceResult {
        return convertTraceResult(Native.TraceBox({ ...trace, ignoreEntity: unwrapIgnoreEntity(trace.ignoreEntity) }))
    }
    /** Trace as a bullet and detect hits and damage. */
    TraceBullet(trace: BulletTraceConfig): BulletTraceResult[] {
        return Native.TraceBullet({ ...trace, shooter: unwrap(trace.shooter) }).map(convertBulletResult)
    }

    // ------------------------------------------------------------- game info

    /** Get the game time in seconds. */
    GetGameTime(): number {
        return Native.GetGameTime()
    }
    /** Get if the game is currently in a Warmup period. */
    IsWarmupPeriod(): boolean {
        return Native.IsWarmupPeriod()
    }
    /** Get if the game is currently in a Freeze period. */
    IsFreezePeriod(): boolean {
        return Native.IsFreezePeriod()
    }
    /** Get the current Game Type. */
    GetGameType(): number {
        return Native.GetGameType()
    }
    /** Get the current Game Mode. */
    GetGameMode(): number {
        return Native.GetGameMode()
    }
    /** Get the name of the current map. */
    GetMapName(): string {
        return Native.GetMapName()
    }
    /** Get the number of rounds played in the current game. */
    GetRoundsPlayed(): number {
        return Native.GetRoundsPlayed()
    }
    /** Get the time remaining in the current round in seconds. */
    GetRoundRemainingTime(): number {
        return Native.GetRoundRemainingTime()
    }
    /** Set the time remaining in the current round in seconds. */
    SetRoundRemainingTime(time: number): void {
        Native.SetRoundRemainingTime(time)
    }

    // ------------------------------------------------------------- commands

    /** Issue the specified command to the specified client. */
    ClientCommand(playerSlot: number, command: string): void {
        Native.ClientCommand(playerSlot, command)
    }
    /** Issue a command. */
    ServerCommand(command: string): void {
        Native.ServerCommand(command)
    }
    /** Creates a console command that will run the specified callback. Only works when sv_cheats is true. */
    RegisterCheatCommand(name: string, callback: (args: string) => void): void {
        Native.RegisterCheatCommand(name, callback)
    }

    // ------------------------------------------------------------- templates

    private templateCache = new Map<string, PointTemplate>()

    private findTemplate(name: string): PointTemplate | undefined {
        const cached = this.templateCache.get(name)
        if (cached?.IsValid()) return cached
        this.templateCache.delete(name)
        for (const entity of Native.FindEntitiesByClass("point_template")) {
            if (entity.GetEntityName() === name) {
                const template = entity as PointTemplate
                this.templateCache.set(name, template)
                return template
            }
        }
        return undefined
    }

    /**
     * Spawn a precached point_template by name.
     *
     * Template names from your vmaps are suggested, and the result contains each
     * spawned entity keyed by its (pre-fixup) targetname, fully typed from the map data:
     * ```ts
     * const spawned = Instance.ForceSpawnTemplate({ template: "my_template", origin })
     * if (spawned) {
     *     spawned.my_particle.Start()
     *     Instance.Msg(spawned.allEntities.length)
     * }
     * ```
     */
    ForceSpawnTemplate<T extends TemplateNameArg>(params: ForceSpawnTemplateParams<T>): SpawnedTemplate<T> | undefined {
        const template = this.findTemplate(params.template)
        if (!template) {
            Native.Msg(`[cs_script-extended] ForceSpawnTemplate: point_template "${params.template}" was not found in the map`)
            return undefined
        }
        const spawned = template.ForceSpawn(params.origin, toQAngle(params.angle))
        if (!spawned) {
            Native.Msg(`[cs_script-extended] ForceSpawnTemplate: "${params.template}" did not spawn any entities`)
            return undefined
        }
        const result: Record<string, unknown> & { allEntities: Entity[] } = { allEntities: spawned }
        for (const entity of spawned) {
            const baseName = stripTemplateSuffix(entity.GetEntityName())
            if (baseName !== "" && !(baseName in result)) result[baseName] = wrap(entity)
        }
        return result as SpawnedTemplate<T>
    }

    /** Wrap a native entity in its typed wrapper (cached: wrapping the same entity twice returns the same object). */
    Wrap<TRaw extends Entity>(entity: TRaw): AnyEntity {
        return wrap(entity)
    }
}

/**
 * The extended cs_script Instance. Use exactly like the native one:
 * ```ts
 * import { Instance } from "cs_script-extended"
 * ```
 */
export const Instance = new ExtendedInstance()

export { Euler, Vec3 }
