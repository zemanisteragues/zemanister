#!/usr/bin/env node
/**
 * Hold an orbit ('blackhole.orbit', the minute round the black hole on slick tyres): every
 * check of the run, driven by a stick and by a keyboard, and FAIL where one does not hold.
 * What the run is and why is written down in src/worlds/blackhole/pack/orbit.ts; its numbers
 * and words are in pack/orbit/plan.ts, its law in pack/orbit/law.ts. This drives
 * `window.__zemanister.systems['blackhole:orbit'].debug` (and `teleport`, `drive`, `look`,
 * `step`, `renderStats`, `unload` of src/core/game.ts; the renderer's own list of programs;
 * the rig's `readOrbit`; the ghosts' and the flight's debug).
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/orbit.mjs --url "http://localhost:5191/" --out /abs/orbit
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>       The running game. Query parameters are kept; autostart, mute, rocket, q,
 *                     zone, companion, meteors, mark and what a check needs are set here.
 *   --only <a,b>      Checks to run, by number. Default: all of them, in this order:
 *                     1, 2, 3, 5a, 4, 5b, 5c, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17.
 *   --quality <tier>  high | medium | low. Default high. (The bound on draw calls is the
 *                     plan's for high: on another tier it is reported, not failed.)
 *   --grip <n>        Try another grip, bite or boost push without a rebuild: `debug.tune` is
 *   --bite <n>        called with them on every page before anything is driven. The checks
 *   --jet <n>         then judge by the law in force; the numbers written for 0.3 / 1 / 6 are
 *                     reported, not failed.
 *   --k1 <n> --k2 <n> The stick's two gains (below). Default 0.12 and 0.3.
 *   --size <WxH>      Viewport. Default 1280x720.
 *   --out <dir>       Where to write orbit.json (every check and every run's numbers) and two
 *                     pictures for a person (the ring from above, flat out and on boost).
 *   --timeout <ms>    How long to wait for the page and for a world to load. Default 90000.
 *
 * THE ORDER, AND WHO DECIDES. Checks 1, 2, 3; then 5a FIRST of the driving checks: it says
 * what `ORBIT.bite` and `ORBIT.jet` are to be. Then 4: its part b, THE KEYBOARD with presses
 * of 0.20 s, decides `ORBIT.grip`. Then 6 and 7: the five runs of 7 set the medals. All of
 * that is settled before the owner drives. The orchestrator edits `grip`, `bite`, `jet` in
 * src/worlds/blackhole/pack/orbit/plan.ts and `medals` in src/worlds/blackhole/places.ts (and
 * raises `ghost.course` by one if a ghost was kept under the old numbers).
 *
 * THE TWO DRIVERS.
 *   THE STICK   a loop in the page, once a frame, through `__zemanister.drive`. It steers by
 *               one law: the lock a circle of the rover's radius wants at its speed
 *               (speed² / (lateralAccel x radius)), plus `k1` for every metre it is outside
 *               its target radius, plus `k2` for every m/s it is moving outward; turned to
 *               whichever side the hole is on. The target moves towards a goal at so many
 *               m/s (in from the mark at 3). The gains are reckoned, not driven: if the rover
 *               weaves in 4a, lower --k1.
 *   THE KEYBOARD the real steering, throttle and boost keys, pressed and released through
 *               the browser, so that src/input/keyboard.ts's own ramp shapes them. The same
 *               law is read every `press` seconds and its answer is spent in whole presses
 *               (left, none or right, each a whole `press` long: what the law asks for on
 *               average is what the presses add up to). Run with 0.10 s and with 0.20 s.
 *
 * THE CHECKS (section 7 of the proposal, by its numbers):
 *    1  built, idle and cheap: nothing on, at most 5 draw calls and 700 triangles more than
 *       with ?skip=blackhole:orbit from the pier's head, idle and with a run on (in a run the
 *       pad is out of play and not drawn, and the ring is the disc's own light: none is
 *       expected, and the bound stays the plan's); no program linked by a run: none from GO
 *       on, none by a second run, and in the first count none but the ghost's own (the run
 *       keeps a ghost, and src/core/ghosts.ts builds its one object at the first count of
 *       such a run and draws it tiny for eight frames, so that no run links it under way:
 *       which programs were linked is read off the renderer, and which of them the ghost is
 *       drawn with); and the fingerpost at the pier's head carries four boards, the third by
 *       the orbit's title and pointing at its pad.
 *    2  the law: need and limit at the written radii and speeds, the law against the pull the
 *       tide's own debug gives, need never rising with the radius, the longest status line.
 *    3  start: on the mark, held, counted, GO, the grip, the ring; the pad out of play from
 *       the count; five seconds hands off.
 *    5a the tyres' one budget: (i) the radius at which a flat-out rover first slides, against
 *       limit(top speed): what `bite` is to be. (ii) boost in a slide of 0.3, 0.8 and 1.5 m/s
 *       with the push off and on: what `jet` is to be. (iii) the slide a boost pressed on a
 *       held circle makes. REPORTED but for (i).
 *    4  held by going round, lost by slowing: (a) the stick holds a circle 4.5 m outside the
 *       limit for 20 s; (b) the keyboard, both press lengths, 5 m and 8.5 m outside, and with
 *       boost: THE RULE is the 0.20 s run 8.5 m outside; (c) at 8 m/s the same circle is lost
 *       within 5 s in a run, and held within a metre with no run on. That is the feature.
 *    5b the table below flat out: coasting from 60 m and from 65 m. Reported.
 *    5c a stopped rover: where it stands it stays, and nothing says it slips. It is brought
 *       to a stand the one way the tyres allow inside the ring: nose to the hole at a creep,
 *       braked along its nose (there the brake has the tyres' one budget to itself, and at
 *       0.4 m/s the controls are let go and the parking hold takes it). The proposal's own
 *       manoeuvre, the brake held on a circle at 64 m, is driven after it and REPORTED: it
 *       cannot end in a stand (the brake spends the budget that holds the circle, and under
 *       the speed the law names the slide gathers: the first driven run was the hole's 8.2 s
 *       after the brake went on).
 *    6  boost saves: from 3 m inside the limit, nose out and boost. From 5 m, and with the
 *       push off: reported.
 *    7  a whole run and the marks: the minute, the splits, the line said, the grip and the
 *       ring put away, "Orbit again"; then four more runs, reported against the medals.
 *    8  the hole takes it: a finish at the lip, the fall, the offer back on the station.
 *    9  out, and nothing made; out after half an orbit.
 *   10  every way out leaves nothing behind (and the pad back in play): reset, a placement, a
 *       quick trip, the dive, a float; then the world unloaded with nothing left; then, each
 *       on a page of its own, the ship's lift (hands off at once, so that the lift takes the
 *       rover and the flight has it: a start is then refused) and a launch.
 *   11  the offers: the dive's and the orbit's never ride together, neither is listed afloat,
 *       and the wormhole's throat ends on Saturn with no prompt in focus.
 *   12  the ring is where it says and is seen: the line's blue against the ground beside it,
 *       flat out and on boost at the lip, with the lens off and on.
 *   13  reduced motion: the same minute, no rest hint, a steady ring.
 *   14  a phone: the panel above the controls, one row, and the status not cut: read on the
 *       line of a held circle and again on the longest one (slipping in where the engine's
 *       own speed still holds), each by what its text needs against the two rows it has.
 *   15  the budget: scripts/perf.mjs's lap. NOT RUN HERE: the two commands are printed.
 *   16  the view's rest: the hint on every frame of a lap, both ways round, and given back;
 *       the chase pitch, as the rig itself reads it about its own pivot (`readOrbit`), within
 *       2 degrees of the 27 asked with motion, and within 2 of what it was at GO without.
 *   17  the clock: the time left on the panel, and on no other run's.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. Everything a rule of the plan turns into a number to
 * set (5a ii and iii, 4b but for its rule, 5b, the further runs of 6 and 7), the brake held
 * on a circle (5c), and what only a person can judge. A line that begins with "--" is such a
 * report.
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls, triangles, positions and
 * pixels are read, GPU time is not. Whether slick tyres are a pleasure or a fight on keys, on
 * a stick and on a phone, whether "nose out and boost" is found without being told, whether
 * the blue ring reads at speed and where the lens bends it, whether the two tones help or
 * nag, and where gold really lies are for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no orbit system: the pack is not wired).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const CHECKS = ['1', '2', '3', '5a', '4', '5b', '5c', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17'];
/** The plan's bounds on high: draw calls and triangles the pad may add to the view from the pier's head. (Its five calls are the idle pad's: for a run it is out of play and not drawn.) */
const CHEAP = { calls: 5, triangles: 700 };
/** Where the pad and the mark stand (src/worlds/blackhole/pack/orbit/plan.ts): for the page that is built without the orbit. */
const PLACE = { bearing: 165, pad: 102, mark: 94, inward: 0.14 };
/** The numbers written for a grip of 0.3, a bite of 1 and a push of 6: judged only while those are in force. */
const WRITTEN = { need: [[60, 9.8], [52, 13.75], [45, 16.9], [75, 0]], limit: [[14, 51.5], [22, 34.4], [0, 69.9]], whole: [2.1, 2.35] };
/** A rover at rest is kept by its parking hold where the pull is 8 m/s² or less: outside this radius, metres. */
const PARKED = 52.4;
/** Where the chase view rests in a run, degrees (`ORBIT.rest` of the plan), and how near it the plan wants the chase pitch. */
const REST = { pitch: 27, within: 2 };
const SAID = { left: 'Left the orbit', thirty: 'Thirty seconds left', ten: 'Ten seconds left', ended: 'In here: 1 min 00 s. Outside:' };

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: the helpers every check uses, at `window.__ob`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);
  const finite = (value) => (Number.isFinite(value) ? value : null);
  const kit = {
    /** The stick's two gains: steer per metre outside the target, and per m/s outward. */
    gains: { k1: 0.12, k2: 0.3 },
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
    o: () => window.__zemanister.systems['blackhole:orbit'].debug,
    /** The start pad is in play: its prompt is among the interactables. (The orbit takes it out from the count to the run's end: its prompt reaches into the course.) */
    pad: () => window.__zemanister.ctx.interactions.all.some((item) => item.id === 'blackhole:orbit'),
    falling() {
      const hole = window.__zemanister.systems['blackhole:hole'];
      return Boolean(hole && hole.debug.fall.playing);
    },
    /** Hands off every control (pinned at nothing); and the controls handed back to the real keys. */
    idle() {
      window.__zemanister.drive({ throttle: 0, steer: 0, brake: false, boost: false, hop: false });
    },
    hands() {
      window.__zemanister.drive(null);
    },
    /** The smallest angle between two headings, radians. */
    turn(a, b) {
      let d = (a - b) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d);
    },
    /** What the game has said since the last `take`: finishes, cancels, splits, notices, each with the run's clock and score at that moment. */
    log: [],
    listen() {
      if (kit.offs) return;
      const events = window.__zemanister.ctx.events;
      kit.offs = ['activity:finish', 'activity:cancel', 'activity:split', 'ui:notice'].map((type) =>
        events.on(type, (payload) => {
          const run = kit.o().run;
          kit.log.push({ type, at: performance.now(), time: run.time, orbits: run.orbits, payload: payload && typeof payload === 'object' ? { ...payload } : payload });
        }),
      );
    },
    take() {
      return kit.log.splice(0);
    },
    /** The programs the renderer holds, by three's own ids (an id is never given twice): what was linked between two readings is what the later one has and the earlier has not. */
    programs: () => (window.__zemanister.ctx.renderer.info.programs || []).map((program) => program.id),
    /**
     * The programs the ghost of a best run is drawn with: none while it is not built.
     * (src/core/ghosts.ts builds its one object at the first count of a run that keeps a ghost
     * and draws it tiny for eight frames, so that its program is linked in the count and no
     * run links it under way.)
     */
    ghostPrograms() {
      const Z = window.__zemanister;
      const ghosts = Z.systems.ghosts;
      const object = ghosts && ghosts.debug ? ghosts.debug.object : null;
      const ids = [];
      if (!object) return ids;
      const held = Z.ctx.renderer.properties;
      const note = (program) => {
        if (program && !ids.includes(program.id)) ids.push(program.id);
      };
      object.traverse((child) => {
        for (const material of [].concat(child.material || [])) {
          // (Asked first: `get` would make an entry for a material that was never drawn.)
          if (!held.has(material)) continue;
          const mine = held.get(material);
          note(mine.currentProgram);
          if (mine.programs) mine.programs.forEach(note);
        }
      });
      return ids;
    },
    /** The chase view as the rig itself reads it, about its own pivot (`CameraApi.readOrbit`): its pitch in degrees, its distance and its lens. */
    rig() {
      const view = window.__zemanister.ctx.cameraRig.readOrbit({ yaw: 0, pitch: 0, distance: 0, fov: 0, roll: 0 });
      return { pitch: (view.pitch * 180) / Math.PI, distance: view.distance, fov: view.fov };
    },
    /** The rover as the physics has it, round the hole: measured here, not read from the orbit, so that it holds with no run on too. `side`: 1 with the hole on the rover's left (a left turn is inward), -1 on its right. `aim`: how far the nose is off the line to the hole, radians (0: nose to the hole). */
    where() {
      const Z = window.__zemanister;
      const rover = Z.ctx.rover;
      const c = Z.ctx.worlds.current.center;
      const p = rover.body.translation();
      const v = rover.body.linvel();
      const f = rover.forward;
      const dx = p.x - c[0];
      const dz = p.z - c[1];
      const r = Math.hypot(dx, dz) || 1;
      const ux = dx / r;
      const uz = dz / r;
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        r,
        bearing: ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360,
        radial: v.x * ux + v.z * uz,
        round: ux * v.z - uz * v.x,
        speed: Math.hypot(v.x, v.z),
        along: v.x * f.x + v.y * f.y + v.z * f.z,
        side: ux * f.z - uz * f.x < 0 ? 1 : -1,
        aim: Math.acos(clamp(-(ux * f.x + uz * f.z) / (Math.hypot(f.x, f.z) || 1), -1, 1)),
      };
    },
    /** The law: how much of the lock, inward, holds the rover on `target` metres (-1 … 1). */
    command(w, target) {
      const lat = window.__zemanister.ctx.worlds.current.feel.lateralAccel;
      return clamp((w.round * w.round) / (lat * w.r) + kit.gains.k1 * (w.r - target) + kit.gains.k2 * w.radial, -1, 1);
    },
    /** Everything a check reads of the orbit and the rover, as plain numbers. */
    snap() {
      const Z = window.__zemanister;
      const o = kit.o();
      const s = Z.state();
      const w = kit.where();
      return {
        phase: o.phase,
        again: o.again,
        pad: kit.pad(),
        r: w.r,
        bearing: w.bearing,
        round: w.round,
        radial: w.radial,
        along: w.along,
        side: w.side,
        x: w.x,
        z: w.z,
        run: { ...o.run },
        gripNow: o.law.gripNow,
        ring: { radius: o.ring.radius, half: o.ring.half, strength: o.ring.strength, near: o.ring.near, drawn: o.ring.drawn },
        rest: o.rest,
        ends: { ...o.ends },
        held: Z.ctx.rover.held,
        weightless: Z.ctx.rover.weightless,
        heading: Z.ctx.rover.heading,
        energy: Z.ctx.rover.boostEnergy,
        activity: s.activity,
        focused: s.focused,
        world: s.world,
        record: s.records['blackhole.orbit'],
        falling: kit.falling(),
        busy: Boolean(Z.ctx.flight && Z.ctx.flight.busy),
      };
    },
    /** Start a run as the pad does and wait for GO. False: refused, or GO never came. */
    async go(ms = 8000) {
      kit.idle();
      if (!kit.o().start()) return false;
      return kit.until(() => kit.o().phase === 'orbit', ms);
    },
    /** End whatever is on and stand the rover on the station, hands off. */
    async home() {
      kit.idle();
      await window.__zemanister.teleport('horizon');
      await kit.sleep(900);
    },
    /**
     * THE STICK. Drive the phases one after another, once a frame. A phase: `seconds` (its
     * length at the most), `target` (the goal radius; left out: where the target stands) and
     * `ramp` (m/s the target moves towards it; default 3), `from` (where the target starts),
     * `speed` (hold this speed along the nose by switching the throttle), `throttle` 'off'
     * (coast) or 'brake' (the service brake until the rover all but stands), `boost` 'hold' or
     * 'refill' (pressed with a full tank, held until it is empty), `flip` (the side the hole
     * is to be on, 1 left or -1 right: where it is on the other, first a U-turn through the
     * hole's side at a walking pace, to go round the other way), `hands` (nothing pinned but
     * zeroes), `run: false` (no run is on, and none is waited for), `settle` (seconds before
     * the radius is recorded), and `stop`: slideIn, slipping, recovered, below, above, orbits,
     * still, ringBelow, margin (the rover this near its ring, metres, or nearer). A run that
     * ends (the clock, the line, the hole) ends the driving.
     *
     * `nose: 'in'` drives no circle: the nose is turned to the hole and kept there, and the
     * speed along it is `creep` m/s, held with the engine and the service brake (a coast will
     * not do: inside 83 m the pull is more than a coasting rover sheds). `creep: 0` is to a
     * stand: the brake down to 0.8 m/s, where a held brake becomes reverse (5.5 m/s², more than
     * the pull outside 63 m), and from 0.4 m/s nothing at all, so that the rover's own parking
     * hold takes it (it takes a rover that coasts under 0.5 m/s).
     */
    async phases(list, opts = {}) {
      const Z = window.__zemanister;
      const o = kit.o();
      const rover = Z.ctx.rover;
      const rig = Z.ctx.cameraRig;
      const pad = Z.ctx.worlds.current.pad;
      const results = [];
      /** What the rig's own reading of the view is written into, every frame. */
      const view = { yaw: 0, pitch: 0, distance: 0, fov: 0, roll: 0 };
      let target = kit.where().r;
      let boostOn = false;
      for (const spec of list) {
        const res = {
          name: spec.name || 'phase',
          ended: 'time',
          why: '',
          seconds: 0,
          least: Infinity,
          most: -Infinity,
          slips: 0,
          slipped: false,
          slideIn: 0,
          inward: 0,
          fastest: 0,
          marginLeast: Infinity,
          jetMost: 0,
          boosts: 0,
          frames: 0,
          rested: false,
          restMisses: 0,
          nearShip: 0,
          nearShipMisses: 0,
          fovMost: 0,
          elevation: [Infinity, -Infinity],
          pitch: [Infinity, -Infinity],
          strength: [Infinity, -Infinity],
          halfMost: 0,
          along: [kit.where().along, null, 0],
          at: null,
        };
        const slips0 = o.run.slips;
        const started = performance.now();
        let last = started;
        let stillFor = 0;
        if (typeof spec.from === 'number') target = spec.from;
        for (;;) {
          await kit.frame();
          const now = performance.now();
          const dt = Math.min(0.1, (now - last) / 1000);
          last = now;
          const t = (now - started) / 1000;
          const w = kit.where();
          const run = o.run;
          const inRun = o.phase === 'orbit';
          if (spec.run !== false && !inRun) {
            res.ended = kit.falling() ? 'fall' : 'over';
            res.seconds = t;
            break;
          }
          // The target moves towards its goal.
          const goal = typeof spec.target === 'number' ? spec.target : target;
          const ramp = typeof spec.ramp === 'number' ? spec.ramp : 3;
          target += clamp(goal - target, -ramp * dt, ramp * dt);
          // The controls.
          const turning = typeof spec.flip === 'number' && w.side !== spec.flip;
          let steer = 0;
          let throttle = 1;
          if (spec.hands === true) {
            throttle = 0;
          } else if (turning) {
            // Full lock towards the hole, slowly, until the nose has come round.
            steer = w.side;
            throttle = w.along < 4 ? 1 : 0;
          } else if (spec.nose === 'in') {
            // Nose to the hole: a lock towards the hole's side, by how far the nose is off it (all of it from half a radian).
            steer = w.side * clamp(w.aim * 2, 0, 1);
            const creep = typeof spec.creep === 'number' ? spec.creep : 0;
            if (creep > 0) throttle = w.along < creep ? 1 : w.along > creep + 0.5 ? -1 : 0;
            else throttle = w.along > 0.4 ? -1 : 0;
          } else {
            steer = w.side * kit.command(w, target);
            if (spec.throttle === 'off') throttle = 0;
            else if (spec.throttle === 'brake') throttle = w.along > 1 ? -1 : 0;
            else if (typeof spec.speed === 'number') throttle = w.along < spec.speed ? 1 : 0;
          }
          const energy = rover.boostEnergy;
          if (spec.boost === 'hold') {
            boostOn = true;
          } else if (spec.boost === 'refill') {
            if (!boostOn && energy >= 0.999) {
              boostOn = true;
              res.boosts++;
            } else if (boostOn && energy <= 0.02) {
              boostOn = false;
            }
          } else {
            boostOn = false;
          }
          Z.drive({ throttle, steer, boost: boostOn, brake: false, hop: false });
          // What is kept of the phase.
          res.frames++;
          if (t >= (spec.settle || 0)) {
            res.least = Math.min(res.least, w.r);
            res.most = Math.max(res.most, w.r);
          }
          res.inward = Math.max(res.inward, -w.radial);
          res.fastest = Math.max(res.fastest, Math.abs(w.round));
          if (res.along[1] === null && t >= 0.5) res.along[1] = w.along;
          res.fovMost = Math.max(res.fovMost, Z.ctx.camera.fov);
          const cam = Z.ctx.camera.position;
          const el = (Math.atan2(cam.y - w.y, Math.hypot(cam.x - w.x, cam.z - w.z)) * 180) / Math.PI;
          // (And the chase pitch as the rig itself reads it, about its own pivot: what a rest hint is given in.)
          const tilt = (rig.readOrbit(view).pitch * 180) / Math.PI;
          if (t >= (spec.settle || 0)) {
            res.elevation[0] = Math.min(res.elevation[0], el);
            res.elevation[1] = Math.max(res.elevation[1], el);
            res.pitch[0] = Math.min(res.pitch[0], tilt);
            res.pitch[1] = Math.max(res.pitch[1], tilt);
          }
          if (inRun) {
            res.slideIn = Math.max(res.slideIn, -run.slide);
            res.marginLeast = Math.min(res.marginLeast, run.margin);
            res.jetMost = Math.max(res.jetMost, run.jet);
            if (run.slipping) {
              res.slipped = true;
              res.strength[0] = Math.min(res.strength[0], o.ring.strength);
              res.strength[1] = Math.max(res.strength[1], o.ring.strength);
              res.halfMost = Math.max(res.halfMost, o.ring.half);
            }
            // The view's rest: what the rig holds against what the orbit asked.
            const asked = o.rest;
            const held = rig.rest.pitch;
            const missed = asked === null || held === null || Math.abs(held - asked) > 1e-6;
            if (asked !== null) res.rested = true;
            if (missed) res.restMisses++;
            const sx = pad.x - w.x;
            const sz = pad.z - w.z;
            const far = Math.hypot(sx, sz);
            const f = rover.forward;
            if (far < 150 && far > 0.01 && (f.x * sx + f.z * sz) / far > Math.cos((35 * Math.PI) / 180)) {
              res.nearShip++;
              if (missed) res.nearShipMisses++;
            }
          }
          // The stops.
          const stop = spec.stop;
          let why = '';
          if (stop) {
            if (typeof stop.slideIn === 'number' && inRun && -run.slide >= stop.slideIn) why = 'slide';
            else if (stop.slipping === true && inRun && run.slipping) why = 'slipping';
            else if (stop.recovered === true && inRun && run.margin > 0 && !run.slipping) why = 'recovered';
            else if (typeof stop.below === 'number' && w.r <= stop.below) why = 'below';
            else if (typeof stop.above === 'number' && w.r >= stop.above) why = 'above';
            else if (typeof stop.orbits === 'number' && inRun && run.orbits >= stop.orbits) why = 'orbits';
            else if (typeof stop.ringBelow === 'number' && inRun && o.ring.radius <= stop.ringBelow) why = 'ring';
            else if (typeof stop.margin === 'number' && inRun && run.margin <= stop.margin) why = 'margin';
            else if (typeof stop.still === 'number') {
              stillFor = w.speed < 0.3 ? stillFor + dt : 0;
              if (stillFor >= stop.still) why = 'still';
            }
          }
          if (why || t >= spec.seconds) {
            res.ended = why ? 'stop' : 'time';
            res.why = why;
            res.seconds = t;
            break;
          }
        }
        const w = kit.where();
        const run = o.run;
        res.along[2] = w.along;
        res.slips = run.slips - slips0;
        res.at = { r: w.r, round: Math.abs(w.round), radial: w.radial, along: w.along, margin: run.margin, slide: run.slide, limit: run.limit, need: run.need, time: run.time, orbits: run.orbits, target };
        res.least = finite(res.least);
        res.most = finite(res.most);
        res.marginLeast = finite(res.marginLeast);
        res.elevation = [finite(res.elevation[0]), finite(res.elevation[1])];
        res.pitch = [finite(res.pitch[0]), finite(res.pitch[1])];
        res.strength = [finite(res.strength[0]), finite(res.strength[1])];
        results.push(res);
        if (res.ended === 'fall' || res.ended === 'over') break;
      }
      if (!opts.keep) kit.idle();
      return results;
    },
    /** Where a point of the scene is in the picture: -1 … 1 on both axes, and whether it is inside it. */
    project(p) {
      const camera = window.__zemanister.ctx.camera;
      const v = camera.matrixWorldInverse.elements;
      const q = camera.projectionMatrix.elements;
      const x = v[0] * p.x + v[4] * p.y + v[8] * p.z + v[12];
      const y = v[1] * p.x + v[5] * p.y + v[9] * p.z + v[13];
      const z = v[2] * p.x + v[6] * p.y + v[10] * p.z + v[14];
      const w = q[3] * x + q[7] * y + q[11] * z + q[15];
      const nx = (q[0] * x + q[4] * y + q[8] * z + q[12]) / w;
      const ny = (q[1] * x + q[5] * y + q[9] * z + q[13]) / w;
      return { x: nx, y: ny, inside: w > 0 && Math.abs(nx) <= 1 && Math.abs(ny) <= 1 };
    },
    /** Whether an element is laid out and shown, and where. */
    box(selector) {
      const el = document.querySelector(selector);
      if (!el) return null;
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || r.width === 0 || r.height === 0) return null;
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, text: el.textContent };
    },
  };
  window.__ob = kit;
}

