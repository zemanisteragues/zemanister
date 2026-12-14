#!/usr/bin/env node
/**
 * Asteroid hop ('ceres.hop'): the stair of rocks at Ceres's east and north rim. What is built
 * and why is written down in src/worlds/ceres/pack/hop.ts; every number is in
 * src/worlds/ceres/pack/hop/plan.ts (ROCKS, HOP, DROP, FOOT, TURN). This drives
 * `window.__zemanister.systems['ceres:hop'].debug` (`h`) and
 * `systems['ceres:hop-rocks'].debug` (`r`) and FAILS when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/hop.mjs --url "http://localhost:5191/" --out /abs/hop
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q, rocket,
 *                       zone, companion, meteors and mark are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       there, ground, law, hops, escalator, holder, miss, low, felt, climb, ways,
 *                       played, lookout, down, calm, seen, budget, hands, leaves, hover, lens.
 *   --quality <tier>    high | medium | low. Default high. Run it once per tier: the counts of
 *                       `seen` and `budget` are the tier's.
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write hop.json (every check and what each group recorded).
 *                       Default: not written.
 *   --timeout <ms>      How long to wait for the page and for Ceres to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of the
 * proposal's checks, 1 to 21, and of the build plan's additions):
 *   there      1   it is there and Ceres is whole: no failure, twelve crowns clear of the
 *                  exhibits and of the rim, the plan found nothing untrue, the exhibits build.
 *   ground     2   the ground is untouched: no push, and Ceres's own hop, at nine places.
 *   law        3   the law, sampled (`h.field`).
 *   hops       4   a hop is caught and nothing is scraped, rocks 0 to 10, three speeds, and
 *                  late; once by the keys. With 9: every catch above rock 2 has its cue.
 *   escalator  5   only a hop lets go.
 *   holder     6   which rock holds.
 *   miss       7   a miss drifts back; nothing is cut, bent or offered meanwhile; no stray is met.
 *   low        8   the low rocks are Ceres's, with a net under them.
 *   felt       9   forces are felt: the weight on a crown, the thrust, parking.
 *   climb      10  the timed climb, four times: hands off in the air, thrust held, with two
 *                  hops made the wrong way, and once more for the deltas. THE THREE TIMES ARE
 *                  PRINTED: they are what the medals are set from. With 21 (the ghost).
 *   ways       11  ways out: the reset key, a quick trip, another world, weightless.
 *   played     12  no cut-scene: a drag in mid-air turns the view.
 *   lookout    13  the Lookout: the view's rest, everything drawn, the beacon, the cairn.
 *   down       14  the way down, and a roll off the Lookout anywhere else.
 *   calm       15  reduced motion.
 *   seen       16  what is seen: the next lip and the marker, the mark, the shadow, the moonlets.
 *   budget     17  draw calls at seven views, with the college link and without; programs.
 *   hands      19  touch and a pad.
 *   leaves     20  it leaves nothing (Ceres unloaded from the Moon).
 *   hover      +   a rover that flies itself, held beside rock 6: no rescue, no placement, the
 *                  readout is the flight's, and the stair's own two pushes read 0.
 *   lens       +   on rock 6, zoomed right out, a slow sweep: no stray pulls the lens in.
 * Check 18 (the seam) is `node scripts/seam.mjs --worlds ceres --bearings 51`: run it apart.
 *
 * WHAT IS DIFFERENT FROM THE PROPOSAL'S CHECKS.
 *   2   "3.2 ± 0.1 m and 2.39 ± 0.1 s with the law on and off alike" holds outside the stair's
 *       tube. At the four places under it (under rocks 4 and 7, under the Lookout's lip, at the
 *       drop's foot) the law makes a hop lighter at its top, as the proposal's own 2.4 says
 *       (8% at 3.2 m up; stepped: 0.07 m higher and 0.12 s longer): there the hop with the law
 *       ON is judged against the same place's hop with the law OFF (no shorter, at most 0.25 s
 *       longer and 0.15 m higher). The hop with the law off is Ceres's own at all nine.
 *   3   "1 m over crown 7, 2.2 to 2.6 down in all" is read as the WEIGHT there (`field.weight`:
 *       Ceres and the weight push together): with the pull added a rover 1 m over a crown is
 *       also drawn down to the seat 0.7 m under it, at 1.4 m/s² more.
 *       "A pull towards rock 7" midway between seats 6 and 7 is judged by the law's own aim:
 *       that point is 3.1 m under rock 7's plane, where the aim is not the seat but the point
 *       2.6 m outside crown 7's edge and 0.9 m over standing height (the way round its lip).
 *       All of the pull points there; 0.65 of it points at seat 7 (more than half is asked).
 *   7   The launch is a placement, so the events are listened to from just after it.
 *   9   "The pull is twice what it is released" is judged at ONE place: the pull with the
 *       throttle held (`h.pull`) against the law at that point without it (`h.field`).
 *   4   "By the controls" is by the keys themselves, W and Space. The script's own `drive` pins
 *       all five axes, and a pinned axis hides every device: the controls are handed back
 *       (`kit.release`) before a key, a finger or a pad is used, here and in 19. (On the first
 *       run they were not: W, the stick and the trigger were all hidden, and those hops were
 *       made from rest.)
 *   7   The launch is a placement, so the events are listened to from just after it.
 *   9   "The pull is twice what it is released" is judged at ONE place: the pull with the
 *       throttle held (`h.pull`) against the law at that point without it (`h.field`).
 *   10  The driver steers for real, as a person at the keys would (DRIVER). On a crown it takes
 *       the brakes where it came down fast or has to turn (the two low hops are Ceres's own:
 *       nothing slows them, and they come down at up to 4.5 m/s on a crown 7 m across), turns
 *       to the next rock (in several moves where the crown is too small for one), backs up
 *       only where there is no room for a run, runs at no more than 4.4 m/s and hops with its
 *       nose at the lip. In the air it holds the throttle or not, as the run says, and turns
 *       its nose to the way on. A hop made the wrong way is flown hands off: that is the miss
 *       of check 7, and the rock it left has it back. Where it has not lined up after 14 s it
 *       is STOOD in line by a placement, and the climb's time is then printed as not a driven
 *       time. (The first driver floored the whole of rock 0 and never braked: it left at
 *       6.9 m/s, came down at rock 1's far lip and rolled off, four times. The climb itself
 *       began too far back for a floored start to do anything else: it now begins a short run
 *       from rock 0's lip, START_AHEAD in hop.ts.)
 *       "No readout of its own" is counted from the start to the last landing: once the clock
 *       has stopped the rover stands on the Lookout outside a climb, and the readout is fed
 *       again, as it should be.
 *       "Programs do not grow during a climb" is counted from GO. The ghost of a ghosted
 *       activity is built at the first countdown of a visit and its one program is linked in
 *       that countdown, with the rover held: that is the ghosts' own rule (src/core/ghosts.ts:
 *       nothing is built before it is needed). So a countdown may link ONE program where the
 *       ghost was built in it, and none otherwise; from GO to the end nothing may be linked.
 *   11  The quick trip is the interface's event and a placement at the Commons. A stray is not
 *       flown into (the flight's funnel is the pilot): the hover group holds a flying rover
 *       by the stair instead, which is the build plan's own check.
 *   13  "Driven AT the cairn at 3 m/s": the rover is stood 2.4 m short of the cairn's middle
 *       (where its prompt was read: the nose half a metre from the stones), given 3 m/s and
 *       the throttle held at 0.2. On the crown that is the engine's 1.0 m/s² (FEEL.accel 5)
 *       against the crown's own tug of 1.0 towards its middle (HOP.pull: 0.25 of 2.2 + 1.8):
 *       it meets the stones at 3 m/s, a sixth of a second in. As first written it was let go
 *       4 m short with the throttle at 0.4, twice the tug: it met the stones at 3.7 m/s,
 *       half as much energy again, 0.6 s into the two seconds. Both runs then read 0.34 m/s
 *       at the end of the two seconds, all of it towards the cairn (0.3425 of 0.3429: no slip
 *       along the stones, as this header said before), with the body 1.59 m from the cairn's
 *       middle. A level rover's hull meets the cairn's 1.92 m out (from the two hulls' own
 *       points: the belt, 1.30 m ahead of the body and 0.5 m up, on the stones' 0.62 m
 *       there), so its nose had ridden up the stones, which taper (the collider is the
 *       cairn's own vertices, the rover's hull slides at 0.18, and the wheels, which are rays
 *       0.76 m either side of the middle line, pass a cairn that reaches 0.70 m from its
 *       own). With the front wheels off the ground the two rear ones push, at 0.4, exactly
 *       as hard as the crown pulls back, so what the bump leaves of the speed is kept for
 *       as long as the nose is still coming up. STEPPED in the physics library alone (the
 *       rover's hull and wheels, the cairn's hull, the two pushes; not the game): as first
 *       written the bump leaves 0.27 m/s, held for 1.4 s while the nose comes up 18 degrees,
 *       and the rover stops just over 2 s after it was let go, 1.61 m from the cairn's
 *       middle, and is drawn back; as now the bump leaves 0.19 m/s, gone 0.6 s in, the nose
 *       up 9 degrees, never nearer than 1.90 m (0.3 m off the line either way: under 0.3
 *       m/s within 0.63 s, never nearer than 1.79 m).
 *       "The body's speed is under 0.3 within 2 s" is judged by the least speed of those two
 *       seconds and by the speed TOWARDS the cairn at their end; "never within 0.9 m" over
 *       those two seconds and over two more with the throttle still held, so that a rover
 *       that went on up the stones and over would show. When it met the stones and how
 *       fast, when it was first under 0.3 and how far its nose came up are given with it.
 *       Reckoned and stepped, not driven: if the game reads over 0.3 again at 3 m/s, the
 *       cairn is a ramp to a rover and that is the game's to mend (hop/rocks.ts).
 *   14  "Never further than 5 m from the drop's axis" is judged from 4 s into the fall: the
 *       lane's end is 8 m from the axis by the plan itself.
 *   16  The shadow pass is judged by the frame's draw calls with the stair shown and hidden:
 *       the difference is `r.counts.drawCalls`, which counts the rocks twice where they cast.
 *   +   The hover: "the stair's pushes read 0" is read from the stair itself (`h.pull`,
 *       `h.letGo`, `h.reach`, `h.weight`). `rover.push` is the sum of every push, and a rover
 *       that flies itself carries the flight's own two, which have no world.
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls and where things are are
 * counted, GPU time is not. How the drift and the catch feel in the hand, on a phone, with a
 * pad or to the ear is for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `ceres:hop`: the wiring is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['there', 'ground', 'law', 'hops', 'escalator', 'holder', 'miss', 'low', 'felt', 'climb', 'ways', 'played', 'lookout', 'down', 'calm', 'seen', 'budget', 'hands', 'leaves', 'hover', 'lens'];
/** scripts/perf.mjs: draw calls of a view on a further world, by tier. */
const BUDGET = { high: 260, medium: 180, low: 130 };
/** The stair's own draw calls that are always on Ceres, by tier (the proposal's section 6), and the most with the marker, the mark and the puffs. */
const OWN = { high: 7, medium: 7, low: 5, more: 3 };
/** src/worlds/ceres/places.ts: the exhibits, metres east and south of Ceres's centre, and the ground each has to itself. */
const EXHIBITS = { projects: [-62, 8], achievements: [-24, -52], why: [36, -46], teams: [66, 12] };
const EXHIBIT_RADIUS = 13;
/** Check 1. */
const THERE = { exhibit: 32, middle: 92, lip: 95 };
/** Check 2: Ceres's own hop; and, under the stair, how much higher (m) and longer (s) the same hop may be with the law on than with it off (the law lightens its top: stepped, 0.07 m and 0.12 s). */
const HOP = { apex: 3.2, apexSlack: 0.1, seconds: 2.39, secondsSlack: 0.1, tube: { higher: 0.15, longer: 0.25 } };
/** Check 3: where a rock draws a rover that is beside or under it (the proposal's 2.4): this far over its standing height and outside its crown's edge; the least share of the pull that points there, and at the seat beyond it. */
const AIM = { over: 0.9, outside: 2.6, toAim: 0.99, toSeat: 0.5 };
/** Check 4. */
const CATCH = { within: 7, low: 4, fall: 2.5, far: 14, keys: 8 };
/** Check 7. */
const MISS = { within: 12, rock: 15, centre: 106 };
/**
 * Check 13 and 14. The cairn: the rover is driven at it from `short` metres short of its middle at `ram` m/s with the throttle held at `hold`
 * (what keeps that speed on the crown: the header, under 13); `met`: the nose is at the stones once the body is this near the cairn's middle
 * (the hull reaches 1.30 m ahead of the body and the cairn is 1.6 m across); `stopped`, `cairn`: the speed it must be under within `span`
 * seconds, and how near the cairn's middle the body may never come, in those seconds or in `more` further ones.
 */
const LOOKOUT = { pitch: 0.52, slack: (3 * Math.PI) / 180, lens: 70, cairn: 0.9, stopped: 0.3, flat: 0.05, short: 2.4, ram: 3, hold: 0.2, met: 2.1, span: 2, more: 2 };
const DROP = { leaving: 1, fall: 6.3, axis: 5, from: 4, within: 14, ground: 4, land: [5.5, 6.5], calm: 4.3 };
/** Check 15. */
const CALM = { within: 7, speed: 4.8, thrust: 5.4 };
/** Check 16, CSS pixels at 1280 x 720. */
const SEEN = { band: 1500, marker: 800 };
/** The rover's ride height, and the half length of its hull's diagonal. */
const RIDE = 0.86;
const HULL = 1.6;
/**
 * Check 10's driver (see the header, under 10). Metres, m/s, radians and milliseconds.
 *   lined     lined up on the next rock: within this of the way to it (8 degrees).
 *   slow      what the brakes bring it down to before a turn; `roll`: what it may roll on at where it is lined up already
 *             (it comes down on a high crown at 1.7 to 2.3 m/s; on the two low ones at 2.6 to 4.5).
 *   crawl     the most it turns at; `turn`: it turns round where the leading end has this little crown left, and
 *             `turnPer` more for each (m/s)² it is rolling at.
 *   room      a run is begun with at least this much crown ahead of the body (0.9 m of run, 3 m/s from rest: enough for
 *             every hop but the first, which begins with 3.1 m of crown ahead); with less it backs up until there is
 *             `back`, or its tail is `tail` from the edge.
 *   lip       the hop: the body this far inside the crown's straight edge (the nose, 1.3 m ahead, at the lip).
 *   speed     the most it runs up to: the speed the hops were reckoned and launched at.
 *   halt      how long the brakes get, and `run` the run; `patience`: how long a turn gets before the rover is stood in line.
 */
