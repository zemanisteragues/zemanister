# Development guide

This guide is for someone who has to run, change and check Zemanister: the commands, the URL
parameters, the debug API in the browser console, the test scripts, the checks the game runs
on itself, step-by-step recipes for the common changes, the conventions the code follows and
the limits it states about itself.

It does not explain how the systems are built. For that, read the other files of this folder:

| File | What it covers |
| --- | --- |
| [architecture.md](architecture.md) | The stack, the folders, boot, the game context and its systems, contracts, world packs, rendering, physics, input, audio, UI |
| [data-model.md](data-model.md) | The content model, the world model, the runtime model, what is saved in the browser, the catalogue of events |
| [data-flow.md](data-flow.md) | Data flow diagrams, from the context level down to each main process |
| [flows.md](flows.md) | Sequences and state machines: boot, the frame, driving, travel, activities, the black hole |
| [worlds.md](worlds.md) | The thirteen worlds one by one |

Every statement here was read in the code. File names are given from the repository root.
Tuning numbers change often, so this guide names the constant and its file instead of quoting
the value.

## How to read this guide

A few terms are used throughout. Each is explained in full in
[architecture.md](architecture.md); the short versions:

- **System**: a module built by a factory `createX(ctx)` that returns an object with optional
  `fixedUpdate(dt)`, `update(dt, elapsed)` and `dispose()` (`System` in `src/types.ts`).
- **Context** (`ctx`): the `GameContext` object handed to every factory. It carries the
  renderer, the scene, the event bus and the shared services.
- **World**: one of the thirteen ids in `WORLD_IDS` (`src/contract/ids.ts`). A world has DATA
  (always loaded, `src/worlds/<id>/def.ts`) and CODE (a **pack**, `src/worlds/<id>/pack.ts`,
  fetched the first time the visitor goes there).
- **Zone**: a named place of a world with a level disc of ground, one of `ZONE_IDS`.
- **Site**: a place a pack declares with `host.site(...)`. It is built when needed and its
  systems sleep while the rover is far. Every zone is built as a site; a site need not be a zone.
- **Port** and **pad**: the port is the zone where a ship stands on a world; the pad is the
  round spot inside it that the ship stands on.
- **Ship**: one of the two craft the rover drives into: the Moon lander (`src/world/rocket/`),
  which stands on the home world's pad, and the Mars ship (`src/world/liner/`), which stands
  on every other world's once the lander is complete. The code's older word for both is
  "rocket", and it is kept in identifiers: `ROCKET`, `state().rocket`, `?rocket=`,
  `'rocket:pad'`.
- **Trip**: a way from one world to another that is PLAYED, with the rover and the view in
  the visitor's hands: by ship, by the rover flying itself from a launch plate, or through
  the wormhole. A **quick trip** from the map is the one way that is not played: it places
  the rover behind a curtain.
- **Install name**: the string a system is installed under (`'rover'`, `'zone:lake'`,
  `'ceres:plants'`). It is the key in `window.__zemanister.systems`, in `?skip=` and in the
  failures list.
- **Fixed step**: one step of the simulation, always `CONFIG.physics.fixedDt` long. A drawn
  frame runs zero or more of them, then one `update`.
- **Stream**: the service that gives background building a small time budget per frame
  (`ctx.stream`, `src/core/stream.ts`). It builds what fills open ground (plants, rocks) by
  square **cell** round the rover. Sites are built inside the same budget, one at a time, by
  the pack loader (`src/core/worlds.ts`).
- **Curtain**: a full-screen fade that the interface (a quick trip) or a set-piece (the fall
  into the black hole, a trip that is cut short) holds down while a world or a place is built
  behind it.
- **Kit**: the shared building blocks. The prop kit is `src/world/props.ts`; the dress kit,
  what a world's pack dresses its world with, is `src/world/dress/`.

Diagram notation used in this file:

- **Flowcharts**: a box is a file, a program or a step, and a diamond is a question. An arrow
  points from what acts to what is acted on, or from a step to the next, and its label says
  what passes along it. A frame round several boxes groups them under its title.
- **Sequence diagram**: a solid arrow is a call or a command, a dashed arrow is what comes
  back. Time runs downwards.
- **State diagram**: a rounded box is a state, an arrow is a transition and its label is what
  causes it.

---

## 1. Requirements and commands

### Requirements

| Need | Why | Where it is stated |
| --- | --- | --- |
| Node.js 22.12+ on the 22.x line, 24.x or 26+ | Vite and Cucumber both support these versions. GitLab uses Node 22 | The `engines` fields in `package-lock.json` |
| npm | Installs the dependencies (`npm install`) | `package.json`, `package-lock.json` |
| A browser with WebGL 2 | The game draws on `<canvas id="scene">`. If `Game.createRenderer` fails, `boot()` calls `showUnsupported` to open the written page | `src/main.ts`, `showUnsupported` in `src/ui/index.ts`, `index.html` |
| Google Chrome or a separately installed Chromium headless shell | The browser suites use Chrome by default. Pass `--bundled` for Playwright's Chromium | `tests/browser.mjs`, `scripts/demos.mjs` |

Every model, texture and sound in the game is made in code. The files in `public/`
include the favicon, preview images, résumé PDF, crawler and hosting files and the 404 page.
`src/entry.ts` imports the fonts from the two local Fontsource packages. `loadFonts()` in
`src/main.ts` starts before renderer creation. The game waits for the fonts or a timeout
before drawing the world’s text to canvases. Once the renderer is ready, `Game.create`
and `prepareHomeTerrain` run in parallel. The terrain install adds the Moon’s collider
and uploads its textures.

Runtime dependencies include `three`, `@dimforge/rapier3d-compat` (physics),
the two fonts and the optional `web-vitals` observer. Development uses
`vite`, `typescript`, `@types/three`, `playwright-core`, `@cucumber/cucumber` and `parse5`.

### Commands

Run the commands from `package.json`. They pass `--config scripts/site.config.ts` to Vite to include the static portfolio, metadata and sitemap. That config extends `vite.config.ts`.

| Command | What runs | What it is for |
| --- | --- | --- |
| `npm run dev` | `vite` | The development server with hot reload. Port: `OUTPOST_PORT` if set, otherwise 5173 |
| `npm run dev:test` | `OUTPOST_TEST=1 vite` | An isolated server for scripted checks: fixed port, no hot reload, its own dependency cache (see below) |
| `npm run build` | `tsc --noEmit && vite build` | Type-checks, then builds the site into `dist/`. A type error stops the build |
| `npm run preview` | `vite preview` | Serves the built `dist/` to check the production build |
| `npm run typecheck` | `tsc --noEmit` | Type-checks `src/` only (`include` in `tsconfig.json`). Nothing is emitted |
| `npm test` | All Node tests | Runs the existing gameplay and site checks together with the unit and integration suites |
| `npm run test:unit` | `tests/unit/` | Events, progress, outfits, storage migration and planting |
| `npm run test:integration` | `tests/integration/` | Rapier simulations, generated HTML, metadata and the observer's connection to the worker |
| `npm run test:smoke` | Playwright and Node | Startup, parallel downloads, redirects, missing assets, fallback pages and tool loading |
| `npm run test:bdd` | Cucumber and Playwright | Executable reader and player scenarios in `tests/bdd/*.feature` |
| `npm run test:browser` | Browser suites in sequence | Smoke tests, Cucumber and all project pads on desktop and mobile |
| `npm run test:all` | Local CI checks | Runs the Node suites, type-checks and builds once, checks pages and delivery sizes, then tests that build in a browser |
| `npm run check:site` | `node scripts/check-site.mjs dist` | Checks the production HTML, metadata, sitemap, crawler access and links |
| `npm run shot` | `node scripts/shot.mjs` | The screenshot and scripted-drive harness (section 4). Pass its options after `--` |

See [hosting.md](hosting.md) for the GitLab jobs, local checks and deployment settings.

### What `vite.config.ts` does

`vite.config.ts` reads three environment variables. They keep the prefix of the project's
first name; the names inside the code were changed since (section 7, "Naming").

| Variable | Read as | Effect |
| --- | --- | --- |
| `OUTPOST_TEST` | `'1'` switches test mode on | See the table below. `npm run dev:test` sets it |
| `OUTPOST_PORT` | a port number | The port of the dev server, in both modes. Default 5173 |
| `OUTPOST_HOSTS` | a comma-separated list of host names | Extra host names allowed to reach the dev and preview servers (Vite refuses a host name it has not been told about). They are added to the entries `vite.config.ts` already lists. The dev server does not use the list in test mode |

What test mode changes:

