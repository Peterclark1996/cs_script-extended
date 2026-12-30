# Gameplay APIs

Everything cs_script exposes beyond entity I/O and UI: match state, convars, spawning, the bomb and
hostages, grenades, weapons, player traces, movement types, and `await`-able delays. cs_script splits
this across four objects, and so does the framework:

| Import | What lives there |
| --- | --- |
| `Instance` | Events, think/delay, traces, players, grenade spawning, precaching, debug drawing, save data |
| `Entities` | Finding, spawning and firing inputs on entities, and connecting outputs |
| `Console` | Logging, convars and console commands |
| `GameRules` | Warmup, rounds, scores and team money |

Each one has the same methods as its `cs_script/point_script` counterpart, with `Vec3`/`Euler` results
and wrapped entities where the framework can improve on the native shape.

## Waiting

`Instance.Delay(seconds)` resolves on the nearest tick, so a sequence reads top to bottom instead of
as a chain of think callbacks:

```ts
Instance.OnRoundStart(async () => {
    Entities.FireInput({ name: "intro_sound", input: "StartSound" })
    await Instance.Delay(3)
    Entities.FireInput({ name: "gate", input: "Open" })
    await Instance.Delay(1.5)
    Console.Log("gate is open")
})
```

`await Instance.Delay(0)` waits a single tick - useful as the body of a per-tick loop.

## Game rules

`GameRules` is the match itself: warmup, the round clock, scores and money. It has nothing to convert,
so it is Valve's own object, re-exported:

```ts
import { CSRoundEndReason, CSTeamMoneyReason, GameRules } from "cs_script-extended"

const T = 2
const CT = 3

if (GameRules.IsWarmupPeriod()) {
    GameRules.EndWarmup()
}

// Score first, then end the round, so the round end sees the new score
GameRules.AddTeamScore(CT, 1)
GameRules.TerminateRound(CSRoundEndReason.CTS_WIN, 5)

// Pay everyone on T the usual loss bonus (amount 0 = use the convar for that reason)
GameRules.AddTeamMoney(T, CSTeamMoneyReason.LOSER_BONUS)

Console.Log(`round ${GameRules.GetRoundsPlayed()}, ${GameRules.GetRoundRemainingTime()}s left`)
```

`TerminateRound` counts as a round played unless it is a draw, never adds to team scores itself, and
does nothing if the round has already ended. `StartWarmup()` restarts the round into warmup;
`IsFreezePeriod()` and `IsTeamIntroPeriod()` report the other pre-round phases.

## Console and convars

```ts
Console.Log("hello")

Console.SetConvar("sv_infinite_ammo", 1)
Console.SetConvar("mp_warmup_pausetimer", true)

const cheats = Console.GetConvarBoolean("sv_cheats")
const gravity = Console.GetConvarNumber("sv_gravity")
const anything = Console.GetConvarString("mp_roundtime")    // any convar, as a string

Console.ServerCommand("bot_add")
Console.ClientCommand(0, "slot3")
Console.RegisterCheatCommand("my_map_debug", args => Console.Log(`debug ${args}`))
```

Every getter returns `undefined` for a convar that does not exist. `GetConvarVector` and
`GetConvarQAngle` hand back a `Vec3` and an `Euler`, and `SetConvar` takes either.

## Spawning and precaching

`Entities.Spawn` creates entities straight from keyvalues - the same keys you would set in Hammer.
The result is typed from the classnames you pass:

```ts
const [crate] = Entities.Spawn([
    {
        classname: "prop_dynamic",
        targetname: "spawned_crate",
        model: "models/my_map/crate.vmdl",
        origin: new Vec3(0, 0, 64),
        angles: "0 90 0"
    }
])
crate?.StartGlowing()
```

Valve marks `Spawn` **experimental**.

A model, particle, material or sound that was not in the map when it loaded causes a hitch the
first time it is used. `Instance.Precache` loads it ahead of time on the server and every client:

```ts
const precache = Instance.Precache({ resources: ["models/my_map/crate.vmdl"], entities: ["prop_dynamic"] })
while (precache && !precache.IsLoadedForAll()) {
    await Instance.Delay(0)
}
// ...now spawn or SetModel without a hitch
precache?.Release()   // once nothing needs it any more
```

`resources` takes `.vmdl`, `.vpcf`, `.vmat` and `.vsnd` paths; `entities` takes classnames. The
handle also reports `IsServerLoaded()` and per-player `IsClientLoaded(playerSlot)`. Precaching is
experimental too.