const DRIVER = { lined: 0.14, slow: 0.8, roll: 2.2, crawl: 1.4, turn: 1.6, turnPer: 0.1, room: 2.3, back: 3.0, tail: 1.9, lip: 1.4, speed: 4.4, halt: 3000, run: 3000, patience: 14000 };

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: call hooks at the end of every frame, stand in a pad that can be switched on, and leave helpers at `window.__hop`. */
function installKit(K) {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const pad = { connected: true, mapping: 'standard', index: 0, id: 'hop.mjs', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  let padOn = false;
  try {
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => (padOn ? [pad] : []) });
  } catch {
    /* no pad can be stood in: the pad's check says so */
  }
  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  /** A frame's hook while the real devices have the controls: the most throttle they have given (`kit.given`). */
  const readThrottle = () => {
    kit.given = Math.max(kit.given, window.__zemanister.ctx.input.state.throttle);
  };
  const kit = {
    K,
    hooks: new Set(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    wrap,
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
    h: () => window.__zemanister.systems['ceres:hop'].debug,
    r: () => window.__zemanister.systems['ceres:hop-rocks'].debug,
    /** Hold these controls and no others. (It pins all five axes: until `release`, no key, pad or finger is read.) */
    drive(controls = {}) {
      kit.hooks.delete(readThrottle);
      window.__zemanister.drive({ ...HANDS_OFF, ...controls });
    },
    /** Hand the controls back to the keys, the pad and the touch stick. From here `given` is the most throttle they have given. */
    release() {
      window.__zemanister.drive(null);
      kit.given = 0;
      kit.hooks.add(readThrottle);
    },
    given: 0,
    /** The hop, as a press of its control sends it. */
    hop() {
      window.__zemanister.ctx.events.emit('action:hop');
    },
    /** The stood-in pad: a button (0 A, 7 the right trigger) down or up. The first call connects the pad. */
    padButton(index, down) {
      if (!padOn) {
        padOn = true;
        const event = new Event('gamepadconnected');
        event.gamepad = pad;
        window.dispatchEvent(event);
      }
      pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
      pad.timestamp = performance.now();
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. Payloads are copied (some are reused by their sender). */
    tap(types) {
      const log = [];
      const events = window.__zemanister.ctx.events;
      const offs = types.map((type) => events.on(type, (payload) => log.push({ type, at: performance.now(), ...(payload && typeof payload === 'object' ? { ...payload, cells: undefined } : {}) })));
      return {
        log,
        stop() {
          for (const off of offs) off();
        },
      };
    },
    centre: () => window.__zemanister.ctx.worlds.current.center,
    /** The wheels' height: over Ceres's ground, and as the scene has it. */
    over() {
      const Z = window.__zemanister;
      const p = Z.ctx.rover.body.translation();
      return p.y - K.ride - Z.ctx.terrain.heightAt(p.x, p.z);
    },
    wheels: () => window.__zemanister.ctx.rover.body.translation().y - K.ride,
    /** An interactable that stands on an exhibit's own ground. */
    ofExhibit(item) {
      if (!item) return false;
      const [cx, cz] = kit.centre();
      return Object.values(K.exhibits).some(([east, south]) => Math.hypot(item.position.x - cx - east, item.position.z - cz - south) <= K.exhibitRadius);
    },
    /** Stand the rover on rock `i` and wait until the stair has it there. */
    async put(i) {
      const h = kit.h();
      kit.drive();
      h.put(i);
      const ok = await kit.until(() => h.on === i, 3000);
      await kit.sleep(500);
      return ok && h.on === i;
    },
    /**
     * Watch the rover frame by frame from now on. `stop()` gives what was seen: every rock the
     * wheels stood on, in order; the highest the wheels were; how fast it was coming down on the
     * frame before it last came to stand on a rock; the most it was from the nearest crown's
     * middle; whether it was ever tethered, and to what; whatever was a cut-scene; the bend's
     * weight and how far past the radius; whether an exhibit's prompt was offered; the least
     * room to a stray; the readouts fed, by id; the most puffs alive; the fastest it went and
     * fell; the least room to `avoid` ({ x, z }).
     */
    watch(opts = {}) {
      const Z = window.__zemanister;
      const h = kit.h();
      const r = kit.r();
      const rover = Z.ctx.rover;
      const crowns = r.crowns();
      const strays = r.strays().at;
      const hud = document.querySelector('.hud');
      const skip = document.querySelector('.cine-skip');
      const seen = { frames: 0, on: [], top: -Infinity, fall: 0, far: 0, tether: [], hops: [], leaving: false, cinematic: false, scripted: false, locked: false, inert: false, skip: false, weight: 0, past: -Infinity, exhibit: false, stray: Infinity, readouts: {}, puffs: 0, mark: false, speed: 0, down: 0, reachInDrop: 0, avoid: Infinity, axis: 0, thrust: false, held: false };
      let down = 0;
      let last = h.on;
      const started = performance.now();
      const readout = kit.tap(['ui:readout']);
      const hook = () => {
        const p = rover.body.translation();
        const v = rover.body.linvel();
        seen.frames++;
        const on = h.on;
        if (on !== last) {
          if (on >= 0) {
            seen.on.push(on);
            seen.fall = down;
          }
          last = on;
        }
        down = Math.max(0, -v.y);
        seen.top = Math.max(seen.top, p.y - K.ride);
        if (on < 0) {
          let near = Infinity;
          for (const crown of crowns) near = Math.min(near, Math.hypot(p.x - crown.x, p.y - K.ride - crown.y, p.z - crown.z));
          seen.far = Math.max(seen.far, near);
        }
        if (h.tether >= 0 && !seen.tether.includes(h.tether)) seen.tether.push(h.tether);
        const hop = h.hop;
        if (hop && !seen.hops.some((one) => one.from === hop.from && one.to === hop.to)) seen.hops.push(hop);
        if (h.leaving) {
          seen.leaving = true;
          seen.reachInDrop = Math.max(seen.reachInDrop, h.reach);
          if (opts.axis && performance.now() - started > opts.axisFrom) seen.axis = Math.max(seen.axis, Math.hypot(p.x - opts.axis.x, p.z - opts.axis.z));
        }
        if (h.thrust) seen.thrust = true;
        if (rover.held) seen.held = true;
        if (Z.ctx.state.cinematic) seen.cinematic = true;
        if (Z.ctx.cameraRig.scripted) seen.scripted = true;
        if (Z.ctx.state.inputLocked) seen.locked = true;
        if (hud && hud.inert) seen.inert = true;
        if (skip && !skip.hidden) seen.skip = true;
        seen.weight = Math.max(seen.weight, Z.edge.weight);
        seen.past = Math.max(seen.past, Z.edge.past);
        if (kit.ofExhibit(Z.ctx.interactions.focused)) seen.exhibit = true;
        for (const stray of strays) seen.stray = Math.min(seen.stray, Math.hypot(p.x - stray.x, p.y - stray.y, p.z - stray.z) - stray.radius);
        seen.puffs = Math.max(seen.puffs, r.puffs);
        if (r.mark.visible) seen.mark = true;
        seen.speed = Math.max(seen.speed, opts.speedFrom && performance.now() - started < opts.speedFrom ? 0 : Math.hypot(v.x, v.y, v.z));
        seen.down = Math.max(seen.down, down);
        if (opts.avoid) seen.avoid = Math.min(seen.avoid, Math.hypot(p.x - opts.avoid.x, p.z - opts.avoid.z));
      };
      kit.hooks.add(hook);
      return {
        seen,
        stop() {
          kit.hooks.delete(hook);
          readout.stop();
          for (const entry of readout.log) seen.readouts[entry.id] = (seen.readouts[entry.id] ?? 0) + 1;
          return { ...seen, top: Number.isFinite(seen.top) ? seen.top : null, stray: Number.isFinite(seen.stray) ? seen.stray : null, avoid: Number.isFinite(seen.avoid) ? seen.avoid : null, seconds: (performance.now() - started) / 1000 };
        },
      };
    },
    /**
     * One launch from rock `i` (`h.launch`), watched until the wheels stand on a rock again, on
     * Ceres's ground, or `ms` have passed. `controls`: held from the launch on. `roll`: a little
     * throttle until the wheels have left (a launch without a hop is a roll off the edge, and a
     * coasting rover may stop short of it).
     */
    async launch({ i, speed, off = 0, hop = true, late = false, controls = null, roll = false, ms = 12000, quiet = false, speedFrom = 0 }) {
      const Z = window.__zemanister;
      const h = kit.h();
      const rover = Z.ctx.rover;
      kit.drive();
      h.quiet = quiet;
      const before = { bumps: h.bumps, cues: h.cues, misses: h.misses, putBacks: h.putBacks, landings: h.landings, rescues: h.rescues };
      if (!h.launch(i, speed, off, hop, late)) return { error: `h.launch(${i}) was refused` };
      // The launch is a placement: what is heard counts from here.
      const heard = kit.tap(['rover:respawn', 'rover:teleport', 'rover:land']);
      const watch = kit.watch({ speedFrom });
      const hopTo = h.hop ? h.hop.to : null;
      if (controls) kit.drive(controls);
      else if (roll) kit.drive({ throttle: 0.4 });
      const started = performance.now();
      // It has to leave first: then a rock, or the ground.
      await kit.until(() => h.on < 0 && !rover.grounded, roll ? 5000 : 2500);
      if (roll) kit.drive();
      let puffsSoon = 0;
      const landed = await kit.until(() => h.on >= 0 || (rover.grounded && kit.over() < 0.7), ms);
      const seconds = (performance.now() - started) / 1000;
      const at = performance.now();
      const r = kit.r();
      await kit.until(() => {
        puffsSoon = Math.max(puffsSoon, r.puffs);
        return performance.now() - at > 250;
      }, 600);
      kit.drive();
      const seen = watch.stop();
      heard.stop();
      h.quiet = false;
      return { landed, on: h.on, seconds, hopTo, seen, puffsSoon, heard: heard.log, bumps: h.bumps - before.bumps, cues: h.cues - before.cues, misses: h.misses - before.misses, putBacks: h.putBacks - before.putBacks, landings: h.landings - before.landings, rescues: h.rescues - before.rescues, farthest: { ...h.farthest } };
    },
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      try {
        callback(time);
      } finally {
        for (const hook of [...kit.hooks]) {
          try {
            hook();
          } catch {
            kit.hooks.delete(hook);
          }
        }
      }
    });
  window.__hop = kit;
}

/** Wait until the rover stands on Ceres with nothing else in charge, the stair drawn and its place built. */
async function pageSettle({ ms }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const state = Z.state();
    return state.started && state.world === 'ceres' && !state.transit && !state.cinematic && !state.loading;
  }, ms);
  if (!ok) return { error: `the rover never stood on Ceres (world ${Z.state().world}, started ${Z.state().started}, loading ${Z.state().loading})` };
  if (!Z.systems['ceres:hop-rocks']) return { error: "there is no 'ceres:hop-rocks': the stair is not wired into Ceres's pack" };
  const site = Z.ctx.worlds.site('ceres:hop');
  if (!site) return { error: "Ceres's pack declares no place 'ceres:hop'" };
  const programs = Z.ctx.renderer.info.programs?.length ?? 0;
  const slow = [];
  let lastFrame = performance.now();
  const hook = () => {
    const now = performance.now();
    if (now - lastFrame > 40) slow.push(Math.round(now - lastFrame));
    lastFrame = now;
  };
  kit.hooks.add(hook);
  await site.ensure();
  kit.hooks.delete(hook);
  const built = await kit.until(() => Boolean(Z.systems['ceres:hop'] && Z.systems['ceres:hop'].debug), 20000);
  if (!built) return { error: "the place 'ceres:hop' was built and there is no system of that name" };
  await kit.sleep(2500);
  return { ok: true, programs, programsBuilt: Z.ctx.renderer.info.programs?.length ?? 0, slow };
}

/** Check 1. */
async function pageThere() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const r = kit.r();
  const [cx, cz] = kit.centre();
  const crowns = r.crowns();
  const exhibits = Object.values(kit.K.exhibits);
  const nearest = Math.min(...crowns.map((crown) => Math.min(...exhibits.map(([east, south]) => Math.hypot(crown.x - cx - east, crown.z - cz - south)))));
  const middle = Math.max(...crowns.map((crown) => Math.hypot(crown.x - cx, crown.z - cz)));
  const lip = Math.max(...crowns.map((crown) => Math.hypot(crown.x - cx, crown.z - cz) + crown.radius));
  const sites = {};
  for (const id of Object.keys(kit.K.exhibits)) {
    const site = Z.ctx.worlds.site(`ceres:${id}`);
    if (!site) {
      sites[id] = 'not declared';
      continue;
    }
    try {
      await site.ensure();
      sites[id] = site.state ?? 'ready';
    } catch (error) {
      sites[id] = `failed: ${error && error.message ? error.message : error}`;
    }
  }
  return { failures: [...Z.failures], crowns: crowns.length, nearest, middle, lip, plan: { failures: [...h.plan.failures], base: h.plan.base, ground: [...h.plan.ground], slope: h.plan.tongue.slope, turn: h.plan.turn }, solids: h.solids, strays: r.strays().count, counts: { ...r.counts }, sites };
}

/** Check 2: at each place, the push after a second, and one hop with the law on and one with it off. */
async function pageGround({ spots }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const [cx, cz] = kit.centre();
  const out = [];
  for (const spot of spots) {
    const row = { name: spot.name, push: null, hops: [] };
    for (const quiet of [false, true]) {
      kit.drive();
      await Z.teleport({ x: cx + spot.east, z: cz + spot.south, heading: 0 });
      h.quiet = quiet;
      await kit.sleep(1200);
      if (!quiet) row.push = rover.push.length();
      const from = kit.wheels();
      let top = from;
      kit.hop();
      const left = await kit.until(() => !rover.grounded, 1500);
      const started = performance.now();
      const back = await kit.until(() => {
        top = Math.max(top, kit.wheels());
        return rover.grounded;
      }, 6000);
      row.hops.push({ quiet, left, back, rise: top - from, seconds: (performance.now() - started) / 1000 });
      await kit.sleep(400);
    }
    h.quiet = false;
    out.push(row);
  }
  return out;
}

