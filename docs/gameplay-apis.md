# Gameplay APIs

Everything cs_script exposes beyond entities and UI: the bomb, grenades, weapons, player traces,
movement types, and `await`-able delays. All of it is on the extended `Instance`, with `Vec3`/`Euler`
results and wrapped entities where the framework can improve on the native shape.

## Waiting

`Instance.Delay(seconds)` resolves on the nearest tick, so a sequence reads top to bottom instead of
as a chain of think callbacks:

```ts
Instance.OnRoundStart(async () => {
    Instance.EntFireAtName({ name: "intro_sound", input: "StartSound" })
    await Instance.Delay(3)
    Instance.EntFireAtName({ name: "gate", input: "Open" })
    await Instance.Delay(1.5)
    Instance.Msg("gate is open")
})
```

`await Instance.Delay(0)` waits a single tick - useful as the body of a per-tick loop.

## Movement

`Move` updates an entity's physics state *without* resetting the client's interpolation history.
`Teleport` still exists and still resets it - which is correct for a hard cut and wrong for anything
continuous, where it shows up as visible stutter:

```ts
const platform = Instance.FindEntityByName("moving_platform")
platform?.Move({ position: next, angles: new Euler(0, yaw, 0) })   // smooth
platform?.Teleport({ position: spawnPoint })                       // hard cut
```

Both take the framework's flexible inputs: `Vec3`, a plain `{x, y, z}`, an `Euler`, a `QAngle`, or a
`"pitch yaw roll"` string.

Move types decide how an entity moves at all:

```ts
import { CSMoveType } from "cs_script-extended"

for (const player of Instance.FindEntitiesByClass("player")) {
    player.SetMoveType(CSMoveType.NOCLIP)
    if (player.GetMoveType() === CSMoveType.LADDER) Instance.Msg("on a ladder")
}
```

`CSMoveType` covers `NONE`, `WALK`, `FLYGRAVITY`, `VPHYSICS`, `NOCLIP`, `OBSERVER`, `LADDER` and
`CUSTOM`.

## Player traces

`TracePlayer` sweeps a player's own collision hull, colliding exactly as that player would - the
right tool for "can they stand here?" and "where would they end up?" questions that a `TraceBox`
only approximates:

```ts
const player = Instance.FindEntityByClass("player")
if (player) {
    // Would this teleport destination fit them?
    const test = Instance.TracePlayer({ start: destination, player })
    if (!test.startedInSolid) player.Teleport({ position: destination })

    // How far can they slide forwards?
    const forward = player.GetEyeAngles().forward.scale(256)
    const slide = Instance.TracePlayer({ start: player.GetAbsOrigin(), end: player.GetAbsOrigin().add(forward), player })
    Instance.DebugSphere({ center: slide.end, radius: 8, duration: 2 })
}
```

Omit `end` to just test whether `start` is a valid position. Pass `isDucked` to override the player's
current stance. `end` and `normal` come back as `Vec3`.

## Grenades

### Spawning

`SpawnGrenadeProjectile` creates a live grenade. With a `thrower` it behaves exactly like one that
player threw - damage, flashes and scoring are all attributed to them:

```ts
import { CSGrenadeType, Instance, Vec3 } from "cs_script-extended"

const pawn = Instance.GetPlayerController(0)?.GetPlayerPawn()
if (pawn) {
    Instance.SpawnGrenadeProjectile({
        type: CSGrenadeType.HE,
        thrower: pawn,
        throwStrength: 0.5      // 0..1, defaults to a full-strength throw
    })
}
```

Without a thrower it is ownerless, and `position` becomes required:

```ts
const smoke = Instance.SpawnGrenadeProjectile({
    type: CSGrenadeType.SMOKE,
    position: new Vec3(0, 0, 128),
    velocity: new Vec3(0, 0, 200)
})
smoke.Detonate()
```

Grenade types: `HE`, `FLASHBANG`, `MOLOTOV`, `INCENDIARY`, `DECOY`, `SMOKE`.

The result is a wrapped projectile, so it keeps `GetThrower()`, `GetGrenadeType()` and `Detonate()`
while gaining `Vec3` results, entity I/O and `Kill({ delay })`.

### Tracking one

