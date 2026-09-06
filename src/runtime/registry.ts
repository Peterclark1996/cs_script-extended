import type {
    C4,
    CSGrenadeProjectileBase,
    CSPlantedC4,
    CSPlayerController,
    CSPlayerPawn,
    Entity,
    CustomHudLayout as NativeCustomHudLayout,
    PointTemplate
} from "cs_script/point_script"
import type { EntityClassNameMap, EntityOutputMap } from "../generated/entities.js"
import type { MapRegistry } from "./index.js"
import type { AnyEntity, TypedEntity } from "./typed-entity.js"

type RegistryEntities = MapRegistry extends { entities: infer E } ? E : Record<never, never>
type RegistryTemplates = MapRegistry extends { templates: infer T } ? T : Record<never, never>

/** All entity target names found in the project's .vmap files. */
export type MapEntityName = keyof RegistryEntities & string
/** An entity target name: map names are suggested, but any string is allowed. */
export type EntityNameArg = MapEntityName | (string & {})

/** All point_template target names found in the project's .vmap files. */
export type TemplateName = keyof RegistryTemplates & string
/** A point_template name: map template names are suggested, but any string is allowed. */
export type TemplateNameArg = TemplateName | (string & {})

/**
 * Classnames that cs_script backs with a specialised native class.
 *
 * Wrapped entities of these classes expose that class's methods on top of their FGD inputs,
 * so `FindEntityByClass("custom_hud_layout")` has `SetHasClass`, `FindEntitiesByClass("player")`
 * has `GetCamera`, and so on. Only the classnames listed here get the extra methods - anything
 * else still forwards unknown calls to the native entity at runtime, just untyped.
 */
export interface NativeClassForClassName {
    custom_hud_layout: NativeCustomHudLayout
    player: CSPlayerPawn
    cs_player_controller: CSPlayerController
    point_template: PointTemplate
    planted_c4: CSPlantedC4
    weapon_c4: C4
    hegrenade_projectile: CSGrenadeProjectileBase
    flashbang_projectile: CSGrenadeProjectileBase
    smokegrenade_projectile: CSGrenadeProjectileBase
    molotov_projectile: CSGrenadeProjectileBase
    decoy_projectile: CSGrenadeProjectileBase
}

/** The native-class methods a wrapped entity of the given classname gains (TypedEntity's own members win). */
type NativeMethodsForClass<C> = [C] extends [keyof NativeClassForClassName] ? Omit<NativeClassForClassName[C], keyof TypedEntity> : Record<never, never>

/** The typed wrapper interface for a given entity classname (falls back to AnyEntity). */
export type WrappedEntityForClass<C> = ([C] extends [keyof EntityClassNameMap] ? EntityClassNameMap[C] : AnyEntity) & NativeMethodsForClass<C>

/** The typed wrapper for a given entity target name, based on what the vmap says its classname is. */
export type WrappedEntityForName<N> = N extends keyof RegistryEntities ? WrappedEntityForClass<RegistryEntities[N]> : AnyEntity

/** The result of Instance.ForceSpawnTemplate: each child entity by name, plus every spawned entity. */
export type SpawnedTemplate<T> = (T extends keyof RegistryTemplates
    ? { [K in keyof RegistryTemplates[T]]: WrappedEntityForClass<RegistryTemplates[T][K]> }
    : Record<never, never>) & { allEntities: Entity[] }

/** Valid output names for a typed entity (any string for plain/unknown entities). */
export type OutputNamesOf<T> = T extends { readonly __entityClass?: infer C } ? ([C] extends [keyof EntityOutputMap] ? EntityOutputMap[C] : string) : string

/** Valid input names for a typed entity (any string for plain/unknown entities). */
export type InputNamesOf<T> = T extends { readonly __entityClass?: infer C }
    ? [C] extends [keyof EntityClassNameMap]
        ? Exclude<keyof EntityClassNameMap[C], keyof TypedEntity | "__entityClass"> | (string & {})
        : string
    : string

/** Valid input names for an entity referenced by target name. */
export type InputNamesForName<N> = N extends keyof RegistryEntities ? InputNamesOf<WrappedEntityForName<N>> : string
