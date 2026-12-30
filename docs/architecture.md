# Architecture: how the project is made

This document explains how Zemanister is put together: what it is built with, what lives in which folder, how the page starts, the one object every module is handed (the game context), the contracts that keep the modules apart, how a world is split into data and code, and then the subsystems one by one: rendering, physics and the rover, the camera, input, audio and the interface. Last comes travel between the worlds, which is played and leans on all of them.

It is one of several reference documents in this folder. Each of the others has its own scope, and this document links to them instead of repeating them:

| File | What it holds |
| --- | --- |
| [data-model.md](data-model.md) | Entity-relationship diagrams: the content model, the world model, the runtime model, what is saved in the browser, the catalogue of events |
| [data-flow.md](data-flow.md) | Data flow diagrams: context, level 1, and a level 2 diagram for each main process |
| [flows.md](flows.md) | Behaviour over time: sequences and state machines (boot, the frame, driving, travel, activities, the black hole) |
| [worlds.md](worlds.md) | The thirteen worlds, one by one |
| [development.md](development.md) | Running, building, testing, the debug API, URL parameters, recipes for adding things, conventions |

## How to read this document

- Files are named by their path from the repository root (`src/core/game.ts`). Types, functions, constants, events and URL parameters are spelled exactly as in the code.
- Tuning numbers change often, so they are not quoted here. Where a number matters, the constant and its file are named (`STREAM.budget` in `src/contract/stream.ts`).
- The code carries long header comments in almost every file. They say why a thing is the way it is; this document says where things are and how they fit. When the two disagree, the code is right.
- Some older comments in the code still speak of "eleven worlds". There are thirteen: the tuple `WORLD_IDS` in `src/contract/ids.ts` is the authority.
- A few names in the code are older than what they name. The project was first called Outpost: the code's own names begin with `zemanister` now (`window.__zemanister`, the `[zemanister]` prefix of console messages, the `zemanister.` storage keys), but the three environment variables `OUTPOST_TEST`, `OUTPOST_PORT` and `OUTPOST_HOSTS` and the package name in `package.json` were left as they were. And there was once a single rocket: the folder `src/world/rocket`, the constant `ROCKET` and the events `rocket:stage` and `rocket:pad` are now the Moon lander's and the two ships'.
- Diagrams are Mermaid flowcharts, plus one state diagram. In a flowchart a box is a module, an object or a step, and a box with a titled frame round it is a layer or a group. What an arrow means is said in the line above each diagram (usually "creates", "calls" or "imports"). In the state diagram a rounded box is a state and an arrow is a change of state, labelled with what causes it.

### Terms used throughout