## Movement

`Move` updates an entity's physics state *without* resetting the client's interpolation history.
`Teleport` still exists and still resets it - which is correct for a hard cut and wrong for anything
continuous, where it shows up as visible stutter:

```ts
const [platform] = Entities.FindByName("moving_platform")
platform?.Move({ position: next, angles: new Euler(0, yaw, 0) })   // smooth
platform?.Teleport({ position: spawnPoint })                       // hard cut
```

Both take the framework's flexible inputs: `Vec3`, a plain `{x, y, z}`, an `Euler`, a `QAngle`, or a
`"pitch yaw roll"` string.

Move types decide how an entity moves at all:

```ts
import { CSMoveType } from "cs_script-extended"

for (const player of Entities.FindByClass("player")) {
    player.SetMoveType(CSMoveType.NOCLIP)
    if (player.GetMoveType() === CSMoveType.LADDER) {
        Console.Log("on a ladder")
    }
}
```

`CSMoveType` covers `NONE`, `WALK`, `FLYGRAVITY`, `VPHYSICS`, `NOCLIP`, `OBSERVER`, `LADDER` and
`CUSTOM`.

Player pawns can also have their view turned directly:

```ts
pawn.SetEyeAngles(new Euler(0, 180, 0))
```

## Player traces

`TracePlayer` sweeps a player's own collision hull, colliding exactly as that player would - the
right tool for "can they stand here?" and "where would they end up?" questions that a `TraceBox`
only approximates:

```ts
const [player] = Entities.FindByClass("player")
if (player) {
    // Would this teleport destination fit them?
    const test = Instance.TracePlayer({ start: destination, player })
    if (!test.startedInSolid) {
        player.Teleport({ position: destination })
    }

    // How far can they slide forwards?
    const forward = player.GetEyeAngles().forward.scale(256)
    const slide = Instance.TracePlayer({ start: player.GetAbsOrigin(), end: player.GetAbsOrigin().add(forward), player })
    Instance.DebugSphere({ center: slide.end, radius: 8, duration: 2 })
}
```

Omit `end` to just test whether `start` is a valid position. Pass `isDucked` to override the player's
current stance. `end` and `normal` come back as `Vec3`.

## Players and bots

```ts
Instance.OnPlayerTeamChanged(({ player, oldTeam }) => Console.Log(`${oldTeam} -> ${player.GetTeamNumber()}`))

// A player taking over (or handing back) a bot
Instance.OnBotControl(({ controller }) => {
    const bot = controller.GetControlledBotPawn()
    Console.Log(controller.IsControllingBot() ? `now playing as ${bot?.GetEntityName()}` : "back in their own body")
})

// Full health and ammo - and alive again with the default loadout if they were dead
Instance.OnPlayerKill(async ({ player }) => {
    await Instance.Delay(1)
    if (player.IsValid() && !player.IsAlive()) {
        player.Reset()
    }
})
```

`Reset()` also cancels any bot takeover.

## Grenades

### Spawning

`SpawnGrenadeProjectile` creates a live grenade. With a `thrower` it behaves exactly like one that
player threw - damage, flashes and scoring are all attributed to them:

```ts
import { Vec3 } from "@s2ze/math"
import { CSGrenadeType, Instance } from "cs_script-extended"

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
    Console.Log(`${weapon.GetData().GetName()} -> ${projectile.GetGrenadeType()}`)
})

Instance.OnGrenadeBounce(({ projectile, hitEntity, normal }) => {
    // projectile arrives wrapped (keeps Detonate(), has Vec3 results) and normal is already a Vec3
    const spark = projectile.GetAbsOrigin().add(normal.scale(4))
    Instance.DebugLine({ start: spark, end: spark.add(normal.scale(16)), duration: 2 })
    if (hitEntity.GetEntityName() === "kill_zone") {
        projectile.Detonate()
    }
})
```

Projectiles found in the world are typed too - `hegrenade_projectile`, `flashbang_projectile`,
`smokegrenade_projectile`, `molotov_projectile` and `decoy_projectile` all resolve to the native
grenade class:

```ts
for (const nade of Entities.FindByClass("smokegrenade_projectile")) {
    nade.Detonate()
}
```

## The bomb

The plant and defuse lifecycle is seven separate events, and the C4 comes back as a typed
`CSPlantedC4` rather than a bare entity:

