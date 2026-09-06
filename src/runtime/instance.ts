import { Euler, Vec3 } from "@s2ze/math"
import type {
    BombDefuseEvent,
    BombPlantEvent,
    ColorArg,
    CSGrenadeProjectileBase,
    CSGrenadeType,
    CSHitGroup,
    CSPlantedC4,
    CSPlayerController,
    CSPlayerPawn,
    CSRoundEndReason,
    CSWeaponAttackType,
    CSWeaponBase,
    CustomHudLayout,
    Entity,
    ModfiyPlayerDamageResult,
    ModifyPlayerDamageEvent,
    BulletTraceResult as NativeBulletTraceResult,
    GrenadeBounceEvent as NativeGrenadeBounceEvent,
    InputValue as NativeInputValue,
    PlayerTraceResult as NativePlayerTraceResult,
    SpawnGrenadeProjectileConfig as NativeSpawnGrenadeProjectileConfig,
    TraceResult as NativeTraceResult,
    PointTemplate
} from "cs_script/point_script"
import { Instance as Native } from "cs_script/point_script"
import type { EntityClassName } from "../generated/entities.js"
import type {
    EntityNameArg,
    InputNamesForName,
    InputNamesOf,
    NativeClassForClassName,
    OutputNamesOf,
    SpawnedTemplate,
    TemplateNameArg,
    WrappedEntityForClass,
    WrappedEntityForName
} from "./registry.js"
import {
    type AngleInput,
    type FireParams,
    type InputValue,
    TypedEntity,
    toNativeInputValue,
    toQAngle,
    unwrap,
    type VectorInput,
    type WrappedNative,
    wrap
} from "./typed-entity.js"

/**
 * An entity classname: FGD classnames are suggested, but any string is allowed.
 *
 * Classnames that only exist at runtime (`player`, `planted_c4`, the grenade projectiles) are
 * suggested too, because the framework knows which native class backs each of them.
 */
export type EntityClassArg = EntityClassName | keyof NativeClassForClassName | (string & {})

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

/**
 * A player pawn: the native `CSPlayerPawn`, or any wrapper around one -
 * `Instance.Wrap(pawn)` and `Instance.FindEntitiesByClass("player")` both qualify.
 */
export type PlayerPawnArg = CSPlayerPawn | TypedEntity<CSPlayerPawn> | WrappedEntityForClass<"player">

