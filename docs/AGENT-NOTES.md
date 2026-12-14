# Notes for the next agent

You are taking over a large, working project. This file is the short version: what it is, the
rules its owner has set, how to check your work, where things are, and the mistakes that have
already been made once. The other files in this folder are the long version; read
[architecture.md](architecture.md) before you change anything structural and
[development.md](development.md) before you run anything.

## 1. What this is

A drivable 3D portfolio in the browser, called **Zemanister**. (It began as "Outpost": three
environment variables read by `vite.config.ts` still carry that name, and "the outpost" in
comments and text means the base on the Moon.) A visitor drives a rover on thirteen small
worlds: the Moon, the Wheel (a ring habitat), Mars, Mercury, Venus, Earth, Jupiter, Saturn,
Uranus, Neptune, Pluto, Ceres and a black hole. Places on the worlds show the owner's work;
Ceres holds a college application and a workshop that shows how the site itself is made.

There are four ways between the worlds: by ship (the rover drives aboard and the trip is
played from inside), by the rover's own flight from a launch plate, by a quick trip from the
map, and through a wormhole between Saturn and the black hole. There are activities with
medals, records and ghosts of the best run, a passport of stamps that repaints the rover, a
grand tour of all the worlds, a photo mode, a view from the rover's seat, a generated score
for each world and a companion creature.

Press **T** while driving or choose **Tools** in the pause menu. The rover tools cover
project demos, a 90-second portfolio tour, the travel journal and photo missions, the
garage, guitar and vinyl, weather and the signal hunt that leads to the developer room.

Vite, TypeScript, three.js and Rapier. No server, no database, no asset files: every model,
texture and sound is generated in code. About 240,000 lines.

## 2. The model in one page

- **One scene, thirteen worlds.** Every world stands at its own centre in a single scene
  (`src/worlds/layout.ts`). Only the world the rover is on is shown.
- **Data and pack.** A world is data files in `src/worlds/<id>/` (definition, ground, places,
  sky, sound, feel, words, life) plus a `pack.ts` that is fetched and built when the visitor
  first arrives. Inside a world, places are built round the rover as it drives
  (`src/core/worlds.ts`, `src/core/stream.ts`). Nothing is built at start for a world that is
  not shown.
- **The game context.** `Game.create` (`src/core/game.ts`) makes one `GameContext`
  (`src/types.ts`) that every module is handed. Things that run each frame are *systems*
  (update, fixed step, dispose), installed in a fixed order from `src/main.ts` and from the
  packs.
- **Contracts.** `src/contract/*` are leaf modules holding the numbers and types several files
  must agree on (ids, ground, sky, feel, the edge, the lean, the ring, ships, space, ghosts,
  liveries, the tour, the checklist, the score, and more). They import nothing from the rest.
- **Events between layers.** The interface (`src/ui/`, plain DOM) and the game talk through the
  event bus (`GameEvents` in `src/types.ts`), not by calling each other.
- **One uniform moves the picture.** A single shared array uniform, patched into every
  material (`src/render/bend.ts`), lowers the far ground of a small planet so its horizon
  curves (`src/contract/edge.ts`), leans everything towards the black hole
  (`src/contract/lean.ts`) and rolls the Wheel's flat strip of land into a ring
  (`src/contract/ring.ts`). Only the projected position moves; physics is that of the flat
  world. What is drawn somewhere other than where it stands must also be culled, lit and
  shadowed for where it is drawn: `src/core/lean.ts` and `src/core/ring.ts` wrap three's view
  tests for that.
- **The rover** (`src/vehicle/rover.ts`) is driven in the physics' fixed step. Worlds change how
  it drives through `WorldFeel`; winds and pulls are `RoverPush`es; it can be held, stowed or
  weightless, and it can be carried (moved with everything that follows it) without a cut.
- **A trip is played.** `src/world/flight/` runs a trip as legs (`plan.ts`, `trip.ts`) with the
  rover free inside a ship; the ship never moves: the world sinks and slides under it, then
  hands over to a globe in open space (`src/world/space/`). The rover's own flight
  (`src/world/flight/solo.ts`) shares that space. `ctx.flight.busy` is true for all of it.
- **Content.** Every word about the owner comes from `src/content.ts`.

## 3. The owner's rules

These came from the owner, most of them after something was built the wrong way first. Treat
them as requirements.

1. **Do not commit, push, stash or reset unless asked.** The owner commits by hand. Expect a
   large uncommitted working tree.
2. **Port 5173 is the owner's preview. Never use, restart or stop it.** Start your own server
   on another port (section 5). Saving `vite.config.ts` restarts that preview too: ask first.
3. **One browser and one test server at a time.** Parallel browser runs have crashed the
   owner's machine. If you hand work to sub-agents, they write code and run the typecheck;
   only one of you ever drives a browser.