```ts
Instance.OnBombPlantStart(({ planter }) => Console.Log(`${planter.GetEntityName()} started planting`))
Instance.OnBombPlantAbort(() => Console.Log("plant aborted"))
Instance.OnBombPlant(({ plantedC4 }) => {
    Console.Log(plantedC4.IsBombsiteA() ? "planted at A" : "planted at B")
    Console.Log(`explodes at ${plantedC4.GetExplodeTime()}`)
})

Instance.OnBombDefuseStart(({ plantedC4 }) => Console.Log(`defuse ends at ${plantedC4.GetDefuseFinishTime()}`))
Instance.OnBombDefuseAbort(() => Console.Log("defuse aborted"))
Instance.OnBombDefuse(({ plantedC4 }) => Console.Log(`defused by ${plantedC4.GetDefuser()?.GetEntityName()}`))
Instance.OnBombExplode(({ plantedC4 }) => Console.Log(plantedC4.IsExploded()))
```

`CSPlantedC4` exposes `IsBombsiteA` / `IsBombsiteB`, `GetPlanter`, `GetDefuser`, `IsActive`,
`IsExploded`, `IsDefused`, `GetPlantTime`, `GetExplodeTime`, `GetDefuseStartTime` and
`GetDefuseFinishTime`. Times are game times, so compare them against `Instance.GetGameTime()`.

The carried bomb is a `C4` with its own plant state, reachable from the pawn:

```ts
const c4 = pawn.GetC4()
if (c4?.GetPlantStartTime() !== undefined) {
    c4.AbortPlant()
}
```

Defuse kits and the current defuse target live on the pawn:

```ts
pawn.SetHasDefuser(true)
Console.Log(pawn.GetDefuseTarget()?.GetPlantTime())
```

## Hostages

Hostages get the same treatment: six events, and a typed `CSHostage` (exported wrapped as `Hostage`):

```ts
Instance.OnHostagePickUpStart(({ hostage }) => Console.Log(`pick up ends at ${hostage.GetPickUpFinishTime()}`))
Instance.OnHostagePickUpAbort(({ player }) => Console.Log(`${player.GetEntityName()} let go`))
Instance.OnHostagePickUp(({ hostage }) => Console.Log(`carried by ${hostage.GetRescuer()?.GetEntityName()}`))
Instance.OnHostageDrop(({ dropper }) => Console.Log(`${dropper.GetEntityName()} dropped a hostage`))
Instance.OnHostageRescue(({ hostage }) => Console.Log(hostage.IsRescued()))
Instance.OnHostageKill(({ attacker }) => Console.Log(`killed by ${attacker?.GetEntityName() ?? "the world"}`))
```

`CSHostage` exposes `IsBeingPickedUp`, `IsBeingCarried`, `IsRescued`, `GetRescuer` (whoever is
picking it up, carrying it, or rescued it), `GetPickUpStartTime` and `GetPickUpFinishTime`. From the
other side, `pawn.GetHostage()` is the hostage a player is picking up or carrying.

`hostage_entity` entities found in the map are typed as hostages too:
`Entities.FindByClass("hostage_entity")`.

## Spectating, radar and observable points

Observer pawns can be steered:

```ts
import { CSObserverMode } from "cs_script-extended"

const observer = Instance.GetPlayerController(0)?.GetObserverPawn()
if (observer) {
    observer.SetObserverMode(CSObserverMode.CHASE)
    if (!observer.SetObserverTarget(pawn)) {
        Console.Log("can't watch that")
    }
    Console.Log(observer.GetObserverTarget()?.GetEntityName())
}
```

Two point entities hook into the spectator and map UI, and both are typed with their native methods
when you look them up:

- **`radar_element`** shows an icon on the radar and overview map:

  ```ts
  import { CSRadarColor, CSRadarIcon } from "cs_script-extended"

  for (const marker of Entities.FindByClass("radar_element")) {
      marker.SetIcon(CSRadarIcon.C4)
      marker.SetColor(CSRadarColor.RED)
      marker.SetVisibleToTeam(2, true)
  }
  ```

- **`observable_element`** is something a player can spectate once every teammate is dead:

  ```ts
  const [camera] = Entities.FindByClass("observable_element")
  camera?.SetObservableModelEntity(securityCameraModel)
  camera?.SetObservableForTeam(3, false)
  ```

## Weapons

