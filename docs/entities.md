# Entities, templates and vectors

How entities, templates, vectors and angles behave in the framework, in detail.

## Typed entities from the FGD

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
if (relay) {
    Entities.ConnectOutput({ target: relay, output: "OnTrigger", callback: () => Console.Log("fired!") })
    relay.ConnectOutput("OnTrigger", () => {})            // also available on the entity itself
}
```

## Typed entity names from your vmaps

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

## Typed spawning

`Entities.Spawn` creates entities from keyvalues, and the result is typed from the classnames you pass:

```ts
const [crate] = Entities.Spawn([
    { classname: "prop_dynamic", targetname: "crate", model: "models/my_map/crate.vmdl", origin: new Vec3(0, 0, 64), angles: new Euler(0, 90, 0) }
])
crate?.StartGlowing()                                  // a PropDynamic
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

## Custom properties on entities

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

## Vec3 / Euler everywhere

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
if (prop instanceof BaseModelEntity) {
    prop.SetModelScale(2)
}
```

Nor does it get in the way of `===`. There is one wrapper per entity, and everything the framework
hands you is wrapped - including the `caller` and `activator` of `ConnectOutput` and `OnScriptInput`
callbacks - so the same entity always compares equal, wherever you got it from:

```ts
Instance.OnScriptInput("use_item", ({ activator }) => {
    if (weapon.GetOwner() === activator) {
        Console.Log("used by its owner")
    }
})
```

The exception is a raw entity you fetched yourself, through `.raw` or a `.native` API: JavaScript has no
way to make `===` treat it as equal to its wrapper. Pass it to `Instance.Wrap` first. In the other
direction, pass `.raw` when handing an entity to a `.native` API.

## Escape hatches

Nothing is taken away:

```ts
Instance.native                 // the untouched native cs_script Instance
Entities.native                 // ...Entities
Console.native                  // ...Console (GameRules has nothing to convert, so it is the native object)
someTypedEntity.raw             // the untouched native Entity
someTypedEntity.Input("AnyInputName", value, { delay: 1 })   // fire inputs dynamically
```
