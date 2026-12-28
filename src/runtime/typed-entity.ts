import { Euler, Vec3 } from "@s2ze/math"
import type {
    C4,
    CSGrenadeProjectileBase,
    CSHostage,
    CSMoveType,
    CSObserverPawn,
    CSPlantedC4,
    CSPlayerController,
    CSPlayerPawn,
    CSWeaponBase,
    CustomPlayerCamera,
    Entity,
    EntityDamage,
    InputValue as NativeInputValue,
    QAngle
} from "cs_script/point_script"
import { Entities as NativeEntities, Entity as NativeEntity } from "cs_script/point_script"
import { entityInputs } from "../generated/inputs.js"
import type { InputNamesOf, OutputNamesOf } from "./registry.js"

/** Anything shaped like a position/direction. `Vec3` from `@s2ze/math` and Valve's `Vector` both qualify. */
export type VectorInput = { x: number; y: number; z: number }
/** Anything shaped like an angle. `Euler` from `@s2ze/math` and Valve's `QAngle` both qualify, as do `{x,y,z}` rotation vectors and `"pitch yaw roll"` strings. */
export type AngleInput = { pitch: number; yaw: number; roll: number } | { x: number; y: number; z: number } | string
export type ColorInput = { r: number; g: number; b: number; a?: number } | string
/** Values that can be passed through the entity I/O system. */
export type InputValue = NativeInputValue | { pitch: number; yaw: number; roll: number }

/** Optional extras for firing an entity input. */
export interface FireParams {
    caller?: Entity | TypedEntity
    activator?: Entity | TypedEntity
    delay?: number
}

/** What `entity.FireInput` takes: the input, an optional value, and the usual `caller` / `activator` / `delay` extras. */
export interface EntityFireInputConfig<T = TypedEntity> extends FireParams {
    input: InputNamesOf<T> | (string & {})
    value?: InputValue
}

const FIRE_PARAM_KEYS = new Set(["caller", "activator", "delay"])

export const isFireParams = (value: unknown): value is FireParams => {
    if (typeof value !== "object" || value === null) return false
    const keys = Object.keys(value)
    return keys.every(key => FIRE_PARAM_KEYS.has(key))
}

/** Get the native entity out of a wrapper (or pass a native entity straight through). */
export function unwrap<T extends Entity>(entity: T | TypedEntity<T>): T
export function unwrap<T extends Entity>(entity: T | TypedEntity<T> | undefined): T | undefined
export function unwrap<T extends Entity>(entity: T | TypedEntity<T> | undefined): T | undefined {
    return entity instanceof TypedEntity ? entity.raw : entity
}

/** Get the native entity out of a wrapper-or-entity value whose static type is a type parameter. */
export const toRawEntity = (target: Entity | TypedEntity): Entity => (target instanceof TypedEntity ? target.raw : target)

const isAngleObject = (value: unknown): value is QAngle => typeof value === "object" && value !== null && "pitch" in value && "yaw" in value && "roll" in value

