# Data flow diagrams

This document shows where data comes from, where it goes and what changes it on the way, in
the classic form of data flow diagrams (DFDs): a context diagram, a level 1 picture of the
running game, and a level 2 diagram for each main process and for the data that crosses
several of them.

It is one of the reference documents in this folder. The others cover what this one leaves out:

- [architecture](architecture.md): how the project is made (stack, folders, the game context and its systems).
- [data model](data-model.md): the shape of the data (ER diagrams, what is saved in the browser, the catalogue of events).
- [flows](flows.md): how the game behaves over time (sequence diagrams and state machines).
- [worlds](worlds.md): the thirteen worlds one by one.
- [development](development.md): running, building, testing, the debug API, URL parameters.

A DFD says nothing about order or timing. Where the order matters (which system runs first in
a frame, which event comes before which), a sentence under the diagram says so and
[flows](flows.md) has the sequence.

---

## 1. Notation and how to read these diagrams

### 1.1 Shapes

Every diagram uses the same four things.

The legend: one of each shape, and the two directions of a flow to a store.

```mermaid
flowchart LR
    EX["External entity"] -->|"data in"| PR("N.0 Process")
    PR -->|"data written"| DS[("Data store")]
    DS -->|"data read"| PR
    PR -->|"data out"| EX
```

| Shape | Meaning | Ids in the diagrams |
| --- | --- | --- |
| Rectangle | An external entity: something outside the code that gives or takes data. | `E1`, `E2_url`, `E2_gpu` ... |
| Rounded box | A process: code that turns data into other data. Its label starts with its number. | `P3`, `P4_6` (process 4.6) ... |
| Cylinder | A data store: data at rest, in memory or in the browser. | `D1` ... `D26` |
| Arrow with a label | A data flow. The label names the data, never the code that moves it. | |

Under every diagram a table lists its flows: from, to, the data, and what carries it in the
code (a function, an event or a field, with its file). Where most rows of a table live in
one or two files, a line headed "Files" above the table names them once, and a row then
names a file only where it is another one. The table has more rows than the diagram has
arrows where several flows share one arrow.

### 1.2 Numbering

- Level 0 has one process, `0 Zemanister`.
- Level 1 splits it into twenty processes, `1.0` to `20.0`.
- Level 2 splits a level 1 process into parts numbered after it: `4.0` becomes `4.1`, `4.2` and
  so on. A part keeps its number in every diagram it appears in.
- Most level 2 diagrams refine one level 1 process. Some follow one piece of data across
  several processes instead (one frame in section 4.2, an interaction in section 4.4, a
  crater in section 4.16): their parts still carry the number of the level 1 process they
  belong to, so `3.1` is always a part of `3.0`.
- A level 1 process drawn whole inside a level 2 diagram (for example `P4("4.0 ...")`) is a
  neighbour of the process being refined: the source or the sink of a flow.
- Not every level 1 process is opened up. `20.0` has no level 2 diagram here: it is a place,
  and the places are told in [worlds](worlds.md).
- A number in code type, such as `4.6`, is always a process. A plain "see 4.9" names a section
  of this document.

### 1.3 What carries a flow in this code

There are six carriers. The tables name one of them for every flow.

| Carrier | What it is | How it is written in the tables |
| --- | --- | --- |
| Event | A message on the one event bus, `ctx.events` (an `EventBus<GameEvents>`, `src/core/events.ts`). It is synchronous: every handler runs inside `emit`, in the order of subscription. Names and payloads are the interface `GameEvents` in `src/types.ts`. | `'world:change'` |
| Call | A method of a service on the game context (`GameContext` in `src/types.ts`): `ctx.worlds`, `ctx.stream`, `ctx.activities`, `ctx.interactions`, `ctx.rover`, `ctx.flight` and so on. | `ctx.worlds.load(id)` |
| Live object | An object one process mutates in place and others read without copying: `ctx.input.state`, `ctx.state`, `ctx.quality.settings`, `ctx.activities.current`, `edge`, `BEND`, `SUNK`, `ROLL`. | `ctx.input.state` |
| Keeper | A module-level object that keeps one thing between visits and needs no game: `passport`, `outfit`, `tour`, `checklist`, `marks`. It reads its storage key on first use, answers reads directly, and after every change calls the listeners given to its `onChange`. Nothing of it goes over the event bus, which is why the page view can read it where the 3D world could not start. | `passport.onChange(listener)` |
| Browser storage | `window.localStorage`. Every key starts with `zemanister.`. Each keeper reads its key when it is created or first used and writes it on change, inside a `try` so that a browser without storage simply keeps nothing. What an earlier visit saved under the project's first prefix is moved to this one by `src/core/migrate.ts`, the first import of `src/main.ts`, before anything reads the storage. | `'zemanister.records.v1'` |
| Import | A plain object bundled at build time (`CONTENT`, `WORLDS`, the tables under `src/contract/`). It changes only with a new build. | `CONTENT` |

### 1.4 Terms

| Term | Meaning |
| --- | --- |
| System | A module with a factory `createX(ctx)` that returns an object with optional `fixedUpdate(dt)`, `update(dt, elapsed)` and `dispose()` (`System` in `src/types.ts`). The game keeps the systems in one ordered list and calls them. |
| Context | The object handed to every factory (`GameContext`): the renderer, the scene, the event bus, the core services, the content, the state flags and one slot per shared system. |
| World | One of thirteen small grounds in the one scene, each round its own centre. Which world a point is on is a fact about its position (`worldAt` in `src/worlds/index.ts`). |
| World data | The always-loaded description of a world (`WorldDef`, `src/contract/world.ts`): ground, sky, sound, feel, words, places, activities. |
| World pack | A world's code (`WorldPack` in `src/types.ts`). The home pack loads with `src/main.ts`. Other packs load by dynamic import on demand. |
| Zone | A named disc on a world (`ZoneDef`): a place. The zone a world's landing pad stands in is its port (`WorldDef.port`); a ship stands on the pad (`WorldDef.pad`). |
| Site | A place as the loader sees it: declared by a pack with `host.site`, built when it is needed, asleep while the rover is far (`SiteDef` and `SiteHandle` in `src/contract/stream.ts`). |
| Stream, cell, layer | The stream builds what fills free ground (plants, beings, rocks) by square cell round the rover and releases it behind. A layer is one kind of such dressing on one world (`StreamLayer`). |
| Interactable | Something the rover can drive up to: a position, a radius, a prompt and optionally a card (`Interactable` in `src/types.ts`). |
| Card | The text block shown on the HUD for the interactable in focus (`CardData`): kicker, title, body, facts, tags, links. |
| Readout | The standing block at the head of the HUD: a title, one or two labelled values and a line under them. Whoever shows it sends `'ui:readout'` on every frame; unfed, it goes by itself. |
| Fixed step, frame | The physics advances in fixed steps of `CONFIG.physics.fixedDt` seconds. A frame is one pass of the loop: zero or more fixed steps, one update, one draw. |
| Bed | The continuous background sound of a world (a pad chord, bells, weather layers), described as data in `WorldDef.sound`. |
| Score | The generated music under the bed, described as data in `WorldSoundDef.score` (a `ScoreDef`, `src/contract/score.ts`). The visitor's word for it is Music. |
| Ship | One of two hulls that hang at the scene root and that the rover drives into: the Moon lander (`src/world/rocket/`), which stands on the home world's pad, and the Mars ship (`src/world/liner/`), which stands on every other world's pad once the lander is complete. Both are a `Ship` (`src/contract/ship.ts`). |
| Trip, leg | A trip is one journey between two worlds, by ship or by the rover flying itself. A leg is one part of it (`LEGS` in `src/world/flight/plan.ts` for a ship; the header of `src/world/flight/solo.ts` for the rover). |
| Played | Not a cinematic: the visitor keeps the rover, the view, the controls and the HUD for the whole of it, `ctx.state.cinematic` stays false and nothing can be skipped. Trips, the wormhole's passage and the finale are played. |
| Carried | The rover reached another world without being placed there: it rode in a ship or flew. `ctx.worlds.enter(id, { carried: true })` then changes the current world without showing it, and `'world:change'` says `carried`, on which nothing cuts. |
| Ring | A world whose land is a strip that the picture rolls into a wheel (the Wheel; `src/contract/ring.ts`). The ground, the colliders and every lookup stay those of the flat strip. |
| Curtain | A full-screen fade drawn by the interface's cinematic layer (`cine.fade` in `src/ui/index.ts`). A quick trip calls it directly and builds and moves behind it. Anyone else asks for it with the event `'cine:fade'`: a ship's trip that is cut short (`src/world/flight/trip.ts`), the glow where ground and globe change places (`src/world/space/veil.ts`), the wormhole (`src/world/wormhole/curtain.ts`), and two places of the black hole (`src/worlds/blackhole/pack/fall/curtain.ts`, `src/worlds/blackhole/pack/tesseract.ts`). |
| Cinematic | A scripted piece during which `ctx.state.cinematic` is set, the HUD is away and the input is neutral. One is left: the black hole's finale where it is asked for with `?finale=directed`. |

### 1.5 Data stores

`D1` to `D6` are the stores of level 1. The others are local to one or two level 2 diagrams:
they are memory inside a level 1 process, opened up where a diagram needs them.

| Id | Store | What it holds | Where it lives |
| --- | --- | --- | --- |
| D1 | Content | Everything about the owner: site and owner block, projects, skills, experience, contact links, the Now page, one chapter per world, the college application. | `CONTENT` in `src/content.ts`, reachable as `ctx.content` |
| D2 | World data | One `WorldDef` per world, and what is derived from them: `WORLD_LIST`, `ALL_ZONES`, `ALL_ACTIVITIES`. Beside them, the tables that say how one feature treats each world: `LIVERIES`, `WORMHOLE`, `RING`, `FIELD`, a world's `SHOWERS`. | `src/worlds/index.ts` and one folder per world under `src/worlds/`, re-exported by `src/config.ts`; `src/contract/` |
| D3 | Scene and physics world | The three.js scene (one group per world, plus the rover, the two ships, the launch plate and global effects at the root), the camera, and the one Rapier physics world with every collider and body. | `ctx.scene`, `ctx.camera`, `ctx.physics.world`; created in `Game.create` (`src/core/game.ts`) |
| D4 | Control state | The driving axes: `throttle`, `steer`, `brake`, `boost`, `hop`. | `ctx.input.state` (`ControlState` in `src/types.ts`) |
| D5 | Game state flags | `started`, `paused`, `inputLocked`, `zone`, `cinematic`, `transit`, `photo`, `inspecting`. | `ctx.state` (`GameState` in `src/types.ts`) |
| D6 | Browser storage | Settings and progress kept between visits. | `window.localStorage`, keys listed in section 2 |
| D7 | Update order | The ordered list of systems the loop calls, with the world and the site each belongs to. | `entries` in `Game` (`src/core/game.ts`), type `Entry` in `src/core/worlds.ts` |
| D8 | Quality settings | `tier`, `pixelRatio`, `shadows`, `shadowMapSize`, `bloom`, `detail`. | `ctx.quality.settings` (`QualitySettings`) |
| D9 | Interactables | Every registered interactable, and the one in focus. | `items` and `current` in `Interactions` (`src/core/interactions.ts`) |
| D10 | Runs and records | Activity definitions, the run in progress, the table of best results. | `defs`, `current`, `store` in `createActivities` (`src/core/activities.ts`) |
| D11 | Bend uniform | Twenty-four floats (six `vec4`) every shader of the world reads, and a second array of the same size that the shadow pass reads in their place: zero but for a ring's centre and its radius, negated. | `BEND` and `BEND_SHADOW` in `src/render/bend.ts` |
| D12 | Edge, lean and roll state | What the bend, the lean and the roll were last measured as. | `edge` in `src/core/edge.ts`, `lean` in `src/core/lean.ts`, `ROLL` in `src/contract/ring.ts` |
| D13 | World and site records | Per world: load state, pack, sites, systems. Per site: state, awake or asleep. | `records` (of `WorldRecord`) and `Site` in `src/core/worlds.ts` |
| D14 | Stream layers and cells | Registered layers and, per layer, the cells built, building or waiting. | `entries` and their slots in `createStream` (`src/core/stream.ts`) |
| D15 | Passport memory | Stamps (world id and when) and whether the finale was shown. | `memory` in `src/core/passport.ts` |
| D16 | Audio graph | The Web Audio nodes: buses, voices, the bed, the score, the loops. | `AudioGraph` and the players created in `src/audio/audio.ts` |
| D17 | Lean and flat claims | Which world asks for its picture to lean, towards what; which asks for its own curve to be laid flat. | `sources` in `src/core/lean.ts`, `flats` in `src/core/edge.ts` |
| D18 | Flight memory | Lander sections stacked, worlds a played trip has landed on, the best landing flown on each. | `memory` in `createFlight` (`src/world/flight/index.ts`); its type `FlightMemory` is in `src/world/flight/store.ts` |
| D19 | Sunk vector | Where the world on show is drawn off its own place: three floats, zero outside a ship's climb or landing and a rover's own flight over a ring. | `SUNK` in `src/contract/space.ts`, written by `src/world/space/handover.ts` alone |
| D20 | Ghost runs | The best run of each activity that has a ghost, in hand; the index of what is stored. | `runs` in `createGhosts` (`src/core/ghosts.ts`); `index` in `src/core/ghosts/store.ts` |
| D21 | Outfit choice | What the visitor wants the rover to wear. What it wears is never stored: it is worked out from this and the passport on every read. | `kept` in `src/core/outfit.ts` |
| D22 | Tour state | The tour as it stands (phase, clock, stops, splits) and what is kept of finished ones (best, last, count). | `run` and `kept` in `src/core/tour.ts` |
| D23 | Checklist book | The application as groups of items, and the marks of the items seen. | `held` (a `Book`) in `src/core/checklist.ts` |
| D24 | Planted marks | Every planted thing, when the last visit began, how often the offer was explained. | `memory` in `src/core/marks.ts` |
| D25 | Fresh craters | Per world, the bowls meteors dug: those kept from earlier visits, then those of this one. | `lists` in `src/world/terrain/fresh.ts`; a ground's `fresh` list (`TerrainWorldApi`) |
| D26 | Mood | What the visitor is doing as numbers, and what the score makes of them: the energy, the gates, the level of each stem. | `inputs` in `createAudio` (`src/audio/audio.ts`); `Mood` in `src/audio/score/mood.ts` |

`D5` is read by nearly every process and written by few. Each flag has one writing module;
`inspecting` is also cleared by the game when the world changes:

| Flag of `ctx.state` | Written by |
| --- | --- |
| `started` | `bind` in `src/core/game.ts`, on the event `'start'` |
| `paused` | `bind` in `src/core/game.ts`, on the event `'pause'`, which `syncBlocking` in `src/ui/index.ts` emits |
| `inputLocked` | `syncBlocking` in `src/ui/index.ts` |
| `zone` | `Interactions.update` in `src/core/interactions.ts` |
| `cinematic` | The finale, and only in its directed form (`src/worlds/blackhole/pack/finale.ts`). A trip between worlds never sets it |
| `transit` | `transit` and `travel` in `src/ui/index.ts` |
| `photo` | Photo mode (`src/ui/photo.ts`) |
| `inspecting` | The workshop on Ceres (`src/worlds/ceres/pack/workshop.ts`); `bind` in `src/core/game.ts` clears it on `'world:change'` |

### 1.6 External entities

| Id | Entity | Role |
| --- | --- | --- |
| E1 | Visitor | Drives with a keyboard, a mouse, a touch screen or a gamepad; reads the interface; hears the sound. |
| E2 | Browser | Drawn as one box with four faces at level 0: `E2_url` (address bar and history), `E2_store` (storage), `E2_audio` (audio output), `E2_gpu` (the GPU behind the WebGL canvas). From level 1 on, its storage is the data store `D6`, because the game is the only reader and writer of those keys. |
| E3 | Owner | Edits `src/content.ts`: everything the running game, its HUD and its page view say about the owner is generated from that file. The build also uses this file for the static portfolio and metadata. |
| E4 | Static host | Serves the files a build produces. There is no server-side code and no API. |

### Where to look

- `src/types.ts`: `GameContext`, `GameState`, `GameEvents`, `System`, `ControlState`.
- `src/core/events.ts`: the event bus.
- `src/core/game.ts`: where the context and the stores `D3`, `D5` and `D7` are created.
- `src/contract/`: what modules that never import each other agree on, one leaf file per
  subject (`src/contract/ship.ts`, `src/contract/space.ts`, `src/contract/ring.ts`,
  `src/contract/ghost.ts`, `src/contract/outfit.ts`, `src/contract/tour.ts`,
  `src/contract/checklist.ts`, `src/contract/mark.ts`, `src/contract/meteors.ts`,
  `src/contract/score.ts` and more): the numbers, the stored shapes and the storage keys of
  each.

---

## 2. Level 0: the context diagram

The whole game as one process, and everything outside it.

```mermaid
flowchart LR
    E1["Visitor<br/>keyboard, mouse, touch, gamepad"]
    E3["Owner<br/>edits src/content.ts"]
    E4["Static host<br/>serves the built files"]
    subgraph browser["E2 Browser"]
        E2_url["Address bar and history"]
        E2_store["Storage (localStorage)"]
        E2_audio["Audio output (Web Audio)"]
        E2_gpu["GPU (WebGL canvas)"]
    end
    P0("0 Zemanister")

    E1 -->|"keys, pointer drags, wheel, touches, pad buttons and sticks"| P0
    P0 -->|"interface: loading card, HUD, cards, dialogs, page view, saved photo"| E1
    E2_url -->|"query parameters, fragment, Back and Forward"| P0
    P0 -->|"page view entry in the history, links opened in new tabs, a guard on leaving the page"| E2_url
    E2_store -->|"saved settings and progress"| P0
    P0 -->|"settings and progress to keep"| E2_store
    P0 -->|"synthesised sound"| E2_audio
    P0 -->|"draw calls, shader programs, buffers, textures"| E2_gpu
    E2_gpu -->|"picture"| E1
    E2_audio -->|"sound"| E1
    E3 -->|"content values, at build time"| P0
    E4 -->|"index.html, game modules, physics, fonts, tools and world packs on demand"| P0
```

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| 0.1 | Visitor | Zemanister | Keys held and pressed | `keydown` and `keyup` listeners in `src/input/keyboard.ts`; the interface's own `keydown` listener, `onKeyDown` in `src/ui/index.ts` |
| 0.2 | Visitor | Zemanister | Pad buttons, sticks and triggers | `navigator.getGamepads()`, polled in `src/input/gamepad.ts` |
| 0.3 | Visitor | Zemanister | Touch stick and touch buttons | Pointer listeners in `src/input/touch.ts` |
| 0.4 | Visitor | Zemanister | Drags, wheel and pinch on the canvas (orbit and zoom of the camera) | Pointer and `wheel` listeners in `src/core/camera/orbit-input.ts` |
| 0.5 | Visitor | Zemanister | Clicks and taps on the interface | Listeners of the parts under `src/ui/` |
| 0.6 | Zemanister | Visitor | The interface | DOM under `#ui`, built by `createUI` (`src/ui/index.ts`); the static `#boot` shell of `index.html`, adopted by `createStartScreen` (`src/ui/start.ts`) |
| 0.7 | Zemanister | Visitor | A saved picture (PNG) | `src/ui/photo.ts`: a download, or the share sheet (`navigator.share`) on a touch device |
| 0.8 | Address bar | Zemanister | Query parameters and the fragment | `new URLSearchParams(window.location.search)` in `boot` (`src/main.ts`), kept as `ctx.params`; `isCollegeLink` in `src/core/college.ts` reads the fragment |
| 0.9 | History | Zemanister | Back and Forward | `popstate` listener, `onPopState` in `src/ui/index.ts` |
| 0.10 | Zemanister | History | Whether the page view is open, and at which chapter | `rewriteUrl` in `src/ui/index.ts` (`history.pushState`, `history.replaceState`; the parameter is `view=page`) |
| 0.11 | Zemanister | Browser | Links opened | `openLink` in `src/core/interactions.ts` (`window.open` in a new tab; `mailto:` and `tel:` in place); the anchors of a card (`src/ui/card.ts`) and of the page view (`src/ui/page.ts`) |
| 0.12 | Storage | Zemanister | Saved settings and progress | `localStorage.getItem`, by the keepers in the table below. Before any of them reads, `src/core/migrate.ts` has moved every value saved under the project's first prefix to its `zemanister.` name |
| 0.13 | Zemanister | Storage | Settings and progress to keep | `localStorage.setItem`, by the same keepers |
| 0.14 | Zemanister | Audio output | Synthesised sound (there are no audio files) | The Web Audio graph (`AudioGraph`, `src/audio/graph.ts`), built on the start gesture by `unlock()` in `src/audio/audio.ts` |
| 0.15 | Zemanister | GPU | Draw calls, programs, buffers, textures | The `THREE.WebGLRenderer` made in `Game.createRenderer` (`src/core/game.ts`); each frame through `RenderPipeline.render` (`src/render/postfx.ts`) or `renderer.render` |
| 0.16 | Owner | Zemanister | The content | `CONTENT` in `src/content.ts`, typed `PortfolioContent`; bundled at build time. `createUI` also writes the page's title and description from it (`content.site`) |
| 0.17 | Static host | Zemanister | `index.html`, game modules, physics and fonts | For game visits, `src/entry.ts` imports `src/main.ts` and starts `loadEngine()` when the browser exposes WebGL 2. Production builds serve Rapier’s WebAssembly as a separate asset. The fonts come from the `@fontsource-variable` packages |
| 0.18 | Static host | Zemanister | World packs and tool panels on first use | `fetchPack` loads worlds beyond the Moon through `WORLD_PACKS`. The project demos, journal, garage and studio panels use dynamic imports in `src/ui/` |
| 0.19 | Zemanister | Browser | A wish to be asked before the page is left | A `beforeunload` listener, set by `setGuard` in `src/core/tour.ts` from the second stop of a Grand Tour until its clock stops (see 4.13) |

What is kept in the browser (flows 0.12 and 0.13). The shapes are in [data model](data-model.md).
Where the name of a key is a constant, it is named after the keeper, with its file where
that is another one.

| Key | Kept by | What |
| --- | --- | --- |
| `zemanister.quality` | `src/core/quality.ts` | The quality tier the visitor chose. |
| `zemanister.muted` | `src/audio/audio.ts` | Sound on or off. |
| `zemanister.music.v1` | `src/audio/score/store.ts` (`MUSIC_KEY`) | The level of the score, which the visitor knows as Music. |
| `zemanister.view.v1` | `src/core/camera/seat.ts` | The view of the rover the visitor chose: from behind it or from its seat. |
| `zemanister.companion.v1` | `src/world/companion.ts` | Whether the companion comes along. |
| `zemanister.records.v1` | `src/core/activities.ts` | Best, last and number of plays per activity. |
| `zemanister.ghosts.v1` and one `zemanister.ghost.v1.<activity id>` per kept run | `src/core/ghosts/store.ts` (`GHOST_KEYS` in `src/contract/ghost.ts`) | The index: the Ghost runs switch, whether the visitor was told once, the result of each stored ghost. And the runs themselves, one entry each. |
| `zemanister.progress.v1` | `src/core/worlds.ts` | Worlds the visitor has landed on. |
| `zemanister.passport.v1` | `src/core/passport.ts` | Stamps and whether the finale was shown. |
| `zemanister.outfit.v1` | `src/core/outfit.ts` | What the visitor wants the rover to wear: a paint or the newest one, three switches, and whether the hint was said. |
| `zemanister.rocket.v1` | `src/world/flight/store.ts` | Lander sections stacked, worlds a played trip has landed on, the best landing flown on each. The key keeps its first name so that older saves are read. |
| `zemanister.tour.v1`, `zemanister.tour.ghost.v1` | `src/core/tour/store.ts` (`TOUR_KEYS` in `src/contract/tour.ts`) | The best and the last Grand Tour, how many were finished, whether the visitor was told it is open. Apart from the times, the best run's ghost. |
| `zemanister.checklist.v1` | `src/core/checklist.ts` | The cards of the application a reader has seen, as marks. |
| `zemanister.mark.v1` | `src/core/marks.ts` (`MARK_KEY` in `src/contract/mark.ts`) | Everything the visitor planted, when the last visit began, how often the offer was explained. |
| `zemanister.craters.v1` | `src/world/terrain/fresh.ts` (`FRESH.key` in `src/contract/meteors.ts`) | The newest craters meteors dug, world by world, and whether the visitor was told that they stay. |
| `zemanister.wormhole.v1` | `src/world/wormhole.ts` (`FOUND.key` in `src/world/wormhole/plan.ts`) | That the line pointing to the wormhole was said. |
| `zemanister.workshop.v1` | `src/worlds/ceres/pack/workshop/store.ts` (`WORKSHOP.key` in `src/contract/workshop.ts`) | Whether the visitor was told where the workshop is, and which of its switches they have tried. |
| `zemanister.stats.v1` | `src/core/breakables.ts` | Props knocked over on all visits. |
| `zemanister.ui.seen.v1` | `src/ui/index.ts` | Worlds the visitor has stood on, as the interface remembers them. |
| Further `zemanister.*` keys | Places and packs: `src/world/zones/bughunt/store.ts`, `src/world/zones/circuit/ghost.ts`, `src/world/mars/base.ts`, `src/world/mars/dunes.ts`, `src/world/mars/mesa.ts`, `src/world/mars/canyon/ghost.ts`, `src/worlds/ceres/pack/store.ts`, `src/worlds/ceres/pack/hop/store.ts`, `src/worlds/jupiter/pack/radio-store.ts`, `src/worlds/mercury/pack/trail-store.ts`, `src/worlds/neptune/pack/dash.ts`, `src/worlds/saturn/pack/extras.ts`, `src/worlds/saturn/pack/notes-store.ts`, `src/worlds/wheel/pack/spin.ts`, `src/worlds/blackhole/pack/tesseract/message/store.ts` | What a place keeps for itself: things found, a ghost lap, progress of a collection, how a puzzle was left. |

Two kinds of thing are kept, and "Clear records" in the records dialog tells them apart
(`activities.clearRecords()`, which emits `'activity:records'`). Results go: the records, the
ghosts, the Grand Tour's times and its ghost, the kept craters, the count of props knocked
over, and what a place counts as a result in its own entry. Each keeper hears the event and
forgets for itself. What was visited, made or chosen stays: the stamps, the worlds landed
on, the outfit, what was planted, the checklist's marks, the settings.

What the context diagram makes plain:

- Progress stays in the visitor’s browser. Optional production measurement can send
  performance values, interaction counts and error counts to the same site. It is disabled by
  default. See [hosting.md](hosting.md) for the data fields and opt-out behavior.
- The owner edits `src/content.ts`. At build time the site plugin fills in the home page metadata,
  preview tags, name and role and generates the static written pages. The game adopts the existing
  start screen after its own modules load.
- Visits to the game fetch physics, game files and further modules as needed. Written pages
  can be read without those downloads.
- The two arrows between external entities (picture, sound) are not flows of the game. They
  are drawn to show that its output reaches the visitor through the browser.

### Where to look

- `src/entry.ts` launches the game through `boot` in `src/main.ts` and starts physics through `src/core/boot.ts`.
- `src/core/migrate.ts`: what moves the keys of older visits to their present names.
- `index.html`: the canvas `#scene`, the interface root `#ui`, the loading shell `#boot`.
- `src/content.ts`: the owner's side.
- `src/worlds/index.ts` lists world pack imports in `WORLD_PACKS`. Tool registration and panel loading are in `src/ui/`.

---

## 3. Level 1: the running game

### 3.1 The twenty processes

| No. | Process | What it does | Main files |
| --- | --- | --- | --- |
| 1.0 | Start up and run the frame loop | Reads the address, creates the context, installs the systems behind the loading card, then calls them every frame. | `src/main.ts`, `src/core/game.ts` |
| 2.0 | Read input | Folds keyboard, gamepad and touch into the control state; sends discrete presses as events. | `src/input/input.ts`, `src/input/keyboard.ts`, `src/input/gamepad.ts`, `src/input/touch.ts` |
| 3.0 | Drive the rover and step physics | Turns the control state into forces on the chassis, steps the physics world, copies body poses to the drawn objects. | `src/vehicle/rover.ts`, `src/core/physics.ts`, `src/core/breakables.ts` |
| 4.0 | Load and stream worlds | Fetches and builds a world when it is first needed, builds its places one at a time, fills free ground by cell round the rover, decides which world is current and shown, and changes the ground where a meteor digs it. | `src/core/worlds.ts`, `src/core/stream.ts`, `src/world/terrain.ts`, `src/world/terrain/fresh.ts` |
| 5.0 | Build places from content | The world packs and the place factories: they read the content and the world data and make meshes, text, colliders and interactables. | `src/worlds/*/pack.ts`, `src/world/zones/`, `src/world/dress/`, `src/world/props.ts`, `src/world/text.ts` |
| 6.0 | Interactions and cards | Decides which interactable the rover is at and which zone it is in; shows the card; activates it. | `src/core/interactions.ts`, `src/ui/card.ts`, `src/ui/page.ts` |
| 7.0 | Activities and records | Keeps the countdown, the clock and the best results of timed and scored challenges. | `src/core/activities.ts`, `src/ui/activity.ts`, `src/ui/records.ts` |
| 8.0 | Travel | The ways to another world or place: a trip by ship, played from inside leg by leg; the rover flying itself from a launch plate; the wormhole between two worlds; the quick trip from the map. Also which ship stands on which pad, and the open space a trip is flown through. | `src/world/flight/`, `src/world/space/`, `src/world/rocket/`, `src/world/liner/`, `src/world/wormhole.ts`, `travel` and `transit` in `src/ui/index.ts` |
| 9.0 | Passport | One stamp per world, earned at its landing place; the finale when all are held. | `src/core/passport.ts`, `src/ui/passport.ts`, `src/worlds/blackhole/pack/finale.ts` |
| 10.0 | Camera and rendering | Places the camera, behind the rover or in its seat; measures the bend, the lean and the roll of the picture; hides far small things; draws the frame. | `src/core/camera.ts`, `src/core/camera/seat.ts`, `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts`, `src/core/farcull.ts`, `src/render/`, `src/world/sky.ts` |
| 11.0 | Audio | Synthesises every sound: the rover, the bed of the current world, the score that answers what the visitor does, one-shots, loops and notes. | `src/audio/` |
| 12.0 | Interface | Every DOM element over the canvas: start screen, HUD, dialogs, cinematic layer, page view. Decides who owns the screen. | `src/ui/` |
| 13.0 | Settings and quality | The quality tier and what follows from it; the frame-rate watchdog; the switches the visitor keeps (sound, music, view, companion, ghost runs). | `src/core/quality.ts`, `measure` in `src/core/game.ts` |
| 14.0 | Ghosts | Records every run of an activity that has a ghost, keeps the best one and drives it again beside the visitor. | `src/core/ghosts.ts`, `src/core/ghosts/` |
| 15.0 | Outfit | Works out what the stamps have earned the rover and what the visitor has it wear, and dresses the rover. | `src/core/outfit.ts`, `src/vehicle/outfit.ts`, `src/ui/outfit.ts` |
| 16.0 | Grand Tour | One clock from the first landing place's ring of lights the rover drives onto until it has driven onto every world's; keeps the best run and its ghost. | `src/core/tour.ts`, `src/core/tour/`, `src/ui/tour.ts` |
| 17.0 | Reader's checklist | On the college link: counts the cards of the application a reader has had in front of them. | `src/core/checklist.ts`, `src/worlds/ceres/pack/checklist.ts`, `src/ui/checklist.ts` |
| 18.0 | Planting | Offers a seed where the rover stops on open ground, keeps what was planted and grows it by the visitor's clock between visits. | `src/core/marks.ts`, `src/world/mark.ts`, `src/world/mark/collars.ts`, `src/ui/mark.ts` |
| 19.0 | Meteor showers | On the worlds that have them: marks where rocks will land, throws the rover and has the ground dug. | `src/world/meteors/` |
| 20.0 | Workshop | A place on Ceres whose switches show the engine's own workings: the picture as lines, the colliders, the frame's counts against its budget, the bend laid flat, the stream's cells, the post chain stood aside. | `src/worlds/ceres/pack/workshop.ts`, `src/worlds/ceres/pack/workshop/` |

