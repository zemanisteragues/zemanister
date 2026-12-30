# Flows: how it behaves over time

This document describes the running game as flows: what happens, in what order, and which function or event carries each step. Every statement was read from the code, and files are named by their path from the repository root.

It does not repeat what the other documents hold:

- [architecture](architecture.md): the stack, the folders, the game context, the systems and their interfaces.
- [data model](data-model.md): the shapes of the data, what is saved in the browser, the catalogue of events.
- [data flow](data-flow.md): who hands what to whom.
- [worlds](worlds.md): the thirteen worlds one by one.
- [development](development.md): running, testing, the debug API, every URL parameter, recipes.

Tuning numbers change often, so this document names the constant and its file instead of quoting a value.

## How to read this document

### Terms

| Term | Meaning |
| --- | --- |
| System | An object with optional `fixedUpdate(dt)`, `update(dt, elapsed)` and `dispose()` (`System` in `src/types.ts`). The game keeps all of them in one ordered list. |
| Context, `ctx` | The `GameContext` handed to every system: the renderer, the scene, the event bus, the services and the other systems. |
| Event bus | `ctx.events`, an `EventBus` (`src/core/events.ts`). It is synchronous: handlers run inside `emit`, in the order they subscribed; a handler that throws is logged and the rest still run. |
| Fixed step | One step of the simulation, always `CONFIG.physics.fixedDt` seconds long (`src/config.ts`). |
| Frame | One call of the browser's `requestAnimationFrame`: zero or more fixed steps, one update, one draw. |
| World | One of the thirteen worlds. `ctx.worlds.current` is the world the rover is on; `ctx.worlds.shown` is the world that is drawn, or null in the open space of a trip. They differ only during a trip between worlds. |
| Pack | A world's code (`WorldPack`). The home pack loads with `src/main.ts`. Other packs load on demand. |
| Zone, place | A named disc on a world (`ZoneDef`). `ctx.state.zone` is the zone the rover is in. |
| Port | The zone where a world's pad stands (`WorldDef.port`). A ship stands on the pad and the launch plate lies beside it. |
| Site | A place as the loader sees it: declared by its pack, built when it is needed, asleep while the rover is far (`SiteDef`, `SiteHandle` in `src/contract/stream.ts`). |
| Interactable | Something the rover can drive up to: a trigger circle with a prompt and, optionally, a card (`Interactable` in `src/types.ts`). |
| Curtain | A full-screen fade drawn by the cinematic layer (`src/ui/cinematic.ts`), asked for with `'cine:fade'`. Whoever draws it lifts it. |
| Cinematic | A directed sequence: the game keeps running, the HUD (the always-on overlay) makes way for letterbox bars, and the visitor does not drive. `ctx.state.cinematic` is true for its length. One is left, and only behind a URL parameter: the black hole's finale as it was first built (section 11). |
| Played | The rule for everything else that is staged: nothing is hidden, held for long or skipped; the HUD stays up and the view and the controls are the visitor's. A trip between worlds, the wormhole's passage, the fall into the black hole, the wave and a meteor shower are all played. |
| Ship | The Moon lander (`src/world/rocket/`, id `lander`) or the Mars ship (`src/world/liner/`, id `liner`): a hull with rooms that the rover drives into (`Ship` in `src/contract/ship.ts`). |
| Trip | A journey between two worlds by ship or by the rover flying itself (`FlightWay`: `ship` or `rover`). |
| Quick trip | Fast travel from the map or the pause menu, behind a curtain, with no ship. |
| Readout | The one standing panel of the HUD (`'ui:readout'`). Whoever shows it feeds it every frame; unfed, it goes by itself. |
| Rest | A hint to the chase view of where to rest while nobody drags it (`CameraApi.setRest`). A drag wins, and the rig drops the hint whenever the rover is placed. |

### Diagram conventions

- **Sequence diagrams** read top to bottom. Each box across the top is a module or a system. A solid arrow is a call or an event delivered at once; a dashed arrow is a result that comes back later. Mermaid does not allow a colon inside a message, so an event such as `'world:change'` is written `world change` in a diagram; the prose under each diagram gives the exact names.
- **State diagrams** show the states one thing can be in. An arrow is a transition, labelled with what causes it. The filled dot is where it starts.
- One **flowchart** (the frame) uses boxes for steps and a diamond for a decision.

### The flags every flow consults

Most "may this happen now" questions are answered from seven booleans in `ctx.state` (`GameState` in `src/types.ts`), one on the worlds service and one on the flight.

| Flag | Set by | Meaning while true |
| --- | --- | --- |
| `state.started` | the game, on `'start'` | The visitor pressed Start. Before it, driving input is neutral and nothing announces itself. |
| `state.paused` | the game, on `'pause'` | No fixed steps and no updates run (see section 2). |
| `state.inputLocked` | the interface (`syncBlocking` in `src/ui/index.ts`) | A dialog, the page view, photo mode, a quick trip's curtain or the college welcome owns the input. |
| `state.cinematic` | the director of a cinematic (the finale, where it is still directed) | Input is neutral, nothing is focused, no dialog opens, presses become `'cine:skip'`. A trip between worlds never sets it. |
| `state.transit` | the interface, for a quick trip behind its curtain | Nothing opens, goes aboard a ship, starts a cinematic or moves the rover. |
| `state.photo` | photo mode (`src/ui/photo.ts`) | The game is paused and the camera is a free orbit. |
| `state.inspecting` | the workshop on Ceres (section 10) | The picture shows the engine's own workings, so the frame-rate watchdogs do not judge the frames. The game clears it on `'world:change'`. |
| `ctx.worlds.travelling` | the space between the worlds (`Space.open` and `Space.close`, `src/world/space/index.ts`) | A trip is off the ground: from a ship's lift-off, or from the moment a rover that flies itself is a trip, until it is down. The sky, the audio, the passport and the interface treat the worlds as "between owners", and the zone on record stands still. |
| `ctx.flight.busy` | the flight (`src/world/flight/index.ts`) | The rover is on or in a ship, a destination is being chosen, or a trip of either kind is under way: nobody else starts, pulls or takes the rover. |

## 1. Start-up as the visitor sees it

### What the visitor sees

