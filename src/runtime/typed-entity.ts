import { Euler, Vec3 } from "@s2ze/math"
import type { CSMoveType, Entity, EntityDamage, InputValue as NativeInputValue, QAngle } from "cs_script/point_script"
import { Instance as Native } from "cs_script/point_script"
import type { OutputNamesOf } from "./registry.js"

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

const isAngleObject = (value: unknown): value is QAngle => typeof value === "object" && value !== null && "pitch" in value && "yaw" in value && "roll" in value

/** Convert extended input values to something the native EntFire accepts. */
export const toNativeInputValue = (value: InputValue | undefined): NativeInputValue => {
    if (isAngleObject(value)) return `${value.pitch} ${value.yaw} ${value.roll}`
    return value
}

export const toQAngle = (angle: AngleInput | undefined): QAngle | undefined => {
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

/**
 * The runtime wrapper around a native cs_script Entity.
 *
 * All vector/angle results come back as `Vec3`/`Euler` from `@s2ze/math`.
 * Any method that is not defined here (or on the underlying native entity)
 * is treated as an entity input and fired via `EntFireAtTarget` - the
 * generated FGD types describe exactly which inputs each entity class has.
 */
export class TypedEntity<TRaw extends Entity = Entity> {
    readonly raw: TRaw

    constructor(raw: TRaw) {
        this.raw = raw
    }

    /** Fire an arbitrary input on this entity via the I/O system. */
    Input(input: string, value?: InputValue, params?: FireParams): void {
        Native.EntFireAtTarget({
            target: this.raw,
            input,
            value: toNativeInputValue(value),
            caller: unwrap(params?.caller),
            activator: unwrap(params?.activator),
            delay: params?.delay
        })
    }

    /** Connect one of this entity's outputs to a callback. Returns a connection id for `Instance.DisconnectOutput`. */
    ConnectOutput(
        output: OutputNamesOf<this>,
        callback: (inputData: { value?: NativeInputValue; caller?: Entity; activator?: Entity }) => void
    ): number | undefined {
        return Native.ConnectOutput(this.raw, output as string, callback)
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
    GetOwner(): AnyEntity | undefined {
        const owner = this.raw.GetOwner()
        return owner ? wrap(owner) : undefined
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
 * A wrapped native entity: everything `TypedEntity` provides (entity I/O, `Vec3`/`Euler` results)
 * plus every method of the underlying native class that `TypedEntity` does not already replace.
 *
 * This is what `Instance.Wrap` returns, so wrapping a `CSPlayerPawn` keeps `GetCamera()`,
 * wrapping a `CustomHudLayout` keeps `SetHasClass()`, and so on.
 */
export type WrappedNative<TRaw extends Entity> = TypedEntity<TRaw> & Omit<TRaw, keyof TypedEntity>

/**
 * A TypedEntity with no compile-time class information.
 * At runtime any method call still works (unknown methods fire the input of the same name);
 * use `.Input(...)` when the input is not statically known.
 */
export type AnyEntity = TypedEntity & {
    readonly __entityClass?: string
}

const wrapperCache = new WeakMap<Entity, TypedEntity>()

const proxyHandler: ProxyHandler<TypedEntity> = {
    get(target, prop, receiver) {
        if (prop in target) return Reflect.get(target, prop, receiver)
        const raw = target.raw as unknown as Record<PropertyKey, unknown>
        const rawValue = raw[prop]
        if (typeof rawValue === "function") return (rawValue as (...args: unknown[]) => unknown).bind(target.raw)
        if (rawValue !== undefined) return rawValue
        if (typeof prop !== "string") return undefined
        // Unknown member: treat the call as firing the entity input of the same name.
        return (a?: unknown, b?: unknown) => {
            if (b !== undefined) {
                target.Input(prop, a as InputValue, b as FireParams)
            } else if (isFireParams(a)) {
                target.Input(prop, undefined, a)
            } else {
                target.Input(prop, a as InputValue)
            }
        }
    }
}

/**
 * Wrap a native entity in a TypedEntity proxy.
 * Wrappers are cached per entity, so `wrap(e) === wrap(e)` always holds.
 */
export const wrap = <TRaw extends Entity>(raw: TRaw): WrappedNative<TRaw> => {
    const cached = wrapperCache.get(raw)
    if (cached) return cached as WrappedNative<TRaw>
    // The Proxy forwards every member the native entity has, which is exactly what WrappedNative describes.
    const proxy = new Proxy(new TypedEntity(raw), proxyHandler) as WrappedNative<TRaw>
    wrapperCache.set(raw, proxy)
    return proxy
}
