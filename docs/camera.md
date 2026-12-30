# Camera control

CS2 gives every player pawn an optional `CustomPlayerCamera` - switch its mode and the player sees
through it, while their pawn stays exactly where it was. Cutscenes, security-camera monitors,
top-down views and third-person modes are all the same trick.

> Valve marks this API **experimental** - it may change in a future CS2 update. The older
> `GetCamera()` / `CSPlayerCamera` API was removed in the November 2026 update; see
> [Migrating from CSPlayerCamera](#migrating-from-csplayercamera).

## Getting a camera

There is at most one camera per pawn, created the first time you ask for it:

```ts
import { Euler, Vec3 } from "@s2ze/math"
import { CustomCameraMode, Instance } from "cs_script-extended"

const pawn = Instance.GetPlayerController(0)?.GetPlayerPawn()
if (pawn) {
    const camera = pawn.GetCustomCamera()
    camera.Teleport({ position: new Vec3(0, 0, 512), angles: new Euler(90, 0, 0) })
    camera.SetMode(CustomCameraMode.CONTROLLED)
}
```

The camera arrives wrapped like every entity the framework hands you: a normal entity with
`Vec3`/`Euler` results, `SetParent`, and everything else the framework adds - while keeping
`SetMode`, `GetMode` and `SetFollowConfig` from the native class. Its type is exported as
`PlayerCamera`.

The camera belongs to the *pawn*, so a player who respawns has a new one. Re-fetch it rather than
holding on to the old reference:

```ts
Instance.OnPlayerReset(({ player }) => {
    player.GetCustomCamera().SetMode(CustomCameraMode.DISABLED)
})
```

## The API

| Method | What it does |
| --- | --- |
| `SetMode(mode)` | Pick which `CustomCameraMode` drives the player's view (see below) |
| `GetMode()` | The mode currently in effect |
| `SetFollowConfig(config)` | Configure `FOLLOW_POSITION` mode: what to follow and from where |
| `GetPlayer()` | The pawn this camera belongs to |

### Modes

| `CustomCameraMode` | Position | Angles |
| --- | --- | --- |
| `DISABLED` | Player's eyes | Player's eyes - the normal view |
| `CONTROLLED` | Camera entity's origin | Camera entity's angles - you drive both |
| `CONTROLLED_POSITION` | Camera entity's origin | Player's mouse - a fixed viewpoint they can look around from |
| `FOLLOW_POSITION` | An offset around a followed entity (`SetFollowConfig`) | Player's mouse - third person |

Everything else is ordinary entity movement: `Teleport`, `Move`, `SetParent`, and so on. The
`CameraFollowConfig` type is exported for when you want to build the follow configuration up front.

## Moving the camera smoothly

`Teleport` resets the client's interpolation history, which is what you want for a hard cut but not
for continuous movement - a camera teleported every tick visibly stutters. Use `Move` instead:

```ts
const camera = pawn.GetCustomCamera()
camera.SetMode(CustomCameraMode.CONTROLLED)

const start = new Vec3(0, 0, 128)
const end = new Vec3(1024, 0, 512)
const duration = 5
const beganAt = Instance.GetGameTime()

Instance.SetThink(() => {
    const elapsed = Instance.GetGameTime() - beganAt
    const fraction = Math.min(elapsed / duration, 1)

    camera.Move({
        position: start.lerpTo(end, fraction),
        angles: Euler.Zero
    })

    if (fraction < 1) {
        Instance.SetNextThink(Instance.GetGameTime())
    } else {
        camera.SetMode(CustomCameraMode.DISABLED)
    }
})
Instance.SetNextThink(Instance.GetGameTime())
```

The same loop reads well with `Delay` if you would rather not manage think state:

```ts
const flyTo = async (camera: PlayerCamera, from: Vec3, to: Vec3, seconds: number) => {
    const beganAt = Instance.GetGameTime()
    for (;;) {
        const fraction = Math.min((Instance.GetGameTime() - beganAt) / seconds, 1)
        camera.Move({ position: from.lerpTo(to, fraction) })
        if (fraction >= 1) {
            return
        }
        await Instance.Delay(0)
    }
}
```

## Recipes

### Look at a point in the world

```ts
const camera = pawn.GetCustomCamera()
const position = new Vec3(0, 0, 400)
camera.Teleport({ position, angles: position.lookAt(target) })
camera.SetMode(CustomCameraMode.CONTROLLED)
```

### Let the player look around from a fixed viewpoint

Handy for a spectator perch or a security camera the player can pan:

```ts
camera.Teleport({ position: new Vec3(512, 0, 320) })
camera.SetMode(CustomCameraMode.CONTROLLED_POSITION)   // the player's mouse drives the angles
```

### Third person, following the pawn

`FOLLOW_POSITION` does the following for you - no parenting or per-tick movement needed. The
`cameraOffset` is rotated by the player's eye angles, with x forward, y left and z up, so a negative
x sits the camera behind them:

```ts
const camera = pawn.GetCustomCamera()
camera.SetFollowConfig({
    followEntity: pawn,
    followEyes: true,                       // offset from the eyes rather than the feet
    cameraOffset: new Vec3(-120, 0, 20),    // 120 units back, 20 up
    clipCameraOffset: true                  // pull in rather than clip through walls
})
camera.SetMode(CustomCameraMode.FOLLOW_POSITION)
```

The same mode also follows *another* entity - a vehicle, a boss, a moving platform - by pointing
`followEntity` at it.

### Hand the view back

```ts
camera.SetMode(CustomCameraMode.DISABLED)
```

Always disable the camera at the end of whatever it was doing - a round restart or a player death
will not do it for you if the pawn survives.

## Migrating from CSPlayerCamera

| Before | After |
| --- | --- |
| `pawn.GetCamera()` | `pawn.GetCustomCamera()` |
| `camera.SetEnabled(true)` | `camera.SetMode(CustomCameraMode.CONTROLLED)` |
| `camera.SetEnabled(false)` | `camera.SetMode(CustomCameraMode.DISABLED)` |
| `camera.IsEnabled()` | `camera.GetMode() !== CustomCameraMode.DISABLED` |
| `camera.SetIsControllingAngles(false)` | `camera.SetMode(CustomCameraMode.CONTROLLED_POSITION)` |
| Parent the camera to the pawn for third person | `camera.SetFollowConfig({ followEntity: pawn, ... })` then `FOLLOW_POSITION` |

`GetCamera()` and `CSPlayerCamera` no longer exist in cs_script, so the framework no longer exports them either.