```ts
Instance.OnWeaponPickup(({ weapon }) => Console.Log(`picked up ${weapon.GetData().GetName()}`))
Instance.OnWeaponDrop(({ weapon, dropper }) => Console.Log(`${dropper.GetEntityName()} dropped ${weapon.GetData().GetName()}`))
```

## Server info

```ts
if (Instance.IsDedicatedServer()) {
    Console.ServerCommand("mp_autoteambalance 0")
}
Console.Log(`${Instance.GetMapName()}: game type ${Instance.GetGameType()}, mode ${Instance.GetGameMode()}`)
```

## Migrating

### November 2026: `Entities`, `Console` and `GameRules`

This update split `Instance` up. The old methods still exist on `Instance`, marked deprecated - and in
the framework they forward to their new homes rather than to Valve's deprecated originals, so they
keep working after Valve removes them. Move over when convenient:

| Before | Now |
| --- | --- |
| `Instance.FindEntityByName(name)` | `Entities.FindByName(name)[0]` |
| `Instance.FindEntitiesByName(name)` | `Entities.FindByName(name)` |
| `Instance.FindEntityByClass(cls)` / `FindEntitiesByClass(cls)` | `Entities.FindByClass(cls)[0]` / `Entities.FindByClass(cls)` |
| `Instance.EntFireAtName({ name, input, ... })` | `Entities.FireInput({ name, input, ... })` |
| `Instance.EntFireAtTarget({ target, input, ... })` | `target.FireInput({ input, ... })` |
| `Instance.ConnectOutput(target, output, callback)` | `Entities.ConnectOutput({ target, output, callback })` |
| `Instance.DisconnectOutput(id)` | `Entities.DisconnectOutput(id)` |
| `Instance.Msg(text)` | `Console.Log(text)` |
| `Instance.ServerCommand` / `ClientCommand` / `RegisterCheatCommand` | `Console.ServerCommand` / `ClientCommand` / `RegisterCheatCommand` |
| `Instance.IsWarmupPeriod` / `IsFreezePeriod` / `GetRoundsPlayed` | `GameRules.IsWarmupPeriod` / `IsFreezePeriod` / `GetRoundsPlayed` |
| `Instance.GetRoundRemainingTime` / `SetRoundRemainingTime` | `GameRules.GetRoundRemainingTime` / `SetRoundRemainingTime` |

Two things were removed outright, and one value changed:

| Change | What to do |
| --- | --- |
| `pawn.GetCamera()` and the `CSPlayerCamera` class are gone | Use `pawn.GetCustomCamera()` - see [camera.md](camera.md#migrating-from-csplayercamera) |
| `observer.GetObserverMode()` / `SetObserverMode()` are typed with `CSObserverMode` instead of `number` | Numeric code still compiles; prefer the enum members (`NONE`, `FIXED`, `IN_EYE`, `CHASE`, `ROAMING`) |
| Valve's declaration of `CSWeaponAttackType.INVALID` is now `0` (was `-1`), which puts `PRIMARY` at `1` and `SECONDARY` at `2` | Compare against the enum members, never raw numbers |

Everything new in this update is covered above: `GameRules`, `Console` convars, `Entities.Spawn`,
`Instance.Precache`, the hostage events and `CSHostage`, `OnBotControl`, `OnPlayerTeamChanged`,
`pawn.Reset()` and `SetEyeAngles()`, observer targets, `radar_element` / `observable_element`, and
`Reset()` / `ResetForPlayer()` on custom HUD layouts.

### September 2026

This update changed a few existing signatures. These are Valve's changes, passed through faithfully:

| Before | Now |
| --- | --- |
| `OnBombPlant(({ plantedC4, planter }) => …)` where `plantedC4: Entity` | `plantedC4` is a `CSPlantedC4`; `planter` is optional and deprecated |
| `OnBombDefuse(({ plantedC4, defuser }) => …)` where `plantedC4: Entity` | `plantedC4` is a `CSPlantedC4`; `defuser` is deprecated |
| `OnGrenadeBounce(({ projectile, bounces }) => …)` | Also gets `hitEntity` and `normal`; `bounces` is deprecated |
| `OnBulletImpact(({ hitEntity }) => …)` | `hitEntity` is now optional |
| `OnPlayerChat(({ player }) => …)` | `player` is now optional |
| `OnGrenadeThrow(({ projectile }) => …)` where `projectile: Entity` | `projectile` is a `CSGrenadeProjectileBase` |
| `ModifyPlayerDamageEvent.inflictor` / `PlayerDamageEvent.inflictor` | Now optional |
