import type {
    C4,
    CSGrenadeProjectileBase,
    CSHostage,
    CSObservablePoint,
    CSPlantedC4,
    CSPlayerController,
    CSPlayerPawn,
    CSRadarPoint,
    CustomPlayerCamera,
    CustomHudLayout as NativeCustomHudLayout,
    PointTemplate
} from "cs_script/point_script"
import type { EntityClassName, EntityClassNameMap, EntityInputMap, EntityOutputMap } from "../generated/entities.js"
import type { MapRegistry } from "./index.js"
import type { AnyEntity, Wrapped, WrappedMembers } from "./typed-entity.js"

type RegistryEntities = MapRegistry extends { entities: infer E } ? E : Record<never, never>
type RegistryTemplates = MapRegistry extends { templates: infer T } ? T : Record<never, never>

/** All entity target names found in the project's .vmap files. */
export type MapEntityName = keyof RegistryEntities & string
/** An entity target name: map names are suggested, but any string is allowed. */
export type EntityNameArg = MapEntityName | (string & {})
/**
 * The entity target names from the project's .vmap files whose classname is `C` (pass a union for several classnames).
 *
 * A name the vmaps give to entities of different classnames only matches when `C` covers all of them.
 */
export type EntityNameOfClass<C extends EntityClassName | (string & {})> = { [N in MapEntityName]: RegistryEntities[N] extends C ? N : never }[MapEntityName]

/** All point_template target names found in the project's .vmap files. */
export type TemplateName = keyof RegistryTemplates & string
/** A point_template name: map template names are suggested, but any string is allowed. */
export type TemplateNameArg = TemplateName | (string & {})

/**
 * The follow configuration a `CustomPlayerCamera` takes in `FOLLOW_POSITION` mode.
 *
 * Valve does not export this interface from the native module, so it is derived from the method
 * that accepts it. Any `Vec3` works for the offsets.
 */
export type CameraFollowConfig = Parameters<CustomPlayerCamera["SetFollowConfig"]>[0]

/**
 * Classnames that cs_script backs with a specialised native class.
 *
 * Wrapped entities of these classes expose that class's methods on top of their FGD inputs,
 * so `Entities.FindByClass("custom_hud_layout")` has `SetHasClass`, `Entities.FindByClass("player")`
 * has `GetCustomCamera`, and so on. Only the classnames listed here get the extra methods - anything
 * else still forwards unknown calls to the native entity at runtime, just untyped.
 *
 * `info_hostage_spawn` is left out on purpose: the FGD derives it from `hostage_entity`, but whether
 * the game backs it with `CSHostage` is unconfirmed. Wrong methods here would be runtime TypeErrors.
 */
export interface NativeClassForClassName {
    custom_hud_layout: NativeCustomHudLayout
    radar_element: CSRadarPoint
    observable_element: CSObservablePoint
    hostage_entity: CSHostage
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

/**
 * An entity classname: FGD classnames are suggested, but any string is allowed.
 *
 * Classnames that only exist at runtime (`player`, `planted_c4`, the grenade projectiles) are
 * suggested too, because the framework knows which native class backs each of them.
 */
export type EntityClassArg = EntityClassName | keyof NativeClassForClassName | (string & {})

/** The native-class methods a wrapped entity of the given classname gains, with converted results (TypedEntity's own members win). */
type NativeMethodsForClass<C> = [C] extends [keyof NativeClassForClassName] ? WrappedMembers<NativeClassForClassName[C]> : Record<never, never>

/**
 * The typed wrapper interface for a given entity classname.
 *
 * FGD classes get their generated interface (plus the native class's methods where one backs
 * them). Runtime-only classes such as `player` resolve to the named wrapper for their native
 * class (`PlayerPawn`). Anything else falls back to `AnyEntity`.
 */
export type WrappedEntityForClass<C> = [C] extends [keyof EntityClassNameMap]
    ? EntityClassNameMap[C] & NativeMethodsForClass<C>
    : [C] extends [keyof NativeClassForClassName]
      ? Wrapped<NativeClassForClassName[C]>
      : AnyEntity

/** The typed wrapper for a given entity target name, based on what the vmap says its classname is. */
export type WrappedEntityForName<N> = N extends keyof RegistryEntities ? WrappedEntityForClass<RegistryEntities[N]> : AnyEntity

/**
 * The typed wrapper(s) for one template child, based on the generated map types.
 *
 * A child name shared by several entities in the map is emitted as a tuple with one classname
 * per entity (`["prop_dynamic", "prop_dynamic"]`), and spawning it hands back a tuple of exactly
 * that many wrappers. The tuple is still assignable to a plain `PropDynamic[]`.
 */
export type SpawnedTemplateChild<C> = C extends readonly string[] ? { [I in keyof C]: WrappedEntityForClass<C[I]> } : WrappedEntityForClass<C>

/**
 * The result of Instance.ForceSpawnTemplate: each child entity by name, plus every spawned entity.
 *
 * A name several entities share (six planks all called "plank", say) comes back as a tuple of six.
 */
export type SpawnedTemplate<T> = (T extends keyof RegistryTemplates
    ? { [K in keyof RegistryTemplates[T]]: SpawnedTemplateChild<RegistryTemplates[T][K]> }
    : Record<never, never>) & { allEntities: AnyEntity[] }

/** Valid output names for a typed entity (any string for plain/unknown entities). */
export type OutputNamesOf<T> = T extends { readonly __entityClass?: infer C } ? ([C] extends [keyof EntityOutputMap] ? EntityOutputMap[C] : string) : string

/**
 * Valid input names for a typed entity (any string for plain/unknown entities).
 *
 * Read from the FGD's input list rather than the generated interface's keys: inputs that
 * TypedEntity implements itself (`Kill`, `SetParent`, `SetHealth`, ...) are left out of the
 * interfaces but are still inputs you can fire by name.
 */
export type InputNamesOf<T> = T extends { readonly __entityClass?: infer C }
    ? [C] extends [keyof EntityInputMap]
        ? EntityInputMap[C] | (string & {})
        : string
    : string

// Compile-time checks: inputs TypedEntity implements natively must still be suggested.
type AssertTrue<T extends true> = T
type IsSuggested<C extends keyof EntityClassNameMap, I extends string> = [Extract<InputNamesOf<EntityClassNameMap[C]>, I>] extends [never] ? false : true
export type _KillIsSuggested = AssertTrue<IsSuggested<"func_breakable", "Kill">>
export type _SetParentIsSuggested = AssertTrue<IsSuggested<"prop_dynamic", "SetParent">>
export type _SetHealthIsSuggested = AssertTrue<IsSuggested<"func_breakable", "SetHealth">>

/** Valid input names for an entity referenced by target name. */
export type InputNamesForName<N> = N extends keyof RegistryEntities ? InputNamesOf<WrappedEntityForName<N>> : string