`14.0`, `15.0`, `16.0` and `18.0` are systems of the game, installed at boot after the rover
(`src/main.ts`). `17.0`, `19.0` and `20.0` are installed by a world's pack, so their code
arrives with that world; they are drawn as processes of their own, apart from `5.0`, because
of what they do to data that is not theirs: the checklist's marks, the ground, the engine's
own flags.

The level 1 picture is drawn in four diagrams, because one with every flow would not be
readable. Processes `3.0` to `10.0`, `12.0` and `13.0` and stores `D1`, `D2`, `D3`, `D5`,
`D6` appear in more than one.

### 3.2 Level 1, part A: the driving loop

From the visitor's hands to the picture and the sound: input, rover, physics, camera, rendering, audio, interface and settings.

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_gpu["E2 GPU"]
    E2_audio["E2 Audio output"]

    P1("1.0 Start up and run the frame loop")
    P2("2.0 Read input")
    P3("3.0 Drive the rover and step physics")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")
    P13("13.0 Settings and quality")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D4[("D4 Control state")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]

    E1 -->|"keys, touches, pad state"| P2
    E1 -->|"drags and wheel on the canvas"| P10
    E1 -->|"clicks, taps and keys on the interface"| P12
    D5 -->|"started, paused, inputLocked, cinematic"| P2
    P2 -->|"throttle, steer, brake, boost, hop"| D4
    P2 -->|"hop and reset presses"| P3
    P2 -->|"view press, look stick and keys"| P10
    P2 -->|"pause, photo and menu presses"| P12
    P2 -->|"mute and ping presses"| P11
    D5 -->|"paused, photo"| P1
    P1 -->|"fixed step time, frame time"| P3
    D4 -->|"control state, every fixed step"| P3
    D2 -->|"gravity, feel, fall height, recall rule"| P3
    P3 -->|"forces, impulses, teleports"| D3
    D3 -->|"contacts, ground heights, body poses"| P3
    P3 -->|"rover pose and velocity, placement events"| P10
    P3 -->|"speed, surface, push, impacts, landings"| P11
    P3 -->|"speed, boost reserve, position, signal"| P12
    D2 -->|"sky look, edge or ring of the shown world"| P10
    D3 -->|"what to draw"| P10
    P10 -->|"camera pose, far-cull masks, lights"| D3
    P10 -->|"draw calls"| E2_gpu
    D2 -->|"sound recipe and score of the current world"| P11
    D5 -->|"zone, cinematic, transit"| P11
    P11 -->|"mixed output"| E2_audio
    P12 -->|"inputLocked, transit, photo, pause"| D5
    P12 -->|"HUD, cards, dialogs, notices"| E1
    P12 -->|"tier chosen, switches thrown"| P13
    P1 -->|"frames per second"| P13
    P13 -->|"tier, pixel ratio, shadows, bloom, detail"| P10
    P13 -->|"tier and switches to keep"| D6
    D6 -->|"stored tier and switches"| P13
```

Files. Every event named in the level 1 tables is declared in `GameEvents`, with its
payload and a comment on who sends it and who listens, and every `ctx.` call in the
interface of its service (both in `src/types.ts`). The level 2 tables name the file that
implements each.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| A1 | Visitor | 2.0 | Keys, touches, pad state | Device listeners and `gamepads.poll()` (`src/input/`) |
| A2 | Visitor | 10.0 | Drags and wheel on the canvas | `createOrbitInput` (`src/core/camera/orbit-input.ts`), read by the camera rig |
| A3 | Visitor | 12.0 | Clicks, taps, keys on the interface | Listeners under `src/ui/`; `onKeyDown` in `src/ui/index.ts` |
| A4 | D5 | 2.0 | Whether driving input counts | `isLive()` in `src/input/input.ts` reads `ctx.state.started`, `paused`, `inputLocked`, `cinematic` |
| A5 | 2.0 | D4 | The five axes | `compose()` writes `ctx.input.state` (`src/input/input.ts`) |
| A6 | 2.0 | 3.0 | Hop and reset presses | `'action:hop'`, `'action:reset'`, heard in `src/vehicle/rover.ts` |
| A6b | 2.0 | 10.0 | The view press; what steers a view directly | `'action:view'`, heard by the seat (`src/core/camera/seat.ts`) and, at a ship's helm, by `src/world/flight/helm.ts`; `ctx.input.look` (a pad's right stick and triggers, the keyboard's look keys) |
| A7 | 2.0 | 12.0 | Pause, photo; directions and buttons while a dialog owns the input | `'action:pause'`, `'action:photo'`, `'ui:nav'`, `'ui:accept'`, `'ui:back'`. During a cinematic the hop, use and pause presses become `'cine:skip'` instead, which the director of the cinematic answers (the finale in its directed form, see 4.7); the interface only notes when it came |
| A8 | 2.0 | 11.0 | Mute and ping presses | `'action:mute'`, `'action:ping'` |
| A9 | D5 | 1.0 | Whether the game runs | `ctx.state.paused` and `ctx.state.photo`, read in `frame` (`src/core/game.ts`): a paused game steps and updates nothing but is still drawn |
| A9b | 1.0 | 3.0 and every system | The step time and the frame time | `fixedStep` and `updateAll` in `src/core/game.ts` call `fixedUpdate(dt)` and `update(dt, elapsed)` |
| A10 | D4 | 3.0 | The control state | `ctx.input.state`, read in the rover's `fixedUpdate` (`src/vehicle/rover.ts`) |
| A11 | D2 | 3.0 | Gravity, `feel`, `fallY`, `recall`, surface kind of the current world | `applyWorld` in `src/vehicle/rover.ts`, on `'world:change'` |
| A12 | 3.0 | D3 | Forces on the chassis; a new place for the body | The Rapier vehicle controller and body in `src/vehicle/rover.ts`; `Physics.step` (`src/core/physics.ts`) |
| A13 | D3 | 3.0 | Contacts, ground heights, body poses | `ctx.terrain.heightAt`, `ctx.water.levelAt`, the body's translation and velocity (`readBody`) |
| A14 | 3.0 | 10.0 | Rover pose and velocity; that it was placed or carried | `ctx.rover.position`, `quaternion`, `velocity`; `'rover:teleport'`, `'rover:respawn'`, `'rover:shift'` (its `by` says what carried it: `'edge'`, `'ring'` or `'carry'`) |
| A15 | 3.0 | 11.0 | Speed, grounded, surface, the push on the rover; impacts, landings, breaks | `ctx.rover` read in the audio's `update`; `'physics:impact'`, `'rover:land'`, `'prop:break'` and the other rover events |
| A16 | 3.0 | 12.0 | Speed, boost reserve, position, heading; the signal warning | `hud.tick(dt, rover)` (`src/ui/hud.ts`), called from the interface's `update`; the events `'rover:signal'`, `'rover:respawn'`, `'rover:boost'`, `'rover:weightless'`, heard in `src/ui/index.ts` |
| A17 | D2 | 10.0 | The sky look with the bodies it hangs, the two neighbouring worlds among them; the centre, radius and fall of the shown world; whether it is a ring | `WORLDS[id].sky`, read by `src/world/sky.ts`; `edgeFall(shown)`, called in `src/core/edge.ts`; `ringLength(world)`, called in `src/core/ring.ts` |
| A18 | D3 | 10.0 | What to draw | `ctx.scene`, `ctx.camera` |
| A19 | 10.0 | D3 | Camera pose; layer masks of far small things; light levels | The camera rig (`src/core/camera.ts`) and its seat, the far-cull (`src/core/farcull.ts`), the sky (`src/world/sky.ts`) |
| A20 | 10.0 | GPU | The frame | `pipeline.render(dt)` or `renderer.render(scene, camera)` in `frame` (`src/core/game.ts`) |
| A21 | D2 | 11.0 | The sound recipe of the current world, and its score | `worldSound(id)` in `src/audio/bed.ts`, from `WorldDef.sound`; `worldScore(id, detail)` in `src/audio/score/resolve.ts`, from its `score` |
| A21b | D5 | 11.0 | The zone the rover is in; a cinematic; a quick trip's curtain | `ctx.state.zone`, `cinematic` and `transit`, read on the audio's control tick: they shut parts of the score (see 4.8) |
| A22 | 11.0 | Audio output | The mix | The graph's output (`src/audio/graph.ts`) |
| A23 | 12.0 | D5 | Who owns the screen | `syncBlocking` in `src/ui/index.ts` writes `ctx.state.inputLocked` and emits `'pause'`; `transit` there writes `ctx.state.transit`; photo mode sets `ctx.state.photo` |
| A24 | 12.0 | Visitor | The interface | DOM |
| A25 | 12.0 | 13.0 | A tier chosen; a switch thrown | `ctx.quality.set(tier)` from `setTier`; `'action:mute'`, `'music:set'`, `'view:set'`, `'companion:show'`, `'ghost:show'` (`src/ui/index.ts`). Each switch is heard by the module that keeps it (see 4.10) |
| A26 | 1.0 | 13.0 | Frames per second | `measure` in `src/core/game.ts` calls `quality.stepDown()` |
| A27 | 13.0 | 10.0 and others | The settings of the tier | `'quality:change'`; `ctx.quality.settings` |
| A28 | 13.0 | D6 | The tier and the switches | `'zemanister.quality'`, `'zemanister.muted'`, `'zemanister.music.v1'`, `'zemanister.view.v1'`, `'zemanister.companion.v1'`, and the switch inside `'zemanister.ghosts.v1'` |
| A29 | D6 | 13.0 | The stored tier and switches | Read in the constructor of `Quality` (`src/core/quality.ts`), by `readStoredMute` in `createAudio` (`src/audio/audio.ts`), and by each of the other keepers when it is built or first asked |

### 3.3 Level 1, part B: worlds, content and travel

From the content and the world data to what stands in the scene, and how the rover gets from one world to the next: loading, places, interactions, activities, travel and the passport.

```mermaid
flowchart TD
    E4["E4 Static host"]
    E2_url["E2 Address bar and new tabs"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P7("7.0 Activities and records")
    P8("8.0 Travel")
    P9("9.0 Passport")
    P12("12.0 Interface")

    D1[("D1 Content")]
    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]

    E4 -->|"world pack code"| P4
    D2 -->|"ground, sky, places and port of a world"| P4
    P4 -->|"ground, world groups, streamed cells"| D3
    P4 -->|"a host to build with"| P5
    P5 -->|"systems and site declarations"| P4
    D1 -->|"projects, skills, experience, contact, chapters, now, college"| P5
    D2 -->|"zone discs, spawns, activity definitions, words"| P5
    P5 -->|"meshes, text textures, colliders, loose bodies"| D3
    P5 -->|"interactables with prompt and card"| P6
    P3 -->|"rover position"| P6
    P6 -->|"zone"| D5
    P6 -->|"focus, blur, zone entered"| P12
    P6 -->|"activation of a start pad"| P5
    P6 -->|"links"| E2_url
    P5 -->|"start, status, score, finish, cancel"| P7
    P6 -->|"zone left"| P7
    D2 -->|"activity definitions"| P7
    P7 -->|"best, last, plays"| D6
    D6 -->|"stored records"| P7
    P7 -->|"countdown, clock, result"| P12
    P12 -->|"place picked, destination chosen"| P8
    P8 -->|"question where to, trip began and ended, helm, readout, curtain"| P12
    P8 -->|"pads aboard a ship, the launch plate"| P6
    P6 -->|"a pad or the plate was used"| P8
    P8 -->|"trip phases, ship on this pad"| P5
    P8 -->|"load a world, ensure its places, focus and warm cells, world on show"| P4
    P4 -->|"loaded or failed, how far built"| P8
    P8 -->|"carry, float, pushes, hold, teleport"| P3
    P8 -->|"a run in progress ends"| P7
    P3 -->|"enter another world"| P4
    P4 -->|"load progress, world changed, world unlocked"| P12
    P4 -->|"worlds landed on"| D6
    P8 -->|"sections stacked, worlds landed on, best landings"| D6
    D5 -->|"started, zone, cinematic, transit"| P9
    P4 -->|"current world"| P9
    P8 -->|"a world the rover flew itself down onto"| P9
    P9 -->|"stamps, finale shown"| D6
    P9 -->|"stamp notice, stamps to show"| P12
    D1 -->|"start screen, HUD identity, page view"| P12
```

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| B1 | Static host | 4.0 | A world's pack | The world's importer in `WORLD_PACKS`, called by `fetchPack` (`src/core/worlds.ts`) |
| B2 | D2 | 4.0 | The world's definition | `WORLDS[id]`; `ctx.terrain.ensure(id)`, `ctx.sky.prepare(id)` |
| B3 | 4.0 | D3 | Ground and colliders, what a pack built, cells of dressing | `src/world/terrain.ts`; `host.install`; `layer.build(cell)` |
| B4 | 4.0 | 5.0 | The host a pack builds with | `WorldHost` (`ctx`, `world`, `install`, `site`, `breath`), made by `worldHost` and `siteHost` in `src/core/worlds.ts` |
| B5 | 5.0 | 4.0 | Systems; declared places | `host.install(name, label, factory)`, `host.site(def, build)` |
| B6 | D1 | 5.0 | The content | `ctx.content` read by the factories; `chapterCards` and `nowCards` in `src/contract/words.ts` |
| B7 | D2 | 5.0 | Zone discs, spawn points, activity definitions, the words of a world | `zoneById`, `WORLDS[id]` (`src/config.ts`) |
| B8 | 5.0 | D3 | Meshes, text textures, colliders, loose bodies | `ctx.scene.add`, `ctx.physics.addStatic`, `ctx.physics.addDynamic`; `src/world/text.ts` |
| B9 | 5.0 | 6.0 | Interactables | `ctx.interactions.add(item)`, called directly or through `props.beacon` (`src/world/props.ts`), which also draws the pad |
| B10 | 3.0 | 6.0 | Rover position | `ctx.rover.position`, read in `Interactions.update` |
| B11 | 6.0 | D5 | The zone the rover is in | `ctx.state.zone` |
| B12 | 6.0 | 12.0 | Focus, blur, zone entered | `'interact:focus'`, `'interact:blur'`, `'zone:enter'` |
| B13 | 6.0 | 5.0 | The focused item was used, focused or left | `item.onActivate()`, `item.onFocus()`, `item.onBlur()` |
| B14 | 6.0 | Browser | A link | `openLink(item.href)` |
| B15 | 5.0 | 7.0 | Start, status, score, finish, cancel | `ctx.activities.start`, `setStatus`, `setScore`, `addTime`, `split`, `finish`, `cancel` |
| B16 | 6.0 | 7.0 | The rover left the zone of a run | `'zone:leave'` |
| B17 | D2 | 7.0 | Activity definitions | `ALL_ACTIVITIES`, registered in `Game.create` |
| B18 | 7.0 and D6 | D6 and 7.0 | The table of records | `'zemanister.records.v1'`, `readStore` and `writeStore` in `src/core/activities.ts` |
| B19 | 7.0 | 12.0 | Countdown, clock, result | The `'activity:*'` events; `ctx.activities.current` |
| B20 | 12.0 | 8.0 | A place picked on the map; the destination chosen | `travel(id)` in `src/ui/index.ts`; `'flight:chosen'` |
| B21 | 8.0 | 12.0 | The question where to; that a trip began or ended; that the visitor has a ship's controls; the standing readout of a trip; the bracket on a far globe; a curtain | `'flight:choose'`, `'flight:trip'`, `'flight:helm'`, `'ui:readout'`, `'ui:mark'`, `'cine:fade'`. The interface reads the rest directly: `ctx.flight.at`, `built`, `phase`, `way` and `canFly` |
| B21b | 8.0 | 5.0 | The part of a ship's trip that has begun; the pad a ship now stands on | `'flight:phase'`, `'rocket:pad'`. The listeners are places, not the interface: the launch complex (`src/world/zones/launch.ts`), the standard port of the other worlds (`src/world/dress/port.ts`), the Mars base (`src/world/mars/base.ts`); for the pad also `src/world/mars/mesa.ts`; for the phase also places that must stand down for a trip (`src/worlds/blackhole/pack/dive.ts` and `src/worlds/blackhole/pack/dock.ts`, `src/worlds/earth/pack/wave.ts`, `src/worlds/ceres/pack/workshop.ts`) |
| B21c | 8.0 and 6.0 | 6.0 and 8.0 | The pads aboard a ship and the launch plate, as interactables; that one was used | `ctx.interactions.add(item)`: with `aboard: true` for a pad aboard (`src/world/flight/index.ts`), as an ordinary item on the ground for the plate (`src/world/flight/solo/plate.ts`); `item.onActivate()` |
| B22 | 8.0 | 4.0 | A world to load, its places to build, cells to warm, the world to show | `ctx.worlds.load(id)`, `ctx.worlds.sites(id)` and `SiteHandle.ensure()`, `ctx.stream.setFocus(...)`, `ctx.stream.warm(...)`, `ctx.stream.setShare(...)`, `ctx.worlds.show(...)`, and `ctx.worlds.enter(id, { carried: true })` for a rover that rode or flew there |
| B23 | 4.0 | 8.0 | Whether the world can be entered, and how far it is built | The promise of `ctx.worlds.load`, resolving `true` or `false`; `ctx.worlds.loaded(id)`, the `state` of each site, `'world:load'` |
| B24 | 8.0 | 3.0 | A carry with a ship; weightlessness; pushes; a hold; a place to stand | `ctx.rover.shift`, `setWeightless`, `addPush`, `setSheltered`, `setHeld`, `teleport`. No trip stows the rover |
| B24b | 8.0 | 7.0 | A run in progress ends | `ctx.activities.cancel('Boarded the rocket')` when the rover goes aboard or lifts off; `'rover:travel'` from a quick trip |
| B25 | 3.0 | 4.0 | The rover now stands on another world | `ctx.worlds.enter(id)`, called from `rover.teleport` |
| B26 | 4.0 | 12.0 | Load progress; world changed; world unlocked; a site's state | `'world:load'`, `'world:change'`, `'world:unlock'`, `'site:state'` |
| B27 | 4.0 | D6 | Worlds landed on | `'zemanister.progress.v1'`, `writeUnlocked` in `src/core/worlds.ts`; read back by `readUnlocked` when the worlds are created (the read is not drawn) |
| B28 | 8.0 | D6 | Lander sections, worlds a played trip has landed on, best landings; that the wormhole was pointed out | `'zemanister.rocket.v1'`, `writeMemory` in `src/world/flight/store.ts`, read back by `readMemory` when the flight is created; `'zemanister.wormhole.v1'` in `src/world/wormhole.ts` (the reads are not drawn) |
| B29 | D5 | 9.0 | Started, zone, cinematic, transit | `ctx.state`, read in the passport's `update` |
| B30 | 4.0 | 9.0 | The current world and its port; whether a trip is in the air | `ctx.worlds.current`, `ctx.worlds.travelling` |
| B30b | 8.0 | 9.0 | A world the rover flew itself down onto | `passport.grant(world)` from `finish` in `src/world/flight/solo.ts`: the stamp lands wherever on its destination the rover came down |
| B31 | 9.0 | D6 | Stamps, finale shown | `'zemanister.passport.v1'`, `write` in `src/core/passport.ts`; read back by `read` on first use (not drawn) |
| B32 | 9.0 | 12.0 | The notice of a stamp; the stamps for the dialog | `'ui:notice'`; the `passport` object |
| B33 | D1 | 12.0 | What the start screen, the HUD and the page view print | `CONTENT`, passed to `createStartScreen`, `createHud`, `createPageView` |

### 3.4 Level 1, part C: what the visitor earns and leaves behind

Seven processes that keep something of the visit in the browser. Two diagrams: first what a run, a stamp and a tour leave; then what is read, planted, dug and inspected.

#### Ghosts, the outfit and the Grand Tour

```mermaid
flowchart TD
    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P7("7.0 Activities and records")
    P8("8.0 Travel")
    P9("9.0 Passport")
    P12("12.0 Interface")

    P14("14.0 Ghosts")
    P15("15.0 Outfit")
    P16("16.0 Grand Tour")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D6[("D6 Browser storage")]

    D2 -->|"which activities have a ghost, their course stamps"| P14
    P7 -->|"countdown, start, finish, cancel, the run and its clock"| P14
    P3 -->|"rover pose, every fixed step"| P14
    P14 -->|"the best run of each activity, the switch"| D6
    P14 -->|"a translucent rover on the course"| D3
    P14 -->|"notices, the switch as it stands"| P12
    P12 -->|"ghost runs on or off"| P14
    P9 -->|"stamps held and when each was earned"| P15
    D2 -->|"the paint of each world, how many stamps a fitting takes"| P15
    P12 -->|"a paint picked, a fitting switched"| P15
    P15 -->|"what the visitor wants"| D6
    P15 -->|"paint, pennant, lamps, lights"| P3
    P15 -->|"words for the stamp's line"| P9
    P12 -->|"arm, call off, end"| P16
    P3 -->|"rover position, wheels down or not, pose, reset"| P16
    P8 -->|"trip began and ended, trip held for its destination, quick trip"| P16
    P4 -->|"world changed, carried or placed"| P16
    P9 -->|"every stamp held"| P16
    D2 -->|"landing lanes, the wormhole's two ends"| P16
    P16 -->|"best and last tour, the best run's ghost"| D6
    P16 -->|"ring of lights, the best run's ghost"| D3
    P16 -->|"phase, stops, penalties, finish"| P12
    P16 -->|"fetch the next world's code"| P4
```

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| C1 | D2 | 14.0 | Which activities have a ghost | `ActivityDef.ghost` (a `GhostSpec`, `src/contract/ghost.ts`), read from `ALL_ACTIVITIES` by id when the system is built |
| C2 | 7.0 | 14.0 | The run from countdown to end | `'activity:countdown'`, `'activity:start'`, `'activity:finish'`, `'activity:cancel'`, `'activity:records'`; `ctx.activities.current` for the run's clock |
| C3 | 3.0 | 14.0 | The rover's pose | `rover.body.translation` and `rotation`, read in the ghosts' `fixedUpdate`, which runs after the rover's |
| C4 | 14.0 | D6 | The best run; the switch | `ghostStore.write` and `setShown` in `src/core/ghosts/store.ts`; read back by `ghostStore.read` when a place is entered or a countdown begins (not drawn) |
| C5 | 14.0 | D3 | The ghost | One object at the scene root, posed by `GhostReplay` (`src/core/ghosts/replay.ts`) |
| C6 | 14.0 and 12.0 | 12.0 and 14.0 | Notices; the switch | `'ui:notice'`, `'ghost:change'`; `'ghost:show'` from the pause menu |
| C7 | 9.0 | 15.0 | The stamps | `passport.onChange`, `passport.has`, `passport.earned`, `passport.count`, `passport.complete` |
| C8 | D2 | 15.0 | The paints and the counts | `LIVERIES` and `OUTFIT` in `src/contract/outfit.ts`; each world's accent (`WorldDef.words.accent`) for the pennant and the lights |
| C9 | 12.0 | 15.0 | The visitor's choice | `outfit.setPaint`, `outfit.setFitting`, called by the Rover panel (`src/ui/outfit.ts`) |
| C10 | 15.0 | D6 | The choice | `'zemanister.outfit.v1'`, `write` in `src/core/outfit.ts`; read back by `read` on first use (not drawn) |
| C11 | 15.0 | 3.0 | What the rover wears | `ctx.rover.wear(outfit, opts)` (`RoverApi`), drawn by `src/vehicle/outfit.ts` |
| C12 | 15.0 | 9.0 | Words for the stamp's line | `setStampRider(rider)` in `src/core/passport.ts`: the passport asks the rider as it puts the line together |
| C13 | 12.0 | 16.0 | Arm, call off, end | `'tour:order'`, sent from the passport dialog's Grand Tour panel |
| C14 | 3.0 | 16.0 | Where the rover is; that it was placed or reset | `ctx.rover.position`, `grounded`, `body`; `'rover:teleport'`, `'rover:respawn'` |
| C15 | 8.0 | 16.0 | A trip began or ended; a trip is held for its destination alone; a quick trip | `'flight:trip'`, `ctx.flight.waiting`, `ctx.flight.busy`; `'rover:travel'`, `'ui:transit'` |
| C16 | 4.0 | 16.0 | The rover is on another world, carried there or placed | `'world:change'` with `carried`; `ctx.worlds.shown`, `ctx.worlds.travelling` |
| C17 | 9.0 | 16.0 | Every stamp is held | `passport.complete`, `passport.onChange`: once per browser one line says the tour is open |
| C18 | D2 | 16.0 | Where each ring of lights lies; which passages the wormhole opens | `tourMark(world)` in `src/core/tour/route.ts`, from the port's spawn and `TOUR.dial` (`src/contract/tour.ts`); `WORMHOLE.ends` |
| C19 | 16.0 | D6 | The times; the best run's ghost | `'zemanister.tour.v1'` and `'zemanister.tour.ghost.v1'`, `writeTour` and `writeTourGhost` in `src/core/tour/store.ts`; read back on first use (not drawn) |
| C20 | 16.0 | D3 | The ring of lights; the best run's ghost | `createDial` (`src/core/tour/dial.ts`), made when a tour is first armed; the ghost of `createTourGhost` (`src/core/tour/ghost.ts`), built then too where a best run's ghost is kept |
| C21 | 16.0 | 12.0 | The tour as it goes | `'tour:phase'`, `'tour:stop'`, `'tour:penalty'`, `'tour:finish'`, heard by the strip (`src/ui/tour.ts`); the `tour` object and `tour.onChange` for the panel, the records' card and the destination chooser |
| C22 | 16.0 | 4.0 | The world the tour suggests next | `ctx.worlds.prefetch(next)` at a stop, so that a slow connection does not decide a record |

#### The checklist, planting, meteor showers and the workshop

```mermaid
flowchart TD
    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P10("10.0 Camera and rendering")
    P12("12.0 Interface")
    P13("13.0 Settings and quality")

    P17("17.0 Reader's checklist")
    P18("18.0 Planting")
    P19("19.0 Meteor showers")
    P20("20.0 Workshop")

    D1[("D1 Content")]
    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]

    D1 -->|"the application's cards, section by section"| P17
    P6 -->|"the pad in focus and its card"| P17
    P3 -->|"rover position"| P17
    P12 -->|"a card read on the page, marked by hand, start over"| P17
    P17 -->|"marks of the cards seen"| D6
    P17 -->|"the pointer, every frame, and the counts"| P12
    P3 -->|"rover at rest, position, placed or carried"| P18
    P5 -->|"what that ground grows"| P18
    P18 -->|"a plant to stand, at a size"| P5
    P18 -->|"the offer of a seed, a planted thing's card"| P6
    P6 -->|"plant, dig up, put back"| P18
    P18 -->|"planted things, when the visit began"| D6
    P18 -->|"notices, the list of what is planted"| P12
    D2 -->|"a world's showers: waits, rocks, crater sizes"| P19
    P3 -->|"rover position, velocity, free or not"| P19
    P5 -->|"where things stand: fence, plants, pebbles, furniture"| P19
    P19 -->|"the push of a landing"| P3
    P19 -->|"a crater to dig"| P4
    P4 -->|"the newest craters of each world"| D6
    P19 -->|"streaks, rings of light, dust"| D3
    P19 -->|"a flash of the sky, a shake of the view"| P10
    P19 -->|"readout, notices"| P12
    P10 -->|"draw calls and triangles of the frame"| P20
    D3 -->|"colliders, materials, geometries"| P20
    P4 -->|"stream cells and their state"| P20
    P20 -->|"bend laid flat, post chain aside, picture as lines"| P10
    P20 -->|"inspecting"| D5
    D5 -->|"inspecting"| P13
    P20 -->|"told, tried"| D6
    P20 -->|"readout, notices"| P12
