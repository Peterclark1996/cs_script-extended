# Camera control

CS2 gives every player pawn an optional `CSPlayerCamera` - move it and the player sees through it,
while their pawn stays exactly where it was. Cutscenes, security-camera monitors, top-down views and
third-person modes are all the same trick.

> Valve marks this API **experimental** - it may change in a future CS2 update.

## Getting a camera

There is at most one camera per pawn, created the first time you ask for it:

```ts
import { CSPlayerCamera, Euler, Instance, Vec3, type WrappedNative } from "cs_script-extended"

const pawn = Instance.GetPlayerController(0)?.GetPlayerPawn()
if (pawn) {
    const camera = Instance.Wrap(pawn.GetCamera())
    camera.Teleport({ position: new Vec3(0, 0, 512), angles: new Euler(90, 0, 0) })
    camera.SetEnabled(true)
}
```

`Instance.Wrap` is worth the extra call: the camera is a normal entity, so wrapping it gives you
`Vec3`/`Euler` results, `SetParent`, and everything else the framework adds - while keeping
`SetEnabled` and `SetIsControllingAngles` from the native class.

The camera belongs to the *pawn*, so a player who respawns has a new one. Re-fetch it rather than
holding on to the old reference:

```ts
Instance.OnPlayerReset(({ player }) => {
    const camera = Instance.Wrap(player.GetCamera())
    camera.SetEnabled(false)
})
```

## The API

| Method | What it does |
| --- | --- |
| `SetEnabled(enabled)` | Take over the player's view (`false` hands it back to their pawn) |
| `IsEnabled()` | Whether this camera is currently driving the view |
| `SetIsControllingAngles(controlling)` | `false` lets the player look around freely from the camera's position |

Everything else is ordinary entity movement: `Teleport`, `Move`, `SetParent`, and so on.

## Moving the camera smoothly

`Teleport` resets the client's interpolation history, which is what you want for a hard cut but not
for continuous movement - a camera teleported every tick visibly stutters. Use `Move` instead:

```ts
const camera = Instance.Wrap(pawn.GetCamera())
camera.SetEnabled(true)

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

    if (fraction < 1) Instance.SetNextThink(Instance.GetGameTime())
    else camera.SetEnabled(false)
})
Instance.SetNextThink(Instance.GetGameTime())
```

The same loop reads well with `Delay` if you would rather not manage think state:

```ts
const flyTo = async (camera: WrappedNative<CSPlayerCamera>, from: Vec3, to: Vec3, seconds: number) => {
    const beganAt = Instance.GetGameTime()
    for (;;) {
        const fraction = Math.min((Instance.GetGameTime() - beganAt) / seconds, 1)
        camera.Move({ position: from.lerpTo(to, fraction) })
        if (fraction >= 1) return
        await Instance.Delay(0)
    }
}
```

## Recipes

### Look at a point in the world

```ts
const camera = Instance.Wrap(pawn.GetCamera())
const position = new Vec3(0, 0, 400)
camera.Teleport({ position, angles: position.lookAt(target) })
camera.SetEnabled(true)
```

### Let the player look around from a fixed viewpoint

Handy for a spectator perch or a security camera the player can pan:

```ts
camera.Teleport({ position: new Vec3(512, 0, 320) })
camera.SetIsControllingAngles(false)   // the player's mouse drives the angles
camera.SetEnabled(true)
```

### Third person, following the pawn

Parent the camera to the pawn and offset it:

```ts
const camera = Instance.Wrap(pawn.GetCamera())
const wrappedPawn = Instance.Wrap(pawn)          // so the eye position/angles come back as Vec3/Euler
camera.SetParent(pawn)
camera.Teleport({ position: wrappedPawn.GetEyePosition().add(wrappedPawn.GetEyeAngles().forward.scale(-120)) })
camera.SetIsControllingAngles(false)
camera.SetEnabled(true)
```

### Hand the view back

```ts
camera.SetEnabled(false)
```

Always turn the camera off at the end of whatever it was doing - a round restart or a player death
will not do it for you if the pawn survives.