/** Check 3: the law at chosen points. `aim`: where a rock draws a rover that is beside or under it (AIM). */
function pageLaw({ aim }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const r = kit.r();
  const K = kit.K;
  const crowns = r.crowns();
  const ground = (x, z) => Z.ctx.terrain.heightAt(x, z);
  const seat = (i) => ({ x: crowns[i].x, y: crowns[i].y + K.ride + 0.3, z: crowns[i].z });
  const [cx, cz] = kit.centre();
  const c5 = crowns[5];
  const c7 = crowns[7];
  const s6 = seat(6);
  const s7 = seat(7);
  const mid = { x: (s6.x + s7.x) / 2, y: (s6.y + s7.y) / 2, z: (s6.z + s7.z) / 2 };
  const toward = (from, to, vector) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const far = Math.hypot(dx, dy, dz);
    const size = Math.hypot(vector.x, vector.y, vector.z);
    return size > 0 ? (vector.x * dx + vector.y * dy + vector.z * dz) / (far * size) : 0;
  };
  // Outward from rock 7's axis, on the side away from Ceres's centre (the chain's own side there).
  const outX = (c7.x - cx) / Math.hypot(c7.x - cx, c7.z - cz);
  const outZ = (c7.z - cz) / Math.hypot(c7.x - cx, c7.z - cz);
  const far = (metres, up) => {
    // `metres` from the axis: straight in from crown 7 towards Ceres's centre (the chain is an arc: nothing of it lies that way within 40 m).
    const x = c7.x - outX * metres;
    const z = c7.z - outZ * metres;
    return h.field(x, ground(x, z) + K.ride + up, z);
  };
  const size = (vector) => Math.hypot(vector.x, vector.y, vector.z);
  const under = h.field(c7.x + outX * (c7.radius - 0.3), c7.y + K.ride - 1.2, c7.z + outZ * (c7.radius - 0.3), 0, 0, 0, 7);
  const body = h.field(c7.x + outX * 0.5, c7.y + K.ride - 2, c7.z + outZ * 0.5, 0, 0, 0, 7);
  const midStill = h.field(mid.x, mid.y, mid.z, 0, 0, 0, 7);
  const midUp = h.field(mid.x, mid.y, mid.z, 0, 5, 0, 7);
  // That midpoint is under rock 7's plane: the rock draws it round its lip, to a point outside its edge on the midpoint's side.
  const aside = Math.hypot(mid.x - c7.x, mid.z - c7.z);
  const lip7 = { x: c7.x + ((mid.x - c7.x) / aside) * (c7.radius + aim.outside), y: c7.y + K.ride + aim.over, z: c7.z + ((mid.z - c7.z) / aside) * (c7.radius + aim.outside) };
  return {
    ground: size(h.field(c5.x, ground(c5.x, c5.z) + K.ride, c5.z)),
    crown: h.field(c7.x, c7.y + K.ride + 1, c7.z, 0, 0, 0, 7).weight,
    mid: { weight: midStill.weight, pull: size(midStill.pull), toward: toward(mid, s7, midStill.pull), toAim: toward(mid, lip7, midStill.pull), pullUp: size(midUp.pull), all: size(midStill), allUp: size(midUp) },
    over: h.field(s7.x, s7.y + 2, s7.z, 0, 2, 0, 7).y,
    far50: size(far(50, 30)),
    far50weight: far(50, 30).weight,
    far25: { letGo: far(25, 30).letGo, back: far(25, 30).x * outX + far(25, 30).z * outZ },
    far30low: size(far(30, 4)),
    under: { out: under.pull.x * outX + under.pull.z * outZ, up: under.pull.y },
    body: { out: body.pull.x * outX + body.pull.z * outZ },
  };
}

/** One launch: see `kit.launch`. */
function pageLaunch(args) {
  return window.__hop.launch(args);
}

/** Check 4, by the keys' own way: on rock 5, the page waits while the script holds W and presses Space. */
async function pageAwait({ rock, ms }) {
  const kit = window.__hop;
  const h = kit.h();
  const started = performance.now();
  const ok = await kit.until(() => h.on === rock, ms);
  return { ok, on: h.on, seconds: (performance.now() - started) / 1000, given: kit.given };
}

/** Stand the rover on rock `rock`. `release`: then hand the controls back to the keys, the pad and the touch stick, which `kit.put` has pinned. */
async function pagePut({ rock, release = false }) {
  const kit = window.__hop;
  const stood = await kit.put(rock);
  if (release) kit.release();
  return stood;
}

/** Check 6: from rest on rock `i`, the hop: where it is going, how high the wheels rise over that crown, where they come down. */
async function pageFromRest({ rock, ms }) {
  const kit = window.__hop;
  const h = kit.h();
  const stood = await kit.put(rock);
  if (!stood) return { error: `the rover does not stand on rock ${rock}` };
  const from = kit.wheels();
  const watch = kit.watch();
  kit.hop();
  await kit.until(() => h.on < 0, 1500);
  const hop = h.hop ? { ...h.hop } : null;
  const tether = h.tether;
  const started = performance.now();
  const landed = await kit.until(() => h.on >= 0, ms);
  const seen = watch.stop();
  return { hop, tether, landed, on: h.on, seconds: (performance.now() - started) / 1000, rise: seen.top - from };
}

/** Check 8: the nets. */
async function pageNets() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const out = {};
  // On rock 1, then laid across its lip: the net stands it on rock 1 again.
  await kit.put(1);
  let before = h.putBacks;
  let heard = kit.tap(['rover:respawn']);
  let started = performance.now();
  h.strand(1);
  let back = await kit.until(() => h.putBacks > before && h.on === 1, 5000);
  out.onRock = { back, seconds: (performance.now() - started) / 1000, putBacks: h.putBacks - before, on: h.on, respawns: heard.log.length };
  heard.stop();
  await kit.sleep(600);
  // Laid across rock 0's lip as a rover that has stood on no rock: the net stands it at the ramp's foot.
  before = h.putBacks;
  heard = kit.tap(['rover:respawn']);
  started = performance.now();
  h.strand(0, true);
  back = await kit.until(() => h.putBacks > before && rover.grounded, 5000);
  await kit.sleep(600);
  const p = rover.body.translation();
  const foot = h.plan.foot;
  out.atFoot = { back, seconds: (performance.now() - started) / 1000, putBacks: h.putBacks - before, on: h.on, fromFoot: Math.hypot(p.x - foot.footX, p.z - foot.footZ), over: kit.over(), respawns: heard.log.length };
  heard.stop();
  // And up the ramp from there, by the throttle: onto rock 0.
  const watch = kit.watch();
  kit.drive({ throttle: 0.7 });
  const up = await kit.until(() => h.on === 0, 9000);
  kit.drive();
  out.ramp = { up, on: h.on, seen: watch.stop().on };
  return out;
}

/** Check 9: the weight at rest on crown 7, parking there, and the thrust in a gap. */
async function pageFelt() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const out = {};
  await kit.put(7);
  out.weight = h.weight;
  const at = rover.body.translation();
  await kit.sleep(10000);
  const now = rover.body.translation();
  out.parked = { moved: Math.hypot(now.x - at.x, now.z - at.z), on: h.on };
  // In the gap towards rock 8: the pull with the throttle held against the law there without it.
  const size = (vector) => Math.hypot(vector.x, vector.y, vector.z);
  const sample = async (controls) => {
    h.launch(7, 3, 0, true);
    kit.drive(controls);
    await kit.until(() => h.on < 0 && kit.wheels() > kit.r().crowns()[7].y + 3, 4000);
    const p = rover.body.translation();
    const v = rover.body.linvel();
    const held = size(h.pull);
    const law = size(h.field(p.x, p.y, p.z, v.x, v.y, v.z, h.holder).pull);
    const got = { thrust: h.thrust, holder: h.holder, held, law, ratio: law > 0 ? held / law : null };
    await kit.until(() => h.on >= 0, 9000);
    kit.drive();
    await kit.sleep(400);
    return got;
  };
  out.throttle = await sample({ throttle: 1 });
  out.brake = await sample({ brake: true });
  return out;
}

/**
 * Check 10: one timed climb by a driver that steers. `thrust`: the throttle is held in the
 * air. `wrong`: on these rocks the first hop is made away from both neighbours, and flown hands
 * off. `driver`: its numbers (DRIVER). See the header.
 */
async function pageClimb({ thrust, wrong, driver, ms }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const rocks = h.plan.rocks;
  const crowns = kit.r().crowns();
  const last = rocks.length - 1;
  const headingTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
  const clamp = (value) => Math.max(-1, Math.min(1, value));
  const events = kit.tap(['activity:split', 'activity:finish', 'activity:cancel', 'ui:notice']);
  const watch = kit.watch();
  // The readouts of the climb itself, heard to the last landing only: the watch runs on past the finish (a cut-scene there would be seen), and from the finish the rover stands on the Lookout outside a climb, where the stair's readout is fed again.
  const fed = kit.tap(['ui:readout']);
  const ghosts = Z.systems.ghosts && Z.systems.ghosts.debug;
  const linked = () => Z.ctx.renderer.info.programs?.length ?? 0;
  const before = { programs: linked(), ghost: Boolean(ghosts && ghosts.built), misses: h.misses };
  if (!h.start()) return { error: 'h.start() was refused' };
  const counted = { phase: h.phase, on: null, held: rover.held };
  await kit.sleep(600);
  counted.on = h.on;
  counted.held = rover.held;
  if (!(await kit.until(() => h.phase === 'run', 9000))) return { error: `the climb never began (phase ${h.phase})` };
  // GO. What the countdown linked is the ghosts' (see the header, under 10): from here on nothing may be.
  const go = { programs: linked(), ghost: Boolean(ghosts && ghosts.built) };
  const D = driver;
  const placed = [];
  const legs = [];
  const wrongLeft = new Set(wrong);
  const began = performance.now();
  /** Metres a second along the nose (backwards: negative). */
  const along = () => {
    const v = rover.body.linvel();
    return -Math.sin(rover.heading) * v.x - Math.cos(rover.heading) * v.z;
  };
  /** Metres from the body along its nose (`way` 1) or its tail (-1) to the straight edge of the crown it stands on. */
  const room = (i, way) => {
    const p = rover.position;
    const fx = -Math.sin(rover.heading) * way;
    const fz = -Math.cos(rover.heading) * way;
    const dx = p.x - crowns[i].x;
    const dz = p.z - crowns[i].z;
    const edge = crowns[i].radius * 0.951;
    const out = dx * fx + dz * fz;
    return -out + Math.sqrt(Math.max(0, out * out - (dx * dx + dz * dz - edge * edge)));
  };
  while (h.phase === 'run' && performance.now() - began < ms) {
    const i = h.on;
    if (i < 0) {
      // Off its wheels outside a hop of the driver's own (a bounce, or rolled off an edge): hands off until it stands again, so that a throttle left on does not drive it off a crown unwatched.
      kit.drive();
      await kit.frame();
      continue;
    }
    if (i === last) break;
    const way = headingTo(crowns[i].x, crowns[i].z, crowns[i + 1].x, crowns[i + 1].z);
    // The wrong way is asked for until that hop has been made (a wheel that leaves the crown for a moment begins this rock again).
    const astray = wrongLeft.has(i);
    // Away from both neighbours: across the chain, on its outer side.
    const want = astray ? kit.wrap(way - (Math.PI * 2) / 3) : way;
    // What the driver did on this crown, for whoever reads the record: the speed it came at, the seconds each move took, the speed and the room at the hop, the rock the hop was held by.
    const leg = { rock: i, astray, came: along(), halted: 0, turned: 0, moves: 0, backed: 0, ran: 0, speed: null, lip: null, hop: null };
    legs.push(leg);
    // 0. The brakes (the throttle against the motion): to a crawl where it has to turn; where it is lined up already, only down to what it may roll on at.
    const most = Math.abs(kit.wrap(want - rover.heading)) > D.lined ? D.slow : D.roll;
    let clock = performance.now();
    while (h.on === i && Math.abs(along()) > most && performance.now() - clock < D.halt) {
      kit.drive({ throttle: along() > 0 ? -1 : 1, steer: 0 });
      await kit.frame();
    }
    leg.halted = (performance.now() - clock) / 1000;
    // 1. Turn to it: forwards with the lock one way, backwards with it the other, turning round where the leading end nears the edge. The wheels are turned for the way it is really rolling, and it is braked where that is not yet the way it means to go.
    let move = 1;
    clock = performance.now();
    while (h.on === i && Math.abs(kit.wrap(want - rover.heading)) > D.lined) {
      if (performance.now() - clock > D.patience) {
        // Not lined up in time: stood in line, and said.
        const back = astray ? 0 : 1.2;
        Z.ctx.rover.teleport(crowns[i].x + Math.sin(want) * back, crowns[i].z + Math.cos(want) * back, want, crowns[i].y);
        placed.push(i);
        await kit.sleep(300);
        break;
      }
      const speed = along();
      // (Only where the other end has more room: across a short chord of the crown neither has enough, and it would turn round on every frame.)
      if (room(i, move) < D.turn + D.turnPer * speed * speed && room(i, -move) > room(i, move)) {
        move = -move;
        leg.moves++;
      }
      const rolling = Math.abs(speed) > 0.3 ? Math.sign(speed) : move;
      const error = kit.wrap(want - rover.heading);
      kit.drive({ throttle: rolling !== move ? move : Math.abs(speed) < D.crawl ? 0.5 * move : 0, steer: Math.sign(error) * rolling });
      await kit.frame();
    }
    leg.turned = (performance.now() - clock) / 1000;
    if (h.on !== i) continue;
    // 2. Room for a run: only where there is too little, straight back until there is, or the tail is at the edge.
    clock = performance.now();
    if (room(i, 1) < D.room) {
      while (h.on === i && room(i, 1) < D.back && room(i, -1) > D.tail && performance.now() - clock < D.halt) {
        const speed = along();
        kit.drive({ throttle: speed > 0.8 ? -1 : speed > -1.2 ? -0.5 : 0, steer: 0 });
        await kit.frame();
      }
    }
    leg.backed = (performance.now() - clock) / 1000;
    // 3. The run, at the next crown's middle from wherever it stands and no faster than the hops were reckoned at, and the hop with the nose at the lip.
    clock = performance.now();
    while (h.on === i && room(i, 1) > D.lip && performance.now() - clock < D.run) {
      const p = rover.position;
      const aim = astray ? want : headingTo(p.x, p.z, crowns[i + 1].x, crowns[i + 1].z);
      kit.drive({ throttle: along() < D.speed ? 1 : 0, steer: clamp(kit.wrap(aim - rover.heading) * 3) });
      await kit.frame();
    }
    leg.ran = (performance.now() - clock) / 1000;
    if (h.on !== i) continue;
    leg.speed = along();
    leg.lip = room(i, 1);
    kit.hop();
    wrongLeft.delete(i);
    // 4. The air: the throttle is the hurry (not in a hop made the wrong way: hands off, that is a miss); the nose is turned to the way on from the next rock (not on Ceres's own two hops).
    const onward = i + 2 <= last && i >= 2 && !astray ? headingTo(crowns[i + 1].x, crowns[i + 1].z, crowns[i + 2].x, crowns[i + 2].z) : null;
    // (The air's own throttle from the press on: the run's is not carried into a flight that is to be hands off.)
    kit.drive({ throttle: thrust && !astray ? 1 : 0 });
    await kit.until(() => h.on < 0, 1000);
    leg.hop = h.hop ? h.hop.to : null;
    while (h.on < 0 && h.phase === 'run' && performance.now() - began < ms) {
      kit.drive({ throttle: thrust && !astray ? 1 : 0, steer: onward === null ? 0 : clamp(kit.wrap(onward - rover.heading) * 2) });
      await kit.frame();
    }
    kit.drive();
  }
  kit.drive();
  fed.stop();
  await kit.until(() => h.phase === 'idle', 4000);
  await kit.sleep(800);
  events.stop();
  const seen = watch.stop();
  const finish = events.log.find((entry) => entry.type === 'activity:finish') ?? null;
  const cancel = events.log.find((entry) => entry.type === 'activity:cancel') ?? null;
  const splits = events.log.filter((entry) => entry.type === 'activity:split').map((entry) => ({ label: entry.label, time: entry.time, delta: entry.delta }));
  let board = null;
  Z.ctx.scene.traverse((node) => {
    if (node.name === 'ceres-hop-foot') board = true;
  });
  return {
    counted,
    finish: finish ? { value: finish.value, improved: finish.improved, previous: finish.previous, medal: finish.medal } : null,
    cancel: cancel ? cancel.reason : null,
    splits,
    placed,
    legs,
    misses: h.misses - before.misses,
    seen,
    fed: fed.log.filter((entry) => entry.id === 'ceres:hop').length,
    top: h.top,
    highest: h.highest,
    again: h.again,
    board,
    // Linked from GO to the end; and in the countdown, with whether the ghost was built in it.
    programs: linked() - go.programs,
    countdown: { programs: go.programs - before.programs, ghost: go.ghost && !before.ghost },
    record: Z.ctx.activities.record('ceres.hop'),
    ghost: ghosts ? ghosts.kept('ceres.hop') : null,
    replay: ghosts && ghosts.replay ? ghosts.replay.state : null,
    notices: events.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text),
  };
}

