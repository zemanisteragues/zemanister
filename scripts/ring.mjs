#!/usr/bin/env node
/**
 * The ring: the Wheel, a strip of land rolled up into a ring and driven on from inside. This
 * checks the roll of the picture, the seam where the strip's two ends meet (one fixed step at
 * a time, as scripts/seam.mjs does for a planet's edge), the spin that makes its weight, the
 * lens, the two ways a craft leaves and comes back, and that nothing of it is left on any
 * other world. What is built and why is written down in src/contract/ring.ts (the numbers and
 * the arithmetic), src/core/ring.ts (the roll, and what is in view), src/render/bend.ts (the
 * roll and the unroll in the shaders) and the pack under src/worlds/wheel. This drives
 * `window.__zemanister.systems.ring.debug` (`d`), the pack's `wheel:ground`, `wheel:spin`,
 * `wheel:lap` and `wheel:land`, and the flight's `debug` (`f`) and its `solo` (`s`), and FAILS
 * when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/ring.mjs --url "http://localhost:5191/" --out /abs/ring
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, meteors, mark and the parameters a group needs are set by
 *                       this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       data, arrive, look, vanish, seam, circle, spin, lens, travel, runs,
 *                       calm, clean, moon, flat, eye.
 *   --quality <tier>    high | medium | low. Default high (shadows on). The seam is always
 *                       stepped twice over: on this tier, and on low (no shadows).
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write ring.json (every check, and what each group recorded),
 *                       the pictures for the eye and the two shots of a seam whose picture
 *                       test failed. Default: nothing is written, and the pictures for the
 *                       eye are not taken.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of
 * the checks in the ring's specification, as the build plan amends them):
 *   data     1   no world-data problem in the console at boot; outside its walls and beyond
 *                its margins the ground is void, and the margins are ground; `periodic()`,
 *                `seamClear()`; the floor's map is there; the cells under the wheels, the
 *                triangles drawn and the one collider are what the strip's numbers give.
 *   arrive   2   a placement at the Roundhouse: the world, the roll on, its radius, the
 *                source of its centre, the unroll, the view's tests, no failure.
 *   look     3   it is a ring (three points through `d.map`); the look is raised by a 300 px
 *                drag, by the pad's right stick and by a look key, each bringing the wall of
 *                land and then the pond overhead into the picture; the pond is drawn; the
 *                view is back after driving on; photo mode reaches the pond.
 *   vanish   4   a sweep of the view from level to straight up: groves and gates stay drawn,
 *                the plants' count does not fall as the view tips past 30 degrees, and no
 *                view of it is over the tier's draw calls.
 *   seam     5   the carry, one fixed step at a time, northbound and southbound, with shadows
 *                and without: one carry, by one length, nothing felt, nothing said, the
 *                picture and the minimap as they were, the rover's shadow under it on every
 *                step, the east wall's pattern unbroken across the Meridian, nothing coming
 *                or going, nothing released; carried back on reversing; and, zoomed right out
 *                and pitched low through a carry, the lens over the drawn land, between the
 *                walls, with nothing of the floor between it and the rover.
 *   circle   6   once round along the road: the odometer, back where it began, the passport
 *                and the place as they were, the stamp's line counting every world.
 *   spin     7   the weight at rest, northbound and southbound; hops and floats; the air; the
 *                grip's floor and the bend held; whose pushes; the engine's share; and the
 *                numbers the medals are set from (REPORTED).
 *   lens     8   widest zoom and lowest pitch, north and south, and in photo mode: the lens
 *                over the drawn floor; against the east wall, the lens between the walls.
 *   travel   9   by ship to the Moon and back with the helm in hand, and five times by the
 *                rover's own flight: the roll's centre and column on the way to the lift,
 *                the ship rigid, the ring sinking 86 m and then drawing away west, the land
 *                clear of the craft, the lens inside the bore, the hand-over, the sky's
 *                turn, no program of the ring's linked.
 *   runs     10  `wheel.lap` both ways round across the seam (their seconds REPORTED), and a
 *                float kept as a record.
 *   calm     11  reduced motion: the sky stands, the weight is what it is.
 *   clean    13  the Wheel unloaded from the Moon: nothing left, three's tests its own again.
 *   moon     14  after a visit to the Wheel, the Moon is the Moon: no push in a hop, the same
 *                braking distance.
 *   flat     15  ?ring=flat: nothing is rolled and everything else works.
 *   eye      16, 17, 18   pictures for a person (only with --out).
 * Check 12 (the budgets) is scripts/perf.mjs's: `--worlds wheel --quality all`.
 *
 * WHAT IS DIFFERENT FROM THE CHECKS AS WRITTEN, and why.
 *   3  The three points are measured from the roll's CENTRE, which at the spawn lies between
 *      the rover and the pad (the plan's M3), not from the rover. "R north" is a quarter of a
 *      length towards -z. Which way a drag, the stick and the keys must go to raise the look
 *      is tried both ways and judged against the first-visit notice: a drag UP, the stick UP
 *      and I. The rig reads all three "as a drag: down looks down", so a drag down, the stick
 *      down and K lift the lens and look down on the rover. What comes into the picture
 *      overhead is judged by the pond's own disc: straight overhead is at the picture's very
 *      edge after a drag of 300 px. "The view is back" is judged against the view at rest
 *      WHERE THE DRIVE ENDS (the rover put down again on the spot), not against the rest at
 *      the spawn: there the rover faces the ship 24 m off and the port view has the rest look
 *      15 degrees up at it (src/world/flight/portview.ts); six seconds on, north of the ship
 *      and facing away, the rest is the world's own, level.
 *   5  The drive begins 90 m short of the end, so that it is at speed 20 m short of it, and
 *      follows the road (a pursuit, continuous across the carry, the road being periodic).
 *      The rover's shadow is judged on the road against ITSELF: a patch of the road in the
 *      step's frame and in the same frame drawn again with the rover's meshes casting no
 *      shadow (the game stands paused between two steps, so nothing else of the picture
 *      differs). The patch is 1.5 m from the rover's middle, away from the sun, or up to
 *      0.4 m to either side of that point along the line across the sun's: of those nine
 *      points, the one the lens sees clearest of the rover itself (of its footprint, from
 *      the ground up), which must be by 0.08 m on the ground. The one point as written cannot
 *      be read driving north. At the Meridian the road runs 23 degrees west of north and a
 *      shadow falls 65 degrees west of north, so the point lies 1.12 m ahead of the rover's
 *      middle and 1.00 m to its left, 6 cm outside the left tyres' outer faces, and the
 *      chase view, from behind, has the rear left wheel in front of it: with the shadow and
 *      without, it read the same tyre (1.000 at the most, and never under 0.93, on 109 steps
 *      of 109; southbound the same point lies 6 cm outside the rear right wheel on the lens's
 *      own side, and read 0.825 at the most). Reckoned from the rig and the tyres' places,
 *      not seen; and by the same reckoning the point 0.4 m aside is seen 0.12 to 0.24 m
 *      clear of that wheel driving north, 0.3 m driving south. Every one of the nine is in
 *      the shadow of the hull itself, whichever way the rover faces: the sun, 31 degrees up,
 *      reaches it through the hull's tub, 0.9 m over the road and at most 0.4 m from the
 *      tub's middle, and at that height a circle of 0.4 m lies inside the tub with 0.14 m
 *      to spare (TUB of src/vehicle/mesh.ts: 0.54 m from the middle line to the flank for
 *      a quarter of a metre either side of the middle, 0.37 beyond; northbound and
 *      southbound it is in the shadow of a wheel as well). A step in which no point is
 *      seen clear of the rover, or the patch is out of the picture or under the HUD, counts
 *      against the shadow: it is held on 0.9 of the steps shot. "The lit floor 6 m further on" cannot
 *      be read from the chase view: the same lane 6 m on lies behind the rover's own wheel
 *      and fender in the picture (southbound, behind their unlit side: it read eight times
 *      darker than the shadow), a patch beside it is other paint (the Meridian's "000" lies
 *      across the road there, dark on the road), and the soft blob under the rover darkens the
 *      first patch with no sun at all. The minimap's change across the carry is held to the
 *      LARGEST change over any nine steps of the forty before it: the map is redrawn every
 *      fourth frame and pans in whole pixels, so one stretch of nine steps may hold no pan
 *      and the next a pan both ways. The stretches in which the rover goes past the end,
 *      where the map takes its place round the ring, are held to that limit as well, and
 *      are no part of what is usual. The east wall's pattern is judged in three still
 *      pictures from above the Meridian (10 m short of the end, in the hold past it, and 10 m
 *      past it after the carry), not on every step: a free view cannot be taken between two
 *      steps without cutting the view that the steps are judged by.
 *   6  The road passes 25 m east of the spawn: "from the spawn" is the road abeam of it, which
 *      lies 4 m outside the Roundhouse's disc: so the place and the passport are read in the
 *      frame the rover comes round to where it began, not after it has braked a dozen metres
 *      further on, into the disc.
 *   7  "At 14 m/s" is the pace the rover holds: its drive fades out towards its top speed of
 *      14, so its speed stops rising at 13.4 northbound (the engine labouring) and 13.5
 *      southbound. The weight is judged in the written range AND against the spin's own law
 *      at the speed held. The bend is driven southbound from 130 m north of the centre to
 *      60 m north of it. `worlds` is two pushes (the band's draught is the flight's own
 *      funnel now). The floats are flown along the Rise's run-out, from just past its lip:
 *      the road has a gate across it every 94.5 m, and a float of 55 m and more would go
 *      through one in the air. Of the three floats the medals are set from, "a hop at the
 *      boost's end" is made as a boost comes to the speed one boost reaches (a rover that
 *      light leaves the floor by itself soon after and has slowed by the time the boost is
 *      spent), and "the Rise at the boost's end" is the longest of three tries, the boost
 *      begun 6, 14 and 24 m before the ramp's foot (begun where the approach begins it is
 *      spent 27 m short of the ramp). Each is given as the game itself measures a float.
 *   8  "Lowest pitch" is the LENS at its floor: the drag that takes it there goes on as a
 *      raise of the look, which leaves the lens where it is. "Between the walls" is inside
 *      their inner faces, which stand on the strip's edges, 41.25 m from the middle line (the
 *      colliders' 2 m lie outside them), by the 0.3 m the lens's near plane reaches.
 *   9  The rover is driven onto the middle of the ship's outer platform and STOPPED there:
 *      the lift clamps a rover that comes to rest on it, and one that drives on across it is
 *      never aboard. "No program linked" is held to the ring's own: a trip hangs the worlds it
 *      passes in its sky and links a kind of body nobody has drawn yet as it begins
 *      (`ctx.sky.prepare`), which from the Wheel is its neighbours the giants'. What is linked
 *      in a trip is named, must be such a body's, and the Wheel's own body must have been
 *      linked before the trip began (with the Wheel's load).
 *      The ship's "width" is taken along the ring, where the roll would narrow it. THE HELM IS
 *      TAKEN, as its pad's prompt takes it (`f.takeHelm(true)`): `f.fly` alone only stands
 *      the rover on the helm pad, and the view that was turned would be the chase view inside
 *      the ship. Going up it is taken on the trip's first frame, so that the turn of the view
 *      in the countdown and the one at 60 m are the helm's outside view round the ship, and
 *      the lens is judged in the bore from that frame on, not only from lift-off. Coming in
 *      it is taken at the retro burn (`arrive`: a helm taken on the Moon is let go at the
 *      dock), so that the landing begins some 9.6 m off the pad's axis and the ring is slid
 *      along itself under the ship. A helm in hand drifts the picture: "366 m west" is taken
 *      less the helm's own offset (`f.picture.offX`), which is no part of the ring drawing
 *      away. "Rigid" is judged 3 m either side of the ship's axis, as written, and 6 m either
 *      side, which is its hull. The hull's colour at the hand-over is for the eye. The
 *      rover's flights hold Rise to 250 m and then Sink to the ground: let alone at that
 *      height it is climbing at some 70 m/s and would be in open space, bound for the Moon.
 *      Thrust across is flown twice each way: held from the plate, and begun in mid-climb
 *      (TRAVEL.across). Below RING.draught only the walls hold a rover, so one that holds
 *      thrust across from the plate comes up to the draught on a wall, 40 m out, and is
 *      drawn into the band over its first few metres above it: its distance from the middle
 *      line is read from TRAVEL.bandFrom metres over the draught. One that sets out across
 *      from inside the band is read from the draught itself.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. The seconds of the two laps; the speed one boost
 * reaches southbound; three floats and the highest apex (they set `wheel.float`'s medals and
 * RING.wall); the seconds from rest to 10 m/s each way; a step's JavaScript time. (The ground
 * outside the walls is asked of the terrain directly as well as of the pack's `outside()`.)
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls, places and pixels are
 * counted, GPU time is not. How the roll, the wheeling sky, the slide of light tyres and the
 * long floats FEEL is for a person, by hand, and on an upright phone.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `systems.ring`: the wiring is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['data', 'arrive', 'look', 'vanish', 'seam', 'circle', 'spin', 'lens', 'travel', 'runs', 'calm', 'clean', 'moon', 'flat', 'eye'];
/** RING of src/contract/ring.ts. */
const RING = { world: 'wheel', length: 756.25, radius: 756.25 / (2 * Math.PI), width: 82.5, margin: 41.25, hold: 3, slack: 8, flat: 4, craft: 20, pad: [12, 40], spin: 0.2, lens: 1.5, rise: 86, out: 1.5, band: 30, draught: 30 };
/**
 * The Wheel's land (LOOP, POND and RISE of src/worlds/wheel/places.ts, BAY and LANE of its
 * pack/layout.ts), metres from its centre; south is +z. `road`: the loop road swings this far
 * either side of the middle line, twice in one length. `bay`: one bay of a rim wall. `bend`:
 * the road's tightest bend north of the centre. `pond`: the Long Pond. `rise`: the middle of
 * the ramp's lane, where its approach begins, its foot and its lip (its run-out goes on from
 * the lip to the centre's z, kept clear 9 m either side). `cell`: one cell of the floor's grid
 * (CELL of places.ts); `panel`: cells along one side of a panel of the glass walk.
 */
const LAND = { road: 26, bay: 6.875, bend: -94.5, pond: { x: -12, z: -300, radius: 18 }, rise: { x: 23.2, from: -256, foot: -173.6, lip: -149.5 }, cell: 1.71875, panel: 4 };
/** The Mars ship's outer lift (LINER.lift and LINER.decks[0] of src/worlds/liner.ts): its platform lies from and to these metres south of the pad's middle, and rides up to the cargo door's sill this high over the pad. */
const LINER = { platform: [6.35, 10.15], sill: 40.4 };
/** SUN of src/worlds/layout.ts: where the light comes from, degrees. */
const SUN = { bearing: 115, elevation: 31 };
/** scripts/perf.mjs: a view's draw calls on a further world, by tier. */
const BUDGET = { high: 260, medium: 180, low: 130 };

/** Check 3. Metres a mapped point may be off; degrees the look must rise by a gesture; degrees it may be off its rest after driving on. */
const LOOK = { near: 0.05, exact: 0.001, drag: 300, raised: 40, back: 5, hold: 2000 };
/** Check 5, as scripts/seam.mjs judges a carry. `minis`: the steps before a carry over which the minimap's usual change is taken. */
const SEAM = { short: 90, shots: 10, factor: 1.5, before: 30, quiet: 60, slack: 0.02, hitch: 25, meanFloor: 0.05, shareFloor: 0.001, strong: 24, minimapShare: 0.02, minis: 40 };
const FLOORS = { speed: 0.005, angle: 1e-4, metres: 0.002, fov: 0.005 };
/**
 * The rover's shadow: the patch of road `off` metres from its middle, away from the sun, is at most `ratio` as bright as the same patch in the same frame drawn again with the rover casting none, on `share` of the steps shot. `patch`: half the side of the square that is shot of it, px.
 * `across`: the patch may be taken this many metres to either side of that point, along the line across the sun's (each is in the shadow of the hull's tub: the header, 5): the one the lens sees clearest of the rover itself. `clear`: and it must see it clear of the rover's footprint by this, metres on the ground (the patch is read over 5 px, 2 either side of its middle, at some 58 px to the metre 16 m from the lens, where the chase view stands at 13 m/s: 0.035 m, and as much again to spare. Reckoned, not driven).
 */
const SHADOW = { off: 1.5, across: [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4], clear: 0.08, ratio: 0.93, share: 0.9, patch: 6 };
/** The east wall's pattern on the floor: sampled this far inside the wall, every `step` metres (a bay is 25 of them), `span` metres either side of the Meridian. */
const WINDOWS = { inside: 12, step: 0.275, span: 13.75, lag: 25, contrast: 6, match: 0.5 };
/**
 * Check 7. `pace`: the rover is at its pace once its speed along the ring has stopped rising at this or more, m/s. (Its drive fades out towards its top speed of 14, src/vehicle/rover.ts, so what it holds is some half a metre a second short of that, and shorter where the engine labours: 13.39 northbound and 13.48 southbound as first driven.)
 * `law`: the most the weight it reads there may be off the spin's own law at the speed it holds. `leads`: metres before the Rise's foot at which the boost is begun, one try each (a boost takes some 14 m to come to its speed, and the ramp is 24 m long): the longest float of them is the Rise's.
 */
const SPIN = { rest: [0.98, 1.02], north: [2.35, 2.65], south: [0.125, 0.225], laden: [0.37, 0.43], grip: [1.4, 1.7], push: 20, bend: 3, pace: 13, law: 0.02, leads: [6, 14, 24] };
/** Check 8. `wall`: the lens stays this far inside a wall's inner face, which stands on the strip's edge (src/worlds/wheel/pack/hull.ts: the slab's 2 m lie outside it): what the lens's near plane (0.2 m, src/config.ts) reaches at the corners of the widest picture. */
const LENS = { wall: 0.3 };
/**
 * Check 9. `skyRate`: the rule is 15 degrees a second; one more is allowed because the page's clock is read at each frame's end and the game's at its start.
 * `axis`: degrees the bearing the ring's body is told for its axis may be off east-west in the frame of the swap (it is exact while the hand-over has it and eases away once the trip stages it).
 * `bandFrom`: a flight that holds thrust across from the plate is held to `band` from this many metres over RING.draught (below the draught only the walls hold it, 40 m out at the most, and the band draws it in over its first few metres). `across`: the height at which a flight that begins its thrust across in mid-climb begins it. Both reckoned, not driven.
 */
const TRAVEL = { centreStep: 0.5, flatStep: 0.4, width: 0.2, rigid: 0.01, sunk: 86, west: [364, 368], shipClear: 20, roverClear: 15, bore: 119, body: 3, axis: 4, skyRate: 16, band: 38, bandFrom: 4, across: 60 };
/**
 * Check 9, the programs. A trip hangs the worlds it passes as bodies of its sky, and a family of body that nobody has drawn yet is linked as the first trip that hangs one begins (`ctx.sky.prepare`: src/world/flight/stage.ts, src/world/space/globes.ts), ahead of its showing. From the Wheel that is its two neighbours, the giants.
 * `others`: the names those programs go by (src/world/sky/bodies.ts). `wheel`: the Wheel's own body, which is linked with the Wheel's load and never in a trip.
 */
