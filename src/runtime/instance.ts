import { Euler, Vec3 } from "@s2ze/math"
import type {
    ColorArg,
    CSGrenadeType,
    CSHitGroup,
    CSPlayerPawn,
    CSPrecache,
    CSRoundEndReason,
    CSTeamMoneyReason,
    CSWeaponAttackType,
    Entity,
    BombDefuseEvent as NativeBombDefuseEvent,
    BombPlantEvent as NativeBombPlantEvent,
    BulletTraceResult as NativeBulletTraceResult,
    GrenadeBounceEvent as NativeGrenadeBounceEvent,
    ModifyPlayerDamageEvent as NativeModifyPlayerDamageEvent,
    ModfiyPlayerDamageResult as NativeModifyPlayerDamageResult,
    PlayerDamageEvent as NativePlayerDamageEvent,
    PlayerTraceResult as NativePlayerTraceResult,
    SpawnGrenadeProjectileConfig as NativeSpawnGrenadeProjectileConfig,
    TraceResult as NativeTraceResult,
    PointTemplate
} from "cs_script/point_script"
import { Instance as Native, Entities as NativeEntities, GameRules as NativeGameRules } from "cs_script/point_script"
import { Console } from "./console.js"
import { Entities, type FireInputConfig } from "./entities.js"
import type {
    EntityClassArg,
    EntityNameArg,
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
    type GrenadeProjectile,
    type Hostage,
    type InputValue,
    type OutputCallbackData,
    type PlantedC4,
    type PlayerController,
    type PlayerPawn,
    TypedEntity,
    toNativeInputValue,
    toQAngle,
    toRawEntity,
    unwrap,
    type VectorInput,
    type Weapon,
    type Wrapped,
    type WrappedNative,
    wrap,
    wrapAs,
    wrapOptional
} from "./typed-entity.js"

/** @deprecated Valve moved `Instance.EntFireAtName` to `Entities.FireInput`; this is the same config as `FireInputConfig`. */
export type EntFireAtNameConfig<N extends EntityNameArg> = FireInputConfig<N>

/** @deprecated Valve moved `Instance.EntFireAtTarget` to `entity.FireInput`. */
export interface EntFireAtTargetConfig<T extends Entity | TypedEntity> extends FireParams {
    target: T
    input: InputNamesOf<T> | (string & {})
    value?: InputValue
}

export interface TraceConfig {
    start: VectorInput
    end: VectorInput
    /** Specify entities to not trace against. 0, 1 or 2 entities is equally fast; 3 or more is slower. */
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
    hitEntity?: AnyEntity
    hitGroup?: CSHitGroup
}

/**
 * A player pawn: the native `CSPlayerPawn`, or any wrapper around one -
 * `Instance.Wrap(pawn)` and `Entities.FindByClass("player")` both qualify.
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
    hitEntity: AnyEntity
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
    hitEntity?: AnyEntity
}

/**
 * A native event payload as the framework delivers it: every entity in it is wrapped and every
 * vector or angle is a `Vec3`/`Euler`. Optional fields stay optional.
 */
export type WrappedEvent<E> = { [K in keyof E]: Wrapped<E[K]> }

export type ModifyPlayerDamageEvent = WrappedEvent<NativeModifyPlayerDamageEvent>
export type PlayerDamageEvent = WrappedEvent<NativePlayerDamageEvent>
export type BombPlantEvent = WrappedEvent<NativeBombPlantEvent>
export type BombDefuseEvent = WrappedEvent<NativeBombDefuseEvent>

/** What an `OnModifyPlayerDamage` callback may return: `{ damage }`, `{ damageFlags }`, `{ abort: true }`... */
export type ModifyPlayerDamageResult = NativeModifyPlayerDamageResult