```

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| C23 | D1 | 17.0 | The application as groups of items | `checklistOf(CONTENT)` in `src/contract/checklist.ts`: the chapter of the checklist's world, three sections of `content.college`, the projects |
| C24 | 6.0 and 3.0 | 17.0 | The pad in focus; where the rover is | `ctx.interactions.focused` and `ctx.rover.position`, polled by the watcher (`src/worlds/ceres/pack/checklist.ts`); `ctx.cameraRig.yaw` for the arrow |
| C25 | 12.0 | 17.0 | A card read on the page view; a mark made or undone by hand; start over | `checklist.mark(key, 'page')`, `checklist.mark(key, 'hand')`, `checklist.forget(key)`, `checklist.reset()`, called from `src/ui/checklist.ts` |
| C26 | 17.0 | D6 | The marks | `'zemanister.checklist.v1'`, `write` in `src/core/checklist.ts`; read back by `readMarks` on first use (not drawn) |
| C27 | 17.0 | 12.0 | What the HUD's marker points at; the counts | `'ui:checklist'`, fed every frame; the `checklist` object and `checklist.onChange` |
| C28 | 3.0 | 18.0 | The rover at rest; where it is; that it was placed or carried | `ctx.rover` (its speed and its position); `'rover:teleport'`, `'rover:respawn'`, `'rover:shift'` |
| C29 | 5.0 and 18.0 | 18.0 and 5.0 | What a spot grows; a plant to stand there | `PlantLayers.rootAt(x, z)` and `standBy(species, plant)` (`src/world/life/plants/layers.ts`), reached through `plantsOf(world)` in `src/world/life/plants/roster.ts` |
| C30 | 18.0 and 6.0 | 6.0 and 18.0 | The offer and the cards; the presses | One riding interactable, `'mark:offer'`, and one per planted thing, through `ctx.interactions.add`; `item.onActivate()` |
| C31 | 18.0 | D6 | What is planted | `'zemanister.mark.v1'`, `write` in `src/core/marks.ts`; read back by `read` on first use (not drawn) |
| C32 | 18.0 | 12.0 | Notices; the Planted panel's lines | `'ui:notice'`; the `marks` object, read by `src/ui/mark.ts` |
| C33 | D2 | 19.0 | A world's showers | A `ShowerDef` (`src/contract/meteors.ts`): `SHOWERS` in `src/worlds/moon/showers.ts` and `src/worlds/mercury/showers.ts`, handed over by the pack that installs the system |
| C34 | 3.0 and 5.0 | 19.0 | Where the rover is and where it is heading; what stands where | `ctx.rover.position` and `velocity`; the pack's `MeteorDeps` (`src/world/meteors/index.ts`: its fence, its plants, its pebbles, its furniture) |
| C35 | 19.0 | 3.0 | The push of a landing | One `RoverPush`, added with `ctx.rover.addPush` (`src/world/meteors/force.ts`) |
| C36 | 19.0 | 4.0 | A crater | `ctx.terrain.of(world).dig(crater)` (`TerrainWorldApi.dig`), from the shower's `fixedUpdate` |
| C37 | 4.0 | D6 | The newest craters | `'zemanister.craters.v1'`, written by `flushFresh` in `src/world/terrain/fresh.ts` a little after a dig; read back when a ground is built (not drawn) |
| C38 | 19.0 | D3, 10.0, 12.0 | The picture of a shower; the flash and the shake; the words | `src/world/meteors/look.ts`; `ctx.sky.flash`, `ctx.cameraRig.shake`; `'ui:readout'`, `'ui:notice'` |
| C39 | 10.0, D3, 4.0 | 20.0 | What the engine did this frame | `ctx.renderer.info.render` against `viewBudget(world, tier)` (`src/contract/budget.ts`); `ctx.physics.world` for the colliders; `ctx.stream.stats()` |
| C40 | 20.0 | 10.0 | What the picture is asked to show | `claimFlat(world, wanted)` in `src/core/edge.ts`; `claimPostAside(world, wanted)` in `src/render/postfx.ts`; the wireframe flag of the world's materials (`src/worlds/ceres/pack/workshop/wire.ts`) |
| C41 | 20.0 and D5 | D5 and 13.0 | The frames say nothing about the machine | `ctx.state.inspecting`: `measure` in `src/core/game.ts` and the post chain's own watchdog do not judge such frames |
| C42 | 20.0 | D6 | Told; tried | `'zemanister.workshop.v1'`, `writeKept` in `src/worlds/ceres/pack/workshop/store.ts`; read back by `readKept` when the place is built (not drawn) |
| C43 | 20.0 | 12.0 | The meters; a sentence for every change | `'ui:readout'`, `'ui:notice'` |

### Where to look

- `src/core/game.ts`: `frame`, `fixedStep`, `updateAll`, `measure`.
- `src/types.ts`: the API of each service (`WorldsApi`, `ActivitiesApi`, `InteractionApi`, `RoverApi`, `FlightApi`, `AudioApi`, `QualityApi`).
- `src/ui/index.ts`: where most events end up.
- `src/main.ts`: the order the systems are installed in, with a line on why each stands where it does.

---

## 4. Level 2

### 4.1 (a) Start-up and loading

Refines `1.0`. From the first request to the moment the visitor has the controls.

```mermaid
flowchart TD
    E4["E4 Static host"]
    E2_url["E2 Address bar"]
    E1["E1 Visitor"]

    P1_1("1.1 Read the address")
    P1_2("1.2 Create the game and prepare the Moon’s terrain")
    P1_3("1.3 Install the shared systems")
    P1_4("1.4 Build the home world's pack")
    P1_5("1.5 Apply the start hooks")
    P1_6("1.6 Run the frame loop")
    P4("4.0 Load and stream worlds")
    P12("12.0 Interface")

    D1[("D1 Content")]
    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D7[("D7 Update order")]

    E4 -->|"index.html with the loading shell, game modules, fonts"| P1_1
    E4 -->|"Rapier and WebAssembly"| P1_2
    E2_url -->|"query string and fragment"| P1_1
    P1_1 -->|"canvas, parameters with the college link adopted"| P1_2
    D6 -->|"stored tier, worlds landed on, records"| P1_2
    D2 -->|"world list, every activity definition"| P1_2
    D1 -->|"the content object"| P1_2
    P1_2 -->|"renderer, scene, camera, physics world, one group per world"| D3
    P1_2 -->|"all flags false"| D5
    P1_2 -->|"activities and passport, first in the order"| D7
    P1_2 -->|"the context, or the reason it could not start"| P12
    P1_2 -->|"game, context, prepared Moon grid and tiles"| P1_3
    P1_3 -->|"sky, ground, water, the two ships, rover, companion, camera pose"| D3
    P1_3 -->|"one entry per system"| D7
    P1_3 -->|"progress and label"| P12
    P1_3 -->|"context, after the flight and before the rover"| P1_4
    D1 -->|"what the places say"| P1_4
    D2 -->|"the home world's places"| P1_4
    P1_4 -->|"scatter, life, the home world's places"| D3
    P1_4 -->|"world systems, in the worlds' block"| D7
    P1_4 -->|"progress and label"| P12
    P1_3 -->|"systems installed"| P1_5
    E2_url -->|"zone, cam, mute parameters"| P1_5
    P1_5 -->|"world and place to start at"| P4
    P1_5 -->|"camera pinned for a test"| D3
    P1_5 -->|"start the loop"| P1_6
    D7 -->|"systems to call"| P1_6
    P1_6 -->|"ready, after the first frames are drawn"| P12
    E1 -->|"Start button, Enter or Space"| P12
    P12 -->|"start"| P1_6
    P1_6 -->|"started"| D5
```

`src/main.ts` contains `boot`, `loadFonts` and `startAt`. The `Game` class in `src/core/game.ts`
provides `createRenderer`, `create`, `add`, `install`, `home`, `start`, `frame` and `bind`.
`requestStart` and `onReady` are in `src/ui/index.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| a1 | Static host | 1.1 and 1.2 | Page, game modules, fonts and physics | `src/entry.ts` starts Rapier alongside the game on WebGL 2 browsers. `src/main.ts` imports `src/core/migrate.ts` first to move earlier storage keys. `boot` starts `loadFonts` before creating the renderer and waits for the fonts or a timeout before installing systems |
| a2 | Address bar | 1.1 | Query string, fragment | `new URLSearchParams(window.location.search)`; `adoptCollegeLink(params)` (`src/core/college.ts`) turns the college link into the parameters `for` and `rocket` |
| a3 | 1.1 | 1.2 | Canvas and parameters | `Game.createRenderer(canvas)` supplies the renderer to both `Game.create(renderer, params)` and `prepareHomeTerrain(renderer)`, which run in parallel |
| a4 | D6 | 1.2 | Stored tier; worlds landed on; records | `new Quality(events, params, isTouch)`; `readUnlocked` in `createWorlds`; `readStore` in `createActivities` |
| a5 | D2 | 1.2 | World list; every activity | `createWorlds` makes one group per entry of `WORLD_LIST`; `activities.register(def)` for each of `ALL_ACTIVITIES`; `checkWorlds()` on a dev server or with `?debug` |
| a6 | D1 | 1.2 | The content | `content: CONTENT` in the context object |
| a7 | 1.2 | D3 | Renderer, scene, camera, physics world, world groups | `Game.createRenderer` calls `installBend()` before creating the WebGL renderer (see 4.9). `Game.create` builds the scene and camera, awaits `Physics.create(scene, events)` using the shared engine promise and calls `createWorlds(scene, events, params)` |
| a8 | 1.2 | D5 | The flags | `state: { started: false, paused: false, inputLocked: false, zone: null, cinematic: false, transit: false, photo: false, inspecting: false }` |
| a9 | 1.2 | D7 | The first two systems | `game.add('activities', activities)`, `game.add('passport', createPassport(ctx))` |
| a10 | 1.2 | 12.0 | The context | `game.add('ui', createUI(ctx))` in `src/main.ts`: the interface is built first so that it can show progress |
| a11 | 1.2 | 12.0 | Why the 3D world could not start | If renderer creation, game creation or terrain preparation fails, `boot` passes the error to `showUnsupported` in `src/ui/index.ts` to show the written page with a notice |
| a12 | 1.3 | D3 and D7 | Each shared system, and its slot on the context | `game.install(name, label, factory, options)` in `boot`, under the names `input`, `sky`, `terrain`, `water`, `flight`, then `rover`, `camera`, `edge`, `lean`, `ring`, `audio`, `ghosts`, `companion`, `mark`, `outfit`, `tour`. For eight of them the fourth argument names a slot of the context, which the system then fills: `ctx.input`, `ctx.sky`, `ctx.terrain`, `ctx.water`, `ctx.flight`, `ctx.rover`, `ctx.cameraRig`, `ctx.audio`. The flight is handed its parts as a kit (`FlightKit`, `src/contract/ship.ts`): `makeLander`, `makeLiner`, `createSpace`, `createPadEffects` and `createSolo`. Not all of them draw anything: the input, the edge, the lean, the ring, the audio and the outfit add nothing to the scene, and the ghosts and the tour nothing until a kept run or an armed tour needs it |
| a13 | 1.3 and 1.4 | 12.0 | Progress 0 to 1 and a label | `'load:progress'`, shown by `start.setProgress` (`src/ui/start.ts`); the total is set by `game.setTotalSteps` from the number of installs and `MOON_PACK.steps` |
| a14 | 1.3 | 1.4 | The context, at the right place in the order | `game.home(MOON_PACK)`, which calls `worlds.home(pack)` (`src/core/worlds.ts`) |
| a15 | D1 and D2 | 1.4 | Content and places of the home world | `pack.build(host)` in `src/worlds/moon/pack.ts`; the factories under `src/world/zones/` |
| a16 | 1.4 | D3 and D7 | The home world's systems | `host.install` and `host.site` (each of the home world's twelve zones is an `eager` site, so all twelve are built behind the loading card); `engine.place(entry)` puts each system into the worlds' block of the order |
| a17 | Address bar | 1.5 | `zone`, `cam`, `mute`; the college link | `params.get('zone')`, `params.get('cam')`, `params.has('mute')` in `boot` |
| a18 | 1.5 | 4.0 | The world and the place to start at | `startAt` in `src/main.ts`: `ctx.worlds.load`, `ctx.worlds.site(id)?.ensure()`, `ctx.stream.warm`, then `ctx.rover.teleport` |
| a19 | 1.5 | D3 | The camera pinned for a test | `ctx.cameraRig.setDebugView({ yaw, pitch, distance })`. The parameter `mute` goes to the audio instead (`ctx.audio.setMuted(true)`, see 4.8); that flow is not drawn here |
| a20 | 1.3 | D3 | The post-processing chain | After water, `boot` passes the result of `createPostFX(ctx)` to `game.setPipeline`. With `KHR_parallel_shader_compile`, `pipeline.prewarm(ctx.scene)` starts shader compilation while flight and the home pack are built. The first frame still warms the full scene |
| a21 | 1.5 | 1.6 | The loop starts | `game.start()`: adds `interactions`, `breakables` and `farcull` at the end of the order, then `requestAnimationFrame(this.frame)` |
| a22 | 1.6 | 12.0 | The world is built and drawn | `'load:progress'` at 1, then `'ready'`, once the first few frames have been rendered; `onReady` in `src/ui/index.ts` offers the Start button |
| a23 | Visitor | 12.0 | The start gesture | The Start button or Enter or Space; `requestStart` emits `'start'`. With `?autostart` the game emits it itself |
| a24 | 12.0 | 1.6 and D5 | The visit has started | `'start'`: `state.started = true` (`bind` in `src/core/game.ts`); the camera rig starts its opening sweep; the audio unlocks; the HUD is shown |

Notes.

- The order of `game.install` calls is the order the systems are updated in. The home world's
  systems sit in one block between the flight and the rover; every world loaded later joins
  that block (`place` in `src/core/game.ts`).
- A factory that throws is logged, recorded in `game.failures` and skipped: one broken module
  does not blank the page.
- `prepareHomeTerrain` in `src/world/terrain.ts` yields to the browser between slices.
  The terrain install takes the prepared Moon field and surface, attaches the collider
  and tiles, and uploads the textures.
- After the tour, `boot` registers the tools. Each review parameter (`gallery`, `rocketlab`,
  `lifelab`, `soundlab`) triggers a dynamic import and one more install. See
  [development](development.md).

### 4.2 (b) One frame

Follows the visitor's input through one pass of the loop: control state, the rover's fixed step, physics, camera, the picture, and what the interface reads. Parts of `1.0`, `2.0`, `3.0`, `10.0` and `12.0`.

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_gpu["E2 GPU"]

    P1_6("1.6 Run the frame loop")
    P2_1("2.1 Sample the devices")
    P2_2("2.2 Compose the control state")
    P2_3("2.3 Emit actions")
    P3_1("3.1 Rover fixed step")
    P3_2("3.2 Step the physics world")
    P3_3("3.3 Copy body poses to objects")
    P3_4("3.4 Rover update: rig and effects")
    P10_1("10.1 Camera rig")
    P10_2("10.2 Measure the edge")
    P10_3("10.3 Measure the lean")
    P10_8("10.8 Measure the roll")
    P10_4("10.4 Far-cull")
    P10_5("10.5 Draw the frame")
    P11("11.0 Audio")
    P12_1("12.1 HUD tick")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D4[("D4 Control state")]
    D5[("D5 Game state flags")]
    D7[("D7 Update order")]
    D11[("D11 Bend uniform")]

    D7 -->|"systems, in order"| P1_6
    D5 -->|"paused, photo"| P1_6
    E1 -->|"keys held, sticks, triggers, touch stick"| P2_1
    P2_1 -->|"axes of each device"| P2_2
    D5 -->|"started, paused, inputLocked, cinematic"| P2_2
    P2_2 -->|"throttle, steer, brake, boost, hop"| D4
    E1 -->|"a key or button pressed"| P2_3
    P2_3 -->|"hop, reset"| P3_1
    P1_6 -->|"fixed step time"| P3_1
    D4 -->|"control state"| P3_1
    D2 -->|"gravity and feel of the current world"| P3_1
    D3 -->|"chassis pose and velocity, wheel contacts, ground, water"| P3_1
    P3_1 -->|"engine force, steering, brakes, pushes"| D3
    D3 -->|"bodies and colliders"| P3_2
    P3_2 -->|"new poses, contact forces"| D3
    P3_2 -->|"previous and current pose of each body"| P3_3
    P1_6 -->|"share of a step not yet simulated"| P3_3
    P3_3 -->|"interpolated transforms"| D3
    D3 -->|"interpolated chassis pose"| P3_4
    P3_4 -->|"wheels, antenna, dust, tracks, wake"| D3
    P3_4 -->|"position, heading, speed, velocity"| P10_1
    E1 -->|"drag and wheel on the canvas"| P10_1
    D3 -->|"ground heights, ray hits"| P10_1
    P10_1 -->|"camera position, orientation, field of view"| D3
    P10_1 -->|"view is away from the rover or not"| P10_2
    P3_4 -->|"rover position"| P10_2
    D2 -->|"centre, radius, fall of the shown world"| P10_2
    P10_2 -->|"floats 0 to 7"| D11
    P3_4 -->|"rover position"| P10_3
    P10_3 -->|"floats 8 to 19"| D11
    P3_4 -->|"rover position"| P10_8
    D2 -->|"whether the shown world is a ring"| P10_8
    P10_8 -->|"floats 20 to 23"| D11
    D3 -->|"camera position, objects of the shown world"| P10_4
    P10_4 -->|"layer masks"| D3
    D3 -->|"visible scene, lights, camera"| P10_5
    D11 -->|"the uniform"| P10_5
    P10_5 -->|"scene pass, bloom, composite"| E2_gpu
    P3_4 -->|"speed, boost reserve, position, heading"| P12_1
    P12_1 -->|"telemetry, minimap"| E1
    P3_2 -->|"impacts"| P11
    P3_4 -->|"speed, grounded"| P11
```

Files. `1.6` is `frame`, `fixedStep` and `updateAll` in `src/core/game.ts`; `2.1` to `2.3`
are in `src/input/input.ts` and the three device files it folds together
(`src/input/keyboard.ts`, `src/input/gamepad.ts`, `src/input/touch.ts`); `3.1` and `3.4` in `src/vehicle/rover.ts`; `3.2` and `3.3` are
`Physics.step` and `Physics.sync` in `src/core/physics.ts`; `10.1` is `src/core/camera.ts`,
`10.2` `src/core/edge.ts`, `10.3` `src/core/lean.ts`, `10.8` `src/core/ring.ts`, `10.4`
`src/core/farcull.ts`, `10.5` `src/render/postfx.ts`; `12.1` is `src/ui/hud.ts`. (`10.6` and
`10.7` are in 4.9, where the uniform is followed to the end.)

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| b1 | D7 | 1.6 | The systems and whose turn it is | `entries` in `Game`; an entry of a world is stepped while that world is current and updated while it is shown; an entry of a site only while `site.awake` |
| b2 | D5 | 1.6 | Paused; photo mode | `ctx.state.paused` skips the steps and the update; with `ctx.state.photo` the far-cull alone keeps its turn |
| b3 | Visitor | 2.1 | What is held now | `keyboard.update(dt, isLive())`, `gamepads.poll()`, `touch.sample()` in the input's `sample` (`src/input/input.ts`) |
| b4 | 2.1 | 2.2 | Axes per device | `keyboard.axes`, `gamepads.axes`, `touch.axes` |
| b5 | D5 | 2.2 | Whether driving input counts | `isLive()`; when it does not, the axes are cleared (`clearAxes`) |
| b6 | 2.2 | D4 | The control state | `compose()` sums and clamps into `state`; a test's `setOverride` wins over everything |
| b7 | Visitor | 2.3 | A press | The device's DOM handler (the pad: its poll) calls `host.action(name, device)` |
| b8 | 2.3 | 3.1 | Hop, reset | `'action:hop'` sets the rover's hop buffer; `'action:reset'` rights or respawns it |
| b9 | 1.6 | 3.1 | The step time, as many times as the clock asks | `fixedStep(fixed, here)`; the count is bounded by `CONFIG.physics.maxSubSteps`, and time that cannot be caught up is dropped |
| b10 | D4 | 3.1 | Throttle, steer, brake, boost, hop | `ctx.input.state`, or `HELD_INPUT` while the rover is held |
| b11 | D2 | 3.1 | Gravity, feel | Taken on `'world:change'` by `applyWorld` |
| b12 | D3 | 3.1 | Chassis pose and velocity; wheel contacts; ground; water | `readBody()`, the vehicle controller, `ctx.terrain.heightAt` and `surfaceAt`, `ctx.water.levelAt` |
| b13 | 3.1 | D3 | Forces on the chassis | The vehicle controller's `updateVehicle`; impulses on the body; the sum of all `RoverPush` samples |
| b14 | D3 | 3.2 | Bodies and colliders | `this.world.step(this.queue)` in `Physics.step` (`src/core/physics.ts`), after every system's `fixedUpdate` |
| b15 | 3.2 | D3 | New poses; loose bodies fetched home | `Physics.step` |
| b16 | 3.2 | 11.0 and 10.1 | A watched collider was hit hard | `'physics:impact'`, emitted in `Physics.step`: the audio plays the hit, and the camera rig shakes the view by it (that second arrow is not drawn) |
| b17 | 3.2 and 1.6 | 3.3 | Two poses per body and the blend between them | `physics.sync(this.accumulator / fixed)` |
| b18 | 3.3 | D3 | Interpolated transforms of every tracked object, the rover's group included | `Physics.sync`; `ctx.rover.position` is that group's position |
| b19 | D3 | 3.4 | The chassis as drawn | The rover's `update` (`src/vehicle/rover.ts`) refreshes `forward`, `heading`, `velocity`, `speed` |
| b20 | 3.4 | D3 | Wheels, antenna, dust, tracks, wake | `animateRunningGear`, `animateBody`, `emitEffects`; `RoverEffects` in `src/vehicle/effects.ts` |
| b21 | 3.4 | 10.1 | Where the rover is and where it is heading | `ctx.rover`, read in the rig's `update` |
| b22 | Visitor | 10.1 | Orbit and zoom; the view key | `createOrbitInput(ctx.canvas, ...)`; a pad's right stick and the keyboard's look keys through `ctx.input.look`, where the rig lets them count (a weightless rover, a rover aboard a ship, a world where the look may be raised, the view from the seat); `'action:view'` goes to the other view of the rover (`src/core/camera/seat.ts`) |
| b23 | D3 | 10.1 | Ground under the camera; structures in the line of sight | `terrain.heightAt`; the occlusion probe (`src/core/camera/occlusion.ts`) |
| b24 | 10.1 | D3 | The camera | `ctx.camera` position, quaternion, field of view |
| b25 | 10.1, 3.4, D2 | 10.2 | Whether the picture is the rover's own; rover position; the world's edge | `rig.away`, `ctx.worlds.travelling`, `rover.position`, `edgeFall(shown)` in `measure` (`src/core/edge.ts`) |
| b26 | 10.2, 10.3, 10.8 | D11 | The twenty-four floats | `BEND[0]` to `BEND[7]` by the edge system, `BEND[8]` to `BEND[19]` by the lean system, `BEND[20]` to `BEND[23]` by the ring system. The lean system also needs the claim of the shown world, and all three the vector a trip has sunk the world by; this diagram leaves both out (see 4.9) |
| b26b | 3.4 and D2 | 10.8 | Where the rover is along a ring; whether the shown world is one | `rover.position` and `ringLength(world)` in `measure`, `ringCentre` in `write` (`src/core/ring.ts`) |
| b27 | D3 | 10.4 | Camera position; what hangs under the shown world | `createFarCull(ctx)` (`src/core/farcull.ts`), last in the order |
| b28 | 10.4 | D3 | Which far, small things are left out | Layer masks (never `visible`, which belongs to the owner of the object) |
| b29 | D3 and D11 | 10.5 | The scene and the uniform | `this.pipeline.render(dt)` or `ctx.renderer.render(ctx.scene, ctx.camera)`; skipped while the page view hides the canvas |
| b30 | 10.5 | GPU | Scene pass, bloom, composite | `createPostFX` in `src/render/postfx.ts`; `BloomPass` and `CompositePass` in `src/render/bloom.ts` |
| b31 | 3.4 | 12.1 | Speed, boost reserve, position, heading | `hud.tick(dt, rover)` in `src/ui/hud.ts`, called from the interface's `update` |
| b32 | 12.1 | Visitor | Telemetry and minimap | DOM writes only where a shown value changed |
| b33 | 3.4 | 11.0 | Speed, grounded, surface | The audio's `update` reads `ctx.rover` and `ctx.terrain.surfaceAt` (see 4.8) |

The order inside one frame, from `frame` in `src/core/game.ts`:

1. `stream.tick(now)` and `worlds.frame()`: background building and which sites are awake (see 4.3).
2. Sample the devices with `input.sample(dt)` once per running frame. For each step due, run every system's `fixedUpdate` in order, then `physics.step`.
3. `physics.sync(alpha)`.
4. Every system's `update`, in order. The order is the order of installation: activities,
   passport, interface, input (touch boost display), sky, terrain, water, flight, the worlds' systems, rover, camera
   rig, edge, lean, ring, audio, ghosts, companion, mark, outfit, tour, interactions,
   breakables, far-cull.
5. An upload draw, if one is due (see 4.3), then the frame's own draw.
6. `measure(dt)`: the frame-rate watchdog (see 4.10).

Four consequences of that order. The input's `fixedUpdate` runs before the rover's, so a
dialog that locked the input since the last frame gives the rover no further step of the old
throttle. The flight's runs before the rover's too, so what a trip does to the rover in a
step (a push, the numbers of its float, a carry with its ship) is in place when the rover
takes that step. The ghosts and the tour run after the rover, so the pose they record is the
pose at the clock they record it against. And the camera rig runs after the rover and the
places, and the edge, lean and ring systems after the rig, so the uniform is measured from
the pose the frame is drawn with.

### 4.3 (c) Loading a world and streaming its places round the rover

Refines `4.0`. A world is built the first time it is needed; its places are built one at a time; free ground is filled by cell.

```mermaid
flowchart TD
    E4["E4 Static host"]
    E2_gpu["E2 GPU"]

    P3("3.0 Drive the rover and step physics")
    P5("5.0 Build places from content")
    P8("8.0 Travel")
    P12("12.0 Interface")
    P13("13.0 Settings and quality")

    P4_1("4.1 Start a load")
    P4_2("4.2 Fetch the pack")
    P4_3("4.3 Raise the ground")
    P4_4("4.4 Prepare the sky")
    P4_5("4.5 Build the pack")
    P4_6("4.6 Build sites")
    P4_7("4.7 Compile and upload")
    P4_8("4.8 Enter, show and park")
    P4_9("4.9 Wake and sleep sites")
    P4_10("4.10 Stream cells round the focus")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D6[("D6 Browser storage")]
    D7[("D7 Update order")]
    D13[("D13 World and site records")]
    D14[("D14 Stream layers and cells")]

    P8 -->|"world id"| P4_1
    P4_1 -->|"state loading, progress, label"| P12
    P4_1 -->|"world to fetch"| P4_2
    P4_1 -->|"world to raise"| P4_3
    P4_1 -->|"world to prepare"| P4_4
    E4 -->|"pack module"| P4_2
    D2 -->|"ground definition"| P4_3
    P4_3 -->|"tiles or slabs, colliders"| D3
    D2 -->|"sky definition, body seen from space"| P4_4
    P4_2 -->|"the pack"| P4_5
    P4_3 -->|"ground raised or not"| P4_5
    P4_5 -->|"world host"| P5
    P5 -->|"world systems, site declarations"| P4_5
    P4_5 -->|"entries in the worlds' block"| D7
    P4_5 -->|"sites, waiting"| D13
    D13 -->|"sites waiting or asked for"| P4_6
    P3 -->|"rover position and velocity"| P4_6
    P4_6 -->|"site host"| P5
    P5 -->|"the site's systems"| P4_6
    P4_6 -->|"building, ready or failed"| P12
    P4_6 -->|"what is new under the world's group"| P4_7
    P4_5 -->|"the world's whole group"| P4_7
    P4_4 -->|"sky prepared"| P4_7
    P4_7 -->|"programs linked, buffers and textures uploaded"| E2_gpu
    P4_7 -->|"state ready or failed"| D13
    D13 -->|"loaded or not"| P4_8
    P3 -->|"a teleport onto another world"| P4_8
    P8 -->|"a carried entry, the world on show"| P4_8
    P4_8 -->|"which world group is visible"| D3
    P4_8 -->|"worlds landed on"| D6
    P4_8 -->|"world changed, world unlocked"| P12
    P4_8 -->|"the world left"| P4_10
    P3 -->|"rover position"| P4_9
    P4_9 -->|"awake or asleep, per site"| D13
    P5 -->|"layers"| D14
    P3 -->|"rover position and velocity"| P4_10
    P8 -->|"a focus elsewhere, a point to warm, the share drawn"| P4_10
    P13 -->|"detail of the tier, reach left by the watchdog"| P4_10
    D14 -->|"cells wanted, built, waiting"| P4_10
    P4_10 -->|"chunks built, chunks disposed"| D3
    P4_10 -->|"driven frame times"| P13
```

Files. `4.1` to `4.9` are in `src/core/worlds.ts` and `4.10` in `src/core/stream.ts`: every
function a row names without a file is in the one or the other. What both promise to the
packs is written in `src/contract/stream.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| c1 | 8.0 and others | 4.1 | The world to build | `ctx.worlds.load(id, opts)` (`src/core/worlds.ts`). Callers: the flight when a destination is chosen (`loadOf` in `src/world/flight/index.ts`), the rover's own flight when a world it passes becomes its destination (`retarget` in `src/world/flight/solo.ts`), the wormhole when it takes the rover, the quick trip, `startAt` in `src/main.ts`, the debug API and the review aids. Idempotent: concurrent calls share one promise |
| c2 | 4.1 | 12.0 | State, progress, label | `'world:load'` from `announce`; the interface alone speaks for a load (`onWorldLoad` in `src/ui/index.ts`) |
| c2b | 4.1 | 4.2, 4.3, 4.4 | The world to fetch, to raise and to prepare | `run` in `src/core/worlds.ts` starts `fetchPack(rec)`, `raise(rec)` and `prepareSky(id)` together |
| c3 | Static host | 4.2 | The pack module | `fetchPack` calls the world's importer from `WORLD_PACKS`; the module's default export is the `WorldPack` (`steps`, `build`). `ctx.worlds.prefetch(id)` does only this |
| c4 | D2 | 4.3 | The ground definition | `raise` calls `ctx.terrain.ensure(id)` (`src/world/terrain.ts`); not for a world whose `surface` is `'custom'`, whose pack calls `ctx.terrain.provide` |
| c5 | 4.3 | D3 | Tiles or slabs under the world's group; the heightfield or deck colliders | `src/world/terrain.ts`, in slices with `ctx.stream.breath()` between them |
| c6 | D2 | 4.4 | Sky definition | `prepareSky` calls `ctx.sky.prepare(id)` (`src/world/sky.ts`) |
| c7 | 4.2 and 4.3 | 4.5 | The pack; whether the ground stands | `run` awaits both, then `raiseWorld`; without either the load resolves `false` and the state is `'failed'` |
| c8 | 4.5 | 5.0 | The world host | `pack.build(worldHost(rec))`; `host.ctx` is the context with the world's group as `scene` (`contextOf`) |
| c9 | 5.0 | 4.5 | Systems of the whole world; declared places | `host.install(name, label, factory)`; `host.site(def, build)` creates a `Site` (`declare`) |
| c10 | 4.5 | D7 | Where each system runs | `engine.place(entry)`, implemented by `place` in `src/core/game.ts` |
| c11 | 4.5 | D13 | The sites, waiting | `rec.sites`; after `build` returns the record is sealed and no place may be declared |
| c12 | D13 and 3.0 | 4.6 | Which site next | Before the world is ready: its port and its `eager` sites (`raiseWorld`). Afterwards `pump`: one somebody asked for (`SiteHandle.ensure`), else the one near where the rover will come round a curved world (`comesRound`), else the nearest to the rover |
| c13 | 4.6 and 5.0 | 5.0 and 4.6 | A host for the site; the site's systems | `site.build(siteHost(rec, site))`: its `scene` is the site's own group, its `activities` remember which site started a run |
| c14 | 4.6 | 12.0 | The state of a site | `'site:state'`: `'building'`, then `'ready'` or `'failed'` |
| c15 | 4.5, 4.6, 4.4 | 4.7 | What must be on the GPU before it shows | `compile` (`RenderPipeline.prewarm`, or `renderer.compileAsync`), then `upload` |
| c16 | 4.7 | GPU | Programs; buffers and textures | `prewarmRoot` in `src/render/prewarm.ts`; upload draws of a few objects each, made by the frame loop through `worlds.beforeDraw` just before its own draw |
| c17 | 4.7 | D13 | The world is ready, or failed | `rec.state`; `'world:load'` with `'ready'` or `'failed'` |
| c18 | 3.0 and 8.0 | 4.8 | The rover was put on another world, or carried there | `rover.teleport` calls `ctx.worlds.enter(id)`; a ship's trip and the rover's own flight call `ctx.worlds.enter(id, { carried: true })` themselves. Either is refused while `loaded(id)` is false |
| c19 | 4.8 | D3 | Which world is drawn | `show(id)` sets `root.visible` of every world's group. `enter` shows the new world unless the entry is `carried`. While a trip between worlds is in the air only `sink` and `above` of `src/world/space/handover.ts` call `show`: the world below the swap height, `null` in open space. A trip that ends shows the world the rover is on (`src/world/flight/trip.ts`, `putAway` in `src/world/flight/solo.ts`) |
| c20 | 4.8 | D6 | A first landing | `writeUnlocked`, key `'zemanister.progress.v1'` |
| c21 | 4.8 | 12.0 and every listener | The world changed; a world was unlocked | `'world:change'` (with `carried` where the rover rode or flew there: nothing cuts on it), `'world:unlock'` |
| c22 | 4.8 | 4.10 | The world the rover left | `'world:change'` makes the stream `park(from)`: its cells are released, its ground and built places stay |
| c23 | 3.0 | 4.9 | Rover position | `worlds.frame()`, once per frame |
| c24 | 4.9 | D13 | Awake or asleep | `site.awake`: within `radius` plus `wake` (default `STREAM.siteWake`) of the rover, with the slack `WAKE_SLACK` (measured from the pad while the world is only on show, as in a descent); always awake while one of its activities runs, and with a `wake` of 0. A site of a world that is neither current nor shown, or one that is not built yet, is asleep |
| c25 | 5.0 | D14 | A layer of dressing | `ctx.stream.add(layer)` (`src/world/life/plants/layers.ts`, `src/world/life/beings/beings.ts`, `src/world/dress/rocks.ts`) |
| c26 | 3.0 | 4.10 | Where to build round | `refocus`: the rover's position, and that position moved ahead by `STREAM.lead` seconds of its velocity. On a world that ends in its own curve, while the rover is past the radius or about to be, two more points (`reflect`): the rover's image on the far side (`edgeImage` in `src/contract/edge.ts`: where a carry would put it) and that image moved ahead by the same velocity. On a ring the same two points stand for the other end of the strip, one length back, while the rover is within `RING.mirror` of an end |
| c27 | 8.0 | 4.10 | Another focus; a point to have ready; how much of the dressing to draw | `ctx.stream.setFocus(focus)`, `ctx.stream.warm(focus)`; `ctx.stream.setShare(share)`, by which a trip thins the dressing out as the ground falls away (`src/world/space/handover.ts`). The share builds and releases nothing |
| c28 | 13.0 | 4.10 | How far to build | `reachNow()`: `STREAM.reach` for the tier's `detail`, times `quality.reach` |
| c29 | D14 | 4.10 | Cells wanted, built, waiting | `scan` and `work` in `src/core/stream.ts`, inside `STREAM.budget` milliseconds a frame while driving and `STREAM.curtainBudget` behind a curtain |
| c30 | 4.10 | D3 | What a layer built in a cell; what fell behind | `layer.build(cell)` answers with a `StreamChunk`, with nothing, or with a generator that yields between pieces of work and returns the chunk (`advance` in `src/core/stream.ts` takes one step of it at a time); `chunk.dispose()` gives everything back |
| c31 | 4.10 | 13.0 | Frame times of driven frames | `quality.observe(dt)` from `tick` |
| c32 | 3.0 | 4.10 | The rover was placed at once | `'rover:teleport'`, `'rover:respawn'`: `arrive` builds the `exact` layers' cells round it outside the budget, so that nothing drawn there is not yet solid |