const BODIES = { others: /^Zemanister(Rock|Gas|Hole|Lump)Body$/, wheel: 'ZemanisterWheelBody' };

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: call hooks at the end of every frame, stand in a pad that can be switched on, and leave helpers at `window.__ring`. */
function installKit(K) {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const pad = { connected: true, mapping: 'standard', index: 0, id: 'ring.mjs', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  let padOn = false;
  try {
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => (padOn ? [pad] : []) });
  } catch {
    /* no pad can be stood in: the stick's check says so */
  }
  const found = {};
  const kit = {
    K,
    /** Called at the end of every animation frame the page asks for. */
    hooks: new Set(),
    /** JavaScript milliseconds of the animation frame that has just run. */
    js: 0,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    /** True as soon as `test` is, false after `ms`; asked once a frame. */
    async until(test, ms = 5000) {
      const started = performance.now();
      for (;;) {
        let ok = false;
        try {
          ok = Boolean(test());
        } catch {
          ok = false;
        }
        if (ok) return true;
        if (performance.now() - started > ms) return false;
        await kit.frame();
      }
    },
    /** A system by the name it was installed under, once it is there. */
    system(name) {
      if (!found[name]) found[name] = window.__zemanister.systems[name] ?? null;
      return found[name];
    },
    /** That system's `debug`, or null. */
    debug(name) {
      const system = kit.system(name);
      return system && system.debug ? system.debug : null;
    },
    ring: () => kit.debug('ring'),
    f: () => kit.debug('flight'),
    s: () => (kit.debug('flight') ? kit.debug('flight').solo : null),
    /** Hold these controls and no others. */
    drive(controls = {}) {
      window.__zemanister.drive({ ...HANDS_OFF, ...controls });
    },
    /** The Wheel's definition: the world whose centre the lattice has there. */
    wheel() {
      if (kit.def) return kit.def;
      const worlds = window.__zemanister.ctx.worlds;
      for (let x = -3000; x <= 4000; x += 1000) {
        for (let z = -3000; z <= 3000; z += 1000) {
          const def = worlds.at(x, z);
          if (def.id === K.ring.world) return (kit.def = def);
        }
      }
      throw new Error(`no world "${K.ring.world}" on the lattice`);
    },
    /** Scene x of the loop road's middle at scene z (it is periodic in the ring's length). */
    roadX(z) {
      const def = kit.wheel();
      return def.center[0] + K.land.road * Math.sin((4 * Math.PI * (z - def.center[1] + K.ring.length / 2)) / K.ring.length);
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. Payloads are copied (some are reused by their sender). */
    tap(types) {
      const log = [];
      const events = window.__zemanister.ctx.events;
      const offs = types.map((type) => events.on(type, (payload) => log.push({ type, at: performance.now(), payload: payload && typeof payload === 'object' ? { ...payload } : payload })));
      return {
        log,
        stop() {
          for (const off of offs) off();
        },
      };
    },
    /** Degrees above level the camera looks, as the last frame was drawn. */
    elevation() {
      const e = window.__zemanister.ctx.camera.matrixWorld.elements;
      return (Math.asin(Math.max(-1, Math.min(1, -e[9]))) * 180) / Math.PI;
    },
    /**
     * Where a point of the scene falls on the page, CSS px: through the roll as the picture has
     * it (`rolled`: `d.map`) and the camera as the last frame was drawn. `inside`: in the frame.
     */
    project(x, y, z, rolled = true) {
      const Z = window.__zemanister;
      const camera = Z.ctx.camera;
      const d = kit.ring();
      const at = rolled && d ? d.map(x, y, z) : { x, y, z };
      const v = camera.matrixWorldInverse.elements;
      const p = camera.projectionMatrix.elements;
      const vx = v[0] * at.x + v[4] * at.y + v[8] * at.z + v[12];
      const vy = v[1] * at.x + v[5] * at.y + v[9] * at.z + v[13];
      const vz = v[2] * at.x + v[6] * at.y + v[10] * at.z + v[14];
      const w = -vz;
      const nx = (p[0] * vx + p[8] * vz) / w;
      const ny = (p[5] * vy + p[9] * vz) / w;
      const box = Z.ctx.canvas.getBoundingClientRect();
      return { x: box.left + (nx * 0.5 + 0.5) * box.width, y: box.top + (0.5 - ny * 0.5) * box.height, inside: w > 0 && Math.abs(nx) <= 1 && Math.abs(ny) <= 1, at };
    },
    /** The game is the visitor's to drive: started, no curtain, no dialog, no flight. */
    async calm(ms = 20000) {
      const state = window.__zemanister.ctx.state;
      return kit.until(() => state.started && !state.paused && !state.cinematic && !state.transit, ms);
    },
    /**
     * The rover is at its pace along the ring, `way` -1 northward or +1 southward: true once its
     * speed that way has stopped rising at `K.pace` or more (judged over a second at a time),
     * or at once at `enough` m/s where that is given; false after `ms`. `seen(along)` is told
     * the speed on every frame.
     */
    async pace(way, ms = 20000, seen = null, enough = Infinity) {
      const rover = window.__zemanister.ctx.rover;
      let from = performance.now();
      let was = way * rover.velocity.z;
      return kit.until(() => {
        const along = way * rover.velocity.z;
        if (seen) seen(along);
        if (along >= enough) return true;
        const now = performance.now();
        if (now - from < 1000) return false;
        const steady = along >= K.pace && along - was < 0.02;
        from = now;
        was = along;
        return steady;
      }, ms);
    },
    /** What is built round the rover stands, and the rover is on its wheels and still. */
    async settled(ms = 30000) {
      const ctx = window.__zemanister.ctx;
      await kit.until(() => {
        const s = ctx.stream.stats();
        return s.waiting === 0 && s.sitesWaiting === 0;
      }, ms);
      await kit.until(() => ctx.rover.grounded && ctx.rover.velocity.length() < 0.05, 8000);
      await kit.sleep(400);
    },
    /** Put the rover down, hands off, and wait for the place. */
    async put(x, z, heading = 0) {
      kit.unfollow();
      kit.drive({ brake: true });
      window.__zemanister.ctx.rover.teleport(x, z, heading);
      await kit.settled();
      kit.drive();
    },
    /** To the Roundhouse's spawn, the Wheel loaded first if it must be. False: it could not be. */
    async roundhouse(ms) {
      const Z = window.__zemanister;
      kit.unfollow();
      kit.drive({ brake: true });
      const went = await Promise.race([Z.teleport('roundhouse'), kit.sleep(ms).then(() => false)]);
      if (!went) return false;
      await kit.until(() => Z.state().world === K.ring.world, 5000);
      await kit.settled();
      kit.drive();
      return Z.state().world === K.ring.world;
    },
    /** The steering that follows the loop road, `way` -1 northward (with the spin) or +1 southward. */
    steer(way, ahead = 12) {
      const rover = window.__zemanister.ctx.rover;
      const p = rover.position;
      const gz = p.z + way * ahead;
      let turn = Math.atan2(-(kit.roadX(gz) - p.x), -(gz - p.z)) - rover.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      return { steer: Math.max(-1, Math.min(1, turn * 2.2)), sharp: Math.abs(turn) > 0.6 };
    },
    /** Follow the road from now on, every frame, until `unfollow`. */
    follow(way, controls = {}) {
      kit.unfollow();
      kit.following = () => {
        const s = kit.steer(way);
        kit.drive({ throttle: s.sharp ? 0.45 : 1, ...controls, steer: s.steer, boost: controls.boost === true && !s.sharp });
      };
      kit.hooks.add(kit.following);
    },
    unfollow() {
      if (kit.following) kit.hooks.delete(kit.following);
      kit.following = null;
    },
    /** Hold a line due north (-1) or south (+1) at scene x, every frame, until `unfollow`. */
    line(way, x, controls = {}) {
      kit.unfollow();
      kit.following = () => {
        const rover = window.__zemanister.ctx.rover;
        const p = rover.position;
        let turn = Math.atan2(-(x - p.x), -(way * 14)) - rover.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        kit.drive({ throttle: 1, ...controls, steer: Math.max(-1, Math.min(1, turn * 2.2)) });
      };
      kit.hooks.add(kit.following);
    },
    /** The stood-in pad's right stick, +1 down. The first call connects the pad. */
    stick(y) {
      if (!padOn) {
        padOn = true;
        const event = new Event('gamepadconnected');
        event.gamepad = pad;
        window.dispatchEvent(event);
      }
      pad.axes[3] = y;
      pad.timestamp = performance.now();
    },
    /** Sixteen points along each rim of the land, scene coordinates as the world stands (x, z). */
    rims() {
      const def = kit.wheel();
      const points = [];
      for (const side of [-1, 1]) {
        for (let k = 0; k < 16; k++) points.push({ x: def.center[0] + (side * K.ring.width) / 2, z: def.center[1] + (k / 16 - 0.5) * K.ring.length });
      }
      return points;
    },
    /** How near the drawn rims come to a point of the scene, metres: the land as a trip has it sunk and slid (`sunk`), rolled. */
    rimGap(point, sunk) {
      const d = kit.ring();
      let least = Infinity;
      for (const rim of kit.rims()) {
        const at = d.map(rim.x + sunk.x, sunk.y, rim.z + sunk.z);
        least = Math.min(least, Math.hypot(at.x - point.x, at.y - point.y, at.z - point.z));
      }
      return least;
    },
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const started = performance.now();
      try {
        callback(time);
      } finally {
        kit.js = performance.now() - started;
        for (const hook of [...kit.hooks]) {
          try {
            hook();
          } catch {
            kit.hooks.delete(hook);
          }
        }
      }
    });
  window.__ring = kit;
}

/** Wait until the rover stands on `world` with nothing else in charge and the ring's system is there. */
async function pageSettle({ world, ms }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const state = Z.state();
    return state.started && state.world === world && !state.transit && !state.cinematic && !state.loading;
  }, ms);
  if (!ok) {
    const state = Z.state();
    return { error: `the rover never stood on ${world} (world ${state.world}, started ${state.started}, loading ${state.loading})` };
  }
  if (!kit.ring()) return { error: 'there is no system "ring" (src/core/ring.ts is not installed from src/main.ts)' };
  await kit.sleep(1500);
  return { ok: true, worlds: Object.keys(Z.state().worlds).length };
}

/** To the Roundhouse, and the roll as it then stands. */
async function pageArrive({ ms }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const tap = kit.tap(['ui:notice']);
  const went = await kit.roundhouse(ms);
  await kit.sleep(1200);
  tap.stop();
  const d = kit.ring();
  const state = Z.state();
  const def = went ? kit.wheel() : null;
  const zone = def ? def.zones.find((each) => each.id === def.port) ?? def.zones[0] : null;
  return {
    went,
    world: state.world,
    zone: state.zone,
    ring: { active: d.active, world: d.world, radius: d.radius, length: d.length, centre: d.centre, flat: d.flat, source: d.source, unrolled: d.unrolled, view: d.view, standing: d.standing, shadows: d.shadows, floor: d.floor, slide: d.slide, middle: d.middle, wraps: d.wraps, uniform: Array.from(d.uniform.slice(20, 24)), shadow: Array.from(d.shadow.slice(20, 24)) },
    center: def ? [def.center[0], def.center[1]] : null,
    pad: def ? [def.pad.x, def.pad.z] : null,
    spawn: zone ? [zone.spawn.x, zone.spawn.z] : null,
    rover: [Z.ctx.rover.position.x, Z.ctx.rover.position.y, Z.ctx.rover.position.z],
    failures: [...Z.failures],
    notices: tap.log.map((entry) => entry.payload.text),
    worlds: Object.keys(state.worlds).length,
    stamps: state.passport ? state.passport.stamps : null,
  };
}

/** Check 1: the ground outside itself, its margins, and what the pack's own debug says. */
function pageData() {
  const kit = window.__ring;
  const K = kit.K;
  const terrain = window.__zemanister.ctx.terrain;
  const def = kit.wheel();
  const cx = def.center[0];
  const cz = def.center[1];
  const end = K.ring.length / 2;
  const wall = K.ring.width / 2;
  const isVoid = (x, z) => terrain.surfaceAt(x, z) === 'void';
  const land = [];
  let asked = 0;
  // Beyond each wall, along the whole strip.
  for (const side of [-1, 1]) {
    for (const out of [3, 20, 60]) {
      for (let k = -7; k <= 7; k++) {
        asked++;
        const x = cx + side * (wall + out);
        const z = cz + k * 50;
        if (!isVoid(x, z)) land.push([Math.round(x - cx), Math.round(z - cz)]);
      }
    }
  }
  // Beyond each margin.
  for (const side of [-1, 1]) {
    for (const out of [3, 20]) {
      for (const x of [-30, 0, 30]) {
        asked++;
        const z = cz + side * (end + K.ring.margin + out);
        if (!isVoid(cx + x, z)) land.push([x, Math.round(z - cz)]);
      }
    }
  }
  // The margins themselves: a rover in the hold stands on something.
  const bare = [];
  for (const side of [-1, 1]) {
    for (const past of [1, 10, 30, 40]) {
      for (const x of [-30, 0, 30]) {
        const z = cz + side * (end + past);
        if (isVoid(cx + x, z)) bare.push([x, Math.round(z - cz)]);
      }
    }
  }
  const ground = kit.debug('wheel:ground');
  const call = (name) => {
    try {
      return ground && typeof ground[name] === 'function' ? ground[name]() : undefined;
    } catch (error) {
      return { error: String(error && error.message ? error.message : error) };
    }
  };
  let paint = null;
  try {
    if (ground && ground.paint) {
      const z = cz - 40;
      paint = { width: ground.paint.width, height: ground.paint.height, bytes: ground.paint.bytes, onRoad: ground.paint.road(kit.roadX(z), z), offRoad: ground.paint.road(kit.roadX(z) + 14, z) };
    }
  } catch (error) {
    paint = { error: String(error && error.message ? error.message : error) };
  }
  // The open panels of the glass walk are holes in the floor that is drawn: the hull counts them.
  const hull = kit.debug('wheel:hull');
  return { has: ground !== null, asked, land, bare, outside: call('outside'), seamClear: call('seamClear'), periodic: call('periodic'), cells: ground ? ground.cells : null, triangles: ground ? ground.triangles : null, colliders: ground ? ground.colliders : null, panels: hull && typeof hull.panels === 'number' ? hull.panels : null, paint };
}

/** Check 3: three points through the roll, and where the view rests. */
function pageRingPoints() {
  const kit = window.__ring;
  const K = kit.K;
  const d = kit.ring();
  const def = kit.wheel();
  const cx = def.center[0];
  const c = d.centre;
  const L = K.ring.length;
  const box = window.__zemanister.ctx.canvas.getBoundingClientRect();
  return {
    centre: c,
    rover: window.__zemanister.ctx.rover.position.z,
    flat: d.flat,
    quarter: d.map(cx, 0, c - L / 4),
    half: d.map(cx, 0, c + L / 2),
    whole: d.map(cx, 0, c + L),
    elevation: kit.elevation(),
    canvas: { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width, height: box.height },
  };
}

/** Check 3: what is in the picture now. */
function pageSeen() {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const d = kit.ring();
  const def = kit.wheel();
  const cx = def.center[0];
  const cz = def.center[1];
  const camera = Z.ctx.camera;
  const forward = camera.matrixWorld.elements;
  // The wall of land the camera faces: a quarter of a length on, the way it looks along the ring.
  const way = -forward[10] < 0 ? -1 : 1;
  const wall = kit.project(cx, 0, d.centre + (way * K.ring.length) / 4);
  const pond = K.land.pond;
  let pondIn = false;
  for (const [ox, oz] of [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]]) {
    if (kit.project(cx + pond.x + ox, 0, cz + pond.z + oz).inside) pondIn = true;
  }
  const over = kit.project(cx + pond.x, 0, cz + pond.z);
  // Space, 30 degrees east of straight up: not a point of the land, so not rolled.
  const p = camera.position;
  const sky = kit.project(p.x + 500 * Math.sin(Math.PI / 6), p.y + 500 * Math.cos(Math.PI / 6), p.z, false);
  const rig = kit.debug('camera');
  const land = kit.debug('wheel:land');
  return {
    elevation: kit.elevation(),
    raise: rig ? (rig.raise * 180) / Math.PI : null,
    view: rig ? rig.view : null,
    wall: wall.inside,
    pond: pondIn,
    over: { x: over.x, y: over.y, inside: over.inside },
    sky: { x: sky.x, y: sky.y, inside: sky.inside },
    drawn: land && land.drawn ? { ...land.drawn } : null,
    photo: Z.ctx.state.photo === true,
  };
}

/**
 * Check 3: where the view RESTS where the rover stands: the rover is put down again on the
 * spot, as it faces (a placement lands the view on its rest), and the view is read once it has
 * settled. Whether the port view has it looking up at the ship is said too.
 */
async function pageRestHere() {
  const kit = window.__ring;
  const rover = window.__zemanister.ctx.rover;
  const def = kit.wheel();
  const f = kit.f();
  await kit.put(rover.position.x, rover.position.z, rover.heading);
  await kit.sleep(1500);
  return { elevation: kit.elevation(), fromPad: Math.hypot(rover.position.x - def.pad.x, rover.position.z - def.pad.z), port: f && f.portview ? f.portview.on === true : null };
}

/** Check 4: the view from level to straight up in ten steps, through a free view. */
async function pageSweep() {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const land = kit.debug('wheel:land');
  const plants = kit.system('wheel:plants');
  const count = () => {
    try {
      const stats = plants && typeof plants.stats === 'function' ? plants.stats() : null;
      return stats ? stats.near + stats.far : null;
    } catch {
      return null;
    }
  };
  const from = { x: rover.position.x, y: rover.position.y + 2.5, z: rover.position.z + 13 };
  const steps = [];
  for (let i = 0; i <= 10; i++) {
    const up = (i * 9 * Math.PI) / 180;
    // (Straight up, a hair short: a view along its own up has no way round.)
    const e = Math.min(up, (89.5 * Math.PI) / 180);
    Z.look(from, { x: from.x, y: from.y + Math.sin(e) * 50, z: from.z - Math.cos(e) * 50 });
    for (let k = 0; k < 6; k++) await kit.frame();
    steps.push({ degrees: i * 9, calls: Z.renderStats().calls, plants: count(), drawn: land && land.drawn ? { ...land.drawn } : null });
  }
  Z.look();
  for (let k = 0; k < 6; k++) await kit.frame();
  return { has: { land: land !== null, plants: plants !== null && plants !== undefined }, steps };
}

/**
 * Check 5: put the rover on the road `short` metres from an end, facing it, let the world
 * settle, pause, and leave `window.__ringSeam` behind: `run(mode)` steps the game and records,
 * `finish()` hands the record over and puts everything back.
 */
async function pageSeamPrepare({ way, short, shots, hitchMs, minisKept }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  if (window.__ringSeam) window.__ringSeam.finish();
  if (typeof Z.step !== 'function') return { skipped: 'this build has no __zemanister.step (src/core/game.ts)' };
  const d = kit.ring();
  const def = kit.wheel();
  const cx = def.center[0];
  const cz = def.center[1];
  const L = K.ring.length;
  const end = L / 2;
  const rover = ctx.rover;
  const cam = ctx.camera;
  const stream = ctx.stream;
  if (!(await kit.calm())) return { skipped: 'the game never became the visitor\'s to drive' };

  const z0 = cz + way * (end - short);
  const x0 = kit.roadX(z0);
  await kit.put(x0, z0, Math.atan2(-(kit.roadX(z0 + way * 6) - x0), -(way * 6)));
  const settleStart = performance.now();
  let stillFor = 0;
  let last = [NaN, NaN, NaN];
  while (stillFor < 30 && performance.now() - settleStart < 8000) {
    await kit.frame();
    const now = [cam.position.x - rover.position.x, cam.position.y - rover.position.y, cam.position.z - rover.position.z];
    const moved = Math.hypot(now[0] - last[0], now[1] - last[1], now[2] - last[2]);
    stillFor = rover.grounded && rover.velocity.length() < 0.05 && moved < 0.001 ? stillFor + 1 : 0;
    last = now;
  }
  await kit.sleep(400);

  ctx.events.emit('pause', { paused: true });
  if (!ctx.state.paused) return { skipped: 'the game would not pause' };

  let current = 0;
  const events = [];
  const offs = [];
  for (const type of ['rover:teleport', 'rover:respawn', 'zone:enter', 'ui:notice', 'cine:fade']) {
    offs.push(ctx.events.on(type, (payload) => events.push({ step: current, type, detail: payload && payload.text ? String(payload.text).slice(0, 100) : payload && payload.id ? String(payload.id) : '' })));
  }
  const shifts = [];
  offs.push(ctx.events.on('rover:shift', (payload) => shifts.push({ step: current, dx: payload.dx, dz: payload.dz, by: payload.by })));

  const programs = () => ctx.renderer.info.programs ?? [];
  const seenPrograms = new Set(programs().map((program) => program.id));
  const compiled = [];
  const hitches = [];
  const plants = kit.system('wheel:plants');
  const farcull = kit.system('farcull');
  // The scatter's batches, found once: how many are in the picture is asked on every step.
  const solids = [];
  const lights = [];
  ctx.worlds.root(K.ring.world).traverse((node) => {
    if (node.name === 'scatter-solid') solids.push(node);
    else if (node.name === 'scatter-lights') lights.push(node);
  });
  const shown = (list) => {
    let n = 0;
    for (const node of list) if (node.visible) n++;
    return n;
  };
  const miniCanvas = document.querySelector('.hud-map-canvas');
  const grabMini = () => {
    if (!miniCanvas || miniCanvas.width === 0 || miniCanvas.getClientRects().length === 0) return null;
    const c = miniCanvas.getContext('2d');
    return c ? c.getImageData(0, 0, miniCanvas.width, miniCanvas.height).data : null;
  };
  const differ = (a, b) => {
    if (!a || !b || a.length !== b.length) return null;
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3])) > 12) n++;
    }
    return n;
  };
  // The minimap as it was on the last steps before a carry, and what is kept of it across one.
  const minis = [];
  const mini = { before: null, usual: null, windows: 0, crossing: null, after: null };
  // The rover's own meshes that cast a shadow: told not to for the frame the bare patch is shot in (`bare`), and told again before the next step.
  const casters = [];
  rover.group.traverse((node) => {
    if (node.castShadow === true) casters.push(node);
  });
  let casting = true;
  const cast = (on) => {
    if (casting === on) return;
    casting = on;
    for (const node of casters) node.castShadow = on;
  };

  const wraps0 = d.wraps;
  const dt = Number.isFinite(ctx.physics.world.timestep) && ctx.physics.world.timestep > 0 ? ctx.physics.world.timestep : 1 / 60;
  const names = ['x', 'y', 'z', 'bx', 'by', 'bz', 'vx', 'vy', 'vz', 'speed', 'heading', 'qx', 'qy', 'qz', 'qw', 'grounded', 'above', 'toEnd', 'cx', 'cy', 'cz', 'cqx', 'cqy', 'cqz', 'cqw', 'fov', 'wraps', 'dz', 'centre', 'js', 'released', 'plants', 'hidden', 'solids', 'lights', 'failures'];
  const log = Object.fromEntries(names.map((name) => [name, []]));
  let carriedAt = -1;
  let movedAt = -1;
  let past = 0;
  // Away from the sun, on the ground (north is -z): where a shadow falls.
  const sun = (K.sun.bearing * Math.PI) / 180;
  const awayX = -Math.sin(sun);
  const awayZ = Math.cos(sun);

  function record() {
    const i = log.x.length;
    const p = rover.position;
    const q = rover.quaternion;
    const v = rover.velocity;
    const b = rover.body.translation();
    log.x.push(p.x);
    log.y.push(p.y);
    log.z.push(p.z);
    log.bx.push(b.x);
    log.by.push(b.y);
    log.bz.push(b.z);
    log.vx.push(v.x);
    log.vy.push(v.y);
    log.vz.push(v.z);
    log.speed.push(rover.speed);
    log.heading.push(rover.heading);
    log.qx.push(q.x);
    log.qy.push(q.y);
    log.qz.push(q.z);
    log.qw.push(q.w);
    log.grounded.push(rover.grounded ? 1 : 0);
    log.above.push(p.y - ctx.terrain.heightAt(p.x, p.z));
    // Metres the body is short of the end it drives at (under zero: past it; a length less after the carry).
    log.toEnd.push(end - way * (b.z - cz));
    log.cx.push(cam.position.x - p.x);
    log.cy.push(cam.position.y - p.y);
    log.cz.push(cam.position.z - p.z);
    log.cqx.push(cam.quaternion.x);
    log.cqy.push(cam.quaternion.y);
    log.cqz.push(cam.quaternion.z);
    log.cqw.push(cam.quaternion.w);
    log.fov.push(cam.fov);
    log.wraps.push(d.wraps - wraps0);
    log.dz.push(d.last.dz);
    log.centre.push(d.centre);
    const js = i === 0 ? 0 : kit.js;
    log.js.push(js);
    log.released.push(stream.stats().released ?? 0);
    let standing = null;
    try {
      const stats = plants && typeof plants.stats === 'function' ? plants.stats() : null;
      standing = stats ? stats.near + stats.far : null;
    } catch {
      standing = null;
    }
    log.plants.push(standing);
    log.hidden.push(farcull && farcull.counts ? farcull.counts.hidden : null);
    log.solids.push(shown(solids));
    log.lights.push(shown(lights));
    log.failures.push(Z.failures.length);
    let fresh = null;
    for (const program of programs()) {
      if (seenPrograms.has(program.id)) continue;
      seenPrograms.add(program.id);
      (fresh ??= []).push(program.name || 'unnamed');
    }
    if (fresh) compiled.push({ step: i, programs: fresh });
    if (js > hitchMs) hitches.push({ step: i, js });
    if (carriedAt < 0 && i > 0 && log.wraps[i] > log.wraps[i - 1]) carriedAt = i;
    if (carriedAt >= 0 && i > carriedAt) past += Math.hypot(log.vx[i - 1], log.vz[i - 1]) * dt;
    if (movedAt < 0 && events.some((event) => event.type === 'rover:respawn' || event.type === 'rover:teleport')) movedAt = i;
  }

  async function stepOnce(controls) {
    if (!ctx.state.paused) throw new Error(`the game was resumed under the test at step ${log.x.length - 1}`);
    current = log.x.length;
    // (A step is drawn as the visitor sees it: the rover casts its shadow again.)
    cast(true);
    kit.drive(controls);
    const gone = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve('timeout'), 15000);
      Z.step(1).then(
        (counts) => {
          clearTimeout(timer);
          resolve(counts);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
    if (gone === 'timeout') throw new Error(`step ${current} did not come back in 15 s`);
    record();
  }
  const ahead = () => ({ throttle: 1, steer: kit.steer(way).steer });

  /**
   * How clear of the rover itself the lens sees the ground at scene (gx, gz) in the frame that
   * stands, metres on the ground: the least distance, in plan, between the line of sight and
   * the box the rover's wheels and hull fill (`rover.footprint`, taken from the ground up; in
   * the chassis's frame, right +x and forward -z). 0: the rover stands in the way.
   */
  const foot = rover.footprint;
  const clearOf = (gx, gz) => {
    const p = rover.position;
    const sin = Math.sin(rover.heading);
    const cos = Math.cos(rover.heading);
    // The lens (a) and the ground (b), in plan, in the chassis's frame.
    const ax = (cam.position.x - p.x) * cos - (cam.position.z - p.z) * sin;
    const az = (cam.position.x - p.x) * sin + (cam.position.z - p.z) * cos;
    const bx = (gx - p.x) * cos - (gz - p.z) * sin;
    const bz = (gx - p.x) * sin + (gz - p.z) * cos;
    const dx = bx - ax;
    const dz = bz - az;
    const hw = foot.halfWidth;
    const hl = foot.halfLength;
    // Through the box, or ending in it: the stretch of the line inside both of its slabs.
    let from = 0;
    let to = 1;
    for (const [a, d, half] of [[ax, dx, hw], [az, dz, hl]]) {
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(a) > half) to = -1;
        continue;
      }
      const u = (-half - a) / d;
      const v = (half - a) / d;
      from = Math.max(from, Math.min(u, v));
      to = Math.min(to, Math.max(u, v));
    }
    if (from <= to) return 0;
    // Past it: the box's nearest corner to the line, or the box itself to the ground looked at.
    let least = Math.hypot(Math.max(Math.abs(bx) - hw, 0), Math.max(Math.abs(bz) - hl, 0));
    const span = dx * dx + dz * dz;
    for (const [qx, qz] of [[hw, hl], [hw, -hl], [-hw, hl], [-hw, -hl]]) {
      const t = span > 0 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qz - az) * dz) / span)) : 0;
      least = Math.min(least, Math.hypot(ax + t * dx - qx, az + t * dz - qz));
    }
    return least;
  };

  /**
   * Where the rover's shadow lies on the road in the frame just drawn, page px: of the points
   * `K.shadow.across` along the line across the sun's, through the point `off` metres from the
   * rover's middle away from the sun (every one in the shadow of the hull's tub: the header,
   * 5), the one the lens sees clearest of the rover itself. `across`: which; `clear`: by how
   * much, metres on the ground (0: the rover hides them all).
   */
  const patch = () => {
    const p = rover.position;
    let best = null;
    for (const across of K.shadow.across) {
      const sx = p.x + awayX * K.shadow.off - awayZ * across;
      const sz = p.z + awayZ * K.shadow.off + awayX * across;
      const clear = clearOf(sx, sz);
      if (best === null || clear > best.clear) best = { sx, sz, across, clear };
    }
    const dark = kit.project(best.sx, ctx.terrain.heightAt(best.sx, best.sz), best.sz);
    return { dark: { x: dark.x, y: dark.y }, inside: dark.inside, across: best.across, clear: best.clear };
  };

  const seam = {
    stop: null,
    /** 'near': step to `shots` metres short of the end. 'one': one step. 'reverse': back up until carried again. */
    async run(mode) {
      let stop = null;
      if (mode === 'one') {
        await stepOnce(ahead());
        const step = log.x.length - 1;
        if (carriedAt < 0) {
          minis.push({ step, data: grabMini() });
          if (minis.length > minisKept) minis.shift();
        } else if (step === carriedAt) {
          // The step of the carry: what the minimap showed one step before it is kept, and the
          // usual change of nine steps, which is the LARGEST over every nine of the steps kept.
          // (The map is redrawn every fourth frame and pans in whole pixels, some eight steps to
          // one along the ring and nineteen to one across it: one stretch of nine steps may hold
          // no pan at all and the next a pan both ways.)
          const at = (wanted) => (minis.find((entry) => entry.step === wanted) ?? { data: null }).data;
          mini.before = at(step - 1);
          // The step in which the body went past the end: there, some 13 steps before the carry, the map takes the
          // rover's place round the ring (src/ui/map.ts `draw`). The nine-step stretches that hold it are kept apart
          // (`crossing`) and held to the same limit as the carry, so that a map that broke there would not pass as "usual".
          let crossed = -1;
          for (let i = 1; i <= step && crossed < 0; i++) if (log.toEnd[i] < 0 && log.toEnd[i - 1] >= 0) crossed = i;
          for (const entry of minis) {
            if (entry.step + 9 > step - 1) continue;
            const changed = differ(entry.data, at(entry.step + 9));
            if (changed === null) continue;
            // (The picture trails the body by a step: a stretch is the crossing's if it holds the steps either side of it.)
            if (crossed >= 0 && entry.step <= crossed + 1 && entry.step + 9 >= crossed - 1) mini.crossing = Math.max(mini.crossing ?? 0, changed);
            else {
              mini.windows++;
              mini.usual = Math.max(mini.usual ?? 0, changed);
            }
          }
          minis.length = 0;
        } else if (step === carriedAt + 8) {
          mini.after = grabMini();
        }
      } else if (mode === 'near') {
        for (let ran = 0; ; ran++) {
          const i = log.x.length - 1;
          if (carriedAt >= 0) stop = 'carried';
          else if (log.toEnd[i] <= shots) stop = 'near';
          else if (movedAt >= 0) stop = 'the rover was moved (a respawn or a teleport)';
          else if (ran >= 1500) stop = 'it never came near the end';
          else if (ran > 300 && Math.abs(log.toEnd[i] - log.toEnd[i - 240]) < 0.5) stop = 'the rover made no way';
          if (stop) break;
          await stepOnce(ahead());
        }
      } else {
        const from = log.wraps[log.x.length - 1];
        for (let ran = 0; ; ran++) {
          const i = log.x.length - 1;
          if (log.wraps[i] > from) stop = 'carried back';
          else if (movedAt >= 0) stop = 'the rover was moved (a respawn or a teleport)';
          else if (ran >= 900) stop = 'it was not carried back in 900 steps';
          if (stop) break;
          await stepOnce({ throttle: -1, steer: 0 });
        }
        // A few steps on: a second carry back would show.
        for (let k = 0; k < 20 && movedAt < 0; k++) await stepOnce({ throttle: -1, steer: 0 });
      }
      seam.stop = stop;
      const i = log.x.length - 1;
      return { stop, step: i, toEnd: log.toEnd[i], carriedAt, movedAt, past, wraps: log.wraps[i], patch: patch() };
    },
    /**
     * The frame that stands, drawn again with the rover casting no shadow (the game is paused
     * between two steps: nothing else of the picture changes). The next step, and `finish`,
     * have it cast again.
     */
    async bare() {
      cast(false);
      for (let k = 0; k < 3; k++) await kit.frame();
      return true;
    },
    finish() {
      cast(true);
      kit.drive();
      for (const off of offs) off();
      if (ctx.state.paused) ctx.events.emit('pause', { paused: false });
      window.__zemanister.drive(null);
      delete window.__ringSeam;
      // The minimap: the change across the carry against the usual change of as many steps before it.
      const minimap = mini.before && mini.after && mini.usual !== null ? { across: differ(mini.before, mini.after), usual: mini.usual, windows: mini.windows, crossing: mini.crossing, pixels: mini.before.length / 4 } : null;
      return { log, events, shifts, compiled, hitches, minimap, stop: seam.stop, carriedAt };
    },
  };
  window.__ringSeam = seam;
  record();

  const box = ctx.canvas.getBoundingClientRect();
  const masks = [];
  for (const selector of ['.hud-map', '.hud-tel', '.hud-hints']) {
    const el = document.querySelector(selector);
    const r = el ? el.getBoundingClientRect() : null;
    if (!r || r.width === 0 || r.height === 0) continue;
    masks.push({ what: selector, x: r.left - box.left - 8, y: r.top - box.top - 8, width: r.width + 16, height: r.height + 16 });
  }
  return { way, dt, tier: ctx.quality.settings.tier, shadows: ctx.quality.settings.shadows === true, clip: { x: box.left, y: box.top, width: box.width, height: box.height }, masks, minimap: grabMini() !== null, has: { plants: plants !== null && plants !== undefined, farcull: farcull !== null && farcull !== undefined } };
}