export interface GrenadeBounceEvent {
    projectile: GrenadeProjectile
    hitEntity: AnyEntity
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

/** What `Instance.Precache` takes. */
export interface PrecacheConfig {
    /** `.vmdl`, `.vpcf`, `.vmat` and `.vsnd` resources. */
    resources?: string[]
    /** Entity class names (or subclass names) whose resources to load. */
    entities?: EntityClassArg[]
}

export interface ForceSpawnTemplateParams<T extends TemplateNameArg> {
    /** The targetname of a point_template in the map. */
    template: T
    origin?: VectorInput
    angles?: AngleInput
    /** Log every entity the template spawned (class and name) and the keys the result was given. Handy when a child comes back `undefined`. */
    debug?: boolean
}

// Valve's names for the types above, so code written against "cs_script/point_script" keeps
// compiling when its import is switched over.

/** Valve's name for {@link TraceConfig}. */
export type BaseTraceConfig = TraceConfig
/** Valve's name for {@link BulletTraceConfig}. */
export type BulletTrace = BulletTraceConfig
/** Valve's name for {@link PlayerTraceConfig}. */
export type PlayerTrace = PlayerTraceConfig
/** Valve's name for {@link SpawnGrenadeProjectileFromPlayer}. */
export type SpawnGrenadeProjectileConfigWithOwner = SpawnGrenadeProjectileFromPlayer
/** Valve's name for {@link SpawnGrenadeProjectileFromWorld}. */
export type SpawnGrenadeProjectileConfigWithoutOwner = SpawnGrenadeProjectileFromWorld
/** Valve's (misspelled) name for {@link ModifyPlayerDamageResult}. */
export type ModfiyPlayerDamageResult = ModifyPlayerDamageResult

/**
 * Convert a damage event: the fields are named one by one rather than spread, because the game
 * hands over host objects whose properties are not guaranteed to be enumerable.
 */
const convertDamageEvent = <E extends NativeModifyPlayerDamageEvent | NativePlayerDamageEvent>(event: E): WrappedEvent<E> =>
    ({
        player: wrap(event.player),
        damage: event.damage,
        damageTypes: event.damageTypes,
        damageFlags: event.damageFlags,
        hitGroup: event.hitGroup,
        inflictor: wrapOptional(event.inflictor),
        attacker: wrapOptional(event.attacker),
        weapon: wrapOptional(event.weapon)
    }) as WrappedEvent<E>

const convertTraceResult = (result: NativeTraceResult): TraceResult => ({
    fraction: result.fraction,
    end: new Vec3(result.end),
    didHit: result.didHit,
    startedInSolid: result.startedInSolid,
    normal: new Vec3(result.normal),
    hitEntity: wrapOptional(result.hitEntity),
    hitGroup: result.hitGroup
})

const convertPlayerTraceResult = (result: NativePlayerTraceResult): PlayerTraceResult => ({
    fraction: result.fraction,
    end: new Vec3(result.end),
    didHit: result.didHit,
    startedInSolid: result.startedInSolid,
    normal: new Vec3(result.normal),
    hitEntity: wrapOptional(result.hitEntity)
})

const convertBulletResult = (result: NativeBulletTraceResult): BulletTraceResult => ({
    hitEntity: wrap(result.hitEntity),
    damage: result.damage,
    position: new Vec3(result.position),
    hitGroup: result.hitGroup
})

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

/**
 * Strip the point_template name fixup suffix.
 *
 * CS2 appends "_<spawn id>" to every entity a template spawns ("my_entity" -> "my_entity_37"),
 * so that is what comes off. The FGD still documents the Source 1 "my_entity&0001" form, so
 * that suffix is stripped too.
 */
const stripTemplateSuffix = (name: string): string => {
    const index = name.indexOf("&")
    const base = index === -1 ? name : name.slice(0, index)
    const underscore = base.lastIndexOf("_")
    if (underscore <= 0 || underscore === base.length - 1) return base
    const suffix = base.slice(underscore + 1)
    return /^\d+$/.test(suffix) ? base.slice(0, underscore) : base
}

/**
 * The extended cs_script Instance.
 *
 * A drop-in replacement for `import { Instance } from "cs_script/point_script"` that adds:
 *  - `Vec3` / `Euler` from `@s2ze/math` for all vector/angle results
 *  - wrapped, typed entities in every event payload and lookup result
 *  - `ForceSpawnTemplate` for spawning point_templates with typed results
 *
 * Finding and wiring up entities lives on `Entities`, logging and convars on `Console`, and match
 * state on `GameRules` - exactly where cs_script puts them. The methods Valve moved off `Instance`
 * are still here, deprecated, and forward to their new homes.
 *
 * The unmodified native instance is available as `Instance.native`.
 */
export class ExtendedInstance {
    /** The unmodified cs_script Instance. */
    readonly native = Native