/** Check 21: with a ghost kept, the next climb's replay comes on. */
async function pageReplay() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const ghosts = Z.systems.ghosts && Z.systems.ghosts.debug;
  if (!ghosts) return { error: "there is no 'ghosts' system" };
  if (!h.start()) return { error: 'h.start() was refused' };
  const on = await kit.until(() => ghosts.replay && ghosts.replay.state === 'on', 9000);
  const state = ghosts.replay ? ghosts.replay.state : null;
  Z.ctx.activities.cancel('hop.mjs');
  await kit.sleep(500);
  return { on, state, kept: ghosts.kept('ceres.hop') };
}

/** Check 11: the ways out of a climb. */
async function pageWays() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const out = {};
  const begin = async () => {
    if (!h.start()) return false;
    return kit.until(() => h.phase === 'run', 9000);
  };
  // The reset key.
  out.reset = { began: await begin() };
  let heard = kit.tap(['activity:cancel']);
  Z.ctx.events.emit('action:reset');
  await kit.sleep(900);
  out.reset.reason = heard.log[0] ? heard.log[0].reason : null;
  out.reset.zone = Z.state().zone;
  out.reset.push = rover.push.length();
  out.reset.held = rover.held;
  out.reset.again = h.again;
  heard.stop();
  const again = Z.ctx.interactions.all.find((item) => item.id === 'ceres-hop-again');
  if (again && again.onActivate) again.onActivate();
  out.reset.restarted = await kit.until(() => h.phase !== 'idle', 2000);
  await kit.until(() => h.phase === 'run', 9000);
  // A quick trip: the interface's event, then its placement.
  heard = kit.tap(['activity:cancel']);
  Z.ctx.events.emit('rover:travel', { id: 'commons' });
  await Z.teleport('commons');
  await kit.sleep(700);
  out.trip = { reason: heard.log[0] ? heard.log[0].reason : null, again: h.again, held: rover.held, phase: h.phase };
  heard.stop();
  // Another world and back: nothing of the stair on the Moon, nothing held.
  out.moon = { began: await begin() };
  heard = kit.tap(['activity:cancel']);
  const went = await Z.teleport('landing');
  await kit.sleep(1500);
  out.moon.went = went;
  out.moon.world = Z.state().world;
  out.moon.reason = heard.log[0] ? heard.log[0].reason : null;
  out.moon.push = rover.push.length();
  out.moon.held = rover.held;
  out.moon.readouts = 0;
  heard.stop();
  const readouts = kit.tap(['ui:readout']);
  await kit.sleep(1000);
  out.moon.readouts = readouts.log.filter((entry) => entry.id === 'ceres:hop').length;
  readouts.stop();
  await Z.teleport('commons');
  await kit.until(() => Z.state().world === 'ceres' && !Z.state().loading, 20000);
  await kit.sleep(1200);
  out.moon.back = { world: Z.state().world, push: rover.push.length(), held: rover.held, free: h.free };
  // Weightless: the climb is cancelled and the law is silent where the rover is.
  out.afloat = { began: await begin() };
  heard = kit.tap(['activity:cancel']);
  await kit.put(4);
  rover.setWeightless({});
  await kit.sleep(500);
  out.afloat.reason = heard.log[0] ? heard.log[0].reason : null;
  out.afloat.free = h.free;
  out.afloat.letGo = h.letGo;
  out.afloat.reach = h.reach;
  out.afloat.pull = Math.hypot(h.pull.x, h.pull.y, h.pull.z);
  out.afloat.push = rover.push.length();
  heard.stop();
  rover.setWeightless(null);
  await Z.teleport('commons');
  await kit.sleep(600);
  return out;
}

/** Check 12: a drag in mid-air. The page starts a long flight and says when the rover is in the air; the script drags; the page says how far the view turned. */
async function pagePlayedBegin() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  await kit.put(5);
  h.launch(5, 0, 0, true);
  await kit.until(() => h.on < 0, 2000);
  await kit.sleep(500);
  return { air: h.on < 0, yaw: Z.ctx.cameraRig.yaw, cinematic: Z.ctx.state.cinematic, locked: Z.ctx.state.inputLocked, scripted: Z.ctx.cameraRig.scripted };
}

async function pagePlayedEnd({ yaw }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const air = h.on < 0;
  const turned = Math.abs(kit.wrap(Z.ctx.cameraRig.yaw - yaw));
  await kit.until(() => h.on >= 0, 9000);
  return { air, turned, on: h.on };
}

/** Check 13: the Lookout. The arguments are the cairn's (LOOKOUT). */
async function pageLookout({ short, ram, hold, met, stopped, span, more }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  const crowns = kit.r().crowns();
  const top = crowns[crowns.length - 1];
  const out = {};
  /** The lens's elevation about the rover, radians. */
  const pitch = () => {
    const p = rover.position;
    return Math.atan2(camera.position.y - (p.y + 0.5), Math.hypot(camera.position.x - p.x, camera.position.z - p.z));
  };
  // The far-cull's counts are on the system itself (core/farcull.ts): it has no `debug`.
  const farcull = Z.systems.farcull;
  await kit.put(crowns.length - 1);
  await kit.sleep(3000);
  out.rest = { pitch: pitch(), lens: camera.position.y, hidden: farcull ? farcull.counts.hidden : null, hint: Z.ctx.cameraRig.rest.pitch };
  // Turned to face the ship on the pad, where the port's view would have its say.
  const pad = Z.ctx.worlds.current.pad;
  const p = rover.body.translation();
  await Z.teleport({ x: p.x, z: p.z, heading: Math.atan2(-(pad.x - p.x), -(pad.z - p.z)), surfaceY: top.y });
  await kit.sleep(3000);
  out.facing = { pitch: pitch(), lens: camera.position.y, hidden: farcull ? farcull.counts.hidden : null, hint: Z.ctx.cameraRig.rest.pitch, on: h.on };
  // To the cairn: its prompt, and the light.
  const cairn = Z.ctx.interactions.all.find((item) => item.id === 'ceres-hop-beacon') ?? null;
  out.listed = cairn !== null;
  if (cairn) {
    const dx = cairn.position.x - top.x;
    const dz = cairn.position.z - top.z;
    const far = Math.hypot(dx, dz);
    // Stood 2.4 m short of it on the line from the middle, facing it.
    await Z.teleport({ x: top.x + (dx / far) * (far - 2.4), z: top.z + (dz / far) * (far - 2.4), heading: Math.atan2(-dx, -dz), surfaceY: top.y });
    await kit.sleep(900);
    const focused = Z.ctx.interactions.focused;
    out.focused = focused ? { id: focused.id, prompt: focused.prompt } : null;
    if (focused && focused.id === cairn.id && focused.onActivate) focused.onActivate();
    await kit.sleep(400);
    out.lit = h.beacon;
    // Driven at it at `ram` m/s: it stops the rover. From `short` metres short of its middle, at the throttle that holds that speed on the crown (see the header, under 13).
    await Z.teleport({ x: top.x + (dx / far) * (far - short), z: top.z + (dz / far) * (far - short), heading: Math.atan2(-dx, -dz), surfaceY: top.y });
    await kit.sleep(500);
    rover.body.setLinvel({ x: (dx / far) * ram, y: 0, z: (dz / far) * ram }, true);
    const watch = kit.watch({ avoid: { x: cairn.position.x, z: cairn.position.z } });
    kit.drive({ throttle: hold });
    const began = performance.now();
    // When the nose came to the stones and how fast the body was then; when its speed was first under `stopped`; the most its nose came up, radians.
    let reached = null;
    let under = null;
    let nose = 0;
    /** The body's speed over the ground now; and what is kept of this frame. `room`: its distance from the cairn's middle, in plan. */
    let room = Infinity;
    const look = () => {
      const now = rover.body.linvel();
      const here = rover.body.translation();
      const q = rover.body.rotation();
      const speed = Math.hypot(now.x, now.z);
      const seconds = (performance.now() - began) / 1000;
      room = Math.hypot(cairn.position.x - here.x, cairn.position.z - here.z);
      if (reached === null && room <= met) reached = { seconds, speed };
      if (under === null && speed < stopped) under = seconds;
      // (The chassis's forward is its -z: how far that points up.)
      nose = Math.max(nose, Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.x - q.y * q.z)))));
      return speed;
    };
    // The slowest it is in the `span` seconds; and at their end, with the throttle still held, how fast it is and how much of that is towards the cairn.
    let least = Infinity;
    await kit.until(() => {
      least = Math.min(least, look());
      return false;
    }, span * 1000);
    const v = rover.body.linvel();
    const at = rover.body.translation();
    const gap = Math.hypot(cairn.position.x - at.x, cairn.position.z - at.z) || 1;
    const nearest = watch.stop().avoid;
    // `more` seconds on, the throttle still held: a rover that went on up the stones and over would be nearer now.
    let later = Infinity;
    await kit.until(() => {
      look();
      later = Math.min(later, room);
      return false;
    }, more * 1000);
    const end = rover.body.linvel();
    kit.drive();
    out.rammed = {
      speed: Math.hypot(v.x, v.z),
      least,
      closing: (v.x * (cairn.position.x - at.x) + v.z * (cairn.position.z - at.z)) / gap,
      nearest,
      later: { nearest: later, speed: Math.hypot(end.x, end.z), room },
      reached,
      under,
      nose: (nose * 180) / Math.PI,
      on: h.on,
    };
    // Across the crown 2 m from it: nothing unseen in the way.
    const sx = -dz / far;
    const sz = dx / far;
    await Z.teleport({ x: cairn.position.x - (dx / far) * 2 - sx * 3, z: cairn.position.z - (dz / far) * 2 - sz * 3, heading: Math.atan2(-sx, -sz), surfaceY: top.y });
    await kit.sleep(600);
    let low = Infinity;
    let high = -Infinity;
    rover.body.setLinvel({ x: sx * 2, y: 0, z: sz * 2 }, true);
    kit.drive({ throttle: 0.3 });
    await kit.until(() => {
      const y = rover.body.translation().y;
      low = Math.min(low, y);
      high = Math.max(high, y);
      return false;
    }, 2200);
    kit.drive();
    out.across = { span: high - low, on: h.on };
  }
  // On the ground under it: nothing is offered.
  await Z.teleport({ x: top.x, z: top.z, heading: 0 });
  await kit.sleep(900);
  const under = Z.ctx.interactions.focused;
  out.under = { focused: under ? under.id : null, listed: Z.ctx.interactions.all.some((item) => item.id === 'ceres-hop-beacon') };
  return out;
}

function pageBeacon() {
  return window.__hop.h().beacon;
}

/** Check 14: off the Lookout along `way` degrees from its lane (0: down the lane) at `speed`, hands on a little throttle; watched to the ground or back onto a rock. */
async function pageLeave({ way, speed, ms }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const plan = h.plan;
  const crowns = kit.r().crowns();
  const top = crowns[crowns.length - 1];
  const turn = (way * Math.PI) / 180;
  const dx = plan.lane.x * Math.cos(turn) - plan.lane.z * Math.sin(turn);
  const dz = plan.lane.x * Math.sin(turn) + plan.lane.z * Math.cos(turn);
  kit.drive();
  const drops = h.drops;
  await Z.teleport({ x: top.x + dx * 1.5, z: top.z + dz * 1.5, heading: Math.atan2(-dx, -dz), surfaceY: top.y });
  await kit.until(() => h.on === crowns.length - 1, 3000);
  await kit.sleep(500);
  const heard = kit.tap(['rover:respawn', 'rover:teleport', 'rover:land']);
  const watch = kit.watch({ axis: { x: plan.drop.x, z: plan.drop.z }, axisFrom: 4000 });
  rover.body.setLinvel({ x: dx * speed, y: 0, z: dz * speed }, true);
  kit.drive({ throttle: 0.35 });
  await kit.until(() => h.on < 0, 6000);
  const leftAt = performance.now();
  kit.drive();
  const leaving = await kit.until(() => h.leaving, 1000);
  const sinceLeft = (performance.now() - leftAt) / 1000;
  const ended = await kit.until(() => rover.grounded, ms);
  const seconds = (performance.now() - leftAt) / 1000;
  await kit.sleep(500);
  const p = rover.body.translation();
  const seen = watch.stop();
  heard.stop();
  return { leaving, sinceLeft, ended, seconds, on: h.on, over: kit.over(), fromAxis: Math.hypot(p.x - plan.drop.x, p.z - plan.drop.z), drops: h.drops - drops, seen, heard: heard.log };
}

/** Check 15: the moonlets stand still. */
async function pageStill() {
  const kit = window.__hop;
  const r = kit.r();
  const before = JSON.stringify(r.moonlets());
  await kit.sleep(2000);
  return { same: JSON.stringify(r.moonlets()) === before, count: r.moonlets().length, moving: r.moving };
}

