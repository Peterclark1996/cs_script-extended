/// <reference path="../../types/point_script.d.ts" />

export {
    Instance,
    ExtendedInstance,
    Vec3,
    Euler,
    type EntityClassArg,
    type EntFireAtNameConfig,
    type EntFireAtTargetConfig,
    type TraceConfig,
    type TraceResult,
    type BulletTraceConfig,
    type BulletTraceResult,
    type ForceSpawnTemplateParams
} from "./instance.js"

export {
    TypedEntity,
    wrap,
    unwrap,
    type AnyEntity,
    type FireParams,
    type InputValue,
    type VectorInput,
    type AngleInput,
    type ColorInput,
    type TeleportArgs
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
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MapRegistry {}

export {
    type MapEntityName,
    type EntityNameArg,
    type TemplateName,
    type TemplateNameArg,
    type WrappedEntityForClass,
    type WrappedEntityForName,
    type SpawnedTemplate,
    type OutputNamesOf,
    type InputNamesOf,
    type InputNamesForName
} from "./registry.js"

export * from "../generated/entities.js"

// Convenience re-exports from @s2ze/math
export { EulerUtils, Vector3Utils } from "@s2ze/math"

// Convenience re-exports of the native cs_script module's enums and classes.
export {
    CSDamageFlags,
    CSDamageTypes,
    CSGearSlot,
    CSHitGroup,
    CSInputs,
    CSLoadoutSlot,
    CSRoundEndReason,
    CSWeaponAttackType,
    CSWeaponType,
    Entity,
    BaseModelEntity,
    CSWeaponBase,
    CSWeaponData,
    CSPlayerController,
    CSObserverPawn,
    CSPlayerPawn,
    PointTemplate
} from "cs_script/point_script"