1. **A loading card.** `index.html` ships the canvas (`#scene`) and a static card (`#boot`, `data-state="loading"`) with its own inline styles, so something is painted before the script bundle has arrived.
2. **Progress on that card.** The interface is the first system created after the game itself, and it adopts the card (`createStartScreen` in `src/ui/start.ts`). Each build step then reports a share done and a short label through `'load:progress'`.
3. **The start screen.** When the world is built and has drawn its first frames the card shows a Start button. Behind it the world is already running: the camera drifts in a slow, wide arc (the rig's `establish` mode).
4. **The first driven frame.** On Start the card fades, the HUD appears, the camera sweeps down behind the rover and the sound is unlocked.

### The order of the work

The launcher in `src/entry.ts` handles ordinary `?view=page` links before importing the game. The diagram follows a game visit through the Start press.

```mermaid
sequenceDiagram
  participant Page as index.html
  participant Main as main.ts boot
  participant Game as Game
  participant UI as Interface
  participant World as Systems and home pack
  Page->>Page: entry.ts starts loadEngine() when WebGL 2 is available
  Page->>Main: import main.ts with the loading card already painted
  Main->>Main: migrate moves what was kept under the old names
  Main->>Main: adoptCollegeLink(params)
  Main->>Main: begin loadFonts()
  Main->>Game: Game.createRenderer(canvas)
  Game-->>Main: renderer
  par create the game
    Main->>Game: Game.create(renderer, params)
    Game->>Game: Physics.create awaits the shared engine promise
    Game-->>Main: scene, physics, services, context
  and prepare the Moon
    Main->>World: prepareHomeTerrain(renderer)
    World-->>Main: field and surface
  end
  Main->>UI: createUI(ctx)
  UI->>Page: adopt the loading card
  Main->>Main: await fonts
  loop each build step
    Main->>Game: game.install(name, label, factory)
    Game->>UI: load progress (share done, label)
    Game->>World: factory(ctx)
    opt after water and before flight
      Main->>Game: game.setPipeline(pipeline)
      opt KHR_parallel_shader_compile available
        Main->>Game: start pipeline.prewarm(ctx.scene) without waiting
      end
    end
    opt after flight and before rover
      Main->>Game: game.home(MOON_PACK)
    end
  end
  Main->>Game: register tools after the tour
  opt a zone parameter or the college link
    Main->>World: startAt loads that world and builds the place
  end
  Main->>Game: game.start()
  Game->>Game: warm the full scene and draw the first frames
  Game->>UI: ready
  UI->>Page: Start button offered
  Page->>UI: click, Enter or Space
  UI->>Game: start
```

Step by step, in `src/main.ts`:

1. The file's first import is `src/core/migrate.ts`, which runs as it is loaded, before anything reads the browser's storage: every value kept under a key that begins with `outpost.` is moved to the same key beginning with `zemanister.`, unless something is already kept there. It never throws.
2. `adoptCollegeLink(params)` reads the address before the game exists (see "The college link" below).
3. `Game.createRenderer` installs the bend and creates the WebGL renderer. Then `Game.create` builds the context, including the scene, camera, physics and core services, and adds `activities` and `passport`. In parallel, `prepareHomeTerrain` builds the Moon’s grid and tiles in short slices. If any of these steps fails, `showUnsupported` opens the written page with the reason.
4. `game.add('ui', createUI(ctx))`. The interface must not touch the rover, the camera, the input or the audio before `'ready'`: they do not exist yet.
5. `boot` waits for the font loads started before renderer creation, with a timeout, because in-world text is drawn to canvases.
6. The shared systems are installed in a fixed order: `input`, `sky`, `terrain`, `water`, `flight`, then the home world's pack (`game.home(MOON_PACK)`), then `rover`, `camera`, `edge`, `lean`, `ring`, `audio`, `ghosts`, `companion`, `mark`, `outfit`, `tour`. Each `game.install` emits `'load:progress'` and yields for input and paint after `PAINT_EVERY`, so the card repaints on a slow machine. A factory that throws is logged, its name goes into `game.failures`, and the boot goes on without it.
7. After water, `boot` creates the pipeline with `createPostFX(ctx)` and calls `game.setPipeline(pipeline)`. With `KHR_parallel_shader_compile`, the browser can link the sky, water and terrain shaders while the game builds the ships and places. The first frame still warms the complete scene.
8. The flight's factory is handed everything it flies, made in the same call (`FlightKit` in `src/contract/ship.ts`): the Moon lander (`makeLander`), the Mars ship (`makeLiner`), the space between the worlds (`createSpace`), the smoke and dust of a pad (`createPadEffects`) and the factory of the rover's own flight (`createSolo`). The lander is built whole at boot; nothing of the Mars ship is built by the call.
9. The start-up parameters that `boot` reads itself are applied: the start zone (`?zone`, or the college link's), `?cam` and `?mute` (table below).
10. `game.start()` adds the last three systems (`interactions`, `breakables`, `farcull`) and starts the frame loop.
11. After its first few frames, which compile the shaders, the game sets `ready`, emits `'load:progress'` with the label `Ready`, then `'ready'`.
12. The interface's `onReady` shows the Start button (`StartScreen.setReady`) and gives it the focus.

### The start screen's states

The following diagram shows the states of the screen between page load and driving.

```mermaid
stateDiagram-v2
  state "Loading card" as loading
  state "Start screen with the Start button" as ready
  state "College welcome dialog" as welcome
  state "Driving with the HUD up" as driving
  [*] --> loading
  loading --> ready : ready event on an ordinary visit
  loading --> welcome : ready event on the college link
  loading --> driving : ready event with the autostart parameter
  ready --> driving : start event
  welcome --> driving : start event
  driving --> [*]
```

### What `'start'` sets off

`requestStart` (`src/ui/index.ts`) emits `'start'` for a click on the button, or for Enter or Space pressed anywhere but on another control. Its listeners:

| Listener | File | What it does |
| --- | --- | --- |
| the game | `src/core/game.ts` (`bind`) | `state.started = true` |
| the interface | `src/ui/index.ts` (`onStart`) | The card leaves (`StartScreen.leave`), the HUD shows, a line is spoken for screen readers, and the place's banner follows a moment later. |
| the touch controls | `src/input/touch.ts` | `sync()`: the on-screen controls appear if touch is the device in use. |
| the camera rig | `src/core/camera.ts` | `playIntro()`: a sweep of `INTRO_SECONDS` from the establishing view to the chase view. It is a cut with reduced motion, with `?autostart`, or when the framed place and the rover are not on the same world. |
| the audio | `src/audio/audio.ts` | `unlock()`: from this gesture on the audio may exist (a browser allows sound only after one). Unless the visit is muted, the audio graph is built and the place's chime plays after `WELCOME_DELAY`; the score's held notes come up after `START_REST` (section 3). |
| the planting | `src/world/mark.ts` (`greet`) | The visit is noted (`marks.visit`). A visitor who comes back to something planted after long enough is told, a little later, how it has grown (section 10). |

Handlers run in the order they subscribed, which is the order these listeners were created in: the game, the interface, the touch controls (they belong to the input system), one place of the home pack (`src/world/zones/landing.ts` flashes its marquee), the camera rig, the audio, the planting.

In the frames that follow, the companion appears beside the rover and, on a visit that starts on the home world, the passport stamps that world (section 11).

### What the URL can change

Only the parameters that change the start-up are listed; [development](development.md) has all of them.

| Parameter | Read in | Effect on start-up |
| --- | --- | --- |
| `?autostart=1` | `src/core/game.ts` | `'start'` is emitted right after `'ready'`: no start screen, no college welcome, no camera sweep. |
| `?for=college` or `#college` | `src/core/college.ts` | The college link, below. |
| `?zone=<place>` | `src/main.ts` (`startAt`) | The visit starts at that place. Its world is loaded, the place built and the dressing round it warmed, all behind the loading card. An unknown id or a failed load is logged and ignored. |
| `?view=page` | `src/ui/index.ts` | The page view opens at once (`openPage('load')`). The world still boots behind it, paused, and is not drawn once it is ready. |
| `?mute=1` | `src/main.ts` | `ctx.audio.setMuted(true)` before the loop starts. |
| `?q=low`, `medium` or `high` | `src/core/quality.ts` | Pins the quality tier (section 12). |
| `?motion=reduced` | `src/core/game.ts` | Sets `ctx.reducedMotion`, as the system setting does. |
| `?rocket=<count>` | `src/world/flight/index.ts` | The Moon lander starts with that many sections stacked, for this visit only. |
| `?skip=<names>` | `src/core/game.ts` | The named systems or places are not built (never one that fills a slot of the context). `?skip=tour` leaves the Grand Tour out. |
| `?cam=yaw,pitch,distance` | `src/main.ts` | Pins the camera (a test view). |

### The college link

`?for=college` (or the fragment `#college`) marks the visitor as an admissions reader. There is no setting and nothing is stored: the link is the whole of it (`src/core/college.ts`).

1. `adoptCollegeLink` writes `for=college` into the parameters and, unless the address says otherwise, sets `rocket` to the full count of sections, so the visit starts with the Moon lander whole. Only then does a ship stand on any pad but the home world's.
2. `boot` uses `COLLEGE_ZONE` as the start zone when no `?zone` is given, so `startAt` loads Ceres behind the loading card and the Moon is never seen.
3. The teleport onto Ceres changes world. The flight hears `'world:change'`, and because the lander is whole it stands the Mars ship on Ceres's pad (`settle`, then `'rocket:pad'`).
4. On `'ready'` the interface does not show the Start button on the card. The card leaves and `createCollegeWelcome` (`src/ui/college.ts`) shows a dialog with the welcome words from the content (`content.college.welcome`), what is applied for, the owner's badge, the control hints and the Start button. Where the reader's checklist has something to count, one more line says what its marker in the HUD is. If Ceres failed to load, the dialog says that the visit starts on the home world instead.
5. The welcome locks the input (`state.inputLocked`) but does not pause: the world runs behind it as behind the start screen. A pad's A or Start, Enter, Space or the button start the visit.
6. For the rest of the visit `isCollegeVisit(ctx.params)` is true. The page view leads with the Application block (`applicationBlock`), also when the 3D world could not start (`isCollegeLink`), and Ceres counts the cards the reader has seen (section 11).

### Where to look

- `index.html`: the canvas and the static loading card.
- `src/main.ts`: `boot`, `loadFonts`, `startAt`. `src/core/migrate.ts`: the move of the stored keys.
- `src/core/game.ts`: `Game.create`, `install`, `home`, `start`, the `ready` test in `frame`.
- `src/ui/start.ts`: the loading card and the start screen.
- `src/ui/index.ts`: `onReady`, `onStart`, `requestStart`, `showUnsupported`.
- `src/core/college.ts`, `src/ui/college.ts`: the college link and its welcome.

## 2. The main loop

### One frame

`Game.frame` (`src/core/game.ts`) is called by `requestAnimationFrame`. The time since the last frame is clamped, so a stall never produces one huge step.

The following flowchart shows what one frame does.

```mermaid
flowchart TD
  raf["requestAnimationFrame calls frame(now)"] --> tick["stream.tick(now): background building inside its budget"]
  tick --> wframe["worlds.frame(): which places are awake, which is built next"]
  wframe --> input["input.sample(dt) if running"]
  input --> paused{"ctx.state.paused?"}
  paused -->|"no"| steps["fixed steps: every system's fixedUpdate, then physics.step"]
  steps --> sync["physics.sync(alpha): drawn poses between the last two steps"]
  sync --> upd["updateAll(dt): every system's update"]
  paused -->|"yes, a test asked for steps"| manual["the counted steps and one update"]
  paused -->|"yes, photo mode"| cull["the far-cull's update only"]
  paused -->|"yes, otherwise"| idle["nothing is stepped"]
  upd --> draw["upload draw if one is due, then render"]
  manual --> draw
  cull --> draw
  idle --> draw
  draw --> first["after the first frames: ready"]
  first --> measure["measure(dt): the frame-rate watchdog"]
```

**Frame against fixed step.** The frame's time is added to an accumulator. While the accumulator holds at least one `CONFIG.physics.fixedDt`, a fixed step runs, up to `CONFIG.physics.maxSubSteps` per frame; what is left beyond that is dropped, so a slow machine loses time instead of spiralling. One fixed step (`fixedStep`) calls every system's `fixedUpdate` in list order and then `physics.step`. After the steps, `physics.sync` is given the left-over share of a step and interpolates every tracked body between its last two poses: what is drawn, and what `rover.position` reports, is that interpolated pose. Then `updateAll` calls every system's `update` once.

**Drawing.** If a world or a place under construction has an upload draw waiting, it is made first (`worlds.beforeDraw`). Then the frame is drawn through the post-processing pipeline, or directly by the renderer when there is none. The draw is skipped while the page view hides the canvas, except for the first frames, which `ready` waits for.

**Faults.** A system that throws in `update` or `fixedUpdate` does not stop the frame (`Game.fault`). The first throw is logged and recorded in `game.failures`. A world's or a place's system that throws three times is left out from then on; the game's own systems are always kept. A world's system that owns the bounds of a floating rover (the wormhole, the dock, the tesseract) therefore lets nothing throw out of its own steps: left out, it would leave a rover adrift with no net.

### The order systems run in

The list is built once, at boot, and both `fixedUpdate` and `update` walk it in this order.

| Order | Name | Added by | Why there |
| --- | --- | --- | --- |
| 1 | `activities` | `Game.create` | A run's clock has ticked before the places read it in their own step. |
| 2 | `passport` | `Game.create` | It reads where the rover stood at the end of the last frame. |
| 3 | `ui` | `boot` | Adopt the loading card before the system installs begin. |
| 4 | `input` | `boot` | Before the rover: a dialog that locked the input must not leave one more step of throttle. |
| 5 to 7 | `sky`, `terrain`, `water` | `boot` | Terrain attaches the prepared tiles and collider and uploads the textures. |
| 8 | `flight` | `boot` | Before the places, which ask it how far the lander is built, and before the rover: what a ship, a lift or a burn does to the rover is done before the rover's own step. It belongs to no world. |
| 9 | the worlds' block | `game.home`, then `place` for each loaded world | The home pack's systems, then those of every world loaded later, each world's in the order its pack named them. |
| 10 | `rover` | `boot` | After the worlds' block: a place's step and update come before the rover's. |
| 11 | `camera` | `boot` | Reads the rover. |
| 12 | `edge` | `boot` | Reads the rover and the camera. |
| 13 | `lean` | `boot` | After the edge, whose shader array it shares. |
| 14 | `ring` | `boot` | After the lean, whose shader array it shares: whether the world in the picture is a ring, and the roll it is drawn with (section 8). |
| 15 | `audio` | `boot` | |
| 16 | `ghosts` | `boot` | After the rover, whose pose it records at the run's clock, and the camera, which it keeps clear of. |
| 17 | `companion` | `boot` | After what it follows, looks through and chirps with. |
| 18 | `mark` | `boot` | After the rover it watches, the audio it plays through and the companion that cheers a planting. |
| 19 | `outfit` | `boot` | After the rover it dresses. |
| 20 | `tour` | `boot` | After the rover it watches and the audio it sounds through. |
| 21 | `route`, `demos`, `album`, `garage`, `studio`, `weather`, `hunt` | `boot` | Register the tools. Project demos and the journal, garage and studio panels load when opened. |
| 22 | review aids | `boot` | Imported only with their URL parameters. |
| 23 | `interactions` | `game.start` | After the rover and the places. |
| 24 | `breakables` | `game.start` | Looks ahead of the rover for the step about to run. |
| 25 | `farcull` | `game.start` | Last: it reads the camera where the rig has just put it. |

The flight is one entry that steps several things in a fixed order of its own (`fixedUpdate` in `src/world/flight/index.ts`): first the net (the rover is found, and a trip puts one that is outside its ship back on a deck), then the trip, the push on a rover aboard, the two ships' own steps (lifts, what lies loose) and the rover's own flight. Each part runs in a `try` of its own.

Two gates apply to systems that belong to a world (their `Entry` carries `world`, and for a place's systems `site`):

- `fixedUpdate` runs only while that world is `ctx.worlds.current` (as it was when the frame began); `update` runs only while it is `ctx.worlds.shown`. In the open space of a trip no world is on show, so no world's systems are updated there, while the systems of the world the rover still counts as being on go on being stepped. The destination's are stepped once the rover has been carried to it, and updated from the moment its ground shows in the landing, before the ship is down.
- A place's systems run only while the place is awake (`Site.awake`, decided once a frame in `worlds.frame`). A place can be awake only once its build has ended (state `ready` or `failed`) and while its world is the current or the shown one. It then is awake while the rover is within the place's radius plus its `wake` distance (a `wake` of 0 never sleeps), or while one of its activities is running. While a world is only on show, the distance is measured from its pad instead of from the rover.

### What pauses and what does not

In a visit, only the interface pauses the game. `syncBlocking` (`src/ui/index.ts`) works out who owns the screen and emits `'pause'` when the answer changes; the game's `bind` copies it into `state.paused`.

| Situation | `paused` | `inputLocked` | Steps and updates | Drawn |
| --- | --- | --- | --- | --- |
| Start screen | no | no | run; driving input is neutral because `started` is false | yes |
| College welcome | no | yes | run | yes |
| Driving | no | no | run | yes |
| A dialog (pause, map, records, chooser, passport) | yes | yes | none | yes, still |
| The page view | yes | yes | none | no: the canvas is hidden |
| Photo mode | yes | yes | only the far-cull's `update`, so what is hidden far off follows the camera | yes |
| A trip between worlds, by ship or by the rover itself | no | no | run: it is played, and a dialog pauses it like the rest of the game | yes |
| The wormhole's passage, the fall into the black hole, the wave, a meteor shower | no | no | run: they are played | yes |
| A cinematic (the directed finale) | no | no | run; `state.cinematic` makes the input neutral | yes |
| A quick trip's curtain, until the rover has been moved | yes | yes | none | yes, behind the curtain |
| A quick trip's curtain, after the rover has been moved | no | yes | run, so camera, sky and sound find the new place | yes, behind the curtain |

What goes on whatever the pause says:

- `stream.tick` and `worlds.frame`: background building has its turn every frame, so a world loads behind a pause too. The stream has two allowances (`allowance` in `src/core/stream.ts`): the driving one (`STREAM.budget`) whenever the game runs and no curtain is up, which includes a played trip and a world that loads meanwhile, and the larger one (`STREAM.curtainBudget`) before the start, behind a pause, during a cinematic, behind a quick trip's curtain and while a spot is being warmed.
- The draw, and any upload draw that is due.
- The gamepads: the input system polls them from a frame callback of its own while the pause lasts (`pollWhilePaused` in `src/input/input.ts`), so Start on a pad can resume.
- The interface's own timers and the curtain's fades, which run on the wall clock.
- Photo mode's own frame callback, which hands the view to the camera rig every frame (section 11).

What the pause changes elsewhere: the input settles its axes to neutral at once (`settle`), the audio fades the world's sound out and stops scheduled notes, and the frame-rate watchdog stands down. Every clock that is counted in `update` or `fixedUpdate` stands with it: a trip's, a passage's, a run's, the Grand Tour's.

### Who owns the screen

The following diagram shows the owners of the screen as the interface tracks them (`flags` in `src/ui/index.ts`).

```mermaid
stateDiagram-v2
  state "Start screen or college welcome" as startscreen
  state "World, the visitor drives" as world
  state "Dialog" as dialog
  state "Page view" as page
  state "Photo mode" as photo
  state "Cinematic, the directed finale" as cine
  state "Quick trip curtain" as transit
  [*] --> startscreen
  startscreen --> world : start event
  startscreen --> page : openPage
  page --> startscreen : closePage before the start
  world --> dialog : openDialog
  dialog --> dialog : another dialog, or a step back
  dialog --> world : closeDialog
  world --> page : openPage
  dialog --> page : openPage
  page --> world : closePage
  world --> photo : photo open
  photo --> world : photo close
  world --> cine : cine begin event
  cine --> world : cine end event
  world --> transit : travel through the curtain
  dialog --> transit : travel from the map or the menu
  transit --> world : curtain lifted
```

A trip between worlds is not an owner: the world owns the screen for the whole of it, with the HUD up. Escape always steps back one level: out of a question a dialog is asking or to the dialog this one was opened from (`stepBack`), out of the page view (`closePage`), to the world. The interface keeps the trail of dialogs under the one on show and returns the focus to the control that opened it.

### Where to look

- `src/core/game.ts`: `frame`, `fixedStep`, `updateAll`, `fault`, `measure`, `place`.
- `src/core/worlds.ts`: `frame` (who is awake), `Entry`.
- `src/core/stream.ts`: `tick`, `allowance`.
- `src/world/flight/index.ts`: the flight's own order inside its `fixedUpdate` and `update`.
- `src/ui/index.ts`: `syncBlocking`, `openDialog`, `closeDialog`, `stepBack`.
- `src/input/input.ts`: `isLive`, `settle`, `pollWhilePaused`.

## 3. Driving

### From a key press to the rover moving

The following diagram shows one held key and one tapped key travelling through the systems.

```mermaid
sequenceDiagram
  participant Dev as Input devices
  participant Input as Input system
  participant Bus as Event bus
  participant Rover as Rover
  participant Phys as Physics
  participant Cam as Camera rig
  participant Rest as HUD, audio, companion
  Dev->>Input: key down, the held key is tracked
  Input->>Input: sample ramps the axes and composes ControlState
  Rover->>Input: fixedUpdate reads ctx.input.state
  Rover->>Phys: steering, engine force and brakes per wheel, pushes
  Rover->>Phys: vehicle.updateVehicle(dt)
  Phys->>Phys: physics.step(fixed)
  Phys->>Rover: sync interpolates the drawn pose
  Rover->>Rover: update animates the wheels, the body and the dust
  Cam->>Rover: update reads position, heading and speed
  Cam->>Cam: the chase orbit is placed behind the heading
  Dev->>Input: the hop key goes down
  Input->>Bus: action hop
  Bus->>Rover: the hop is buffered for the next fixed step
  Rover->>Bus: rover hop
  Bus->>Rest: the hop sound, the companion flips
```

**Two kinds of input.** The input system's `sample` reads continuous axes (`throttle`, `steer`, `brake`, `boost`, `hop`) once per running frame before physics. A gamepad press can pause the game at this point, so the loop checks again before stepping. Discrete actions are emitted straight from the DOM event that caused them (the gamepad, which has no events, from its poll), as `'action:hop'`, `'action:reset'`, `'action:interact'`, `'action:ping'`, `'action:mute'`, `'action:pause'`, `'action:photo'` and `'action:view'`.

**Three devices, one state.** `createInput` (`src/input/input.ts`) sums the keyboard's, the gamepad's and the touch controls' axes and clamps them (`compose`). The keyboard maps physical key positions (`HOLD_KEYS` and `ACTION_KEYS` in `src/input/keyboard.ts`) and ramps its axes, so a tap is a nudge and a hold reaches full lock. The gamepad uses the standard layout (`mapGamepad`, `PAD_ACTIONS` in `src/input/gamepad.ts`). The touch controls are a stick and four buttons (`src/input/touch.ts`).

**When input counts.** `isLive()` is true only when the visit has started and the game is not paused, not input-locked and not in a cinematic. Otherwise the axes are neutral and every action but pause, mute and photo is dropped. During a cinematic, hop, interact and pause send `'cine:skip'` instead. While a dialog owns the input, directions steer the dialog: `'ui:nav'`, and from the pad `'ui:accept'` and `'ui:back'`. Input is live through every played set piece: a trip, a passage and a fall act on the rover with pushes and with the float's numbers, never by taking the input away.

**The rover's fixed step.** `fixedUpdate` in `src/vehicle/rover.ts` is where every physical decision is made; `update` only reads the simulation and animates. Three cases end the step early: a rover that is put away (stowed) is not stepped at all, one that is being stood back up is only carried along its righting arc (`stepRecovery`), and a weightless one runs `stepWeightless` in place of everything below. Otherwise, in order, one step:

1. Reads the body's pose and velocity (`readBody`).
2. `checkLimits`: is the rover out of range, under the ground or off the world (section 8)? A recall ends the step here.
3. If any part is under a water surface, `stepWater`: buoyancy, drag, paddles and rudder.
4. Steering: the lock shrinks with speed so the request never exceeds what the tyres can hold (`feel.lateralAccel`).
5. `updateBoost`, then the drive and brake accelerations from the throttle.
6. Sets the engine force, brake and grip of each wheel, applies the pushes (`applyPushes`), and solves the ray-cast vehicle (`vehicle.updateVehicle`).
7. Reads what the wheels found: contacts, ground normal, slip. With no wheel down, thick air and steering in the air act here (`stepAir`).
8. On worlds that put a fallen rover back where it stood, notes a safe spot (`noteSafe`). Then the test for a rover that is hung up or wedged: when it has lasted long enough, `recall('stranded')` ends the step (section 8).
9. Assists: holding still on a slope, the landing (`land`), self-righting in the air, a cap on tumbling, a yaw assist.
10. The hop, if one is buffered.
11. Standing back up, if it lies on its side and is still.
12. Last, the carry: round a world that ends in its own curve, or round a ring (section 8).

### Hop, boost, brake, reset

In this document, as in the rover's code, `T` stands for `TUNING` in `src/vehicle/tuning.ts`.

| Control | Carried by | What happens |
| --- | --- | --- |
| Hop | `'action:hop'`, then `hop()` | The press is buffered (`T.hop.buffer`). In the next fixed steps, if the cooldown is over and the rover is upright, it hops when the wheels touched ground recently enough (`T.hop.coyote`): an upward impulse sized to reach `feel.hopApex` under that world's gravity. Afloat, the same press is a `leap()` out of the water. A rover that is held, put away or weightless does not buffer the press at all. The rover emits `'rover:hop'`. Any landing after real time in the air and with enough impact, a hop's included, emits `'rover:land'` with the impact speed (`land`). |
| Boost | `ControlState.boost`, `updateBoost` | Active only while the control is held with forward throttle and no handbrake. It drains a reserve (`boostEnergy`), raises the top speed and the acceleration (`feel.boostSpeed`, `feel.boostAccel`), and refills after a delay. An emptied reserve re-arms only once the control is let go. `'rover:boost'` tells the HUD, the camera (a wider field of view) and the audio. |
| Brake | `ControlState.brake` | The handbrake: the rear wheels lock with low grip (`feel.handbrakeSlip`) so the tail steps out, while the fronts keep pulling. Throttle against the direction of travel is the service brake (`feel.brake`, or the rover's own rate where a world names none). With no throttle the rover coasts, and when it is all but at rest a parking brake holds it. |
| Reset | `'action:reset'` | If the rover lies tilted, `rightInPlace()` stands it up where it is. Otherwise (and always for a weightless rover) `respawn('reset')` puts it on the spawn of the zone it is in, or of the nearest zone (section 8). The pause menu's Recall button sends the same event. |

The rover also rights itself: on its side or roof and still for `T.recover.delay`, it stands back up without being asked.

### How a world's feel changes it

There is one rover for every world. What differs is data:

- `WorldDef.gravity`. The physics world's own gravity never changes; the chassis carries a gravity scale (`applyWorld` in `src/vehicle/rover.ts`), and the springs, the hop and the slope hold follow it, so the rover rides the same on every world.
- `WorldDef.feel` (`WorldFeel` in `src/contract/feel.ts`): the hop's height, the tyres' grip, the handbrake's grip, the lateral acceleration the steering may ask for, the drive and boost accelerations, and optional top speeds, brake rate, a hill assist for heavy worlds, a capped fall speed for thick air (`sink`), steering in the air (`airSteer`) and the boost's refill rate.
- `WorldDef.fallY` and `WorldDef.recall`: where a fall ends and where the rover is put back (section 8).
- The ground under the wheels (`terrain.surfaceAt`) decides the dust and the tracks (`FOOTING`).

`applyWorld` runs on `'world:change'`. What data cannot say, a pack says in code through two calls on the rover: `addPush` (a wind, a pull, a current; sampled every fixed step) and `setGrip` (a patch of ice). Neither outlives its world: a push names its world (`RoverPush.world`) and is sampled only while that is the current one, and `applyWorld` puts the grip back to normal on every change of world. A rover on a ship, or one that flies itself, is sheltered (`RoverApi.setSheltered`, a latch that lasts one step and is set again on every step): no world's own push reaches it.

A rover can also be weightless (`setWeightless`): gravity off, wheels not solved, locked level, and thrusters bring it to the velocity the controls ask for in all three directions (`stepWeightless`): hop held rises, boost held sinks. Whoever sets it gives the float its numbers (`WeightlessSpec`) and owns the rover's bounds for as long as it lasts, because a weightless rover is exempt from every limit of its world. It is how the rover floats aboard a ship in open space, flies itself, hangs in the wormhole's throat and in the fall's well, drifts in the tesseract and docks at the black hole. The mode ends by itself the moment anything places the rover.

### The camera following

The camera rig (`src/core/camera.ts`) has three modes of its own (`establish`, `intro`, `chase`). In the chase mode the rover can be shown two ways, and the view can be handed to something else.

The following diagram shows the rig's modes and views.

```mermaid
stateDiagram-v2
  state "establish, the start screen backdrop" as establish
  state "intro, the sweep down" as intro
  state "chase, behind the rover" as chase
  state "seat, from the rover's own eye" as seat
  state "subject, the chase view turned round something else" as subject
  state "scripted, a director's shot" as scripted
  state "photo, a free orbit" as photo
  [*] --> establish
  establish --> intro : start event, playIntro
  establish --> chase : start with autostart or reduced motion
  intro --> chase : sweep finished, or the rover was moved
  chase --> seat : the cockpit view is chosen and the head can have the picture
  seat --> chase : the chase view is chosen, or the seat stands down
  chase --> subject : setSubject with a subject
  subject --> chase : setSubject with null
  chase --> scripted : setScripted with a shot
  scripted --> chase : setScripted with null
  chase --> photo : setPhotoView with a view
  photo --> chase : setPhotoView with null
```

In the chase view every frame:

- The orbit swings behind the rover's heading, lazily at a crawl and briskly at speed; the look-at point runs a little ahead of the rover and leans towards an interactable in focus.
- A drag (or a pinch, or the wheel) orbits and zooms (`src/core/camera/orbit-input.ts`); after some seconds of driving the view eases back.
- The view rests at the rig's own pitch, at the pitch its world names (`WorldDef.view`), or where a place has asked (`setRest`: a ship's room, the ground near a ship, the fall, the finale, a run). The rig keeps one rest; whoever set it gives it back once.
- The line of sight is kept clear: over the ground, and in front of whatever stands between the lens and the rover (`src/core/camera/occlusion.ts`).
- Boost widens the field of view; landings, impacts and breaking props shake it (`src/core/camera/shake.ts`), unless motion is reduced.
- It cuts, without flying, when the rover is placed somewhere: on `'rover:teleport'`, `'rover:respawn'`, a `'world:change'` that is not `carried`, or when the rover moved further than `JUMP` plus what its own speed covers in one frame. A carry (`'rover:shift'`) and a world the rover was carried to are no placement: every place the rig keeps goes with the rover, and nothing cuts.
- A rover that goes over an edge is not dived after: the view glides on a moment, watches it drop, and cuts with the recall.

A **subject** (`CameraApi.setSubject`) is the same view, and the visitor's in everything, turned round something else than the rover: a ship while the visitor has its helm (section 6), or the lander's stack while the crane sets a section down.

### The seat

The seat is the view from the rover's own eye, the camera on its mast (`src/core/camera/seat.ts`; the places it is made from are `src/contract/seat.ts`). The visitor chooses between it and the chase view with the view key, the HUD's view button or the pause menu's View row (`'action:view'`, `'view:set'`); the choice is kept in the browser, and the rig answers with `'view:change'`, which carries the choice and whether the last frame was drawn from the seat.

The rig asks the seat once a frame, on the last branch of its ladder (`place` in `src/core/camera.ts`), so the seat has the picture only where the chase view would. It does not have it:

| When | Why |
| --- | --- |
| Before the start and during the opening sweep | The picture is the start screen's. |
| A test view, a director's shot, photo mode | The picture is somebody else's. |
| A subject's view (the helm's outside view, the crane) | The view turns round something that is not the rover. At a ship's helm the view key does not change the choice at all: it is the helm's own switch between its two views. |
| The rover is put away | There is no head to look from. |
| `thrown` | The rover lies on its side or roof. |
| `ducked` | Something solid is in the head's place. |
| `awash` | The ground, the water as it stands lifted, or the world's body is over the eye. |
| `run` | A run that is played at the bumper or under the wheels (`SEAT.outside` in `src/contract/seat.ts`), until the visitor asks for the seat back in it. |

In the last four cases the seat stands down: the choice stays, the rig flies out to the chase view, and it flies back in when the head can have the picture again. Going in and out is the rig's own hand-over blend, flown over the head and not through it. The interface says how to look round the first time a visit's picture is from the seat, and says that the seat waits when it is chosen while something else has the picture (`'view:change'` in `src/ui/index.ts`).

### The score following

Under each world's sound bed plays a generated score (`src/audio/score.ts`), made from that world's data (`WorldSoundDef.score`, a `ScoreDef` of `src/contract/score.ts`). No sequence of notes is stored anywhere: what is played is drawn bar by bar by rule (`src/audio/score/compose.ts`). What makes it answer the visitor is one number, the **energy** (0 to 1), worked out on every control tick of the audio (`CONTROL_DT` in `src/audio/audio.ts`) in `src/audio/score/mood.ts`:

1. **The target** is the largest of several readings. Four are weighted by the world's `follow`: the ground speed (a boost reaches further than a cruise), a run in progress (tense standing still, more so at speed), a push on a rover that is not weightless, and the loudest weather loop. Two are not: a trip in the air (with the engines' thrust), and what a set piece feeds through `AudioApi.swell` (the played finale). While the rover flies itself the target is that flight's alone and follows its speed.
2. **The energy** rises to the target with the time constant `RISE` and falls with `FALL` (`RISE_STOPS`, `FALL_STOPS` and `SOLO_FALL` are the three exceptions the file explains).
3. **The stems** open one after another as the energy rises: the held notes are always there, then a pulse, a moving figure, and a second melody.
4. **The gates** shut the rhythm again, whatever the energy: a card being read, a countdown, a run or a zone that is itself an instrument, a flurry of notes the visitor plays, a tuning tone, a weightless rover, a cinematic, the open space of a trip, the rover in the air, a fanfare or an arrival, and a quick trip's curtain (which shuts everything at once).
5. **The room.** Instead of the mix growing louder, the pad and the engine make room for the score as it opens.

After `'start'` the score waits `START_REST` before its held notes come up. Its grid starts again on a resume, on the sound's return, on GO and on a lift-off (`downbeat`), because the audio clock runs on through a pause and the scheduler does not. It cannot leave anything running: every note dies away by itself, and unfed for a short while the whole bus fades (the dead-man in `src/audio/score.ts`). Nothing is ever signalled by the score alone. The visitor's control over it is Music, in section 12.

### Where to look

- `src/input/input.ts`, `src/input/keyboard.ts`, `src/input/gamepad.ts`, `src/input/touch.ts`, `src/input/shared.ts`.
- `src/vehicle/rover.ts`: `fixedUpdate`, `updateBoost`, `hop`, `leap`, `applyWorld`, `applyPushes`, `stepWeightless`.
- `src/vehicle/tuning.ts`: `TUNING`. `src/contract/feel.ts`: `WorldFeel`.
- `src/core/camera.ts` and `src/core/camera/`; `src/core/camera/seat.ts` and `src/contract/seat.ts` for the seat; `src/ui/seat.ts` for what the HUD draws over it.
- `src/audio/score.ts`, `src/audio/score/mood.ts`, `src/audio/score/compose.ts`, `src/contract/score.ts`.

## 4. Places and interactions

### One service decides both

`Interactions` (`src/core/interactions.ts`) runs once a frame, after the rover and the places. From the rover's position it decides two things:

- **The zone.** The first zone of the current world whose disc contains the rover. When it differs from `ctx.state.zone`, the state is updated and `'zone:leave'` and `'zone:enter'` are emitted. The zone on record stands still while a trip is in the air (`ctx.worlds.travelling`): the place the rover comes down in is announced at touchdown.
- **The focus.** The nearest interactable whose radius contains the rover, with distances measured in radii so a small pad inside a big area wins when the rover is on it. The item in focus keeps its focus a little beyond its radius (`HYSTERESIS`), so it does not flicker on the rim. A change calls `onBlur` and `onFocus` and emits `'interact:blur'` and `'interact:focus'`.

Nothing is focused during a cinematic, during an activity's countdown, or while the rover is under a deck. An interactable marked `yields` (an offer that rides with the rover, such as "Try again") is focused only where the rover is at nothing else.

Prompts reach in plan only, so a ship that stands on a pad has a rule of its own: a rover that is on or in a ship (`ctx.flight.aboard`) is offered only what a ship lists (`Interactable.aboard`), a rover on the ground none of that, and a rover that flies itself nothing at all. The tesseract lists its prompts by storey for the same reason (section 9).

### Entering a zone, using a prompt, opening a page

The following diagram shows a drive into a place, a prompt being used and the page view opening from it.

```mermaid
sequenceDiagram
  participant Dev as Visitor
  participant Inter as Interactions
  participant Bus as Event bus
  participant UI as Interface
  participant Place as Place system
  Inter->>Bus: zone enter
  Bus->>UI: banner and spoken line
  Inter->>Bus: interact focus
  Bus->>UI: card or prompt chip shown
  Dev->>Bus: action interact
  Bus->>Inter: activate()
  Inter->>Bus: interact activate
  Inter->>Place: item.onActivate(), or the link opens
  Place->>Bus: ui page or ui chapter
  Bus->>UI: openPage
  UI->>Bus: pause, paused true
  Dev->>UI: Escape, or the page's own way back
  UI->>Bus: pause, paused false
  Inter->>Bus: interact blur
  Bus->>UI: card hidden
```

**The zone.** On `'zone:enter'` the interface's `arrive` shows the zone banner (`Toasts.showZone` in `src/ui/toasts.ts`) and speaks the place's name and subtitle; when the arrival crossed worlds the banner names the world too. The audio plays the place's chime. The activities cancel a run that belongs to a zone just left (section 7). The words about a place come from the world's data and the content through `src/ui/zone-info.ts`.

**The prompt and the card.** On `'interact:focus'` the interface's `showCard` shows the item: a full card when it carries `card` (`CardData`: kicker, title, body, facts, tags, links), otherwise only a prompt chip (`src/ui/card.ts`). The prompt is a real button, and it emits the same `'action:interact'` the key does, so mouse, touch and switch users take the same path. On `'interact:focus'` the camera also leans its look-at towards the item, the companion darts over to hover above it, the audio plays a tick and the touch controls show their Use button.

**Using it.** `'action:interact'` reaches `Interactions.activate`, which emits `'interact:activate'` and then calls the item's `onActivate`, or opens its `href` in a new tab when it has none (`openLink`). Because the action is emitted from inside the DOM event, a link opened this way still counts as started by the user.

**A page opening and closing.** A place asks for the written portfolio with `'ui:page'`, or for one world's chapter of it with `'ui:chapter'`. `openPage` (`src/ui/index.ts`) drops any dialog, shows the page view (`src/ui/page.ts`), pauses the game, hides the canvas and pushes a history entry (`?view=page`), so the browser's Back returns to the world. `closePage` reverses all of it. `openPage` does nothing during a cinematic, behind a quick trip's curtain or over photo mode.

### How the HUD, the minimap and the zone information follow

| Piece | Follows by | File |
| --- | --- | --- |
| Speed and boost meters | `hud.tick(dt, rover)` every unpaused frame; the page is written only when a shown value changes | `src/ui/hud.ts` |
| Minimap | Redrawn in `hud.tick` when the rover has moved or turned enough; its static layer is redrawn on `'world:change'` and when the list of interactables has changed (polled every `POLL_INTERVAL`). With no world on show (`hud.setSpace`) it is blank and says so | `src/ui/hud.ts`, `src/ui/map.ts` |
| Zone banner | `'zone:enter'`, a quick trip's arrival, the end of a cinematic, and a moment after the start | `src/ui/toasts.ts` |
| Card and prompt | `'interact:focus'`, `'interact:blur'` | `src/ui/card.ts` |
| Weak-signal warning | `'rover:signal'` | `src/ui/toasts.ts` |
| Short notices | `'ui:notice'`; dropped during a cinematic | `src/ui/toasts.ts` |
| Standing readout | `'ui:readout'`, fed every frame by whoever shows it; it goes by itself when unfed. Its `say` is the line a screen reader hears | `src/ui/readout.ts` |
| Hints | The ordinary ones, a weightless rover's (`'rover:weightless'`), and at a ship's helm what the controls do on this leg (`'flight:helm'`) | `src/ui/hud.ts` |
| Destination bracket | `'ui:mark'`, sent by a rover that flies itself: a bracket on the world it is bound for | `src/ui/hud.ts` |
| Grand Tour strip | Ticked every frame; it heads the top column while a tour is armed or running | `src/ui/tour.ts` |
| Reader's checklist marker | `'ui:checklist'`, fed every frame on Ceres on the college link | `src/ui/checklist.ts` |
| Seat marks | `'view:change'`; ticked while the picture is from the seat | `src/ui/seat.ts` |
| Pause menu and map dialog | Refreshed when opened and on `'world:change'`, `'site:state'`, `'activity:finish'`, `'activity:records'`, and on the changes of the switches the menu shows (`'music:change'`, `'view:change'`, `'ghost:change'`, `'companion:change'`) | `src/ui/pause.ts`, `src/ui/map-dialog.ts` |
| Zone information | The words about a place or a world (its name in a sentence, its blurb, its medals and score) are not kept anywhere: the banner, the map dialog, the travel tiles, the records and the page view work them out from the world's data, the content and the records each time they draw or refresh (`placeName`, `zoneBlurb`, `zoneScore`, `worldScore`) | `src/ui/zone-info.ts` |
| Screen readers | One polite live region, written by `announce` | `src/ui/index.ts` |

During a cinematic the whole HUD is away and inert. A notice that matters (a world newly on the map, a failed load) is held while a cinematic, a curtain or a trip between worlds has the visitor's attention, and shown afterwards: at `'cine:end'`, when the curtain lifts, or when `'flight:trip'` says the trip is over (`noticeWhenSeen`, `showHeldNotice`).

### Where to look

- `src/core/interactions.ts`.
- `src/ui/index.ts`: `arrive`, `showCard`, `hideCard`, `openPage`, `closePage`, `announce`, `noticeWhenSeen`.
- `src/ui/card.ts`, `src/ui/toasts.ts`, `src/ui/hud.ts`, `src/ui/map.ts`, `src/ui/zone-info.ts`, `src/ui/page.ts`, `src/ui/readout.ts`.

## 5. World arrival and streaming

Nothing is built before it is needed. Building is cut on three levels (`src/contract/stream.ts`):

| Level | Unit | Built when |
| --- | --- | --- |
| Worlds | A world's pack | The first time the visitor goes there (`ctx.worlds.load`). A world the rover leaves is parked: its cells are released and its sites sleep, but its ground and built places stay. |
| Sites | A place | Before the curtain lifts if it is `eager`, the world's port, or the place the rover arrives at; otherwise afterwards, one at a time, nearest first. |
| Cells | A square of free ground (`STREAM.cell`) | Round the rover and ahead of it, released behind it. Plants, roaming beings, rocks and loose props are layers of cells. |

### A world's life

The following diagram shows the load states of one world (`WorldLoadState`).

```mermaid
stateDiagram-v2
  [*] --> unloaded
  unloaded --> loading : ctx.worlds.load
  loading --> ready : pack built, programs compiled, uploads drawn
  loading --> failed : the pack was not fetched or the ground not raised
  failed --> loading : load is called again
  ready --> unloaded : unload, a debug call only
```

The home world is `ready` from the start. `load` never rejects and is idempotent: it resolves true at once for a ready world, and concurrent calls share one promise. One world builds at a time.

### What `ctx.worlds.load` does

The following diagram shows one lazy load from the call to the first driven frame.

```mermaid
sequenceDiagram
  participant Caller as Caller
  participant Worlds as core worlds
  participant Ground as Terrain and sky
  participant Pack as World pack
  participant Stream as Stream
  participant UI as Interface
  Caller->>Worlds: ctx.worlds.load(id)
  Worlds->>UI: world load, state loading
  par three things at once
    Worlds->>Pack: dynamic import from WORLD_PACKS
  and
    Worlds->>Ground: terrain.ensure(id)
  and
    Worlds->>Ground: sky.prepare(id)
  end
  Worlds->>Pack: pack.build(host)
  Pack->>Worlds: host.install for what belongs to the whole world
  Pack->>Worlds: host.site declares each place
  Worlds->>Pack: build the eager sites and the port
  Worlds->>Worlds: compile the programs without drawing
  Worlds->>Worlds: upload draws, a few objects a frame
  Worlds->>UI: world load, state ready
  Worlds-->>Caller: true
  Caller->>Worlds: site(id).ensure()
  Caller->>Stream: stream.warm for the arrival spot
  Note over Worlds,Stream: afterwards the other sites build nearest first and cells build round the rover
```

The callers are the flight when a trip of either kind begins (`loadOf` in `src/world/flight/index.ts`: the one call that builds a destination), the rover's own flight when a world it passes becomes its destination (`retarget` in `src/world/flight/solo.ts`), the wormhole when a rover is taken, the interface's quick trip (when its curtain is down) and `startAt` at boot. What follows the load differs:

- A quick trip and `startAt` ensure the place the rover arrives at and warm the cells round its spawn (`ctx.stream.warm({ world, x, z })`).
- A ship's trip asks for every place of the destination, nearest its pad first (`Reach` in `src/world/flight/trip.ts`, through `SiteHandle.ensure`), points the stream at that pad once the world left is out of the picture (`focus`), and lands only when the ground under the pad is solid (section 6). It asks the same of the world it is about to look down on.
- The rover's own flight asks the same `Reach` and is held over the destination until it can be stood on.
- The wormhole warms the ground round its far mouth just before the exit, because the stream keeps a warmed point only for a short while.

In detail (`run` and `raiseWorld` in `src/core/worlds.ts`):

1. The state becomes `loading` and `'world:load'` is emitted with progress 0.
2. Three things start in parallel: the pack's import, the world's ground (`terrain.ensure`; a world whose surface is `custom` provides its ground in its own `build`) and its sky (`sky.prepare`).
3. When the code and the ground are there, `pack.build(host)` runs. Each `host.install` builds one system for the whole world, waits a frame first so whatever is on screen keeps moving, and splices the system into the update order. Each `host.site` only declares a place.
4. The sites that cannot wait are built: the port and the `eager` ones.
5. Every program the world needs is linked without drawing (`RenderPipeline.prewarm`), then its buffers and textures are uploaded by drawing a few objects per frame into one pixel (`upload`).
6. The state becomes `ready` (or `failed`) and the last `'world:load'` is emitted. `'world:load'` reports progress after every step in between.

A place that fails to build does not fail the load: it is logged, recorded in `game.failures`, and the world is ready without it. A build that goes `STUCK_FRAMES` frames without reaching a slice point is given up, so what waits behind it gets built.

### A place's life

The following diagram shows the states of one site (`SiteState`) and, once built, whether it is stepped.

```mermaid
stateDiagram-v2
  [*] --> waiting
  waiting --> building : eager, the port, ensure, or its turn in the queue
  building --> ready : build finished, compiled and uploaded
  building --> failed : the build threw or was given up
  state ready {
    [*] --> awake
    awake --> asleep : rover beyond radius plus wake
    asleep --> awake : rover near, or one of its activities runs
  }
```

The queue (`pump` in `src/core/worlds.ts`) starts one site at a time: first one somebody asked for with `ensure()`; else, on a world that ends in its own curve while the rover is about to drive round it, the site nearest to where it will come in (`FAR_SIDE_SECONDS`); else the nearest to the rover. Each change of state is announced with `'site:state'`.

A site's build is an async function with slice points: every `await host.install(...)` and `await host.breath()` hands the frame back. It is the pack's part of the agreement to put one between pieces of work, so that no piece takes longer than the stream's step limit (`STREAM.maxStep`); a place that cannot be cut that small is declared `eager` and built behind the curtain. What a site draws hangs under a group that stays hidden until the site is whole, and a site built while its world is on show is compiled and uploaded before it appears.

### Cells

What fills free ground is registered as layers (`StreamLayer`, added with `ctx.stream.add`); a layer is asked for one cell at a time and gives back a chunk it can dispose. `stream.tick` (`src/core/stream.ts`) opens each frame's slice of background time. Inside it, in order: chunks that fell behind are disposed, cells are built (exact layers such as colliders first, then nearest to the focus), then jobs given to `stream.run`; whoever waits in `stream.breath` is resumed after the frame has been drawn.

- The focus is the rover and the rover moved ahead by `STREAM.lead` seconds of its velocity, so ground under the wheels is never given up for ground ahead. A ship's trip points it at the destination's pad with `stream.setFocus` once that world is loaded and the world left is out of the picture, and gives it back in the fixed step that carries the ship over that pad. A quick trip (and `startAt`) does not move the focus: it asks for the cells round the arrival spot with `stream.warm`, which keeps what it built for a short while after it resolves, long enough for the rover to be put there.
- On `'rover:teleport'` and `'rover:respawn'` the exact layers' cells round the rover are built outside the budget, so nothing drawn there is not solid.
- On `'world:change'` the world left behind is parked (`park`).
- From high above a world not all of the dressing is drawn: the space between the worlds thins it by height (`ctx.stream.setShare`, called from `src/world/space/handover.ts`), and the end of a trip gives the whole of it back.

### What the visitor sees while it builds

| Where | What is on screen |
| --- | --- |
| Boot | The loading card with its bar and a label per step (`'load:progress'`). |
| A ship's trip | The trip itself. The destination loads while the doors close and the ship climbs; the readout says how far it is built; the cruise in open space lasts until it is whole, with the worlds passing the windows. |
| The rover's own flight | The flight itself. Over a destination that cannot be stood on yet the rover is held above its globe with every control live; lower down it waits on a floor until the ground under it is built. |
| The wormhole | The passage: its cruise lasts until the far world is built. |
| A quick trip | A black curtain. If the wait passes `LOAD_SHOWN_MS`, a card that reads `Approaching <world>` with the load's progress. |
| A trip cut short | A short curtain of its own; the same `Approaching` card comes up on it if a load is still running. |
| After arrival | The world, with its eager places and port whole. Places still to be built draw nothing; the map and the travel tiles mark them as waking. The dressing fills in round the rover inside the frame budget. |
| A failed load | A notice from the interface, the only one that speaks for a load: the world could not be reached, or is not built yet. |

The interface writes the `Approaching` card and the failed-load notice from `'world:load'` (`onWorldLoad`, `beginApproach`, `showApproach` in `src/ui/index.ts`); callers of `load` show and say nothing about the load itself. The card is written only on a curtain that is fully drawn, which is why the glow of a trip and the wormhole's white stop short of that. A wait that never ends is ended by whoever waited: the interface for a quick trip (`TRANSIT_TIMEOUT_MS`), a ship's trip (`WAITS.patience` in `src/world/flight/plan.ts`: it ends on the pad it left), the rover's own flight (`SOLO.patience` in `src/world/flight/solo/plan.ts`: it turns back to the world it left) and the wormhole (`PASS.patience` in `src/world/wormhole/plan.ts`: the rover is stood at the mouth it went in by).

### Where to look

- `src/contract/stream.ts`: the agreement, `STREAM`, `SiteDef`, `StreamLayer`.
- `src/core/worlds.ts`: `load`, `run`, `raiseWorld`, `pump`, `construct`, `compile`, `upload`, `enter`, `frame`.
- `src/core/stream.ts` and `src/core/stream/`: the budget and the cells.
- `src/worlds/index.ts`: `WORLD_PACKS`. A world's `pack.ts` (for example `src/worlds/mars/pack.ts`) for a pack's `build`.
- `src/world/flight/trip.ts`: `makeReach`, `focus`. `src/ui/index.ts`: `onWorldLoad` and the approach card.

## 6. Travel

There are four ways between worlds. Three are played: a ship, the rover flying itself, and the wormhole between Saturn and the black hole. One is a curtain: the quick trip from the map. None of them is a cinematic, and there is no Skip: the way to hurry a played trip is to hold thrust.

A rover comes to stand on another world in one of two ways (`enter` in `src/core/worlds.ts`):

- **Placed.** `rover.teleport` (the quick trip, the wormhole's hand-over, `startAt`). `place` in `src/vehicle/rover.ts` asks `ctx.worlds.at(x, z)` which world the target lies on and calls `ctx.worlds.enter` when it is another one. `enter` flips `current`, shows that world's group and emits `'world:change'` (and `'world:unlock'` on a first landing); `'rover:teleport'` follows. A teleport onto a world that is not loaded is refused.
- **Carried.** In a ship, or flying itself: `ctx.worlds.enter(to, { carried: true })`. `current` flips and `'world:change'` says `carried`, but nothing is shown from there (during a trip only the space between the worlds chooses the world on show), no `'rover:teleport'` follows, nothing cuts and the float is kept.

### The two ships and where they stand

The Moon lander stands on the home world's pad and is the only thing that lands there. The Mars ship stands on every other world's pad, once the lander is whole. Whichever belongs there stands on the world the rover is on (`ctx.flight.at`, `ctx.flight.ship`); the other is not drawn and not solid, except while the two are docked. `settle` in `src/world/flight/index.ts` stands them, and `'rocket:pad'` says that a ship now stands on a pad: it touched down there, or it followed the rover there.

- After a quick trip or a passage through the wormhole the flight hears `'world:change'`, settles the right ship on the new world's pad and, on the next frame, moves a rover that the ship came to stand on to the ship's approach mark (`clearPad`).
- The lander is built whole at boot. The Mars ship's outside is built in slices when the lander's last section is stacked, at boot when a visit starts with the lander whole, and when a quick trip's curtain falls; a `settle` that finds it unfinished finishes it there and then. Its rooms are built only for a visitor who goes aboard: they are asked for the moment the rover is on its lift.
- Between trips a ship runs itself (`Ship.setParked(true)`): its doors stand open and its lifts come to the rover.

### Building the lander

On the home world the lander has to be built first; this applies nowhere else.

1. The launch complex (`src/world/zones/launch.ts`) shows the sections that do not stand on the pad yet (`ROCKET_STAGES` in `src/worlds/rocket.ts`) on cradles, each beside a plate on the ground.
2. While the rover stands on the plate of the section that is next, the crane works: reach, grip, carry, lower (`CraneOps` in `src/world/zones/launch/ops.ts`). The timeline's rate follows the visitor: drive off and the load is held where it is; come back and the work goes on. No key is needed. While a section is set down the chase view turns round the stack (`setSubject`); it is still the visitor's.
3. When a section is seated (the crane's `step` reports `seated`), the place hides its own copy and calls `ctx.flight.stack()`. The flight shows that section on the lander in the same frame, saves the count and emits `'rocket:stage'`.
4. After the last section the lander opens (`OPEN_BEAT`, `OPEN_SECONDS` in `src/world/flight/index.ts`): lights on, ramp down. The ramp waits for the rover to be clear of its sweep. A notice says the lander is ready.

The count is kept between visits (`src/world/flight/store.ts`). An unbuilt lander never leaves the home world, and until it is whole no other pad has anything on it. The rover's own flight does not wait for it.

### Going aboard: the ramp and the lifts

Nothing is boarded by a prompt: the rover drives in.

- **The lander** has one room, a drive-through cabin at its very bottom: up the ramp on one side, out by the mating hatch on the other. Its helm pad is in the cabin.
- **The Mars ship** has three decks (cargo, crew, bridge) and two lifts (`src/world/liner/lifts.ts`). The outer lift is a platform on rails from the ground to the cargo door's sill. A rover that comes to rest on a platform is clamped; the outer lift then takes it to its other end by itself. Rise and Sink move a platform, and kept held they hurry it; thrust at a stop frees the clamp and the rover drives off. At the sill the platform waits, gate up and shutter shut, until the rooms are built. The freight lift fills the well on the ship's axis one deck at a time: Rise or Sink sends it one deck, and parked it follows the rover's deck. The helm is on the bridge, a berth pad in the cargo bay asks where to as well, the crew deck and the bridge have glass to look out of (`ShipSpot.glass`), and the crew deck has the viewing pad.
- A platform carries the rover by `RoverApi.shift` (`'rover:shift'` with `by: 'carry'`), never by placing it, and its collider leads its picture by one fixed step so that the wheels find the floor where the rover believes it is.
- A door, a ramp or a shutter never begins to shut through a rover: while `Ship.locate` finds the rover in that doorway the part waits.

The flight finds the rover every fixed step (`Ship.locate`, kept in `src/world/flight/aboard.ts`). The step the rover is first on a ship, a run in progress is cancelled with the reason `Boarded the rocket` (the string the places compare; the run panel words it for the visitor). From then on `ctx.flight.aboard` names the ship, the rover is sheltered from its world, only the ship's own prompts are offered, and the chase view rests as the room it is in asks (`ShipSpot.view`). From the ground near a parked ship the view rests looking up at it instead (`src/world/flight/portview.ts`).

### Choosing a world

The following diagram shows the question the flight asks and the one answer it gets.

```mermaid
sequenceDiagram
  participant Dev as Visitor
  participant Flight as Flight system
  participant Bus as Event bus
  participant UI as Interface
  participant Worlds as core worlds
  participant Trip as Trip
  Dev->>Flight: use a pad aboard, the helm or the berth
  Flight->>Bus: flight choose, from and way
  Bus->>UI: the chooser dialog opens, the game pauses
  UI->>Worlds: prefetch the code of the world in focus
  Dev->>UI: pick a world and launch
  UI->>UI: closeDialog, the game resumes
  UI->>Bus: flight chosen, from, to and tour
  Bus->>Flight: launch(to, way and tour)
  Flight->>Worlds: ctx.worlds.load(to)
  Flight->>Trip: trip.begin(from, to, order)
  Trip->>Bus: flight trip, active true
  Trip->>Bus: flight phase board
```

- The pads aboard are interactables with `aboard: true`, each listed only while the rover is on its deck (`pads` in `src/world/flight/index.ts`). A pad asks where to only when the lander is whole and open, no trip is on, no question is open and no quick trip is behind its curtain. After a landing no pad asks until the rover has been off it once, so there is no offer to fly straight back.
- `ask` emits `'flight:choose'` with the way (`ship`, or `rover` from the launch plate) before anything of a trip begins. The interface answers with exactly one `'flight:chosen'`, whichever way the chooser closes (`answerChoice` in `src/ui/index.ts`): a world, or null for Escape, the backdrop, the page view or a quick trip. With null the rover stays where it is with the pad offered again. If nobody answers and no dialog holds the game, the flight stands down by itself on its next update.
- The chooser (`src/ui/chooser.ts`) offers every world for which `ctx.flight.canFly(to, way)` is true and fetches the code of the world in focus (`ctx.worlds.prefetch`), so a fetch that fails shows before any countdown. By ship it has one switch more, "The long way round", on which every other world passes the windows; it is off each time the dialog opens. While a Grand Tour's clock runs the picker opens on the world the tour would fly to next.
- `launch` makes sure the right ship stands where the rover is, cancels a run in progress, starts the destination's load and hands its promise to the trip. For the way `rover` it begins the rover's own flight with the same promise instead.

### The trip by ship, leg by leg

A ship never moves while it climbs or lands: the physics cannot show the rover a floor that moves at speed, so the ship stands still and the world leaves in the picture (`Space.sink` in `src/world/space/handover.ts`). The rover is the visitor's own for all of it, on its wheels or afloat. `makeTrip` (`src/world/flight/trip.ts`) is the trip's clock and its legs; which legs a route has and how long each lasts is one table, `src/world/flight/plan.ts`.

There are three routes (`routeOf`): `out`, from the home world in the Moon lander to the Mars ship above it and on in that; `home`, to the home world in the Mars ship, to the lander above it and down in that; and `across`, between two other worlds in the Mars ship all the way. So every trip from or to the Moon changes ships above it.

The following diagram shows the trip's modes (`Mode` in `src/world/flight/trip.ts`) and, inside a running trip, the legs of the three routes (`LEGS`).

```mermaid
stateDiagram-v2
  state "cut, behind the curtain of a trip cut short" as cut
  state "settle, the finished scene drawn behind the curtain" as settle
  [*] --> idle
  idle --> run : trip begin
  state run {
    [*] --> board
    board --> countdown
    countdown --> ascent
    ascent --> away
    away --> rendezvous : route out
    away --> cruise : routes home and across
    rendezvous --> dock
    dock --> transfer
    transfer --> undock
    undock --> burn : route out
    undock --> arrive : route home
    burn --> cruise
    cruise --> turn : routes out and across
    cruise --> trim : route home
    trim --> swing
    swing --> rendezvous
    turn --> arrive
    arrive --> descent
    descent --> touchdown
  }
  run --> idle : touchdown over, or the visitor left
  run --> cut : the load failed or was waited for too long, the trip threw, or a scripted skip
  cut --> settle : conclude behind the curtain
  cut --> idle : the visitor left, or it threw again behind the curtain
  settle --> idle : the curtain lifts
```

| Leg | Routes | What happens | What it waits for |
| --- | --- | --- | --- |
| `board` | all | The doors close behind the rover: the lander's ramp, or the Mars ship's gangway and cargo shutter. `'flight:trip'` says a trip is on and `'flight:phase'` says `board`. | A rover in the doors' way. A draught nudges it in; one that stays there `DOORS.wait` is stood on a deck. |
| `countdown` | all | Three counts, `plan.tick` apart. | Its last beat is held, `WAITS.places` at the most, for the places of the world that is about to be looked down on. |
| `ascent` | all | `Space.open` takes the sky (`ctx.worlds.travelling`), and every frame `Space.sink(from, height, 'up')` sinks and slides the world in the picture (`climbAt`). The burn presses the rover down (`burnOf`); smoke rolls at the pad; the readout shows the height and the load on the rover. | |
| `away` | all | Past the swap height (`swapHeight` in `src/contract/space.ts`) the ground has given way to the globe and the burn eases. At its end, cut-off: the push is taken off and the rover is set afloat in the same fixed step. On route `out` the lander is carried up to where the ships dock in that step. | |
| `rendezvous` | out, home | The other ship comes in and stops at the dock: the Mars ship on route `out`, the lander on route `home`. | On route `out`, the Mars ship's rooms. |
| `dock` | out, home | The two stand docked: a knock, the lander's mating hatch and the Mars ship's cargo door open, the helm lets go. | |
| `transfer` | out, home | The crossing is the visitor's own: the rover floats over the open gangway into the other ship, which is the one it rides from here. | The crossing itself. |
| `undock` | out, home | The door shuts behind the rover; the ship that is left drifts off and is put away. | A rover in the doorway. |
| `burn` | out | The Mars ship leaves the home world: a burn sinks the floating rover, and what lies loose, to the deck; then all float again. | |
| `cruise` | all | Open space. The worlds of the way pass the windows (`src/world/flight/stage.ts`), the first once the rover is on a deck with glass or after `WAITS.audience`. A rover that touches nothing on the Mars ship's cargo deck for `WAITS.idle` is carried up the well to the crew deck's glass. The viewing pad there offers "Hold here"; a hold lets go by itself after `WAITS.hold` with nothing touched. | It lasts at least `plan.cruise`, until every world of the way has passed, for as long as the visitor holds the ship, and until the destination is loaded and every place on it is built. |
| `trim` | home | A short burn. In its first fixed step the Mars ship is carried over the home pad to where the lander will meet it, and the rover enters the home world, carried. | |
| `swing` | home | The home world swings in under the windows. | |
| `turn` | out, across | The destination swings from ahead to below. | |
| `arrive` | all | The retro burn. In its first fixed step the ship is carried to the destination's pad and the rover enters that world, carried (on route `home` the trim has entered it already, and this carry only brings the lander down from the dock). The rover sinks to the deck, its weight comes back and the burn presses it. From that step `Space.sink(to, swap height, 'down')` gives the landing the sky; no ground shows yet. | Solid ground under the pad (`ctx.stream.solid`), `WAITS.solid` at the most. |
| `descent` | all | `Space.sink(to, height, 'down')`: the destination's ground comes up under the ship along the landing's curve (`landingOf`, `landAt`), and the burn eases as it nears the ground. | |
| `touchdown` | all | `Space.close`, the world is shown, the thump. `'flight:phase'` says `touchdown`, then `'rocket:pad'`. The doors open, the landing is remembered (`sailed`), and the trip ends through `conclude`. | |

How the legs keep time:

- **The trip's own clock.** A leg moves by seconds on the trip's clock, never by frames, and a wait is not in the table: it holds the clock where the table says the leg is. The clock and the picture run in `update` (a world that sank by fixed steps would judder); what moves bodies runs in `fixedUpdate`, before the rover's. So `update` asks (`pending`) and the next fixed step does it (`perform`); the leg goes on once it has (`acted`).
- **The plan.** `FULL` for a first trip to a world, `BRIEF` for a world a played ship's trip has landed on before (`sailed` in the flight's memory, which `ctx.flight.flown` answers from), `CALM` with reduced motion.
- **`'flight:phase'`** names six parts (`FlightPhase`): `board`, `countdown`, `ascent`, `descent` and `touchdown` as the legs of those names, and `space` for every leg between the climb and the landing (`phaseOf`). The rover's own flight sends none.
- **The carries** are the only times a ship moves with the rover in it: `Ship.moveTo` and `rover.shift` by the same vector, in one fixed step, with no world on show, each in the first step of a burn that already shakes the view and sounds.
- **Ground and globe.** At the swap height the world's ground gives way to its globe, going up and coming down, for ship and rover alike (`src/world/space/handover.ts`): the world on show is chosen there (`ctx.worlds.show`), the sky's look is blended between the world's own and space, and a brief glow covers the change (`src/world/space/veil.ts`). The glow never reaches a fully drawn curtain.

The following diagram shows the carry that changes world in the `arrive` leg.

```mermaid
sequenceDiagram
  participant Trip as Trip update
  participant Fixed as Trip fixedUpdate
  participant Ship as Ship
  participant Rover as Rover
  participant Worlds as core worlds
  participant Bus as Event bus
  Trip->>Trip: the arrive leg begins and asks for the carry
  Fixed->>Ship: moveTo the destination pad
  Fixed->>Rover: shift by the same vector
  Rover->>Bus: rover shift, by carry
  Fixed->>Worlds: enter(to, carried true)
  Worlds->>Bus: world change, carried
  Fixed->>Fixed: the stream follows the rover again
  Trip->>Trip: the leg's clock starts and Space.sink(to) takes the sky
```

That is the carry of routes `out` and `across`. On route `home` the change of world is made the same way one burn earlier, in the first fixed step of `trim`, which carries the Mars ship over the home pad.

What the rover is given to feel (`src/world/flight/aboard.ts`): a burn is a push straight down that counts as weight (`RoverPush.laden`: the engine labours under it), the arc over a world's middle is a share of the picture's sideways acceleration (`Space.surge`), weightlessness is the rover's own float with slower numbers (`FLOAT` in `src/world/flight/plan.ts`), and where the visitor does nothing the ship leads the rover by a draught, a gentle push towards a string of waypoints, instead of taking the controls away. What lies loose aboard is pressed to the decks by the same weight (`Ship.setWeight`) and drifts when there is none.

What the trip says is one standing readout (`src/world/flight/readout.ts`): a title for the leg, where the ship is bound and how far that is built (or the height and the load, or the pace at the helm), one line under them, and one line for a screen reader per leg. The boards aboard show the same trip (`Ship.setTrip`).

### The helm

There is no Skip. At a ship's helm thrust runs the trip's clock, and taking the helm gives a landing to fly (`src/world/flight/helm.ts`).

1. **Taking it.** The Moon lander offers "Take the helm" at its helm pad. The Mars ship offers it on every deck as soon as the rover has crossed into the cargo bay. The prompt follows the rover and gives priority to the viewing pad and plaque. Taking the helm moves the rover to the bridge, ends any cruise hold and holds the rover on the pad (`setHeld`). The HUD and touch controls follow the leg announced by `'flight:helm'` (`up`, `down` or `space`). The helm is unavailable during docking, crossing and touchdown (`helmable`).
2. **The pace.** Thrust or boost runs the clock faster, up to `plan.pace`; the brake eases it (`PACE`). Only on the legs the helm may pace (`paced`), and never through a wait.
3. **A landing to fly.** While the helm is held, a world is on show under the ship and the ship is high enough, the picture drifts off the pad's axis on that world's own bearing (`DRIFT`). The stick slides the world against it (`STEER`), and the flames lean against the slide (drawn only: the hull never leans). From `GUIDE.below` down, the pad guide brings every landing in whatever the stick does, so the ship is exactly on the pad at the ground; two rings show it. A climb has no guide.
4. **The mark.** A landing that was flown (the helm held long enough above the guide, and still held at the ground) earns a mark for how near the axis and how soft (`MARK`). It is said in a notice, and the best landing on each world is kept and shown on the helm's card.
5. **Two views.** The helm opens on an outside view that turns round the ship (`setSubject`). Zooming all the way in shows the bridge through the rover's chase camera. Hop and the view key toggle between the two views. The Mars ship also has a "Switch view" button.
6. **Letting go.** "Leave the helm" returns control of the rover and lets the ship fly itself. During cruise, "Hold here" gives visitors time to explore all three decks. The helm card and viewing pad both offer "Go on" to resume. The hold also ends after a minute of inactivity. Docking and the end of a trip release the helm automatically.

### The change of ships

On routes `out` and `home` the two ships dock above the home pad (`src/world/flight/dock.ts`; the height is `SPACE.orbit`).

- **The crossing** is done when the rover has been inside the other ship's room for `CROSSED.seconds`.
- **The tether.** Outside the gangway the rover is free within `SPACE.tether.free`: it may leave to see both hulls whole. Beyond that a pull draws it back and a line is drawn from the rover to the gangway; at `SPACE.tether.far` the trip's net sets it back on the gangway.
- **The draught.** `plan.draught` seconds after the dock, if no control has been touched, the ship draws the rover across by waypoints; any control puts it off for a while.

### How a trip ends

Every ending is one `conclude(world, how)` in `src/world/flight/trip.ts`, each step in a `try` of its own: the helm and the hold let go; the dock, the draughts and the burn put away; `Space.close`; the right ship stood on that world's pad and the other away; the rover seen to; the stream given back; the world shown; then `'flight:phase'` with `touchdown` (once per trip), `'rocket:pad'` and `'flight:trip'` with `active` false and whether the rover arrived.

| How | When | Where it ends |
| --- | --- | --- |
| `done` | The trip was flown to the ground. | On the destination, the rover wherever it is in the ship. |
| `skipped` | A script asked for it (`FlightLaunchOptions.skip`). | Through a curtain, at the destination, the rover at the helm. |
| `returned` | The destination's load failed, or the wait for it passed `WAITS.patience`. | Through a curtain, on the pad the ship left; `'flight:phase'` then carries `to` equal to `from`. |
| `failed` | Something in the trip threw (`fellOver` in `src/world/flight/index.ts`). | Through a curtain, on the pad of the world the rover is on. |
| `left` | The reset key, or somebody else placed the rover or changed its world. | At once, where the rover now is. |

- **The curtain of a trip cut short** (`cut`, timed by `CUT`) is white from the engines while they burn, dark otherwise, and always dark with reduced motion. Behind it the trip waits for the far pad if it is to end there, concludes, and draws the finished scene for a few frames before the curtain lifts.
- **The net** (`net`, the first thing in the flight's fixed step): a rover found outside the ship it rides for longer than `NET.grace` is put on that ship's nearest deck.
- **A recall is not leaving.** The reset key is the visitor leaving the trip. A rover put back by its world for any other cause is put back on a deck (`restore`), and the trip goes on.
- The interface holds what waited for the trip's end (a world newly on the map) until `'flight:trip'` says it is over; the place the rover comes out at is announced by `'zone:enter'`.

### The rover flies itself

The rover can also fly between the worlds itself, with nothing hidden and nothing cut (`src/world/flight/solo.ts`; every number is `SOLO` in `src/world/flight/solo/plan.ts`). It does not wait for the lander.

**The plate.** One launch plate lies beside the pad of the world the rover is on (`src/world/flight/solo/plate.ts`), with a column of light over it while it can be used. Driven onto, it offers "Fly the rover", which asks the same question as a ship's pad, with the way `rover`.

The following diagram shows the legs of the flight (`SoloLeg`).

```mermaid
stateDiagram-v2
  state "idle, the plate is lit" as idle
  state "pad, afloat on the plate" as pad
  state "climb, under the swap height of the world it left" as climb
  state "space, above the swap height" as space
  state "approach, near the destination and held over it until it is ready" as approach
  state "descent, under the swap height of the destination" as descent
  state "down, held a moment on its tyres" as landed
  [*] --> idle
  idle --> pad : the chooser answered with a world
  pad --> idle : let go, sunk back, or off the plate
  pad --> climb : risen past the commit height
  climb --> space : over the swap height
  climb --> landed : let go and settled where it began
  space --> approach : near the destination
  approach --> space : away from it again
  approach --> descent : the floor opens and it dives under the swap height
  descent --> space : climbed back over the swap height
  descent --> landed : settled on the ground
  landed --> idle : weight back
  climb --> idle : placed by somebody else, or aborted
  space --> idle : placed by somebody else, or aborted
  approach --> idle : placed by somebody else, or aborted
  descent --> idle : placed by somebody else, afloat on a sea, or aborted
```

1. **`pad`.** The rover floats where it stands; nothing else moves, the destination's load has begun and the readout says how to lift off. Let go and sunk back, Sink pressed, or `SOLO.pad.leash` off the plate: it is called off without a word, because nothing was announced.
2. **`climb`.** `SOLO.pad.commit` up it is a trip: `Space.open`, `'flight:trip'`, and a run in progress ends. Rise takes it up and the world takes a share of that back, so letting go always costs. A funnel brings it over the world's middle for the swap. Let go, it falls back, settles, and the trip is over where it began.
3. **`space`.** Above the swap height the ground has given way to the globe (`Space.above`). The rover is kept in a band between a floor and a ceiling (`SPACE.floor`, `SPACE.ceiling`). Thrust builds while it is held. The destination is marked on the HUD (`'ui:mark'`) and pulls the nose round. A world passed tugs, and Sink held over it makes it the destination (`retarget`), which starts that world's load.
4. **`approach`, and the hold.** Near the destination the speed falls with the range. Over its middle the floor opens once the destination can be stood on and every place on it is built (`SoloHost.reach`, the same `Reach` a ship's trip asks). Until then the destination's pull holds the rover above the globe with every control live. After `SOLO.patience` of that, or when the load fails, the destination becomes the world it left (`turnBack`), and the note says so.
5. **`descent`.** Under the destination's swap height the rover enters that world, carried, the ship that belongs there is stood on its pad, and the ground takes over from the globe. Lower down it waits on a floor (`SOLO.ground.floor`) until the ground under it is built. Over a void it is led to the port's spawn; over a sea the float ends at the water and it swims.
6. **`down`.** Settled on its tyres it is held for `SOLO.land.hold`, then its weight is back. If it came down on another world than it left, that world's stamp is granted there and then (`passport.grant`), wherever on it the rover landed.

The flight acts on the rover without touching the input: on every fixed step the float is given its numbers for where the rover is, and two pushes carry the rest (the world's pull, the floors and walls, the funnel; the destination's pull, a passed world's tug, the lead over a void). The view is the chase view throughout, with one rest hint.

**The ways out.** Its own touch-down or call-off. Anything that places the rover (the reset key, a recall, a quick trip from the map, a test's teleport) and a change of world that is not its own: everything is put away where the rover then is (`putAway`). A rover that somebody else has put away: the same. `abort`, the flight's own: the same, and a rover left with nothing under it is stood on the world it is on. A rover found far outside the box is set on the nearest port's spawn (`SOLO.net`). A quick trip behind its curtain holds the flight; it goes on if the trip fails.

`ctx.flight.waiting` is true only while a trip is held for its destination alone: the frames in which a ship's cruise counts its patience, or a rover that flies itself is held above its destination or on the floor that waits for ground that is still building (not over a void, where nothing is being built and the way on is the visitor's to thrust). The Grand Tour's clock stands for exactly those frames (section 7).

### The quick trip

`travel(id)` in `src/ui/index.ts` serves the map, the pause menu's travel tiles and the `'ui:travel'` event, which anything may emit. Two things do: the wormhole when it cannot show its passage, and the Moon's bay for this very project, which offers the trip to the workshop on Ceres. It refuses silently before the start, during a cinematic, during a ship's trip, behind another trip's curtain, over photo mode, or to a world that is not unlocked (`ctx.worlds.unlocked`: landed on once, or open to all). While a Grand Tour's clock runs it refuses with a notice. A rover that flies itself may leave by it: the trip ends that flight.

A trip within the rover's own world is immediate when there is nothing to wait for: the place's site is `ready` (or `failed`, or the place has no site). Then `'rover:travel'` is emitted, `rover.teleport` moves the rover, the dialog closes and the arrival is announced. Anything else (another world, or a place whose site is still `waiting` or `building`) goes through the curtain.

The following diagram shows the path through the curtain (`transit`).

```mermaid
sequenceDiagram
  participant Src as Map or menu
  participant UI as Interface
  participant Bus as Event bus
  participant Worlds as core worlds
  participant Stream as Stream
  participant Rover as Rover
  Src->>UI: travel(zone id)
  UI->>UI: state.transit true, game paused, input locked
  UI->>Bus: ui transit, active true
  UI->>UI: curtain to black
  UI->>Worlds: ctx.worlds.load(world)
  Worlds-->>UI: true, false, or the deadline passes
  UI->>Worlds: site(zone).ensure()
  UI->>Stream: stream.warm for the spawn of the place
  UI->>Bus: rover travel
  UI->>Rover: rover.teleport(spawn)
  Rover->>Bus: world change if the world differs, then rover teleport
  UI->>UI: game resumes under the curtain, input still locked
  UI->>UI: curtain lifts, state.transit false
  UI->>Bus: ui transit, active false, arrived
```

The order is fixed:

1. `state.transit` is set, the game is paused and the input locked; `'ui:transit'` is emitted with `active` true. The flight hears it: an open question is dropped, no pad asks where to, and the Mars ship's outside is asked for, since it is wanted where the rover lands.
2. The curtain falls (`CURTAIN_DOWN`).
3. The world is loaded. Then, together, the place is ensured and the cells round its spawn are warmed (`ctx.stream.warm({ world, x, z })`). Both waits are bounded by one deadline (`TRANSIT_TIMEOUT_MS`). A place whose build failed does not stop the trip.
4. `'rover:travel'` is emitted (a run in progress ends), then `rover.teleport` moves the rover, which emits `'world:change'` (when the trip crosses worlds) and then `'rover:teleport'`. On `'world:change'` the flight stands the ship that belongs there on that world's pad.
5. The game resumes with the input still locked, for a couple of frames, so the camera cuts behind the rover and the sky and the sound turn to the new world under the curtain.
6. The curtain lifts (`CURTAIN_UP`), `state.transit` is cleared and `'ui:transit'` is emitted with `active` false and whether the rover arrived.

If the load fails or the deadline passes, the rover stays where it was, the curtain lifts and a notice says so. If anything in the trip throws, the curtain is lifted all the same.

### The wormhole

Between Saturn and the black hole there is a way through in both directions (`src/world/wormhole.ts`; its two ends are data, `WORMHOLE` in `src/contract/wormhole.ts`). Each world's pack installs the same factory with its own end, so neither pack carries the other's.

**The mouth.** Off the edge of the deck hangs a ball of glass with the far world's sky in it. It pulls: one push on the rover towards the mouth's middle (`pullAt` in `src/world/wormhole/plan.ts`), seen as grains streaming off the deck. Past the amber lights no parking brake holds, and from there the mouth also eases the tyres' grip, so a rover goes in whichever way it faces. A rover is taken when its middle is within the end's `capture` of the mouth's middle.

**When nobody is taken.** While the mouth is not open: the black hole's end sleeps until Saturn has been visited (`gated`), an end whose far world's code cannot be fetched is offline, and `?wormhole=0` builds nothing of it. A mouth that is not open is solid glass. It also takes nobody for `WORMHOLE.rest` seconds after the rover was last placed on its world; while a passage plays; while a flight, a quick trip or a cinematic has the rover; and while the rover is put away or weightless by somebody else.

The following diagram shows a passage (`Phase` and `Beat` in `src/world/wormhole/plan.ts`).

```mermaid
stateDiagram-v2
  state "idle, the mouth pulls" as idle
  state "mouth, taken and rolling on into the glass" as mouth
  state "flood, the glass and the curtain go white" as flood
  state "dark, the passage cannot be shown" as dark
  [*] --> idle
  idle --> mouth : the rover is within capture of the mouth
  mouth --> flood : a moment later, or far enough inside the glass
  mouth --> dark : the program did not link
  flood --> throat : behind the white the rover is put in the throat, weightless
  state throat {
    [*] --> entry
    entry --> cruise
    cruise --> exit : the far world is built and the ground at the far mouth is warm
    cruise --> turn : the far world failed to load, or patience ran out
  }
  throat --> idle : handed over at the far mouth, or stood back at this one
  dark --> idle : a quick trip took the rover, or it is stood back at this mouth
  mouth --> idle : placed by somebody else
  throat --> idle : placed by somebody else, or out of reach
```

1. **`mouth`.** Taken. A run in progress is cancelled, the readout starts and the far world's build is asked for (`ctx.worlds.load`). The rover rolls on into the glass.
2. **`flood`.** The seam's light fills the ball and the interface's curtain goes white. Behind it the rover is teleported into the throat, far off this world's decks, and set weightless; a couple of frames later the white lifts onto the throat's own glare. There is no black frame in it.
3. **`throat`.** Thrust, steer, rise and sink all move the rover, and none gets it anywhere: a second push, the hold, has it back. Sink held or thrust ahead hurries the passage's clock (`PASS.pace`). The exit is due when the far world is built and the cruise has had its time; only then is the ground round the far `out` point warmed, and the exit begins when that has resolved.
4. **The hand-over.** At the close of the exit, behind a white flash, the rover is set down just over the far deck at the far end's `out` point, facing that world's middle. The teleport changes world, so the sky, the sound, the map, the camera and the ship on the pad follow `'world:change'` by themselves. Its boost is refilled, the passage is put away, the curtain lifts and one notice says where it is. If the warmed ground has grown stale by then (`PASS.stale`), the white is held and the ground warmed again first.

**What turns it back.** The far world could not be built, or `PASS.patience` seconds have passed, or the far world refuses the rover after all: the far side closes and the rover is stood at this end's own `out` (`turnBack`). The interface has said why a load failed; one that never ends gets one notice from the wormhole. A rover that strays further than the throat's `reach` is stood there too.

**Every way out puts the passage away** (`settle`): its own hand-over or turn; a placement by somebody else (the reset key, a recall, a quick trip, a test's teleport); another world; a rover put away by somebody else or taken for a flight; the world unloaded. A stale answer does nothing: every passage has a serial number. No stamp is granted and no `'rover:travel'` is sent: the stamp lands by the passport's own rule, at the landing place.

With reduced motion the passage is three stills with black curtains that cut, and nothing hurries.

### Where to look

- `src/world/zones/launch.ts`, `src/world/zones/launch/ops.ts`: building the lander.
- `src/world/flight/index.ts`: which ship stands where (`settle`, `clearPad`), `ask`, `launch`, `stack`, `canFly`, the pads aboard, the flight's fixed step.
- `src/world/flight/plan.ts`: the routes, the legs, the plans, the waits. `src/world/flight/trip.ts`: the clock, the legs, `perform`, `conclude`, `cut`, the net, `makeReach`.
- `src/world/flight/helm.ts`, `src/world/flight/dock.ts`, `src/world/flight/aboard.ts`, `src/world/flight/stage.ts`, `src/world/flight/readout.ts`, `src/world/flight/portview.ts`, `src/world/flight/store.ts`.
- `src/world/flight/solo.ts`, `src/world/flight/solo/plan.ts`, `src/world/flight/solo/plate.ts`: the rover's own flight.
- `src/world/space/`: `handover.ts` (`sink`, `above`), `globes.ts`, `veil.ts` (the glow at the swap height), `convoy.ts`. `src/contract/space.ts`: `SPACE`, `SUNK`, `swapHeight`. `src/contract/ship.ts`: `Ship`, `FlightKit`, `SoloHost`.
- `src/world/rocket/`: the Moon lander. `src/world/liner/`: the Mars ship; `src/world/liner/lifts.ts` for its lifts. `src/worlds/rocket.ts`, `src/worlds/liner.ts`: their measures.
- `src/ui/chooser.ts`, `src/ui/worlds.ts`: the chooser and the world picker.
- `src/ui/index.ts`: `travel`, `transit`, `answerChoice`. `src/ui/cinematic.ts`: the curtain.
- `src/world/wormhole.ts`, `src/world/wormhole/plan.ts`, `src/contract/wormhole.ts`: the wormhole.
- `src/core/worlds.ts`: `enter`.

## 7. Activities

An activity is a timed or scored challenge that belongs to a place. It is defined in one place and judged in two:

| What | Where |
| --- | --- |
| The definition (`ActivityDef`: id, zone, title, `kind` of `time` or `score`, unit, medal marks, and optionally `roaming` and `ghost`) | The world's data: `ACTIVITIES` in the world's `places.ts` (for example `src/worlds/earth/places.ts`; `MARS_ACTIVITIES` on Mars), which is the world's `WorldDef.activities`. `ALL_ACTIVITIES` in `src/worlds/index.ts` gathers them and `Game.create` registers them at boot, so records show for worlds whose code is not loaded. |
| The clock, the countdown, the records, the medal | The activities service, `createActivities` in `src/core/activities.ts`. |
| The rules: where the run starts, what counts, when it is over | The place's own system in the world's pack (for example `src/worlds/blackhole/pack/dive.ts`, `src/world/zones/circuit.ts`), which calls `start`, `setStatus`, `setScore`, `split`, `finish` and `cancel`. |

There is one run at a time. A place never draws a timer: the activity HUD (`src/ui/activity.ts`) and the audio follow the `activity:*` events.

### The lifecycle of a run

The following diagram shows the states of a run.

```mermaid
stateDiagram-v2
  state "offered, a start pad in focus" as offered
  state "countdown, rover held on its mark" as countdown
  state "running, the clock ticks each fixed step" as running
  state "finished, result recorded" as finished
  state "cancelled" as cancelled
  [*] --> offered
  offered --> countdown : activities.start
  offered --> running : start with countdown 0
  countdown --> running : countdown ran out, activity start event
  running --> finished : activities.finish, activity finish event
  running --> cancelled : activities.cancel, activity cancel event
  countdown --> cancelled : activities.cancel
  running --> countdown : start again, cancel with restart true
  finished --> offered : the pad, or the again prompt
  cancelled --> offered : the pad, or the again prompt
```

1. **Offer.** The place registers a start pad as an interactable; its card usually shows the record.
2. **Start.** The pad's `onActivate` calls `ctx.activities.start(id)`. A run in progress is replaced: it is cancelled with `restart: true`, which the HUD and the audio pass over quietly. The place typically teleports the rover to its mark and holds it there (`rover.setHeld`).
3. **Countdown.** The default length is `DEFAULT_COUNTDOWN`. `'activity:countdown'` is emitted for each whole second, then with 0. While it runs nothing is focused, so no card sits under the numerals; the items the rover stood on stay out of reach until it has left them once.
4. **Running.** `'activity:start'` is emitted, the place lets the rover go, the breakables put back whatever lies broken on the course, and the service adds each fixed step to `run.time`. The place watches the rover in its own `fixedUpdate` and reports with `setStatus`, `setScore`, `addTime` and `split`.
5. **Finish.** `finish(value?)` records the result and emits `'activity:finish'` with an `ActivityResult`: the value, the best before, whether it improved, and the medal.
6. **Cancel.** `cancel(reason)` emits `'activity:cancel'`. The place decides most reasons (out of time, stood still, wrong way). The service itself cancels in four cases: the rover left the run's zone (`'zone:leave'`, unless the definition is `roaming`), a quick trip (`'rover:travel'`), a change of world (`'world:change'`), and a drive out over the horizon of a world that ends in its own curve (`edge.past` beyond `EDGE.ramp`, with `'rover:shift'` by `edge` as the net under it). A carry round the Wheel (`'rover:shift'` by `ring`) ends nothing. Others end a run through the same call: the flight when the rover goes aboard a ship or lifts off, and the wormhole when a rover is taken.

A run that a place starts keeps that place awake wherever the rover goes: the site's context wraps `activities.start` for that purpose (`activitiesOf` in `src/core/worlds.ts`).

### Medals and records

- `medalFor(def, value)` compares the result with the definition's three marks (gold, silver, bronze); `isBetter` knows that a lower time and a higher score are better.
- The store keeps, per activity, the best, the last and the number of plays, in the browser's storage (the key is `STORAGE_KEY` in `src/core/activities.ts`; see [data model](data-model.md)).
- On `'activity:finish'` the run panel shows the result, the verdict and the medal for a while; the audio plays the big fanfare for a new best (a first result only when it earned a medal) and a plain finish otherwise; the companion cheers a medal; any open dialog refreshes, so the records list and the medals on the travel tiles follow.
- `clearRecords()` empties the store and emits `'activity:records'`.
- `report(id, value)` records a result that no run produced and announces nothing: an untimed collection such as the Moon's bug hunt, a ride on Earth's wave, a long float on the Wheel.

### "Again"

After a run ends, most places offer it again where the rover is, without a drive back to the pad. That offer is an interactable marked `yields`, whose position the place moves with the rover for a limited time. Because it rides with the rover it would always be the nearest thing, so the interactions service focuses it only where the rover is at nothing else.

A lap that follows straight on from the last (a `finish` or `cancel` followed in the same step by a `start` of the same activity with `countdown: 0`) is treated as one chain: the HUD keeps the ended lap in its line under the new clock and shows no "GO", and the audio plays only the fanfare or one buzz.

### A ghost run

An activity whose data says `ghost` (`ActivityDef.ghost`, `GhostSpec` in `src/contract/ghost.ts`) has its best run kept in the browser and driven again beside the visitor. One game-level system does it for all of them (`src/core/ghosts.ts`); the Moon's circuit and Mars's canyon keep the older ghosts of their own and obey the same switch.

The following diagram shows a run with a ghost from the countdown to the stored result.

```mermaid
sequenceDiagram
  participant Place as Place system
  participant Acts as Activities
  participant Bus as Event bus
  participant Ghosts as Ghosts system
  participant Store as Browser storage
  Place->>Acts: activities.start(id)
  Acts->>Bus: activity countdown
  Bus->>Ghosts: the kept run is read and the ghost stands on its first pose
  Acts->>Bus: activity start
  Ghosts->>Ghosts: fixedUpdate records the rover pose against the run clock
  Ghosts->>Ghosts: update replays the kept run at the same clock
  Place->>Acts: activities.finish()
  Acts->>Bus: activity finish, improved or not
  Bus->>Ghosts: the recording is kept if it is the best run
  Ghosts->>Store: written after the frame
  Ghosts->>Bus: ui notice, the first time a run is kept
```

- **Recorded** in the ghosts' `fixedUpdate`, which comes after the rover's: the body's pose as it stands, keyed to the run's clock (`src/core/ghosts/recorder.ts`).
- **Replayed** as the rover's own translucent copy (`src/core/ghosts/replay.ts`): standing on its first pose through the countdown, and from GO where the kept run was at the reading of the visitor's clock. It has no body and touches nothing. It fades by the rover (never to nothing beside it, hidden only where the two coincide), by the lens (nothing close to the camera) and by distance; the numbers are `GHOST` in `src/contract/ghost.ts`. When the visitor passes it, or it passes them, two soft notes say so.
- **Kept** on `'activity:finish'` when the result is a new best, or no ghost is kept, or it beats the kept ghost's own result. A best run too long to record leaves none.
- **Dropped**, never with a throw: what the codec refuses; a ghost whose first pose is far from where the next run's clock starts (the start was moved); a ghost whose activity holds no result, and every one of them when the records are cleared. A carry round a world that ends in its own curve drops the recording.
- **Hidden** at once on `'world:change'`, `'rover:travel'` and a carry round the world, during a cinematic, while the rover is stowed and with the switch off. The switch is "Ghost runs" in the pause menu (`'ghost:show'`, answered with `'ghost:change'`); off means not drawn: runs are still recorded and kept.

### The Grand Tour

The Grand Tour is one clock over every world: from the first landing place's ring of lights the rover drives onto, until it has driven onto the ring of every world (`src/core/tour.ts`; the numbers are `TOUR` in `src/contract/tour.ts`). It is not an activity: the activities service ends a run on a change of world, and much of the game reads `activities.current` to decide whether the rover is free. So the tour keeps its own clock and its own list of stops, and an activity may be played during one.

The following diagram shows the tour's phases (`TourPhase`).

```mermaid
stateDiagram-v2
  state "idle, no tour" as idle
  state "armed, the ring of lights stands at the landing place" as armed
  state "running, the clock runs" as running
  state "done, the result is shown" as shown
  [*] --> idle
  idle --> armed : tour order arm
  armed --> running : the rover drives onto a ring that is awake
  armed --> idle : tour order disarm, or the ring went unused
  running --> running : the ring of another world is a stop
  running --> shown : the ring of the last world stops the clock
  running --> idle : abandoned from the passport, a quick trip, or the clock failed
  shown --> idle : the result has been up long enough
  shown --> armed : tour order arm
```

- **Arming.** The passport's Grand Tour panel sends `'tour:order'` with `arm`, `disarm` or `end`; `'tour:phase'` answers every change. Nothing of the tour is built until one is first armed.
- **Touching a world.** Tested every fixed step, with no dwell: the rover on its wheels, free (`!ctx.flight.busy`, no curtain, no cinematic, no trip in the air), its centre within `TOUR.dial.touch` of the ring's middle, on a ring that is awake. Each stop emits `'tour:stop'`; the last is followed by `'tour:finish'`, shaped as an activity's result.
- **Placed is not played.** The ring of the rover's world is asleep after every `'rover:teleport'` and `'rover:respawn'`, after a `'world:change'` that is not `carried`, and when a tour is armed with the rover standing on it; it wakes once the rover has been `TOUR.dial.wake` from its middle. Only a carried change of world (a ship's arrival, the rover's own flight) finds it awake.
- **Travel.** Whatever is played counts: a ship, the rover's own flight, the wormhole. The map's quick trip is refused by the interface while the clock runs; as a net under that, a `'rover:travel'` or a `'ui:transit'` ends the tour.
- **Reset** works as ever and adds `TOUR.reset` seconds, or `TOUR.resetAloft` inside a trip, where it lands the rover on the destination's spawn (`'tour:penalty'`). A fall or a recall adds nothing.
- **The clock** is game time, added in `update`. It stands behind any dialog, in photo mode and in a hidden tab, and while a trip is held only by its destination's build (`ctx.flight.waiting`), so a best time kept on a warm page can be raced fairly on a cold one.
- **The best run** is kept and races the next one: as a row of splits on the strip, as a ghost rover on the lanes, and in the air where it flew itself (`src/core/tour/ghost.ts`). Clearing the records forgets it (`'activity:records'`). The order is the visitor's; the tour only suggests the shortest way through what is left (`src/core/tour/route.ts`).
- **Nothing is stranded.** The tour holds, moves and hides nothing, takes no camera, draws no curtain and pauses nothing. Nothing of an unfinished run is stored. The black hole's finale does not start by itself while a tour is armed or running.

### Where to look

- `src/core/activities.ts`: the service, `medalFor`, `formatResult`.
- `src/types.ts`: `ActivityDef`, `ActivityRun`, `ActivityResult`, `ActivitiesApi`.
- `src/ui/activity.ts`: the countdown numerals, the run panel, the result. `src/ui/records.ts`: the records dialog.
- `src/core/interactions.ts`: the countdown's hold on the focus, `yields`.
- A place that runs one: `src/worlds/blackhole/pack/dive.ts` is short and complete.
- `src/core/ghosts.ts`, `src/core/ghosts/`, `src/contract/ghost.ts`: ghosts.
- `src/core/tour.ts`, `src/core/tour/`, `src/contract/tour.ts`, `src/ui/tour.ts`: the Grand Tour.

## 8. Leaving the ground

### Respawn and recall

The rover is put back by one of two functions in `src/vehicle/rover.ts`, and both emit `'rover:respawn'` with a cause (`RespawnCause`).

- `respawn(cause)` puts it on the spawn of the zone it is in, or of the nearest zone of its world.
- `recall(cause)` is used when it fell. On a world whose `WorldDef.recall` is `last-safe` it tries the spots where the rover last stood safely (`noteSafe` remembers them a few times a second): the newest that is old enough, still has ground, has nothing standing on it and no push that would carry the rover straight off. Failing all of them, or on a world whose `recall` is `zone`, it falls back to `respawn`.

| Cause | When | Decided in |
| --- | --- | --- |
| `reset` | The visitor's reset control, with the rover upright (tilted, it is only stood up) | the `'action:reset'` handler |
| `range` | Beyond the world's `recallRadius`, or beyond its radius for longer than `T.limits.dwell` | `checkLimits` |
| `fall` | Below the world's `fallY`, or under the ground for `T.limits.buriedDwell`; also an out-of-range rover with no ground under it | `checkLimits` |
| `stranded` | Hung up with no wheel on anything, belly down on a deck's edge, or wedged there and going neither way, for `T.limits.stranded` | `fixedUpdate` |
| `recall` | A place asked for it with `rover.respawn()` | the place |

`T` is `TUNING` in `src/vehicle/tuning.ts`.

Who hears `'rover:respawn'`: the camera cuts; the stream builds the solid cells round the new spot at once; the edge and the ring measure again; the audio plays the respawn sound; the companion pops in beside the rover; the interface waits `RESPAWN_NOTE_FRAMES` frames and then says "Rover reset" or "Rover recalled", unless a run's panel or a place's own notice has spoken for it. Places that keep state about the rover (a run, a fall, a passage, a scripted view) end it there. A ship's trip reads the cause: the reset key ends the trip, any other puts the rover back on a deck (section 6).

Beyond the radius of a world with an ordinary edge the rover also emits `'rover:signal'` with an amount that grows with distance and with time spent out there; the interface shows the weak-signal warning and the audio adds static.

### The edge of a world that ends in its own curve

Seven of the thirteen worlds have a rim of kind `curve` (`RimDef` in `src/contract/ground.ts`): seen from the middle of the world, the ground falls away past the radius into a near horizon. The rover can drive out over it, on round the world, and come in over the opposite horizon, in one unbroken drive. Nothing is announced and no signal fades. Three things make it work, and they agree through one leaf module, `src/contract/edge.ts`:

1. **The ground is level.** Round the radius the terrain is blended to level, and is exactly level from `EDGE.level` on. Nothing stands, grows or roams past the radius.
2. **The picture is bent, not the world.** Every vertex is drawn lower than it stands (`dropAt`): a mix of the world's own curve and a dome centred on the rover, weighted by how far past the radius the rover is (`edgeWeight`, whole from `EDGE.ramp`). `createEdge` (`src/core/edge.ts`) works the numbers out once a frame and hands them to the shaders (`BEND` in `src/render/bend.ts`).
3. **The rover is carried round where nothing can tell.** `EDGE.reach` past the radius, where all there is to see is bare level ground, the rover is moved to the far side.

The following diagram shows the fixed step in which the rover is carried.

```mermaid
sequenceDiagram
  participant Rover as Rover fixedUpdate
  participant Bus as Event bus
  participant Edge as core edge
  participant Cam as Camera rig
  participant Others as Sky, companion, pack effects
  participant Phys as Physics
  Rover->>Rover: checkLimits finds it past the reach and notes carryDue
  Rover->>Rover: wheels, pushes and assists are solved where it stands
  Rover->>Rover: carry moves the body to edgeImage, velocity and spin kept
  Rover->>Rover: drawn rig, tracks and dust moved by the same vector
  Rover->>Bus: rover shift, by edge
  Bus->>Edge: the carry is counted, the dome moves with the rover
  Bus->>Cam: every place the rig keeps moves by the vector
  Bus->>Others: the dust in the air and the companion with its tail move by the vector
  Phys->>Phys: physics.step from the far side
```

Step by step:

1. `checkLimits` sees the rover further past the radius than `EDGE.reach` (plus `CARRY_HAIR`) and notes `carryDue`. It does not end the step: a carry is not a recall.
2. The whole step is worked out where the rover stands: wheels, pushes, assists, hop.
3. As the step's last act, `carry` asks `edgeImage` for the point on the far side. The vector is a whole number of `EDGE.lattice` steps on both axes, so the ground the rover is put down on is, triangle for triangle, the ground it was taken from. The image lies a little short of the reach, so the rover is never carried straight back.
4. Only the body's position changes. Its height, attitude, speed and spin are the ones it had, on its wheels or in the air.
5. The rover moves what it draws itself by the same vector and emits `'rover:shift'` with `by: 'edge'`. It is not a teleport: `'rover:teleport'` is not emitted and nothing cuts.
6. Whoever keeps a place in the world that follows the rover adds the vector in its handler, in the same step: the camera rig (its remembered rover position, its orbit and the camera itself, unless the view is somebody else's), the edge system (the dome's centre), the sky (the dust it hangs in the air round the camera, in `src/world/sky.ts`) and the companion (its place and every joint of its tail). A few packs' effects that follow the rover do the same or forget what they held (for example `src/worlds/pluto/pack/geysers.ts`). So the next picture is the last picture, moved.
7. The physics then steps the body from the far side, over the same level ground.

`'rover:shift'` carries which kind of carry it was (`by`): `edge` for this one, `ring` for a carry round the Wheel (below), and `carry` for a lift's platform or a ship that moves with the rover in it (section 6). Only `edge` ends a run and drops a ghost's recording.

What else knows about the edge:

- **The stream** builds round four points while the rover or its point ahead is past the radius: the rover, the rover moved ahead, and the images of both. The carry swaps the pairs and changes nothing, so no cell is released or asked for because of it (`src/core/stream.ts`).
- **The sites**: a place still waiting where the rover will come in is built before the ones it is leaving (`comesRound` in `src/core/worlds.ts`).
- **The minimap** fades its ground and pips with the bend, so they do not change sides in one redraw (`src/ui/hud.ts`).
- **Located sounds** go down with the bend's weight (`src/audio/audio.ts`).
- **A run** ends `EDGE.ramp` past the radius, well before the carry (section 7).
- **Loose things** are fetched home `EDGE.loose` past the radius (`src/core/physics.ts`).
- **The net**: a rover found further out than a drive could take it (`EDGE.reach` plus `EDGE.slack`) was put there, and is recalled with cause `range`. Under the ground or below `fallY` is a `fall` on these worlds too.

While the picture is not the rover's own (the rover stowed, a cinematic, a scripted or free view) the weight is 0 and the world is drawn with its own curve only. The workshop on Ceres can roll the curve out flat for a look (`claimFlat` in `src/core/edge.ts`, section 10).

### The Wheel: land rolled into a ring

The Wheel is a ring station that is driven on from inside. As it stands it is a flat strip of land, long from north to south; the ground, the colliders and every lookup are those of the strip. The picture rolls the strip round an axis overhead (`src/render/bend.ts`, a slot of the bend's uniform of its own; the arithmetic is `src/contract/ring.ts`). The strip's length is exactly one turn of the roll, so a vertex and its image one length on are drawn at the same point: the far side closes by arithmetic.

**The roll, once a frame.** `createRing` (`src/core/ring.ts`) decides on every frame whether the world in the picture is a ring and writes the roll (`ROLL`): zeros unless the Wheel is `ctx.worlds.shown`, so the roll ends when the Wheel leaves the picture. The roll's centre is where the rover is along the ring; near the pad it is the pad's own place with a wider level column, so that a ship, its lift and the rover on it stand in one rigid column (`ringCentre`, `RING.pad`, `RING.craft`). Where the rover is put somewhere at once the roll is measured again in that event, before anything draws. `?ring=flat` draws the strip level, for comparison.

**The carry round the ring.** The strip has no edge along itself. `checkLimits` notes `carryDue` when the rover is `RING.hold` past an end, and as the step's last act `carry` moves it one length back along the ring (`ringImage`), exactly as round a curved world, and emits `'rover:shift'` with `by: 'ring'`. Nothing ends: a run goes on (the Wheel's lap crosses the line and counts its gates), a ghost goes on recording, and the roll's centre goes with the rover in the handler, so the picture does not change. A rover found `RING.slack` further out than a drive could take it was put there and is recalled. The stream builds round the rover's image near an end (`RING.mirror`), and whatever measures a distance to something on the ring takes its nearest image (`ringNear`).

**The spin's weight.** The Wheel's gravity is its turning (`src/worlds/wheel/pack/spin.ts`). The world's own gravity supplies the weight of a rover at rest on the floor; one push adds the difference that driving makes. Driving with the spin the rover is heavy and its engine labours (the push counts as weight, `RoverPush.laden`); driving against it the rover is light and a hop is a long float; a hop on the spot lands a little along the spin. A second push is the air, which turns with the Wheel and ends a float. On every fixed step the tyres' grip is scaled up so that they still hold a floor of sideways grip when the rover is light. A standing readout says the weight and the way of driving only while it has something to tell, a long float is kept as a record, and `?spin=0` stills all of it. Both pushes are the Wheel's own and reach neither a rover a ship has nor one that flies itself.

**The view.** The land ahead climbs into the upper picture, so the view rests lower than elsewhere (`WorldDef.view`), and pulling it past its floor raises the look to the land overhead. Whatever view placed it, the lens is kept inside the bore and over the floor as drawn.

**Coming and going by ship.** A ring cannot be left as a disc is: sunk by the whole height of a climb, its far side would come down through the ship. So a craft leaves by `ringAway` (`src/contract/ring.ts`, applied in `src/world/space/handover.ts`): the ring sinks only `RING.rise`, and for every metre more it draws away westward, so the craft leaves through the ring's open east face. Through a ship's trip the roll keeps the pad's own centre and column, and a ring that the helm slides is not rolled round a centre that slides with it: the land slides through the roll under the ship.

**Coming and going by flight.** A rover that flies itself really climbs, so `Space.above` only draws the ring away westward, by the rover's height. For that to hold on every flight the rover must stay over the strip: from `RING.draught` up it is free only within `RING.band` of the strip's middle line, by the funnel's own means, and below that the ring's walls hold it. From `RING.rise` up the tracks the wheels laid are wiped, since they would be left hanging in the air. The ship parked on the Wheel's pad follows the pad as it is drawn (`follow` in `src/world/flight/index.ts`) and comes back with it.

### Shores and walls

- **Shore** (`RimDef` kind `shore`: Earth). The island's ground falls to a beach and a level sea bed; the sea is a water body the pack adds (`ctx.water.add` in `src/worlds/earth/pack.ts`). Wherever the water is above its hull the rover floats and paddles (`stepWater`; `'rover:swim'` when it starts and stops), and a plunge emits `'water:splash'`. Nothing in the terrain stops it. Earth's pack adds its own rule: past its ring of buoys a current carries the rover back to the beach, and a rover that gets past the world's radius all the same is set ashore (`src/worlds/earth/pack/shoreline.ts`). A surface can be lifted for a while (`ctx.water.lift`): the wave on Earth does it (section 10).
- **Lakes and lava.** A basin's lake is a water body added by the place that owns it. A body that is not `swimmable` (lava) does not float the rover; what happens to what goes in is the pack's rule.
- **Wall** (`RimDef` kind `wall`). The terrain can raise a range just past the radius whose foot stops the rover. The contract notes that no world ends in one today.

### Falling off decks

Four worlds are made of decks in a void (surface `platforms`: Jupiter, Saturn, Neptune, the black hole). Off a deck there is no ground at all.

1. The rover falls. The chase camera does not dive after it: it watches from above the deck.
2. Below the world's `fallY` (or out past its `recallRadius`), `checkLimits` calls `recall('fall')`.
3. These worlds declare `recall: 'last-safe'`, so the rover is put back where it last stood safely, facing as it faced, not at the port.
4. A rover that cannot fall and cannot drive (belly on an edge, or lying on a prop with its wheels in the air) is recalled as `stranded`.
5. Loose bodies have their own floor, below the rover's, and are put back where they started (`src/core/physics.ts`).

While the rover is under a deck nothing up on the deck is in reach, and the zone on record stands until it is back on top or recalled (`Interactions.update`).

### Saturn's pull under the rings

On Saturn a rover that leaves the rings does not go on falling down: the planet is what there is to fall towards (`createPull` in `src/worlds/saturn/pack/pull.ts`).

1. The pull is one push on the rover (`addPush`) that it feels only with no wheel on anything. A hop over a gap is untouched: the pull begins below the bands, never above them.
2. Once the chassis is clear below the bands, the fall is taken out and the rover is carried inward under the rings at a steady depth, straight for the globe. Off the inner band's inner edge it is pulled in at once and falls as it goes.
3. Each fixed step one test asks whether the rover has reached the cloud tops; if so `rover.recall()` puts it back where it last stood safely.
4. While the planet has the rover, the pack takes the view (`setScripted`): from under the rings, behind the rover, looking past it at the globe. It is handed back with a cut on `'rover:respawn'`, `'rover:teleport'`, `'world:change'` or `'cine:begin'`, and with an eased blend if the rover lands on a band after all. With reduced motion the chase view is kept.

All its numbers are `PULL` and `VIEW` in that file.

### Where to look

- `src/vehicle/rover.ts`: `checkLimits`, `respawn`, `recall`, `noteSafe`, `carry`, `rightInPlace`, `stepWater`.
- `src/contract/edge.ts`: `EDGE`, `edgeImage`, `edgeWeight`, `dropAt`. `src/core/edge.ts`: the `edge` state. `src/render/bend.ts`: the shader side.
- `src/contract/ring.ts`: `RING`, `ROLL`, `ringImage`, `ringNear`, `ringCentre`, `ringAway`. `src/core/ring.ts`: the roll. `src/worlds/wheel/pack/spin.ts`, `src/worlds/wheel/pack/lap.ts`. `src/world/space/handover.ts`: how a craft leaves a ring.
- `src/contract/ground.ts`: `RimDef`. `src/world/water.ts`: water bodies.
- `src/core/physics.ts`: loose bodies. `src/core/camera.ts`: the fall view.
- `src/worlds/saturn/pack/pull.ts`, `src/worlds/earth/pack/shoreline.ts`.

## 9. The black hole

The black hole's world is a station on the rim of a disc of light with a hole in the middle. Its pack is `src/worlds/blackhole/pack.ts`; where everything stands is `src/worlds/blackhole/pack/layout.ts`. This section quotes no numbers for the pull or the clocks: read `pullAt` and `INSIDE_RATE` in `src/worlds/blackhole/pack/layout.ts`, `TIDE` in `src/worlds/blackhole/pack/tide.ts` and `LEAN` in `src/contract/lean.ts`.

What the hole's gravity makes of the light behind it is drawn, not modelled, on the two upper quality tiers (`src/worlds/blackhole/pack/lens.ts`): the far side of the disc arched over the shadow and the thin ring of light round it. The lens only decides whether, and changes over between the two pictures of the hole so that nobody sees both; the verdict comes from the sheet's own first draw, which as a rule is made before the world is shown. A program that does not link leaves the modelled look standing. `?lens=0` and `?lens=1` force it.

### The pull on the decks

Two systems pull, and both act through the rover's push API, tied to this world.

- **The hole's law** (`createHole` in `src/worlds/blackhole/pack/hole.ts`): a push towards the centre that grows steeply as the rover nears it; the law itself is `pullAt`. It acts a little ahead of the centre of mass, so the nose wants to turn inward. It is what the dive is driven against. A drone in the sound bed deepens with it.
- **The tide** (`createTide` in `src/worlds/blackhole/pack/tide.ts`): what the hole does to everything else, in four parts.
  - The floor: a second push that tops the law up to a floor wherever the law alone is weaker than that, as it is out on the station, where the law has all but vanished (`tideAt`). It adds only the difference between the two. It steers a coasting rover and hangs its antenna towards the hole (`RoverPush.steer`, `RoverPush.whip`).
  - The lean: the picture of this world leans towards the hole. The pack only asks (`claimLean`); the core system `src/core/lean.ts` writes the shader numbers every frame and takes the lean away when another world is shown. Only the projected position moves: colliders, shadows and the rover itself stand straight.
  - The dust: slivers streaming in across the decks round the rover (not with reduced motion).
  - The loose: every loose body that is awake is dragged towards the hole, so the pieces of a broken prop slide in over the disc's inner edge.

The tide stands down while the rover is out of the decks' picture: in the fall's well, in the tesseract or in the wormhole's throat (`gone` in `src/worlds/blackhole/pack/tide.ts`). The lean is then asked for none and cut at once, in the same frame the rover is put there, and the dust is hidden. The loose bodies are dragged on through a fall, and left alone only while the rover is away. While the flight has the rover (`ctx.flight.busy`) the lean eases to nothing, so a ship stands upright in the picture before it lifts and as it lands.

### The dive

"How deep?" is one of the world's activities (`createDive` in `src/worlds/blackhole/pack/dive.ts`), and a plain instance of section 7.

1. The pad at the pier's head puts the rover on a mark outside the Safe Line (a painted circle round the hole), nose to the hole, with a full boost tank, and counts down.
2. The rover has to cross the line (the dive's phase goes from `approach` to `inside`), go in as far as the visitor dares, and come back out over the line anywhere round it. Only then does `finish` record it. The score is the metres past the line at the deepest point.
3. The place cancels a dive that never reaches the line, stands still too long past it, or takes too long (`APPROACH_LIMIT`, `STILL_LIMIT`, `RUN_LIMIT`), and on a reset or a recall.
4. Two clocks on posts flank the pier's head, one keeping the rover's own time and one the time of those who stayed on the station. They run together on the station and the rim; the deeper the rover goes, the faster the outside one runs (`outsideRate`). A finished dive's notice gives both totals.
5. "Dive again" rides with the rover for a while after a dive ends.

### Holding an orbit

"Hold an orbit" is the second dare of this world (`src/worlds/blackhole/pack/orbit.ts`; the numbers are `ORBIT` in `src/worlds/blackhole/pack/orbit/plan.ts` and the law is `src/worlds/blackhole/pack/orbit/law.ts`). Its phases are `idle`, `countdown` and `orbit`.

1. **The pad**, on the Safe Line beside the pier's head, puts the rover on a mark just inside the line, nose along it the way the disc turns, with a full boost tank, and counts down. From then to the run's end the pad is out of play.
2. **The trim.** For the length of a run, and only then, three things make going round the thing that holds the rover out of the hole: the tyres are made slick (`rover.setGrip` on every fixed step), the lever by which the pulls turn the nose inward is taken off, and the boost pushes the rover itself along its nose. Outside a run all three are as they were, so the dive's numbers stand.
3. **The run.** One lit ring on the disc is the nearest circle the present speed can hold: it tightens as the rover speeds up. The run panel shows the orbits made, the time left, and the radius and the speed to go round at there. Near its limit two tuning tones sound: still on the ring, rough inside it.
4. **The score** is the angle the rover has gone round the hole since GO, in orbits. Either way round: the sense is fixed by the first stretch, and after that only the furthest reached in that sense counts. A nearer circle scores more, and wants more speed.
5. **The ends.** The clock (the definition's `limit`), the Safe Line crossed outward, and the lip each keep what was made: a fall after most of the time held still counts, and then the fall plays as below. Too small a share of an orbit is no result. The reset key or a recall, a placement by somebody else, a weightless rover, going aboard a ship or lifting off, a quick trip, another world and another run end it with nothing kept.
6. **Again.** "Orbit again" rides with the rover for a while. Every way out goes through `settle`, which puts the grip back.

### Docking: match the spin

"Match the spin" is the third (`src/worlds/blackhole/pack/dock.ts`; where and how large is `src/worlds/blackhole/pack/dock/plan.ts`). A module spins off the station's rim, and the rover has to spin with it before it can sit on it.

The following diagram shows the dock's phases (`DockPhase`).

```mermaid
stateDiagram-v2
  state "idle, the pad offers Cast off" as idle
  state "countdown, afloat on the mark" as countdown
  state "run, match the spin and sink onto the collar" as run
  state "docked, clamped and riding the module round" as docked
  state "adrift, afloat with Dock again on offer" as adrift
  state "reel, towed back to the deck" as reel
  [*] --> idle
  idle --> countdown : the pad is used
  countdown --> run : GO
  run --> docked : rate, nose and place within tolerance for long enough
  run --> run : a bad touch throws the rover back up
  docked --> adrift : Rise held casts it loose
  adrift --> countdown : Dock again
  run --> reel : out of time, out of the bay, or cancelled while afloat
  adrift --> reel : it left the bay
  adrift --> idle : it flew in over the deck by itself
  reel --> idle : let down on the deck
```

1. **Cast off.** The pad on the deck puts the rover on a mark afloat beyond the rim, nose to the module, and counts down. It is refused during a fall, in the tesseract, behind a curtain, while the flight has the rover, and while a rover is being reeled in.
2. **The run.** Float out over the module, spin the rover up until the module stands still under it, line the nose up with the bar across it, and sink onto the collar between the rails. Here turning is a torque (`WeightlessSpec.spin`): the steering changes the rate of turn, the rate is kept when the stick is let go, and the brake takes it off. With the rates, the nose, the place and the height within `MATCH` for `MATCH.hold`, the clamps close and the clock stops. The score is the seconds from GO.
3. **A bad touch** (tyres down with the rate or the nose out) throws the rover back up and gives it a share of the spin it was short of; the rails flash and the clock runs on (`KNOCK`).
4. **Reading it.** Studs on the plate's rim run round at the difference of the two rates and stand still when they match; the rails' caps change colour as the rates match and all is lined up; two tuning tones beat faster the further apart the rates are.
5. **The Still.** Out here the hole pulls, and a rover that hesitates on the mark is carried off. Round the module is a ring of light inside which this system's own push takes back most of whatever else pushes the rover (`STILL`).
6. **Docked.** The clamps hold the rover to its seat and its nose to the bar, and it rides the module round. Rise held casts it loose: adrift, "Dock again" rides with the rover, or it flies home.
7. **The float never ends over the void.** A run that ends with the rover still afloat, and a rover adrift that leaves the bay, is reeled in (`REEL`): the push becomes a tow that lifts the rover clear of everything in the bay and draws it across to the deck, with a line drawn from the pad's mast to the rover; near home it is let down. The world's recall is only the net far outside.

Every way out puts all of it away (`putAway`): the reset key and a recall, a quick trip, a fall, any other placement by somebody else, a ship boarded, another world, the world unloaded.

### Going over the lip

Inside the disc's inner edge there is no floor. Each fixed step the hole asks whether the rover's middle is past that edge (and no cinematic or quick trip has the rover, and the flight is not busy with it); if so `begin` runs:

- `falling` becomes true. A dive in progress is void: it is cancelled with the reason "Crossed the horizon".
- The seconds the rover had spent inside the Safe Line are remembered (they are what the station's line will tell, unless a landing counts a stay of its own).
- The fall's pictures are asked to begin (`descent.begin`), and whoever receives the rover at the end is told to get ready (`landing.prepare()`).

The fall is played, not watched. It is not a cinematic: `state.cinematic` stays false, the HUD stays up, every control is live and the view is the visitor's. There are no bars and nothing to skip.

### The fall's phases

The following diagram shows where a fall is (`Phase` in `src/worlds/blackhole/pack/hole.ts`) and, inside the well, which beat is playing (`Beat` in `src/worlds/blackhole/pack/fall/plan.ts`).

```mermaid
stateDiagram-v2
  state "none, no fall" as none
  state "lip, over the edge and falling by itself" as lip
  state "blackout, the curtain comes down" as blackout
  state "dark, nothing more is shown" as dark
  [*] --> none
  none --> lip : rover middle past the disc inner edge
  lip --> blackout : out of sight, or too long at the lip
  blackout --> well : curtain down, rover moved into the well and set afloat
  blackout --> dark : the pictures could not be shown
  state well {
    [*] --> horizon
    horizon --> plunge
    plunge --> quiet
    quiet --> lattice
  }
  well --> dark : the pictures threw
  well --> none : last beat over, rover handed on or stood on the station
  dark --> none : landing ready, or patience over
  lip --> none : rover placed by someone else
  well --> none : rover placed by someone else, or found outside the well
```

- **lip.** Real physics: the pull drags the rover down the gap and into the hole's black sphere. The fall's clock waits. Once the rover is out of sight (the tests and the time limit are `LIP` in `src/worlds/blackhole/pack/hole.ts`) the interface's curtain is drawn black.
- **blackout.** When the curtain is down, `enterWell` teleports the rover into the well and sets it weightless (`FLOAT`). The curtain lifts a couple of frames later, when the view has cut to the rover.
- **well.** A drum of black far out to the east of the disc, with nothing in it but the rover and what the fall shows (`WELL` in `src/worlds/blackhole/pack/fall/plan.ts` says where, and why there). The rover hangs about the well's axis and everything goes past it: the light of the disc closing to a ring and a point overhead (`horizon`), a storm of sparks (`plunge`), a quiet in which one line of the owner's is read on the HUD (`quiet`; the line is `content.now.center`), and a lattice of amber coming up from below (`lattice`). When each beat begins is `BEATS`; with reduced motion a calm version plays (`STILLS`). The pieces and their sound are `src/worlds/blackhole/pack/fall/descent.ts`; nothing of them is built before the first fall.
- **dark.** If the well could not be built or its pictures threw, the curtain is drawn at once, the rover is put away behind it and the fall ends as soon as its landing is ready.

**All the control, none of the power.** In the well the thrusters move the rover a few metres at most before a second push, the well's own hold (`HOLD`), has it back. What the controls do change is the pace: while sink is held or the thrust is ahead, the fall's clock runs up to `DIVE_RATE` times as fast. The HUD shows this in a standing readout (`'ui:readout'`), fed every frame: the pace, and under it a hint, then the owner's line once the quiet has come.

**The hole owns the bounds there.** A weightless rover is exempt from every limit of its world, so each fixed step the hole checks that a rover in the well is within `WELL.reach` and `WELL.span`; one that is not is stood on the station. One that has lost the float is given it back.

**Every way out puts the fall away** (`settle`): its pieces, its hint to the view, its readout and whatever curtain it has drawn. The reset key, a recall, a quick trip within this world or a test's teleport end the fall where the rover now stands (`leave`, on `'rover:teleport'` and `'rover:respawn'`). A change of world ends it and nothing is said. A pause, a dialog and photo mode stop the fall's clock with the game's.

### The hand-over to the tesseract

A fall arrives on the station unless somebody has offered to receive the rover. That offer is a `Landing` (`src/worlds/blackhole/pack/hole.ts`): `prepare()`, `ready`, `receive(rover)`, `holding`. The tesseract makes it (`hole.setLanding(landing)` in `src/worlds/blackhole/pack/tesseract.ts`).

The following diagram shows the hand-over from the lip to the tesseract.

```mermaid
sequenceDiagram
  participant Hole as hole.ts
  participant Desc as fall descent
  participant Tess as tesseract.ts
  participant Rover as Rover
  participant Bus as Event bus
  Hole->>Desc: begin, at the lip
  Hole->>Tess: landing.prepare()
  Tess->>Tess: ensure builds the place hidden, a slice at a time
  Hole->>Bus: cine fade to black
  Hole->>Rover: teleport into the well, setWeightless(FLOAT)
  Hole->>Bus: cine fade lifts
  loop each frame in the well
    Hole->>Desc: step(dt, rover)
    Hole->>Bus: ui readout
  end
  Hole->>Tess: is landing.ready true
  Hole->>Bus: cine fade to white
  Hole->>Tess: landing.receive(rover)
  Tess->>Tess: clocks rewound, walls made solid, place shown
  Tess->>Rover: teleport to START, setWeightless(FLOAT)
  Tess->>Tess: prompts of the storey listed
  Hole->>Bus: the fall is settled, its curtain lifts
  Tess->>Bus: ui notice with the greeting, ui readout each frame
```

1. **Prepare.** At the lip the hole calls `landing.prepare()`. The tesseract builds itself, hidden, a slice at a time (`ctx.stream.breath` between slices), while the fall is shown. Nothing of it is built before the first fall; once built it stays, hidden, for the next.
2. **Decide.** Shortly before the fall's last beat ends (`FALL.dark`), it is settled how the fall ends. If the landing is ready, the curtain goes white for an instant (`FALL.flash`), on top of the pictures' own flash; with reduced motion there is no white curtain and the hand-over is a cut. If the landing is not ready, the curtain goes black, and the fall waits for the landing for at most `FALL.patience`.
3. **Receive.** `finish` calls `landing.receive(rover)`, which is the tesseract's `admit`. In order: the windows are printed again if the passport has changed, the clocks are rewound, the solid boxes are added to the physics, the place is shown, the rover is teleported to the arrival spot and set weightless again (the teleport would end the float), and the prompts of its storey are listed. A greeting is sent as a `'ui:notice'` on the next frame.
4. **Settle.** The fall is put away and its curtain lifts on the lattice. Because the landing has the rover, nothing is said on the station yet.
5. **If it cannot.** A landing that is not ready in time, answers false or throws has not taken the rover: `finish` teleports it to the station's spawn, as a fall ended before there was a tesseract. A build that throws is given up for good, and every later fall ends on the station. A single arrival that fails takes back what it had put out, and the next fall tries again.

Both systems move the rover themselves and mark it (`moving`), so the `'rover:teleport'` that follows their own move is not mistaken for somebody else placing the rover.

### Floating in it

The tesseract is a lattice of corridors north of the hole, built as a homage to a film's tesseract and credited on a plaque inside (the plaque's card is in `src/worlds/blackhole/pack/tesseract/windows.ts`). It is not a zone and not a site.

- **The float.** The rover is weightless (`rover.setWeightless`): it thrusts and turns as it drives, rises while hop is held, sinks while boost is, and drifts to rest when let go. The camera's chase view has rules of its own for a weightless rover (it may go under it, and a pad's right stick orbits). The HUD's hints and the touch buttons change their words on `'rover:weightless'`.
- **The walls.** Everything that is not corridor is solid for the length of a visit, to the camera as to the rover, so the lens can only be where a rover can.
- **What there is to read.** One window per world along the lowest corridor (the lane), lit if the passport holds that world's stamp and dark if not; a gallery of the owner's experience, skills and projects deeper in; a shelf with a message (below); and at the lane's end the headline of the content's Now section before a pad. Every word comes from the content. Prompts are listed by storey, because a prompt reaches in plan only and the storeys lie over one another.
- **The bounds.** As in the well, a weightless rover has no other net: each fixed step a rover that is not within `inVolume` (`src/worlds/blackhole/pack/tesseract/place.ts`) is stood back on the station.

### The message in the shelves

One wall of one side corridor keeps a low shelf of loose books at its foot, and two pale strands of light along the floor lead to it from the lane (`src/worlds/blackhole/pack/tesseract/message.ts`). It is a puzzle with no timer.

1. **A nudge.** Some of the books are loose, in threes. A rover that noses into a three (a bump: the hull at the shelf at `BUMP.speed` or more), or presses Use beside it (a lunge: this part's push drives the rover at the wall), sends its middle book through into the room beyond: a narrow slit, and a narrow bar of the room's light on the floor behind the rover. That is a dot.
2. **Again**: its two neighbours go, a wide slit and a wide bar. That is a dash. **Once more** and the three are back.
3. **The letters.** Plates over the shelf carry the letters of one word, a chart of dots and dashes hangs in the dim window over the shelf, the readout names the letter the nose is at with its code, and each letter locks when its slits are right.
4. **The word.** The word is one field of the content, the name the owner gave the site (`content.site.worldName`); no other string is ever tried, and nothing of the film's is used. When the whole word is written, the shelf reads it back in light and tone, the window lights, and the owner's own line is shown in it. From then the card is the owner's.
5. **Kept.** How the shelf stands is kept in the browser, nudge by nudge (`src/worlds/blackhole/pack/tesseract/message/store.ts`): it is the one thing in the tesseract that is the same on the next visit. "Put the books back" is offered only with the nose at the shelf, and only once the rover has been away from it since the word was last spelled.

A book goes only on a fixed step on which the hull is at the shelf, and the step reads the body itself, not the interpolated pose. No book is a body: they are instances moved along a written path, so the shelf is the same on every run. Anything that fails gives an inert shelf of plain books (`?message=0` asks for that), and a throw in the play sets a jam that lasts until the next arrival.

### The two clocks

Inside the horizon the outside clock runs faster than the rover's own by one fixed ratio, `INSIDE_RATE`. A visitor can check it, because both are shown ticking together:

- **The readout** on the HUD, fed every frame a rover is inside (`'ui:readout'`): a stopwatch of the stay, the years gone by outside (`yearsOutside` in `src/worlds/blackhole/pack/time.ts`; the day of the year runs beside them unless motion is reduced), and under them the way back in words for where the rover is. With the nose at the loose shelf that last line is the shelf's.
- **The board** in the world, over the pad at the lane's end, printed again whenever the count of years changes (`src/worlds/blackhole/pack/tesseract/counter.ts`).

Every visit starts the count afresh and nothing of it is kept between visits. The stay stops counting when the way out begins, so the number told afterwards is the number last seen.

### Leaving, and what is said on the station

The following diagram shows the way out through the pad.

```mermaid
sequenceDiagram
  participant Dev as Visitor
  participant Tess as tesseract.ts
  participant Hole as hole.ts
  participant Rover as Rover
  participant Bus as Event bus
  Dev->>Tess: use the pad where the lane stops
  Tess->>Rover: setHeld(true)
  Tess->>Bus: cine fade to black
  Tess->>Tess: when the curtain is down, leave runs tidy
  Tess->>Bus: cine fade starts to lift
  Tess->>Hole: hole.back(true, whole seconds shown)
  Hole->>Rover: teleport to the station spawn, refillBoost
  Hole->>Hole: arrived builds the line and calls the onReturn listeners
  Hole->>Bus: ui notice with the line, on the next frame
```

- `depart` holds the rover and draws the curtain; after `LEAVE.fall` plus `LEAVE.dark`, `leave(true)` runs.
- `tidy` puts the place away: the rover's weight is back, the solid boxes are removed, the prompts unlisted, the group hidden, the readout taken away, and the curtain told to lift.
- `hole.back(fetch, stay)` teleports the rover to the station's spawn with a full boost tank and calls `arrived(stay)`.
- The reset key, a recall or a quick trip lead out too: the tesseract hears `'rover:teleport'` or `'rover:respawn'`, finds the rover outside the lattice and calls `leave(false)`, which tidies and tells the hole without fetching the rover. A change of world tidies and says nothing.

On the station, `arrived` does two things:

1. It builds one line with `returnLine` (`src/worlds/blackhole/pack/time.ts`): how long the rover was gone by its own clock, and how long that was out here by the rule of `INSIDE_RATE`. The line is sent as a `'ui:notice'` on the next frame that is not a cinematic's. The seconds are the stay the tesseract counted; after a fall with no landing they are the seconds the rover had spent inside the Safe Line before it went over the edge.
2. It calls the `onReturn` listeners. The dive uses this to offer "Dive again" when the hole took a dive.

The rover's return is also heard: when the tesseract sends the rover back itself (`leave(true)`), it plays the respawn sound, and so does the hole when it stands a rover found outside the well on the station. If every other world's stamp is in the passport, the finale may begin by itself once the rover has been back a while (section 11).

### Where to look

- `src/worlds/blackhole/pack.ts`: what is installed, in what order, and the sites.
- `src/worlds/blackhole/pack/layout.ts`: `pullAt`, `outsideRate`, `INSIDE_RATE`, the spots.
- `src/worlds/blackhole/pack/lens.ts` and `src/worlds/blackhole/pack/lens/`: the light-bending.
- `src/worlds/blackhole/pack/hole.ts`: the pull, `begin`, `enterWell`, `finish`, `leave`, `settle`, `Landing`, `back`.
- `src/worlds/blackhole/pack/fall/plan.ts` (beats, the well), `src/worlds/blackhole/pack/fall/descent.ts` (the pictures and their sound), `src/worlds/blackhole/pack/fall/curtain.ts` (the shared curtain), and the pieces beside them in `src/worlds/blackhole/pack/fall/`.
- `src/worlds/blackhole/pack/tesseract.ts`: `admit`, `tidy`, `depart`, `leave`, the readout. `src/worlds/blackhole/pack/tesseract/place.ts` (the layout, `inVolume`, the solid boxes), `src/worlds/blackhole/pack/tesseract/windows.ts` (the windows and the gallery), `src/worlds/blackhole/pack/tesseract/counter.ts` (the year board), `src/worlds/blackhole/pack/tesseract/message.ts` and `src/worlds/blackhole/pack/tesseract/message/` (the loose shelf).
- `src/worlds/blackhole/pack/tide.ts`, `src/worlds/blackhole/pack/drift.ts`; `src/contract/lean.ts`, `src/core/lean.ts`.
- `src/worlds/blackhole/pack/dive.ts`, `src/worlds/blackhole/pack/orbit.ts`, `src/worlds/blackhole/pack/dock.ts`, `src/worlds/blackhole/pack/time.ts`, `src/worlds/blackhole/pack/finale.ts`.

## 10. Things that happen on the worlds

These are played where the rover is driving. None takes the view or covers the HUD, and none holds the rover but the count before the stair's timed climb. Each has a wait that runs down only in free time, or begins only at a gesture the visitor makes, and each is put away at once when something else takes the rover.

### The wave on Earth

Now and then a wall of water rolls in on Earth's south beach (`src/worlds/earth/pack/wave.ts`; its shape and numbers are `WAVE` in `src/worlds/earth/pack/wave/form.ts`, what it does to the rover is `src/worlds/earth/pack/wave/force.ts`, how it is drawn is `src/worlds/earth/pack/wave/look.ts`).

The following diagram shows a wave from the horn to the wash (`WavePhase`).

```mermaid
stateDiagram-v2
  state "calm, the wait runs down in free time" as calm
  state "warning, the horn has sounded" as warning
  state "rolling, the wall comes in" as rolling
  state "breaking, inside the shoal" as breaking
  state "wash, it runs out up the sand and drains back" as wash
  [*] --> calm
  calm --> warning : the wait ran out in free time, or the horn post was used
  warning --> rolling : the warning time is over
  rolling --> breaking : the crest reaches the shoal
  breaking --> wash : the crest has run out up the beach
  wash --> calm : drained, one line said, the wait starts over
  warning --> calm : subsided for a run, or settled
  rolling --> calm : subsided for a run, or settled
  breaking --> calm : settled
```

1. **When one comes.** A wait runs down in free time only, counted with the physics: the rover on Earth, not stowed and not held, no cinematic, flight, quick trip or scripted view, no run, and no card being read. On arrival the wait is drawn from `WAVE.every`; the first time in a visit that the rover reaches the sand it is cut to `WAVE.first`. When it has run out, a wave starts once the time has been free for a while without a break and the rover was not placed lately. `?wave=0` lets none come by itself.
2. **The horn.** A horn sounds, and `WAVE.lead` seconds later the wall rises far out to the south. The horn post on the beach calls one in at once, with the usual warning; during a run it is refused, and while a wave is on its way it says so.
3. **The water is real.** The sea is lifted by the wave (`ctx.water.lift`): the rover floats on the lifted surface, the buoys and whatever is loose ride it, and the camera keeps its lens over it. The wave pushes: down its face, along with the bore, back out with the wash, and up. Inside `WAVE.shoal` it slows and breaks; it runs out up the sand at `WAVE.runup` and drains back over `WAVE.wash`.
4. **The ride.** Riding is being in the lifted water near the crest, going shoreward fast enough, inside the ring of buoys; a ride begins at sea. The metres ridden are counted, and the wave's score is its longest ride. A ride long enough is reported to the activity `earth.wave` (`ctx.activities.report`). One line is said when the wave is over: that it was ridden and what that earned, that it took the rover up the beach, that it rolled over the rover, or that the rover outran it. Nothing is said to whoever only watched.
5. **What it leaves alone.** A run that begins well before landfall: the wave subsides, without a word. A run that begins later: the wave lands, and says nothing. Another world, a trip between worlds, a quick trip's curtain, a cinematic, the world unloaded: it is settled at once (the lift cleared, the mesh hidden, the readout gone), and the wait starts over. A reset or a trip within Earth voids the ride and the wave carries on.

### A meteor shower

On the Moon and on Mercury the sky falls every few minutes of free driving outside the places (`src/world/meteors/index.ts`; each world installs the one kit with its own table, `src/worlds/moon/showers.ts` and `src/worlds/mercury/showers.ts`).

The following diagram shows a shower (`MeteorPhase`).

```mermaid
stateDiagram-v2
  state "idle, the wait runs down in free time" as idle
  state "warning, streaks cross the sky" as warning
  state "falling, rocks are marked and land" as falling
  state "passing, the streaks thin out" as passing
  [*] --> idle
  idle --> warning : the wait is out, the time is free and a site is found
  warning --> falling : the first rock is down
  falling --> passing : no rock is left in the air
  passing --> idle : the shower has passed
  warning --> idle : settled at once
  falling --> idle : settled at once
```

1. **When.** A wait runs down in free time only: the rover on this world, not stowed, held, weightless or afloat; no cinematic, quick trip, photo, scripted view or run; nothing the flight has (`ctx.flight.busy`); no card in focus; some time since the rover was last placed. A shower begins when the wait is out, the time has been free for a while, the rover is outside every place's disc, and a site for a big rock has been found; with none found for long enough it begins anyway, as small rocks and flashes beyond the horizon.
2. **The warning.** Streaks begin to cross the sky ahead of the camera, quicker and quicker, with a low note; the readout comes up. Small rocks follow.
3. **A big rock** is marked before it lands: a ring of light on the ground and a column over it, near where the rover will be, with a ping from that spot. Its streak appears, and then it lands.
4. **The landing**, in one fixed step and in this order: loose things round it are thrown, the crater is dug (`TerrainWorldApi.dig`: the terrain changes its own ground, its collider and the drawn tiles, which `src/world/terrain/tiles.ts` cuts again), the meteorite is left in it and stones are thrown out. The sky flashes, dust goes up, and a ring of dust runs out along the ground; as that ring reaches the rover, the rover is thrown and the camera shakes (`src/world/meteors/force.ts`).
5. **It passes.** After the last big one the streaks thin to nothing, falling notes play and one line says the shower has passed.
6. **What ends it.** If the time stops being free while a shower is on it subsides: nothing more is marked, what is marked lands, and it is over without a word. A change of world, a trip between worlds, a curtain, a cinematic, the rover placed, carried or stowed: it is settled at once. `?meteors=0` allows none; `?craters=0` lets the showers dig nothing.
7. **The craters stay.** The newest bowls are kept in the browser and dug again when the ground is next built (`src/world/terrain/fresh.ts`; what a sane bowl is, is `src/contract/meteors.ts`). Clearing the records empties that store (`'activity:records'`, heard in `src/world/terrain.ts`). A dig that is refused or too slow switches digging off for the visit, and the showers go on without.

### The stair of rocks off Ceres

At Ceres's rim a stair of rocks leads up off the world to a lookout (`src/worlds/ceres/pack/hop.ts`; the numbers and the law are `src/worlds/ceres/pack/hop/plan.ts`, the colliders and the two pushes are `src/worlds/ceres/pack/hop/field.ts`).

1. **Climbing.** The rover drives up a ramp onto the first rock. The lowest jumps are ordinary Ceres jumps. Higher up Ceres has let go: the visitor lines up on the pulsing lip and the marker over it, drives for the edge and hops, and the next rock draws the rover across the gap and down onto its crown. A catch shows: salt from under the wheels, a shiver of the view, a chime one step higher each rock. Rolling off an edge goes nowhere: the rock brings the rover back, and a hop made away from both neighbours drifts back.
2. **The Lookout.** On top the view rests higher and all of Ceres is drawn below. A cairn takes "Light the beacon", which stays lit on every later visit. A painted lane is the way down: a long fall that the rover brakes, with the nose free to turn.
3. **The timed climb** is the activity `ceres.hop`, with phases `idle`, `countdown` and `run`. The pad puts the rover on the first rock's crown and holds it for the count. Each first landing on a higher rock is a split, measured against the best climb's. Two wheels on the Lookout for a moment stop the clock.
4. **It ends without a time** on the reset key or a recall, the wheels on Ceres's ground for a while after GO, the clock's limit, the rover going weightless, going aboard a ship or lifting off, and (the service's own) a quick trip or another world. "Climb again" rides with the rover afterwards.
5. **The rule of the free rover.** While the flight has the rover, or it is stowed, weightless or held by another, nothing is fed to the readout, nothing is said or sounded, the beacon's prompt and "Climb again" are unlisted, and a climb is not started.

### Planting

Stop the rover on open ground on any world and, a moment later, a ring of white light shows on the ground just ahead of the nose and the ordinary interact prompt offers to plant something there (`src/world/mark.ts`; the law and the numbers are `MARK` in `src/contract/mark.ts`; the keeper is `src/core/marks.ts`).

1. **The offer.** What is offered is whatever that ground grows on that world, by the world's own rules of where each of its species grows (`PlantLayers.rootAt`). The offer is one interactable that is never added or removed: it is parked out of everybody's reach while nothing is offered. Nothing is offered while the flight has the rover, nor in a place, a run, the air, the water, a dialog or photo mode.
2. **It takes no for an answer.** A few offers in a row driven away from and it waits for a longer stop, a few more and it waits longer still, for the visit (`MARK.ignoredAfter`, `MARK.quietAfter`). It is never shut off.
3. **Planting.** Interact, and a sprout comes up: one more plant of its kind in the species' own instanced mesh (`standBy`). The companion cheers.
4. **Growing between visits.** What was planted is kept in the browser as a short tuple (the world, the species, the spot, the second it was planted, its heading, the height its kind grows to). Its size is not kept: it follows from its age by the visitor's own clock, whether the page is open or not. A visitor who comes back after long enough is told how it has grown. All of a world's planted things stand while the rover is on that world.
5. **Tender, then a tree.** What was just planted cannot be destroyed by driving on. A snapped one is stood again once the rover is well past. A tree's collider is never grown into the hull.
6. **Digging up.** Drive up to a planted thing for its card; press twice there to dig it up, once more to put it back. Nothing else is removed for the visitor: a spot that was built over is moved to clear ground nearby, or the plant sleeps in the store. Clearing the records leaves the garden, as it leaves the stamps.

The passport dialog has a "Planted" panel that reads the same keeper (`src/ui/mark.ts`); it is read-only, and works the heights out from the ages each time it is refreshed. `?mark=0` stands nothing and offers nothing for one visit.

### The workshop's benches

Beside Ceres's landing pad is a yard of workbenches where the visitor throws switches to see how this site is built (`src/worlds/ceres/pack/workshop.ts`). Each bench has a pad; the rover drives onto it and uses it, the lever is thrown, and the world round the rover changes. All of it is the real thing, read from or switched in the running engine:

| Bench | What the lever does | File |
| --- | --- | --- |
| Wireframe | Every triangle of the picture as three lines | `src/worlds/ceres/pack/workshop/wire.ts` |
| Shapes | Every collider in outline, the ground's height grid and the rover's own hull and wheel rays among them | `src/worlds/ceres/pack/workshop/shapes.ts` |
| Meters | The frame's draw calls and triangles on the HUD against the budget the world is held to (`src/contract/budget.ts`), and a sweep of frame times on the bench | `src/worlds/ceres/pack/workshop/meter.ts` |
| Bend | The planet's curve rolled out flat (`claimFlat` in `src/core/edge.ts`), along a ruler laid on the ground | `src/worlds/ceres/pack/workshop/ruler.ts` |
| Cells | The stream's cells drawn on the land, lit as they are built, and a pad that releases the land and lets it build again | `src/worlds/ceres/pack/workshop/cells.ts` |
| Glow | The post-processing chain stood aside (`claimPostAside` in `src/render/postfx.ts`) | `src/worlds/ceres/pack/workshop.ts` |
| Seed dial | A rock and this world's own plant, grown from a number | `src/worlds/ceres/pack/workshop/seed.ts` |
| The frame | A board: one frame, in the order the game runs it | `src/worlds/ceres/pack/workshop/words.ts` (`frameCard`), on the easel of `src/worlds/ceres/pack/workshop/benches.ts` |

- **The leashes** (`src/worlds/ceres/pack/workshop/breaker.ts`). The four levers that change the picture itself (wireframe, shapes, bend, glow) go back the moment the rover is more than `YARD.leave` from the yard's middle. The meters and the cells go with the rover anywhere on Ceres's ground, because what they show is what changes as it drives. The breaker's pad by the gate, the reset control, a run, a ship, a flight, a quick trip and leaving the world put everything back at once, from the event itself.
- **The warm-up.** What the levers need (the collider lines and their program, the ruler, the wireframe's index of every geometry) is not built with the place. It is made by a warm-up that starts only for a visitor who has been in the yard, slow, for a while (`YARD.stillSpeed`, `YARD.stillSeconds`), or at a lever's first throw. It is a list of small pieces of work run through `ctx.stream.run` inside the frame budget. A lever thrown before its part is done waits behind a pulsing lamp and says how far its part has come.
- **The watchdogs stand down.** `ctx.state.inspecting` is true while the rover is in the yard with one of the four picture levers thrown, or a rebuild begun there is still building: those frames say nothing about the machine (section 12).
- **The way there.** The Moon's bay for this very project offers a quick trip to the workshop and leaves word (`WORKSHOP_CALL` in `src/contract/workshop.ts`), so that the visitor is pointed at it on arrival.

### In the sky meanwhile

Every world's sky hangs its two neighbours (`src/world/sky/bodies.ts`), and two skies have something that crosses them (`src/world/sky/train.ts`). Over the ground of Earth and of Mars a string of steady points of light comes up in single file, crosses and goes out one by one: the first pass some time after an arrival, the next at a fixed interval after each began. Above the home world, once the lander is whole, one point crosses: the ship that waits. Both begin only while that world's look is the whole of the sky, no trip is on and the game has started; a trip that begins under one fades it out. In a ship's trip the same string passes the windows close by, as things and not as points, while the ship leaves or comes to one of those two worlds (`src/world/space/convoy.ts`). With reduced motion nothing in the sky moves.

### Where to look

- `src/worlds/earth/pack/wave.ts` and `src/worlds/earth/pack/wave/`.
- `src/world/meteors/`, `src/contract/meteors.ts`, `src/world/terrain/tiles.ts`, `src/world/terrain/fresh.ts`.
- `src/worlds/ceres/pack/hop.ts` and `src/worlds/ceres/pack/hop/`.
- `src/world/mark.ts`, `src/world/mark/collars.ts`, `src/core/marks.ts`, `src/contract/mark.ts`, `src/ui/mark.ts`.
- `src/worlds/ceres/pack/workshop.ts` and `src/worlds/ceres/pack/workshop/`; `src/contract/workshop.ts`, `src/contract/budget.ts`.
- `src/world/sky/train.ts`, `src/world/space/convoy.ts`.

## 11. The passport, the outfit, the finale, photo mode, the companion and the college visit

### The passport

The passport holds one stamp per world (`src/core/passport.ts`). The module-level object `passport` reads the browser's storage by itself, so the page view can show the count even where the 3D world could not start; `createPassport` adds the system that watches the rover.

The following diagram shows a stamp landing.

```mermaid
sequenceDiagram
  participant Pass as Passport system
  participant Store as Browser storage
  participant Subs as onChange listeners
  participant Bus as Event bus
  participant UI as Interface
  Pass->>Pass: update, rover in the port zone long enough
  Pass->>Store: write the stamps
  Pass->>Subs: changed()
  Pass->>Bus: ui notice with the stamp line
  Bus->>UI: toast shown
  Pass->>Pass: audio.tone plays the chime
```

- A stamp is earned the first time the rover has stood in the world's port zone for `DWELL` seconds. The home world's is earned the moment the rover is on it in a started visit, wherever on it, and is said `HOME_SAID` seconds later: on a visit that starts there, that is when the opening sweep has handed the rover over.
- The system never stamps behind the start screen, a cinematic, a quick trip's curtain or a trip in the air (`ctx.worlds.travelling`), so a stamp for a world reached by ship lands after touchdown, where its toast is read.
- A rover that flies itself and comes down on another world is granted that world's stamp as its weight comes back, wherever on the world it landed (`passport.grant`, called from `src/world/flight/solo.ts`).
- The stamp's line may carry a rider: what the stamp earned besides (`setStampRider`; the outfit, below). The last of the other worlds' stamps adds a sentence saying where the finale waits.
- Stamps are places visited, not results: clearing the records leaves them.

Who listens (`passport.onChange`): the passport dialog (`src/ui/passport.ts`, refreshed if open), the companion (it cheers a new stamp), the outfit, the Grand Tour, the tesseract's windows (reprinted at the next arrival), the boards aboard the Mars ship and the finale's sign.

### What a stamp earns the rover

The stamps dress the rover (`src/core/outfit.ts`; the table is `src/contract/outfit.ts`):

- Every world's stamp but the home world's earns a paint in that world's colours (`LIVERIES`). A count of stamps earns a pennant on the whip with one band per stamp, then bright lamps; every world's stamp earns a ring of lights round the beacon.
- **Wanted and worn are two things.** What is kept in the browser is what the visitor wants: a paint, or "newest", and three switches. What the rover wears is worked out from that and the passport on every read, so nothing kept can dress a rover in what it has not earned, and a passport that is emptied undresses it.
- **Over time.** Until the visitor picks a paint, every new stamp repaints the rover by itself (the first stamp of a passport never does). The system hands the rover what is worn (`RoverApi.wear`: colours and vertices of meshes the rover already draws) at boot and after every change of the choice or the passport. The paint turns over a short while as the rover drives; it is cut where the picture stands still anyway (the game paused) and where stamps are lost.
- **What is said.** The words ride on the stamp's own line, after its count, so one arrival is one toast. What is still unsaid after a few seconds of open game goes out as a notice. A visitor who comes back with stamps from before there were outfits hears once what they earned.
- The visitor chooses in the Rover panel of the passport dialog (`src/ui/outfit.ts`). `?outfit=all` and `?outfit=stock` force what is worn for one visit and keep nothing.

### The finale

The finale is a site of the black hole's world (`src/worlds/blackhole/pack/finale.ts`), awake while the rover is at the station.

- **The sign.** A board on the station says how many stamps are missing (and which, once few are left); when none is, it carries the closing card.
- **By itself, once.** When no stamp but the black hole's own is missing (`passport.missing` is 0), the finale has never been shown (`passport.finalePlayed` is false), and the rover has stood on the station, free, for `LEAD` seconds, the finale begins. "Free" means nothing else has the rover or the camera: no cinematic, quick trip, trip, scripted view or run, the flight not busy, the rover not held, stowed or weightless, and no Grand Tour armed or running. It never starts on top of an arrival: not until `ARRIVAL.rest` seconds after the rover was last placed on this world, and then only once it has driven a little from there or `ARRIVAL.latest` seconds have gone.
- **It is played.** Nothing is taken from the visitor: the HUD is up, the rover drives and the view is the visitor's own. One light per world rises out of the deck round the rover, each on its own note, and the ring goes with the rover over the station and down the pier (`ROUND`). The view is given a rest only, a little under its own, so that it looks up at the ring. The closing card comes up line by line on the HUD's readout: a generic line with the passport's count, the site's name over the owner's, and the headline of the content's Now section. The score rises with the lights (`AudioApi.swell`).
- **Hurrying it is driving on.** The lights are let go, and leave at several times their pace, when the rover is more than `REACH.leave` from the station's middle, when the pad is used again, when a run starts, a ship is boarded, or the rover is weightless, stowed or placed by somebody else. On another world they are gone at once.
- **Marked as shown from its first frame.** `passport.markFinale()` is called as it begins, so however it ends it does not start by itself again. A notice after the first show says where the pad is.
- **Again.** A pad in front of the sign plays it. The pad is listed from the moment no stamp is missing; while the lights are up it lets them go instead. While a Grand Tour is on, the pad says why it waits.
- With reduced motion it is a still version: the lights come on where they stand, one by one, in a ring round the place the rover was, and go out afterwards.

**The old one, behind its parameter.** `?finale=directed` keeps the finale as it was first built: a short cinematic of its own. `state.cinematic` is set, `'cine:begin'` is sent, the HUD is away, the bars are in and the rover is held; the ring hangs over the pier and is seen from one scripted shot that drifts in; the card is read under the picture through `'cine:caption'`; and it can be skipped (`'cine:skip'`). The lights, the notes, the show's times, the sign and the pad are the same. It is the one director of a cinematic left in the game.

### Photo mode

Photo mode (`src/ui/photo.ts`) is one more owner of the screen. The world stands still, the HUD makes way and the camera is the visitor's.

1. **Open.** The photo key, the pad's right stick pressed, or the HUD's camera button (`'action:photo'`, `photo.toggle`). `open()` refuses before the start, over a dialog or the page view, during a cinematic or a quick trip, behind a drawn curtain, and while the rover is put away. A played trip does not stop it.
2. It sets `state.photo`, remembers the picture's settings, reads the camera's current orbit (`rig.readOrbit`) so that taking it over moves nothing, and tells the interface (`onChange`), which pauses the game, locks the input and makes the HUD inert exactly as for a dialog.
3. **While on.** A paused game does not update the camera rig, so photo mode runs a frame callback of its own and hands the view to the rig every frame (`setPhotoView`, which places it at once). The game's frame gives only the far-cull its turn. A drag, the arrow keys or a pad's right stick orbit; the wheel, a pinch or the triggers zoom; a bar of settings changes the field of view, the tilt and the look.
4. **The looks** draw nothing new: they scale the exposure of the tone curve and the glow of the post-processing chain, and both are put back on the way out.
5. **Save.** One frame is rendered and copied to a 2D canvas in the same task (the renderer does not keep its drawing buffer). An optional caption strip is drawn under the picture on that canvas. The PNG goes to the share sheet on a touch device where the browser can share files, and is a download everywhere else.
6. **Close.** Escape, the pause key, the pad's B or Start, or the photo control again. Everything is put back as it was found: the settings, the rover's visibility, the camera's exact pose. A run in progress goes on where it stopped.

A cinematic that begins closes photo mode first (`beginCine`).

### The companion

The companion (`createCompanion` in `src/world/companion.ts`; its name is the constant `COMPANION_NAME`) is one system that belongs to no world. It has no body: it touches nothing.

The following diagram shows what the companion is doing (`CompanionMode`).

```mermaid
stateDiagram-v2
  state "hidden" as hidden
  state "follow, beside the rover" as follow
  state "stream, tucked in behind at speed" as tucked
  state "idle, in front of a standing rover" as idle
  state "attend, over an interactable in focus" as attend
  state "guide, circling something not yet visited" as guide
  [*] --> hidden
  hidden --> follow : may be shown, pops in beside the rover
  follow --> tucked : the rover gathers speed
  tucked --> follow : the rover slows
  follow --> idle : the rover has stood still a moment
  idle --> follow : the rover moves
  follow --> attend : an interactable comes into focus
  idle --> attend : an interactable comes into focus
  attend --> follow : the focus is lost
  idle --> guide : the visitor has done nothing for a while
  guide --> idle : time is up, or the visitor stirs without driving off
  guide --> follow : the rover drives off
  follow --> hidden : cinematic, curtain, trip, aboard a ship, rover stowed, scripted view or switched off
```

The mode is worked out afresh every frame, so the arrows are the usual paths, not the only ones: the companion is hidden from any mode the moment it may not be shown, and after `attend` it goes to `idle` instead of `follow` if the rover is standing.

- It is out of the picture during a cinematic, behind a quick trip's curtain, during a trip in the air, while the rover is on or in a ship, while the rover is stowed, while the world on show is not the rover's, and while a scripted view has the camera (`canShow`). Its hello on a new world waits for the trip's end (`'flight:trip'`).
- It never flies across the map: on `'rover:teleport'`, `'rover:respawn'` and `'world:change'` it pops in beside the rover. On `'rover:shift'` it is carried with the rover by the same vector, which is not an arrival, so nothing pops.
- It reacts: a flip on `'rover:hop'`, and a heart or a spark over its head with a few plucked notes on a first landing (`'world:unlock'`), a medal (`'activity:finish'`), a new stamp and a planting.
- The visitor's switch is in the pause menu. The interface asks with `'companion:show'`; the companion keeps the choice in the browser's storage and answers with `'companion:change'`, which is also how the interface learns that there is a companion to offer a switch for.
- With reduced motion it only follows.

### The college visit, after the start

Section 1 covers how the college link starts a visit. Afterwards:

- The visit begins on Ceres, at the Commons, with the Mars ship on the pad, so the reader can fly on. Ceres is open to all (`WorldDef.open`), like the black hole, so it is also a quick-trip stop on any visit.
- Ceres's pack (`src/worlds/ceres/pack.ts`) builds the Commons with the world and, as sites built on approach, a project yard, a hall of achievements, a "why this subject" exhibit and a teams exhibit, beside the workshop and the stair of rocks (section 10). Every word on the exhibits is the content's (`content.projects`, `content.college`), and a section the owner has not written yet is marked as a placeholder.
- The page view leads with the Application block on this link.
- The pause menu has a row that copies the college link (`collegeLinkRow` in `src/ui/college.ts`).

**The reader's checklist.** On this link, and only there, Ceres counts the cards of the application that the reader has had in front of them for as long as it takes to read them (`src/contract/checklist.ts` is the agreement, `src/core/checklist.ts` the keeper, `src/worlds/ceres/pack/checklist.ts` what happens in the world, `src/ui/checklist.ts` how it shows).

1. **An item** is one card of the application as the content has it: each card of Ceres's chapter, each entry of the college sections, each project. A group whose section is a placeholder is listed, marked as one, and not counted.
2. **The watcher** is a tracker, not a guide: it reads the pad in focus, where the rover is, the view's yaw and the store, and steers nothing. It runs only while the rover is free on Ceres (started, no cinematic, no curtain, no trip in the air, not stowed or weightless, the flight not busy).
3. **The clock.** A card counts as seen when it has been on the HUD without a break for its reading time (`ChecklistItem.seconds`, between `CHECKLIST.least` and `CHECKLIST.most`). Leaving starts the clock again from nothing; so does a mark taken away. The clock stands while a run is on.
4. **The mark** is made with a soft pluck; the mark that completes the count sends one notice and a short chime. What is kept is the item's place and a hash of its words, so a card that is rewritten is one nobody has seen.
5. **The pointer.** The marker in the HUD is fed every frame (`'ui:checklist'`) and points at the nearest group that still holds something unseen, and on that group's own ground at the nearest unseen card.
6. **Other sides.** The page view marks a card that its reading head has had up, and both the pause menu and the page have a "Start over". A change made there is said there: only a change made in the world sounds in the HUD. A board by the landing lane says the count and opens the page view.

`?checklist=drafts` counts the placeholders too, as a review aid.

### Where to look

- `src/core/passport.ts`, `src/ui/passport.ts`.
- `src/core/outfit.ts`, `src/contract/outfit.ts`, `src/vehicle/outfit.ts`, `src/ui/outfit.ts`.
- `src/worlds/blackhole/pack/finale.ts`.
- `src/ui/photo.ts`; `setPhotoView` and `readOrbit` in `src/core/camera.ts`.
- `src/world/companion.ts`, `src/world/companion/creature.ts`.
- `src/core/college.ts`, `src/ui/college.ts`, `src/worlds/ceres/pack.ts` and `src/worlds/ceres/pack/`.
- `src/core/checklist.ts`, `src/contract/checklist.ts`, `src/worlds/ceres/pack/checklist.ts`, `src/ui/checklist.ts`.

## 12. Settings over time

### Quality tiers

There are three tiers, `low`, `medium` and `high` (`TIERS` in `src/core/quality.ts`). A tier fixes the pixel ratio, shadows and their map size, bloom, and a `detail` factor for optional detail.

**Where it starts.** A `?q=` parameter wins, then a tier stored from an earlier visit; either pins the tier. Otherwise a touch device starts on `medium` and everything else on `high`, unpinned.

**Stepping down by itself.** Once a second `Game.measure` compares the frame rate with a threshold (`SLOW_FPS`, or `SLOW_FPS_HIGH_TIER` on the top tier). After `SLOW_SECONDS_BEFORE_STEP_DOWN` slow seconds in a row it calls `quality.stepDown()`, which gives things up in order:

1. First the stream's reach: how far the dressing is built round the rover, in up to `REACH_STEPS` steps down to `STREAM.minReach`. A step that would take nothing away is skipped.
2. Only then one tier, without pinning or storing it.

The watchdog stands down while the tier is pinned, in debug mode, before the start, while paused, while a place shows the engine's own workings (`state.inspecting`: the workshop's levers), and while a world is loading or has only just finished (`worlds.settling`). A hidden tab resets its counters.

**Stepping up.** The reach comes back one step after a run of easy frames (`observe`, called by the stream on driven frames), and more slowly after every return that did not last. A tier, once given up, does not come back by itself.

**The visitor's choice.** The HUD's quality button cycles the tiers (`NEXT_TIER`), and the pause menu sets one directly. Both call `ctx.quality.set(tier)`, which pins and stores it.

The following diagram shows the tier over a visit.

```mermaid
stateDiagram-v2
  [*] --> high : fine pointer, nothing stored or asked
  [*] --> medium : touch device, nothing stored or asked
  high --> medium : stepDown, after the reach steps
  medium --> low : stepDown, after the reach steps
  low --> medium : the visitor sets or cycles the tier
  medium --> high : the visitor sets or cycles the tier
  high --> low : the visitor sets or cycles the tier
```

The diagram shows a visit with nothing stored or asked, the automatic steps, and the HUD button's cycle (low, medium, high, low). A stored tier or `?q=` starts the visit on that tier, whichever it is, and the pause menu sets any tier from any other. Once the tier is pinned (by `?q=`, a stored tier or the visitor's choice) the automatic steps no longer happen.

**What follows a change.** `'quality:change'` carries the settings. The game switches shadows and resizes the renderer to the new pixel ratio; the post-processing chain reconfigures, or releases its buffers on a tier without bloom; the sky applies its own settings; the stream rescans its cells; while the Wheel is on show the ring looks the lights' shadow views up again; the black hole's lens changes over between the drawn and the modelled picture of the hole; the interface shows the tier. The shared dressing follows the new `detail` (the scatter in `src/world/scatter.ts`, the dressing's sectors in `src/world/dress/dress.ts`, the plants' layers), and so do a few packs. Systems that read `detail` only when they are built (the black hole's dust, the number of beings a pack sends roaming) keep what they built.

The post-processing chain has a watchdog of its own: if multisampling is what makes frames slow, it switches to the cheaper anti-aliasing for good (`watchFrameTime` in `src/render/postfx.ts`). It too passes over the frames of an inspection.

### Reduced motion

`ctx.reducedMotion` is decided once, in `Game.create`: the system's reduced-motion setting, or `?motion=reduced`. It does not change during a visit. What it changes over time:

| Flow | With reduced motion |
| --- | --- |
| Start | No camera sweep: the chase view is a cut. The start screen leaves at once. |
| Camera | No shake, no widening of the field of view on boost; the hand-over to and from a scripted view is a cut; the start screen's view does not drift. |
| The seat | No flight in or out of the rover's eye, no sway, and the horizon never banks. |
| Standing the rover up | A cut, not an arc. |
| A ship's trip | The `CALM` plan: nothing swept (a globe fades out where it is and in where it goes), nothing shaken, a slower top pace at the helm; the flames do not lean; a trip cut short draws a dark curtain, never a white one. |
| The glow at the swap height | A dark dip in place of the white (`SPACE.dip`). |
| The rover's own flight | A lower top speed in open space, with no building up (`SOLO.space.calm`). |
| Quick trip | The curtain's fades are cuts. |
| The wormhole | Three stills with black curtains that cut; nothing hurries. |
| The fall | The calm version (`STILLS`): nothing rushes, shakes, strikes or flashes. |
| The black hole's tide | No dust; the lean is steady, without its surge. |
| Docking | The module turns slowly enough that a rover that does not spin at all is within tolerance (`SPIN.calm`); a bad touch shakes nothing. |
| Holding an orbit | No rest hint, no shake, and the ring does not pulse. |
| The message | A book turns to the room's light where it stands; the window lights as a cut. |
| Finale | Played: the lights come on where they stand and nothing follows. Directed: one fixed shot. |
| A ghost | Weaker, with slower fades; where it is put somewhere it fades out and in instead of blinking. |
| The Grand Tour | The medal marks are longer (`TOUR.calm`), since a rover that flies itself is slower. |
| The wave | A lower, slower wall (`WAVE.calm`), thinner spray, nothing shakes. |
| The stair on Ceres | No shiver, no salt, steady lips and marker; the law itself is calmer. |
| Planting | The sprout is simply there; the ring of light neither breathes nor sinks. |
| The workshop | Levers and lamps change at once and nothing pulses. |
| The sky's string of satellites | It stands still. |
| The score | A narrower stereo, and nothing else. |
| Companion | It only follows. |
| Saturn's pull, the launch complex's view of the pad | The chase view is left alone. |
| Touch controls | No haptic tick. |

The interface's root carries the class `is-reduced`, so the stylesheets cut their own transitions.

### Sound and music

- **The switch.** `'action:mute'` comes from the N key, a pad's Back button, the HUD's sound button, the pause menu's sound switch and the cinematic layer's sound button. N works during a cinematic and behind a quick trip's curtain.
- **The audio answers.** `setMuted` (`src/audio/audio.ts`) stores the choice, fades the output and emits `'audio:mute'`. The interface shows it on the HUD, the cinematic layer and the pause menu.
- **At boot.** A stored mute or `?mute=1` starts the visit silent (the parameter silences this visit without changing the stored choice). Because the interface is built before the audio, the audio repeats `'audio:mute'` on `'ready'` when it is muted. As a net, the interface also reads `audio.muted` every `POLL_INTERVAL`.
- **Cost.** Nothing of the audio exists before the start gesture, and a muted session never builds the audio graph at all: it is created on the first unmute.
- A pause is not a mute: on `'pause'` the audio fades the world's sound out and stops the notes that were scheduled ahead; on resume the world's sound fades back in (the stopped notes do not return) and the score's grid starts again.
- **Music** is apart from Sound. The pause menu's Music control sets the score's level (`MusicLevel`) with `'music:set'`; the audio keeps it in the browser, answers with `'music:change'`, and says it once on `'ready'`, which is how the interface learns that there is a control to show. `?music=0..3` sets it for one visit. With the music off the mix is what it was without a score.

### The view

The choice between the chase view and the view from the seat (section 3) is a setting too: `'view:set'` from the pause menu's View row, `'action:view'` from the view key and the HUD's button, answered with `'view:change'` and kept in the browser. `?seat=0` and `?seat=1` force it for a visit without touching what is kept.

### Touch against keyboard

- **The first guess.** `ctx.isTouch` is the browser's coarse-pointer media query, read once. It decides the starting quality tier, the start screen's control hints, and whether the touch controls are mounted at boot.
- **The device in use.** The input system records the device of the most recent real activity (`lastDevice`: `keyboard`, `touch` or `gamepad`). The interface copies it to its root element every `POLL_INTERVAL` (`setDevice`), and the stylesheets show the key caps and hints that match. A direction or a press from the pad in a dialog switches it at once. The words a trip or a lift says about its controls follow the same device.
- **The touch controls** are mounted on the first touch or pen contact even on a device that did not start as touch, and are visible only while driving input is live and touch is the device in use (`sync` in `src/input/touch.ts`). Their Use button appears only while something is in focus, with that item's prompt.
- **In a dialog** the same devices steer the dialog: arrows and WASD or the pad's d-pad and stick send `'ui:nav'`, the pad's A `'ui:accept'`, its B `'ui:back'`. A held direction repeats after `NAV_DELAY` and then every `NAV_REPEAT`.
- **Layout.** On a touch device or a small screen the interface switches to its top layout (the class `is-top`, in which the card shares the top of the screen with the run panel) and uses a smaller minimap (`applyLayout` in `src/ui/index.ts`). It lays out again on `'resize'` and when a breakpoint changes.
- **Weightless.** On `'rover:weightless'` the touch buttons Hop and Boost become Rise and Sink, and the HUD's hints change with them.
- **At a ship's helm.** On `'flight:helm'` the stick and the buttons are the helm's, and their labels say what they do on this leg.

### Where to look

- `src/core/quality.ts`: `Quality`, `stepDown`, `observe`. `src/core/game.ts`: `measure`.
- `src/render/postfx.ts`: the chain's answer to `'quality:change'`, `watchFrameTime`.
- `src/core/game.ts` (`Game.create`): `reducedMotion`, `isTouch`.
- `src/audio/audio.ts`: `setMuted`, `unlock`, `setMusic`.
- `src/input/input.ts`, `src/input/touch.ts`, `src/input/gamepad.ts`: `lastDevice`, the menu actions.
- `src/ui/index.ts`: `setDevice`, `applyLayout`, `toggleMute`, `setTier`.