/**
 * Check 5: the east wall's pattern on the floor, across the Meridian. The rover is parked
 * `along` metres short of the north end (under zero: past it, in the hold) and the floor
 * `inside` metres from the east wall is looked at from above: where each sample falls on the
 * page.
 */
async function pageWindows({ along }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const def = kit.wheel();
  const cx = def.center[0];
  const cz = def.center[1];
  const meridian = cz - K.ring.length / 2;
  const z = meridian + along;
  await kit.put(kit.roadX(z), z, 0);
  kit.drive({ brake: true });
  const d = kit.ring();
  const wraps = d.wraps;
  const lineX = cx + K.ring.width / 2 - K.windows.inside;
  // The Meridian where the picture has it: its image nearest the roll's centre (the rover may stand at either end).
  const seam = meridian + K.ring.length * Math.round((d.centre - meridian) / K.ring.length);
  // From the strip's side of the line, some 45 m up, looking down at it over the Meridian: near enough the rover for the driving view's shadow box.
  Z.look({ x: lineX - 14, y: 45, z: seam }, { x: lineX, y: 0, z: seam });
  for (let k = 0; k < 12; k++) await kit.frame();
  const points = [];
  const n = Math.round(K.windows.span / K.windows.step);
  for (let i = -n; i <= n; i++) {
    const z1 = seam + i * K.windows.step;
    const height = Z.ctx.terrain.heightAt(lineX, z1);
    const at = kit.project(lineX, Number.isFinite(height) && height > -1000 ? height : 0, z1);
    points.push({ x: at.x, y: at.y, inside: at.inside });
  }
  const box = Z.ctx.canvas.getBoundingClientRect();
  return { along, carried: d.wraps - wraps, points, clip: { x: box.left, y: box.top, width: box.width, height: box.height } };
}

/** Release the free view the windows were looked at through. */
async function pageRelease() {
  const kit = window.__ring;
  window.__zemanister.look();
  kit.drive();
  for (let k = 0; k < 6; k++) await kit.frame();
  return true;
}

/**
 * Check 5, the lens: drive at an end along the road, live; `window.__ringLens` says how far
 * off it is and, from the carry on, keeps the worst of the lens for `seconds`.
 */
async function pageLensDrive({ way, short, seconds }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const def = kit.wheel();
  const cz = def.center[1];
  const end = K.ring.length / 2;
  const d = kit.ring();
  const rover = ctx.rover;
  const cam = ctx.camera;
  const z0 = cz + way * (end - short);
  const x0 = kit.roadX(z0);
  await kit.put(x0, z0, Math.atan2(-(kit.roadX(z0 + way * 6) - x0), -(way * 6)));
  const wraps0 = d.wraps;
  const rig = kit.debug('camera');
  const seen = { frames: 0, under: 0, wall: 0, blocked: 0, lowest: Infinity, widest: 0, zoom: 0, pitch: Infinity, carriedAt: 0, done: false, recalls: 0 };
  const off = ctx.events.on('rover:respawn', () => {
    seen.recalls++;
  });
  const hook = () => {
    if (d.wraps === wraps0 || seen.done) return;
    if (seen.carriedAt === 0) seen.carriedAt = performance.now();
    if (performance.now() - seen.carriedAt > seconds * 1000) {
      seen.done = true;
      return;
    }
    seen.frames++;
    const c = cam.position;
    const floor = ctx.terrain.heightAt(c.x, c.z);
    const least = (Number.isFinite(floor) && floor > -1000 ? floor : 0) + d.rise(c.x, c.z) + K.ring.lens;
    const gap = c.y - least;
    seen.lowest = Math.min(seen.lowest, gap);
    if (gap < -0.05) seen.under++;
    const aside = Math.abs(c.x - d.middle);
    seen.widest = Math.max(seen.widest, aside);
    if (aside > K.ring.width / 2 - 0.5) seen.wall++;
    // The line from the lens to the rover over the floor as drawn, at eight points of it.
    const p = rover.position;
    let hit = false;
    for (let k = 1; k <= 8; k++) {
      const t = k / 9;
      const x = c.x + (p.x - c.x) * t;
      const y = c.y + (p.y + 0.8 - c.y) * t;
      const z = c.z + (p.z - c.z) * t;
      const ground = ctx.terrain.heightAt(x, z);
      if (Number.isFinite(ground) && ground > -1000 && y < ground + d.rise(x, z) - 0.05) hit = true;
    }
    if (hit) seen.blocked++;
    if (rig) seen.zoom = Math.max(seen.zoom, rig.zoom);
    seen.pitch = Math.min(seen.pitch, (Math.atan2(c.y - p.y, Math.hypot(c.x - p.x, c.z - p.z)) * 180) / Math.PI);
  };
  kit.hooks.add(hook);
  window.__ringLens = {
    toEnd: () => end - way * (rover.position.z - cz),
    seen,
    stop() {
      kit.hooks.delete(hook);
      off();
      kit.unfollow();
      kit.drive();
      delete window.__ringLens;
      return { ...seen, lowest: Number.isFinite(seen.lowest) ? seen.lowest : null, pitch: Number.isFinite(seen.pitch) ? seen.pitch : null, wraps: d.wraps - wraps0, guarded: rig ? rig.guarded : null };
    },
  };
  kit.follow(way);
  return { ok: true };
}

/** Check 6: once round along the road from abeam of the spawn, northward. */
async function pageCircle({ ms }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const def = kit.wheel();
  const zone = def.zones.find((each) => each.id === def.port) ?? def.zones[0];
  const d = kit.ring();
  const rover = ctx.rover;
  const z0 = zone.spawn.z;
  const x0 = kit.roadX(z0);
  await kit.put(x0, z0, Math.atan2(-(kit.roadX(z0 - 6) - x0), 6));
  const before = Z.state();
  const wraps0 = d.wraps;
  let metres = 0;
  let recalls = 0;
  let last = { x: rover.position.x, z: rover.position.z };
  const off = ctx.events.on('rover:respawn', () => {
    recalls++;
  });
  const hook = () => {
    const p = rover.position;
    const step = Math.hypot(p.x - last.x, p.z - last.z);
    // (A carry is one length in one frame: no driving.)
    if (step < 30) metres += step;
    last = { x: p.x, z: p.z };
  };
  kit.hooks.add(hook);
  const started = performance.now();
  kit.follow(-1);
  const round = await kit.until(() => d.wraps > wraps0 && rover.position.z <= z0, ms);
  const seconds = (performance.now() - started) / 1000;
  // The place and the passport as it comes round, where it began: braking from this pace takes it a dozen metres further on, into the Roundhouse's disc, which the road abeam of the spawn lies 4 m outside.
  const after = Z.state();
  kit.hooks.delete(hook);
  off();
  kit.unfollow();
  kit.drive({ brake: true });
  const p = rover.position;
  const offLine = Math.hypot(p.x - kit.roadX(p.z), 0);
  const overshoot = z0 - p.z;
  await kit.sleep(1500);
  kit.drive();
  return { round, metres, seconds, wraps: d.wraps - wraps0, offLine, overshoot, recalls, zone: [before.zone, after.zone], world: [before.world, after.world], stamps: [before.passport ? before.passport.stamps : null, after.passport ? after.passport.stamps : null], failures: [...Z.failures] };
}

/** Check 7: the weight and the engine at a steady pace along the road. `way` 0: at rest. */
async function pageCruise({ way, from, seconds }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const spin = kit.debug('wheel:spin');
  if (!spin) return { error: 'there is no "wheel:spin" debug' };
  const def = kit.wheel();
  const cz = def.center[1];
  if (way === 0) {
    await kit.sleep(1500);
    return { speed: rover.speed, factor: spin.factor, weight: spin.weight, heading: spin.heading, grip: spin.grip, laden: spin.laden ?? null, omega: spin.omega, g0: spin.g0, rim: spin.rim, worlds: spin.worlds ? [...spin.worlds] : null };
  }
  const z0 = cz + from;
  const x0 = kit.roadX(z0);
  await kit.put(x0, z0, Math.atan2(-(kit.roadX(z0 + way * 6) - x0), -(way * 6)));
  const started = performance.now();
  let toTen = null;
  kit.follow(way);
  // At its pace (metres a second along the ring, the way it was sent): the speed has stopped rising.
  const fast = await kit.pace(way, 20000, (along) => {
    if (toTen === null && along >= 10) toTen = (performance.now() - started) / 1000;
  });
  // Steady: the mean of what the spin says over the seconds that follow.
  const sums = { factor: 0, laden: 0, grip: 0, speed: 0, n: 0 };
  let push = 0;
  const hook = () => {
    sums.factor += spin.factor;
    sums.laden += typeof spin.laden === 'number' ? spin.laden : NaN;
    sums.grip += spin.grip;
    sums.speed += Math.abs(rover.velocity.z);
    sums.n++;
    push = Math.max(push, rover.push.length());
  };
  kit.hooks.add(hook);
  await kit.sleep(seconds * 1000);
  kit.hooks.delete(hook);
  const n = sums.n || 1;
  return { fast, toTen, speed: sums.speed / n, factor: sums.factor / n, laden: sums.laden / n, grip: sums.grip / n, heading: spin.heading, push };
}

/**
 * Check 7: a hop from where the rover is and as it is going (the road is still followed, if
 * it was), watched until the wheels are down again. `air`: false takes the air's drag away.
 */
async function pageHop({ ms, air }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const spin = kit.debug('wheel:spin');
  if (spin && air === false) spin.air = false;
  let recalls = 0;
  const off = ctx.events.on('rover:respawn', () => {
    recalls++;
  });
  const from = { x: rover.position.x, y: rover.position.y, z: rover.position.z, speed: Math.hypot(rover.velocity.x, rover.velocity.z), north: -rover.velocity.z };
  let apex = 0;
  let push = 0;
  const hook = () => {
    apex = Math.max(apex, rover.position.y - from.y);
    push = Math.max(push, rover.push.length());
  };
  kit.hooks.add(hook);
  ctx.events.emit('action:hop');
  const up = await kit.until(() => !rover.grounded, 1500);
  const started = performance.now();
  // In the air the road is not steered at: the float is the rover's own.
  kit.unfollow();
  kit.drive();
  const down = up ? await kit.until(() => rover.grounded, ms) : false;
  const seconds = (performance.now() - started) / 1000;
  kit.hooks.delete(hook);
  off();
  const to = { x: rover.position.x, z: rover.position.z };
  if (spin && air === false) spin.air = true;
  kit.drive({ brake: true });
  await kit.sleep(300);
  return { up, down, seconds, north: from.z - to.z, metres: Math.hypot(to.x - from.x, to.z - from.z), apex, from, push, recalls, last: spin && spin.last ? { ...spin.last } : null, best: spin ? spin.best : null };
}

/**
 * Check 7: up to full pace along a line due north (-1) or south (+1), `x` metres east of the
 * centre, from `z`. The line goes on being held. (The floats are flown along the Rise's
 * run-out, which is kept clear for them: the road has a gate across it every 94.5 m.)
 */
async function pageRunUp({ x, z, way, charged }) {
  const kit = window.__ring;
  const rover = window.__zemanister.ctx.rover;
  const def = kit.wheel();
  const lane = def.center[0] + x;
  await kit.put(lane, def.center[1] + z, way < 0 ? 0 : Math.PI);
  // `charged`: a boost is to follow: its reserve is waited for where the rover stands (it fills in 8.4 s from empty).
  if (charged) await kit.until(() => rover.boostEnergy >= 0.99, 12000);
  kit.line(way, lane);
  // (At 13.4 m/s at once, which is 46 m of the run-out southbound as first driven: a float of 79 m must still come down on it.)
  const fast = await kit.pace(way, 15000, null, 13.4);
  return { fast, speed: Math.hypot(rover.velocity.x, rover.velocity.z), z: rover.position.z - def.center[1] };
}

/** Check 7: at full pace southbound on that line, one boost held until it is spent: the fastest it went. The line goes on being held. */
async function pageBoost({ x }) {
  const kit = window.__ring;
  const rover = window.__zemanister.ctx.rover;
  const def = kit.wheel();
  const lane = def.center[0] + x;
  let top = 0;
  // A rover that light may leave the floor by itself before the boost is spent: the speed it did so at.
  let lifted = null;
  const hook = () => {
    const speed = Math.hypot(rover.velocity.x, rover.velocity.z);
    top = Math.max(top, speed);
    if (lifted === null && !rover.grounded) lifted = speed;
  };
  kit.hooks.add(hook);
  kit.line(1, lane, { boost: true });
  const started = performance.now();
  await kit.until(() => rover.boostEnergy <= 0.02, 8000);
  const seconds = (performance.now() - started) / 1000;
  kit.hooks.delete(hook);
  kit.line(1, lane);
  return { top, lifted, seconds, speed: Math.hypot(rover.velocity.x, rover.velocity.z), z: rover.position.z - def.center[1] };
}

/**
 * Check 7: at full pace southbound on that line, a boost held and a hop as the speed comes to
 * `top` (the fastest one boost was seen to reach), watched until the wheels are down again.
 * A rover that light may have left the floor by itself by then: there is then no hop to make,
 * and the float is its own (`hopped` false).
 */
async function pageBoostHop({ x, top, ms }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const spin = kit.debug('wheel:spin');
  const def = kit.wheel();
  const lane = def.center[0] + x;
  let recalls = 0;
  const off = ctx.events.on('rover:respawn', () => {
    recalls++;
  });
  const pace = () => Math.hypot(rover.velocity.x, rover.velocity.z);
  kit.line(1, lane, { boost: true });
  // Until it is on its wheels at that speed, or has been off the floor for a quarter of a second (a skip of a light tyre is not a float), or the boost is spent.
  let offSince = null;
  await kit.until(() => {
    if (rover.grounded) offSince = null;
    else if (offSince === null) offSince = performance.now();
    return (offSince !== null && performance.now() - offSince > 250) || (rover.grounded && pace() >= top - 0.3) || rover.boostEnergy <= 0.02;
  }, 8000);
  const hopped = rover.grounded;
  const from = { x: rover.position.x, y: rover.position.y, z: rover.position.z, speed: pace(), boost: rover.boostEnergy };
  let apex = 0;
  let push = 0;
  const hook = () => {
    apex = Math.max(apex, rover.position.y - from.y);
    push = Math.max(push, rover.push.length());
  };
  kit.hooks.add(hook);
  if (hopped) ctx.events.emit('action:hop');
  const up = await kit.until(() => !rover.grounded, 1500);
  const started = performance.now();
  // In the air the line is not steered at and the boost is let go: the float is the rover's own.
  kit.unfollow();
  kit.drive();
  const down = up ? await kit.until(() => rover.grounded, ms) : false;
  const seconds = (performance.now() - started) / 1000;
  kit.hooks.delete(hook);
  off();
  const to = { x: rover.position.x, z: rover.position.z };
  kit.drive({ brake: true });
  await kit.sleep(300);
  return { hopped, up, down, seconds, metres: Math.hypot(to.x - from.x, to.z - from.z), apex, from, downAt: to.z - def.center[1], push, recalls, last: spin && spin.last ? { ...spin.last } : null };
}

/**
 * Check 7: the Rise, southbound, at pace along its approach and a boost held from `lead` metres
 * before its foot: the float off its lip. (One boost lasts some 55 m of floor: begun where the
 * approach begins, 82 m before the foot, it was spent 27 m short of the ramp and the rover came
 * to the lip at 11.5 m/s.)
 */
async function pageRise({ ms, lead }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const spin = kit.debug('wheel:spin');
  const def = kit.wheel();
  const cx = def.center[0];
  const cz = def.center[1];
  const lane = cx + K.land.rise.x;
  let recalls = 0;
  const off = ctx.events.on('rover:respawn', () => {
    recalls++;
  });
  await kit.put(lane, cz + K.land.rise.from - 70, Math.PI);
  // A whole boost: its reserve is waited for where the rover stands.
  await kit.until(() => rover.boostEnergy >= 0.99, 12000);
  kit.line(1, lane);
  await kit.until(() => rover.position.z >= cz + K.land.rise.foot - lead, 25000);
  const at = Math.hypot(rover.velocity.x, rover.velocity.z);
  kit.line(1, lane, { boost: true });
  const lip = await kit.until(() => rover.position.z >= cz + K.land.rise.lip - 1, 20000);
  const speed = Math.hypot(rover.velocity.x, rover.velocity.z);
  const boost = rover.boostEnergy;
  const from = { x: rover.position.x, z: rover.position.z };
  let apex = 0;
  const floor = ctx.terrain.heightAt(lane, cz + K.land.rise.lip + 40);
  const hook = () => {
    apex = Math.max(apex, rover.position.y - floor);
  };
  kit.hooks.add(hook);
  const up = lip ? await kit.until(() => !rover.grounded, 3000) : false;
  kit.unfollow();
  kit.drive();
  const started = performance.now();
  const down = up ? await kit.until(() => rover.grounded, ms) : false;
  const seconds = (performance.now() - started) / 1000;
  kit.hooks.delete(hook);
  off();
  kit.drive({ brake: true });
  await kit.sleep(300);
  return { lead, at, lip, speed, boost, up, down, seconds, metres: Math.hypot(rover.position.x - from.x, rover.position.z - from.z), apex, recalls, last: spin && spin.last ? { ...spin.last } : null };
}