/** Check 16: what is seen from rest on a crown facing the next rock; and the mark. */
async function pageSeen({ rocks }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const r = kit.r();
  const rover = Z.ctx.rover;
  const crowns = r.crowns();
  const out = { views: [], shadows: Z.ctx.quality.settings.shadows };
  for (const rock of rocks) {
    await kit.put(rock);
    await kit.sleep(2500);
    out.views.push({ rock, ...r.seen(rock + 1), marker2: { ...r.marker } });
  }
  // The mark: at rest on a crown; in the air over the next crown; under its plane.
  await kit.put(5);
  await kit.sleep(600);
  const p = rover.body.translation();
  out.rest = { visible: r.mark.visible, cell: r.mark.cell, off: Math.hypot(r.mark.x - p.x, r.mark.z - p.z), over: r.mark.y - crowns[5].y, casts: r.casts };
  h.launch(5, 4.5, 0, true);
  let above = null;
  let below = null;
  // The launch leaves the stair saying "on rock 5" until the wheels are off it: the flight is watched from there, not from the launch (which would end the watch on its first frame).
  await kit.until(() => h.on < 0, 2500);
  await kit.until(() => {
    const at = rover.body.translation();
    const overSix = Math.hypot(at.x - crowns[6].x, at.z - crowns[6].z) <= crowns[6].radius - 0.3;
    const wheels = at.y - kit.K.ride;
    if (h.on < 0 && overSix && wheels > crowns[6].y + 0.3 && h.holder === 6) above = { visible: r.mark.visible, cell: r.mark.cell, over: r.mark.y - crowns[6].y, off: Math.hypot(r.mark.x - at.x, r.mark.z - at.z) };
    if (h.on < 0 && wheels < crowns[6].y - 0.2 && wheels > crowns[5].y + 1.5) below = { visible: r.mark.visible };
    return h.on >= 0;
  }, 9000);
  out.above = above;
  out.below = below;
  // The shadow pass: the frame's draw calls with the stair shown and hidden.
  await kit.put(5);
  await kit.sleep(800);
  let group = null;
  Z.ctx.scene.traverse((node) => {
    if (node.name === 'ceres-hop' && node.userData.selfCulled) group = node;
  });
  if (group) {
    const own = { ...r.counts };
    const shown = await Z.renderStats();
    group.visible = false;
    await kit.frame();
    const hidden = await Z.renderStats();
    group.visible = true;
    out.pass = { own: own.drawCalls, shown: shown.calls, hidden: hidden.calls };
  }
  // The moonlets, twenty times through a minute.
  const moon = { samples: 0, out: [Infinity, -Infinity], under: [Infinity, -Infinity], count: r.moonlets().length };
  for (let n = 0; n < 20 && moon.count > 0; n++) {
    for (const one of r.moonlets()) {
      const crown = crowns[one.rock];
      const share = Math.hypot(one.x - crown.x, one.z - crown.z) / crown.radius;
      moon.out = [Math.min(moon.out[0], share), Math.max(moon.out[1], share)];
      moon.under = [Math.min(moon.under[0], crown.y - one.y), Math.max(moon.under[1], crown.y - one.y)];
      moon.samples++;
    }
    await kit.sleep(3000);
  }
  out.moon = moon;
  return out;
}

/** Check 17: the frame's draw calls at a view: four ways from a point on the ground, or at rest on a rock. */
async function pageCalls({ view }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const [cx, cz] = kit.centre();
  const r = kit.r();
  const out = { own: null, calls: [], triangles: [] };
  if (view.rock !== undefined) {
    await kit.put(view.rock);
    await kit.sleep(3000);
    const stats = await Z.renderStats();
    out.calls.push(stats.calls);
    out.triangles.push(stats.triangles);
  } else {
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const at = view.zone ? Z.ctx.worlds.current.zones.find((zone) => zone.id === view.zone).spawn : { x: cx + view.east, z: cz + view.south };
      await Z.teleport({ x: at.x, z: at.z, heading });
      await kit.sleep(1800);
      const stats = await Z.renderStats();
      out.calls.push(stats.calls);
      out.triangles.push(stats.triangles);
    }
  }
  out.own = { ...r.counts };
  out.lens = Z.ctx.camera.position.y;
  out.programs = Z.ctx.renderer.info.programs?.length ?? 0;
  return out;
}

/** Check 19: wait for the wheels to leave rock `rock`, and for where they come down; `h.thrust` and what the stick says meanwhile. */
async function pageHands({ rock, ms }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const left = await kit.until(() => h.on < 0, 4000);
  const hop = h.hop ? { ...h.hop } : null;
  let thrust = false;
  let throttle = 0;
  const landed = await kit.until(() => {
    if (h.thrust) thrust = true;
    throttle = Math.max(throttle, Z.ctx.input.state.throttle);
    return h.on >= 0;
  }, ms);
  return { left, hop, thrust, throttle, landed, on: h.on, from: rock, device: Z.ctx.input.lastDevice };
}

function pageTouch() {
  const box = (selector) => {
    const node = document.querySelector(selector);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return rect.width > 0 ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  };
  return { hop: box('.touch-btn--hop'), brake: box('.touch-btn--brake'), stick: box('.touch-stick'), touch: window.__zemanister.ctx.isTouch };
}

/** In the air off rock 5 with the brake's button held: the pull against the law at that point (it must be the same). */
async function pageBraked() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const p = rover.body.translation();
  const v = rover.body.linvel();
  const held = Math.hypot(h.pull.x, h.pull.y, h.pull.z);
  const law = h.field(p.x, p.y, p.z, v.x, v.y, v.z, h.holder).pull;
  return { air: h.on < 0, brake: Z.ctx.input.state.brake, thrust: h.thrust, held, law: Math.hypot(law.x, law.y, law.z) };
}

/** Check 20: from the Moon, Ceres is taken down: what is left. */
async function pageLeaves() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const solids = kit.h().solids;
  await Z.teleport('landing');
  await kit.until(() => Z.state().world === 'moon' && !Z.state().loading, 30000);
  await kit.sleep(2500);
  const got = Z.unload('ceres');
  return { solids, ok: got.ok, left: got.left, systems: got.systems, pushes: Z.ctx.rover.push.length(), stair: Boolean(Z.systems['ceres:hop'] || Z.systems['ceres:hop-rocks']) };
}

/** The build plan's addition: a rover that flies itself, held beside rock 6 for `seconds`. */
async function pageHover({ seconds }) {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const h = kit.h();
  const rover = Z.ctx.rover;
  const flight = Z.systems.flight && Z.systems.flight.debug;
  const solo = flight && flight.solo;
  if (!solo) return { error: "the flight shows no 'solo' to fly the rover with" };
  const crowns = kit.r().crowns();
  // Having stood on rock 3.
  await kit.put(3);
  const [cx, cz] = kit.centre();
  const plate = solo.plate;
  await Z.teleport({ x: plate.x, z: plate.z, heading: 0 });
  await kit.sleep(900);
  if (!solo.start('moon')) return { error: 'the flight did not begin from the plate' };
  kit.drive({ hop: true });
  const up = await kit.until(() => !solo.active || solo.altitude >= 6, 20000);
  kit.drive();
  if (!up || !solo.active) return { error: 'the rover did not lift off' };
  // Beside rock 6, on Ceres's side of it, level with its crown.
  const six = crowns[6];
  const inX = (cx - six.x) / Math.hypot(cx - six.x, cz - six.z);
  const inZ = (cz - six.z) / Math.hypot(cx - six.x, cz - six.z);
  const at = { x: six.x + inX * (six.radius + 2.5), y: six.y + kit.K.ride, z: six.z + inZ * (six.radius + 2.5) };
  const p = rover.body.translation();
  rover.shift(at.x - p.x, at.y - p.y, at.z - p.z);
  const before = { rescues: h.rescues, putBacks: h.putBacks };
  const heard = kit.tap(['rover:teleport', 'rover:respawn', 'ui:notice']);
  const readouts = kit.tap(['ui:readout']);
  let busy = true;
  let free = false;
  let holder = false;
  // The stair's own two pushes, read from the stair on every frame: the most of its pull, of H and of W, and the least the rover weighs (Ceres's own, whole, where the weight push gives nothing).
  const stair = { pull: 0, letGo: 0, reach: 0, weight: Infinity, gravity: h.plan.hop.gravity };
  const hold = () => {
    const now = rover.body.translation();
    if (Math.hypot(now.x - at.x, now.y - at.y, now.z - at.z) > 0.6) rover.shift(at.x - now.x, at.y - now.y, at.z - now.z);
    rover.body.setLinvel({ x: 0.2, y: 0, z: 0 }, true);
    if (!Z.ctx.flight.busy) busy = false;
    if (h.free) free = true;
    if (h.holder >= 0 || h.inAir) holder = true;
    const pull = h.pull;
    stair.pull = Math.max(stair.pull, Math.hypot(pull.x, pull.y, pull.z));
    stair.letGo = Math.max(stair.letGo, h.letGo);
    stair.reach = Math.max(stair.reach, h.reach);
    stair.weight = Math.min(stair.weight, h.weight);
  };
  kit.hooks.add(hold);
  await kit.sleep(seconds * 1000);
  kit.hooks.delete(hold);
  heard.stop();
  readouts.stop();
  const ids = {};
  for (const entry of readouts.log) ids[entry.id] = (ids[entry.id] ?? 0) + 1;
  const push = rover.push.length();
  solo.end();
  await kit.until(() => !solo.active && !rover.weightless, 6000);
  return { busy, free, holder, push, stair, rescues: h.rescues - before.rescues, putBacks: h.putBacks - before.putBacks, teleports: heard.log.filter((entry) => entry.type !== 'ui:notice').length, notices: heard.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text), ids };
}

/** The build plan's addition: on rock 6, the page watches the lens while the script zooms out and sweeps the view. */
async function pageLensBegin() {
  const kit = window.__hop;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  const r = kit.r();
  const strays = r.strays().at;
  const world = Z.ctx.physics.world;
  const rapier = Z.ctx.rapier;
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  const fixedOnly = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  await kit.put(6);
  const seen = { frames: 0, most: 0, pulled: 0, byStray: 0, strayOnLine: 0 };
  window.__hopLens = seen;
  const hook = () => {
    const p = rover.position;
    const pivot = { x: p.x, y: p.y + 0.5, z: p.z };
    const dx = camera.position.x - pivot.x;
    const dy = camera.position.y - pivot.y;
    const dz = camera.position.z - pivot.z;
    const far = Math.hypot(dx, dy, dz);
    seen.frames++;
    seen.most = Math.max(seen.most, far);
    // Where the lens would stand with nothing in the way: the most it has stood off, along this line.
    const full = seen.most;
    if (far < 0.5) return;
    const ux = dx / far;
    const uy = dy / far;
    const uz = dz / far;
    // A stray on that line, between the rover and where the lens would be.
    let stray = false;
    for (const one of strays) {
      const along = (one.x - pivot.x) * ux + (one.y - pivot.y) * uy + (one.z - pivot.z) * uz;
      if (along < 0 || along > full) continue;
      if (Math.hypot(one.x - pivot.x - ux * along, one.y - pivot.y - uy * along, one.z - pivot.z - uz * along) < one.radius + 0.4) stray = true;
    }
    if (stray) seen.strayOnLine++;
    if (far > full * 0.9) return;
    seen.pulled++;
    // Pulled in: by something fixed on that line (a rock of the chain, as any structure does), or not.
    ray.origin.x = pivot.x;
    ray.origin.y = pivot.y;
    ray.origin.z = pivot.z;
    ray.dir.x = ux;
    ray.dir.y = uy;
    ray.dir.z = uz;
    const fixed = world.castRay(ray, full, true, fixedOnly, undefined, undefined, rover.body);
    if (stray && !fixed) seen.byStray++;
  };
  kit.hooks.add(hook);
  window.__hopLensStop = () => kit.hooks.delete(hook);
  return { on: kit.h().on, strays: strays.length };
}

function pageLensEnd() {
  window.__hopLensStop();
  return { ...window.__hopLens, zoom: window.__zemanister.ctx.cameraRig.zoom };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('hop.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`hop.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('hop.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`hop.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!BUDGET[tier]) {
  console.error(`hop.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('hop.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const between = (value, low, high) => typeof value === 'number' && value >= low && value <= high;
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
/** One expectation: `ok` null is "not judged". */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(36)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};

console.log('[hop] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what is said and kept, not GPU time.');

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

const KIT = { ride: RIDE, exhibits: EXHIBITS, exhibitRadius: EXHIBIT_RADIUS };

/** A page of its own on Ceres, with storage of its own (or `context`'s), the stair's place built. */
async function open(params = {}, opts = {}) {
  const context = opts.context ?? (await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 }));
  if (!opts.context) await context.addInitScript(installKit, KIT);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries({ autostart: '1', mute: '1', q: tier, rocket: '3', zone: 'commons', companion: '0', meteors: '0', mark: '0', ...params })) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  const got = await within(page.evaluate(pageSettle, { ms: timeout }), timeout + 60000, 'arriving on Ceres');
  if (got.error) throw new Error(got.error);
  return { context, page, built: got };
}

const launch = (page, args) => within(page.evaluate(pageLaunch, args), 40000, `the launch from rock ${args.i}`);
const quietOf = (heard) => heard.filter((entry) => entry.type === 'rover:respawn' || entry.type === 'rover:teleport').length;