/** Wait until the rover stands at the black hole with nothing else in charge, build the orbit's place, and say what law is in force. `orbit: false`: the page was opened without it. */
async function pageReady({ ms, tune, gains, orbit }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const s = Z.state();
    return s.started && s.world === 'blackhole' && !s.transit && !s.cinematic && !s.loading;
  }, ms);
  if (!ok) {
    const s = Z.state();
    return { error: `the rover never stood at the black hole (world ${s.world}, started ${s.started}, transit ${s.transit}, loading ${s.loading})` };
  }
  if (gains) Object.assign(kit.gains, gains);
  if (!orbit) {
    await kit.sleep(800);
    return { ok: true };
  }
  const site = Z.ctx.worlds.site('blackhole:orbit');
  if (!site) return { error: 'the black hole declares no place "blackhole:orbit": the pack is not wired' };
  await Promise.race([site.ensure(), kit.sleep(ms)]);
  if (!(await kit.until(() => Boolean(Z.systems['blackhole:orbit']), 8000))) return { error: 'no system "blackhole:orbit" (its build failed, or it was skipped)' };
  const o = kit.o();
  if (tune) o.tune(tune);
  kit.listen();
  await kit.sleep(800);
  const feel = Z.ctx.worlds.current.feel;
  const top = feel.topSpeed ?? 14;
  const boost = feel.boostSpeed ?? 22;
  const def = Z.ctx.activities.defs.find((one) => one.id === 'blackhole.orbit');
  return {
    ok: true,
    law: { ...o.law },
    top,
    boost,
    limitTop: o.limit(top),
    limitBoost: o.limit(boost),
    spots: { pad: [...o.spots.pad], mark: [...o.spots.mark] },
    clock: o.clock,
    drawn: o.ring.drawn,
    medals: def && def.medals ? [...def.medals] : null,
    failures: [...Z.failures],
  };
}

/** Check 1: draw calls and triangles from the pier's head, looking east at where the pad stands. `mark`: stand the rover on the run's mark first (the page without the orbit, to compare with a run that is on). */
async function pageView({ place, mark }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const c = Z.ctx.worlds.current.center;
  const a = (place.bearing * Math.PI) / 180;
  const at = (r) => ({ x: c[0] + Math.sin(a) * r, z: c[1] - Math.cos(a) * r });
  if (mark) {
    const m = at(place.mark);
    kit.idle();
    Z.ctx.rover.teleport(m.x, m.z, Math.PI / 2 - a + place.inward);
    await kit.sleep(500);
  }
  const pad = at(place.pad);
  Z.look({ x: c[0] - 4, y: 3.2, z: c[1] + 114 }, { x: pad.x, y: 0.6, z: pad.z });
  // The far-cull looks the scene over once a second.
  await kit.sleep(1800);
  let calls = 0;
  let triangles = 0;
  for (let i = 0; i < 20; i++) {
    const s = await Z.renderStats();
    calls = Math.max(calls, s.calls);
    triangles = Math.max(triangles, s.triangles);
  }
  Z.look();
  return { calls, triangles };
}

/**
 * Check 1: what stands idle, and the programs the first run links: which and when (the
 * renderer's programs before the start, at GO and 2.5 s on), with those the ghost is drawn
 * with, to tell the ghost's own from anything else's.
 */
async function pageIdle() {
  const kit = window.__ob;
  const o = kit.o();
  const idle = { phase: o.phase, strength: o.ring.strength, gripNow: o.law.gripNow, jet: o.run.jet, again: o.again };
  const padIdle = kit.pad();
  const before = kit.programs();
  const went = await kit.go();
  const atGo = kit.programs();
  await kit.sleep(2500);
  const during = kit.programs();
  return { idle, before, atGo, during, ghost: kit.ghostPrograms(), went, padIdle, padRun: kit.pad() };
}

/** Check 1: a second run, from its start to a second past GO: how many programs it links (the ghost is built once a visit). */
async function pageSecond() {
  const kit = window.__ob;
  const before = kit.programs();
  const went = await kit.go();
  await kit.sleep(1000);
  const linked = kit.programs().filter((id) => !before.includes(id)).length;
  await kit.home();
  return { went, linked };
}

/** Check 1: the fingerpost at the pier's head as the pier's own debug shows it, with the orbit's title and its pad's spot to judge the third board by. */
function pageSignpost() {
  const Z = window.__zemanister;
  const pier = Z.systems['blackhole:pier'];
  const head = pier && pier.debug ? pier.debug.head : null;
  const def = Z.ctx.activities.defs.find((one) => one.id === 'blackhole.orbit');
  return {
    head: head ? { x: head.x, z: head.z, boards: head.boards.map((board) => ({ text: board.text, direction: typeof board.direction === 'number' ? board.direction : 0 })) } : null,
    title: def ? def.title : null,
    pad: [...window.__ob.o().spots.pad],
  };
}