4. **Invent nothing about the owner.** Personal text comes only from `src/content.ts`. What
   has not been written yet is a placeholder, flagged `placeholder: true` and shown with
   `PLACEHOLDER_LABEL`. Do not add contact details that are not already there, and do not
   reword text that is written in the owner's voice. In copy, comments and documents write
   "the owner", "the applicant" or "they": nobody has said which pronouns to use, and "he"
   has already had to be taken out of two lines that visitors read.
5. **No cut-scenes.** A set-piece is played: the camera and the controls stay live and the HUD
   stays up. No letterbox bars, no locked camera, no Skip button. The way to hurry is to hold
   thrust. The fall into the black hole (`src/worlds/blackhole/pack/hole.ts`, `pack/fall/`),
   a trip by ship and the finale are all built this way.
6. **Forces must be felt.** Wind, weather and gravity that only decorate read as broken. If
   something is meant to pull or throw the rover, it must do so plainly.
7. **The physics does what the picture says.** Fall off Saturn's rings and you are pulled into
   Saturn. Drive over a small planet's horizon and you come round the other side in one
   unbroken motion, with no cut, blink or respawn.
8. **"Like X" means it looks like X.** An original take on a film's set was rejected and the
   faithful look was kept. But nothing of the original's own is ever used: no footage, sound,
   music, dialogue, characters, logos or wordmarks.
9. **No real maker, vehicle or network is named** in any string, identifier, file, key,
   comment or document. The two ships are "the Moon lander" and "the Mars ship". The one
   exception is a credit plaque inside each ship and one in the tesseract.
   `scripts/ships.mjs --only names` searches the page, the source and this folder for them.
10. **Travel does not need a rocket.** The rover may fly itself from the first minute; only
    the ships wait for the lander to be stacked.
11. **It must not lag as it grows.** Keep to the draw-call and triangle budgets
    (`src/contract/budget.ts`, measured by `scripts/perf.mjs`), build nothing before it is
    needed, and allocate nothing per frame.
12. **An empty sky or empty ground reads as unfinished.** Fill it with something that belongs
    to that world.
13. **Everyone can play.** Keyboard, touch and gamepad; a calmer version of every set-piece
    under reduced motion; a line for screen readers on every HUD readout.

## 4. How the code is written

- Almost every file opens with a long header comment: what it does, why, and the numbers it
  was tuned to. **When you change a number, rewrite every comment that quotes it.** Arithmetic
  nobody has driven is marked "Reckoned, not driven."
- A pack adds things to its own world only and removes all of it in `dispose`.
- Every system exposes a `debug` object so that a script can start it, read its state and
  measure it. A feature without one cannot be checked.
- Every feature has a check script under `scripts/` that drives the real game and fails when
  an expectation is not met. When you change a feature, run its script; when you change
  shared code, run them all, one at a time.
- No dead code, no allocation per frame, no strings built per frame.
- A test of "is the visitor free" includes `!ctx.flight?.busy`. A system that hints the view's
  rest writes its hint every frame its condition holds and `null` once when it ends.
- Recipes for the common changes (content, a card, a place, an activity, a world, a sound, a
  setting, an event) are in [development.md](development.md).

## 5. How to check your work

```sh
npx tsc --noEmit                                   # always, after every change
npm test                                           # gameplay, world data and exhibit checks without a browser
OUTPOST_PORT=5191 npm run dev:test                 # your own server: fixed port, no hot reload
node scripts/shot.mjs --url "http://localhost:5191/?autostart=1&mute=1&q=high" --out shot.png
node scripts/perf.mjs --url "http://localhost:5191/" --worlds moon,blackhole --quality high
node scripts/seam.mjs --url "http://localhost:5191/" --worlds moon --bearings 51
node scripts/ships.mjs --url "http://localhost:5191/" --only played --out /tmp/ships
```

- The page exposes a debug API at `window.__zemanister`: `ready`, `teleport(zone | {x, z,
  heading})`, `state()`, `drive({throttle, steer, boost, hop} | null)`, `cam(...)`,
  `look(position, target)`, `failures`, `renderStats()`, and `systems[name].debug` for each
  system. The full reference is in [development.md](development.md).
- The scripts, one per feature: `lens`, `wormhole`, `wave`, `dock`, `ghost`, `outfit`,
  `finale`, `ships`, `solo`, `ring`, `cockpit`, `music`, `tour`, `orbit`, `message`,
  `meteors`, `hop`, `checklist`, `mark`, `workshop`, `exhibits`, `demos`, `travel`, `garage`,
  `tools` and three general ones, `shot`
  (a picture), `perf` (a lap against the budgets), `seam` (the carry round a world, one fixed
  step at a time). Each takes `--url` (there is no default, and port 5173 is refused), most
  take `--only` and `--out`. Several run for ten minutes or more.