try {
  /* ------------------------------------------------------------------ there */
  if (only.includes('there')) {
    console.log('\nthere (check 1)');
    const { context, page, built } = await open();
    const got = await within(page.evaluate(pageThere), 120000, 'check 1');
    record.there = { ...got, built };
    add('there', 'nothing failed to build', got.failures.length === 0, got.failures.length === 0 ? 'no failure recorded' : got.failures.join('; '));
    add('there', 'twelve crowns', got.crowns === 12, `${got.crowns} crowns, ${got.solids.hulls} hulls and ${got.solids.balls} balls for ${got.strays} strays; turned ${num(got.plan.turn, 1)} degrees`);
    add('there', 'clear of the exhibits', got.nearest >= THERE.exhibit, `the nearest crown is ${num(got.nearest, 1)} m from an exhibit's centre (at least ${THERE.exhibit})`);
    add('there', 'inside the rim', got.middle <= THERE.middle + 1e-6 && got.lip <= THERE.lip + 1e-6, `the furthest middle ${num(got.middle, 1)} m out (at most ${THERE.middle}), the furthest lip ${num(got.lip, 1)} m (at most ${THERE.lip})`);
    add('there', 'the plan holds', got.plan.failures.length === 0, got.plan.failures.length === 0 ? `the ground under rocks 1 to 3 is ${got.plan.ground.slice(1).map((value) => num(value)).join(', ')} m off the ground under rock 0; the ramp's slope ${num(got.plan.slope)}` : got.plan.failures.join('; '));
    const bad = Object.entries(got.sites).filter(([, state]) => state !== 'ready');
    add('there', 'the four exhibits build', bad.length === 0, bad.length === 0 ? 'all ready' : bad.map(([id, state]) => `${id}: ${state}`).join(', '));
    add('there', 'programs', null, `${built.programs} before the place was built, ${built.programsBuilt} after; frames over 40 ms while it built: ${built.slow.length ? built.slow.join(', ') : 'none'}`);
    await context.close();
  }

  /* ----------------------------------------------------------------- ground */
  if (only.includes('ground')) {
    console.log('\nground (check 2)');
    const { context, page } = await open();
    const spots = [
      { name: 'the spawn', east: 0, south: 82 },
      { name: 'the yard gate', east: -52, south: 16 },
      { name: 'the hall gate', east: -20, south: -38 },
      { name: 'the why gate', east: 30, south: -32 },
      { name: 'the teams gate', east: 56, south: 18 },
      // `tube`: inside the stair's tube, where the law lightens the top of a hop (see the header, under 2).
      { name: 'under rock 4', east: 70.3, south: -57.7, tube: true },
      { name: 'under rock 7', east: 37.7, south: -82.8, tube: true },
      // (Not under its middle: a crater's rim lies there, and a hop off a slope is not Ceres's level hop.)
      { name: "under the Lookout's lip", east: -13, south: -88.5, tube: true },
      { name: "the drop's foot", east: -5.3, south: -77.5, tube: true },
    ];
    const got = await within(page.evaluate(pageGround, { spots }), 240000, 'check 2');
    record.ground = got;
    for (const [index, row] of got.entries()) {
      const tube = spots[index].tube === true;
      const off = row.hops.find((hop) => hop.quiet);
      // Ceres's own hop; and, under the stair with the law on, the same place's hop with the law off, a little lighter at its top.
      const own = (hop) => Math.abs(hop.rise - HOP.apex) <= HOP.apexSlack && Math.abs(hop.seconds - HOP.seconds) <= HOP.secondsSlack;
      const lighter = (hop) => off !== undefined && hop.rise - off.rise <= HOP.tube.higher && between(hop.seconds - off.seconds, 0, HOP.tube.longer);
      const hops = row.hops.every((hop) => hop.left && hop.back && (tube && !hop.quiet ? lighter(hop) : own(hop)));
      add('ground', row.name, row.push < 1e-6 && hops, `push ${num(row.push, 3)} m/s²; a hop rises ${row.hops.map((hop) => `${num(hop.rise)} m in ${num(hop.seconds)} s${hop.quiet ? ' (law off)' : ''}`).join(', ')}${tube ? ` (under the stair: with the law on, no shorter and at most ${HOP.tube.longer} s longer and ${HOP.tube.higher} m higher than with it off)` : ''}`);
    }
    await context.close();
  }

  /* -------------------------------------------------------------------- law */
  if (only.includes('law')) {
    console.log('\nlaw (check 3)');
    const { context, page } = await open();
    const got = await page.evaluate(pageLaw, { aim: AIM });
    record.law = got;
    add('law', 'on the ground under rock 5', got.ground < 1e-6, `${num(got.ground, 3)} m/s²`);
    add('law', '1 m over crown 7', between(got.crown, 2.2, 2.6), `weighs ${num(got.crown)} m/s² (2.2 to 2.6)`);
    add('law', 'between seats 6 and 7', Math.abs(got.mid.weight) <= 0.4 && between(got.mid.pull, 2.2, 4.0) && got.mid.toAim > AIM.toAim && got.mid.toward > AIM.toSeat, `weighs ${num(got.mid.weight)} m/s²; pulled at ${num(got.mid.pull)} m/s² (2.2 to 4.0), ${num(got.mid.toAim, 3)} of it towards the aim round rock 7's lip (${AIM.outside} m outside crown 7's edge, ${AIM.over} m over standing height; more than ${AIM.toAim}), ${num(got.mid.toward, 3)} of it towards seat 7 (more than ${AIM.toSeat})`);
    add('law', 'no drag on a rise to the holder', Math.abs(got.mid.pullUp - got.mid.pull) < 1e-6 && Math.abs(got.mid.allUp - got.mid.all) < 0.05, `at 5 m/s up the pull is ${num(got.mid.pullUp)} m/s² and both pushes ${num(got.mid.allUp)} (at rest ${num(got.mid.all)})`);
    add('law', '2 m over seat 7, rising', got.over <= -7, `${num(got.over)} m/s² (at least 7 down)`);
    add('law', '50 m from the axis, 30 m up', got.far50 < 1e-6 && Math.abs(got.far50weight - 4.5) < 1e-6, `${num(got.far50, 3)} m/s² of push; it weighs ${num(got.far50weight)}`);
    add('law', '25 m from the axis, 30 m up', got.far25.letGo < 1e-6 && got.far25.back >= 10, `Ceres has let go of ${num(got.far25.letGo, 3)} of it; ${num(got.far25.back)} m/s² back towards the axis (at least 10)`);
    add('law', '30 m from the axis, 4 m up', got.far30low < 1e-6, `${num(got.far30low, 3)} m/s²`);
    add('law', "under crown 7's rim", got.under.out > 0 && got.under.up > 0, `the pull points ${num(got.under.out)} outward and ${num(got.under.up)} up`);
    add('law', "under rock 7's body", got.body.out > 0, `the pull points ${num(got.body.out)} outward`);
    await context.close();
  }

  /* ------------------------------------------------------------------- hops */
  if (only.includes('hops')) {
    console.log('\nhops (checks 4 and 9)');
    const { context, page } = await open();
    record.hops = [];
    const judge = (label, got, rock, limit) => {
      if (got.error) {
        add('hops', label, false, got.error);
        return;
      }
      record.hops.push({ label, ...got });
      const ok = got.on === rock + 1 && got.seconds <= limit && got.bumps === 0 && got.seen.fall < CATCH.fall + (rock < 2 ? 1 : 0) && got.seen.far <= CATCH.far && quietOf(got.heard) === 0;
      add('hops', label, ok, `on rock ${got.on} in ${num(got.seconds)} s, down at ${num(got.seen.fall)} m/s, ${got.bumps} bumps, ${num(got.seen.far, 1)} m from a rock at the most`);
      if (rock + 1 >= 3) add('hops', `${label}: the catch shows`, got.cues === 1 && got.puffsSoon > 0, `${got.cues} cue, ${got.puffsSoon} puffs alive within a quarter of a second`);
    };
    for (let rock = 2; rock <= 10; rock++) {
      for (const speed of [3, 4.5, 6]) judge(`rock ${rock} at ${speed} m/s`, await launch(page, { i: rock, speed }), rock, CATCH.within);
      judge(`rock ${rock} late at 6 m/s`, await launch(page, { i: rock, speed: 6, late: true }), rock, CATCH.within);
    }
    for (const rock of [0, 1]) {
      for (const speed of [3.5, 4.5, 6]) judge(`rock ${rock} at ${speed} m/s`, await launch(page, { i: rock, speed }), rock, CATCH.low);
    }
    // By the keys: the controls are handed back first (the launches above pinned them), or W would drive nothing.
    await page.evaluate(pagePut, { rock: 5, release: true });
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(900);
    await page.keyboard.press('Space');
    await page.keyboard.up('KeyW');
    const keys = await within(page.evaluate(pageAwait, { rock: 6, ms: CATCH.keys * 1000 }), 20000, 'the hop by the keys');
    add('hops', 'by W and Space, from rock 5', keys.ok && keys.given > 0.5, `on rock ${keys.on} after ${num(keys.seconds)} s; W gave a throttle of ${num(keys.given)}`);
    await context.close();
  }

  /* -------------------------------------------------------------- escalator */
  if (only.includes('escalator')) {
    console.log('\nescalator (check 5)');
    const { context, page } = await open();
    record.escalator = [];
    for (const speed of [1, 3]) {
      const got = await launch(page, { i: 5, speed, hop: false, late: true, roll: true });
      record.escalator.push(got);
      if (got.error) add('escalator', `driven off rock 5 at ${speed} m/s`, false, got.error);
      else add('escalator', `driven off rock 5 at ${speed} m/s`, got.on === 5 && got.seconds <= 8 && got.seen.tether.includes(5) && !got.seen.on.includes(6) && got.seen.stray > HULL, `tethered to ${got.seen.tether.join(', ') || 'nothing'}; on rock ${got.on} after ${num(got.seconds)} s; stood on ${got.seen.on.join(', ') || 'nothing'} meanwhile; never nearer than ${num(got.seen.stray, 1)} m to a stray`);
    }
    const hop = await launch(page, { i: 5, speed: 3 });
    if (hop.error) add('escalator', 'the same with a hop', false, hop.error);
    else add('escalator', 'the same with a hop', hop.on === 6, `on rock ${hop.on} after ${num(hop.seconds)} s`);
    await context.close();
  }

  /* ----------------------------------------------------------------- holder */
  if (only.includes('holder')) {
    console.log('\nholder (check 6)');
    const { context, page } = await open();
    const up = await within(page.evaluate(pageFromRest, { rock: 7, ms: 9000 }), 30000, 'the hop from rest on rock 7');
    record.holder = { up };
    if (up.error) add('holder', 'from rest on rock 7', false, up.error);
    else add('holder', 'from rest on rock 7', up.hop !== null && up.hop.to === 8 && up.rise >= 6 && up.on === 8 && up.seconds <= 7, `held by rock ${up.hop ? up.hop.to : 'none'}; rose ${num(up.rise)} m over crown 7 (at least 6); on rock ${up.on} after ${num(up.seconds)} s`);
    const back = await launch(page, { i: 7, speed: 3, off: 180 });
    record.holder.back = back;
    if (back.error) add('holder', 'a hop towards rock 6', false, back.error);
    else add('holder', 'a hop towards rock 6', back.hopTo === 6 && back.on === 6 && back.seconds <= 7, `held by rock ${back.hopTo}; on rock ${back.on} after ${num(back.seconds)} s`);
    const top = await within(page.evaluate(pageFromRest, { rock: 11, ms: 9000 }), 30000, 'the hop on the Lookout');
    record.holder.top = top;
    if (top.error) add('holder', 'from rest on the Lookout', false, top.error);
    else add('holder', 'from rest on the Lookout', top.hop === null && top.tether === 11 && between(top.rise, 5.5, 6.5) && top.on === 11 && top.seconds <= 5.5, `no hop lives (its own rock keeps it: ${top.tether}); rose ${num(top.rise)} m (5.5 to 6.5); on rock ${top.on} after ${num(top.seconds)} s`);
    await context.close();
  }

  /* ------------------------------------------------------------------- miss */
  if (only.includes('miss')) {
    console.log('\nmiss (check 7)');
    const { context, page } = await open();
    record.miss = [];
    for (const [rock, speed, off] of [[5, 6, 120], [9, 7.5, -120]]) {
      const got = await launch(page, { i: rock, speed, off, ms: MISS.within * 1000 });
      record.miss.push(got);
      const label = `rock ${rock} at ${speed} m/s, ${off} degrees off`;
      if (got.error) {
        add('miss', label, false, got.error);
        continue;
      }
      add('miss', label, got.on >= 0 && got.seconds <= MISS.within && got.misses === 1, `on rock ${got.on} after ${num(got.seconds)} s; ${got.misses} miss counted`);
      add('miss', `${label}: nothing cut`, quietOf(got.heard) === 0 && got.putBacks === 0, `${quietOf(got.heard)} placements or recalls heard, ${got.putBacks} put-backs`);
      add('miss', `${label}: how far`, got.farthest.rock <= MISS.rock && got.farthest.centre <= MISS.centre, `${num(got.farthest.rock, 1)} m from a rock at the most (${MISS.rock}), ${num(got.farthest.centre, 1)} m from Ceres's centre (${MISS.centre}), ${num(got.farthest.axis, 1)} m from the axis`);
      add('miss', `${label}: nothing bent`, got.seen.weight === 0 && got.seen.past < 0, `the bend's weight ${num(got.seen.weight, 3)}, ${num(got.seen.past, 1)} m past the radius at the most`);
      add('miss', `${label}: no exhibit offered`, !got.seen.exhibit, got.seen.exhibit ? "an exhibit's prompt had the focus" : 'none had the focus');
      add('miss', `${label}: no stray met`, got.seen.stray > HULL, `never nearer than ${num(got.seen.stray, 1)} m to a stray's surface`);
    }
    await context.close();
  }

  /* -------------------------------------------------------------------- low */
  if (only.includes('low')) {
    console.log('\nlow (check 8)');
    const { context, page } = await open();
    record.low = { quiet: [] };
    for (const rock of [0, 1]) {
      for (const speed of [3.5, 4.5, 6]) {
        const got = await launch(page, { i: rock, speed, quiet: true });
        record.low.quiet.push(got);
        if (got.error) add('low', `law off: rock ${rock} at ${speed} m/s`, false, got.error);
        else add('low', `law off: rock ${rock} at ${speed} m/s`, got.on === rock + 1 && got.seconds <= CATCH.low, `on rock ${got.on} after ${num(got.seconds)} s: the step is the hop's own`);
      }
    }
    const far = await launch(page, { i: 0, speed: 9 });
    record.low.far = far;
    if (far.error) add('low', 'rock 0 at 9 m/s', false, far.error);
    else add('low', 'rock 0 at 9 m/s', far.on < 0 && far.landed && quietOf(far.heard) === 0, `${far.on < 0 ? 'on the ground' : `on rock ${far.on}`} after ${num(far.seconds)} s, no recall`);
    const nets = await within(page.evaluate(pageNets), 60000, 'the nets');
    record.low.nets = nets;
    add('low', 'laid across rock 1', nets.onRock.back && nets.onRock.seconds <= 2.3 && nets.onRock.putBacks === 1 && nets.onRock.respawns === 0, `on rock ${nets.onRock.on} again after ${num(nets.onRock.seconds)} s (at most 2.3), ${nets.onRock.putBacks} put-back, ${nets.onRock.respawns} recalls`);
    add('low', 'laid across rock 0, having stood on none', nets.atFoot.back && nets.atFoot.fromFoot < 4 && nets.atFoot.over < 0.7 && nets.atFoot.respawns === 0, `${num(nets.atFoot.fromFoot, 1)} m from the ramp's foot after ${num(nets.atFoot.seconds)} s, wheels ${num(nets.atFoot.over)} m over the ground, ${nets.atFoot.respawns} recalls`);
    add('low', 'up the ramp', nets.ramp.up, `on rock ${nets.ramp.on}`);
    await context.close();
  }

  /* ------------------------------------------------------------------- felt */
  if (only.includes('felt')) {
    console.log('\nfelt (check 9)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageFelt), 90000, 'check 9');
    record.felt = { ...got };
    add('felt', 'at rest on crown 7', between(got.weight, 2.2, 2.6), `weighs ${num(got.weight)} m/s² (2.2 to 2.6)`);
    add('felt', 'parked on crown 7 for 10 s', got.parked.on === 7 && got.parked.moved < 0.3, `moved ${num(got.parked.moved)} m`);
    add('felt', 'the throttle in a gap', got.throttle.thrust && between(got.throttle.ratio, 1.9, 2.1), `thrust ${got.throttle.thrust}; pulled at ${num(got.throttle.held)} m/s², ${num(got.throttle.ratio)} times the law there without it`);
    add('felt', 'the handbrake in a gap', !got.brake.thrust && between(got.brake.ratio, 0.99, 1.01), `thrust ${got.brake.thrust}; pulled at ${num(got.brake.held)} m/s², ${num(got.brake.ratio)} times the law there`);
    const plain = await launch(page, { i: 5, speed: 4.5 });
    const hurried = await launch(page, { i: 5, speed: 4.5, controls: { throttle: 1 } });
    record.felt.plain = plain;
    record.felt.hurried = hurried;
    if (plain.error || hurried.error) add('felt', 'the hurry', false, plain.error || hurried.error);
    else add('felt', 'the hurry', hurried.on === 6 && plain.seconds - hurried.seconds >= 0.6 && hurried.seen.fall < CATCH.fall && hurried.seen.thrust, `${num(hurried.seconds)} s with the throttle against ${num(plain.seconds)} s without (at least 0.6 s sooner); down at ${num(hurried.seen.fall)} m/s`);
    await context.close();
  }

  /* ------------------------------------------------------------------ climb */
  if (only.includes('climb')) {
    console.log('\nclimb (checks 10, 12 and 21)');
    const { context, page } = await open();
    record.climb = [];
    const runs = [
      { name: 'hands off in the air', thrust: false, wrong: [] },
      { name: 'thrust held', thrust: true, wrong: [] },
      { name: 'two hops the wrong way', thrust: true, wrong: [4, 7] },
      { name: 'once more, for the deltas', thrust: true, wrong: [] },
    ];
    const times = [];
    for (const run of runs) {
      const got = await within(page.evaluate(pageClimb, { thrust: run.thrust, wrong: run.wrong, driver: DRIVER, ms: 240000 }), 300000, `the climb (${run.name})`);
      record.climb.push({ name: run.name, ...got });
      if (got.error) {
        add('climb', run.name, false, got.error);
        continue;
      }
      const driven = got.placed.length === 0;
      add('climb', `${run.name}: begun`, got.counted.phase === 'countdown' && got.counted.on === 0 && got.counted.held, `phase ${got.counted.phase}, on rock ${got.counted.on}, held ${got.counted.held}`);
      add('climb', `${run.name}: finished`, got.finish !== null && between(got.finish.value, 30, 140) && got.top === 11, got.finish ? `${num(got.finish.value)} s${driven ? '' : ` (NOT A DRIVEN TIME: stood in line on rocks ${got.placed.join(', ')})`}; highest rock kept ${got.top}; medal ${got.finish.medal ?? 'none'}; ${got.misses} hops drifted back` : `no finish (${got.cancel ?? 'no cancel either'}); stood on ${got.seen.on.join(', ')}; the last hop left rock ${got.legs.length ? got.legs[got.legs.length - 1].rock : 'none'} at ${got.legs.length ? num(got.legs[got.legs.length - 1].speed, 1) : '-'} m/s`);
      add('climb', `${run.name}: eleven splits`, got.splits.length === 11, `${got.splits.length} splits: ${got.splits.map((split) => `${split.label} ${num(split.time, 1)}`).join(', ')}`);
      add('climb', `${run.name}: played`, !got.seen.cinematic && !got.seen.scripted && !got.seen.locked && !got.seen.inert && !got.seen.skip, `cinematic ${got.seen.cinematic}, scripted view ${got.seen.scripted}, input locked ${got.seen.locked}, HUD inert ${got.seen.inert}, a Skip shown ${got.seen.skip}`);
      add('climb', `${run.name}: no readout of its own`, got.fed === 0, `'ceres:hop' was fed ${got.fed} times from the start to the last landing (the run panel has the climb); ${got.seen.readouts['ceres:hop'] ?? 0} times in all by a second after the finish, where the Lookout has its readout again`);
      // From GO nothing; in the countdown the ghost's one program, and only where the ghost was built in it (see the header, under 10).
      add('climb', `${run.name}: programs`, got.programs === 0 && (got.countdown.programs === 0 || (got.countdown.programs === 1 && got.countdown.ghost)), `${got.programs} linked from GO to the end; ${got.countdown.programs} in the countdown${got.countdown.ghost ? ', in which the ghost was built (its own, by its own rule: src/core/ghosts.ts)' : ''}`);
      if (got.finish) times.push(`${run.name} ${num(got.finish.value, 1)} s${driven ? '' : ' (not driven)'}`);
      if (run === runs[0]) add('climb', 'the board stands', got.board === true, got.board ? 'at the foot' : 'not found');
      if (run === runs[3]) add('climb', 'splits against the best', got.splits.length > 0 && got.splits.every((split) => typeof split.delta === 'number'), `${got.splits.filter((split) => typeof split.delta === 'number').length} of ${got.splits.length} carry a delta`);
      if (run === runs[0]) {
        // The stair's own notice, once. (Other places speak too: the workshop's welcome comes six seconds after an arrival, which is in this climb.)
        const own = got.notices.filter((text) => /^Ceres has let go/.test(text));
        const others = got.notices.filter((text) => !/^Ceres has let go/.test(text));
        add('climb', "rock 3's notice", own.length === 1, `${own.length} of the stair's${own.length ? `: "${own[0]}"` : ` (the highest rock stood on was ${got.highest})`}${others.length ? `; not the stair's: ${others.map((text) => `"${text}"`).join(', ')}` : ''}`);
      }
    }
    add('climb', 'THE TIMES (they set the medals)', null, times.join('; ') || 'no climb finished');
    const last = record.climb[record.climb.length - 1];
    add('climb', 'a ghost is kept (check 21)', Boolean(last && last.ghost), last && last.ghost ? `${num(last.ghost.value, 1)} s, ${last.ghost.samples} samples, course ${last.ghost.course}` : 'none kept');
    const replay = await within(page.evaluate(pageReplay), 30000, 'the replay');
    record.replay = replay;
    add('climb', 'the next climb replays it', replay.on === true, replay.error ?? `replay ${replay.state}`);
    await context.close();
  }

  /* ------------------------------------------------------------------- ways */
  if (only.includes('ways')) {
    console.log('\nways (check 11)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageWays), 180000, 'check 11');
    record.ways = got;
    add('ways', 'the reset key', got.reset.began && got.reset.reason === 'Rover reset' && got.reset.zone === 'commons' && got.reset.push < 1e-6 && !got.reset.held, `"${got.reset.reason}", at ${got.reset.zone}, push ${num(got.reset.push, 3)}, held ${got.reset.held}`);
    add('ways', 'Climb again', got.reset.again && got.reset.restarted, `offered ${got.reset.again}, and it starts a climb: ${got.reset.restarted}`);
    add('ways', 'a quick trip', got.trip.reason === 'Fast travel' && !got.trip.again && !got.trip.held && got.trip.phase === 'idle', `"${got.trip.reason}", no offer ${!got.trip.again}, held ${got.trip.held}`);
    add('ways', 'another world', got.moon.began && got.moon.world === 'moon' && got.moon.reason === 'Left for another world' && got.moon.push < 1e-6 && !got.moon.held && got.moon.readouts === 0, `"${got.moon.reason}"; on the Moon push ${num(got.moon.push, 3)}, held ${got.moon.held}, the stair's readout fed ${got.moon.readouts} times`);
    add('ways', 'and back', got.moon.back.world === 'ceres' && got.moon.back.push < 1e-6 && !got.moon.back.held && got.moon.back.free, `at the Commons push ${num(got.moon.back.push, 3)}, held ${got.moon.back.held}, free ${got.moon.back.free}`);
    add('ways', 'weightless', got.afloat.began && got.afloat.reason === 'Set weightless' && !got.afloat.free && got.afloat.letGo === 0 && got.afloat.reach === 0 && got.afloat.pull === 0 && got.afloat.push < 1e-6, `"${got.afloat.reason}"; free ${got.afloat.free}; H ${got.afloat.letGo}, W ${got.afloat.reach}, pull ${num(got.afloat.pull, 3)}, push ${num(got.afloat.push, 3)}`);
    add('ways', 'lifting off, a stray', null, 'see the hover group: a flying rover is held by the stair there');
    await context.close();
  }

  /* ----------------------------------------------------------------- played */
  if (only.includes('played')) {
    console.log('\nplayed (check 12)');
    const { context, page } = await open();
    const begun = await within(page.evaluate(pagePlayedBegin), 20000, 'the flight to drag in');
    await page.mouse.move(viewWidth / 2, viewHeight / 2);
    await page.mouse.down();
    for (let step = 1; step <= 15; step++) {
      await page.mouse.move(viewWidth / 2 + step * 20, viewHeight / 2);
      await page.waitForTimeout(16);
    }
    const ended = await within(page.evaluate(pagePlayedEnd, { yaw: begun.yaw }), 20000, 'the drag');
    await page.mouse.up();
    record.played = { begun, ended };
    add('played', 'in the air, nothing owns the view', begun.air && !begun.cinematic && !begun.locked && !begun.scripted, `in the air ${begun.air}; cinematic ${begun.cinematic}, input locked ${begun.locked}, scripted view ${begun.scripted}`);
    add('played', 'a 300 px drag in mid-air', ended.air && ended.turned > 0.3, `the view turned ${num(ended.turned)} rad (more than 0.3), still in the air ${ended.air}; then on rock ${ended.on}`);
    await context.close();
  }

  /* ---------------------------------------------------------------- lookout */
  if (only.includes('lookout')) {
    console.log('\nlookout (check 13)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageLookout, { short: LOOKOUT.short, ram: LOOKOUT.ram, hold: LOOKOUT.hold, met: LOOKOUT.met, stopped: LOOKOUT.stopped, span: LOOKOUT.span, more: LOOKOUT.more }), 120000, 'check 13');
    record.lookout = got;
    add('lookout', "the view's rest", Math.abs(got.rest.pitch - LOOKOUT.pitch) <= LOOKOUT.slack && got.rest.hint === LOOKOUT.pitch, `the lens stands ${num(got.rest.pitch)} rad up about the rover (0.52 ± 0.05); the hint is ${got.rest.hint}`);
    add('lookout', 'facing the ship on the pad', Math.abs(got.facing.pitch - LOOKOUT.pitch) <= LOOKOUT.slack && got.facing.hint === LOOKOUT.pitch && got.facing.on === 11, `${num(got.facing.pitch)} rad; the hint is ${got.facing.hint}`);
    add('lookout', 'everything is drawn', got.rest.lens > LOOKOUT.lens && got.rest.hidden === 0 && got.facing.hidden === 0, `the lens at ${num(got.rest.lens, 1)} m of scene height (over ${LOOKOUT.lens}); the far-cull hides ${got.rest.hidden} and ${got.facing.hidden}`);
    add('lookout', 'the beacon is offered', got.listed && got.focused !== null && got.focused.prompt === 'Light the beacon', got.focused ? `"${got.focused.prompt}"` : `listed ${got.listed}, nothing focused`);
    add('lookout', 'and lit', got.lit === true, `beacon ${got.lit}`);
    if (got.rammed) {
      const r = got.rammed;
      add(
        'lookout',
        'the cairn stops a rover',
        r.least < LOOKOUT.stopped && r.closing < LOOKOUT.stopped && r.nearest >= LOOKOUT.cairn && r.later.nearest >= LOOKOUT.cairn,
        `driven at it from ${LOOKOUT.short} m short of its middle at ${LOOKOUT.ram} m/s, the throttle held at ${LOOKOUT.hold}: ${r.reached ? `its nose came to the stones after ${num(r.reached.seconds)} s at ${num(r.reached.speed)} m/s` : `its nose never came to the stones (the body never within ${LOOKOUT.met} m of the cairn's middle)`}; at its slowest ${num(r.least)} m/s within ${LOOKOUT.span} seconds (under ${LOOKOUT.stopped}${r.under === null ? '' : `: first after ${num(r.under)} s`}); ${LOOKOUT.span} seconds on, ${num(r.closing)} m/s towards the cairn (under ${LOOKOUT.stopped}) of ${num(r.speed)} m/s in all; never nearer than ${num(r.nearest)} m to its middle in those seconds, nor than ${num(r.later.nearest)} m in ${LOOKOUT.more} more with the throttle still held (${LOOKOUT.cairn}: it ended ${num(r.later.room)} m from it at ${num(r.later.speed)} m/s); its nose came up ${num(r.nose, 1)} degrees at the most; on rock ${r.on}`,
      );
    }
    if (got.across) add('lookout', 'nothing unseen on the crown', got.across.span <= LOOKOUT.flat && got.across.on === 11, `the body's height changed by ${num(got.across.span, 3)} m driving past the cairn (at most ${LOOKOUT.flat})`);
    add('lookout', 'on the ground under it', got.under.focused === null && !got.under.listed, `focused ${got.under.focused}; the beacon's prompt listed ${got.under.listed}`);
    await page.reload({ waitUntil: 'load', timeout });
    await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
    const again = await within(page.evaluate(pageSettle, { ms: timeout }), timeout + 60000, 'arriving on Ceres again');
    add('lookout', 'lit after a reload', !again.error && (await page.evaluate(pageBeacon)) === true, again.error ?? 'the beacon is still lit');
    await context.close();
  }

  /* ------------------------------------------------------------------- down */
  if (only.includes('down')) {
    console.log('\ndown (check 14)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageLeave, { way: 0, speed: 2, ms: 30000 }), 60000, 'the way down');
    record.down = { lane: got };
    const land = got.heard.filter((entry) => entry.type === 'rover:land').pop();
    add('down', 'the lane lets go', got.leaving && got.sinceLeft <= DROP.leaving, `leaving ${got.leaving}, ${num(got.sinceLeft)} s after the wheels left`);
    add('down', 'the fall is braked', got.seen.down <= DROP.fall && got.seen.reachInDrop === 0, `${num(got.seen.down)} m/s at the fastest (at most ${DROP.fall}); the rocks reach ${got.seen.reachInDrop} of it`);
    add('down', 'down the axis', got.seen.axis <= DROP.axis && got.fromAxis <= DROP.ground, `${num(got.seen.axis, 1)} m from the axis at the most from ${DROP.from} s in (${DROP.axis}); ${num(got.fromAxis, 1)} m from it on the ground (${DROP.ground})`);
    add('down', 'on Ceres', got.ended && got.on < 0 && got.over < 0.7 && got.seconds <= DROP.within && got.drops === 1, `on the ground after ${num(got.seconds, 1)} s (at most ${DROP.within}); ${got.drops} drop counted`);
    add('down', 'the landing is the rover\'s own', Boolean(land) && between(land.speed, DROP.land[0], DROP.land[1]), land ? `'rover:land' at ${num(land.speed)} m/s (${DROP.land[0]} to ${DROP.land[1]})` : "no 'rover:land' heard");
    add('down', 'one motion', quietOf(got.heard) === 0 && !got.seen.exhibit && got.seen.mark, `${quietOf(got.heard)} placements or recalls; an exhibit offered ${got.seen.exhibit}; the mark shown ${got.seen.mark}`);
    add('down', 'said', got.seen.readouts['ceres:hop'] > 0, `'ceres:hop' fed ${got.seen.readouts['ceres:hop'] ?? 0} times`);
    const side = await within(page.evaluate(pageLeave, { way: 90, speed: 2, ms: 9000 }), 40000, 'the roll off the side');
    record.down.side = side;
    add('down', 'off the lip beside the lane', !side.seen.leaving && side.on === 11 && side.seconds <= 7, `leaving ${side.seen.leaving}; on rock ${side.on} again after ${num(side.seconds)} s (at most 7)`);
    await context.close();
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 15: reduced motion)');
    const { context, page } = await open({ motion: 'reduced' });
    const plain = await launch(page, { i: 5, speed: 4.5, speedFrom: 600 });
    const thrust = await launch(page, { i: 5, speed: 4.5, controls: { throttle: 1 }, speedFrom: 600 });
    record.calm = { plain, thrust };
    if (plain.error || thrust.error) add('calm', 'hop 5 to 6', false, plain.error || thrust.error);
    else {
      add('calm', 'hop 5 to 6', plain.on === 6 && plain.seconds <= CALM.within && plain.seen.speed <= CALM.speed, `on rock ${plain.on} after ${num(plain.seconds)} s; ${num(plain.seen.speed)} m/s at the most from 0.6 s on (at most ${CALM.speed})`);
      add('calm', 'with thrust', thrust.on === 6 && thrust.seen.speed <= CALM.thrust, `on rock ${thrust.on} after ${num(thrust.seconds)} s; ${num(thrust.seen.speed)} m/s at the most (at most ${CALM.thrust})`);
      add('calm', 'no shiver, no salt', plain.cues === 0 && thrust.cues === 0 && plain.landings + thrust.landings === 2, `${plain.cues + thrust.cues} cues in ${plain.landings + thrust.landings} landings`);
    }
    const still = await page.evaluate(pageStill);
    add('calm', 'the moonlets stand still', still.same && !still.moving, `${still.count} moonlets, unchanged over 2 s: ${still.same}`);
    const fall = await within(page.evaluate(pageLeave, { way: 0, speed: 2, ms: 40000 }), 70000, 'the calm way down');
    record.calm.fall = fall;
    add('calm', 'the drop', fall.ended && fall.seen.down <= DROP.calm, `${num(fall.seen.down)} m/s at the fastest (at most ${DROP.calm}); down after ${num(fall.seconds, 1)} s`);
    await context.close();
  }

  /* ------------------------------------------------------------------- seen */
  if (only.includes('seen')) {
    console.log('\nseen (check 16)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageSeen, { rocks: [2, 5, 9] }), 240000, 'check 16');
    record.seen = got;
    const wide = viewWidth === 1280 && viewHeight === 720;
    for (const view of got.views) {
      add('seen', `from rock ${view.rock}: the next lip`, view.band.inFrame && (!wide || view.band.pixels >= SEEN.band), `in frame ${view.band.inFrame}, ${Math.round(view.band.pixels)} px${wide ? ` (at least ${SEEN.band})` : ''}`);
      add('seen', `from rock ${view.rock}: the marker`, view.marker.inFrame && view.marker2.visible && (!wide || view.marker.pixels >= SEEN.marker), `in frame ${view.marker.inFrame}, shown ${view.marker2.visible}, ${Math.round(view.marker.pixels)} px${wide ? ` (at least ${SEEN.marker})` : ''}`);
    }
    if (got.shadows) add('seen', 'at rest on a crown: its own shadow', !got.rest.visible && got.rest.casts, `the mark shown ${got.rest.visible}; the rocks cast ${got.rest.casts}`);
    else add('seen', 'at rest on a crown: the blob', got.rest.visible && got.rest.cell === 'disc' && got.rest.off <= 0.2 && Math.abs(got.rest.over - 0.04) < 0.011, `the mark shown ${got.rest.visible} as the ${got.rest.cell}, ${num(got.rest.off)} m from the rover in plan, ${num(got.rest.over, 3)} m over the crown`);
    add('seen', 'over the next crown: the ring', got.above !== null && got.above.visible && got.above.cell === 'ring' && Math.abs(got.above.over - 0.04) < 0.011, got.above ? `shown ${got.above.visible} as the ${got.above.cell}, ${num(got.above.over, 3)} m over crown 6` : 'the flight was never over crown 6 above its plane');
    add('seen', 'under its plane: nothing', got.below === null ? null : !got.below.visible, got.below ? `shown ${got.below.visible}` : 'the flight was never seen under its plane');
    if (got.pass) add('seen', 'the stair in the frame', got.pass.shown - got.pass.hidden === got.pass.own, `${got.pass.shown} draw calls with it, ${got.pass.hidden} without: ${got.pass.shown - got.pass.hidden} of its own (it counts ${got.pass.own}${got.shadows ? ', the rocks twice: they cast' : ''})`);
    else add('seen', 'the stair in the frame', false, "no group 'ceres-hop' found");
    if (got.moon.count > 0) add('seen', 'the moonlets keep under the overhang', got.moon.out[0] >= 0.65 - 1e-3 && got.moon.out[1] <= 0.9 + 1e-3 && got.moon.under[0] >= 2 - 1e-3 && got.moon.under[1] <= 3 + 1e-3, `${num(got.moon.out[0])} to ${num(got.moon.out[1])} of the crown's radius out (0.65 to 0.9), ${num(got.moon.under[0])} to ${num(got.moon.under[1])} m under (2 to 3), over ${got.moon.samples} samples`);
    else add('seen', 'the moonlets', tier === 'low' ? true : false, tier === 'low' ? 'none on the low tier' : 'there are none');
    await context.close();
    // An upright phone: both in frame.
    const phone = await open({}, { mobile: true });
    const tall = await within(phone.page.evaluate(pageSeen, { rocks: [5] }), 240000, 'check 16 on a phone');
    record.seenPhone = tall;
    add('seen', 'on a 390 x 844 screen', tall.views[0].band.inFrame && tall.views[0].marker.inFrame, `the next lip in frame ${tall.views[0].band.inFrame}, the marker ${tall.views[0].marker.inFrame}`);
    await phone.context.close();
  }

  /* ----------------------------------------------------------------- budget */
  if (only.includes('budget')) {
    console.log(`\nbudget (check 17, ${tier})`);
    record.budget = {};
    const views = [
      { name: 'the spawn, four ways', zone: 'commons' },
      { name: 'the foot, four ways', east: 76, south: -8.1 },
      { name: 'on rock 6', rock: 6 },
      { name: 'on the Lookout', rock: 11 },
    ];
    for (const college of [false, true]) {
      const { context, page, built } = await open(college ? { for: 'college' } : {});
      const label = college ? 'college link' : 'plain visit';
      for (const view of views) {
        const got = await within(page.evaluate(pageCalls, { view }), 60000, `the draw calls ${view.name}`);
        record.budget[`${label}: ${view.name}`] = got;
        const most = Math.max(...got.calls);
        add('budget', `${label}: ${view.name}`, most <= BUDGET[tier], `${got.calls.join(', ')} draw calls (budget ${BUDGET[tier]}), ${Math.max(...got.triangles)} triangles; the stair's own ${got.own.drawCalls}; the lens at ${num(got.lens, 1)} m`);
        if (view.rock === 11) add('budget', `${label}: the Lookout's view is the high one`, got.lens > LOOKOUT.lens, `the lens at ${num(got.lens, 1)} m (over ${LOOKOUT.lens}: everything on Ceres is drawn)`);
        if (view.zone) add('budget', `${label}: the stair's own, always`, got.own.drawCalls >= OWN[tier] - 1 && got.own.drawCalls <= OWN[tier] + OWN.more, `${got.own.drawCalls} draw calls, ${Math.round(got.own.triangles)} triangles, ${got.own.instances} instances (${OWN[tier]} always, up to ${OWN.more} more; one fewer until the beacon is lit)`);
      }
      const last = record.budget[`${label}: on the Lookout`];
      add('budget', `${label}: programs`, last.programs === built.programsBuilt, `${built.programsBuilt} once the place was built, ${last.programs} after every view`);
      await context.close();
    }
    add('budget', 'the lap', null, `run apart: node scripts/perf.mjs --url <url> --worlds ceres --quality ${tier}`);
  }

  /* ------------------------------------------------------------------ hands */
  if (only.includes('hands')) {
    console.log('\nhands (check 19)');
    record.hands = {};
    // Touch.
    const phone = await open({}, { mobile: true });
    const session = await phone.context.newCDPSession(phone.page);
    const where = await phone.page.evaluate(pageTouch);
    record.hands.where = where;
    if (!where.hop || !where.stick) add('hands', 'touch', false, `the touch controls are not on the page (touch ${where.touch}, Hop ${Boolean(where.hop)}, stick ${Boolean(where.stick)})`);
    else {
      // The controls are handed back to the fingers: `kit.put` pinned them, and a pinned throttle hides the stick.
      await phone.page.evaluate(pagePut, { rock: 5, release: true });
      const touches = (points) => points.map((point, id) => ({ x: Math.round(point.x), y: Math.round(point.y), id }));
      // The stick up for a short run (the crown is 3.5 m to its edge and the rover is floored: half a second is 0.6 m of it, a second would be all), then Hop with a second finger; the stick stays up: thrust.
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches([where.stick]) });
      for (let step = 1; step <= 6; step++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches([{ x: where.stick.x, y: where.stick.y - step * 12 }]) });
      const up = { x: where.stick.x, y: where.stick.y - 72 };
      await phone.page.waitForTimeout(450);
      const waiting = phone.page.evaluate(pageHands, { rock: 5, ms: 9000 });
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches([up, where.hop]) });
      // The second finger is lifted by a move that no longer lists it (a touchEnd takes no points, and would lift the stick's finger too).
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches([up]) });
      const got = await within(waiting, 20000, 'the hop by touch');
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      record.hands.touch = got;
      add('hands', 'touch: Hop off a crown', got.left && got.hop !== null && got.hop.to === 6 && got.on === 6, `held by rock ${got.hop ? got.hop.to : 'none'}; on rock ${got.on}; by ${got.device}`);
      add('hands', 'touch: the stick up thrusts', got.thrust && got.throttle > 0.5, `thrust ${got.thrust}, throttle ${num(got.throttle)}`);
      // Brake alone in the air changes nothing.
      if (where.brake) {
        await phone.page.evaluate(pagePut, { rock: 5, release: true });
        await phone.page.evaluate(() => window.__hop.h().launch(5, 3, 0, true));
        await phone.page.waitForTimeout(900);
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches([where.brake]) });
        await phone.page.waitForTimeout(300);
        const braked = await phone.page.evaluate(pageBraked);
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        record.hands.braked = braked;
        // (Judged only with the brake really down: on the first run it was hidden by the pinned controls, and the check judged a rover nobody was braking.)
        add('hands', 'touch: Brake in the air', braked.air && braked.brake && !braked.thrust && Math.abs(braked.held - braked.law) < 0.02 * Math.max(1, braked.law), `brake ${braked.brake}, thrust ${braked.thrust}; pulled at ${num(braked.held)} m/s², the law there says ${num(braked.law)}`);
      } else add('hands', 'touch: Brake in the air', null, 'no Brake button found');
    }
    await phone.context.close();
    // A pad: RT for a short run, A hops, RT held thrusts. (The controls handed back, as for the fingers.)
    const { context, page } = await open();
    await page.evaluate(pagePut, { rock: 5, release: true });
    await page.evaluate(() => window.__hop.padButton(7, true));
    await page.waitForTimeout(450);
    const waiting = page.evaluate(pageHands, { rock: 5, ms: 9000 });
    await page.evaluate(() => window.__hop.padButton(0, true));
    await page.waitForTimeout(120);
    await page.evaluate(() => window.__hop.padButton(0, false));
    const pad = await within(waiting, 20000, 'the hop by the pad');
    await page.evaluate(() => window.__hop.padButton(7, false));
    record.hands.pad = pad;
    add('hands', 'pad: A hops', pad.left && pad.hop !== null && pad.hop.to === 6 && pad.on === 6, `held by rock ${pad.hop ? pad.hop.to : 'none'}; on rock ${pad.on}; by ${pad.device}`);
    add('hands', 'pad: RT thrusts', pad.thrust && pad.throttle > 0.5, `thrust ${pad.thrust}, throttle ${num(pad.throttle)}`);
    await context.close();
  }

  /* ----------------------------------------------------------------- leaves */
  if (only.includes('leaves')) {
    console.log('\nleaves (check 20)');
    const { context, page } = await open();
    const got = await within(page.evaluate(pageLeaves), 120000, 'check 20');
    record.leaves = got;
    add('leaves', 'Ceres is taken down', got.ok, got.ok ? `${got.systems} systems disposed; it had ${got.solids.hulls} hulls and ${got.solids.balls} balls of the stair's` : 'the world would not unload');
    add('leaves', 'nothing is left', got.ok && got.left.length === 0 && !got.stair && got.pushes < 1e-6, got.left.length === 0 ? `the census is clean; the stair's systems gone ${!got.stair}` : got.left.join('; '));
    await context.close();
  }

  /* ------------------------------------------------------------------ hover */
  if (only.includes('hover')) {
    console.log("\nhover (the build plan's addition)");
    const { context, page } = await open();
    const got = await within(page.evaluate(pageHover, { seconds: 15 }), 120000, 'the hover');
    record.hover = got;
    if (got.error) add('hover', 'a flying rover by rock 6', false, got.error);
    else {
      add('hover', 'the flight has it', got.busy && !got.free && !got.holder, `flight busy throughout ${got.busy}; the stair free ${got.free}; a holder or a flight of its own ${got.holder}`);
      add('hover', 'no rescue, no placement', got.rescues === 0 && got.putBacks === 0 && got.teleports === 0, `${got.rescues} rescues, ${got.putBacks} put-backs, ${got.teleports} placements or recalls in 15 s`);
      add('hover', "the readout is the flight's", !got.ids['ceres:hop'] && Object.keys(got.ids).length > 0, Object.entries(got.ids).map(([id, count]) => `${id} x ${count}`).join(', ') || 'no readout was fed');
      add('hover', 'nothing said', got.notices.length === 0, got.notices.length ? got.notices.join(' | ') : 'no notice');
      // The stair's own pushes, from the stair (see the header): `rover.push` sums every push, the flight's own two among them.
      add('hover', "the stair's pushes read 0", got.stair.pull < 1e-9 && got.stair.letGo === 0 && got.stair.reach === 0 && Math.abs(got.stair.weight - got.stair.gravity) < 1e-9, `its pull ${num(got.stair.pull, 3)} m/s² at the most, H ${got.stair.letGo}, W ${got.stair.reach}; the rover weighs ${num(got.stair.weight)} there at the least (Ceres's own ${num(got.stair.gravity)}); every push on the rover together ${num(got.push, 3)} m/s² (the flight's own)`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- lens */
  if (only.includes('lens')) {
    console.log("\nlens (the build plan's addition)");
    const { context, page } = await open();
    const begun = await within(page.evaluate(pageLensBegin), 20000, 'standing on rock 6');
    await page.mouse.move(viewWidth / 2, viewHeight / 2);
    // Right out, then one slow sweep: 120 degrees one way and back.
    for (let step = 0; step < 12; step++) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(1500);
    for (const way of [1, -1]) {
      await page.mouse.move(viewWidth / 2, viewHeight / 2);
      await page.mouse.down();
      for (let step = 1; step <= 120; step++) {
        await page.mouse.move(viewWidth / 2 + way * step * 4, viewHeight / 2);
        await page.waitForTimeout(40);
      }
      await page.mouse.up();
      await page.waitForTimeout(600);
    }
    const got = await page.evaluate(pageLensEnd);
    record.lens = { begun, ...got };
    add('lens', 'no stray pulls the lens in', begun.on === 6 && got.byStray === 0, `${got.frames} frames, zoom ${num(got.zoom)}, the lens ${num(got.most, 1)} m off at the most; pulled in on ${got.pulled} frames (the chain's own rocks do); a stray on the line on ${got.strayOnLine}; pulled in with only a stray in the way on ${got.byStray}`);
    await context.close();
  }
} catch (error) {
  console.log('[hop] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (only.length === GROUPS.length) console.log('\n  --    the seam (check 18)                 run apart: node scripts/seam.mjs --url <url> --worlds ceres --bearings 51');
if (checks.length === 0 && exitCode === 0) {
  console.log('[hop] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'hop.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { there: THERE, hop: HOP, aim: AIM, catch: CATCH, miss: MISS, lookout: LOOKOUT, drop: DROP, calm: CALM, seen: SEEN, budget: BUDGET, own: OWN, driver: DRIVER }, checks, record, messages }));
  console.log(`[hop] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[hop] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