/** Check 2: the law as the orbit holds it, against the written numbers and against the pull the tide's own debug gives. */
function pageLaw() {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const tide = Z.systems['blackhole:tide'];
  const hold = o.law.hold;
  let rises = 0;
  let worst = 0;
  let prev = Infinity;
  for (let r = 34; r <= 100.001; r += 0.25) {
    const need = o.need(r);
    if (need > prev + 1e-9) rises++;
    prev = need;
    if (tide) worst = Math.max(worst, Math.abs(need - Math.sqrt(r * Math.max(0, tide.debug.pull(r).total - hold))));
  }
  // The other way about: the speed that the nearest circle of a speed needs is that speed.
  let inverse = 0;
  for (const v of [2, 6, 10, 14, 18, 21]) {
    const r = o.limit(v);
    if (r > 34.01 && r < 99.99) inverse = Math.max(inverse, Math.abs(o.need(r) - v));
  }
  return {
    law: { ...o.law },
    need: [60, 52, 45, 75].map((r) => [r, o.need(r)]),
    limit: [14, 22, 0].map((v) => [v, o.limit(v)]),
    rises,
    worst: tide ? worst : null,
    inverse,
    longest: o.words.longest,
  };
}

/** Check 3: the start, the count, GO, and five seconds with nothing pressed. */
async function pageStart() {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  kit.idle();
  const padBefore = kit.pad();
  const began = performance.now();
  const started = o.start();
  const first = kit.snap();
  const mark = o.spots.mark;
  const off = Math.hypot(first.x - mark[0], first.z - mark[1]);
  const turned = (kit.turn(first.heading, mark[2]) * 180) / Math.PI;
  const again = o.start();
  const go = await kit.until(() => o.phase === 'orbit', 6000);
  const count = (performance.now() - began) / 1000;
  await kit.frame();
  const atGo = kit.snap();
  const ringUp = o.ring.drawn ? await kit.until(() => o.ring.strength >= 0.999, 800) : null;
  const ringIn = (performance.now() - began) / 1000 - count;
  const from = kit.where();
  let marginLeast = Infinity;
  let slipped = false;
  const watch = performance.now();
  while (performance.now() - watch < 5000) {
    await kit.frame();
    marginLeast = Math.min(marginLeast, o.run.margin);
    if (o.run.slipping) slipped = true;
  }
  const to = kit.where();
  const last = kit.snap();
  // (The placement ends the run: the pad is in play again.)
  await kit.home();
  return { started, first, off, turned, again, go, count, atGo, ringUp, ringIn, moved: Math.hypot(to.x - from.x, to.z - from.z), marginLeast, slipped, last, padBefore, padAfter: kit.pad(), grip: o.law.grip };
}

/** The stick: start a run (unless told not to), drive the phases, and say how things stand. */
async function pageStick({ phases, start, keep, home }) {
  const kit = window.__ob;
  kit.take();
  // (The view at GO, as the rig reads it: the rover has stood held on its mark for the count, and the view behind it at its own rest.)
  let atGo = null;
  if (start) {
    const went = await kit.go();
    if (!went) return { error: 'start() was refused, or GO never came', snap: kit.snap() };
    atGo = kit.rig();
  }
  const results = await kit.phases(phases, { keep });
  const snap = kit.snap();
  const log = kit.take();
  if (home) await kit.home();
  return { results, snap, log, atGo };
}

/** After a run has ended by itself: how soon the tyres, the ring and the offer are as they should be. */
async function pageAfter() {
  const kit = window.__ob;
  const o = kit.o();
  const began = performance.now();
  const since = () => (performance.now() - began) / 1000;
  const grip = (await kit.until(() => o.law.gripNow === 1, 2000)) ? since() : null;
  const ring = (await kit.until(() => o.ring.strength === 0, 2000)) ? since() : null;
  const again = (await kit.until(() => o.again, 2000)) ? since() : null;
  kit.idle();
  return { grip, ring, again, snap: kit.snap(), log: kit.take() };
}

/** The pull at a radius, as the tide's own debug gives it (null without the tide). */
function pagePull({ radius }) {
  const tide = window.__zemanister.systems['blackhole:tide'];
  return tide ? tide.debug.pull(radius).total : null;
}

/** Check 5c: a rover that stands, watched for `seconds` with nothing pressed. */
async function pageStand({ seconds }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  kit.idle();
  const from = kit.where();
  const out = { r: from.r, inRun: o.phase === 'orbit', radialMost: 0, marginMost: -Infinity, slipped: false, said: false, strength: [Infinity, -Infinity], moved: 0 };
  const began = performance.now();
  while (performance.now() - began < seconds * 1000) {
    await kit.frame();
    if (o.phase !== 'orbit') break;
    const w = kit.where();
    out.radialMost = Math.max(out.radialMost, Math.abs(w.radial));
    out.marginMost = Math.max(out.marginMost, o.run.margin);
    if (o.run.slipping) out.slipped = true;
    const activity = Z.state().activity;
    if (activity && /SLIPPING/.test(activity.status)) out.said = true;
    out.strength[0] = Math.min(out.strength[0], o.ring.strength);
    out.strength[1] = Math.max(out.strength[1], o.ring.strength);
    out.moved = Math.hypot(w.x - from.x, w.z - from.z);
  }
  out.stillOn = o.phase === 'orbit';
  out.status = Z.state().activity ? Z.state().activity.status : null;
  if (!Number.isFinite(out.marginMost)) out.marginMost = null;
  out.strength = out.strength.map((value) => (Number.isFinite(value) ? value : null));
  return out;
}

/** The keyboard: what its law reads, once a press. */
function pageKeys({ target }) {
  const kit = window.__ob;
  const o = kit.o();
  const w = kit.where();
  const run = o.run;
  return {
    inRun: o.phase === 'orbit',
    falling: kit.falling(),
    r: w.r,
    side: w.side,
    c: kit.command(w, target),
    slips: run.slips,
    time: run.time,
    orbits: run.orbits,
    energy: window.__zemanister.ctx.rover.boostEnergy,
  };
}