- Useful URL parameters: `autostart=1`, `mute=1`, `q=low|medium|high`, `zone=<id>`,
  `motion=reduced`, `companion=0`, `for=college`, `for=recruiter` (the portfolio tour),
  `rocket=0..3` (how much of the lander is stacked). All of them are listed in
  [development.md](development.md).
- Stop your server when you are done, and confirm the owner's on 5173 is still running.
- **What scripts cannot tell you.** Headless Chrome has no real GPU, so GPU time is not
  measured. Nobody has yet played this by hand on a phone, in Safari or Firefox, with a
  gamepad, or listened to the audio by ear; the generated score in particular has never been
  heard. Say so when you report.

## 6. Where things are

| To change | Look in |
| --- | --- |
| The owner's text, projects, application | `src/content.ts` |
| What exists in a world (places, activities, sky, ground, feel, sound) | `src/worlds/<id>/*.ts` |
| What a world builds and does | `src/worlds/<id>/pack.ts` and `pack/` |
| The inspectable objects beside chapter boards | `src/world/dress/exhibit.ts` and `src/worlds/<id>/pack/exhibit.ts` |
| Rover tools and the short portfolio tour | `src/ui/tools.ts`, `src/ui/route.ts`, `src/ui/projectDemos.ts`, `src/ui/projects/` |
| Photo missions, postcards and journal | `src/ui/album.ts`, `src/ui/albumPrint.ts` |
| The garage, sound studio, weather and signal hunt | `src/ui/garage.ts`, `src/ui/studio.ts`, `src/world/weather.ts`, `src/ui/hunt.ts` |
| The hidden developer room | `src/worlds/moon/pack/lab.ts` (`moon:lab`) |
| The Moon's places | `src/world/zones/` |
| Mars's places and colony | `src/world/mars/` |
| The Wheel and its roll | `src/worlds/wheel/`, `src/core/ring.ts`, `src/contract/ring.ts` |
| How the rover drives, and its paints and fittings | `src/vehicle/` (`rover.ts`, `tuning.ts`, `outfit.ts`), a world's `feel.ts` |
| The camera and the view from the seat | `src/core/camera.ts`, `src/core/camera/` |
| World loading and streaming | `src/core/worlds.ts`, `src/core/stream.ts` |
| The edge of a curved world | `src/contract/edge.ts`, `src/core/edge.ts`, `src/render/bend.ts` |
| Activities, medals, records, ghosts | `src/core/activities.ts`, `src/core/ghosts.ts`, the world's `places.ts`, `src/ui/records.ts` |
| A trip by ship | `src/world/flight/` (`index.ts`, `trip.ts`, `plan.ts`, `helm.ts`, `dock.ts`, `aboard.ts`) |
| The two ships | `src/world/rocket/` (the Moon lander), `src/world/liner/` (the Mars ship), `src/contract/ship.ts` |
| The rover's own flight | `src/world/flight/solo.ts`, `src/world/flight/solo/` |
| Open space, globes, the hand-over | `src/world/space/`, `src/contract/space.ts` |
| The wormhole | `src/world/wormhole.ts`, `src/world/wormhole/`, `src/contract/wormhole.ts` |
| The passport, liveries, the tour, the finale | `src/core/passport.ts`, `src/core/outfit.ts`, `src/core/tour.ts`, `src/worlds/blackhole/pack/finale.ts` |
| The black hole: pull, fall, tesseract, lens, dock, orbit | `src/worlds/blackhole/pack/` |
| The college link, its checklist and the workshop | `src/core/college.ts`, `src/core/checklist.ts`, `src/worlds/ceres/` |
| Planting | `src/core/marks.ts`, `src/world/mark.ts` |
| Meteors and digging the ground | `src/world/meteors/`, `src/world/terrain/` |
| Post-processing, quality tiers, budgets | `src/render/postfx.ts`, `src/core/quality.ts`, `src/contract/budget.ts` |
| The interface | `src/ui/` (DOM), `src/ui/styles/` |
| Sound and the score | `src/audio/`, `src/audio/score/`, a world's `sound.ts` |
| The checks run on world data at start | `src/worlds/check.ts` |

## 7. Mistakes already made once

- **A directed sequence where play was wanted.** The fall into the black hole, the flight
  between worlds and the finale were each first a film with a Skip button. Each was rebuilt
  as played. Do not build another.
- **A teleport where motion was wanted.** The first way round a planet let the ground drop,
  launched the rover and moved it behind a blink. The working design keeps the physics ground
  level, bends only the picture, and carries the rover by a vector that is a whole number of
  ground-pattern steps, so nothing on screen changes on the carry.
