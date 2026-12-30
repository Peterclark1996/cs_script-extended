# cs_script-extended

A batteries-included TypeScript framework for **cs_script** in Counter-Strike 2 mapping.

- **Zero-config TypeScript + bundling** - one command to set up, `bun run dev` to work
- **Every CS2 entity, fully typed** - generated from the game's FGD files, every entity input is a method
- **Your maps, fully typed** - decodes the `.vmap` files in your `maps/` folder so entity names, template names and template contents autocomplete as you type
- **`Vec3` / `Euler` math** from [`@s2ze/math`](https://github.com/Source2ZE/cs_script) everywhere instead of plain `{x, y, z}` objects
- **A drop-in for `cs_script/point_script`** - `Instance`, `Entities`, `Console`, `GameRules` and every class and enum, under the same names with compatible signatures: switching an existing script over is a change to its import
- **All of cs_script, current** - entity spawning, game rules and convars, Panorama UI, player cameras, precaching, grenade spawning, the bomb and hostage lifecycles, player traces and `await`-able delays

## Quick start

In your addon folder (`.../Counter-Strike Global Offensive/content/csgo_addons/<your_map>`):

```sh
bunx cs_script-extended
bun run dev
```

The first command creates `package.json`, `tsconfig.json`, `rollup.config.js` and a sample `scripts/vscripts/main.ts`, then installs everything. It works in an empty folder or an existing project, where your existing files and package scripts are kept. `dev` watches your maps and scripts: saving a script rebuilds the bundle, saving a map in Hammer regenerates the map types.

Point a `point_script` entity at the built file (`scripts/vscripts/build/main.js`) and you're done.

## What you get

```ts
import { Euler, Vec3 } from "@s2ze/math"
import { Console, Entities, GameRules, Instance } from "cs_script-extended"
```

`Instance`, `Entities`, `Console` and `GameRules` mirror `cs_script/point_script` method for method,
and every class and enum it exports is re-exported - so moving an existing script over is a change
to its import line. On top of that you get:

### Typed entities from the FGD

`Entities.FindByClass` returns real typed objects. Every input the entity supports (from the game's FGD files) is a method - under the hood it's the native `FireInput`:

```ts
const [relay] = Entities.FindByClass("logic_relay")       // LogicRelay[]
relay?.Trigger()
relay?.Enable({ delay: 0.5 })                             // every input takes optional { caller, activator, delay }

for (const door of Entities.FindByClass("func_door")) {
    door.Open()
    door.SetSpeed(400)
}
```

Outputs are typed too - `ConnectOutput` only accepts outputs the entity actually has:

```ts
Entities.ConnectOutput({ target: relay, output: "OnTrigger", callback: () => Console.Log("fired!") })
relay.ConnectOutput("OnTrigger", () => {})                // also available on the entity itself
```

### Typed entity names from your vmaps

Anywhere an entity name is expected, every name from your `.vmap` files is suggested (any string is still allowed, wildcards included):

```ts
Entities.FireInput({ name: "my_door", input: "Open" })    // inputs are suggested from the entity's class

const [door] = Entities.FindByName("my_door")             // knows this is a FuncDoor from the map data
door?.Close()
```

`EntityNameOfClass` narrows a parameter to the map's names of one classname, so passing a name of the wrong kind of entity is a compile error:

```ts
import type { EntityNameOfClass } from "cs_script-extended"

const openDoor = (name: EntityNameOfClass<"func_door">) => Entities.FireInput({ name, input: "Open" })

openDoor("my_door")                                       // ok
openDoor("my_relay")                                      // error: my_relay is a logic_relay
```

### Typed spawning

`Entities.Spawn` creates entities from keyvalues, and the result is typed from the classnames you pass:

```ts
const [crate] = Entities.Spawn([
    { classname: "prop_dynamic", targetname: "crate", model: "models/props/crate.vmdl", origin: new Vec3(0, 0, 64), angles: new Euler(0, 90, 0) }
])
crate?.SetAnimationNotLooping("open")                    // a PropDynamic
```

`ForceSpawnTemplate` spawns a `point_template` by name. Because the framework has read your map, it knows exactly which entities the template spawns - the result has each entity as a typed, named property:

```ts
const spawned = Instance.ForceSpawnTemplate({
    template: "my_effect_template",
    origin: new Vec3(0, 0, 128),
    angles: new Euler(0, 90, 0)
})
if (spawned) {
    spawned.my_effect_particle.Start()                    // InfoParticleSystem, typed from the vmap
    spawned.my_effect_sound.StartSound()
    Console.Log(`spawned ${spawned.allEntities.length} entities`)
}
```

Entity name fixup is stripped automatically, so you always index by the name you gave the entity in Hammer. CS2 spawns template children as `name_<spawn id>`; the Source 1 `name&0001` form the FGD documents is handled too.

When several entities in the template share one name, that property is a tuple of all of them, with exactly as many slots as the map has entities of that name. It is assignable to a plain array if you would rather not carry the count around:

```ts
const barricade = Instance.ForceSpawnTemplate({ template: "window_barricade_template", origin })
if (barricade) {
    barricade.window_barricade_hammer.Kill()                  // one entity named "window_barricade_hammer" -> PropPhysics
    for (const plank of barricade.window_barricade_plank) {  // six entities named "window_barricade_plank" -> [PropDynamic, PropDynamic, PropDynamic, PropDynamic, PropDynamic, PropDynamic]
        plank.Disable()
    }
}
```

### Custom properties on entities

Vanilla cs_script lets you hang your own values off an entity variable, and they are still there
the next time you fetch that entity. Wrapped entities behave the same way: a member that is not one
of the class's FGD inputs is a custom property, read from and written straight to the raw entity:

```ts
// scripts/vscripts/types.d.ts - declare what you attach, on the native class
declare module "cs_script/point_script" {
    interface CSPlayerPawn {
        planks: number | undefined
    }
}

// anywhere
pawn.planks = (pawn.planks ?? 0) + 1        // undefined until set, then stored on the raw pawn
```

There is no ambiguity with inputs because every input is declared in the FGD: `door.Open()` fires
the `Open` input of a `func_door`, while `door.planks` is a property. For an input the FGD does
not list, fire it explicitly with `door.FireInput({ input: "Name", value })`.

### Vec3 / Euler everywhere

All vectors and angles returned by the framework are `Vec3` / `Euler` from `@s2ze/math`, with all their math helpers. Anything vector-shaped is accepted as input: a `Vec3`, a native `Vector` or a plain `{ x, y, z }`.

`@s2ze/math` is a peer dependency, so import `Vec3` and `Euler` from there; `init` installs it for you. If you link the framework locally (`bun link`), keep `nodeResolve({ dedupe: ["@s2ze/math"] })` in your rollup config so only one copy is bundled.

```ts
const player = Instance.GetPlayerController(0)?.GetPlayerPawn()
if (player) {
    const inFront = player.GetAbsOrigin().add(player.GetEyeAngles().forward.scale(100))
    Instance.DebugSphere({ center: inFront, radius: 16, duration: 5 })
}
```

This holds all the way down. Entities reached through other entities (`controller.GetPlayerPawn()`,
`pawn.GetCustomCamera()`, `weapon.GetOwner()`), event payloads and trace hits are all wrapped, so
`camera.GetAbsOrigin()` is a `Vec3` too. Vector and angle convars (`Console.GetConvarVector`) come
back the same way. The wrapped player types are exported as `PlayerPawn`, `PlayerController` and
`PlayerCamera` for your own signatures.

Wrapping does not get in the way of `instanceof`: a wrapped entity is an instance of everything its
native entity is, so the usual cs_script narrowing works unchanged:

```ts
const [prop] = Entities.FindByName("mdlchange.prop_dyn")
if (prop instanceof BaseModelEntity) prop.SetModelScale(2)
```

Nor does it get in the way of `===`. There is one wrapper per entity, and everything the framework
hands you is wrapped - including the `caller` and `activator` of `ConnectOutput` and `OnScriptInput`
callbacks - so the same entity always compares equal, wherever you got it from:

```ts
Instance.OnScriptInput("use_item", ({ activator }) => {
    if (weapon.GetOwner() === activator) Console.Log("used by its owner")
})
```

The exception is a raw entity you fetched yourself, through `.raw` or a `.native` API: JavaScript has no
way to make `===` treat it as equal to its wrapper. Pass it to `Instance.Wrap` first. In the other
direction, pass `.raw` when handing an entity to a `.native` API.

### Custom HUD (Panorama UI)

`custom_hud_layout` entities let a script drive a piece of Panorama UI. The framework types them
like any other entity, with the layout methods included:

```ts
const [layout] = Entities.FindByName("welcome_layout")      // typed as a custom_hud_layout
layout?.SetHasClassForPlayer(0, "dialog", "Dismissed", false)
layout?.SetDialogVariableString("dialog", "score", "1200")
layout?.SetInputCaptureEnabled(0, true)                      // cursor mode + clickable panels

Instance.OnCustomHudClicked(({ player, buttonId }) => {
    if (buttonId === "dismiss_button") layout?.SetInputCaptureEnabled(player.GetPlayerSlot(), false)
})
```

Full walkthrough - the `.xml`/`.css` files, the entity setup, and what Panorama supports - in
[docs/custom-hud.md](docs/custom-hud.md).

### Camera control

Every player pawn has an optional custom camera. Switch its mode and the player sees through it
while their pawn stays put - cutscenes, security monitors, third person:

```ts
const camera = pawn.GetCustomCamera()
camera.SetMode(CustomCameraMode.CONTROLLED)
camera.Move({ position: new Vec3(0, 0, 512), angles: new Euler(90, 0, 0) })
```

The camera keeps its native methods and gains `Vec3`/`Euler` results and `Move` like any other entity.
More in [docs/camera.md](docs/camera.md).

### The rest of cs_script

Match state, convars, grenade spawning, the bomb and hostage lifecycles, player traces, precaching
and `await`-able delays are all covered the same way:

```ts
await Instance.Delay(3)

GameRules.TerminateRound(CSRoundEndReason.CTS_WIN, 5)
Console.SetConvar("sv_infinite_ammo", 1)

Instance.SpawnGrenadeProjectile({ type: CSGrenadeType.SMOKE, position: new Vec3(0, 0, 128) })

Instance.OnBombPlant(({ plantedC4 }) => Console.Log(plantedC4.IsBombsiteA()))
Instance.OnHostageRescue(({ hostage }) => Console.Log(hostage.GetRescuer()?.GetPlayerController()?.GetPlayerName()))
Instance.OnGrenadeBounce(({ normal }) => Console.Log(normal.scale(10)))   // normal is a Vec3

const [player] = Entities.FindByClass("player")
if (player) Console.Log(Instance.TracePlayer({ start: destination, player }).startedInSolid)
```

See [docs/gameplay-apis.md](docs/gameplay-apis.md), which also has a migration table for each
cs_script update.

### Escape hatches

Nothing is taken away:

```ts
Instance.native                 // the untouched native cs_script Instance
Entities.native                 // ...Entities
Console.native                  // ...Console (GameRules has nothing to convert, so it is the native object)
someTypedEntity.raw             // the untouched native Entity
someTypedEntity.Input("AnyInputName", value, { delay: 1 })   // fire inputs dynamically
```

## Documentation

| Guide | What's in it |
| --- | --- |
| [docs/custom-hud.md](docs/custom-hud.md) | Panorama UI: layout files, the `custom_hud_layout` entity, classes, dialog variables, clicks and input capture |
| [docs/camera.md](docs/camera.md) | Player cameras: taking over the view, smooth movement, and recipes for cutscenes and third person |
| [docs/gameplay-apis.md](docs/gameplay-apis.md) | Delays, game rules, convars, precaching, move types, player traces, grenades, the bomb and hostages, radar and spectating, and migration tables |

## Commands

| Command | What it does |
| --- | --- |
| `bunx cs_script-extended` | Set up the current addon folder (`init` also works) |
| `bun run dev` | Watch maps + scripts, regenerate types and rebuild on change |
| `bun run build` | One-shot type generation + bundle |
| `bun run typegen` | Regenerate map types only |

These are `package.json` scripts added by setup, and you can change them freely. The CLI itself only does setup and `typegen`; bundling is plain rollup, so `build` runs `typegen` and then `rollup -c`.

`dev` runs `cs_script-extended typegen --watch` and `rollup -c --watch` side by side using `bun run --parallel`, which needs bun 1.3.9 or newer.

Options for `cs_script-extended typegen`: `--watch` (regenerate whenever a map is saved), `--maps <dir>` (default `./maps`), `--out <file>` (default `./scripts/vscripts/maps.generated.d.ts`).

If your project still calls `cs_script-extended dev` or `cs_script-extended build`, which no longer exist, run `bunx cs_script-extended` again to replace those scripts.

## How it works

- **FGD → types**: `scripts/generate-entities.ts` parses `csgo.fgd` (and everything it includes) from your CS2 install and generates one interface per entity class - inputs become methods, outputs become a typed union. These are compile-time only; at runtime a tiny `Proxy` turns unknown method calls into the native `FireInput`, so the shipped bundle stays small.
- **vmap → types**: `.vmap` files are Valve binary DMX (`dmx encoding binary 9 format vmap`). The framework decodes them directly (50MB maps parse in ~200ms), extracts every entity's `targetname`/`classname` and resolves `point_template` `Template01..64` references, then writes `scripts/vscripts/maps.generated.d.ts`, which plugs into the framework's types via declaration merging.
- **Bundling**: plain rollup with `@rollup/plugin-typescript`, `cs_script/point_script` marked external - the same proven setup used by hand-rolled cs_script projects.

## Developing the framework itself

```sh
bun install
bun run generate:entities   # re-parse the CS2 FGDs (run after game updates)
bun run build               # tsc -> dist
bun test                    # unit tests (FGD parser, runtime wrapper)
bun scripts/debug-vmap.ts <file.vmap>   # inspect a vmap's DMX structure
```

## Releasing

CI (`.github/workflows/ci.yml`) lints, tests and builds every push and pull request. On pushes to `main` it additionally publishes to npm - but only when `version` in `package.json` is not already on the registry. So releasing is just: bump the version, merge to `main`.

One repository secret is required for publishing (Settings → Secrets and variables → Actions):

| Secret | What it is |
| --- | --- |
| `NPM_TOKEN` | An npm access token with permission to publish this package (npmjs.com → Access Tokens → Generate New Token → Automation) |
