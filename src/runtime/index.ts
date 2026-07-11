/// <reference path="../../types/point_script.d.ts" />

export {
    type BulletTraceConfig,
    type BulletTraceResult,
    type EntFireAtNameConfig,
    type EntFireAtTargetConfig,
    type EntityClassArg,
    Euler,
    ExtendedInstance,
    type ForceSpawnTemplateParams,
    Instance,
    type TraceConfig,
    type TraceResult,
    Vec3
} from "./instance.js"

export {
    type AngleInput,
    type AnyEntity,
    type ColorInput,
    type FireParams,
    type InputValue,
    type TeleportArgs,
    TypedEntity,
    unwrap,
    type VectorInput,
    wrap
} from "./typed-entity.js"

/**
 * Augmented by the auto-generated maps declaration file in your project
 * (created by `cs_script-extended dev` / `cs_script-extended typegen`).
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
// Convenience re-exports of the native cs_script module's enums and classes.
export {
    BaseModelEntity,
    CSDamageFlags,
    CSDamageTypes,
    CSGearSlot,
    CSHitGroup,
    CSInputs,
    CSLoadoutSlot,
    CSObserverPawn,
    CSPlayerController,
    CSPlayerPawn,
    CSRoundEndReason,
    CSWeaponAttackType,
    CSWeaponBase,
    CSWeaponData,
    CSWeaponType,
    Entity,
    PointTemplate
} from "cs_script/point_script"
export * from "../generated/entities.js"
export type {
    EntityNameArg,
    InputNamesForName,
    InputNamesOf,
    MapEntityName,
    OutputNamesOf,
    SpawnedTemplate,
    TemplateName,
    TemplateNameArg,
    WrappedEntityForClass,
    WrappedEntityForName
} from "./registry.js"