| Setting | `npm run dev` | `npm run dev:test` |
| --- | --- | --- |
| `server.port` | `OUTPOST_PORT` or 5173 | the same |
| `server.strictPort` | not set | `true`: the server fails to start if the port is taken, instead of moving to another one |
| `server.hmr` | on (Vite's default) | `false`: a file saved while a scripted run is under way cannot reload the page in the middle of it |
| `cacheDir` | `node_modules/.vite` | `node_modules/.vite-test-<port>`: a test server never shares its dependency cache with the dev server or with a test server on another port |
| `server.allowedHosts` | the list `vite.config.ts` builds: its own entries plus `OUTPOST_HOSTS` | not set |

Because hot reload is off in test mode, a code change reaches a test server's page only when
the page is loaded again. The scripts open a fresh page on every run, so this needs no action.

Settings that hold in every mode:

- `base: './'`: the built site uses relative paths, so it works from any folder of a host.
- `build.target: 'es2022'`.
- `build.chunkSizeWarningLimit` is set to 6000 kB.

For game visits on browsers exposing WebGL 2, `src/entry.ts` loads Rapier alongside
`src/main.ts`. The launcher and `Physics.create` share one promise in `src/core/boot.ts`.
Development and Node tests use the package’s embedded WebAssembly. In production builds,
`scripts/physics-build.ts` verifies that the embedded bytes match the companion file and
gives Rapier a hashed `.wasm` URL for streaming initialization. A mismatch fails the build.

Two facts about the build that come from the source, not from `vite.config.ts`:

- Every world's pack is fetched separately: `WORLD_PACKS` in `src/worlds/index.ts` imports
  each one with a dynamic `import()`. Only the home world's pack is imported statically, by
  `src/main.ts` (`src/worlds/moon/pack.ts`). A build therefore puts each world's code into
  files of its own, apart from the entry file, and a new deploy can rename them;
  `ctx.worlds.prefetch` exists so that a fetch that fails shows before a trip's countdown.
- `import.meta.env.DEV` is true under both dev servers and false in a build. The game reads
  it in two places: `Game.create`, to decide whether to check the world data at boot
  (section 5), and `src/world/mark.ts`, which warns once per world about a plant species that
  has no name of its own in `MARK_NAMES` (`src/contract/mark.ts`).

### A usual session

1. `npm install` once.
2. `npm run dev` and open the address it prints. Add URL parameters from section 2 to start
   where you are working, for example `?autostart=1&mute=1&zone=lake`.
3. Change code. The page reloads by itself.
4. `npm run typecheck`.
5. For a scripted check, start a second server with `OUTPOST_PORT=5181 npm run dev:test` and
   point one script at it (section 4).
6. `npm run build` before the change is called done.

### Where to look

- `package.json`: the commands and the dependencies.
- `vite.config.ts`: the environment variables, test mode, the build settings.
- `tsconfig.json`: the compiler options and what is type-checked.
- `index.html`: the canvas, the loading card, the static `<head>` tags.
- `src/main.ts`: `boot()`, the order in which everything is installed.

---

## 2. URL parameters and hash values

`boot()` in `src/main.ts` builds one `URLSearchParams` from `window.location.search` and hands
it to `Game.create`. It is kept as `ctx.params`, and every system reads its own parameters
from there. A few modules also read `window.location` themselves: `src/core/college.ts`,
`src/core/checklist.ts`, `src/core/ghosts/store.ts` and `src/core/tour.ts` (each is also read
where there is no game: by the page view, or by a store on its first use),
`src/world/props.ts` and `src/world/rocket/shared.ts` (a kit can be used before it was given
a context), and `src/ui/index.ts` (it rewrites the address as the page view opens and
closes).

Two styles of reading occur, and the tables say which applies:

- **present**: `params.has(name)`. Any value switches it on, including `0`.
- **value**: `params.get(name)` compared with a value. Where the code treats `0` as off, the
  table says "present and not `0`".

Parameters combine freely: `?autostart=1&mute=1&q=low&zone=canyon&debug=1`.

Many of them hold "for this visit": they override what the browser keeps and write nothing
back, so the next visit without the parameter is as it was.

### Starting a visit

| Parameter | Values | What it does | Where it is read |
| --- | --- | --- | --- |
| `autostart` | present | The game emits `'start'` by itself as soon as it is ready, so no click on Start is needed. The camera skips its opening sweep and goes straight to the chase view. On the college link the welcome dialog is not shown | `src/core/game.ts` (the `frame` method), `src/core/camera.ts` (`playIntro`), `src/ui/index.ts` |
| `mute` | present | Silences this visit without touching the stored preference | `src/audio/audio.ts`, `src/main.ts` |
| `zone` | a zone id (`ZONE_IDS`) | The visit starts at that zone's spawn. If the zone is on another world, that world is loaded behind the loading card, the place is built and the ground round it is warmed first. An unknown id is ignored with a console warning. Beside the college link, `zone` has the last word | `startAt` in `src/main.ts` |
| `cam` | `yaw,pitch,distance` (degrees, degrees, metres) | Pins the orbit camera: `ctx.cameraRig.setDebugView` | `src/main.ts` |
| `view` | `page` | An ordinary visit forwards to `/portfolio/` before the game loads. Links with game parameters or `#college` keep the in-game reader. The UI also writes and removes this parameter | `src/entry.ts`, `src/ui/index.ts` |
| `for` | `recruiter` | Starts the 90-second Moon portfolio tour when driving begins. Each of the five stops gets 18 seconds of driving time. Menus, demos and travel curtains hold the clock | `src/ui/route.ts` |
| `for` | `college` | The college visit: it starts on Ceres at `COLLEGE_ZONE`, a ship stands on the pad there, and the UI greets with a welcome of its own. `adoptCollegeLink` also sets `rocket` to the full count unless the address gives one, because only a complete lander lets a ship stand on another world. Ceres's pack then also installs the reader's checklist (`ceres:checklist`) | `src/core/college.ts`, `src/main.ts`, `src/core/game.ts`, `src/ui/index.ts`, `src/ui/checklist.ts`, `src/worlds/ceres/pack.ts` |
| `#college` | the URL fragment | The same as `?for=college`. `adoptCollegeLink` turns it into `for=college` in `ctx.params`, so everything afterwards asks `isCollegeVisit(ctx.params)` | `isCollegeLink` in `src/core/college.ts` |
| `rocket` | a number from 0 to `ROCKET.stages.length` | How many sections of the Moon lander stand at the start of this visit, whatever was kept from the last one. With the full count both ships fly. It is never written back to storage | `src/world/flight/index.ts` |
| `companion` | `0` | The companion creature stays home for this visit | `src/world/companion.ts` |
| `seat` | `0` or `1` | The view of the rover for this visit: `1` the cockpit view (from the rover's own eye), `0` the chase view. What is kept is then neither read nor written | `src/core/camera/seat.ts` |
| `seatfov` | a number of degrees, held between `SEATFOV_MIN` and `SEATFOV_MAX` | The least the cockpit view's lens is at rest, for a measurement | `src/core/camera/seat.ts` |
| `music` | `0`, `1`, `2` or `3` | The level of the generated score for this visit (off, low, mid, high: `MUSIC_GAIN`). An empty value is ignored | `readMusic` in `src/audio/score/store.ts` |
| `ghost` | `0` | The ghosts of best runs are hidden for this visit. Runs are still recorded and kept | `src/core/ghosts/store.ts` |
| `outfit` | `all` or `stock` | Forces what the rover wears for this visit and keeps nothing: `stock` is the rover as built whatever is earned; `all` wears every fitting and counts every paint as held | `src/core/outfit.ts` |
| `mark` | `0` | Nothing the visitor planted is stood and no seed is offered; the store is not touched | `src/world/mark.ts` |
| `checklist` | `drafts` | Development only. Shows draft copy and counts draft blocks on the college checklist | `src/core/portfolio.ts`, `src/core/checklist.ts` |
| `motion` | `reduced` | Reduced motion, as if the operating system's preference were set (`ctx.reducedMotion`) | `src/core/game.ts`, `src/core/tour.ts`, `src/world/props.ts`, `src/world/rocket/shared.ts` |

### Quality, rendering and debugging

| Parameter | Values | What it does | Where it is read |
| --- | --- | --- | --- |
| `q` | `low`, `medium` or `high` | Pins the tier and its stream reach. Adaptive rendering can still resize the canvas | `src/core/quality.ts` |
| `adaptive` | `1` or `0` | Overrides the saved Adaptive graphics switch for this visit. On by default. Use `?q=high&adaptive=0` to check the original high settings | `src/core/quality.ts` |
| `unlock` | `all` or `0` | Temporarily allow map travel to every world on loopback hosts. Enabled by default on the local development server at port 5173. Use `?unlock=0` for normal locks. Actual trips still save visits | `src/core/worlds.ts` |
| `stats` | `1` | Shows the frame and rendering panel with normal quality tuning | `src/ui/debug.ts` |
| `nofx` | present and not `0` | Draws without the post-processing chain (`createDirect`). Photo mode then offers no filter that needs the glow pass | `src/render/postfx.ts`, `src/ui/photo.ts` |
| `aa` | `msaa` or `fxaa` | Pins the anti-aliasing mode of the post chain | `src/render/postfx.ts` |
| `debug` | present | Sets `ctx.debug`. The UI adds streaming data to the performance panel; the world data is checked at boot in a built site too; the stream warns in the console about a background step longer than `STREAM.maxStep`; the automatic step-down of the quality tier is off; a few modules log placement warnings | `src/core/game.ts`, `src/ui/index.ts`, `src/core/stream.ts`, `src/world/zones/bughunt/plan.ts`, `src/world/scatter/discoveries.ts`, `src/world/mars/base.ts`, `src/world/mars/colony.ts` |
| `physdebug` | present | Draws every collider as a wireframe (`Physics.enableDebugDraw`) | `src/core/game.ts`, `src/core/physics.ts` |
| `skip` | install names, comma-separated, for example `zone:gym,mars:canyon` or `tour,ghosts` | Those systems are not built. Two groups cannot be skipped: a system that fills a context slot (`input`, `sky`, `terrain`, `water`, `flight`, `rover`, `camera`, `audio`), because others lean on it; and a system that is added without an install step (`ui`, `activities`, `passport`, `interactions`, `breakables`, `farcull`). The scripts use it to measure what a feature costs: the same view with and without `outfit`, `blackhole:dock` or `moon:meteors`; `scripts/ghost.mjs` also runs once with `skip=ghosts` | `Game.install` in `src/core/game.ts`, `install` in `src/core/worlds.ts` |

### Worlds and streaming

| Parameter | Values | What it does | Where it is read |
| --- | --- | --- | --- |
| `stream` | `0` | Every place is built with its world, and the stream's radii cover the whole world. The comparison case, and the fallback if streaming misbehaves | `src/core/worlds.ts`, `src/core/stream.ts` |
| `lazy` | present and not `0` | The opposite test: no place is built with its world except its port, to see what building in the background costs | `src/core/worlds.ts` |
| `bare` | present and not `0` | A world that has no entry in `WORLD_PACKS` loads as bare ground and sky instead of being refused | `src/core/worlds.ts`, `src/ui/index.ts` |
| `streamlab` | present; a number is a multiplier on the marker count | Plants the stream's test layers (markers and solid posts) on the world the rover is on. `src/core/stream/lab.ts` is also the written pattern for a new stream layer | `src/core/stream.ts`, `src/core/stream/lab.ts` |

### Switching one feature off, or forcing it

Each of these is read once, when the system it belongs to is built (the Grand Tour alone
asks for `wormhole` again whenever it reckons a route). A system that is
switched off this way is still installed under its name, so its `debug` object is there and
says so: `why` is `'param'` for the lens, the wormhole and the loose shelf, and
`state.enabled` is false for the planting (`?mark=0`, in the table above).

| Parameter | Values | What it does | Where it is read |
| --- | --- | --- | --- |
| `lens` | `0` or `1` | The black hole's bent light: `0` off on every tier (the modelled rim, arch and ring are drawn instead), `1` on even on the low tier. Without it the lens is on except on the low tier | `src/worlds/blackhole/pack/lens.ts` |
| `wormhole` | `0` | Nothing of the wormhole is built at either end: each lip is a bare tongue of deck and nobody is taken. The Grand Tour's route then counts no passage | `src/world/wormhole.ts`, `src/core/tour.ts` |
| `wave` | `0` | No wave comes to Earth's beach by itself. The horn's pad and `debug.start()` still raise one | `src/worlds/earth/pack/wave.ts` |
| `finale` | `directed` | The black hole's finale as the cinematic it was first built as (the HUD away, the rover held, a Skip button). Without it the finale is played, with every control live | `src/worlds/blackhole/pack/finale.ts` |
| `ring` | `flat` | The Wheel is drawn as the level strip it stands as, with nothing rolled, for comparison | `src/core/ring.ts` |
| `spin` | `0` | The Wheel's spin is stilled: none of its pushes, and no floor under the grip | `src/worlds/wheel/pack/spin.ts` |
| `message` | `0` | The loose shelf in the tesseract is left as plain books: no prompt, nothing to play | `src/worlds/blackhole/pack/tesseract/message.ts` |
| `meteors` | `0` or `now` | `0`: no meteor showers. `now`: every wait is cut short (`METEORS.now` in `src/world/meteors/plan.ts`), so that a shower can be reviewed without waiting | `src/world/meteors/index.ts` |
| `craters` | `0` | Showers still fall, but they dig nothing and leave no stones | `src/world/meteors/index.ts` |

### Review aids

These build extra things for looking at and measuring, most of them near the moon's landing
pad. Each is installed as a system, so it is reachable as `window.__zemanister.systems.<name>`
(section 3).

| Parameter | Values | What it does | Where it is read |
| --- | --- | --- | --- |
| `gallery` | present | Lays out every prop of the kit in captioned rows, a lane of everything that breaks, and a deck with the dress kit | `src/main.ts`, `src/world/props-gallery.ts`, `src/world/dress/gallery.ts` |
| `dress` | present, with `gallery` | Dresses every world whose pack has not dressed it, as it loads | `src/world/props-gallery.ts`, `dressBareWorlds` in `src/world/dress/gallery.ts` |
| `rocketlab` | present; a world id stands it on that world's pad | Stands a Moon lander of the lab's own and its launch tower on the moon's pad, so the model, its moving parts and its effects can be driven from the console with no trip involved. With a world id it stands on that world's pad, but only if that world is loaded when the lab is built: `src/main.ts` loads Mars first for `rocketlab=mars` and does so for no other world | `src/main.ts`, `src/world/rocket/lab.ts` |
| `soundlab` | present | Opens the mixing desk: a meter and a trim for every bus, the score's energy by hand, every sound on a button. Its code is fetched only with this parameter | `src/main.ts`, `src/audio/lab.ts` |
| `lifelab` | present | Shows the shared plants and beings on the moon. Its code is fetched only with this parameter | `src/main.ts`, `src/world/life/lab.ts` |
| `plants` | a world id, with `lifelab` | Starts the plant lab with another world's species | `src/world/life/plants/lab.ts` |
| `dense` | a number, with `lifelab` | Scales every density of the lab's own planting | `src/world/life/plants/lab.ts` |
| `lifestream` | `own` or `core`, with `lifelab` | Which cell loop drives the lab's layers: its own, or `ctx.stream` | `src/world/life/plants/lab.ts` |
| `parade` | `x,z,bearing`, with `lifelab` | Where the row of peoples stands | `src/world/life/beings/lab.ts` |
| `bays` | a number, `stress`, or both as `9-stress` | Previews the project row with another number of projects, or with one very long entry. It only recombines `ctx.content.projects` | `src/world/zones/projects.ts`, `src/world/zones/bughunt/plan.ts` |

### Where to look

- `src/main.ts`: the comment headed "Test hooks" in `boot()`, just before `game.start()`,
  lists most of them in one place; `startAt` under it is what `?zone=` runs.
- `src/core/college.ts`: the one hash value and the `for` parameter.
- `src/core/worlds.ts`: `stream`, `bare`, `lazy`.
- `src/render/postfx.ts`: `nofx`, `aa`.
- The header of the system a switch belongs to: each says what its parameter keeps and what
  it leaves out.
- `src/world/props-gallery.ts`, `src/world/rocket/lab.ts`, `src/world/life/lab.ts`,
  `src/audio/lab.ts`: the review aids and what each exposes.

---

## 3. The debug API: `window.__zemanister`

`Game.create` calls `exposeDebugApi()` (`src/core/game.ts`), which puts one object on
`window.__zemanister`. It is always installed, in a built site as well: the scripts depend on it,
and it is handy in the console. It is the only global the game sets, apart from
`window.__plantlab`, which exists only with `?lifelab=1`.

### Fields

| Field | Type | What it is |
| --- | --- | --- |
| `ready` | boolean (getter) | The game has drawn its first frames and emitted `'ready'` (`Game.ready`). The scripts wait for this |
| `ctx` | `GameContext` | The context itself: `ctx.rover`, `ctx.worlds`, `ctx.stream`, `ctx.events`, `ctx.audio` and the rest. Everything a system can do, the console can do |
| `failures` | string array | The live list of what failed to build or threw while running (section 5) |
| `systems` | record by install name (getter) | Every installed system. It is built anew on every read, so read it once and keep the result |
| `order` | array (getter) | The update order: for each system its `name`, its `world` (or null), its `site` (or null) and whether that site is `awake` |
| `edge` | `EdgeState` (getter) | The one live object of `src/core/edge.ts`: whether the world on show ends in its own curve, the weight of the bend, how far the rover is past the radius, how often it was carried round. Read it, never write it |
| `passport` | object | DEBUG ONLY. `grant(id)` stamps one world as an arrival would; `grant('all')` stamps every missing one; both return the stamps then held. `reset()` empties the passport and forgets that the finale was shown (`passportDebug` in `src/core/passport.ts`) |
| `checklist` | object | DEBUG ONLY. The reader's checklist of the college link: `mark(key)` counts one item as seen, `forget(key)` takes that back, `reset()` empties it, `state()` is what `state().checklist` shows. It works on any visit, whether Ceres is loaded or not (`checklistDebug` in `src/core/checklist.ts`) |
| `photo` | object | `open()` returns whether photo mode opened; `close()`; `capture()` resolves with a `PhotoShot` (size in pixels and bytes, the file name a save would use) without downloading anything |

### Methods

| Method | Arguments | Returns | What it does |
| --- | --- | --- | --- |
| `state()` | none | a plain object | A snapshot of the whole game (next table). Safe to `JSON.stringify` |
| `teleport(target)` | a zone id, or `{ x, z, heading?, surfaceY? }` in scene coordinates | `Promise<boolean>` | Moves the rover to the zone's spawn or to the point. If the point lies on a world that is not loaded, that world is loaded first; the promise says whether the rover went. It does not wait for the place itself to be built. A string that is no zone id throws (`zoneById`) |
| `load(id)` | a world id | `Promise<boolean>` | `ctx.worlds.load(id)` |
| `unload(id)` | a world id | `{ ok, before, after, left, systems }` | DEBUG ONLY. Tears a world down and reports a `Census` before and after, the names of whatever was left under the world's group (`left`) and how many systems were disposed. Refused (`ok` false, nothing happens) for the home world, a world that is not loaded, the current or shown world, the world a ship stands on (`flight.at`), while `flight.busy` (the rover aboard a ship, a destination being chosen, a trip under way), during a load, and while one of the world's places is half built |
| `census()` | none | `Census` | Counts colliders, bodies, geometries, textures, shader programs, systems, interactables, and for each world the children and objects under its group |
| `sleep(on)` | boolean | nothing | `false` keeps every built place awake, to measure what sleeping saves; `true` lets far places sleep again |
| `drive(override)` | part of a `ControlState` (`throttle`, `steer`, `brake`, `boost`, `hop`), or null | nothing | Forces the driving axes through `ctx.input.setOverride`. An override wins even while the game is not started, paused or input-locked. `hop: true` holds the hop control down, which is what a weightless rover and one that flies itself rise on. A pinned axis hides every real device, so call `drive(null)` to hand control back before a key, a finger or a pad is to be read |
| `cam(yaw, pitch, distance)` | degrees, degrees, metres; no arguments to release | nothing | Pins the orbit camera (`setDebugView`) |
| `look(position, target)` | two `{ x, y, z }`; no arguments to release | nothing | A free camera that looks from one point at another (`setFreeView`) |
| `renderStats()` | none | `{ calls, triangles }`, also awaitable | Draw calls and triangles of one whole frame, all passes together. The object holds the last frame drawn; awaited, it resolves with the next frame's |
| `step(n)` | a count from 1 to 600, default 1 | `Promise<{ steps, frames }>` | Steps the PAUSED game by hand: `n` fixed steps, one update as long as those steps, one draw, all in the loop's next frame. The two numbers it resolves with are the counts `state()` shows as `steps` and `frames`. Rejected before the loop has started, unless the game is paused, while another step is waiting, and if the game is resumed before the frame comes |

To pause from the console, emit the event the game itself listens to:
`__zemanister.ctx.events.emit('pause', { paused: true })`.

The diagram shows the three conditions the frame loop can be in and how a test moves between
them with `step`.

```mermaid
stateDiagram-v2
  state "Running, stepped by the clock" as running
  state "Paused, nothing steps" as paused
  state "One frame stepped by hand" as stepped
  [*] --> running
  running --> paused : pause event, paused true
  paused --> stepped : step called by a test
  stepped --> paused : frame drawn, promise resolves
  paused --> running : pause event, paused false
```

While stepping, everything that asks still sees a paused game (`ctx.state.paused`): the input
passes only what `drive` pins, and the stream builds at the allowance of a curtain. A stepped
frame draws the bodies where they stood before the last step, so `rover.position` trails the
body by one step.

### What `state()` returns

| Key | Meaning |
| --- | --- |
| `ready`, `started`, `paused` | The game's own flags |
| `failures` | The failures list |
| `fps`, `steps`, `frames` | Rounded frames per second; fixed steps run and frames run since the page was opened |
| `quality` | The quality tier in force |
| `college` | The visit came by the college link |
| `zone`, `world`, `shown` | The zone the rover is in (or null), the world it is on, the world that is drawn |
| `travelling`, `loading` | A trip between worlds is in the air (a ship's, or the rover's own flight); some world is being loaded |
| `worlds` | For every world id, where its code stands: `unloaded`, `loading`, `ready` or `failed` |
| `sites` | For every world that has declared places, the list of them with each one's state and what building it cost (`SiteReport` in `src/core/worlds.ts`) |
| `stream` | `ctx.stream.stats()`: cells built and waiting, background milliseconds, the worst step |
| `cinematic`, `transit`, `photo`, `scripted` | Who owns the screen or the camera |
| `inspecting` | A place is showing the engine's own workings (the workshop on Ceres: wireframe, collider lines); the frames are not judged meanwhile |
| `view`, `seated`, `subject` | The view of the rover the visitor has chosen (`'chase'` or `'cockpit'`); whether the last frame was drawn from the seat; whether the chase view turns round something other than the rover (a ship at whose helm the visitor is, the lander's stack while a section is set down) |
| `rocket` | The ships and the trip in hand (the key keeps its old name): `at` (the world whose pad a ship stands on), `ship` (which one), `stages` and `built` (the lander's sections), `aboard`, `busy`, `choosing`, `phase` (the leg of a ship's trip), `way` (`'ship'` or `'rover'`), `helm`, `holding`; null if the flight was not built |
| `breakables` | `broken` now and `total` over all visits |
| `bugs`, `passport`, `checklist`, `trail`, `notes`, `radio` | Progress kept between visits: the moon's bug hunt, the stamps, the reader's checklist of the college link, Mercury's memory trail, the notes on Saturn's rings, Jupiter's radio. Read from storage, so right whether the world is loaded or not |
| `focused`, `interactables` | The id of the interactable in focus (or null), and how many are registered |
| `companion` | What the companion is doing and where (`CompanionState`), or null |
| `rover` | `position`, `heading`, `speed`, `grounded`, `boost`, `swimming`, `stowed`, `weightless`, rounded |
| `edge` | A copy of the edge state: `active`, `weight`, `flat` (how far the world's own curve is laid flat by the workshop's lever), `past`, `wraps`, `shift` |
| `camera` | `position`, `quaternion`, `fov` of the last frame, not rounded |
| `activity` | The run in progress: `id`, `phase`, `time`, `score`, `status`; or null |
| `records` | The best result of every activity, by id |
| `zones` | Every zone id |

### Systems and their `debug` objects

`__zemanister.systems` holds every system under its install name. The names that are always
there come from `src/main.ts` and `src/core/game.ts`:

- added in `Game.create`: `activities`, `passport`;
- added and installed in `boot()`, in this order: `ui`, `input`, `sky`, `terrain`, `water`,
  `flight`, the home pack's systems, `rover`, `camera`, `edge`, `lean`, `ring`, `audio`,
  `ghosts`, `companion`, `mark`, `outfit`, `tour`, `route`, `demos`, `album`, `garage`,
  `studio`, `weather`, `hunt`. The review aids `gallery`, `rocketlab`, `lifelab` and
  `soundlab` are imported and installed only with their URL parameters.
- added in `Game.start`: `interactions`, `breakables`, `farcull`.

The camera system is installed under the name `camera`, but its slot in the context is
`ctx.cameraRig`.

A pack's systems are named `<world>:<thing>` (`'ceres:plants'`, `'blackhole:hole'`). The
moon's twelve places are `zone:<zone id>`; Mars's four places are `mars:<zone id>`. The full
list for a session is `__zemanister.order.map((entry) => entry.name)`.

A system that has something to show a test puts it on a property called `debug`. It is reached
as `__zemanister.systems['<name>'].debug`. The lists below name the members; the type of each
object, with a comment on every member, stands beside the system's factory in the file named
(`GhostsDebug`, `TourDebug`, `DunesDebug` and so on, or written inline on the system's
interface), and most headers repeat it under `DEBUG`.

**The game's own systems.** These belong to no world and are there from boot.

| Install name | File | What `debug` offers |
| --- | --- | --- |
| `flight` | `src/world/flight/index.ts` | The two ships and every trip. Read: `state` (the way, the phase, the leg, where the ship stands, who is aboard, the readout as last sent), `load`, `picture`, `landing`, `ships` (`lander` and `liner`, each a `ShipDebug` of `src/contract/ship.ts`), `space` (`SpaceDebug` of `src/contract/space.ts`: the globes, the hand-over, `SUNK`), `solo`, `dock`, `portview` (each in the four rows below), `report` (the last ship's trip). Do: `fly(to, way?, tour?)`, `rate` (writable: the trip's clock), `hold(seconds)`, `deny` (writable: the next load counts as failed), `board(ship?, deck?)`, `takeHelm(on)`, `anchor(ship, name)`, `end()` |
| `flight` (`debug.solo`) | `src/world/flight/solo.ts` | The rover flying itself (`SoloDebug`): `active`, `leg`, `from`, `to`, `over`, `altitude`, `speed`, `cap`, `pull`, `share`, `funnel`, `homing`, `tug`, `reaim`, `latch`, `waiting`, `diving`, `reach`, `ready`, `idle`, `mark`, `drawn`, `plate`, `start(to)`, `end()` |
| `flight` (`debug.space`) | `src/world/space/index.ts` | Open space and the hand-over between ground and globe (`SpaceDebug` in `src/contract/space.ts`): `on`, `world`, `altitude`, `ground`, `blend`, `veil`, `globes` (a new list at every read), `convoy`, `moved`, `sunk`, `share` |
| `flight` (`debug.ships.lander`, `debug.ships.liner`) | `src/world/rocket/rocket.ts`, `src/world/liner/liner.ts` | Each ship (`ShipDebug` in `src/contract/ship.ts`): `built`, `solid`, `parked`, `parts`, `lifts`, `loose`, `counts`, `spotOn(deck)`. The lander adds `glass()`; the Mars ship adds `shown`, `glass`, `steel` and `setSteel(way)`, `merged` and `setMerged(on)`, `pose`, `weight`, and `boards` (what each board says, as words) |
| `flight` (`debug.dock`, `debug.portview`) | `src/world/flight/dock.ts`, `src/world/flight/portview.ts` | The two ships docked (`DockDebug`): `docked`, `crossed`, `drawing`, `tether`. The view's rest by a parked ship (`PortViewDebug`): `on`, `fov`, `pitch`, `lift` |
| `sky` | `src/world/sky.ts` | `atmosphere` (scattering strength and cached profiles), `clouds` (cover, steps and drift), `grade` (current colour controls), `lighting` (probe and shadows), `nebula` (volume cache), `train` (satellites), `fixtures()` (bodies, bearings, elevations and radii), `turn` (angle and rate) |
| `camera` | `src/core/camera.ts` | `view` (what placed the camera last), `cuts`, `reach`, `full`, `zoom`, `rest` (the resting view a place has asked for), `raise`, `guarded`, and `seat` (next row) |
| `camera` (`debug.seat`) | `src/core/camera/seat.ts` | The view from the rover's seat (`SeatDebug`): `view`, `seated`, `why`, `set(view, opts?)`, `gaze`, `look(yaw, pitch)`, `lens`, `fov`, `near`, `ball`, `zoom(lens)`, `tilt`, `eye`, `head`, `neck`, `sweeps`, `lift`, `crest`, `clearance()`, `selfInView(lens?)`, `blend`, `stored`, `counts` |
| `lean` | `src/core/lean.ts` | `state`, `strength`, `world`, `uniform`, `at(x, y, z)`, `reach(x, y, z, radius)`, `widened`, `claim(world, source)` |
| `ring` | `src/core/ring.ts` | `active`, `world`, `centre`, `source`, `radius`, `length`, `flat`, `floor`, `slide`, `middle`, `wraps`, `last`, `uniform`, `shadow`, `unrolled`, `map(x, y, z)`, `rise(x, z)`, `view`, `standing`, `shadows`, `set(on)` (false: nothing is rolled; true: rolled whatever the address says; null: back to its own) |
| `audio` | `src/audio/audio.ts` | `score` (`ScoreDebug`: what the generated score is doing and why, with `set(level)`, `pin(energy)`, `seed(value)`, `preview(world)`, `stall(on)`, `only(stem)`, `sound(stem, on)`, `levelTable()`, `tune(key, value)`, `describe(world)`, `plan(world, energy, bars, seed)`, `render(...)`), `levels()`, `info()`, `trims()`, `gains()`, `trim(key, value)`, `renderPad(world)` |
| `ghosts` | `src/core/ghosts.ts` | `ids`, `shown`, `show(on)`, `storage`, `reads`, `built`, `object`, `kept(id)`, `chars`, `recording`, `replay`, `poseAt(id, t)`, `plant(id, points, seconds, value?)`, `clear(id?)`, `flush()`, `failWrites(count)`, `counts`, `start(id)` |
| `companion` | `src/world/companion.ts` | `idle(seconds)`, `emote(kind)` |
| `route` | `src/ui/route.ts` | Portfolio tour activity, stop index, elapsed seconds at this stop and completion count |
| `demos` | `src/ui/projectDemos.ts` | Current project id (`active`) and number of demos opened |
| `album` | `src/ui/album.ts` | Mission start, completed worlds, photos, temporary storage and counts of postcards and journals |
| `garage` | `src/ui/garage.ts` | `open`, current `setup`, `stored` and fitted `springRate` |
| `studio` | `src/ui/studio.ts` | Notes, plays, scratches, playback state, cursor and tempo |
| `weather` | `src/world/weather.ts` | Mode per world, current climate, time, strength, wind and thunder count |
| `hunt` | `src/ui/hunt.ts` | Number of recovered letters (`found`) and whether the visitor is waiting for the developer room |
| `mark` | `src/world/mark.ts` | The planting (`MarkDebug`): `state`, `list(world?)`, `soil(x, z)`, `find(x, z, radius?, species?)`, `plant(at?)`, `dig(id)`, `age(id, days)`, `clock(days)`, `welcome(daysAway?)`, `audit()`, `clear()` |
| `outfit` | `src/core/outfit.ts` | The liveries (`OutfitDebug`): `state()`, `choose(partial)`, `wear(partial)`, `reset()`, `rover`, `colors()`, `ranges()`, `measure()`, `liveries()`, `say()` |
| `tour` | `src/core/tour.ts` | The Grand Tour (`TourDebug`): `state()`, `marks()`, `arm()`, `disarm()`, `end(reason?)`, `touch()`, `set(to)`, `plant(order, splits)`, `forget()`, `suggest(here?, done?)`, `route(here?, done?, passages?)`, `ghost`, `plantLeg(world, t0, points)`, `plantFlight(t0, points)`, `counts`, `draws` |
| `ui` | `src/ui/index.ts` | `hud` (`HudDebug` in `src/ui/hud.ts`: `hints`, `hintsDone`, `mark`, `space`) and `seat` (`SeatMarksDebug` in `src/ui/seat.ts`: the cockpit view's marks) |

**The worlds' systems.** The last column says when the system exists: "boot" is always (the
home world's pack is built at boot), "world" is as soon as its world is loaded (the system
belongs to the whole world, to its port or to an `eager` site), and a site id means that site
must be built first.

| Install name | File | What `debug` offers | There from |
| --- | --- | --- | --- |
| `zone:launch` | `src/world/zones/launch.ts` | `ops`, `berths`, `furniture`, `mode`, `next`, `onPlate`, `arm`, `board`, `watching`, `view`, `standing` | boot |
| `zone:playground`, `zone:contact` | `src/world/zones/playground.ts`, `src/world/zones/contact.ts` | `draws`; the playground also `toys` | boot |
| `moon:bughunt` | `src/world/zones/bughunt/index.ts` | `bugs`, `board`, `file(id)`, `reset()` | boot |
| `moon:lab` | `src/worlds/moon/pack/lab.ts` | The developer room's `active` state, `gravity`, `exploded`, `chimes` and `pads` | Moon pack |
| `moon:meteors`, `mercury:meteors` | `src/world/meteors/index.ts` | The meteor shower of that world (`MeteorDebug`): `phase`, `wait`, `clock`, `free`, `why`, `showers`, `landed`, `dug`, `fresh`, `storage`, `ahead`, `rocks`, `last`, `sites`, `stones`, `look`, `kick(distance, big)`, `test(x, z, radius?)`, `find(x, z, search?)`, `start(opts?)`, `strike(x, z, opts?)`, `quiet(on)`, `settle()`, `forget()` | boot; world |
| `mars:mesa` | `src/world/mars/mesa.ts` | `medals`, `lip`, `start`, `pads`, `phase`, `again`, `breaks`, `breakables`, `center` | world |
| `mars:dunes` | `src/world/mars/dunes.ts` | `samples`, `plate`, `medals`, `poles`, `mode`, `again`, `remaining()`, `start()` | world |
| `mars:colony` | `src/world/mars/colony.ts` | `center`, `radius`, `heading`, `survey`, `built`, `calls`, `triangles`, `settlers`, `stepped`, `dodging`, `where()`, `lamps` | world |
| `mercury:dawn` | `src/worlds/mercury/pack/dawn.ts` | `mode`, `dawn`, `exposure`, `lead`, `again`, `start()`, `setDawn(angle)` | world |
| `mercury:trail` | `src/worlds/mercury/pack/trail.ts` | `total`, `visited`, `lit`, `pads`, `head`, `end`, `lights`, `visit(index)`, `reset()` | site `mercury:trail` |
| `venus:crust` | `src/worlds/venus/pack/crossing.ts` | `phase`, `leg`, `dips`, `again`, `start()` | world |
| `earth:shoreline` | `src/worlds/earth/pack/shoreline.ts` | `washing`, `buoys` | world |
| `earth:wave` | `src/worlds/earth/pack/wave.ts` | The giant wave (`WaveDebug`): `phase`, `t`, `lands`, `crest`, `speed`, `height`, `broken`, `next`, `sand`, `held`, `still` (writable), `heightAt(x, z)`, `rover`, `result`, `waves`, `settles`, `lastSettle`, `swept`, `flattened`, `look`, `marks` (spots to put the rover on), `start(opts?)`, `horn()`, `callIn(seconds)`, `settle()`, `missing` | world |
| `earth:beach` | `src/worlds/earth/pack/port.ts` | `census()`, `sheltered`, `furniture`, `horn` | world |
| `earth:roundup` | `src/worlds/earth/pack/roundup.ts` | `mode`, `flock`, `pen`, `walls`, `start` (the start mark, not a call), `medals`, `again`, `begin()` | site `earth:roundup` |
| `earth:football` | `src/worlds/earth/pack/football.ts` | `mode`, `play`, `dir`, `score`, `goals`, `gates`, `ball`, `again`, `medals`, `marks`, `begin()`, `place(u, v)` | site `earth:football` |
| `wheel:ground` | `src/worlds/wheel/pack/ground.ts` | `cells`, `triangles`, `colliders`, `heightAt(x, z)`, `periodic()`, `seamClear()`, `outside()`, `kinds()`, `paint` | world |
| `wheel:hull`, `wheel:land` | `src/worlds/wheel/pack/hull.ts`, `src/worlds/wheel/pack/land.ts` | What was built and drawn: `bays`, `walls`, `panels`, `triangles`; `drawn`, `counts` | world |
| `wheel:spin` | `src/worlds/wheel/pack/spin.ts` | The weight the turning makes: `omega`, `g0`, `rim`, `weight`, `factor`, `heading`, `airborne`, `float`, `tumbled`, `last`, `best`, `push`, `drag`, `laden`, `worlds`, `grip`, `still` (writable), `air` (writable), `probe(speedNorth, height)`, `told`, `skyTurn`, `skyRate` | world |
| `wheel:roundhouse` | `src/worlds/wheel/pack/roundhouse.ts` | `weigh`, `board`, `blocked` | world |
| `wheel:lap` | `src/worlds/wheel/pack/lap.ts` | `gates`, `next`, `direction`, `phase`, `taken`, `marks`, `again`, `start()` | world |
| `ceres:checklist` | `src/worlds/ceres/pack/checklist.ts` | The watcher of the reader's checklist (`ChecklistWatchDebug`): `groups()`, `items()`, `seen`, `total`, `waiting`, `complete`, `reading`, `pointer`, `free`, `feeds`, `feeding`, `sounds`, `ends`, `rate` (writable: divides every reading time), `see(key)`, `reset()`, `missing()` | world, on the college link only |
| `ceres:checklist-board` | `src/worlds/ceres/pack/checklist.ts` | `at`, `spot`, `pad`, `interactable`, `stale`, `prints`, `card()` | world, on the college link only |
| `ceres:hop-rocks` | `src/worlds/ceres/pack/hop/rocks.ts` | The stair of rocks as drawn: `counts`, `crowns()`, `strays()`, `moonlets()`, `moving`, `mark`, `marker`, `puffs`, `casts`, `plan`, `seen(i)` | world |
| `ceres:hop` | `src/worlds/ceres/pack/hop.ts` | What the stair does: `start()`, `phase`, `free`, `on`, `lastOn`, `holder`, `hop`, `tether`, `leaving`, `highest`, `top`, `beacon`, `inAir`, `letGo`, `reach`, `weight`, `pull`, `thrust`, `field(...)`, `put(i)`, `launch(...)`, `strand(...)`, the counts of what happened (`landings`, `cues`, `misses`, `rescues`, `putBacks`, `drops`, `bumps`), `farthest`, `again`, `quiet` (writable), `solids`, `plan` | site `ceres:hop` |
| `ceres:workshop` | `src/worlds/ceres/pack/workshop.ts` | The workshop (`WorkshopDebug`): `place`, `inPlace`, `atLarge`, `spots`, `pads`, `gate`, `levers`, `flip(id, on?)`, `trip()`, `trips`, `lastTrip`, `warm`, `wire`, `solid`, `shapes`, `meter`, `bend`, `cells`, `rebuild()`, `post`, `seed`, `turn(steps?)`, `counts`, `shed`, `store`, `call` | site `ceres:workshop` |
| `jupiter:stomp` | `src/worlds/jupiter/pack/stomp.ts` | `mode`, `floor`, `reach`, `nodes()`, `again`, `start()` | site `jupiter:stomp` |
| `jupiter:radio` | `src/worlds/jupiter/pack/radio.ts` | `mode`, `tuned`, `total`, `score`, `phrase`, `progress`, `left`, `held`, `playlist`, `notes`, `target()`, `start()`, `reset()` | site `jupiter:radio` |
| `saturn:pull` | `src/worlds/saturn/pack/pull.ts` | `swallowed`, `weight` | world |
| `saturn:wormhole`, `blackhole:wormhole` | `src/world/wormhole.ts` | One end of the wormhole each (`WormholeDebug`): `end`, `mouth`, `out`, `far`, `throat`, `open`, `why`, `armed`, `pull(distance)`, `weight`, `tyres`, `grains`, `pass`, `passes`, `turned`, `play()`, `patience` (writable), `deny` (writable) | world |
| `saturn:raft` | `src/worlds/saturn/pack/raft.ts` | `blocked`, `signs`, `greeters`, `log` | world |
| `saturn:record` | `src/worlds/saturn/pack/record.ts` | `mode`, `played`, `total`, `playhead`, `again`, `notes`, `start()` | world |
| `saturn:notes` | `src/worlds/saturn/pack/notes.ts` | `total`, `collected`, `list`, `spots`, `board`, `riding`, `collect(index)`, `reset()` | site `saturn:notes` |
| `saturn:ice-works` | `src/worlds/saturn/pack/extras.ts` | `blocks`, `punted()` | site `saturn:ice-works` |
| `uranus:rink` | `src/worlds/uranus/pack/curl.ts` | `mode`, `thrown`, `scores`, `rests`, `total`, `hackSpeed`, `mu`, `scrub`, `again`, `start()` | world |
| `neptune:gale` | `src/worlds/neptune/pack/gale.ts` | `still` (writable: true stops the gusts) | world |
| `neptune:dash` | `src/worlds/neptune/pack/dash.ts` | `mode`, `medals`, `passed`, `again`, `top`, `folk`, `start()` | site `neptune:pier` |
| `pluto:geysers` | `src/worlds/pluto/pack/geysers.ts` | `vents()`, `mode()`, `clock()`, `forecast(index, seconds)`, `quiet(on)` | world |
| `pluto:hang` | `src/worlds/pluto/pack/hang.ts` | `start()`, `phase`, `aloft`, `plumes`, `again` | site `pluto:hang` |
| `blackhole:lens` | `src/worlds/blackhole/pack/lens.ts` | The bent light: `on`, `why`, `set(on)`, `law`, `bend(pass)`, `shadow()`, `probe(pass, clock)`, `trace(pass, clock)`, `parts`, `armedAt`, `rearm()` | world |
| `blackhole:hole` | `src/worlds/blackhole/pack/hole.ts` | `fall`, `rate`, `well`, `play()` | world |
| `blackhole:tide` | `src/worlds/blackhole/pack/tide.ts` | `pull(radius)`, `strength`, `dust`, `loose` | world |
| `blackhole:tesseract` | `src/worlds/blackhole/pack/tesseract.ts` | `look`, `built`, `inside`, `float`, `windows`, `gallery`, `stay`, `years`, `level`, `home`, `counts`, `enter()`, `leave()`, `spots`, and `message` (next row; null until the place is built) | world |
| `blackhole:tesseract` (`debug.message`) | `src/worlds/blackhole/pack/tesseract/message.ts` | The message puzzle on the loose shelf (`MessageDebug`): `word`, `from`, `why`, `unit`, `letters`, `threes`, `aim`, `reach`, `focused`, `prompt`, `line`, `say`, `solved`, `kept`, `stored`, `window`, `offer`, `jammed`, `nudges`, `bumps`, `uses`, `frame`, `counts`, `spots`, `nudge(i)`, `solve()`, `reset(opts?)`, `settle()`, `trip(where)` | once the tesseract is built (`debug.enter()`) |
| `blackhole:pier` | `src/worlds/blackhole/pack/port.ts` | `head` (the fingerpost at the pier's head: where it stands and the boards it carries) | world |
| `blackhole:dive` | `src/worlds/blackhole/pack/dive.ts` | `start()`, `phase`, `again`, `deepest`, `clocks` | world |
| `blackhole:dock` | `src/worlds/blackhole/pack/dock.ts` | The docking activity: `start(opts?)`, `phase`, `module`, `error`, `ok`, `cone`, `knocks`, `tide`, `reel`, `float`, `lean`, `counts`, `spots`, `match()`, `release()`, `recalls` | site `blackhole:dock` |
| `blackhole:orbit` | `src/worlds/blackhole/pack/orbit.ts` | The orbit activity (`OrbitDebug`): `start()`, `tune(values)`, `phase`, `again`, `run`, `law`, `need(radius)`, `limit(speed)`, `ring`, `spots`, `ends`, `rest`, `clock`, `words` | site `blackhole:orbit` |
| `blackhole:finale` | `src/worlds/blackhole/pack/finale.ts` | `play()`, `playing`, `clock`, `sign`, `mode` (`'played'` or `'directed'`), `ring`, `lines`, `leave()`, `notes`, `lights`, `rest`, `pad`, `placed` | site `blackhole:finale` |

Each activity in this table has the call that starts a run (`start()`; `begin()` on Earth's
two) and the state of the run (`mode` or `phase`), which is what a scripted run needs. An
activity whose best run is kept as a ghost can also be started where the rover stands with
`systems.ghosts.debug.start(id)`; the place's own pad does more (it puts the rover on its mark
and holds it through the countdown).

A pack's system exists only once its world is loaded, and a site's system only once the site
is built: `await __zemanister.load('pluto')` first, and for a site
`await __zemanister.ctx.worlds.site('pluto:hang').ensure()`. The site's id is not always the
install name: `neptune:dash` is built by the site `neptune:pier`. Some systems are installed
only if what they lean on was built: `pluto:hang` needs `pluto:geysers`, `neptune:dash` needs
`neptune:gale`, `earth:football` needs its pitch (`earth:football-pitch`), `ceres:hop` needs
`ceres:hop-rocks` and `wheel:lap` needs `wheel:land`. The two checklist systems are installed
only on the college link.

The diagram shows the way to a `debug` object from the console or a script.

```mermaid
flowchart TD
  want["A debug object is wanted"] --> whose{"Whose system is it"}
  whose -->|"the game's own"| read["Read debug of __zemanister.systems by its install name"]
  whose -->|"a world's"| loaded{"Is its world loaded"}
  loaded -->|"no"| load["await __zemanister.load(world)"]
  loaded -->|"yes"| where{"Is it built by a site that is not eager"}
  load --> where
  where -->|"no"| read
  where -->|"yes"| ensure["await __zemanister.ctx.worlds.site(id).ensure()"]
  ensure --> read
  read --> missing{"Is it undefined"}
  missing -->|"yes"| why["Look in __zemanister.failures and at what it leans on"]
  missing -->|"no"| use["Use it"]
```

Other handles of the same kind:

- **Places that keep it on their group.** The moon's lake, circuit, garden, gym and stadium
  and Mars's canyon put the object on `userData.debug` of their prop group, which is named
  after the place (`createPropSet(ctx, 'garden')`):
  `__zemanister.ctx.scene.getObjectByName('garden').userData.debug`.
- **Systems that are their own handle.** Ceres's exhibits are read directly:
  `__zemanister.systems['ceres:projects']` (`Yard` in `src/worlds/ceres/pack/yard.ts`) and
  `__zemanister.systems['ceres:achievements']` with its two neighbours (`Reading` in
  `src/worlds/ceres/pack/exhibits.ts`).
- **The review aids.** `systems.gallery` has `smash`, `dress` and `dressed`;
  `systems.rocketlab` is a `RocketLab` (`stages`, `ramp`, `door`, `legs`, `thrust`, `lean`,
  `weight`, `lift`, `liftoff`, `view`, `show`, `report` and more; its `debug` is the lab's
  lander's `ShipDebug`); `systems.lifelab` has `plants` and `beings`; `systems.soundlab` has a
  `debug` with `open`, `trims()` and `copy()`. The header of each file lists the calls.
- **The audio's meters.** `__zemanister.ctx.audio` is a `ZemanisterAudio` (`src/audio/audio.ts`):
  `debugLevels()`, `debugInfo()` and `debugTap(bus)`, beside the `debug` object of the table.
- **The stores that need no game.** `__zemanister.passport` and `__zemanister.checklist`
  (above) work whether their world is loaded or not.
- **The stream.** `__zemanister.ctx.stream.stats()`, and on the same object `limits` (the
  numbers `scripts/perf.mjs` judges by) and `lab` (the test layer of `?streamlab=1`).

### Console examples

```js
__zemanister.state().rover                       // where the rover is
await __zemanister.teleport('lake')              // go to a zone (loads its world if needed)
__zemanister.drive({ throttle: 1, boost: true }) // drive by itself; __zemanister.drive(null) to stop
__zemanister.cam(40, 20, 14)                     // pin the camera; __zemanister.cam() to release
await __zemanister.renderStats()                 // draw calls and triangles of the next frame
await __zemanister.load('mars'); __zemanister.systems['mars:mesa'].debug.phase
await __zemanister.teleport('landing')           // back to the moon, then:
__zemanister.unload('mars').left                 // what Mars's pack failed to clean up

const flight = __zemanister.systems.flight.debug
flight.board()                                   // put the rover aboard the ship that stands here
flight.fly('mars')                               // a ship's trip, played; flight.state.leg says where it is
flight.rate = 4                                  // run the trip's clock faster (never through a wait)
flight.solo.start('saturn')                      // or: the rover flies itself from where it stands
flight.end()                                     // end whatever trip is under way, here

__zemanister.passport.grant('all')               // every stamp: the liveries, the finale
__zemanister.systems.outfit.debug.state().worn   // what the rover wears
__zemanister.systems.camera.debug.seat.set('cockpit')   // the view from the rover's seat
__zemanister.systems.tour.debug.arm()            // arm a Grand Tour on the world the rover is on
__zemanister.systems['moon:meteors'].debug.why   // why no shower may begin right now
```

`flight.fly` and `flight.board` work by ship only once the lander is complete: open the page
with `rocket=<count>` (section 2) for that.

### Where to look

- `src/core/game.ts`: `exposeDebugApi`, `Census`, `step`.
- `src/core/worlds.ts`: `SiteReport`, `UnloadReport`, `describe`.
- `src/core/passport.ts`: `passportDebug`, `passportState`. `src/core/checklist.ts`:
  `checklistDebug`, `checklistState`.
- `src/core/edge.ts`: `EdgeState`.
- `src/types.ts`: `ControlState`, `PhotoShot`, `CameraApi.setDebugView`, `CameraApi.setFreeView`.
- `src/contract/ship.ts` and `src/contract/space.ts`: `ShipDebug`, `SpaceDebug`.
- The header of `src/world/flight/index.ts`, `src/core/ghosts.ts`, `src/core/outfit.ts`,
  `src/worlds/ceres/pack/hop.ts` and `src/worlds/blackhole/pack/finale.ts`: each lists its
  debug object member by member.
- `src/ui/debug.ts`: the `?debug` readout line.

---

## 4. The scripts in `scripts/`

Run `npm test` for fast feedback first. The Node suites use `node:test` and Vite's
`runnerImport` to load the game's TypeScript directly. They exercise activity results,
ghost recording and replay, Grand Tour routes and saves, focus and activation, vehicle
tuning, world boundaries, streamed cells and the boot validator. The exhibit tests build
the real Three.js meshes and query Rapier colliders on flat test ground. Use
`node --test tests/exhibits.test.mjs` to run that file alone. For placement on the actual
terrain, use `scripts/exhibits.mjs` with a test server.

### Browser suites

`scripts/browser-tests.mjs` builds the production site, serves it on a temporary loopback
port and closes the preview on exit. The smoke tests and Cucumber scenarios each get a
fresh browser context. Returning visits within a scenario share storage. Unexpected page
errors and game system failures fail the test. Use `--built` only with a current `dist/`.

```sh
npm run test:bdd -- --tags '@game and @saves'
npm run test:bdd -- --built --tags '@portfolio and @nojs'
npm run test:smoke -- --built
```

Add reader or player journeys to the corresponding `.feature` file. Define new steps in
the matching `.steps.mjs` module and import any new modules from `tests/bdd/steps.mjs`.
The `@mobile` tag selects a 390 × 844 touch viewport and `@nojs` disables page scripts.
The high quality photo scenario checks the exported PNG's native dimensions and samples
its colors to detect blank frames. It allows GPU differences.

### Standalone scripts

For individual checks such as `scripts/shot.mjs` (screenshots and scripted drives),
`scripts/perf.mjs` (the performance lap) and `scripts/seam.mjs` (world edges), start a
test server first. These scripts use headless Chrome and the game's debug API.

**Run one browser and one test server at a time.** Run one script,
wait for it to end, then run the next. The scripts measure frame time and JavaScript time,
and a second browser or a busy machine distorts both (the headers say "Run it alone"). Use a
test server of its own (`OUTPOST_PORT=5181 npm run dev:test`), never the server somebody is
working against. The scripts enforce that: every script but `scripts/shot.mjs` has no default
URL (without `--url` it exits with code 2) and refuses a URL on port 5173, the port
`npm run dev` takes when nothing else is said. `scripts/shot.mjs` alone still has a default
URL, and it points at that port: always pass `--url` to it.

The diagram shows who starts what in a scripted check.

```mermaid
flowchart LR
  dev["Developer or agent"] -->|"npm run dev:test"| server["Vite test server<br/>fixed port, no hot reload"]
  dev -->|"runs one script with its URL"| tool["One script of scripts/"]
  tool -->|"launches"| chrome["Headless Chrome<br/>via playwright-core"]
  chrome -->|"requests the page"| server
  chrome -->|"runs"| game["The game in the page"]
  tool -->|"reads and commands the debug API"| game
  tool -->|"prints lines, writes files, exit code"| dev
```

The next diagram shows one run of `scripts/shot.mjs` in time; the other scripts follow the
same opening and differ in what they do once the game is ready (most of them open several
pages, one after the other).

```mermaid
sequenceDiagram
  participant S as Script
  participant B as Headless Chrome
  participant P as Page
  participant G as Game
  S->>B: launch
  S->>P: open the URL
  P->>G: boot, Game.create, install the systems
  G-->>P: the ready flag of the debug API becomes true
  S->>P: wait for ready, then the settle time
  loop every action in order
    S->>P: keys, clicks, drags, eval, state, shot
    P-->>S: returned values and screenshots
  end
  S->>P: take the closing screenshot if one was asked for
  S->>P: read the final state
  P-->>S: the state, and the console errors, warnings and page errors collected so far
  S->>B: close
```

All of them launch Chrome with nearly the same arguments, among them `--use-angle=metal`,
`--enable-gpu` and `--mute-audio`. Metal is the graphics interface of macOS; how the scripts
behave on another operating system was not determined.

### `scripts/shot.mjs`: screenshots and scripted drives

For: loading the game, optionally driving it, taking screenshots and reporting console errors.
It is the general-purpose harness; `npm run shot -- <options>` runs it.

| Option | Default | Meaning |
| --- | --- | --- |
| `--url <url>` | `http://localhost:5173/?autostart=1&mute=1&q=high` | The page to open. Give it explicitly, with the test server's port and the parameters of section 2 |
| `--out <png>` | none | A screenshot taken after all actions |
| `--size <WxH>` | `1280x720`, or `390x844` with `--mobile` | The viewport |
| `--mobile` | off | Emulates a touch phone (touch input, device scale factor 2) |
| `--wait <ms>` | `1200` | Settle time after the game reports ready |
| `--timeout <ms>` | `60000` | How long to wait for the page and for ready |
| `--no-ready` | off | Do not wait for `window.__zemanister.ready` (to capture the loading screen) |
| `--actions <json>` | `[]` | An array of steps, run in order (next table) |

| Action | What it does |
| --- | --- |
| `{"wait": 500}` | Waits that many milliseconds |
| `{"keys": ["KeyW", "KeyA"], "ms": 1500}` | Holds keys for a duration |
| `{"press": "Enter"}` | Taps a key |
| `{"eval": "window.__zemanister.teleport('projects')"}` | Runs JavaScript in the page; a returned value is printed as `[eval]` |
| `{"state": true}` | Prints `window.__zemanister.state()` as `[state]` |
| `{"shot": "/tmp/zemanister/step.png"}` | Takes a screenshot now and prints `[shot]` |
| `{"click": "#selector"}` or `{"click": [x, y]}` | A click, or a tap with `--mobile` |
| `{"drag": [x1, y1, x2, y2], "ms": 400}` | A pointer drag: mouse, or touch with `--mobile` (where `"hold": true` leaves the finger down) |
| `{"wheel": 300}` | Mouse wheel, `deltaY` |

What it prints: one line per `[eval]`, `[state]` and `[shot]`; `[final state]` with
`state()` at the end; then either `--- no console errors or warnings ---` or a count followed
by the messages (console errors and warnings, uncaught page errors, failed requests; at most
60 are shown).

Exit code: 1 if the harness itself failed (`[harness error]`) or the page threw an uncaught
error; otherwise 0.

Limits:

- Console errors and warnings are printed but do NOT change the exit code. A run that exits 0
  can still have failed: read the messages and `failures` in the final state.
- An unknown action is only reported (`[warn] unknown action`).
- Its default URL points at port 5173. Always pass `--url`.

Example:

```sh
node scripts/shot.mjs \
  --url "http://localhost:5181/?autostart=1&mute=1&q=high&zone=lake" \
  --actions '[{"keys":["KeyW"],"ms":2000},{"state":true}]' \
  --out /tmp/zemanister/lake.png
```

### Checking the renderer with `scripts/render.mjs`

Run against the separate test server. The check changes quality tiers, inspects the sky
texture, reflection probe and shadow settings, then drives the rover, fires both sets of
jets and visits daylight on Earth and the asteroid belt on Ceres. It checks the cloud
volume, sea and wave textures, motion clocks and persistent asteroid instance buffer.
Shader errors and failed assertions fail the run.

```sh
node scripts/render.mjs --url http://localhost:5191/ --all --out /tmp/zemanister/frames
```

Use the port of your test server. Omit `--all` to skip visits to the remaining worlds.
With `--all` the check also verifies which worlds have clouds and atmospheric scattering.
Omit `--out` to skip screenshots and the forced wave. Use `?motion=reduced` on the URL
to check that the wind and surface ripples hold still. For the wave's shape, physics and
cost across tiers run `node scripts/wave.mjs --url http://localhost:5191/ --only 2,10`.

### Expeditions and Archive

Press **F** while driving or choose **Expeditions** under **Tools**. Use **G** to fire or release the grapple and **Q** to return, release or land. The HUD offers the same return control. A suit or drone stays within 55 m of the rover. Hover jets work on field terrain with a 12 m ceiling. Hold Hop to climb, Boost to descend or choose Land for automatic touchdown. The surface scanner gives the terrain, local mineral and nearest zone.

Recover three cores from **Broken Keel**, collect three samples in **Glow cavern** and visit the three berths at **Orbital yard**. Each installation costs one core and one sample. Solve **The observatory** to open **Beyond the fold**. In zero gravity, use throttle and steering to move forward, back and sideways, Hop to rise, Brake to descend and Boost for extra thrust. In **Station museum**, approach a display and choose Inspect. The field kit and expedition progress use the local storage keys `zemanister.fieldKit.v1` and `zemanister.expeditions.v1`.

Open **T → Archive** to scrub a rover run, save a highlight, record up to 12 seconds of live video, try a project diagram or browse the career timeline. Capture is silent and depends on browser recording support. The guide looks up existing portfolio and expedition entries locally. An already-installed browser model can select an entry while the guide is open. The game never asks to download a model.

Run these checks one at a time on the isolated test server.

```sh
node scripts/pilots.mjs --url http://localhost:5191/ --out /tmp/pilots
node scripts/expedition.mjs --url http://localhost:5191/ --out /tmp/expedition
node scripts/expedition.mjs --url 'http://localhost:5191/?gpu=1&q=low&motion=reduced' --out /tmp/expedition-low
node scripts/archive.mjs --url http://localhost:5191/ --out /tmp/archive
node scripts/cinema.mjs --url http://localhost:5191/ --out /tmp/cinema
node scripts/residency.mjs --url http://localhost:5191/
```

`?gpu=1` requests WebGPU for expedition interiors on a supported device. Check the reported backend for fallback to WebGL. Use `?occlusion=0` to compare the same driving view with terrain occlusion disabled.

### Measuring frame pacing and asset use

Open **Pause → Settings → Performance stats** or add `?stats=1` to the game URL. The panel reports the rolling average FPS, frame interval and 1% low. The low is 1000 divided by the mean duration in milliseconds of the slowest 1% of samples, rounded up to a whole sample count. The panel also shows CPU and GPU times, the drawing buffer size and peak calls and triangles since its last update.

In the console, `window.__zemanister.performance()` includes the 95th and 99th percentiles, missed frames, CPU phases, scale, tier and resource counts. The limiter is an estimate. CPU time includes driver submission. A dash or `null` means GPU timing is unavailable. Browser timings cannot identify thermal throttling. Compare sustained runs on the intended hardware and use a device profiler for temperatures and clocks.

```sh
node scripts/adaptive.mjs --url http://localhost:5191/ --shot /tmp/stats.png
node scripts/assets.mjs --url http://localhost:5191/ --worlds moon,earth,ceres --out /tmp/assets.json
node scripts/preview-trips.mjs --url http://localhost:5191/ --out /tmp/preview-trips
```

Run each command separately against the isolated test server. The first checks high-DPI caps, the pause switches and **Settings → Sharpness**, then simulates slow animation intervals to verify scaling. The second uses `window.__zemanister.assets()` to check the current view against draw and triangle budgets and the GPU texture limits. It lists the largest geometry and texture allocations. Scene estimates count shared buffers once, include mipmaps and previously visited worlds, and exclude driver overhead, multisampling and off-scene postprocessing targets. Large textures produce advisories.

The third checks all 13 destinations in **M → Worlds**, takes a trip to Mars, and reloads with normal locks on a phone-sized viewport. It verifies that previewing the map leaves progress unchanged and that the trip registers as a visit.

### `scripts/perf.mjs`: the performance lap

For: driving every world at boost through its open ground, sampling every frame, and FAILING
when a budget is broken. After the lap it puts the rover on every zone's spawn and looks four
ways, because a place is where the most is drawn. On a world of open ground the lap is long
chords that pass clear of every place; on a world of decks it goes round every ring, across
every disc and along every road; on the Wheel it is the loop road northward, through the
carry at the north end.

| Option | Default | Meaning |
| --- | --- | --- |
| `--url <url>` | none; the script exits with code 2 without it, and for port 5173 | The running game. Its query parameters are kept (`streamlab=1`, `bare=1`, `stream=0`, `seat=1` and so on); `autostart`, `mute` and `q` are set by the script. With `?rocket=3` the lander counts as built and the Mars ship stands on the pad of every world driven, which is what a visitor late in the game sees and a fresh page never shows: run the laps both ways |
| `--worlds <a,b>` | every world id | Worlds to drive. A world named here that cannot be loaded is a failure |
| `--quality <tier>` | `high` | `high`, `medium`, `low` or `all` |
| `--seconds <n>` | `40` | Length of the lap on each world |
| `--dpr <n>` | `1` | Device pixels per CSS pixel. Use `2` to exercise the high-DPI pixel budget |
| `--out <json>` | not written | Where to write the numbers and the whole frame log |
| `--lap <x,z;x,z;...>` | worked out from the world's data | Drive these scene points instead; only with one world |
| `--timeout <ms>` | `90000` | How long to wait for the page and for a world to load |

Each lap reports the average frame interval, p99, 1% low FPS and a rolling CPU/GPU profile before the spawn checks. The report includes `frame ms`, `js frame ms`,
`background ms`, `worst step ms`, `draw calls`, `triangles`, `cells`, `ground`, `lap` and
`views`; a row for each slow frame with the systems that took the time, and for each shader
program linked during the drive; then `ok` or one `FAIL` line per broken rule. A world that
could not be driven prints `not driven` with the reason. At the end: the console errors,
warnings and page errors of the page (at most 40 are shown), then the number of laps, how many
failed and how many worlds were not driven.

What fails a lap (the limits are constants at the top of the script, in
`src/contract/budget.ts` and in `src/contract/stream.ts`, not repeated here):

- draw calls or triangles of any frame of the lap, or of any view from a zone's spawn, over
  the tier's budget (`VIEW_BUDGET`; the Moon has its own, `WORLD_BUDGET`: both are the
  script's copies of `src/contract/budget.ts`);
- background building over its budget in a frame, at the 95th percentile, or in a single step
  (`STREAM.budget`, `STREAM.maxStep`, taken from `ctx.stream.limits` where the page gives it);
- the rover on ground whose solid cells are not built, or cells not built `AHEAD` metres in
  front of it;
- anything new in `__zemanister.failures` while the world was loaded and driven;
- a lap that was not really driven: slower than `CRAWL` on average, or with too few driven
  frames (`DRIVEN_SHARE`).

Slow frames (`HITCH`) and shader programs linked while driving are reported, not failed on.

Exit code: 0 all laps passed; 1 a lap failed or a world named with `--worlds` was not
driven; 2 the script itself failed (no URL, an unknown world id or quality, no page, no world
driven at all). As with `scripts/shot.mjs`, console messages of the page do not change the
exit code by themselves.

Limits, as the script states them:

- Headless Chrome has no real GPU, so GPU time is NOT measured. What is measured is draw
  calls, triangles, the time in the game's own JavaScript and the stream's background work.
  A frame that is cheap here can still be slow to draw on a real machine.
- Timings are noisy when the machine is busy: repeat a failing run before believing it.

### `scripts/seam.mjs`: the carry round a world's edge

For: a world that ends in its own curve (a field world whose rim is `'curve'`; see
`src/contract/edge.ts`). The rover drives out over the horizon, is carried round to the far
side and drives back in. The script drives that ONE FIXED STEP AT A TIME with
`__zemanister.step(1)` and fails when the carry can be told from the steps before it.

| Option | Default | Meaning |
| --- | --- | --- |
| `--url <url>` | none; exits with code 2 without it, and for port 5173 | The running game. Query parameters are kept; `autostart`, `mute`, `q` and `nofx=1` are set by the script (the picture is compared pixel by pixel) |
| `--worlds <a,b>` | `moon,ceres` | Worlds to drive. One that cannot be loaded, or that does not end in its own curve, is a failure. (The Wheel is a ring, not such a world: its seam is checked by `scripts/ring.mjs`) |
| `--bearings <a,b>` | `0,90,37` | Compass bearings to drive out on, in degrees. A bearing whose way out is blocked is turned until the way is clear; the table says which was driven |
| `--inside <m>` | `30` | How far inside the radius the rover starts, in metres (10 or more) |
| `--before <expr>` | nothing | A JavaScript expression evaluated in the page for every run, once the rover is on its start and before the first step (awaited if it gives a promise): a lever to throw, a mode to set. If it throws, that run is not driven, which is a failure |
| `--boost` | off | Hold boost as well as full throttle |
| `--quality <tier>` | `high` | `high`, `medium` or `low` |
| `--size <WxH>` | `1280x720` | The viewport |
| `--out <dir>` | not written | Where to write `seam.json` (every step of every run), the two shots of the worst pair, and the two shots of every run whose picture test failed |
| `--timeout <ms>` | `90000` | How long to wait for the page and for a world to load |

What it prints: one line per run as it is driven, then per run a table of checks, each marked
`ok`, `FAIL` or `--`. The checks are named in the script's header with what each failure
means: one carry; weight at the carry; grounded, out; grounded, in; carry position; speed,
heading, height above ground, tilt, camera from rover, camera rotation, camera fov, companion
from rover; events; on screen; shader programs; step time; picture; minimap.

Exit code: 0 passed; 1 a check failed or a run was not driven; 2 the script itself failed.

Limits: as for the perf lap, no real GPU and noisy timings. A stepped game is paused, so the
stream builds at the curtain's allowance, not the drive's.

### The twenty-five feature checks

Each checks a running game and FAILS when an expectation is not met.
They share one shape, which the header of each states in full:

- **What is built and why** is not in the script: the header names the source files that say
  it, and the `debug` object the script drives (section 3).
- **`--url <url>`** is required, has no default, and port 5173 is refused. Query parameters
  of the URL are kept; the script sets `autostart`, `mute`, `q` and whatever a group needs.
  Several also set `rocket` (a complete lander), `meteors=0` and `mark=0`, so that neither a
  shower nor a seed's offer gets into a measurement.
- **A selection option** runs part of it: `--only <a,b>` for most (groups by name, or checks
  by number), `--runs` for `scripts/lens.mjs`, `--parts` for `scripts/outfit.mjs`. The default
  is everything, in the order the header lists.
- **`--quality <tier>`** (`high`, `medium` or `low`, default `high`), **`--size <WxH>`**
  (default `1280x720`), **`--out <dir>`** (where a JSON with every check and what was read
  for it is written, and pictures for a person where the script takes any; without it nothing
  is written) and **`--timeout <ms>`** (default `90000`). Not every script has all four: the
  last column of the table names what differs.
- **Fresh storage.** Most of them open a page of its own, with storage of its own, for each
  group, part or run, so each starts with nothing kept; where a group shares storage across
  reloads on purpose, the header says so.
- **Stepping.** Where a number has to be exact the game is paused and stepped by hand
  (`__zemanister.step`), so a run of so many steps is the same run whatever the machine is
  doing.
- **Exit code**: 0 every check passed; 1 an expectation failed; 2 the script itself failed
  (no URL, no page, the system it drives is not installed).
- **Reported, not failed.** Some lines are printed and not judged (in several scripts they
  begin with `--`): a number that a person is to set from driven runs, or one a hook did not
  give. The headers list these under "WHAT IS REPORTED AND NOT FAILED ON", and under "WHAT IT
  CANNOT SEE" (or "CANNOT TELL") what only a person can judge: headless Chrome has no real
  GPU, and how a thing feels, sounds or reads is not measured.

| Script | What it checks | What it drives | Selection | Other options |
| --- | --- | --- | --- | --- |
| `scripts/lens.mjs` | The black hole's bent light, read pixel by pixel off the canvas from the places a visitor stands, against the lens's own arithmetic | `systems['blackhole:lens'].debug`, `look`, `step`, `renderStats` | `--runs high,medium,low,param` (one page each) | no `--quality` (a run is a tier); sets `nofx=1`, `motion=reduced`, `companion=0` |
| `scripts/wormhole.mjs` | The two mouths, the pull, the played passage both ways, every way out, what it costs | `systems['saturn:wormhole'].debug`, `systems['blackhole:wormhole'].debug` | `--only`: `cheap`, `found`, `pull`, `played`, `ways`, `gate`, `calm`, `mobile` | the standard four |
| `scripts/wave.mjs` | Earth's giant wave: that the water drawn, the water felt and what is said agree | `systems['earth:wave'].debug`, `systems['earth:beach'].debug` | `--only` by number, 1 to 11 | takes `wave` off the URL; sets `zone=shore`; its header says how long a whole run takes |
| `scripts/dock.mjs` | The docking activity (`blackhole.dock`), a fixed step at a time | `systems['blackhole:dock'].debug`, `step`, `teleport`, `drive`, `look`, `renderStats` | `--only` by number, 1 to 10 | no `--quality`; sets `zone`, `motion` and `skip` itself |
| `scripts/ghost.mjs` | The ghosts of best runs: record, keep, race, a spoilt store, a full store, the switch | `systems.ghosts.debug`, `step` | `--only` by number, 1 to 11 | `--bearing <deg>` (the way the rover leaves Mars in one check) |
| `scripts/outfit.mjs` | The liveries the passport's stamps earn: paints, the pennant, the lamps, the lights, the panel | `systems.outfit.debug`, `passport` | `--parts`: `main`, `bare`, `college`, `calm`, `touch`, `returning` | no `--size`; sets `companion=0` |
| `scripts/finale.mjs` | The finale as a visitor gets it: nothing is taken from the visitor while it plays, the ways out, where it must not start | `systems['blackhole:finale'].debug`, `passport` | `--only`: `played`, `left`, `held`, `reduced`, `directed` (five browsers, one after the other) | sets `zone=horizon`, and `motion=reduced` or `finale=directed` where a run needs it |
| `scripts/ships.mjs` | The two ships parked, boarded and flown; the played trip leg by leg; the helm; the lifts; every way out; what it costs; the words that may not appear | `systems.flight.debug` | `--only`: `parked`, `played`, `dock`, `cruise`, `lifts`, `helm`, `routes`, `ways`, `callers`, `budget`, `calm`, `view`, `whole`, `yard`, `handover`, `steel`, `names` | `--baseline <n>` (draw calls measured before the ships), `--dist <dir>` (a built site, searched by `names`) |
| `scripts/solo.mjs` | The rover flying itself: the launch plate, lift-off, the funnel, open space, the hold above a world that is not ready, the way down, every way out | `systems.flight.debug` and its `solo` | `--only`: `plate`, `off`, `climb`, `space`, `wait`, `down`, `alone`, `ways`, `reaim`, `far`, `calm` | the standard four; run once per tier |
| `scripts/ring.mjs` | The Wheel: the roll of the picture, the seam where the strip's ends meet (stepped), the spin, the lens, leaving and coming back, that nothing of it is left on another world | `systems.ring.debug`, `systems['wheel:ground']`, `['wheel:spin']`, `['wheel:lap']`, `['wheel:land']`, the flight's `debug` | `--only`: `data`, `arrive`, `look`, `vanish`, `seam`, `circle`, `spin`, `lens`, `travel`, `runs`, `calm`, `clean`, `moon`, `flat`, `eye` | the seam is always stepped on the tier given and on `low` |
| `scripts/cockpit.mjs` | The view from the rover's seat: the choice, the pose, looking round, the head's place, water, every mode that has the camera instead, the ships | `systems.camera.debug.seat` | `--only`: `choice`, `pose`, `look`, `head`, `water`, `inout`, `modes`, `ships`, `runs`, `rests`, `calm`, `row`, `sound` | sets `companion`; one group opens its page without `mute` |
| `scripts/music.mjs` | The generated score: the data and the composer, what a meter can take of it, and the running graph | `systems.audio.debug` and its `score` | `--only`, in three parts: pure (`data`, `plan`), offline (`levels`, `differ`), running (`start` to `worst`, and `more`) | `--long <seconds>`; the running part does not add `mute=1` (Chrome is still launched muted) |
| `scripts/tour.mjs` | The Grand Tour: arming, stops, legs, splits, the ghost, the finale's wait, the records, the route, the picker | `systems.tour.debug`, the flight's `debug` and `solo` | `--only`: `idle`, `stops`, `legs`, `all`, `splits`, `ghost`, `finale`, `records`, `ask`, `limits`, `reload`, `calm`, `tiers`, `rings`, `layouts`, `sight`, `route`, `picker`, `phone`, `line`, `slow`, `again`, `finish` | the standard four |
| `scripts/orbit.mjs` | The orbit activity (`blackhole.orbit`), driven by a stick and by a keyboard | `systems['blackhole:orbit'].debug`, the ghosts' and the flight's `debug` | `--only` by number (`1` to `17`, with `5a`, `5b`, `5c`) | `--grip`, `--bite`, `--jet` (tried through `debug.tune` without a rebuild), `--k1`, `--k2` (the stick's gains) |
| `scripts/message.mjs` | The message puzzle on the tesseract's loose shelf, and the window every world has | `systems['blackhole:tesseract'].debug` and its `message` | `--only`: `word`, `found`, `bump`, `use`, `letters`, `played`, `kept`, `ways`, `calm`, `touch`, `inert`, `said`, `windows` | the standard four |
| `scripts/meteors.mjs` | The meteor showers of the Moon and Mercury: the ground that is dug, what a landing does, where rocks come down, when a shower may begin, what is kept | `systems['<world>:meteors'].debug` | `--only`: `tiles`, `boot`, `dig`, `seam`, `throw`, `calm`, `aim`, `direct`, `refuse`, `yield`, `cost`, `busiest`, `kept`, `forget`, `stale`, `mercury`, `dawn`, `drive`, `plants`, `unload`, `sound`, `roads`, `stones`, `ramp` | `--base <file>` (tile digests to compare with), `--showers <n>` |
| `scripts/hop.mjs` | The stair of rocks off Ceres (`ceres.hop`): the law, the hops, the timed climb, the ways out, what it costs | `systems['ceres:hop'].debug`, `systems['ceres:hop-rocks'].debug` | `--only`: `there`, `ground`, `law`, `hops`, `escalator`, `holder`, `miss`, `low`, `felt`, `climb`, `ways`, `played`, `lookout`, `down`, `calm`, `seen`, `budget`, `hands`, `leaves`, `hover`, `lens` | the standard four; run once per tier |
| `scripts/checklist.mjs` | The reader's checklist on the college link, and that an ordinary visitor sees nothing of it | `systems['ceres:checklist'].debug`, `systems['ceres:checklist-board'].debug` | `--only`: `plain`, `first`, `read`, `pointer`, `whole`, `away`, `calm`, `page`, `budget`, `layouts`, `words` | sets `for=college`, `checklist=drafts`, `motion=reduced`, `view=page` where a group needs them |
| `scripts/mark.mjs` | The planting: the offer, what is kept and how it grows, when a planted thing gives way, digging up, what it costs | `systems.mark.debug` | `--only`: `offer`, `law`, `firm`, `tender`, `many`, `no`, `dig`, `worlds`, `budget`, `wild`, `carry`, `back`, `store`, `moved`, `calm`, `ui`, `off`, `view`, `ship`, `places`, `spurt`, `others` | sets `companion`; the Moon's bound on draw calls is the tier's |
| `scripts/exhibits.mjs` | Chapter exhibits, physical contact, HUD and spoken text, sound, page focus and removal | `systems['<world>:exhibit'].debug`, `drive`, `step`, `unload` | `--only mars,earth` selects worlds | `--reduced` requests reduced motion and `--out` saves each HUD view |
| `scripts/demos.mjs` | All project pads, the dwll.ai demo, project links, menu access and written portfolio shortcuts | `teleport`, project pads, tool controls | All bays | `--mobile`, `--reduced`, `--out` for screenshots |
| `scripts/travel.mjs` | Mercury's photo missions, framing, failed saves and retries, postcards and travel journal | `systems.album.debug`, photo mode | All | `--out` for pictures and downloads |
| `scripts/garage.mjs` | Rover customisation, suspension across worlds and saved setup | `systems.garage.debug`, fitted meshes and springs | Garage | `--quality`, `--reduced`, `--out` |
| `scripts/tools.mjs` | Sound studio, portfolio tour, weather, signal hunt, developer room and damaged save recovery | The `studio`, `route`, `weather`, `hunt` and `moon:lab` systems | `--only route,studio,weather,hunt,saves` | `--recruiter`, `--full`, `--quality`, `--reduced`, `--out` |
| `scripts/workshop.mjs` | The workshop on Ceres: the yard and its pads, the warm-up, the six levers, the breaker, the seed dial, what it costs | `systems['ceres:workshop'].debug` | `--only`: `built`, `budget`, `warm`, `wire`, `leave`, `shapes`, `meters`, `bend`, `cells`, `glow`, `low`, `seed`, `away`, `tier`, `calm`, `mobile`, `unload`, `ships`, `college`, `moon`, `hop`, `serial` | `--quality` also takes `all`; `--base <file>` (earlier measurements, printed beside, not judged) |

The diagram groups the scripts by subject and shows which feature checks hand a lap or a
seam to the two general tools: they name the command (most print it) and do not run it,
because only one browser runs at a time.

```mermaid
flowchart LR
  subgraph tools["General tools"]
    shot["scripts/shot.mjs"]
    perf["scripts/perf.mjs"]
    seam["scripts/seam.mjs"]
  end
  subgraph travel["Travel"]
    ships["scripts/ships.mjs"]
    solo["scripts/solo.mjs"]
    wormhole["scripts/wormhole.mjs"]
    ring["scripts/ring.mjs"]
    tour["scripts/tour.mjs"]
  end
  subgraph hole["The black hole"]
    lens["scripts/lens.mjs"]
    dock["scripts/dock.mjs"]
    orbit["scripts/orbit.mjs"]
    finale["scripts/finale.mjs"]
    message["scripts/message.mjs"]
  end
  subgraph rover["The rover, its view and its sound"]
    cockpit["scripts/cockpit.mjs"]
    outfit["scripts/outfit.mjs"]
    ghost["scripts/ghost.mjs"]
    music["scripts/music.mjs"]
    garage["scripts/garage.mjs"]
    photos["scripts/travel.mjs"]
    demos["scripts/demos.mjs"]
    rovertools["scripts/tools.mjs"]
  end
  subgraph ground["On the ground of a world"]
    wave["scripts/wave.mjs"]
    hop["scripts/hop.mjs"]
    checklist["scripts/checklist.mjs"]
    workshop["scripts/workshop.mjs"]
    exhibits["scripts/exhibits.mjs"]
    mark["scripts/mark.mjs"]
    meteors["scripts/meteors.mjs"]
  end
  ring -->|"its budgets"| perf
  wormhole -->|"the laps with and without wormhole=0"| perf
  tour -->|"the laps"| perf
  orbit -->|"its budget"| perf
  message -->|"the lap, afterwards"| perf
  cockpit -->|"the laps with seat=1"| perf
  hop -->|"the lap on Ceres"| perf
  checklist -->|"the laps"| perf
  workshop -->|"the laps"| perf
  mark -->|"the laps with nothing planted"| perf
  meteors -->|"the laps with and without meteors=0"| perf
  tour -->|"the seam on the Moon"| seam
  cockpit -->|"the seam with seat=1"| seam
  hop -->|"the seam on Ceres"| seam
  workshop -->|"the seam on Ceres"| seam
  mark -->|"the seam on Ceres"| seam
  meteors -->|"the seam on the Moon and Mercury"| seam
```

Things the headers themselves warn of, which a first run should expect:

- `scripts/ships.mjs` says of itself that it was written with the ships and had not been run:
  expect to mend the script as well as the game.
- `scripts/mark.mjs` says its `budget` and `view` groups were written again after its one run
  and have not been run as they stand.
- `scripts/music.mjs` first times the page's audio clock, because whether headless Chrome
  renders an audio context under `--mute-audio` is not a given; where the clock does not go,
  its running part fails with "no context" instead of passing empty.
- Several scripts do not run the performance lap or the seam themselves: they print the
  `scripts/perf.mjs` or `scripts/seam.mjs` command that belongs to their feature, to be run
  apart (one browser at a time).
- `scripts/ships.mjs --only names` searches the page through a whole trip, the source,
  `docs/` and (with `--dist`) the built files for the words that may not appear (section 7,
  "Naming"). A real maker's, vehicle's or network's name anywhere in this folder fails it.

### Writing a scripted check: what to remember

- **Start parameters.** Use `autostart=1` (no click on Start, no opening sweep) and `mute=1`.
  Pin the tier with `q=`: without it the game may lower the tier by itself when frames are
  slow (`Game.measure`), and a tier once given up does not come back by itself
  (`src/core/quality.ts`). `scripts/shot.mjs` sets none of them (give them in its URL); the
  other scripts set them themselves, and `scripts/music.mjs` and one group of
  `scripts/cockpit.mjs` leave `mute` out where they listen to the audio graph.
- **Keep the world still.** Things now happen by themselves: a meteor shower on the Moon and
  on Mercury, a seed offered on open ground, a wave on Earth's beach, the companion walking
  into a picture. A check that measures something else switches them off for its pages
  (`meteors=0`, `mark=0`, `wave=0`, `companion=0`: section 2).
- **A placement is not an arrival.** Several systems hold back for a while after the rover
  was put somewhere, so that nothing starts on top of a teleport: the finale (`ARRIVAL` in
  `src/worlds/blackhole/pack/finale.ts`), the wave (`WHEN.placed` in
  `src/worlds/earth/pack/wave.ts`), the meteor showers (`debug.why` is then `'placed'`), and
  the Grand Tour's ring, which is asleep after every placement until the rover has driven off
  it (`TOUR.dial.wake`). A check either waits that out or uses the system's own debug call
  where it has one that does not wait: the finale's `play()`, the wave's `start()`, the
  meteors' `strike(x, z, { force: true })`.
- **Nothing is remembered between runs.** Each run opens a new browser context and hands it
  no stored state, so what an earlier run saved in the browser (records, stamps, the lander's
  sections, the worlds landed on, ghosts, what was planted) is not there. A check that needs
  the ships starts with `rocket=<count>`; one that needs stamps calls
  `__zemanister.passport.grant(...)`. In a browser used by hand the same data DOES persist:
  `__zemanister.passport.reset()` and `__zemanister.ctx.activities.clearRecords()` clear two
  of the stores (the second also drops every kept ghost and the kept craters), and the debug
  objects of section 3 clear their own (`clear()`, `forget()`, `reset()`).
- **A world, then a place, then its system.** `await __zemanister.teleport(...)` or
  `await __zemanister.load(id)` gives a loaded world. A place that is not eager is built after
  that, in the background: `await __zemanister.ctx.worlds.site(id).ensure()` before reading its
  system from `__zemanister.systems`.
- **Driving.** `__zemanister.drive({ throttle: 1 })`, a `wait` action, then
  `__zemanister.drive(null)`. Key actions work too, but an override also works while a dialog
  holds the input. At the black hole a rover that is let go rolls on towards the hole: a
  drive that is to stay ends on the brakes (`scripts/finale.mjs` says why).
- **Exact runs.** Pause (`ctx.events.emit('pause', { paused: true })`), pin the controls with
  `drive`, and step with `await __zemanister.step(n)`: the run is then the same on every
  machine. A step's promise settles inside the frame that drew it, so a pixel read off the
  canvas straight after it is that very frame (`scripts/lens.mjs` reads its pixels this way).
- **Views.** `cam` and `look` bypass every bit of the camera's smoothing. A free view
  (`look`) is not the rover's own picture, so on a world that ends in its own curve it shows
  the world's curve without the rover's dome (`src/core/edge.ts`).
- **Reading results.** Prefer `state()` and a system's `debug` object over a screenshot
  where a number will do; keep screenshots for what only a picture shows.

### Numbers the scripts keep by hand

The scripts cannot import TypeScript, so each carries a copy of a few values. Change them
together:

| Copy | In | The original |
| --- | --- | --- |
| `WORLD_IDS` | `scripts/perf.mjs`, `scripts/seam.mjs` | `WORLD_IDS` in `src/contract/ids.ts` |
| The number of worlds: `COUNT`, `WORLD_COUNT` | `scripts/finale.mjs`, `scripts/outfit.mjs` | `WORLD_IDS.length` |
| Every world's port zone: `PORTS` | `scripts/music.mjs` | each world's `port` (`src/worlds/<id>/def.ts`) |
| Where every world stands: `CENTERS` | `scripts/ships.mjs` (inside `installKit`) | `CENTERS` in `src/worlds/layout.ts` |
| `VIEW_BUDGET`, `WORLD_BUDGET` | `scripts/perf.mjs`; the same numbers again as `BUDGET` or `VIEW_BUDGET` (and the Moon's as `MOON_BUDGET`, `BUDGET_MOON` or `MOON_CALLS`) in the feature checks that hold a view to them | `VIEW_BUDGET`, `WORLD_BUDGET` in `src/contract/budget.ts` |
| `STREAM` | `scripts/perf.mjs` (used where the page does not give `ctx.stream.limits`) | `STREAM` in `src/contract/stream.ts` |
| `EDGE` | `scripts/seam.mjs` | `EDGE` in `src/contract/edge.ts` |
| `RING` | `scripts/perf.mjs`, `scripts/ring.mjs` | `RING` in `src/contract/ring.ts` |
| A feature's own numbers and words | the constants under each feature check's header, each with a comment naming its source file | that file |

### Where to look

- The header of every script under `scripts/`: it is the reference for the script's options,
  its groups and what each failure means.
- `vite.config.ts`: test mode.
- `src/core/game.ts`: `step` and `edge`, the hooks the stepped checks lean on.
- `src/contract/budget.ts`: the budgets the laps and the views are held to.
- `src/world/dress/gallery.ts`: an example of a perf lap through `?bare=1&gallery=1&dress=1`.

---

## 5. The checks the game runs on itself

### The world data check: `src/worlds/check.ts`

`checkWorlds()` tests every world's DATA against the rules the rest of the code leans on. It
is pure: it returns one line per problem, and an empty list when the data is sound. Besides
each world's own data it holds what several features lean on together: the sky's fixtures,
the score, the Grand Tour's ring on every landing lane, the launch plate, the wormhole's two
ends, the liveries, the meteor showers and the ring.

**When it runs.** At the end of `Game.create` (`src/core/game.ts`), if `import.meta.env.DEV`
is true or `?debug` is in the address. So it runs on every load under `npm run dev` and
`npm run dev:test`, and in a built site only with `?debug=1`. Each problem is written with
`console.warn` as `[zemanister] world data: <problem>`; a problem of one world begins with that
world's id, one that concerns two worlds or the registry names them in its text, and one of a
shared feature begins with `wormhole at <world>:`, `outfit:`, `meteors:`,
`meteors on <world>:` or `ring:`. It does not stop the game, and `npm run build` does not run
it. `scripts/shot.mjs`, `scripts/perf.mjs` and `scripts/seam.mjs` print the page's console
warnings, so a data problem shows up in those runs against a dev server; `scripts/ring.mjs`
(group `data`) fails on any such line, and `scripts/music.mjs` (group `data`) on one that
speaks of a score. (The header of the file also mentions a layout script; there is none
under `scripts/`.)

**What it verifies.**

| Group | Rules |
| --- | --- |
| The registry | Each definition carries its own id; `WORLD_LIST` holds every world |
| Layout | A world's centre is the one in `CENTERS` and stands on the `LATTICE`; its ground is no wider than `MAX_GROUND` and stays inside `MAX_COORDINATE`; no two worlds' grounds are nearer than `MIN_GAP` |
| Core numbers | The recall radius lies beyond the radius; `gravity` and `fallY` are inside the ranges the rover is proven for; the world's globe as staged in open space (`FIELD`) lies under the band a rover flies in (`SPACE.floor`) |
| Field worlds | The grid's cell is the one fixed size (`CELL`) and its cell count a multiple of the number the check asks for; `EDGE.lattice` is two such cells; `rimEnd` lies on the grid; a `'wall'` rim has room (`WALL_MARGIN`); a `'curve'` rim has enough solid ground and enough drawn ground past the radius (`EDGE.reach`, `EDGE.slack`, `EDGE_SPARE`, `EDGE_DRAWN`); a `'shore'` rim keeps its coast inside the radius, its grid large enough for the recall radius, its sea below the zone discs and every zone on dry land; every basin lies inside a zone's disc; each kind of landform keeps to its slope limit; a landform's tint exists; a channel that glows has `paint.glow` set; a ground that meteors dig (`craters.fresh`) keeps a sane number of fresh craters between visits and has room to dig them (`FRESH.edge`) |
| Worlds of decks | The rover is recalled to where it last stood safely (`recall: 'last-safe'`); every deck lies inside the radius and near y = 0, and a ring has a width; every zone's spawn stands on a deck; every road that is not closed starts and ends on another deck |
| Zones | Every world except the two founding ones (`FOUNDING`: the moon and Mars) has exactly one zone, of kind `'port'`, with a radius inside a fixed range; a zone names its own world, lies inside the radius, has its spawn on its disc and is nearest to its own world's centre; `home` and `port` are zones of the world, and the port is of kind `'port'` |
| The pad | It lies inside the port's disc with `ROCKET_PAD_RADIUS` to spare; on a world of decks the decks carry the whole `ROCKET_APRON`; the port's spawn stands south of the pad, clear of it (outside the founding worlds: due south, facing north) |
| The launch plate | The plate a rover flies itself from lies on the lane between the pad and the spawn (`SPACE.plate`): a rover put on the spawn does not stand on it, and the plate is inside the funnel a flying rover is kept in (`SPACE.funnel`) |
| The Grand Tour's ring | The ring of lights up the lane from the port's spawn (`TOUR.dial`, with a world's own lead in `TOUR.dial.aheadAt`) lies on the port's disc, clear of the launch plate, and where a rover that flies itself can come down on it |
| Roads and activities | Road ids are unique, roads have enough points and stay inside the radius; every activity belongs to a zone of its own world; an activity's ghost has a course stamp that is a whole number of at least 1 |
| The settlement | Inside the radius, clear of every zone's disc, wholly on a deck where the world is one of decks |
| Sound | The pad chord's degrees are whole numbers with no two low neighbours. The score under the bed (`checkScore` in `src/contract/score.ts`): its tempo, its bar and its stations are in range; the pipes of its hold are whole degrees that stand over each other and, where they are low, are notes of the bed's own chord or its sub; a low note of its pulse is not a scale step from a low note of the bed and has something a small speaker plays (`HEARD`); its arp and its lead are in range; it follows something; what it yields to is an activity of its own world and where it is quiet is a zone of it |
| Sky | The sky's horizon colour is the ground's. The fixtures of a world's sky (`sky.bodies`, in `checkSky`): each is of a sane size (`SKY_SMALLEST` to `HOME_PLANET.angularRadius`), wholly above the horizon, clear of the sun's disc and its glare and of every other body (`SKY_GAP`), is not the world itself and not a second hole; a WORLD hung there stands on the side of the sky where the sun lights the face it shows (`LIT_FROM`) |
| Ids across worlds | No two worlds share the id of a zone, an activity, a road, a landform or basin, a deck, or a seed; every id in `ZONE_IDS` is on some world, and no world declares a zone that is not in it |
| The wormhole | For each end in `WORMHOLE.ends` (`src/contract/wormhole.ts`): its world is one of decks and has the deck named as its lip; the point a rover is taken at, the point it comes out at and the amber line are on a deck, in the right order; a rover does not come out on the ship's apron; the far side leads back; the throat hangs in its own world's cell, clear of the decks |
| The liveries | `STOCK` is the palette's hull, shade and accent and is the home world's paint; the lights and the pennant count the worlds (`OUTFIT.lights.count`, `OUTFIT.pennant.spans`, `OUTFIT.lightsAt` are literals in a leaf module); every other world's paint stands off that world's three ground tones (by luminance contrast or by distance as a colour) and uses none of them for its hull or its accent |
| The meteor showers | `FRESH.reach` is the seeded craters' own `CRATER_REACH`; each table (`src/worlds/moon/showers.ts`, `src/worlds/mercury/showers.ts`) falls on a field ground that is dug and ends in a curve or a wall, never in the first minute of an arrival, with counts in range and with craters the ground's own allow and the store keeps |
| The ring | The Wheel provides its own ground; `RING.lattice` is `EDGE.lattice`; the length is a whole number of steps and two pi times the radius; the world's `gravity` is the spin's; its sky turns against its spin; its fog starts beyond a length; the strip with its margins lies inside the recall radius and inside its own lattice cell, and a rover carried into the hold past an end is still inside the radius; every zone's disc lies between the walls and `RING.clear` short of the ends, the pad's apron between the walls, and no road leaves the strip; the band a flying rover is kept in begins below the walls' tops (`RING.draught`, `RING.wall`); the margins cover what the lens trails over (`RING.stand`, `RING.margin`) |

### Checks at run time

These are not a separate test: they are guards in the code that log and record instead of
letting one broken part blank the page.

| Guard | Where | What happens |
| --- | --- | --- |
| A factory throws while a system is installed | `Game.install` in `src/core/game.ts`, `install` in `src/core/worlds.ts` | Logged, recorded in the failures list, and the game goes on without that system |
| A system throws in `update` or `fixedUpdate` | `Game.fault` | The first throw is logged and recorded. A world's or a place's system that throws three times is left out from then on; the game's own systems are kept |
| An event handler throws | `EventBus.emit` in `src/core/events.ts` | Logged; the other handlers still run |
| A place is declared wrongly | `declare` in `src/core/worlds.ts` | `host.site` throws for a centre that is not on the pack's world, an id declared twice, a zone of another world, or a place with no zone and no centre and radius. Declaring a place after `WorldPack.build` has returned, or from inside another place, throws too |
| A build never reaches a slice point | `watched` in `src/core/worlds.ts` (`STUCK_FRAMES`) | The place or the pack is given up and recorded, so that what waits behind it is built |
| A stream layer throws, or never finishes a cell | `src/core/stream.ts` | The cell stays empty; a layer that never finishes is switched off for the session; both are recorded once per layer |
| A world that is not loaded is entered | `ctx.worlds.enter`, `rover.teleport` | Refused with a console error; nothing moves |
| An interactable id is registered twice | `Interactions.add` in `src/core/interactions.ts` | A warning, and the first is replaced |
| A world's load fails | `ctx.worlds.load` | It never rejects: it resolves `false`, the state becomes `'failed'`, and the next call tries again |
| A part of the flight throws in a step or a frame | `src/world/flight/index.ts` | Logged once and left out of that step; a trip that throws is ended on the pad |
| A meteor shower throws in a step or a frame | `fault` in `src/world/meteors/index.ts` | The shower is put away; the first time it is logged and recorded in the failures list |
| The stair of rocks off Ceres does not stand as it was reckoned | `verifyPlan` in `src/worlds/ceres/pack/hop/plan.ts`, `record` in `src/worlds/ceres/pack/hop/rocks.ts` | Each thing the build finds untrue of the plan is logged and recorded in the failures list, once; the build goes on (`debug.plan.failures` of `ceres:hop-rocks` lists them) |
| The loose shelf in the tesseract throws | `jam` in `src/worlds/blackhole/pack/tesseract/message.ts` | Logged once; the shelf does nothing until the next arrival |
| A kept run cannot be used as a ghost | `src/core/ghosts.ts`, `src/core/ghosts/codec.ts` | Dropped, key and all, never with a throw: a damaged entry, another course stamp or epoch, a start that was moved |
| The lens's shader program fails | `src/worlds/blackhole/pack/lens.ts` | The lens stays off (`debug.why` is `'shader'`) and the modelled rim, arch and ring are drawn instead |
| three's shader chunks are not shaped as the unroll expects | `src/render/bend.ts` | The unroll is left out whole and said once (`unrollReady()` is false): shadows then end at the ring's Meridian |
| The browser's storage is full or forbidden | the stores, for example `src/core/ghosts/store.ts` and `src/core/tour/store.ts` | Nothing throws: what would be kept lasts for the visit, and the `debug` object of the ghosts, the planting, the tour and the meteors says `storage` is `'full'` or `'blocked'` |

### The failures list

`Game.failures` is one array of strings. It is `window.__zemanister.failures`, it is in
`state().failures`, and `scripts/perf.mjs` fails a lap when the list grows while a world is
driven; several feature checks judge it for every page they open. An empty list is the
healthy state. The diagram shows what writes to it and under which name.

```mermaid
flowchart TD
  f1["A factory throws at install"] -->|"the install name"| failed["Game.failures"]
  f2["A system throws in update or fixedUpdate"] -->|"name:update or name:fixedUpdate"| failed
  f3["A place fails to build or is given up"] -->|"site:ID"| failed
  f4["The build of a pack throws or is given up"] -->|"WORLD:pack"| failed
  f5["A stream layer throws or never finishes a cell"] -->|"stream:LAYER"| failed
  f6["A meteor shower throws while it runs"] -->|"WORLD:meteors: MESSAGE"| failed
  f7["The stair of rocks off Ceres is not as it was reckoned"] -->|"ceres:hop: LINE"| failed
  failed --> api["The debug API<br/>failures and state().failures"]
  api --> shot["scripts/shot.mjs prints it in the final state"]
  api --> perf["scripts/perf.mjs fails the lap"]
  api --> checks["Several feature checks judge it for every page"]
```

In the labels, `name` stands for an install name, `ID` for a site's id, `WORLD` for a world id,
`LAYER` for a stream layer's id, `MESSAGE` for the error's own message and `LINE` for one line
of what the stair's build found (`verifyPlan` in `src/worlds/ceres/pack/hop/plan.ts`). For
example a place that could not be built appears as `site:lake`, and a system that threw while
running as `zone:lake:update`. The last two writers are not the game's: the meteor showers
(`src/world/meteors/index.ts`) and the stair's rocks (`src/worlds/ceres/pack/hop/rocks.ts`)
push their line onto `window.__zemanister.failures` themselves, once.

### Performance budgets and where they live

| Budget | Constants | File |
| --- | --- | --- |
| Background building per frame, behind a curtain, and per single step | `STREAM.budget`, `STREAM.curtainBudget`, `STREAM.maxStep` (also `CONFIG.stream` and `ctx.stream.limits`) | `src/contract/stream.ts` |
| Draw calls and triangles of a whole frame (every pass) from any ground view, per quality tier | `VIEW_BUDGET`, `WORLD_BUDGET` for the Moon, and `viewBudget(world, tier)`, which picks between them | `src/contract/budget.ts`; a copy kept by hand in `scripts/perf.mjs` |
| How far ahead cells must be built, what counts as a slow frame, what counts as a driven lap | `AHEAD`, `HITCH`, `CRAWL`, `DRIVEN_SHARE` | `scripts/perf.mjs` |
| What one feature may add to a view | the constants under the header of its script, for example `CHEAP` in `scripts/orbit.mjs` and `scripts/wormhole.mjs`, `ADDED` in `scripts/checklist.mjs`, `OUTFIT_TRIANGLES` in `scripts/outfit.mjs` | that script |
| When the game lowers quality by itself | `SLOW_FPS`, `SLOW_FPS_HIGH_TIER`, `SLOW_SECONDS_BEFORE_STEP_DOWN` | `src/core/game.ts` |
| What a tier is, and how the stream's reach is given up and comes back | `TIERS`, `REACH_STEPS`, `CALM_SECONDS`, `EASY_FPS`, `EASY_FPS_TOP` | `src/core/quality.ts` |
| How long a build may go without a slice point | `STUCK_FRAMES` | `src/core/worlds.ts` |
| What the carry round a world may change | `POSITION_SLACK`, `FACTOR`, `BEFORE`, `QUIET`, `FLOORS` and the picture limits | `scripts/seam.mjs` |

The budgets are enforced only when a script is run. Inside the game the stream measures every
step and reports the worst in `ctx.stream.stats()`; with `?debug` it also warns in the console
when a step while driving was longer than `STREAM.maxStep`. The one place a visitor sees the
frame budget is the workshop on Ceres: its meters show the live draw calls and triangles
against `viewBudget` for the world and the tier in force
(`src/worlds/ceres/pack/workshop/meter.ts`).

**The Moon's headroom.** `src/contract/budget.ts` says why the Moon has a row of its own: it
was finished before there was a budget, so it is held to what it cost then plus what its life
may add (the comment over `WORLD_BUDGET` in `scripts/perf.mjs` gives the worst views that
were measured). The gap between what the Moon costs and that row is all the room there is on
the home world, and everything that was added there since draws on it: the lander on its
pad, a ghost on a course, what the visitor planted, a meteor's dust. So the checks of those
features hold their own views of the Moon to the Moon's row (`scripts/ghost.mjs` check 11,
the `budget` group of `scripts/mark.mjs`, the `busiest` group of `scripts/meteors.mjs`, the
`parked` group of `scripts/ships.mjs`), and a new thing on the Moon should be measured from
every zone's spawn before it is called done.
Every other world has the general `VIEW_BUDGET`.

### Checking that a world cleans up

`__zemanister.unload(id)` is the leak check. It takes a `Census` before, tears the world down
(`breakables.forget`, the stream's cells, every system's `dispose` in reverse order, the
ground) and takes a `Census` after. `left` names whatever still hung under the world's group:
something a system added and did not remove in `dispose`. Compare `before` and `after` with a
census taken before the world was first loaded to see colliders, geometries or textures that
did not come back. `__zemanister.ctx.breakables.registered('<id>')` counts the breakable props
still registered on a world (`BreakablesSystem` in `src/core/breakables.ts`), for the same
purpose.

The call is refused in the cases listed in section 3, so go to another world first
(`await __zemanister.teleport('landing')` for the moon), with the rover off any ship, and wait
until nothing is loading. Several feature checks do this: the world unloaded from the Moon
with nothing left behind (`scripts/hop.mjs`, `scripts/ring.mjs`, `scripts/workshop.mjs`,
`scripts/wormhole.mjs`, `scripts/orbit.mjs`, `scripts/lens.mjs`, `scripts/meteors.mjs`,
`scripts/checklist.mjs`).

### Where to look

- `src/worlds/check.ts`: every rule, with the reason beside it.
- `src/core/game.ts`: `install`, `fault`, `measure`, `census`.
- `src/core/worlds.ts`: `declare`, `watched`, `unload`.
- `src/core/stream.ts` and `src/contract/stream.ts`: the budget and how a step is admitted.
- `src/core/quality.ts`: the tiers and the watchdog.

---

## 6. Recipes

Each recipe is taken from how existing code does the same thing, and names the file that is
the model. After any of them: `npm run typecheck`, load the page under a dev server and read
the console for `[zemanister]` lines, and look at `__zemanister.failures`.

### 6.1 Change the owner's content

All personal text lives in one object, `CONTENT` in `src/content.ts`, of type
`PortfolioContent`. The 3D world, the HUD and the written page view are generated from it.

1. Edit `CONTENT` in `src/content.ts`. Its shape:
   - `site`: the title, the description and the name of the world.
   - `owner`: name, initials, role, tagline, location, status and a list of bio paragraphs.
   - `projects` contains the project summaries, milestones, tags, links and accent colours.
     Use `YYYY-MM` for the approximate work phases, with a short label for each. Reserve
     `YYYY-MM-DD` for confirmed events. Keep entries in chronological order.
     Add `resumeLabel` to one milestone to feature it on both résumés. The game, site and
     résumés share the estimated month range unless a confirmed `year` label overrides it.
   - `skills`: a list of `SkillGroup`; `experience`: a list of `ExperienceItem`;
     `contact`: a list of `ContactLink`.
   - `now`: a `NowContent` (headline, summary, `updated`, cards, `center`, `link`).
   - `chapters`: one `Chapter` per world id (title, intro, cards).
   - `college`: a `CollegeContent`, whose sections are `Section<T>` lists.
2. Keep unfinished material flagged `placeholder: true`. The public views omit drafts or use
   gameplay directions. Preview draft copy on the dev server with `?for=college&checklist=drafts`.
   Use `current: true` for active roles so the structured data follows the intended jobs.
3. The build generates the title, description, canonical URLs, absolute preview tags and
   structured data. See [hosting.md](hosting.md) for the case studies, résumé and checks.
4. Do not edit zone blurbs for this. A zone's `blurb` is a `Copy`: a string, or a function of
   the content (`src/worlds/moon/places.ts`), so it follows the content by itself.
5. Check the length of what you wrote where it is drawn: the world's text is painted on
   canvases, and some places cap what they show (`MAX_BAYS` in
   `src/world/zones/projects.ts`; `MOST` in `src/worlds/ceres/pack/exhibits.ts`, which logs
   what it left out). `?bays=stress` previews a very long project entry; `?view=page` shows
   the page view.

A rule the code keeps: no pack and no place writes a word about the owner itself. Words come
from `ctx.content`, through `chapterCards` and `nowCards` where they are chapters.

### 6.2 Add a card or a board to a place

A **card** is a `CardData` (`src/types.ts`: `kicker`, `title`, `body`, `facts`, `tags`,
`links`, `accent`) shown by the HUD while the rover stands on something it can use. A
**board** is a standing panel with a pad in front of it.

A card on a pad (model: `src/world/zones/about.ts`):

1. In the place's factory, use its prop set (`createPropSet(ctx, '<name>')` from
   `src/world/props.ts`).
2. Call `props.beacon({ id, position, radius, prompt, card }, { color })`. The `id` must be
   unique in the whole game (a second registration of an id replaces the first, with a
   warning). Using the pad calls the item's `onActivate` if it has one, and otherwise opens
   its `href` (`Interactions.activate` in `src/core/interactions.ts`).
3. Make sure the place's `update` calls `props.update(dt, elapsed)` and its `dispose` calls
   `props.dispose()`, which removes the pad and its interactable. For many pads of one kind
   use `props.beacons([...])`, which draws them together.

Without a prop set, register the interactable yourself with `ctx.interactions.add(item)` and
remove it in `dispose` with `ctx.interactions.remove(id)`.

A row or an arc of boards (model: `src/worlds/saturn/pack/notes.ts`,
`src/worlds/jupiter/pack/radio.ts`):

1. Import `makeCardBoards` from `src/world/dress`.
2. Call `makeCardBoards(ctx, cards, { at, heading, layout, style, id })`. `at` is where the
   reader stands, `id` prefixes the interactables' ids and must be unique across worlds
   (`CardBoardOptions` in `src/world/dress/boards.ts`).
3. The result is a `System`: return it from the factory, or call its `update` and `dispose`
   from yours.

For a world's chapter about the owner use `makeChapterBoards(ctx, world, port.spots.boards)`
inside the port's site, as `src/worlds/ceres/pack.ts` does. It takes its words from the
content and marks a placeholder by itself.

#### Rover tools and the second action on a pad

Press **T** while driving or choose **Pause → Tools**. The modal in `src/ui/tools.ts`
shares the other dialogs' input lock, keyboard focus, gamepad navigation and pause
behaviour. **All tools** returns to the menu. Escape backs out one level. Each tool
registers with `registerTool(ctx, tool)` after UI creation. Its `mount` builds the controls
and can return a function to release listeners and timers on close or when switching
tools. Call the removal function returned by `registerTool` when disposing the system.

The album, garage and studio read saved state at boot. Their panels and styles load on
first use. Return the cleanup from `options.load(import(...), mount)` so a late download
cannot overwrite another tool after the visitor closes the panel or switches tools.
Project demos also load on demand through `src/ui/projectDemos.ts`.

A pad can keep its primary interaction and offer a second action with
`secondary: { label, activate }`. To open a particular tool, emit `ui:tool` with
`{ id, detail }`. The following are the tool ids.

| Tool | What to try |
| --- | --- |
| `demos` | Drive to a Moon project pad or pick a bay in the dialog. The project id in `detail` selects the demo. Property and message data are illustrative, the task list lives only for this visit, and the editor works on sample text. The site's bay still offers the Workshop trip to Ceres and now also compares ideal rover hops using the worlds' gravity and hop heights. |
| `route` | Follow two project stops, skills, experience and contact on the Moon. The clock runs only during play. Try a demo, move ahead or end early. |
| `album` | Start photo missions at Mercury's tripod. Frame each subject and keep the shot. The journal keeps one chosen image per world and exports journal pages and postcards as PNGs. |
| `garage` | Try wheels, spring settings, boost trails, headlight colours and cockpit trims. Earned paints and accessories still belong to the passport. |
| `music` | Play the guitar and scratch the record. The 16-step loop stores visitor-entered notes and strokes locally. The system id is `studio`. |
| `weather` | Choose how often to encounter thunderstorms on Earth, sandstorms on Mars and snow on Pluto. The same gust drives the particles and pushes the rover. |
| `hunt` | Inspect the five objects in clue order to unlock a trip to the hidden developer room on the Moon (`moon:lab`). |

#### Objects beside the chapter boards

Nine ports install an exhibit system immediately after the chapter boards. The pack's
`exhibit.ts` supplies each object's shape, collision geometry, heading, offsets in metres
from the landing pad, card number and sound. Card zero is the introduction. If you change
the order of the chapter cards, check those numbers. The HUD uses the same words as the
board. Inspecting opens the chapter and plays a short sound through the UI audio bus.

Use `src/world/dress/exhibit.ts` for placement and cleanup. It checks the port's clear
ground, the board stands and pads, and the other objects in the set. Check the local
buildings in a screenshot too. Mars uses its own base plan and a compact board arc.
Run `node scripts/exhibits.mjs --url http://localhost:5191/ --out /tmp/exhibits` to drive
up to the objects, exercise the three inputs and check that unloading removes the set.

### 6.3 Add a place to a world

First decide what kind of place it is, because `checkWorlds` allows a new ZONE only on the
moon and on Mars. Every other world has exactly one zone, its port.

| | A zone | A site that is not a zone |
| --- | --- | --- |
| Where allowed | The moon, Mars | Any world |
| Declared in data | Yes: a `ZoneDef` and an id in `ZONE_IDS` | No: only in the pack |
| What it gets | A level disc of ground, `'zone:enter'` and `'zone:leave'`, a dot on the map, a quick-trip target, a chime, `?zone=`, `__zemanister.teleport('<id>')` | Building on approach and sleep when far |
| Model | `src/worlds/moon/pack.ts`, `src/worlds/mars/pack.ts` | The exhibits and the workshop in `src/worlds/ceres/pack.ts`; the dock, the orbit and the finale in `src/worlds/blackhole/pack.ts`; the colony in `src/worlds/mars/pack.ts` |

A zone on the moon:

1. Add the id to `ZONE_IDS` in `src/contract/ids.ts`.
2. Add a `ZoneDef` to `ZONES` in `src/worlds/moon/places.ts`: `id`, `world`, `kind`, `name`,
   `subtitle`, `center`, `radius`, `spawn`, `color`, `blurb`. Add a road to it in `ROADS` if
   it needs one.
3. Write the factory `create<Name>Zone(ctx): System` under `src/world/zones/`. Build with a
   prop set, add everything to `ctx.scene`, and release everything in `dispose`.
4. Add an entry to `PLACES` in `src/worlds/moon/pack.ts` (`id`, `label`, `create`, and
   `seenFromAfar: true` if its landmark moves and must never sleep). The pack declares each
   entry as an `eager` site, so it is built behind the loading card, and installs it as
   `zone:<id>`; `steps` follows `PLACES.length` by itself. The header of that file says why
   all twelve are eager and what a place must be like to be built in the background instead.
5. Load under a dev server: `checkWorlds` reports a disc outside the radius, a spawn off its
   disc, a duplicate id.

On Mars the steps are the same with `MARS_ZONES` and `MARS_ROADS` in
`src/worlds/mars/places.ts` (Mars's lists carry the prefix `MARS_`) and `PLACES` in
`src/worlds/mars/pack.ts`, which installs each place as `mars:<id>`. There a place whose
course runs out of its disc is given a wider `center` and `radius` so that it stays awake
along the whole course.

A site that is not a zone, on any world:

1. Put its position in the world's data, as Ceres does with `EXHIBIT_SPOTS` in
   `src/worlds/ceres/places.ts`, and keep its ground bare with an entry in `CLEAR`
   (`WorldDef.clear`).
2. In the pack's `build`, call
   `host.site({ id: '<world>:<name>', center, radius, label }, async (site) => { ... })`.
3. Inside it, install the place's systems with `await site.install('<world>:<name>', label, factory)`.
4. Tell the world's dressing and life to keep off that ground (the `keep` discs in
   `src/worlds/ceres/pack.ts`).

Rules for any site (`SiteDef` in `src/contract/stream.ts`):

- A place that is built in the background must be written in slices, with
  `await site.breath()` between pieces, and must draw with shader programs its world has
  already drawn (the kit's materials, or materials parked with `parkKit`). A place that
  cannot be sliced is declared `eager: true` and is built before the curtain lifts.
- A site's systems sleep while the rover is far: take time from `dt`, never from a count of
  frames. `wake` in the site's definition says how far beyond its radius that is; `wake: 0`
  is a site that never sleeps (the stair of rocks off Ceres, the Wheel's lap, the black
  hole's port).
- `WorldPack.steps` counts the installs made before the world is ready (the pack's own, its
  eager sites' and its port's). Update it when you add one of those.

### 6.4 Add an activity with medals and a record

An activity is a timed or scored challenge. The service in `src/core/activities.ts` keeps the
clock, the countdown and the personal bests and announces everything as `activity:*` events;
the HUD, the audio, the records dialog and the map follow those. A place never draws a timer.
Model: `src/worlds/pluto/pack/hang.ts` (a score), `src/world/zones/lake.ts` (a time with a split).

1. Add an `ActivityDef` to `ACTIVITIES` in the world's `places.ts`
   (`src/worlds/<id>/places.ts`; on Mars the list is `MARS_ACTIVITIES`): `id` (unique across
   worlds), `zone` (a zone of that world),
   `title`, `kind` (`'time'`: lower is better; `'score'`: higher is better), `medals` as
   gold, silver, bronze in the activity's own unit, and where needed `unit`, `unitOne`,
   `runNoun`, `decimals`, `roaming`, `limit` (a scored run that its place ends on the clock:
   the run panel then shows the time left) and `ghost` (below). Nothing else registers it:
   `Game.create` registers every entry of `ALL_ACTIVITIES` at boot, so the record shows
   before the world's code is loaded.
2. In the place's factory, look the definition up: `ctx.activities.defs.find(...)`.
3. Build a start pad with `props.beacon` or `props.beacons`, with a `card` and
   `onActivate: start`. Show the record on the card with `ctx.activities.record(id)` and
   `formatResult(def, value)`.
4. In `start`: refuse while the rover is not free (see "Free" in section 7: a cinematic, a
   curtain, a stowed or weightless rover, and `ctx.flight?.busy`). The starts written since
   travel do (`startRun` in `src/worlds/wheel/pack/lap.ts`, `start` in
   `src/worlds/blackhole/pack/orbit.ts`); the two models named above are older and test
   less. Then call
   `ctx.activities.start(id, { countdown })`, put the rover on its mark with
   `ctx.rover.teleport(...)` and hold it with `ctx.rover.setHeld(true)`. Whoever holds the
   rover must release it, also when the run is cancelled.
5. While the run is on, in `fixedUpdate` or `update`: `setStatus`, `setScore`, `split`,
   `addTime`. End it with `ctx.activities.finish(value?)` or `ctx.activities.cancel(reason)`.
6. Listen to `'activity:start'`, `'activity:finish'`, `'activity:cancel'` and
   `'activity:records'` to redraw your own board, always comparing the event's `id` with
   yours. Listen to `'rover:respawn'` to cancel a run the rover was taken out of. The flight
   cancels a run in progress with the reason `'Boarded the rocket'` when the rover goes aboard
   a ship or lifts off: an offer to go again is not made for that reason, nor for
   `'Fast travel'` and `'Left for another world'` (the `LEAVING` lists in
   `src/worlds/pluto/pack/hang.ts` and its neighbours).
7. In `dispose`: cancel a run of yours that is in progress, call every unsubscribe function,
   dispose the prop set.
8. Give the system a `debug` object with at least `start()` and the phase, so a script can
   run it (section 3).

**With a ghost of the best run.** Only for a run that is a line driven against the clock on a
course that is the same every time. Model: `'neptune.dash'`, `'ceres.hop'`,
`'blackhole.orbit'`.

1. Add `ghost: { course: 1 }` to the activity's line in the world's data (`GhostSpec` in
   `src/contract/ghost.ts`). That is all the wiring there is: `src/core/ghosts.ts` records
   every run of an activity whose data says `ghost`, keeps the best, and replays it. It reads
   the flag from `ALL_ACTIVITIES` by id, so a place that still registers a definition object
   of its own (the Moon's and Mars's do) need not repeat it.
2. Whenever the start, a gate, a wall or the finish of the course is moved, or what it is
   driven with is retuned, add one to `course` in the same change that re-measures the
   medals: every kept ghost of the old course is then dropped. (`GHOST.epoch` does the same
   for every activity at once.)
3. The place draws nothing for it and need not know of it. Two things to keep in mind: the
   one ghost object is built at the first countdown of a ghosted activity in a visit, so one
   shader program may be linked in that countdown and none after GO; and on the Moon the
   ghost draws on the Moon's own budget (`MASKLESS` in `src/core/ghosts/replay.ts` is the
   lever if it does not fit).
4. Check it with `__zemanister.systems.ghosts.debug` (`ids` lists the activity; `kept(id)`,
   `replay`) and `node scripts/ghost.mjs`.

Other things an activity can ask for, each in the data or a contract and nowhere else: the
cockpit view stands down for a run that is played at the bumper (`SEAT.outside` in
`src/contract/seat.ts`), and a world's score keeps to its held notes during an activity
whose place is itself the instrument (`yield` in the world's `score`,
`src/contract/score.ts`).

For a result that no run produces (things collected over a whole visit), use
`ctx.activities.report(id, value)`, as the moon's bug hunt does. It records without a
countdown and announces nothing. How records are stored is in [data-model.md](data-model.md);
how a run moves through its phases is in [flows.md](flows.md).

### 6.5 Add a world

The newest world, the Wheel (`src/worlds/wheel/`), shows everything a world touches now.
Ceres (`src/worlds/ceres/`) is still the smallest complete world whose ground is of an
ordinary kind. The diagram shows the files touched and the order that keeps the type checker
helpful.

```mermaid
flowchart TD
  ids["src/contract/ids.ts<br/>WORLD_IDS, ZONE_IDS"] --> layout["src/worlds/layout.ts<br/>CENTERS"]
  layout --> data["src/worlds/NEW/<br/>def.ts and the aspect files"]
  data --> registry["src/worlds/index.ts<br/>WORLDS, WORLD_PACKS"]
  data --> content["src/content.ts<br/>chapters"]
  data --> life["src/world/life<br/>plants catalog, peoples"]
  data --> shared["src/contract<br/>LIVERIES and OUTFIT, FIELD, MARK_NAMES"]
  data --> skies["The neighbours' sky.ts<br/>sky.bodies"]
  registry --> pack["src/worlds/NEW/pack.ts<br/>and its pack folder"]
  pack --> copies["scripts<br/>hand copies of the worlds"]
  copies --> verify["checkWorlds, typecheck, perf lap"]
```

In the diagram `NEW` stands for the new world's id; the steps below write it as `<id>`.

1. **The ids** (`src/contract/ids.ts`). Add the world to `WORLD_IDS` at its place in display
   order, and the id of its landing place to `ZONE_IDS`. From here on `npm run typecheck`
   lists every table that must now name the new world.
2. **Its centre** (`src/worlds/layout.ts`). Add it to `CENTERS`, on the `LATTICE`, on a free
   point.
3. **Its data** (`src/worlds/<id>/`). One file per aspect, composed in `def.ts`:
   `ground.ts`, `sky.ts`, `sound.ts`, `feel.ts`, `words.ts`, `life.ts`, and `places.ts` with
   `ZONES` (exactly one, of kind `'port'`), `ROADS`, `CLEAR`, `PAD` and `ACTIVITIES`. The
   shapes are in `src/contract/`. The ground's `surface` is `'field'` (a heightfield),
   `'platforms'` (decks declared as data) or `'custom'` (the pack provides the ground with
   `ctx.terrain.provide`, as the Wheel's does). At run time these files may import only each
   other, the leaf modules of `src/worlds` (`layout.ts`, `palette.ts`, `rocket.ts`,
   `liner.ts`) and the pure helpers of `src/contract`: no `config`, no three, no system. Type-only imports are
   free. Three parts of the data are newer than the rest:
   - `sky.ts` says what hangs in this world's sky (`bodies`: by convention its two
     neighbouring worlds, each named by id, and any moons of its own) and what the world
     itself looks like from outside (`space`, one of the families of `SkyBodyDef` in
     `src/contract/sky.ts`): that is what other skies hang and what a trip sees as its globe.
   - `sound.ts` may give the world a `score` of its own (`ScoreDef` in
     `src/contract/score.ts`); left out, it gets `defaultScore` of its bed's root.
   - `places.ts` must leave the lane south of the pad free: the port's spawn stands due
     south of the pad, clear of the launch plate (`SPACE.plate`), with room on the port's
     disc for the Grand Tour's ring (`TOUR.dial`). A lane that has something of its own
     there gives the ring another lead in `TOUR.dial.aheadAt`.
4. **The registry** (`src/worlds/index.ts`). Import the definition, add it to `WORLDS`, and
   add its importer to `WORLD_PACKS`: `() => import('./<id>/pack')`.
5. **The content** (`src/content.ts`). `chapters` must have an entry for every world: add one
   with `unwritten(...)`.
6. **The life tables.** Add the world's plant species under
   `src/world/life/plants/worlds/` and list them in `WORLD_PLANTS`
   (`src/world/life/plants/catalog.ts`); add its people to `PEOPLES`
   (`src/world/life/beings/peoples.ts`). Give every species a visitor can plant a name of its
   own in `MARK_NAMES` (`src/contract/mark.ts`); a dev server warns about one that has none.
7. **The tables that count the worlds** (`src/contract/`). A new world does not compile
   without a paint in `LIVERIES` (`src/contract/outfit.ts`; recipe 6.10), and the three
   literals beside it that count the worlds (`OUTFIT.lightsAt`, `OUTFIT.lights.count`,
   `OUTFIT.pennant.spans`) go up by one. It needs a row in `FIELD`
   (`src/contract/space.ts`): how large its globe is staged in open space and how high it
   reaches.
8. **The neighbours' skies.** Hang the new world in the skies it should be seen from: an
   entry `{ body: '<id>', bearing, elevation, radius }` in the `bodies` of those worlds'
   `sky.ts`, as `src/worlds/earth/sky.ts` hangs the Wheel. `checkSky` holds each one clear of
   the sun and of its neighbours.
9. **The pack** (`src/worlds/<id>/pack.ts`). Its default export is a `WorldPack`:
   `{ steps, build(host) }`. In `build`, install what belongs to the whole world with
   `host.install('<id>:<thing>', label, factory)` (the dressing with `dressWorld`, the beings
   with `createBeings`, the plants with `createPlants`), then declare the port with
   `host.site({ id: host.world.port }, ...)` and build it with `makePort` and
   `makeChapterBoards`. Put the world's own modules in `src/worlds/<id>/pack/`.
10. **The scripts.** Add the id to the `WORLD_IDS` copies in `scripts/perf.mjs` and
    `scripts/seam.mjs`, raise `COUNT` in `scripts/finale.mjs` and `WORLD_COUNT` in
    `scripts/outfit.mjs`, add its port to `PORTS` in `scripts/music.mjs` and its centre to
    the copy of `CENTERS` in `scripts/ships.mjs`.
11. **The ships, the trips and what counts the worlds.** Nothing to register. A ship stands
    on `WorldDef.pad` (`ROCKET.pads` in `src/config.ts` is built from every world's `pad`),
    the launch plate and the Grand Tour's ring are reckoned from the pad and the port's
    spawn, and the destination chooser and the world picker list every world of `WORLD_LIST`
    (`src/ui/chooser.ts`, `src/ui/worlds.ts`). The picker sizes its grid from that list.
    The passport and the finale's lights each take one more by themselves, from `WORLD_IDS`.
    The tesseract's lane has a fixed number of window slots (`windowAt` and `windowSide`
    in `src/worlds/blackhole/pack/tesseract/place.ts`). With thirteen worlds the last two
    windows face each other and all slots are taken, so a further world needs the lane changed.

    A world can be travelled to once it has an entry in `WORLD_PACKS`: until then the pack
    loader refuses it and the UI says it is not built yet (`hasCode` in `src/ui/index.ts`).
    Set `open: true` in its definition only if it must be on the map and reachable by quick
    trip from the first visit.
12. **The checks.** Load under a dev server and read the console: `checkWorlds` reports
    every broken rule of section 5. Then `await __zemanister.teleport('<port zone>')`, then
    `node scripts/perf.mjs --url <test server> --worlds <id> --quality all`, a trip there by
    ship and by the rover's own flight (`systems.flight.debug.fly`), and
    `__zemanister.unload('<id>')` from another world to see what the pack leaves behind.

While the pack is not written yet, `?bare=1` loads the world as bare ground and sky, and
`?bare=1&gallery=1&dress=1` dresses it with the kit's defaults, so the data can be driven and
measured first. What the pack must and must not do is the comment on `WorldPack` in
`src/types.ts`; the worlds themselves are described in [worlds.md](worlds.md).

**A world of a new kind.** The Wheel is a strip of land that the picture rolls into a ring,
and that took more than the steps above. What it added is the list to expect for the next
world that is not a disc of ground:

- a contract of its own with the numbers and the pure arithmetic everything shares
  (`src/contract/ring.ts`), and rules for it in `checkWorlds`;
- a system of the CORE, not of the pack, that writes what is shared (`src/core/ring.ts`
  writes slot 5 of the bend's uniform, `BEND` in `src/render/bend.ts`, and `ROLL`): a pack's
  systems are updated only while their world is shown, so a pack that wrote the uniform
  could never take its roll away again (the same reason as for the lean, section 7);
- the shader side, kept the same as the contract by hand (`src/render/bend.ts`);
- its own ground (`surface: 'custom'`, built by `src/worlds/wheel/pack/ground.ts` before
  anything is placed on it);
- a family of body for how it looks from outside (`'wheel'` in `src/contract/sky.ts`, drawn
  by `src/world/sky/bodies/wheel.ts`) and a shape for its small picture (`WorldGlyph`);
- every system that judges a thing by where it is DRAWN, or measures near an end, taught the
  same arithmetic: the rover's carry, the camera rig, the far-cull, the stream, the scatter,
  the plants, the map and the trips (the header of `src/contract/ring.ts` lists them);
- a check of its own (`scripts/ring.mjs`) and a lap of its own in `scripts/perf.mjs`
  (`RING_LAP`).

### 6.6 Add a sound

Every sound is synthesised; there are no audio files. Which step applies depends on the kind
of sound.

A one-shot effect (`ctx.audio.play(name)`):

1. Add the name to the `SfxName` union in `src/types.ts`.
2. In `src/audio/sfx.ts`, add its minimum gap to `MIN_GAP` (the table is typed over every
   name, so the type checker asks for it) and a `case` for it in `SfxPlayer.play` that builds
   the voice.
3. Play it. From a place: `ctx.audio.play('<name>', { volume, rate, at })`. If the game
   should play it by itself in answer to an event, subscribe in `createAudio`
   (`src/audio/audio.ts`), where the existing answers to `'rover:hop'`, `'activity:finish'`
   and the rest are.

A sustained sound steered every frame (`ctx.audio.loop(name, level)`):

1. Add the name to `MachineLoop` in `src/types.ts`.
2. In `src/audio/loops.ts`, add it to `LOOPS` and give it a voice (a `case` in
   `LoopPlayer.start`). The file states that a name added to `MachineLoop` does not compile
   until both are done.
3. Feed it once a frame for as long as it should sound; unfed, it fades out by itself.

A musical note: nothing to add. Call `ctx.audio.tone(degree, { voice, volume, duration, delay })`.
Every pitch is a degree of one scale (`src/contract/sound.ts`), so any note fits any world.

A world's ambient bed: it is DATA, not code. Edit `SOUND` in `src/worlds/<id>/sound.ts`
(`WorldSoundDef`). A pack never registers synth code of its own; it can steer the bed's
weather layers with the `'wind'`, `'storm'` and `'drone'` loops.

Check a sound with `__zemanister.ctx.audio.debugLevels()` and `debugInfo()`; remember that
`?mute=1` and the scripts' `--mute-audio` silence the output.

### 6.7 Add a setting or a quality switch

**A setting the visitor switches.** The model is the Companion switch.

1. Decide which system owns the value. It keeps the value, stores it under its own
   `localStorage` key and reads it at build (`STORE_KEY` in `src/world/companion.ts`). Wrap
   storage access in `try`/`catch`: storage may be unavailable.
2. Declare two events in `GameEvents` (`src/types.ts`): a request and the state as it stands
   (`'companion:show'` and `'companion:change'`). The owner answers the request and emits the
   state, once when it is built and after every change.
3. Add the row to the pause menu in `src/ui/pause.ts`: a callback in `PauseOptions`, the
   row's elements in the Settings section, and a field in `sync`.
4. Wire it in `src/ui/index.ts`: the callback emits the request (`toggleCompanion`), and a
   listener for the state event keeps the value and calls `refreshDialog('pause')`. Use
   `announce(...)` so a screen reader hears the change.
5. If a test needs to force it, read a URL parameter in the owner (`?companion=0`, `?mute`).

The row's styles are in `src/ui/styles/overlay.css`. Other shapes of the same idea: Sound
(`'action:mute'` in, `'audio:mute'` out) and Graphics (`ctx.quality.set(tier)` in,
`'quality:change'` out).

**A switch that follows the quality tier.** A value that differs between low, medium and high.

1. Add the field to `QualitySettings` in `src/types.ts`.
2. Give it a value per tier in `TIERS` in `src/core/quality.ts`.
3. Read `ctx.quality.settings.<field>` where it matters, and listen to `'quality:change'` to
   apply a change while running. The settings object is live and mutated in place, so the
   listener can read the same object. Models: `Game.bind` in `src/core/game.ts` (shadows),
   `src/render/postfx.ts` (bloom), `src/world/scatter.ts` and `src/world/dress/dress.ts`
   (detail).

For "less of the same thing", do not add a field: use the existing `detail` multiplier. The
rule the stream's lab states is that detail thins the count, never the positions.

### 6.8 Add an event

Events are the way one layer tells another something. The bus is `ctx.events`, an
`EventBus<GameEvents>` (`src/core/events.ts`) with `on`, `once`, `off` and `emit`. It is
synchronous: handlers run in the order they subscribed, inside `emit`, and a handler that
throws is logged without stopping the others.

1. Add the event to `GameEvents` in `src/types.ts`: its name and the type of its payload
   (`void` for none). Write the comment the others have: who emits it, when, who listens,
   and whether the payload object is reused.
2. Emit it: `ctx.events.emit('<name>', payload)`. An event with a `void` payload takes no
   second argument.
3. Subscribe with `ctx.events.on('<name>', handler)`, keep the function it returns, and call
   it in `dispose`.
4. In a pack, remember that events are global and a pack's listeners outlive the visit: check
   `ctx.worlds.current.id` (or `shown`) before acting.
5. If the interface or the audio should answer, add the listener in `src/ui/index.ts` or in
   `createAudio` (`src/audio/audio.ts`).

Name it `<domain>:<what happened>`, like the others (`'rover:land'`, `'world:change'`,
`'ui:notice'`). A request to another layer is an event too (`'ui:travel'`, `'ui:page'`). The
catalogue of existing events is in [data-model.md](data-model.md).

### 6.9 Add a standing readout

The HUD has ONE standing readout at the head of its top-centre column: a title, one or two
labelled values and a line under them (`'ui:readout'` in `src/types.ts`, drawn by
`src/ui/readout.ts`). It is fed, not switched. Models: `src/world/flight/readout.ts` (a whole
trip, leg by leg), `src/worlds/wheel/pack/spin.ts` (two values), and
`src/worlds/ceres/pack/workshop/meter.ts` (one that goes with the rover and yields).

1. Choose an `id` of your own (`'wheel:spin'`, `'flight'`). There is one readout at a time:
   another `id` replaces what is up.
2. Make ONE payload object and reuse it: `{ id, title, cells, note, say }`. At most two cells
   are shown (`CELLS` in `src/ui/readout.ts`); a cell has a `label`, a `value` and an optional
   `fine` tail. Make every string once: a value that changes comes out of a table built at
   start (`METRES`, `LOADS`, `PERCENTS` in `src/world/flight/readout.ts`), never out of a
   string built in a frame.
3. In `update`, EVERY frame it should show: `ctx.events.emit('ui:readout', payload)`. The UI
   writes to the page only where a string differs. Unfed for `UNFED` seconds of running game
   time the panel goes by itself, so a system that stops cannot leave its numbers up. To take
   it away at once, emit the same `id` with `cells: []`.
4. `say` is the line a screen reader hears: when the readout first shows and whenever it
   differs from what was last spoken. Change it rarely (once per leg, not with the numbers).
5. Feed it only while the thing is yours to tell: not while the rover is not free (section 7,
   "Free"), and not while a run of yours is on, because the run panel has the run. A readout
   that can be up anywhere on a world yields to the others: the workshop's meters listen to
   `'ui:readout'` and feed nothing for `METER.yield` seconds after any other feeder has.
6. Nothing else to do: it is dropped before the game has started, hidden with the HUD during
   a cinematic and in photo mode, and does not time out while the game is paused.
7. Give your `debug` object what was last sent, so that a script reads the words without
   reading the page (the flight's `debug.state.readout`).

The same rule of feeding holds for the HUD's other fed things: the mark on something far off
(`'ui:mark'`), the checklist's marker (`'ui:checklist'`), a loop of the audio
(`ctx.audio.loop`), a swell of the score (`ctx.audio.swell`).

### 6.10 Add or change a livery

A livery is the paint a world's stamp earns the rover: three colours as data. Nothing is
added to the scene for it: `RoverApi.wear` rewrites the vertex colours of meshes the rover
already draws (`src/vehicle/outfit.ts`).

1. Edit the world's row in `LIVERIES` (`src/contract/outfit.ts`): `hull`, `shade` and
   `accent`, each `'#rrggbb'`. The home world's row is `STOCK`, the rover as built.
2. Keep to the rule beside the table, which `checkWorlds` holds every row to: the hull stands
   off the world's own `ground`, `groundDark` and `groundLight` (by luminance contrast or by
   distance as a colour), and neither hull nor accent is one of those three. The newest stamp
   repaints the rover on arrival, so a hull in the ground's colour would be a reward nobody
   can see. The ground's own tone may be the shade.
3. Load under a dev server: a paint that breaks the rule is a `[zemanister] world data:
   outfit: ...` line in the console.
4. Look at it where it is earned: `?outfit=all` (with the choice left at "newest") wears the
   paint of the world the rover is on; or call
   `__zemanister.systems.outfit.debug.wear({ paint: '<world id>' })`. `debug.colors()`
   reads the three colours back from the hull.
5. `node scripts/outfit.mjs` carries two paints as literals (`MARS`, `VENUS`): change them
   there if one of those rows changed.

What a COUNT of stamps earns (the pennant, the lamps, the lights) is `OUTFIT.pennantAt`,
`OUTFIT.lampsAt` and `OUTFIT.lightsAt` in the same file; what is worn is worked out from the
choice and the passport on every read in `src/core/outfit.ts`, so nothing kept can dress a
rover in what it has not earned. A new FITTING is a bigger change: its vertices are added to
a geometry the rover already has by `fitOutfit` (`src/vehicle/outfit.ts`), so that it costs no
draw call, and the Rover panel of the passport dialog (`src/ui/outfit.ts`) gets its switch.

### 6.11 Add a board to the Mars ship

Everything printed inside the Mars ship is one atlas and one draw call
(`src/world/liner/boards.ts`); the ship's clock alone is a small print of its own, because it
is printed again every second.

1. Add the board's id to `BoardId` and a row to `BOARDS` in `src/world/liner/shared.ts`: its
   deck, the bearing of the wall it hangs on, how far its face is from the axis, its width
   and height, and the height of its middle above the deck. The type checker then asks for
   the rest.
2. In `src/world/liner/boards.ts`: add the id to `CELLS` (the order of the atlas's cells),
   give it a first value in `read` (what the board says, as words: this is what a test
   reads, `…flight.debug.ships.liner.boards`), and write its print function with `print(id,
   draw)`, which clips to the board's cell. Call it where its words can change: in the
   refresh that `setTrip` runs for a board that follows the trip, once at build for one that
   does not.
3. Give it a wall to hang on: a `backing('<id>')` call on its deck in
   `src/world/liner/rooms.ts` (the picture) and its id in the list of
   `src/world/liner/solids.ts` (the collider).
4. Keep to the rules in the header of `boards.ts`: a board shows world data, numbers and the
   words the flight hands over (`ShipTrip` in `src/contract/ship.ts`) and makes up no
   sentence; no word about the owner and nothing from `src/content.ts`; `setTrip` may be
   called every frame, so it compares and prints only what differs.
5. Check it with `?rocket=<count>`, `__zemanister.systems.flight.debug.board('liner', <deck>)`
   on any world but the home world, and the draw calls of the rooms
   (`debug.ships.liner.counts`).

The plaque in the cargo bay is one of these boards. Its text, `PLAQUE_BODY`, is the one
string in which the ship's maker is named, by the rule of section 7 ("Naming"): a new board
names nobody.

### Where to look

- `src/content.ts` and `src/contract/words.ts`: the content and how it becomes cards.
- `src/world/props.ts`: the prop kit; its header is a how-to. `src/world/dress/index.ts`: the dress kit.
- `src/worlds/ceres/`: the smallest complete world. `src/worlds/wheel/`: the newest, and one
  with ground of its own. `src/worlds/moon/pack.ts`, `src/worlds/mars/pack.ts`: worlds with
  several zones.
- `src/core/activities.ts` and `ActivitiesApi` in `src/types.ts`: the activity service.
  `src/contract/ghost.ts` and `src/core/ghosts.ts`: the ghosts.
- `src/ui/readout.ts`, `src/world/flight/readout.ts`: the readout and its largest feeder.
- `src/contract/outfit.ts`, `src/core/outfit.ts`, `src/vehicle/outfit.ts`: the liveries.
- `src/world/liner/boards.ts`, `src/world/liner/shared.ts`: the Mars ship's boards.
- `src/audio/sfx.ts`, `src/audio/loops.ts`, `src/contract/sound.ts`: sounds.
- `src/ui/pause.ts`, `src/ui/index.ts`, `src/core/quality.ts`: settings.
- `src/types.ts`: `GameEvents`, `WorldPack`, `WorldHost`. `src/contract/stream.ts`: `SiteDef`, `StreamLayer`.

---

## 7. Conventions of this code

### Header comments

Almost every TypeScript file begins with a block comment, and it is the first thing to read.
A header is expected to say:

- what the module is and what it owns, in one or two sentences;
- WHY it is built the way it is, including what was tried and measured;
- the agreement with other modules, where there is one (headed `THE AGREEMENT`, or
  `OWNER:` naming the subsystem that owns a type);
- the rules it keeps (headed `RULES` or `RULES IT KEEPS`): what it never does;
- what a test can read (`FOR TESTS`, `DEBUG:` or `DEBUG ONLY`), with the exact console path;
- for a review aid, the URL parameter that switches it on;
- what nobody has tried: "Reckoned, not driven" marks numbers that were worked out and that
  no person has yet driven. Treat such a number as a first guess, and say so in turn.

Constants carry a comment with their unit and their reason. Interface members in
`src/types.ts` carry the contract: who calls, who may not, what happens on failure. When you
change behaviour, change the comment in the same edit; the documents in this folder are
written from those comments.

### Contracts are leaf modules

`src/contract/` holds the types, the few constants and the pure functions everything agrees
on. Its modules have no run-time imports at all: every import in the folder is
`import type`. So the world data, `src/config.ts` and the page view (which runs without
WebGL) can all read them without an import cycle. `src/worlds/layout.ts`,
`src/worlds/palette.ts`, `src/worlds/rocket.ts` and `src/worlds/liner.ts` (the measures of
the two ships) are leaf modules in the same sense.

- Nothing in a world's `def.ts` or its aspect files may import `src/config.ts`, three, the
  physics engine or any system at run time (type-only imports are fine).
- `src/config.ts` re-exports the world data and much of the contract, so other code can take
  those names from `config`. Nothing under `src/worlds` or `src/contract` may import
  `config` at run time: `config` imports them.
- `pack.ts` is the one exception: it is code, it may import anything, and so nothing may
  import it statically. It is reached only through `WORLD_PACKS`, or from `src/main.ts` for
  the home world.
- `src/types.ts` holds types only.

### No allocation per frame

`update` and `fixedUpdate` must not create objects: this runs on phones too. The code keeps
scratch vectors at module level (named with a leading underscore, such as `_pos`) and writes
into pooled buffers. Consequences to know:

- Several event payloads are one reused object: `'rover:signal'`, `'rover:shift'` and
  `'world:load'` always, and `'ui:readout'` where its sender chooses to (the contract allows
  it). Read them in the handler; do not keep them. `'site:state'` is the stated exception
  beside `'world:load'`: its payload is a fresh object each time.
- `ctx.stream.stats()` returns one reused object.
- `ctx.physics.castRay` allocates its result and is for occasional queries only.
- Functions meant for checks say so when they allocate (`debug.at` in `src/core/lean.ts`).

### Events instead of direct calls between layers

A place does not call the HUD, and the HUD does not call a place. The world announces what
happened (`'activity:finish'`, `'zone:enter'`, `'prop:break'`) and the interface and the audio
follow. Requests go the same way (`'ui:notice'`, `'ui:travel'`, `'cine:fade'`). The shared
SERVICES on the context (`ctx.activities`, `ctx.interactions`, `ctx.breakables`,
`ctx.stream`, `ctx.worlds`) are called directly: that is what they are for.

### Set-pieces are played, not shown

Nothing takes the rover or the view away from the visitor to show something. A trip between
worlds, the passage through the wormhole, the fall into the black hole, the finale, a meteor
shower, the wave and every run are PLAYED: the HUD is up, the controls are live and the view
is the visitor's own. The code says so where each is built ("No cut-scene" in the headers of
`src/world/flight/trip.ts`, `src/core/ghosts.ts`, `src/worlds/ceres/pack/hop.ts` and
`src/worlds/blackhole/pack/orbit.ts`; "It is played, not shown" in
`src/worlds/blackhole/pack/finale.ts`), and the comment on `CameraApi.setScripted` in
`src/types.ts` says what is left.

What a played set-piece may use:

- the standing readout for its words (`'ui:readout'`, recipe 6.9), never a caption on a
  curtain;
- a HINT to where the view rests (`CameraApi.setRest`), which a drag always wins against;
- a subject for the chase view to turn round (`CameraApi.setSubject`: a ship while the
  visitor has its helm, the lander's stack while a section is set down): the view stays the
  visitor's in everything;
- the rover held (`RoverApi.setHeld`) only where the visitor has put it, never to show it
  something: on its mark through a countdown, at a ship's helm while the visitor has it
  (`src/world/flight/helm.ts`), clamped on a lift of the Mars ship while it rides
  (`src/world/liner/lifts.ts`), and for a moment as a rover that flew itself settles on its
  tyres (`src/world/flight/solo.ts`);
- a short curtain (`'cine:fade'`) only where something must be built or placed behind it: a
  trip that is cut short, the wormhole's passage, the end of the fall.

What it may not do: set `ctx.state.cinematic`, send `'cine:begin'`, lock the input or stow
the rover. `ctx.state.cinematic` is now set in one place only, the finale as it was first
built, and only with `?finale=directed` (which also takes a scripted view and holds the
rover). Besides that, a scripted view (`setScripted`) is still taken, with the controls
live, in two older places (`src/worlds/saturn/pack/pull.ts`,
`src/worlds/jupiter/pack/extras.ts`): neither begins over a cinematic or while the flight
has the rover, and each lets go on `'cine:begin'`; nothing newer takes one.
`scripts/finale.mjs` spells out what "taken from the visitor" means and fails on each: the
cinematic flag, the input lock, the `data-cine` mark on the UI's root, a Skip button, an
inert HUD, a scripted view, a held rover.

### Free: who has the rover

A system that does something to the rover by itself (pulls it, offers it something, starts a
show, counts its time) first asks whether the rover is the visitor's right now. The test
grew with travel, and every newer system writes it out in one function of its own (`free()`
in `src/worlds/ceres/pack/hop/field.ts` and in `src/worlds/ceres/pack/checklist.ts`, `why`
in `src/worlds/earth/pack/wave.ts`, `debug.why` of the meteors and of the planting). It
includes a TRIP:

- the game is started, and not behind a cinematic or a quick trip's curtain
  (`ctx.state.started`, `ctx.state.cinematic`, `ctx.state.transit`);
- the rover is on this system's world, not stowed, not weightless, not held by another
  (`rover.stowed`, `rover.weightless`, `rover.held`);
- no trip is in the air (`ctx.worlds.travelling`);
- **the flight has not got the rover: `!ctx.flight?.busy`.** That one flag is true while the
  rover is aboard a ship, while a destination is being chosen and during any trip, a ship's
  or the rover's own. Aboard a PARKED ship none of the older flags is set, so a test without
  it lets a pull, a wave or a shower act on a rover that stands in a ship's cargo bay.

While the test fails such a system feeds nothing, offers nothing, sends no notice and starts
nothing; what it shows by being fed then goes by itself. A new system of this kind copies the
test, and gives its `debug` a `free` or a `why` so that a script can ask.

### What is fed every frame

Several things on the screen and in the sound are FED, not switched on and off: whoever
wants one writes it on every frame it should hold, and unfed it lets go by itself after a
short time (`UNFED` in `src/ui/readout.ts` for the readout). A system that stops (it threw,
its world was unloaded, the rover was taken) can then leave nothing behind.

| What | How it is fed | Stated in |
| --- | --- | --- |
| The standing readout | `ctx.events.emit('ui:readout', payload)` | `'ui:readout'` in `src/types.ts` |
| The mark on something far off, and the checklist's marker | `'ui:mark'`, `'ui:checklist'` | `src/types.ts` |
| A sustained sound, and a swell of the score | `ctx.audio.loop(name, level)`, `ctx.audio.swell(level)` | `AudioApi` in `src/types.ts` |

The diagram shows the life of anything that is fed.

```mermaid
stateDiagram-v2
  state "Not shown" as hidden
  state "Shown, and held by its feeder" as shown
  [*] --> hidden
  hidden --> shown : fed on this frame
  shown --> shown : fed again
  shown --> hidden : left unfed, or told to go at once
```

**The view's rest is written on every frame it holds, and given back once.** A hint to where
the view rests (`ctx.cameraRig.setRest`) is written the same way, for another reason: it
does not time out, but the rig keeps ONE rest hint and clears it by itself whenever the rover
is placed and on a change of world that is not carried (`CameraApi.setRest` in
`src/types.ts`). So a place that wants the view to rest somewhere does not set the hint once
and hope: it writes it on every frame the rover has it (the Lookout of
`src/worlds/ceres/pack/hop.ts`, a run of `src/worlds/blackhole/pack/orbit.ts`, the loose
shelf of `src/worlds/blackhole/pack/tesseract/message.ts`), and gives it back once when that
ends.
Because the hint is shared, it gives back only what is still its own: before replacing or
clearing, read `ctx.cameraRig.rest` and leave alone a hint that is neither the rig's own
rest nor what you last sent (`src/world/flight/portview.ts`, which shares the hint with every
place at a port, is the model). Under reduced motion several of these ask for no rest at
all.

### Who may write which state

| State | The one writer | What everyone else does |
| --- | --- | --- |
| `ctx.state.started`, `ctx.state.paused` | `Game.bind`, from the events `'start'` and `'pause'` | Emit the event |
| `ctx.state.inputLocked`, `ctx.state.transit`, `ctx.state.photo` | The UI (`src/ui/index.ts`, `src/ui/photo.ts`) | Read |
| `ctx.state.zone` | `Interactions` (`src/core/interactions.ts`) | Read; follow `'zone:enter'` and `'zone:leave'` |
| `ctx.state.cinematic` | The one cinematic that is left: the black hole's finale under `?finale=directed` (`src/worlds/blackhole/pack/finale.ts`). Set before `'cine:begin'`, cleared before `'cine:end'` | Read |
| `ctx.state.inspecting` | The workshop on Ceres, while one of its levers shows the engine's workings (`src/worlds/ceres/pack/workshop.ts`); `Game.bind` clears it on every change of world | Read |
| `ctx.worlds.travelling` | `src/world/space/index.ts`: `Space.open` sets it and `Space.close` clears it, and every way out of a trip goes through `close` | Read |
| The current and the shown world | `ctx.worlds.enter` and `ctx.worlds.show`; `rover.teleport` calls `enter`. While a trip is in the air only `src/world/space` calls `show` (from `sink` and `above`); `Space.close` leaves the shown world as it finds it, and whoever ends the trip then shows the world the rover is on (`src/world/flight/trip.ts`, `src/world/flight/solo.ts`). Nobody writes a world group's `visible` | To change worlds, teleport the rover |
| Where a world's group stands in the picture during a trip (`SUNK`) | `src/world/space/handover.ts` | Read `SUNK` (`src/contract/space.ts`) |
| The roll (`ROLL`, and the ring's part of the `BEND` uniform) | The ring system (`src/core/ring.ts`); three of its numbers are also written by `src/world/space/handover.ts`, where it places a rolled ring | Read; the helpers of `src/contract/ring.ts` |
| The view's one rest hint | Whoever fed it last; each gives back only its own (see above) | Read `ctx.cameraRig.rest` first |
| The HUD's one readout | Whoever fed it last (`id`) | Feed your own, and yield where another has it |
| `edge` (`src/core/edge.ts`) | The edge system | Read-only |
| `lean` and the lean's part of the `BEND` uniform | The lean system (`src/core/lean.ts`) | A pack asks with `claimLean`; it never writes the uniform |
| `ctx.quality.settings` | `Quality` (`set`, `stepDown`), mutated in place | Read; follow `'quality:change'` |
| `rover.position`, `velocity`, `forward` | The rover | Read-only; use `teleport`, `addPush`, `setGrip`, `setHeld` |
| Records and medals | The activities service | `start`, `finish`, `report` |
| Each `localStorage` entry | The module that owns that key | Ask the owner (see [data-model.md](data-model.md)) |

The reason the core owns the lean is a pattern worth copying: a world's systems are updated
only while their world is shown, so a pack that wrote shared state itself could never take it
back after the visitor left. The ring system (`src/core/ring.ts`) was built the same way for
the Wheel's roll, and its header says so.

### Reduced motion

`ctx.reducedMotion` is true when the operating system asks for reduced motion or the address
has `?motion=reduced`. Every system that moves the picture reads it when it is built: the
camera cuts instead of blending and does not shake, the lean of the black hole's picture is
steady, effects are gentler, the prop kit stills its animations. The UI's root element gets
the class `is-reduced`, and the stylesheets also use the `prefers-reduced-motion` media
query. New motion must have a reduced form; test it with `?motion=reduced`. Nearly every
feature check has a group or a run for it (`calm`, `reduced`).

### Cleaning up: `dispose`

A factory must not throw, and its system must give back everything it made:

- Objects, colliders, bodies, interactables and textures. A prop set does this for what was
  placed through it (`PropSet.dispose`).
- Event subscriptions: keep the functions `ctx.events.on` returns and call them.
- What was added to shared services: a `RoverPush` (which carries its `world`), water
  bodies, interactables, notes scheduled ahead with `audio.tone`, a claim on the lean.
- A run in progress: cancel it. A held rover: release it. A rest hint of yours: give it
  back. What is fed (a readout, a loop) needs nothing: unfed, it goes.
- NOT the kit's shared materials and geometries: never dispose or mutate a cached one.

A stream layer's chunk gives back everything in its own `dispose`, and a generator that is
abandoned half way gives back what it made in a `finally` block. `ctx.worlds.unload` calls
`breakables.forget(world)` FIRST (putting a broken prop back writes into its owner's batches,
which must still exist), then releases the stream's cells of that world (`ctx.stream.park`),
then calls the systems' `dispose` in reverse order of building, then releases the ground
(`terrain.release`). A `dispose` that throws is logged and the others still run.

A pack's rules beyond that (`WorldPack` in `src/types.ts`): everything hangs under the
world's group, which it does by itself because `host.ctx.scene` IS that group; nothing at the
scene root, no lights, no fog, no change of tone mapping.

### Naming

| Thing | Pattern | Examples |
| --- | --- | --- |
| A system's factory | `createX(ctx)` | `createRover`, `createLakeZone`, `createTide` |
| A builder of a prop or a mesh | `makeX(opts)` | `makeBeaconPad`, `makePort`, `makeCardBoards` |
| A function that installs or declares several things on a host | `installX(host)`, `declareX(host)` | `installBugHunt`, `declareVillage` |
| Install names and site ids | `<world>:<thing>`; `zone:<id>` for the moon's places | `'venus:crust'`, `'zone:lake'` |
| Ids of zones, activities, roads, landforms, decks | Global: unique across all worlds. Name a thing after its place when in doubt | `'lake.sprint'` |
| Events | `<domain>:<what>` | `'rover:land'`, `'flight:phase'` |
| Storage keys | `zemanister.<what>.v1`, one entry per keeper. Two keys carry no version: `'zemanister.quality'` and `'zemanister.muted'`. A keeper with one entry per thing uses a prefix (`GHOST_KEYS.run` in `src/contract/ghost.ts`) | `'zemanister.records.v1'`, `'zemanister.tour.v1'` |
| Readout ids | The feeder's install name, or a name in its domain | `'wheel:spin'`, `'flight'` |
| Constants | Upper case, with a comment giving unit and reason | `STREAM`, `STUCK_FRAMES` |
| Console messages | Begin with `[zemanister]` | `[zemanister] world data: ...` |
| The debug handle | `window.__zemanister` | section 3 |
| The two ships, in every word a visitor reads | "the Moon lander" and "the Mars ship", and nothing else | `SHIP_NAME` in `src/world/flight/readout.ts` |

Units are metres, seconds and radians; +Y is up, north is -Z; heading 0 faces north and a
positive heading turns left (`src/types.ts`, top of the file).

**The rename.** The project was first called by another name, and the code's own names were
changed from it to `zemanister`: the debug handle, the `[zemanister]` prefix, the shader
names (`zemanisterBent`) and every storage key. `src/core/migrate.ts` is the first import of
`src/main.ts`: on the first visit after the change it moves every value kept under a key
that began with `outpost.` to the same key under `zemanister.` (unless something is already
there) and takes the old one away. So a NEW key must begin with `zemanister.`: one that began
with the old prefix would be taken away on the next load. Several of the scripts end by
failing if any key in the browser still begins with `outpost.`. What was NOT renamed: the three
environment variables of `vite.config.ts` (section 1), the `name` in `package.json`, and a
few identifiers that kept the old word for a ship (`ROCKET`, `'rocket:pad'`,
`state().rocket`, the folder `src/world/rocket/`).

**Names that may not appear.** No maker, vehicle or network of the real world is named in
anything a visitor reads, in the source or in this folder; no word in a pack or a place is
about the owner (those come from `ctx.content`). The code keeps three stated exceptions, each
ONE string that a visitor is shown as a credit, on a plaque: `PLAQUE_BODY` in
`src/world/liner/boards.ts` (the Mars ship's plaque), `LANDER_PLAQUE_BODY` in
`src/world/rocket/rocket.ts` (the Moon lander's) and the card of the plaque in the tesseract
(`src/worlds/blackhole/pack/tesseract/windows.ts`). The comment at each says that it is the
one place. The `names` group of `scripts/ships.mjs` holds the page, the source, `docs/`, every
README at the root and the built files to the rule, and lets a maker's name stand only in
the two ships' plaque bodies; it carries the list of words it searches for.

### Where to look

- `src/types.ts`: the conventions at the top, and the contract on every interface
  (`CameraApi.setScripted`, `setSubject` and `setRest` for what a set-piece may ask of the
  view; `FlightApi.busy` for who has the rover).
- `src/contract/ids.ts`, `src/worlds/index.ts`, `src/config.ts`: the import rules.
- `src/core/lean.ts` and `src/core/ring.ts`: "why the core owns it".
- `src/world/flight/index.ts`, `src/world/flight/trip.ts`: the rules of a played trip.
- `src/world/flight/portview.ts`: how one rest hint is shared.
- `src/core/migrate.ts`: the rename of the storage keys.
- `src/world/props.ts`: the kit's conventions.
- `src/core/stream/lab.ts`: the pattern for a stream layer.

---

## 8. Known limits and things to be careful with

Everything here is stated by the code itself, in the file named.

### Testing

- **No real GPU under the scripts.** Headless Chrome does not measure GPU time; a frame that
  is cheap in `scripts/perf.mjs` can still be slow on a real machine. Timings are noisy on a
  busy machine: repeat a failing run. Every script says so in its header, with what else it
  cannot see: how a thing feels in the hand, sounds, or reads on a phone.
- **`scripts/shot.mjs` exits 0 on console errors.** Only an uncaught page error or a harness
  error gives exit code 1. It is also the one script with a default URL, on port 5173.
- **Not every check has been run.** The headers of `scripts/ships.mjs` and `scripts/mark.mjs`
  say which of their parts were written and never run (section 4).
- **"Reckoned, not driven."** Many headers of the newer systems end with these words: the
  numbers were worked out and no person has driven them. Where a script sets medals or a
  tuning number from driven runs, its header says which constant is to be edited afterwards
  (`scripts/orbit.mjs`, `scripts/dock.mjs`).
- **The world data check is not part of the build.** It runs under a dev server or with
  `?debug` (`src/core/game.ts`).
- **Hand copies.** The scripts' copies of the world ids, the number of worlds, their ports
  and centres, the budgets, `STREAM`, `EDGE` and `RING` (section 4). And the shader side of three contracts:
  `src/render/bend.ts` repeats the functions of `src/contract/edge.ts`,
  `src/contract/lean.ts` and `src/contract/ring.ts` in shader code, and the plants' material
  (`src/world/life/plants/material.ts`) strains by the same lean. The contracts say these are
  kept the same by hand: change one side and you must change the other. A contract leaf also
  keeps as literals what it may not import, and `checkWorlds` fails when they drift (`STOCK`
  and the three counts of `OUTFIT` in `src/contract/outfit.ts`).
- **Comments that count worlds.** A few comments still give an older count
  (`src/config.ts`, `src/world/dress/gallery.ts`). `WORLD_IDS` has thirteen.

### The loop and the systems (`src/core/game.ts`, `src/types.ts`)

- A factory may rely only on what was installed before it. The UI is created first of all, so
  it must not touch `input`, `sky`, `terrain`, `water`, `flight`, `rover`, `cameraRig` or
  `audio` before `'ready'`. The flight, the two ships, the space and the rover's own flight
  are built before `ctx.rover`, `ctx.cameraRig` and `ctx.audio` exist: none of those is
  touched in their factories' bodies (`src/world/flight/index.ts`).
- A slot whose system failed to build stays undefined: guard the optional ones (`ctx.flight?.`).
- When the machine is too slow to keep up, the loop DROPS time (`CONFIG.physics.maxSubSteps`);
  it never runs extra steps to catch up.
- A world's systems get `update` while their world is SHOWN and `fixedUpdate` while it is
  CURRENT; a site's systems get neither while the site sleeps.
- In photo mode nothing is updated but the far-cull.
- `src/main.ts` gives `game.setTotalSteps` the number of its own `game.install` calls plus the
  home pack's `steps` (the installs of the review aids are not counted). Adding an install to
  `boot()` means raising that number, or the loading progress is off.
- The quality tier is lowered automatically only while it is not pinned. It is pinned by
  `?q=`, by a choice the visitor made earlier (it is stored), and the step-down is also off
  with `?debug` (`Game.measure`, `src/core/quality.ts`).

### Worlds, packs and sites (`src/core/worlds.ts`, `src/contract/stream.ts`)

- `ctx.worlds.load` never rejects; check the boolean. `ctx.worlds.enter` and `rover.teleport`
  refuse a world that is not loaded.
- One world builds at a time and one place builds at a time. A build that awaits something
  that never settles (another place's `ensure()`, another world's load, an event) is given up
  after `STUCK_FRAMES`.
- The first draw of a new shader program is a stall that no slicing removes. A site that is
  not eager must draw with programs its world has already compiled.
- Nothing unloads a world automatically; `unload` is for debugging, and it is refused for
  the world a ship stands on and while the flight has the rover.
- Two things are built outside the stream's budget on purpose: the solid (`exact`) layers'
  cells round the rover after a teleport, and the release of a world the rover has left.
  `ctx.stream.stats().unbudgeted` says how much of a frame that was (`src/core/stream.ts`).
- A stream layer's cell must be a pure function of the cell's seed and the layer: released
  and built again, it must look the same (`StreamCell` in `src/contract/stream.ts`). A layer
  takes every random number from `cellRandom(cell, id)` (`src/core/stream/cells.ts`), never
  from `Math.random`.
- A stream layer makes its pools and materials when the layer is created, never inside its
  first cell, so that their programs are compiled with the world and not in front of the
  visitor (`src/core/stream/pool.ts`, `src/core/stream/lab.ts`).
- Ids are global. `HOME_WORLD` is the home world; `WORLD_LIST[0]` is not (the list is in
  display order).
- Everything must stay inside `MAX_COORDINATE` (`src/worlds/layout.ts`): beyond it the
  precision of a 32-bit float makes the physics worse.

### Travel (`src/world/flight/`, `src/world/space/`, `FlightApi` in `src/types.ts`)

- There are four ways between worlds, and a system that cares must think of each: a ship's
  trip and the rover's own flight (played, and the rover is CARRIED into the new world:
  `'world:change'` has `carried: true`, no `'rover:teleport'` follows and nothing cuts), the
  wormhole (played, but the rover is placed on the far side with `rover.teleport`), and the
  map's quick trip (a placement behind a curtain).
- `ctx.flight.busy` is true while the rover is aboard a ship, while a destination is being
  chosen and during any trip: nobody else starts, pulls or takes the rover (section 7,
  "Free").
- A ship never moves while it climbs or lands: the WORLD sinks and slides in the picture
  (`Space.sink`), and its colliders, its ground and its bodies stay where they are. A system
  that reads where something of that world is drawn during a trip is off by `SUNK`
  (`src/contract/space.ts`).
- A ship moves with a rover in it only in a CARRY: `Ship.moveTo` and `rover.shift` by the
  same vector in one fixed step, with no world on show. `'rover:shift'` then says
  `by: 'carry'`; whatever follows the rover adds the vector in the handler.
- `'rover:shift'` has three kinds. `'edge'` (round a world that ends in its own curve) ends a
  run and drops a ghost's recording; `'carry'` and `'ring'` (once round the Wheel) end
  nothing. Read `by` before acting.
- Every ending of a ship's trip is one function (`conclude` in `src/world/flight/trip.ts`)
  and every way out of any trip goes through `Space.close`, which gives back everything it
  took and never throws. During a trip only `src/world/space` chooses the world on show.
- A trip's clock and picture run in `update`; what moves bodies runs in `fixedUpdate`, before
  the rover's (the flight is installed before the rover). So `update` asks and the next
  fixed step does it.
- `ctx.worlds.load(to)` is called once, by whoever begins the trip. A load that fails or is
  not done in time ends the trip on the pad it left.
- A ship is one fixed body and is never tilted; `Ship.locate` must not allocate
  (`src/contract/ship.ts`).
- The UI refuses a quick trip during a ship's trip; the map ENDS a rover's own flight.
- A run in progress is cancelled with the reason `'Boarded the rocket'` when the rover goes
  aboard a ship or lifts off (recipe 6.4).
- The Grand Tour is deliberately NOT an activity: the activities service ends a run on a
  change of world, and many places read `ctx.activities.current` to decide whether the rover
  is free. The tour keeps its own clock (`src/core/tour.ts`), and an activity may be played
  during one.

### Terrain and physics (`TerrainApi`, `PhysicsApi` in `src/types.ts`)

- `ctx.terrain.of(world)` THROWS if that ground is not built; ask `has(world)` first.
  `ensure` rejects, and only `ctx.worlds.load` should call it.
- Over a world whose ground is not built, and over a void, `heightAt` answers `NO_GROUND`.
  "Is there ground here?" is `surfaceAt(x, z) !== 'void'`.
- `ctx.terrain.size`, `radius` and `craters`, `CONFIG.world`, and the exports `ZONES`, `ROADS`
  and `BASINS` of `src/config.ts` are the MOON's. Ask `ctx.terrain.of(world)` or `WORLDS[id]`
  for another world's.
- The physics world's own gravity is the moon's. A body gets its world's gravity through a
  per-body scale; `addDynamic` sets it, and a body you create with Rapier yourself must set
  it too.
- A loose body that sinks under the ground, strays off its world or falls below its floor is
  fetched home by the physics by itself.
- The ground of a field world whose data says `craters.fresh` (the Moon, Mercury) can change
  while the game runs: a meteor digs a crater (`TerrainWorldApi.dig`). Call `dig` from a
  `fixedUpdate`, never from `update`; the caller answers for what stands there; it costs a
  few milliseconds and is not for every frame. The fresh craters are kept between visits
  (`src/world/terrain/fresh.ts`) and are never part of `craters`, which the seeded scatter
  is laid out from.

### The rover and the camera (`src/vehicle/rover.ts`, `RoverApi`, `CameraApi`)

- Physics decisions are made in `fixedUpdate`; `update` only reads the simulation and animates.
- `rover.position`, `velocity` and `forward` are read-only.
- A steady side push below the tyres' grip does nothing: the tyres cancel it every step
  (`RoverPush`). A push's `sample` must not allocate, and must depend on nothing but its
  arguments and state that is stepped elsewhere.
- Whoever holds the rover (`setHeld`) must release it. Whoever sets it weightless
  (`setWeightless`) owns the bounds: the fall, the range and the recall are suspended.
- Weightlessness ends by itself on anything that places the rover and on `'world:change'`.
- What differs between worlds is not in `src/vehicle/tuning.ts` but in each world's `feel`
  and `gravity`.
- The carry round a world's edge is NOT a teleport: `'rover:shift'` is emitted, never
  `'rover:teleport'`. Whatever follows the rover adds the vector in the handler, not on its
  next update. The same holds for a carry round the Wheel and for one with a ship.
- A scripted camera shot avoids nothing: keep it out of the ground and of structures
  yourself, and never aim it straight up or down.
- The rig keeps ONE rest hint and drops it whenever the rover is placed (section 7, "What is
  fed every frame").
- With the cockpit view chosen, `cameraRig.seated` says whether THIS frame is drawn from the
  seat: the seat stands down while something else has the camera, while the rover is put
  away or on its roof, where something solid, the ground or water is in the head's place,
  and for the runs named in `SEAT.outside` (`src/contract/seat.ts`). A system that places
  something by the view must work from both views; `cameraRig.away` stays false from the
  seat.
- The objects the rig's and the seat's `debug` hand out are reused: read them, do not keep
  them.
- `edge` is last frame's until the edge system has had its turn, which is after the rover
  and the camera (`src/core/edge.ts`).

### Drawing (`src/core/farcull.ts`, `src/render/bend.ts`, `src/contract/lean.ts`)

- The far-cull hides a thing through its layer mask, never through `visible`: that flag
  belongs to its owner. A subtree opts out with `userData.selfCulled = true`.
- A hand-written shader that draws something of the world must join the bend (`BEND_UNIFORM`,
  `BEND_PARS`, `zemanisterBent`), or it will not follow a world that ends in its own curve,
  nor be rolled on the Wheel. What such a shader reckons from where a thing STANDS (its fog
  depth, for one) is its own to unroll: that is why the Wheel's fog starts beyond the ring's
  length (`src/worlds/wheel/sky.ts`).
- On the Wheel nearly nothing is drawn where it stands. Whatever judges a thing by where it
  is drawn, or measures near an end of the strip, uses the helpers of `src/contract/ring.ts`
  (they answer as on flat land wherever no ring is on show). While a ring is on show
  `src/core/ring.ts` stands in for three's two tests of what is in view. Nothing solid stands
  within `RING.clear` of an end, and nothing the lens's probe avoids within `RING.stand`.
- The lean leaves alone what is drawn close to the rover; the stated price is that a lamp
  straightens as the rover comes up to it.

### Breakable props (`src/core/breakables.ts`, `BreakableDef` in `src/types.ts`)

- A prop gives way BEFORE the rover touches it: the service looks ahead of the hull every
  fixed step, so the rover is not stopped by it. Only if that look-ahead misses is the
  contact itself caught, one step later.
- Broken props come back by themselves out of sight, and at once when the visitor changes
  worlds, fast-travels or starts an activity where they lie.
- A piece handed over by `shatter` stands in WORLD space with its origin near its middle;
  returning an empty array declines the break, and the prop is not asked again.

### Activities and interface (`ActivitiesApi`, `GameEvents`)

- One run at a time: `start` replaces a run in progress.
- A chained run (a flying lap) needs `finish` and the next `start` IN THE SAME STEP.
- While a countdown runs nothing is focused, so the interact key does nothing.
- A notice sent during a cinematic is dropped, not queued.
- `'ui:readout'` must be fed every frame while it should show, and there is one readout at a
  time (recipe 6.9).
- `FlightApi.launch()` with no destination is deprecated: name the destination.
- "Clear records" in the interface (`ctx.activities.clearRecords()`) also drops every kept
  ghost and forgets the kept craters of every world.

### What is kept in the browser (see [data-model.md](data-model.md) for the keys)

- Every store reads on first use and never throws: where storage is full or forbidden, what
  would be kept lasts for the visit.
- A URL parameter that says "for this visit" never writes to a store (section 2).
- What is WANTED and what is WORN or SHOWN are kept apart where something is earned: the
  outfit keeps the visitor's choice and works out what is worn from the passport on every
  read (`src/core/outfit.ts`), so emptying the passport undresses the rover.
- A kept ghost is tied to its course (`ActivityDef.ghost.course`) and to the rover's tuning
  (`GHOST.epoch`): raise the one that changed, or old ghosts replay a run that can no longer
  be driven.

### Where to look

- `src/types.ts`: most of the limits above are the comments on its interfaces.
- `src/core/worlds.ts`, `src/core/stream.ts`, `src/core/edge.ts`, `src/core/lean.ts`,
  `src/core/ring.ts`, `src/core/farcull.ts`, `src/core/breakables.ts`: the header of each.
- `src/world/flight/index.ts`, `src/world/flight/trip.ts`, `src/contract/space.ts`,
  `src/contract/ship.ts`: travel.
- `src/vehicle/rover.ts`, `src/vehicle/tuning.ts`: the rover's header and the tuning's.
- The header of each script under `scripts/`: what it cannot measure.
