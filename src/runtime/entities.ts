import type { Entity, EntityKeyValue } from "cs_script/point_script"
import { Entities as NativeEntities } from "cs_script/point_script"
import type { EntityClassArg, EntityNameArg, InputNamesForName, OutputNamesOf, WrappedEntityForClass, WrappedEntityForName } from "./registry.js"
import {
    type AngleInput,
    type FireParams,
    type InputValue,
    type OutputCallbackData,
    type TypedEntity,
    toNativeInputValue,
    toQAngle,
    toRawEntity,
    unwrap,
    type VectorInput,
    wrapAs,
    wrapOutputData
} from "./typed-entity.js"

/** What `Entities.FireInput` takes. Entity names from your vmaps are suggested, and so are the inputs of the entity a name refers to. */
export interface FireInputConfig<N extends EntityNameArg> extends FireParams {
    /** The targetname to fire at. Every entity with this name receives the input. Wildcards such as `"cover.*"` work as they do natively. */
    name: N
    input: InputNamesForName<N> | (string & {})
    value?: InputValue
}

/** What `Entities.ConnectOutput` takes. For a typed entity only its FGD outputs are accepted. */
export interface ConnectOutputConfig<T extends Entity | TypedEntity> {
    target: T
    output: OutputNamesOf<T>
    /** `caller` and `activator` are the raw native entities; a vector `value` is a `Vec3`. */
    callback: (inputData: OutputCallbackData) => unknown
}

/**
 * One entity for `Entities.Spawn`: its classname (FGD classnames are suggested), where to put it,
 * and any other keyvalues by their Hammer key name (`targetname`, `model`, `rendercolor`, ...).
 * `origin` takes any vector shape and `angles` any angle shape, `"pitch yaw roll"` strings included.
 */
export type EntitySpawnConfig<C extends EntityClassArg = EntityClassArg> = {
    classname: C
    origin?: VectorInput
    angles?: AngleInput
} & { [key: string]: EntityKeyValue }

type NativeSpawnConfig = Parameters<typeof NativeEntities.Spawn>[0][number]

/** Hand a spawn config to the native side: angles in any shape become a `QAngle`, and an absent one stays absent. */
const toNativeSpawnConfig = (config: EntitySpawnConfig): NativeSpawnConfig => {
    const { angles, ...rest } = config
    return angles === undefined ? rest : { ...rest, angles: toQAngle(angles) }
}

/**
 * The extended cs_script `Entities` API: finding, spawning and wiring up entities.
 *
 * A drop-in replacement for `import { Entities } from "cs_script/point_script"` whose results are
 * typed wrappers - the FGD class of every entity name in your vmaps, every input as a method, and
 * `Vec3` / `Euler` for vectors and angles.
 *
 * The unmodified native object is available as `Entities.native`.
 */
export class ExtendedEntities {
    /** The unmodified cs_script `Entities`. */
    readonly native = NativeEntities

    /**
     * Spawn a set of entities from keyvalues. The result is typed from the classnames you pass:
     * ```ts
     * const [prop] = Entities.Spawn([{ classname: "prop_dynamic", model: "models/props/crate.vmdl", origin: new Vec3(0, 0, 64) }])
     * prop?.SetAnimationNotLooping("open")
     * ```
     * @experimental Valve marks `Entities.Spawn` experimental - it may change in a future CS2 update.
     */
    Spawn<C extends EntityClassArg>(entities: readonly EntitySpawnConfig<C>[]): WrappedEntityForClass<C>[] {
        return NativeEntities.Spawn(entities.map(toNativeSpawnConfig)).map(entity => wrapAs<WrappedEntityForClass<C>>(entity))
    }

    /** Find all entities with the specified name. Names (and result types) come from your vmaps. */
    FindByName<N extends EntityNameArg>(name: N): WrappedEntityForName<N>[] {
        return NativeEntities.FindByName(name).map(entity => wrapAs<WrappedEntityForName<N>>(entity))
    }

    /** Find all entities of the specified class, as typed entities with all of their inputs as methods. */
    FindByClass<C extends EntityClassArg>(className: C): WrappedEntityForClass<C>[] {
        return NativeEntities.FindByClass(className).map(entity => wrapAs<WrappedEntityForClass<C>>(entity))
    }

    /**
     * Fire an input on all entities with the specified name. Names from your vmaps are suggested, and so
     * are the inputs of the entity the name refers to. Angle values may be an `Euler`.
     */
    FireInput<N extends EntityNameArg>(config: FireInputConfig<N>): void {
        NativeEntities.FireInput({
            name: config.name,
            input: config.input as string,
            value: toNativeInputValue(config.value),
            caller: unwrap(config.caller),
            activator: unwrap(config.activator),
            delay: config.delay
        })
    }

    /**
     * Connect an output of an entity to a callback. For typed entities only the entity's actual FGD
     * outputs are accepted (use `Entities.native.ConnectOutput` with `.raw` for dynamic outputs).
     * Returns a connection id for `DisconnectOutput`.
     *
     * The callback's `caller` and `activator` are raw native entities, so `activator instanceof CSPlayerPawn`
     * works; wrap them with `Instance.Wrap` when you want `Vec3` results.
     */
    ConnectOutput<T extends Entity | TypedEntity>(config: ConnectOutputConfig<T>): number | undefined {
        return NativeEntities.ConnectOutput({
            target: toRawEntity(config.target),
            output: config.output as string,
            callback: data => config.callback(wrapOutputData(data))
        })
    }

    /** Disconnect an output connection made by `ConnectOutput`. */
    DisconnectOutput(connectionId: number): void {
        NativeEntities.DisconnectOutput(connectionId)
    }
}

/** Valve's name for the type of `Entities`. */
export type IEntities = ExtendedEntities

/**
 * The extended cs_script `Entities`. Use exactly like the native one:
 * ```ts
 * import { Entities } from "cs_script-extended"
 * ```
 */
export const Entities = new ExtendedEntities()