```ts
Instance.OnGrenadeThrow(({ weapon, projectile }) => {
    Instance.Msg(`${weapon.GetData().GetName()} -> ${projectile.GetGrenadeType()}`)
})

Instance.OnGrenadeBounce(({ projectile, hitEntity, normal }) => {
    const nade = Instance.Wrap(projectile)       // keeps Detonate(), adds Vec3 results
    // normal is already a Vec3, so the maths is right there
    const spark = nade.GetAbsOrigin().add(normal.scale(4))
    Instance.DebugLine({ start: spark, end: spark.add(normal.scale(16)), duration: 2 })
    if (hitEntity.GetEntityName() === "kill_zone") nade.Detonate()
})
```

Projectiles found in the world are typed too - `hegrenade_projectile`, `flashbang_projectile`,
`smokegrenade_projectile`, `molotov_projectile` and `decoy_projectile` all resolve to the native
grenade class:

```ts
for (const nade of Instance.FindEntitiesByClass("smokegrenade_projectile")) nade.Detonate()
```

## The bomb

The plant and defuse lifecycle is now seven separate events, and the C4 comes back as a typed
`CSPlantedC4` rather than a bare entity:

```ts
Instance.OnBombPlantStart(({ planter }) => Instance.Msg(`${planter.GetEntityName()} started planting`))
Instance.OnBombPlantAbort(() => Instance.Msg("plant aborted"))
Instance.OnBombPlant(({ plantedC4 }) => {
    Instance.Msg(plantedC4.IsBombsiteA() ? "planted at A" : "planted at B")
    Instance.Msg(`explodes at ${plantedC4.GetExplodeTime()}`)
})

Instance.OnBombDefuseStart(({ plantedC4 }) => Instance.Msg(`defuse ends at ${plantedC4.GetDefuseFinishTime()}`))
Instance.OnBombDefuseAbort(() => Instance.Msg("defuse aborted"))
Instance.OnBombDefuse(({ plantedC4 }) => Instance.Msg(`defused by ${plantedC4.GetDefuser()?.GetEntityName()}`))
Instance.OnBombExplode(({ plantedC4 }) => Instance.Msg(plantedC4.IsExploded()))
```

`CSPlantedC4` exposes `IsBombsiteA` / `IsBombsiteB`, `GetPlanter`, `GetDefuser`, `IsActive`,
`IsExploded`, `IsDefused`, `GetPlantTime`, `GetExplodeTime`, `GetDefuseStartTime` and
`GetDefuseFinishTime`. Times are game times, so compare them against `Instance.GetGameTime()`.

The carried bomb is a `C4` with its own plant state, reachable from the pawn:

```ts
const c4 = pawn.GetC4()
if (c4?.GetPlantStartTime() !== undefined) c4.AbortPlant()
```

Defuse kits and the current defuse target live on the pawn:

```ts
pawn.SetHasDefuser(true)
Instance.Msg(pawn.GetDefuseTarget()?.GetPlantTime())
```

## Weapons

```ts
Instance.OnWeaponPickup(({ weapon }) => Instance.Msg(`picked up ${weapon.GetData().GetName()}`))
Instance.OnWeaponDrop(({ weapon, dropper }) => Instance.Msg(`${dropper.GetEntityName()} dropped ${weapon.GetData().GetName()}`))
```

## Server info

```ts
if (Instance.IsDedicatedServer()) Instance.ServerCommand("mp_autoteambalance 0")
```

## Migrating from the previous cs_script

The 2026 CS2 update changed a few existing signatures. These are Valve's changes, passed through
faithfully - if your script stops compiling after upgrading, it is almost certainly one of these:

| Before | Now |
| --- | --- |
| `OnBombPlant(({ plantedC4, planter }) => …)` where `plantedC4: Entity` | `plantedC4` is a `CSPlantedC4`; `planter` is optional and deprecated |
| `OnBombDefuse(({ plantedC4, defuser }) => …)` where `plantedC4: Entity` | `plantedC4` is a `CSPlantedC4`; `defuser` is deprecated |
| `OnGrenadeBounce(({ projectile, bounces }) => …)` | Also gets `hitEntity` and `normal`; `bounces` is deprecated |
| `OnBulletImpact(({ hitEntity }) => …)` | `hitEntity` is now optional |
| `OnPlayerChat(({ player }) => …)` | `player` is now optional |
| `OnGrenadeThrow(({ projectile }) => …)` where `projectile: Entity` | `projectile` is a `CSGrenadeProjectileBase` |
| `ModifyPlayerDamageEvent.inflictor` / `PlayerDamageEvent.inflictor` | Now optional |

Nothing was removed - `RegisterCheatCommand` simply lost its experimental marker.