Notes.

- Three things start together in `run`: the pack's import, the ground and the sky. The ground
  and the sky need no code, and the code is the slow part of a cold start.
- One world builds at a time and one site builds at a time (`worldTurn`, `siteTurn`).
- A site built while its world is already on show stays hidden until it is whole: what it adds
  is compiled and uploaded first, then `site.group.visible` is set.
- A build that reaches no slice point for `STUCK_FRAMES` frames is given up so that what waits
  behind it is built.
- With `?stream=0` every site is built with its world and the stream covers the whole world.
- A ground that is built can still change: a meteor digs a crater into it while the game
  runs. That flow is followed in 4.16.

### 4.4 (d) An interaction: prompt, use, card or page, and where the text comes from

Follows a piece of the content to the screen. Parts of `5.0` and `6.0`.

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_url["E2 Address bar and new tabs"]

    P2_3("2.3 Emit actions")
    P3("3.0 Drive the rover and step physics")
    P7("7.0 Activities and records")
    P11("11.0 Audio")

    P5_1("5.1 Make cards from content")
    P5_2("5.2 Draw boards and signs")
    P6_1("6.1 Register interactables")
    P6_2("6.2 Pick the focus and the zone")
    P6_3("6.3 Activate")
    P6_4("6.4 Show the card or the prompt")
    P6_5("6.5 Open the page view")

    D1[("D1 Content")]
    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D9[("D9 Interactables")]

    D1 -->|"projects, skills, experience, contact, chapters, now"| P5_1
    D2 -->|"zone names and blurbs, world words, activity titles"| P5_1
    P5_1 -->|"card data"| P5_2
    P5_2 -->|"text textures on boards and screens"| D3
    P5_1 -->|"id, position, radius, prompt, card, link, callbacks"| P6_1
    P6_1 -->|"items"| D9
    D9 -->|"items"| P6_2
    P3 -->|"rover position"| P6_2
    D2 -->|"zone discs of the current world"| P6_2
    D5 -->|"cinematic"| P6_2
    P7 -->|"run in its countdown or not"| P6_2
    P6_2 -->|"zone"| D5
    P6_2 -->|"item focused, item left"| P6_4
    P6_2 -->|"focus and blur callbacks"| P5_1
    P6_2 -->|"item focused"| P11
    P6_4 -->|"kicker, title, body, facts, tags, links, prompt"| E1
    E1 -->|"the interact key or button"| P2_3
    E1 -->|"a click on the card's button or a link"| P6_4
    P2_3 -->|"interact"| P6_3
    P6_4 -->|"interact"| P6_3
    D9 -->|"the item in focus"| P6_3
    D5 -->|"started, cinematic"| P6_3
    P6_3 -->|"the activate callback"| P5_1
    P6_3 -->|"a link to open"| E2_url
    P6_3 -->|"item activated"| P11
    P5_1 -->|"start a run"| P7
    P5_1 -->|"open the page, or the page at a chapter"| P6_5
    D1 -->|"the whole content"| P6_5
    D2 -->|"worlds and zones"| P6_5
    P6_5 -->|"the page view"| E1
    P6_5 -->|"page view entry in the history"| E2_url
    P6_5 -->|"paused, inputLocked"| D5
```

Files. `6.1` to `6.3` are the class `Interactions` and `openLink` in
`src/core/interactions.ts`; `6.4` is `src/ui/card.ts` and `6.5` `src/ui/page.ts`, both driven
from `src/ui/index.ts`; `5.1` and `5.2` are the place factories and the kit they share.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| d1 | D1 | 5.1 | The content | `ctx.content`. A place maps a record to a `CardData`: for example `cardFor(project, index)` in `src/world/zones/projects.ts` (kicker, title, summary, year, tags, links, accent of a project) |
| d2 | D1 | 5.1 | A world's chapter; the Now page | `chapterCards(content, world)` and `nowCards(content)` in `src/contract/words.ts`, used by `makeChapterBoards` in `src/world/dress/boards.ts` and by the page view |
| d3 | D2 | 5.1 | Words that belong to the world, not the owner | `ZoneDef` (name, subtitle, `blurb`) and `WorldDef.words` (`src/contract/world.ts`); a `Copy` may be a function of the content, resolved by `copyText` (`src/contract/words.ts`) |
| d4 | 5.1 | 5.2 | Card data to print in the world | `makeTextPanel`, `makeTextPanelAtlas`, `makeLabel` in `src/world/text.ts`: text is drawn to a canvas and used as a texture, which is why the fonts are loaded before the world is built |
| d5 | 5.2 | D3 | Boards, screens, signs | Meshes under the place's group |
| d6 | 5.1 | 6.1 | An `Interactable` | `ctx.interactions.add(item)`, called directly or through `props.beacon(item, opts)` in `src/world/props.ts`, which also draws the pad the rover drives onto |
| d7 | 6.1 | D9 | The item | `items` in `Interactions`; a second item with the same id replaces the first |
| d8 | D9, 3.0, D2, D5, 7.0 | 6.2 | Items; rover position; zone discs; cinematic; countdown | `Interactions.update()`: the nearest item whose radius holds the rover, with a little slack for the one in focus (`HYSTERESIS`); nothing during a cinematic or a countdown; an item with `yields` only where the rover is at nothing else. Prompts reach in plan only, so a ship on a pad has a rule of its own: a rover aboard a ship (`ctx.flight.aboard`) is offered only the items a ship lists (`Interactable.aboard`), a rover on the ground none of those, and a rover that flies itself nothing at all |
| d9 | 6.2 | D5 | The zone | `ctx.state.zone`, with `'zone:leave'` and `'zone:enter'`. It stands still while a trip is in the air (`ctx.worlds.travelling`): the place the rover comes down in is announced at touchdown |
| d10 | 6.2 | 6.4 | Focused or left | `'interact:focus'`, `'interact:blur'` with the item; `showCard` and `hideCard` in `src/ui/index.ts` |
| d11 | 6.2 | 5.1 | Focus callbacks | `item.onFocus()`, `item.onBlur()` |
| d12 | 6.2 and 6.3 | 11.0 | Focused; activated | The audio plays `'focus'` on `'interact:focus'` and its activate sound on `'interact:activate'` (`src/audio/audio.ts`) |
| d13 | 6.4 | Visitor | The card, or only the prompt chip | `card.show(item)` in `src/ui/card.ts`: a full card when the item has a `card`, otherwise the prompt; text goes in as `textContent`, links as anchors |
| d14 | Visitor | 2.3 and 6.4 | The wish to use it | A key, a pad button or the touch Use button calls `host.action` with the action `interact` (`src/input/input.ts`). The card's own button calls the callback `createCard` was given (`src/ui/card.ts`), which emits the same event from `src/ui/index.ts`, so a mouse is not left out |
| d15 | 2.3 and 6.4 | 6.3 | Interact | `'action:interact'`, heard by `Interactions.attach` |
| d16 | D9 and D5 | 6.3 | The item in focus; whether activation is allowed | `Interactions.activate()`: nothing before the start or during a cinematic |
| d17 | 6.3 | 5.1 | The item was used | `'interact:activate'`, then `item.onActivate()` |
| d18 | 6.3 | Browser | A link | Without `onActivate`: `openLink(item.href)` |
| d19 | 5.1 | 7.0 | A run to start | `ctx.activities.start(id, opts)` from a start pad's `onActivate` (see 4.6) |
| d20 | 5.1 | 6.5 | Open the written page | `'ui:page'`, or `'ui:chapter'` with a world; `openPage` in `src/ui/index.ts` |
| d21 | D1 and D2 | 6.5 | Everything the page prints | `createPageView(content, options)` in `src/ui/page.ts`: it depends on nothing but the content and the worlds' data |
| d22 | 6.5 | Visitor, history, D5 | The page; its history entry; the game paused behind it | `page.open(fromWorld, chapter)` (`src/ui/page.ts`); `rewriteUrl(true, true, chapter)`; `syncBlocking` sets `ctx.state.inputLocked`, emits `'pause'` and hides the canvas, so the loop stops drawing the world |

Where the text comes from, in one line each:

- In the game, words about the owner come from `src/content.ts` and from nowhere else. A pack
  never writes one itself. (The static `<head>` of `index.html` is outside the game: see the
  notes under the context diagram.)
- Words about a world (its name, its places, its activities) come from that world's data
  under `src/worlds/`.
- A chapter or a Now page the owner has not written yet is marked: `PLACEHOLDER_LABEL`
  (`src/contract/words.ts`) leads the kicker of every card made from it.
- The same content reaches the visitor three ways: on the HUD card (`src/ui/card.ts`), printed
  in the world (`src/world/text.ts`) and on the page view (`src/ui/page.ts`).

### 4.5 (e) Travel: a trip by ship, the rover's own flight, the quick trip and the wormhole

Refines `8.0`. Four ways to another world. Whichever way is taken, the destination is built through `ctx.worlds.load` first, and only one thing changes the world the rover is on: `ctx.worlds.enter`. A quick trip and the wormhole place the rover (`ctx.rover.teleport`, which calls `enter`); a ship's trip and the rover's own flight carry it there (`ctx.worlds.enter(to, { carried: true })`), with nothing hidden and nothing cut. The flight is a system of the game (`src/world/flight/`), built from a kit of the two ships, the open space and the rover's own flight; the wormhole is one module that the packs of its two worlds install; the quick trip is code of the interface (`travel` and `transit` in `src/ui/index.ts`), drawn here as part of `8.0` because of what it does.

A trip is played. For as long as it lasts `ctx.state.cinematic` stays false, the HUD stays up, the rover is never stowed and nothing can be skipped: the way to hurry is to hold thrust.

#### A trip by ship

From a pad aboard a ship to the doors opening on another world. The ship never moves while it climbs or lands: the world leaves in the picture.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")

    P8_1("8.1 Stand the ships and offer the pads")
    P8_2("8.2 Choose a destination")
    P8_3("8.3 Begin a trip")
    P8_4("8.4 Run the legs")
    P8_5("8.5 Stage open space")
    P8_6("8.6 Carry the ship with the rover in it")
    P8_7("8.7 Keep the rover aboard")
    P8_8("8.8 Wait for the destination")
    P8_9("8.9 Touch down and conclude")

    D2[("D2 World data")]
    D6[("D6 Browser storage")]
    D18[("D18 Flight memory")]
    D19[("D19 Sunk vector")]

    D6 -->|"stored sections, worlds landed on, best landings"| P8_1
    P8_1 -->|"sections stacked"| D18
    D18 -->|"lander complete or not, best landing here"| P8_1
    D2 -->|"pad of each world"| P8_1
    P3 -->|"where the rover is, aboard which ship, on which deck"| P8_1
    P8_1 -->|"pads aboard: helm, berth, viewing pad"| P6
    P6 -->|"a pad was used"| P8_1
    P8_1 -->|"where from, by ship"| P8_2
    E1 -->|"a world picked, the long way round or not, or backing out"| P8_2
    P8_2 -->|"fetch the code of the world in focus"| P4
    P8_2 -->|"from, and to or nothing"| P8_3
    D18 -->|"landed there before"| P8_3
    P8_3 -->|"load the destination"| P4
    P8_3 -->|"from, to, long way, brief, the load's promise"| P8_4
    P8_4 -->|"trip began, helm taken or left, readout"| P12
    P8_4 -->|"the part of the trip that has begun"| P5
    P8_4 -->|"height over the world, steer of the helm, globes to hang"| P8_5
    P8_5 -->|"where the world is drawn"| D19
    P8_5 -->|"world shown or none, trip in the air, share of dressing drawn"| P4
    P8_5 -->|"sky look, globes, glow"| P10
    P8_5 -->|"whether the ground shows, sideways surge"| P8_4
    P8_4 -->|"cut-off, trim burn, retro burn"| P8_6
    P8_6 -->|"shift by the ship's own vector"| P3
    P8_6 -->|"carried entry into the destination"| P4
    P8_4 -->|"burn, float, draught, hold at the helm"| P8_7
    P8_7 -->|"pushes, weightlessness, shelter, hold"| P3
    P8_7 -->|"room's resting view, shake, ship as subject"| P10
    P4 -->|"loaded or failed, places built so far"| P8_8
    P8_8 -->|"ensure every place, focus on the pad"| P4
    P8_8 -->|"ready or not, share built"| P8_4
    P8_4 -->|"thrust level, ignition, countdown, cut-off, hatch"| P11
    P8_4 -->|"the last leg, a cut, a failure"| P8_9
    P3 -->|"placed by somebody else, reset"| P8_9
    P8_9 -->|"a world landed on, a best landing"| D18
    P8_9 -->|"sections, worlds landed on, best landings"| D6
    P8_9 -->|"touchdown phase, ship on this pad"| P5
    P8_9 -->|"trip ended, arrived or not"| P12
    P8_9 -->|"rover at the helm of a trip cut short, float off"| P3
    P8_9 -->|"world shown, stream given back"| P4
```

Files. `8.1` to `8.3` are in `src/world/flight/index.ts` (`settle`, `pads`, `ask`, `launch`), and every
function a row names without a file is there or in `src/world/flight/trip.ts`, which is `8.4`, `8.6`,
`8.8` and `8.9` (`run`, `enter`, `perform`, `makeReach`, `conclude`); the table of legs is
`src/world/flight/plan.ts`. `8.5` is `src/world/space/` with `src/world/flight/stage.ts`; `8.7` is
`src/world/flight/aboard.ts`, `src/world/flight/helm.ts` and `src/world/flight/dock.ts`. The dialog of `8.2` is `src/ui/chooser.ts`,
opened and answered from `src/ui/index.ts`. What a ship is (`Ship`), and what the flight is handed
(`FlightKit`), is `src/contract/ship.ts`; what stages open space (`Space`) is `src/contract/space.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| e1 | D6 | 8.1 and D18 | Sections stacked; worlds a played trip has landed on; best landings | `readMemory()` in `src/world/flight/store.ts`, key `'zemanister.rocket.v1'`, read once when the flight system is created and kept as `memory`. The parameter `rocket` overrides the count of sections for one visit. A section stacked later (`ctx.flight.stack()`, called by the launch complex) is written back by `setCount`, which also emits `'rocket:stage'` |
| e2 | D18 and D2 | 8.1 | Whether the lander is complete; where each pad is | `whole()` and `settle(world)`: the Moon lander stands on the home world's pad; once it is complete, the Mars ship stands on the pad of whichever other world the rover is on. `ROCKET.pads` is built from each `WorldDef.pad` |
| e3 | 3.0 | 8.1 | Where the rover is in a ship | `aboard.find(...)` asks `Ship.locate(rover.position)` once a fixed step (`src/world/flight/aboard.ts`); the answer is `ctx.flight.aboard` and the deck |
| e4 | 8.1 | 6.0 | The pads aboard | `ctx.interactions.add(item)` with `aboard: true`, from `list` and `pads`: the helm, the Mars ship's berth and its viewing pad (`HELM_ID`, `BERTH_ID`, `WATCH_ID`), each only while the rover is on its deck |
| e5 | 6.0 | 8.1 | A pad was used | `item.onActivate()`. Between trips the helm and the berth call `ask('ship')`; in a trip the helm calls `trip.useHelm()` and the viewing pad `trip.useWatch()` (hold the ship in open space, or go on) |
| e6 | 8.1 | 8.2 | Where from, and by which way | `'flight:choose'` with `from` and `way`; `ctx.flight.choosing` is true until the answer |
| e7 | Visitor | 8.2 | A world, or no; by ship also whether to take the long way round | The chooser dialog (`src/ui/chooser.ts`), opened by the interface; it offers only worlds for which `ctx.flight.canFly(to, way)` is true |
| e8 | 8.2 | 4.0 | Fetch the code of the world in focus | `ctx.worlds.prefetch(id)`, so that a failed fetch shows before anything begins |
| e9 | 8.2 | 8.3 | The one answer | `'flight:chosen'` with `to` (a world or `null`) and `tour`; exactly one per question, whichever way the dialog closes (`answerChoice` in `src/ui/index.ts`) |
| e10 | 8.3 | 4.0 | Build the destination now | `loadOf(to)` in `launch`: the one call of `ctx.worlds.load(to)` for the trip. `launch` also ends a run in progress (`ctx.activities.cancel('Boarded the rocket')`, as does the first fixed step in which the rover is found aboard a ship); that flow is not drawn |
| e11 | 8.3 and D18 | 8.4 | The order | `trip.begin(from, to, { skip, tour, brief, loading })`. `brief` is `memory.sailed.has(to)`: a repeat gets the shorter plan (`planOf` in `src/world/flight/plan.ts`) |
| e12 | 8.4 | 12.0 | That a trip began; that the visitor has the ship's controls; the standing readout | `'flight:trip'` with `active: true`; `'flight:helm'` (`src/world/flight/helm.ts`); `'ui:readout'` on every frame (`src/world/flight/readout.ts`). No `'cine:begin'` is sent |
| e13 | 8.4 | 5.0 | The part of the trip that has begun | `'flight:phase'` with `phase` (`board`, `countdown`, `ascent`, `space`, `descent`, `touchdown`), `from` and `to`, emitted by `enter` when a leg belongs to another phase than the last (`phaseOf` in `src/world/flight/plan.ts`). The listeners are in B21b |
| e14 | 8.4 | 8.5 | The height of the ship over the world under it; the helm's steer; which globe hangs where | `space.open()` at lift-off; then on every frame of a climb or a landing `space.sink(world, altitude, way, offX, offZ)`; `Space.hang` from `src/world/flight/stage.ts` for the worlds that pass the windows; `space.convoy` for the string of satellites that passes |
| e15 | 8.5 | D19 | Where the world is drawn | `SUNK`, written by `sink` in `src/world/space/handover.ts`: the world's group is moved down by the altitude and slid until its middle is under the ship. Nothing solid moves |
| e16 | 8.5 | 4.0 | Which world is on show; that a trip is in the air; how much of the dressing is drawn | `ctx.worlds.show(world)` below the swap height (`swapHeight` in `src/contract/space.ts`) and `show(null)` at and above it; `ctx.worlds.travelling`, set by `Space.open` and cleared by `Space.close`; `ctx.stream.setShare` |
| e17 | 8.5 | 10.0 | The look of the sky; the globes; the glow | `ctx.sky.setLook(world, 'space', t)`; `ctx.sky.addBody(world)` for each globe (`src/world/space/globes.ts`); the glow as ground and globe change places is a `'cine:fade'` from `src/world/space/veil.ts` |
| e18 | 8.5 | 8.4 | Whether the ground still shows; the sideways acceleration of the picture | The value `sink` returns; `space.surge`, a share of which the rover aboard is given to feel |
| e19 | 8.4 | 8.6 | What the next fixed step must do | `pending` (`'cut'`, `'trim'` or `'arrive'`), set in `update` and done by `perform` in the next `fixedUpdate`: the clock and the picture run by frames, bodies are moved in steps |
| e20 | 8.6 | 3.0 | The ship's own vector | `carry`: `Ship.moveTo(x, y, z)` and `ctx.rover.shift(dx, dy, dz)` by the same vector, in one fixed step, with no world on show. The rover says `'rover:shift'` with `by: 'carry'` |
| e21 | 8.6 | 4.0 | The rover is on the destination | `ctx.worlds.enter(to, { carried: true })` in that same step: `'world:change'` with `carried`, and `'world:unlock'` on a first landing |
| e22 | 8.4 | 8.7 | What the rover should feel | `aboard.burn`, `aboard.float`, `aboard.surge`, `aboard.lead` (a draught towards waypoints), `aboard.shake`; `helm.take` and `helm.release`; `dock.open` and `dock.close` for the change of ships above the home world |
| e23 | 8.7 | 3.0 | Pushes; weightlessness; shelter; a hold | `rover.addPush` (the burn, marked as weight with `laden`; the draught; the tether between the docked ships), `rover.setWeightless`, `rover.setSheltered(true)` on every step aboard, `rover.setHeld(true)` at the helm only |
| e24 | 8.7 | 10.0 | The view | `ctx.cameraRig.setRest(view)` for the room the rover is in; `ctx.cameraRig.shake`; at the helm `setSubject`, a view that turns round the ship from outside |
| e25 | 4.0 | 8.8 | How far the destination is | `'world:load'` for the load's progress; `ctx.worlds.loaded(to)`; `ctx.worlds.sites(to)` and the `state` of each |
| e26 | 8.8 | 4.0 | Every place of it; then the cells round its pad | `SiteHandle.ensure()` for every site, nearest the pad first (`makeReach`); `ctx.stream.setFocus(padFocus)` once the world left is out of the picture; `ctx.stream.solid(x, z)`, asked before the descent begins |
| e27 | 8.8 | 8.4 | Ready or not; the share built | `reach.of(to)` answers `ready` and `share`. Open space lasts until it is ready. A load that resolves `false`, or is not done `WAITS.patience` seconds after the trip was ready for it, ends the trip on the pad it left |
| e28 | 8.4 | 11.0 | The engines and the one-shots | The loop `'thrust'`, fed through `ctx.audio.loop` on every frame the engines burn (`engines`); the one-shots `'countdown'`, `'ignite'`, `'cutoff'`, `'hatch'`, `'latch'`, `'land'` through `ctx.audio.play` |
| e29 | 8.4 and 3.0 | 8.9 | How the trip ends | The last leg (`finish(to, 'done')`); a cut behind a short curtain (`cut`: a scripted skip, a load that failed or ran out, an exception the flight caught), which is a `'cine:fade'`; or at once (`leave`: the reset key, heard as `'rover:respawn'` with the cause `reset`, or a placement by somebody else, heard as `'rover:teleport'` or a `'world:change'` that is not carried). A respawn of any other cause ends nothing: the rover is put back on a deck (`restore`) and the trip goes on |
| e30 | 8.9 | D18 and D6 | A world landed on; a landing flown from the helm | At touchdown `memory.sailed.add(to)` and, where it is the best yet, `memory.landings[to]`; `host.save()` is `writeMemory(memory)`. A trip cut short keeps nothing |
| e31 | 8.9 | 5.0 and 12.0 | The trip is over; where the ship now stands | `'flight:phase'` with `touchdown`, exactly once, also for a trip cut short (`to` is then the world the rover is on); `'rocket:pad'` from `host.arrived`; `'flight:trip'` with `active: false` and `arrived` |
| e32 | 8.9 | 3.0 and 4.0 | Everything back to rest | `conclude`, each step in a `try` of its own: the helm and the hold let go, the dock and the burn put away, `space.close()`, `host.settle(world)`, the rover of a trip cut short stood at the helm (`aboard.putAt`, the one teleport), `ctx.stream.setFocus(null)` and `setShare(1)`, `ctx.worlds.show(world)` |

Whatever ends a trip, it ends through `conclude`, which puts every one of these flows into
its final state. Two nets hold what the legs do not. `net`, the first thing in the flight's
fixed step, puts a rover found outside the ship it rides back on a deck. And nothing in the
flight throws out of `update` or `fixedUpdate`: a part that does is logged once and left out
of that step, and a trip that does is ended on the pad.

#### The rover's own flight

From the launch plate beside a pad, up off its world, across open space and down onto another. It does not wait for the lander.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P9("9.0 Passport")
    P10("10.0 Camera and rendering")
    P12("12.0 Interface")

    P8_1("8.1 Stand the ships and offer the pads")
    P8_2("8.2 Choose a destination")
    P8_3("8.3 Begin a trip")
    P8_5("8.5 Stage open space")
    P8_8("8.8 Wait for the destination")
    P8_10("8.10 Offer the launch plate")
    P8_11("8.11 Fly the legs")
    P8_12("8.12 Put the flight away")

    D2[("D2 World data")]
    D4[("D4 Control state")]
    D19[("D19 Sunk vector")]

    D2 -->|"pad of the rover's world"| P8_10
    P3 -->|"rover on its wheels, free or not"| P8_10
    P8_10 -->|"the plate's prompt and card"| P6
    P6 -->|"the plate was used"| P8_10
    P8_10 -->|"where from, by rover"| P8_2
    E1 -->|"a world picked, or backing out"| P8_2
    P8_2 -->|"from, and to or nothing"| P8_3
    P8_3 -->|"load the destination"| P4
    P8_3 -->|"from, to, the load's promise"| P8_11
    D4 -->|"rise, sink, thrust, turn"| P8_11
    P3 -->|"body position and velocity, ground under it"| P8_11
    D2 -->|"centre, radius and gravity of each world"| P8_11
    P8_11 -->|"numbers of the float, two pushes, shelter"| P3
    P8_11 -->|"world under the rover or none, globes round it"| P8_5
    P8_5 -->|"where a ring is drawn"| D19
    P8_5 -->|"world shown or none, trip in the air"| P4
    P8_5 -->|"sky look, globes, glow"| P10
    P4 -->|"loaded or failed, places built so far"| P8_8
    P8_8 -->|"ensure every place"| P4
    P8_8 -->|"ready or not, share built"| P8_11
    P8_11 -->|"a passed world chosen, carried entry into the destination"| P4
    P8_11 -->|"stand the ship that belongs there"| P8_1
    P8_1 -->|"ship on this pad"| P5
    P8_11 -->|"trip began, readout, bracket on the destination"| P12
    P8_11 -->|"resting view from above"| P10
    P8_11 -->|"wheels down, or called off"| P8_12
    P3 -->|"placed by somebody else, reset"| P8_12
    P8_12 -->|"weight back, hold released"| P3
    P8_12 -->|"world on show, trip no longer in the air"| P4
    P8_12 -->|"trip ended, arrived or not"| P12
    P8_12 -->|"a stamp for the world it came down on"| P9
```