    // ------------------------------------------------------------------ debug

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

    /**
     * Called in Tools mode when the script is reloaded due to changes.
     * The before callback will be invoked before pre-load teardown.
     * The after callback will be invoked after the new script is evaluated and will be passed the return value of the before callback.
     */
    OnScriptReload<T>(config: { before?: () => T; after?: (memory: T) => void }): void {
        Native.OnScriptReload(config)
    }
    /** Writes save data associated with this workshop addon. Synchronously writes to disk every time it is called. */
    SetSaveData(data: string): void {
        Native.SetSaveData(data)
    }
    /** Retrieves the save data associated with this workshop addon. Synchronously reads from disk the first time it is called. */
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
     *     Console.Log("three seconds into the round")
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
    /**
     * Called when input RunScriptInput is triggered on the point_script entity with a parameter value that matches name.
     * `caller` and `activator` are wrapped, as with `ConnectOutput`, so `===` and `instanceof` checks work on them.
     */
    OnScriptInput(name: string, callback: (inputData: { caller?: AnyEntity; activator?: AnyEntity }) => void): void {
        Native.OnScriptInput(name, data => callback({ caller: wrapOptional(data.caller), activator: wrapOptional(data.activator) }))
    }

    // ---------------------------------------------------------------- events

    /** Called when a client finishes the initial connection handshake with the server. */
    OnPlayerConnect(callback: (event: { player: PlayerController }) => void): void {
        Native.OnPlayerConnect(event => callback({ player: wrap(event.player) }))
    }
    /** Called when a client finishes loading and is ready to spawn. */
    OnPlayerActivate(callback: (event: { player: PlayerController }) => void): void {
        Native.OnPlayerActivate(event => callback({ player: wrap(event.player) }))
    }
    /** Called when a client disconnects from the server. */
    OnPlayerDisconnect(callback: (event: { playerSlot: number }) => void): void {
        Native.OnPlayerDisconnect(callback)
    }
    /** Called when a player respawns, changes team, or is placed back at spawn due to a round restart. */
    OnPlayerReset(callback: (event: { player: PlayerPawn }) => void): void {
        Native.OnPlayerReset(event => callback({ player: wrap(event.player) }))
    }
    /** Called when a player takes or releases control of a bot. */
    OnBotControl(callback: (event: { controller: PlayerController }) => void): void {
        Native.OnBotControl(event => callback({ controller: wrap(event.controller) }))
    }
    /** Called when a player changes team. */
    OnPlayerTeamChanged(callback: (event: { player: PlayerPawn; oldTeam: number }) => void): void {
        Native.OnPlayerTeamChanged(event => callback({ player: wrap(event.player), oldTeam: event.oldTeam }))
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
    OnBombPlantStart(callback: (event: { planter: PlayerPawn }) => void): void {
        Native.OnBombPlantStart(event => callback({ planter: wrap(event.planter) }))
    }
    /** Called when a player aborts planting their c4. */
    OnBombPlantAbort(callback: (event: { planter: PlayerPawn }) => void): void {
        Native.OnBombPlantAbort(event => callback({ planter: wrap(event.planter) }))
    }
    /** Called when a player plants their c4. */
    OnBombPlant(callback: (event: BombPlantEvent) => void): void {
        Native.OnBombPlant(event => callback({ plantedC4: wrap(event.plantedC4), planter: wrapOptional(event.planter) }))
    }
    /** Called when a player starts defusing a c4. */
    OnBombDefuseStart(callback: (event: { plantedC4: PlantedC4 }) => void): void {
        Native.OnBombDefuseStart(event => callback({ plantedC4: wrap(event.plantedC4) }))
    }
    /** Called when a player aborts defusing a c4. */
    OnBombDefuseAbort(callback: (event: { plantedC4: PlantedC4 }) => void): void {
        Native.OnBombDefuseAbort(event => callback({ plantedC4: wrap(event.plantedC4) }))
    }
    /** Called when a player defuses a c4. */
    OnBombDefuse(callback: (event: BombDefuseEvent) => void): void {
        Native.OnBombDefuse(event => callback({ plantedC4: wrap(event.plantedC4), defuser: wrap(event.defuser) }))
    }
    /** Called when a c4 explodes. */
    OnBombExplode(callback: (event: { plantedC4: PlantedC4 }) => void): void {
        Native.OnBombExplode(event => callback({ plantedC4: wrap(event.plantedC4) }))
    }
    /** Called when a player starts picking up a hostage. */
    OnHostagePickUpStart(callback: (event: { hostage: Hostage }) => void): void {
        Native.OnHostagePickUpStart(event => callback({ hostage: wrap(event.hostage) }))
    }
    /** Called when a player aborts picking up a hostage. */
    OnHostagePickUpAbort(callback: (event: { hostage: Hostage; player: PlayerPawn }) => void): void {
        Native.OnHostagePickUpAbort(event => callback({ hostage: wrap(event.hostage), player: wrap(event.player) }))
    }
    /** Called when a player finishes picking up a hostage. */
    OnHostagePickUp(callback: (event: { hostage: Hostage }) => void): void {
        Native.OnHostagePickUp(event => callback({ hostage: wrap(event.hostage) }))
    }
    /** Called when a carried hostage is dropped without being rescued. */
    OnHostageDrop(callback: (event: { hostage: Hostage; dropper: PlayerPawn }) => void): void {
        Native.OnHostageDrop(event => callback({ hostage: wrap(event.hostage), dropper: wrap(event.dropper) }))
    }
    /** Called when a hostage reaches a rescue zone. */
    OnHostageRescue(callback: (event: { hostage: Hostage }) => void): void {
        Native.OnHostageRescue(event => callback({ hostage: wrap(event.hostage) }))
    }
    /** Called when a hostage is killed. */
    OnHostageKill(callback: (event: { hostage: Hostage; attacker?: PlayerPawn }) => void): void {
        Native.OnHostageKill(event => callback({ hostage: wrap(event.hostage), attacker: wrapOptional(event.attacker) }))
    }
    /**
     * Called immediately before a CSPlayerPawn takes damage to armor and health.
     * Return `{ damage: N }` to modify the amount of damage, `{ damageFlags: event.damageFlags | CSDamageFlags.IGNORE_ARMOR }`
     * to have it pierce armor, or `{ abort: true }` to cancel it.
     */
    // biome-ignore lint/suspicious/noConfusingVoidType: mirrors the native cs_script callback signature, where returning nothing keeps the damage unchanged
    OnModifyPlayerDamage(callback: (event: ModifyPlayerDamageEvent) => ModifyPlayerDamageResult | void): void {
        Native.OnModifyPlayerDamage(event => callback(convertDamageEvent(event)))
    }
    /** Called when a player has taken damage. */
    OnPlayerDamage(callback: (event: PlayerDamageEvent) => void): void {
        Native.OnPlayerDamage(event => callback(convertDamageEvent(event)))
    }
    /** Called when a player dies. `inflictor`, `attacker` and `weapon` match the damage event that caused the kill. */
    OnPlayerKill(callback: (event: { player: PlayerPawn; inflictor?: AnyEntity; attacker?: AnyEntity; weapon?: Weapon }) => void): void {
        Native.OnPlayerKill(event =>
            callback({
                player: wrap(event.player),
                inflictor: wrapOptional(event.inflictor),
                attacker: wrapOptional(event.attacker),
                weapon: wrapOptional(event.weapon)
            })
        )
    }
    /** Called when a player jumps off the ground. */
    OnPlayerJump(callback: (event: { player: PlayerPawn }) => void): void {
        Native.OnPlayerJump(event => callback({ player: wrap(event.player) }))
    }
    /** Called when a player hits the ground while falling. */
    OnPlayerLand(callback: (event: { player: PlayerPawn }) => void): void {
        Native.OnPlayerLand(event => callback({ player: wrap(event.player) }))
    }
    /** Called when a player sends a chat message. `team` matches the player's team if the message was sent to team chat. */
    OnPlayerChat(callback: (event: { player?: PlayerController; text: string; team: number }) => void): void {
        Native.OnPlayerChat(event => callback({ player: wrapOptional(event.player), text: event.text, team: event.team }))
    }
    /** Called when a player pings a location. */
    OnPlayerPing(callback: (event: { player: PlayerController; position: Vec3 }) => void): void {
        Native.OnPlayerPing(event => callback({ player: wrap(event.player), position: new Vec3(event.position) }))
    }
    /** Called when a gun is reloaded. */
    OnGunReload(callback: (event: { weapon: Weapon }) => void): void {
        Native.OnGunReload(event => callback({ weapon: wrap(event.weapon) }))
    }
    /** Called when a gun emits bullets. */
    OnGunFire(callback: (event: { weapon: Weapon }) => void): void {
        Native.OnGunFire(event => callback({ weapon: wrap(event.weapon) }))
    }
    /** Called when a bullet hits a surface. A penetrating bullet fires this once per impact. */
    OnBulletImpact(callback: (event: { weapon: Weapon; position: Vec3; hitEntity?: AnyEntity }) => void): void {
        Native.OnBulletImpact(event => callback({ weapon: wrap(event.weapon), position: new Vec3(event.position), hitEntity: wrapOptional(event.hitEntity) }))
    }
    /** Called when a weapon is dropped. */
    OnWeaponDrop(callback: (event: { weapon: Weapon; dropper: PlayerPawn }) => void): void {
        Native.OnWeaponDrop(event => callback({ weapon: wrap(event.weapon), dropper: wrap(event.dropper) }))
    }
    /** Called when a weapon is picked up. */
    OnWeaponPickup(callback: (event: { weapon: Weapon }) => void): void {
        Native.OnWeaponPickup(event => callback({ weapon: wrap(event.weapon) }))
    }
    /** Called when a grenade is thrown. `projectile` is the newly created grenade projectile. */
    OnGrenadeThrow(callback: (event: { weapon: Weapon; projectile: GrenadeProjectile }) => void): void {
        Native.OnGrenadeThrow(event => callback({ weapon: wrap(event.weapon), projectile: wrap(event.projectile) }))
    }
    /** Called when a grenade bounces. `normal` is the normal of the surface it bounced off. */
    OnGrenadeBounce(callback: (event: GrenadeBounceEvent) => void): void {
        Native.OnGrenadeBounce((event: NativeGrenadeBounceEvent) =>
            callback({ projectile: wrap(event.projectile), hitEntity: wrap(event.hitEntity), normal: new Vec3(event.normal), bounces: event.bounces })
        )
    }
    /** Called when a knife attacks, even if it misses. */
    OnKnifeAttack(callback: (event: { weapon: Weapon; attackType: CSWeaponAttackType }) => void): void {
        Native.OnKnifeAttack(event => callback({ weapon: wrap(event.weapon), attackType: event.attackType }))
    }
    /**
     * Called when a `<Button>` in a `custom_hud_layout` is clicked - `buttonId` is the button's `id` attribute.
     * Only fires while that layout is capturing the player's input (see `SetInputCaptureEnabled`).
     * The layout is the same typed wrapper `Entities.FindByName` returns for it.
     */
    OnCustomHudClicked(callback: (event: { player: PlayerController; layout: WrappedEntityForClass<"custom_hud_layout">; buttonId: string }) => void): void {
        Native.OnCustomHudClicked(event =>
            callback({ player: wrap(event.player), layout: wrapAs<WrappedEntityForClass<"custom_hud_layout">>(event.layout), buttonId: event.buttonId })
        )
    }

    // --------------------------------------------------------------- players

    /** Get the player controller in the given slot, wrapped - so `GetPlayerPawn()` on it hands back a wrapped pawn too. */
    GetPlayerController(playerSlot: number): PlayerController | undefined {
        return wrapOptional(Native.GetPlayerController(playerSlot))
    }
    /** Get all the player controllers, wrapped. Includes disconnected players. */
    GetAllPlayerControllers(): PlayerController[] {
        return Native.GetAllPlayerControllers().map(controller => wrap(controller))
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

    // ------------------------------------------------------------- resources

    /**
     * Spawn a live grenade projectile.
     *
     * Pass a `thrower` to have it behave exactly like a grenade that player threw (damage, flash
     * and scoring are all attributed to them), or pass just a `position` for an ownerless one:
     * ```ts
     * Instance.SpawnGrenadeProjectile({ type: CSGrenadeType.SMOKE, position: new Vec3(0, 0, 128) })
     * ```
     */
    SpawnGrenadeProjectile(config: SpawnGrenadeProjectileConfig): GrenadeProjectile {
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

    /**
     * Load resources on the server and clients ahead of time, to avoid a hitch when they are first used.
     * Returns a handle to poll (`IsLoadedForAll()`) and `Release()`, or `undefined` if nothing could be queued.
     * ```ts
     * const precache = Instance.Precache({ resources: ["models/props/crate.vmdl"] })
     * while (precache && !precache.IsLoadedForAll()) await Instance.Delay(0)
     * ```
     * @experimental Valve marks `Precache` experimental - it may change in a future CS2 update.
     */
    Precache(config: PrecacheConfig): CSPrecache | undefined {
        return Native.Precache(config)
    }

    // ------------------------------------------------------------- templates

    /**
     * Spawn a precached point_template by name.
     *
     * Template names from your vmaps are suggested, and the result contains each
     * spawned entity keyed by its (pre-fixup) targetname, fully typed from the map data.
     * A name several entities in the template share comes back as an array of them:
     * ```ts
     * const spawned = Instance.ForceSpawnTemplate({ template: "my_template", origin })
     * if (spawned) {
     *     spawned.my_particle.Start()
     *     for (const plank of spawned.my_plank) plank.Enable()   // six entities named "my_plank"
     *     Console.Log(spawned.allEntities.length)
     * }
     * ```
     */
    ForceSpawnTemplate<T extends TemplateNameArg>(params: ForceSpawnTemplateParams<T>): SpawnedTemplate<T> | undefined {
        const matches = NativeEntities.FindByName(params.template)
        const found = matches.find(entity => entity.GetClassName() === "point_template") ?? matches[0]
        if (!found) {
            Console.Log(`[cs_script-extended] ForceSpawnTemplate: point_template "${params.template}" was not found in the map`)
            return undefined
        }
        if (found.GetClassName() !== "point_template") {
            Console.Log(`[cs_script-extended] ForceSpawnTemplate: entity "${params.template}" is a ${found.GetClassName()}, not a point_template`)
            return undefined
        }
        const template = found as PointTemplate
        const spawned = template.ForceSpawn(params.origin, toQAngle(params.angles))
        if (!spawned || spawned.length === 0) {
            Console.Log(`[cs_script-extended] ForceSpawnTemplate: "${params.template}" did not spawn any entities`)
            return undefined
        }
        if (params.debug) {
            const listing = spawned.map(entity => `${entity.GetClassName()} "${entity.GetEntityName()}"${entity.IsValid() ? "" : " (invalid)"}`).join(", ")
            Console.Log(`[cs_script-extended] ForceSpawnTemplate: "${params.template}" spawned ${spawned.length}: ${listing}`)
        }
        const result: Record<string, unknown> & { allEntities: AnyEntity[] } = { allEntities: spawned.map(entity => wrap(entity)) }
        // Spawned names are keyed twice: as they came back, then with the fixup suffix stripped.
        // Doing the exact names first is what keeps a template whose fixup is off working - an
        // entity the map really called "door_1" claims "door_1" before "door_1_37" can strip onto
        // it. The map-typed keys are the stripped ones; the raw names are just extra.
        //
        // Several entities landing on one key (six planks all named "plank" in Hammer) come back
        // as an array under it, matching the array type the map analysis emits for that name.
        const named = spawned.filter(entity => entity.GetEntityName() !== "")
        const claim = (keyOf: (name: string) => string) => {
            const groups = new Map<string, Entity[]>()
            for (const entity of named) {
                const key = keyOf(entity.GetEntityName())
                if (key === "") continue
                const group = groups.get(key)
                if (group) group.push(entity)
                else groups.set(key, [entity])
            }
            for (const [key, group] of groups) {
                if (Object.hasOwn(result, key)) continue
                const wrapped = group.map(entity => wrap(entity))
                result[key] = wrapped.length === 1 ? wrapped[0] : wrapped
            }
        }
        claim(name => name)
        claim(stripTemplateSuffix)
        if (params.debug) {
            const keys = Object.keys(result).filter(key => key !== "allEntities")
            Console.Log(
                `[cs_script-extended] ForceSpawnTemplate: "${params.template}" result keys: ${keys.length > 0 ? keys.join(", ") : "(none - every spawned entity was unnamed)"}`
            )
        }
        return result as SpawnedTemplate<T>
    }

    /**
     * Wrap a native entity in its typed wrapper (cached: wrapping the same entity twice returns the same object).
     *
     * Everything the framework hands you - lookups, event payloads, output callbacks, trace hits, and entities reached
     * through other entities such as `pawn.GetCustomCamera()` - is already wrapped, so this is only
     * needed for a raw entity from a `.native` API or `.raw`. Wrapping a wrapper returns it unchanged.
     *
     * The wrapper keeps every method of the native class - so a wrapped `CSPlayerPawn` still has
     * `GetCustomCamera()` and a wrapped `CustomHudLayout` still has `SetHasClass()` - and adds entity I/O
     * and `Vec3`/`Euler` results on top, including for the results of those native methods.
     */
    Wrap<TRaw extends Entity>(entity: TypedEntity<TRaw>): WrappedNative<TRaw>
    Wrap<TRaw extends Entity>(entity: TRaw): WrappedNative<TRaw>
    Wrap<TRaw extends Entity>(entity: TRaw | TypedEntity<TRaw>): WrappedNative<TRaw> {
        return wrap(entity instanceof TypedEntity ? entity.raw : entity)
    }

    // ------------------------------------------------------------ deprecated
    //
    // Valve moved these off Instance. They forward to the new homes rather than to the deprecated
    // native methods, so they keep working once Valve removes the originals.

    /** @deprecated Moved to `Console.Log`. */
    Msg(text: unknown): void {
        Console.Log(text)
    }
    /** @deprecated Moved to `Entities.FireInput`. */
    EntFireAtName<N extends EntityNameArg>(config: EntFireAtNameConfig<N>): void {
        Entities.FireInput(config)
    }
    /** @deprecated Moved to the entity itself: `entity.FireInput({ input, value })`. */
    EntFireAtTarget<T extends Entity | TypedEntity>(config: EntFireAtTargetConfig<T>): void {
        toRawEntity(config.target).FireInput({
            input: config.input as string,
            value: toNativeInputValue(config.value),
            caller: unwrap(config.caller),
            activator: unwrap(config.activator),
            delay: config.delay
        })
    }
    /** @deprecated Moved to `Console.ClientCommand`. */
    ClientCommand(playerSlot: number, command: string): void {
        Console.ClientCommand(playerSlot, command)
    }
    /** @deprecated Moved to `Console.ServerCommand`. */
    ServerCommand(command: string): void {
        Console.ServerCommand(command)
    }
    /** @deprecated Moved to `Console.RegisterCheatCommand`. */
    RegisterCheatCommand(name: string, callback: (args: string) => void): void {
        Console.RegisterCheatCommand(name, callback)
    }
    /** @deprecated Moved to `GameRules.IsWarmupPeriod`. */
    IsWarmupPeriod(): boolean {
        return NativeGameRules.IsWarmupPeriod()
    }
    /** @deprecated Moved to `GameRules.IsFreezePeriod`. */
    IsFreezePeriod(): boolean {
        return NativeGameRules.IsFreezePeriod()
    }
    /** @deprecated Moved to `GameRules.IsTeamIntroPeriod`. */
    IsTeamIntroPeriod(): boolean {
        return NativeGameRules.IsTeamIntroPeriod()
    }
    /** @deprecated Moved to `GameRules.GetRoundsPlayed`. */
    GetRoundsPlayed(): number {
        return NativeGameRules.GetRoundsPlayed()
    }
    /** @deprecated Moved to `GameRules.GetRoundRemainingTime`. */
    GetRoundRemainingTime(): number {
        return NativeGameRules.GetRoundRemainingTime()
    }
    /** @deprecated Moved to `GameRules.SetRoundRemainingTime`. */
    SetRoundRemainingTime(time: number): void {
        NativeGameRules.SetRoundRemainingTime(time)
    }
    /** @deprecated Moved to `GameRules.AddTeamMoney`. */
    AddTeamMoney(team: number, reason: CSTeamMoneyReason, amount?: number): void {
        NativeGameRules.AddTeamMoney(team, reason, amount)
    }
    /** @deprecated Moved to `Entities.FindByName`, which returns every match: `Entities.FindByName(name)[0]`. */
    FindEntityByName<N extends EntityNameArg>(name: N): WrappedEntityForName<N> | undefined {
        return Entities.FindByName(name)[0]
    }
    /** @deprecated Moved to `Entities.FindByName`. */
    FindEntitiesByName<N extends EntityNameArg>(name: N): WrappedEntityForName<N>[] {
        return Entities.FindByName(name)
    }
    /** @deprecated Moved to `Entities.FindByClass`, which returns every match: `Entities.FindByClass(className)[0]`. */
    FindEntityByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C> | undefined {
        return Entities.FindByClass(className)[0]
    }
    /** @deprecated Moved to `Entities.FindByClass`. */
    FindEntitiesByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C>[] {
        return Entities.FindByClass(className)
    }
    /** @deprecated Moved to `Entities.ConnectOutput({ target, output, callback })`. */
    ConnectOutput<T extends Entity | TypedEntity>(
        target: T,
        output: OutputNamesOf<T>,
        callback: (inputData: OutputCallbackData) => unknown
    ): number | undefined {
        return Entities.ConnectOutput({ target, output, callback })
    }
    /** @deprecated Moved to `Entities.DisconnectOutput`. */
    DisconnectOutput(connectionId: number): void {
        Entities.DisconnectOutput(connectionId)
    }
}

/** Valve's name for the type of `Instance`. */
export type IPointScript = ExtendedInstance

/**
 * The extended cs_script Instance. Use exactly like the native one:
 * ```ts
 * import { Instance } from "cs_script-extended"
 * ```
 */
export const Instance = new ExtendedInstance()

export { Euler, Vec3 }
