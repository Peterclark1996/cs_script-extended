# cs_script-extended

A drop-in upgrade for `cs_script`, the scripting API for Counter-Strike 2 maps.

Everything in `cs_script` works the same way under the same names. This package adds autocomplete for the entities in your map, lets you call entity inputs as methods, and catches misspelled inputs and outputs before you load the game.

## Install

You need [bun](https://bun.sh) 1.3.9 or newer.

### New project

1. In your addon folder (`.../Counter-Strike Global Offensive/content/csgo_addons/<your_map>`), run:

   ```sh
   bunx cs_script-extended
   bun run dev
   ```

2. In Hammer, add a `point_script` entity and set its script to `scripts/vscripts/build/main.js`.
3. Edit `scripts/vscripts/main.ts`. Every save rebuilds your script.

### Existing project

1. In your addon folder, run:

   ```sh
   bunx cs_script-extended
   ```

   This adds the dependencies and any missing `package.json` scripts. Your own scripts, `tsconfig.json` and `rollup.config.js` are kept.

2. Change the import in your scripts:

   ```diff
   - import { Entities, Instance } from "cs_script/point_script"
   + import { Entities, Instance } from "cs_script-extended"
   ```

3. Run `bun run dev`. If you already had your own `dev` script, also run `bun run typegen:watch` next to it, so the names in your maps autocomplete.

If you have your own rollup config, it needs `@rollup/plugin-node-resolve` and `external: ["cs_script/point_script"]`.

## Benefits

Each example shows the game's own `cs_script` first, then the same thing with `cs_script-extended`. A `^?` comment shows the type of the variable above it.

- [Inputs are methods](#inputs-are-methods)
- [Mistakes show up in your editor](#mistakes-show-up-in-your-editor)
- [Your editor knows your map](#your-editor-knows-your-map)
- [Functions can ask for the right kind of entity](#functions-can-ask-for-the-right-kind-of-entity)
- [Templates give you named entities](#templates-give-you-named-entities)
- [Spawned entities are typed](#spawned-entities-are-typed)
- [Positions and angles are already `Vec3` and `Euler`](#positions-and-angles-are-already-vec3-and-euler)
- [Angles can be written any way you like](#angles-can-be-written-any-way-you-like)
- [Existing scripts move over by changing the import](#existing-scripts-move-over-by-changing-the-import)

### Inputs are methods

Every input the game's FGD files list for an entity is a method on it.

**Before**

```ts
for (const door of Entities.FindByClass("func_door")) {
    door.FireInput({ input: "SetSpeed", value: 400 })
    door.FireInput({ input: "Open", delay: 0.5 })
}
```

**After**

```ts
for (const door of Entities.FindByClass("func_door")) {
    door.SetSpeed(400)
    door.Open({ delay: 0.5 })
}
```

### Mistakes show up in your editor

Input and output names are plain strings in `cs_script`, so nothing points out a typo.

**Before**

```ts
const [relay] = Entities.FindByName("my_relay")
if (relay) {
    relay.FireInput({ input: "Triger" })                   // no error
    Entities.ConnectOutput({
        target: relay,
        output: "OnTriger",                                // no error
        callback: () => Console.Log("triggered")
    })
}
```

**After**

```ts
const [relay] = Entities.FindByName("my_relay")
if (relay) {
    relay.Triger()                                         // error: did you mean 'Trigger'?
    Entities.ConnectOutput({
        target: relay,
        output: "OnTriger",                                // error: not an output of logic_relay
        callback: () => Console.Log("triggered")
    })
}
```

### Your editor knows your map

While `bun run dev` is running, your `.vmap` files are read each time you save in Hammer. Entity names autocomplete, and each name comes back as the right kind of entity.

**Before**

```ts
const [door] = Entities.FindByName("my_door")
//     ^? Entity | undefined
door?.FireInput({ input: "Close" })
```

**After**

```ts
const [door] = Entities.FindByName("my_door")
//     ^? FuncDoor | undefined
door?.Close()
```

### Functions can ask for the right kind of entity

**Before**

```ts
const openDoor = (name: string) => Entities.FireInput({ name, input: "Open" })

openDoor("my_door")
openDoor("my_relay")                                       // no error, but a logic_relay has no Open input
```

**After**

```ts
const openDoor = (name: EntityNameOfClass<"func_door">) => Entities.FireInput({ name, input: "Open" })

openDoor("my_door")
openDoor("my_relay")                                       // error: my_relay is not a func_door
```

### Templates give you named entities

Spawn a `point_template` by name and use its entities by the names you gave them in Hammer.

**Before**

```ts
const origin = { x: 0, y: 0, z: 128 }
const [template] = Entities.FindByName("my_effect_template")
if (template instanceof PointTemplate) {
    const spawned = template.ForceSpawn(origin)
    // Spawned names get a suffix, such as "my_effect_particle_12"
    const particle = spawned?.find(entity => entity.GetEntityName().startsWith("my_effect_particle"))
    //    ^? Entity | undefined
    const sound = spawned?.find(entity => entity.GetEntityName().startsWith("my_effect_sound"))
    particle?.FireInput({ input: "Start" })
    sound?.FireInput({ input: "StartSound" })
}
```

**After**

```ts
const origin = { x: 0, y: 0, z: 128 }
const spawned = Instance.ForceSpawnTemplate({ template: "my_effect_template", origin })
const particle = spawned?.my_effect_particle
//    ^? InfoParticleSystem | undefined
const sound = spawned?.my_effect_sound
particle?.Start()
sound?.StartSound()
```

### Spawned entities are typed

**Before**

```ts
const [crate] = Entities.Spawn([{ classname: "prop_dynamic", model: "models/my_map/crate.vmdl" }])
//     ^? Entity | undefined
crate?.FireInput({ input: "StartGlowing" })
```

**After**

```ts
const [crate] = Entities.Spawn([{ classname: "prop_dynamic", model: "models/my_map/crate.vmdl" }])
//     ^? PropDynamic | undefined
crate?.StartGlowing()
```

### Positions and angles are already `Vec3` and `Euler`

`cs_script-extended` works with [`@s2ze/math`](https://github.com/Source2ZE/cs_script). You still import `Vec3` and `Euler` from there to make your own, but you no longer need to convert what the game gives you. Every position and angle is already a `Vec3` or `Euler`, including in events and traces.

**Before**

```ts
import { Euler, Vec3 } from "@s2ze/math"
import { Instance } from "cs_script/point_script"

const pawn = Instance.GetPlayerController(0)?.GetPlayerPawn()
if (pawn) {
    const origin = new Vec3(pawn.GetAbsOrigin())
    //    ^? Vec3
    const angles = new Euler(pawn.GetEyeAngles())
    //    ^? Euler

    // Move the player forwards and up a little, and turn them around
    pawn.Teleport({
        position: origin.add(angles.forward.scale(100)).add(new Vec3(0, 0, 16)),
        angles: new Euler(0, angles.yaw + 180, 0)
    })
}
```

**After**

```ts
import { Euler, Vec3 } from "@s2ze/math"
import { Instance } from "cs_script-extended"

const pawn = Instance.GetPlayerController(0)?.GetPlayerPawn()
if (pawn) {
    const origin = pawn.GetAbsOrigin()
    //    ^? Vec3
    const angles = pawn.GetEyeAngles()
    //    ^? Euler

    // Move the player forwards and up a little, and turn them around
    pawn.Teleport({
        position: origin.add(angles.forward.scale(100)).add(new Vec3(0, 0, 16)),
        angles: new Euler(0, angles.yaw + 180, 0)
    })
}
```

### Angles can be written any way you like

**Before**

```ts
prop.Teleport({ angles: { pitch: 0, yaw: 90, roll: 0 } })
```

**After**

```ts
prop.Teleport({ angles: new Euler(0, 90, 0) })
prop.Teleport({ angles: "0 90 0" })                        // as written in Hammer
prop.Teleport({ angles: { pitch: 0, yaw: 90, roll: 0 } })  // still works
```

### Existing scripts move over by changing the import

`Instance`, `Entities`, `Console`, `GameRules` and every class and enum keep their names. Older `Instance` methods that Valve plans to remove, such as `Instance.FindEntityByName`, will keep working here. Anything you need from the original is still available through `.native` and `.raw`.

**Before**

```ts
import { Console, Entities, Instance } from "cs_script/point_script"
```

**After**

```ts
import { Console, Entities, Instance } from "cs_script-extended"
```

## Learn cs_script

The [Source 2 Wiki](https://www.source2.wiki/Scripting/Counter-Strike%202/cs_script/introduction) has an introduction to `cs_script`, the full API and Valve's example scripts. It all applies here too.