- **A force too gentle to notice.** The Mars dust devils, the black hole's pull and the
  wormhole's mouth were each sent back or fixed for being weak. A parked rover whose tyres
  hold across a pull is not being pulled: ease its grip.
- **An original design where a likeness was asked for.** See rule 8.
- **Things in the sky placed where the driving camera never looks.** The chase view shows
  only the lowest dozen degrees of sky, and the name badge covers its top-left. Planets hung
  higher were never seen.
- **Judging by where things stand, not where they are drawn.** Anything the bend, the lean or
  the roll moves on screen can be culled or shadowed by its unmoved position.
- **A "buried" rule that fired under a deck.** On worlds of platforms a rover well below a slab
  is falling, not buried (`buriedBelow` in `src/vehicle/tuning.ts`).
- **Inputs held across a hand-over.** A key still down when a set-piece begins should move the
  rover at once but must not count as "hurry" until it has been let go.
- **A check that tested itself.** Most first-run failures of a new check script were the
  script: it measured during a rest the game takes after placing the rover, held a control
  from before a hand-over, drove off a place because of a pull, or compared two views that
  were never the same. Settle from the code whether the game or the check is wrong before
  changing either, and never loosen a limit to make a real defect pass.
- **Test harness habits.** Run browser checks one after another. Start a fresh browser every
  few runs. Keep the machine awake for long runs. Scripted drives hit boulders and leave small
  decks, so use the bearings the scripts already know or open ground.

## 8. State of the project

This section goes stale first. Check the code and the owner before relying on it.

- **Built and checked by script:** the thirteen worlds and their activities; the curved
  horizon and the unbroken drive round seven of them; the Wheel's roll and its carry round
  the ring; the black hole's pull, its played fall, the tesseract, the light-bending, the
  dock, the orbit and the played finale; the wormhole; the wave on Earth; trips by ship and
  the rover's own flight; ghosts, liveries, the tour; the college world, its checklist and
  the workshop; planting; meteor showers; the stair off Ceres; the seat; photo mode; the
  companion. Rover tools add six project demos, a five-stop portfolio tour, the garage,
  three photo missions with journal and postcard exports, a music loop, moving weather
  and a signal hunt that opens the Moon's prototype bay.
- Nine written chapters have inspectable objects at the landing place. The Moon presents
  the owner's work in its places. Ceres and Saturn still have placeholder chapters.
- **Waiting on the owner:** the text of every college section, the remaining chapters and
  the black hole's "Now" line, real project evidence
  (images, links, a résumé); whether the companion keeps its name; where the site is hosted;
  a listen to the generated score.
- **Not yet verified by a person:** see the end of section 5.
- **Known tight spot:** the Moon is the busiest world; its busiest view stands near its
  draw-call budget, and anything added there must be measured with `scripts/perf.mjs`.
- **Mars after the terrain and exhibit work.** With the automatic weather forecast and
  no ship on the pad, a 40-second medium lap peaked at 156 calls and 320,568 triangles.
  The four spawn points reached 173 calls and 327,550 triangles. The budget remains
  180 calls and 400,000 triangles. Use `scripts/tools.mjs --only weather` for a check at
  full storm strength and `scripts/perf.mjs` for the lap and views.
- **Earlier measurements, before the terrain and exhibit work.** On the top tier all thirteen worlds
  are inside their rows, with and without a ship on the pad. Without a ship: on the medium
  tier Mars's views from the base and the dunes read 184 draw calls of 180; on the low tier
  the Moon's views from the garden and the gym read about 283,000 and 281,000 triangles of
  265,000, and three more views are within one per cent over. With the Mars ship standing
  (`?rocket=3`, what a visitor sees once the lander is built), the view from a port's spawn
  towards the ship is heavier: on the medium tier Mercury reads 190, Venus 186, Earth 184
  and Mars up to 193 of 180; on the low tier Mars's dunes read 138 of 130. Those are
  12-second laps; the script's default lap of 40 seconds also found a third of a second at
  414,000 triangles on the Moon's medium tier and half a second at 194 draw calls on
  Earth's. What was cut to get there: far scatter reaches four fifths as far on the medium
  tier and half as far on the low one (`src/world/scatter/sectors.ts`), the far-cull
  shortens its distances under a port's wider lens (`src/core/farcull.ts`), domino pips are
  flat squares, Earth's fingerposts and boards are welded, the standing Mars ship is one
  mesh below the top tier. The Moon's ground is about 128,000 triangles in such a view on
  every tier; a coarser ground on the low tier is the lever nobody has pulled, and the
  scatter's sectors do not yet know about the wider lens. Whether to cut further or raise
  the rows is the owner's decision. No frame time has been measured on a real device.
- **Medals** for the orbit, the Wheel's lap and float, the stair off Ceres and the tour were
  set from scripted drives, and the readings are written beside each in the worlds' data. No
  hand has driven them.
