import { Euler, Vec3 } from "@s2ze/math"
import type { Color, ColorArg } from "cs_script/point_script"
import { Console as NativeConsole } from "cs_script/point_script"
import type { VectorInput } from "./typed-entity.js"

/** A value `Console.SetConvar` accepts. `Vec3` and `Euler` both qualify. */
export type ConvarValue = boolean | number | string | VectorInput | { pitch: number; yaw: number; roll: number } | ColorArg

/**
 * The extended cs_script `Console` API: logging, ConVars and ConCommands.
 *
 * A drop-in replacement for `import { Console } from "cs_script/point_script"` whose vector and
 * angle convars come back as `Vec3` / `Euler`.
 *
 * The unmodified native object is available as `Console.native`.
 */
export class ExtendedConsole {
    /** The unmodified cs_script `Console`. */
    readonly native = NativeConsole

    /** Log a message to the console. */
    Log(text: unknown): void {
        NativeConsole.Log(text)
    }

    /** Get the value of a boolean convar. */
    GetConvarBoolean(name: string): boolean | undefined {
        return NativeConsole.GetConvarBoolean(name)
    }
    /** Get the value of a numeric convar. */
    GetConvarNumber(name: string): number | undefined {
        return NativeConsole.GetConvarNumber(name)
    }
    /** Get the value of any convar, converted to a string. */
    GetConvarString(name: string): string | undefined {
        return NativeConsole.GetConvarString(name)
    }
    /** Get the value of a Vector convar, as a `Vec3`. */
    GetConvarVector(name: string): Vec3 | undefined {
        const value = NativeConsole.GetConvarVector(name)
        return value ? new Vec3(value) : undefined
    }
    /** Get the value of a QAngle convar, as an `Euler`. */
    GetConvarQAngle(name: string): Euler | undefined {
        const value = NativeConsole.GetConvarQAngle(name)
        return value ? new Euler(value) : undefined
    }
    /** Get the value of a Color convar. */
    GetConvarColor(name: string): Color | undefined {
        return NativeConsole.GetConvarColor(name)
    }
    /** Set the value of a convar. */
    SetConvar(name: string, value: ConvarValue): void {
        NativeConsole.SetConvar(name, value)
    }

    /** Issue the specified command to the specified client. */
    ClientCommand(playerSlot: number, command: string): void {
        NativeConsole.ClientCommand(playerSlot, command)
    }
    /** Issue a command. */
    ServerCommand(command: string): void {
        NativeConsole.ServerCommand(command)
    }
    /** Creates a console command that will run the specified callback. The command will only work when sv_cheats is true. */
    RegisterCheatCommand(name: string, callback: (args: string) => void): void {
        NativeConsole.RegisterCheatCommand(name, callback)
    }
}

/** Valve's name for the type of `Console`. */
export type IConsole = ExtendedConsole

/**
 * The extended cs_script `Console`. Use exactly like the native one:
 * ```ts
 * import { Console } from "cs_script-extended"
 * ```
 */
export const Console = new ExtendedConsole()
