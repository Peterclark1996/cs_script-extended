# Custom HUD (Panorama UI)

CS2 lets a `point_script` drive a piece of Panorama UI through a `custom_hud_layout` entity. This
page covers the whole loop: the files, the entity, and the typed API `cs_script-extended` gives you.

> Valve marks this API **experimental** - it may change in a future CS2 update.

## 1. Add the layout files

Two files live in your addon, outside `scripts/`:

```
<your_addon>/
├── panorama/
│   ├── layout/custom_game/welcome.xml
│   └── styles/custom_game/welcome.css
├── maps/
└── scripts/vscripts/
```

`panorama/layout/custom_game/welcome.xml`:

```xml
<root>
    <styles>
        <include src="file://{resources}/styles/custom_game/welcome.css" />
    </styles>

    <Panel class="Root">
        <Panel id="dialog" class="Dismissed">
            <Label class="Body" text="Welcome to the map!" />
            <Label class="Score" text="Score: {s:score}" />
            <Button id="dismiss_button">
                <Label text="Dismiss" />
            </Button>
        </Panel>
    </Panel>
</root>
```

`panorama/styles/custom_game/welcome.css`:

```css
.Root {
    width: 100%;
    height: 100%;
}

#dialog {
    width: 350px;
    horizontal-align: center;
    margin-top: 220px;
    flow-children: down;
    padding: 20px;
    background-color: #000000ee;
    border: 1px solid gold;
    font-size: 30px;
    color: white;

    transition-property: opacity;
    transition-duration: 0.1s;
    opacity: 1;

    &.Dismissed {
        opacity: 0;
    }
}

#dismiss_button {
    horizontal-align: center;
    border-radius: 4px;
    padding: 8px 15px;
    margin-top: 20px;
    background-color: #000000bb;
    &:hover {
        background-color: #777777bb;
    }
}
```

### What Panorama supports here

Only a small subset of Panorama is available to a `custom_hud_layout`:

| Element | Attributes |
| --- | --- |
| `<Panel>` | `id`, `class`, `hittest` |
| `<Label>` | `id`, `class`, `hittest`, `text` |
| `<Image>` | `id`, `class`, `hittest`, `src` |
| `<Button>` | `id`, `class` |

CSS styling works (including `:hover`, transitions and nested `&.Class` rules). **Panorama events and
client-side JavaScript are not supported** - every bit of behaviour comes from your cs_script instead.

Anything you want to address from script needs an `id`. Anything you want to show or hide is a CSS
class you toggle. Anything whose text changes is a dialog variable - `{s:score}` above.

### Reacting to the rest of the HUD

The game sets these classes on an ancestor of your layout while the matching part of its own HUD is
up, so your CSS can get out of the way without any script:

| Class | Set while |
| --- | --- |
| `HUD_TEAMINTRO_VISIBLE` | The team intro plays |
| `HUD_BUYMENU_VISIBLE` | The buy menu is open |
| `HUD_SCOREBOARD_VISIBLE` | The scoreboard is open |
| `HUD_WINPANEL_VISIBLE` | The round-end win panel shows |
| `HUD_ENDOFMATCH_VISIBLE` | The end-of-match screen shows |
| `HUD_TEAMMENU_VISIBLE` | The team select menu is open |
| `HUD_CHAT_VISIBLE` | Chat is open |

```css
.HUD_SCOREBOARD_VISIBLE #dialog,
.HUD_BUYMENU_VISIBLE #dialog {
    opacity: 0;
}
```

## 2. Add the entity to your map

Place a `custom_hud_layout` point entity in Hammer and set:

| Property | Value |
| --- | --- |
| `Name` | `welcome_layout` |
| `Layout` | `panorama/layout/custom_game/welcome.vxml` |
| `Observable` | Tick to show each player's own version of the layout to whoever is spectating them |

Note the compiled extension: you author `welcome.xml`, and the entity points at `welcome.vxml`
(likewise `.css` compiles to `.vcss`, which is what the `<include src>` resolves to at runtime).