/** Convert extended input values to something the native EntFire accepts. */
export const toNativeInputValue = (value: InputValue | undefined): NativeInputValue => {
    if (isAngleObject(value)) return `${value.pitch} ${value.yaw} ${value.roll}`
    return value
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null
const isPlainObject = (value: unknown): value is Record<string, unknown> => isRecord(value) && Object.getPrototypeOf(value) === Object.prototype
const hasNumbers = (value: Record<string, unknown>, keys: string[]): boolean => keys.every(key => typeof value[key] === "number")

/**
 * Convert a value coming back from the native API into what the framework promises: entities are
 * wrapped, `{x,y,z}` becomes a `Vec3`, `{pitch,yaw,roll}` becomes an `Euler`, and arrays or plain
 * records are converted member by member. Anything else passes through untouched.
 */
export const fromNative = (value: unknown): unknown => {
    if (value instanceof NativeEntity) return wrap(value)
    if (value instanceof Vec3 || value instanceof Euler) return value
    if (Array.isArray(value)) return value.map(fromNative)
    if (!isRecord(value)) return value
    if (hasNumbers(value, ["pitch", "yaw", "roll"])) return new Euler(value as unknown as QAngle)
    if (hasNumbers(value, ["x", "y", "z"])) return new Vec3(value as unknown as VectorInput)
    if (!isPlainObject(value)) return value
    const converted: Record<string, unknown> = {}
    for (const [key, member] of Object.entries(value)) converted[key] = fromNative(member)
    return converted
}

/**
 * Convert a value going into the native API: wrappers become the raw entity they hold, and arrays
 * or plain records (a follow config with a `followEntity`, say) are converted member by member.
 */
export const toNative = (value: unknown): unknown => {
    if (value instanceof TypedEntity) return value.raw
    if (Array.isArray(value)) return value.map(toNative)
    if (!isPlainObject(value)) return value
    const converted: Record<string, unknown> = {}
    for (const [key, member] of Object.entries(value)) converted[key] = toNative(member)
    return converted
}

/**
 * What an entity output or script input hands to its callback.
 *
 * `caller` and `activator` are wrapped like every other entity the framework hands out. Wrappers are
 * cached per entity, so `activator === weapon.GetOwner()` compares as expected, and
 * `activator instanceof CSPlayerPawn` works as it does on a native entity. A vector `value` is a `Vec3`.
 */
export interface OutputCallbackData {
    value?: Wrapped<NativeInputValue>
    caller?: AnyEntity
    activator?: AnyEntity
}

export const wrapOutputData = (data: { value?: NativeInputValue; caller?: Entity; activator?: Entity }): OutputCallbackData => ({
    value: fromNative(data.value) as Wrapped<NativeInputValue>,
    caller: wrapOptional(data.caller),
    activator: wrapOptional(data.activator)
})

export function toQAngle(angle: AngleInput): QAngle
export function toQAngle(angle: AngleInput | undefined): QAngle | undefined
export function toQAngle(angle: AngleInput | undefined): QAngle | undefined {
    if (angle === undefined) return undefined
    if (typeof angle === "string") {
        const [pitch = 0, yaw = 0, roll = 0] = angle.split(/\s+/).map(Number)
        return { pitch, yaw, roll }
    }
    if ("pitch" in angle) return angle
    return { pitch: angle.x, yaw: angle.y, roll: angle.z }
}

/** Tell the deprecated positional `Teleport(position, angles, velocity)` call apart from `Teleport(args, params)`. */
const isPositionalTeleport = (first: unknown, second: unknown, third: unknown): boolean =>
    first === null || second === null || third !== undefined || (typeof first === "object" && first !== null && "x" in first)

export interface TeleportArgs {
    position?: VectorInput
    angles?: AngleInput
    velocity?: VectorInput
    angularVelocity?: VectorInput
}

/** Every wrapper `wrap` has handed out. This is what `instanceof TypedEntity` consults (see below). */
const wrappers = new WeakSet<object>()

/**
 * The runtime wrapper around a native cs_script Entity.
 *
 * All vector/angle results come back as `Vec3`/`Euler` from `@s2ze/math`.
 * Any method that is not defined here (or on the underlying native entity)
 * is treated as an entity input and fired via the native `FireInput` - the
 * generated FGD types describe exactly which inputs each entity class has.
 */
export class TypedEntity<TRaw extends Entity = Entity> {
    readonly raw: TRaw

    constructor(raw: TRaw) {
        this.raw = raw
    }

    /**
     * A wrapper reports the raw entity's prototype chain, so `wrapped instanceof BaseModelEntity` holds
     * exactly as it does for the raw entity. That leaves `instanceof TypedEntity` to be answered here.
     */
    static [Symbol.hasInstance](value: unknown): boolean {
        if (typeof value !== "object" || value === null) return false
        return wrappers.has(value) || Function.prototype[Symbol.hasInstance].call(TypedEntity, value)
    }

    /** Fire an input on this entity (native `FireInput`). The FGD's inputs for this class are suggested. */
    FireInput(config: EntityFireInputConfig<this>): void {
        this.raw.FireInput({
            input: config.input,
            value: toNativeInputValue(config.value),
            caller: unwrap(config.caller),
            activator: unwrap(config.activator),
            delay: config.delay
        })
    }

    /** `FireInput` with positional arguments: `door.Input("SetSpeed", 400, { delay: 1 })`. The FGD's inputs for this class are suggested. */
    Input(input: InputNamesOf<this> | (string & {}), value?: InputValue, params?: FireParams): void {
        this.FireInput({ input, value, caller: params?.caller, activator: params?.activator, delay: params?.delay })
    }

    /** Connect one of this entity's outputs to a callback. Returns a connection id for `Entities.DisconnectOutput`. */
    ConnectOutput(output: OutputNamesOf<this>, callback: (inputData: OutputCallbackData) => void): number | undefined {
        return NativeEntities.ConnectOutput({ target: this.raw, output: output as string, callback: data => callback(wrapOutputData(data)) })
    }

    IsValid(): boolean {
        return this.raw.IsValid()
    }
    GetAbsOrigin(): Vec3 {
        return new Vec3(this.raw.GetAbsOrigin())
    }
    GetLocalOrigin(): Vec3 {
        return new Vec3(this.raw.GetLocalOrigin())
    }
    GetAbsAngles(): Euler {
        return new Euler(this.raw.GetAbsAngles())
    }
    GetLocalAngles(): Euler {
        return new Euler(this.raw.GetLocalAngles())
    }
    GetAbsVelocity(): Vec3 {
        return new Vec3(this.raw.GetAbsVelocity())
    }
    GetLocalVelocity(): Vec3 {
        return new Vec3(this.raw.GetLocalVelocity())
    }
    /** @deprecated Misspelled in cs_script itself and slated for removal there. Use {@link GetLocalVelocity}. */
    GetLocalVelcoity(): Vec3 {
        return new Vec3(this.raw.GetLocalVelocity())
    }
    GetAbsAngularVelocity(): Vec3 {
        return new Vec3(this.raw.GetAbsAngularVelocity())
    }
    GetLocalAngularVelocity(): Vec3 {
        return new Vec3(this.raw.GetLocalAngularVelocity())
    }
    GetEyeAngles(): Euler {
        return new Euler(this.raw.GetEyeAngles())
    }
    GetEyePosition(): Vec3 {
        return new Vec3(this.raw.GetEyePosition())
    }
    /**
     * Update the physics state of this entity (native `Teleport`).
     * Some entities (e.g. `point_teleport`) also have a parameterless `Teleport` *input*;
     * calling this with no arguments fires that input instead.
     */
    Teleport(newValues?: TeleportArgs, params?: FireParams): void
    /** @deprecated Mirrors the positional overload cs_script is removing. Use the `TeleportArgs` object form. */
    Teleport(newPosition: VectorInput | null, newAngles: AngleInput | null, newVelocity: VectorInput | null): void
    Teleport(newValues?: TeleportArgs | VectorInput | null, params?: FireParams | AngleInput | null, newVelocity?: VectorInput | null): void {
        if (isPositionalTeleport(newValues, params, newVelocity)) {
            this.raw.Teleport({
                position: (newValues as VectorInput | null) ?? undefined,
                angles: toQAngle((params as AngleInput | null) ?? undefined),
                velocity: newVelocity ?? undefined
            })
            return
        }
        if (newValues === undefined) {
            this.Input("Teleport", undefined, params as FireParams | undefined)
            return
        }
        const args = newValues as TeleportArgs
        this.raw.Teleport({
            position: args.position,
            angles: toQAngle(args.angles),
            velocity: args.velocity,
            angularVelocity: args.angularVelocity
        })
    }
    /**
     * Move this entity without resetting the client's interpolation history (native `Move`).
     * Prefer this over `Teleport` for continuous movement - teleporting every tick makes the
     * entity stutter on clients.
     */
    Move(newValues: TeleportArgs): void {
        this.raw.Move({
            position: newValues.position,
            angles: toQAngle(newValues.angles),
            velocity: newValues.velocity,
            angularVelocity: newValues.angularVelocity
        })
    }
    GetMoveType(): CSMoveType {
        return this.raw.GetMoveType()
    }
    SetMoveType(moveType: CSMoveType): void {
        this.raw.SetMoveType(moveType)
    }
    GetClassName(): string {
        return this.raw.GetClassName()
    }
    GetEntityName(): string {
        return this.raw.GetEntityName()
    }
    SetEntityName(name: string): void {
        this.raw.SetEntityName(name)
    }
    /**
     * The owning entity, wrapped. Typed from the native class, so a weapon's owner is a `PlayerPawn`
     * (Valve narrows `CSWeaponBase.GetOwner`) while a plain entity's owner is an `AnyEntity`.
     */
    GetOwner(): Wrapped<ReturnType<TRaw["GetOwner"]>> {
        const owner = this.raw.GetOwner()
        return (owner ? wrap(owner) : undefined) as Wrapped<ReturnType<TRaw["GetOwner"]>>
    }
    SetOwner(owner: Entity | TypedEntity | undefined): void {
        this.raw.SetOwner(unwrap(owner))
    }
    GetParent(): AnyEntity | undefined {
        const parent = this.raw.GetParent()
        return parent ? wrap(parent) : undefined
    }
    /**
     * Set this entity's movement parent.
     * Pass an entity to use the native immediate SetParent, or a target name string to fire the SetParent input.
     */
    SetParent(parent: Entity | TypedEntity | string | undefined, params?: FireParams): void {
        if (typeof parent === "string") {
            this.Input("SetParent", parent, params)
            return
        }
        this.raw.SetParent(unwrap(parent))
    }
    GetTeamNumber(): number {
        return this.raw.GetTeamNumber()
    }
    GetHealth(): number {
        return this.raw.GetHealth()
    }
    /**
     * Set this entity's health (native `SetHealth`).
     * Pass params (e.g. `{ delay: 5 }`) to fire the `SetHealth` input via the I/O system instead.
     */
    SetHealth(health: number, params?: FireParams): void {
        if (params === undefined) {
            this.raw.SetHealth(health)
            return
        }
        this.Input("SetHealth", health, params)
    }
    GetMaxHealth(): number {
        return this.raw.GetMaxHealth()
    }
    SetMaxHealth(health: number): void {
        this.raw.SetMaxHealth(health)
    }
    IsAlive(): boolean {
        return this.raw.IsAlive()
    }
    IsWorld(): boolean {
        return this.raw.IsWorld()
    }
    GetGroundEntity(): AnyEntity | undefined {
        const ground = this.raw.GetGroundEntity()
        return ground ? wrap(ground) : undefined
    }
    TakeDamage(damage: Omit<EntityDamage, "inflictor" | "attacker"> & { inflictor?: Entity | TypedEntity; attacker?: Entity | TypedEntity }): number {
        return this.raw.TakeDamage({
            ...damage,
            inflictor: unwrap(damage.inflictor),
            attacker: unwrap(damage.attacker)
        })
    }
    /**
     * Remove this entity from the world by firing the `Kill` input via the I/O system.
     * Optionally pass params, e.g. `{ delay: 5 }`.
     *
     * Always uses entity I/O rather than the native `Entity.Kill()` method: the native call
     * silently fails to remove some entity types (e.g. `info_spawngroup_landmark`) where the
     * input works. Use `.raw.Kill()` if you need the immediate native call.
     */
    Kill(params?: FireParams): void {
        this.Input("Kill", undefined, params)
    }
    Remove(): void {
        this.raw.Remove()
    }
}

/**
 * Compile-time guarantee that a `TypedEntity` (and therefore every generated FGD entity interface,
 * since they all extend it) can be passed anywhere a native `Entity` is expected.
 *
 * `TypedEntity` re-declares the whole native `Entity` surface rather than extending the class, so
 * this assertion is what stops the two drifting apart: if cs_script adds a method to `Entity` that
 * `TypedEntity` does not cover, this line fails the build instead of the failure surfacing in
 * consumer projects as "Property 'X' is missing in type 'PropDynamic' but required in type 'Entity'".
 */
type AssertTrue<T extends true> = T
export type _TypedEntityIsAssignableToNativeEntity = AssertTrue<TypedEntity extends Entity ? true : false>

/**
 * What a native value becomes once it has passed through a wrapper: entities come back wrapped,
 * vectors and angles become `Vec3`/`Euler`, arrays are converted element-wise and everything else
 * is untouched. This is the type-level twin of `fromNative`.
 *
 * The classes that reference each other (a pawn's controller has a pawn, a camera has its
 * player...) resolve to the named interfaces below rather than the generic `WrappedNative`. The
 * two are the same shape; the names are what let TypeScript follow the cycle. Most-derived
 * classes are tested first so a `C4` is not mistaken for a plain weapon.
 */
export type Wrapped<T> = T extends CSPlayerPawn
    ? PlayerPawn
    : T extends CSPlayerController
      ? PlayerController
      : T extends CSObserverPawn
        ? ObserverPawn
        : T extends CustomPlayerCamera
          ? PlayerCamera
          : T extends C4
            ? C4Weapon
            : T extends CSWeaponBase
              ? Weapon
              : T extends CSGrenadeProjectileBase
                ? GrenadeProjectile
                : T extends CSPlantedC4
                  ? PlantedC4
                  : T extends CSHostage
                    ? Hostage
                    : T extends Entity
                      ? WrappedNative<T>
                      : T extends QAngle
                        ? Euler
                        : T extends VectorInput
                          ? Vec3
                          : T extends readonly (infer Item)[]
                            ? Wrapped<Item>[]
                            : T

/** A native method with its result converted (see `Wrapped`); anything that is not a method is left alone. */
export type WrappedMember<T> = T extends (...args: infer Args) => infer Result ? (...args: Args) => Wrapped<Result> : T

/** The members a wrapper forwards to its native class, with converted results. `TypedEntity`'s own members win. */
export type WrappedMembers<TRaw> = { [K in keyof Omit<TRaw, keyof TypedEntity>]: WrappedMember<TRaw[K]> }

/**
 * A wrapped native entity: everything `TypedEntity` provides (entity I/O, `Vec3`/`Euler` results)
 * plus every method of the underlying native class that `TypedEntity` does not already replace.
 *
 * The forwarded methods convert their results too: a wrapped `CSPlayerPawn` keeps
 * `GetCustomCamera()`, and the camera it returns is itself wrapped, so `GetAbsOrigin()` on it is a
 * `Vec3`. Wrappers passed into those methods are unwrapped on the way in.
 */
export type WrappedNative<TRaw extends Entity> = TypedEntity<TRaw> & WrappedMembers<TRaw>

// The named wrappers. Each is exactly `WrappedNative<Class>`, spelled as an interface so the type
// has a stable identity - which is what lets TypeScript relate the mutually recursive pawn,
// controller, observer and camera types back to Valve's classes.

/** A wrapped player pawn: what player events, `FindEntitiesByClass("player")` and `controller.GetPlayerPawn()` hand you. */
export interface PlayerPawn extends TypedEntity<CSPlayerPawn>, WrappedMembers<CSPlayerPawn> {}
/** A wrapped player controller: what `Instance.GetPlayerController` and `pawn.GetPlayerController()` hand you. */
export interface PlayerController extends TypedEntity<CSPlayerController>, WrappedMembers<CSPlayerController> {}
/** A wrapped observer pawn: what `controller.GetObserverPawn()` hands you. */
export interface ObserverPawn extends TypedEntity<CSObserverPawn>, WrappedMembers<CSObserverPawn> {}
/** A wrapped custom camera: what `pawn.GetCustomCamera()` hands you. */
export interface PlayerCamera extends TypedEntity<CustomPlayerCamera>, WrappedMembers<CustomPlayerCamera> {}
/** A wrapped weapon: what weapon events, `pawn.GetActiveWeapon()` and friends hand you. */
export interface Weapon extends TypedEntity<CSWeaponBase>, WrappedMembers<CSWeaponBase> {}
/** A wrapped C4 weapon (the carried bomb, as opposed to a `PlantedC4`). */
export interface C4Weapon extends TypedEntity<C4>, WrappedMembers<C4> {}
/** A wrapped grenade projectile: what `OnGrenadeThrow`, `OnGrenadeBounce` and `SpawnGrenadeProjectile` hand you. */
export interface GrenadeProjectile extends TypedEntity<CSGrenadeProjectileBase>, WrappedMembers<CSGrenadeProjectileBase> {}
/** A wrapped planted bomb: what the bomb events hand you. */
export interface PlantedC4 extends TypedEntity<CSPlantedC4>, WrappedMembers<CSPlantedC4> {}
/** A wrapped hostage: what the hostage events and `pawn.GetHostage()` hand you. */
export interface Hostage extends TypedEntity<CSHostage>, WrappedMembers<CSHostage> {}

/**
 * Wrappers must still be accepted anywhere the native class is expected, so a wrapped pawn can
 * be handed to code typed against `CSPlayerPawn`. These fail the build if the conversion of
 * forwarded results ever breaks that.
 */
export type _WrappedPawnIsAssignableToNative = AssertTrue<PlayerPawn extends CSPlayerPawn ? true : false>
export type _WrappedControllerIsAssignableToNative = AssertTrue<PlayerController extends CSPlayerController ? true : false>
export type _WrappedCameraIsAssignableToNative = AssertTrue<PlayerCamera extends CustomPlayerCamera ? true : false>
export type _WrappedWeaponIsAssignableToNative = AssertTrue<Weapon extends CSWeaponBase ? true : false>
export type _WrappedProjectileIsAssignableToNative = AssertTrue<GrenadeProjectile extends CSGrenadeProjectileBase ? true : false>
export type _WrappedPlantedC4IsAssignableToNative = AssertTrue<PlantedC4 extends CSPlantedC4 ? true : false>
export type _WrappedHostageIsAssignableToNative = AssertTrue<Hostage extends CSHostage ? true : false>

/**
 * A TypedEntity with no compile-time class information.
 * At runtime any method call still works (unknown methods fire the input of the same name);
 * use `.Input(...)` when the input is not statically known.
 */
export type AnyEntity = TypedEntity & {
    readonly __entityClass?: string
}

const wrapperCache = new WeakMap<Entity, TypedEntity>()

const inputSetCache = new Map<string, ReadonlySet<string>>()

/**
 * Whether `name` is an entity input of the given classname according to the FGD.
 *
 * This is what lets a wrapper tell `door.Open()` (an input, fired through entity I/O) apart from
 * `pawn.planks` (a custom property that lives on the raw entity). Inputs are strictly declared in
 * the FGD, so anything not listed there for the class is a custom property. Classes the FGD does
 * not know have no inputs; fire those explicitly with `.Input(name)`.
 */
export const isEntityInput = (classname: string, name: string): boolean => {
    let inputs = inputSetCache.get(classname)
    if (!inputs) {
        inputs = new Set(entityInputs[classname] ?? [])
        inputSetCache.set(classname, inputs)
    }
    return inputs.has(name)
}

/**
 * Members the wrapper handles: its own (`TypedEntity`), then the raw entity's, then FGD inputs,
 * and finally custom properties - which read, write and delete straight through to the raw
 * entity, exactly as they would on a vanilla cs_script entity variable. So a custom property
 * that was never set reads as `undefined`, and one that is set survives being looked up again.
 */
const proxyHandler: ProxyHandler<TypedEntity> = {
    get(target, prop, receiver) {
        if (prop in target) return Reflect.get(target, prop, receiver)
        const raw = target.raw as unknown as Record<PropertyKey, unknown>
        const rawValue = raw[prop]
        if (typeof rawValue === "function") {
            // A native method: unwrap what goes in, convert what comes out (see toNative/fromNative).
            const method = rawValue as (...args: unknown[]) => unknown
            return (...args: unknown[]) => fromNative(method.apply(target.raw, args.map(toNative)))
        }
        // Anything else stored on the raw entity is a custom property - hand it back untouched.
        if (rawValue !== undefined || prop in raw) return rawValue
        if (typeof prop !== "string" || !isEntityInput(target.raw.GetClassName(), prop)) return undefined
        // An FGD input of this class: calling it fires the input through entity I/O.
        return (a?: unknown, b?: unknown) => {
            if (b !== undefined) {
                target.Input(prop, a as InputValue, b as FireParams)
            } else if (isFireParams(a)) {
                target.Input(prop, undefined, a)
            } else {
                target.Input(prop, a as InputValue)
            }
        }
    },
    set(target, prop, value, receiver) {
        if (prop in target) return Reflect.set(target, prop, value, receiver)
        ;(target.raw as unknown as Record<PropertyKey, unknown>)[prop] = value
        return true
    },
    has(target, prop) {
        return prop in target || prop in (target.raw as unknown as Record<PropertyKey, unknown>)
    },
    deleteProperty(target, prop) {
        if (prop in target) return false
        return delete (target.raw as unknown as Record<PropertyKey, unknown>)[prop]
    },
    // A wrapper is an instance of whatever its raw entity is, so the `instanceof` checks cs_script
    // code leans on (`ent instanceof BaseModelEntity`) give the same answer for a wrapper.
    getPrototypeOf(target) {
        return Object.getPrototypeOf(target.raw)
    }
}

/**
 * Wrap a native entity in a TypedEntity proxy.
 * Wrappers are cached per entity, so `wrap(e) === wrap(e)` always holds.
 */
export const wrap = <TRaw extends Entity>(raw: TRaw): WrappedNative<TRaw> => {
    // Wrapping a wrapper hands back the same wrapper rather than nesting them.
    if (raw instanceof TypedEntity) return raw as unknown as WrappedNative<TRaw>
    const cached = wrapperCache.get(raw)
    if (cached) return cached as WrappedNative<TRaw>
    // The Proxy forwards every member the native entity has, which is exactly what WrappedNative describes.
    const proxy = new Proxy(new TypedEntity(raw), proxyHandler) as WrappedNative<TRaw>
    wrapperCache.set(raw, proxy)
    wrappers.add(proxy)
    return proxy
}

/** Wrap an entity that may be absent. */
export const wrapOptional = <T extends Entity>(entity: T | undefined): WrappedNative<T> | undefined => (entity ? wrap(entity) : undefined)

/**
 * Wrap an entity as the class the registry says it is.
 *
 * The target type is always a conditional type over a type parameter, which TypeScript cannot
 * relate to the wrapper's declared type, so the cast is confined to this one helper.
 */
export const wrapAs = <T>(entity: Entity): T => wrap(entity) as unknown as T