/** Check 7: the road's tightest bend, held at full pace, and the grip the spin sets there. */
async function pageBend({ way }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const spin = kit.debug('wheel:spin');
  const def = kit.wheel();
  const cz = def.center[1];
  // Southbound from 130 m north of the centre; northbound from 60 m north of it. At pace before the stretch begins.
  const begin = way > 0 ? -130 : -60;
  const finish = way > 0 ? -60 : -130;
  const z0 = cz + begin - way * 70;
  const x0 = kit.roadX(z0);
  await kit.put(x0, z0, Math.atan2(-(kit.roadX(z0 + way * 6) - x0), -(way * 6)));
  kit.follow(way);
  await kit.until(() => way * (rover.position.z - (cz + begin)) >= 0, 20000);
  const entered = Math.hypot(rover.velocity.x, rover.velocity.z);
  let worst = 0;
  let grip = null;
  let slowest = Infinity;
  const hook = () => {
    const p = rover.position;
    worst = Math.max(worst, Math.abs(p.x - kit.roadX(p.z)));
    slowest = Math.min(slowest, Math.hypot(rover.velocity.x, rover.velocity.z));
    if (spin && Math.abs(p.z - (cz + K.land.bend)) < 5) grip = grip === null ? spin.grip : Math.max(grip, spin.grip);
  };
  kit.hooks.add(hook);
  const through = await kit.until(() => way * (rover.position.z - (cz + finish)) >= 0, 20000);
  kit.hooks.delete(hook);
  kit.unfollow();
  kit.drive({ brake: true });
  await kit.sleep(300);
  return { entered, through, worst, grip, slowest };
}

/** Check 7: aboard the ship on the pad, and from wheels up off the launch plate, the spin's two pushes are nothing. */
async function pageSheltered() {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const spin = kit.debug('wheel:spin');
  const f = kit.f();
  const s = kit.s();
  const size = (v) => (v ? Math.hypot(v.x, v.y, v.z) : null);
  const out = { aboard: null, aloft: null };
  if (!spin || !f) return { error: `no ${spin ? 'flight' : 'wheel:spin'} debug` };
  try {
    if (f.board('liner', 0)) {
      await kit.sleep(1500);
      out.aboard = { aboard: ctx.flight.aboard, push: size(spin.push), drag: size(spin.drag), rover: rover.push.length() };
    }
  } catch (error) {
    out.aboardError = String(error && error.message ? error.message : error);
  }
  await kit.roundhouse(60000);
  try {
    if (s && s.plate) {
      await kit.put(s.plate.x, s.plate.z, 0);
      await kit.sleep(600);
      if (s.start('moon')) {
        kit.drive({ hop: true });
        await kit.until(() => !s.active || s.altitude >= 6, 8000);
        out.aloft = { active: s.active, altitude: s.altitude, weightless: rover.weightless, push: size(spin.push), drag: size(spin.drag) };
        kit.drive();
        if (s.active) s.end();
        await kit.until(() => !s.active && !rover.weightless && rover.grounded, 12000);
      }
    }
  } catch (error) {
    out.aloftError = String(error && error.message ? error.message : error);
  }
  await kit.roundhouse(60000);
  return out;
}

/** Check 8: put the rover down and say where the lens stands against the floor as drawn and the walls. */
async function pageLensAt({ x, z, heading }) {
  const kit = window.__ring;
  const def = kit.wheel();
  await kit.put(def.center[0] + x, def.center[1] + z, heading);
  return true;
}

/** Check 8: the lens now, over a second of frames. */
async function pageLensNow() {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const d = kit.ring();
  const rig = kit.debug('camera');
  const seen = { frames: 0, lowest: Infinity, widest: 0, zoom: rig ? rig.zoom : null, view: rig ? rig.view : null, photo: ctx.state.photo === true };
  const hook = () => {
    const c = ctx.camera.position;
    const floor = ctx.terrain.heightAt(c.x, c.z);
    seen.frames++;
    seen.lowest = Math.min(seen.lowest, c.y - ((Number.isFinite(floor) && floor > -1000 ? floor : 0) + d.rise(c.x, c.z) + K.ring.lens));
    seen.widest = Math.max(seen.widest, Math.abs(c.x - d.middle));
  };
  kit.hooks.add(hook);
  await kit.sleep(1000);
  kit.hooks.delete(hook);
  const p = ctx.rover.position;
  const c = ctx.camera.position;
  return { ...seen, lowest: Number.isFinite(seen.lowest) ? seen.lowest : null, pitch: (Math.atan2(c.y - p.y, Math.hypot(c.x - p.x, c.z - p.z)) * 180) / Math.PI, reach: Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z), elevation: kit.elevation() };
}

/**
 * Check 9: watch a trip frame by frame from now on (`window.__ringTrip`): the roll's centre
 * and column, the ship's width along the ring, what a trip has sunk and slid, how near the
 * drawn land comes to the craft, where the lens stands in the bore, the sky's turn, programs.
 * `above`: the height over the floor from which a rover's distance from the strip's middle
 * line is read (left out: RING.draught).
 */
function pageWatch({ craft, above, body }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const d = kit.ring();
  const f = kit.f();
  const s = kit.s();
  const spin = kit.debug('wheel:spin');
  const def = kit.wheel();
  const pad = def.pad;
  const cx = def.center[0];
  const rover = ctx.rover;
  const cam = ctx.camera;
  const list = () => ctx.renderer.info.programs ?? [];
  const programs = () => list().length;
  // The programs that are linked as the watch begins: what is linked after it is named (`linked`). `body`: the name the Wheel's own body in the sky goes by, which must be among the first.
  const known = new Set(list().map((program) => program.id));
  const seen = {
    frames: 0, ground: 0, centreStep: 0, flatStep: 0, widthStep: 0, widthOff: 0, hullOff: 0, helmed: 0, slide: 0, sunkY: 0, sunkX: 0, westAtSwap: null, altitudeAtSwap: null, gap: Infinity, bore: 0, aside: 0, drawn: 0, along: 0,
    skyRate: 0, programs: programs(), programsMost: programs(), linked: [], ownBody: body ? list().some((program) => program.name === body) : null, near: [], aboardAt: -1, swapAt: -1, last: null, before: null, after: null, top: 0, cinematic: false, stowed: false,
  };
  // The sky's turn is read over windows of the wall clock: when the open one began (ms), and the signed swing summed in it (radians).
  let skyFrom = performance.now();
  let skySum = 0;
  let wasShown = ctx.worlds.shown;
  /** How far apart the picture draws two points `half` metres either side of the pad's middle along the ring, `y` up: where the ship stands. */
  const width = (y, half = 3) => {
    const a = d.map(pad.x, y, pad.z - half);
    const b = d.map(pad.x, y, pad.z + half);
    return Math.hypot(a.y - b.y, a.z - b.z);
  };
  const hook = () => {
    const now = performance.now();
    seen.frames++;
    seen.programsMost = Math.max(seen.programsMost, programs());
    for (const program of list()) {
      if (known.has(program.id)) continue;
      known.add(program.id);
      seen.linked.push(program.name || 'unnamed');
    }
    if (ctx.state.cinematic) seen.cinematic = true;
    if (rover.stowed) seen.stowed = true;
    const shown = ctx.worlds.shown;
    const sunk = f && f.space ? f.space.sunk : { x: 0, y: 0, z: 0 };
    const turn = spin && typeof spin.skyTurn === 'number' ? spin.skyTurn : null;
    const here = { centre: d.centre, flat: d.flat, width: d.active ? width(50) : null, turn };
    if (seen.last) {
      if (d.active && seen.last.active) {
        // (A carry apart, which is one length: the picture's period.)
        const step = Math.abs(here.centre - seen.last.centre);
        if (step < 100) seen.centreStep = Math.max(seen.centreStep, step);
        seen.flatStep = Math.max(seen.flatStep, Math.abs(here.flat - seen.last.flat));
        if (here.width !== null && seen.last.width !== null) seen.widthStep = Math.max(seen.widthStep, Math.abs(here.width - seen.last.width));
      }
      if (turn !== null && seen.last.turn !== null) {
        // The sky moves by the game's own dt, and this hook runs at each frame's end and again after every other wrapped callback: one frame's swing over one hook's interval is no rate. The signed swing is summed, the short way round, and read over a window below.
        let swing = turn - seen.last.turn;
        if (swing > Math.PI) swing -= 2 * Math.PI;
        else if (swing < -Math.PI) swing += 2 * Math.PI;
        skySum += swing;
      }
    }
    // A window is closed by the wall clock itself, never by a sum of the intervals between hooks (several run in one frame: summed with a floor they overcount the time and read low).
    if (now - skyFrom >= 500) {
      seen.skyRate = Math.max(seen.skyRate, ((Math.abs(skySum) * 180) / Math.PI) / ((now - skyFrom) / 1000));
      skySum = 0;
      skyFrom = now;
    }
    here.active = d.active;
    seen.last = here;
    if (seen.aboardAt < 0 && ctx.flight.aboard != null) seen.aboardAt = seen.frames;
    // Within RING.pad[0] of the pad's z the centre is the pad's and the column the craft's.
    if (d.active && craft === 'ship' && !ctx.worlds.travelling && Math.abs(rover.position.z - pad.z) <= K.ring.pad[0]) {
      seen.near.push([Math.abs(d.centre - pad.z), d.flat]);
      if (seen.near.length > 600) seen.near.shift();
    }
    const c = cam.position;
    // The lens in the bore, while it is between the walls: through a ship's trip from its first frame (the turn of the view in the countdown, before anything travels), and wherever a craft is on its way.
    if (shown === K.ring.world && d.active && (ctx.worlds.travelling || ctx.flight.phase != null) && Math.abs(c.x - d.middle) < K.ring.width / 2) {
      seen.bore = Math.max(seen.bore, Math.hypot(c.y - (d.floor + K.ring.radius), c.z - d.centre));
    }
    if (shown === K.ring.world && d.active && ctx.worlds.travelling) {
      seen.ground++;
      seen.sunkY = Math.min(seen.sunkY, sunk.y);
      seen.sunkX = Math.min(seen.sunkX, sunk.x);
      const picture = f ? f.picture : null;
      if (craft === 'ship') {
        // The helm in hand, and how far it has slid the ring along itself under the ship.
        if (ctx.flight.helm === true) seen.helmed++;
        seen.slide = Math.max(seen.slide, Math.abs(sunk.z));
        // The ship stands where it stood: two points 3 m either side of its axis along the ring, 30 m up, and its hull's two sides there (6 m either side: LINER.radius of src/worlds/liner.ts).
        seen.widthOff = Math.max(seen.widthOff, Math.abs(width(30) - 6));
        seen.hullOff = Math.max(seen.hullOff, Math.abs(width(30, 6) - 12));
        const top = f.anchor('liner', 'top');
        seen.top = top.y;
        seen.gap = Math.min(seen.gap, kit.rimGap(top, sunk));
      } else {
        seen.gap = Math.min(seen.gap, kit.rimGap(rover.position, sunk));
        if (s && s.altitude >= (above ?? K.ring.draught)) seen.aside = Math.max(seen.aside, Math.abs(rover.position.x - cx));
        if (s) seen.drawn = Math.max(seen.drawn, Math.abs(s.drawn));
        // How far along the ring from the pad's z the flight took it: what "nothing bent" is held to.
        seen.along = Math.max(seen.along, Math.abs(rover.position.z - pad.z));
      }
      // What the ring looks like from the lens on the last frame it is drawn: where its axis is, and how large.
      const ax = d.middle - c.x;
      const ay = d.floor + K.ring.radius - c.y;
      const az = d.centre - c.z;
      const far = Math.hypot(ax, ay, az);
      seen.before = { bearing: (((Math.atan2(ax, -az) * 180) / Math.PI) + 360) % 360, elevation: (Math.asin(ay / far) * 180) / Math.PI, radius: (Math.asin(Math.min(1, K.ring.radius / far)) * 180) / Math.PI, altitude: picture ? picture.altitude : null };
      // How far west the ring has drawn away: less the helm's own offset of the picture (its drift and its steer), which is no part of that.
      seen.westAtSwap = -(sunk.x - (picture ? picture.offX : 0));
      seen.altitudeAtSwap = craft === 'ship' ? (picture ? picture.altitude : null) : s ? s.altitude : null;
    }
    if (wasShown === K.ring.world && shown !== K.ring.world && seen.swapAt < 0 && ctx.worlds.travelling) seen.swapAt = seen.frames;
    if (seen.swapAt >= 0 && seen.after === null && f && f.space) {
      const globe = f.space.globes.find((g) => g.id === K.ring.world);
      if (globe) seen.after = { bearing: globe.bearing, elevation: globe.elevation, radius: globe.radius, shown: globe.shown, at: globe.at, axis: globe.axis ?? null };
    }
    wasShown = shown;
  };
  kit.hooks.add(hook);
  window.__ringTrip = {
    seen,
    stop() {
      kit.hooks.delete(hook);
      delete window.__ringTrip;
      const near = seen.near.length ? { off: Math.max(...seen.near.map((n) => n[0])), flatLeast: Math.min(...seen.near.map((n) => n[1])), frames: seen.near.length } : null;
      return { ...seen, near, last: null, gap: Number.isFinite(seen.gap) ? seen.gap : null, grew: seen.programsMost - seen.programs };
    },
  };
  return true;
}

/**
 * Check 9a: from the spawn north along the pad's lane onto the ship's outer lift, and STAND
 * there, as a visitor would: by thrust and steering alone, no faster than 2.5 m/s, slower as
 * it nears the middle of the platform, hands off within 0.3 m of it (scripts/ships.mjs
 * `driveTo`). A rover that comes to rest on the platform is clamped and taken up, and is
 * aboard from the clamp; one that drives on across it into the hull is not
 * (src/world/liner/lifts.ts). Then until the platform stands at the cargo door's sill.
 * `platform`: where it lies, metres south of the pad's middle; `sill`: its height there.
 */
async function pageToLift({ ms, platform, sill }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const def = kit.wheel();
  const f = kit.f();
  const to = def.pad.z + (platform[0] + platform[1]) / 2;
  kit.unfollow();
  kit.following = () => {
    const p = rover.position;
    // Metres still to go north to the platform's middle (the rover faces north: its nose is at it).
    const along = p.z - to;
    const near = Math.abs(along) < 0.3;
    const want = Math.max(-2.5, Math.min(2.5, along * 1.2));
    let turn = Math.atan2(-(def.pad.x - p.x), 14) - rover.heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    kit.drive({ throttle: near ? 0 : Math.max(-0.7, Math.min(0.7, (want - rover.speed) * 0.8)), steer: near ? 0 : Math.max(-1, Math.min(1, turn * 2.2)) });
  };
  kit.hooks.add(kit.following);
  const aboard = await kit.until(() => ctx.flight.aboard != null, ms);
  kit.unfollow();
  kit.drive();
  const off = rover.position.z - def.pad.z;
  // The clamp sends the platform up by itself. (Where the ship shows no lifts, nothing is waited for.)
  const lifts = () => {
    try {
      return f.ships.liner.lifts ?? null;
    } catch {
      return null;
    }
  };
  const up = aboard ? await kit.until(() => !lifts() || (lifts().outer >= sill - 0.01 && lifts().lead === 0), 20000) : false;
  await kit.sleep(500);
  return { aboard: ctx.flight.aboard, reached: aboard, off, up, height: rover.position.y };
}

/** Check 9a: a trip by ship, begun; and waited for until the rover stands on `to` with no trip left. */
async function pageFly({ to }) {
  const kit = window.__ring;
  const f = kit.f();
  f.fly(to, 'ship');
  const begun = await kit.until(() => f.state.way === 'ship', 5000);
  return { begun, leg: f.state.leg, helm: f.state.helm };
}
/**
 * Check 9a: take the helm of the ship the rover rides, as its pad's prompt takes it, once the
 * trip is on `leg` (null: at once). `f.fly` alone only stands the rover on the helm pad.
 */
async function pageHelm({ leg, ms }) {
  const kit = window.__ring;
  const f = kit.f();
  if (leg !== null) await kit.until(() => f.state.leg === leg || f.state.way !== 'ship', ms);
  const on = leg === null ? f.state.way === 'ship' : f.state.leg === leg;
  // Asked on every frame until the trip gives it: it refuses on a leg whose helm cannot be taken.
  const taken =
    on &&
    (await kit.until(() => {
      if (f.state.helm !== true) f.takeHelm(true);
      return f.state.helm === true;
    }, 5000));
  return { on, taken, leg: f.state.leg, helm: f.state.helm };
}
async function pageLanded({ to, ms }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const landed = await kit.until(() => ctx.worlds.current.id === to && !ctx.worlds.travelling && ctx.flight.phase == null && ctx.flight.way == null, ms);
  await kit.sleep(1500);
  return { landed, world: ctx.worlds.current.id, shown: ctx.worlds.shown, travelling: ctx.worlds.travelling, failures: [...Z.failures] };
}

/** Check 9a: what the trip says of itself now (for the turns of the view). */
function pageTrip() {
  const kit = window.__ring;
  const f = kit.f();
  const ctx = window.__zemanister.ctx;
  return { leg: f.state.leg, phase: f.state.phase, helm: f.state.helm, altitude: f.picture ? f.picture.altitude : null, shown: ctx.worlds.shown, travelling: ctx.worlds.travelling, world: ctx.worlds.current.id };
}

/** Check 9b: the rover's own flight from the Wheel's plate: up to `height` facing `heading` with Rise and these controls held (the controls from `from` metres up; 0: from the plate), then Sink (`pageSoloDown` holds it to the ground). */
async function pageSolo({ heading, controls, from, height, ms }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const s = kit.s();
  if (!s || !s.plate) return { error: 'the flight shows no solo debug with a plate' };
  await kit.put(s.plate.x, s.plate.z, heading);
  await kit.sleep(600);
  const began = s.start('moon');
  if (!began) return { began };
  if (from > 0) {
    // Rise alone to where the thrust across begins: it sets out across from inside the band.
    kit.drive({ hop: true });
    await kit.until(() => !s.active || s.altitude >= from || ctx.worlds.shown !== K.ring.world, ms);
  }
  kit.drive({ hop: true, ...controls });
  const up = await kit.until(() => !s.active || s.altitude >= height || ctx.worlds.shown !== K.ring.world, ms);
  // Rise is let go here and Sink held: it is climbing fast by now, and let alone it would be in open space.
  kit.drive({ brake: true });
  return { began, up, reached: s.altitude, leg: s.leg, active: s.active, weightless: rover.weightless };
}
async function pageSoloDown({ ms }) {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const s = kit.s();
  const def = kit.wheel();
  let recalls = 0;
  const off = ctx.events.on('rover:respawn', () => {
    recalls++;
  });
  // Sink held all the way down (a rover that touches nothing above the swap height is drawn on to where it was bound).
  kit.drive({ brake: true });
  const down = await kit.until(() => !s.active && !rover.weightless && rover.grounded, ms);
  off();
  kit.drive();
  if (!down && s.active) s.end();
  await kit.sleep(1200);
  return { down, world: ctx.worlds.current.id, grounded: rover.grounded, aside: Math.abs(rover.position.x - def.center[0]), inside: Math.abs(rover.position.x - def.center[0]) < K.ring.width / 2, recalls, travelling: ctx.worlds.travelling };
}

/** Check 10: a lap begun at its pad and driven `way` round, until it is finished or called off. */
async function pageLap({ way, ms, boost = false }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const lap = kit.debug('wheel:lap');
  const d = kit.ring();
  if (!lap || typeof lap.start !== 'function') return { error: 'there is no "wheel:lap" debug with start()' };
  await kit.roundhouse(60000);
  const tap = kit.tap(['activity:start', 'activity:finish', 'activity:cancel', 'activity:split', 'rover:respawn']);
  const wraps0 = d.wraps;
  const began = lap.start();
  if (!began) {
    tap.stop();
    return { began };
  }
  const go = await kit.until(() => tap.log.some((entry) => entry.type === 'activity:start'), 15000);
  kit.follow(way, boost ? { boost: true } : {});
  const over = await kit.until(() => tap.log.some((entry) => entry.type === 'activity:finish' || entry.type === 'activity:cancel'), ms);
  kit.unfollow();
  kit.drive({ brake: true });
  await kit.sleep(1500);
  kit.drive();
  tap.stop();
  const finish = tap.log.find((entry) => entry.type === 'activity:finish');
  const cancel = tap.log.find((entry) => entry.type === 'activity:cancel');
  return { began, go, over, finished: Boolean(finish), value: finish ? finish.payload.value : null, medal: finish ? finish.payload.medal : null, cancel: cancel ? cancel.payload.reason : null, splits: tap.log.filter((entry) => entry.type === 'activity:split').length, wraps: d.wraps - wraps0, direction: lap.direction ?? null, recalls: tap.log.filter((entry) => entry.type === 'rover:respawn').length };
}

/** Check 10: what is kept of the float. */
function pageRecord({ id }) {
  const record = window.__zemanister.ctx.activities.record(id);
  // Its marks as the world's data has them now (gold, silver, bronze): they are set again from driven runs.
  const activity = (window.__ring.wheel().activities ?? []).find((each) => each.id === id);
  return { best: record.best, medal: record.medal, plays: record.plays, medals: activity && Array.isArray(activity.medals) ? [...activity.medals] : null };
}

/** Check 11: the sky's turn over three seconds. */
async function pageSky() {
  const kit = window.__ring;
  const spin = kit.debug('wheel:spin');
  if (!spin || typeof spin.skyTurn !== 'number') return { error: 'the "wheel:spin" debug shows no skyTurn' };
  const from = spin.skyTurn;
  let most = Math.abs(from);
  const started = performance.now();
  let turned = 0;
  let last = from;
  const hook = () => {
    let step = spin.skyTurn - last;
    if (step > Math.PI) step -= 2 * Math.PI;
    if (step < -Math.PI) step += 2 * Math.PI;
    turned += step;
    last = spin.skyTurn;
    most = Math.max(most, Math.abs(spin.skyTurn));
  };
  kit.hooks.add(hook);
  await kit.sleep(3000);
  kit.hooks.delete(hook);
  return { from, most, turned, seconds: (performance.now() - started) / 1000, rate: spin.skyRate ?? null, reduced: window.__zemanister.ctx.reducedMotion };
}