| Term | Meaning |
| --- | --- |
| System | A module with a life cycle the frame loop drives: an object with optional `update`, `fixedUpdate` and `dispose` (the `System` interface in `src/types.ts`). Made by a factory `createX(ctx)`. |
| Game context | The one object handed to every factory: the renderer, the scene, the event bus, the shared services and the slots of the main systems (`GameContext` in `src/types.ts`). Called `ctx` everywhere. |
| World | One of the thirteen small grounds the rover can drive on. All thirteen live in one scene and one physics world, each round its own centre. |
| World data (def) | A plain object that describes a world before any of its code exists: a `WorldDef` in `src/worlds/<id>/def.ts`. Always loaded. |
| Pack | A world's code: the default export of `src/worlds/<id>/pack.ts` (a `WorldPack`), fetched and built the first time the visitor goes there. |
| Zone | A place declared in a world's data (`ZoneDef`): a level disc of ground with a name, a spawn point and a colour. |
| Port | The zone of a world in which its pad lies: its landing place, where a ship stands. |
| Ship, lander, liner | The two ships a rover drives into. The Moon lander (`'lander'` in the code, built under `src/world/rocket`) stands on the home world's pad; the Mars ship (`'liner'`, built under `src/world/liner`) stands on every other. |
| Site | A place as the loader sees it: something a pack declares and the core builds when it is needed (`SiteDef`, `SiteHandle`). Usually a zone, sometimes a place that is no zone (a settlement). |
| Stream, layer, cell | The stream is the core service that builds things in the background inside a time budget per frame. A layer is one kind of dressing on one world (plants, rocks). A cell is one square of a world's ground; layers are built cell by cell round the rover. |
| Field world, world of decks | The two kinds of ground a world's data describes whole. A field world is a disc of heightfield terrain. A world of decks (the code also says platforms) is flat slabs declared as data, with nothing between them. A third kind, `'custom'`, is ground a pack lays itself: the Wheel's. |
| Ring | A world whose land is a level strip, long from north to south, which the picture rolls up into a wheel that is driven on from inside. There is one, the Wheel (`RING` in `src/contract/ring.ts`). |
| Curve rim, carry | A field world whose rim is of kind `'curve'` has no wall: the rover drives out past the radius, the picture is drawn as a small planet, and the rover is moved unseen to the far side. That move is the carry. A ring has the same move at each end of its strip, one length along it. |
| Bend, lean, roll | Three changes made to the picture only, in the vertex stage of every shader: the bend draws ground lower the further off it is (the curve of a small planet); the lean draws tall things tipped towards an axis (round the black hole); the roll draws a ring's strip rolled round an axis overhead. |
| Trip | A journey between two worlds that is played, with the rover in the visitor's hands throughout: in a ship, or the rover flying itself. A quick trip from the map is not one: it moves the rover behind a curtain. |
| Carried | Moved without being placed: by a lift, with a ship, or by flying. The rover keeps its heading, speed and float, nothing cuts, and a change of world made that way says `carried`. The opposite is a placement (`rover.teleport`, a respawn). |
| Swap height, globe | The height over a world at which its ground leaves the picture and a globe of it in the sky takes its place (`swapHeight` in `src/contract/space.ts`). |
| Kit | The shared builders under `src/world` that places are made from: props, materials, text, the dress kit, the life kit. |
| Curtain | A full-screen fade the interface draws. It hides a wait (a quick trip, a trip cut short) or covers a change of picture with light (a wormhole's flood, the glow as ground and globe change places). |
| Loading card | The progress bar and label on the start screen while the home world is built. |
| Page view | The whole portfolio as an ordinary scrollable page: the accessible alternative to driving and the fallback when the 3D world cannot start. |

---

## 1. What Zemanister is, and what it is built with

Zemanister is a personal portfolio made as a small driving game that runs entirely in the browser. A visitor drives a rover on thirteen small worlds: the Moon (the home world, where an ordinary visit starts), the Wheel, Mars, Mercury, Venus, Earth, Jupiter, Saturn, Uranus, Neptune, Pluto, Ceres and a black hole.

There are three ways from one world to another, and a fourth between two of them:

- **By ship.** Two ships that the rover drives into. The Moon lander stands on the Moon's pad, where the visitor first stacks it section by section. The Mars ship stands on every other world's pad once the lander is complete. A trip is played from inside, leg by leg, and above the Moon the two ships dock and the rover crosses from one to the other.
- **The rover flies itself**, from a launch plate that lies beside the pad of whichever world it is on. This needs no ship and is open from the first minute.
- **A quick trip from the map**, behind a curtain, to any world the visitor has landed on before. Two worlds can be reached this way from the first visit on: the black hole and Ceres (their data says `open: true`).
- **A wormhole** joins Saturn and the black hole, both ways.

Places on the worlds show the owner's portfolio (projects, skills, experience, contact), one chapter about the owner per world, and a college application. Round them are activities with records and medals and the ghosts of the visitor's best runs, a passport with one stamp per world (the stamps earn the rover its paints and fittings), a Grand Tour timed over every world, a generated score under each world's sound, seeds the visitor plants that grow between visits, a photo mode, a view from the rover's own seat, and a companion creature that travels with the rover. Everything the 3D world says is also available as the page view.

Every model, texture and sound is made in code. The game runs locally. The optional metrics endpoint is described in [hosting.md](hosting.md). Dynamic imports bring in world packs as needed and the project demos, journal, garage and studio panels when opened. The review aids behind `?gallery`, `?rocketlab`, `?lifelab`, `?soundlab` and `?streamlab` load the same way. The browser's `localStorage` keeps progress and preferences (see [data-model.md](data-model.md)), including the rover setup, the visitor's music loop and the photos they choose to keep.

### The stack

| Concern | Choice | Where it shows |
| --- | --- | --- |
| Language | TypeScript, `strict`, checked but not emitted (`noEmit`), module resolution `bundler`, target ES2022 | `tsconfig.json` |
| Build and dev server | Vite | `scripts/site.config.ts`, `vite.config.ts`, the scripts in `package.json` |
| 3D rendering | three.js (the `three` package) on WebGL | `src/core/game.ts`, `src/render` |
| Physics | Rapier (`@dimforge/rapier3d-compat`). The production build serves its WebAssembly as a separate asset | `src/core/boot.ts`, `src/core/physics.ts`, `scripts/physics-build.ts` |
| Fonts | Two variable fonts bundled through `@fontsource-variable/space-grotesk` and `@fontsource-variable/jetbrains-mono`, so no font is fetched from another host | `src/entry.ts`, `src/main.ts`, `FONTS` in `src/config.ts` |
| Audio | The Web Audio API; every sound is synthesised, there are no audio files | `src/audio` |
| Interface | Plain DOM elements and CSS, no framework | `src/ui`, helpers in `src/ui/dom.ts` |
| Automated checks | Node scripts that drive headless Chrome through `playwright-core` | `scripts/` |

The npm commands in [development.md](development.md) use `scripts/site.config.ts` to extend the game configuration. It generates the static portfolio, project pages, résumé, sitemap and game metadata at build time. These pages work without loading the game. See [hosting.md](hosting.md).

`vite.config.ts` does four things worth knowing. It sets a relative `base`, so the built site works from any path. It sets the build target to `es2022`. When `OUTPOST_TEST` is `1` it starts a test server on the port named by `OUTPOST_PORT`, with `strictPort`, its own dependency cache directory and hot reload switched off, so that a file saved elsewhere cannot reload the page in the middle of a scripted run. And it tells the dev and preview servers which host names besides localhost they may answer to (`allowedHosts`); `OUTPOST_HOSTS`, a comma-separated list, adds to them.

`index.html` is the game entry point. It includes the canvas `#scene` and interface root `#ui`.
The interface adopts the existing `#boot` start screen in place so its heading paints once.
The name, role, tagline and portfolio links are part of the initial HTML. With JavaScript off,
the loading indicator is hidden and the links still work. `src/entry.ts` handles legacy written
links before importing `src/main.ts` for visits to the game.

In this document `#scene`, `#ui` and `#boot` mean those three elements.

### Conventions every module codes against

These are written at the top of `src/types.ts`:

- Units are metres, seconds and radians. `+Y` is up, the ground is the XZ plane, north is `-Z`.
- A heading is a rotation about `+Y`. Heading 0 faces `-Z`; a positive heading turns left. The rover's own axes are forward `-Z`, right `+X`, up `+Y`.
- A module is a factory `createX(ctx)` that returns a `System`. Factories may be async, must not throw, and clean up in `dispose`.
- Code that runs every frame must not allocate.

### Where to look

- `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`
- `src/types.ts` (the header comment: conventions and the rules for worlds)
- `src/config.ts` (`CONFIG`, `FONTS`, `ROCKET`, and the re-exports of the world data and of the two ships' measures, `LANDER` and `LINER`)

---

## 2. The repository, folder by folder

### Top level

| Path | What it is |
| --- | --- |
| `index.html` | The static page: canvas, interface root, loading shell, the module script |
| `package.json` | Dependencies and the six scripts |
| `vite.config.ts` | Build and dev-server settings, the test-server mode |
| `tsconfig.json` | Compiler settings; only `src` is included |
| `public/` | Files served as they are. It holds one file, `public/favicon.svg` |
| `scripts/` | Node scripts for automated checks: a harness, a lap that measures what the worlds cost, two checks of the seams where a rover is carried round, and one check for each larger feature (below) |
| `src/` | All of the application |

### The folders of `src/`

| Folder | What it is for | Most important files |
| --- | --- | --- |
| `src` (top) | The entry point and the three files everything shares | `src/main.ts` (the boot sequence), `src/config.ts` (cross-module constants and re-exports), `src/content.ts` (everything personal: `CONTENT`), `src/types.ts` (the shared types: `GameContext`, `System`, the API of every service, `GameEvents`) |
| `src/contract` | The agreements between subsystems, as types, a few constants and pure functions. Leaf modules: they import nothing at run time | `src/contract/ids.ts`, `src/contract/world.ts`, `src/contract/ground.ts`, `src/contract/stream.ts`, `src/contract/edge.ts` and twenty more (see [section 5](#5-the-contracts)) |
| `src/core` | The game itself, the services that exist from the first moment, and the features that belong to no world | `src/core/game.ts` (the `Game` class: context, update order, frame loop, debug API), `src/core/events.ts` (`EventBus`), `src/core/physics.ts`, `src/core/worlds.ts` (the world loader and sites), `src/core/stream.ts` (background building), `src/core/quality.ts`, `src/core/interactions.ts`, `src/core/activities.ts`, `src/core/breakables.ts`, `src/core/passport.ts`, `src/core/college.ts`, `src/core/camera.ts`, `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts`, `src/core/farcull.ts`, `src/core/ghosts.ts`, `src/core/outfit.ts`, `src/core/tour.ts`, `src/core/checklist.ts`, `src/core/marks.ts`, `src/core/migrate.ts` |
| `src/core/camera` | Parts of the camera rig | `src/core/camera/seat.ts` (the view from the rover's own eye), `src/core/camera/occlusion.ts`, `src/core/camera/orbit-input.ts`, `src/core/camera/shake.ts` |
| `src/core/stream` | Parts of the stream | `src/core/stream/cells.ts` (grid arithmetic and seeds), `src/core/stream/pool.ts` (pooled instancing), `src/core/stream/lab.ts` (a test layer and the pattern for writing one) |
| `src/core/ghosts` | Parts of the ghost system | `src/core/ghosts/recorder.ts`, `src/core/ghosts/replay.ts`, `src/core/ghosts/codec.ts`, `src/core/ghosts/store.ts` |
| `src/core/tour` | Parts of the Grand Tour | `src/core/tour/dial.ts` (the ring of lights at a landing place), `src/core/tour/route.ts` (the suggested order), `src/core/tour/ghost.ts`, `src/core/tour/store.ts` |
| `src/render` | What is done to the picture outside any one system | `src/render/postfx.ts` (the post chain), `src/render/bloom.ts`, `src/render/bend.ts` (the shared uniform), `src/render/prewarm.ts` (compiling ahead of the first draw), `src/render/tonemap.ts` |
| `src/input` | Keyboard, gamepad and touch folded into one control state | `src/input/input.ts`, `src/input/keyboard.ts`, `src/input/gamepad.ts`, `src/input/touch.ts` with `src/input/touch.css`, `src/input/shared.ts` |
| `src/audio` | Every sound, synthesised | `src/audio/audio.ts` (the system), `src/audio/graph.ts` (buses and the output chain), and one file per kind of sound (see [section 12](#12-audio)) |
| `src/ui` | The interface: every DOM element over the canvas | `src/ui/index.ts` (`createUI`: who owns the screen), and one file per piece (see [section 13](#13-the-interface)) |
| `src/ui/styles` | The stylesheets, one per part of the interface | `src/ui/styles/base.css`, `src/ui/styles/hud.css`, `src/ui/styles/overlay.css`, `src/ui/styles/page.css` and eleven more |
| `src/vehicle` | The rover | `src/vehicle/rover.ts` (physics and behaviour), `src/vehicle/tuning.ts` (its numbers), `src/vehicle/mesh.ts` (its model), `src/vehicle/effects.ts` (dust, tracks, wake, contact shadow), `src/vehicle/outfit.ts` (what it wears, drawn inside the model's own meshes) |
| `src/world` | The shared building blocks worlds are made from, the systems every world shares, and travel between the worlds | `src/world/terrain.ts`, `src/world/sky.ts`, `src/world/water.ts`, `src/world/scatter.ts`, `src/world/companion.ts`, `src/world/mark.ts`, `src/world/wormhole.ts`, `src/world/props.ts`, `src/world/materials.ts`, `src/world/text.ts`, and a folder per part, among them `src/world/flight`, `src/world/space`, `src/world/rocket` and `src/world/liner` (see [section 7](#7-the-shared-building-blocks-under-srcworld) and [section 14](#14-travel-between-the-worlds)) |
| `src/worlds` | The thirteen worlds: data that is always loaded, and one pack each that is loaded on arrival | `src/worlds/index.ts` (`WORLDS`, `worldAt`, `zoneById`, `WORLD_PACKS`), `src/worlds/layout.ts` (`CENTERS`, `SUN`), `src/worlds/check.ts` (`checkWorlds`), `src/worlds/palette.ts` (`PALETTE`), `src/worlds/rocket.ts` and `src/worlds/liner.ts` (the two ships' measures), and one folder per world (see [section 6](#6-worlds-data-packs-loading-and-streaming)) |

### `scripts/` and `public/`

| File | What it does |
| --- | --- |
| `scripts/shot.mjs` | Opens the running game in headless Chrome, optionally runs a list of actions (hold keys, press, click, drag, evaluate JavaScript, print `window.__zemanister.state()`), takes screenshots and reports console errors |
| `scripts/perf.mjs` | The perf lap: drives every world at boost across its open ground, samples every frame, and fails when a budget of the streaming rules is broken. What a frame may cost is `src/contract/budget.ts`, of which the script keeps a copy by hand |
| `scripts/seam.mjs` | Drives over the horizon of a world with a curve rim one fixed step at a time, through the carry and back, and fails when the carry can be told from the steps before it |
| `scripts/ring.mjs` | The same for the Wheel: the roll of the picture, the seam where the strip's two ends meet, the spin, and the ways a craft leaves the ring and comes back |
| `scripts/ships.mjs`, `scripts/solo.mjs`, `scripts/wormhole.mjs` | Travel: the two ships and the played trip, the rover's own flight, the wormhole |
| `scripts/ghost.mjs`, `scripts/outfit.mjs`, `scripts/tour.mjs`, `scripts/cockpit.mjs`, `scripts/music.mjs`, `scripts/mark.mjs`, `scripts/meteors.mjs`, `scripts/checklist.mjs` | The features whose system or keeper lives outside any pack: ghosts, the rover's outfit, the Grand Tour, the view from the seat, the score, planting, meteor showers, the reader's checklist on the college link |
| `scripts/lens.mjs`, `scripts/dock.mjs`, `scripts/orbit.mjs`, `scripts/finale.mjs`, `scripts/message.mjs`, `scripts/wave.mjs`, `scripts/hop.mjs`, `scripts/workshop.mjs` | One place each: five at the black hole, Earth's wave, and Ceres's stair of rocks and its workshop |
| `public/favicon.svg` | The only static asset of the site |

Every script drives a running dev server through the debug API the game exposes as `window.__zemanister` (`exposeDebugApi` in `src/core/game.ts`), and most also read the `debug` object of the system they check (`window.__zemanister.systems['<name>'].debug`). Each check fails when an expectation is not met; the harness, `scripts/shot.mjs`, fails only on a page error or when it could not do what it was asked. Their options and the API are described in [development.md](development.md).

### How the folders depend on each other

The diagram below shows the layers of the code. An arrow from A to B means "A imports or creates B". Every module also imports its types from `src/types.ts`, which is left without arrows for that reason.

```mermaid
flowchart TD
  subgraph entry_layer["Entry"]
    html["index.html"]
    main["src/main.ts"]
  end
  subgraph ui_layer["Interface, plain DOM"]
    ui["src/ui"]
  end
  subgraph core_layer["Core"]
    game["src/core/game.ts<br/>Game, the context, the frame loop"]
    services["Core services<br/>events, physics, worlds, stream, quality,<br/>interactions, activities, breakables, passport"]
    picture["Picture systems<br/>camera with its seat, edge, lean, ring, farcull"]
    features["Features of no one world<br/>ghosts, outfit, tour,<br/>and the keepers checklist and marks"]
  end
  subgraph shared_layer["Shared systems"]
    input["src/input"]
    vehicle["src/vehicle"]
    audio["src/audio"]
    render["src/render"]
    world["src/world<br/>terrain, sky, water, companion, mark, meteors, kits"]
    travel["Travel, also under src/world<br/>flight, space, rocket, liner, wormhole"]
  end
  subgraph pack_layer["World code"]
    homepack["src/worlds/moon/pack.ts<br/>imported statically, built at start"]
    packs["The other twelve packs<br/>dynamic imports listed in WORLD_PACKS"]
  end
  subgraph data_layer["Data and contracts, always loaded"]
    config["src/config.ts"]
    defs["World data<br/>src/worlds, one folder per world"]
    contract["src/contract"]
    content["src/content.ts"]
    types["src/types.ts"]
  end
  html --> main
  main --> game
  main --> ui
  main --> input
  main --> vehicle
  main --> audio
  main --> render
  main --> world
  main -->|"builds the two ships, the space and the flight"| travel
  main --> homepack
  main --> picture
  main --> features
  game --> services
  game --> picture
  game --> content
  services -->|"worlds.load fetches"| packs
  picture --> render
  homepack --> world
  packs --> world
  packs -->|"two packs install the wormhole"| travel
  travel --> world
  ui --> config
  ui --> content
  ui --> features
  services --> config
  picture --> config
  features --> config
  input --> config
  world --> config
  travel --> config
  vehicle --> config
  audio --> config
  render --> contract
  config --> defs
  config --> contract
  defs --> contract
```

The diagram shows the main lines only. `src/main.ts` reaches the core three times: it creates the `Game`; it imports the factories of the camera rig, the edge, the lean and the ring itself and installs them after the rover (`src/core/game.ts` creates only the far-cull of that group); and it installs the ghosts, the outfit and the tour in the same way. It is also where travel is put together: it builds the two ships, the space and the pad effects and hands them, with the factory of the rover's own flight, to `createFlight` (a `FlightKit`, `src/contract/ship.ts`), so that the flight is handed its parts and reaches into none of their folders (see [section 14](#14-travel-between-the-worlds)).

Two kinds of import cut across the layers, and both are small:

- **Others import a few things from the core by name.** The `edge` state of `src/core/edge.ts` (the sky, the rover's effects, the audio, the HUD, the companion and a few packs), and `claimFlat` beside it (Ceres's workshop); `formatResult` and `medalFor` from `src/core/activities.ts`; the keepers that need no game, each a module-level object: `passport` (`src/core/passport.ts`), `tour` (`src/core/tour.ts`), `outfit` (`src/core/outfit.ts`), `marks` (`src/core/marks.ts`) and `checklist` (`src/core/checklist.ts`), which the interface reads, and with it the companion (`passport`, `marks`), the mark system (`marks`), the rover's own flight and the Mars ship's boards (`passport`), the black hole's pack (`passport`, `tour`), the Moon's projects place (`tour`) and Ceres's pack (`checklist`); the college link's helpers in `src/core/college.ts` (the interface, Ceres's pack); `createOrbitInput` from `src/core/camera/orbit-input.ts` (photo mode); `claimLean` and the `lean` state from `src/core/lean.ts` (the black hole's pack); `ghostsShown` from `src/core/ghosts/store.ts` (the two older ghosts, of the Moon's circuit and of Mars's canyon); and the cell and pool helpers of `src/core/stream`, which the dress kit's rock field (`src/world/dress/rocks.ts`) builds with and the plants' layers follow.
- **The core imports a few things from the layers below it.** `src/render/bend.ts` (the game, the edge, the lean and the ring); the rover's `TUNING` and `src/world/breakage.ts` (both in `src/core/breakables.ts`); `TUNING` again and `buildSelfPositions` of the rover's model (the seat); `glow` from `src/world/materials.ts` and `makeHalo` from `src/world/props.ts` (the tour's ring of lights and its ghost); `mat` from `src/world/materials.ts` (the stream's test layer); and `bugSummary` from the bug hunt's store, `src/world/zones/bughunt/store.ts` (the game, for the debug API).

Three import rules hold this shape together. They are written in the headers of `src/config.ts`, `src/worlds/index.ts` and the contract files:

1. Nothing under `src/contract` imports anything at run time. Its files import only types: from each other, from `src/types.ts` and from `src/content.ts`, and, in `src/contract/ship.ts` alone, from three.js, the physics engine and `src/world/rocket/pad-effects.ts`.
2. A world's data files (`src/worlds/<id>/def.ts` and the aspect files beside it) may not import `src/config.ts`, three.js, the physics engine or any system at run time. `src/config.ts` imports them and re-exports them, and the page view reads them where there is no WebGL at all; a cycle through config would hand someone an undefined table.
3. A world's pack (`src/worlds/<id>/pack.ts`), and whatever only it imports, is the one exception: it is code and may import anything. So no data file may import it, and a pack is reached only through the dynamic imports in `WORLD_PACKS`, or, for the home world, from `src/main.ts`. (A few small store modules sit in pack folders, import no engine code, and only read and write what their world keeps in `localStorage`. They are imported statically where progress must be known without loading the world: `src/core/game.ts` imports three of them for the debug API, and `src/core/checklist.ts` the same three for the reader's checklist.)

One import is a known exception to this shape. `src/worlds/check.ts` takes one plain number, `CRATER_REACH`, from `src/world/terrain/craters.ts`, which closes a ring of imports through `src/config.ts`. The headers of `src/worlds/check.ts` and `src/config.ts` say why the ring holds, and that nothing more may be added to it.

### Where to look

- `src/main.ts` (what is imported at boot, and the `FlightKit` it composes)
- `src/config.ts` (header: what is defined there and what is only re-exported)
- `src/worlds/index.ts` (header: the import rules for world data and packs)

---

## 3. Start-up: from `index.html` to the first frame

This section says what is created, and in what order. The timing of it (what the visitor sees when) is drawn as a sequence in [flows.md](flows.md).

### The boot sequence

`index.html` paints the start screen. For game visits, `src/entry.ts` starts loading Rapier when the browser exposes WebGL 2 and imports `src/main.ts` in parallel. The diagram follows `boot()` from there.

Storage names are migrated before `boot()`. The first import of `src/main.ts` is `src/core/migrate.ts`, which runs as it is loaded, before anything has read the browser's storage. It moves every value a visitor's browser saved under the project's old `outpost.` names to the same name beginning with `zemanister.`, which is what the code reads now, unless something is already kept there, and takes the old name away. It goes through `localStorage` and `sessionStorage`, and it never throws: where storage is forbidden nothing is moved, and a value that could not be moved stays under its old name. What is kept under which key is in [data-model.md](data-model.md), section 4.

```mermaid
flowchart TD
  b1["index.html paints the shell and entry.ts imports main.ts"]
  bm["src/core/migrate.ts runs, as the first import"]
  b2["boot() finds the canvas and reads the URL parameters"]
  b3["adoptCollegeLink(params)"]
  renderer["Game.createRenderer(canvas)"]
  b4["Game.create(renderer, params)"]
  ground["prepareHomeTerrain(renderer)"]
  joined["Game created and Moon terrain prepared"]
  bfail["showUnsupported, the page view stands in"]
  b5["game.add of the interface, createUI(ctx)"]
  b6["Wait for the fonts"]
  fonts["loadFonts()"]
  b7["game.setTotalSteps, then install input, sky, terrain, water"]
  pipeline["Install the render pipeline<br/>Start shader compilation where parallel linking is available"]
  b7f["install flight, handed the two ships, the space,<br/>the pad effects and the factory of the rover's own flight"]
  b8["game.home(MOON_PACK)"]
  b9["install rover, camera, edge, lean, ring, audio"]
  b9f["install ghosts, companion, mark, outfit, tour<br/>then register tools"]
  b10["Review aids, only when their URL parameter is present"]
  b12["startAt, only with a zone parameter or on the college link"]
  b13["game.start() adds interactions, breakables, farcull and starts the loop"]
  b14["First frames drawn, then the ready event"]
  b15["The visitor presses Start, the start event"]
  b1 --> bm
  bm --> b2
  b2 --> b3
  b3 --> renderer
  renderer --> b4
  renderer --> ground
  renderer -->|"throws"| bfail
  ground -->|"fails"| bfail
  ground --> joined
  b3 --> fonts
  fonts --> b6
  b4 -->|"throws"| bfail
  b4 --> joined
  joined --> b5
  b5 --> b6
  b6 --> b7
  b7 --> pipeline
  pipeline --> b7f
  b7f --> b8
  b8 --> b9
  b9 --> b9f
  b9f --> b10
  b10 --> b12
  b12 --> b13
  b13 --> b14
  b14 --> b15
```

Step by step:

1. **The college link.** `adoptCollegeLink` (`src/core/college.ts`) looks for `?for=college` or the fragment `#college` and, if it finds either, writes it into the parameters the game is created with. Unless the address already has a `rocket` parameter it also sets that one to the full count of the Moon lander's sections, so the visit starts with the lander complete: only then does the Mars ship stand on the pad of the world the rover is put on, and an unfinished lander would leave the reader with an empty pad. It runs before the game is made because the game reads those parameters. Nothing is stored: from then on `isCollegeVisit(ctx.params)` is how anyone asks.
2. **Renderer, game and terrain.** `Game.createRenderer(canvas)` installs the bend and creates the WebGL renderer. Then `Game.create(renderer, params)` assembles the context while `prepareHomeTerrain(renderer)` builds the Moon’s height grid, paint and tiles. `Physics.create` awaits the shared `loadEngine()` promise. If renderer creation, game creation or terrain preparation fails, `boot()` calls `showUnsupported` in `src/ui/index.ts` to show the written page with a notice.
3. **The interface first.** `createUI(ctx)` is added before any world system so that it can show loading progress. For that reason nothing in `src/ui` may touch a slot that is filled later (`ctx.input`, `ctx.sky`, `ctx.terrain`, `ctx.water`, `ctx.flight`, `ctx.rover`, `ctx.cameraRig`, `ctx.audio`) before the `ready` event; the rule is written on `GameContext` in `src/types.ts`.
4. **Fonts.** `loadFonts()` starts alongside game creation, overlapping the physics download and initialization. World installation waits for the bundled fonts (with a time limit) because text inside the world is drawn onto canvases.
5. **The installs.** `game.setTotalSteps` tells the loading card how many steps will follow, and then the systems are installed one at a time (the table below).
6. **The post chain.** After water and before flight, `boot` installs the pipeline from `createPostFX(ctx)`. With `KHR_parallel_shader_compile`, it starts compiling sky, terrain and water shaders while the ships and places are built. If pipeline creation fails, the game draws straight to the canvas.
7. **The home pack.** After flight, `game.home(MOON_PACK)` builds the Moon's pack at the point in the update order where every world's systems belong.
8. **Test hooks.** `?zone=` with the id of a zone (and the college link, which names the zone `COLLEGE_ZONE`) starts the visit at another place: `startAt` loads that place's world, builds the place and the dressing round it, and teleports the rover, all behind the loading card. `?cam` pins the camera and `?mute` silences the visit. The full list of URL parameters is in [development.md](development.md).
9. **`game.start()`** adds the last three systems and starts the frame loop with `requestAnimationFrame`.

### Inside `Game.create`

The diagram shows what `Game.create` makes, in order; an arrow means "then".

```mermaid
flowchart TD
  c1["EventBus for GameEvents"]
  c2["Flags from the browser and the URL<br/>isTouch, reducedMotion, debug"]
  c3["Quality, the tier and its settings"]
  c4["Apply the quality tier to the renderer’s shadows"]
  c5["Scene and PerspectiveCamera"]
  c6["Physics.create awaits loadEngine()"]
  c7["Interactions"]
  c8["createActivities, registers ALL_ACTIVITIES"]
  c9["createWorlds, one empty group per world in the scene"]
  c10["createBreakables"]
  c11["createStream"]
  c12["The context object and the Game"]
  c13["attach calls for interactions, breakables, stream, worlds"]
  c14["game.add of activities and of the passport"]
  c15["bind, resize, exposeDebugApi, checkWorlds in dev or debug"]
  c1 --> c2
  c2 --> c3
  c3 --> c4
  c4 --> c5
  c5 --> c6
  c6 --> c7
  c7 --> c8
  c8 --> c9
  c9 --> c10
  c10 --> c11
  c11 --> c12
  c12 --> c13
  c13 --> c14
  c14 --> c15
```

Points that are easy to miss:

- `installBend()` (`src/render/bend.ts`) must run before the first material is compiled, because it changes three.js's shader library (see [section 8](#8-rendering)).
- Every world's activities are registered from data (`ALL_ACTIVITIES`), so records and medals show for worlds whose code has never been loaded.
- `createWorlds` adds one group per world to the scene straight away. Only the home world's group is visible; the others are empty until their world is loaded. Straight after it, `physics.setRoots` hands the physics the loader's `parentOf`, so that the object of every loose body hangs under the group of the world it stands on.
- The services that were created before the context existed are given it afterwards through an `attach` method. The world loader is also handed an `Engine` (`src/core/worlds.ts`): the few things it needs from the game, such as placing a system in the update order and speaking through the loading card.
- `?skip=` is read here, into the set of install names to leave out.
- `bind` subscribes the game to `start`, `pause`, `quality:change` and `world:change` (on which it clears `ctx.state.inspecting`), to the window's `resize` and `orientationchange`, and to the document's `visibilitychange` (so that a tab coming back does not cause one huge step or count against the quality tier). `checkWorlds` runs only on a dev server or with `?debug`, and prints each problem it finds in the world data as a console warning.

### What "install" means

`Game.install(name, label, factory, options)` is how a system joins the game behind the loading card. It:

1. emits `load:progress` with the fraction of steps done and the `label`, and yields for input and paint after `PAINT_EVERY` (so the loading card repaints on a slow machine without costing a frame per step on a fast one);
2. skips the step if `?skip=` names it (never for a system that fills a context slot);
3. calls the factory with the context (or, for a review aid that belongs to one world, with that world's context);
4. writes the result into its context slot, if it has one, and for the terrain also tells the physics where the ground is (`physics.setGround`);
5. appends the system to the update order.

A factory that throws is logged, its name is added to `game.failures`, and boot goes on: one broken module cannot blank the page. Its slot stays undefined, which is why optional slots are guarded (`ctx.flight?.`).

`Game.add(name, system)` appends a system that is already built to the update order: no loading step, no factory, no slot. The interface, the activities, the passport and the three systems of `game.start()` join this way.

A pack does the same for its own systems through `host.install` (see [section 6](#6-worlds-data-packs-loading-and-streaming)).

### The loading card and its steps

The loading card is part of the `#boot` shell in `index.html`, adopted by `src/ui/start.ts`. It listens to `load:progress` and shows the label and the percentage. `src/main.ts` installs sixteen systems of its own and the home pack declares how many steps it adds (`MOON_PACK.steps`), so the total is `16 + MOON_PACK.steps`.

| Order | Name | Label on the card | Factory | Context slot |
| --- | --- | --- | --- | --- |
| 1 | `input` | Wiring the controls | `createInput` | `ctx.input` |
| 2 | `sky` | Lighting the sky | `createSky` | `ctx.sky` |
| 3 | `terrain` | Shaping the regolith | `createTerrain(ctx, ground)` | `ctx.terrain` |
| 4 | `water` | Filling the lake | `createWater` | `ctx.water` |
| 5 | `flight` | Fuelling the ships | `createFlight`, handed a `FlightKit` | `ctx.flight` |
| then | the home pack | the pack's own labels | `MOON_PACK.build` | none |
| 6 | `rover` | Assembling the rover | `createRover` | `ctx.rover` |
| 7 | `camera` | Pointing the camera | `createCameraRig` | `ctx.cameraRig` |
| 8 | `edge` | Rounding the horizon | `createEdge` | none |
| 9 | `lean` | Squaring the uprights | `createLean` | none |
| 10 | `ring` | Rolling up the land | `createRing` | none |
| 11 | `audio` | Tuning the radio | `createAudio` | `ctx.audio` |
| 12 | `ghosts` | Calling back your best runs | `createGhosts` | none |
| 13 | `companion` | Waking the companion | `createCompanion` | none |
| 14 | `mark` | Sorting the seeds | `createMark` | none |
| 15 | `outfit` | Painting the rover | `createOutfit` | none |
| 16 | `tour` | Winding the tour clock | `createTour` | none |

After the Grand Tour, `src/main.ts` calls `game.add` for `route`, `demos`, `album`, `garage`, `studio`, `weather` and `hunt`, in that order. They register their tools without adding loading steps. The portfolio tour (`route`) has its own clock for five stops on the Moon. The Grand Tour (`tour`) keeps time across worlds.

The flight's step builds more than one thing. Its factory in `src/main.ts` calls `makeLander`, `makeLiner`, `createSpace` and `createPadEffects` and passes them, with `createSolo`, to `createFlight`. All of it is built before `ctx.rover`, `ctx.cameraRig` and `ctx.audio` exist, so none of those modules touches them in its factory's body.

The order is not arbitrary. A factory may rely only on what was installed before it, and the order of installing is also the order of stepping:

- The flight comes before the places because the launch complex asks it how far the lander is built, and before the rover because what carries the rover (a ship's lift, a ship moved with the rover inside, the shelter of a hull, the rover's own flight) must act in a fixed step before the rover's own.
- The edge comes after the rover and the camera because it reads both. The lean comes after the edge, and the ring after the lean, because the three share one array ([section 8](#8-rendering)). All three belong to the game and not to a pack, so that a world's lean or roll ends when that world leaves the picture.
- The ghosts come after the rover, whose pose they record once its step has run and whose shape they borrow, and after the camera, which a ghost keeps clear of.
- The companion comes after what it follows, looks through and chirps with.
- The mark comes after the rover it watches, the audio it plays through and the companion that cheers a planting. The outfit comes after the rover it dresses. The tour comes after the rover it watches and the audio it sounds through.

What each of the systems without a context slot does is in [section 4](#4-the-game-context-systems-and-events).

The home pack (`src/worlds/moon/pack.ts`) installs the scatter, the bug hunt, the Moon's life, its meteor showers and the prototype bay for the whole world, and declares each of the Moon's twelve places as a site. Its step count is `3 + BUGHUNT_STEPS + LIFE_STEPS + PLACES.length`.

For each of `gallery`, `rocketlab`, `lifelab` and `soundlab`, `boot()` imports and installs the review aid only when its URL parameter is present.

### The first frame, `ready` and `start`

The loop draws from its first tick. After the first few frames have gone through it (`renderedFrames` in `src/core/game.ts`) the game sets `ready`, emits `load:progress` with the label "Ready" and then `ready`; with `?autostart` it emits `start` at once. Those first frames are drawn even if the page view hides the canvas, because they compile the shaders.

On `ready` the interface turns the loading card into the Start button (or, on the college link, into the college welcome, which carries the Start button). Pressing it emits `start`. The game sets `ctx.state.started`, the camera rig begins its opening sweep, the audio system unlocks (`unlock()` needs a user gesture; it creates the `AudioContext` unless the visit is muted), and the input starts passing the controls to the rover.

### What is built at start, and what waits

The two columns below are separate lists; the rows do not pair up.

| Built at start, behind the loading card | Waits until it is needed |
| --- | --- |
| The renderer, scene, camera and physics world | The code of every world but the Moon: fetched by `ctx.worlds.load(id)` on the first visit |
| Every world's data, and one empty scene group per world | The ground, the sky bodies and the places of every other world |
| Every activity definition, with its stored record | A world's places that are not marked `eager` and are not its port: built in the background after arrival |
| The interface | What fills free ground by cell (plants, roaming beings, the dress kit's rock fields): built round the rover, on every world. The Moon's plants are streamed too; its own rocks and road furniture are the scatter, built at start |
| The sky, the Moon's ground, the water service | The audio graph: nothing exists before the start gesture. The score's voices: each when it first sounds |
| The Moon lander, whole (its cabin is part of its hull) | The Mars ship: its outside when the lander's last section is stacked (or at boot, if the visit starts with the lander complete), its rooms when the rover first goes aboard |
| The Moon's pack: scatter, bug hunt, life, meteor showers, and all twelve places (every one is `eager`) | Post chain buffers, allocated when first needed for shader compilation or drawing |
| The rover, camera rig, edge, lean, ring, audio system, companion, and the systems of the ghosts, the mark, the outfit and the tour | What those systems draw: a ghost when a kept run's world is shown or its countdown begins, the tour's ring of lights when a tour is first armed, the globes and the string of satellites of a trip when a trip first needs them |
| Tool registration, saved rover setup, album and studio state | Project demos and the journal, garage and studio panels, loaded on first use |
| | The Moon's settlement and the bug hunt's bugs: sites built in the background |

### Where to look

- `index.html` (the `#boot` shell)
- `src/core/migrate.ts` (the move of old storage names)
- `src/main.ts` (`boot`, `loadFonts`, `startAt`; the comment in `boot` lists the URL parameters and who reads each)
- `src/core/boot.ts` (shared Rapier initialization), `src/world/terrain.ts` (`prepareHomeTerrain`)
- `src/core/game.ts` (`Game.createRenderer`, `Game.create`, `install`, `add`, `home`, `start`, `frame`)
- `src/core/college.ts` (`adoptCollegeLink`, `COLLEGE_ZONE`)
- `src/ui/start.ts` (the loading card), `src/ui/index.ts` (`showUnsupported`, `onReady`, `onStart`)
- `src/worlds/moon/pack.ts` (the home pack)

---

## 4. The game context, systems and events

### The game context

`GameContext` (`src/types.ts`) is handed to every factory. It has two kinds of member: those that exist from the moment `Game.create` returns, and eight slots that fill in as the systems are installed. A factory may rely only on the slots installed before it; at run time everything is there.

| Member | Type | Who creates and owns it |
| --- | --- | --- |
| `canvas` | `HTMLCanvasElement` | `index.html`; found by `src/main.ts` |
| `renderer` | `THREE.WebGLRenderer` | `Game.createRenderer` |
| `scene` | `THREE.Scene` | `Game.create`. For a system built by a pack this is the world's own group standing in for the scene (see [section 6](#6-worlds-data-packs-loading-and-streaming)) |
| `camera` | `THREE.PerspectiveCamera` | `Game.create` makes it; the camera rig moves it |
| `events` | `EventBus<GameEvents>` | `Game.create` |
| `physics` | `PhysicsApi` | The `Physics` class in `src/core/physics.ts` |
| `rapier` | the Rapier module | Shorthand for `physics.rapier` |
| `interactions` | `InteractionApi` | The `Interactions` class in `src/core/interactions.ts` |
| `quality` | `QualityApi` | The `Quality` class in `src/core/quality.ts` |
| `activities` | `ActivitiesApi` | `createActivities` in `src/core/activities.ts` |
| `worlds` | `WorldsApi` | `createWorlds` in `src/core/worlds.ts` |
| `breakables` | `BreakablesApi` | `createBreakables` in `src/core/breakables.ts` |
| `stream` | `StreamApi` | `createStream` in `src/core/stream.ts` |
| `content` | `PortfolioContent` | The constant `CONTENT` in `src/content.ts` |
| `state` | `GameState` | `Game.create` makes it; who writes each flag is in the table of [state flags](#the-state-flags) below |
| `params` | `URLSearchParams` | `src/main.ts` reads the address once |
| `debug`, `isTouch`, `reducedMotion` | `boolean` | `Game.create`, from `?debug`, the `(pointer: coarse)` media query, and `prefers-reduced-motion` or `?motion=reduced` |
| `input` | `InputSystem` | `createInput` in `src/input/input.ts` |
| `sky` | `SkySystem` | `createSky` in `src/world/sky.ts` |
| `terrain` | `TerrainSystem` | `createTerrain` in `src/world/terrain.ts` |
| `water` | `WaterSystem` | `createWater` in `src/world/water.ts` |
| `flight` | `FlightSystem` | `createFlight` in `src/world/flight/index.ts` |
| `rover` | `RoverSystem` | `createRover` in `src/vehicle/rover.ts` |
| `cameraRig` | `CameraSystem` | `createCameraRig` in `src/core/camera.ts` |
| `audio` | `AudioSystem` | `createAudio` in `src/audio/audio.ts` |
| `photo` (optional) | `PhotoApi` | The interface installs it (`src/ui/photo.ts`) |

What the core services are, in a line each (the later sections go into the larger ones):

- `physics`: the one Rapier world, with helpers for static colliders, loose bodies, impacts and rays ([section 9](#9-physics-and-the-rover)).
- `interactions`: decides which `Interactable` the rover is at (the focused one) and which zone it is in, and emits the `interact:*` and `zone:*` events. A place registers what can be driven up to with `add`.
- `quality`: the quality tier and its settings ([section 8](#8-rendering)).
- `activities`: timed and scored challenges. It keeps the clock, the countdown and the personal bests, and announces everything as `activity:*` events; a place starts and finishes runs on it and never draws a timer itself.
- `worlds`: which world the rover is on, which is drawn, and how each is loaded ([section 6](#6-worlds-data-packs-loading-and-streaming)).
- `breakables`: props that break when rammed. Whoever built a prop registers it with `add`; the service sees the hit coming in its fixed step, turns the prop into loose pieces, and puts it back later, out of sight.
- `stream`: background building inside one time budget per frame ([section 6](#6-worlds-data-packs-loading-and-streaming)).

The passport (`src/core/passport.ts`) is a system of the core too, but has no member on the context: it watches where the rover stands and stamps a world the first time the rover is at its landing place (a rover that flies itself to a world has its stamp wherever on that world it comes down: `passport.grant`, called by `src/world/flight/solo.ts`). Its store is the module-level `passport`, which the interface, the black hole's pack and a few others import directly ([section 2](#2-the-repository-folder-by-folder) lists them).

### Systems of the game that are not on the context

The passport set a pattern that the later features follow. A feature that belongs to no one world is a system installed by `src/main.ts` (or added by `Game.create`), with no slot on the context. Others reach it through events, or through a **keeper**: a module-level object that reads its own entry of `localStorage` the first time it is asked and needs no game at all. That matters because the interface reads the keepers too, and the page view must work where the 3D world could not start.

| System | File | What it does | How others reach it |
| --- | --- | --- | --- |
| `passport` | `src/core/passport.ts` | One stamp per world, earned at its landing place | The `passport` keeper. `setStampRider` lets one other module add words to a stamp's line |
| `edge`, `lean`, `ring` | `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts` | Write the shared uniform that bends, leans and rolls the picture ([section 8](#8-rendering)) | The `edge` and `lean` states and `ROLL` in `src/contract/ring.ts`, all read-only; a pack asks with `claimLean` or `claimFlat` |
| `ghosts` | `src/core/ghosts.ts` and `src/core/ghosts/` | Records every run of an activity whose data says `ghost` (`ActivityDef.ghost`), keeps the best run of each in the browser and drives it again beside the visitor as a translucent copy of the rover | `ghost:show` asks for the ghosts to be drawn or not, `ghost:change` answers; `ghostsShown` in `src/core/ghosts/store.ts` |
| `companion` | `src/world/companion.ts` | The creature that travels with the rover ([section 7](#7-the-shared-building-blocks-under-srcworld)) | `companion:show`, `companion:change` |
| `mark` | `src/world/mark.ts` | Offers a seed when the rover stops on open ground, stands what the visitor planted on the world the rover is on, and grows it by the visitor's own clock between visits | The `marks` keeper in `src/core/marks.ts`, which tells whoever asked through `marks.onChange` and not on the event bus |
| `outfit` | `src/core/outfit.ts` | Holds what the visitor wants the rover to wear against what the passport's stamps have earned, and dresses the rover with the result (`RoverApi.wear`) | The `outfit` keeper; the passport's rider says what a stamp earned |
| `tour` | `src/core/tour.ts` and `src/core/tour/` | The Grand Tour: one clock from the first landing place's ring of lights the rover drives onto until it has driven onto the ring of every world | `tour:order` asks; `tour:phase`, `tour:stop`, `tour:penalty` and `tour:finish` tell; the `tour` keeper |

Two keepers have no system of their own in the core. `marks` (`src/core/marks.ts`) is served by the `mark` system above. `checklist` (`src/core/checklist.ts`) keeps which cards of the college application a reader has seen; the system that watches the cards being read belongs to Ceres's pack (`src/worlds/ceres/pack/checklist.ts`), and the interface shows the count.

Three decisions recur in these systems, and their headers give the reasons:

- **The core owns what must end when a world leaves the picture.** A pack's systems are updated only while their world is shown, so a pack that wrote the lean or the roll itself could never take it away again. A pack asks; a system of the game, which has its turn on every frame, writes.
- **Earned and wanted are kept apart.** What is stored for the outfit is what the visitor wants. What the rover wears is worked out from that and the passport on every read, so nothing stored can dress a rover in what it has not earned.
- **The tour is not an activity.** The activities service ends a run on a change of world, and a tour crosses every world. So the tour keeps a clock and a list of stops of its own, and an activity may be played while it runs.

### The state flags

`GameState` is a small set of flags that say who owns the screen and the controls. Each flag is written from one place (a cinematic's by whoever directs it):

| Flag | Meaning | Written by |
| --- | --- | --- |
| `started` | The visitor pressed Start | `Game`, on the `start` event |
| `paused` | The simulation stands still | `Game`, on the `pause` event (the interface emits it) |
| `inputLocked` | A dialog, the page view, photo mode, a quick trip or the college welcome holds the controls | The interface (`syncBlocking` in `src/ui/index.ts`) |
| `zone` | The zone the rover is inside, if any | `Interactions.update` |
| `cinematic` | A cinematic is running: input neutral, nothing focused, HUD hidden | Whoever directs it. One cinematic is left: the black hole's finale in the form it was first built in, kept behind `?finale=directed` (`src/worlds/blackhole/pack/finale.ts`). A trip between worlds never sets it |
| `transit` | A quick trip is behind its curtain | The interface |
| `photo` | Photo mode is on | The interface (`src/ui/photo.ts`) |
| `inspecting` | A place is showing the engine's own workings (wireframe, collider lines, the post chain stood aside), so the frames say nothing about the machine and the watchdogs that give up quality do not judge them | Ceres's workshop (`src/worlds/ceres/pack/workshop.ts`); the game clears it on `world:change` |

Played and directed are the two ways a set-piece is made, and nearly everything is played now: a trip between worlds, the wormhole's passage, the fall into the black hole and its finale, a meteor shower. Played means that `cinematic` stays false, the HUD stays up, the rover is neither stowed nor taken from the visitor, the camera is the visitor's, and nothing can be skipped because nothing is shown in place of the game.

### The idea of a System

```ts
export interface System {
  fixedUpdate?(dt: number): void;
  update?(dt: number, elapsed: number): void;
  dispose?(): void;
}
```

- `fixedUpdate` runs once per fixed physics step, before the physics world steps. Its `dt` is always `CONFIG.physics.fixedDt`. Decisions that affect the simulation belong here.
- `update` runs once per rendered frame, after the physics transforms were copied to their meshes. Animation and everything that only reads the simulation belong here.
- `dispose` gives back everything the system made.

That is the whole interface. A system's public API is a second interface joined to it: `RoverSystem` is `System & RoverApi`, `SkySystem` is `System & SkyApi`, and so on. The core services also have a few methods only the game calls (`attach`, the stream's `tick`, the worlds' `frame` and `beforeDraw`); these are on their own interfaces (`StreamSystem`, `WorldsSystem`), not on `System`.

### The order systems run in

The game keeps one ordered list of entries (`Entry` in `src/core/worlds.ts`): a name, a system, and, for a world's systems, the world and the site they belong to. Both `fixedUpdate` and `update` walk that list from the front. The diagram shows the list; an arrow means "runs before".

```mermaid
flowchart TD
  u1["activities, passport<br/>added in Game.create"]
  u2["ui<br/>added first by src/main.ts"]
  u3["input, sky, terrain, water, flight<br/>installed before the home pack"]
  u4["The worlds block<br/>the home pack's systems, then each world loaded later,<br/>by order of loading and then by the pack's own order"]
  u5["rover, camera, edge, lean, ring, audio,<br/>ghosts, companion, mark, outfit, tour,<br/>route, demos, album, garage, studio, weather, hunt<br/>installed after the home pack"]
  u6["Review aids, only when asked for<br/>gallery, rocketlab, lifelab, soundlab"]
  u7["interactions, breakables, farcull<br/>added by game.start, farcull last"]
  u1 --> u2
  u2 --> u3
  u3 --> u4
  u4 --> u5
  u5 --> u6
  u6 --> u7
```

Why this order:

- `activities` is first, so a run's clock has ticked before the places read it in their own step.
- `flight` runs before every world's systems and before the rover. Its fixed step is where a ship's lifts move, where a ship is carried with the rover inside it, where the rover is sheltered from its world's pushes, and where the rover's own flight sets its numbers: each must be done before the rover's step of the same frame.
- The worlds' block sits just before the rover. A system of a world loaded later is spliced into that block (`Game.place`), after the systems of worlds built earlier and among its own world's in the order its pack named them, whenever each place happens to be built. So a place's `update` always comes before the rover's, the camera's, the interactions' and the far-cull's.
- `edge`, `lean` and `ring` come after the camera, so the rig, which has its turn first, reads the bend, the lean and the roll of the frame before. Where the rover is put somewhere at once (`rover:teleport`, `rover:respawn`, and for the lean and the ring also `world:change`) each of them measures again inside that event, before anything is drawn.
- `breakables` comes after the rover and the places because it looks ahead of the rover for the step about to run.
- `farcull` is last because it reads the camera where the rig has just put it.

Not every entry runs every time:

| Entry belongs to | `fixedUpdate` runs while | `update` runs while |
| --- | --- | --- |
| No world (the game's own systems) | always | always |
| A world | that world is the current one (the rover is on it) | that world is the shown one (it is drawn) |
| A site of a world | as above, and the site is awake | as above, and the site is awake |

The difference between "current" and "shown" matters during a trip between worlds ([section 14](#14-travel-between-the-worlds)). In open space no world is shown (`ctx.worlds.shown` is `null`), so no world's systems are updated, while those of the world the rover still belongs to go on being stepped. The loop also provides for the other case: a world that is drawn before the rover belongs to it is animated from the moment it is in the picture. (Both kinds of trip, as they are written, enter the destination, carried, before its ground shows.)

### The frame, in brief

`Game.frame` does the following on every animation frame. The step-by-step account is in [flows.md](flows.md).

1. Gives the stream its slice of background time (`stream.tick`) and lets the worlds decide which sites are awake and which is built next (`worlds.frame`). Both happen while paused too: a world can load behind a pause.
2. Unless paused, samples input once and then runs as many fixed steps as the elapsed time asks for, up to `CONFIG.physics.maxSubSteps`. A fixed step is every due system's `fixedUpdate` and then `physics.step`. If the machine cannot keep up the left-over time is dropped.
3. Copies the interpolated physics transforms to their objects (`physics.sync`) and runs every due system's `update`.
4. Makes one upload draw if a world or a site being built is waiting for one (see [section 6](#6-worlds-data-packs-loading-and-streaming)).
5. Draws the frame through the render pipeline, unless the page view has hidden the canvas.
6. Measures the frame rate and, if it has been slow for long enough, asks `Quality` to give something up.

Two special cases: in photo mode the game is paused but the far-cull still gets its `update`, because the visitor moves the camera; and a test may step a paused game by hand through `window.__zemanister.step`.

A system that throws in `update` or `fixedUpdate` does not stop the frame. `Game.fault` logs the first throw and records it in `game.failures`; a world's or a site's system that goes on throwing is left out from then on, so the rest of its world goes on. The game's own systems are never dropped.

### The event bus

`EventBus` (`src/core/events.ts`) is a small typed bus: `on` (returns an unsubscribe function), `once`, `off` and `emit`. Three properties shape how it is used:

- **It is synchronous.** Handlers run inside `emit`, in the order they subscribed. An action sent from a DOM event handler is therefore still a user gesture when its listener opens a link or unlocks audio.
- **A handler that throws is logged and the rest still run.**
- **Events are global.** A pack's listener outlives the visit to its world, so it checks `ctx.worlds.current.id` (or `shown`) before it acts.

The names and payloads of all events are one interface, `GameEvents` in `src/types.ts`; the comment on each event says who emits it and who listens. The families are:

| Family | Events | Emitted by |
| --- | --- | --- |
| Life cycle | `load:progress`, `ready`, `start`, `pause`, `resize` | `Game`, the interface |
| Discrete input | `action:hop`, `action:reset`, `action:interact`, `action:ping`, `action:mute`, `action:pause`, `action:photo`, `action:view` | The input system (and the interface's buttons) |
| Places and things | `zone:enter`, `zone:leave`, `interact:focus`, `interact:blur`, `interact:activate` | `Interactions` |
| Physics | `physics:impact` | `Physics` (and a place that stages a hit) |
| Rover | `rover:hop`, `rover:land`, `rover:boost`, `rover:respawn`, `rover:teleport`, `rover:shift`, `rover:signal`, `rover:swim`, `rover:weightless`, `rover:travel` | The rover; `rover:travel` by the interface |
| Worlds | `world:change`, `world:unlock`, `world:load`, `site:state` | The world loader |
| Props | `prop:break`, `prop:restore` | The breakables service |
| Ships and trips | `rocket:stage`, `rocket:pad`, `flight:phase`, `flight:choose`, `flight:chosen`, `flight:helm`, `flight:trip` | The flight; `flight:chosen` by the interface. `flight:phase` is sent for a ship's trip only; `flight:trip` marks the two ends of any trip, a ship's or the rover's own |
| Cinematics | `cine:begin`, `cine:caption`, `cine:fade`, `cine:end`, `cine:skip` | Whoever directs: the black hole's finale where it is still directed. `cine:fade` alone is also a plain command for the interface's curtain, sent by played things (a trip's glow, a trip cut short, the wormhole, the black hole's pack); `cine:skip` by the interface and the input |
| Activities | `activity:countdown`, `activity:start`, `activity:split`, `activity:finish`, `activity:cancel`, `activity:records`, `bughunt:complete` | The activities service; the bug hunt |
| The Grand Tour | `tour:order`, `tour:phase`, `tour:stop`, `tour:penalty`, `tour:finish` | `tour:order` by the interface; the rest by the tour system |
| Requests to the interface | `ui:notice`, `ui:readout`, `ui:checklist`, `ui:mark`, `ui:page`, `ui:chapter`, `ui:travel` | Anything. `ui:readout`, `ui:checklist` and `ui:mark` are fed every frame while they should show, and go by themselves when they are not fed |
| Menu input and transit | `ui:nav`, `ui:accept`, `ui:back`, `ui:transit` | The input; `ui:transit` by the interface |
| Settings that a system keeps | `companion:show` and `companion:change`, `ghost:show` and `ghost:change`, `music:set` and `music:change`, `view:set` and `view:change` | The first of each pair asks and is sent by the interface (or by anything); the second is the setting as it stands, sent by the system that keeps it: the companion, the ghosts, the audio, the camera rig |
| Others | `water:splash`, `sky:flash`, `quality:change`, `audio:mute` | The water, the sky, `Quality`, the audio |

The full catalogue with payloads is in [data-model.md](data-model.md).

The ask-and-answer pairs share one rule: where the answer never comes (the system failed to build, or was skipped), the interface offers no control for that setting.

Two events say how the rover came to be where it is, and many listeners branch on it:

- `rover:shift` carries a vector and a `by`: `'edge'` (carried round a world with a curve rim), `'ring'` (carried once round the Wheel) or `'carry'` (moved by a lift or with a ship, through `rover.shift`). In every case nothing cuts, and whoever keeps a place in the world that follows the rover adds the vector in the handler.
- `world:change` may say `carried`: the rover rode there in a ship or flew there. No `rover:teleport` follows, nothing cuts, the rover keeps its float, and the new world is not yet shown.

Some payload objects are reused from one emit to the next and must be read, not kept: those of `rover:signal`, `rover:shift`, `world:load` and `ui:checklist`. Those of `ui:readout` and `ui:mark` may be.

### Where to look

- `src/types.ts` (`GameContext`, `GameState`, `System`, `SystemFactory`, `GameEvents`)
- `src/core/game.ts` (`install`, `place`, `drop`, `frame`, `fixedStep`, `updateAll`, `fault`, `measure`)
- `src/core/events.ts` (`EventBus`)
- `src/core/worlds.ts` (`Entry`, `Engine`)
- `src/core/passport.ts`, `src/core/ghosts.ts`, `src/core/outfit.ts`, `src/core/tour.ts`, `src/core/marks.ts`, `src/core/checklist.ts` (each header says what is kept, who reads it and why it is built as it is)

---

## 5. The contracts

`src/contract` holds what two or more subsystems must agree on before either can be written: the shape of a world's data, the numbers of the stream, the arithmetic of the bend, the lean and the roll, what a ship and open space are, and the numbers and stored shapes of each feature that several modules read. Each file fixes one agreement. The files that describe a world's data name the subsystem that owns each block in an OWNER line of their header. The later files name no owner: their headers say instead which modules must agree (most in a paragraph headed WHY) and what the file itself keeps to (RULES).

There are twenty-five files. The three tables below list them all: a world as data, how worlds are built, drawn and left, and one file per feature.

### A world as data

| File | Owner | What it fixes | Run-time exports | Who reads it |
| --- | --- | --- | --- | --- |
| `src/contract/ids.ts` | none named | The two closed sets everything hangs on: the id of every world and of every zone, and which world is home. Ids are global: no two worlds may share the id of a zone, an activity, a road, a landform, a basin or a deck | `WORLD_IDS`, `HOME_WORLD`, `ZONE_IDS`, `isWorldId`, `isZoneId` | All code; anything that reads an id from storage or from a URL |
| `src/contract/world.ts` | none named (each block of a def is owned by its own contract) | `WorldDef` (which is `WorldCore` joined with a `GroundDef`), `ZoneDef`, `SpawnDef`, `PadDef` (the agreement between the flight and every port), `MapHints`, `ViewHints` | none | World data, the loader, the map, the flight, the camera |
| `src/contract/ground.ts` | The ground subsystem | `GroundDef` in its three kinds (`FieldGround`, `PlatformGround`, `CustomGround`), `SurfaceKind`, roads, bare strips, landforms, rims, basins, deck shapes, the ground palette, and the height that stands for "no ground" | `NO_GROUND`, `basinShoreRadius`, `heartOutline`, `circleOutline` | The terrain, the map, the rover, the physics, the scatter, the life fence |
| `src/contract/sky.ts` | The sky subsystem | `WorldSkyDef`: a world's look (colours, light, haze), the bodies in its sky, and the world as seen from space. A body is one of five families (`SkyBodyDef`), and a body in a sky may be another world, named by its id (`SkyFixtureDef`): every world's sky hangs some of the others | none | `src/world/sky.ts` and its folder, `src/world/space` |
| `src/contract/sound.ts` | The audio subsystem | `WorldSoundDef`: the bed (pad, bells and a closed set of weather layers), the tint of the wheels, and the world's score; every pitch is a degree of one scale | `bedRoot`, `arrivalFigure`, `chimeHome`, `zoneChime` | `src/audio` |
| `src/contract/score.ts` | none named | `ScoreDef`: the generated music under a world's bed, as ranges, densities and timbres. No field may hold a sequence of notes: what is played is drawn bar by bar | `CARRY`, `CARRY_LOW`, `checkScore`, `defaultScore` | `src/audio/score/resolve.ts`, the worlds' `sound.ts` files, `src/worlds/check.ts` |
| `src/contract/feel.ts` | The rover subsystem | `WorldFeel`: how the rover drives on a world, as data | none | `src/vehicle/rover.ts` |
| `src/contract/words.ts` | The interface | `WorldWords` and `WorldGlyph` (what the interface says and draws for a world), `Copy` (text that may be computed from the content), and the agreement on chapters and placeholders | `copyText`, `PLACEHOLDER_LABEL`, `chapterOf`, `chapterCards`, `nowCards` | `src/ui`, the dress kit's boards, every pack |
| `src/contract/life.ts` | The kit (the shared beings and plants) | `WorldLifeDef`: who lives on a world, what grows there, where the settlement stands, and the rule for where life may stand | none | The fence, the plants, the beings, the map, the page view |

### How worlds are built, drawn and left

| File | Owner | What it fixes | Run-time exports | Who reads it |
| --- | --- | --- | --- | --- |
| `src/contract/stream.ts` | The core | The rules of background building: `STREAM` (cell size, budgets, reach), `StreamApi`, `StreamLayer`, `StreamCell`, `StreamChunk`, `SiteDef`, `SiteHandle`, `SiteState` | `STREAM` | The stream, the loader, every pack and kit that declares a layer or a site |
| `src/contract/edge.ts` | none named | The edge of a world with a curve rim: `EDGE` and the pure functions for how level the ground is, how far a point is drawn below where it stands, and where a carried point lands | `EDGE`, `edgeFall`, `edgeWeight`, `edgeLevel`, `edgeFlatGuard`, `worldDrop`, `roverDrop`, `edgeTail`, `dropAt`, `edgeImage` | The terrain, the rover, the stream, the loader, the physics, the activities and breakables services, `src/core/edge.ts`, `src/render/bend.ts`, `src/worlds/check.ts`, the audio, the map, the flight, Ceres's workshop |
| `src/contract/lean.ts` | none named | The lean of a world's picture towards an axis: `LEAN`, `LeanState` and the pure functions | `LEAN`, `leanSlope`, `leanAt`, `leanReach` | `src/core/lean.ts`, `src/render/bend.ts`, the plants' material (`src/world/life/plants/material.ts`), and the black hole's dock (`src/worlds/blackhole/pack/dock.ts`), whose debug readout reckons with `leanAt` how far the picture leans its module. A pack never writes a lean: it asks for one through `claimLean` in `src/core/lean.ts` |
| `src/contract/ring.ts` | none named | A world that is a strip of land rolled into a wheel: `RING` (how long, how wide and how far round the Wheel is, where the rover is carried from one end to the other, what keeps clear of the two ends, how a craft leaves it), the pure functions of the roll, and `ROLL`, the roll as it stands in the picture | `RING`, `ROLL`, `ringOf`, `ringLength`, `ringImage`, `ringNear`, `ringShare`, `ringMap`, `ringRise`, `ringRiseAt`, `ringCentre`, `ringAway` | `src/core/ring.ts` (which writes `ROLL`), the rover, the camera rig, the far-cull, the physics, the stream, the scatter's sectors, the plants, the mark, the map, the tour, the rover's own flight, `src/world/space`, `src/worlds/check.ts`, the Wheel's data and pack |
| `src/contract/space.ts` | none named | Open space between the worlds: `SPACE` (the swap height, where the two ships dock, the band a flying rover is kept in), `FIELD` (how large each world hangs), `SUNK` (where the world on show is drawn off its own place) and `Space`, the one interface of what stages a trip's sky | `SPACE`, `FIELD`, `SUNK`, `SUNK_UNIFORM`, `swapHeight`, `globeRadius`, `passers` | `src/world/space` (which alone writes `SUNK`), `src/world/flight`, the edge, the ring, the far-cull, the sky and its train, the Mars ship, the launch complex's layout, `src/worlds/check.ts`, and the hand-written shaders that know a place of their world (the water, the wormhole, three packs) |
| `src/contract/ship.ts` | none named | The two ships and the rover's own flight, as types: `Ship` and `Lander` (a hull on one fixed body, with rooms, doors and anchors), `ShipSpot` (where aboard a point is), `ShipTrip` (what the boards aboard show), `Solo` and `SoloHost` (the rover's own flight, and what it asks of the flight), `FlightKit` (what `createFlight` is handed), `ShipId`, `FlightWay` | none | Through `src/types.ts`, which re-exports it: `src/main.ts`, `src/world/flight`, `src/world/rocket`, `src/world/liner` |
| `src/contract/wormhole.ts` | none named | The wormhole between Saturn and the black hole: `WORMHOLE`, a table with one row per mouth (where it hangs off its world, how hard it pulls, where a rover comes out, where its throat is staged) | `WORMHOLE`, `wormholePoint`, `wormholeOut` | `src/world/wormhole.ts`, both worlds' ground data and packs, the tour, `src/worlds/check.ts` |

### One file per feature

None of these names an owner.

| File | What it fixes | Run-time exports | Who reads it |
| --- | --- | --- | --- |
| `src/contract/ghost.ts` | The ghost of a best run: `GhostSpec` (what an activity's data says to have one kept), `GHOST` (the numbers the recorder and the replay agree on), `StoredGhost` and the storage keys | `GHOST`, `GHOST_KEYS` | `src/core/ghosts.ts` and its folder, the tour's ghost; `ActivityDef.ghost` in the worlds' data |
| `src/contract/outfit.ts` | What the rover wears: `LIVERIES` (the paint each world's stamp earns), `STOCK`, `OUTFIT` (the fittings and the count of stamps each comes with), `PAINT` (what a vertex colour of the rover's model stands for), and what `RoverApi.wear` is handed | `PAINT`, `STOCK`, `LIVERIES`, `OUTFIT` | `src/core/outfit.ts`, `src/vehicle/mesh.ts`, `src/vehicle/outfit.ts`, `src/ui/outfit.ts`, `src/worlds/check.ts` |
| `src/contract/tour.ts` | The Grand Tour: `TOUR` (where the ring of lights lies on a landing lane, what a reset costs, the reckoning of the suggested way, the medal marks), `TourPhase`, `TourRun`, the stored shapes and their keys | `TOUR`, `TOUR_KEYS` | `src/core/tour.ts` and its folder, `src/ui/tour.ts`, `src/worlds/check.ts` |
| `src/contract/checklist.ts` | The reader's checklist on the college link: what an item is, when it counts as seen, the groups in reading order | `CHECKLIST_WORLD`, `CHECKLIST`, `readSeconds`, `checklistOf` | `src/core/checklist.ts`, `src/ui/checklist.ts`, Ceres's pack |
| `src/contract/mark.ts` | Planting: `MARK` (how many seeds a world takes, how the offer is made), the law a planted thing grows by, the stored shape and its key, the name of every species that can take root | `MARK`, `MARK_KEY`, `MARK_NAMES`, `markDays`, `markGrowth`, `markFirst`, `markStart`, `markShare`, `markHeight`, `markStage`, `markName`, `withArticle` | `src/core/marks.ts`, `src/world/mark.ts`, `src/world/mark/collars.ts` |
| `src/contract/meteors.ts` | Meteor showers: `FreshCrater` (a bowl dug into a field after it was built), `FRESH` (what a sane bowl is and where one may lie), `ShowerDef` (a world's showers as data) | `FRESH`, `freshReach`, `freshShape` | The terrain, `src/world/meteors`, the scatter's rocks, the `showers.ts` of the two worlds that have showers, Mercury's pack, `src/worlds/check.ts` |
| `src/contract/seat.ts` | The view from the rover's own eye: `CameraView`, and `SEAT`, which says where the mast stands, where the eye is from there and what of the rover the lens must stay out of | `SEAT` | `src/core/camera/seat.ts`, `src/vehicle/mesh.ts` |
| `src/contract/workshop.ts` | What others must know of Ceres's workshop without importing its pack: `WORKSHOP` (its project, its zone, where it stands, its storage key), `LeverId`, and `WORKSHOP_CALL`, one flag | `WORKSHOP`, `WORKSHOP_CALL` | Ceres's data and pack, the Moon's projects place (`src/world/zones/projects.ts`) |
| `src/contract/budget.ts` | What a frame may cost in draw calls and triangles, by quality tier: `FrameBudget`, `VIEW_BUDGET`, `WORLD_BUDGET` | `VIEW_BUDGET`, `WORLD_BUDGET`, `viewBudget` | Ceres's workshop, which shows it beside the live counts; `scripts/perf.mjs` keeps a copy by hand |

### Why they are leaf modules

Every import in `src/contract` is `import type`. That is deliberate, for three reasons:

1. **No cycles.** `src/config.ts` re-exports the contracts and the world data, and nearly everything imports config. If a contract imported config, or a system, some module would be handed a table that is not filled in yet.
2. **They work without WebGL.** The page view is the fallback when the 3D world cannot start, and it reads the world data and the words contract. Nothing it needs may pull in three.js or the physics engine. The same is why the law a planted thing grows by and the table of what a stamp earns are here and not in their systems: the interface shows both where there is no game.
3. **One copy of each number.** The arithmetic of the bend, the lean and the roll exists twice by necessity, once in TypeScript (`dropAt`, `leanAt`, `ringMap`) and once in GLSL (the shader text in `src/render/bend.ts`). The numbers are written once. The shader text is assembled from the same constants (`EDGE`, `LEAN`) the TypeScript functions read, and the roll's numbers reach the shader through the uniform, written from `RING`. The formulas themselves are two copies, and the headers say that they are kept the same by hand.

Three contracts also hold a little live state, each with its writer named in the header and everyone else only reading: `ROLL` in `src/contract/ring.ts` (written by `src/core/ring.ts`, and three of its numbers also by `src/world/space/handover.ts`), `SUNK` in `src/contract/space.ts` (written by `src/world/space` alone) and `WORKSHOP_CALL` in `src/contract/workshop.ts` (written by the Moon's projects place, read and cleared by the workshop). A leaf is the one place every reader can import without a cycle.

`src/types.ts` re-exports most of the contract types, and `src/config.ts` re-exports the run-time parts of the older contracts (the ids, and the helpers of the ground, sound, words and stream files), so many modules import from those two. The run-time parts of every other contract (the edge, the lean, the ring, the space and the feature files) are re-exported by neither and are imported directly.

### Where to look

- `src/contract/world.ts` (header: which block of a `WorldDef` belongs to which subsystem)
- `src/contract/stream.ts` (header: the three levels of streaming and the one budget)
- `src/contract/edge.ts` (header: what the visitor sees at a curve rim and the three things that must agree)
- `src/contract/ring.ts` and `src/contract/space.ts` (headers: why the world stands flat and the picture rolls it; why a ship never moves and the world leaves in the picture)
- `src/contract/ship.ts` (header: what the builders of the ships, the space and the trips agree on)
- `src/contract/words.ts` (the section on chapters)

---

## 6. Worlds: data, packs, loading and streaming

### One scene, thirteen worlds

All thirteen worlds share one three.js scene and one physics world. Each stands round its own centre (`CENTERS` in `src/worlds/layout.ts`), and the centres are points of a square lattice (`LATTICE`) wide enough that no two grounds come near each other. So which world a point belongs to is a fact about its position: `worldAt(x, z)` in `src/worlds/index.ts` answers with the world whose centre is nearest. Changing worlds is moving the rover.

Three consequences follow:

- Only one world is drawn at a time. Every world has a group in the scene (`ctx.worlds.root(id)`), and only the shown world's group is visible. So nothing may hang at the scene's root except what belongs to no world: the rover, the two ships and the launch plate, the companion, the sky and global effects.
- Gravity differs from world to world, but the physics world has one gravity vector (the Moon's). Each body carries a gravity scale for the world it was made on (`PhysicsApi.gravityAt`).
- A world's group is an ordinary group at the scene's root, so the picture of a whole world can be moved without moving anything solid. One module does that, for a ship's climb and landing ([section 14](#14-travel-between-the-worlds)); at every other time each group stands at its own place.

### Data and code

A world is split in two.

**Its data is always loaded.** `src/worlds/<id>/def.ts` exports one `WorldDef`, composed from aspect files beside it. All thirteen folders have the same eight data files:

| File | Block of the `WorldDef` | Contract |
| --- | --- | --- |
| `src/worlds/<id>/def.ts` | The core (`WorldCore`: id, name, centre, radius, recall radius, gravity, seed, home zone, port) and the composition of the rest | `src/contract/world.ts` |
| `src/worlds/<id>/ground.ts` | The ground, spread into the def: `surface`, the rim or the deck shapes, landforms, palette, `fallY`, `recall` | `src/contract/ground.ts` |
| `src/worlds/<id>/places.ts` | `zones`, `roads`, `clear` (ground that must stay bare), `pad`, `activities` | `src/contract/world.ts` |
| `src/worlds/<id>/sky.ts` | `sky` | `src/contract/sky.ts` |
| `src/worlds/<id>/sound.ts` | `sound` | `src/contract/sound.ts` |
| `src/worlds/<id>/feel.ts` | `feel` | `src/contract/feel.ts` |
| `src/worlds/<id>/words.ts` | `words` | `src/contract/words.ts` |
| `src/worlds/<id>/life.ts` | `life` | `src/contract/life.ts` |

A few worlds keep one more data file beside these, for measures that their other data files and their pack both read (`src/worlds/earth/pitch.ts`, `src/worlds/neptune/course.ts`, `src/worlds/pluto/vents.ts`), or for a table that a shared kit is installed with (`src/worlds/moon/showers.ts` and `src/worlds/mercury/showers.ts`, the two worlds' meteor showers).

Because the data is always there, a great deal works for a world whose code has never been fetched: the map draws it, the records list its activities, the sky has its look and can hang it as a globe, the audio has its bed and its score, the world picker names it, the tour knows where its ring of lights lies, and the page view prints its chapter.

**Its code is a pack.** `src/worlds/<id>/pack.ts` default-exports a `WorldPack`: a step count and one async function, `build(host)`. Whatever only the pack uses lives in the folder `src/worlds/<id>/pack/` beside it. The packs differ greatly in size; each is described in [worlds.md](worlds.md).

The files of `src/worlds` itself:

| File | What it holds |
| --- | --- |
| `src/worlds/index.ts` | `WORLDS` (every def by id), `WORLD_LIST` (in display order), `worldById`, `worldAt`, `worldHalfExtent`, `ALL_ZONES`, `zoneById`, `ALL_ACTIVITIES`, and `WORLD_PACKS`: one dynamic import per world except the home world |
| `src/worlds/layout.ts` | `LATTICE`, `MAX_GROUND`, `MAX_COORDINATE`, `CENTERS`, and the two directions every sky shares: `SUN` and `HOME_PLANET` |
| `src/worlds/check.ts` | `checkWorlds()`: a pure check of the data against the rules the code leans on (grounds apart, ids unique, pads and spawns as the flight expects, curve rims with enough ground drawn). It also holds what several features lean on together: each world's score, the tour's ring of lights on every landing lane, the grounds and tables of the meteor showers, the ring's numbers, the outfit's paints, the sizes of the globes in open space, the wormhole's two ends. It returns one line per problem |
| `src/worlds/palette.ts` | `PALETTE`, the single source of colour |
| `src/worlds/rocket.ts` | The Moon lander's measures (`LANDER`) and the pad, apron and sections that every port and the flight must agree on (the `ROCKET_` names) |
| `src/worlds/liner.ts` | The Mars ship's measures (`LINER`): hull, decks, lifts, pads, where the lander docks, the view's rest in each room |

### The host a pack is given

A pack never touches the game directly. It is handed a `WorldHost` (`src/types.ts`), made by the loader:

| Member | What it is |
| --- | --- |
| `host.ctx` | The game context with one difference: its `scene` is the world's own group. Whatever a system adds to "the scene" therefore hangs under its world and is drawn only while that world is shown |
| `host.world` | The world's `WorldDef` |
| `host.install(name, label, factory)` | Builds one system for the whole world, as `Game.install` does at boot: reports progress, honours `?skip`, logs a factory that throws instead of failing the pack, and splices the system into the update order |
| `host.site(def, build)` | Declares one place and how to build it. The pack does not build the place itself. `build` is given a host of its own, whose `scene` is the site's group and whose installs belong to the site |
| `host.breath(label)` | Resolves when the background has time: the slice point between pieces of work |

The diagram shows how a world's data, its pack and the host fit together. An arrow means "feeds", "calls" or "creates", as its label says. File names given without a folder are in the world's own folder, `src/worlds/<id>/`.

```mermaid
flowchart LR
  subgraph data_side["Data, always loaded"]
    aspects["ground.ts, places.ts, sky.ts, sound.ts,<br/>feel.ts, words.ts, life.ts"]
    def["def.ts<br/>one WorldDef"]
    index["src/worlds/index.ts<br/>WORLDS, worldAt, zoneById, WORLD_PACKS"]
    check["src/worlds/check.ts<br/>checkWorlds"]
  end
  subgraph code_side["Code, fetched on arrival"]
    pack["pack.ts<br/>WorldPack with steps and build"]
    packdir["The pack folder<br/>the world's own systems"]
  end
  subgraph core_side["Core"]
    loader["src/core/worlds.ts<br/>load, enter, show, sites"]
    host["WorldHost<br/>ctx, world, install, site, breath"]
    root["The world's group<br/>stands in for ctx.scene"]
    updates["Update order<br/>src/core/game.ts"]
    stream["src/core/stream.ts<br/>cells and the frame budget"]
  end
  kits["Shared building blocks<br/>src/world"]
  aspects -->|"composed into"| def
  def -->|"listed in"| index
  index -->|"checked by"| check
  loader -->|"reads the def"| index
  loader -->|"dynamic import"| pack
  loader -->|"creates"| host
  loader -->|"calls build with the host"| pack
  pack -->|"host.install, world systems"| host
  pack -->|"host.site, declares places"| host
  pack -->|"imports"| packdir
  host -->|"adds objects under"| root
  host -->|"places each system in"| updates
  packdir -->|"built from"| kits
  packdir -->|"ctx.stream.add, layers"| stream
```

The rules a pack keeps are written on `WorldPack` in `src/types.ts`. The main ones: everything it draws hangs under the world's group; it adds no light, fog or tone-mapping change; its activities are in the data and are looked up, not declared; what it adds to shared services it tags with its world or removes in `dispose`; the words at its landing place come from the content, never from the pack.

### How a world is loaded

`ctx.worlds.load(id)` is the one call for whoever wants to go to a world. The flight makes it when the destination is chosen (for a ship's trip and for the rover's own flight alike), the interface's quick trip when its curtain falls, the wormhole when its mouth has taken the rover, and `startAt` at boot. It never rejects: it resolves `true` when the world may be entered and `false` if it could not be built. It is idempotent, and concurrent calls for one world share one promise.

What it does, in `src/core/worlds.ts`:

1. **Three things start at once.** The pack's import (`fetchPack`, through `WORLD_PACKS`), the ground (`ctx.terrain.ensure(id)`) and the sky (`ctx.sky.prepare(id)`). The ground and the sky need no code, and fetching the code is the slow part of a first visit. (A world whose ground is `'custom'` is the exception: its pack provides the ground as the first thing in `build`.)
2. **The pack builds.** When the code and the ground are there, `pack.build(host)` runs. It installs what belongs to the whole world and declares its sites. One world builds at a time; a second waits its turn.
3. **The places that cannot wait are built.** The world's port, and every site marked `eager`.
4. **Everything is compiled and uploaded before it is shown.** The loader compiles every shader program the world's group needs (`RenderPipeline.prewarm`, or `renderer.compileAsync` where the pipeline has none), and then uploads vertex buffers and textures a few objects per frame, by drawing them into a single pixel with a camera of its own (the upload draw, `UPLOAD_LAYER`). The visitor never drives through the first draw of something.
5. **The world is ready.** Its state becomes `'ready'` and `ctx.worlds.enter(id)` may be called.

The loader announces each step with `world:load`. The interface alone speaks for a load: it writes "Approaching" and the progress on whatever curtain is down, and shows the notice when a load fails. Callers of `load` show nothing.

A place that fails to build does not fail the load: it is logged, recorded in `game.failures`, and the world is ready without it. The load resolves `false` only when the pack could not be fetched or the ground could not be raised; nothing was built then, so a later call simply tries again.

A build that stops reaching its slice points is given up after `STUCK_FRAMES` frames, so that one stuck place cannot hold up every other.

`ctx.worlds.prefetch(id)` fetches a pack's code and builds nothing. The destination chooser calls it for the world in focus, so that a fetch that fails shows before any countdown.

The diagram shows the states of a world's code (`WorldLoadState`). The home world is `ready` from the start.

```mermaid
stateDiagram-v2
  [*] --> unloaded
  unloaded --> loading : load is called
  loading --> ready : pack built, compiled and uploaded
  loading --> failed : pack not fetched or ground not raised
  failed --> loading : load is called again
  ready --> unloaded : unload, a debug call
```

### Entered, shown, parked, taken down

| Step | Call | What happens |
| --- | --- | --- |
| Enter | `ctx.worlds.enter(id)` | Makes `id` the current world, shows its group, and emits `world:change` (and `world:unlock` on a first landing, which is stored). Refused while the world is not loaded. `rover.teleport` calls it when its target lies on another world: to change worlds by placing the rover, teleport it |
| Enter, carried | `ctx.worlds.enter(id, { carried: true })` | The same for a rover that was not placed: it rode there in a ship or flew there. The world is not shown, and `world:change` says `carried` |
| Show | `ctx.worlds.show(id)` | Chooses which world's group is drawn: normally the current one, and `null` for none. While a trip is in the air only `src/world/space` calls it; whoever ends the trip closes the space first and then shows the world the rover is on |
| Follow | the `world:change` event | The rover takes on the new world's gravity and feel, the sky its look, the audio its bed, the map its ground, the camera its hints |
| Park | on `world:change` | The stream releases every cell of the world the rover left, and its sites sleep. Its ground and its built places stay in memory, so coming back is instant |
| Take down | `ctx.worlds.unload(id)` | Debug only. Forgets the world's breakables, releases its cells, disposes its systems in reverse order, releases its ground, and reports whatever was left under its group. Refused for the home world, for the world the rover is on or that is drawn, for the world a ship stands on, while the flight is busy or a trip is in the air, during a load, and while a place of that world is half built. Nothing unloads a world automatically |

### Travelling and carried

`ctx.worlds.canQuickTravel(id)` checks map access. For local testing, it allows every destination on the loopback development server at port 5173 or with `?unlock=all` on a loopback host. Use `?unlock=0` to check normal access. `ctx.worlds.unlocked(id)` still reflects open destinations and real landings. Previewing the map grants no progress. Entering a world saves that visit as usual.

Two words of the loader exist for trips between worlds ([section 14](#14-travel-between-the-worlds)), and the rest of the game reads them.

**`ctx.worlds.travelling`** is true while a trip is in the air: a ship's from lift-off to touchdown, the rover's own flight from wheels up to wheels down. `src/world/space` sets it (`Space.open`) and clears it (`Space.close`), and every way out of a trip goes through that `close`. While it is true:

- the sky leaves the look to whoever flies, and settles on the rover's world when it ends;
- the audio keeps the bed hushed and holds the arrival figure and the zone chimes back;
- the edge system gives the rover no dome, because the world is seen from the air;
- the far-cull does not take the camera's height for the opening sweep;
- the interface refuses fast travel during a ship's trip;
- the interactions do not change the zone the rover is in, the passport does not stamp, and what waits for a free rover (a meteor shower, the offer of a seed) waits.

**`carried`** separates two ways of arriving. A placement (`rover.teleport`, a respawn, a quick trip, the wormhole's hand-over) cuts: the camera snaps behind the rover and drops its resting hint, a weightless rover gets its weight back, the tour's ring of lights goes to sleep under the rover. A carried change of world cuts nothing: the rover takes on the new world's gravity and feel and keeps its float, the camera keeps its view and its rest, and the world is drawn only when the space shows it.

To the stream a trip is driving, not a curtain. Its slice of a frame stays `STREAM.budget` through a played trip, and also while a world loads in open space or in a wormhole's throat, because the visitor is steering meanwhile and a long step is a frame they feel; the price is a longer wait in open space on a first trip. (A quick trip and a point being warmed are curtains.) Three calls of the stream serve a trip:

- `ctx.stream.setFocus`: a ship's trip points the building at the destination's pad once the world left is out of the picture and the destination is loaded; the carry that puts the ship over that pad gives the focus back to the rover, and so does every ending of a trip. (A rover that flies itself is the focus itself.)
- `ctx.stream.setShare` says how much of what the pooled meshes hold is drawn. The space thins the dressing with it as the ground falls away and fills it in on the way down. Nothing is built or released by it.
- `ctx.stream.solid(x, z)` and `ctx.stream.ready(x, z)` say whether the cells under a point are built. A landing ship waits for solid ground round its pad, and a rover that flies itself is held above ground that is still building.

### Sites: places built when needed, asleep when far

A site goes through four states (`SiteState`): `waiting`, `building`, then `ready` or `failed`. The loader emits `site:state` at each change, and the map marks a place that is not `ready` as still waking.

- **When it is built.** Before the curtain lifts: `eager` sites, the port, and the site the rover is sent to (whoever holds the curtain awaits `ctx.worlds.site(id)?.ensure()`). Afterwards, in the background, one at a time: a site somebody asked for; otherwise, on a world with a curve rim, the site nearest to where the rover is about to come round to (`FAR_SIDE_SECONDS`); otherwise the nearest to the rover.
- **How it is built.** Its `build` is an async function, and every `await host.install(...)` and `await host.breath()` in it is a slice point, so that no piece of work is longer than `STREAM.maxStep` allows. A place that cannot be cut that small is marked `eager`.
- **How it appears.** What a site draws hangs under a group of its own (`site:<id>`), which stays hidden until the site is whole. A site built while its world is already on show is compiled and uploaded like a world first, and only then made visible.
- **When it sleeps.** Each frame (`frame` in `src/core/worlds.ts`) the loader marks every built site awake or asleep by the rover's distance from it (its radius plus `wake`, by default `STREAM.siteWake`, with a little slack, `WAKE_SLACK`, so that a site on the line does not flicker). For a world that is on show without being the rover's, the distance is measured from its pad instead. A sleeping site's systems get neither `update` nor `fixedUpdate`. A site whose `wake` is 0 never sleeps, a site stays awake while one of its own activities runs, and every site of a world that is neither current nor shown is asleep.
- **What it may draw with.** A site that is not `eager` must draw with shader programs its world has already drawn, because the first draw of a new program is a stall no slicing removes. That is what `parkKit` in the dress kit is for: it parks the kit's programs on a hidden mesh under a world's group, so that the loader compiles them with the world (`dressWorld` and `makePort` call it themselves).

### Streaming: cells round the rover

What fills free ground (plants, roaming beings, rock fields, pebbles) is never built for a whole world. `src/core/stream.ts` builds it by cell round the rover and releases it behind.

- **Layers.** A kit or a pack registers a `StreamLayer` with `ctx.stream.add`: an id, a world, two radii (`near`, inside which a cell is built, and `far`, beyond which it is released) and a `build(cell)` function. A layer marked `exact` is never scaled; it is used for colliders, which exist only in the touch ring round the rover (`STREAM.touch`).
- **Cells.** Each world is cut into squares of `STREAM.cell` metres from its centre. A cell carries a stable seed (`cellSeed` in `src/core/stream/cells.ts`). What a layer builds in a cell must be a pure function of that seed, drawn from `cellRandom`, so that a cell released and built again looks the same.
- **Chunks.** `build` returns a chunk with a `dispose`, or null, or a generator that yields between pieces of work and returns the chunk. A generator abandoned half way is closed, and gives back what it made in a `finally` block.
- **One budget.** All background building, cells and sites together, gets `STREAM.budget` milliseconds a frame while the visitor drives and `STREAM.curtainBudget` behind a curtain, the loading card, the start screen or a pause. Inside the frame's slice the stream first disposes chunks that fell behind, then builds cells (exact layers first, then nearest to the focus), then runs jobs given to `ctx.stream.run`; whoever waits in `ctx.stream.breath` is resumed after the frame is drawn.
- **The focus.** The stream builds round the rover and round the rover moved ahead by `STREAM.lead` seconds of its velocity. `setFocus` points it elsewhere (the flight points it at the pad it is coming down to), and `warm` resolves when the cells round a point are built (for whoever holds a curtain).
- **The far side.** On a world with a curve rim, while the rover or its point ahead is past the radius, the stream also builds round the rover's image on the far side (`edgeImage`), so that the ground the carry puts the rover on already stands. A ring is treated the same way: while the rover is within `RING.mirror` of an end of the strip, the stream also builds round its image one length back.
- **The reach.** `near` and `far` are multiplied by a reach: the quality tier's share (`STREAM.reach`) times what the frame watchdog has taken (`Quality.reach`, down to `STREAM.minReach`).
- **Draw calls do not grow with the planted area.** A layer is written so that a cell makes no mesh of its own (a mesh per cell is a draw call per cell). It takes a run of slots from a pooled instanced mesh, made once when the layer is created so that its program compiles with the world, and hands the run back when the cell is released. The stream's helper for this is `createInstancePool` in `src/core/stream/pool.ts` (the dress kit's rock field uses it); the plants keep a pool of their own on the same principle, in `src/world/life/plants/pool.ts`.

`src/core/stream/lab.ts` is a test layer (`?streamlab`) and, by its header, the pattern for whoever writes a layer.

### Where to look

- `src/types.ts` (`WorldsApi`, `WorldHost`, `WorldPack`, `WorldPackTable`)
- `src/contract/world.ts`, `src/contract/stream.ts`
- `src/worlds/index.ts`, `src/worlds/layout.ts`, `src/worlds/check.ts`
- `src/core/worlds.ts` (`createWorlds`, `Site`, `load`, `enter`, `frame`, `unload`, the upload draw)
- `src/core/stream.ts`, `src/core/stream/cells.ts`, `src/core/stream/pool.ts`, `src/core/stream/lab.ts`
- `src/worlds/moon/pack.ts` (a pack whose places are all eager), `src/worlds/venus/pack.ts` (a pack with background sites and streamed layers) and `src/worlds/wheel/pack.ts` (a pack that lays its own ground)

---

## 7. The shared building blocks under `src/world`

`src/world` (singular) is not a world. It holds the systems every world shares, the kits packs are built from, the modules that more than one pack installs, and travel between the worlds. The table gives the map; a paragraph on each follows.

| Part | Files | What it is |
| --- | --- | --- |
| Terrain | `src/world/terrain.ts`, `src/world/terrain/`, `src/world/roads.ts` | The ground of every world |
| Sky | `src/world/sky.ts`, `src/world/sky/` | Sky, light, fog and tone mapping as a look per world |
| Water | `src/world/water.ts`, `src/world/water/` | Bodies of water and of lava |
| Scatter | `src/world/scatter.ts`, `src/world/scatter/` | The Moon's open ground between its places |
| Life | `src/world/life/` | The fence, the plants, the beings, settlements |
| Dress | `src/world/dress/` | What a pack dresses its world with |
| Meteors | `src/world/meteors/` | Meteor showers that dig craters: one kit, installed by each pack that has showers |
| Wormhole | `src/world/wormhole.ts`, `src/world/wormhole/` | One end of the wormhole: one module, installed by two packs |
| Mark | `src/world/mark.ts`, `src/world/mark/` | What the visitor plants, on any world |
| Rocket | `src/world/rocket/` | The Moon lander as a ship with moving parts, and what the Mars ship's builder borrows from it |
| Liner | `src/world/liner/` | The Mars ship |
| Flight | `src/world/flight/` | The two ships between trips, and every trip between worlds |
| Space | `src/world/space/` | Open space: what a trip sees once it leaves the ground |
| Zones | `src/world/zones/` | The Moon's twelve places and the bug hunt |
| Mars | `src/world/mars/` | Mars's four places, its colony and its dressing |
| Companion | `src/world/companion.ts`, `src/world/companion/` | The creature that travels with the rover |
| The prop kit | `src/world/props.ts`, `src/world/materials.ts`, `src/world/text.ts`, `src/world/breakage.ts` | The builders, materials and text every place is made from |

**Terrain.** `createTerrain` owns the ground of every world and answers three questions for any point: `heightAt`, `normalAt` and `surfaceAt`. They answer for the world the point belongs to, built or not; over a world whose ground is not built they say `NO_GROUND`, straight up and `'void'`. At boot, `prepareHomeTerrain` builds the Moon’s field and surface in slices with a 12 ms budget, yielding to the browser between slices. The terrain install attaches the collider and tiles and uploads the textures. Other field and platform worlds are raised from their `WorldDef` on the first `ensure` call, with `ctx.stream.breath()` between slices. There are three kinds. A `'field'` is one height grid (`src/world/terrain/field.ts`) that feeds three things which must agree to the centimetre: the drawn tiles (`src/world/terrain/surface.ts`), the Rapier heightfield and the lookup. Its layers are applied in a fixed order: plain and landforms, craters, level zone discs, basins, graded roads, the rim, and last the fresh craters kept from earlier visits. `'platforms'` are decks declared as data (`src/world/terrain/platforms.ts`): exact shapes with their own colliders, lookups and a plain default slab each, so a world is drivable before its art exists. `'custom'` is ground a pack supplies itself (`TerrainApi.provide`). The Wheel uses it: a strip is neither a disc on a square grid nor a set of level decks, so its pack lays its own height grid, collider and floor and hands the lookups over (`src/worlds/wheel/pack/ground.ts`). Everything is seeded (`src/world/terrain/noise.ts`), so the same world comes out on every device. `src/world/roads.ts` holds the smoothed road centre-lines that the terrain, the scatter and the map all read, so they agree on where the roads are.

A field can also be dug while the game runs. Where a world's ground data says `craters.fresh`, its ground has a `dig` (`TerrainWorldApi.dig`): the height grid, the Rapier heightfield, the drawn tiles and the paint change together inside that one call, in a fixed step, so that a meteor's crater is real ground the rover drives into. The one collider stays and is given a new shape, because a collider swapped for another would leave the wheels' rays without ground for a step. Two files make the dig possible:

- **The tile cutter** (`src/world/terrain/tiles.ts`) turns a grid of heights into the geometries the ground is drawn with, one a tile, with as few triangles as each plane takes. It stands apart from the surface and is handed only the grid's numbers and the heights. The two passes that cut the whole grid when a ground is built (`all`) are the same two that cut again the one to four tiles a dug window of heights can reach (`again`), so nothing cuts the ground after the build by other code than during it.
- **The store of fresh craters** (`src/world/terrain/fresh.ts`) keeps the newest bowls of each world in the browser. A ground that is built again is dug from them last of all its layers, so that every pebble, plant and lamp placed afterwards stands on them like on any other ground. A kept bowl that today's data has built over is dropped, never mended.

**Sky.** `createSky` draws the sky and owns the lights, the fog and the tone mapping. Every world's look is data (`WorldDef.sky`), compiled into a table by `src/world/sky/looks.ts`; `'space'` is the look for open space between the worlds. `setLook(from, to, t)` shows one look or a blend of two, and only ever changes uniforms and the properties of lights that already exist, so switching never makes three.js rebuild a shader. The light rig (`src/world/sky/lighting.ts`) is one shadow-casting sun, a hemisphere fill, a faint second light and the distance fog; the sun stands in the same direction on every world (`SUN`). The rest of the folder is the dome (`src/world/sky/dome.ts`), the stars, the bodies in five families (`src/world/sky/bodies.ts` and the folder `src/world/sky/bodies/`: a rocky world, a banded giant, a black hole, a small lumpy moon and a ring habitat), one cloud layer, and optional extras (meteors, dust motes, lightning). A body in a world's sky may be another world as it looks from space, and every world's sky hangs some of the others. `prepare(world)` compiles what a world's sky needs ahead of time; the loader calls it. The sky follows `world:change` by itself, except while a trip is in the air (`ctx.worlds.travelling`), when `src/world/space` sets the look each frame.

Three things in the sky were added for travel and for the Wheel. `ctx.sky.addBody` hands out a body that the caller places each frame: a trip's globes are made with it. A string of satellites (`src/world/sky/train.ts`) is the sky's own: it passes over the ground of the two worlds that have one, rings a globe seen from space when a trip asks (`ctx.sky.train.ring`), and over the home world, once the lander is complete, it is one point of light: the ship that waits above. And over a world that spins (a look with a `turn`: the Wheel) the whole sky wheels about the world's east-west axis; the angle runs down when a trip begins and comes up again with the look on arrival.

**Water.** `createWater` keeps bodies of water. Whoever owns a hollow fills it with `ctx.water.add` and empties it with the handle it gets back: a place that owns a basin, or a pack for its sea or its lake of lava. From then on `levelAt` and `bodyAt` answer for it, loose props float in it, and `splash` and `ripple` draw on it. One shader draws every body; lava is a body with a lava look that is not `swimmable`. The rover's own floating and paddling is in `src/vehicle/rover.ts`, which reads the level and the swell from here.

**Scatter.** `createScatter` composes everything on the Moon's open ground between its places: lamp posts, edge studs and direction signs along the roads (`src/world/scatter/wayfinding.ts`), eight things to find off the roads (`src/world/scatter/discoveries.ts`), rocks, patrol drones and marker lights. What keeps it cheap is how it is drawn: static things are merged into one batch per map sector (`src/world/scatter/sectors.ts`), which culls itself by distance, and every light halo is one instanced mesh (`src/world/scatter/glints.ts`). The layers take the ground they work on as a parameter, so other worlds' dressing composes the same code.

**Life.** Every world looks inhabited, and the life kit is how. `makeFence` (`src/world/life/fence.ts`) answers "may something stand here" from the world's data and its built ground: not beyond the radius, not on a zone, a road, the pad's apron, a bare strip or the settlement, not on void, lava, water or steep ground. One fence serves every layer of a world. The plants (`src/world/life/plants/`) are a world's species (`src/world/life/plants/worlds/<id>.ts`) built from parametric shapes (`src/world/life/plants/archetypes.ts`) and registered as two stream layers by `createPlants`: what is drawn, and what the rover can touch. The beings (`src/world/life/beings/`) are drawn as a herd, a few instanced meshes per people, and live as bands, the beings of one place going about their day; they notice the rover, step aside and have no collider. `declareSettlement` (`src/world/life/settlement.ts`) declares a settlement as one site of its world.

**Dress.** The dress kit is what a pack dresses its world with, in one style: `dressWorld` (road furniture, rim markers and a streamed rock field from the world's data), `createRockField`, `makePort` (the standard pad a ship stands on), `makeChapterBoards` and `makeCardBoards` (the boards a world's chapter is read on), deck pieces for worlds of decks (`src/world/dress/deck.ts`), and `parkKit`.

**Meteors.** `createMeteorShower` (`src/world/meteors/index.ts`) is one kit for every world that has showers. A pack installs it with its own table (a `ShowerDef` in `src/worlds/<id>/showers.ts`) and with what it knows of its own ground: the Moon's pack and Mercury's do. Every few minutes of free driving the sky falls: rocks are marked on the ground, land, throw the rover and what lies loose, and dig a crater through the terrain's `dig`. It is played, not shown: nothing holds the rover or takes the view. Where a rock may land is `src/world/meteors/sites.ts`, the law of a landing `src/world/meteors/plan.ts`, and what is drawn `src/world/meteors/look.ts`.

**Wormhole.** `createWormholeEnd` (`src/world/wormhole.ts`) is one end of the wormhole between Saturn and the black hole. It is a shared module that two packs install, each with its own row of the table in `src/contract/wormhole.ts`, so the two mouths are the same thing and neither pack carries the other's code; the module imports no pack. A mouth pulls the rover (a push), takes it, and plays a passage through a throat while the far world is loaded with `ctx.worlds.load`. The rover is weightless and under the visitor's hand throughout. The hand-over at the far end is a placement: `rover.teleport` to the far mouth's deck, behind a white curtain, which changes world in the ordinary way. If the far world cannot be built the rover is turned back to the end it came from.

**Mark.** `createMark` (`src/world/mark.ts`) is installed at boot and works on every world. When the rover stops on open ground it offers a seed through the ordinary interact prompt (one interactable, added once and parked far away while nothing is offered). What is planted is one more plant of its kind in that species' own instanced mesh, so it draws with the world's wild plants, and the world's own rules decide what that ground grows. The keeper is `src/core/marks.ts` and the law of growth is `src/contract/mark.ts`; `src/world/mark/collars.ts` draws the rings of light round what was planted.

**Rocket.** `src/world/rocket/` is the Moon lander. `makeLander` returns the whole ship as a `Lander` (`src/contract/ship.ts`): three sections, a ramp, a mating shutter, legs, flames, a cabin the rover drives through, and everything solid of it on one fixed body. The folder's `index.ts` is its one door, and what it offers besides is `makeSection` (one loose section, for the launch complex's crane), `makeLaunchTower`, `createPadEffects` (smoke and dust at a pad, and the trail of a burn), and the flames, lamps and loose things that the Mars ship's builder borrows. Nothing here decides when anything happens: the flight flies the lander and the launch complex stacks it.

**Liner.** `src/world/liner/` is the Mars ship. `makeLiner` returns a `Ship` and builds nothing in the call: the outside (`src/world/liner/hull.ts`) is built on the first `ensure('outside')`, the three decks (`src/world/liner/rooms.ts`, `src/world/liner/boards.ts`) on `ensure('inside')`, which the ship calls itself when a rover is on its outer lift. `src/world/liner/solids.ts` is what is solid, on one fixed body, and `src/world/liner/lifts.ts` what moves by itself. Each ship carries a credit plaque for the real craft its model is shaped after; the plaques' words are `LANDER_PLAQUE_BODY` in `src/world/rocket/rocket.ts` and `PLAQUE_BODY` in `src/world/liner/boards.ts`, and those two strings are the only ones in which a maker is named.

**Flight.** `createFlight` (`src/world/flight/index.ts`) fills the `ctx.flight` slot and belongs to no world. Between trips it keeps the right ship standing on the pad of the world the rover is on, runs the lander's opening after its last section is stacked, knows which ship the rover is aboard, and lists the pads aboard as interactables. It is also where each of the three ways between the worlds begins. Everything else about a trip is in [section 14](#14-travel-between-the-worlds), and the sequences are in [flows.md](flows.md).

**Space.** `createSpace` (`src/world/space/index.ts`) makes the one `Space` (`src/contract/space.ts`) that a ship's trip and the rover's own flight both stage their sky through: the hand-over between a world's ground and its globe, the globes themselves, the glow over the change, and a string of satellites that passes a ship.

**Zones.** `src/world/zones/` holds the Moon's twelve places. Each is a factory (`createLandingZone`, `createProjectsZone` and so on) in a file of its own, with a folder of parts beside it, and each is installed by the home pack as one site. By their `kind` in the Moon's data, six are `'portfolio'` places, five are `'activity'` places, and one, the launch complex where the Moon lander is stacked, is the `'port'`. `src/world/zones/bughunt/` is the bug hunt, a collection that runs across the Moon's places.

**Mars.** `src/world/mars/` holds Mars's four places (`src/world/mars/base.ts`, `src/world/mars/canyon.ts`, `src/world/mars/mesa.ts`, `src/world/mars/dunes.ts`), its colony (`src/world/mars/colony.ts`: a row of habitats with settlers of its own, declared as the site `mars:colony`) and its dressing (`src/world/mars/dressing.ts`), each of the places with a folder of parts. They are imported by `src/worlds/mars/pack.ts`. The worlds added later keep their own code in their own pack folder instead.

**Companion.** `createCompanion` is one system installed at boot, after the rover, the camera and the audio. The creature follows beside the rover on every world, reacts to hops, landings, medals and stamps, hovers over whatever is in focus, and goes with the rover on every carry (`rover:shift`). It has no body in the physics. Its look is `src/world/companion/creature.ts`. The visitor can send it home from the pause menu (`companion:show`, `companion:change`).

**The prop kit.** `src/world/props.ts` is the set of builders places are made of: plain functions `makeX(opts)` that return a group (or an object with an `update`), and `createPropSet`, which places props with their colliders, spawns loose ones, and disposes everything it made. `src/world/materials.ts` has the three material factories everything uses: `mat` (lit, flat-shaded), `glow` (unlit and brighter than white, which is what the bloom looks for) and `holo`. Their results are cached and shared, and must never be mutated. `src/world/text.ts` draws text onto canvases and returns the textures and meshes that carry it. `src/world/breakage.ts` is what a place needs to make its own meshes breakable.

### Where to look

- `src/world/terrain.ts` (header: the three kinds of ground)
- `src/world/sky.ts`, `src/world/sky/looks.ts`, `src/world/sky/lighting.ts`
- `src/world/life/index.ts` and `src/world/life/plants/index.ts` (headers: a world's life in a few lines)
- `src/world/dress/index.ts` (the dress kit's list)
- `src/world/props.ts` (header: the kit, the conventions)
- `src/world/terrain/tiles.ts`, `src/world/terrain/fresh.ts`, `src/world/meteors/index.ts` (a crater from the sky to the stored ground)
- `src/world/wormhole.ts` (header: why it is shared, the passage, every way out)
- `src/world/mark.ts` (header: why planting is built as it is)
- `src/world/rocket/index.ts`, `src/world/liner/index.ts` (the one door of each ship's folder)
- `src/world/flight/index.ts`, `src/world/space/index.ts`

---

## 8. Rendering

### The renderer and the scene

`Game.create` makes one `THREE.WebGLRenderer` on the page's canvas, one `THREE.Scene` and one `THREE.PerspectiveCamera` (its lens is `CONFIG.camera`). The renderer's output colour space is sRGB, its shadow map is on or off by the quality tier, and its per-render counters are reset once a frame by the game, so that the draw calls of every pass add up.

What hangs in the scene:

- one group per world, named `world:<id>`, of which only the shown one is visible (and none in open space);
- inside a world's group, its terrain, whatever its pack installed, and one hidden-until-ready group per site;
- at the root, what belongs to no world: the `sky` group and the lights, the rover, the two ships, the launch plate, the companion, and what a trip hangs there for its length.

Lighting, fog and tone mapping belong to the sky ([section 7](#7-the-shared-building-blocks-under-srcworld)). The tone curve in `src/render/tonemap.ts` preserves the palette below the knee and leaves headroom for bright reflections.

On medium and high, `src/world/sky/environment.ts` draws a shared HDR panorama and filters it for different surface roughnesses with three.js’s PMREM generator. The sky balances that light against the hemisphere fill as the look changes. The sun casts filtered shadows in a box that follows the rover or the current focus. Low uses the fill alone for indirect light and skips the shadow map.

The nebula in `src/world/sky/nebula.ts` integrates light and absorption through a volume once per quality change. The dome samples that image along the star band, fading it with the stars. Near the black hole it inverts the stars’ lens equation to find which part of the gas each ray sees.

For worlds with an `atmosphere`, `src/world/sky/atmosphere.ts` integrates the scattering of sunlight through layers of gas and suspended particles. The sun holds a fixed elevation, so each world needs just two rows of a shared texture. The dome reads them by elevation, applies the Rayleigh and Henyey–Greenstein phase functions for the current direction and fades the result out on ascent.

Where `cloudCover` is positive, `src/world/sky/clouds.ts` traces rays through a curved cloud layer. Samples toward the sun put the lower clouds in shade. The layer shares one 128 KiB density texture across worlds. The low, medium and high tiers take 5, 8 and 12 view samples respectively when building the cache. `src/world/sky/cloudCache.ts` stores optical depth and light for three layers, with both clear and storm values packed into each texture. The display shader moves the layers and blends the weather each frame. Reduced motion holds the wind still.

The field terrain packs directional erosion into the alpha channel of its grain texture. `src/world/terrain/erosion.ts` accumulates runoff on a seeded tile, and the ground shader aligns the channels to the slope. This changes colour, normals and roughness while preserving the height grid under the wheels.

Water uses the same swell clock and wave coefficients as the physics. Shorter ripples, foam and sky reflections come from `src/world/water/ripples.ts`. The sea and Earth's breaking wave share a mipmapped texture. The lava shader keeps its crust and glow.

The rover packs roughness, metalness and emission into its merged geometry (`src/vehicle/finish.ts`). Its boost and lift plumes share geometry within each set of nozzles. The loose asteroids around Ceres also use instancing. The vertex shader turns and moves them from fixed instance data, while the climbable rocks keep their landing surfaces level. Each belt uses a coarser mesh once all its rocks are small in the view. Near and far thresholds differ to avoid rapid switching. Moon and Mars rubble each use a single instanced batch. The visible instances occupy the front of the buffer, so the renderer can skip distant rubble without rewriting the entire array.

### The render path

The diagram shows what happens to one frame's picture; an arrow means "then", with the condition on its label where there is one.

```mermaid
flowchart TD
  frame["Game.frame<br/>src/core/game.ts"]
  upload["One upload draw, if a world or a site is waiting for one<br/>src/core/worlds.ts"]
  pipe["RenderPipeline.render<br/>src/render/postfx.ts"]
  warm["Scene warmer<br/>compiles the whole scene with the first frame and after a change of tier"]
  view["three.js decides what is in view<br/>by its tests of a sphere and of a box against a view,<br/>which the lean and the ring wrap"]
  shadow["Shadow map<br/>from the world as it stands, unbent and upright,<br/>on a ring unrolled round the roll's centre"]
  draw["Main pass<br/>bent, leant and rolled in the vertex stage,<br/>tone-mapped and sRGB-encoded in each material"]
  buffer["Half-float scene buffer, encoded like the canvas<br/>multisampled on the high tier where it is affordable"]
  bloom["BloomPass<br/>selects bright highlights gradually and blurs them"]
  comp["CompositePass<br/>smooths edges if needed, adds glow and grades the image"]
  screen["The canvas"]
  frame --> upload
  upload --> pipe
  pipe --> warm
  warm --> view
  view --> shadow
  shadow --> draw
  draw -->|"bloom on and the chain in use"| buffer
  buffer --> bloom
  bloom --> comp
  comp --> screen
  draw -->|"bloom off, nofx, the chain failed, or a place asked it to stand aside"| screen
```

The three middle boxes are three.js's own `renderer.render`, drawn apart because each is touched: what is in view is decided by tests that two systems of the game stand in for, the shadow pass is given an array of its own, and the main pass reads the shared uniform. All three are described under [the shared uniform](#one-shared-uniform-that-bends-leans-and-rolls-every-material) below.

### The post chain

`createPostFX` (`src/render/postfx.ts`) returns the `RenderPipeline` the game draws through. With bloom on, materials tone-map and convert to sRGB in their own shaders as they do on the canvas. The half-float scene buffer preserves values above white from bright reflections, the sun, plasma and luminous materials.

After the `RenderPass`, `CinemaPass` in `src/render/cinema.ts` reads scene depth for ambient occlusion, sunbeams and lens effects. `BloomPass` selects highlights with a soft knee around the current look’s `GLOW.threshold` and blurs them down and back up a small pyramid. `CompositePass` combines the glow with the scene in linear light, rolls off highlights and applies a warm highlight and cool shadow grade, a vignette and dithering. The latter two passes live in `src/render/bloom.ts`.

On high quality, the previous view provides visible reflections for water, camera motion blur and temporal smoothing. Water falls back to the sky where tracing fails. Camera cuts and scene changes invalidate history. The scene, depth and temporal history use the same pixel grid as the drawing buffer. Only the adaptive resolution controller changes its size. The final display pass restores fine contrast while keeping the history unsharpened. Low quality and sustained pressure bypass the depth effects and temporal passes. Reduced motion suppresses jitter, blur, shafts and automatic solar crossings.

`src/render/lettering.ts` cancels camera jitter for signs, labels and painted text. It samples a sharper mip level up close and returns to normal filtering at a distance. Dedicated opaque screens use display-space filtering. The float scene buffer marks opaque lettering surfaces with `SCREEN_INK_ALPHA` to skip edge smoothing, motion blur and temporal blending. Transparent lettering keeps its normal coverage. The gate uses a constant blend factor for its fade as the rover drives through.

**Settings → Sharpness** saves Off, Mid or High in `zemanister.sharpness`, with High as the default. High graphics uses the final display pass. Medium and the fallback under load reuse the edge filter's samples. Only one pass applies the effect per frame. Low graphics skips both passes.

Each world sets its own exposure, contrast, saturation and temperature in `sky.grade`. Flights interpolate exposure in stops and the other controls linearly. The strongest saturation changes go to muted colours so the signs remain readable.

With bloom off, plain `renderer.render` skips both glow and grading. A place can request this path while the chain stays built with `claimPostAside` in `src/render/postfx.ts`. Ceres’s workshop uses it to show what the chain adds. `postDrawnBy` says which way the last frame went.

The chain is built on first use, so a device that never enables bloom never allocates its buffers. Where `EXT_color_buffer_float` is available the glow pyramid stores positive RGB in four bytes per pixel (R11F_G11F_B10F). The scene keeps its RGBA16F buffer and the half-float fallback remains available for bloom. It protects itself in several ways:

- Rendering "like the canvas" into a target leans on an internal convention of three.js. `probeDisplayEncoding` checks that it still holds; if it does not, or if anything else fails, the pipeline falls back to drawing directly, for good.
- Adaptive graphics uses FXAA inside the composite pass and starts bloom at 40% of the smaller of CSS and buffer dimensions. With adaptive graphics off, the bloom scale is 50% and high quality uses multisampling up to `MSAA_MAX_PIXELS`. A watchdog (`watchFrameTime`) drops multisampling if frames stay slow.
- `?nofx=1` uses no chain at all, and `?aa=msaa|fxaa` pins the anti-aliasing mode.

### Compiling before showing

The first draw of a shader program stalls the frame. `src/render/prewarm.ts` compiles programs before anything is drawn with them, under the very conditions of a frame (the scene's own lights and fog, and the target the scene is really drawn into), because three.js keys a program on those conditions. On browsers with `KHR_parallel_shader_compile`, boot calls `RenderPipeline.prewarm` after water and continues immediately with flight. The scene warmer still compiles the whole scene, hidden things included, with the first frame and after a change of tier. The world loader calls `prewarm` for each new world or site before it shows.

### Quality tiers

`Quality` (`src/core/quality.ts`) holds one of three tiers: `low`, `medium`, `high`. A tier is a set of `QualitySettings` (the table `TIERS`): the pixel ratio cap, whether there are shadows and how large their map is, whether there is bloom, and `detail`, a multiplier for optional detail that systems read to thin particles and planting.

- **The first tier.** A touch device starts on `medium`, anything else on `high`. `?q=low|medium|high` or a tier stored from an earlier visit overrides that and pins it.
- **Stepping down by itself.** `Game.measure` watches the frame rate once a second. If it stays below a line (`SLOW_FPS`, or `SLOW_FPS_HIGH_TIER` on the high tier) for `SLOW_SECONDS_BEFORE_STEP_DOWN`, it calls `quality.stepDown()`. That gives up the cheapest thing first: the stream's reach, in up to `REACH_STEPS` steps, and only then one tier. The watchdog stands down while the tier is pinned, in debug, before the start, while paused, while a place is showing the engine's own workings (`ctx.state.inspecting`), and while a world is loading or has only just finished.
- **Coming back.** The reach comes back by itself after a stretch of easy frames. A tier, once given up, does not.
- **Who follows.** A change of tier emits `quality:change`. The game resizes the renderer, the post chain reconfigures or releases its buffers, and the sky and other systems re-read the settings.

### Adaptive graphics and timing

The adaptive setting defaults to on and applies even to a pinned tier. The canvas starts at up to 2.3, 1.5 or 0.9 million pixels on high, medium or low, within the tier’s device pixel ratio cap. Shadow maps use 2048, 1536 or zero pixels per side. Switching adaptive graphics off restores the tier’s normal pixel ratio, anti-aliasing, bloom and shadow settings.

After five consecutive seconds of good frame pacing and low measured CPU and GPU time, adaptive rendering can raise each dimension by up to 16% within the display and tier limits. This extra step requires GPU timing support. If the extra pixels put the GPU over budget, the controller drops the step and waits at least 45 seconds before retrying.

`src/core/resolution.ts` tracks late frames against a 60 Hz target. Sustained pressure reduces each buffer dimension in steps to 88%, 76% and 65% of the cap. A slow simulation can shorten the background work budget without cutting pixels. Draw submission may block on the GPU, so it counts toward a CPU bottleneck only when the GPU timer shows spare time. The controller waits for three clear one-second windows before restoring effects and the usual background budget. Pixel recovery needs a run of easy frames and backs off after an unsuccessful increase. If a trial reduction leaves the browser at a steady 30 Hz with spare processing time, the controller restores detail. Uneven intervals or high costs end that exception. Each step sends a resize before drawing, preserving world detail, physics, camera framing and CSS layout.

`src/core/performance.ts` keeps 300 frame intervals and CPU costs in typed arrays. Only a reader computes percentiles. GPU time comes from one reusable, asynchronously polled WebGL timer query sampled every 15 frames when available. A disjoint result is discarded. Loading, pausing, inspecting and hidden tabs interrupt measurement. A change of world or quality clears the history. A stationary pause menu limits the scene behind it to four draws per second. Photo mode, uploads, resizing and explicit test steps can still redraw immediately.

### Expedition scenes and memory

`src/expedition/index.ts` owns the equipment and the handover between the rover and a mission. Suit and drone pilots use the existing camera and a separate hold on the rover. An interior replaces the surface draw while the player is inside. The game keeps the world and its state in memory. The cave worker transfers its geometry buffers to the main thread. A launch ticket prevents an async load from reopening a cancelled mission. Interior rendering defaults to the existing WebGL renderer. The optional WebGPU renderer is imported on demand and owns a separate canvas until the player leaves or the device is lost.

The Archive records poses at 12 Hz in a fixed eight-second ring. It draws a replay on demand. Live capture starts only from the recording control. The project lab, museum and local guide use the portfolio entries in `src/content.ts`.

`src/render/residency.ts` tracks GPU copies of registered world-specific terrain and sign maps. Camera arrivals retain the last two, three or five worlds on low, medium or high quality. Eviction keeps the CPU sources for re-upload and leaves shared textures alone. The loader restores one texture per animation frame on a return trip.

### Far culling

Field tiles use their bounding boxes for camera and shadow visibility. Each box spans the standing terrain and the full drop of the curved rim. It moves with the world during flight. While the rover's dome, lean or ring roll displaces vertices beyond that range, the tiles use the existing sphere test.

On the Moon, low quality selects a second index range for terrain tiles beyond 88 m. The detailed range returns inside 76 m. The ranges share vertices and all border segments, so switching or re-cutting a crater preserves the seams. The regular height grid, collision shapes and the ground beside the rover stay at full detail.

`src/core/occlusion.ts` builds a hierarchy of minimum terrain heights. When the camera and world transforms allow a conservative test, a ridge can hide a distant object's full bounds. Active shadow casters stay available to the shadow pass.

`createFarCull` (`src/core/farcull.ts`) is the last system in the update order. From any place the view runs right across the map, and without it every bench and lamp of every other place would be drawn as a speck. It leaves a thing out once it is both far away and small for that distance; large things (a place's landmark, its merged batches) always stay, so the skyline keeps its shape.

- It searches the shown world once a second. Newly discovered objects get one draw to establish their world matrices before the next frame judges them.
- It hides a thing through its layer mask, never through `visible`, which belongs to the thing's owner.
- It skips subtrees that cull themselves (the terrain, the sky, the scatter's sectors, the rover, and anything marked `userData.selfCulled`).
- It judges everything afresh each frame from where the camera is, which is why it keeps its turn in photo mode.
- A camera high above the ground sees everything: that is the opening sweep. A trip between worlds and a view that turns round a ship take the camera as high and are no sweep, so the cull does not open for them, and small things still go out by distance.
- It judges by size in the picture, so a wider resting lens shortens its distances. A port rests the view on a lens of up to 60 degrees to show a ship that stands on its pad; a thing is then as many pixels across at about two thirds of the distance, and that is where it goes out. Only the resting lens (`CameraApi.rest.fov`) counts, not the boost's kick, which comes and goes.
- It judges a thing by where it is drawn. A world that a ship's climb has sunk is judged where it is sunk to. On a ring, where the land across an end of the strip is drawn beside the rover, the distance along the strip is wrapped by the ring's length, so nothing small comes or goes in the frame of a carry.

### One shared uniform that bends, leans and rolls every material

Three effects in the game change where things are drawn without changing where they are:

- **The bend.** On a world with a curve rim the ground past the radius is level, and it is the picture that curves. Every vertex is drawn lower than it stands: by the world's own curve as seen from the middle of the world, and, as the rover drives out, by a dome that travels with the rover. The result reads as one unbroken drive round a small planet.
- **The lean.** Round the black hole every vertex above a floor is drawn nearer an axis than it stands, the more the higher it is, so that masts, lamps and a ship on its pad tip towards the hole.
- **The roll.** The Wheel is a new kind of ground: a ring. As the world stands it is a level strip, long from north to south, with the ground, the colliders and every lookup those of the strip. The picture rolls that strip round an axis that runs east-west, one radius over the roll's centre, so that the land goes up ahead and behind and over the rover's head. The strip is exactly two pi radii long, so a vertex and its image one length further on are drawn at the same point: the far side closes by arithmetic, and a rover carried one length along the strip changes nothing on screen.

All three are done by one uniform, `zemanisterBend`, backed by one `Float32Array` that never changes identity (`BEND` in `src/render/bend.ts`). It holds `BEND_SLOTS` four-component vectors, six of them:

| Slot | Whose | What it holds |
| --- | --- | --- |
| 0 | The edge | The rover's position, the weight of its dome and its far slope |
| 1 | The edge | The centre of the world on show as it is drawn, its radius and its fall |
| 2 | The lean | The axis, an inner radius and the gain |
| 3 | The lean | The rover's position and the height above which things lean |
| 4 | The lean | The surge: its phase and its depths |
| 5 | The ring | The roll's centre, its radius (zero: nothing is rolled), its floor's height and the half-width of a level column round the centre |

**How every material gets it.** `installBend()` edits three.js's shader library once, before anything is compiled:

- the shared chunk `common` gains the uniform and the functions;
- the chunk `project_vertex` is changed so that the projected position goes through `zemanisterBent`;
- the sprite shader, which has no such chunk, is changed to move the whole sprite by the bend, the lean and the roll at its centre;
- the uniform is added to the uniform table of every built-in material type except those in the set `UNBENT`: the depth and distance materials, which draw the shadow pass, and the screen-filling ones (`background`, `backgroundCube`, `cube`, `equirect`), which are no part of the world.

three.js clones a material type's uniform table for each material but hands a typed array on by reference, so every material of every built-in type reads the one array and no material needs a hook of its own. That leans on three.js's internals, so `installBend` tests it and refuses to install if it is no longer true; then nothing is bent (`bendReady()` is false and the array is kept at zero), which is always a correct picture.

A hand-written shader that draws something of the world joins in with two lines: it lists `BEND_UNIFORM` among its uniforms and includes `BEND_PARS`, then calls `zemanisterBent` on its view-space position. The rover's dust and tracks and its translucent ghost, the sparks of a broken prop, the water and its spray, the scatter's glints, the ships' flames and pad effects, the wormhole, the meteors' streaks and Earth's wave all do, among others. (The terrain's surface needs no such lines: its material is a built-in one, bent like the rest, and what it adds in `onBeforeCompile` only reads the same uniform to paint the far side.) The sky's shaders include none of it: the sky is never bent.

**Who writes it.** Three small systems, each once a frame, each after the rover and the camera, in this order:

- `createEdge` (`src/core/edge.ts`) measures how far past the radius the rover is and writes the edge's part. The dome's weight is zero whenever the picture is not the rover's own (the rover is stowed, a cinematic runs, the camera is away, a trip between worlds is in the air). With no world on show, in open space, nothing is bent at all. A world that a ship's climb or landing has sunk and slid in the picture is bent round where it is drawn: the centre in slot 1 is the world's own plus `SUNK` (`src/contract/space.ts`). The system also keeps `edge`, a small state object that other systems read to behave differently out there: the shadows fade, the minimap blanks, located sounds duck. And it owns `claimFlat`, by which a place may ask for the world's own curve to be laid flat for a while (Ceres's workshop, to show how the bend works).
- `createLean` (`src/core/lean.ts`) writes the lean's part. A pack does not write the uniform itself; it only asks, with `claimLean(world, source)`. The reason is in that file's header: a pack's systems are updated only while their world is shown, so a pack that wrote the uniform could never take its lean away again, and the next world would be drawn leaning. The core's system has its turn on every frame and writes zeros unless the world in the picture has a claim. The strength a claim asks for is eased in and out, and cut wherever the picture is cut anyway (`rover:teleport`, `rover:respawn`, `world:change`, another world coming into the picture, and always with reduced motion). The black hole's pack claims its lean in `src/worlds/blackhole/pack/tide.ts`.
- `createRing` (`src/core/ring.ts`) writes the roll's part, and the core owns it for the lean's reason: a pack that wrote the roll could never take it away, and the next world would be drawn rolled up. It writes zeros unless the world in the picture (`ctx.worlds.shown`) is a ring. Where the roll's centre lies is a function of where the rover is (`ringCentre` in `src/contract/ring.ts`): far from the pad the rover is the bottom of the ring; near the pad, and all through a ship's trip, the centre is the pad and the level column round it is wide enough for a ship, its lift and the rover on it to stand in one rigid column. The function is continuous, so nothing is eased in time. The system is also the writer of `ROLL`, the contract's own copy of the roll, which every TypeScript helper of the ring reads. `?ring=flat` keeps the radius at zero and draws the strip level, for comparison.

**What is in view, and what "judged where it is drawn" means.** three.js leaves a thing out of the picture when its bounding sphere is out of view, and the sphere is where the thing stands. Each of these effects draws things somewhere else, so wherever a thing is judged it must be judged where it is drawn. Two of the systems above therefore stand in for three.js's own tests of a view, each chained on whatever stood there before it:

- **The lean widens.** `widenView` in `src/core/lean.ts` wraps `Frustum.intersectsSphere`, the one test that three.js's tests of a mesh, of a batch of instances and of a sprite all come down to. Every sphere is taken larger by `leanReach`, the most that anything inside it is drawn outside it. While nothing leans the test is three.js's own.
- **The ring maps.** On a ring nearly nothing is drawn where it stands: the land a way ahead is a wall and the far side is overhead. So while a ring is on show `src/core/ring.ts` puts its own functions in place of `Frustum.intersectsSphere` and of `Frustum.intersectsBox` (which the plants ask), chained on the lean's or on three.js's own. For the picture's frustum a sphere is tested where it is drawn: its centre goes through `ringMap`, the shader's arithmetic in TypeScript, and its radius is taken larger by the most the roll stretches a length (`STRETCH`). For a light's shadow frustum it is tested at its image nearest the roll's centre (`ringNear`), because the shadow pass draws the strip unrolled. A box is judged by the sphere round it. What is no part of the ring's picture is tested as it stands: a view without perspective (the post chain draws its one triangle through such a view) and anything that stands in another world's cell of the lattice. When no ring is on show both tests are the functions that were there.

Neither needs anything of whoever built an object: no bounding sphere of its own, no flag. Both lean on three.js's internals, prove at start that a mesh and a sprite still come through that one test of a sphere, and fall back safely if they do not. The lean then changes nothing. The ring has two fallbacks: if three.js's lights no longer say which frustum is theirs, a thing is kept when it is in view drawn, or unrolled, or as it stands; and if the test cannot be replaced at all, nothing under the ring's own group is tested for the view while it is on show.

The same rule reaches past three.js's tests. The far-cull judges by distance to where a thing is drawn (above). The camera rig keeps its lens over a ring's floor as drawn and inside its bore. The scatter's sectors, the plants and the mark take the distance to a thing's nearest image on a ring (`ringNear`). All of them read the one arithmetic in `src/contract/ring.ts`.

**Why it is done in the projection only.** The functions change the projected position and nothing else; the view-space position the rest of the shader uses stays as it was. That one decision keeps everything else simple:

- Fog, lighting and the flat shading are worked out in the world as it stands.
- The shadow pass draws the unbent, upright world, which is what the shadow lookups in the main pass expect.
- The physics never hears of it. Colliders, the heightfield and every height lookup are those of a level, upright world, so the rover drives on flat ground and nothing has to be simulated on a sphere or inside a wheel.
- With the weight, the fall, the lean's gain and the ring's radius all zero the functions return what they were given, bit for bit, so a world without these effects is drawn exactly as it was before they existed.

**The one exception is the unroll of a ring.** Light, shadow, fog and the eye's direction are reckoned where a thing stands, and on a ring a thing drawn beside the rover may stand one whole length away. So `installBend` also puts in an unroll, which acts on a ring and nowhere else (the header of `src/render/bend.ts` describes it):

- `project_vertex` first moves the view-space position by whole lengths to its image nearest the roll's centre, and only then rolls the picture. Fog and the view position are then those of the strip unrolled round the rover.
- A flat-shaded face takes its facet normal from the position as it stands, kept in a varying of its own (`zemanisterStood`), because a face across the cut would otherwise turn over.
- `worldpos_vertex` moves the world position the shadow lookups read to the same image.
- The shadow pass draws the casters at that image. The `depth` material type is given a second array, `BEND_SHADOW`, which is zero but for the roll's centre and minus its radius: that says "unroll, do not roll". The distance type is given nothing.

The seam of that reckoning is at the antipode, overhead, where no shadow reaches, and it moves with the rover instead of jumping at a carry. The unroll goes in whole or not at all: if three.js's chunks are not shaped as expected it is left out (`unrollReady()` is false) and the Wheel's shadows end at the line where the strip's two ends meet, which the code calls the Meridian. With the radius zero each of these steps hands back what it was given.

Code that must know on the CPU where something is drawn uses the TypeScript twins of the shader functions in the three contracts: `worldDrop`, `roverDrop` and `dropAt` in `src/contract/edge.ts`, `leanAt` and `leanReach` in `src/contract/lean.ts`, `ringMap`, `ringNear` and `ringRiseAt` in `src/contract/ring.ts`. The tile cutter uses `worldDrop` (`src/world/terrain/tiles.ts`), the lean system uses `leanReach` for the view test above and `leanAt` for its debug readout, and the ring's helpers are read by the systems named above. A search of `src` found no caller of the contract's `dropAt` itself when this was written: it is the TypeScript statement of what the shader's `zemanisterDrop` computes.

A second, smaller uniform belongs to trips. While a ship climbs or lands, the world on show is drawn off its own place (`SUNK`); so is the Wheel under a rover that flies itself, which is drawn away sideways. A hand-written shader that compares the camera's or a fragment's world position with a place of its world reads it as `zemanisterSunk` (`SUNK_UNIFORM` in `src/contract/space.ts`) and subtracts it first. The water, the wormhole and three packs (Earth's, Uranus's and the black hole's) do. It is zero at every other time.

### The lens at the black hole

One picture in the game is drawn by bending rays instead of by placing geometry: the light round the black hole (`src/worlds/blackhole/pack/lens.ts`, with the sheet that draws it in `src/worlds/blackhole/pack/lens/sheet.ts` and the law it follows in `src/worlds/blackhole/pack/lens/law.ts`). For every pixel the sheet turns the eye's ray once, where the ray comes closest to the hole, and looks where the turned ray meets the plane of the disc. What it finds there is the real disc, drawn by the disc's own pattern function, so the far side is seen arched over the shadow. That replaces what used to be modelled: the arch, the rim and the thin ring of light. Four decisions in it are of general use:

- **It is a mesh of the scene, not a pass over the picture.** The post chain has no depth to tell the far side from a lamp in front of it, and the low tier and `?nofx` have no chain at all. A sheet at the far plane, drawn after the world, lets the depth test do what no pass could: whatever stands nearer is never touched.
- **It is wanted by tier.** The medium and high tiers draw it; the low tier keeps the modelled picture (`?lens=0` and `?lens=1` override). While it is not wanted the sheet is not in the scene at all, because a hidden mesh would still have its program linked by the loader's upload draw and by the scene warmer.
- **The verdict comes from its own first draw.** A program that does not link must leave the modelled picture standing. So the sheet is in the scene and draws nothing until three.js has drawn it once; then its program is looked up, and either the lens is switched on and the modelled parts step aside, or the sheet is taken out for good. That first draw is, as a rule, the loader's upload draw, so the verdict is in before the world is shown.
- **Nobody ever sees both pictures.** The system only decides whether, and changes over between the two.

It costs one draw call and saves three while it is on. It is one of the shaders that read `zemanisterSunk`.

### The workshop: a place that shows the engine

Ceres's workshop (`src/worlds/ceres/pack/workshop.ts`) is a yard of benches where the visitor throws switches to see how this site is built. It is one place of one pack (the worlds, place by place, are the subject of [worlds.md](worlds.md)). It belongs in this document because everything it shows is the real thing, read from or switched in the running engine, and because several hooks in the core exist for it. Each hook is owned by the system it switches, for the reason the lean gives: a pack's systems stop when its world is not shown and could never take the switch back.

| Switch | What it shows | The hook it uses |
| --- | --- | --- |
| Wireframe, shapes | Every triangle of the picture as lines; every collider in outline | Its own (`src/worlds/ceres/pack/workshop/wire.ts`, `src/worlds/ceres/pack/workshop/shapes.ts`) |
| Meters | The frame's draw calls and triangles against the budget the world is held to | `viewBudget` in `src/contract/budget.ts`, the renderer's own counters, `ctx.stream.stats()` |
| Bend | The planet's curve laid out flat | `claimFlat` in `src/core/edge.ts` |
| Cells | The stream's cells drawn on the land, lit as they are built, and released to build again | `ctx.stream.solid`, `ctx.stream.ready`, `ctx.stream.park` |
| Glow | The picture without the post chain | `claimPostAside` in `src/render/postfx.ts` |

Three more things follow from showing the engine at work:

- **The frames are not judged.** While the rover is in the yard with a switch thrown that changes the picture, the workshop sets `ctx.state.inspecting`, and the watchdogs that give up quality (`Game.measure`, the post chain's) stand down. The game clears the flag on `world:change`.
- **Everything goes back by itself.** The switches that change the picture go back the moment the rover leaves the yard, and a run, a ship, a flight, a quick trip and leaving the world put everything back at once, from the event itself (`src/worlds/ceres/pack/workshop/breaker.ts`).
- **What a switch needs is not built with the place.** The collider lines' program and what the wireframe needs are made by a warm-up, a list of small pieces of work run through `ctx.stream.run` inside the frame budget, which starts only for a visitor who lingers in the yard or throws a lever.

Other worlds point at the workshop without importing Ceres's pack, through `src/contract/workshop.ts`.

### Where to look

- `src/core/game.ts` (`Game.create`: the renderer; `frame`: the draw; `measure`: the watchdog)
- `src/render/postfx.ts`, `src/render/bloom.ts`, `src/render/prewarm.ts`, `src/render/tonemap.ts`
- `src/core/quality.ts`, `src/core/farcull.ts`
- `src/render/bend.ts` (header: the six slots, the roll and the unroll), `src/contract/edge.ts`, `src/contract/lean.ts`, `src/contract/ring.ts`
- `src/core/edge.ts`, `src/core/lean.ts`, `src/core/ring.ts` (each header: why the core owns it, and what is in view)
- `src/worlds/blackhole/pack/lens.ts` (header: when the lens is wanted and how its verdict is reached)
- `src/worlds/ceres/pack/workshop.ts` (header: the switches, the leashes, the warm-up)
- `src/world/materials.ts` (`mat`, `glow`, `holo`)

---

## 9. Physics and the rover

### The physics service

`Physics` (`src/core/physics.ts`) wraps one Rapier world. Its gravity vector is the Moon's (`CONFIG.physics.gravity`) and its timestep is `CONFIG.physics.fixedDt`.

- **Static colliders.** `addStatic`, `addStaticBox` and `addStaticTrimesh` make immovable colliders; `removeStatic` takes one away.
- **Dynamic bodies.** `addDynamic(object, colliders, opts)` makes a simulated body from a three.js object. The object is re-parented under the group of the world it stands on, so it is drawn only while that world is shown, and it follows the body every frame. The body gets that world's gravity through a gravity scale. Bodies start asleep by default, so resting props cost nothing until touched.
- **Interpolation.** Each tracked body keeps its previous and current pose. After the fixed steps of a frame, `sync(alpha)` writes a pose between the two to the object, where `alpha` is the fraction of a step not yet simulated. Motion is therefore smooth at any frame rate while the simulation stays on its fixed step.
- **Fetching things home.** A loose body that falls below its world's floor, is pushed under the ground, or ends up off the map is put back where it was made. A place needs its own rule only for things that are merely out of reach.
- **Impacts.** `watchImpacts(collider, kind)` makes hard hits on a collider emit `physics:impact`, with a cooldown per collider. The audio and the camera answer.
- **Rays.** `castRay` finds the nearest solid collider along a ray.

`?physdebug` draws every collider as wireframe.

### The fixed step

The simulation advances in steps of a fixed length, whatever the frame rate. The frame loop accumulates elapsed time and runs zero or more fixed steps to catch up, capped by `CONFIG.physics.maxSubSteps`. In one fixed step, in order: every due system's `fixedUpdate` (input first among those that matter here, then the flight, then the worlds' systems, then the rover, then the ghosts and the tour, then the breakables), and then `physics.step`. This is why the rover makes its decisions in `fixedUpdate`: they are made just before the world is solved, at a rate that does not depend on the display.

### How the rover is driven

`createRover` (`src/vehicle/rover.ts`) builds a Rapier dynamic body with a convex hull for a chassis, and a ray-cast vehicle controller on it: the four wheels are rays with springs, not bodies. The file's rule is that physics decisions are made in `fixedUpdate`, and `update` only reads the simulation and animates.

`fixedUpdate` does, in broad order:

1. Nothing at all while the rover is stowed. While it is being stood back up, or is weightless, a step of its own instead (`stepRecovery`, `stepWeightless`).
2. Checks the limits of the world (`checkLimits`, below).
3. Reads the controls: `ctx.input.state`, or, while the rover is held, a neutral input (`HELD_INPUT`), on which step 6 applies the brakes.
4. Floats, where the water is deep enough (`stepWater`): buoyancy takes the weight off the wheels and paddles take over from the tyres. The two overlap on a shore, which is what makes driving in and out seamless.
5. Steers. The steering lock shrinks with speed, so the request never exceeds what the tyres can hold.
6. Works out the engine force and the brakes for each wheel, from the world's feel, the boost, the slope, and whether the handbrake is held.
7. Sums and applies the pushes (`applyPushes`). A rover that was sheltered for this step samples no push that belongs to a world.
8. Solves the vehicle (`vehicle.updateVehicle`) and reads what the wheels found: contacts, the ground's normal, slip.
9. Deals with what follows from that, in this order: with no wheel on the ground, thick air and steering in the air where the world's feel has them (`stepAir`); noting a spot the rover stands safely on (`noteSafe`, on worlds that recall to such spots); recalling a rover that hangs or is wedged where it cannot drive on (`recall('stranded')`, which ends the step); holding a parked rover still on a slope; the landing (`land`, which emits `rover:land`); entering and leaving the water (`followWater`); self-righting torque and yaw assist; the hop, if one was asked for (`hop`, or `leap` out of water); and standing a rover that lies on its side back up (`rightInPlace`).
10. Last of all, on a world with a curve rim or on a ring, carries the rover round if it is due (`carry`).

`update` then animates the running gear and the body, and feeds the effects (`RoverEffects` in `src/vehicle/effects.ts`): dust, tyre tracks, the boost trail, a contact shadow, and in water a wake and spray. All of it is pooled.

The other files of `src/vehicle`:

- `src/vehicle/tuning.ts` holds every number that shapes how the rover is built and drives on every world alike (`TUNING`), the wheel layout (`WHEELS`) and `suspensionFor`, which re-rates the springs for a world's gravity.
- `src/vehicle/mesh.ts` builds the rover's model from a handful of merged, vertex-coloured geometries (`buildRoverRig`), and the translucent ghost used for replays. It tags every vertex with what its colour stands for (`PAINT` in `src/contract/outfit.ts`), and it stands the mast and the eyes where `SEAT` in `src/contract/seat.ts` says, which is where the camera's seat puts its lens.
- `src/vehicle/outfit.ts` draws what the rover wears inside the meshes it already has. A paint is a rewrite of the tagged vertex colours; the pennant, the brighter lamps and the ring of lights are vertices kept in reserve at the end of two geometries, put on by drawing further into the same buffer (`fitOutfit`). No mesh, material, program, draw call or shadow is added. `ctx.rover.wear(outfit)` is the call, and `src/core/outfit.ts` decides what is worn.

### World feel

There is one rover for every world. What differs from world to world is data: the world's `gravity`, its `feel` (`WorldFeel` in `src/contract/feel.ts`), the height it falls out of the world at (`fallY`) and how it is put back (`recall`).

On `world:change` the rover calls `applyWorld(def, carried)`. It sets a gravity scale on the chassis (the physics world's gravity never changes), takes the world's feel with its defaults filled in, re-rates the suspension so the ride height is the same on every world, resets the grip a pack may have asked for, and tells the effects which world's dust to raise. A change that says `carried` does all of that without ending a float: the rover was not placed there. `WorldFeel` names the hop height, the tyres' traction budgets, the steering and engine budgets, and optional top speeds, brakes, hill assist, a cap on the fall speed, steering in the air and how quickly the boost refills.

What a world cannot say as data, its pack says in code, in two ways.

### Pushes and grip

- **Pushes.** `ctx.rover.addPush(push)` adds something that pushes the rover until its handle is removed: a wind, a pull towards a point. A `RoverPush` has a `sample(position, velocity, out)` function that writes an acceleration, and optional shares: `grounded` (how much is felt on the wheels), `lever` (how far ahead of the centre of mass it acts, which turns the nose), `steer` (how far it bends the path of a coasting rover), `whip` (how far the antenna hangs towards it) and `laden` (the push is weight, as a ship's burn is, and the engine labours under it). All pushes are summed once per fixed step, capped, and applied before the vehicle is solved. A push carries its `world` and is sampled only while the rover is on that world, so a pack adds its push once and it is there again on every return. A push without a world acts everywhere: the ships' burn and draught and the rover's own flight use such pushes. A push that throws is removed, so one broken wind cannot stop the rover's step.
- **Grip.** `ctx.rover.setGrip(scale)` scales the tyres' grip: below one is ice, above one a grip mat. It only stores a number, so a pack may call it every fixed step. It goes back to one on `world:change`.

### Held, stowed, weightless

| Mode | Call | What it means |
| --- | --- | --- |
| Held | `setHeld(true)` | The rover stays where it is with its brakes on; driving, boost and hop are ignored. For countdowns and set-pieces. Whoever holds it must release it |
| Stowed | `setStowed(true)` | The rover is put away for a set-piece that owns it: its body is out of the simulation and its mesh, dust, tracks and shadow are hidden. One caller is left, the black hole's fall, and only where the fall has to go dark because its pictures cannot be shown (`src/worlds/blackhole/pack/hole.ts`); played, the fall keeps the rover in the visitor's hands. No trip between worlds stows it |
| Weightless | `setWeightless(spec)` | For a place with no ground under it. Gravity is off, the wheels are not solved, and the chassis is locked level so it only yaws. The throttle thrusts along the nose, steering turns it, holding hop rises and holding boost sinks. Every limit that reckons with ground is suspended, and whoever sets the mode owns the bounds. It ends by itself on anything that places the rover and on a `world:change` that is not `carried`. Used in the black hole's fall and tesseract and at its dock (where `WeightlessSpec.spin` makes the steering change a kept spin), in a wormhole's throat, aboard a ship once its engines are cut, and for the whole of the rover's own flight |

### Moved without being placed

A ship, a lift and the rover's own flight ask a few things more of the rover, and all of them exist so that the rover can be moved without anything showing:

- `ctx.rover.shift(dx, dy, dz)` moves the rover by a vector with everything about it as it was: heading, speed, spin, the wheels, a float. The body moves, the drawn pose moves by the same vector, and `rover:shift` is emitted at once with `by: 'carry'`, so the camera and whatever follows the rover move in the same step. It is not a placement and does not change the world; where the vector crosses into another world's cell the caller follows it with `ctx.worlds.enter(id, { carried: true })`. It is called from a `fixedUpdate` that runs before the rover's.
- `ctx.rover.setSheltered(true)` keeps every world's own push off the rover for its next step: inside a hull no wind blows, and in open space no world's pull reaches. It is a one-step latch, so whoever wants it sets it in every fixed step and it ends by itself the step they stop.
- `ctx.rover.clearTracks()` wipes the tracks, dust, trail and foam the rover has laid. They hang in the scene, not under a world, so they are wiped before a world leaves the picture under them.
- `ctx.rover.setGaze` and `ctx.rover.sway` serve the view from the seat ([section 10](#10-camera)): the first turns the rover's head where the visitor looks, the second hands on how the sprung body stands as last drawn.

### Limits, respawn and recall

`checkLimits` runs every fixed step and applies the edge of the world:

- **Past the radius of an ordinary world** the signal fades with distance and with time spent out there (`rover:signal`, which the interface shows as a warning). At the recall radius, or when the time runs out, the rover is recalled.
- **Under the ground or below the world** (`fallY`) the rover is put back, on every world.
- **Past the radius of a world with a curve rim** nothing fades. The rover is carried round instead (see the next heading). Only a rover found further past the reach than `EDGE.slack`, which it cannot have driven, is recalled as out of range.
- **Past an end of a ring's strip** the same holds with the ring's own numbers: `RING.hold` past an end the rover is carried one length round, and only one found `RING.slack` further out than that is recalled.

There are two ways back, and both end with `rover:respawn` and a `RespawnCause` (`'reset'`, `'range'`, `'fall'`, `'stranded'` or `'recall'`):

- **Respawn** puts the rover upright and at rest on the spawn of the current or nearest zone. It is what the reset key does when the rover is on its wheels (`action:reset`; a rover lying on its side is righted in place instead), and what `ctx.rover.respawn()` does for a place.
- **Recall** is what happens to a rover the game itself puts back: one that ran out of range, fell, or hung where it could not drive on. Where the world's data says `recall: 'last-safe'` it is put back where it last stood safely, facing as it faced: the rover keeps a small ring of such spots as it drives, and tries the newest one that is still good. Otherwise, and when no spot is left, it respawns. A pack can ask for it with `ctx.rover.recall()`.

`ctx.rover.teleport(x, z, heading, surfaceY)` places the rover anywhere, and is how worlds are changed by a placement (a quick trip, the wormhole's hand-over): a target on another world calls `ctx.worlds.enter` and then emits `rover:teleport`. It is refused if that world is not loaded. A trip between worlds does not use it: it carries the rover and enters the new world with `carried`.

### The carry round a curved world

On a field world whose rim is `'curve'`, three things agree, and `src/contract/edge.ts` is where they are written down:

1. **The ground is level.** Round the radius the heightfield is blended to level and nothing stands, grows or roams past it. So the ground under the rover is the same ground wherever it is out there.
2. **The picture is bent, not the world** ([section 8](#8-rendering)). Within a short distance past the radius the rover is on top of its own dome of bare ground and the places in the middle of the world have sunk below the horizon behind it.
3. **The rover is carried where nothing can tell.** At `EDGE.reach` past the radius the chassis is moved to its image on the far side (`edgeImage`), with its height, attitude, speed and spin as they were. The vector of the move is a whole number of steps of `EDGE.lattice` on both axes, a step the ground's grid and its paint both repeat on, so the ground the rover is put down on is, triangle for triangle, the ground it was taken from.

The carry is the last thing a fixed step does, and it emits `rover:shift` with the vector of the move and `by: 'edge'`. It is not a teleport: nothing cuts and nothing is announced. Everything that keeps a place in the world that follows the rover adds the vector in its handler, in the same step: the camera rig, the rover's own effects, the companion, the sky's dust, the edge system. The stream is not told at all; it has kept the far side built ([section 6](#6-worlds-data-packs-loading-and-streaming)). `scripts/seam.mjs` is the check that the carry cannot be told from the steps before it.

A carry round a world does end two things that a carry by a lift or a ship does not: a run in progress, and the recording of a ghost.

### The carry round a ring

The Wheel has the same three agreements in another shape, written down in `src/contract/ring.ts`:

1. **The ground is a level strip**, and the same one length further on: the pack's height function is periodic in the ring's length, and nothing solid stands within `RING.clear` of an end.
2. **The picture is rolled, not the world** ([section 8](#8-rendering)). What is seen past an end of the strip is the other end, drawn there by the roll.
3. **The rover is carried one length along the strip**, `RING.hold` past an end (`ringImage`). Because the strip is exactly as long as the roll's circumference, the picture before and after is the same picture.

The carry is the same function of the rover (`carry` in `src/vehicle/rover.ts`) and the same event, with `by: 'ring'`. Nothing ends on it: a lap of the Wheel crosses it. The ring system moves the roll's centre by the vector in the handler, and `scripts/ring.mjs` checks the seam one fixed step at a time, as `scripts/seam.mjs` does for a planet's edge.

### Where to look

- `src/core/physics.ts` (`Physics`, `addDynamic`, `step`, `sync`), `PhysicsApi` in `src/types.ts`
- `src/vehicle/rover.ts` (`fixedUpdate`, `checkLimits`, `carry`, `recall`, `applyPushes`, `applyWorld`, `setWeightless`; the header's last paragraphs say what a ship, a lift, the outfit and the seat ask of it)
- `src/vehicle/tuning.ts`, `src/vehicle/mesh.ts`, `src/vehicle/effects.ts`, `src/vehicle/outfit.ts`
- `src/types.ts` (`RoverApi`, `RoverPush`, `WeightlessSpec`, `RespawnCause`)
- `src/contract/feel.ts`, `src/contract/edge.ts`, `src/contract/ring.ts`

---

## 10. Camera

`createCameraRig` (`src/core/camera.ts`) owns where the one camera is. It fills the `ctx.cameraRig` slot and runs after the rover.

Three modes hand over to one another:

| Mode | When | What it is |
| --- | --- | --- |
| `establish` | Before the start | A slow, wide orbit that is the backdrop of the start screen |
| `intro` | On the `start` event | A sweep from that view down into the chase position (`playIntro`) |
| `chase` | While driving | A lazy follow camera behind the rover, with drag-to-orbit and zoom |

Every mode describes its view as an orbit round a pivot, so blending between them is blending a handful of numbers.

Besides the three modes there are views that others take:

- **A scripted view** (`setScripted(shot)`): whoever directs writes the shot's position, target, field of view and roll every frame, and the rig only looks through it, blending in and out. The black hole's finale uses it where it is still directed, and Saturn's and Jupiter's packs use it for set-pieces of their own. A trip between worlds takes no scripted view.
- **A subject** (`setSubject(subject)`): the chase view turns round something other than the rover, given as a `CameraSubject`. A ship is one while the visitor has its helm, and so is the Moon lander's stack while the launch complex sets a section down. It stays the visitor's view in everything (drag, wheel, pinch, shake); only the pivot is the subject's point. While one is set, `away` is true and `scripted` stays false, and a placement of the rover does not cut it.
- **Photo mode's orbit** (`setPhotoView(view)`): a free orbit round the rover. The game is paused then and nothing updates the rig, so the view is placed at once on every call.
- **A rest** (`setRest`): a place may say where the chase view rests when nobody is dragging: its pitch, and for a room how near the lens rests, the least field of view and how far the look is raised over the rover. A drag always wins. The rig keeps one rest, so `ctx.cameraRig.rest` says which is in force, and a place that shares the rig with others reads it before replacing or clearing it. The rooms of a ship set one (`src/world/flight/aboard.ts`), a port sets one that looks up at the ship on its pad (`src/world/flight/portview.ts`), and so do the helm, the rover's own flight, the wormhole's passage and several places of the packs (the black hole's fall, finale, dock and orbit among them). The rig clears it whenever the rover is placed and on a `world:change` that is not `carried`.
- **Two test overrides** (`setDebugView`, `setFreeView`) that bypass all smoothing.

### The seat

The chase mode has a second way of showing the rover: from its own eye, the camera on its mast. It is `src/core/camera/seat.ts` (`createSeat`), a part of the rig and not a view somebody else takes. The visitor chooses it with the view key (`action:view`), the HUD's view button or the pause menu (`view:set`), the rig keeps the choice between visits and answers with `view:change`, and `ctx.cameraRig.view` and `ctx.cameraRig.seated` say what is chosen and whether this frame's picture is from the seat.

- **Why it is not a scripted shot.** A scripted shot is somebody else's view: the rig is then `away`, the rover's dome is off and the orbit input is dead. From the seat the picture is the rover's own: `away` stays false, a drag looks round, the wheel zooms the lens, and shake applies.
- **What it is made of.** The head's frame on the sprung body (the rover's heading, a share of the chassis's pitch and roll, and the body's lean on its springs from `ctx.rover.sway`), the gaze from that frame, and the eye on the mast's top. Where the mast stands and where the eye is from there is `SEAT` in `src/contract/seat.ts`, which the rover's model is built from too, so the two cannot drift. The seat tells the rover's head where the visitor looks (`ctx.rover.setGaze`). It keeps angles only and no place in the world, so a carry needs nothing of it.
- **It stands down instead of being squeezed.** The head has no collider. Each frame the seat asks whether the head can have the picture; where it cannot (the rover on its side or roof, something solid in the head's place, the ground or the water over the eye, a run that is played at the bumper and is listed in `SEAT.outside`) the rig flies out to the chase view and back in when it can.
- **It costs nothing to draw.** No mesh, material, program or draw call is added, and the lens is the chase view's own, so the budgets measured for the chase view hold. What says "you are in the rover" is drawn by the interface (`src/ui/seat.ts`).
- **It has the picture only where the chase view would.** A test view, a scripted shot, the start screen and a subject's view are as they were. At a ship's helm the view key is the helm's own switch between the bridge and the outside, and the rig leaves the choice alone.

### Helpers and events

The rig's helpers live in `src/core/camera/`:

- `src/core/camera/orbit-input.ts` turns pointer input on the canvas into orbit and zoom: a one-finger or mouse drag orbits, the wheel and a two-finger pinch zoom. It listens on the canvas only, so the HUD's buttons and the touch controls never move the camera.
- `src/core/camera/occlusion.ts` is a line-of-sight probe: how far the camera can sit from the rover before a static structure gets in the way. The terrain is not its business; the rig keeps clear of that with height lookups.
- `src/core/camera/shake.ts` is screen shake from trauma: hits add trauma, trauma decays, and the visible shake is trauma squared. `ctx.cameraRig.shake(amount)` is ignored with reduced motion.

The rig reads a world's `ViewHints` on `world:change`: the far plane, the bearing the establishing views keep in shot, how far the resting view turns towards the world's centre, and, where a world names them, the pitch the chase view rests at and how far the look may be raised above the rover (`ViewHints.pitch`, `ViewHints.up`: the Wheel, where the land goes over the rover's head). It cuts behind the rover on `rover:teleport` and on a `world:change` that is not `carried`, adds the vector on `rover:shift` (in height too: a lift and a ship carry the rover upward), and shakes on `physics:impact`, `prop:break` and `rover:land`. Its property `away` says the picture is not the chase view round the rover; the edge system reads it to draw the world with its own curve and without the rover's dome.

Two things keep the lens honest where the picture is not the world as it stands:

- **On a ring** the lens is kept inside the bore and over the floor as drawn (`ringRiseAt`), whatever view placed it.
- **Under a ship that climbs or lands** the world in the picture stands off its physics: its group is sunk and slid, and its ground, its colliders and its body are not. A subject may say so (`CameraSubject.offset`, which the helm keeps equal to `SUNK` while a world is in the picture). The rig then asks the world everything it asks (the ground's heights, the probe's rays) at the point less the offset and brings the answer back by the offset, so the lens keeps clear of the hills and the tower where the picture has them.

### Where to look

- `src/core/camera.ts` (header: the modes, the rest, the seat, the subject), `src/core/camera/seat.ts`
- `src/core/camera/occlusion.ts`, `src/core/camera/orbit-input.ts`, `src/core/camera/shake.ts`
- `src/types.ts` (`CameraApi`, `CameraShot`, `CameraSubject`, `PhotoView`), `src/contract/seat.ts`
- `src/contract/world.ts` (`ViewHints`)

---

## 11. Input

`createInput` (`src/input/input.ts`) folds three devices into one control state and fills the `ctx.input` slot. It is first among the installed systems, so its `fixedUpdate` runs before the rover's.

There are two kinds of input:

- **Continuous axes** are sampled once per frame into `ctx.input.state`, a `ControlState`: `throttle`, `steer`, `brake`, `boost` and `hop` (the hold: a weightless rover rises while it is down).
- **Discrete actions** are emitted on the event bus straight from the DOM event that caused them, so a handler may open a link without tripping the pop-up blocker. The actions are `hop`, `reset`, `interact`, `ping`, `mute`, `pause`, `photo` and `view` (`ActionName` in `src/input/shared.ts`), sent as `action:hop` and so on.

The diagram shows where input goes; an arrow means "sends to", with the condition on its label. The file names in the boxes are in `src/input`.

```mermaid
flowchart LR
  kb["keyboard.ts"]
  pad["gamepad.ts"]
  touch["touch.ts<br/>on-screen stick and buttons"]
  host["InputHost in input.ts<br/>gates by started, paused, inputLocked, cinematic"]
  state["ctx.input.state<br/>ControlState"]
  actions["action events on the bus"]
  menu["ui nav, accept and back events"]
  skip["cine skip event"]
  rover["The rover's fixed step,<br/>and whoever plays a trip"]
  listeners["Rover, interactions, audio, interface, companion, camera rig"]
  uinode["The open dialog"]
  director["Whoever directs the cinematic"]
  kb --> host
  pad --> host
  touch --> host
  host -->|"axes, once a frame"| state
  host -->|"presses, at once"| actions
  host -->|"while a dialog owns the input"| menu
  host -->|"during a cinematic"| skip
  state --> rover
  actions --> listeners
  menu --> uinode
  skip --> director
```

The three devices:

- `src/input/keyboard.ts` maps physical key positions (`event.code`), so the driving keys sit under the same fingers on any layout. It leaves alone keys typed into form controls and keys that natively activate a focused button.
- `src/input/gamepad.ts` maps a pad of the standard layout (`mapGamepad`); pads without it map to neutral. Pads have no events, so they are polled, and the poll goes on while the game is paused so that Start can resume. The right stick and the triggers are also exposed as `ctx.input.look`, for views that are steered directly (photo mode, the chase view of a weightless rover, of one aboard a ship or on a world where the look may be raised, the glance from the seat); the keyboard's look keys are beside them as `ctx.input.look.keys`.
- `src/input/touch.ts` builds the on-screen controls (a stick and buttons in `#touch-controls`, styled by `src/input/touch.css`) and reads them.

Each device talks to the system through an `InputHost` (`src/input/shared.ts`), which is where the gating is:

- Driving input is live only when the game is started, not paused, not locked by a dialog and not in a cinematic. Otherwise the axes are neutral.
- While a dialog owns the input (`ctx.state.inputLocked`), directions steer the dialog instead: `ui:nav`, and from the pad `ui:accept` and `ui:back`.
- During a cinematic, hop, interact and pause become `cine:skip`.
- Pause, mute and photo are sent whatever owns the screen; the interface decides what they mean there. The view key is not one of those: it is sent only while driving input is live.

The controls mean other things in a played trip, and nothing in the input changes for it: the axes are the same `ctx.input.state`, and whoever plays the trip reads them. A weightless rover rises on the held hop and sinks on the held boost, at a ship's helm the throttle runs the trip's clock, and in the rover's own flight the same two holds are Rise and Sink.

`ctx.input.lastDevice` says which device spoke last, and the HUD shows matching hints. `ctx.input.setOverride` lets a test pin the axes.

### Where to look

- `src/input/input.ts`, `src/input/shared.ts`
- `src/input/keyboard.ts`, `src/input/gamepad.ts`, `src/input/touch.ts`
- `src/types.ts` (`ControlState`, `InputApi`)
- `src/ui/controls.ts` (what the controls are called on each device; it mirrors the bindings)

---

## 12. Audio

`createAudio` (`src/audio/audio.ts`) fills the `ctx.audio` slot. Every sound is synthesised with the Web Audio API; there are no audio files.

Nothing exists until `unlock()` is called from the start gesture: no `AudioContext`, no nodes. A muted session never builds the graph at all; it is created on the first unmute.

### The parts

| File | What it is |
| --- | --- |
| `src/audio/audio.ts` | The system: listens to events, steers the parts, implements `AudioApi` |
| `src/audio/graph.ts` | `AudioGraph`: the buses, reverb and echo, the limiter, the meters |
| `src/audio/engine.ts` | The rover's drive sound: motor and wheel noise by surface |
| `src/audio/bed.ts` | A world's sound as data (`WorldDef.sound`), resolved with every default filled in; the places' chimes |
| `src/audio/ambience.ts` | The bed: a soft pad and sparse generated notes |
| `src/audio/weather.ts` | The bed's air: wind, ticks on the hull, rumble, drone, thunder |
| `src/audio/sfx.ts` | One-shot effects, impacts, splashes, thunder, a rock from the sky landing |
| `src/audio/notes.ts` | The instruments behind `tone` |
| `src/audio/water.ts` | Lapping near a shore, surf, lava, churn while the rover paddles |
| `src/audio/loops.ts` | Sustained sounds held and steered by someone else: a ship's engines, the crane, two tuning tones, a wall of water coming in |
| `src/audio/score.ts` | The score: generated music under a world's bed, which answers what the visitor does |
| `src/audio/score/` | The score's parts: `mood.ts` (one number, the energy, worked out from what the visitor is doing, and the stems it opens), `compose.ts` (draws one bar at a time inside rules), `voices.ts` (what it is played on), `resolve.ts` (a world's score with every default filled in and every number made safe), `store.ts` (the visitor's Music level) |
| `src/audio/lab.ts` | A review aid, the mixing desk behind `?soundlab`: fetched only then |
| `src/audio/shared.ts` | The scale, generated buffers, small maths |

### The signal path

The diagram shows the fixed part of the signal path in `AudioGraph`; an arrow means "feeds".

```mermaid
flowchart LR
  engine["engine bus"]
  ambience["ambience bus"]
  sfx["sfx bus"]
  music["music bus<br/>the notes the visitor plays"]
  scorein["score voices<br/>through the visitor's Music level"]
  score["score bus"]
  water["water bus"]
  loops["loops bus"]
  reverb["reverb return"]
  delay["delay return"]
  mix["world mix<br/>ducked while paused"]
  uibus["ui bus"]
  limiter["limiter"]
  clip["soft clip"]
  trim["trim"]
  master["master<br/>mute and tab fade"]
  speakers["output"]
  engine --> mix
  ambience --> mix
  sfx --> mix
  music --> mix
  scorein --> score
  score --> mix
  water --> mix
  loops --> mix
  reverb --> mix
  delay --> mix
  mix --> limiter
  uibus --> limiter
  limiter --> clip
  clip --> trim
  trim --> master
  master --> speakers
```

Interface sounds bypass the pause duck, so menus still click while the world is silent. The balance between the layers is set in one place, the `MIX` table in `src/audio/graph.ts`. The score comes in through a gain of its own that carries the visitor's Music level, and its echo and reverb go through two sends of its own, so that turning the music down turns its tail down with it.

### How it is driven

- **By events.** The system plays by itself from what happens: `rover:hop`, `rover:land`, `rover:boost`, `rover:respawn`, `physics:impact`, `prop:break`, `water:splash`, `zone:enter`, `interact:focus`, `interact:activate`, and the activity events `activity:countdown`, `activity:split`, `activity:finish` and `activity:cancel`. A place never needs to play these.
- **By `update`.** The engine, the bed and the score are steered at a fixed control rate from the rover's speed, the surface under the wheels and the water nearby.
- **By the API** (`AudioApi` in `src/types.ts`), for places: `play(name, opts)` for a one-shot from the closed list `SfxName`; `loop(name, level, opts)` for a sustained sound that must be fed every frame and fades out by itself when it is not; `tone(degree, opts)` for one musical note; and `swell(level)`, by which a set-piece raises the score, fed every frame like a loop.

Two design decisions keep every world in tune and cheap:

- **One scale.** Every pitch is a whole-number degree of one pentatonic scale (`src/audio/shared.ts`), so any chime fits over any bed, and so does the score.
- **Nothing is per world in code.** The one bed plays whatever world the rover is on, from that world's data, and the one score likewise. A world's sound therefore exists before its code is fetched and costs nothing after the rover has left. A pack never registers synth code; where it wants weather, it feeds the weather loops (`'wind'`, `'storm'`, `'drone'`), which steer the layers of the bed.

The bed changes on `world:change`, and is hushed during a trip between worlds (`ctx.worlds.travelling`) and behind a quick trip's curtain. The audio follows a trip from `flight:phase` and `flight:trip`, and holds the landing figure back until the trip has ended. Out past a curve rim, sounds that stand at a place in the world go down with the bend's weight, because a carried rover would otherwise hear them jump.

### The score

The bed is a world's stillness and never answers the visitor. The score does. One `Score` object (`src/audio/score.ts`) plays whatever world it is handed, from that world's data (`WorldSoundDef.score`, a `ScoreDef` of `src/contract/score.ts`; a world that names none gets `defaultScore`). Held notes are always there; a steady drive brings in a bass, a fast one a moving figure, a fast cruise a second melody; a card being read, a countdown, a floating rover and a tuning tone close the rhythm again. Once a control tick `src/audio/audio.ts` fills one `MoodInputs` with what the visitor is doing (speed, boost, a run, the push on the rover, the weather loops the packs feed, the leg of a trip) and hands it over; the mood turns that into one number, the energy, which opens the stems one after another.

Four rules shape it, and its headers hold to them:

- **No sequence is written anywhere.** A world's data holds ranges, densities and timbres only, and the composer draws one bar at a time inside rules. No melody, figure or rhythm of any existing work is played.
- **Nothing is ever signalled by the score alone.** Every cue it follows is on screen already.
- **It cannot be left running.** There are no note-offs: every note dies away by itself. And each time its level is set, a fade to nothing is scheduled a little later (`AudioGraph.setScoreLevel`), so that a score nobody feeds fades out by itself.
- **Its levels are relations.** They are held against the world's own pad and the motor, and instead of the mix growing louder, the pad and the engine make room.

It never reads the clock (the time is handed in), so the same code renders offline for a check (`renderScore`). The visitor's word for it is Music, and its level is apart from the Sound switch: `music:set` asks, the audio keeps the choice between visits and answers with `music:change`. Muting the sound silences the music with it and leaves the level alone.

### Where to look

- `src/audio/audio.ts` (header: the parts; the event subscriptions near the end)
- `src/audio/graph.ts` (the signal path and `MIX`)
- `src/contract/sound.ts`, `src/audio/bed.ts`
- `src/contract/score.ts`, `src/audio/score.ts`, `src/audio/score/mood.ts`, `src/audio/score/compose.ts` (each header: the rules the score keeps)
- `src/types.ts` (`AudioApi`, `SfxName`, `LoopName`, `MusicLevel`)

---

## 13. The interface

`createUI` (`src/ui/index.ts`) builds every DOM element over the canvas and returns a `System`. It is created before the world, so it can show loading progress.

### What is DOM and what is canvas

| Surface | What is on it |
| --- | --- |
| The WebGL canvas, `#scene` | The 3D world. Text inside the world (signs, boards, holograms) is part of it: it is drawn onto 2D canvases and used as textures (`src/world/text.ts`) |
| DOM under `#ui` | The whole interface: start screen, HUD, cards, dialogs, cinematic layer, photo mode's bar, the page view. Plain elements made with the `h` helper of `src/ui/dom.ts`, which sets text as `textContent` so that content strings can never inject markup |
| DOM under `#touch-controls` | The on-screen driving controls, built by `src/input/touch.ts` |
| Small 2D canvases inside the DOM | The minimap and the big map (`MapCanvas` in `src/ui/map.ts`); and the canvas photo mode copies a frame onto to save it |
| Inline SVG | Icons (`src/ui/icons.ts`) and each world's small picture, drawn from its `WorldGlyph` (`src/ui/planet.ts`) |

### The pieces

The diagram shows the interface's elements as a tree; an arrow means "contains". The file names in the boxes are in `src/ui`.

```mermaid
flowchart TD
  root["The ui root element"]
  start["Start screen and loading card<br/>start.ts"]
  welcome["College welcome, on the college link<br/>college.ts"]
  hud["HUD<br/>hud.ts"]
  cine["Cinematic layer<br/>cinematic.ts"]
  dialogs["Overlay of dialogs<br/>modal.ts"]
  live["Live region for screen readers"]
  page["Page view<br/>page.ts"]
  photo["Photo mode layer<br/>photo.ts"]
  seatmarks["Inside of the rover's head, under every panel<br/>seat.ts"]
  ident["Identity chip"]
  tools["Toolbar<br/>sound, graphics, photo, view, map, passport, help"]
  tel["Telemetry<br/>speed and boost"]
  mini["Minimap, a 2D canvas<br/>map.ts"]
  stack["Stack<br/>tour strip, readout, run panel, card,<br/>signal warning, notice, hints"]
  banner["Zone banner, checklist marker<br/>and countdown numerals"]
  farmark["Bracket on something far off<br/>fed by the ui mark event"]
  pause["Pause and help<br/>pause.ts"]
  rovertools["Rover tools<br/>tools.ts"]
  mapd["Map and fast travel<br/>map-dialog.ts, travel.ts, worlds.ts"]
  rec["Records<br/>records.ts"]
  choose["Destination chooser<br/>chooser.ts, worlds.ts"]
  stamps["Passport<br/>passport.ts"]
  panels["Panels under the stamps<br/>tour.ts, outfit.ts, mark.ts"]
  root --> start
  root --> welcome
  root --> hud
  root --> cine
  root --> dialogs
  root --> live
  root --> page
  root --> photo
  hud --> seatmarks
  hud --> ident
  hud --> tools
  hud --> tel
  hud --> mini
  hud --> stack
  hud --> banner
  hud --> farmark
  dialogs --> pause
  dialogs --> rovertools
  dialogs --> mapd
  dialogs --> rec
  dialogs --> choose
  dialogs --> stamps
  stamps --> panels
```

| Piece | File | What it does |
| --- | --- | --- |
| Start screen | `src/ui/start.ts` | Adopts the `#boot` shell, replacing the loading card with **Start driving**, the portfolio tour and the page link |
| College welcome | `src/ui/college.ts` | On the college link, the dialog that takes the loading card's place and carries the Start button; also the Application block of the page view and the row that copies the link |
| HUD | `src/ui/hud.ts` | The always-on layer while driving: identity, toolbar, speed and boost, the minimap, control hints. It writes to the DOM only when a shown value changes. A trip is played with it up, and three things in it are for trips: the helm's hints, a bracket on something far off (`ui:mark`), and a minimap that reads open space |
| Seat marks | `src/ui/seat.ts` | The inside of the rover's head, drawn over the picture and under every panel while the picture is from the seat: a brim, two cheeks, a level line and a bearing tape. No draw call in the 3D world |
| Map | `src/ui/map.ts`, `src/ui/map-dialog.ts` | A north-up map of one world on a 2D canvas, drawn from the world's data alone, loaded or not. The dialog adds a list of places for keyboard and screen readers |
| Card | `src/ui/card.ts` | The prompt and any `CardData` for the object in reach. An interactable with `secondary` offers a second button, such as **Photo missions** at the Mercury camera |
| Modal | `src/ui/modal.ts` | The shell every dialog uses: labelled, focus kept inside |
| [Rover tools](README.md#rover-tools) | `src/ui/tools.ts` | One dialog for the tools registered with `registerTool`. **T** or **Tools** in the pause menu opens the list. A `ui:tool` request can open a specific entry. Leaving the entry runs the cleanup returned by its `mount` |
| Pause and help | `src/ui/pause.ts` | Controls for every device, settings, fast travel, the way to the other dialogs and to the page view |
| Travel list and world picker | `src/ui/travel.ts`, `src/ui/worlds.ts` | The places of one world as tiles; every world as a bead on one string. The picker serves the chooser, the map and the pause menu |
| Destination chooser | `src/ui/chooser.ts` | "Where to?", asked before anything of a trip has begun: from a pad aboard a ship, or from the launch plate for the rover's own flight. By ship it also offers the long way round |
| Records | `src/ui/records.ts` | Every activity by world and place, with the visitor's best |
| Passport | `src/ui/passport.ts` | A page of stamps, one per world, with three panels under them |
| Tour | `src/ui/tour.ts` | The Grand Tour on the page: the strip at the head of the HUD while a tour is armed or running, the panel in the passport, the card at the head of the records |
| Rover panel | `src/ui/outfit.ts` | In the passport: what the stamps have earned the rover and what the visitor has it wear, as native radios and switches |
| Planted panel | `src/ui/mark.ts` | In the passport: what the visitor has planted on the worlds. Read-only |
| Checklist | `src/ui/checklist.ts` | On the college link: the HUD's marker (fed by `ui:checklist`), a row in the pause menu, and the page view's list |
| Photo mode | `src/ui/photo.ts` | The world stands still and the HUD makes way. **Save** hands over a full-size PNG. **Keep in album** passes the frame to the journal |
| Travel journal | `src/ui/album.ts`, `src/ui/albumPanel.ts`, `src/ui/albumPrint.ts` | Checks mission subjects against the camera frame, keeps a smaller image per world and draws postcards and a journal for export |
| Readout | `src/ui/readout.ts` | A small standing panel fed by `ui:readout` every frame; it goes by itself when it is not fed |
| Toasts | `src/ui/toasts.ts` | The zone banner, the weak-signal warning, short notices |
| Activity HUD | `src/ui/activity.ts` | Countdown numerals, the run panel and the result, from the `activity:*` events |
| Cinematic layer | `src/ui/cinematic.ts` | Letterbox bars, a caption, a Skip button, and the full-screen curtain |
| Page view | `src/ui/page.ts` | Everything in the content as an ordinary, semantic, scrollable page (`?view=page`). It depends on nothing but the content and the worlds' data, and is built the first time it is opened |
| Words and control names | `src/ui/zone-info.ts`, `src/ui/controls.ts` | What the interface says about a place or a world, taken from the world's data and the content alone, so a new world needs no line there; and what the controls are called on each device, mirroring the bindings in `src/input` |
| Debug readout | `src/ui/debug.ts` | One line on background building and frame cost, only with `?debug` |

### Who owns the screen

`src/ui/index.ts` is mostly about one question: who owns the screen and the controls right now. Besides the world itself there are these owners, and only one at a time:

1. The start screen (or the college welcome).
2. A modal dialog for pause, the map, records, the destination chooser, the passport or rover tools. The game is paused.
3. The page view. The game is paused and the canvas is hidden, so the world is not drawn.
4. A cinematic. The game keeps running; the HUD makes way for letterbox bars. Only the black hole's finale in its directed form is one.
5. A quick trip behind its curtain (`ctx.state.transit`).
6. Photo mode. The game is paused and the camera is the visitor's.

One function, `syncBlocking`, turns that into `ctx.state.inputLocked`, the `pause` event, and the `inert` attribute on the layers that do not own the screen. Escape always steps back one level.

A trip between worlds is not an owner. It is played with the HUD up: `flight:helm` tells the interface while the visitor has a ship's controls, `flight:trip` when a trip ends, and the trip's own readout says what is happening. The interface only refuses what would break it: fast travel during a ship's trip, and, while a Grand Tour's clock runs, any quick trip at all.

### How the interface talks to the game

The interface and the game communicate through events and a small number of direct calls. Packs ask for a card, a chapter or a tool through interactions and `ui:*` events. The weather system in `src/world/weather.ts` registers its own controls in the shared tools dialog. The input system owns the touch controls, and `?soundlab` has its own mixing desk.

| Direction | How | Examples |
| --- | --- | --- |
| Game to interface | The interface listens | `load:progress`, `ready`, `zone:enter`, `interact:focus`, `interact:blur`, `rover:signal`, `rover:respawn`, `world:change`, `world:load`, `world:unlock`, `site:state`, `activity:*`, `cine:*`, `flight:choose`, `flight:helm`, `flight:trip`, `tour:*`, `quality:change`, `audio:mute`, `companion:change`, `ghost:change`, `music:change`, `view:change`, `prop:break` |
| Anything to interface | A request event | `ui:notice`, `ui:readout`, `ui:checklist`, `ui:mark`, `ui:page`, `ui:chapter`, `ui:travel`, `ui:tool` |
| Interface to game | It emits | `start`, `pause`, `action:interact`, `action:mute`, `action:reset`, `cine:skip`, `flight:chosen`, `rover:travel`, `ui:transit`, `tour:order`, `companion:show`, `ghost:show`, `music:set`, `view:set`, `lab:enter` |
| Interface to game | Direct calls on the context | `ctx.quality.set`, `ctx.worlds.load`, `ctx.worlds.prefetch`, `ctx.worlds.site(id)?.ensure()`, `ctx.stream.warm`, `ctx.rover.teleport`, `ctx.cameraRig.setPhotoView`, and reads of `ctx.activities`, `ctx.breakables`, `ctx.interactions`, `ctx.flight` and `ctx.state` (of which it writes `inputLocked`, `transit` and `photo`) |
| Interface and game alike | The keepers | `passport`, `tour`, `outfit`, `marks` and `checklist` are imported by name and read without a game ([section 4](#4-the-game-context-systems-and-events)). Two of them are also written from the interface: the Rover panel sets the visitor's choice (`outfit.setPaint`, `outfit.setFitting`), and the checklist's buttons mark and forget cards |

Two exchanges are worth knowing by name; both are specified on their events in `src/types.ts` and drawn in [flows.md](flows.md):

- **The destination chooser.** The flight emits `flight:choose`, saying whether the question comes from a ship or from the launch plate (`way`). The interface opens the chooser, which offers only the worlds for which `ctx.flight.canFly(to, way)` is true, and answers with exactly one `flight:chosen`, whichever way the dialog closes.
- **A quick trip.** `ui:travel` (or the map, or the pause menu) asks for a trip to a place. To a place that stands built on the rover's own world it is immediate. To another world, or to a place of this world that is not built yet, it goes through the curtain (`transit` in `src/ui/index.ts`): the interface loads the world, has the place built and the dressing warmed, moves the rover, and lifts the curtain. A load that fails or takes too long (`TRANSIT_TIMEOUT_MS`) leaves the rover where it was, with a notice.

### Styles

- Most stylesheets live in `src/ui/styles/`. The journal, garage and project demos import `src/ui/album.css`, `src/ui/garage.css` and `src/ui/projects/demos.css` beside their own code. The touch controls have their own, `src/input/touch.css`.
- Colours and fonts are CSS custom properties. `applyTheme` (`src/ui/theme.ts`) sets them from `PALETTE` and `FONTS`, so the code stays the source; `index.html` carries a static copy for the first paint.
- The root element carries the state the stylesheets switch on: classes for the layout (`is-top`, for touch devices and small windows, hangs everything from the top edge so the lower corners stay free for the touch controls) and for reduced motion (`is-reduced`), and data attributes for the input device, the view, the quality tier, whether a card, a run, a cinematic or photo mode is showing, and whether the picture is from the rover's seat.
- Nothing that sits over a canvas that is still being redrawn is blurred: the HUD's panels, the touch controls, the cinematic layer and photo mode use no backdrop blur, because blurring a full-screen WebGL canvas every frame costs phones dearly. The overlay of dialogs does blur what is behind it, since the world is paused there, except on the low tier.

### Where to look

- `src/ui/index.ts` (header: the owners of the screen; `syncBlocking`; the event subscriptions)
- `src/ui/dom.ts`, `src/ui/modal.ts`, `src/ui/theme.ts`
- `src/ui/hud.ts`, `src/ui/map.ts`, `src/ui/page.ts`, `src/ui/photo.ts`
- `src/ui/chooser.ts`, `src/ui/passport.ts`, `src/ui/tour.ts`, `src/ui/outfit.ts`, `src/ui/mark.ts`, `src/ui/checklist.ts`, `src/ui/seat.ts`
- `src/ui/styles/base.css`, `src/ui/styles/hud.css`
- `src/types.ts` (the `ui:*`, `flight:*`, `tour:*` and `cine:*` events; `CardData`; `Interactable`)

---

## 14. Travel between the worlds

A visitor gets from one world to another in four ways. Two of them are short and are described where they live: the quick trip from the map, which the interface makes behind a curtain ([section 13](#13-the-interface)), and the wormhole between Saturn and the black hole, a shared module that two packs install ([section 7](#7-the-shared-building-blocks-under-srcworld)). This section is about the other two, the trips: by ship, and the rover flying itself. Both are played. What the visitor sees, leg by leg, is drawn in [flows.md](flows.md); this section says how it is built.

### What "played" asks of the code

A trip is not a cut-scene. `ctx.state.cinematic` is never set, no `cine:*` event is sent but `cine:fade`, the HUD stays up, the rover is never stowed, and the view and every control are the visitor's. There is no Skip: the way to hurry is to hold thrust. Four decisions follow from that, and the headers of `src/contract/ship.ts`, `src/contract/space.ts`, `src/world/flight/trip.ts`, `src/world/flight/aboard.ts` and `src/world/space/handover.ts` give them:

- **A ship never moves while it climbs or lands.** The physics cannot show a rover a floor that moves at speed. So the ship stands on its pad with the rover driving about inside it, and the world leaves in the picture: the group of the world on show is moved down and slid aside, frame by frame. Nothing solid moves: the colliders, the ground's lookups and the rover are where they were.
- **A ship moves only in a carry.** A carry is `Ship.moveTo` and `ctx.rover.shift` by the same vector, in one fixed step, with no world on show, at the engines' cut-off or in the first step of a burn, when the view shakes and the engines sound already. Where the vector crosses into another world's cell, `ctx.worlds.enter(id, { carried: true })` follows it in the same step.
- **What is felt is done to the rover.** A burn is a push straight down that counts as weight (`RoverPush.laden`); weightlessness between the burns is the rover's own float; where the visitor does nothing the ship leads the rover with a gentle push towards a string of waypoints instead of taking the controls away.
- **A rover that flies itself really climbs.** Nothing has to carry it, so its body crosses the scene from one world's cell to another's, and only the picture of what is under it changes.

### The parts

| Part | Files | What it is |
| --- | --- | --- |
| The flight | `src/world/flight/index.ts` | `createFlight(ctx, kit)`, the system in `ctx.flight`. Between trips: which ship stands where, the pads aboard, the lander's opening. It is where each way begins, and it calls the fixed step and the update of everything below |
| A ship's trip | `src/world/flight/trip.ts` | `makeTrip`: the trip's clock and its legs, the carries, the one ending. `makeReach`: asks for every place of the destination and says how far it is built |
| The plan | `src/world/flight/plan.ts` | One table: which legs each route has (`LEGS`), how long each lasts on a first trip, a repeat and with reduced motion (`FULL`, `BRIEF`, `CALM`), how long a trip waits for what (`WAITS`), how hard a burn presses. Pure |
| The stage | `src/world/flight/stage.ts` | What hangs in the windows on each leg: the world left, the world ahead, the worlds that pass. It gives each globe a place and a size and hands them to the space |
| The helm | `src/world/flight/helm.ts` | What the visitor has while they hold a ship's controls: the pace of the trip's clock, a landing to fly against a drift, the guide that brings every landing onto the pad, the mark a flown landing earns, and two views |
| The dock | `src/world/flight/dock.ts` | The change of ships above the home world: where the two dock, the open gangway with its tether, the draught that leads a rover across |
| The rover aboard | `src/world/flight/aboard.ts` | Where aboard the rover is, the view of the room it is in, the shelter from the worlds outside, what a burn does to it, the draught |
| The port's view | `src/world/flight/portview.ts` | The chase view's rest that looks up at a ship from the ground near its pad |
| The readout | `src/world/flight/readout.ts` | What a ship's trip says on the HUD (`ui:readout`) |
| The memory | `src/world/flight/store.ts` | What the flight keeps between visits: the lander's sections, the worlds a played trip has landed on (the next trip there is the shorter one), the best landing flown from the helm on each |
| The rover's own flight | `src/world/flight/solo.ts`, `src/world/flight/solo/plan.ts`, `src/world/flight/solo/plate.ts` | `createSolo`, a `Solo`: the flight itself, its numbers (`SOLO`), and the launch plate it begins on |
| The two ships | `src/world/rocket/`, `src/world/liner/` | `makeLander` and `makeLiner`: each a `Ship` |
| The space | `src/world/space/` | `createSpace`, the one `Space`: the hand-over (`handover.ts`), the globes (`globes.ts`), the glow (`veil.ts`), the satellites past a ship (`convoy.ts`) |
| The contracts | `src/contract/ship.ts`, `src/contract/space.ts` | What all of the above agree on |

The builders are kept apart on purpose. The lander, the Mars ship, the space, the trips and the rover's own flight meet in the two contracts: `src/main.ts` builds a `FlightKit` (`{ lander, liner, space, effects, solo }`) and hands it to `createFlight`, which knows nothing else of the ships' or the space's folders. The flight in turn hands the rover's own flight a `SoloHost`, the few things it may ask. Two imports cross between the builders: the Mars ship's builder takes its flames, lamps, glass and loose things through the one door of the lander's folder (`src/world/rocket/index.ts`), and `src/world/flight/trip.ts` takes one type, that of the pad effects, from `src/world/rocket/pad-effects.ts`.

The diagram shows the parts of a trip and what each calls. An arrow means "calls", with the calls on its label where they matter; a box with a titled frame round it is a folder or a group.

```mermaid
flowchart TD
  kit["FlightKit, composed in src/main.ts<br/>lander, liner, space, effects, solo"]
  subgraph flightdir["src/world/flight"]
    flight["index.ts<br/>createFlight, the ctx.flight system"]
    trip["trip.ts<br/>the clock and the legs of a ship's trip"]
    plan["plan.ts<br/>legs, seconds and burns as one table"]
    stage["stage.ts<br/>what hangs in the windows"]
    helm["helm.ts<br/>the pace, a landing to fly, two views"]
    dock["dock.ts<br/>the change of ships"]
    aboard["aboard.ts<br/>the rover in a ship"]
    portview["portview.ts<br/>a ship seen from the ground"]
    readout["readout.ts<br/>what the HUD says"]
    solo["solo.ts<br/>the rover flies itself"]
  end
  subgraph ships["The two ships, each a Ship"]
    lander["src/world/rocket<br/>the Moon lander"]
    liner["src/world/liner<br/>the Mars ship"]
  end
  subgraph spacedir["src/world/space, the one Space"]
    handover["index.ts and handover.ts<br/>open and close, sink and above"]
    globes["globes.ts<br/>every world as a body of the sky"]
    veil["veil.ts<br/>the glow"]
    convoy["convoy.ts<br/>satellites past a ship"]
  end
  subgraph others["The rest of the game"]
    worlds["ctx.worlds<br/>load, enter carried, show, travelling"]
    rover["ctx.rover<br/>shift, pushes, shelter, float"]
    rig["ctx.cameraRig<br/>subject and rest"]
    sky["ctx.sky<br/>setLook, addBody"]
    stream["ctx.stream<br/>setFocus, setShare, solid"]
    uinode["The interface<br/>chooser, readout, hints, curtain"]
  end
  kit -->|"handed to"| flight
  flight --> trip
  flight --> aboard
  flight --> portview
  flight --> solo
  flight -->|"stands, shows and steps"| lander
  flight -->|"stands, shows and steps"| liner
  flight -->|"update"| handover
  flight -->|"load"| worlds
  flight -->|"flight events"| uinode
  trip --> plan
  trip --> stage
  trip --> helm
  trip --> dock
  trip --> readout
  trip -->|"burn, float, draught, back on a deck"| aboard
  dock -->|"the draught across"| aboard
  trip -->|"moveTo, set, setThrust"| lander
  trip -->|"moveTo, set, setThrust"| liner
  trip -->|"open, sink, close"| handover
  trip -->|"enter carried"| worlds
  trip -->|"shift"| rover
  trip -->|"setFocus"| stream
  stage -->|"hang"| globes
  stage -->|"convoy"| convoy
  solo -->|"open, above, field, close"| handover
  solo -->|"float, pushes, shelter"| rover
  solo -->|"enter carried"| worlds
  solo -->|"setRest"| rig
  handover --> globes
  handover --> veil
  handover -->|"show, travelling"| worlds
  handover -->|"setLook"| sky
  handover -->|"setShare"| stream
  globes -->|"addBody"| sky
  aboard -->|"pushes, shelter, float"| rover
  aboard -->|"setRest"| rig
  portview -->|"setRest"| rig
  helm -->|"setSubject"| rig
  readout -->|"ui readout"| uinode
  veil -->|"cine fade"| uinode
```

### A ship

A `Ship` (`src/contract/ship.ts`) is a hull at the scene's root with rooms a rover drives and floats in. The rules it keeps are what make a played trip possible:

- Everything solid of it hangs on one fixed body. It is put somewhere only by `moveTo`, which moves the model, the body and what lies loose aboard by one vector, and it is never tilted.
- It is built in parts, in slices, and compiled before it shows: `ensure('outside')`, `ensure('inside')`, and `finish` for a caller behind a curtain.
- Its moving parts are posed from outside (`set(part, t)` for a ramp, a shutter, a gangway, the legs; `setThrust`, `setLean`, `setPose`), and a door never begins to shut through a rover: while the rover is in a doorway the part stays where it is.
- `locate(point)` says where aboard a point is (a `ShipSpot`: the deck, its floor, whether it is a doorway or has glass, and the view's rest there). It must not allocate: the flight asks it every fixed step.
- `anchor(name, out)` gives the named places a trip needs: the approach, the sill, the helm pad, the berth, the mating hatch.
- `setParked` says whether it stands on a pad between trips, where it runs its own lifts for a rover that comes to it, or is in a trip, where its parts move only when called.

Each ship's own measures are data that the builder, the trips, the ports and the checks all read: `LANDER` in `src/worlds/rocket.ts` and `LINER` in `src/worlds/liner.ts`. Which ship stands where is the flight's rule: the lander on the home world's pad and nowhere else, the Mars ship on the pad of whichever other world the rover is on, once the lander is complete. A quick trip takes the rover alone, and the ship that belongs there is standing when it arrives (`rocket:pad`).

### A ship's trip

A trip has one of three routes (`routeOf` in `src/world/flight/plan.ts`):

| Route | When | Ships |
| --- | --- | --- |
| `'out'` | From the home world | Up in the Moon lander to the Mars ship above it, and on in that |
| `'home'` | To the home world | In the Mars ship to the lander above the home world, and down in that |
| `'across'` | Between two other worlds | The Mars ship all the way |

Each route is a list of legs (`LEGS`), and the trip moves through them by its own clock, never by frames. The interface and the rest of the game hear six coarser parts through `flight:phase` (`phaseOf`): `board`, `countdown`, `ascent`, `space`, `descent`, `touchdown`.

| Legs | What the code does |
| --- | --- |
| `board`, `countdown` | The doors close, waiting for a rover in their way. The count's last beat is held for the places of the world being left, which is about to be looked down on |
| `ascent`, `away` | `Space.open`, then `Space.sink(from, height, 'up')` every frame: the world sinks and slides in the picture while the burn presses the rover down. At the end of `away` the engines cut, the push is taken off and the rover is set afloat in the same fixed step |
| `rendezvous`, `dock`, `transfer`, `undock` | To and from the home world only. The other ship comes in, both doors open, the rover crosses by its own hand (`src/world/flight/dock.ts`), and the ship left drifts off |
| `burn`, `cruise`, `trim`, `swing`, `turn` | Open space. The worlds pass the windows (`src/world/flight/stage.ts`). The cruise lasts until the destination is loaded and every place on it is built, and for as long as the visitor holds the ship there |
| `arrive` | The retro burn: the rover's weight comes back. In its first step the ship is carried to the destination's pad |
| `descent` | `Space.sink(to, height, 'down')`: the destination's ground comes up under the ship |
| `touchdown` | `Space.close`, `flight:phase` with `touchdown`, `rocket:pad`, the doors open, and the trip concludes |

The carries are few, and each is one fixed step: from the home pad up to where the two ships dock, at cut-off; from a pad to that same place above the home world, in the first step of the trim burn; and to the destination's pad, in the first step of `arrive`. The rover's world changes, carried, in whichever of them crosses into another world's cell.

Three rules of `src/world/flight/trip.ts` hold the whole together:

- **The picture runs in `update`, bodies move in `fixedUpdate`.** A world that sank by fixed steps would judder, and what moves bodies must run before the rover's step. So `update` asks (a cut-off, a carry) and the next fixed step does it; the leg goes on once it has.
- **Every ending is one function.** `conclude(world, how)` lets go of the helm, puts the dock and the burn away, closes the space, stands the right ship on that world's pad, places the rover at that ship's helm if it is not in the ship and nothing else has placed it, gives the stream back, shows the world, and sends `flight:phase` with `touchdown` once, `rocket:pad` and `flight:trip`. A failed or timed-out load, an exception and a scripted skip reach it through a short curtain; the reset key and a placement by somebody else reach it at once. Each of its steps is in its own `try`.
- **A net comes first.** The first thing in the flight's fixed step finds the rover, and a trip puts a rover found outside the ship it rides back on that ship's nearest deck.

### The space and the hand-over

`src/world/space` is what a trip sees once it leaves the ground, and it has one owner for a reason its header gives: a world seen from above is something the game never drew before, and the change from ground to globe, the change of the sky and the choice of the world on show must have one caller for ship and rover alike, or a world ends up drawn twice or not at all.

The hand-over (`src/world/space/handover.ts`) is two calls, made every frame by whoever flies:

- `Space.sink(world, altitude, way, offX, offZ)` is for a ship. It moves the world's group down by the altitude the trip gives, slides it until the world's middle is under the ship, and aside by whatever the helm steers.
- `Space.above(world, way)` is for a rover that flies itself. It moves nothing (a ring apart) and goes by the camera's own height over the world.

By that height against the world's swap height (`swapHeight` in `src/contract/space.ts`) both do the same five things:

| What | How |
| --- | --- |
| The world on show | `ctx.worlds.show(world)` below the swap height, `ctx.worlds.show(null)` at and above it. During a trip nobody else calls `show` |
| The look | The world's own low down, space high up, blended between (`ctx.sky.setLook`) |
| The dressing | What the stream plants is thinned out with height (`ctx.stream.setShare`) |
| The globes | The world's own sphere is hung under its ground, and the sky's bodies are taken over on the spot (`src/world/space/globes.ts`) |
| The glow | A breath of light over the moment ground and globe change places (`src/world/space/veil.ts`, through `cine:fade`); a dip to dark with reduced motion |

Where the group stands off its own place is `SUNK` (`src/contract/space.ts`), which the space alone writes and which is zero at every other time. Its readers are what keeps a sunk world consistent: the edge system bends the world round where it is drawn, the ring system rolls a ring from its floor as drawn, the far-cull judges by the eye's height over the sunk ground, the helm hands it to the camera rig as its subject's offset, the launch plate goes down with its world, a ship parked on the Wheel's pad follows the ring as it is drawn away under a rover that flies itself, and the shaders that know a place of their world subtract it ([section 8](#8-rendering)).

The globes are bodies of the sky (`ctx.sky.addBody`), made the first time a trip needs one and given back when the trip closes. In every frame exactly one voice has each globe: the hand-over (the world under the ship or the rover, drawn exactly where the camera sees its sphere), the sky of a world on its way in or out (so that the sky's own body and the globe change places on one spot), a ship's trip that stages one (`Space.hang`), or the field round a flying rover (`Space.field`, by `FIELD`). Three worlds have no sphere under their ground to hand over to: Saturn's ground and the black hole's lie round a body, and the Wheel's ground is the body itself, so at their hand-over the globe is that body, where it stands and as large as it is (the header of `src/world/space/globes.ts` gives the arithmetic).

A ring cannot be left as a disc is: sunk by the whole height of a climb, its far side would come down through the ship. So a craft leaves the Wheel by `ringAway` (`src/contract/ring.ts`): it rises `RING.rise` towards the axis, and for every metre more the ring is drawn away sideways by `RING.out`, so that the craft leaves through the ring's open face. `sink` and `above` both follow it, and the ring system rolls the ring from where it is drawn.

`Space.close` gives everything back by any way out and never throws. It is what clears `ctx.worlds.travelling`, so every ending of a trip goes through it.

### The rover's own flight

`createSolo` (`src/world/flight/solo.ts`) is the third way between the worlds, and it does not wait for the lander. It begins on the launch plate (`src/world/flight/solo/plate.ts`), one plate that lies beside the pad of the world the rover is on and offers the flight through the ordinary interact prompt.

- **What it is.** The weightless rover (`ctx.rover.setWeightless`) with numbers that go by where it is, and two pushes without a world. On every fixed step the flight gives the float its numbers and reckons the pushes: the world's pull, floors and walls, a funnel that brings the rover over the world's middle for the hand-over, the destination's pull and a passed world's tug. Nothing is done to the input. Every number is `SOLO` in `src/world/flight/solo/plan.ts`.
- **Its legs** are its own (`pad`, `climb`, `space`, `approach`, `descent`, `down`), and it sends no `flight:phase`: those are a ship's. Both ways send `flight:trip` at their two ends.
- **What it asks of the flight** is a `SoloHost`: the space and the pad effects, whether it may be offered now (`canOffer`), the question where to (`ask`, which sends `flight:choose` with `way: 'rover'`), how far a world is built (`reach`), and a ship stood on a world's pad (`settle`). The flight calls its `fixedUpdate` and `update` every step and every frame; nothing else does.
- **How it changes world.** Under the destination's swap height it calls `ctx.worlds.enter(to, { carried: true })`: no cut, the float kept. Above a world that cannot yet be stood on, or over ground that is still building, it is held, with every control live.
- **What it shows.** `Space.above` for the world it leaves and the world it comes down on, `Space.field` for every world as a globe at its true place in between, and `ui:mark` for a bracket on its destination.
- **Who ends it.** Its own touch-down or call-off, and anything that places the rover or changes its world from outside: everything is then put away where the rover is.

### The camera during a trip

No trip takes a scripted view. The rig's subject and rest are what a trip uses instead ([section 10](#10-camera)), and each has one user:

- **A room's rest.** `src/world/flight/aboard.ts` gives the rig the rest of the room the rover is in (`ShipSpot.view`), again after anything placed the rover, and takes it back once on leaving.
- **A port's rest.** `src/world/flight/portview.ts` raises the look and widens the lens while the rover stands on the ground near a ship and faces it. It reads `ctx.cameraRig.rest` first, so that it neither replaces nor clears a rest that is somebody else's.
- **The helm's subject.** Taking the helm holds the rover on the helm pad (`setHeld`) and opens on a view that turns round the ship from outside (`setSubject`), with the subject's `offset` kept equal to `SUNK` while a world is in the picture, so that the lens avoids the ground where the picture has it. The visitor's zoom, a press of hop or the view key go to the other view, the bridge through the glass.
- **The rover's own flight** gives one rest that looks down past the rover on the way up and down; in open space the view is the rig's own.

### What the rest of the game sees

`FlightApi` (`src/types.ts`) is small. Most modules read one member of it, and beside it one flag of the worlds service:

- `ctx.flight.busy` is true while the rover is aboard a ship, a choice of destination is pending or any trip is under way. It is the one flag by which everything else leaves the rover alone: nobody else starts a run, pulls the rover, offers it something or takes it.
- `ctx.worlds.travelling` is true while a trip is in the air ([section 6](#6-worlds-data-packs-loading-and-streaming)).

The rest of `FlightApi` is for particular readers: `at` and `ship` (which ship stands on which pad), `stages`, `built` and `stack()` (the lander's sections: the launch complex stacks them, and the interface and the sky's string of satellites ask whether the lander is complete), `aboard`, `choosing`, `phase` and `way`, `helm` and `holding`, `canFly(to, way)` for the chooser, `flown(to)` for the shorter plan, `launch(to, opts)`, which begins a trip without opening the chooser, and `waiting`. `waiting` is true only while a trip is held for its destination's build alone, and it exists for whoever keeps a clock over trips: the Grand Tour stops its clock then, so that a best time kept on a warm page is not raced on a cold one.

Loading is one call. `ctx.worlds.load(to)` is made once, at the answer to the chooser, by the flight; the promise is handed to the trip or to the rover's own flight. `Reach` then calls `ensure()` on every place of the destination, nearest its pad first, and open space lasts until all of it is built. A load that fails or takes too long ends a ship's trip on the pad it left and turns a flying rover back: a ship's trip gives it `WAITS.patience` (`src/world/flight/plan.ts`) from the moment the trip was ready for it, and a rover that flies itself holds above a destination that is not ready for `SOLO.patience` (`src/world/flight/solo/plan.ts`). The interface alone reports a failed load.

### Where to look

- `src/contract/ship.ts`, `src/contract/space.ts` (headers: the rules every builder keeps)
- `src/world/flight/index.ts` (header: the three ways, what is kept between trips, the fixed step)
- `src/world/flight/trip.ts` (header: how a trip goes, the carries, the ending, the net) and `src/world/flight/plan.ts` (the table)
- `src/world/flight/helm.ts`, `src/world/flight/aboard.ts`, `src/world/flight/dock.ts`, `src/world/flight/stage.ts`
- `src/world/flight/solo.ts` (header: the legs, how it acts on the rover, who ends it)
- `src/world/space/index.ts`, `src/world/space/handover.ts`, `src/world/space/globes.ts`
- `src/world/rocket/rocket.ts`, `src/world/liner/liner.ts` (headers: what is built when, and the rules each ship keeps)
- `src/types.ts` (`FlightApi`, `FlightPhase`, `FlightLaunchOptions`, and the `flight:*` and `rocket:*` events)

---

## 15. Rules the code keeps everywhere

These rules are not in one file. They are kept by every module, and a change that breaks one tends to show up as a hitch, a leak or a wrong word on screen.

### No allocation per frame

Code that runs every frame or every fixed step reuses its objects, because the site runs on phones too.

- Scratch vectors and quaternions are made once at module or factory scope and reused.
- Effects are pooled: fixed-size buffers written in place (`src/vehicle/effects.ts`), pooled instancing for streamed cells (`src/core/stream/pool.ts`).
- Frequent events reuse one payload object (`rover:signal`, `rover:shift`, `world:load`, `ui:checklist`), and `ctx.stream.stats()` returns one reused object.
- A `RoverPush` must not allocate in `sample`, nor a `Ship` in `locate`.
- The tests of what is in view are asked for every thing in the picture, in every pass: the lean's and the ring's allocate nothing.
- The HUD builds its strings ahead of time and writes to the DOM only when a shown value changes.

### Everything is procedural

There are no model, texture or sound files. `public/` holds one favicon.

- Models are built from merged, vertex-coloured geometry (`src/vehicle/mesh.ts`, `src/world/props.ts`).
- Terrain comes from seeded noise and the world's data; colours are painted into generated textures and in shaders.
- Text in the world is drawn onto canvases with the bundled fonts.
- Sound is synthesised, and the score is drawn bar by bar from rules: no sequence of notes is written anywhere.
- Layouts are seeded, so the same world comes out on every device and physics and visuals cannot disagree. A streamed cell must be a pure function of its seed.

### Build nothing before it is needed, and show nothing before it is ready

- Only the world the rover is on is built; places are built on arrival or in the background; free ground is filled by cell.
- All background work shares one budget per frame, and no single step may be longer than `STREAM.maxStep`.
- Shader programs are compiled, and buffers uploaded, before a thing is shown.
- Shared materials are cached and never mutated, so that a world adds as few programs as possible.

### One failure does not take the page down

- A factory that throws is logged and skipped (`game.failures`).
- An event handler that throws is logged and the rest still run.
- A system that throws in the loop does not stop the frame.
- The post chain, the bend, the unroll of a ring, the two tests of what is in view and the tone curve each check what they lean on in three.js and fall back to a plain, correct picture. The black hole's lens leaves the modelled picture standing if its program does not link.
- A trip that throws is ended on the pad, through the same one ending as every other; a wormhole's passage that fails turns the rover back; a meteor shower that faults is settled, and one whose dig is refused goes on without digging.
- Reads and writes of `localStorage` are wrapped in `try` and `catch`: where storage is unavailable the site plays on without stored state.
- If the 3D world cannot start at all, the page view stands in.

### Clean up, and stay on your own world

- Every system disposes what it made in `dispose`.
- What a pack draws hangs under its world's group; nothing goes to the scene's root.
- What a pack adds to a shared service it tags with its world or removes itself.
- Events are global, so a pack's listener checks which world is current before it acts.
- What must end when a world leaves the picture is written by a system of the game and only asked for by a pack: the lean (`claimLean`), the flattened curve (`claimFlat`), the post chain stood aside (`claimPostAside`). A pack's own systems stop when its world is not shown and could never take such a thing back.
- A module that more than one pack needs is shared and is handed its world's row of a table: the wormhole's two ends, the meteor showers. It imports no pack.
- Ids are global: no two worlds share the id of a zone, an activity, a road, a landform, a basin or a deck (`checkWorlds` fails on a duplicate).

### Played, not shown

Nearly every set-piece is played with the game running: a trip between worlds, the rover's own flight, the wormhole's passage, a meteor shower, the fall into the black hole and its finale. The headers of those modules state the same rule, most of them as "No cut-scene": `ctx.state.cinematic` is not set, the HUD is up, the camera and the controls are the visitor's, the rover is not stowed, and there is nothing to skip. What such a thing wants said goes through the standing readout (`ui:readout`) and a notice. The one cinematic left is the finale's first form, behind `?finale=directed`.

Two consequences reach other modules. Whatever waits for a free rover cannot go by `ctx.state.cinematic` alone: it also asks `ctx.flight.busy` and `ctx.worlds.travelling`. And a thing that moves the rover without placing it says so (`rover:shift`, a `carried` change of world), so that nothing cuts.

### Names

- **Stored names.** Every key the site keeps in the browser begins with `zemanister.`, and `src/core/migrate.ts` moves what an earlier visit saved under the project's first name ([section 3](#3-start-up-from-indexhtml-to-the-first-frame)). Each keeper checks what it reads back: what this version does not know is dropped, not kept blind.
- **No maker, vehicle or network of the real world is named** in any string or identifier. The two ships are "the Moon lander" and "the Mars ship" wherever a visitor reads or hears them, and `'lander'` and `'liner'` in the code. The one exception is each ship's credit plaque ([section 7](#7-the-shared-building-blocks-under-srcworld)). `scripts/ships.mjs` checks this on the page through a whole trip, in the source, in these documents and in the built files.
- **No word about the owner is written outside the content.** The headers of the newer modules say so one by one: plant names are the worlds' species, a paint is named by its world, the words of a trip are the site's own.

### Reduced motion

`ctx.reducedMotion` is true when the browser asks for reduced motion or the URL has `?motion=reduced`. Systems honour it in their own way: the camera does not shake and cuts where it would sweep; the sky's lightning flash is ignored; the lean stands steady, without its surge; the companion only follows; the cinematic layer's bars and fades are cuts. A ship's trip takes a plan of its own (`CALM`: nothing swept, nothing shaken); the glow as ground and globe change places is a dip to dark; a globe goes out where it is and comes in where it goes; the sky over the Wheel does not turn; the view goes to the seat and back without the flight between; a new paint is cut on. In the stylesheets the same choice arrives as the `is-reduced` class on the interface's root and as `prefers-reduced-motion` media queries.

### Accessibility hooks

- **The page view** is the accessible alternative to driving: everything in the content as a semantic page, reachable from the start screen and the pause menu, and by `?view=page`.
- **One live region.** The interface has a single polite live region (`role="status"`), and everything it says to a screen reader goes through it: arrivals, results, notices, changes of setting.
- **Dialogs** are labelled (`role="dialog"`, `aria-modal`), keep the focus inside, return it to the control that opened them, and can be steered by keyboard and by gamepad (`ui:nav`, `ui:accept`, `ui:back`).
- **Layers that do not own the screen are `inert`.**
- **Prompts are real buttons**, so mouse, touch and switch users go through the same path as the interact key. The newer features keep to it: a seed is offered through the ordinary prompt, and the rover's own flight begins from one.
- **A standing readout speaks.** `ui:readout` carries a `say`, one line for a screen reader that changes rarely: a ship's trip changes it once per leg, not with the numbers.
- **The canvas has an `aria-label`**, the loading card is a `progressbar`, and the written portfolio links work without scripts.
- **Keys are physical positions**, so the layout of the keyboard does not matter.

### Content comes only from `src/content.ts`

Everything personal is in one file. `CONTENT` is a `PortfolioContent`: the site's own words, the owner's identity, lists of projects, skill groups, experience and contact links, the Now page, one chapter per world, and the college application with its sections. Its shape is drawn in [data-model.md](data-model.md).

- The 3D world, the HUD and the page view are all generated from it, through `ctx.content`.
- A world's data may hold text that is computed from the content (`Copy` in `src/contract/words.ts`), so it stays true when the content changes.
- A pack never writes a word about the owner. It takes the cards for its landing place from `chapterCards` (the black hole from `nowCards`) and shows every card it is given.
- **Placeholders are marked.** A chapter, the Now page or a section of the application that the owner has not written yet carries `placeholder: true`. Wherever it is shown (a board in the world, the page view, the world picker) the word `PLACEHOLDER_LABEL` stands with it. Nothing is ever filled in on the owner's behalf.

### Where to look

- `src/types.ts` (header: the conventions; `WorldPack`: the rules for a pack)
- `src/contract/stream.ts` (the budget), `src/contract/words.ts` (chapters and placeholders)
- `src/content.ts` (the types at the top of the file)
- `src/ui/index.ts` (the live region, `syncBlocking`), `src/ui/modal.ts`, `src/ui/page.ts`
- `src/worlds/check.ts` (`checkWorlds`)
- `src/core/migrate.ts` (stored names), `src/contract/ship.ts` (header: the rule on names)
- The RULES paragraph in the header of any module added since the first worlds: it lists which of these rules that module keeps, and how