Files. `8.10` is `src/world/flight/solo/plate.ts`; `8.11` and `8.12` are `src/world/flight/solo.ts`,
as is every function a row names without a file; its numbers are `SOLO` in
`src/world/flight/solo/plan.ts`. The flight system calls its `fixedUpdate` and `update`, and is
what it asks through (`SoloHost` in `src/contract/ship.ts`): nothing else does.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| e33 | D2 and 3.0 | 8.10 | Where the plate lies; whether it can be used | `plate.update(usable(), elapsed)`: the plate lies `SPACE.plate.z` metres south of the pad of `ctx.worlds.current`. `usable()`: the visit has started, the rover stands on its wheels and is nobody's, no run is on, and `SoloHost.canOffer()` of the flight agrees |
| e34 | 8.10 and 6.0 | 6.0 and 8.10 | The plate's prompt; that it was used | The interactable `PLATE_ID`, added while the plate is lit; its `onActivate` calls `host.ask()`, which is `ask('rover')` in `src/world/flight/index.ts` |
| e35 | 8.10 | 8.2 | Where from, by rover | `'flight:choose'` with `way: 'rover'`: the same question and the same chooser as a ship's (e6, e7) |
| e36 | 8.2 | 8.3 | The answer | `'flight:chosen'`; then `launch(to, { way: 'rover' })` |
| e37 | 8.3 | 4.0 and 8.11 | The load; the order | `solo.begin(here, to, loadOf(to))`: refused unless the rover stands on its wheels on the world it is leaving |
| e38 | D4 | 8.11 | What the visitor holds | `ctx.input.state`, read and never written: `hop` is Rise, `boost` is Sink, `throttle` and `steer` fly it |
| e39 | 3.0 and D2 | 8.11 | Where the rover is; the worlds | The body's place and speed as the rover hands them to a push; `ctx.terrain.heightAt` and `surfaceAt`, and `ctx.stream.solid`, for what is under it; each world's `center`, `radius` and `gravity`; `swapHeight`, `FIELD` and `SPACE` in `src/contract/space.ts` |
| e40 | 8.11 | 3.0 | How the rover flies | On every fixed step (the flight's runs before the rover's): `rover.setWeightless(spec)` with numbers that go by where it is, `rover.setSheltered(true)`, and two pushes added once with `rover.addPush`: one with no lever (the world's pull, the floors and walls, the funnel that keeps it over a world) and one on a lever (the destination's pull, the lead over a void) |
| e41 | 8.11 | 8.5 | Which world is under the rover | `space.open()` at the height where the lift-off becomes a trip (`commit`); then every frame `space.above(world or null, way)`, and `space.field(keep, over, k)` for the globes round a flying rover |
| e42 | 8.5 | D19, 4.0, 10.0 | The same hand-over as a ship's | `above` in `src/world/space/handover.ts` moves nothing but a ring, which is drawn away westward under a climbing rover (`ringAway` in `src/contract/ring.ts`), and `SUNK` with it; the world on show, `ctx.worlds.travelling`, the look, the globes and the glow are as in e16 and e17 |
| e43 | 4.0 and 8.8 | 8.8 and 8.11 | How far the destination is | `SoloHost.reach(world)`, which is `reach.of(world)` of e25 to e27. The floor over the destination opens once it is `ready`; after `SOLO.patience` seconds of waiting there, or when the load fails, the destination becomes the world it left (`turnBack`) |
| e44 | 8.11 | 4.0 | A world passed becomes the destination; the rover is on its destination | `retarget(id)` calls `ctx.worlds.load(id)`. `arrive()` calls `ctx.worlds.enter(to, { carried: true })` under the destination's swap height: no cut, and the float is kept |
| e45 | 8.11 | 8.1 and 5.0 | The ship that belongs there | `SoloHost.settle(to)`: `settle` and `sayPad`, so `'rocket:pad'` |
| e46 | 8.11 | 12.0 | That a trip began; the readout; the bracket on the destination's globe | `'flight:trip'` with `way: 'rover'`, sent from `commit` (no `'flight:phase'`: those are a ship's); `'ui:readout'` on every frame; `'ui:mark'` on every frame in open space. `commit` also ends a run in progress (`ctx.activities.cancel`, not drawn) |
| e47 | 8.11 | 10.0 | A hint to the view | `ctx.cameraRig.setRest(rest)`: above and behind, looking down past the rover. A drag wins |
| e48 | 8.11 and 3.0 | 8.12 | How the flight ends | Its own touch-down (`touch`, then `finish`) or call-off on the plate; `'rover:teleport'`, `'rover:respawn'`, a `'world:change'` that is not carried, a quick trip that arrived (`'ui:transit'`); `abort`, called by the flight |
| e49 | 8.12 | 3.0 | Weight back | `rover.setWeightless(null)`; `rover.setHeld(false)` after the short hold of a touch-down. `abort` stands a rover that is left with nothing under it on its world (`rover.respawn()`) |
| e50 | 8.12 | 4.0 and 12.0 | The flight is put away | `putAway`: `space.close()`, `ctx.worlds.show(ctx.worlds.current.id)`, the readout cleared, `'flight:trip'` with `active: false` and `arrived` |
| e51 | 8.12 | 9.0 | The stamp | `passport.grant(world)`, when the rover came down on its destination and not where it lifted off: the stamp lands wherever on that world it set down (see 4.7) |

#### The quick trip

From a place picked on the map to the rover standing there.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P7("7.0 Activities and records")
    P11("11.0 Audio")
    P12("12.0 Interface")
    P16("16.0 Grand Tour")
    P8_1("8.1 Stand the ships and offer the pads")
    P8_12("8.12 Put the flight away")

    P8_13("8.13 Accept or refuse the trip")
    P8_14("8.14 Move at once")
    P8_15("8.15 Trip behind the curtain")

    D2[("D2 World data")]
    D5[("D5 Game state flags")]

    E1 -->|"a place picked on the map or in the menu"| P12
    P12 -->|"zone id"| P8_13
    P5 -->|"a trip asked for by a place"| P8_13
    D2 -->|"the zone's world and spawn"| P8_13
    D5 -->|"started, cinematic, transit, photo"| P8_13
    P4 -->|"world unlocked or not, site built or not"| P8_13
    P8_1 -->|"a ship's trip is under way"| P8_13
    P16 -->|"the tour's clock runs"| P8_13
    P8_13 -->|"an open question is answered no"| P8_1
    P8_13 -->|"same world, place built"| P8_14
    P8_13 -->|"another world, or place not built"| P8_15
    P8_14 -->|"a run in progress ends"| P7
    P8_14 -->|"teleport to the spawn"| P3
    P8_15 -->|"transit, inputLocked, paused"| D5
    P8_15 -->|"trip began, trip ended"| P11
    P8_15 -->|"trip began"| P8_1
    P8_15 -->|"curtain, the approach card, the arrival banner or a notice"| P12
    P8_15 -->|"load the world, ensure the place, warm its cells"| P4
    P4 -->|"loaded or failed, progress"| P8_15
    P8_15 -->|"a run in progress ends"| P7
    P8_15 -->|"teleport to the spawn"| P3
    P3 -->|"enter the world"| P4
    P3 -->|"the rover was placed"| P8_12
    P4 -->|"world changed"| P8_1
    P8_1 -->|"ship on this pad"| P5
```

Files. `8.13` and `8.14` are `travel`, and `8.15` is `transit`, both in `src/ui/index.ts`, as
is every function a row names without a file.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| e52 | Visitor and 12.0 | 8.13 | The place | `onTravel: travel` of the map dialog and the pause menu (`src/ui/map-dialog.ts`, `src/ui/pause.ts`); `travel(id)` |
| e53 | 5.0 | 8.13 | A request for a trip from outside the interface | `'ui:travel'` with a zone id: the interface listens and calls the same `travel(id)`. Two modules send it: a project bay on the Moon that offers the trip to the workshop on Ceres (`src/world/zones/projects.ts`), and the wormhole where its passage cannot be shown (`src/world/wormhole.ts`) |
| e54 | D2, D5, 4.0, 8.1, 16.0 | 8.13 | What decides | `zoneById(id)`. Refused before the start, during a cinematic, during a ship's trip (`ctx.flight.phase`), during another transit, in photo mode, and to a world that is not `ctx.worlds.unlocked`. Refused with a notice while a Grand Tour's clock runs (`tour.running`): a tour is flown and driven. A rover that flies itself may leave by the map: the placement ends its flight (e60) |
| e55 | 8.13 | 8.1 | No | `answerChoice(null)`: a flight waiting for a destination gets `'flight:chosen'` with `null` before the rover moves |
| e56 | 8.13 | 8.14 or 8.15 | Which way | Immediate when the zone is on the rover's world and its site is built (`'ready'` or `'failed'`) or it has none; otherwise `transit(zone, from)` |
| e57 | 8.14 and 8.15 | 7.0 | A run in progress ends | `'rover:travel'`, emitted just before the rover moves. It has other listeners too: the breakables put every broken prop back (`restoreAll` in `src/core/breakables.ts`), the ghost of a run is hidden, a running Grand Tour ends, and many places withdraw an offer to try again |
| e58 | 8.14 and 8.15 | 3.0 | The spawn of the zone | `rover.teleport(zone.spawn.x, zone.spawn.z, zone.spawn.heading)` |
| e59 | 8.15 | D5 | The trip owns the screen | `ctx.state.transit = true`; `syncBlocking` locks the input and pauses the game until the rover has been moved |
| e60 | 3.0 | 8.12 | The rover was placed | `'rover:teleport'`: a rover's own flight that was under way is put away where the rover now stands (`putAway` in `src/world/flight/solo.ts`) |
| e61 | 8.15 | 11.0 and 8.1 | The trip began or ended | `'ui:transit'` with `from`, `to`, `active`, `arrived`. The audio hushes the bed and shuts the score (`src/audio/audio.ts`). The flight drops an open question and has the Mars ship's outside built, since it is wanted where the rover lands (`src/world/flight/index.ts`). Others hold something back meanwhile: the rover's own flight, the Grand Tour, and a few places |
| e62 | 4.0 | 8.1 | The rover is on another world | `'world:change'` without `carried`, heard in `src/world/flight/index.ts`: with the lander complete, the ship that belongs there is stood on that world's pad (`settle(to)`), and a rover found parked where it comes to stand is moved to its approach mark (`clearPad`) |
| e63 | 8.1 | 5.0 | Where the ship now stands | `'rocket:pad'`, heard by the places that light a pad (B21b), not by the interface: the map dialog reads `ctx.flight.at` and `ctx.flight.built` when it is refreshed (`refreshDialog`) |
| e64 | 8.15 | 12.0 | Curtain and words | `cine.fade(1, CURTAIN_DOWN)`, `beginApproach`, `noteArrival`, `cine.fade(0, CURTAIN_UP)`; the approach card shows only if the wait passes `LOAD_SHOWN_MS` |
| e65 | 8.15 | 4.0 | What to have ready | `loadWorld(to)` (which is `ctx.worlds.load`); then, together, `ensure()` on the place's site (`siteOf(zone.id)`) and `ctx.stream.warm` at the zone's spawn. One deadline, `TRANSIT_TIMEOUT_MS` from the start of the trip, covers them all (`within`) |
| e66 | 4.0 | 8.15 | The outcome | The load's promise; `'world:load'` for the progress on the curtain. On `false` or a timeout the rover stays where it was and a notice says so |
| e67 | 3.0 | 4.0 | Enter | `ctx.worlds.enter` inside the rover's `teleport` (`src/vehicle/rover.ts`) |

After the rover has been moved the game runs again under the curtain for a couple of frames
with the input still locked, so that the camera, the sky and the sound have found the new
place before the curtain lifts.

#### The wormhole

One mouth hangs off the edge of Saturn's rings and one off the rim of the black hole's disc. Each pulls a rover that comes near; past its amber line there is no stopping, and a rover that reaches the mouth is taken through a passage, played, while the far world is built.

```mermaid
flowchart TD
    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P7("7.0 Activities and records")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")
    P8_1("8.1 Stand the ships and offer the pads")
    P8_13("8.13 Accept or refuse the trip")

    P8_16("8.16 Open a mouth and pull")
    P8_17("8.17 Take the rover and play the passage")
    P8_18("8.18 Hand over, or turn back")

    D2[("D2 World data")]
    D4[("D4 Control state")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]

    D2 -->|"the two ends: where each mouth hangs, its pull, where a rover comes out"| P8_16
    P4 -->|"far world stood on or not, its code to be had or not"| P8_16
    P3 -->|"rover position, put away or weightless, placed how long ago"| P8_16
    D5 -->|"transit, cinematic"| P8_16
    P8_1 -->|"a ship or a flight has the rover"| P8_16
    P8_16 -->|"a push towards the mouth, tyres eased past the amber line"| P3
    P8_16 -->|"the rover is within reach of the mouth's middle"| P8_17
    D6 -->|"told or not"| P8_16
    P8_16 -->|"told"| D6
    P8_17 -->|"a run in progress ends"| P7
    P8_17 -->|"load the far world"| P4
    P4 -->|"progress, loaded or failed"| P8_17
    P8_17 -->|"into the throat, weightless, held near its middle"| P3
    D4 -->|"thrust and sink, which hurry the passage"| P8_17
    P8_17 -->|"white curtain, readout"| P12
    P8_17 -->|"a resting view, a shake"| P10
    P8_17 -->|"notes of the two worlds' chords"| P11
    P8_17 -->|"the exit is due, the far world cannot be had, or nothing can be shown"| P8_18
    P8_18 -->|"warm the ground at the far mouth"| P4
    P8_18 -->|"set down at the far mouth, or back at this one, float given back"| P3
    P3 -->|"enter the far world"| P4
    P3 -->|"placed by somebody else, put away"| P8_18
    P8_18 -->|"curtain lifted, readout cleared, one notice"| P12
    P8_18 -->|"a quick trip to the far world's port"| P8_13
    P4 -->|"world changed"| P8_1
