/// <reference path="../../types/point_script.d.ts" />

import { CustomHudLayout as NativeCustomHudLayoutClass } from "cs_script/point_script"
import type { WrappedEntityForClass } from "./registry.js"

// The four top-level APIs, as "cs_script/point_script" exports them. `GameRules` has nothing to
// convert (no entities, vectors or angles), so it is Valve's own object, re-exported below.
export { Console, type ConvarValue, ExtendedConsole, type IConsole } from "./console.js"
export { type ConnectOutputConfig, Entities, type EntitySpawnConfig, ExtendedEntities, type FireInputConfig, type IEntities } from "./entities.js"
export {
    type BaseTraceConfig,
    type BombDefuseEvent,
    type BombPlantEvent,
    type BulletTrace,
    type BulletTraceConfig,
    type BulletTraceResult,
    type EntFireAtNameConfig,
    type EntFireAtTargetConfig,
    Euler,
    ExtendedInstance,
    type ForceSpawnTemplateParams,
    type GrenadeBounceEvent,
    Instance,
    type IPointScript,
    type ModfiyPlayerDamageResult,
    type ModifyPlayerDamageEvent,
    type ModifyPlayerDamageResult,
    type PlayerDamageEvent,
    type PlayerPawnArg,
    type PlayerTrace,
    type PlayerTraceConfig,
    type PlayerTraceResult,
    type PrecacheConfig,
    type SpawnGrenadeProjectileConfig,
    type SpawnGrenadeProjectileConfigWithOwner,
    type SpawnGrenadeProjectileConfigWithoutOwner,
    type SpawnGrenadeProjectileFromPlayer,
    type SpawnGrenadeProjectileFromWorld,
    type TraceConfig,
    type TraceResult,
    Vec3,
    type WrappedEvent
} from "./instance.js"

export {
    type AngleInput,
    type AnyEntity,
    type C4Weapon,
    type ColorInput,
    type EntityFireInputConfig,
    type FireParams,
    type GrenadeProjectile,
    type Hostage,
    type InputValue,
    type ObserverPawn,
    type OutputCallbackData,
    type PlantedC4,
    type PlayerCamera,
    type PlayerController,
    type PlayerPawn,
    type TeleportArgs,
    TypedEntity,
    unwrap,
    type VectorInput,
    type Weapon,
    type Wrapped,
    type WrappedMembers,
    type WrappedNative,
    wrap
} from "./typed-entity.js"

/**
 * Augmented by the auto-generated maps declaration file in your project
 * (created by `cs_script-extended typegen`, which `bun run dev` keeps running).
 *
 * When augmented it has the shape:
 * ```ts
 * interface MapRegistry {
 *     entities: { "some_entity_name": "prop_dynamic", ... }
 *     templates: { "some_template": { "child_entity": "info_particle_system", ... }, ... }
 * }
 * ```
 */
// biome-ignore lint/suspicious/noEmptyInterface: must stay an interface (not a type alias) so the generated maps declaration file can merge into it
export interface MapRegistry {}

// Convenience re-exports from @s2ze/math
export { EulerUtils, Vector3Utils } from "@s2ze/math"
export type { Color, ColorArg, EntityDamage, EntityKeyValue, IGameRules, QAngle, RotationVector, Vector } from "cs_script/point_script"
// Re-exports of the native cs_script module's enums, classes and GameRules, so code written
// against "cs_script/point_script" only needs its import changed.
export {
    BaseModelEntity,
    C4,
    CSDamageFlags,
    CSDamageTypes,
    CSGearSlot,
    CSGrenadeProjectileBase,
    CSGrenadeType,
    CSHitGroup,
    CSHostage,
    CSInputs,
    CSLoadoutSlot,
    CSMoveType,
    CSObservablePoint,
    CSObserverMode,
    CSObserverPawn,
    CSPlantedC4,
    CSPlayerController,
    CSPlayerPawn,
    CSPrecache,
    CSRadarColor,
    CSRadarIcon,
    CSRadarPoint,
    CSRoundEndReason,
    CSTeamMoneyReason,
    CSWeaponAttackType,
    CSWeaponBase,
    CSWeaponData,
    CSWeaponType,
    CustomCameraMode,
    CustomHudLayout as NativeCustomHudLayout,
    CustomPlayerCamera,
    Entity,
    GameRules,
    PointTemplate
} from "cs_script/point_script"

/**
 * `CustomHudLayout` means what it means in cs_script code on both sides of the type/value split.
 *
 * As a value it is Valve's native class, so `layout instanceof CustomHudLayout` works (wrapped
 * entities included). As a type it is the typed `custom_hud_layout` wrapper the framework hands you:
 * the FGD entity plus every native layout method. That also shadows the generated FGD interface of
 * the same name below, which the wrapper type already includes.
 */
export const CustomHudLayout = NativeCustomHudLayoutClass
export type CustomHudLayout = WrappedEntityForClass<"custom_hud_layout">

export * from "../generated/entities.js"
export type {
    CameraFollowConfig,
    EntityClassArg,
    EntityNameArg,
    EntityNameOfClass,
    InputNamesForName,
    InputNamesOf,
    MapEntityName,
    NativeClassForClassName,
    OutputNamesOf,
    SpawnedTemplate,
    SpawnedTemplateChild,
    TemplateName,
    TemplateNameArg,
    WrappedEntityForClass,
    WrappedEntityForName
} from "./registry.js"