/** Check 13: back on the Moon, the Wheel taken down: what is left of it. */
async function pageUnload() {
  const kit = window.__ring;
  const K = kit.K;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const d = kit.ring();
  const frustum = () => {
    let proto = null;
    ctx.scene.traverse((node) => {
      if (proto === null && node.isLight && node.shadow && typeof node.shadow.getFrustum === 'function') proto = Object.getPrototypeOf(node.shadow.getFrustum());
    });
    return proto;
  };
  const proto = frustum();
  const tests = () => (proto ? [proto.intersectsSphere, proto.intersectsBox] : [null, null]);
  // On the Moon, before the Wheel was ever shown on this page.
  const before = tests();
  const went = await kit.roundhouse(90000);
  await kit.sleep(1000);
  const on = { active: d.active, standing: d.standing, changed: tests()[0] !== before[0], slot: Array.from(d.uniform.slice(20, 24)), shadow: Array.from(d.shadow.slice(20, 24)) };
  kit.drive({ brake: true });
  await Z.teleport('landing');
  await kit.until(() => Z.state().world === 'moon', 8000);
  await kit.settled();
  kit.drive();
  await kit.sleep(1000);
  const report = Z.unload(K.ring.world);
  const after = tests();
  const root = ctx.worlds.root(K.ring.world);
  let objects = -1;
  root.traverse(() => objects++);
  return {
    went,
    on,
    ok: report.ok,
    left: report.left,
    colliders: [report.before.colliders, report.after.colliders],
    objects,
    systems: Object.keys(Z.systems).filter((name) => name.startsWith(`${K.ring.world}:`)),
    active: d.active,
    standing: d.standing,
    world: d.world,
    slot: Array.from(d.uniform.slice(20, 24)),
    shadow: Array.from(d.shadow),
    same: after[0] === before[0] && after[1] === before[1],
    push: ctx.rover.push.length(),
    failures: [...Z.failures],
  };
}

/** Check 14: on the Moon, from its spawn: how far the rover runs on under the handbrake from full pace, and a hop with no push in it. */
async function pageMoon() {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const rover = ctx.rover;
  kit.drive({ brake: true });
  await Z.teleport('landing');
  await kit.until(() => Z.state().world === 'moon', 8000);
  await kit.settled();
  // A hop on the spot: the sum of every push on the rover, through the whole of it.
  let push = 0;
  const hook = () => {
    push = Math.max(push, rover.push.length());
  };
  kit.hooks.add(hook);
  ctx.events.emit('action:hop');
  const up = await kit.until(() => !rover.grounded, 1500);
  const started = performance.now();
  const down = up ? await kit.until(() => rover.grounded, 12000) : false;
  const air = (performance.now() - started) / 1000;
  kit.hooks.delete(hook);
  await kit.sleep(600);
  // Full pace along the heading the spawn gives, then the handbrake.
  kit.drive({ throttle: 1 });
  const fast = await kit.until(() => rover.speed >= 13.4, 12000);
  const from = { x: rover.position.x, z: rover.position.z, speed: rover.speed };
  kit.drive({ brake: true });
  await kit.until(() => Math.abs(rover.speed) < 0.2, 12000);
  const braking = Math.hypot(rover.position.x - from.x, rover.position.z - from.z);
  kit.drive();
  return { up, down, air, push, fast, from: from.speed, braking };
}

/** Check 14: a visit to the Wheel in between: there, southbound at pace, where the spin floors the grip. */
async function pageVisit() {
  const kit = window.__ring;
  const rover = window.__zemanister.ctx.rover;
  const spin = kit.debug('wheel:spin');
  const def = kit.wheel();
  const z0 = def.center[1] - 200;
  await kit.put(kit.roadX(z0), z0, Math.PI);
  kit.follow(1);
  await kit.until(() => rover.velocity.z >= 13, 12000);
  await kit.sleep(1500);
  const grip = spin ? spin.grip : null;
  kit.unfollow();
  kit.drive({ brake: true });
  await kit.sleep(1500);
  kit.drive();
  return { grip };
}

/** Check 15: with ?ring=flat. */
async function pageFlat() {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const d = kit.ring();
  const def = kit.wheel();
  const here = { active: d.active, world: d.world, radius: d.radius, slot: Array.from(d.uniform.slice(20, 24)), standing: d.standing, map: d.map(def.center[0], 0, d.centre + 100), rise: d.rise(def.center[0], rover.position.z + 30) };
  const z0 = def.center[1] + 40;
  await kit.put(kit.roadX(z0), z0, 0);
  kit.follow(-1);
  const fast = await kit.until(() => -rover.velocity.z >= 12, 12000);
  await kit.sleep(2000);
  kit.unfollow();
  kit.drive({ brake: true });
  await kit.sleep(800);
  kit.drive();
  return { ...here, fast, failures: [...Z.failures] };
}

/** For the eye: a free view from `from` at `to`, metres from the Wheel's centre (y: over the floor), the rover parked at `park`. */
async function pageView({ park, from, to }) {
  const kit = window.__ring;
  const Z = window.__zemanister;
  const def = kit.wheel();
  const cx = def.center[0];
  const cz = def.center[1];
  if (park) await kit.put(cx + park.x, cz + park.z, park.heading ?? 0);
  if (from && to) Z.look({ x: cx + from.x, y: from.y, z: cz + from.z }, { x: cx + to.x, y: to.y, z: cz + to.z });
  else Z.look();
  for (let k = 0; k < 20; k++) await kit.frame();
  const box = Z.ctx.canvas.getBoundingClientRect();
  return { clip: { x: box.left, y: box.top, width: box.width, height: box.height } };
}

/** In a blank page: how much two shots differ, the masked rectangles left out (scripts/seam.mjs's). */
async function compareShots({ a, b, masks, clipWidth, strongAt }) {
  const load = async (base64) => {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  };
  const [first, second] = await Promise.all([load(a), load(b)]);
  const width = first.width;
  const height = first.height;
  if (second.width !== width || second.height !== height) return { error: `the two shots differ in size (${width}x${height}, ${second.width}x${second.height})` };
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(first, 0, 0);
  const da = c.getImageData(0, 0, width, height).data;
  c.clearRect(0, 0, width, height);
  c.drawImage(second, 0, 0);
  const db = c.getImageData(0, 0, width, height).data;
  const skip = new Uint8Array(width * height);
  const scale = width / clipWidth;
  for (const mask of masks) {
    const x0 = Math.max(0, Math.floor(mask.x * scale));
    const y0 = Math.max(0, Math.floor(mask.y * scale));
    const x1 = Math.min(width, Math.ceil((mask.x + mask.width) * scale));
    const y1 = Math.min(height, Math.ceil((mask.y + mask.height) * scale));
    for (let y = y0; y < y1; y++) skip.fill(1, y * width + x0, y * width + x1);
  }
  let sum = 0;
  let strong = 0;
  let pixels = 0;
  for (let i = 0, at = 0; i < skip.length; i++, at += 4) {
    if (skip[i]) continue;
    const dr = Math.abs(da[at] - db[at]);
    const dg = Math.abs(da[at + 1] - db[at + 1]);
    const dbl = Math.abs(da[at + 2] - db[at + 2]);
    sum += (dr + dg + dbl) / 3;
    pixels++;
    if (dr > strongAt || dg > strongAt || dbl > strongAt) strong++;
  }
  return { mean: pixels ? sum / pixels : 0, share: pixels ? strong / pixels : 0, pixels };
}

/** In a blank page: how bright a shot is round each of some points of it (the mean of a square of 5 px), 0 … 255; null off the shot. */
async function lumaAt({ png, points, clipWidth }) {
  const text = atob(png);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(image, 0, 0);
  const data = c.getImageData(0, 0, image.width, image.height).data;
  const scale = image.width / clipWidth;
  return points.map((point) => {
    const px = Math.round(point.x * scale);
    const py = Math.round(point.y * scale);
    if (px < 2 || py < 2 || px >= image.width - 2 || py >= image.height - 2) return null;
    let sum = 0;
    for (let y = py - 2; y <= py + 2; y++) {
      for (let x = px - 2; x <= px + 2; x++) {
        const at = (y * image.width + x) * 4;
        sum += 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2];
      }
    }
    return sum / 25;
  });
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('ring.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`ring.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('ring.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`ring.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!BUDGET[tier]) {
  console.error(`ring.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('ring.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const within = (promise, ms, what) =>
  Promise.race([
    promise,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error(`${what} did not finish in ${Math.round(ms / 1000)} s`)), ms);
      promise.then(
        () => clearTimeout(timer),
        () => clearTimeout(timer),
      );
    }),
  ]);
const between = (value, [low, high]) => typeof value === 'number' && value >= low && value <= high;
/** The spin's law on the floor: the weight, in weights at rest, of a rover driving `north` m/s with the spin (under zero: against it). src/worlds/wheel/pack/spin.ts. */
const weightAt = (north) => (1 + north / (RING.spin * RING.radius)) ** 2;
/** A float's metres as the game itself measures them (`wheel:spin.debug.last`: what `wheel.float` is scored by), where that is the float just watched; this script's own, from where the hop was made, where it is not. */
const floated = (result) => (result && result.last && typeof result.last.metres === 'number' && Math.abs(result.last.seconds - result.seconds) < 0.5 ? result.last.metres : result ? result.metres : NaN);
/**
 * Check 9, the programs of a trip from the Wheel: whether it passed, and its line. Nothing of
 * the ring's may be linked in a trip: its floor's program and its own body's are linked with
 * its load, so the body's must stand before the trip begins, and whatever is linked in the
 * trip must be another world's body in the trip's sky (BODIES).
 */
const linkedIn = (seen, when, until) => {
  const linked = seen.linked ?? [];
  const strange = linked.filter((name) => !BODIES.others.test(name));
  const told = linked.length === 0 ? 'none linked' : `linked: ${linked.join(', ')}${strange.length === 0 ? " (another world's body in the trip's sky, linked as the trip begins and before it hangs: `ctx.sky.prepare`)" : ''}`;
  return [seen.ownBody === true && strange.length === 0, `${seen.programs} programs ${when}, the Wheel's own body ("${BODIES.wheel}") among them: ${seen.ownBody}; ${until}, ${seen.programsMost} at the most: ${told}`];
};
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const checks = [];
const messages = [];
const record = {};
let exitCode = 0;
/** One expectation: `ok` null is "not judged" (reported, or for the eye). */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(36)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};
const save = (name, png) => {
  if (!out) return null;
  mkdirSync(out, { recursive: true });
  const file = join(out, name);
  writeFileSync(file, png);
  return file;
};

console.log('[ring] Headless Chrome has no real GPU: what is judged is where things are, what is drawn and what is said, not GPU time.');

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
});

/** A page of its own, with storage of its own. */
async function open(params = {}, quality = tier) {
  const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
  await context.addInitScript(installKit, { ring: RING, land: LAND, sun: SUN, shadow: SHADOW, windows: WINDOWS, pace: SPIN.pace });
  const page = await context.newPage();
  const said = [];
  page.on('console', (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    said.push(message.text());
    messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', quality);
  url.searchParams.set('rocket', '3');
  url.searchParams.set('meteors', '0');
  url.searchParams.set('mark', '0');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  const got = await within(page.evaluate(pageSettle, { world: 'moon', ms: timeout }), timeout + 20000, 'the start on the Moon');
  if (got.error) throw new Error(got.error);
  return { context, page, said, worlds: got.worlds };
}

/** The rover at the Roundhouse, or the script has failed: nothing of the Wheel can be checked. */
async function arrive(page) {
  const got = await within(page.evaluate(pageArrive, { ms: timeout }), timeout + 60000, 'arriving at the Roundhouse');
  if (!got.went || got.world !== RING.world) throw new Error(`the rover could not be put at the Roundhouse (went ${got.went}, world ${got.world})`);
  return got;
}

/** A drag on the canvas from `from`, in `steps`, the button left down if `hold`. */
async function drag(page, from, dx, dy, steps = 12, hold = false) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps });
  if (!hold) await page.mouse.up();
}

/**
 * Zoom the view right out and pull the lens down to its floor, as a visitor would: the wheel,
 * then a drag upward ("grab the world": that lowers the lens; what goes past its floor raises
 * the look and leaves the lens where it is).
 */
async function wideAndLow(page, canvas) {
  await page.mouse.move(canvas.x, canvas.y);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 400);
  await drag(page, { x: canvas.x, y: canvas.y + 80 }, 0, -160, 8);
}