```

Files. All three parts are one system, `createWormholeEnd` in `src/world/wormhole.ts`, as is every
function a row names without a file. Each world's pack installs it (as `saturn:wormhole` and
`blackhole:wormhole`) with its own row of `WORMHOLE.ends` (`src/contract/wormhole.ts`). Its
numbers are `PULL`, `PASS`, `HOLD` and `FOUND` in `src/world/wormhole/plan.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| e68 | D2 | 8.16 | The two ends | `WORMHOLE.ends[id]`: where the mouth hangs, its `pull`, its `capture`, its `amber` line, where a rover comes `out`, whether it is `gated`; the places worked out from it by `layoutOf` (`src/world/wormhole/plan.ts`) |
| e69 | 4.0, 3.0, D5, 8.1 | 8.16 | Whether the mouth is open, and whether it may take the rover | Open: not `gated`, or `ctx.worlds.unlocked(end.to)` (the black hole's mouth sleeps until its far world has been visited); and the far world's code can be had (`ctx.worlds.prefetch`, asked the first time the rover is near an open mouth). Armed, asked every fixed step: open, `WORMHOLE.rest` seconds since the rover was last placed on this world (`'rover:teleport'`, `'rover:respawn'`), and nobody else has the rover (`ctx.flight.busy`, `ctx.state.transit`, `ctx.state.cinematic`, `rover.stowed`, `rover.weightless`) |
| e70 | 8.16 | 3.0 | The pull | One push tagged with this end's world, added once with `rover.addPush`: `pullAt(end, d)` towards the mouth's middle while the mouth is armed. Past the amber line `rover.setGrip(PULL.tyres)` on every fixed step it holds, and `setGrip(1)` on the first step it does not (`loosen`) |
| e71 | 8.16 | 8.17 | The rover is taken | Its centre within `end.capture` of the mouth's middle: `begin()`, in that fixed step |
| e72 | 8.17 | 7.0 and 4.0 | A run ends; the far world is asked for | `ctx.activities.cancel(...)` with a reason of its own; `ctx.worlds.load(end.to, { onProgress })`, the one call for the passage |
| e73 | 8.17 | 12.0 | The curtain; the readout | `curtain.draw` and `curtain.lift` (`src/world/wormhole/curtain.ts`), which send `'cine:fade'`: white as the rover goes into the glass and again over the last moment (dark, and cut, with reduced motion). `'ui:readout'` on every frame of the passage: how fast it runs, how far the far side is built |
| e74 | 8.17 | 3.0 | Into the throat | `enterThroat`, behind the curtain: `rover.teleport` to the hang point of `end.throat`, which is on this end's own world and far off its decks, then `rover.setWeightless(FLOAT)`. A second push holds the rover near that point (`HOLD`) |
| e75 | D4 | 8.17 | Hurry | `ctx.input.state.throttle` and `boost`, read and never written: thrust ahead or Sink held speeds the passage's clock, up to `PASS.pace` |
| e76 | 8.17 | 10.0 and 11.0 | The view and the sound | `ctx.cameraRig.setRest(REST)` and `shake`; `audio.tone` with notes taken from the bed chords of the two worlds (`WorldDef.sound`) |
| e77 | 8.17 and 4.0 | 8.18 | How the passage ends | The load's promise. `true`, and the cruise has run (`PASS.entry`, `PASS.cruise`): the exit is due. `false`, or `PASS.patience` seconds with no answer: it turns back (`beginTurn`). And where the passage's shader program did not link (`wormholeLinked` in `src/world/wormhole/shader.ts`) nothing can be shown (`darken`) |
| e78 | 8.18 | 4.0 | The ground at the far mouth | `ctx.stream.warm` at the far `out` point, asked only when the exit is due, and once more if it has gone stale by the hand-over |
| e79 | 8.18 | 3.0 and 4.0 | The hand-over | `handOver`, behind a white flash: `rover.teleport` to the far `out` point, which calls `ctx.worlds.enter`; `rover.refillBoost()`. A placement, not a carry: `'world:change'` comes without `carried`, so the sky, the sound, the map, the camera and a complete ship follow by themselves (e62) |
| e80 | 8.18 | 3.0 | Turned back | `turnBack`: `rover.teleport` to this end's own `out`. It is also the net: a rover found further than `end.throat.reach` from the hang point is stood there |
| e81 | 8.18 | 8.13 | Nothing can be shown | `'ui:travel'` with the far world's port: the quick trip takes the rover (e53). If none comes, the rover is turned back |
| e82 | 3.0, 4.0, 8.1 | 8.18 | Ended from outside | `'rover:teleport'` or `'rover:respawn'` that the passage did not make; a `'world:change'` away from this end's world; a rover stowed or taken by a flight (`rover.stowed`, `ctx.flight.busy`) |
| e83 | 8.18 | 12.0, 10.0, 3.0 | The passage put away | `settle`, by every way out: the throat hidden, `setRest(null)`, the readout cleared, its own curtain lifted, and the float given back (`rover.setWeightless(null)`) only where nobody else placed the rover. One `'ui:notice'` after a passage, and one where the far world never came |
| e84 | D6 and 8.16 | 8.16 and D6 | Told | `FOUND.key`, read by `wasTold` and written by `keepTold`: the one line pointing to the wormhole need not be said again. It is said `FOUND.after` seconds after the rover enters the port of a world whose end has such a line (`'zone:enter'`), and it counts as said once a rover has been taken at either end |

It grants no stamp and sends no `'rover:travel'`: the stamp lands by the passport's own rule,
at the landing place. A quick trip behind its curtain holds a passage that is under way, and
the passage's clock stops with the game's (`'pause'`). With the parameter `wormhole=0`
nothing of either mouth is built.

### 4.6 (f) An activity run, from start to record

Refines `7.0`. One run at a time; a place starts it, watches the rover and ends it; the service keeps the clock and the records.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P8("8.0 Travel")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")

    P7_1("7.1 Register definitions")
    P7_2("7.2 Start and count down")
    P7_3("7.3 Keep the clock")
    P7_4("7.4 Finish and record")
    P7_5("7.5 Cancel")
    P7_6("7.6 Show the run")
    P7_7("7.7 Show the records")

    D2[("D2 World data")]
    D6[("D6 Browser storage")]
    D10[("D10 Runs and records")]

    D2 -->|"id, zone, title, kind, unit, medals of every activity"| P7_1
    D6 -->|"stored best, last, plays"| P7_1
    P7_1 -->|"definitions, record table"| D10
    P6 -->|"a start pad was used"| P5
    P5 -->|"activity id, countdown length"| P7_2
    P7_2 -->|"run in its countdown"| D10
    P7_2 -->|"seconds left, then started"| P7_6
    P7_2 -->|"seconds left, then started"| P11
    P7_2 -->|"the site that started the run"| P4
    P3 -->|"rover position and speed"| P5
    P5 -->|"status line, score, time penalty, split"| P7_3
    P7_3 -->|"time, score, status"| D10
    P7_3 -->|"split and its delta"| P7_6
    D10 -->|"the run, every frame"| P7_6
    P5 -->|"finish, with a value or without"| P7_4
    D10 -->|"best before this run"| P7_4
    P7_4 -->|"best, last, plays"| D10
    P7_4 -->|"the record table"| D6
    P7_4 -->|"value, previous, improved, medal"| P7_6
    P7_4 -->|"value, previous, improved, medal"| P11
    P7_4 -->|"the result"| P5
    P5 -->|"cancel and why"| P7_5
    P6 -->|"zone left"| P7_5
    P8 -->|"fast travel, another world, going aboard a ship, lifting off"| P7_5
    P3 -->|"carried round its world"| P7_5
    P10 -->|"metres past the world's edge"| P7_5
    P7_5 -->|"run cleared"| D10
    P7_5 -->|"reason, restart or not"| P7_6
    P7_5 -->|"cancelled"| P11
    P7_6 -->|"numerals, clock or score, status, splits, result"| E1
    D10 -->|"definitions, best, last, plays, medal"| P7_7
    P7_7 -->|"records list"| E1
    E1 -->|"clear all records"| P7_7
    P7_7 -->|"empty table"| D6
```

Files. `7.1` to `7.5` are `createActivities` in `src/core/activities.ts`, which implements
`ActivitiesApi` (`src/types.ts`); `7.6` is `src/ui/activity.ts` and `7.7` `src/ui/records.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| f1 | D2 | 7.1 | Every activity of every world | `for (const def of ALL_ACTIVITIES) activities.register(def)` in `Game.create`; so records and medals show for worlds whose code is not loaded |
| f2 | D6 | 7.1 | The stored table | `readStore()` in `src/core/activities.ts`, key `'zemanister.records.v1'` |
| f3 | 6.0 | 5.0 | A start pad was used | `item.onActivate()` of an interactable the place registered |
| f4 | 5.0 | 7.2 | Which activity, and how long the countdown is | `ctx.activities.start(id, { countdown })`. A run in progress is replaced (cancelled with `restart: true`) |
| f5 | 7.2 | D10 | The run | `current = { def, phase: 'countdown', countdown, time: 0, score: 0, status: '' }` |
| f6 | 7.2 | 7.6 and 11.0 | The count, then the start | `'activity:countdown'` for every whole second and for 0; `'activity:start'` |
| f7 | 7.2 | 4.0 | Which site must stay awake | `activitiesOf(site, base)` in `src/core/worlds.ts` wraps `start` for systems built inside a site: `runSite` keeps that site's systems stepped wherever the rover goes |
| f8 | 3.0 | 5.0 | What the rover does | The place reads `ctx.rover` in its own `fixedUpdate` or `update` (gates, goals, distances) |
| f9 | 5.0 | 7.3 | Status, score, time, a split | `setStatus(text)`, `setScore(score)`, `addTime(seconds)`, `split(label, delta)` |
| f10 | 7.3 | D10 | The clock | `run.time += dt` in the service's `fixedUpdate`, which is first in the update order, so the clock has ticked before the places read it |
| f11 | 7.3 | 7.6 | A split | `'activity:split'` with `label`, `time`, `delta` |
| f12 | D10 | 7.6 | The run as it stands | `ctx.activities.current`, read by `activity.tick()` (`src/ui/activity.ts`) |
| f13 | 5.0 | 7.4 | The end of the run | `ctx.activities.finish(value)`; `value` defaults to the clock or the score |
| f14 | D10 and 7.4 | 7.4 and D10 | Best before; best, last and plays after | `isBetter(def, result, before.best)`; `store[def.id] = { best, last, plays }` |
| f15 | 7.4 | D6 | The table | `writeStore(store)` |
| f16 | 7.4 | 7.6, 11.0, 5.0 | The result | `'activity:finish'` with an `ActivityResult` (`id`, `value`, `previous`, `improved`, `medal`); the same object is returned to the place |
| f17 | 5.0 | 7.5 | The place gives the run up | `ctx.activities.cancel(reason)` |
| f18 | 6.0 | 7.5 | The rover left the run's zone | `'zone:leave'`, unless the definition says `roaming` |
| f19 | 8.0 | 7.5 | Fast travel; another world; going aboard a ship; lifting off | `'rover:travel'`, `'world:change'` (whoever moved the rover); `ctx.activities.cancel('Boarded the rocket')` from the flight, in the step the rover is first found aboard a ship and in `launch` (`src/world/flight/index.ts`), and from the rover's own flight when its lift-off becomes a trip (`commit` in `src/world/flight/solo.ts`). The wormhole cancels with a reason of its own |
| f20 | 10.0 and 3.0 | 7.5 | Out over the edge of a curved world | `edge.past > EDGE.ramp`, read in the service's `fixedUpdate` from the edge state (`edge` in `src/core/edge.ts`, see 4.9); `'rover:shift'` from the rover as the net under that, and only where its `by` is `'edge'`: a lift under the wheels, a ship carried with the rover in it and a lap round a ring send the same event and end nothing |
| f21 | 7.5 | 7.6 and 11.0 | The run ended without a result | `'activity:cancel'` with `id`, `reason`, `restart` |
| f22 | 7.6 | Visitor | The run panel | `createActivityHud` in `src/ui/activity.ts`: one panel for countdown, running, result and ended |
| f23 | 7.2, 7.4, 7.5 | 11.0 | What to play | The audio answers the events itself: `'countdown'`, `'go'`, `'checkpoint'`, `'finish'` or `'record'`, `'buzzer'` (`src/audio/audio.ts`) |
| f24 | D10 | 7.7 | Definitions and records | `activities.defs`, `activities.record(id)` (with the medal from `medalFor`), formatted by `formatResult` |
| f25 | 7.7 | Visitor | The records | `createRecordsDialog` in `src/ui/records.ts`; the travel tiles of the map dialog and the pause menu show a place's best result and medal from the same source (`src/ui/travel.ts`) |
| f26 | Visitor and 7.7 | D6 | Clear everything | `activities.clearRecords()`: an empty table is written and `'activity:records'` is emitted |

Two more inputs that are not runs. `ctx.activities.report(id, value)` records a result no run
produced (a collection kept as a score) and announces nothing. While a countdown runs,
`Interactions.update` focuses nothing, so no card sits under the numerals.

Two things follow a run from outside and change nothing of it. The ghosts record it and
replay the best one (4.11), and the score takes its countdown, its start and its end as cues
(4.8). The Grand Tour is not a run of this service: it keeps a clock of its own, because
this one ends a run on every change of world (4.13).

### 4.7 (g) The passport, its stamps and the finale

Refines `9.0`. The stamps are places visited, not results: clearing the records leaves them.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P8("8.0 Travel")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")
    P15("15.0 Outfit")
    P16("16.0 Grand Tour")

    P9_1("9.1 Watch where the rover stands")
    P9_2("9.2 Stamp")
    P9_3("9.3 Announce")
    P9_4("9.4 Show the stamps")
    P9_5("9.5 Play the finale")

    D1[("D1 Content")]
    D2[("D2 World data")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D15[("D15 Passport memory")]

    D5 -->|"started, cinematic, transit, zone"| P9_1
    P4 -->|"current world, trip in the air"| P9_1
    D2 -->|"the port of the current world"| P9_1
    D15 -->|"stamps held"| P9_1
    P9_1 -->|"world to stamp"| P9_2
    P8 -->|"world the rover flew itself down onto"| P9_2
    D6 -->|"stored stamps and finale flag"| P9_2
    P9_2 -->|"world and time"| D15
    P9_2 -->|"stamps and finale flag"| D6
    P9_2 -->|"world stamped"| P9_3
    D2 -->|"the world's short name"| P9_3
    D15 -->|"count, missing"| P9_3
    P15 -->|"what the stamp earned the rover, in words"| P9_3
    P9_3 -->|"the line of the stamp"| P12
    P9_3 -->|"three notes"| P11
    P9_2 -->|"changed"| P9_4
    P9_2 -->|"changed"| P15
    P9_2 -->|"changed"| P16
    D15 -->|"count, total, when each was earned, missing"| P9_4
    E1 -->|"opens the passport"| P9_4
    P9_4 -->|"the page of stamps"| E1
    P9_2 -->|"changed"| P9_5
    D15 -->|"missing, finale shown"| P9_5
    D5 -->|"zone, cinematic, transit"| P9_5
    P16 -->|"a tour is armed or running"| P9_5
    P3 -->|"rover position, free or not"| P9_5
    D1 -->|"the owner's name, the Now headline"| P9_5
    P9_5 -->|"finale shown"| D15
    P9_5 -->|"the closing card as a readout, a notice"| P12
    P9_5 -->|"a resting view that looks up"| P10
    P9_5 -->|"a note per light, the score's swell"| P11
    P9_5 -->|"cinematic, in its directed form only"| D5
    P12 -->|"skip, in its directed form only"| P9_5
```

Files. `9.1` to `9.3` are in `src/core/passport.ts`, as is every function a row names
without a file; `9.4` is `src/ui/passport.ts`; `9.5` is `src/worlds/blackhole/pack/finale.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| g1 | D5, 4.0, D2, D15 | 9.1 | Whether a stamp may land now, and for which world | The `update` of `createPassport(ctx)` (`src/core/passport.ts`): never before the start, during a cinematic, behind a quick trip's curtain or while a trip is in the air (`ctx.worlds.travelling`) |
| g2 | 9.1 | 9.2 | The world | The home world at once when a visit first starts there (its line is said a little later); any other after the rover has stood in the world's port zone (`state.zone` equal to `world.port`) for `DWELL` seconds |
| g3 | 8.0 | 9.2 | A world the rover flew itself down onto | `passport.grant(world)`, called by `finish` in `src/world/flight/solo.ts`: the stamp lands wherever on that world the rover set down, not only at its landing place |
| g4 | D6 | 9.2 | What is held | `read()`, on first use (`held()`), key `'zemanister.passport.v1'`; ids this version does not know are dropped |
| g5 | 9.2 | D15 and D6 | The stamp | `stamp(world, quiet)`: `m.stamps.set(world, Date.now())`, `write(m)`, `changed()` |
| g6 | 9.2, D2, D15 | 9.3 | What to say | `say(world)`: the world's `words.short` and the count; when the last of the others lands, where the finale waits |
| g7 | 15.0 | 9.3 | What the stamp earned the rover | The rider given to `setStampRider`: it is asked as the line is put together, after every `onChange` listener has heard of the stamp, and what it answers follows the count as a sentence of its own. One arrival is one notice (see 4.12) |
| g8 | 9.3 | 12.0 | The line | `'ui:notice'` through `announce(text)`, only where a visit is under way |
| g9 | 9.3 | 11.0 | The chime | `audio.tone(degree, opts)` for each note of `CHIME` |
| g10 | 9.2 | 9.4, 9.5, 15.0, 16.0 and others | Something changed | `passport.onChange(listener)`. Listeners: the interface (`src/ui/index.ts`), the finale, the outfit (`src/core/outfit.ts`), the Grand Tour (`src/core/tour.ts`), the companion (`src/world/companion.ts`), the black hole's tesseract (`src/worlds/blackhole/pack/tesseract.ts`), the boards aboard the Mars ship (`src/world/liner/boards.ts`) |
| g11 | D15 | 9.4 | What to show | `passport.count`, `passport.total`, `passport.earned(world)`, `passport.missing`, `passport.finalePlayed`, read by `createPassportDialog` (`src/ui/passport.ts`); `passport.count` also by the page view (`src/ui/page.ts`). The same dialog holds the Rover panel (4.12), the Grand Tour panel (4.13) and the Planted panel (4.15) |
| g12 | Visitor | 9.4 | Opens the passport | The HUD's button and the pause menu call `openDialog('passport')` (`src/ui/index.ts`) |
| g13 | D15, D5, 16.0, 3.0 | 9.5 | Whether the finale may start | `passport.missing` (stamps still to earn, the black hole's own not counted), `passport.finalePlayed`, and `free()` in `src/worlds/blackhole/pack/finale.ts`: the rover stands at the black hole's port on its wheels, nothing else has the camera or the rover (a ship, a run, a trip in the air), and no Grand Tour is armed or running (`tour.on`). It starts by itself once; after that only its pad plays it |
| g14 | D1 | 9.5 | The closing card | `content.owner.name` and `content.now.headline`, labelled with `content.site.worldName` and the title of the black hole's chapter; nothing else about the owner is written there |
| g15 | 9.5 | D15 and D6 | It has begun | `passport.markFinale()`, from the finale's first frame: it does not start by itself again |
| g16 | 9.5 | 12.0, 10.0, 11.0 | The finale, played | A light per world rises round the rover and goes with it. The closing card is read line by line on the HUD's readout (`'ui:readout'`); the view is given a rest only (`ctx.cameraRig.setRest`, which a drag overrides); each light sounds one `tone`, and the score rises with them (`ctx.audio.swell`). Nothing is taken from the visitor, and driving on lets the lights go. One `'ui:notice'` follows the first showing |
| g17 | 9.5 and 12.0 | D5, 12.0, 10.0 | The finale, directed | Only with the parameter `finale=directed`: a short cinematic of its own. `ctx.state.cinematic`, `'cine:begin'`, `'cine:caption'`, `'cine:end'`; the rig's `setScripted(shot, opts)`; the rover held (`setHeld(true)`); `'cine:skip'` ends it |

The passport needs no game to be read: the `passport` object reads the store by itself, which
is why the page view can show the count where the 3D world could not start. The debug API
`__zemanister.passport` (`passportDebug`) can grant and reset stamps; nothing in the game calls it.

### 4.8 (h) Audio: what drives loops, ambience, effects and the score

Refines `11.0`. Every sound is synthesised; nothing exists until the start gesture. Two diagrams: the players and what drives them, then the score.

#### The players and what drives them

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_audio["E2 Audio output"]

    P2("2.0 Read input")
    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P7("7.0 Activities and records")
    P8("8.0 Travel")
    P10("10.0 Camera and rendering")
    P12("12.0 Interface")

    P11_1("11.1 Unlock and build the graph")
    P11_2("11.2 Follow the world: bed and space")
    P11_3("11.3 Control tick: engine, water, loops, weather")
    P11_4("11.4 One-shots from events")
    P11_5("11.5 Calls from places: play, loop, tone")
    P11_6("11.6 Mute, pause and hidden tab")
    P11_7("11.7 Mix: buses, reverb, limiter")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D4[("D4 Control state")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D16[("D16 Audio graph")]

    E1 -->|"the start gesture"| P11_1
    P11_1 -->|"context, buses, engine, bed, players"| D16
    D2 -->|"bed, hush, reverb, echo, wheel tint, arrival figure, chimes"| P11_2
    P4 -->|"current world, trip in the air, world changed, world loading"| P11_2
    P8 -->|"a quick trip's curtain, a trip's phase and destination"| P11_2
    P11_2 -->|"bed cross-fade, space, ground tint"| D16
    P3 -->|"speed, ground speed, grounded, position, put away"| P11_3
    D4 -->|"throttle"| P11_3
    D3 -->|"surface kind, water bodies and level near the rover"| P11_3
    P10 -->|"camera axes for the pan, weight of the bend"| P11_3
    P11_5 -->|"level, tone and pan of each loop as last fed"| P11_3
    P11_3 -->|"engine, water, loop and weather settings"| D16
    P3 -->|"impact, break, hop, land, boost, respawn, signal, swim, splash"| P11_4
    P6 -->|"focus, activation, zone entered"| P11_4
    P7 -->|"countdown, split, finish, cancel"| P11_4
    P4 -->|"world changed"| P11_4
    P11_4 -->|"voices"| D16
    P5 -->|"a named effect, a loop level, a note"| P11_5
    P8 -->|"thrust level, ship effects"| P11_5
    P11_5 -->|"voices and notes"| D16
    P2 -->|"mute, ping"| P11_6
    D5 -->|"paused"| P11_6
    E1 -->|"tab hidden or shown, a later gesture"| P11_6
    D6 -->|"stored mute"| P11_6
    P11_6 -->|"muted"| D6
    P11_6 -->|"master fade, suspend, resume"| D16
    P11_6 -->|"muted or not"| P12
    D16 -->|"voices, levels, settings"| P11_7
    P11_7 -->|"the mix"| E2_audio
```

Files. Every function and listener a row names without a file is in `src/audio/audio.ts`.
The players it steers are one file each beside it: `src/audio/engine.ts`,
`src/audio/ambience.ts` (with the bed's air in `src/audio/weather.ts`), `src/audio/sfx.ts`,
`src/audio/notes.ts`, `src/audio/water.ts`, `src/audio/loops.ts`, `src/audio/score.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| h1 | Visitor | 11.1 | The start gesture | `'start'` calls `api.unlock()` (`src/audio/audio.ts`); a muted visit builds nothing until the first unmute |
| h2 | 11.1 | D16 | The graph and its players | `build` in `src/audio/audio.ts` makes the browser's `AudioContext`, then `AudioGraph`, `EngineSound`, `Ambience`, `SfxPlayer`, `NotePlayer`, `WaterSound`, `LoopPlayer`; their size follows `ctx.quality.settings.detail` as it stands then. The `Score` is made later, on the first control tick with the Music level above nothing |
| h3 | D2 | 11.2 | The sound of a world, as data | `worldSound(id)` in `src/audio/bed.ts` resolves `WorldDef.sound` (`src/contract/sound.ts`): `bed`, `hush`, `reverb`, `echo`, `roll`, `arrival`; `placeChime(zone)` for a place's chime |
| h4 | 4.0 | 11.2 | Which world; whether a trip is in the air | `ctx.worlds.current`, `ctx.worlds.travelling`, read on every control tick in `followWorld`; `'world:change'`; `'world:load'` (a world on its way in is warmed: `warm(id)`) |
| h5 | 8.0 | 11.2 | A quick trip's curtain; a destination chosen; where a trip is bound | `'ui:transit'`, `ctx.state.transit`; `'flight:chosen'`; `'flight:phase'` and `'flight:trip'`, of which the audio keeps the trip's `to` |
| h6 | 11.2 | D16 | The bed, the space, the tint of the wheels | `ambience.setBed(...)`, `graph.setSpace(...)`, `engine.setGround(...)`; the arrival figure through `sfx.arrive(...)` once the trip or the curtain is over |
| h7 | 3.0 | 11.3 | The rover | `rover.speed`, `rover.velocity`, `rover.grounded`, `rover.position`, `rover.stowed`, read in `update` at the rate `CONTROL_DT` |
| h8 | D4 | 11.3 | Throttle | `ctx.input.state.throttle` |
| h9 | D3 | 11.3 | Ground and water round the rover | `ctx.terrain.surfaceAt`, `ctx.water.levelAt`, `ctx.water.bodies` (`findShore`, `immersionAt`) |
| h10 | 10.0 | 11.3 | Where the listener looks; how far out the rover is | `ctx.camera.matrixWorld` for the pan (`locate`); `edge.weight` (`src/core/edge.ts`): sounds that stand in the world fade as the rover goes out over a curved world's edge |
| h11 | 11.5 | 11.3 | What each loop was last asked for | `loopLevel`, `loopTone`, `loopPan`, `loopGain`; a loop not fed for `LOOP_STARVE` seconds falls silent by itself |
| h12 | 11.3 | D16 | The steering | `engine.update(...)`, `water.update(...)`, `loops.set(...)`, `ambience.steer(...)` (the weather loops `wind`, `storm`, `drone` push the bed's own layers), `ambience.update(...)` |
| h13 | 3.0 | 11.4 | What happened to the rover and to things | `'physics:impact'`, `'prop:break'`, `'rover:hop'`, `'rover:land'`, `'rover:boost'`, `'rover:respawn'`, `'rover:signal'`, `'rover:swim'`, `'water:splash'` |
| h14 | 6.0 | 11.4 | Focus, activation, a place entered | `'interact:focus'`, `'interact:activate'`, `'zone:enter'` |
| h15 | 7.0 | 11.4 | The run | `'activity:countdown'`, `'activity:split'`, `'activity:finish'`, `'activity:cancel'` |
| h16 | 4.0 | 11.4 | A new world | `'world:change'` sets the arrival figure to play and silences what was left over |
| h17 | 11.4 | D16 | Voices | `sfx.play(...)`, `sfx.chime(...)`, `sfx.shatter(...)`, `sfx.splash(...)`, `sfx.setStatic(...)`; the collisions of one frame are gathered and the strongest played (`flushImpacts`) |
| h18 | 5.0 and 8.0 | 11.5 | A named effect; a loop; a note; a swell of the score | `ctx.audio.play(name, { volume, rate, at })`, `ctx.audio.loop(name, level, { tone, at })`, `ctx.audio.tone(degree, opts)`, `ctx.audio.swell(level)` (`AudioApi` in `src/types.ts`) |
| h19 | 11.5 | D16 | Voices and notes | `sfx.play`, `notes.play`; a sound given a place is panned from the camera and faded by its distance from the rover (`locate`, `HEARING`) |
| h20 | 2.0 | 11.6 | Mute; ping | `'action:mute'` toggles `setMuted`; `'action:ping'` plays `'ping'` |
| h21 | D5 and Visitor | 11.6 | Paused; tab hidden; a gesture | `'pause'` fades the world bus and drops scheduled notes; `visibilitychange`; any later gesture may resume a suspended context |
| h22 | D6 and 11.6 | 11.6 and D6 | The stored preference | `readStoredMute()`, `storeMute(muted)`, key `'zemanister.muted'`; the parameter `mute` silences one visit without touching it |
| h23 | 11.6 | D16 | Output on or off | `apply()`: fade, then suspend the context so that a muted or hidden tab costs nothing |
| h24 | 11.6 | 12.0 | Muted or not | `'audio:mute'` |
| h25 | D16 and 11.7 | Audio output | The mix | The fixed signal path of `AudioGraph` (`src/audio/graph.ts`): the buses `engine`, `ambience`, `sfx`, `music`, `score`, `water`, `loops` with reverb and delay into a world bus (ducked while paused), then a limiter and the master gain. Interface sounds bypass the pause duck. It runs on the browser's audio thread; the game only sets parameters |

Nothing in the audio is per world in code: the one bed plays whatever world the rover is on
from that world's data, so a world's sound exists before its code is fetched. A pack never
registers synth code of its own; it calls `play`, `loop` and `tone`. The score is the same:
one object, any world's data.

#### The score

The bed is a world's stillness and never answers the visitor. The score does: generated music under the bed, played from the world's data, opened and closed by what the visitor is doing. The visitor's word for it is Music. Nothing is ever signalled by the score alone: every cue it follows is on screen already.

```mermaid
flowchart TD
    E2_audio["E2 Audio output"]

    P3("3.0 Drive the rover and step physics")
    P6("6.0 Interactions and cards")
    P7("7.0 Activities and records")
    P8("8.0 Travel")
    P12("12.0 Interface")
    P11_2("11.2 Follow the world: bed and space")
    P11_3("11.3 Control tick: engine, water, loops, weather")
    P11_5("11.5 Calls from places: play, loop, tone")
    P11_7("11.7 Mix: buses, reverb, limiter")

    P11_8("11.8 Gather what the visitor is doing")
    P11_9("11.9 Work out the energy, the gates and the stems")
    P11_10("11.10 Compose a bar")
    P11_11("11.11 Place the notes on the audio clock")
    P11_12("11.12 Keep the Music level")

    D2[("D2 World data")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D16[("D16 Audio graph")]
    D26[("D26 Mood")]

    P3 -->|"ground speed, boost, push, weightless, wheels down"| P11_8
    P7 -->|"a run and its phase"| P11_8
    P6 -->|"a card in focus"| P11_8
    P8 -->|"way, phase and leg of a trip"| P11_8
    P11_5 -->|"loops as last fed, notes asked, a swell"| P11_8
    D5 -->|"zone, cinematic, a quick trip's curtain"| P11_8
    P11_8 -->|"the inputs"| D26
    D26 -->|"the inputs"| P11_9
    D2 -->|"the world's score: tempo, ranges, voices, what it follows"| P11_9
    P11_12 -->|"the level as a gain"| P11_9
    P11_9 -->|"energy, gates, stems, room"| D26
    D26 -->|"how far each stem is open"| P11_10
    D2 -->|"scale, stations, the landing figure"| P11_10
    P11_10 -->|"the bar: bass, figure, melody"| P11_11
    D26 -->|"the level of each stem"| P11_11
    P11_11 -->|"pipes and sequenced voices, notes placed ahead"| D16
    D26 -->|"room for the score"| P11_3
    D26 -->|"room for the score, bells to rest"| P11_2
    P11_2 -->|"which world to play, the bed's chord settled, an arrival"| P11_11
    P7 -->|"GO of a run"| P11_11
    P8 -->|"lift-off of a ship"| P11_11
    P12 -->|"a Music level chosen"| P11_12
    D6 -->|"stored level"| P11_12
    P11_12 -->|"level"| D6
    P11_12 -->|"the level as it stands"| P12
    D16 -->|"voices"| P11_7
    P11_7 -->|"the mix"| E2_audio
```

Files. `11.8` and `11.12` are in `src/audio/audio.ts`; `11.9` is `src/audio/score/mood.ts`,
`11.10` `src/audio/score/compose.ts`, `11.11` the class `Score` in `src/audio/score.ts` with
its voices in `src/audio/score/voices.ts`. What a world's score may hold is
`src/contract/score.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| h26 | 3.0 | 11.8 | What the rover does | `ctx.rover`, read on every control tick: its ground speed, `velocity`, `push`, `weightless`, `grounded`, `swimming`; whether it boosts (`'rover:boost'`) |
| h27 | 7.0, 6.0, D5 | 11.8 | A run and its phase; a card being read; the zone; a cinematic; a quick trip's curtain | `ctx.activities.current`; `ctx.interactions.focused` (an offer that rides with the rover, `yields`, is not a card being read); `ctx.state.zone` and `cinematic`; `'ui:transit'` |
| h28 | 8.0 | 11.8 | The way, the phase and the leg of a trip | `ctx.flight.way` and `ctx.flight.phase`; for a rover that flies itself `ctx.worlds.travelling` and `ctx.worlds.shown` say the leg; the trip's `to` comes with `'flight:phase'` and `'flight:trip'` |
| h29 | 11.5 | 11.8 | What places and the flight feed | The loops as last fed through `ctx.audio.loop`: the loudest weather loop, the `'thrust'` loop, the tuning tones `'dial'` and `'carrier'`; how many notes were asked for through `tone` in a short while; a set-piece's `ctx.audio.swell(level)` |
| h30 | 11.8 | D26 | The inputs | One `MoodInputs` object (`createInputs` in `src/audio/score/mood.ts`), filled in place in the audio's `update` and handed over with `score.steer(inputs)` |
| h31 | D26, D2, 11.12 | 11.9 | The inputs; the world's score; the level | `stepMood(mood, inputs, score, dt, gain)`. The world's score is `worldScore(id, detail)` (`src/audio/score/resolve.ts`), resolved from `WorldSoundDef.score`: ranges, densities and timbres, never a sequence of notes |
| h32 | 11.9 | D26 | The energy; the gates; the stems; the room | `Mood`. The energy is one number that rises with a steady drive, a run, a push on the rover, the weather and a trip. Gates shut the rhythm again, each over a time of its own: a card being read, a countdown, a place that is itself an instrument, a floating rover, a cinematic, open space, a curtain. Four stems (`hold`, `pulse`, `arp`, `lead`) open one after another as the energy rises |
| h33 | D26 and D2 | 11.10 | How far each stem is open; the world's scale and stations | `planBar(state, score, pulse, arp, lead, leadOpen)`: every bar is drawn by rule. A melody may walk along the world's own landing figure (`arrivalFigure` in `src/contract/sound.ts`) |
| h34 | 11.10 and D26 | 11.11 | The bar; the level of each stem | `Score.update(now, dt, quietAt)`: the steps that fall within `LOOKAHEAD` of the audio clock are placed; a step that is late is passed over, never bunched up |
| h35 | 11.11 | D16 | Pipes and sequenced voices | `HoldVoices` and `MonoVoice`, built when first needed and released when unused, on the graph's `score` bus. `AudioGraph.setScoreLevel` sets the level again every few ticks together with a fade to nothing, so a score that stops being fed falls silent by itself |
| h36 | D26 | 11.2 and 11.3 | Room for the score | `score.room`: instead of the mix growing louder, the pad keeps a share of itself (`ambience.makeRoom(score.room.pad, now)`) and so does the engine bus. `score.restBells` rests the bed's bells while the second melody has the turn; `score.taken` and `ambience.keepClear` keep the pad and the low pipes off each other's notes |
| h37 | 11.2 | 11.11 | Which world's score to play; when its low notes may move; an arrival | `followScore` in `src/audio/audio.ts`: the world on show while a trip is in the air, the trip's `to` in open space, the rover's own otherwise. `score.setWorld(...)`, then `score.settleLow(now)` once the bed's chord is that world's too. The start, an arrival and a fanfare make the score stand back (`restScore`) |
| h38 | 7.0 and 8.0 | 11.11 | A downbeat | `score.go()` on GO of a run (`'activity:countdown'` with 0) and at a ship's lift-off (`'flight:phase'` with `ascent`): the bar starts again on that beat with the rhythm in. `score.downbeat()` when the game resumes from a pause |
| h39 | 12.0, D6, 11.12 | 11.12, D6, 12.0 | The Music level | `'music:set'` from the pause menu; `setMusic` keeps it with `storeMusic` under `'zemanister.music.v1'` (`src/audio/score/store.ts`) and answers `'music:change'`. `readMusic(params)` at start: the parameter `music` sets the level for one visit and is not stored |
| h40 | D16 and 11.7 | Audio output | The mix | As h25. Muting the sound silences the score with everything else and leaves its level alone |

### 4.9 (i) The picture's shared uniform: the edge of a curved world, the lean and the ring

Refines `10.0`. One array of twenty-four floats reaches every shader that draws the world. Three systems write it, each its own floats; nothing else may.

Some worlds end in their own curve: the picture is bent so that the ground falls away past
the radius, and far out the bend follows the rover (a dome of its own), which lets the rover
be carried round to the far side unseen. The black hole's picture also leans towards the
hole. And the Wheel is a level strip of land that the picture rolls into a ring, so that its
far side stands overhead. All three are done in the vertex stage of the shaders, from the
same uniform; the world itself, its colliders, its ground lookups and its fog stay as they
stand. What the numbers mean is written in `src/contract/edge.ts`, `src/contract/lean.ts`
and `src/contract/ring.ts`.

```mermaid
flowchart TD
    E2_gpu["E2 GPU"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P7("7.0 Activities and records")
    P8("8.0 Travel")
    P11("11.0 Audio")
    P12("12.0 Interface")
    P20("20.0 Workshop")

    P10_1("10.1 Camera rig")
    P10_2("10.2 Measure the edge")
    P10_3("10.3 Measure the lean")
    P10_8("10.8 Measure the roll")
    P10_5("10.5 Draw the frame")
    P10_6("10.6 Install the bend in the shaders")
    P10_7("10.7 Sky and lights")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D11[("D11 Bend uniform")]
    D12[("D12 Edge, lean and roll state")]
    D17[("D17 Lean and flat claims")]
    D19[("D19 Sunk vector")]

    D11 -->|"the one array, by reference"| P10_6
    P10_6 -->|"uniform declaration, drop, lean and roll functions, bent projection"| D3
    D2 -->|"centre, radius and fall of the shown world"| P10_2
    P4 -->|"shown world, current world, trip in the air"| P10_2
    P3 -->|"rover position, put away or not, carried by a vector, placed"| P10_2
    P10_1 -->|"view away from the rover or not"| P10_2
    D5 -->|"cinematic"| P10_2
    P8 -->|"where a trip draws the world"| D19
    D19 -->|"offset of the world as drawn"| P10_2
    P20 -->|"lay this world's curve flat"| D17
    D17 -->|"the flat claim of the shown world"| P10_2
    P10_2 -->|"floats 0 to 7"| D11
    P10_2 -->|"active, weight, tail, past, wraps, shift, flat"| D12
    P5 -->|"world, axis, inner radius, floor, strength function"| D17
    D17 -->|"the lean claim of the shown world"| P10_3
    P4 -->|"shown world, world changed"| P10_3
    P3 -->|"rover position, placed"| P10_3
    P10_3 -->|"floats 8 to 19"| D11
    P10_3 -->|"axis, gain, strength, world"| D12
    D2 -->|"whether the shown world is a ring, its pad"| P10_8
    P3 -->|"rover position, carried one length, placed"| P10_8
    D19 -->|"floor and slide of a sunk ring"| P10_8
    P10_8 -->|"floats 20 to 23, the shadow pass's copy"| D11
    P10_8 -->|"active, centre, column, floor, slide, middle"| D12
    D11 -->|"the uniform, by reference"| P10_5
    D3 -->|"built-in materials, hand-written shaders, plants"| P10_5
    P10_5 -->|"vertices drawn lower, nearer the axis, rolled round"| E2_gpu
    D12 -->|"weight, roll"| P10_1
    D12 -->|"weight"| P10_7
    P10_7 -->|"sky lowered, sun shadows faded"| D3
    D12 -->|"weight"| P11
    D12 -->|"weight"| P12
    D12 -->|"metres past the radius"| P7
```

Files. `10.2` is `createEdge` in `src/core/edge.ts`, `10.3` `createLean` in
`src/core/lean.ts`, `10.8` `createRing` in `src/core/ring.ts`, `10.6` `installBend` in
`src/render/bend.ts`: each `measure` a row names is the one of the system the row starts from.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| i1 | D11 and 10.6 | D3 | The bend, in three's shader library | `installBend()` in `src/render/bend.ts`, called in `Game.createRenderer` before the renderer exists: `BEND_PARS` is appended to the `common` chunk, `project_vertex` projects through `zemanisterBent` and the sprite shader through `zemanisterBentAt`, and every material type's uniform table gets `BEND_UNIFORM`. The types listed in `UNBENT` are left out: the depth and distance materials (shadows are cast by the world as it stands) and the screen-filling background ones. The depth type reads a second array instead, `BEND_SHADOW` (see i18) |
| i2 | D2 | 10.2 | Centre, radius, fall | `edgeFall(shown)` (`src/contract/edge.ts`); `null` for a world with no such edge |
| i3 | 4.0 | 10.2 | The world in the picture; whether a trip is in the air | `ctx.worlds.shown`, `ctx.worlds.current`: during a trip the two differ, and with none on show (open space) nothing is bent at all. `ctx.worlds.travelling`: the weight is 0 from wheels up to wheels down |
| i4 | 3.0 | 10.2 | Rover position; put away | `ctx.rover.position`, `ctx.rover.stowed` |
| i5 | 3.0 | 10.2 | The rover was carried by a vector | `'rover:shift'` with `dx`, `dz`: the dome moves with the rover in the same step (`BEND[0] += dx`, `BEND[1] += dz`), whoever moved it. Only a carry round the world (`by: 'edge'`) is counted in `edge.wraps` |
| i6 | 3.0 | 10.2, 10.3, 10.8 | The rover was placed at once | `'rover:teleport'`, `'rover:respawn'`: all three systems measure again there and then, before anything draws |
| i7 | 10.1 and D5 | 10.2 | The picture is not the rover's own | `rig.away` (a free or scripted view, or a subject's), `ctx.state.cinematic`: the weight is then 0 and the world shows its own curve |
| i8 | 8.0 and D19 | D19 and 10.2 | Where a trip draws the world | `SUNK` (`src/contract/space.ts`), written by `sink` and `above` in `src/world/space/handover.ts` and by nothing else: a ship's climb or landing sinks and slides the world, and a ring is drawn away under a rover that flies itself. The bend's centre is the world's own plus that vector, so the curve goes with the world. Zero at every other time |
| i9 | 20.0, D17 | D17, 10.2 | A place asks for the world's own curve to be laid flat | `claimFlat(world, wanted)` in `src/core/edge.ts`; the one caller is the workshop on Ceres. `wanted()` is asked once a frame, and what is asked is given only to a rover well inside the radius (`edgeFlatGuard`): `BEND[6]`, the radius the drop is counted from, moves outward over `EDGE.flatten` seconds and back |
| i10 | 10.2 | D11 | Slots 0 and 1 | `BEND[0..3]`: rover x, rover z, weight, far slope. `BEND[4..7]`: world centre x, centre z, radius, fall. Written by `measure` in `src/core/edge.ts` |
| i11 | 10.2 | D12 | The edge as measured | `edge`: `active`, `weight`, `tail`, `past`, `wraps`, `shiftX`, `shiftZ`, `flat` |
| i12 | 5.0 | D17 | A world asks for a lean | `claimLean(world, source)` in `src/core/lean.ts`; the one caller is `src/worlds/blackhole/pack/tide.ts`. A pack only asks: its own `update` stops when its world is no longer shown, so it could never take the lean away again. The flat claim of i9 is the core's for the same reason |
| i13 | D17, 4.0 | 10.3 | The claim of the world in the picture | `sources.get(shown)`; `source.strength()` is asked once a frame; no claim, no lean (`rest()` writes zeros) |
| i14 | 3.0 | 10.3 | Rover position | What is drawn near the rover does not lean: the rover, its wheels and what it touches are drawn where the physics has them |
| i15 | 4.0 | 10.3 | The picture is cut | `'world:change'` (and the two placement events, and `LeanClaim.cut()`): the strength is taken as asked, without easing; otherwise it eases at `LEAN.rise` and `LEAN.fall` |
| i16 | 10.3 | D11 and D12 | Slots 2, 3 and 4; the lean as given to the shaders | `BEND[8..11]`: axis x, axis z, inner radius, gain. `BEND[12..15]`: rover x, y, z, floor height. `BEND[16..18]`: the surge's phase and its two depths. Written by `measure` in `src/core/lean.ts`, with `lean`: the `LeanState` fields plus `strength` and `world` |
| i17 | D2, 3.0, D19 | 10.8 | Whether the world in the picture is a ring; where the roll's centre lies | `ringLength(world)` for the world of `ctx.worlds.shown`. `ringCentre(roverZ, padZ, out)` (`src/contract/ring.ts`): near the pad the centre is the pad's place and the level column wide enough for a ship; away from it the rover is the bottom of the ring. Through a ship's trip (`ctx.flight.phase`) the pad's values hold. The floor and the slide are `SUNK`'s. `'rover:shift'` moves the centre with the rover in the handler; one with `by: 'ring'` is a carry of one length, which changes nothing on screen |
| i18 | 10.8 | D11 and D12 | Slot 5; the shadow pass's copy; the roll as it stands | `BEND[20..23]`: the ring's centre z, its radius (0: nothing is rolled), its floor's y, the level column's half-width. `BEND_SHADOW`, zero but for the centre and minus the radius: the shadow pass draws the strip unrolled, as the shadow lookups expect. `ROLL` in `src/contract/ring.ts`: `active`, `centre`, `flat`, `floor`, `slide`, `middle`. All written by `write` in `src/core/ring.ts` (three of `ROLL`'s numbers a second time, ahead of it, by the hand-over that places a sunk ring) |
| i19 | D11 | 10.5 | The uniform | `zemanisterBend`, six `vec4` (`BEND_SLOTS`). three hands a typed array on to each material by reference, so every material reads the one array; `installBend` checks that and installs nothing if it ever stops being true |
| i20 | D3 | 10.5 | Who reads it | Every built-in material through `project_vertex`. Hand-written shaders join with `BEND_UNIFORM` and `BEND_PARS`: `src/vehicle/effects.ts`, `src/vehicle/mesh.ts`, `src/world/breakage.ts`, `src/world/terrain/surface.ts`, `src/world/water/surface.ts`, `src/world/water/spray.ts`, `src/world/scatter/glints.ts`, `src/world/rocket/plume.ts`, `src/world/rocket/pad-effects.ts`, `src/world/meteors/look.ts`, `src/world/wormhole/shader.ts`, `src/world/mars/dressing/twister-look.ts`, `src/worlds/earth/pack/wave/look.ts`. The plants read the lean slots for their strain (`src/world/life/plants/material.ts`). A shader that compares where something is drawn with a place of its world subtracts `SUNK` first (the uniform `zemanisterSunk`, `SUNK_UNIFORM` in `src/contract/space.ts`): `src/world/water/surface.ts`, `src/world/wormhole/shader.ts`, `src/worlds/earth/pack/wave/look.ts`, `src/worlds/blackhole/pack/disc.ts`, `src/worlds/blackhole/pack/lens/sheet.ts`, `src/worlds/uranus/pack/arch.ts`. The sky's shaders include none of it: the sky is never bent |
| i21 | 10.5 | GPU | The bent picture | Only the projected position moves (`zemanisterDrop`, `zemanisterLean`, `zemanisterRing`, `zemanisterBentAt`). On a ring the position is first moved by whole lengths to its image nearest the roll's centre (`zemanisterUnrolled`), so light, shadow and fog are reckoned for the strip unrolled round the rover |
| i22 | D12 | 10.1 | Weight; the roll | `edge.weight` in `src/core/camera.ts`: the resting view's turn towards a world's centre eases off. `ROLL` and `ringRiseAt`: on a ring the rig keeps the lens over the drawn floor and inside the bore |
| i23 | D12 | 10.7 | Weight | `src/world/sky.ts` and `src/world/sky/lighting.ts`: the sky comes down to the bent ground and the sun's shadows fade |
| i24 | D12 | 11.0 | Weight | `locate` and the shore sounds in `src/audio/audio.ts` |
| i25 | D12 | 12.0 | Weight | The minimap's ground and pips fade (`mapFadeStep` in `src/ui/hud.ts`) |
| i26 | D12 | 7.0 | Metres past the radius | `edge.past > EDGE.ramp` ends a run (`src/core/activities.ts`) |

Other readers of `edge`: `src/vehicle/effects.ts`, `src/world/companion.ts`, the workshop's
ruler (`src/worlds/ceres/pack/workshop/ruler.ts`), and the weather of some worlds
(`src/world/mars/dressing/weather.ts`, `src/worlds/venus/pack/weather.ts`,
`src/worlds/mercury/pack/dawn.ts`). Other readers of `ROLL` and of the ring's arithmetic:
whatever judges a thing by where it is drawn, or measures near an end of the strip (the
rover's carry, the far-cull, the stream, the plants, the map, the trips). The debug API shows
the edge as `__zemanister.edge` and in `__zemanister.state().edge`, and the two other writers
as `__zemanister.systems.lean.debug` and `__zemanister.systems.ring.debug`.

What is in view is part of this flow on a ring. three leaves a thing out of the picture when
its bounding sphere is out of view, and the sphere is where the thing stands; on a ring
nearly nothing is drawn where it stands. So while a ring is on show the ring system stands
in for three's two tests of a view and tests each sphere where it is drawn (`ringMap`); for
a light's shadow frustum, at its image nearest the roll's centre (`ringNear`).

Four rules keep this flow safe.

- One writer per slot range: the edge system owns floats 0 to 7, the lean system 8 to 19,
  the ring system 20 to 23 and the whole of `BEND_SHADOW`.
- All three systems have their turn in every update whatever world is shown (they are global
  systems, installed after the rover and the camera rig), so a world's bend, lean or roll
  ends when that world leaves the picture. While the game is paused, photo mode included,
  their `update` does not run and the uniform stays as it stands, unless the rover is placed
  meanwhile: the placement events of i6 still measure, as when a quick trip moves the rover
  behind its curtain.
- A trip between worlds takes the bend off rather than fighting it: no world on show, no
  bend; a world in the air, no dome; and a world that is sunk is bent round where it is drawn.
- If the bend could not be installed (`bendReady()` is false), all three write zeros, and
  with zeros the shader functions return what they were given. If only the unroll of a ring
  could not be put into three's shaders (`unrollReady()` is false), the roll stays and the
  shadow pass's copy is left at zero.

### 4.10 (j) Quality and settings

Refines `13.0`. Three tiers (`low`, `medium`, `high`); a watchdog that gives things up when frames are slow; and the switches the visitor keeps (sound, music, view, companion, ghost runs), each held by the module it steers.

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_url["E2 Address bar"]

    P1_6("1.6 Run the frame loop")
    P4_10("4.10 Stream cells round the focus")
    P5("5.0 Build places from content")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")

    P13_1("13.1 Choose the tier at start")
    P13_2("13.2 Set a tier")
    P13_3("13.3 Watch the frame rate")
    P13_4("13.4 Shorten or restore the reach")
    P13_5("13.5 The visitor's switches")

    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D8[("D8 Quality settings")]

    E2_url -->|"the q parameter"| P13_1
    D6 -->|"stored tier"| P13_1
    E1 -->|"coarse pointer or not"| P13_1
    P13_1 -->|"settings of the tier, pinned or not"| D8
    E1 -->|"quality button, pause menu choice"| P12
    P12 -->|"tier"| P13_2
    P13_2 -->|"settings, replaced in place"| D8
    P13_2 -->|"tier, when the visitor chose it"| D6
    P13_2 -->|"shadows, pixel ratio, bloom, programs to compile again"| P10
    P13_2 -->|"detail"| P5
    P13_2 -->|"rescan"| P4_10
    P13_2 -->|"tier to show"| P12
    D8 -->|"detail, read when something is built"| P5
    D8 -->|"detail, when the graph is built"| P11
    P1_6 -->|"frames per second, once a second"| P13_3
    D8 -->|"tier, pinned or not"| P13_3
    D5 -->|"started, paused, inspecting"| P13_3
    P13_3 -->|"give something up"| P13_4
    P4_10 -->|"whether a shorter reach would release anything"| P13_4
    P13_4 -->|"reach, read every frame"| P4_10
    P4_10 -->|"times of driven frames"| P13_4
    P13_4 -->|"one tier down, not pinned"| P13_2
    E2_url -->|"switches forced for one visit"| P13_5
    P12 -->|"a switch thrown"| P13_5
    D6 -->|"stored switches"| P13_5
    P13_5 -->|"switches to keep"| D6
    P13_5 -->|"each switch as it stands"| P12
```

Files. `13.1`, `13.2` and `13.4` are the class `Quality` in `src/core/quality.ts`, as is
every function a row names without a file; `13.3` is `measure` in `src/core/game.ts`; `13.5`
is no module of its own: each switch is kept by the module it steers (`src/audio/audio.ts`,
`src/audio/score/store.ts`, `src/core/camera/seat.ts`, `src/world/companion.ts`,
`src/core/ghosts/store.ts`).

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| j1 | Address bar, D6, Visitor | 13.1 | What decides the first tier | The constructor of `Quality` (`src/core/quality.ts`): `params.get('q')` wins, then what is stored under `'zemanister.quality'`; without either, `medium` on a touch device and `high` elsewhere. A tier from the address or from storage is `pinned` |
| j2 | 13.1 | D8 | The settings | `resolve(tier)` from the table `TIERS`: `pixelRatio` is the device's, capped by the tier |
| j3 | Visitor and 12.0 | 13.2 | A tier | The HUD's quality button cycles `NEXT_TIER`; the pause menu's `onQuality`; both call `setTier`, which calls `ctx.quality.set(tier)` (`src/ui/index.ts`) |
| j4 | 13.2 | D8 and D6 | The new settings; the choice | `Object.assign(this.settings, resolve(tier))`: the object is mutated in place, so readers hold no stale copy; the tier is written under `'zemanister.quality'` when the change is pinned, which a change made by the visitor is |
| j5 | 13.2 | 10.0 | Shadows, pixel ratio, bloom | `'quality:change'`: `bind` in `src/core/game.ts` sets `renderer.shadowMap.enabled` and calls `resize()` (pixel ratio, `pipeline.setSize`); `src/render/postfx.ts` reconfigures or releases its chain and compiles the whole scene again with the next frame (`sceneWarmer`); `applyQuality` in `src/world/sky.ts`; the ring system looks up the lights' shadow frusta again (`src/core/ring.ts`) |
| j6 | 13.2 | 5.0 | Detail; the tier itself | `'quality:change'`, heard for the detail by `src/world/scatter.ts`, `src/world/dress/dress.ts`, `src/world/life/plants/layers.ts`, `src/world/mars/dressing.ts`, `src/worlds/jupiter/pack/weather.ts`; for the tier by `src/worlds/blackhole/pack/lens.ts` (the lens on or off), `src/worlds/earth/pack/wave/look.ts` (its strip cut again) and `src/worlds/ceres/pack/workshop.ts` (its switches put back) |
| j7 | 13.2 | 4.10 | Rescan | `'quality:change'` marks the stream's scan dirty; the pack loader forgets the post chain's old buffer (`src/core/worlds.ts`) |
| j8 | 13.2 | 12.0 | The tier to show | `'quality:change'`: `showTier` in `src/ui/index.ts` |
| j9 | D8 | 5.0 and 11.0 | Detail, read directly | `ctx.quality.settings.detail`, read by factories when they build (particle counts, optional detail) and by the audio when its graph is built (`build` in `src/audio/audio.ts`) |
| j10 | 1.6 and D8 | 13.3 | Frames per second; tier; pinned | `measure(dt)` in `src/core/game.ts`, once a second. No verdict while the tier is pinned, in debug, before the start, while paused, while a place shows the engine's own workings (`ctx.state.inspecting`: the workshop on Ceres), or while a world loads or has only just loaded (`worlds.settling`). The lines are `SLOW_FPS` and `SLOW_FPS_HIGH_TIER`, held for `SLOW_SECONDS_BEFORE_STEP_DOWN` |
| j11 | 13.3 | 13.4 | Give something up | `quality.stepDown()` |
| j12 | 4.10 | 13.4 | Would a shorter reach release anything | `shrinkable(share)` in `src/core/stream.ts`, handed over with `quality.follow(shrinkable)` when the stream attaches |
| j13 | 13.4 | 4.10 | The reach | `quality.reach` (`src/core/quality.ts`): 1, then down towards `STREAM.minReach` in `REACH_STEPS` steps; read every frame by `reachNow()` in `src/core/stream.ts`. No event: nothing else changes with it |
| j14 | 4.10 | 13.4 | Times of frames the visitor drove | `quality.observe(dt)`: after `CALM_SECONDS` of easy frames the reach comes back one step (more slowly after a return that did not last). A tier, once given up, does not come back by itself |
| j15 | 13.4 | 13.2 | One tier down | `this.set(ORDER[i - 1], false)` when the reach is spent or worth nothing: not pinned, so not stored |
| j16 | Address bar | 13.5 | One visit's switches | The parameters `mute` (`src/audio/audio.ts`), `music` (`readMusic` in `src/audio/score/store.ts`), `seat` (`src/core/camera/seat.ts`), `companion` (`src/world/companion.ts`) and `ghost` (`src/core/ghosts/store.ts`). None is written to storage |
| j17 | 12.0 | 13.5 | A switch thrown | `'action:mute'` from `toggleMute`; `'music:set'` from `setMusic`; `'view:set'` from the HUD's view button and the pause menu (the view key sends `'action:view'`); `'companion:show'` from `toggleCompanion`; `'ghost:show'` from `toggleGhosts` (`src/ui/index.ts`) |
| j18 | D6 and 13.5 | 13.5 and D6 | The stored choices | `'zemanister.muted'` (`src/audio/audio.ts`); `'zemanister.music.v1'` (`src/audio/score/store.ts`); `'zemanister.view.v1'` (`src/core/camera/seat.ts`); `'zemanister.companion.v1'` (`src/world/companion.ts`); the switch inside `'zemanister.ghosts.v1'` (`src/core/ghosts/store.ts`) |
| j19 | 13.5 | 12.0 | The setting as it stands | `'audio:mute'`, `'music:change'`, `'view:change'`, `'companion:change'`, `'ghost:change'`. The music, the view, the companion and the ghost runs each say how they stand once at the start and after every change; where that never comes (the system failed to build) the pause menu shows no row for it. The sound says so at the start only where it is off, and its button is always there |

Settings that are read once and never change in a visit:

| Setting | Source | Where it is kept |
| --- | --- | --- |
| Touch as the primary input | `matchMedia('(pointer: coarse)')` in `Game.create` | `ctx.isTouch` |
| Reduced motion | `matchMedia('(prefers-reduced-motion: reduce)')`, or the parameter `motion=reduced` | `ctx.reducedMotion` |
| Debug | The parameter `debug` | `ctx.debug` |
| The post chain off; the anti-aliasing mode | The parameters `nofx` and `aa` | Read in `createPostFX` (`src/render/postfx.ts`) |

The anti-aliasing mode has a watchdog of its own, inside the post chain: if multisampling is
what makes the device slow, `watchFrameTime` in `src/render/postfx.ts` switches to the
cheaper mode. It does not judge frames drawn while `ctx.state.inspecting` is set either. The
full list of URL parameters is in [development](development.md).

### 4.11 (k) A ghost: a best run recorded and replayed

Refines `14.0`. One system for every activity whose data says it has a ghost. It follows the activities service from outside, keeps the best run of each such activity in the browser, and drives it again as a translucent copy of the rover. It has no body: it costs the visitor no speed and no impact.

```mermaid
flowchart TD
    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P6("6.0 Interactions and cards")
    P7("7.0 Activities and records")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")

    P14_1("14.1 Follow the run")
    P14_2("14.2 Record the pose by the run's clock")
    P14_3("14.3 Keep the best run")
    P14_4("14.4 Store and load")
    P14_5("14.5 Replay beside the rover")
    P14_6("14.6 The Ghost runs switch")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D6[("D6 Browser storage")]
    D10[("D10 Runs and records")]
    D20[("D20 Ghost runs")]

    D2 -->|"activities with a ghost, course stamp, world centre, place colour"| P14_1
    P7 -->|"countdown, start, finish, cancel, records cleared"| P14_1
    D10 -->|"the run, its clock, the best result"| P14_1
    P14_1 -->|"begin, stop, drop"| P14_2
    P3 -->|"body position and rotation, every fixed step"| P14_2
    P3 -->|"carried round the world"| P14_2
    P14_2 -->|"the run as samples"| P14_3
    P14_1 -->|"result, improved or not"| P14_3
    P14_3 -->|"the new best run"| D20
    D20 -->|"the kept run and its result"| P14_3
    P14_3 -->|"a run to write, a run to drop"| P14_4
    P14_4 -->|"index and one entry per run"| D6
    D6 -->|"index at boot, a run when it is wanted"| P14_4
    P14_4 -->|"a decoded run, or none"| D20
    P6 -->|"a place entered"| P14_4
    D20 -->|"the kept run"| P14_5
    P14_1 -->|"on its mark, go, leave, stop"| P14_5
    D10 -->|"the clock of the run"| P14_5
    P3 -->|"rover position and velocity"| P14_5
    P10 -->|"camera position"| P14_5
    P4 -->|"world changed"| P14_5
    P14_5 -->|"the ghost's pose and how strongly it shows"| D3
    P14_5 -->|"two notes when the lead changes"| P11
    P12 -->|"ghost runs on or off"| P14_6
    P14_6 -->|"the switch"| D6
    P14_6 -->|"shown or not"| P14_5
    P14_6 -->|"the switch as it stands"| P12
    P14_3 -->|"notices: a run kept, storage full"| P12
    P14_1 -->|"notice: ghost on the course"| P12
```

Files. `14.1`, `14.3` and `14.6` are `createGhosts` in `src/core/ghosts.ts`, as is every function a
row names without a file; `14.2` is `GhostRecorder` in `src/core/ghosts/recorder.ts`; `14.4` is
`src/core/ghosts/store.ts` with the text form in `src/core/ghosts/codec.ts`; `14.5` is `GhostReplay`
in `src/core/ghosts/replay.ts`. The numbers and the stored shape are `GHOST` and `StoredGhost` in
`src/contract/ghost.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| k1 | D2 | 14.1 | Which activities have a ghost | `ActivityDef.ghost` (`{ course }`), read from `ALL_ACTIVITIES` by id when the system is built. With each: its world's centre, which a stored run counts its centimetres from, and the colour of its place |
| k2 | 7.0 and D10 | 14.1 | The run from its countdown to its end | `'activity:countdown'` (every start comes through it first), `'activity:start'`, `'activity:finish'`, `'activity:cancel'`; `ctx.activities.current` |
| k3 | 14.1 | 14.2 | Begin; stop; drop | `recorder.begin()` at the countdown and again at the start; `recorder.drop()` when the run is no longer followed |
| k4 | 3.0 | 14.2 | The rover's pose | `rover.body.translation` and `rotation`, read in the ghosts' `fixedUpdate`, which runs after the rover's: `recorder.step(run.time, dt, ...)`. The samples are keyed to the run's own clock (`ActivityRun.time`), `GHOST.rate` a second, so a ghost replayed against a later run's clock stands where the rover stood at that reading, whatever was added to the clock on the way |
| k5 | 3.0 | 14.2 | The rover was carried round its world | `'rover:shift'` with `by: 'edge'`: the recording is dropped and the ghost hidden. A lift, a ship or a lap round a ring is no such carry |
| k6 | 14.2 and 14.1 | 14.3 | The run as samples; its result | `recorder.toRun(outcome.value, spec.course)` on `'activity:finish'`. A run too long to record leaves none |
| k7 | D20 and 14.3 | 14.3 and D20 | The kept run; the new one | `keep(spec, run)` when the result is a new best (`outcome.improved`), or no ghost is kept, or it beats the kept ghost's own result (`isBetter`); an equal result keeps the older. `runs` holds the ghosts in hand by activity id |
| k8 | 14.3 | 14.4 | A run to write; a run to drop | `ghostStore.write(id, value, encode)`: the text is made only when it is written, after the frame (a `setTimeout`, and `flush` on `'pagehide'`). `ghostStore.drop(id)` removes the key and the index entry |
| k9 | 14.4 and D6 | D6 and 14.4 | The index; the runs | `GHOST_KEYS.index` is the one key read at boot: the switch, whether the visitor was told, the result of each stored ghost, so the game knows whether a world has a ghost to build for without opening the runs. `GHOST_KEYS.run` plus the activity's id holds one run as `encodeGhost` wrote it: seven 16-bit numbers a sample, as base64 |
| k10 | 14.4 and 6.0 | D20 | A decoded run, or none | `load(spec)`, when its place is entered (`'zone:enter'`) or its first countdown begins: `decodeGhost(raw, course, cx, cz)` answers `null` for anything that was not written for exactly this course and this tuning of the rover (`GHOST.epoch`, `ActivityDef.ghost.course`), and what is refused is dropped, key and all. A ghost whose activity holds no result goes too, and every ghost when the records are cleared (`'activity:records'`) |
| k11 | 14.1 and D20 | 14.5 | The kept run; what to do with it | `replay.build()` (the one ghost object, made when a kept ghost can first be wanted), `replay.place(id, run, color, world)` at the countdown, `replay.go()` at the start, `replay.leave()` at the end, `replay.stop()` at once |
| k12 | D10, 3.0, 10.0 | 14.5 | The clock; where the rover and the lens are | `replay.update(dt, clock, shown)` in the ghosts' `update`: the ghost is where the kept run was at the reading of the visitor's clock. Three fades are multiplied: by the rover (thin abreast, hidden only where the two coincide), by the lens, by distance |
| k13 | 4.0 and 8.0 | 14.5 | The world changed; a quick trip | `'world:change'`: the ghost is hidden at once, and the object is built if the index keeps a ghost on the new world. `'rover:travel'`: hidden |
| k14 | 14.5 | D3 and 11.0 | The ghost; the pass | One object at the scene root that culls itself; hidden, it costs no draw call. Two soft notes through the audio when the lead changes between the rover and its ghost |
| k15 | 12.0, 14.6, D6 | 14.6, D6, 12.0 | The switch | `'ghost:show'` from the pause menu; `ghostStore.setShown(shown)`; `'ghost:change'` once when the system is built and after every change. `ghostsShown()` reads storage once and is then a variable. Off means not drawn: runs are still recorded and kept. The parameter `ghost=0` hides them for one visit |
| k16 | 14.1 and 14.3 | 12.0 | What is said | `'ui:notice'`: once per browser when the first run is kept; once per activity per visit as its ghost takes its mark; once a visit if the browser has no room, and the ghost then lasts for the visit |

The circuit on the Moon and the canyon on Mars each brought a recorder, a store and a ghost
of their own before this system existed, and keep them
(`src/world/zones/circuit/ghost.ts`, `src/world/mars/canyon/ghost.ts`). They obey the same
switch through one call each (`ghostsShown`). The Grand Tour's ghost is another thing again:
see 4.13.

### 4.12 (l) A stamp becomes a livery

Refines `15.0`. What is kept is what the visitor wants; what the rover wears is worked out from that and the passport on every read. So nothing kept can dress a rover in what it has not earned, and a passport that is emptied undresses it.

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_url["E2 Address bar"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P9_2("9.2 Stamp")
    P9_3("9.3 Announce")
    P12("12.0 Interface")

    P15_1("15.1 Hold the choice")
    P15_2("15.2 Work out what is worn")
    P15_3("15.3 Dress the rover")
    P15_4("15.4 Say what a stamp earned")
    P15_5("15.5 The Rover panel")
    P15_6("15.6 Draw it inside the rover's meshes")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D6[("D6 Browser storage")]
    D15[("D15 Passport memory")]
    D21[("D21 Outfit choice")]

    P9_2 -->|"a stamp landed, or stamps were lost"| P15_2
    D15 -->|"stamps held, when each was earned, complete or not"| P15_2
    D21 -->|"paint wanted or newest, three switches"| P15_2
    D2 -->|"paint of each world, stamps a fitting takes, world accents"| P15_2
    E2_url -->|"all or stock, for one visit"| P15_2
    P4 -->|"world changed, where everything is forced on"| P15_2
    P15_2 -->|"paint, pennant, lamps, lights as worn"| P15_3
    P15_3 -->|"three colours, band colours, lamps, one light per world"| P15_6
    P15_6 -->|"vertex colours and draw ranges of two geometries"| D3
    P3 -->|"velocity, push, weightless or not"| P15_6
    P15_2 -->|"what is newly earned"| P15_4
    P9_3 -->|"asks as the stamp's line is put together"| P15_4
    P15_4 -->|"words after the stamp's count"| P9_3
    P15_4 -->|"a notice, where no stamp's line carried it"| P12
    E1 -->|"a paint picked, a fitting switched"| P15_5
    P15_5 -->|"paint, fitting on or off"| P15_1
    P15_1 -->|"the choice"| D21
    P15_1 -->|"the choice, and that the hint was said"| D6
    D6 -->|"stored choice, or nothing kept yet"| P15_1
    P15_1 -->|"changed"| P15_2
    P15_2 -->|"held, wanted, worn"| P15_5
    P15_5 -->|"a picture of the rover, a status line, chips and switches"| E1
```

Files. `15.1` to `15.4` are in `src/core/outfit.ts`, as is every function a row names without a
file: the `outfit` object (`15.1`, `15.2`) and the system `createOutfit` (`15.3`, `15.4`). `15.5` is
`src/ui/outfit.ts`, inside the passport dialog. `15.6` is `src/vehicle/outfit.ts`. The table of
paints and the counts are `LIVERIES` and `OUTFIT` in `src/contract/outfit.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| l1 | 9.2 | 15.2 | Something changed in the passport | `passport.onChange`, to which the outfit listens from its own first listener on (`outfit.onChange` links it once) |
| l2 | D15 | 15.2 | The stamps | `passport.has(world)`, `passport.earned(world)`, `passport.count`, `passport.complete`, `passport.stamps` |
| l3 | D21 | 15.2 | What the visitor wants | `outfit.choice`: an `OutfitChoice` (`paint` as `'newest'` or a world, `pennant`, `lamps`, `lights`, `told`) |
| l4 | D2 | 15.2 | The paints; the counts; the colours of the bands | `LIVERIES[world]` (three colours a world); `OUTFIT.pennantAt` and `OUTFIT.lampsAt` stamps for the pennant and the lamps, every world's stamp for the lights; `WORLDS[id].words.accent` for a pennant's band and a light |
| l5 | 15.2 | 15.3 | What is worn | `wornNow()`, a new `OutfitWorn` on every read. A paint is held if it is the home world's or its world is stamped; `'newest'` is the paint of the stamp earned last (`newestPaint`), and the home world's while fewer than two stamps are held; a fitting is worn if it is wanted and earned. A paint that is wanted and not held is the stock paint |
| l6 | Address bar and 4.0 | 15.2 | A visit forced to wear everything, or nothing | The parameter `outfit` (`all` or `stock`), read by `createOutfit` and kept nowhere. With `all`, `'newest'` is the paint of the world the rover is on, so `'world:change'` dresses it again |
| l7 | 15.3 | 15.6 | The outfit | `outfitFor(worn)` makes a `RoverOutfit` (`livery`, `pennant`, `lamps`, `lights`); `apply` hands it over with `ctx.rover.wear(outfit, opts)` at boot and after every change. Paused, a paint in mid-turn is cut (`'pause'`) |
| l8 | 15.6 and 3.0 | D3 | The rover as drawn | `fitOutfit` in `src/vehicle/outfit.ts`: `wear` rewrites the `color` attribute of the vertices the model tagged (`PaintTags`, set by `src/vehicle/mesh.ts`), and a fitting is put on by drawing further into a buffer the rig already has. No mesh, material, program or draw call is added. The pennant is blown each frame by the rover's velocity and the push on it (`rig.outfit.update` in `src/vehicle/rover.ts`) |
| l9 | 15.2 | 15.4 | What a new stamp earned | `track()`, on every change: the stamps seen so far are held against the passport, and what is new waits in `pending` (a paint for every stamp but the first of a passport and the home world's; the pennant, the lamps and the lights at their counts) |
| l10 | 9.3 and 15.4 | 15.4 and 9.3 | The words on the stamp's own line | `setStampRider(rider)`: the passport calls `rider(world)` as it puts the line together, and what `speak()` answers follows the stamp's count as a sentence of its own. So one arrival is one notice |
| l11 | 15.4 | 12.0 | What no stamp's line carried | `'ui:notice'` from the system's `update`, once `PENDING_AFTER` seconds of open game have passed (started, no cinematic, no curtain, no trip in the air). A returning visitor whose stamps are older than the outfit hears once what they have earned (`WELCOME_AFTER`) |
| l12 | Visitor and 15.5 | 15.1 | The choice | Native radios and buttons of the Rover panel: `outfit.setPaint(paint)`, `outfit.setFitting(fitting, on)`. Picking a paint pins it; until then every new stamp repaints the rover by itself |
| l13 | 15.1 | D21 and D6 | The choice | `change(next)`: `write(next)` under `'zemanister.outfit.v1'`, then every listener is told. `markTold()` keeps that the hint was said, so that it is said once ever |
| l14 | D6 | 15.1 | What was kept | `read()`, on first use: a paint this version does not know is read as `'newest'`. Whether anything stood under the key at all is kept too (`stored`): it tells a returning visitor from a first one |
| l15 | 15.2 | 15.5 | Held, wanted, worn | `outfit.held(item)`, `outfit.needs(fitting)`, `outfit.worn`, `outfitLine()`; the panel refreshes itself through `outfit.onChange`. A paint that is not earned is shown disabled and says which stamp earns it |

Like the passport it leans on, the `outfit` object needs no game: it reads its store on first
use and the passport by itself. The system adds only the dressing and the words.

### 4.13 (m) The Grand Tour

Refines `16.0`. One clock from the first landing place's ring of lights the rover drives onto until it has driven onto the ring of every world. It is not an activity: the activities service ends a run on every change of world, so the tour keeps a clock and a list of stops of its own, and an activity may be played during one. The tour holds, moves and hides nothing; the order of the worlds is the visitor's.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P8("8.0 Travel")
    P11("11.0 Audio")
    P12("12.0 Interface")

    P16_1("16.1 Arm, call off, end")
    P16_2("16.2 Watch for the rover on a ring")
    P16_3("16.3 Keep the clock")
    P16_4("16.4 Make a stop")
    P16_5("16.5 Suggest the way")
    P16_6("16.6 Finish and keep the time")
    P16_7("16.7 Record and replay the best run")
    P16_8("16.8 Show the tour")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D6[("D6 Browser storage")]
    D22[("D22 Tour state")]

    P12 -->|"arm, call off, end"| P16_1
    P8 -->|"a quick trip was taken"| P16_1
    P16_1 -->|"phase, the ring's world, asleep or not"| D22
    D2 -->|"landing lane of each world"| P16_1
    P16_1 -->|"the ring of lights on the lane"| D3
    D22 -->|"phase, worlds toured, asleep"| P16_2
    P3 -->|"rover position, wheels down, free or not, placed"| P16_2
    P4 -->|"world changed, carried or placed, world on show"| P16_2
    P16_2 -->|"the rover is on this world's ring"| P16_4
    P8 -->|"a trip is held for its destination alone, a trip is in the air"| P16_3
    P3 -->|"the reset key"| P16_3
    P16_3 -->|"clock, penalties"| D22
    P16_3 -->|"armed too long, a clock that is no number"| P16_1
    D22 -->|"clock, the best run's splits"| P16_4
    P16_4 -->|"stops, splits, toured"| D22
    P16_4 -->|"where the rover is, what is toured"| P16_5
    D2 -->|"world centres, the wormhole's two ends"| P16_5
    P4 -->|"worlds the visitor has stood on"| P16_5
    P16_5 -->|"next world, flown or by wormhole"| D22
    P16_5 -->|"fetch the next world's code"| P4
    P16_4 -->|"the last stop"| P16_6
    D6 -->|"best and last tour, count, told"| P16_6
    P16_6 -->|"best, last, count"| D22
    P16_6 -->|"best and last tour, count, told"| D6
    P3 -->|"pose on a lane and in the air"| P16_7
    P8 -->|"the rover's own flight began or ended"| P16_7
    P16_6 -->|"a new best: keep this run's recording"| P16_7
    P16_7 -->|"the best run's ghost"| D6
    D6 -->|"the best run's ghost"| P16_7
    P16_7 -->|"ghost rover and its light"| D3
    D22 -->|"phase, clock, stops, next, range"| P16_8
    P16_4 -->|"stop, gap to the best run"| P16_8
    P16_6 -->|"time, new best or not, medal"| P16_8
    P16_8 -->|"strip, passport panel, records card"| E1
    P16_4 -->|"go, checkpoint, the world's note"| P11
```

Files. `16.1` to `16.4` and `16.6` are `createTour` and the `tour` object in `src/core/tour.ts`, as is
every function a row names without a file. `16.5` is `src/core/tour/route.ts`; `16.7` is
`src/core/tour/ghost.ts`; the ring is `src/core/tour/dial.ts`; the store is `src/core/tour/store.ts`.
`16.8` is `src/ui/tour.ts`. The numbers and the stored shapes are `TOUR`, `StoredTour` and
`StoredTourGhost` in `src/contract/tour.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| m1 | 12.0 | 16.1 | Arm, call off, end | `'tour:order'` with `arm`, `disarm` or `end`, sent from the Grand Tour panel of the passport dialog (`onTour` in `src/ui/index.ts`). An order that does not fit the phase is ignored |
| m2 | 16.1 | D22 and D3 | The tour is armed | `arm()`: the table of routes is made (`planRoutes`), the ring is made (`createDial`) and placed on the lane of the rover's world (`moveTo`), `run.phase` becomes `'armed'`, `'tour:phase'` is sent. Nothing of the tour is built before a first arming |
| m3 | D2 | 16.1 | Where a ring lies | `tourMark(world)`: on the landing lane, from the port's spawn towards the pad, by `TOUR.dial` |
| m4 | 8.0 and 16.3 | 16.1 | What ends a tour without a result | `settle(reason)`, the one way out: a quick trip (`'rover:travel'`, `'ui:transit'`; the interface refuses one while the clock runs, this is the net under that), an armed tour nobody starts within `TOUR.armedFor` seconds, a clock that is not finite, the orders of m1. `'tour:phase'` with `idle` and the reason in words |
| m5 | D22, 3.0, 4.0 | 16.2 | Whether the rover touches a ring | The tour's `fixedUpdate`: the rover on its wheels and free (`laneFree`: not weightless, not stowed, no ship has it, no curtain, no cinematic, no trip in the air, its world the one on show), its centre within `TOUR.dial.touch` of the ring's middle, on a ring that is awake. No dwell: a rover crossing at full boost still counts |
| m6 | 3.0 and 4.0 | 16.2 | Placed is not played | The ring is asleep after every `'rover:teleport'` and `'rover:respawn'`, after a `'world:change'` that is not `carried`, and when a tour is armed with the rover standing on it; it wakes once the rover has been `TOUR.dial.wake` from its middle. Only a carried change of world (a ship's arrival, the rover's own flight) finds it awake |
| m7 | 16.2 | 16.4 | The rover is on this world's ring | `stop(world)`: the first one starts the clock (`run.phase` becomes `'running'`), every other is a stop |
| m8 | 8.0 | 16.3 | Whether a trip is held for its destination alone | `ctx.flight.waiting`: while it is true the clock stands, so that a best time kept on a warm page is not raced on a cold one. The clock is game time, added in `update` with the frame's own time: it stands behind any dialog and in a hidden tab |
| m9 | 3.0 and 8.0 | 16.3 | The reset key | `'rover:respawn'` with the cause `reset` adds `TOUR.reset` seconds, or `TOUR.resetAloft` inside a trip (`ctx.worlds.travelling`, noted in the fixed step); `'tour:penalty'` |
| m10 | D22 and 16.4 | 16.4 and D22 | The stop | `run.stops`, `run.splits`, `run.toured`; `'tour:stop'` with `world`, `count`, `time` and `delta`, the seconds against the best run's stop of the same count. From the second stop the page asks before it is left (`setGuard`, flow 0.19) |
| m11 | 16.4, D2, 4.0 | 16.5 | Where the rover is; what is toured; which passages are open | `suggest(routes, here, stops, bestOrder)` in `src/core/tour/route.ts`: the shortest way through what is left, reckoned from a leg's seconds (`TOUR.leg`), by flight or through the wormhole. A mouth that is gated counts once its far world has been stood on (`ctx.worlds.unlocked`, `WORMHOLE.ends`) |
| m12 | 16.5 | D22 and 4.0 | What the tour suggests | `run.next`, `run.via`, `run.fly` (`refit`): the strip names it, and the destination chooser opens on it. `ctx.worlds.prefetch(next)`, so that a slow connection does not decide a record. Nothing is enforced |
| m13 | 16.4, D6 | 16.6, D22, D6 | The last stop: the time is kept | `finish()`: what is stored is read again first (`readTour`: another tab may have kept a better time), then `writeTour` under `TOUR_KEYS.run` with the best, the last, the count and `told`. `'tour:finish'` (shaped as an activity's result, with `medalFor(tourDef(), value)`), then `'tour:phase'` with `done` |
| m14 | 3.0 and 8.0 | 16.7 | What the best run's ghost is made of | `TourRecorder` in `src/core/tour/ghost.ts`, stepped in the tour's fixed step and timed by the tour's clock: the rover on a lane near that world's ring, and the rover in its own flight (`'flight:trip'` with `way: 'rover'`: `takeoff`, `land`). A run made by ship has no ghost between worlds |
| m15 | 16.6, 16.7, D6 | 16.7 and D6 | The best run's ghost | On a new best `recorder.toKept(value)`; `writeTourGhost(packGhost(...))` under `TOUR_KEYS.ghost`, after the frame. Read back at the next arming (`readTourGhost(best.time)`): a ghost that is not exactly the best time's is removed |
| m16 | 16.7 | D3 | The ghost | `createTourGhost(ctx)`: one translucent rover and one light at the scene root, posed for the tour's clock (`replay.pose`): where the best run was at this moment |
| m17 | D22, 16.4, 16.6 | 16.8 | The tour as it stands | The `tour` object (`phase`, `time`, `stops`, `splits`, `next`, `via`, `waiting`, `best`, `runs`, `ringRange`, `ghostRange`) and `tour.onChange`; the events `'tour:phase'`, `'tour:stop'`, `'tour:penalty'`, `'tour:finish'` |
| m18 | 16.8 | Visitor | The strip; the panel; the card | `createTourHud` (the strip at the head of the HUD), `createTourPanel` (in the passport), `createTourRecord` (in the records), all in `src/ui/tour.ts` |
| m19 | 16.4 and 16.6 | 11.0 | What is heard | `audio.play('go')` at the start, `'checkpoint'` and the toured world's own note (`audio.tone`) at a stop, `'finish'` or `'record'` at the end, `'buzzer'` for a tour that ends without a result |

Three flows are not drawn. Once every stamp is held, one line says the tour is open, once per
browser (`tell`: `passport.complete`, `passport.onChange`, then `'ui:notice'`); the stamps
themselves are never written here. Clearing the records forgets the best, the last, the count
and the ghost (`'activity:records'`, `forget`), but not that the visitor was told. And the
black hole's finale reads `tour.on` and waits while a tour is armed or running (4.7).

### 4.14 (n) The reader's checklist on the college link

Refines `17.0`. Only on the college link (`isCollegeVisit`, `src/core/college.ts`): Ceres keeps count of the cards of the application that a reader has had in front of them for as long as it takes to read them. One store, written from three sides: the world, the page view, a button.

```mermaid
flowchart TD
    E1["E1 Visitor"]
    E2_url["E2 Address bar"]

    P3("3.0 Drive the rover and step physics")
    P6("6.0 Interactions and cards")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")

    P17_1("17.1 Make the list from the content")
    P17_2("17.2 Watch a card being read in the world")
    P17_3("17.3 Mark, forget, start over")
    P17_4("17.4 Point at what is left")
    P17_5("17.5 The marker on the HUD and the maps")
    P17_6("17.6 The list and the reading head on the page")
    P17_7("17.7 The board at the landing place")

    D1[("D1 Content")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D23[("D23 Checklist book")]

    D1 -->|"the chapter, three sections of the application, the projects"| P17_1
    E2_url -->|"the college link, drafts counted or not"| P17_1
    P17_1 -->|"groups of items, each with a mark and a reading time"| D23
    D6 -->|"marks kept"| P17_1
    P6 -->|"the pad in focus and whether it carries a card"| P17_2
    D5 -->|"started, cinematic, transit"| P17_2
    D23 -->|"items, their reading times, what is seen"| P17_2
    P17_2 -->|"this item was read, in the world"| P17_3
    P17_6 -->|"this item was read on the page, or marked by hand"| P17_3
    E1 -->|"start over, pressed twice"| P17_3
    P17_3 -->|"marks"| D23
    P17_3 -->|"marks"| D6
    P17_3 -->|"changed, and where it was made"| P17_4
    P17_3 -->|"changed"| P17_5
    P17_3 -->|"changed"| P17_6
    P17_3 -->|"changed"| P17_7
    P3 -->|"rover position"| P17_4
    P10 -->|"the view's yaw"| P17_4
    D23 -->|"what each group has left"| P17_4
    P17_4 -->|"places, the next one, metres, turn, reading so far"| P17_5
    P17_5 -->|"count, what is left, how far, an arrow"| E1
    D23 -->|"groups, counts"| P17_6
    P17_6 -->|"the list, a button on every counted card"| E1
    E1 -->|"scrolls the page, presses a button"| P17_6
    D23 -->|"count, what is left"| P17_7
    P17_7 -->|"a billboard and a pad with the same card"| P6
    P17_2 -->|"a pluck, three chimes at the end"| P11
```

Files. `17.1` is `checklistOf` in `src/contract/checklist.ts`; `17.3` and the store are the `checklist`
object in `src/core/checklist.ts`; `17.2`, `17.4` and `17.7` are `createChecklistWatch` and
`createChecklistBoard` in `src/worlds/ceres/pack/checklist.ts`; `17.5` and `17.6` are
`createChecklistChip` and `createPageChecklist` in `src/ui/checklist.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| n1 | D1 | 17.1 | The application | `checklistOf(CONTENT)`: one group for the chapter of the checklist's world (`CHECKLIST_WORLD`), one each for three sections of `content.college`, one for the projects. An item is one card as the content has it: a `key` (its place), a `mark` (its place and a hash of its words) and `seconds` (`readSeconds` of its word count). The count is the content's, never written by hand |
| n2 | Address bar | 17.1 | Whether this is the college link; whether placeholders count | `isCollegeVisit(ctx.params)` decides whether Ceres's pack installs the watcher at all. The parameter `checklist=drafts` counts the groups whose section is still a placeholder; otherwise such a group is listed, marked as one, and not counted |
| n3 | D6 and 17.1 | D23 | The book | `openBook()`, on first use: the groups and `readMarks()` (key `'zemanister.checklist.v1'`). Importing the module touches nothing |
| n4 | 6.0, D5, D23 | 17.2 | The pad in focus; whether the reader is free | The watcher polls `ctx.interactions.focused` (a pad looked up once among `ctx.interactions.all`). `free()`: started, on the checklist's world, no cinematic, no curtain, no trip in the air, the rover not stowed, not weightless, and `ctx.flight.busy` false. A card counts as seen when it has been on the HUD without a break for its reading time; leaving starts the clock again |
| n5 | 17.2 | 17.3 | A card was read in the world | `checklist.mark(key, 'world')` |
| n6 | 17.6 and Visitor | 17.3 | A card was read on the page; a mark made or undone by hand; start over | `checklist.mark(key, 'page')` from the page's reading head (an `IntersectionObserver`: a card whole in view for its reading time); `checklist.mark(key, 'hand')` and `checklist.forget(key)` from the button on a card; `checklist.reset()` from "Start over" |
| n7 | 17.3 | D23 and D6 | The marks | `write(book)`: `{ seen: [marks] }`. A mark the content no longer holds (a card rewritten, a section cut) is dropped at that write; an empty list removes the entry |
| n8 | 17.3 | 17.4 to 17.7 | Something changed, and where | `checklist.onChange(listener)` with a `ChecklistChange` (`kind`, `key`, `by`). Only a change made in the world (`by: 'world'`) sounds or is spoken on the HUD; one made on the page or by a button is said where it was made |
| n9 | 3.0, 10.0, D23 | 17.4 | Where the rover is; where the view looks; what is left | `ctx.rover.position`, `ctx.cameraRig.yaw`, `checklist.left(group)`: the nearest group that still holds something unseen; on that group's own ground, the nearest pad whose card is unseen. Worked out every `CHECKLIST.pointEvery` seconds and at once after a change |
| n10 | 17.4 | 17.5 | The pointer | `'ui:checklist'`, sent on every frame the reader is free, one payload written in place: `world`, `stamp`, `places`, `next`, `here`, `metres`, `turn`, `reading`. Unfed, the marker goes by itself (`CHECKLIST.unfed`), so it is never seen on an ordinary visit, on another world or in flight |
| n11 | 17.5 | Visitor | The marker | `createChecklistChip`: one line in the place banner's slot; while one of the checklist's cards is up, a word and a line that fills on the HUD's card; rings on the maps round a place that still holds something (`setMapMarks` in `src/ui/map.ts`) |
| n12 | D23 and Visitor | 17.6 and Visitor | The list on the page | `createPageChecklist`: the count, a line per group, a "Mark as seen" button on every counted card, and the reading head. It needs no game: this is also the page where the 3D world could not start |
| n13 | D23 and 17.7 | 6.0 | The board | `createChecklistBoard`, in the port's site: a billboard and a pad that shows the same card and opens the page view. A change only marks it stale; its `update`, which no paused frame calls, prints it again |
| n14 | 17.2 | 11.0 | What is heard | `ctx.audio.tone`: a pluck for a card seen in the world, three chimes for the one that completes the count, with one `'ui:notice'` |

The marks are things seen, not results: clearing the records leaves them, and "Start over" is
the way to empty them. The pause menu shows a row of its own on the college link
(`checklistRow` in `src/ui/checklist.ts`), and the welcome says in one line what the marker
is (`src/ui/college.ts`).

### 4.15 (o) Planting: a seed kept and grown

Refines `18.0`. Stopping is the gesture. Where the rover comes to rest on open ground, the ordinary interact prompt offers a seed of whatever that ground grows; what is planted is kept in the browser and grows by the visitor's clock whether the page is open or not.

```mermaid
flowchart TD
    E1["E1 Visitor"]

    P3("3.0 Drive the rover and step physics")
    P4("4.0 Load and stream worlds")
    P5("5.0 Build places from content")
    P6("6.0 Interactions and cards")
    P11("11.0 Audio")
    P12("12.0 Interface")

    P18_1("18.1 Keep what is planted")
    P18_2("18.2 Offer a seed where the rover rests")
    P18_3("18.3 Plant, dig up, put back")
    P18_4("18.4 Stand what was planted on this world")
    P18_5("18.5 Grow it by the law")
    P18_6("18.6 Say it: welcome back, yours here")
    P18_7("18.7 The Planted panel")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D24[("D24 Planted marks")]

    D6 -->|"planted things, when the last visit began, times explained"| P18_1
    P18_1 -->|"planted things, by world"| D24
    P18_1 -->|"planted things, when this visit began"| D6
    P3 -->|"rover at rest, position, heading"| P18_2
    D5 -->|"zone, paused, cinematic, transit, photo"| P18_2
    P5 -->|"the species that takes root at a spot"| P18_2
    D24 -->|"seeds left for this world, spots taken"| P18_2
    P18_2 -->|"the offer, riding ahead of the rover"| P6
    P6 -->|"the offer or a plant's card was used"| P18_3
    P18_3 -->|"add, remove, amend"| P18_1
    P18_3 -->|"a sprout to stand, a plant to take away"| P5
    P4 -->|"world changed, a world's plants were built"| P18_4
    D24 -->|"what is planted on this world"| P18_4
    P18_4 -->|"a plant at its saved spot, a card for it"| P5
    P18_4 -->|"one interactable a plant"| P6
    P18_4 -->|"a spot built over: moved, or asleep"| P18_1
    D2 -->|"the law of growth, the full height of a kind"| P18_5
    D24 -->|"when each was planted"| P18_5
    P18_5 -->|"a plant to lay again at its new size"| P5
    P18_5 -->|"rings of light round what is planted"| D3
    D24 -->|"the best grown, how long the visitor was away"| P18_6
    P18_6 -->|"one notice"| P12
    D24 -->|"every planted thing"| P18_7
    P18_7 -->|"a count and a line a plant"| E1
    P18_3 -->|"two plucked notes"| P11
```

Files. `18.1` is the `marks` object in `src/core/marks.ts`; `18.2` to `18.6` are `createMark` in
`src/world/mark.ts`, with the rings of light in `src/world/mark/collars.ts`; `18.7` is
`createPlantedPanel` in `src/ui/mark.ts`. The law, the numbers and the stored shape are in
`src/contract/mark.ts` (`MARK`, `markHeight`, `markDays`, `StoredMarks`).

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| o1 | D6 and 18.1 | 18.1, D24, D6 | What is planted | `read()`, on first use (`held()`), key `MARK_KEY`: every planted thing as a short tuple (world, species, where from the world's centre, the second it was planted, its heading, the height its kind grows to), when the last visit began, how often the offer was explained. Its size is not kept: it follows from its age. `write()` after every change |
| o2 | 3.0 and D5 | 18.2 | Whether an offer may be made | The rover's whole velocity under `MARK.still` for `MARK.rest` seconds, outside every place and every run, on its wheels, with nothing else having the screen or the rover (`ctx.flight.busy`). A visitor who drives away from several offers in a row gets them more slowly (`MARK.restIgnored`, `MARK.restQuiet`), never not at all |
| o3 | 5.0 | 18.2 | What that ground grows | `PlantLayers.rootAt(x, z)` (`src/world/life/plants/layers.ts`), reached through `plantsOf(world)`: the world's own rules of where each of its species grows, so a planted tree is as safe as a wild one |
| o4 | D24 | 18.2 | Seeds left; spots taken | `marks.left(world)` (at most `MARK.perWorld` a world), `marks.on(world)` (no two nearer than `MARK.apart`) |
| o5 | 18.2 | 6.0 | The offer | One interactable, `'mark:offer'`, added once and parked far away while nothing is offered; for an offer it stands at the spot ahead of the rover, with `yields`, so that every pad and board wins over it |
| o6 | 6.0 | 18.3 | A press | `item.onActivate()`: plant; at a planted thing's card a second press within `MARK.confirm` seconds digs it up, and for `MARK.undo` seconds one more puts it back |
| o7 | 18.3 | 18.1 | The change | `marks.add(seed)`, `marks.remove(id)`, `marks.amend(id, patch)`; `marks.tell()` counts an explained offer |
| o8 | 18.3 | 5.0 | A sprout; a plant taken away | `PlantLayers.standBy(species, plant)`: one more plant of its kind in the species' own instanced mesh. It is tender for its first `MARK.tender` days: driving on cannot destroy it |
| o9 | 4.0 and D24 | 18.4 | Which world; what is planted there | `'world:change'`, and `onPlants` (`src/world/life/plants/roster.ts`) when a world's plant layers are built: all of that world's planted things are stood, one a frame |
| o10 | 18.4 | 5.0, 6.0, 18.1 | Each plant, its card, and what could not be stood | `standBy` at the saved spot; one interactable a plant with a card (its kind, its age, its height). A spot that today's layout has built over is moved to clear ground within `MARK.moveWithin` metres, or the plant sleeps in the store (`marks.amend(id, { asleep: true })`): nothing is deleted for the visitor but by digging |
| o11 | D2 and D24 | 18.5 | The law; the ages | `markHeight(full, days)` and `markDays(planted, now)` in `src/contract/mark.ts`: age is counted in days of 24 hours since the moment of planting by the visitor's clock (`Date.now()`), full grown in `MARK.days`. The law is pure, so the panel can say how tall a plant is on a world whose species are not loaded |
| o12 | 18.5 | 5.0 and D3 | A plant at its new size; its ring of light | Looked at every `MARK.look` seconds: a plant is laid again when the law's size differs from the size it stands at by `MARK.step`. Rings of light round what is planted, drawn near the rover only (`src/world/mark/collars.ts`) |
| o13 | D24 | 18.6 and 12.0 | Welcome back; yours here | `marks.visit(now)` at the start; one `'ui:notice'` for a visitor who was away long enough (`MARK.away`) with something growing, and one on landing on a world where something of theirs stands |
| o14 | D24 | 18.7 and Visitor | The list | `createPlantedPanel` in the passport dialog: `marks.total`, `marks.worlds`, `marks.all`, each line through `markLine(mark, now)`. It listens to `marks.onChange` and needs no game |
| o15 | 18.3 | 11.0 | What is heard | `audio.tone` alone: in tune with the world, refused while paused or muted |

Nobody is told on the event bus: whoever wants to know of a change asks `marks.onChange`
(the system, the panel, the companion, which cheers a planting). With the parameter `mark=0`
the system is inert: nothing is stood, no seed is offered and the store is not touched.

### 4.16 (p) A meteor shower digs the ground

Follows one crater from the sky to the browser's storage. Parts of `19.0` and `4.0`. Every few minutes of free driving on a world that has showers, rocks fall; a big one is marked on the ground first, throws the rover when it lands, and leaves a real crater: the terrain changes its own ground and keeps the newest bowls between visits.

```mermaid
flowchart TD
    P3("3.0 Drive the rover and step physics")
    P5("5.0 Build places from content")
    P7("7.0 Activities and records")
    P10("10.0 Camera and rendering")
    P11("11.0 Audio")
    P12("12.0 Interface")

    P19_1("19.1 Run down the wait in free time")
    P19_2("19.2 Find sites round where the rover will be")
    P19_3("19.3 Mark and drop the rocks")
    P19_4("19.4 Land: throw, dig, leave stones")
    P19_5("19.5 Draw the shower")
    P4_11("4.11 Dig the ground")
    P4_12("4.12 Keep the newest craters")
    P4_3("4.3 Raise the ground")

    D2[("D2 World data")]
    D3[("D3 Scene and physics world")]
    D5[("D5 Game state flags")]
    D6[("D6 Browser storage")]
    D25[("D25 Fresh craters")]

    D2 -->|"waits, rocks a shower, crater sizes, colours"| P19_1
    D5 -->|"started, cinematic, transit, photo"| P19_1
    P3 -->|"on this world, on its wheels, placed how long ago"| P19_1
    P19_1 -->|"a shower begins"| P19_3
    P3 -->|"position, velocity: the line it is driving"| P19_2
    P5 -->|"fence, plants, the pack's own rule for a spot"| P19_2
    P5 -->|"pebbles on that ground, furniture near it"| P19_4
    D3 -->|"heights, colliders in the way"| P19_2
    D25 -->|"bowls already dug"| P19_2
    P19_2 -->|"a pool of sites"| P19_3
    P19_3 -->|"a rock to land: place, radius, depth, lip"| P19_4
    P19_3 -->|"streaks, a ring and a column on the ground"| P19_5
    P19_4 -->|"a push as the dust ring reaches the rover"| P3
    P19_4 -->|"loose things thrown, furniture sent over"| D3
    P19_4 -->|"a crater"| P4_11
    P4_11 -->|"heights, the one heightfield's shape, tiles cut again"| D3
    P4_11 -->|"dug or refused"| P19_4
    P4_11 -->|"the bowl"| D25
    P19_4 -->|"burst, dust"| P19_5
    P19_5 -->|"one batch of streaks and marks"| D3
    P19_4 -->|"a flash of the sky, a shake of the view"| P10
    P19_3 -->|"a ping at the mark"| P11
    P19_4 -->|"the strike"| P11
    P19_1 -->|"readout, the closing notice"| P12
    D25 -->|"the newest of each world"| P4_12
    P4_12 -->|"kept bowls, world by world"| D6
    D6 -->|"kept bowls, told or not"| P4_12
    P4_12 -->|"bowls to dig into a ground that is built again"| P4_3
    P7 -->|"records cleared"| P4_12
```

Files. `19.1`, `19.3` and `19.4` are `createMeteorShower` in `src/world/meteors/index.ts`, as is every
function a row names without a file; `19.2` is `src/world/meteors/sites.ts`; the throw is
`src/world/meteors/force.ts`, the stones `src/world/meteors/stones.ts`; `19.5` is
`src/world/meteors/look.ts`; the law and the numbers are `src/world/meteors/plan.ts`. `4.11` is `dig`
in `src/world/terrain.ts`, with the tiles cut again by `src/world/terrain/tiles.ts`; `4.12` is
`src/world/terrain/fresh.ts`. What a sane bowl is, is `FRESH` in `src/contract/meteors.ts`.

| # | From | To | Data | Carried by |
| --- | --- | --- | --- | --- |
| p1 | D2 | 19.1 | A world's showers | A `ShowerDef` (`src/contract/meteors.ts`): `SHOWERS` in `src/worlds/moon/showers.ts` and `src/worlds/mercury/showers.ts`, handed to `createMeteorShower(ctx, def, deps)` by the pack that installs it (as `moon:meteors`, `mercury:meteors`) |
| p2 | D5 and 3.0 | 19.1 | Whether the time is free | The wait runs down only while the rover is on this world, on its wheels and nobody's: no cinematic, quick trip, photo or run, nothing a ship or the rover's own flight has (`ctx.flight.busy`), no card in focus, some time since it was last placed. A change of world, a trip, a curtain or a placement settles a shower at once (`settle`) |
| p3 | 3.0 | 19.2 | The line the rover is driving | `sites.track(rover, dt, ...)` and `sites.aim(...)`: sites are looked for round the point the rover reaches if it holds its line, because a rock lands some seconds after it is marked |
| p4 | 5.0, D3, D25 | 19.2 | What is in the way | Of the pack's `MeteorDeps` (`src/world/meteors/index.ts`): its `fence`, which keeps a crater off everything the world has fenced, its `plants` and its own `where`. The ground's heights; one `intersectionsWithShape` for colliders; every crater, seeded or fresh (`ground.craters`, `ground.fresh`); `ctx.stream.ready` |
| p4b | 5.0 | 19.4 | What a landing moves | The rest of `MeteorDeps`: `clutter`, the names of the pebble meshes whose instances go down with a bowl's ground; `furniture`, of which a big landing sends the nearest over; `stones`, the spare instances the meteorite and what it throws out are drawn with |
| p5 | 19.2 | 19.3 | A pool of sites | `sites.search(...)`, a generator run inside the frame budget through `ctx.stream.run`; `sites.pick(rock, ...)` when a rock is marked |
| p6 | 19.3 | 19.5 and 11.0 | A big rock is marked where it will land | `mark(rock)`: `freshShape(radius, ...)` gives its depth and lip; `look.mark(...)` lays a ring of light and a column; a `'ping'` from that spot. Its streak follows (`launch`, `look.streak`) |
| p7 | 19.3 | 19.4 | A rock lands | `land(rock, rover)`, from the shower's `fixedUpdate`, in this order: what lies loose is thrown, the crater is dug, the stones are left; then the picture, the sky and the sound |
| p8 | 19.4 | 3.0 and D3 | The throw | `force.blast(...)`: one world-tagged `RoverPush`, felt when the ring of dust that runs out from the landing reaches the rover; loose bodies shoved; the nearest furniture sent over |
| p9 | 19.4 | 4.11 | The crater | `ground.dig(crater)` with a `FreshCrater` (`x`, `z`, `radius`, `depth`, `rim`), where `ground` is `ctx.terrain.of(world)`. Only a big rock digs, at most `def.dig` craters a visit, not with the parameter `craters=0` |
| p10 | 4.11 | D3 | The ground, changed | `dig` in `src/world/terrain.ts`, inside that one call: the height grid (`digBowl`), the one Rapier heightfield (`setShape`: the collider keeps its place and its handle), the drawn tiles (`redraw`, which has the cutter of `src/world/terrain/tiles.ts` cut the one to four tiles again) and the paint. `heightAt` and a wheel's ray answer for the new ground as it returns |
| p11 | 4.11 | 19.4 | Dug or refused | The boolean `dig` returns: `false`, with nothing changed, for a bowl that is not sane (`FRESH.radius`, `depth`, `rim`), too near the world's edge, or whose collider shape could not be made (the heights are put back). A refusal, or digs that prove slow (`METEORS.digSlow` in `src/world/meteors/plan.ts`), switch digging off for the visit; the showers go on without |
| p12 | 4.11 | D25 | The bowl | `fresh.push(...)` on the ground's own list and `noteFresh(world, crater)` in `src/world/terrain/fresh.ts` |
| p13 | 19.4 and 19.3 | 19.5, 10.0, 11.0 | What is seen and heard | `look.burst(...)`; `ctx.sky.flash(...)` (which says `'sky:flash'`); `ctx.cameraRig.shake`; the one-shot `'strike'` |
| p14 | 19.1 | 12.0 | The words | `'ui:readout'` while a shower is on; one `'ui:notice'` when it has passed. Once per browser, with the first crater that was really kept, that line also says that craters stay (`tellFresh`) |
| p15 | D25, 4.12, D6 | 4.12 and D6 | The newest craters, kept | `flushFresh()`, called by the terrain system's `update` a little after a dig (`freshDue`) and on `'pagehide'`: one key, `FRESH.key`, for every world, each world's entry stamped with its seed and `FRESH.epoch`. How many a world keeps is its ground's (`craters.fresh.keep`) |
| p16 | D6 and 4.12 | 4.3 | Bowls to dig again | `readFresh(world)`, asked by `src/world/terrain/spec.ts` when a ground is built: the field digs the kept bowls last of all its layers, so everything built afterwards stands on them. A kept bowl is dropped, never mended, if the world's seed or the epoch is not the one it was kept under, or if today's layout has grown over it |
| p17 | 7.0 | 4.12 | Records cleared | `'activity:records'`, heard by the terrain system: `clearFresh()` removes the key and empties every list. Bowls in a ground at that moment stay for the visit and are not written again |

The crater is the terrain's from the moment it is dug: the shower only asks. That is why the
kept craters are read, written and cleared in `src/world/terrain/fresh.ts`, whichever world's
pack is loaded, and why a ground that is built again has its kept craters without the
shower's code having a hand in it.

### Where to look

| Diagram | Files |
| --- | --- |
| (a) Start-up | `src/entry.ts`, `src/main.ts`, `src/core/boot.ts`, `src/world/terrain.ts`, `src/core/game.ts` (`Game.createRenderer`, `Game.create`, `install`, `home`, `start`), `src/ui/start.ts`, `src/core/college.ts` |
| (b) One frame | `src/core/game.ts` (`frame`, `fixedStep`, `updateAll`), `src/input/input.ts`, `src/vehicle/rover.ts`, `src/core/physics.ts`, `src/core/camera.ts`, `src/core/camera/seat.ts`, `src/core/farcull.ts`, `src/render/postfx.ts`, `src/ui/hud.ts` |
| (c) Worlds and stream | `src/core/worlds.ts`, `src/core/stream.ts`, `src/contract/stream.ts`, `src/world/terrain.ts`, `src/render/prewarm.ts`, `src/worlds/index.ts`, `src/worlds/moon/pack.ts` |
| (d) An interaction | `src/core/interactions.ts`, `src/ui/card.ts`, `src/ui/page.ts`, `src/contract/words.ts`, `src/world/dress/boards.ts`, `src/world/props.ts`, `src/world/text.ts`, `src/world/zones/projects.ts` |
| (e) Travel | `src/world/flight/index.ts` (which ship stands where, the pads, the three ways in), `src/world/flight/trip.ts` and `src/world/flight/plan.ts` (a ship's trip), `src/world/flight/solo.ts` (the rover's own flight), `src/world/space/` (open space and the hand-over between ground and globe), `src/contract/ship.ts` and `src/contract/space.ts`, `src/world/flight/store.ts`, `src/world/wormhole.ts` with `src/world/wormhole/plan.ts` and `src/contract/wormhole.ts`, `src/ui/chooser.ts`, `src/ui/map-dialog.ts`, `src/ui/index.ts` (`travel`, `transit`); for the places that follow a trip, `src/world/zones/launch.ts` and `src/world/dress/port.ts` |
| (f) An activity | `src/core/activities.ts`, `src/ui/activity.ts`, `src/ui/records.ts`, `src/world/zones/circuit.ts` (a place that runs laps) |
| (g) The passport | `src/core/passport.ts`, `src/ui/passport.ts`, `src/worlds/blackhole/pack/finale.ts` |
| (h) Audio | `src/audio/audio.ts`, `src/audio/bed.ts`, `src/contract/sound.ts`, and one file per voice under `src/audio/`; for the score, `src/audio/score.ts`, `src/audio/score/mood.ts`, `src/audio/score/compose.ts`, `src/contract/score.ts` |
| (i) The uniform | `src/render/bend.ts`, `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts`, `src/contract/edge.ts`, `src/contract/lean.ts`, `src/contract/ring.ts`, `src/contract/space.ts` (`SUNK`), `src/worlds/blackhole/pack/tide.ts` |
| (j) Quality | `src/core/quality.ts`, `src/core/game.ts` (`measure`, `bind`), `src/core/stream.ts` (`reachNow`), `src/render/postfx.ts` |
| (k) A ghost | `src/core/ghosts.ts`, `src/core/ghosts/recorder.ts`, `src/core/ghosts/replay.ts`, `src/core/ghosts/store.ts`, `src/core/ghosts/codec.ts`, `src/contract/ghost.ts` |
| (l) The outfit | `src/core/outfit.ts`, `src/vehicle/outfit.ts`, `src/ui/outfit.ts`, `src/contract/outfit.ts` |
| (m) The Grand Tour | `src/core/tour.ts`, `src/core/tour/route.ts`, `src/core/tour/ghost.ts`, `src/core/tour/dial.ts`, `src/core/tour/store.ts`, `src/ui/tour.ts`, `src/contract/tour.ts` |
| (n) The checklist | `src/core/checklist.ts`, `src/contract/checklist.ts`, `src/worlds/ceres/pack/checklist.ts`, `src/ui/checklist.ts`, `src/core/college.ts` |
| (o) Planting | `src/core/marks.ts`, `src/world/mark.ts`, `src/world/mark/collars.ts`, `src/ui/mark.ts`, `src/contract/mark.ts`, `src/world/life/plants/layers.ts` |
| (p) A meteor shower | `src/world/meteors/index.ts` and the files beside it, `src/world/terrain.ts` (`dig`), `src/world/terrain/tiles.ts`, `src/world/terrain/fresh.ts`, `src/contract/meteors.ts`, `src/worlds/moon/showers.ts` |

---

## 5. Reading a flow back to the code

A short method for finding the code behind any arrow in this document.

1. If the table names an event, search for it in quotes. `emit('name'` finds where it is
   sent; `on('name'` finds every listener. The comment on the event in `GameEvents`
   (`src/types.ts`) says who may send it and who listens.
2. If the table names a call on `ctx`, the interface in `src/types.ts` (`WorldsApi`,
   `StreamApi` in `src/contract/stream.ts`, `RoverApi` and so on) documents it, and the
   factory that fills the slot implements it.
3. If the table names a live object, search for assignments to the property. Each has one
   writing module, the process the arrow starts from (the table of writers of `ctx.state` is
   in section 1.5). `BEND` has three writers by design, each with its own range of floats, and
   `SUNK` has one (section 4.9).
4. If the table names a keeper (`passport`, `outfit`, `tour`, `checklist`, `marks`), search
   for `.onChange(` on it: that finds everyone who is told of a change. No event is sent.
5. If the table names a storage key, the file named beside it in section 2 is the only one
   that reads or writes it (but for `src/core/migrate.ts`, which moves an older save to that
   name before anything has read it). Where the key's name is a constant, search for the
   constant, not for the string.
6. In a running build, `window.__zemanister` (`exposeDebugApi` in `src/core/game.ts`) shows most
   stores live: `state()` for the flags, the worlds, the stream, the edge and the records;
   `order` for the update order; `systems` for every installed system by name. Many systems
   have a `debug` object of their own there, described in the header of their file:
   `systems.flight.debug`, `systems.ghosts.debug`, `systems.outfit.debug`,
   `systems.tour.debug`, `systems.mark.debug`, `systems.ring.debug`, `systems.audio.debug`.