## 3. Drive it from TypeScript

Once the map is saved, `bun run dev` picks the entity up and the name is typed, along with every
method of the native layout class:

```ts
import { Entities, Instance } from "cs_script-extended"

const [layout] = Entities.FindByName("welcome_layout")   // typed as a custom_hud_layout

const show = (playerSlot: number) => {
    layout?.SetHasClassForPlayer(playerSlot, "dialog", "Dismissed", false)
    layout?.SetInputCaptureEnabled(playerSlot, true)
}

const hide = (playerSlot: number) => {
    layout?.SetHasClassForPlayer(playerSlot, "dialog", "Dismissed", true)
    layout?.SetInputCaptureEnabled(playerSlot, false)
}

Instance.OnPlayerActivate(({ player }) => show(player.GetPlayerSlot()))

Instance.OnCustomHudClicked(event => {
    if (event.buttonId === "dismiss_button") {
        hide(event.player.GetPlayerSlot())
    }
})
```

`Entities.FindByClass("custom_hud_layout")` works just as well.

### The API

Every method comes in an all-players form and a per-player form. The per-player value overrides the
all-player one; omitting the last argument reverts to the all-player value.

| Method | What it does |
| --- | --- |
| `SetHasClass(panelId, className, hasClass?)` | Add/remove a CSS class on a panel, for everyone |
| `SetHasClassForPlayer(playerSlot, panelId, className, hasClass?)` | …for one player |
| `SetDialogVariableString(panelId, variableName, value)` | Set a `{s:name}` value, for everyone |
| `SetDialogVariableStringForPlayer(playerSlot, panelId, variableName, value?)` | …for one player |
| `SetInputCaptureEnabled(playerSlot, enabled)` | Put a player in cursor mode and make this layout clickable |
| `IsInputCaptureEnabled(playerSlot)` | Whether this layout is currently capturing that player |
| `Reset()` | Reset the layout to its original state, for everyone |
| `ResetForPlayer(playerSlot)` | Reset one player's overrides to their original state |

```ts
layout?.SetDialogVariableString("dialog", "score", "0")
layout?.SetDialogVariableStringForPlayer(0, "dialog", "score", "1200")
```

### Clicks

`OnCustomHudClicked` fires for `<Button>` clicks, and only while that layout is capturing the
player's input. `buttonId` is the button's `id` attribute:

```ts
Instance.OnCustomHudClicked(({ player, layout, buttonId }) => {
    Console.Log(`${player.GetPlayerName()} clicked ${buttonId} on ${layout.GetEntityName()}`)
})
```

The `layout` handed to the callback is the same typed wrapper `Entities.FindByName` returns for it, so
you can compare the two by identity and call the layout methods straight away:

```ts
Instance.OnCustomHudClicked(event => {
    if (event.layout === layout) {
        event.layout.SetInputCaptureEnabled(event.player.GetPlayerSlot(), false)
    }
})
```

## Input capture

`SetInputCaptureEnabled` is what makes a layout interactive - it forces the player into cursor mode
and starts hit-testing your panels. Two things to keep in mind:

- **Several layouts can capture at once.** A player only gets movement control back once *every*
  layout has turned capture off for them, so always pair your enable with a disable.
- **Only capture while a player needs to click.** A permanently-captured layout means a permanently
  frozen player.

Set `hittest="false"` on decorative panels so clicks fall through to whatever is underneath.

## Gotchas

- `.xml` / `.css` are the source files; the entity and the `<include src>` refer to the compiled
  `.vxml` / `.vcss`. A layout that silently does not appear is usually a wrong path here.
- The layout entity exists in the map, so it is found the same way as any other entity - which also
  means `Entities.FindByName` comes back empty if the map has not been compiled with it yet.
- Dialog variables are per panel: the `panelId` you pass must be the panel the `{s:...}` text is on.
- Valve's own example lives in `content/csgo_addons/cs_script_demo` (`welcome_layout` in
  `cs_script_demo.vmap`, driven from `maps/scripts/setup.js`) - worth opening if something misbehaves.