/** Judge one stepped carry (see scripts/seam.mjs `judge`): the lines of the table. */
function judgeSeam(group, label, run, picture, shadow) {
  const { info, log, events, shifts, compiled, hitches, minimap } = run;
  const n = log.x.length;
  const dt = info.dt;
  const say = (name, ok, text) => add(group, `${label}: ${name}`, ok, text);
  const carries = [];
  for (let i = 1; i < n; i++) if (log.wraps[i] > log.wraps[i - 1]) carries.push(i);
  const forward = carries.filter((i) => i <= run.forwardEnd);
  const k = forward.length > 0 ? forward[0] : -1;
  const ringShifts = shifts.filter((shift) => shift.by === 'ring');
  say('one carry', forward.length === 1, forward.length === 1 ? `the count of carries went up once, at step ${k}: the body was ${num(-log.toEnd[k - 1], 2)} m past the end on the step before (it is carried ${RING.hold} m past it)` : `${forward.length} carries on the way out${forward.length ? ` (steps ${forward.join(', ')})` : ''}; the drive stopped because: ${run.stop ?? 'it ended'}; the furthest it got was ${num(-Math.min(...log.toEnd), 2)} m past the end`);
  if (k < 0) {
    for (const name of ['by one length', 'carry position', 'changes at the carry', 'events', 'picture', 'shadow', 'nothing comes or goes', 'minimap', 'nothing released', 'carried back']) say(name, null, 'not judged: there was no carry');
    return;
  }
  /* By exactly one length. */
  const moved = log.bz[k] - log.bz[k - 1];
  const stride = Math.hypot(log.vx[k - 1], log.vz[k - 1]) * dt;
  const vector = ringShifts.length > 0 ? ringShifts[0].dz : NaN;
  // (Carried from the end it drove at to the other: against the way it was going.)
  say('by one length', Math.abs(Math.abs(moved) - RING.length) <= stride + 0.001 && Math.abs(Math.abs(vector) - RING.length) <= 0.001 && Math.sign(vector) === -info.way, `the body moved ${num(moved, 4)} m along the ring in that step (one length is ${RING.length}; a step's travel ${num(stride, 3)} m); 'rover:shift' said ${num(vector, 5)} by 'ring'${ringShifts.length !== forward.length + (run.back ? 1 : 0) ? ` (heard ${ringShifts.length} times in all)` : ''}`);

  /* Where it was, plus a step of its velocity, plus the vector. */
  const off = (px, py, pz, i) => Math.hypot(px[i] - (px[i - 1] + log.vx[i - 1] * dt), py[i] - (py[i - 1] + log.vy[i - 1] * dt), pz[i] - (pz[i - 1] + log.vz[i - 1] * dt + (i === k ? vector : 0)));
  const drawnOff = off(log.x, log.y, log.z, k);
  const bodyOff = off(log.bx, log.by, log.bz, k);
  say('carry position', drawnOff <= SEAM.slack && bodyOff <= SEAM.slack, `as drawn ${num(drawnOff * 1000, 2)} mm off where the step before left it plus the vector, the body ${num(bodyOff * 1000, 2)} mm (limit ${SEAM.slack * 1000} mm)`);

  /* What changed at the carry, against what changes on any step. */
  const up = (i) => {
    const x = log.qx[i];
    const y = log.qy[i];
    const z = log.qz[i];
    const w = log.qw[i];
    return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  };
  const angle = (a, b) => Math.atan2(Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  const turn = (i) => {
    const sign = log.cqx[i] * log.cqx[i - 1] + log.cqy[i] * log.cqy[i - 1] + log.cqz[i] * log.cqz[i - 1] + log.cqw[i] * log.cqw[i - 1] < 0 ? -1 : 1;
    return 4 * Math.asin(Math.min(1, Math.hypot(log.cqx[i] - sign * log.cqx[i - 1], log.cqy[i] - sign * log.cqy[i - 1], log.cqz[i] - sign * log.cqz[i - 1], log.cqw[i] - sign * log.cqw[i - 1]) / 2));
  };
  const series = [
    { name: 'speed', unit: 'm/s', floor: FLOORS.speed, change: (i) => Math.abs(log.speed[i] - log.speed[i - 1]) },
    { name: 'heading', unit: 'rad', floor: FLOORS.angle, change: (i) => Math.abs(wrapAngle(log.heading[i] - log.heading[i - 1])) },
    { name: 'height above ground', unit: 'm', floor: FLOORS.metres, change: (i) => Math.abs(log.above[i] - log.above[i - 1]) },
    { name: 'tilt', unit: 'rad', floor: FLOORS.angle, change: (i) => angle(up(i), up(i - 1)) },
    { name: 'camera from rover', unit: 'm', floor: FLOORS.metres, change: (i) => Math.hypot(log.cx[i] - log.cx[i - 1], log.cy[i] - log.cy[i - 1], log.cz[i] - log.cz[i - 1]) },
    { name: 'camera rotation', unit: 'rad', floor: FLOORS.angle, change: turn },
    { name: 'camera fov', unit: 'deg', floor: FLOORS.fov, change: (i) => Math.abs(log.fov[i] - log.fov[i - 1]) },
  ];
  const from = Math.max(2, k - SEAM.before);
  const next = Math.min(k + 1, n - 1);
  for (const each of series) {
    let most = 0;
    for (let i = from; i < k; i++) most = Math.max(most, each.change(i));
    const worst = Math.max(each.change(k), next > k ? each.change(next) : 0);
    const limit = Math.max(SEAM.factor * most, each.floor);
    say(each.name, worst <= limit, `${num(each.change(k), 5)} ${each.unit} at the carry step, ${num(next > k ? each.change(next) : 0, 5)} on the step after; the largest of the ${k - from} before ${num(most, 5)}; limit ${num(limit, 5)}`);
  }

  /* Nothing told. */
  const loud = events.filter((event) => Math.abs(event.step - k) <= SEAM.quiet);
  say('events', loud.length === 0, loud.length === 0 ? `none of rover:teleport, rover:respawn, zone:enter, ui:notice, cine:fade within ${SEAM.quiet} steps of the carry` : loud.map((event) => `'${event.type}' ${event.step - k} steps from the carry${event.detail ? ` (${event.detail})` : ''}`).join('; '));
  say('shader programs', compiled.length === 0, compiled.length === 0 ? `none linked in ${n - 1} steps` : compiled.map((entry) => `${entry.programs.join(', ')} at step ${entry.step}`).join('; '));
  say('step time', null, hitches.length === 0 ? `no step over ${SEAM.hitch} ms of JavaScript` : `${hitches.length} step(s) over ${SEAM.hitch} ms, the longest ${num(Math.max(...hitches.map((hitch) => hitch.js)), 1)} ms (reported: timings are noisy on a busy machine)`);

  /* The picture. */
  if (typeof picture === 'string') say('picture', false, `not compared: ${picture}`);
  else {
    const meanLimit = Math.max(SEAM.factor * picture.early.mean, SEAM.meanFloor);
    const shareLimit = Math.max(SEAM.factor * picture.early.share, SEAM.shareFloor);
    say('picture', picture.across.mean <= meanLimit && picture.across.share <= shareLimit, `mean difference ${num(picture.across.mean, 3)} levels across the carry, ${num(picture.early.mean, 3)} at most in the steps before (limit ${num(meanLimit, 3)}); pixels changed by more than ${SEAM.strong} levels ${num(picture.across.share * 100, 3)}% across, ${num(picture.early.share * 100, 3)}% earlier (limit ${num(shareLimit * 100, 3)}%); shadows ${info.shadows ? 'on' : 'off'}`);
  }

  /* The rover's shadow under it, on every step that was shot. */
  if (!info.shadows) say('shadow', null, 'not judged: this tier draws no shadows');
  else if (!shadow || shadow.judged === 0) say('shadow', false, `no step could be judged: the patch of road beside the rover was never in the picture clear of the rover itself, of the picture's edges and of the HUD${shadow ? ` (of ${shadow.shots} steps shot, the rover stood between the lens and the patch on ${shadow.unseen})` : ''}`);
  else say('shadow', shadow.dark / shadow.shots >= SHADOW.share, `the road ${SHADOW.off} m from the rover's middle, away from the sun (taken ${shadow.across[0] === shadow.across[1] ? num(shadow.across[0], 1) : `${num(shadow.across[0], 1)} to ${num(shadow.across[1], 1)}`} m along the line across the sun's, where the lens saw it clearest of the rover itself: by ${num(shadow.clear, 2)} m at the least, ${SHADOW.clear} wanted), was darker with the rover casting its shadow than in the same frame drawn again with it casting none (at most ${SHADOW.ratio} as bright) on ${shadow.dark} of the ${shadow.shots} steps shot from ${SEAM.shots} m short of the end to ${SEAM.shots} m past the carry (${shadow.judged} could be judged; the rover hid the patch on ${shadow.unseen}); the brightest it was against it ${num(shadow.worst, 3)}, at step ${shadow.worstStep} (${shadow.worstStep - k} from the carry)`);

  /* Nothing comes or goes. */
  const jump = (list, floor) => {
    if (list[k] === null || list[k - 1] === null) return null;
    let most = 0;
    for (let i = from; i < k; i++) if (list[i] !== null && list[i - 1] !== null) most = Math.max(most, Math.abs(list[i] - list[i - 1]));
    const here = Math.max(Math.abs(list[k] - list[k - 1]), next > k && list[next] !== null ? Math.abs(list[next] - list[k]) : 0);
    return { here, most, ok: here <= Math.max(SEAM.factor * most, floor), before: list[k - 1], after: list[k] };
  };
  const told = [];
  let steady = true;
  let judged = 0;
  for (const [name, list, floor] of [['plants drawn', log.plants, Math.max(2, 0.002 * (log.plants[k - 1] ?? 0))], ['small things hidden by distance', log.hidden, 1], ['scatter batches in the picture', log.solids, 0], ['lit scatter batches in the picture', log.lights, 0]]) {
    const result = jump(list, floor);
    if (!result) {
      told.push(`${name}: not shown by the page`);
      continue;
    }
    judged++;
    if (!result.ok) steady = false;
    told.push(`${name} ${result.before} then ${result.after} (a change of ${result.here}; ${result.most} at most on a step before)`);
  }
  say('nothing comes or goes', judged === 0 ? null : steady, told.join('; '));

  /* The minimap, the stream, the game's own list of failures. */
  if (!info.minimap) say('minimap', null, 'not judged: no minimap is on show at this size');
  else if (!minimap || minimap.across === null || minimap.usual === null) say('minimap', null, 'not judged: the minimap was not caught on both sides of the carry');
  else {
    const limit = Math.max(Math.round(minimap.pixels * SEAM.minimapShare), Math.round(SEAM.factor * minimap.usual));
    const crossing = minimap.crossing ?? null;
    say(
      'minimap',
      minimap.across <= limit && (crossing === null || crossing <= limit),
      `${minimap.across} of ${minimap.pixels} of its pixels differ between the step before the carry and 8 steps after it${crossing === null ? '' : `, and ${crossing} at the most over any 9 steps in which the rover went past the end (where the map takes its place round the ring)`}; ${minimap.usual} at the most over any 9 steps of the ${minimap.windows} other stretches before the carry (limit ${limit})`,
    );
  }
  say('nothing released', log.released[k] === log.released[k - 1] && log.released[next] === log.released[k - 1], `the stream had released ${log.released[k - 1]} cells before the carry step, ${log.released[k]} after it, ${log.released[next]} a step on`);
  say('no failure', log.failures[n - 1] === log.failures[0], `${log.failures[n - 1] - log.failures[0]} recorded by the game through the drive`);

  /* Carried back on reversing. */
  const back = carries.filter((i) => i > run.forwardEnd);
  say('carried back', back.length === 1, back.length === 1 ? `reversing, it was carried back once, at step ${back[0]}, ${num(Math.abs(log.bz[back[0]] - log.bz[back[0] - 1]), 3)} m in that step` : `${back.length} carries while reversing (${run.back ?? 'not run'})`);
}

try {
  /* -------------------------------------------------------------- data (1) */
  if (only.includes('data')) {
    console.log('\ndata (check 1)');
    const { context, page, said } = await open();
    const problems = said.filter((text) => text.includes('[zemanister] world data'));
    add('data', 'world data at boot', problems.length === 0, problems.length === 0 ? 'no "[zemanister] world data" line in the console' : problems.join(' | '));
    await arrive(page);
    const got = await page.evaluate(pageData);
    record.data = got;
    add('data', 'void outside itself', got.land.length === 0, got.land.length === 0 ? `${got.asked} points beyond the walls and beyond the margins: all void` : `ground where there should be none, metres from the centre (x, z): ${got.land.slice(0, 8).map((p) => `(${p.join(', ')})`).join(' ')}${got.land.length > 8 ? ` and ${got.land.length - 8} more` : ''}`);
    add('data', 'the margins are ground', got.bare.length === 0, got.bare.length === 0 ? `ground at 24 points up to 40 m past each end (the margin is ${RING.margin} m)` : `void under a rover in the hold, metres from the centre (x, z): ${got.bare.map((p) => `(${p.join(', ')})`).join(' ')}`);
    if (!got.has) add('data', 'wheel:ground.debug', false, 'there is no system "wheel:ground" with a debug object');
    else {
      add('data', 'debug.outside()', got.outside === true, `${JSON.stringify(got.outside)} (true: every sample of its own beyond a wall or a margin is void)`);
      const clear = got.seamClear;
      const counts = clear && typeof clear === 'object' ? Object.entries(clear).filter(([, value]) => typeof value === 'number') : [];
      add('data', 'debug.seamClear()', clear === true || (counts.length > 0 && counts.every(([, value]) => value === 0)), `${JSON.stringify(clear)} (nothing solid within 12 m of an end, nothing the lens's probe avoids within 40 m, no band's home within 150 m)`);
      add('data', 'debug.periodic()', got.periodic === 0, `${JSON.stringify(got.periodic)} m is the most the ground differs from itself one length on (must be 0)`);
      add('data', "the floor's map", got.paint !== null && !got.paint.error && got.paint.bytes > 0, got.paint ? `${got.paint.width} x ${got.paint.height}, ${got.paint.bytes} bytes; on the road it says ${JSON.stringify(got.paint.onRoad)}, 14 m off it ${JSON.stringify(got.paint.offRoad)}${got.paint.error ? `; ${got.paint.error}` : ''}` : 'the debug shows no `paint`');
      // One collider over the strip and its two margins; the floor that is drawn is one length of the same cells, two triangles each, less the open panels of the glass walk.
      const across = Math.round(RING.width / LAND.cell);
      const cells = Math.round((RING.length + 2 * RING.margin) / LAND.cell) * across;
      const whole = 2 * Math.round(RING.length / LAND.cell) * across;
      const hole = 2 * LAND.panel * LAND.panel;
      const drawn = got.panels === null ? got.triangles <= whole && got.triangles > whole - 13 * hole : got.triangles === whole - hole * got.panels;
      add(
        'data',
        'the ground',
        got.cells === cells && got.colliders === 1 && drawn,
        `${got.cells} cells under the wheels (${cells}: the strip and its two margins), ${got.triangles} triangles drawn (${got.panels === null ? `${whole} less ${hole} for each open panel of the glass walk, which "wheel:hull" does not count` : `${whole - hole * got.panels}: one length, ${whole}, less ${hole} for each of the glass walk's ${got.panels} open panels`}), ${got.colliders} collider (1)`,
      );
    }
    await context.close();
  }

  /* ------------------------------------------------------------ arrive (2) */
  if (only.includes('arrive')) {
    console.log('\narrive (check 2)');
    const { context, page, worlds } = await open();
    const got = await arrive(page);
    record.arrive = got;
    const r = got.ring;
    add('arrive', 'on the Wheel', got.world === RING.world, `state().world "${got.world}", zone "${got.zone}"`);
    add('arrive', 'the roll is on', r.active === true && r.world === RING.world, `active ${r.active}, world "${r.world}"`);
    add('arrive', 'its radius', Math.abs(r.radius - RING.radius) <= 0.01, `${num(r.radius, 3)} m (${num(RING.radius, 3)} ± 0.01); length ${r.length}`);
    add('arrive', "the centre's source", r.source === 'rover', `"${r.source}" at the spawn, ${num(got.spawn[1] - got.pad[1], 1)} m south of the pad: the centre ${num(r.centre - got.rover[2], 2)} m from the rover along the ring, the level column ${num(r.flat, 2)} m`);
    add('arrive', 'the uniform', Math.abs(r.uniform[0] - r.centre) < 0.01 && Math.abs(r.uniform[1] - RING.radius) < 0.01 && r.uniform[2] === 0 && Math.abs(r.uniform[3] - r.flat) < 0.001, `slot 5 holds (${r.uniform.map((v) => num(v, 3)).join(', ')}): the centre z, the radius, the floor's y, the column`);
    add('arrive', 'the unroll', r.unrolled === true && Math.abs(r.shadow[0] - r.centre) < 0.01 && Math.abs(r.shadow[1] + RING.radius) < 0.01, `unrolled ${r.unrolled}; the shadow pass's slot 5 holds (${r.shadow.map((v) => num(v, 3)).join(', ')}): the centre z and MINUS the radius`);
    add('arrive', "the view's tests", r.view === 'mapped' && r.standing === true && r.shadows >= 1, `view "${r.view}", standing in three's place ${r.standing}, ${r.shadows} frusta tested unrolled`);
    add('arrive', 'no failure', got.failures.length === 0, got.failures.length === 0 ? 'the game recorded none' : got.failures.join(', '));
    const stamp = got.notices.find((text) => /^Passport stamp/.test(text));
    const total = stamp ? Number((/ of (\d+)/.exec(stamp) ?? [])[1]) : NaN;
    add('arrive', "the stamp's line", Boolean(stamp) && total === worlds, stamp ? `"${stamp}": it counts ${total} worlds, and the page has ${worlds}` : `no "Passport stamp" notice was heard on arrival (heard: ${got.notices.join(' | ') || 'nothing'})`);
    await context.close();
  }

  /* -------------------------------------------------------------- look (3) */
  if (only.includes('look')) {
    console.log('\nlook (check 3)');
    const { context, page } = await open();
    await arrive(page);
    const at = await page.evaluate(pageRingPoints);
    record.look = { at };
    const R = RING.radius;
    add('look', 'a quarter round', Math.abs(at.quarter.y - R) <= LOOK.near && Math.abs(at.quarter.z - (at.centre - R)) <= LOOK.near, `the floor a quarter of a length north of the roll's centre is drawn ${num(at.quarter.y, 3)} m up and ${num(at.centre - at.quarter.z, 3)} m north of it (the radius is ${num(R, 3)}; ± ${LOOK.near})`);
    add('look', 'half round', Math.abs(at.half.y - 2 * R) <= LOOK.near && Math.abs(at.half.z - at.centre) <= LOOK.near, `the floor half a length on is drawn ${num(at.half.y, 3)} m up (twice the radius is ${num(2 * R, 3)}) and ${num(Math.abs(at.half.z - at.centre), 3)} m off overhead`);
    add('look', 'once round', Math.abs(at.whole.y) <= LOOK.exact && Math.abs(at.whole.z - at.centre) <= LOOK.exact, `the floor one length on is drawn ${num(Math.abs(at.whole.y) * 1000, 3)} mm up and ${num(Math.abs(at.whole.z - at.centre) * 1000, 3)} mm from the centre's own place (limit 1 mm); the centre is ${num(at.rover - at.centre, 2)} m from the rover, the column ${num(at.flat, 2)} m`);

    const rest = at.elevation;
    const canvas = at.canvas;
    /** One gesture, both ways: `go(sign)` makes it, `stop()` lets go. What rose, and what came into the picture. */
    const gesture = async (name, go, stop, prefer) => {
      let got = null;
      for (const sign of prefer) {
        await page.evaluate(pageArrive, { ms: timeout });
        const before = await page.evaluate(pageSeen);
        const seen = await go(sign);
        const after = seen[seen.length - 1];
        await stop();
        got = { sign, before, after, seen };
        if (after.elevation - before.elevation >= LOOK.raised) break;
      }
      const rose = got.after.elevation - got.before.elevation;
      const wallAt = got.seen.findIndex((each) => each.wall);
      const pondAt = got.seen.findIndex((each) => each.pond);
      add('look', `${name}: the look rises`, rose >= LOOK.raised, `${num(rose, 1)} degrees above where it rested (${num(got.before.elevation, 1)}), ${got.sign > 0 ? 'downward' : 'upward'}; the rig says the look is raised ${num(got.after.raise, 1)} degrees`);
      add('look', `${name}: wall, then pond`, wallAt >= 0 && pondAt >= 0 && wallAt <= pondAt, `the wall of land a quarter round came into the picture at step ${wallAt + 1} of ${got.seen.length}, the pond overhead at step ${pondAt + 1}${got.after.drawn ? `; the pond is drawn: ${got.after.drawn.pond}` : ''}`);
      return got;
    };
    /**
     * Which way raised the look, in words, and whether it is the way the first-visit notice
     * names: UP (a drag up, the stick up, I). The rig reads all three "as a drag: down looks
     * down", so the other way lifts the lens and looks down on the rover.
     */
    const lifted = (got) => got.after.elevation - got.before.elevation >= LOOK.raised;
    const asTold = (got) => lifted(got) && got.sign < 0;
    const which = (got, down, up) => (lifted(got) ? `the look is raised by ${got.sign > 0 ? down : up}` : 'the look was raised neither way');

    /* A 300 px drag. */
    const dragged = await gesture(
      'drag',
      async (sign) => {
        const seen = [];
        const from = { x: canvas.x, y: canvas.y - (sign * LOOK.drag) / 2 };
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= 10; i++) {
          await page.mouse.move(from.x, from.y + (sign * LOOK.drag * i) / 10, { steps: 3 });
          await page.waitForTimeout(250);
          seen.push(await page.evaluate(pageSeen));
        }
        // A picture while the look is up: land where the pond is, space 30 degrees east of straight up.
        const last = seen[seen.length - 1];
        const png = await page.screenshot({ type: 'png' });
        record.look.up = { png: save('look-up.png', png), over: last.over, sky: last.sky };
        seen.shot = png;
        return seen;
      },
      async () => {
        await page.mouse.up();
      },
      [1, -1],
    );
    record.look.drag = { sign: dragged.sign, after: dragged.after };
    add('look', 'drag: which way', asTold(dragged), `${which(dragged, 'dragging DOWN', 'dragging UP')} (the first-visit notice: "Drag the view up, or hold I, to look up." / "Drag up to look up.")`);
    if (dragged.seen.shot) {
      const blank = await context.newPage();
      const points = [dragged.after.over, dragged.after.sky];
      const luma = await blank.evaluate(lumaAt, { png: dragged.seen.shot.toString('base64'), points, clipWidth: viewWidth });
      await blank.close();
      add('look', 'overhead is land', dragged.after.over.inside && luma[0] !== null ? luma[0] > 12 : null, dragged.after.over.inside && luma[0] !== null ? `the picture is ${num(luma[0], 1)} of 255 bright where the pond hangs (space is black)` : 'not judged: the pond\'s middle was not in the picture');
      add('look', 'east of overhead is space', dragged.after.sky.inside && luma[1] !== null ? luma[1] < 40 : null, dragged.after.sky.inside && luma[1] !== null ? `${num(luma[1], 1)} of 255 bright 30 degrees east of straight up` : 'not judged: that point of the sky was not in the picture');
    }
    add('look', 'the pond is drawn', dragged.after.drawn ? dragged.after.drawn.pond === true : null, dragged.after.drawn ? `wheel:land.debug.drawn.pond ${dragged.after.drawn.pond} while the look is up` : 'not judged: "wheel:land" shows no `drawn`');

    /* Back after driving on. */
    await page.evaluate(pageArrive, { ms: timeout });
    const fromRest = await page.evaluate(pageSeen);
    await drag(page, { x: canvas.x, y: canvas.y - (dragged.sign * LOOK.drag) / 2 }, 0, dragged.sign * LOOK.drag, 10);
    const raised = await page.evaluate(pageSeen);
    await page.evaluate(async () => {
      const kit = window.__ring;
      kit.follow(-1);
      await kit.sleep(6000);
      kit.unfollow();
      kit.drive({ brake: true });
      await kit.sleep(2500);
      kit.drive();
    });
    const back = await page.evaluate(pageSeen);
    // Where the view rests THERE: at the spawn, facing the ship, the port view has the rest look up at it (src/world/flight/portview.ts); where the drive ends, north of the ship and facing away, the rest is the world's own.
    const there = await within(page.evaluate(pageRestHere), 60000, 'the view at rest where the drive ended');
    record.look.back = { fromRest: fromRest.elevation, raised: raised.elevation, back: back.elevation, raise: back.raise, there };
    add(
      'look',
      'back after driving on',
      raised.elevation - fromRest.elevation >= LOOK.raised && Math.abs(back.elevation - there.elevation) <= LOOK.back && (back.raise === null || back.raise < 1),
      `raised to ${num(raised.elevation, 1)} degrees (from ${num(fromRest.elevation, 1)} at rest at the spawn, the port view looking up at the ship), then 6 s of driving and a stop ${num(there.fromPad, 0)} m from the pad: the view looks ${num(back.elevation, 1)} degrees up against ${num(there.elevation, 1)} at rest there (within ${LOOK.back}; the port view on there: ${there.port}); the rig's raise ${num(back.raise, 2)}`,
    );

    /* The pad's right stick. */
    const held = (set) => async (sign) => {
      const seen = [];
      await set(sign);
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(LOOK.hold / 10);
        seen.push(await page.evaluate(pageSeen));
      }
      return seen;
    };
    const stick = await gesture('stick', held((sign) => page.evaluate((y) => window.__ring.stick(y), sign)), () => page.evaluate(() => window.__ring.stick(0)), [1, -1]);
    add('look', 'stick: which way', asTold(stick), `${which(stick, 'the right stick DOWN', 'the right stick UP')} (the notice: "Right stick up to look up.")`);

    /* A look key. */
    let key = 'KeyK';
    const keys = await gesture(
      'keys',
      held(async (sign) => {
        key = sign > 0 ? 'KeyK' : 'KeyI';
        await page.keyboard.down(key);
      }),
      () => page.keyboard.up(key),
      [1, -1],
    );
    add('look', 'keys: which key', asTold(keys), `${which(keys, 'holding K', 'holding I')} (the notice: "Drag the view up, or hold I, to look up."; K looks down, as the stick down does)`);

    /* Photo mode reaches the pond. */
    await page.evaluate(pageArrive, { ms: timeout });
    const opened = await page.evaluate(() => window.__zemanister.photo.open());
    await page.waitForTimeout(800);
    let photo = null;
    if (opened) {
      for (const sign of [dragged.sign, -dragged.sign]) {
        await drag(page, { x: canvas.x, y: canvas.y - sign * 200 }, 0, sign * 400, 16);
        await page.waitForTimeout(800);
        photo = await page.evaluate(pageSeen);
        if (photo.pond) break;
      }
      await page.evaluate(() => window.__zemanister.photo.close());
    }
    add('look', 'photo mode reaches the pond', opened ? photo.pond === true : false, opened ? `in photo mode (${photo.photo}) a 400 px drag: the pond overhead in the picture ${photo.pond}, the view ${num(photo.elevation, 1)} degrees up` : 'photo mode did not open');
    await context.close();
  }

  /* ------------------------------------------------------------ vanish (4) */
  if (only.includes('vanish')) {
    console.log('\nvanish (check 4)');
    const { context, page } = await open();
    await arrive(page);
    const got = await within(page.evaluate(pageSweep), 60000, 'the sweep of the view');
    record.vanish = got;
    const steps = got.steps;
    if (!got.has.land || !steps[0].drawn) add('vanish', 'groves and gates stay', false, 'there is no "wheel:land" debug with `drawn`');
    else {
      const gone = steps.filter((step) => !step.drawn.groves || !step.drawn.gates);
      add('vanish', 'groves and gates stay', gone.length === 0, gone.length === 0 ? `drawn at all ${steps.length} steps from level to straight up` : `not drawn at ${gone.map((step) => `${step.degrees} degrees (groves ${step.drawn.groves}, gates ${step.drawn.gates})`).join(', ')}`);
    }
    const counted = steps.filter((step) => step.plants !== null);
    if (counted.length < steps.length) add('vanish', 'the plants stay', null, 'not judged: "wheel:plants" shows no stats()');
    else {
      const at30 = steps.find((step) => step.degrees >= 30).plants;
      const least = Math.min(...steps.filter((step) => step.degrees >= 30).map((step) => step.plants));
      add('vanish', 'the plants stay', least >= at30 * 0.98, `${at30} plants in the meshes with the view 30 degrees up, never under ${least} from there to straight up (${steps.map((step) => step.plants).join(', ')})`);
    }
    add('vanish', 'draw calls', Math.max(...steps.map((step) => step.calls)) <= BUDGET[tier], `from level to straight up: ${steps.map((step) => step.calls).join(', ')} (the budget of a view from the ground: ${BUDGET[tier]} on ${tier}, scripts/perf.mjs)`);
    await context.close();
  }

  /* -------------------------------------------------------------- seam (5) */
  if (only.includes('seam')) {
    record.seam = {};
    const runs = [
      { quality: tier, way: -1, label: 'north' },
      { quality: tier, way: 1, label: 'south' },
    ];
    if (tier !== 'low') runs.push({ quality: 'low', way: -1, label: 'north, no shadows' });
    for (const plan of runs) {
      console.log(`\nseam (check 5): ${plan.label}, ${plan.quality}`);
      const { context, page } = await open({ nofx: '1' }, plan.quality);
      await arrive(page);
      const blank = await context.newPage();
      await page.bringToFront();
      const label = plan.label;

      /* The east wall's pattern across the Meridian, in three stills (northbound, with shadows). */
      if (plan.way === -1 && plan.quality !== 'low') {
        for (const along of [10, -1.5, RING.length - 10]) {
          const view = await within(page.evaluate(pageWindows, { along }), 60000, 'the view of the east wall\'s pattern');
          const png = await page.screenshot({ type: 'png', clip: view.clip });
          await page.evaluate(pageRelease);
          const where = along > 100 ? '10 m past the Meridian, on the other end' : along < 0 ? `${-along} m past the end, in the hold` : `${along} m short of the end`;
          const inside = view.points.filter((point) => point.inside).length;
          const luma = await blank.evaluate(lumaAt, { png: png.toString('base64'), points: view.points.map((point) => ({ x: point.x - view.clip.x, y: point.y - view.clip.y })), clipWidth: view.clip.width });
          const n = luma.length;
          const half = (n - 1) / 2;
          const spread = (values) => (values.length ? Math.max(...values) - Math.min(...values) : 0);
          const near = luma.slice(0, half).filter((v) => v !== null);
          const far = luma.slice(half + 1).filter((v) => v !== null);
          // One bay on: the same brightness, on both sides of the Meridian and across it.
          const pairs = [];
          for (let i = 0; i + WINDOWS.lag < n; i++) if (luma[i] !== null && luma[i + WINDOWS.lag] !== null) pairs.push([luma[i], luma[i + WINDOWS.lag]]);
          const mean = (values) => values.reduce((a, b) => a + b, 0) / (values.length || 1);
          const ma = mean(pairs.map((p) => p[0]));
          const mb = mean(pairs.map((p) => p[1]));
          const cov = mean(pairs.map((p) => (p[0] - ma) * (p[1] - mb)));
          const match = cov / (Math.sqrt(mean(pairs.map((p) => (p[0] - ma) ** 2)) * mean(pairs.map((p) => (p[1] - mb) ** 2))) || 1);
          const has = Math.max(spread(near), spread(far)) >= WINDOWS.contrast;
          const text = `rover ${where}: the floor ${WINDOWS.inside} m inside the east wall varies by ${num(spread(near), 1)} levels on this side of the Meridian and ${num(spread(far), 1)} on the far side; one bay on it is the same to ${num(match, 2)} (1: exactly) over ${pairs.length} pairs; ${inside} of ${n} samples in the picture${view.carried ? '; THE ROVER WAS CARRIED while parked' : ''}`;
          if (inside < n * 0.8) add('seam', `${label}: the wall's pattern`, null, `not judged: ${text}`);
          else if (!has) add('seam', `${label}: the wall's pattern`, null, `not judged (no pattern of light and shadow was found there: for the eye): ${text}`);
          else add('seam', `${label}: the wall's pattern`, spread(near) >= WINDOWS.contrast && spread(far) >= WINDOWS.contrast && match >= WINDOWS.match, text);
          if (out) save(`seam-windows-${along > 100 ? 'after' : along < 0 ? 'hold' : 'before'}.png`, png);
        }
      }

      /* The carry, one fixed step at a time. */
      const info = await within(page.evaluate(pageSeamPrepare, { way: plan.way, short: SEAM.short, shots: SEAM.shots, hitchMs: SEAM.hitch, minisKept: SEAM.minis }), timeout + 120000, `${label}: getting ready`);
      if (info.skipped) {
        add('seam', `${label}: driven`, false, `not driven: ${info.skipped}`);
        await context.close();
        continue;
      }
      let got = null;
      const shots = [];
      let forwardEnd = 0;
      let back = null;
      try {
        let status = await within(page.evaluate(() => window.__ringSeam.run('near')), 240000, `${label}: the drive to the end`);
        if (status.stop === 'near') {
          for (let taken = 0; taken < 600; taken++) {
            const shot = { step: status.step, png: await page.screenshot({ type: 'png', clip: info.clip }), at: null, bare: null, across: null, clear: null };
            // The patch of road the rover's shadow should lie on, shot again with the rover casting none: what its shadow is judged against. Only where the lens sees that patch clear of the rover itself, and it is in the picture, clear of its edges and of the HUD.
            const patch = status.patch;
            if (patch) {
              shot.across = patch.across;
              shot.clear = patch.clear;
            }
            if (info.shadows && patch && patch.inside && patch.clear >= SHADOW.clear) {
              const x = Math.round(patch.dark.x);
              const y = Math.round(patch.dark.y);
              const side = SHADOW.patch;
              const framed = x - side >= info.clip.x && y - side >= info.clip.y && x + side < info.clip.x + info.clip.width && y + side < info.clip.y + info.clip.height;
              const covered = info.masks.some((mask) => x + side >= info.clip.x + mask.x && x - side <= info.clip.x + mask.x + mask.width && y + side >= info.clip.y + mask.y && y - side <= info.clip.y + mask.y + mask.height);
              if (framed && !covered) {
                await within(page.evaluate(() => window.__ringSeam.bare()), 30000, `${label}: a frame without the rover's shadow`);
                shot.at = { x, y };
                shot.bare = await page.screenshot({ type: 'png', clip: { x: x - side, y: y - side, width: 2 * side + 1, height: 2 * side + 1 } });
              }
            }
            shots.push(shot);
            if (status.movedAt >= 0 || (status.carriedAt >= 0 && status.past >= SEAM.shots) || status.toEnd < -(RING.hold + RING.slack + 6)) break;
            status = await within(page.evaluate(() => window.__ringSeam.run('one')), 30000, `${label}: a step`);
          }
        }
        forwardEnd = status.step;
        console.log(`[ring] ${label}: ${status.step} steps driven${status.carriedAt >= 0 ? `, carried at step ${status.carriedAt}` : ', NOT carried'}; ${shots.length} shots`);
        if (status.carriedAt >= 0) {
          const reversed = await within(page.evaluate(() => window.__ringSeam.run('reverse')), 240000, `${label}: reversing`);
          back = reversed.stop;
        }
      } finally {
        got = await page.evaluate(() => (window.__ringSeam ? window.__ringSeam.finish() : null)).catch(() => null);
      }
      if (!got) throw new Error(`${label}: the record of the drive was lost`);
      const run = { info, ...got, forwardEnd, back };
      const k = got.carriedAt;
      let picture = 'there was no carry';
      let shadow = null;
      if (k >= 0) {
        const at = (step) => shots.find((shot) => shot.step === step) ?? null;
        const compare = (a, b) => blank.evaluate(compareShots, { a: a.png.toString('base64'), b: b.png.toString('base64'), masks: info.masks, clipWidth: info.clip.width, strongAt: SEAM.strong });
        if (!at(k) || !at(k - 1) || !at(k - 9)) picture = `the shots caught were of steps ${shots.length ? `${shots[0].step} to ${shots[shots.length - 1].step}` : '(none)'}, and the carry came at step ${k}`;
        else {
          let early = null;
          for (let i = k - 9; i < k - 1 && !(early && early.error); i++) {
            const pair = await compare(at(i), at(i + 1));
            if (pair.error) early = pair;
            else if (!early) early = pair;
            else early = { mean: Math.max(early.mean, pair.mean), share: Math.max(early.share, pair.share) };
          }
          const across = await compare(at(k - 1), at(k));
          picture = early.error || across.error ? (early.error ?? across.error) : { early, across };
          if (out && typeof picture !== 'string' && (across.mean > Math.max(SEAM.factor * early.mean, SEAM.meanFloor) || across.share > Math.max(SEAM.factor * early.share, SEAM.shareFloor))) {
            save(`seam-${label.replace(/[^a-z]+/g, '-')}-before.png`, at(k - 1).png);
            save(`seam-${label.replace(/[^a-z]+/g, '-')}-after.png`, at(k).png);
          }
        }
        if (info.shadows) {
          // `shots`: the steps shot, which the share is of. `unseen`: those in which the rover itself stood between the lens and every point the patch may be taken at. `across`: the least and the most the patch was taken aside, metres; `clear`: the least the lens saw it clear of the rover by, metres.
          shadow = { shots: shots.length, judged: 0, dark: 0, unseen: 0, worst: 0, worstStep: -1, across: null, clear: null };
          for (const shot of shots) {
            if (shot.clear !== null && shot.clear < SHADOW.clear) shadow.unseen++;
            if (!shot.bare) continue;
            // The same patch of the same frame, with the rover's shadow and without it.
            const [dark] = await blank.evaluate(lumaAt, { png: shot.png.toString('base64'), points: [{ x: shot.at.x - info.clip.x, y: shot.at.y - info.clip.y }], clipWidth: info.clip.width });
            const [lit] = await blank.evaluate(lumaAt, { png: shot.bare.toString('base64'), points: [{ x: SHADOW.patch, y: SHADOW.patch }], clipWidth: 2 * SHADOW.patch + 1 });
            if (dark === null || lit === null || lit < 1) continue;
            shadow.judged++;
            shadow.across = shadow.across === null ? [shot.across, shot.across] : [Math.min(shadow.across[0], shot.across), Math.max(shadow.across[1], shot.across)];
            shadow.clear = shadow.clear === null ? shot.clear : Math.min(shadow.clear, shot.clear);
            const ratio = dark / lit;
            if (ratio <= SHADOW.ratio) shadow.dark++;
            if (ratio > shadow.worst) {
              shadow.worst = ratio;
              shadow.worstStep = shot.step;
            }
          }
        }
      }
      record.seam[label] = { info, stop: got.stop, carriedAt: k, steps: got.log.x.length, picture, shadow, minimap: got.minimap, shifts: got.shifts, events: got.events };
      judgeSeam('seam', label, run, picture, shadow);

      /* Zoomed right out and pitched low through a carry: the lens. */
      const canvas = { x: info.clip.x + info.clip.width / 2, y: info.clip.y + info.clip.height / 2 };
      await within(page.evaluate(pageLensDrive, { way: plan.way, short: 70, seconds: 2 }), 60000, `${label}: the drive for the lens`);
      const near = await page
        .waitForFunction(() => window.__ringLens && window.__ringLens.toEnd() <= 16, null, { timeout: 30000 })
        .then(() => true)
        .catch(() => false);
      if (near) await wideAndLow(page, canvas);
      await page
        .waitForFunction(() => window.__ringLens && (window.__ringLens.seen.done || window.__ringLens.seen.recalls > 0), null, { timeout: 20000 })
        .catch(() => null);
      const lens = await page.evaluate(() => (window.__ringLens ? window.__ringLens.stop() : null));
      record.seam[label].lens = lens;
      if (!lens || lens.wraps !== 1 || lens.frames === 0) add('seam', `${label}: the lens through a carry`, false, `the drive was not carried once with the view pulled out and low (${lens ? `${lens.wraps} carries, ${lens.frames} frames watched, ${lens.recalls} recalls` : 'no record'})`);
      else {
        add('seam', `${label}: the lens through a carry`, lens.under === 0 && lens.wall === 0 && lens.blocked === 0, `for 2 s from the carry (${lens.frames} frames), zoom ${num(lens.zoom, 2)} and as low as ${num(lens.pitch, 1)} degrees over the rover: under the drawn land on ${lens.under} frames (never nearer it than ${num(lens.lowest + RING.lens, 2)} m, ${RING.lens} wanted), through a wall on ${lens.wall} (at most ${num(lens.widest, 1)} m from the middle line, the walls at ${RING.width / 2}), the floor between it and the rover on ${lens.blocked}; the ring's guard has moved the lens on ${lens.guarded} frames`);
      }
      await blank.close();
      await context.close();
    }
  }

  /* ------------------------------------------------------------ circle (6) */
  if (only.includes('circle')) {
    console.log('\ncircle (check 6)');
    const { context, page, worlds } = await open();
    const here = await arrive(page);
    const got = await within(page.evaluate(pageCircle, { ms: 150000 }), 200000, 'the drive once round');
    record.circle = got;
    add('circle', 'once round', got.round === true && got.wraps === 1 && got.recalls === 0, `carried ${got.wraps} time(s), ${got.recalls} recall(s), back at the z it began at after ${num(got.seconds, 1)} s (${got.round ? 'reached' : 'NOT reached'})`);
    add('circle', 'the odometer', Math.abs(got.metres - 790) <= 30, `${num(got.metres, 1)} m driven (790 ± 30: 756 of ring, and the road's two meanders)`);
    add('circle', 'where it began', got.offLine <= 2 && got.overshoot >= 0 && got.overshoot <= 12, `${num(got.offLine, 2)} m off the road's middle abeam of where it began (within 2), ${num(got.overshoot, 2)} m past it when the wheels were let go`);
    add('circle', 'place and passport', got.world[0] === got.world[1] && got.zone[0] === got.zone[1] && JSON.stringify(got.stamps[0]) === JSON.stringify(got.stamps[1]), `world "${got.world[0]}" then "${got.world[1]}", place ${JSON.stringify(got.zone[0])} then ${JSON.stringify(got.zone[1])}, stamps ${JSON.stringify(got.stamps[0])} then ${JSON.stringify(got.stamps[1])}`);
    const stamp = here.notices.find((text) => /^Passport stamp/.test(text));
    const total = stamp ? Number((/ of (\d+)/.exec(stamp) ?? [])[1]) : NaN;
    add('circle', "the stamp's line", Boolean(stamp) && total === worlds, stamp ? `"${stamp}" counts ${total}; the page has ${worlds} worlds` : 'no "Passport stamp" notice was heard on arrival');
    add('circle', 'no failure', got.failures.length === 0, got.failures.length === 0 ? 'the game recorded none' : got.failures.join(', '));
    await context.close();
  }

  /* -------------------------------------------------------------- spin (7) */
  if (only.includes('spin')) {
    console.log('\nspin (check 7)');
    const { context, page } = await open();
    await arrive(page);
    const got = {};
    record.spin = got;
    got.rest = await page.evaluate(pageCruise, { way: 0 });
    if (got.rest.error) add('spin', 'wheel:spin.debug', false, got.rest.error);
    else {
      let recalls = 0;
      let push = 0;
      const tally = (result) => {
        if (!result) return result;
        recalls += result.recalls ?? 0;
        push = Math.max(push, result.push ?? 0);
        return result;
      };
      add('spin', 'the weight at rest', between(got.rest.factor, SPIN.rest), `factor ${num(got.rest.factor, 3)} (1.00 ± 0.02), ${num(got.rest.weight, 2)} m/s²; the spin ${got.rest.omega} rad/s, ${num(got.rest.g0, 2)} m/s² at the floor, the rim at ${num(got.rest.rim, 2)} m/s`);
      add('spin', 'whose pushes', Array.isArray(got.rest.worlds) && got.rest.worlds.length === 2 && got.rest.worlds.every((world) => world === RING.world), `worlds ${JSON.stringify(got.rest.worlds)} (the spin's and the air's both name the Wheel; the band is the flight's own funnel)`);

      /* A hop on the spot. */
      got.hopRest = tally(await within(page.evaluate(pageHop, { ms: 8000 }), 30000, 'a hop at rest'));
      add('spin', 'a hop at rest', got.hopRest.down && Math.abs(got.hopRest.seconds - 1.5) <= 0.2 && between(got.hopRest.north, [0.4, 1.0]), `in the air ${num(got.hopRest.seconds, 2)} s (1.5 ± 0.2), ${num(got.hopRest.apex, 2)} m high, down ${num(got.hopRest.north, 2)} m NORTH of where it left (0.4 … 1.0: the floor turned under it)`);

      /* With the spin. */
      got.north = tally(await within(page.evaluate(pageCruise, { way: -1, from: 300, seconds: 2 }), 60000, 'northbound at pace'));
      add(
        'spin',
        'northbound at 14 m/s',
        got.north.fast && between(got.north.factor, SPIN.north) && Math.abs(got.north.factor - weightAt(got.north.speed)) <= SPIN.law,
        `factor ${num(got.north.factor, 3)} at ${num(got.north.speed, 2)} m/s, the pace it holds with its engine labouring (2.50 ± 0.15 at its 14 m/s; the spin's law at that pace: ${num(weightAt(got.north.speed), 3)} ± ${SPIN.law}), "${got.north.heading}"; the grip's scale ${num(got.north.grip, 2)}`,
      );
      add('spin', 'the engine labours', between(got.north.laden, SPIN.laden), `the engine's share ${num(got.north.laden, 3)} at a steady ${num(got.north.speed, 2)} m/s northward (0.40 ± 0.03)`);
      add('spin', 'rest to 10 m/s, north', null, `reported: ${num(got.north.toTen, 2)} s (reckoned 2.7)`);
      add('spin', 'the grip northbound', Math.abs(got.north.grip - 1) < 0.005, `the scale reads ${num(got.north.grip, 3)} (1: nothing is floored where the tyres hold by themselves)`);
      got.hopNorth = tally(await within(page.evaluate(pageHop, { ms: 8000 }), 30000, 'a hop northbound'));
      add('spin', 'a hop northbound', got.hopNorth.down && got.hopNorth.seconds < 0.9, `in the air ${num(got.hopNorth.seconds, 2)} s from ${num(got.hopNorth.from.speed, 1)} m/s (under 0.9), ${num(got.hopNorth.apex, 2)} m high`);

      /* Against it. */
      got.south = tally(await within(page.evaluate(pageCruise, { way: 1, from: -330, seconds: 2 }), 60000, 'southbound at pace'));
      add(
        'spin',
        'southbound at 14 m/s',
        got.south.fast && between(got.south.factor, SPIN.south) && Math.abs(got.south.factor - weightAt(-got.south.speed)) <= SPIN.law,
        `factor ${num(got.south.factor, 3)} at ${num(got.south.speed, 2)} m/s, the pace it holds (0.175 ± 0.05 at its 14 m/s; the spin's law at that pace: ${num(weightAt(-got.south.speed), 3)} ± ${SPIN.law}), "${got.south.heading}"`,
      );
      add('spin', 'the engine southbound', Math.abs(got.south.laden - 1) <= 0.03, `the engine's share ${num(got.south.laden, 3)} (1)`);
      add('spin', 'rest to 10 m/s, south', null, `reported: ${num(got.south.toTen, 2)} s (reckoned 1.9 to 2.3)`);
      /* The floats: along the Rise's run-out, from just past its lip. */
      const lane = { x: LAND.rise.x, z: LAND.rise.lip + 8, way: 1 };
      got.runUp = await within(page.evaluate(pageRunUp, lane), 60000, 'the run-up');
      got.float = tally(await within(page.evaluate(pageHop, { ms: 15000 }), 40000, 'a hop southbound'));
      add('spin', 'a float southbound', got.runUp.fast && got.float.down && got.float.seconds > 4 && got.float.metres > 40, `in the air ${num(got.float.seconds, 2)} s and ${num(got.float.metres, 1)} m from ${num(got.float.from.speed, 1)} m/s (over 4 s and 40 m), ${num(got.float.apex, 2)} m high, and down within 15 s: ${got.float.down}`);

      /* Without the air's drag the spin still ends a float. */
      await within(page.evaluate(pageRunUp, lane), 60000, 'the run-up');
      got.still = tally(await within(page.evaluate(pageHop, { ms: 40000, air: false }), 70000, 'a float with the air off'));
      add('spin', 'a float with the air off', got.still.down === true, `down again after ${num(got.still.seconds, 2)} s and ${num(got.still.metres, 1)} m (within 40 s: the weight comes back as the speed changes)`);

      /* The bend held. */
      got.bendSouth = await within(page.evaluate(pageBend, { way: 1 }), 90000, 'the bend southbound');
      add('spin', 'the bend held southbound', got.bendSouth.through && got.bendSouth.worst <= SPIN.bend, `from 130 to 60 m north of the centre at ${num(got.bendSouth.entered, 1)} m/s: never more than ${num(got.bendSouth.worst, 2)} m off the road's middle (3), no slower than ${num(got.bendSouth.slowest, 1)} m/s`);
      add('spin', 'the grip at the bend', between(got.bendSouth.grip, SPIN.grip), `the scale reads ${num(got.bendSouth.grip, 2)} there southbound (1.4 to 1.7)`);

      /* One boost, and the three floats the medals are set from. */
      await within(page.evaluate(pageRunUp, lane), 60000, 'the run-up');
      got.boost = await within(page.evaluate(pageBoost, { x: lane.x }), 60000, 'a boost southbound');
      // The hop is made as a boost comes to the speed that one was seen to reach: a rover that light leaves the floor by itself soon after, floats low and slows, and a hop made when the boost is spent is no hop at that speed (as first driven: 12.9 m/s and 3 m).
      await within(page.evaluate(pageRunUp, { ...lane, charged: true }), 60000, 'the run-up');
      got.boostHop = tally(await within(page.evaluate(pageBoostHop, { x: lane.x, top: got.boost.top, ms: 30000 }), 60000, 'a hop at the boost\'s speed'));
      // The Rise, the boost begun at each of a few distances before its foot: the longest float is what a visitor who has found the timing gets.
      got.rises = [];
      for (const lead of SPIN.leads) got.rises.push(tally(await within(page.evaluate(pageRise, { ms: 30000, lead }), 120000, 'the Rise')));
      got.rise = got.rises.reduce((best, each) => (floated(each) > floated(best) ? each : best));
      add('spin', 'one boost southbound', null, `REPORTED: from 14 m/s it reaches ${num(got.boost.top, 2)} m/s in ${num(got.boost.seconds, 1)} s (reckoned 17 to 21)${got.boost.lifted === null ? '' : `; it left the floor by itself at ${num(got.boost.lifted, 1)} m/s and was at ${num(got.boost.speed, 1)} m/s when the boost was spent`}`);
      add(
        'spin',
        'the three floats',
        null,
        `REPORTED, for wheel.float's medals, each as the game itself measures a float (wheel:spin.debug.last): a hop at 14 m/s (${num(got.float.from.speed, 1)}) ${num(floated(got.float), 1)} m; a hop as a boost comes to its speed (${num(got.boostHop.from.speed, 1)} m/s; ${got.boostHop.hopped ? 'hopped' : 'it had left the floor by itself: no hop'}) ${num(floated(got.boostHop), 1)} m${got.boostHop.downAt > 0 ? `, down ${num(got.boostHop.downAt, 0)} m past the end of the Rise's run-out, which is all that is kept clear for it` : ''}; the Rise with the boost begun ${got.rise.lead} m before its foot (${num(got.rise.speed, 1)} m/s at its lip) ${num(floated(got.rise), 1)} m (every try: ${got.rises.map((each) => `${each.lead} m before, ${num(each.speed, 1)} m/s at the lip, ${num(floated(each), 1)} m`).join('; ')}). Gold 0.92 of the Rise's (${num(0.92 * floated(got.rise), 0)}), silver 0.7 of it (${num(0.7 * floated(got.rise), 0)}), bronze 0.8 of the plain hop's (${num(0.8 * floated(got.float), 0)})`,
      );
      const apex = Math.max(got.float.apex, got.boostHop.apex, ...got.rises.map((each) => each.apex));
      add('spin', 'the highest apex', null, `REPORTED: ${num(apex, 1)} m over the floor (the walls' colliders reach 38 m: RING.wall follows it if it is over 36)`);

      /* Sheltered. */
      got.sheltered = await within(page.evaluate(pageSheltered), 200000, 'aboard and aloft');
      const shelter = got.sheltered;
      if (shelter.error) add('spin', 'sheltered', false, shelter.error);
      else {
        add('spin', 'aboard the ship', shelter.aboard ? shelter.aboard.push < 0.001 && shelter.aboard.drag < 0.001 : null, shelter.aboard ? `aboard "${shelter.aboard.aboard}": the spin's push ${num(shelter.aboard.push, 4)} m/s², the air's ${num(shelter.aboard.drag, 4)} (both zero)` : `not judged: the rover could not be put aboard${shelter.aboardError ? ` (${shelter.aboardError})` : ''}`);
        add('spin', 'from wheels up', shelter.aloft ? shelter.aloft.push < 0.001 && shelter.aloft.drag < 0.001 : null, shelter.aloft ? `${num(shelter.aloft.altitude, 1)} m up off the plate, weightless ${shelter.aloft.weightless}: the spin's push ${num(shelter.aloft.push, 4)} m/s², the air's ${num(shelter.aloft.drag, 4)}` : `not judged: no flight began from the plate${shelter.aloftError ? ` (${shelter.aloftError})` : ''}`);
      }
      add('spin', 'the largest push', push < SPIN.push, `${num(push, 2)} m/s² at the most (under ${SPIN.push}; the rover's cap is 40)`);
      add('spin', 'never recalled', recalls === 0, `${recalls} recall(s) through the hops and floats`);
    }
    await context.close();
  }

  /* -------------------------------------------------------------- lens (8) */
  if (only.includes('lens')) {
    console.log('\nlens (check 8)');
    const { context, page } = await open();
    await arrive(page);
    const at = await page.evaluate(pageRingPoints);
    record.lens = {};
    // On the Rise's run-out, which is kept clear: nothing there for the lens to be pulled in by.
    for (const [name, spot] of [['facing north', { x: LAND.rise.x, z: -75, heading: 0 }], ['facing south', { x: LAND.rise.x, z: -75, heading: Math.PI }]]) {
      await page.evaluate(pageLensAt, spot);
      await wideAndLow(page, at.canvas);
      await page.waitForTimeout(600);
      const seen = await page.evaluate(pageLensNow);
      record.lens[name] = seen;
      add('lens', `${name}: over the floor`, seen.lowest !== null && seen.lowest >= -0.05, `zoom ${num(seen.zoom, 2)}, ${num(seen.pitch, 1)} degrees over the rover, ${num(seen.reach, 1)} m from it: the lens ${num((seen.lowest ?? NaN) + RING.lens, 2)} m over the floor as drawn at the least (${RING.lens} wanted)`);
    }
    // Photo mode, as it stands.
    const opened = await page.evaluate(() => window.__zemanister.photo.open());
    if (opened) {
      await wideAndLow(page, at.canvas);
      await page.waitForTimeout(600);
      const seen = await page.evaluate(pageLensNow);
      record.lens.photo = seen;
      add('lens', 'photo mode: over the floor', seen.lowest !== null && seen.lowest >= -0.05, `in photo mode (${seen.photo}), ${num(seen.reach, 1)} m from the rover: the lens ${num((seen.lowest ?? NaN) + RING.lens, 2)} m over the floor as drawn at the least`);
      await page.evaluate(() => window.__zemanister.photo.close());
    } else add('lens', 'photo mode: over the floor', false, 'photo mode did not open');
    // By the east wall, at the edge of the run-out, the view right out and swung round: the lens would stand far outside the wall.
    const beside = LAND.rise.x + 8;
    await page.evaluate(pageLensAt, { x: beside, z: -75, heading: 0 });
    await page.mouse.move(at.canvas.x, at.canvas.y);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 400);
    // A quarter turn of the view one way (ORBIT_PER_SCREEN of src/core/camera/orbit-input.ts: 3.2 rad across the short side), then a half turn back: the lens to the rover's west, then to its east, at the wall.
    const quarter = Math.round(Math.PI / 2 / (3.2 / Math.max(320, Math.min(viewWidth, viewHeight))));
    await drag(page, { x: at.canvas.x - quarter / 2, y: at.canvas.y }, quarter, 0, 14);
    await page.waitForTimeout(700);
    const one = await page.evaluate(pageLensNow);
    await drag(page, { x: at.canvas.x + quarter, y: at.canvas.y }, -2 * quarter, 0, 20);
    await page.waitForTimeout(700);
    const other = await page.evaluate(pageLensNow);
    record.lens.wall = { one, other };
    const widest = Math.max(one.widest, other.widest);
    add('lens', 'by the east wall', widest <= RING.width / 2 - LENS.wall, `the rover ${num(RING.width / 2 - beside, 1)} m from the east wall, the view right out (${num(Math.max(one.reach, other.reach), 1)} m from the rover at the most) and turned a quarter each way: the lens at most ${num(widest, 2)} m from the middle line (the wall's inner face stands on the strip's edge, at ${RING.width / 2}: no nearer it than ${LENS.wall} m, which is what the lens's near plane reaches)`);
    await context.close();
  }

  /* ------------------------------------------------------------ travel (9) */
  if (only.includes('travel')) {
    console.log('\ntravel (check 9a): by ship');
    record.travel = {};
    {
      const { context, page } = await open();
      await arrive(page);
      const at = await page.evaluate(pageRingPoints);
      /* From the spawn onto the lift. */
      await page.evaluate(pageWatch, { craft: 'ship', body: BODIES.wheel });
      const lift = await within(page.evaluate(pageToLift, { ms: 40000, platform: LINER.platform, sill: LINER.sill }), 90000, 'the drive onto the lift');
      const onto = await page.evaluate(() => window.__ringTrip.stop());
      record.travel.lift = { lift, onto };
      add('travel', 'ship: onto the lift', lift.aboard != null && lift.up === true, `it came to rest ${num(lift.off, 1)} m south of the pad's middle, on the platform (${LINER.platform[0]} to ${LINER.platform[1]}): aboard "${lift.aboard}", and taken up to the cargo door's sill: ${lift.up} (${num(lift.height, 1)} m up)`);
      add('travel', 'ship: the centre never jumps', onto.centreStep <= TRAVEL.centreStep && onto.flatStep <= TRAVEL.flatStep, `the roll's centre moved ${num(onto.centreStep, 3)} m in a frame at the most (${TRAVEL.centreStep}), the level column ${num(onto.flatStep, 3)} m (${TRAVEL.flatStep})`);
      add('travel', "ship: the pad's from 12 m in", onto.near ? onto.near.off <= 0.01 && Math.abs(onto.near.flatLeast - RING.craft) <= 0.001 : false, onto.near ? `over ${onto.near.frames} frames within ${RING.pad[0]} m of the pad's z: the centre ${num(onto.near.off, 4)} m off it at the most, the column never under ${num(onto.near.flatLeast, 3)} m (${RING.craft})` : 'the rover never came within 12 m of the pad\'s z');
      add('travel', 'ship: its width holds', onto.widthStep <= TRAVEL.width, `two points 6 m apart along the ring, 50 m up the ship's axis: their drawn distance changed by ${num(onto.widthStep, 3)} m in a frame at the most (${TRAVEL.width})`);

      /* The climb to the Moon. */
      await page.evaluate(pageWatch, { craft: 'ship', body: BODIES.wheel });
      const begun = await page.evaluate(pageFly, { to: 'moon' });
      // The helm in hand from the trip's first frame: the view that is turned is its outside view, round the ship.
      const helm = begun.begun ? await page.evaluate(pageHelm, { leg: null, ms: 5000 }) : null;
      let turned = 0;
      if (begun.begun) {
        // At the helm, zoomed right out: one slow turn of the view in the countdown, and one at 60 m.
        await page.mouse.move(at.canvas.x, at.canvas.y);
        for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 400);
        const turn = async () => {
          for (let i = 0; i < 4; i++) await drag(page, { x: at.canvas.x - 180, y: at.canvas.y + 60 }, 360, 0, 30);
          turned++;
        };
        await turn();
        await page
          .waitForFunction(() => {
            const f = window.__ring.f();
            return (f.picture && f.picture.altitude >= 60) || window.__zemanister.ctx.worlds.shown !== 'wheel';
          }, null, { timeout: 120000 })
          .catch(() => null);
        const now = await page.evaluate(pageTrip);
        if (now.shown === RING.world) await turn();
        await page.waitForFunction(() => window.__ringTrip && window.__ringTrip.seen.after !== null, null, { timeout: 180000 }).catch(() => null);
      }
      const climb = await page.evaluate(() => window.__ringTrip.stop());
      record.travel.climb = { begun, helm, climb };
      if (!begun.begun || climb.ground === 0) add('travel', 'ship: the climb', false, `f.fly('moon') began ${begun.begun}; ${climb.ground} frames with the Wheel's ground on show in a trip`);
      else {
        add('travel', 'ship: played', !climb.cinematic && !climb.stowed, `cinematic ${climb.cinematic}, rover stowed ${climb.stowed}, over ${climb.frames} frames`);
        add('travel', 'ship: at the helm', helm.taken && climb.helmed > 0, `f.takeHelm(true) on "${helm.leg}": the helm in hand ${helm.helm}, and on ${climb.helmed} of the ${climb.ground} frames the ring's ground showed in the trip; it slid the ring ${num(climb.slide, 1)} m along itself at the most`);
        add('travel', 'ship: sinks 86 m, no more', climb.sunkY >= -(TRAVEL.sunk + 0.01), `the ring was sunk ${num(-climb.sunkY, 2)} m at the most (${TRAVEL.sunk})`);
        add('travel', 'ship: draws away west', between(climb.westAtSwap, TRAVEL.west), `${num(climb.westAtSwap, 1)} m west on the last frame its ground showed, the helm's own offset taken off, ${num(climb.altitudeAtSwap, 0)} m up (366 ± 2 at 330)`);
        add('travel', 'ship: rigid', climb.widthOff <= TRAVEL.rigid && climb.hullOff <= TRAVEL.rigid, `30 m up, as drawn: two points 3 m either side of its axis ${num(climb.widthOff * 1000, 2)} mm off 6.00 m apart at the most, its hull's two sides (6 m either side) ${num(climb.hullOff * 1000, 2)} mm off 12.00 m`);
        add('travel', 'ship: the land clear of it', climb.gap >= TRAVEL.shipClear, `the drawn rims (16 points of each) never nearer than ${num(climb.gap, 1)} m to its top (${TRAVEL.shipClear})`);
        add('travel', 'ship: the lens in the bore', climb.bore <= TRAVEL.bore, `${turned} slow turn(s) of the view at the helm, zoomed right out: the lens ${num(climb.bore, 1)} m from the axis at the most while between the walls (${TRAVEL.bore})`);
        const b = climb.before;
        const a = climb.after;
        const apart = a && b ? Math.max(Math.abs(wrapAngle(((a.bearing - b.bearing) * Math.PI) / 180) * 180) / Math.PI, Math.abs(a.elevation - b.elevation), Math.abs(a.radius - b.radius)) : NaN;
        add('travel', 'ship: the hand-over', a && b ? apart <= TRAVEL.body : false, a && b ? `the ring's axis one frame before the swap at bearing ${num(b.bearing, 1)}, ${num(b.elevation, 1)} degrees up, ${num(b.radius, 1)} degrees in radius; its body after it at ${num(a.bearing, 1)}, ${num(a.elevation, 1)}, ${num(a.radius, 1)} ("${a.at}"): ${num(apart, 2)} degrees apart at the most (${TRAVEL.body})` : `the ring's body was never hung after the swap (before: ${JSON.stringify(b)})`);
        // The body stands by the ring's own axis, east-west, whatever side the lens is on (an axis is a line: 90 and 270 are one). The trip stages it from the frame after the swap and the bearing told then eases away: a few degrees are allowed for that frame.
        const axisOff = a && typeof a.axis === 'number' ? Math.abs(((((a.axis - 90) % 180) + 270) % 180) - 90) : NaN;
        add('travel', "ship: the body's axis is the ring's", axisOff <= TRAVEL.axis, a && typeof a.axis === 'number' ? `told to run along bearing ${num(a.axis, 1)} in the frame of the swap: ${num(axisOff, 2)} degrees off east-west (${TRAVEL.axis})` : 'no bearing was told for the body in the frame of the swap (flight.debug.space.globes[].axis)');
        add('travel', "ship: the sky's turn", climb.skyRate <= TRAVEL.skyRate, `it changed by ${num(climb.skyRate, 1)} degrees a second at the most over any half second (${TRAVEL.skyRate})`);
        add('travel', "ship: no program of the ring's", ...linkedIn(climb, 'when the trip began', 'until the hand-over'));
        add('travel', 'ship: the hull\'s colour', null, 'for the eye (the ring one frame before the swap and its body after it)');
      }
      const landed = await within(page.evaluate(pageLanded, { to: 'moon', ms: 400000 }), 430000, 'the landing on the Moon');
      add('travel', 'ship: lands on the Moon', landed.landed, `world "${landed.world}", shown "${landed.shown}", travelling ${landed.travelling}`);

      /* And back. */
      if (landed.landed) {
        await page.evaluate(pageWatch, { craft: 'ship', body: BODIES.wheel });
        const back = await page.evaluate(pageFly, { to: RING.world });
        // The helm from the retro burn, when the Mars ship has the rover again (one taken on the Moon is let go at the dock): the landing then begins off the pad's axis, and the ring is slid along itself under the ship.
        const hand = back.begun ? await within(page.evaluate(pageHelm, { leg: 'arrive', ms: 450000 }), 480000, 'the helm on the way in') : null;
        const home = await within(page.evaluate(pageLanded, { to: RING.world, ms: 500000 }), 530000, 'the landing on the Wheel');
        const descent = await page.evaluate(() => window.__ringTrip.stop());
        record.travel.descent = { back, hand, home, descent };
        if (!back.begun || !home.landed || descent.ground === 0) add('travel', 'ship: coming in', false, `f.fly('wheel') began ${back.begun}, landed ${home.landed}, ${descent.ground} frames with its ground on show`);
        else {
          add('travel', 'ship: coming in, at the helm', hand.taken && descent.helmed > 0, `f.takeHelm(true) on "${hand.leg}" (the retro burn reached: ${hand.on}): the helm in hand ${hand.helm}, and on ${descent.helmed} of the ${descent.ground} frames the ring's ground showed; it slid the ring ${num(descent.slide, 1)} m along itself at the most (a landing flown from the helm begins 9.6 m off the pad's axis)`);
          add('travel', 'ship: coming in, sunk', descent.sunkY >= -(TRAVEL.sunk + 0.01) && descent.sunkX <= -(TRAVEL.west[0] - 30), `sunk ${num(-descent.sunkY, 2)} m at the most, ${num(-descent.sunkX, 1)} m west when its ground first showed`);
          add('travel', 'ship: coming in, rigid and clear', descent.widthOff <= TRAVEL.rigid && descent.hullOff <= TRAVEL.rigid && descent.gap >= TRAVEL.shipClear, `the ship's two points ${num(descent.widthOff * 1000, 2)} mm off 6.00 m at the most, its hull's two sides ${num(descent.hullOff * 1000, 2)} mm off 12.00 m; the drawn rims never nearer than ${num(descent.gap, 1)} m to its top`);
          add('travel', "ship: coming in, the sky's turn", descent.skyRate <= TRAVEL.skyRate, `${num(descent.skyRate, 1)} degrees a second at the most over any half second (${TRAVEL.skyRate})`);
          add('travel', 'ship: coming in, no failure', home.failures.length === 0, home.failures.length === 0 ? 'the game recorded none' : home.failures.join(', '));
        }
      }
      await context.close();
    }

    console.log('\ntravel (check 9b): the rover flies itself');
    {
      const { context, page } = await open();
      await arrive(page);
      const flights = [
        ['Rise alone', 0, {}, 0],
        ['thrust held west', Math.PI / 2, { throttle: 1 }, 0],
        ['thrust held east', -Math.PI / 2, { throttle: 1 }, 0],
        ['thrust west from mid-climb', Math.PI / 2, { throttle: 1 }, TRAVEL.across],
        ['thrust east from mid-climb', -Math.PI / 2, { throttle: 1 }, TRAVEL.across],
      ];
      for (const [name, heading, controls, from] of flights) {
        // One that holds thrust across from the plate comes up to the draught on a wall, where nothing but the wall holds it: it is held to the band from a few metres over the draught. Every other from the draught itself.
        const above = RING.draught + (from === 0 && controls.throttle ? TRAVEL.bandFrom : 0);
        await page.evaluate(pageWatch, { craft: 'rover', above, body: BODIES.wheel });
        // Up to 250 m with Rise held (it is still rising fast when Sink takes over: the picture is of some 300 m).
        const up = await within(page.evaluate(pageSolo, { heading, controls, from, height: 250, ms: 90000 }), 120000, `${name}: the climb`);
        if (out && up.began && name === 'Rise alone') save('travel-rover-aloft.png', await page.screenshot({ type: 'png' }));
        const down = up.began ? await within(page.evaluate(pageSoloDown, { ms: 240000 }), 270000, `${name}: the way down`) : null;
        const seen = await page.evaluate(() => window.__ringTrip.stop());
        record.travel[name] = { up, down, seen };
        if (up.error || !up.began) {
          add('travel', `rover, ${name}`, false, up.error ?? "s.start('moon') began no flight from the plate");
          continue;
        }
        add('travel', `rover, ${name}: in the band`, seen.aside <= TRAVEL.band, `up to ${num(up.reached, 0)} m: never more than ${num(seen.aside, 1)} m from the strip's middle line above ${above} m up (${TRAVEL.band})`);
        add('travel', `rover, ${name}: clear of the land`, seen.gap >= TRAVEL.roverClear, `the drawn rims never nearer than ${num(seen.gap, 1)} m to the rover (${TRAVEL.roverClear})`);
        // On the plate's line the rover is inside the roll's level column all the way up and nothing bends. One that drifts from some 21 to 30 m along the ring from the pad's z stands up to a metre outside the column (`ringCentre` of src/contract/ring.ts): 8 cm of drop at the swap height at the most. Reckoned, not driven.
        const bent = seen.along >= 21 ? 0.1 : 0;
        add('travel', `rover, ${name}: nothing bent`, seen.drawn <= bent, `the bend's drop at the rover ${num(seen.drawn, 3)} m at the most (${bent} allowed: it was ${num(seen.along, 1)} m along the ring from the pad's z at the most)`);
        add('travel', `rover, ${name}: down again`, down.down && down.inside && down.world === RING.world && down.recalls === 0, `on its wheels ${down.grounded} on "${down.world}", ${num(down.aside, 1)} m from the middle line (the walls at ${RING.width / 2}), ${down.recalls} recall(s)`);
        add('travel', `rover, ${name}: no program of the ring's`, ...linkedIn(seen, 'before the flight', 'until it was down again'));
        await page.evaluate(pageArrive, { ms: timeout });
      }
      add('travel', 'rover: the ring whole from outside', null, out ? 'for the eye: travel-rover-aloft.png, from some 300 m up' : 'for the eye (give --out for the picture from some 300 m up)');
      await context.close();
    }
  }

  /* ------------------------------------------------------------- runs (10) */
  if (only.includes('runs')) {
    console.log('\nruns (checks 10 and 6)');
    const { context, page } = await open();
    await arrive(page);
    record.runs = {};
    const lapMarks = (await page.evaluate(pageRecord, { id: 'wheel.lap' })).medals;
    // The third is the fast one: boost held wherever the road runs straight. It sets the lap's gold.
    for (const [name, way, boost] of [['northward', -1, false], ['southward', 1, false], ['northward on boost', -1, true]]) {
      const lap = await within(page.evaluate(pageLap, { way, ms: 170000, boost }), 260000, `the lap ${name}`);
      record.runs[name] = lap;
      if (lap.error || !lap.began) add('runs', `the lap ${name}`, false, lap.error ?? 'wheel:lap.debug.start() began no run');
      else {
        add('runs', `the lap ${name}`, lap.finished && lap.wraps >= 1 && lap.cancel === null, lap.finished ? `finished across the seam (${lap.wraps} carry) with ${lap.splits} splits and no cancel; direction "${lap.direction}"` : `not finished: ${lap.cancel ? `cancelled ("${lap.cancel}")` : 'it ran out of time'} after ${lap.splits} splits, ${lap.wraps} carries, ${lap.recalls} recalls`);
        add('runs', `the lap ${name}: its seconds`, null, `REPORTED, for wheel.lap's medals: ${num(lap.value, 2)} s, on the road's middle and ${boost ? 'with boost held wherever the road runs straight' : 'with no boost'} (${lap.medal ?? 'no medal'} as they stand${lapMarks ? `: ${lapMarks.join(' / ')}` : ''})`);
      }
    }
    // A float southbound along the Rise's run-out, for the record.
    await within(page.evaluate(pageRunUp, { x: LAND.rise.x, z: LAND.rise.lip + 8, way: 1 }), 60000, 'the run-up');
    const hop = await within(page.evaluate(pageHop, { ms: 20000 }), 50000, 'a float for the record');
    await page.waitForTimeout(1500);
    const kept = await page.evaluate(pageRecord, { id: 'wheel.float' });
    record.runs.float = { hop, kept };
    // (The bronze as the world's data has it now; 45 m where the page does not say.)
    const bronze = kept.medals ? kept.medals[2] : 45;
    const flown = floated(hop);
    add('runs', 'a float is kept', flown > bronze ? kept.best !== null && kept.best >= bronze && kept.medal !== null : null, flown > bronze ? `floated ${num(flown, 1)} m as the game measures it; the record holds ${num(kept.best, 1)} m with ${kept.medal ?? 'no medal'} (a bronze or better for over ${bronze} m)` : `not judged: the float was ${num(flown, 1)} m, under the bronze's ${bronze}`);
    await context.close();
  }

  /* ------------------------------------------------------------- calm (11) */
  if (only.includes('calm')) {
    console.log('\ncalm (check 11)');
    {
      const { context, page } = await open({ motion: 'reduced' });
      await arrive(page);
      const sky = await page.evaluate(pageSky);
      const north = await within(page.evaluate(pageCruise, { way: -1, from: 300, seconds: 2 }), 60000, 'northbound at pace');
      record.calm = { sky, north };
      if (sky.error) add('calm', 'the sky stands', false, sky.error);
      else add('calm', 'the sky stands', sky.most === 0 && sky.reduced === true, `reduced motion ${sky.reduced}: the applied turn ${num(sky.most, 4)} rad at the most over ${num(sky.seconds, 1)} s (0)`);
      add('calm', 'the weight is what it is', !north.error && between(north.factor, SPIN.north), north.error ?? `factor ${num(north.factor, 3)} northbound at ${num(north.speed, 2)} m/s (2.5)`);
      await context.close();
    }
    {
      const { context, page } = await open();
      await arrive(page);
      const sky = await page.evaluate(pageSky);
      record.calm.moving = sky;
      if (sky.error) add('calm', 'the sky turns', false, sky.error);
      else add('calm', 'the sky turns', Math.abs(Math.abs(sky.turned / sky.seconds) - RING.spin) <= 0.02, `without it: ${num(sky.turned / sky.seconds, 3)} rad a second (${RING.spin} ± 0.02, against the spin); the look's rate ${sky.rate}`);
      await context.close();
    }
  }

  /* ------------------------------------------------------------ clean (13) */
  if (only.includes('clean')) {
    console.log('\nclean (check 13)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageUnload), 240000, 'the visit and the unload');
    record.clean = got;
    add('clean', 'on the Wheel', got.went && got.on.active && got.on.standing && got.on.changed, `visited ${got.went}: the roll on ${got.on.active}, the tests standing in three's place ${got.on.standing} (another function than on the Moon: ${got.on.changed})`);
    add('clean', 'unloaded', got.ok === true && got.left.length === 0, got.ok ? (got.left.length === 0 ? 'nothing left behind' : `left behind: ${got.left.join(', ')}`) : 'the game refused to unload it');
    add('clean', 'no collider, mesh or system', got.objects === 0 && got.systems.length === 0, `${got.objects} objects under its group, ${got.systems.length} systems of its own (${got.systems.join(', ') || 'none'}), colliders ${got.colliders[0]} then ${got.colliders[1]}`);
    add('clean', 'no push', got.push === 0, `the sum of the pushes on the rover is ${num(got.push, 4)} m/s² on the Moon`);
    add('clean', 'the roll is off', got.active === false && got.standing === false && got.slot.every((v) => v === 0) && got.shadow.every((v) => v === 0), `active ${got.active}, standing ${got.standing}; slot 5 (${got.slot.join(', ')}); the shadow pass's array ${got.shadow.every((v) => v === 0) ? 'all zero' : 'NOT zero'}`);
    add('clean', "three's tests are its own", got.same === true, got.same ? 'the two tests of a view are the functions they were before the Wheel was shown' : 'a test of a view is not the function it was before the Wheel was shown');
    add('clean', 'no failure', got.failures.length === 0, got.failures.length === 0 ? 'the game recorded none' : got.failures.join(', '));
    await context.close();
  }

  /* ------------------------------------------------------------- moon (14) */
  if (only.includes('moon')) {
    console.log('\nmoon (check 14)');
    const { context, page } = await open();
    const before = await within(page.evaluate(pageMoon), 90000, 'the Moon before the visit');
    await arrive(page);
    const visit = await within(page.evaluate(pageVisit), 60000, 'the visit to the Wheel');
    const after = await within(page.evaluate(pageMoon), 90000, 'the Moon after the visit');
    record.moon = { before, visit, after };
    // (What the braking below proves only if it was: a grip that was never raised cannot be seen to go back.)
    add('moon', 'the grip was floored there', typeof visit.grip === 'number' && visit.grip > 1.05, `on the Wheel, southbound at pace, the scale read ${num(visit.grip, 2)} (over 1: the tyres' hold was floored there)`);
    add('moon', 'no push in a hop', after.up && after.down && after.push === 0, `after the visit, a hop on the Moon (${num(after.air, 2)} s in the air; ${num(before.air, 2)} before it): the sum of the pushes ${num(after.push, 4)} m/s² at the most (0)`);
    add('moon', 'the same braking', before.fast && after.fast && Math.abs(after.braking - before.braking) <= Math.max(1, 0.1 * before.braking), `from ${num(after.from, 1)} m/s under the handbrake: ${num(after.braking, 2)} m, ${num(before.braking, 2)} m before the visit (the grip went back to 1 with the world)`);
    await context.close();
  }

  /* ------------------------------------------------------------- flat (15) */
  if (only.includes('flat')) {
    console.log('\nflat (check 15)');
    const { context, page } = await open({ ring: 'flat' });
    await arrive(page);
    const got = await within(page.evaluate(pageFlat), 60000, 'the flat strip');
    record.flat = got;
    add('flat', 'nothing is rolled', got.active === false && got.world === RING.world && got.radius === 0 && got.slot.every((v) => v === 0) && got.standing === false, `?ring=flat on "${got.world}": active ${got.active}, radius ${got.radius}, slot 5 (${got.slot.join(', ')}), three's tests its own ${!got.standing}`);
    add('flat', 'a point stays where it stands', Math.abs(got.map.y) < 1e-9 && got.rise === 0, `the floor 100 m on is drawn ${num(got.map.y, 4)} m up; the lens's floor rises ${num(got.rise, 4)} m 30 m ahead`);
    add('flat', 'it drives', got.fast === true && got.failures.length === 0, `northward at pace: ${got.fast}; failures: ${got.failures.join(', ') || 'none'}`);
    await context.close();
  }

  /* --------------------------------------------------------- eye (16 - 18) */
  if (only.includes('eye')) {
    console.log('\neye (checks 16, 17, 18)');
    if (!out) add('eye', 'pictures', null, 'not taken: give --out for the pictures a person is to look at');
    else {
      const { context, page } = await open();
      const here = await arrive(page);
      const padZ = here.pad[1] - here.center[1];
      const shots = [
        ['16-ship-from-north.png', 'the roll with the ship parked, from 100 m north of it', { park: { x: LAND.road * 0.4, z: padZ - 100, heading: Math.PI } }],
        ['16-ship-from-south.png', 'the same from 100 m south', { park: { x: LAND.road * 0.4, z: padZ + 100, heading: 0 } }],
        ['17-pond-from-the-port.png', 'the Long Pond from the port, looking up', { park: { x: 0, z: padZ + 24, heading: 0 }, from: { x: 0, y: 3, z: padZ + 30 }, to: { x: LAND.pond.x, y: 240, z: padZ + 10 } }],
        ['17-pond-from-its-bank.png', 'the Long Pond from its own bank', { park: { x: LAND.pond.x + LAND.pond.radius + 8, z: LAND.pond.z, heading: Math.PI / 2 } }],
        ['18-road-at-the-bend.png', 'the road at the bend 94.5 m north of the centre, from the chase view', { park: { x: -LAND.road, z: LAND.bend, heading: 0 } }],
        ['18-far-side-from-the-port.png', 'the far side from the port: the road and the numerals overhead', { park: { x: 0, z: padZ + 24, heading: 0 }, from: { x: 0, y: 3, z: padZ + 30 }, to: { x: 0, y: 200, z: padZ - 60 } }],
      ];
      for (const [file, what, view] of shots) {
        const got = await within(page.evaluate(pageView, { park: view.park, from: view.from ?? null, to: view.to ?? null }), 60000, what);
        await page.waitForTimeout(1200);
        const path = save(file, await page.screenshot({ type: 'png', clip: got.clip }));
        await page.evaluate(pageRelease);
        add('eye', file, null, `for the eye: ${what} (${path})`);
      }
      await context.close();
    }
  }
} catch (error) {
  console.log('[ring] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[ring] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'ring.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { look: LOOK, seam: SEAM, floors: FLOORS, shadow: SHADOW, windows: WINDOWS, spin: SPIN, travel: TRAVEL }, checks, record, messages }, (key, value) => (key === 'png' || key === 'shot' ? undefined : value)));
  console.log(`\n[ring] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[ring] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