export interface BulletTraceConfig {
    start: VectorInput
    end: VectorInput
    /** The player shooting the bullet. Acts as `ignoreEnt` for traces. */
    shooter: PlayerPawnArg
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

export interface PlayerTraceConfig {
    start: VectorInput
    /** Leave undefined to just test whether `start` is a valid position for the player. */
    end?: VectorInput
    /** The player moving. Determines the hull size and which players are collided with. */
    player: PlayerPawnArg
    /** Trace with a ducked hull. Defaults to the player's current `IsDucked()` value. */
    isDucked?: boolean
}

export interface PlayerTraceResult {
    fraction: number
    end: Vec3
    didHit: boolean
    startedInSolid: boolean
    normal: Vec3
    hitEntity?: Entity
}

export interface GrenadeBounceEvent {
    projectile: CSGrenadeProjectileBase
    hitEntity: Entity
    /** The surface normal at the point of impact. */
    normal: Vec3
    /** @deprecated Valve will remove this field in a future update. */
    bounces: number
}

interface SpawnGrenadeProjectileCommon {
    type: CSGrenadeType
    /** @default { pitch: 0, yaw: 0, roll: 0 } */
    angles?: AngleInput
}

/** Spawn a grenade attributed to a player - it damages, blinds and scores like one they threw. */
export interface SpawnGrenadeProjectileFromPlayer extends SpawnGrenadeProjectileCommon {
    thrower: PlayerPawnArg
    /** Fraction of a full-strength throw. @default 1 */
    throwStrength?: number
    /** Defaults to the thrower's throw position. */
    position?: VectorInput
    /** Defaults to the thrower's throw velocity. */
    velocity?: VectorInput
    /** @default { x: 600, y: random(-1200, 1200), z: 0 } */
    angularVelocity?: VectorInput
}

/** Spawn an ownerless grenade. `position` is required because there is no thrower to spawn it from. */
export interface SpawnGrenadeProjectileFromWorld extends SpawnGrenadeProjectileCommon {
    thrower?: undefined
    position: VectorInput
    /** @default { x: 0, y: 0, z: 0 } */
    velocity?: VectorInput
    /** @default { x: 0, y: 0, z: 0 } */
    angularVelocity?: VectorInput
}

export type SpawnGrenadeProjectileConfig = SpawnGrenadeProjectileFromPlayer | SpawnGrenadeProjectileFromWorld

export interface ForceSpawnTemplateParams<T extends TemplateNameArg> {
    /** The targetname of a point_template in the map. */
    template: T
    origin?: VectorInput
    angles?: AngleInput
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

const convertPlayerTraceResult = (result: NativePlayerTraceResult): PlayerTraceResult => ({
    fraction: result.fraction,
    end: new Vec3(result.end),
    didHit: result.didHit,
    startedInSolid: result.startedInSolid,
    normal: new Vec3(result.normal),
    hitEntity: result.hitEntity
})

const convertBulletResult = (result: NativeBulletTraceResult): BulletTraceResult => ({
    hitEntity: result.hitEntity,
    damage: result.damage,
    position: new Vec3(result.position),
    hitGroup: result.hitGroup
})

/**
 * Wrap an entity as the class the registry says it is.
 *
 * The target type is always a conditional type over a type parameter, which TypeScript cannot
 * relate to the wrapper's declared type, so the cast is confined to this one helper.
 */
const wrapAs = <T>(entity: Entity): T => wrap(entity) as unknown as T

/** Get the native entity out of a wrapper-or-entity value whose static type is a type parameter. */
const toRawEntity = (target: Entity | TypedEntity): Entity => (target instanceof TypedEntity ? target.raw : target)

/**
 * Get the native pawn out of a PlayerPawnArg. A wrapper only knows it holds some Entity, so the
 * pawn type is asserted here - PlayerPawnArg already restricts callers to pawn-shaped values.
 */
const toPlayerPawn = (player: PlayerPawnArg): CSPlayerPawn => (player instanceof TypedEntity ? player.raw : player) as CSPlayerPawn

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
    /**
     * Resolves after `delay` seconds, on the nearest tick.
     * ```ts
     * Instance.OnRoundStart(async () => {
     *     await Instance.Delay(3)
     *     Instance.Msg("three seconds into the round")
     * })
     * ```
     */
    Delay(delay: number): Promise<void> {
        return Native.Delay(delay)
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
    /** Called when a player starts planting their c4. */
    OnBombPlantStart(callback: (event: { planter: CSPlayerPawn }) => void): void {
        Native.OnBombPlantStart(callback)
    }
    /** Called when a player aborts planting their c4. */
    OnBombPlantAbort(callback: (event: { planter: CSPlayerPawn }) => void): void {
        Native.OnBombPlantAbort(callback)
    }
    /** Called when a player plants their c4. */
    OnBombPlant(callback: (event: BombPlantEvent) => void): void {
        Native.OnBombPlant(callback)
    }
    /** Called when a player starts defusing a c4. */
    OnBombDefuseStart(callback: (event: { plantedC4: CSPlantedC4 }) => void): void {
        Native.OnBombDefuseStart(callback)
    }
    /** Called when a player aborts defusing a c4. */
    OnBombDefuseAbort(callback: (event: { plantedC4: CSPlantedC4 }) => void): void {
        Native.OnBombDefuseAbort(callback)
    }
    /** Called when a player defuses a c4. */
    OnBombDefuse(callback: (event: BombDefuseEvent) => void): void {
        Native.OnBombDefuse(callback)
    }
    /** Called when a c4 explodes. */
    OnBombExplode(callback: (event: { plantedC4: CSPlantedC4 }) => void): void {
        Native.OnBombExplode(callback)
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
    /** Called when a player sends a chat message. `team` matches the player's team if the message was sent to team chat. */
    OnPlayerChat(callback: (event: { player?: CSPlayerController; text: string; team: number }) => void): void {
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
    /** Called when a bullet hits a surface. A penetrating bullet fires this once per impact. */
    OnBulletImpact(callback: (event: { weapon: CSWeaponBase; position: Vec3; hitEntity?: Entity }) => void): void {
        Native.OnBulletImpact(event => callback({ weapon: event.weapon, position: new Vec3(event.position), hitEntity: event.hitEntity }))
    }
    /** Called when a weapon is dropped. */
    OnWeaponDrop(callback: (event: { weapon: CSWeaponBase; dropper: CSPlayerPawn }) => void): void {
        Native.OnWeaponDrop(callback)
    }
    /** Called when a weapon is picked up. */
    OnWeaponPickup(callback: (event: { weapon: CSWeaponBase }) => void): void {
        Native.OnWeaponPickup(callback)
    }
    /** Called when a grenade is thrown. `projectile` is the newly created grenade projectile. */
    OnGrenadeThrow(callback: (event: { weapon: CSWeaponBase; projectile: CSGrenadeProjectileBase }) => void): void {
        Native.OnGrenadeThrow(callback)
    }
    /** Called when a grenade bounces. `normal` is the normal of the surface it bounced off. */
    OnGrenadeBounce(callback: (event: GrenadeBounceEvent) => void): void {
        Native.OnGrenadeBounce((event: NativeGrenadeBounceEvent) =>
            callback({ projectile: event.projectile, hitEntity: event.hitEntity, normal: new Vec3(event.normal), bounces: event.bounces })
        )
    }
    /** Called when a knife attacks, even if it misses. */
    OnKnifeAttack(callback: (event: { weapon: CSWeaponBase; attackType: CSWeaponAttackType }) => void): void {
        Native.OnKnifeAttack(callback)
    }
    /**
     * Called when a `<Button>` in a `custom_hud_layout` is clicked - `buttonId` is the button's `id` attribute.
     * Only fires while that layout is capturing the player's input (see `SetInputCaptureEnabled`).
     */
    OnCustomHudClicked(callback: (event: { player: CSPlayerController; layout: CustomHudLayout; buttonId: string }) => void): void {
        Native.OnCustomHudClicked(callback)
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
        return found ? wrapAs<WrappedEntityForName<N>>(found) : undefined
    }
    /** Find all entities matching the specified name. Names (and result types) come from your vmaps. */
    FindEntitiesByName<N extends EntityNameArg>(name: N): WrappedEntityForName<N>[] {
        return Native.FindEntitiesByName(name).map(entity => wrapAs<WrappedEntityForName<N>>(entity))
    }
    /** Find the first entity of the specified class, as a typed entity with all of its inputs as methods. */
    FindEntityByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C> | undefined {
        const found = Native.FindEntityByClass(className)
        return found ? wrapAs<WrappedEntityForClass<C>>(found) : undefined
    }
    /** Find all entities of the specified class, as typed entities with all of their inputs as methods. */
    FindEntitiesByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C>[] {
        return Native.FindEntitiesByClass(className).map(entity => wrapAs<WrappedEntityForClass<C>>(entity))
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
    /**
     * Trace a player's collision hull along a line, colliding exactly as that player would.
     * Omit `end` to just test whether `start` is a valid position for them.
     */
    TracePlayer(trace: PlayerTraceConfig): PlayerTraceResult {
        return convertPlayerTraceResult(Native.TracePlayer({ ...trace, player: toPlayerPawn(trace.player) }))
    }
    /** Trace as a bullet and detect hits and damage. */
    TraceBullet(trace: BulletTraceConfig): BulletTraceResult[] {
        return Native.TraceBullet({ ...trace, shooter: toPlayerPawn(trace.shooter) }).map(convertBulletResult)
    }

    // ------------------------------------------------------------- game info

    /** Get whether this is a dedicated server. */
    IsDedicatedServer(): boolean {
        return Native.IsDedicatedServer()
    }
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

    // -------------------------------------------------------------- grenades

    /**
     * Spawn a live grenade projectile.
     *
     * Pass a `thrower` to have it behave exactly like a grenade that player threw (damage, flash
     * and scoring are all attributed to them), or pass just a `position` for an ownerless one:
     * ```ts
     * Instance.SpawnGrenadeProjectile({ type: CSGrenadeType.SMOKE, position: new Vec3(0, 0, 128) })
     * ```
     */
    SpawnGrenadeProjectile(config: SpawnGrenadeProjectileConfig): WrappedNative<CSGrenadeProjectileBase> {
        const { thrower, angles, ...rest } = config
        // The native config is a union TypeScript cannot follow through the spread, so it is
        // asserted once here - the two branches are already enforced by the config types above.
        const nativeConfig = {
            ...rest,
            thrower: thrower === undefined ? undefined : toPlayerPawn(thrower),
            angles: toQAngle(angles)
        } as NativeSpawnGrenadeProjectileConfig
        return wrap(Native.SpawnGrenadeProjectile(nativeConfig))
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
        const found = Native.FindEntityByName(params.template)
        if (!found) {
            Native.Msg(`[cs_script-extended] ForceSpawnTemplate: point_template "${params.template}" was not found in the map`)
            return undefined
        }
        if (found.GetClassName() !== "point_template") {
            Native.Msg(`[cs_script-extended] ForceSpawnTemplate: entity "${params.template}" is a ${found.GetClassName()}, not a point_template`)
            return undefined
        }
        const template = found as PointTemplate
        const spawned = template.ForceSpawn(params.origin, toQAngle(params.angles))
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

    /**
     * Wrap a native entity in its typed wrapper (cached: wrapping the same entity twice returns the same object).
     *
     * The wrapper keeps every method of the native class - so a wrapped `CSPlayerPawn` still has
     * `GetCamera()` and a wrapped `CustomHudLayout` still has `SetHasClass()` - and adds entity I/O
     * and `Vec3`/`Euler` results on top.
     */
    Wrap<TRaw extends Entity>(entity: TRaw): WrappedNative<TRaw> {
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