/** Check 8: the fall after the hole took a run, and the rover back on the station. */
async function pageFall({ ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const hole = Z.systems['blackhole:hole'];
  if (!hole) return { error: 'no system "blackhole:hole"' };
  const playing = await kit.until(() => hole.debug.fall.playing, 3000);
  await kit.frame();
  const atLip = kit.snap();
  const ringGone = await kit.until(() => o.ring.strength === 0, 1500);
  const readout = await kit.until(() => kit.box('.readout') !== null, 6000);
  // Thrust ahead hurries the fall: the visitor's own way.
  Z.drive({ throttle: 1, steer: 0, brake: false, boost: true, hop: false });
  const over = await kit.until(() => !hole.debug.fall.playing, ms);
  kit.idle();
  const spawn = Z.ctx.worlds.current.zones[0].spawn;
  const back = await kit.until(() => {
    const p = Z.ctx.rover.position;
    return Math.hypot(p.x - spawn.x, p.z - spawn.z) < 40 && !Z.ctx.rover.weightless;
  }, 8000);
  const again = await kit.until(() => o.again, 3000);
  return { playing, atLip, ringGone, readout, over, back, again, log: kit.take(), last: kit.snap() };
}

/** Check 10: one way out of a run that is on, with the boost held, and what is left a moment later. */
async function pageWayOut({ way, ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  kit.take();
  if (!(await kit.go())) return { error: 'start() was refused, or GO never came', snap: kit.snap() };
  // Three seconds under way, the boost down: the tyres are slick and the push is on.
  await kit.phases([{ name: 'under way', target: 80, seconds: 3, boost: 'hold' }], { keep: true });
  const before = kit.snap();
  let note = '';
  let heldAfter = null;
  let aboard = '';
  if (way === 'teleport') {
    const spawn = Z.ctx.worlds.current.zones[0].spawn;
    await Z.teleport({ x: spawn.x + 3, z: spawn.z, heading: 0 });
  } else if (way === 'travel') {
    Z.ctx.events.emit('ui:travel', { id: 'landing' });
    const there = await kit.until(() => Z.state().world === 'moon' && !Z.state().transit, ms);
    note = there ? 'on the Moon' : `never reached the Moon (world ${Z.state().world})`;
  } else if (way === 'dive') {
    Z.systems['blackhole:dive'].debug.start();
  } else if (way === 'float') {
    Z.ctx.rover.setWeightless({});
  } else if (way === 'lift') {
    // Onto the lift of the ship on the pad (its platform lies 6.35 to 10.15 m south of the
    // pad's middle), and hands off at once: the lift takes a rover that has come to REST on it
    // (under a held throttle it is not taken, and drives off again), and from then the flight
    // has it. What holds the rover after that is the lift's clamp, not the orbit: the rover's
    // hold is read here, straight after the placement that ended the run.
    const pad = Z.ctx.worlds.current.pad;
    await Z.teleport({ x: pad.x, z: pad.z + 8.25, heading: 0 });
    kit.idle();
    heldAfter = Z.ctx.rover.held;
    const flight = Z.ctx.flight;
    const busy = () => Boolean(flight && flight.busy);
    if (await kit.until(busy, 4000)) {
      aboard = 'on the lift';
    } else {
      // (Not taken by the lift: put aboard as the flight's own checks do it.)
      const f = Z.systems.flight ? Z.systems.flight.debug : null;
      if (f && typeof f.board === 'function' && f.board() && (await kit.until(busy, 3000))) aboard = "put aboard by the flight's own debug.board()";
    }
  } else if (way === 'launch') {
    Z.ctx.flight.launch('mars');
  }
  // (The reset key is pressed from outside, by the browser: nothing to do here for it.)
  if (way !== 'reset') {
    await kit.sleep(900);
    kit.idle();
  }
  return { before, note, heldAfter, aboard };
}

/** Check 10: what is left after a way out; and the world put back as it was for the next one. */
async function pageLeft({ way, ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  kit.idle();
  await kit.sleep(700);
  const snap = kit.snap();
  const log = kit.take();
  let started = null;
  if (way === 'lift') started = o.start();
  // Back to a rover on the station with nothing on.
  if (way === 'travel') {
    Z.ctx.events.emit('ui:travel', { id: 'horizon' });
    await kit.until(() => Z.state().world === 'blackhole' && !Z.state().transit, ms);
    await kit.sleep(800);
  } else if (way === 'dive') {
    Z.ctx.rover.respawn();
    await kit.sleep(800);
  } else if (way === 'float') {
    Z.ctx.rover.setWeightless(null);
    await kit.home();
  } else if (way !== 'launch') {
    await kit.home();
  }
  return { snap, log, started };
}

/** Check 10: the Moon, and the black hole taken down with nothing left behind. */
async function pageUnload({ ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  kit.idle();
  const went = await Promise.race([Z.teleport('landing'), kit.sleep(ms).then(() => 'timeout')]);
  if (went !== true) return { error: `the Moon could not be reached (${went})` };
  await kit.until(() => Z.state().world === 'moon' && !Z.state().loading, ms);
  await kit.sleep(1500);
  const report = Z.unload('blackhole');
  return { ok: report.ok, left: report.left };
}

/** Check 11: get an offer listed on open disc: a run started and cancelled at GO, the rover moved clear of every pad. `which`: 'orbit' or 'dive'. */
async function pageOffer({ which }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const dive = Z.systems['blackhole:dive'].debug;
  kit.idle();
  if (which === 'orbit') {
    if (!(await kit.go())) return { error: 'the orbit would not start' };
  } else {
    dive.start();
    if (!(await kit.until(() => dive.phase === 'approach', 8000))) return { error: 'the dive never began' };
  }
  Z.ctx.activities.cancel('checked');
  // Open disc, well clear of the pier, the pads and the clocks.
  const c = Z.ctx.worlds.current.center;
  const a = (205 * Math.PI) / 180;
  await Z.teleport({ x: c[0] + Math.sin(a) * 130, z: c[1] - Math.cos(a) * 130, heading: 0 });
  const listed = await kit.until(() => (which === 'orbit' ? o.again : dive.again), 3000);
  return { listed, orbit: o.again, dive: dive.again };
}

/** Check 11: with an offer listed, do `act`, and say what both offers are at once and a little later. */
async function pageOfferThen({ act }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const dive = Z.systems['blackhole:dive'].debug;
  const rover = Z.ctx.rover;
  const from = kit.where();
  const out = {};
  if (act === 'orbit') {
    out.started = o.start();
    out.atOnce = { orbit: o.again, dive: dive.again };
    await kit.sleep(300);
    Z.ctx.activities.cancel('checked');
  } else if (act === 'dive') {
    dive.start();
    out.atOnce = { orbit: o.again, dive: dive.again };
    await kit.sleep(300);
    Z.ctx.activities.cancel('checked');
  } else if (act === 'float') {
    rover.setWeightless({});
    await kit.frame();
    await kit.frame();
    out.atOnce = { orbit: o.again, dive: dive.again };
    out.started = o.start();
    await kit.sleep(300);
    const w = kit.where();
    out.moved = Math.hypot(w.x - from.x, w.z - from.z);
    out.phase = o.phase;
    rover.setWeightless(null);
    await kit.sleep(1200);
    out.after = { orbit: o.again, dive: dive.again };
  }
  await kit.home();
  return out;
}

/** Check 11: the wormhole's far mouth with "Orbit again" listed: nothing in focus in the throat, and the passage ends on Saturn. */
async function pageThroat({ ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const system = Z.systems['blackhole:wormhole'];
  if (!system) return { skipped: 'no system "blackhole:wormhole"' };
  const b = system.debug;
  // The far mouth sleeps until Saturn has been visited.
  if (!b.open) {
    kit.idle();
    const went = await Promise.race([Z.teleport('ringside'), kit.sleep(ms).then(() => 'timeout')]);
    if (went !== true) return { skipped: `Saturn could not be reached (${went})` };
    await kit.sleep(800);
    await Z.teleport('horizon');
    await kit.until(() => Z.state().world === 'blackhole' && !Z.state().loading, ms);
    if (!(await kit.until(() => b.open, 6000))) return { skipped: `the far mouth is not open (${b.why})` };
  }
  return { open: true, again: o.again };
}
async function pageThroatIn({ ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const b = Z.systems['blackhole:wormhole'].debug;
  const listed = o.again;
  kit.idle();
  if (!b.play()) return { error: `the mouth would not take the rover (open ${b.open}, why ${b.why})`, listed };
  const taken = await kit.until(() => b.pass.playing, 5000);
  const throat = await kit.until(() => b.pass.phase === 'throat' || !b.pass.playing, 8000);
  await kit.frame();
  const inThroat = { phase: b.pass.phase, weightless: Z.ctx.rover.weightless, again: o.again, focused: Z.state().focused };
  // Thrust ahead hurries the passage.
  Z.drive({ throttle: 1, steer: 0, brake: false, boost: false, hop: false });
  const saturn = await kit.until(() => Z.state().world === 'saturn' && !b.pass.playing, ms);
  kit.idle();
  return { listed, taken, throat, inThroat, saturn, world: Z.state().world, started: o.start() };
}

/**
 * Check 12: one frame from above, the game paused and stepped by hand (the promise of a step
 * is settled inside the frame that drew it, so what is read off the canvas straight after it
 * is that frame), and the pixels along a spoke across the ring, on the far side of the hole
 * from the rover. Leaves the game paused and the view in place, for a picture: `pageRingDone`.
 */
async function pageRing() {
  const kit = window.__ob;
  const Z = window.__zemanister;
  const o = kit.o();
  const c = Z.ctx.worlds.current.center;
  Z.look({ x: c[0], y: 220, z: c[1] + 0.5 }, { x: c[0], y: 0, z: c[1] });
  await kit.frame();
  await kit.frame();
  Z.ctx.events.emit('pause', { paused: true });
  if (!Z.ctx.state.paused) return { error: 'the game would not pause' };
  await Z.step(1);
  // Nothing is awaited from here to the last pixel.
  const ring = { radius: o.ring.radius, half: o.ring.half, strength: o.ring.strength, near: o.ring.near };
  const w = kit.where();
  const speed = o.run.speed;
  const limit = o.limit(speed);
  const a = (((w.bearing + 180) % 360) * Math.PI) / 180;
  const { renderer } = Z.ctx;
  renderer.setRenderTarget(null);
  const gl = renderer.getContext();
  const px = new Uint8Array(4);
  const samples = [];
  for (let d = -8; d <= 8.001; d += 0.25) {
    const r = ring.radius + d;
    const p = kit.project({ x: c[0] + Math.sin(a) * r, y: 0, z: c[1] - Math.cos(a) * r });
    if (!p.inside) continue;
    gl.readPixels(Math.round(((p.x + 1) / 2) * gl.drawingBufferWidth), Math.round(((p.y + 1) / 2) * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    samples.push({ d, r: px[0], g: px[1], b: px[2] });
  }
  const lens = Z.systems['blackhole:lens'];
  return { ring, speed, limit, margin: o.run.margin, rover: w.r, samples, lensed: Boolean(Z.systems['blackhole:disc'] && Z.systems['blackhole:disc'].lensed), lens: Boolean(lens) };
}
function pageRingDone() {
  const Z = window.__zemanister;
  if (Z.ctx.state.paused) Z.ctx.events.emit('pause', { paused: false });
  Z.look();
}

/**
 * Check 14: where the run panel, its parts, the readout and the touch controls are on the
 * screen. `wait`: first wait, two seconds at the most, until the status line holds this text.
 * The status is clamped to two rows with an ellipsis (activity.css), so its box is never
 * taller than two rows whatever it says: what tells that a line was cut is what its text
 * `needs` against the `box` it has. `needs` is the taller of the element's own scroll height
 * and the height of a copy of it, as wide and not clamped, laid out beside it and taken away
 * again (a clamp that hides its further rows from the scroll height is still found out).
 */
async function pagePhone(wait) {
  const kit = window.__ob;
  const line = document.querySelector('.run-status');
  if (wait) await kit.until(() => line !== null && line.textContent.includes(wait), 2000);
  const controls = [...document.querySelectorAll('.touch-stick, .touch-btn')]
    .filter((el) => !el.classList.contains('touch-btn--hidden'))
    .map((el) => ({ style: getComputedStyle(el), box: el.getBoundingClientRect() }))
    .filter(({ style, box }) => style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0);
  const status = kit.box('.run-status');
  if (status !== null) {
    const probe = line.cloneNode(true);
    probe.style.cssText = `position:absolute;visibility:hidden;display:block;overflow:visible;-webkit-line-clamp:none;line-clamp:none;width:${line.getBoundingClientRect().width}px`;
    line.parentNode.appendChild(probe);
    const free = probe.getBoundingClientRect().height;
    probe.remove();
    status.box = line.clientHeight;
    status.needs = Math.max(line.scrollHeight, free);
    status.clipped = status.needs > status.box + 1;
  }
  return {
    run: kit.box('.run'),
    figure: kit.box('.run-figure'),
    unit: kit.box('.run-unit'),
    left: kit.box('.run-left'),
    status,
    readout: kit.box('.readout'),
    controls: controls.length,
    controlsTop: controls.length ? Math.min(...controls.map(({ box }) => box.top)) : null,
    view: { width: window.innerWidth, height: window.innerHeight },
    state: document.querySelector('.run') ? document.querySelector('.run').dataset.state : null,
  };
}

/** Check 16: the rest the rig holds, the lens and the camera's elevation about the rover, now. */
function pageRig() {
  const Z = window.__zemanister;
  const rig = Z.ctx.cameraRig;
  const cam = Z.ctx.camera.position;
  const p = Z.ctx.rover.position;
  return {
    pitch: rig.rest.pitch,
    fov: Z.ctx.camera.fov,
    elevation: (Math.atan2(cam.y - p.y, Math.hypot(cam.x - p.x, cam.z - p.z)) * 180) / Math.PI,
    asked: window.__ob.o().rest,
  };
}

/** Check 17: the time left as the panel shows it. */
function pageClock() {
  const kit = window.__ob;
  const panel = document.querySelector('.run');
  const left = kit.box('.run-left');
  const run = kit.o().run;
  const activity = window.__zemanister.state().activity;
  return {
    text: left ? left.text : null,
    shown: left !== null,
    ending: Boolean(panel && panel.classList.contains('is-ending')),
    state: panel ? panel.dataset.state : null,
    time: run.time,
    activity: activity ? activity.id : null,
    phase: activity ? activity.phase : null,
  };
}

/** Check 17: another run of this world, started and seen to its GO. `which`: 'dive' or 'dock'. */
async function pageOther({ which, ms }) {
  const kit = window.__ob;
  const Z = window.__zemanister;
  kit.idle();
  if (which === 'dock') {
    const site = Z.ctx.worlds.site('blackhole:dock');
    if (site) await Promise.race([site.ensure(), kit.sleep(ms)]);
    if (!Z.systems['blackhole:dock']) return { error: 'no system "blackhole:dock"' };
    if (!Z.systems['blackhole:dock'].debug.start()) return { error: 'the dock would not cast off' };
  } else {
    Z.systems['blackhole:dive'].debug.start();
  }
  const running = await kit.until(() => {
    const activity = Z.state().activity;
    return activity !== null && activity.phase === 'running';
  }, 8000);
  await kit.sleep(400);
  return { running };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('orbit.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`orbit.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('orbit.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', CHECKS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!CHECKS.includes(name)) {
    console.error(`orbit.mjs: unknown check "${name}" (${CHECKS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`orbit.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('orbit.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
/** What `debug.tune` is given on every page (null: the constants), and the stick's gains. */
const tune = {};
for (const name of ['grip', 'bite', 'jet']) {
  const value = arg(name, null);
  if (value === null) continue;
  if (!Number.isFinite(Number(value))) {
    console.error(`orbit.mjs: --${name} takes a number`);
    process.exit(2);
  }
  tune[name] = Number(value);
}
const tuned = Object.keys(tune).length > 0 ? tune : null;
const gains = {};
for (const name of ['k1', 'k2']) {
  const value = arg(name, null);
  if (value !== null && Number.isFinite(Number(value))) gains[name] = Number(value);
}

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A promise that must settle in `ms`, or the script has failed. */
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

const checks = [];
const messages = [];
const record = {};
let exitCode = 0;
/** One expectation: `ok` null is "reported, not judged". */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  // (A name as long as its column still stands clear of what follows it.)
  console.log(`  ${mark}  ${name.length < 36 ? name.padEnd(36) : `${name}  `}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};
const keep = (group, name, value) => {
  record[group] = record[group] || {};
  record[group][name] = value;
};

console.log('[orbit] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what is said and what the physics does, not GPU time.');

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

/** A page of its own, with storage of its own, at the black hole's station. */
async function open(params = {}, opts = {}) {
  const context = await browser.newContext(
    opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 },
  );
  await context.addInitScript(installKit);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  const base = { autostart: '1', mute: '1', rocket: '3', q: tier, companion: '0', zone: 'horizon', meteors: '0', mark: '0' };
  for (const [key, value] of Object.entries({ ...base, ...params })) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The rover at the black hole and the orbit built there (or the script has failed: nothing can be checked). What law is in force comes back. */
async function ready(page, opts = {}) {
  const orbit = opts.orbit !== false;
  const got = await within(page.evaluate(pageReady, { ms: timeout, tune: orbit ? tuned : null, gains, orbit }), timeout + 40000, 'arriving at the black hole');
  if (got.error) throw new Error(got.error);
  return got;
}

/** The numbers written in the proposal hold only for the constants: with another law in force they are reported. */
const plain = (info) => Math.abs(info.law.grip - 0.3) < 1e-9 && Math.abs(info.law.bite - 1) < 1e-9 && Math.abs(info.law.jet - 6) < 1e-9;

/** In from the mark at 3 m/s to `goal` metres. */
const inTo = (goal, extra = {}) => ({ name: 'in', target: goal, ramp: 3, seconds: Math.max(6, (96 - goal) / 3 + 8), stop: { below: goal + 0.75 }, ...extra });
const seconds = (phases) => phases.reduce((sum, phase) => sum + phase.seconds, 0);
/** The stick: a run started (unless `start: false`) and the phases driven. */
async function stick(page, phases, opts = {}) {
  const got = await within(page.evaluate(pageStick, { phases, start: opts.start !== false, keep: opts.keep === true, home: opts.home === true }), (seconds(phases) + 40) * 1000, opts.what || 'a stick run');
  if (got.error) throw new Error(`${opts.what || 'a stick run'}: ${got.error}`);
  return got;
}
const home = (page) => page.evaluate(() => window.__ob.home());
const said = (log, type) => log.filter((entry) => entry.type === type);
const range = (res) => `${num(res.least, 1)} to ${num(res.most, 1)} m`;

/**
 * THE KEYBOARD. A run is started, the throttle key held, and every `press` seconds the law is
 * read in the page and spent in a whole press of the left key, of the right key, or of
 * neither. `hold`: seconds to hold the goal once the rover is within a metre of it; `whole`:
 * to the run's own end. `boost`: the boost key with a full tank, held until it is empty.
 */
async function keyboard(page, { goal, press, hold, whole, boost }) {
  const went = await page.evaluate(async () => {
    const kit = window.__ob;
    kit.take();
    const ok = await kit.go();
    kit.hands();
    return ok;
  });
  if (!went) throw new Error('the keyboard run: start() was refused, or GO never came');
  const down = new Set();
  const set = async (key, on) => {
    if (on && !down.has(key)) {
      down.add(key);
      await page.keyboard.down(key);
    } else if (!on && down.has(key)) {
      down.delete(key);
      await page.keyboard.up(key);
    }
  };
  const res = { goal, press, ended: 'time', least: null, most: null, slips: 0, time: 0, orbits: 0, boosts: 0, arrived: false, presses: 0 };
  await set('KeyW', true);
  const began = Date.now();
  let arrivedAt = 0;
  let spent = 0;
  let boosting = false;
  let n = 0;
  try {
    for (;;) {
      const elapsed = (Date.now() - began) / 1000;
      // In from the mark at 3 m/s, then held.
      const target = Math.max(goal, PLACE.mark - 3 * elapsed);
      const s = await page.evaluate(pageKeys, { target });
      res.slips = s.slips;
      res.time = s.time;
      res.orbits = s.orbits;
      if (!s.inRun) {
        res.ended = s.falling ? 'fall' : 'over';
        break;
      }
      if (!res.arrived && s.r <= goal + 1) {
        res.arrived = true;
        arrivedAt = Date.now();
      }
      if (res.arrived) {
        res.least = res.least === null ? s.r : Math.min(res.least, s.r);
        res.most = res.most === null ? s.r : Math.max(res.most, s.r);
        if (!whole && (Date.now() - arrivedAt) / 1000 >= hold) break;
      }
      if (elapsed > 75) break;
      // What the law asks for is spent in whole presses.
      spent = Math.max(-1.5, Math.min(1.5, spent + s.c));
      let want = 0;
      if (spent >= 0.5) {
        want = 1;
        spent -= 1;
      } else if (spent <= -0.5) {
        want = -1;
        spent += 1;
      }
      if (want !== 0) res.presses++;
      // Inward is a left turn with the hole on the left.
      const left = want * s.side > 0;
      await set('KeyA', want !== 0 && left);
      await set('KeyD', want !== 0 && !left);
      if (boost) {
        if (!boosting && s.energy >= 0.999) {
          boosting = true;
          res.boosts++;
        } else if (boosting && s.energy <= 0.02) {
          boosting = false;
        }
        await set('ShiftLeft', boosting);
      }
      n++;
      const wait = began + n * press * 1000 - Date.now();
      if (wait > 0) await sleep(wait);
    }
  } finally {
    for (const key of [...down]) await set(key, false);
  }
  const after = await page.evaluate(() => {
    const kit = window.__ob;
    kit.idle();
    return { log: kit.take(), snap: kit.snap() };
  });
  res.log = after.log;
  res.snap = after.snap;
  return res;
}
const keyLine = (res) =>
  `${res.arrived ? `held ${num(res.least, 1)} to ${num(res.most, 1)} m` : 'never reached its circle'}, ${res.slips} slip(s), ${res.ended === 'fall' ? `FELL IN ${num(res.time, 1)} s into the run` : res.ended === 'over' ? `the run ended at ${num(res.time, 1)} s` : 'still on'}${res.boosts ? `, ${res.boosts} boost(s)` : ''}, ${res.presses} presses, ${num(res.orbits)} orbits`;

try {
  /* ------------------------------------------------------------------- 1 */
  if (only.includes('1')) {
    console.log('\n1  built, idle and cheap');
    const bare = await open({ skip: 'blackhole:orbit' });
    await ready(bare.page, { orbit: false });
    const without = await bare.page.evaluate(pageView, { place: PLACE, mark: false });
    const withoutRun = await bare.page.evaluate(pageView, { place: PLACE, mark: true });
    await bare.context.close();
    const { context, page } = await open();
    const info = await ready(page);
    const idleView = await page.evaluate(pageView, { place: PLACE, mark: false });
    const post = await page.evaluate(pageSignpost);
    const got = await within(page.evaluate(pageIdle), 30000, 'the first run');
    const runView = await page.evaluate(pageView, { place: PLACE, mark: false });
    const after = await page.evaluate(() => window.__ob.programs());
    await home(page);
    const second = await within(page.evaluate(pageSecond), 30000, 'the second run');
    const high = tier === 'high';
    const calls = idleView.calls - without.calls;
    const triangles = idleView.triangles - without.triangles;
    const runCalls = runView.calls - withoutRun.calls;
    keep('1', 'views', { without, withoutRun, idleView, runView });
    keep('1', 'signpost', post);
    add('1', 'idle', got.idle.phase === 'idle' && got.idle.strength === 0 && got.idle.gripNow === 1 && got.idle.jet === 0 && !got.idle.again && got.padIdle === true, `phase ${got.idle.phase}, ring ${got.idle.strength}, grip ${got.idle.gripNow}, push ${got.idle.jet}, the pad ${got.padIdle ? 'in play' : 'NOT in play'}`);
    add('1', 'the pad, from the pier', high ? calls <= CHEAP.calls && triangles <= CHEAP.triangles : null, `${calls >= 0 ? '+' : ''}${calls} draw calls (${idleView.calls} against ${without.calls}; limit +${CHEAP.calls}), ${triangles >= 0 ? '+' : ''}${triangles} triangles (limit +${CHEAP.triangles})`);
    add('1', 'with a run on', high && got.went ? runCalls <= CHEAP.calls : null, got.went ? `${runCalls >= 0 ? '+' : ''}${runCalls} draw calls against the same view with the rover on the mark and no orbit built (none is expected: the pad is not drawn in a run; the plan's limit is +${CHEAP.calls}; a kept ghost is two more, and none is kept on a fresh page)` : 'the run would not start');
    add('1', 'the pad out of play in a run', got.went ? got.padRun === false : null, got.went ? `2.5 s after GO its prompt is ${got.padRun ? 'STILL listed' : 'not listed'} (it reaches 1.6 m into the course)` : 'the run would not start');
    // The fingerpost at the pier's head: four boards, the third to the orbit's pad by the orbit's own title (a heading as src/world/props.ts `headingTo` makes it).
    const third = post.head !== null && post.head.boards.length === 4 ? post.head.boards[2] : null;
    const toPad = post.head !== null ? Math.atan2(-(post.pad[0] - post.head.x), -(post.pad[1] - post.head.z)) : null;
    add('1', 'the pier-head signpost', third !== null && post.title !== null && third.text === post.title && Math.abs(third.direction - toPad) <= 1e-6, post.head !== null ? `${post.head.boards.length} boards (to be 4): ${post.head.boards.map((board) => `"${board.text}"`).join(', ')}; the third is to read "${post.title}" and point ${num(toPad, 4)} rad, at the orbit's pad${third !== null ? `: it points ${num(third.direction, 4)}` : ''}` : 'the pier shows no signpost (no system "blackhole:pier", or it has no debug)');
    // The programs: what the first run linked, when, and whose. A run that keeps a ghost has the
    // ghost's one object built at its first count (src/core/ghosts.ts: drawn tiny for eight
    // frames, so that its program is linked while the rover is held and no run links it under
    // way). So: none from GO on, none in the count that the ghost is not drawn with, and none
    // at all by a second run.
    const fresh = (from, to) => to.filter((id) => !from.includes(id));
    const inCount = fresh(got.before, got.atGo);
    const underWay = [...fresh(got.atGo, got.during), ...fresh(got.during, after)];
    const strangers = inCount.filter((id) => !got.ghost.includes(id));
    keep('1', 'programs', { before: got.before.length, atGo: got.atGo.length, during: got.during.length, after: after.length, inCount, underWay, ghost: got.ghost, second });
    add(
      '1',
      'no program linked by a run',
      got.went ? underWay.length === 0 && strangers.length === 0 && (!second.went || second.linked === 0) : null,
      got.went
        ? `${got.before.length} programs before the first run, ${got.atGo.length} at GO, ${got.during.length} 2.5 s on, ${after.length} after: ${inCount.length} linked in the count${inCount.length === 0 ? '' : strangers.length === 0 ? " (the ghost's own: a run that keeps a ghost has it built at its first count, so that no run links it under way)" : ` (${strangers.length} of them NOT the ghost's)`}, ${underWay.length} from GO on; ${second.went ? `a second run linked ${second.linked}` : 'a second run would not start: not judged'}`
        : 'the run would not start',
    );
    add('1', 'nothing failed to build', info.failures.length === 0, info.failures.length === 0 ? 'no failures' : `failures: ${info.failures.join(', ')}`);
    await context.close();
  }

  /* ------------------------------------------------------------------- 2 */
  if (only.includes('2')) {
    console.log('\n2  the law');
    const { context, page } = await open();
    const info = await ready(page);
    const law = await page.evaluate(pageLaw);
    keep('2', 'law', law);
    const written = plain(info);
    for (const [r, want] of WRITTEN.need) {
      const got = law.need.find((entry) => entry[0] === r)[1];
      add('2', `need(${r})`, written ? Math.abs(got - want) <= 0.1 : null, `${num(got)} m/s (written: ${want} ± 0.1)`);
    }
    for (const [v, want] of WRITTEN.limit) {
      const got = law.limit.find((entry) => entry[0] === v)[1];
      add('2', `limit(${v})`, written ? Math.abs(got - want) <= 0.3 : null, `${num(got)} m (written: ${want} ± 0.3)`);
    }
    add('2', 'the law is the pull', law.worst === null ? null : law.worst <= 0.02, law.worst === null ? 'no tide to ask for the pull' : `need(r) is sqrt(r x (pull - ${num(law.law.hold)})) to ${num(law.worst, 4)} m/s from 34 to 100 m, by the pull the tide's own debug gives`);
    add('2', 'limit is its other way about', law.inverse <= 0.15, `need(limit(v)) is v to ${num(law.inverse, 3)} m/s`);
    add('2', 'need never rises with the radius', law.rises === 0, `${law.rises} rise(s) from 34 to 100 m`);
    add('2', 'the status fits', law.longest > 0 && law.longest <= 60, `the longest line is ${law.longest} characters (limit 60)`);
    await context.close();
  }

  /* ------------------------------------------------------------------- 3 */
  if (only.includes('3')) {
    console.log('\n3  start');
    const { context, page } = await open();
    const info = await ready(page);
    const got = await within(page.evaluate(pageStart), 40000, 'the start');
    keep('3', 'start', got);
    add('3', 'started', got.started === true && got.first.phase === 'countdown' && got.first.activity !== null && got.first.activity.id === 'blackhole.orbit', `start() ${got.started}, phase ${got.first.phase}, activity ${got.first.activity ? got.first.activity.id : 'none'}`);
    add('3', 'on the mark, held', got.off <= 0.05 && got.turned <= 1 && got.first.held === true, `${num(got.off, 3)} m from the mark (limit 0.05), heading ${num(got.turned, 2)}° off (limit 1), held ${got.first.held}`);
    add('3', 'not twice in one count', got.again === false, `a second start() in the count answered ${got.again}`);
    add('3', 'GO', got.go === true && Math.abs(got.count - 3) <= 0.5 && got.atGo.held === false, `phase 'orbit' after ${num(got.count)} s (3 ± 0.5), held ${got.atGo.held}`);
    add('3', 'slick from GO', Math.abs(got.atGo.gripNow - got.grip) < 1e-9, `the rover was told a grip of ${got.atGo.gripNow} (the law's is ${got.grip})`);
    add('3', 'the ring comes up', got.ringUp === null ? null : got.ringUp === true && got.ringIn <= 0.6, got.ringUp === null ? 'there is no disc to draw it' : `whole ${num(got.ringIn)} s after GO (limit 0.5 and a frame)`);
    add('3', 'five seconds hands off', got.moved < 0.5 && got.marginLeast > 0 && got.slipped === false, `moved ${num(got.moved)} m (limit 0.5), least margin ${num(got.marginLeast, 1)} m, slipping ${got.slipped}`);
    add('3', 'the pad is out of play', got.padBefore === true && got.first.pad === false && got.atGo.pad === false && got.last.pad === false && got.padAfter === true, `its prompt was listed ${got.padBefore} before the start, ${got.first.pad} in the count, ${got.atGo.pad} at GO, ${got.last.pad} five seconds on, and ${got.padAfter} again once a placement had ended the run`);
    console.log(`  --    the law in force                    grip ${info.law.grip}, bite ${info.law.bite}, push ${info.law.jet}: holds ${num(info.law.hold)} m/s², flat out to ${num(info.limitTop, 1)} m, on boost to ${num(info.limitBoost, 1)} m`);
    await context.close();
  }

  /* ------------------------------------------------------------------ 5a */
  if (only.includes('5a')) {
    console.log('\n5a the tyres: one budget (before anything is tuned)');
    const { context, page } = await open();
    const info = await ready(page);
    const L = info.limitTop;
    const circle = L + 4.5;
    // (i) The flat-out limit: the stick holds a circle, then lets its target down 0.2 m/s.
    const down = { name: 'down', target: L - 5, ramp: 0.2, seconds: 50, stop: { slideIn: 0.6 } };
    const first = await stick(page, [inTo(circle), { name: 'hold', target: circle, seconds: 5 }, down], { home: true, what: '5a (i)' });
    const slid = first.results[first.results.length - 1];
    keep('5a', 'limit', first.results);
    if (slid.name !== 'down' || slid.why !== 'slide') {
      add('5a', '(i) the flat-out limit', false, `the rover never slid 0.6 m/s inward: the run ended "${slid.ended}" in "${slid.name}" at ${num(slid.at.r, 1)} m`);
    } else {
      const pull = await page.evaluate(pagePull, { radius: slid.at.r });
      const reckoned = info.law.hold / info.law.bite;
      const bite = pull === null ? null : (pull - (slid.at.round * slid.at.round) / slid.at.r) / reckoned;
      add('5a', '(i) the flat-out limit', Math.abs(slid.at.r - L) <= 1, `first slid 0.6 m/s inward at ${num(slid.at.r, 1)} m doing ${num(slid.at.round, 1)} m/s round the hole; limit(${info.top}) is ${num(L, 1)} m (within 1 m)`);
      console.log(`  --    bite                                ${bite === null ? 'no tide to ask for the pull' : `ORBIT.bite is to be ${num(bite, 2)} (it is ${info.law.bite}): (pull(r) - v²/r) / ${num(reckoned, 1)}`}`);
      keep('5a', 'bite', bite);
    }
    // (ii) Boost in a slide, with the push off and on.
    const gain = {};
    for (const jet of [0, info.law.jet]) {
      await page.evaluate((value) => window.__ob.o().tune({ jet: value }), jet);
      for (const slide of [0.3, 0.8, 1.5]) {
        const got = await stick(page, [inTo(circle), { name: 'hold', target: circle, seconds: 3 }, { ...down, stop: { slideIn: slide } }, { name: 'boost', seconds: 2, boost: 'hold' }], { home: true, what: `5a (ii) slide ${slide}` });
        const last = got.results[got.results.length - 1];
        const key = `${jet}:${slide}`;
        gain[key] = last.name === 'boost' ? { half: last.along[1] === null ? null : last.along[1] - last.along[0], two: last.along[2] - last.along[0], ended: last.ended, push: last.jetMost } : null;
        const g = gain[key];
        console.log(`  --    (ii) push ${jet}, slide ${slide} m/s`.padEnd(44) + (g ? `the nose gained ${num(g.half)} m/s in 0.5 s (${g.half === null ? '?' : num(g.half / 0.5, 1)} m/s²) and ${num(g.two)} m/s in ${g.ended === 'time' ? '2 s' : `the ${num(last.seconds, 1)} s before the run ended (${g.ended})`}; the run pushed ${num(g.push, 1)} m/s² at the most` : `the slide was never reached: the run ended "${last.ended}" in "${last.name}"`));
      }
    }
    await page.evaluate((value) => window.__ob.o().tune({ jet: value }), info.law.jet);
    keep('5a', 'boost in a slide', gain);
    const bare = gain['0:0.8'];
    console.log(`  --    jet                                 ${bare && bare.half !== null ? (bare.half / 0.5 >= 6 ? 'with no push the boost gives 6 m/s² or more in a slide of 0.8 m/s: ORBIT.jet is to be 0' : `with no push the boost gives ${num(bare.half / 0.5, 1)} m/s² in a slide of 0.8 m/s (under 6): the push stays; check 6 says whether 6 is enough`) : 'not measured'}`);
    // (iii) The hold while the engine pulls.
    const pressed = await stick(page, [inTo(L + 5), { name: 'hold', target: L + 5, seconds: 5 }, { name: 'boost pressed', target: L + 5, seconds: 2, boost: 'hold' }], { home: true, what: '5a (iii)' });
    const twitch = pressed.results[pressed.results.length - 1];
    console.log(`  --    (iii) a boost on a held circle      the largest slide inward in 2 s was ${num(twitch.slideIn)} m/s (replica: 0.36), the radius ${range(twitch)}`);
    keep('5a', 'boost pressed', pressed.results);
    await context.close();
  }

  /* ------------------------------------------------------------------- 4 */
  if (only.includes('4')) {
    console.log('\n4  held by going round, lost by slowing');
    const { context, page } = await open();
    const info = await ready(page);
    const L = info.limitTop;
    const circle = L + 4.5;
    // (a) The stick.
    const a = await stick(page, [inTo(circle), { name: 'hold', target: circle, seconds: 20, settle: 2 }], { home: true, what: '4a' });
    const held = a.results[a.results.length - 1];
    keep('4', 'stick', a.results);
    add('4', '(a) the stick holds a circle', held.name === 'hold' && held.ended === 'time' && Math.abs(held.least - circle) < 3 && Math.abs(held.most - circle) < 3 && held.slips === 0, held.name === 'hold' ? `${range(held)} for ${num(held.seconds, 0)} s round ${num(circle, 1)} m (within 3), ${held.slips} slip(s), ended "${held.ended}", the largest slide inward ${num(held.slideIn)} m/s` : `never reached ${num(circle, 1)} m: ended "${held.ended}" in "${held.name}"`);
    // (b) The keyboard.
    const keys = {};
    for (const press of [0.1, 0.2]) {
      for (const [label, goal] of [['5 m out', L + 5], ['8.5 m out', L + 8.5]]) {
        const res = await keyboard(page, { goal, press, hold: 30, boost: false });
        await home(page);
        keys[`${press}:${label}`] = res;
        const rule = press === 0.2 && label === '8.5 m out';
        const holds = res.arrived && res.ended === 'time' && res.slips === 0 && Math.abs(res.least - goal) <= 3 && Math.abs(res.most - goal) <= 3;
        add('4', `(b) keys ${num(press)} s, ${label}`, rule ? holds : null, `${keyLine(res)}${rule ? (holds ? `: THE RULE holds, a grip of ${info.law.grip} stands` : `: THE RULE FAILS at a grip of ${info.law.grip}. Run this check again with --grip 0.4; if it holds ${num(8.5, 1)} m outside the limit there, ORBIT.grip is 0.4 with the medals 2.8 / 2.6 / 1.8; if not, the silver run and the marks move out to what it does hold, and the owner is told`) : ''}`);
      }
    }
    for (const press of [0.1, 0.2]) {
      const res = await keyboard(page, { goal: L + 8.5, press, hold: 30, boost: true });
      await home(page);
      keys[`${press}:boost`] = res;
      add('4', `(b) keys ${num(press)} s, 8.5 m out, boost`, null, keyLine(res));
    }
    keep('4', 'keyboard', keys);
    // (c) Lost by slowing: the same circle at 8 m/s, in a run and with no run on.
    const slow = await stick(page, [inTo(circle), { name: 'hold', target: circle, seconds: 4 }, { name: 'slow', target: circle, speed: 8, seconds: 8 }], { home: true, what: '4c in a run' });
    const lost = slow.results[slow.results.length - 1];
    keep('4', 'slow in a run', slow.results);
    add('4', '(c) lost at 8 m/s in a run', lost.name === 'slow' && lost.slipped && lost.inward > 0.5 && lost.least < L + 1.5, lost.name === 'slow' ? `slipping ${lost.slipped}, moved inward at up to ${num(lost.inward)} m/s (over 0.5), down to ${num(lost.least, 1)} m (under ${num(L + 1.5, 1)}) in ${num(lost.seconds, 1)} s; ended "${lost.ended}"` : `never reached ${num(circle, 1)} m`);
    const tangent = Math.PI / 2 - (PLACE.bearing * Math.PI) / 180;
    await page.evaluate(
      async ({ place, r, heading }) => {
        const Z = window.__zemanister;
        const c = Z.ctx.worlds.current.center;
        const a = (place.bearing * Math.PI) / 180;
        window.__ob.idle();
        await Z.teleport({ x: c[0] + Math.sin(a) * r, z: c[1] - Math.cos(a) * r, heading });
        await window.__ob.sleep(800);
      },
      { place: PLACE, r: circle, heading: tangent },
    );
    const free = await stick(page, [{ name: 'no run', target: circle, from: circle, speed: 8, seconds: 14, settle: 4, run: false }], { start: false, home: true, what: '4c with no run' });
    const kept = free.results[0];
    keep('4', 'slow with no run', free.results);
    add('4', '(c) held at 8 m/s with no run', Math.abs(kept.least - circle) <= 1 && Math.abs(kept.most - circle) <= 1, `${range(kept)} for 10 s round ${num(circle, 1)} m (within 1): on the world's own tyres the same driver holds the same circle`);
    await context.close();
  }

  /* ------------------------------------------------------------- 5b, 5c */
  if (only.includes('5b') || only.includes('5c')) {
    const { context, page } = await open();
    const info = await ready(page);
    if (only.includes('5b')) {
      console.log('\n5b the table below flat out (reported)');
      for (const goal of [60, 65]) {
        const got = await stick(page, [inTo(goal), { name: 'hold', target: goal, seconds: 5 }, { name: 'coast', target: goal, throttle: 'off', seconds: 14, stop: { slideIn: 0.6 } }], { home: true, what: `5b from ${goal} m` });
        const coast = got.results[got.results.length - 1];
        keep('5b', `from ${goal}`, got.results);
        if (coast.name !== 'coast' || coast.why !== 'slide') {
          console.log(`  --    coasting from ${goal} m`.padEnd(44) + `never slid 0.6 m/s inward (ended "${coast.ended}" in "${coast.name}" at ${num(coast.at.r, 1)} m doing ${num(coast.at.round, 1)} m/s)`);
        } else {
          const off = Math.abs(coast.at.round - coast.at.need);
          console.log(`  --    coasting from ${goal} m`.padEnd(44) + `first slid at ${num(coast.at.round, 1)} m/s round the hole, ${num(coast.at.r, 1)} m out, where need is ${num(coast.at.need, 1)} m/s: ${num(off, 1)} m/s apart (${off <= 1 ? 'within' : 'NOT within'} 1)`);
        }
      }
    }
    if (only.includes('5c')) {
      console.log('\n5c a stopped rover');
      // To a stand inside the ring, the one way the tyres allow there: nose to the hole at a
      // creep, then braked along its nose, where the brake has the tyres' one budget to itself.
      // The brake goes on at 67.5 m, from a creep of 1 to 1.5 m/s: the stand is then some 66 m
      // out (65.9 to 66.9 m, reckoned for a brake that gives 5.6 to 9 m/s²), inside the ring of
      // a rover at rest (68 to 70 m, by the bite in force) and well outside the 63 m at which
      // the reverse of a held brake no longer beats the pull. Reckoned, not driven.
      const got = await stick(
        page,
        [
          { name: 'nose in', nose: 'in', creep: 3, seconds: 20, stop: { below: 73 } },
          { name: 'creep', nose: 'in', creep: 1, seconds: 14, stop: { below: 67.5 } },
          { name: 'brake', nose: 'in', creep: 0, seconds: 14, stop: { still: 0.5 } },
        ],
        { what: '5c' },
      );
      const brake = got.results[got.results.length - 1];
      keep('5c', 'brake', got.results);
      if (brake.name !== 'brake' || brake.why !== 'still') {
        add('5c', 'it comes to a stand', false, `nose to the hole and braked along its nose, the rover never stood: ended "${brake.ended}" in "${brake.name}" at ${num(brake.at.r, 1)} m doing ${num(brake.at.along, 1)} m/s along its nose`);
      } else {
        const stood = await within(page.evaluate(pageStand, { seconds: 5 }), 20000, 'the stand');
        keep('5c', 'stand', stood);
        add('5c', 'it comes to a stand', true, `nose to the hole and braked along its nose from ${num(brake.most, 1)} m, it stood at ${num(stood.r, 1)} m, ${num(brake.seconds, 1)} s after the brake went on`);
        const judged = stood.r > PARKED && stood.stillOn;
        add('5c', 'where it stands, it stays', judged ? stood.radialMost < 0.05 && stood.moved < 0.3 : null, judged ? `at ${num(stood.r, 1)} m for 5 s: moved ${num(stood.moved)} m, ${num(stood.radialMost, 3)} m/s along the radius at the most` : `it stood at ${num(stood.r, 1)} m, ${stood.stillOn ? `inside ${PARKED} m, where the parking hold lets go` : 'and the run ended meanwhile'}: not judged`);
        add('5c', 'nothing says it slips', judged ? stood.marginMost < 0 && !stood.slipped && !stood.said && stood.strength[1] - stood.strength[0] < 0.02 : null, `margin ${num(stood.marginMost, 1)} m (the ring lies outside it), slipping ${stood.slipped}, SLIPPING IN said ${stood.said}, the ring's strength ${num(stood.strength[0])} to ${num(stood.strength[1])}; the line reads "${stood.status}"`);
      }
      await home(page);
      // The proposal's own manoeuvre, reported: the brake held on a circle at 64 m. It was
      // reckoned to end in a stand and cannot: the brake spends the budget that holds the
      // circle, and under the speed the law names for a radius the slide gathers, faster than
      // the parking hold can take (it takes a rover under 0.5 m/s). That is the law at work
      // (check 4c judges it), not a rover that will not stop.
      const round = await stick(page, [inTo(64), { name: 'hold', target: 64, seconds: 4 }, { name: 'brake', target: 64, throttle: 'brake', seconds: 14, stop: { still: 0.5 } }], { home: true, what: '5c on a circle' });
      const lost = round.results[round.results.length - 1];
      keep('5c', 'brake on a circle', round.results);
      console.log(
        `  --    the brake on a circle`.padEnd(44) +
          (lost.name !== 'brake'
            ? `the circle at 64 m was never reached: ended "${lost.ended}" in "${lost.name}"`
            : lost.why === 'still'
              ? `braked from a circle at 64 m the rover stood at ${num(lost.at.r, 1)} m, ${num(lost.seconds, 1)} s after the brake went on`
              : lost.ended === 'fall'
                ? `braked from a circle at 64 m the rover did not come to a stand: it slid in and was the hole's ${num(lost.seconds, 1)} s after the brake went on (the brake spends the tyres' one budget, and under the speed the law names the slide gathers: going round is what holds it)`
                : `braked from a circle at 64 m the rover had not stood ${num(lost.seconds, 1)} s on: ended "${lost.ended}" at ${num(lost.at.r, 1)} m`),
      );
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- 6 */
  if (only.includes('6')) {
    console.log('\n6  boost saves');
    const { context, page } = await open();
    const info = await ready(page);
    const L = info.limitTop;
    const circle = L + 4.5;
    const save = async (inside, what) => {
      const got = await stick(
        page,
        [
          inTo(circle),
          { name: 'hold', target: circle, seconds: 4 },
          { name: 'let in', target: L - inside - 2, ramp: 1.5, seconds: 25, stop: { below: L - inside } },
          { name: 'margin back', target: circle, ramp: 2, boost: 'hold', seconds: 4, stop: { recovered: true } },
          { name: 'out again', target: circle, ramp: 2, boost: 'hold', seconds: 6, stop: { above: L + 0.5 } },
          { name: 'after', target: circle, seconds: 20 },
        ],
        { home: true, what },
      );
      const by = (name) => got.results.find((res) => res.name === name);
      const back = by('margin back');
      const outAgain = by('out again');
      const after = by('after');
      const last = got.results[got.results.length - 1];
      const lowest = Math.min(...got.results.filter((res) => res.name !== 'in' && res.name !== 'hold' && res.least !== null).map((res) => res.least));
      return {
        results: got.results,
        slipping: Boolean(by('let in') && (by('let in').slipped || (back && back.slipped))),
        marginIn: back && back.why === 'recovered' ? back.seconds : null,
        outIn: back && outAgain && outAgain.why === 'above' ? back.seconds + outAgain.seconds : null,
        lowest,
        fell: last.ended === 'fall',
        held: Boolean(after && after.ended === 'time'),
        last,
      };
    };
    const line = (got) => (got.fell ? `FELL IN (in "${got.last.name}", lowest ${num(got.lowest, 1)} m)` : `the margin was back in ${got.marginIn === null ? 'never' : `${num(got.marginIn)} s`}, the rover outside ${num(L + 0.5, 1)} m again in ${got.outIn === null ? 'never' : `${num(got.outIn, 1)} s`}, lowest ${num(got.lowest, 1)} m, ${got.held ? 'no fall in the 20 s after' : `the run ended "${got.last.ended}" in "${got.last.name}"`}`);
    const three = await save(3, '6 from 3 m inside');
    keep('6', 'from 3 m', three.results);
    add('6', 'slipping, 3 m inside', three.slipping, `SLIPPING IN was ${three.slipping ? '' : 'not '}on as the rover was let in to ${num(L - 3, 1)} m`);
    add('6', 'nose out and boost', !three.fell && three.marginIn !== null && three.marginIn <= 1 && three.outIn !== null && three.outIn <= 3.6 && three.held, `${line(three)} (the margin within 1 s, out before the tank's 3.6 s are spent; replica: 0.15 s, 2.1 s, lowest 47.6 m)${three.outIn !== null && three.outIn > 3.6 ? ': ORBIT.jet is to be 8' : ''}`);
    const five = await save(5, '6 from 5 m inside');
    keep('6', 'from 5 m', five.results);
    add('6', 'from 5 m inside', null, `${line(five)} (replica: out in 3.3 s, lowest 45.1 m)`);
    await page.evaluate(() => window.__ob.o().tune({ jet: 0 }));
    const none = await save(3, '6 with no push');
    await page.evaluate((value) => window.__ob.o().tune({ jet: value }), info.law.jet);
    keep('6', 'no push', none.results);
    add('6', 'from 3 m inside, no push', null, `${line(none)} (replica: a fall)`);
    await context.close();
  }

  /* ------------------------------------------------------------------- 7 */
  if (only.includes('7')) {
    console.log('\n7  a whole run, and the marks');
    const { context, page } = await open();
    const info = await ready(page);
    const L = info.limitTop;
    const medals = info.medals;
    const written = plain(info);
    const minute = (goal, boost) => [inTo(goal, boost ? { boost: 'refill' } : {}), { name: 'hold', target: goal, seconds: 75, ...(boost ? { boost: 'refill' } : {}) }];
    const whole = async (goal, boost, what) => {
      const got = await stick(page, minute(goal, boost), { what });
      const after = await within(page.evaluate(pageAfter), 15000, 'after the run');
      const log = [...got.log, ...after.log];
      const finish = said(log, 'activity:finish')[0];
      const cancel = said(log, 'activity:cancel')[0];
      return { results: got.results, after, log, finish, cancel, value: finish ? finish.payload.value : null, time: finish ? finish.time : null, boosts: got.results.reduce((sum, res) => sum + res.boosts, 0), hold: got.results[got.results.length - 1] };
    };
    // The minute, 5 m outside the limit, with no boost.
    const first = await whole(L + 5, false, '7: the minute');
    keep('7', 'the minute', first);
    const splits = said(first.log, 'activity:split').map((entry) => entry.payload.label);
    const notices = said(first.log, 'ui:notice').map((entry) => entry.payload.text);
    add('7', 'ended by the clock', Boolean(first.finish) && Math.abs(first.time - info.law.seconds) <= 0.1, first.finish ? `finished at ${num(first.time)} s of the run's clock (${info.law.seconds} ± 0.1)` : `no finish: ${first.cancel ? `cancelled, "${first.cancel.payload.reason}"` : 'the run never ended'}`);
    add('7', 'its value', first.finish ? (written ? first.value >= WRITTEN.whole[0] && first.value <= WRITTEN.whole[1] : null) : false, `${num(first.value)} orbits at ${range(first.hold)} with no boost (written: ${WRITTEN.whole[0]} to ${WRITTEN.whole[1]}; replica 2.21)`);
    add('7', 'on record', first.after.snap.record === first.value && first.value !== null, `records['blackhole.orbit'] is ${first.after.snap.record}`);
    add('7', 'the splits', ['Orbit 1', 'Orbit 2', SAID.thirty, SAID.ten].every((label) => splits.includes(label)), `heard: ${splits.join(' | ') || 'none'}`);
    add('7', 'the line at its end', notices.some((text) => text.startsWith(SAID.ended)), `notices: ${notices.join(' | ') || 'none'}`);
    add('7', 'the tyres bite again', first.after.grip !== null && first.after.grip <= 0.7, first.after.grip === null ? 'the grip never came back to 1' : `the grip was 1 again ${num(first.after.grip)} s after the end was seen (0.5 s and a frame)`);
    add('7', 'the ring goes', first.after.ring !== null && first.after.ring <= 0.7, first.after.ring === null ? 'the ring never went' : `gone ${num(first.after.ring)} s after the end was seen`);
    add('7', '"Orbit again"', first.after.again !== null && first.after.again <= 1.2, first.after.again === null ? 'never listed' : `listed ${num(first.after.again)} s after the end was seen`);
    await home(page);
    // The four further runs: they set the marks.
    const runs = {};
    const boosted = await whole(L + 5, true, '7: 5 m out with boost');
    await home(page);
    runs.near = boosted.value;
    const gold = medals && boosted.value !== null ? boosted.value >= medals[0] : null;
    add('7', 'gold: 5 m out, every boost', gold, `${num(boosted.value)} orbits with ${boosted.boosts} boost(s) at ${range(boosted.hold)} (gold is ${medals ? medals[0] : '?'}; replica 2.65)${gold === false ? `: the marks are to move: gold to ${num(boosted.value - 0.05)}, and the owner is told` : ''}`);
    const far = await whole(L + 8.5, true, '7: 8.5 m out with boost');
    await home(page);
    runs.far = far.value;
    add('7', '8.5 m out, every boost', null, `${num(far.value)} orbits with ${far.boosts} boost(s) at ${range(far.hold)} (replica 2.52)`);
    const typed = await keyboard(page, { goal: L + 8.5, press: 0.2, whole: true, boost: true });
    await sleep(1200);
    await home(page);
    const typedFinish = said(typed.log, 'activity:finish')[0];
    runs.keys = typedFinish ? typedFinish.payload.value : null;
    const silver = medals && runs.keys !== null ? runs.keys >= medals[1] : null;
    add('7', 'silver: the keyboard, 8.5 m out', typedFinish ? silver : false, typedFinish ? `${num(runs.keys)} orbits with ${typed.boosts} boost(s), presses of 0.20 s (silver is ${medals ? medals[1] : '?'}; replica 2.58)${silver === false ? `: the marks are to move: silver to ${num(runs.keys - 0.05)}, and the owner is told` : ''}` : `no finish: ${keyLine(typed)}`);
    const wide = await whole(70, false, '7: 70 m with no boost');
    await home(page);
    runs.wide = wide.value;
    add('7', '70 m, no boost', null, `${num(wide.value)} orbits at ${range(wide.hold)} (bronze is ${medals ? medals[2] : '?'}; replica 1.83)`);
    keep('7', 'the marks', runs);
    const keys = await page.evaluate(() => {
      const names = [];
      for (let i = 0; i < window.localStorage.length; i++) names.push(window.localStorage.key(i));
      return names;
    });
    const old = keys.filter((key) => key && key.startsWith('outpost.'));
    add('7', 'storage keys', old.length === 0, old.length === 0 ? `${keys.length} keys, none begins with "outpost."${keys.includes('zemanister.ghost.v1.blackhole.orbit') ? '; the best run is kept as a ghost' : ''}` : `keys that begin with "outpost.": ${old.join(', ')}`);
    await context.close();
  }

  /* ------------------------------------------------------------------- 8 */
  if (only.includes('8')) {
    console.log('\n8  the hole takes it');
    // (Without the tesseract a fall ends on the station, where the offer is looked for.)
    const { context, page } = await open({ skip: 'blackhole:tesseract' });
    await ready(page);
    const got = await stick(page, [inTo(46), { name: 'hold', target: 46, seconds: 60 }], { what: '8' });
    const last = got.results[got.results.length - 1];
    const fall = await within(page.evaluate(pageFall, { ms: 45000 }), 80000, 'the fall');
    keep('8', 'run', got.results);
    keep('8', 'fall', fall);
    if (fall.error) {
      add('8', 'the fall', false, fall.error);
    } else {
      const log = [...got.log, ...fall.log];
      const finish = said(log, 'activity:finish')[0];
      const cancel = said(log, 'activity:cancel')[0];
      add('8', 'over the lip', last.ended === 'fall' || fall.playing, `the run ended "${last.ended}" at ${num(last.at.r, 1)} m; the fall is ${fall.playing ? 'playing' : 'NOT playing'}`);
      add('8', 'finished, not cancelled', Boolean(finish) && !cancel && fall.atLip.ends.taken === 1 && fall.atLip.ends.finished === 1, finish ? `finished with ${num(finish.payload.value)} orbits (the score stood at ${num(finish.orbits)}); taken ${fall.atLip.ends.taken}, finished ${fall.atLip.ends.finished}, cancelled ${fall.atLip.ends.cancelled}` : `no finish: ${cancel ? `cancelled, "${cancel.payload.reason}"` : 'nothing was said'}`);
      add('8', 'its value is the score', Boolean(finish) && finish.payload.value === fall.atLip.run.orbits, finish ? `${finish.payload.value} against ${fall.atLip.run.orbits}` : 'no finish');
      add('8', 'nothing left on', fall.atLip.gripNow === 1 && fall.atLip.run.jet === 0 && fall.atLip.phase === 'idle' && fall.ringGone, `grip ${fall.atLip.gripNow}, push ${fall.atLip.run.jet}, phase ${fall.atLip.phase}, the ring ${fall.ringGone ? 'gone' : 'still drawn'}`);
      add('8', 'the fall plays', fall.readout && fall.over, `its readout ${fall.readout ? 'showed' : 'never showed'}; it ${fall.over ? 'played to its end' : 'did not end in 45 s'}`);
      add('8', 'the offer, back on the station', fall.back && fall.again, `back ${fall.back}, "Orbit again" listed ${fall.again}`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- 9 */
  if (only.includes('9')) {
    console.log('\n9  out, and nothing made');
    const { context, page } = await open();
    await ready(page);
    const out1 = await stick(page, [{ name: 'out', target: 110, ramp: 6, seconds: 25 }], { what: '9: out from GO' });
    await sleep(600);
    const after1 = await page.evaluate(() => ({ snap: window.__ob.snap(), log: window.__ob.take() }));
    const cancel = said([...out1.log, ...after1.log], 'activity:cancel')[0];
    keep('9', 'out from GO', { results: out1.results, cancel });
    add('9', 'out from GO', Boolean(cancel) && cancel.payload.reason === SAID.left && after1.snap.record === null, cancel ? `cancelled, "${cancel.payload.reason}" (to be "${SAID.left}"), ${num(cancel.orbits)} orbits made; on record: ${after1.snap.record}` : `not cancelled: the run ended "${out1.results[out1.results.length - 1].ended}"`);
    await home(page);
    const out2 = await stick(page, [inTo(80), { name: 'half', target: 80, seconds: 60, stop: { orbits: 0.5 } }, { name: 'out', target: 110, ramp: 6, seconds: 25 }], { what: '9: out after half an orbit' });
    await sleep(600);
    const after2 = await page.evaluate(() => ({ snap: window.__ob.snap(), log: window.__ob.take() }));
    const finish = said([...out2.log, ...after2.log], 'activity:finish')[0];
    keep('9', 'out after half', { results: out2.results, finish });
    add('9', 'out after half an orbit', Boolean(finish) && finish.payload.value >= 0.5 && after2.snap.record === finish.payload.value, finish ? `finished with ${num(finish.payload.value)} orbits; on record: ${after2.snap.record}` : `no finish: the run ended "${out2.results[out2.results.length - 1].ended}"`);
    await context.close();
  }

  /* ------------------------------------------------------------------ 10 */
  if (only.includes('10')) {
    console.log('\n10 every way out leaves nothing behind');
    const { context, page } = await open();
    await ready(page);
    const ways = [
      ['reset', 'the reset key'],
      ['teleport', 'a placement'],
      ['travel', 'a quick trip'],
      ['dive', "the dive's start"],
      ['float', 'weightless'],
    ];
    const leave = async (on, way, label) => {
      const before = await within(on.evaluate(pageWayOut, { way, ms: timeout }), timeout + 40000, label);
      if (before.error) {
        add('10', label, false, before.error);
        return null;
      }
      if (way === 'reset') await on.keyboard.press('KeyR');
      const left = await within(on.evaluate(pageLeft, { way, ms: timeout }), timeout + 40000, `${label}: what is left`);
      const s = left.snap;
      const other = way === 'dive' ? s.activity !== null && s.activity.id === 'blackhole.deep' : s.activity === null;
      // (The dive holds the rover on its own mark, and the flight may hold one it has taken: neither hold is the orbit's. On the lift the rover's hold is read straight after the placement: what holds it a moment later is the lift's clamp. The pad is looked for on this world: a quick trip's reading is taken on the Moon.)
      const loose = way === 'lift' ? before.heldAfter === false : s.held === false;
      const clean = s.phase === 'idle' && other && s.gripNow === 1 && s.run.jet === 0 && s.ring.strength === 0 && s.rest === null && (way === 'dive' || way === 'launch' || loose) && (way === 'travel' || s.pad === true);
      const cancel = said(left.log, 'activity:cancel').find((entry) => entry.payload.id === 'blackhole.orbit');
      keep('10', way, { before: before.before, heldAfter: before.heldAfter, aboard: before.aboard, left });
      add('10', label, clean && before.before.gripNow !== 1, `was slick (${before.before.gripNow}) with ${num(before.before.run.jet, 1)} m/s² of push; then phase ${s.phase}, activity ${s.activity ? s.activity.id : 'none'}, grip ${s.gripNow}, push ${s.run.jet}, held ${way === 'lift' ? `${before.heldAfter} straight after the placement${s.held ? ' (clamped by the lift since)' : ''}` : s.held}, ring ${s.ring.strength}, rest ${s.rest}, the pad ${s.pad ? 'in play' : 'out of play'}; the panel was told "${cancel ? cancel.payload.reason : 'nothing'}"${before.note ? ` (${before.note})` : ''}`);
      return { left, out: before };
    };
    for (const [way, label] of ways) await leave(page, way, label);
    const gone = await within(page.evaluate(pageUnload, { ms: timeout }), timeout + 40000, 'the unload');
    add('10', 'the world unloaded', !gone.error && gone.ok && gone.left.length === 0, gone.error ?? (gone.ok ? `left behind: ${gone.left.join(', ') || 'nothing'}` : 'it would not unload (the rover, a ship or a load is on it)'));
    await context.close();
    // The ship's lift, on a page of its own: the lift takes the rover aboard and the ship begins to build its rooms, and nothing of that is left to the ways above or to the unload.
    const third = await open();
    await ready(third.page);
    const lifted = await leave(third.page, 'lift', "the ship's lift");
    if (lifted) {
      const s = lifted.left.snap;
      add('10', 'no start from the lift', s.busy ? lifted.left.started === false : null, s.busy ? `the flight has the rover (${lifted.out.aboard || 'busy'}): start() answered ${lifted.left.started}` : `the flight never had the rover, on the lift 8.25 m south of the pad's middle or put aboard (start() answered ${lifted.left.started}): not judged`);
    }
    await third.context.close();
    // A launch is the only way aboard from inside the line; what the panel then says is reported, not asserted.
    const second = await open();
    await ready(second.page);
    await leave(second.page, 'launch', 'a launch for Mars');
    await second.context.close();
  }

  /* ------------------------------------------------------------------ 11 */
  if (only.includes('11')) {
    console.log('\n11 the offers');
    const { context, page } = await open();
    await ready(page);
    const offer = (which) => within(page.evaluate(pageOffer, { which }), 40000, `the ${which}'s offer`);
    const then = (act) => within(page.evaluate(pageOfferThen, { act }), 40000, `the offer, then ${act}`);
    const got = {};
    // The dive's offer, then an orbit starts.
    let listed = await offer('dive');
    got.diveThenOrbit = listed.error ? listed : { listed, then: await then('orbit') };
    add('11', '"Dive again", then an orbit', !listed.error && listed.listed && got.diveThenOrbit.then.atOnce.dive === false, listed.error ?? `listed ${listed.listed}; at once after the orbit's start() (${got.diveThenOrbit.then.started}) it was ${got.diveThenOrbit.then.atOnce.dive ? 'STILL listed' : 'gone'}`);
    // The orbit's offer, then a dive starts.
    listed = await offer('orbit');
    got.orbitThenDive = listed.error ? listed : { listed, then: await then('dive') };
    add('11', '"Orbit again", then a dive', !listed.error && listed.listed && got.orbitThenDive.then.atOnce.orbit === false, listed.error ?? `listed ${listed.listed}; at once after the dive's start() it was ${got.orbitThenDive.then.atOnce.orbit ? 'STILL listed' : 'gone'}`);
    // Afloat: neither is listed, a start is refused, and neither comes back.
    listed = await offer('orbit');
    got.orbitAfloat = listed.error ? listed : { listed, then: await then('float') };
    if (listed.error) {
      add('11', '"Orbit again", afloat', false, listed.error);
    } else {
      const f = got.orbitAfloat.then;
      add('11', '"Orbit again", afloat', listed.listed && f.atOnce.orbit === false && f.after.orbit === false, `listed ${listed.listed}; afloat ${f.atOnce.orbit ? 'STILL listed' : 'gone'} on the next frame; with its weight back ${f.after.orbit ? 'LISTED AGAIN' : 'not listed again'}`);
      add('11', 'no start afloat', f.started === false && f.phase === 'idle' && f.moved < 2, `start() answered ${f.started}, phase ${f.phase}, the rover ${num(f.moved)} m from where it floated`);
    }
    listed = await offer('dive');
    got.diveAfloat = listed.error ? listed : { listed, then: await then('float') };
    add('11', '"Dive again", afloat', !listed.error && listed.listed && got.diveAfloat.then.atOnce.dive === false && got.diveAfloat.then.after.dive === false, listed.error ?? `listed ${listed.listed}; afloat ${got.diveAfloat.then.atOnce.dive ? 'STILL listed' : 'gone'} on the next frame; with its weight back ${got.diveAfloat.then.after.dive ? 'LISTED AGAIN' : 'not listed again'}`);
    // The wormhole's throat, with "Orbit again" riding.
    const mouth = await within(page.evaluate(pageThroat, { ms: timeout }), timeout * 2 + 40000, "the wormhole's far mouth");
    if (mouth.skipped) {
      add('11', 'the throat', null, `not driven: ${mouth.skipped}`);
    } else {
      listed = await offer('orbit');
      const pass = listed.error ? listed : await within(page.evaluate(pageThroatIn, { ms: timeout }), timeout + 60000, 'the passage');
      got.throat = pass;
      add('11', 'the throat', !pass.error && pass.listed && pass.throat && pass.inThroat.again === false && pass.inThroat.focused === null && pass.saturn && pass.started === false, pass.error ?? `"Orbit again" listed at the lip ${pass.listed}; in the throat (${pass.inThroat.phase}, weightless ${pass.inThroat.weightless}) it was ${pass.inThroat.again ? 'STILL listed' : 'gone'} and the focus was ${pass.inThroat.focused ?? 'nothing'}; the passage ended on ${pass.world}; start() there answered ${pass.started}`);
    }
    keep('11', 'offers', got);
    await context.close();
  }

  /* ------------------------------------------------------------------ 12 */
  if (only.includes('12')) {
    console.log('\n12 the ring is where it says, and is seen');
    if (out) mkdirSync(out, { recursive: true });
    /** The line's blue against the ground either side of it: blue less red, at the strongest sample and at those 2 m and more from it. */
    const judge = (shot) => {
      if (shot.samples.length < 20) return { ok: false, text: `only ${shot.samples.length} of the spoke's 65 points were in the picture` };
      const score = shot.samples.map((sample) => ({ d: sample.d, v: sample.b - sample.r }));
      const peak = score.reduce((best, one) => (one.v > best.v ? one : best), score[0]);
      const aside = score.filter((one) => Math.abs(one.d - peak.d) >= 2).map((one) => one.v).sort((a, b) => a - b);
      const ground = aside.length ? aside[Math.floor(aside.length / 2)] : 0;
      return { peak, ground, contrast: peak.v - ground };
    };
    for (const lens of ['0', null]) {
      const label = lens === '0' ? 'lens off' : 'lens on';
      const { context, page } = await open(lens === '0' ? { lens: '0' } : {});
      const info = await ready(page);
      const L = info.limitTop;
      if (!info.drawn) {
        add('12', `the ring (${label})`, false, 'there is no disc to draw it');
        await context.close();
        continue;
      }
      // Flat out, 8.5 m outside the ring.
      await stick(page, [inTo(L + 8.5), { name: 'hold', target: L + 8.5, seconds: 8 }], { keep: true, what: `12 flat out, ${label}` });
      const flat = await within(page.evaluate(pageRing), 30000, 'the picture from above');
      if (out && !flat.error) await page.screenshot({ path: join(out, `orbit-ring-${lens === '0' ? 'plain' : 'lens'}.png`) });
      await page.evaluate(pageRingDone);
      keep('12', `flat out, ${label}`, flat);
      if (flat.error) {
        add('12', `flat out (${label})`, false, flat.error);
      } else {
        const j = judge(flat);
        if (j.ok === false) add('12', `seen, flat out (${label})`, false, j.text);
        else add('12', `seen, flat out (${label})`, j.contrast >= 60 && (lens !== '0' || Math.abs(j.peak.d) <= 0.75), `blue less red is ${j.peak.v} on the line and ${j.ground} on the ground 2 m and more aside: ${j.contrast} apart (60 or more); the line was found ${num(j.peak.d)} m from where the ring says it is${lens === '0' ? ' (within 0.75)' : ' (the lens bends it: reported)'}`);
        add('12', `where the speed holds (${label})`, Math.abs(flat.ring.radius - flat.limit) <= 0.5, `the ring is at ${num(flat.ring.radius, 1)} m and limit(${num(flat.speed, 1)} m/s) is ${num(flat.limit, 1)} m (within 0.5)`);
        add('12', `thin from afar (${label})`, flat.margin >= 6 ? Math.abs(flat.ring.half - 0.3) <= 0.02 : null, `half width ${num(flat.ring.half)} m with the rover ${num(flat.margin, 1)} m outside it (0.3 from 6 m out)`);
      }
      // On boost: the ring at the lip.
      const boosted = await stick(page, [{ name: 'boost', target: L + 8.5, seconds: 4, boost: 'hold', stop: { ringBelow: 37 } }], { start: false, keep: true, what: `12 on boost, ${label}` });
      const reached = boosted.results[0];
      if (reached.why !== 'ring') {
        add('12', `seen at the lip (${label})`, null, `the ring never came inside 37 m on one tank (the fastest was ${num(reached.fastest, 1)} m/s round the hole): not judged`);
      } else {
        const lip = await within(page.evaluate(pageRing), 30000, 'the picture from above');
        if (out && !lip.error) await page.screenshot({ path: join(out, `orbit-ring-lip-${lens === '0' ? 'plain' : 'lens'}.png`) });
        await page.evaluate(pageRingDone);
        keep('12', `on boost, ${label}`, lip);
        const j = lip.error ? { ok: false, text: lip.error } : judge(lip);
        if (j.ok === false) add('12', `seen at the lip (${label})`, false, j.text);
        else add('12', `seen at the lip (${label})`, j.contrast >= 60, `the ring at ${num(lip.ring.radius, 1)} m: blue less red is ${j.peak.v} on the line and ${j.ground} aside: ${j.contrast} apart (60 or more), found ${num(j.peak.d)} m from where the ring says it is`);
      }
      // Wide with the rover on it. Let in until it is 0.3 m from the ring ITSELF, which is where
      // the speed of that moment holds: after the boost the rover is still a little over its
      // top speed and the ring a little inside limit(top), so a radius would stop it short.
      const close = await stick(page, [{ name: 'onto the ring', target: L - 1, ramp: 1.5, seconds: 20, stop: { margin: 0.3 } }], { start: false, home: true, what: `12 onto the ring, ${label}` });
      const on = close.snap;
      add('12', `wide on the ring (${label})`, on.phase === 'orbit' ? (on.run.margin <= 0.6 ? on.ring.half >= 0.55 : null) : null, on.phase === 'orbit' ? `half width ${num(on.ring.half)} m with the rover ${num(on.run.margin, 1)} m from it (0.6 on it)` : 'the run was over before the rover reached the ring: not judged');
      await context.close();
    }
  }

  /* ------------------------------------------------------------------ 13 */
  if (only.includes('13')) {
    console.log('\n13 reduced motion');
    const { context, page } = await open({ motion: 'reduced' });
    const info = await ready(page);
    const L = info.limitTop;
    const got = await stick(page, [inTo(L + 5), { name: 'hold', target: L + 5, seconds: 75 }], { what: '13: the minute' });
    const after = await within(page.evaluate(pageAfter), 15000, 'after the run');
    const finish = said([...got.log, ...after.log], 'activity:finish')[0];
    const rested = got.results.some((res) => res.rested);
    keep('13', 'the minute', { results: got.results, finish });
    add('13', 'the same minute', finish ? (plain(info) ? finish.payload.value >= WRITTEN.whole[0] - 0.1 && finish.payload.value <= WRITTEN.whole[1] + 0.1 : null) : false, finish ? `${num(finish.payload.value)} orbits (as check 7's first run, ± 0.1)` : 'no finish');
    add('13', 'no rest hint', !rested && after.snap.rest === null, `the orbit asked for a rest: ${rested}`);
    await home(page);
    const slip = await stick(page, [inTo(L + 4.5), { name: 'hold', target: L + 4.5, seconds: 3 }, { name: 'let in', target: L - 5, ramp: 1.5, seconds: 25, stop: { slipping: true } }, { name: 'slipping', target: L - 5, ramp: 1.5, seconds: 1.2 }], { home: true, what: '13: a slip' });
    const sliding = slip.results[slip.results.length - 1];
    keep('13', 'a slip', slip.results);
    add('13', 'a steady ring while slipping', sliding.name === 'slipping' && sliding.slipped ? sliding.strength[1] - sliding.strength[0] <= 0.02 && sliding.halfMost >= 0.59 : null, sliding.name === 'slipping' && sliding.slipped ? `strength ${num(sliding.strength[0])} to ${num(sliding.strength[1])} (steady), half width ${num(sliding.halfMost)} m (its full 0.6)` : `no slip was made (ended "${sliding.ended}" in "${sliding.name}"): not judged`);
    await context.close();
  }

  /* ------------------------------------------------------------------ 14 */
  if (only.includes('14')) {
    console.log('\n14 a phone (390 x 844, touch)');
    const { context, page } = await open({ skip: 'blackhole:tesseract' }, { mobile: true });
    const info = await ready(page);
    const L = info.limitTop;
    await stick(page, [inTo(L + 8.5), { name: 'hold', target: L + 8.5, seconds: 4 }], { keep: true, what: '14: a run' });
    const running = await page.evaluate(pagePhone);
    keep('14', 'running', running);
    const overlap = (a, b) => a !== null && b !== null && a.top < b.bottom && a.bottom > b.top;
    add('14', 'the panel is above the controls', running.run !== null && running.controlsTop !== null && running.run.bottom <= running.controlsTop, running.run === null ? 'no run panel' : running.controlsTop === null ? 'no touch controls were found' : `the panel ends at ${num(running.run.bottom, 0)} px, the controls begin at ${num(running.controlsTop, 0)} px (${running.controls} of them)`);
    add('14', 'one row', overlap(running.figure, running.unit) && overlap(running.figure, running.left), `the figure "${running.figure ? running.figure.text : '?'}", its unit "${running.unit ? running.unit.text : '?'}" and the time left "${running.left ? running.left.text : '?'}"`);
    const fits = (status) => `"${status.text}" (${status.text.length} characters) needs ${num(status.needs, 0)} px and has ${num(status.box, 0)} (two rows are 36)`;
    add('14', 'two rows of status at most', running.status !== null && !running.status.clipped, running.status ? fits(running.status) : 'no status');
    // The longest line. Slowed as check 4c slows it, the rover slips in where the engine's own
    // speed still holds: that is the line with both SLIPPING IN and a speed to go round at. (Let
    // in past the ring it would slip where only the boost holds, and say the shorter BOOST line.)
    const slowed = await stick(page, [{ name: 'slow', target: L + 4.5, speed: 8, seconds: 8, stop: { slipping: true } }], { start: false, keep: true, what: '14: slipping' });
    const slipped = slowed.results[0].why === 'slipping';
    const slipping = await page.evaluate(pagePhone, 'SLIPPING IN');
    const longest = await page.evaluate(() => window.__ob.o().words.longest);
    keep('14', 'slipping', { results: slowed.results, phone: slipping, longest });
    const shown = slipping.status;
    add(
      '14',
      'the longest status is not cut',
      slipped && shown !== null && shown.text.includes('SLIPPING IN') && shown.text.length === longest && !shown.clipped,
      !slipped
        ? `the rover never slipped in (the phase ended "${slowed.results[0].ended}" at ${num(slowed.results[0].at.r, 1)} m): the longest line was not read`
        : shown === null
          ? 'no status'
          : `${fits(shown)}; the longest line there is has ${longest} characters${shown.clipped ? ': IT IS CUT. That is for the words (STATUS in src/worlds/blackhole/pack/orbit/plan.ts) or the phone layout (src/ui/styles/activity.css) to put right, not this check' : ''}`,
    );
    // Into the hole: the fall's readout and the result together.
    await stick(page, [{ name: 'in', target: 44, ramp: 4, seconds: 40 }], { start: false, what: '14: into the hole' });
    await page.evaluate(() => window.__ob.until(() => window.__ob.box('.readout') !== null, 6000));
    const falling = await page.evaluate(pagePhone);
    keep('14', 'falling', falling);
    add('14', 'the fall and the result fit', falling.readout !== null && falling.run !== null && falling.controlsTop !== null && Math.max(falling.readout.bottom, falling.run.bottom) <= falling.controlsTop, `the readout ${falling.readout ? `ends at ${num(falling.readout.bottom, 0)} px` : 'is not shown'}, the run panel (${falling.state}) ${falling.run ? `ends at ${num(falling.run.bottom, 0)} px` : 'is not shown'}, the controls begin at ${falling.controlsTop === null ? '?' : num(falling.controlsTop, 0)} px`);
    await context.close();
  }

  /* ------------------------------------------------------------------ 15 */
  if (only.includes('15')) {
    console.log('\n15 the budget (not run here: one browser at a time)');
    console.log(`  --    the lap                             node scripts/perf.mjs --url '${baseUrl}' --worlds blackhole --quality all`);
    console.log("  --    with a run on                       the same lap after systems['blackhole:orbit'].debug.start(): the fixed step within 0.1 ms of the lap without; no draw call more for the pad (it is out of play and not drawn in a run; idle it is +5), and 2 while a kept ghost shows; the one program the lap may report at its start is the ghost's, linked in the first count of a visit (check 1)");
  }

  /* ------------------------------------------------------------------ 16 */
  if (only.includes('16')) {
    console.log("\n16 the view's rest");
    const lap = async (params, label, phases, calm) => {
      const { context, page } = await open(params);
      await ready(page);
      const before = await page.evaluate(pageRig);
      const got = await stick(page, phases, { what: `16: ${label}` });
      await page.evaluate(() => window.__ob.frame().then(() => window.__ob.frame()));
      const after = await page.evaluate(pageRig);
      const held = got.results[got.results.length - 1];
      const frames = got.results.reduce((sum, res) => sum + res.frames, 0);
      const misses = got.results.reduce((sum, res) => sum + res.restMisses, 0);
      const near = got.results.reduce((sum, res) => sum + res.nearShip, 0);
      const nearMisses = got.results.reduce((sum, res) => sum + res.nearShipMisses, 0);
      const fov = Math.max(...got.results.map((res) => res.fovMost));
      // The chase pitch through the lap as the rig itself reads it about its own pivot (the
      // measure a rest hint is given in; the pivot stands half a metre over the rover, so the
      // camera's elevation over the rover itself is a degree or two more), and the view at GO:
      // the rover has then stood held on its mark for the count, the view behind it at its own
      // rest. (`before` is read at the station, where the port's view of the ship has the
      // look and the lens: it is no measure of the rig's own rest.)
      const atGo = got.atGo;
      const tilt = held.pitch;
      const seen = atGo !== null && tilt[0] !== null && tilt[1] !== null;
      const over = `the camera ${num(held.elevation[0], 1)}° to ${num(held.elevation[1], 1)}° over the rover itself`;
      keep('16', label, { before, atGo, after, results: got.results });
      if (calm) {
        add('16', `${label}: no hint`, !got.results.some((res) => res.rested) && after.asked === null, `the orbit asked for a rest on no frame of ${frames}; the rig holds ${after.pitch === null ? 'its own' : `${num((after.pitch * 180) / Math.PI, 1)}°`}`);
        add('16', `${label}: the view as it was`, seen ? Math.abs(tilt[0] - atGo.pitch) <= REST.within && Math.abs(tilt[1] - atGo.pitch) <= REST.within : null, seen ? `the chase pitch ${num(tilt[0], 1)}° to ${num(tilt[1], 1)}° through the lap, as the rig reads it about its own pivot, and ${num(atGo.pitch, 1)}° at GO (unchanged: within ${REST.within}°); ${over}` : 'the lap was over before the view was read: not judged');
      } else {
        add('16', `${label}: the hint on every frame`, frames > 0 && misses <= 2, `${misses} of ${frames} frames without 27° in the rig (the first frame or two after GO may be); facing the ship within 150 m on ${near} frames, ${nearMisses} of them without`);
        add('16', `${label}: given back`, after.pitch === null || Math.abs((after.pitch * 180) / Math.PI - 27) > 0.01, `two frames after the run the rig holds ${after.pitch === null ? 'its own rest' : `${num((after.pitch * 180) / Math.PI, 1)}°`}`);
        add('16', `${label}: the chase pitch`, seen ? Math.abs(tilt[0] - REST.pitch) <= REST.within && Math.abs(tilt[1] - REST.pitch) <= REST.within : null, seen ? `${num(tilt[0], 1)}° to ${num(tilt[1], 1)}° through the lap, as the rig reads it about its own pivot (${REST.pitch} ± ${REST.within}); ${num(atGo.pitch, 1)}° at GO; ${over}` : 'the lap was over before the view was read: not judged');
      }
      // (Against the lens at GO, on the mark: at the station before the start the port's view has already widened it.)
      const lens = atGo !== null ? Math.min(before.fov, atGo.fov) : before.fov;
      add('16', `${label}: the lens never widens`, fov <= lens + 0.6, `the field of view was ${num(fov, 1)}° at the most (${atGo !== null ? `${num(atGo.fov, 1)}° at GO, ` : ''}${num(before.fov, 1)}° at the station before the start)`);
      await context.close();
    };
    await lap({}, 'a lap at 80 m', [inTo(80), { name: 'lap', target: 80, seconds: 75, settle: 4 }], false);
    await lap({}, 'the other way at 90 m', [{ name: 'lap', target: 90, seconds: 75, settle: 8, flip: -1 }], false);
    await lap({ motion: 'reduced' }, 'reduced motion at 90 m', [inTo(90), { name: 'lap', target: 90, seconds: 40, settle: 4 }], true);
  }

  /* ------------------------------------------------------------------ 17 */
  if (only.includes('17')) {
    console.log('\n17 the clock');
    const { context, page } = await open();
    const info = await ready(page);
    add('17', 'where the time is shown', info.clock === 'panel', `debug.clock is '${info.clock}' (the data ${info.clock === 'panel' ? 'has' : 'has no'} limit)`);
    const went = await page.evaluate(() => window.__ob.go());
    if (!went) {
      add('17', 'the run', false, 'start() was refused, or GO never came');
    } else {
      const atGo = await page.evaluate(pageClock);
      add('17', 'at GO', atGo.shown && atGo.text === '1:00' && !atGo.ending, `"${atGo.text}" ${num(atGo.time)} s into the run (shown ${atGo.shown})`);
      // The minute at 80 m; the panel read on the way.
      const drive = stick(page, [inTo(80), { name: 'hold', target: 80, seconds: 75 }], { start: false, what: '17: the minute' });
      const read = async (at) => {
        for (;;) {
          const now = await page.evaluate(pageClock);
          if (now.activity !== 'blackhole.orbit' || now.time >= at) return now;
          await sleep(100);
        }
      };
      const half = await read(30);
      add('17', 'at thirty seconds', half.shown && ['0:31', '0:30', '0:29'].includes(half.text) && !half.ending, `"${half.text}" at ${num(half.time, 1)} s`);
      const ending = await read(51);
      add('17', 'the last ten', ending.shown && ending.ending, `"${ending.text}" at ${num(ending.time, 1)} s, is-ending ${ending.ending}`);
      const last = await read(59.3);
      add('17', 'the last second', last.shown && last.text === '0:01', `"${last.text}" at ${num(last.time, 1)} s`);
      await drive;
      await sleep(400);
      const result = await page.evaluate(pageClock);
      add('17', 'not on the result', result.state === 'result' && !result.shown, `the panel is '${result.state}', the time left shown ${result.shown}`);
      await home(page);
    }
    // A run that is ended: one quiet line.
    if (await page.evaluate(() => window.__ob.go())) {
      await page.keyboard.press('KeyR');
      await sleep(500);
      const ended = await page.evaluate(pageClock);
      add('17', 'not on "Run ended"', ended.state === 'ended' && !ended.shown, `the panel is '${ended.state}', the time left shown ${ended.shown}`);
      await sleep(3200);
    }
    // No other run has one.
    for (const which of ['dive', 'dock']) {
      const other = await within(page.evaluate(pageOther, { which, ms: timeout }), timeout + 30000, `the ${which}`);
      if (other.error || !other.running) {
        add('17', `none in the ${which}`, null, other.error ?? 'it never ran: not judged');
      } else {
        const shown = await page.evaluate(pageClock);
        add('17', `none in the ${which}`, shown.activity !== 'blackhole.orbit' && !shown.shown, `${shown.activity} is ${shown.phase}: the time left shown ${shown.shown}`);
      }
      await page.evaluate(() => {
        window.__zemanister.ctx.rover.respawn();
      });
      await sleep(3500);
    }
    await context.close();
  }
} catch (error) {
  console.log('[orbit] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0 && !(only.length === 1 && only[0] === '15')) {
  console.log('[orbit] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'orbit.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, tune: tuned, gains, limits: { cheap: CHEAP, written: WRITTEN }, checks, record, messages }));
  console.log(`[orbit] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[orbit] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
