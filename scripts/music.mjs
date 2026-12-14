#!/usr/bin/env node
/**
 * The SCORE: the generated music under every world's bed (src/audio/score.ts and
 * src/audio/score/). What is built and why is written down in those files' headers; the data
 * is each world's `score` block in src/worlds/<id>/sound.ts. This drives
 * `window.__zemanister.systems.audio.debug` (`a`) and its `score` (`s`) and FAILS when an
 * expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/music.mjs --url "http://localhost:5191/" --out /abs/music
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * THIS IS THE FIRST SCRIPT THAT DOES NOT ADD `mute=1` (its parts A and B do; part C does not).
 * The browser is still launched with `--mute-audio`, so the machine stays silent while the
 * graph runs. Whether headless Chrome RENDERS an AudioContext under that flag is the first
 * thing part C finds out, and it is read off the context's CLOCK, not off its state: a context
 * is "running" from the moment it is made where no gesture is asked for, whether or not
 * anything behind it pulls audio, and the score lives on that clock (its start waits 3.3 s of
 * it). On the first run every page said "running" and no score came up in forty seconds,
 * with its rest still shut: what a clock that stands still or crawls gives (the game's own
 * path, run on a clock that goes, has the pipes built 3.3 s in and whole at 9.3). The run
 * did not read the clock, so that is not proved. So, before part C, a page is opened and its
 * clock is timed for three seconds (`the audio clock`):
 *   - at 0.9 of real time or more, part C runs as it is;
 *   - under that, the same page is opened with the kit making the game's context with NO
 *     SINK (`new AudioContext({ …, sinkId: { type: 'none' } })`: the same graph, clock and
 *     meters, rendered by the page itself, nothing sent to a device). Where that clock goes,
 *     part C runs on it, and the line says so ("--", not a pass);
 *   - where neither goes, every group of part C FAILS with "no context" instead of passing
 *     empty.
 * And every page of part C has its clock timed again before its score is waited for. Parts A
 * and B need none (a plan is arithmetic, and an OfflineAudioContext renders without a device).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, q, rocket,
 *                       music, meteors, mark and what a group needs are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in the order below.
 *   --quality <tier>    high | medium | low. Default high. (The group `tiers` opens a page of
 *                       its own for each tier whatever this says.)
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write music.json (every check and what each group recorded).
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *   --long <seconds>    The long pause of check 12. Default 90.
 *
 * THE GROUPS (the numbers are those of the proposal's checks, 1 to 27; each group has a page
 * of its own, with storage of its own).
 *  A. The data and the composer (pure; muted)
 *   data     1   every world's score resolves; the world-data check prints nothing of a score.
 *   plan     2,3 256 bars of every world at four energies and three seeds: whole degrees, the
 *                bar's steps, the hits, the first step, the bass clear of the bed, the
 *                stations; the melody is the landing figure's; the same seed, the same plan;
 *                never the same bar twice running nor the same four within sixty-four.
 *  B. The picture a meter can take (offline; muted)
 *   levels   4   the hold against its pad at rest and at full, the peaks, a bass a small
 *                speaker plays: every world.
 *   differ   5   every pair of worlds measures differently at full energy.
 *  C. Running (not muted)
 *   start    6   a context runs; the pipes come up; nothing else at rest; the level against
 *                the bed.
 *   swell    7   driving brings the bass and the figure; stopping lets them go.
 *   timing   8   a minute's drive: nothing late, every note on the grid.
 *   card     9   a card read closes the rhythm; driven past, it does not.
 *   run      10  a countdown holds its breath; GO; the fanfare stands alone.
 *   yield    11  the garden; a flurry of the visitor's notes; Jupiter's radio.
 *   pause    12  a pause of 2 s and one of 90 s: silent, then on a fresh bar with nothing late.
 *   deadman  13  unfed, the bus fades by itself; parked, next to nothing is sent.
 *   off      14  Off and on; kept between visits; `?music=3` for one visit.
 *   mute     15  mute and a hidden tab.
 *   worlds   16  a quick trip and its curtain; every world at full and at rest.
 *   hole     17  the black hole's organ, by the table in its sound.ts.
 *   trip     18  a trip by ship and one by the rover's own flight.
 *   calm     19  reduced motion narrows the stereo and nothing else.
 *   tiers    20  oscillators on low, medium and high.
 *   level    21  Low, Mid and High reach the bus, the sends and the room.
 *   cost     22  the score's own tick, after one minute and after ten.
 *   setting  23  the Music control by keyboard, by 'ui:nav' and by touch.
 *   lab      24  the mixing desk: a trim holds; Copy numbers.
 *   heard    25  the levels as relations: parked, at a cruise, on boost, at High.
 *   lead     26  the second melody sounds and takes the turn from the bells.
 *   worst    27  the three loudest real moments against the limiter.
 *   more     —   the build plan's additions: the organ under a tuning tone and in the played
 *                finale; the reading gate under a riding offer.
 *
 * WHAT IS DIFFERENT FROM THE PROPOSAL'S CHECKS (music.md 7.2), and why.
 *   2   An arp's first note is always a tone of the station's chord. "The chord tone nearest a
 *       note of the landing figure" holds where the bar was drawn and stood; a bar whose start
 *       was moved (so that no note sounds twice running across the bar line, or so that the
 *       bar does not repeat) starts a tone further up. So that share is REPORTED, and judged
 *       only to be most of them.
 *   4   The build plan gives the organ three ranks a pipe on high: check 20 expects 18, 8 and
 *       4 oscillators at the black hole, not 12, 8 and 4.
 *   6   "A context runs" is judged by its clock as well as by its state (see the top): once
 *       before part C (`the audio clock`), and again on every page of it before its score is
 *       waited for.
 *   7   "The two rooms back at 1" is judged for the pad as over 0.99. The room is read when
 *       the bass is released, 20 s after its last note; the energy is then still 0.004 to
 *       0.008 (it falls with a time constant of 5 s and is set to 0 only some 45 s after the
 *       stop), and a hundredth is the step the audio sends a room by. The motor's is exactly 1.
 *   7,8,12,25  "Open ground" is the longest road of the world, driven there and back by a
 *       governor that holds the speed asked: there is no straight on the Moon long enough to
 *       hold 12 m/s for twenty seconds. The mean speed of every measured stretch is printed,
 *       and a relation is judged only where the speed was held (within 2.5 m/s of it in the
 *       mean); otherwise it is reported and marked "--".
 *   9   The hold's level under a card is read as the pipes' gain (`s.holdGain`) with the
 *       energy held still by `s.pin(0.3)`: at rest the swell and the gate would both move it.
 *   4   The relation the resolver holds is the hold's to its pad. A render is measured at the
 *       score's bus, which has the mix's own trim on the whole score on it (audio/graph.ts
 *       MIX.score, 1.25): that and the world's own level are taken out before the relation is
 *       judged. The peaks are judged as they leave the bus, trim and all.
 *   10  "Within 0.1 s of GO" is judged as 0.15 s: the control tick is thirty a second and a
 *       headless frame can be two of them.
 *   14  "The pause menu's Music group shows Off" is read with the menu OPEN: the interface
 *       tells the row its level when the menu opens and while it is open (src/ui/index.ts
 *       `refreshDialog`), and a row nobody is looking at has no segment checked.
 *   16  The proposal's bounds for the bus (-33 to -20 dB at full, -41 to -29 at rest, the
 *       black hole -56 to -40) were reckoned as sums of power. A meter reads the sum of left
 *       and right, halved, which is 3 dB under that for every voice that passes a panner (all
 *       of the score's do): each LOWER bound is 3 dB lower here. The relations (checks 4, 6,
 *       25) are not touched by it: pad and hold are metered alike.
 *       "A quick trip within a world: shut behind the curtain" holds only where there is a
 *       curtain. To a place that stands built on the rover's own world the interface moves the
 *       rover at once and draws none (src/ui/index.ts `travel`); only a place still to be
 *       built gets one. So a place of that world that is not built yet is asked for where
 *       there is one, and judged as the proposal has it; where every place stands built the
 *       trip is the immediate one, and what is judged is that nothing of the score is shut
 *       for it (no curtain's gate, no rest: nothing is hidden and nothing arrived). The line
 *       says which of the two it met.
 *   17  The edge is read at 34.2 m: one frame further in the rover is falling, afloat, and its
 *       push is by rule not counted. Its push is the highest seen in the first third of a
 *       second there.
 *       (d) is the proposal's own, and it is the GAME that was moved to it: every stop whole
 *       as the plunge begins needs an energy of 0.96, and the fall has its 2.5 s in the well
 *       to get there. With the energy rising at 1.5 s on every world, as the proposal has it,
 *       that read 0.94 and five pipes of six; where the hold swells in stops it now rises at
 *       0.6 s (score/mood.ts RISE_STOPS).
 *   18  As the build plan overrides it: the score's world is the world ON SHOW in a trip (the
 *       destination from open space on, not from wheels up); a rover that flies itself has its
 *       pulse in the climb and no float gate; no pipe under degree 10 moves before the carried
 *       change of world; a flight called off on the plate leaves the origin's score and no rest.
 *       "Unmuted in open space" is judged on a clock that goes (on one that stands still no
 *       note is no finding), by no pulse note AND the held notes built; where open space ended
 *       while the clock was timed it is not judged.
 *       A flight is called off as scripts/solo.mjs calls one off (Rise for a third of a second,
 *       then let go), and a trip is asked for only when no other is on and has begun when
 *       `ctx.flight.way` names it: `launch` answers nothing while another trip is on, and
 *       `busy` is true for that other one too. A ship's phase 'space' begins with six seconds
 *       of engines (the leg 'away'), in which the rover is still on its wheels, and ends with
 *       the retro burn, in which it has its weight again: so "the float gate shut from the
 *       cut-off" is judged on the frames in which the rover has floated for a second and a
 *       half (the gate takes one to shut). The
 *       score's world "before touchdown" is read in the last frame of open space, and the
 *       arrival's rest from touchdown on, where the landing figure plays, not from the end of
 *       the trip, which is two and a half seconds later (the doors open first).
 *   19  The boost is asked for from a cruise with the road ahead: the run is begun again at
 *       the road's first point before it (Earth's longest road is 95 m, eight seconds at
 *       12 m/s, and at its end the governor turns round and holds no boost).
 *   23  The Music row is the wiring's (src/ui/pause.ts). Where the page has none yet the group
 *       says so and FAILS: the setting cannot be reached by the visitor.
 *   25  (a) "Master with Mid less master with Off" is taken LIKE FOR LIKE: Off and Mid by
 *       turns of two seconds over one stretch of the bed, each state's mean over its own
 *       turns (`pageParked` says why: two windows one after the other differ by half a decibel
 *       by themselves). The limit is the proposal's, 1.5 dB. (b) to (d): every stretch is
 *       begun again from the road's first point.
 *   26  On a world of decks the rover is not driven: the energy is held at 0.9 by hand, which
 *       is what a boost from a cruise gives. A bell "within 20 s" of stopping is judged as
 *       within the world's own longest rest and 6 s more (Neptune's bells rest up to 26 s).
 *   27  The gale is met on Neptune's pier and the storm from Jupiter's Eye Balcony, whose far
 *       end alone is near enough to feed the storm over a half. Each is a strip of deck with no
 *       room to turn a boosted rover in, so it is driven ONCE: boosted from its near end, slowed
 *       to a stand at its far end, where the rover waits out what is left of the twenty
 *       seconds. The storm is called on every frame and strikes every three seconds. A moment
 *       that was not made (the weather or the thrust never reached what the check names) FAILS.
 *       The pier's centre line passes each fin's tip with 0.1 to 0.2 m to spare: a clip there
 *       is the driver's, not the score's.
 *   more  "The organ stays full under the tones" is the rule itself, reckoned here apart from
 *       the game: with a tuning tone fed, every pipe the energy gives that has no rank within
 *       16 Hz of a tone stands, and every one that has is shut (audio/score.ts TUNER_REACH).
 *       It was first judged as "three pipes or more", a number nobody had set and that a pipe
 *       which has drifted onto the dock's carrier rightly breaks.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. Every world's reckoned gains (`data`). The share of
 * bars whose figure starts on the nearest tone. Speeds held. The numbers to move if check 25
 * fails: for (a), parked, the mix's trim on the whole score (MIX.score in src/audio/graph.ts);
 * for the cruise, LEVEL.pulse, .arp and .lead in src/audio/score/voices.ts. The relation is
 * the target, not the bounds.
 *
 * WHAT IT CANNOT HEAR. Whether any of this is MUSIC: whether it is pleasant or grates after
 * ten minutes, whether each world sounds like its line in the table, whether the black
 * hole's organ calls anything to mind, the bass on a phone's own speaker, clicks in Safari
 * and Firefox. That is for a person, with `?soundlab=1` and the listening sheet.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `audio.debug`: the package is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['data', 'plan', 'levels', 'differ', 'start', 'swell', 'timing', 'card', 'run', 'yield', 'pause', 'deadman', 'off', 'mute', 'worlds', 'hole', 'trip', 'calm', 'tiers', 'level', 'cost', 'setting', 'lab', 'heard', 'lead', 'worst', 'more'];
/** Each world's landing place. */
const PORTS = { mercury: 'dawnline', venus: 'cinder', earth: 'shore', moon: 'landing', wheel: 'roundhouse', mars: 'base', ceres: 'commons', jupiter: 'stormwatch', saturn: 'ringside', uranus: 'tiltyard', neptune: 'gale', pluto: 'farpost', blackhole: 'horizon' };
/** The worlds with a second melody (music.md 2.7). */
const LEAD_WORLDS = ['mars', 'earth', 'saturn', 'uranus', 'neptune', 'ceres'];
/** score/store.ts MUSIC_GAIN, and the storage key. */
const MUSIC_GAIN = [0, 0.4, 1, 1.6];
const MUSIC_KEY = 'zemanister.music.v1';
/** Check 2: bars, energies, seeds. */
const PLAN = { bars: 256, energies: [0, 0.3, 0.6, 1], seeds: [11, 2027, 90210] };
/** Check 4, decibels against the pad: the hold parked and at full on a world that swells by gain, and where it swells in stops. */
const HOLD = { rest: [-5, 0], full: [1, 6], stopsRest: -10, stopsFull: [5, 11], swell: 5, peak: 0.5, small: 0.02 };
/** Check 16, decibels at the score's bus: pinned at 1 and at 0, and the black hole at 0 (the proposal's bounds, each lower one 3 dB lower: see the header). */
const BUS = { full: [-36, -20], rest: [-44, -29], holeRest: [-59, -40], peak: 0.9, reduction: -4 };
/** Check 17: the radii, what the pack feeds there and what the pull reads as (the black hole's sound.ts). */
const HOLE = {
  radii: [150, 100, 60, 46, 34.2],
  feed: [0.04, 0.2, 0.42, 0.51, 1],
  pull: [0, 0.01, 0.31, 0.8, 1],
  pins: [0, 0.04, 0.2, 0.42, 0.8, 1],
  whole: { 6: [0, 1, 4, 4, 5, 6], 4: [0, 1, 3, 3, 3, 4] },
};
/** Check 20: oscillators on low, medium, high at full energy on Earth and at the black hole (the build plan's organ: three ranks on high). */
const SOURCES = { earth: { low: 6, medium: 14, high: 16 }, blackhole: { low: 4, medium: 8, high: 18 } };
/**
 * The audio clock (see the header): a context renders where its clock goes at `least` of real
 * time or more. Timed over `probe` seconds before part C and over `page` seconds on every
 * page of it. (The score's own waits are on that clock: 20 s of it before a voice is released,
 * 2 s before the dead-man lets go. At nine tenths they are 22 s and 2.2 s on the wall, inside
 * what the checks allow; much under that, the checks would be timing the browser.)
 */
const CLOCK = { least: 0.9, probe: 3, page: 1.5 };
/** Check 25 (a): Music Off and Mid by turns of `seconds`, `turns` times each, the first `skip` seconds of a turn left out (`pageParked`). */
const PARKED = { turns: 12, seconds: 2, skip: 0.4 };

/* ------------------------------------------------------------ in the page */

/**
 * Before the page's own scripts: call hooks at the end of every frame, watch storage, and leave
 * helpers at `window.__music`. With `sinkless` the game's AudioContext is made with no sink
 * (see the header): its own options are kept and `sinkId: { type: 'none' }` is added; a
 * browser that does not know the option makes the context it would have made.
 */
function installKit(options) {
  if (options && options.sinkless && typeof window.AudioContext === 'function') {
    const Device = window.AudioContext;
    const Sinkless = function (given) {
      try {
        return new Device({ ...(given ?? {}), sinkId: { type: 'none' } });
      } catch {
        return new Device(given);
      }
    };
    Sinkless.prototype = Device.prototype;
    window.AudioContext = Sinkless;
  }
  const raf = window.requestAnimationFrame.bind(window);
  const kit = {
    hooks: new Set(),
    writes: [],
    run: null,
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
    a: () => window.__zemanister.systems.audio.debug,
    s: () => window.__zemanister.systems.audio.debug.score,
    /** How fast the audio clock goes against the page's own over `seconds`: 1 is real time, 0 a clock that stands still. */
    async pace(seconds) {
      const a = kit.a();
      const clock = a.info().clock;
      const started = performance.now();
      await kit.sleep(seconds * 1000);
      return (a.info().clock - clock) / ((performance.now() - started) / 1000);
    },
    db: (level) => (level > 0 ? 20 * Math.log10(level) : -200),
    ids: () => Object.keys(window.__zemanister.census().worlds),
    /** Pipes that are whole (0.9 and more). */
    whole: () => window.__zemanister.systems.audio.debug.score.pipes.filter((pipe) => pipe.level >= 0.9).length,
    /** The means of the meters over `seconds`, in decibels; the highest peak; the deepest tenth of the limiter's reduction. */
    async mean(seconds) {
      const a = kit.a();
      const keys = ['master', 'engine', 'ambience', 'score', 'sfx', 'music'];
      const sum = Object.fromEntries(keys.map((key) => [key, 0]));
      const reductions = [];
      let peak = 0;
      let frames = 0;
      const end = performance.now() + seconds * 1000;
      while (performance.now() < end) {
        const levels = a.levels();
        for (const key of keys) sum[key] += levels[key] * levels[key];
        if (levels.peak > peak) peak = levels.peak;
        reductions.push(a.info().reduction);
        frames++;
        await kit.frame();
      }
      const out = { peak, frames };
      for (const key of keys) out[key] = 10 * Math.log10(Math.max(sum[key] / Math.max(frames, 1), 1e-20));
      reductions.sort((x, y) => x - y);
      out.reduction = reductions.length ? reductions[Math.floor(reductions.length * 0.1)] : 0;
      return out;
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. */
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
    /** Put the rover somewhere (a place's id, or a point) and wait until the score is up again: no rest, no curtain. */
    async to(target, settle = true) {
      const Z = window.__zemanister;
      let ok = false;
      try {
        ok = await Z.teleport(target);
      } catch {
        // No such place on this page (a world that is not in yet).
        ok = false;
      }
      if (!ok) return false;
      await kit.until(() => !Z.state().loading && !Z.state().transit, 60000);
      await kit.sleep(700);
      if (settle) await kit.until(() => kit.s().gates.rest >= 1 && kit.s().gates.curtain >= 1, 15000);
      return true;
    },
    /**
     * Drive the longest road of the world the rover is on, there and back, holding `speed` m/s
     * (and the boost, where asked). Returns false where the world has no road. `kit.run.stop()`
     * ends it and says how the speed was held.
     *
     * With `road` (a road's id) THAT road is driven, whatever the world's ground is made of (a
     * pier, a balcony: a strip of deck), and ONCE, from its first point to its last: it is not
     * turned round on, since a deck's end has no room to turn a boosted rover in. With `left`
     * the metres of road still ahead: under 10 + v² / 10 of them the boost is let go and 5 m/s
     * held (throttle under 5, the brake over 6); under 6 the rover brakes to a stand and stays
     * (`run.done`). Returns false where the world has no such road. Reckoned, not driven: the
     * distance is what a brake of 5 m/s² needs, and ten metres more.
     */
    cruise(speed = 12, boost = false, road = null) {
      const Z = window.__zemanister;
      const rover = Z.ctx.rover;
      const def = Z.ctx.worlds.current;
      const once = road !== null;
      let best = null;
      let most = 0;
      for (const candidate of def.roads ?? []) {
        let length = 0;
        for (let i = 1; i < candidate.points.length; i++) length += Math.hypot(candidate.points[i][0] - candidate.points[i - 1][0], candidate.points[i][1] - candidate.points[i - 1][1]);
        if (once ? candidate.id === road : length > most) {
          most = length;
          best = candidate;
        }
      }
      if (!best || (!once && def.surface !== 'field')) return false;
      const points = best.points.map((point) => ({ x: point[0], z: point[1] }));
      const headingTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
      rover.teleport(points[0].x, points[0].z, headingTo(points[0], points[1]));
      // Metres of road beyond each of its points.
      const beyond = points.map(() => 0);
      for (let i = points.length - 2; i >= 0; i--) beyond[i] = beyond[i + 1] + Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
      let target = 1;
      let way = 1;
      const run = { speed, boost, road: best.id, length: most, frames: 0, sum: 0, turns: 0, done: false };
      const hook = () => {
        const p = rover.position;
        const now = Math.hypot(rover.velocity.x, rover.velocity.z);
        run.frames++;
        run.sum += now;
        let goal = points[target];
        if (Math.hypot(goal.x - p.x, goal.z - p.z) < 8) {
          const end = target + way < 0 || target + way >= points.length;
          if (end && !once) {
            way = -way;
            run.turns++;
          }
          if (!end || !once) target += way;
          goal = points[target];
        }
        let turn = headingTo(p, goal) - rover.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const steer = Math.max(-1, Math.min(1, turn * 2.2));
        if (once) {
          const left = Math.hypot(goal.x - p.x, goal.z - p.z) + beyond[target];
          if (run.done || left < 6) {
            run.done = true;
            Z.drive({ throttle: 0, steer: 0, boost: false, brake: true, hop: false });
            return;
          }
          if (left < 10 + (now * now) / 10) {
            Z.drive({ throttle: now < 5 ? 0.5 : 0, steer, boost: false, brake: now > 6, hop: false });
            return;
          }
        }
        const sharp = Math.abs(turn) > 0.5;
        const throttle = sharp ? 0.45 : now < run.speed - 0.4 ? 1 : now > run.speed + 0.4 ? 0 : 0.5;
        Z.drive({ throttle, steer, boost: run.boost && !sharp, brake: false, hop: false });
      };
      kit.hooks.add(hook);
      kit.run = {
        run,
        /** The mean speed since the last call, m/s. */
        lap() {
          const mean = run.frames ? run.sum / run.frames : 0;
          run.frames = 0;
          run.sum = 0;
          return mean;
        },
        stop() {
          kit.hooks.delete(hook);
          Z.drive({ throttle: 0, steer: 0, boost: false, brake: true, hop: false });
          kit.run = null;
          return { road: run.road, length: run.length, turns: run.turns };
        },
      };
      return true;
    },
    /** Brake to a stand and hand the controls back. */
    async halt() {
      const Z = window.__zemanister;
      if (kit.run) kit.run.stop();
      Z.drive({ throttle: 0, steer: 0, boost: false, brake: true, hop: false });
      await kit.until(() => Math.hypot(Z.ctx.rover.velocity.x, Z.ctx.rover.velocity.z) < 0.3, 8000);
      Z.drive(null);
    },
  };
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    kit.writes.push(String(key));
    return setItem.call(this, key, value);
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
  window.__music = kit;
}

/**
 * Before part C: does the context of a page that is not muted render? Its state, and how fast
 * its clock goes over `seconds` (0 where it never came to "running").
 */
async function pageClock({ ms, seconds }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const audio = Z.systems.audio;
  if (!audio || !audio.debug) return { error: 'no `systems.audio.debug`: the package is not in' };
  const begun = await kit.until(() => Z.state().started && !Z.state().loading, ms);
  if (!begun) return { error: `the visit never began (started ${Z.state().started}, loading ${Z.state().loading})` };
  const running = await kit.until(() => kit.a().info().state === 'running', 10000);
  const pace = running ? await kit.pace(seconds) : 0;
  const info = kit.a().info();
  return { state: info.state, pace, clock: info.clock, unlocked: info.unlocked, muted: info.muted, hidden: document.hidden };
}

/**
 * The visit has begun on `world`; with `sound`, a context runs (it says so, and its clock goes
 * at `least` of real time or more) and the score has come up.
 */
async function pageSettle({ world, ms, sound, least, seconds }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const audio = Z.systems.audio;
  if (!audio || !audio.debug || !audio.debug.score) return { error: 'no `systems.audio.debug.score`: the package is not in', fatal: true };
  const ok = await kit.until(() => {
    const state = Z.state();
    return state.started && state.world === world && !state.transit && !state.cinematic && !state.loading;
  }, ms);
  if (!ok) return { error: `the rover never stood on ${world} (world ${Z.state().world}, started ${Z.state().started}, loading ${Z.state().loading})`, fatal: true };
  if (!sound) {
    await kit.sleep(600);
    return { ok: true };
  }
  const running = await kit.until(() => kit.a().info().state === 'running', 10000);
  if (!running) return { error: `no context: the AudioContext is "${kit.a().info().state}" (unlocked ${kit.a().info().unlocked}, muted ${kit.a().info().muted})` };
  // "running" is said from the moment the context is made; whether anything renders is read off its clock.
  const pace = await kit.pace(seconds);
  if (!(pace >= least)) return { error: `no context: the AudioContext says "running" and its clock goes at ${pace.toFixed(2)} of real time (${least} or more; it stands at ${kit.a().info().clock.toFixed(2)} s): nothing renders it here`, pace };
  if (kit.s().level === 0) return { ok: true, pace };
  const up = await kit.until(() => {
    const s = kit.s();
    return s.world === world && s.built && s.gates.rest >= 1 && s.gates.curtain >= 1;
  }, 30000);
  if (!up) {
    const s = kit.s();
    const info = kit.a().info();
    return {
      error: `the score never came up on ${world} (world ${s.world}, built ${s.built}, rest ${s.gates.rest}, curtain ${s.gates.curtain}, level ${s.level}, bar ${s.bar}; the context "${info.state}", its clock at ${info.clock.toFixed(1)} s and ${pace.toFixed(2)} of real time; paused ${Z.ctx.state.paused}, hidden ${document.hidden}, muted ${info.muted})`,
      pace,
    };
  }
  return { ok: true, pace };
}

/** Check 1: every world's score as it is resolved. */
function pageData() {
  const kit = window.__music;
  const s = kit.s();
  const worlds = {};
  for (const id of kit.ids()) {
    try {
      const d = s.describe(id);
      worlds[id] = { bpm: d.bpm, steps: d.steps, stations: d.stations, kind: d.hold.kind, pipes: d.hold.stack, rest: d.hold.rest, full: d.hold.full, stops: d.hold.stops !== null, pulse: d.pulse !== null, arp: d.arp !== null, lead: d.lead !== null, figure: d.figure };
    } catch (error) {
      worlds[id] = { error: String(error && error.message ? error.message : error) };
    }
  }
  return { worlds, failures: (window.__zemanister.failures ?? []).map(String) };
}

/** Checks 2 and 3: the plans of every world, judged in the page. */
function pagePlan({ bars, energies, seeds }) {
  const kit = window.__music;
  const s = kit.s();
  const REST = -128;
  const cls = (degree) => ((degree % 5) + 5) % 5;
  const bad = [];
  const say = (world, text) => {
    if (bad.length < 60) bad.push(`${world}: ${text}`);
  };
  const report = {};
  for (const id of kit.ids()) {
    let d;
    try {
      d = s.describe(id);
    } catch (error) {
      say(id, `cannot be described (${error.message})`);
      continue;
    }
    const seen = { bars: 0, figured: 0, nearest: 0, phrases: 0, moved: 0, notes: 0 };
    const classes = d.figure.map(cls);
    for (const energy of energies) {
      for (const seed of seeds) {
        const plan = s.plan(id, energy, bars, seed);
        if (JSON.stringify(plan) !== JSON.stringify(s.plan(id, energy, bars, seed))) say(id, `seed ${seed} at energy ${energy} gave two different plans`);
        const keys = [];
        let held = 0;
        let last = null;
        let away = 0;
        for (let b = 0; b < plan.length; b++) {
          const bar = plan[b];
          seen.bars++;
          keys.push(JSON.stringify([bar.station, bar.pulse, bar.arp, bar.lead]));
          const station = d.stations.indexOf(bar.station);
          if (station < 0) {
            say(id, `station ${bar.station} is not one of ${d.stations.join(', ')}`);
            continue;
          }
          if (bar.pulse.length !== d.steps || bar.arp.length !== d.steps || bar.lead.length !== d.steps) say(id, `a bar of ${bar.pulse.length} steps (${d.steps})`);
          for (const voice of ['pulse', 'arp', 'lead']) {
            for (const note of bar[voice]) {
              if (note === REST) continue;
              seen.notes++;
              if (!Number.isInteger(note) || note < -10 || note > 30) say(id, `${voice} plays degree ${note}`);
            }
          }
          // The stations: none held longer than the longest, home within three moves.
          if (bar.station === last) {
            held++;
          } else {
            away = bar.station === 0 ? 0 : away + 1;
            held = 1;
            last = bar.station;
          }
          if (d.stations.length > 1 && held > d.bars[1]) say(id, `station ${bar.station} held ${held} bars (${d.bars[1]} at the most)`);
          if (away > 2) say(id, 'the bass was not home within three moves');
          // The pulse.
          const hits = bar.pulse.filter((note) => note !== REST);
          if (hits.length > 0) {
            if (!d.pulse) say(id, 'a pulse where the world has none');
            else {
              if (hits.length < d.pulse.hits[0] || hits.length > d.pulse.hits[1]) say(id, `${hits.length} hits in a bar (${d.pulse.hits.join(' to ')})`);
              if (bar.pulse[0] === REST) say(id, "a bar with a pulse whose first step is silent");
              for (const note of hits) {
                if (note < 10 && d.low.some((other) => Math.abs(other - note) === 1)) say(id, `the pulse plays ${note}, a scale step from a low note of the bed`);
              }
            }
          }
          // The figure.
          const figure = bar.arp.filter((note) => note !== REST);
          if (figure.length > 0) {
            if (!d.arp) say(id, 'a figure where the world has none');
            else {
              const tones = d.arp.tones[station];
              if (bar.arp[0] === REST) say(id, "a bar with a figure whose first step is silent");
              for (let i = 0; i < figure.length; i++) {
                if (!tones.includes(figure[i])) say(id, `the figure plays ${figure[i]}, no tone of the chord on station ${bar.station}`);
                if (i > 0 && figure[i] === figure[i - 1]) say(id, 'the figure plays the same note twice running');
              }
              seen.figured++;
              if (bar.moved > 0) seen.moved++;
              // Is its first note the tone nearest a note of the landing figure, moved by octaves into the span?
              let near = false;
              for (const note of d.figure) {
                let best = null;
                let gap = Infinity;
                for (let at = tones[0] + cls(note - tones[0]); at <= tones[tones.length - 1]; at += 5) {
                  let tone = tones[0];
                  let away2 = Infinity;
                  for (const candidate of tones) {
                    if (Math.abs(candidate - at) < away2) {
                      away2 = Math.abs(candidate - at);
                      tone = candidate;
                    }
                  }
                  if (away2 < gap) {
                    gap = away2;
                    best = tone;
                  }
                }
                if (best === bar.arp[0]) near = true;
              }
              if (near) seen.nearest++;
            }
          }
          // The melody: a walk along the landing figure.
          const line = bar.lead.filter((note) => note !== REST);
          if (line.length > 0) {
            if (!d.lead) say(id, 'a melody where the world has none');
            else {
              seen.phrases++;
              if (line.length < 2 || line.length > d.lead.most) say(id, `a phrase of ${line.length} notes (2 to ${d.lead.most})`);
              if (bar.lead.findIndex((note) => note !== REST) % d.div !== 0) say(id, 'a phrase that does not begin on a beat');
              for (let i = 0; i < line.length; i++) {
                if (line[i] < d.lead.range[0] || line[i] > d.lead.range[1]) say(id, `the melody plays ${line[i]}, outside its range`);
                if (i === line.length - 1) {
                  if (!d.lead.tones[station].includes(line[i])) say(id, `a phrase ends on ${line[i]}, no tone of the chord on station ${bar.station}`);
                  continue;
                }
                if (!classes.includes(cls(line[i]))) say(id, `the melody plays ${line[i]}, no note of the landing figure`);
                if (i < line.length - 2) {
                  let neighbours = false;
                  for (let k = 0; k < classes.length; k++) {
                    if (classes[k] !== cls(line[i])) continue;
                    if ((k + 1 < classes.length && classes[k + 1] === cls(line[i + 1])) || (k > 0 && classes[k - 1] === cls(line[i + 1]))) neighbours = true;
                  }
                  if (!neighbours && classes.length > 1) say(id, `the melody goes from ${line[i]} to ${line[i + 1]}, which are not neighbours in the landing figure`);
                }
              }
            }
          }
        }
        // Check 3, where the figure plays: no bar twice running, no four bars twice within sixty-four.
        if (d.arp && energy >= 0.6) {
          for (let b = 1; b < keys.length; b++) {
            if (keys[b] === keys[b - 1]) say(id, `bar ${b} equals the bar before it (energy ${energy}, seed ${seed})`);
          }
          const windows = [];
          for (let b = 3; b < keys.length; b++) windows.push(keys[b - 3] + keys[b - 2] + keys[b - 1] + keys[b]);
          for (let w = 1; w < windows.length; w++) {
            for (let k = Math.max(0, w - 64); k < w; k++) {
              if (windows[k] === windows[w]) say(id, `the four bars ending at ${w + 3} were played ${w - k} bars before (energy ${energy}, seed ${seed})`);
            }
          }
        }
      }
    }
    report[id] = seen;
  }
  return { bad, report };
}

/** Check 4 and 5: one world rendered offline. `all` false: only what check 5 needs. */
async function pageLevels({ id, seed, all }) {
  const kit = window.__music;
  const a = kit.a();
  const s = a.score;
  const d = s.describe(id);
  // (`trim`: the mix's own trim on the whole score, audio/graph.ts MIX.score. A render is measured at the score's bus, with it.)
  const out = { level: d.hold.level, trim: a.trims().score, stops: d.hold.stops !== null, bpm: d.bpm, hasPulse: d.pulse !== null };
  out.loud = await s.render(id, 1, 20, seed);
  if (!all) return out;
  out.pad = await a.renderPad(id);
  out.rest = await s.render(id, 0, 30, seed, 'hold');
  out.full = await s.render(id, 1, 30, seed, 'hold');
  out.quiet = await s.render(id, 0, 20, seed);
  out.pulse = d.pulse ? await s.render(id, 0.4, 20, seed, 'pulse') : null;
  return out;
}

/** Check 6: the start. */
async function pageStart() {
  const kit = window.__music;
  const s = kit.s();
  const a = kit.a();
  const built = await kit.until(() => s.built && a.levels().score > 1e-4, 15000);
  const voices = { ...s.voices };
  const sum = voices.hold + voices.pulse + voices.arp + voices.lead;
  await kit.until(() => s.gates.rest >= 1, 15000);
  const mean = await kit.mean(10);
  return { built, voices, sum, sources: s.sources, room: { ...s.room }, mean, world: s.world, level: s.level };
}

/** Check 7: driving brings the stems in, stopping lets them go. */
async function pageSwell() {
  const kit = window.__music;
  const s = kit.s();
  const rest = await kit.mean(2);
  const notes = s.notes.pulse;
  if (!kit.cruise(14, false)) return { error: 'the world has no road to drive' };
  const fast = await kit.until(() => s.energy > 0.45, 6000);
  await kit.until(() => s.stems.pulse > 0.5, 4000);
  const pulse = s.stems.pulse;
  const driving = await kit.mean(2);
  const grew = s.notes.pulse - notes;
  const energy = s.energy;
  // With the boost held: the highest the energy and the figure's stem come to in six seconds.
  kit.run.run.boost = true;
  let top = 0;
  let arp = 0;
  const end = performance.now() + 6000;
  while (performance.now() < end) {
    top = Math.max(top, s.energy);
    arp = Math.max(arp, s.stems.arp);
    await kit.frame();
  }
  const road = kit.run.stop();
  await kit.halt();
  const fallen = await kit.until(() => s.energy < 0.15, 12000);
  const released = await kit.until(() => s.voices.pulse === 0 && s.voices.arp === 0, 40000);
  return { rest, driving, fast, energy, pulse, grew, top, arp, fallen, released, room: { ...s.room }, road };
}

/** Check 8: a minute's drive: nothing late, every note on the grid. */
async function pageTiming({ seconds }) {
  const kit = window.__music;
  const s = kit.s();
  if (!kit.cruise(12, false)) return { error: 'the world has no road to drive' };
  await kit.sleep(3000);
  const before = { late: s.late, restarts: s.restarts, repeats: s.repeats };
  const times = [];
  let last = s.lastNoteAt;
  const end = performance.now() + seconds * 1000;
  while (performance.now() < end) {
    if (s.lastNoteAt !== last) {
      last = s.lastNoteAt;
      times.push(last);
    }
    await kit.frame();
  }
  const speed = kit.run.lap();
  kit.run.stop();
  await kit.halt();
  const d = s.describe(s.world);
  const step = 60 / d.bpm / d.div;
  let off = 0;
  let worst = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = (times[i] - times[i - 1]) / step;
    const error = Math.abs(gap - Math.round(gap)) * step;
    if (error > worst) worst = error;
    if (error > 0.003) off++;
  }
  return { notes: times.length, off, worst, late: s.late - before.late, restarts: s.restarts - before.restarts, repeats: s.repeats, speed, step };
}

/** Check 9: a card. */
async function pageCard() {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const ctx = Z.ctx;
  const here = ctx.worlds.current;
  const home = here.zones.find((zone) => zone.id === here.home);
  // The nearest board with a card to the landing place's spawn.
  let board = null;
  let least = Infinity;
  for (const item of ctx.interactions.all) {
    if (!item.card || item.yields) continue;
    const away = Math.hypot(item.position.x - home.spawn.x, item.position.z - home.spawn.z);
    if (away < least) {
      least = away;
      board = item;
    }
  }
  if (!board) return { error: 'no board with a card on this world' };
  s.pin(0.3);
  await kit.sleep(1500);
  const before = { gain: s.holdGain, pulse: s.stems.pulse };
  // Stand inside its radius, on the side the landing place is on.
  const dx = home.spawn.x - board.position.x;
  const dz = home.spawn.z - board.position.z;
  const reach = Math.hypot(dx, dz) || 1;
  const stand = Math.min(board.radius * 0.7, Math.max(1.5, board.radius - 1));
  const at = { x: board.position.x + (dx / reach) * stand, z: board.position.z + (dz / reach) * stand };
  ctx.rover.teleport(at.x, at.z, Math.atan2(dx, dz));
  const focused = await kit.until(() => ctx.interactions.focused && ctx.interactions.focused.id === board.id, 4000);
  const shut = focused ? await kit.until(() => s.gates.reading < 0.1, 2500) : false;
  await kit.sleep(600);
  const during = { gain: s.holdGain, pulse: s.stems.pulse, reading: s.gates.reading };
  s.pin(null);
  // Driven past at 8 m/s: from 30 m off, along a line that passes inside its radius.
  const side = { x: -dz / reach, z: dx / reach };
  const from = { x: at.x - side.x * 30, z: at.z - side.z * 30 };
  ctx.rover.teleport(from.x, from.z, Math.atan2(-side.x, -side.z));
  await kit.sleep(1200);
  let low = 1;
  let seen = 0;
  let fastest = 0;
  const end = performance.now() + 9000;
  while (performance.now() < end) {
    const speed = Math.hypot(ctx.rover.velocity.x, ctx.rover.velocity.z);
    Z.drive({ throttle: speed < 8 ? 1 : 0.2, steer: 0, boost: false, brake: false, hop: false });
    if (ctx.interactions.focused && ctx.interactions.focused.id === board.id) {
      seen++;
      fastest = Math.max(fastest, speed);
      low = Math.min(low, s.gates.reading);
    }
    await kit.frame();
  }
  await kit.halt();
  return { board: board.id, focused, shut, before, during, past: { seen, low, fastest } };
}

/** Check 10: a run. */
async function pageRun({ id, zone }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  if (!(await kit.to(zone))) return { error: `cannot reach ${zone}` };
  const tap = kit.tap(['activity:countdown']);
  Z.ctx.activities.start(id);
  const held = await kit.until(() => s.gates.breath < 0.1, 1500);
  await kit.sleep(500);
  const pipes = s.pipes.map((pipe) => pipe.level);
  const notes = s.notes.pulse;
  const go = await kit.until(() => tap.log.some((entry) => entry.payload.count === 0), 8000);
  const goAt = performance.now();
  const placed = go ? await kit.until(() => s.notes.pulse > notes, 1500) : false;
  const delay = (performance.now() - goAt) / 1000;
  const energy = s.energy;
  tap.stop();
  await kit.sleep(1500);
  Z.ctx.activities.finish(12);
  const finishedAt = performance.now();
  const rested = await kit.until(() => s.gates.rest < 0.1, 400);
  const stillAt2 = await kit.until(() => s.gates.rest >= 0.99, 2300);
  const open = await kit.until(() => s.gates.rest >= 0.99, 4000);
  return { held, pipes, go, placed, delay, energy, rested, early: stillAt2, open, seconds: (performance.now() - finishedAt) / 1000 };
}

/** Check 11: places that are instruments, and the visitor's own notes. */
async function pageYield({ part }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  if (part === 'garden') {
    if (!(await kit.to('garden'))) return { error: 'cannot reach the garden' };
    s.pin(0.9);
    const shut = await kit.until(() => s.gates.yield < 0.1, 3000);
    await kit.sleep(800);
    const notes = { ...s.notes };
    await kit.sleep(5000);
    const grew = s.notes.pulse - notes.pulse + (s.notes.arp - notes.arp);
    s.pin(null);
    return { shut, grew, zone: Z.state().zone };
  }
  if (part === 'flurry') {
    if (!(await kit.to('shore'))) return { error: 'cannot reach Earth' };
    s.pin(1);
    const playing = await kit.until(() => s.notes.lead > 0, 25000);
    // Five notes a fifth of a second apart: the leaky count (it drains at half a note a second) then stands at 4 or
    // over for 1.2 s, and the gate needs half a second to shut. (Any slower and it opens again before it has shut.)
    for (let i = 0; i < 5; i++) {
      Z.ctx.audio.tone(13);
      await kit.sleep(200);
    }
    const shut = await kit.until(() => s.gates.yield < 0.1, 1500);
    // Read 2.8 s after the first note: past the last step of any bar drawn before it (Earth's bar is 2.5 s). The five
    // seconds then end a second inside the 8.8 s the melody is held (a chime's 3 s from the last note, and 5 s more).
    await kit.sleep(1500);
    const lead = s.notes.lead;
    await kit.sleep(5000);
    const grew = s.notes.lead - lead;
    s.pin(null);
    return { playing, shut, grew };
  }
  // Jupiter: the radio.
  if (!(await kit.to('stormwatch'))) return { error: 'cannot reach Jupiter' };
  const there = await kit.until(() => Z.systems['jupiter:radio'] && Z.systems['jupiter:radio'].debug, 30000);
  if (!there) return { error: "no `systems['jupiter:radio']`: the place was not built" };
  Z.systems['jupiter:radio'].debug.start();
  const shut = await kit.until(() => s.gates.tuner < 0.1, 12000);
  await kit.sleep(1200);
  const pipes = s.pipes.map((pipe) => ({ degree: pipe.degree, level: pipe.level }));
  return { shut, pipes, mode: Z.systems['jupiter:radio'].debug.mode };
}

/** Check 12: a pause of `seconds`, from a cruise. */
async function pagePause({ seconds }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const a = kit.a();
  if (!kit.run && !kit.cruise(10, false)) return { error: 'the world has no road to drive' };
  await kit.until(() => s.stems.pulse > 0.5, 12000);
  await kit.sleep(1500);
  Z.ctx.events.emit('pause', { paused: true });
  const silent = await kit.until(() => a.levels().master < 1e-4, 500);
  await kit.sleep(300);
  const held = { notes: s.notes.pulse + s.notes.arp + s.notes.lead, next: s.nextStepAt, late: s.late, restarts: s.restarts };
  await kit.sleep(seconds * 1000);
  const still = s.notes.pulse + s.notes.arp + s.notes.lead === held.notes && s.nextStepAt === held.next;
  Z.ctx.events.emit('pause', { paused: false });
  const resumed = performance.now();
  // The first tick that places anything: how many notes it placed, and how soon a pulse note came.
  let first = 0;
  const any = await kit.until(() => {
    first = s.notes.pulse + s.notes.arp + s.notes.lead - held.notes;
    return first > 0;
  }, 1000);
  const pulseSoon = (performance.now() - resumed) / 1000;
  await kit.sleep(1500);
  return { silent, still, any, first, pulseSoon, restarts: s.restarts - held.restarts, late: s.late - held.late, speed: kit.run ? kit.run.lap() : 0 };
}

/** Check 13: the dead-man, and how little is sent at rest. */
async function pageDeadman() {
  const kit = window.__music;
  const s = kit.s();
  const a = kit.a();
  const before = (await kit.mean(1)).score;
  s.stall(true);
  const faded = await kit.until(() => a.levels().score < 1e-4, 4000);
  s.stall(false);
  await kit.sleep(1000);
  const back = (await kit.mean(1)).score;
  await kit.sleep(1500);
  const sent = s.sent;
  await kit.sleep(10000);
  return { before, faded, back, sent: s.sent - sent };
}

/** Check 14: Off and on. */
async function pageOff({ key }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const a = kit.a();
  const tap = kit.tap(['music:change']);
  s.set(0);
  const heard = tap.log.some((entry) => entry.payload.level === 0);
  const silent = await kit.until(() => a.levels().score < 1e-4, 1000);
  const released = await kit.until(() => s.sources === 0, 4000);
  tap.stop();
  const room = { ...s.room };
  // The menu's Music row is told the level when the menu is opened and while it is open (src/ui/index.ts
  // `refreshDialog`), never while it is shut: it is read with the menu open, as a visitor reads it, and the menu is
  // shut again. `undefined`: the page has no such row.
  const radios = () => [...document.querySelectorAll('input[name="zemanister-music"]')];
  let shown;
  if (radios().length) {
    Z.ctx.events.emit('action:pause');
    const opened = await kit.until(() => Z.state().paused, 2000);
    await kit.sleep(400);
    const row = radios()[0].closest('.setting');
    if (!opened) shown = 'not read: the pause menu did not open';
    else if (row && row.hidden) shown = 'hidden: the row is not offered';
    else shown = (radios().find((radio) => radio.checked) || {}).value ?? null;
    if (opened) {
      Z.ctx.events.emit('action:pause');
      await kit.until(() => !Z.state().paused, 2000);
    }
  }
  return { heard, silent, released, room, shown, stored: localStorage.getItem(key), level: s.level };
}

/** Check 15: mute and a hidden tab. `how`: 'mute' or 'hidden'. */
async function pageMute({ how }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const a = kit.a();
  const before = { late: s.late, restarts: s.restarts };
  const hide = (on) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  if (how === 'mute') Z.ctx.audio.setMuted(true);
  else hide(true);
  const suspended = await kit.until(() => a.info().state === 'suspended', 1500);
  await kit.sleep(1500);
  if (how === 'mute') Z.ctx.audio.setMuted(false);
  else hide(false);
  const running = await kit.until(() => a.info().state === 'running', 5000);
  const from = performance.now();
  const started = await kit.until(() => s.restarts > before.restarts, 2000);
  const within = (performance.now() - from) / 1000;
  await kit.sleep(1000);
  if (how !== 'mute') delete document.hidden;
  return { suspended, running, started, within, late: s.late - before.late, restarts: s.restarts - before.restarts };
}

/**
 * Check 16, the curtain: a quick trip to `zone` by the interface, watched every frame.
 *
 * `within`: the place is on the rover's own world. The interface draws its curtain there only
 * for a place that is not built yet; to one that stands built it moves the rover at once
 * (src/ui/index.ts `travel`). So a place of this world that is still to be built is asked for
 * where there is one (the curtain's form is then judged), and otherwise `zone`, where the
 * trip has no curtain and nothing of the score may be shut for it (`immediate`).
 */
async function pageTrip({ zone, within = false }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const a = kit.a();
  const ctx = Z.ctx;
  const from = Z.state().world;
  if (within) {
    const here = ctx.worlds.current;
    const unbuilt = ctx.worlds.sites(from).find((site) => (site.state === 'waiting' || site.state === 'building') && here.zones.some((place) => place.id === site.id));
    if (unbuilt) zone = unbuilt.id;
  }
  const place = within ? ctx.worlds.current.zones.find((one) => one.id === zone) : null;
  const stood = { x: ctx.rover.position.x, z: ctx.rover.position.z };
  const tap = kit.tap(['ui:transit']);
  const seen = { loud: 0, open: 0, frames: 0, arrived: null, lifted: null, openAt: null };
  const hook = () => {
    const state = Z.state();
    const now = performance.now();
    if (seen.fell === undefined) return;
    seen.frames++;
    if (state.transit && s.gates.curtain !== 0) seen.open++;
    if (seen.arrived === null && a.info().lastSfx === 'arrive' && state.world !== from) seen.arrived = now;
    // Until 3.2 s after the landing figure (or, with none, until the curtain has lifted): silent.
    const until = seen.arrived !== null ? seen.arrived + 3200 : seen.lifted !== null ? seen.lifted : Infinity;
    if (now < until && now > seen.fell + 150 && a.levels().score >= 1e-4) seen.loud++;
    // And when it is open again, once the curtain has lifted.
    if (seen.lifted !== null && seen.openAt === null && s.gates.rest >= 0.99 && s.gates.curtain >= 0.99) seen.openAt = now;
  };
  kit.hooks.add(hook);
  Z.ctx.events.emit('ui:travel', { id: zone });
  // (The interface answers inside that call: the transit is announced, or the rover is moved, or nothing is done.)
  const fell = await kit.until(() => tap.log.some((entry) => entry.payload.active === true), within ? 600 : 4000);
  seen.fell = performance.now();
  if (!fell) {
    kit.hooks.delete(hook);
    const rover = ctx.rover.position;
    const moved = Math.hypot(rover.x - stood.x, rover.z - stood.z);
    const off = place ? Math.hypot(rover.x - place.spawn.x, rover.z - place.spawn.z) : Infinity;
    if (!within || Z.state().world !== from || moved < 5 || off > 6) {
      tap.stop();
      return { error: `the interface did not take 'ui:travel' to "${zone}": no curtain fell and the rover was not moved there (it moved ${moved.toFixed(1)} m)` };
    }
    // Moved at once, with no curtain: the place stood built. Nothing is hidden, so nothing may be shut: three seconds of it.
    let shut = 0;
    let frames = 0;
    const end = performance.now() + 3000;
    while (performance.now() < end) {
      frames++;
      if (s.gates.curtain < 1 || s.gates.rest < 0.99) shut++;
      await kit.frame();
    }
    const transits = tap.log.length;
    tap.stop();
    return { immediate: true, zone, shut, frames, transits, world: s.world, here: Z.state().world };
  }
  const lifted = await kit.until(() => tap.log.some((entry) => entry.payload.active === false) && !Z.state().transit, 90000);
  seen.lifted = performance.now();
  await kit.sleep(300);
  const at = { world: s.world, bpm: s.bpm, pipes: s.pipes.map((pipe) => pipe.degree), stack: s.describe(Z.state().world).hold.stack };
  await kit.sleep(3400);
  const open = await kit.until(() => seen.openAt !== null, 9000);
  kit.hooks.delete(hook);
  tap.stop();
  const rose = open ? (seen.openAt - seen.lifted) / 1000 : Infinity;
  return { zone, lifted, at, seen: { loud: seen.loud, open: seen.open, frames: seen.frames, figure: seen.arrived !== null }, open, rose, world: Z.state().world };
}

/** Check 16, the tour: one world pinned at full and at rest. */
async function pageWorld({ id, port }) {
  const kit = window.__music;
  const s = kit.s();
  if (!(await kit.to(port))) return { error: `cannot reach ${id}` };
  const there = await kit.until(() => s.world === id && s.built, 20000);
  if (!there) return { error: `the score never came up on ${id} (it plays ${s.world})` };
  s.pin(1);
  await kit.sleep(2500);
  const full = await kit.mean(6);
  const sources = s.sources;
  const voices = { ...s.voices };
  s.pin(0);
  await kit.sleep(3000);
  const rest = await kit.mean(4);
  s.pin(null);
  return { full, rest, sources, voices, bpm: s.bpm };
}

/** Check 17: the black hole. `part`: 'feed', 'stops', 'drive', 'fall', 'dive', 'line'. */
async function pageHole({ part, radii, pins }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const ctx = Z.ctx;
  const [cx, cz] = ctx.worlds.current.center;
  const hole = Z.systems['blackhole:hole'];
  const rhythm = () => s.voices.pulse + s.voices.arp + s.voices.lead;
  if (part === 'feed') {
    const out = [];
    for (const radius of radii) {
      ctx.rover.teleport(cx, cz + radius, 0);
      Z.drive({ throttle: 0, steer: 0, boost: false, brake: true, hop: false });
      let weather = 0;
      let push = 0;
      // At the edge the pull has the rover over it within a quarter of a second: read sooner there, and get out.
      const end = performance.now() + (radius < 40 ? 200 : 330);
      while (performance.now() < end) {
        weather = Math.max(weather, s.inputs.weather);
        push = Math.max(push, s.inputs.push);
        await kit.frame();
      }
      out.push({ radius, weather, push });
    }
    ctx.rover.teleport(cx, cz + 150, 0);
    await kit.to('horizon', false);
    Z.drive(null);
    return { out, rhythm: rhythm() };
  }
  if (part === 'stops') {
    const out = [];
    for (const pin of pins) {
      s.pin(pin);
      await kit.sleep(2200);
      out.push({ pin, levels: s.pipes.map((pipe) => pipe.level), degrees: s.pipes.map((pipe) => pipe.degree) });
    }
    s.pin(null);
    return { out, rhythm: rhythm() };
  }
  if (part === 'line') {
    ctx.rover.teleport(cx, cz + 100, 0);
    Z.drive({ throttle: 0, steer: 0, boost: false, brake: true, hop: false });
    await kit.sleep(3000);
    const mean = await kit.mean(10);
    const moved = Math.hypot(ctx.rover.position.x - cx, ctx.rover.position.z - cz);
    Z.drive(null);
    return { mean, moved, whole: kit.whole(), energy: s.energy };
  }
  if (part === 'drive') {
    // From the pier's head inwards, to the edge and over it.
    ctx.rover.teleport(cx, cz + 112, 0);
    await kit.sleep(1500);
    let last = kit.whole();
    let fell = 0;
    let crossed = null;
    let short = false;
    Z.drive({ throttle: 1, steer: 0, boost: false, brake: false, hop: false });
    const end = performance.now() + 40000;
    while (performance.now() < end && !hole.debug.fall.playing) {
      const radius = Math.hypot(ctx.rover.position.x - cx, ctx.rover.position.z - cz);
      const whole = kit.whole();
      if (whole < last) fell++;
      last = whole;
      if (crossed === null && radius < 100) crossed = performance.now();
      if (crossed !== null && performance.now() - crossed > 2000 && whole < Math.min(4, s.pipes.length - 1)) short = true;
      await kit.frame();
    }
    Z.drive(null);
    return { fell, short, crossed: crossed !== null, falling: hole.debug.fall.playing, rhythm: rhythm() };
  }
  // The fall: played from where the rover stands, or (after `drive`) the one it is in. `dive`: thrust held all the way.
  const dive = part === 'dive';
  if (!hole.debug.fall.playing && !hole.debug.play()) return { error: 'the fall would not play' };
  if (dive) Z.drive({ throttle: 1, steer: 0, boost: false, brake: false, hop: false });
  const seen = { top: 0, wholeAtPlunge: 0, energyAtPlunge: 0, floatOpen: 0, pushed: 0, hung: 0, atLattice: null, rhythm: 0, plunge: { score: 0, ambience: 0, frames: 0 } };
  let beat = null;
  const a = kit.a();
  const end = performance.now() + 60000;
  while (performance.now() < end && hole.debug.fall.playing) {
    const fall = hole.debug.fall;
    seen.top = Math.max(seen.top, s.energy);
    seen.rhythm = Math.max(seen.rhythm, rhythm());
    if (fall.beat !== beat) {
      beat = fall.beat;
      if (beat === 'plunge') {
        seen.wholeAtPlunge = kit.whole();
        seen.energyAtPlunge = s.energy;
      }
      if (beat === 'lattice') seen.atLattice = s.energy;
    }
    // In the well (afloat, from a second in): the float gate is shut and no push is counted.
    if (ctx.rover.weightless && (beat === 'horizon' || beat === 'plunge') && fall.t > 3) {
      seen.hung++;
      if (s.gates.float > 0.1) seen.floatOpen++;
      if (s.inputs.push !== 0) seen.pushed++;
    }
    if (beat === 'plunge') {
      const levels = a.levels();
      seen.plunge.score += levels.score * levels.score;
      seen.plunge.ambience += levels.ambience * levels.ambience;
      seen.plunge.frames++;
    }
    await kit.frame();
  }
  Z.drive(null);
  const tess = Z.systems['blackhole:tesseract'];
  const inside = await kit.until(() => tess && tess.debug.inside, 20000);
  await kit.sleep(4000);
  const pipes = s.pipes.map((pipe) => ({ degree: pipe.degree, level: pipe.level }));
  const energy = s.energy;
  if (inside) tess.debug.leave();
  await kit.sleep(1500);
  const frames = Math.max(seen.plunge.frames, 1);
  return {
    dive,
    seen: { ...seen, plunge: { score: 10 * Math.log10(Math.max(seen.plunge.score / frames, 1e-20)), ambience: 10 * Math.log10(Math.max(seen.plunge.ambience / frames, 1e-20)), frames: seen.plunge.frames } },
    inside,
    pipes,
    energy,
  };
}

/** Check 18: a trip by ship (`way` 'ship') or by the rover's own flight ('rover') to `to`, watched every frame. */
async function pageFly({ to, way, ms }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const ctx = Z.ctx;
  const flight = Z.systems.flight.debug;
  const from = Z.state().world;
  const low = () => s.pipes.filter((pipe) => pipe.degree < 10).map((pipe) => pipe.degree).join(',');
  const tap = kit.tap(['flight:phase', 'flight:trip', 'world:change']);
  const seen = { breath: 1, climb: { frames: 0, low: 1, notes: 0, thrust: 0, energy: 0 }, space: { frames: 0, notes: 0, afloat: 0, floatOpen: 0, world: null, energyAt: [], speedAt: [] }, down: { frames: 0, notes: 0 }, lowMoved: 0, restAfter: false, legs: [] };
  let notes = s.notes.pulse;
  let lows = low();
  let carried = false;
  let leg = null;
  // When the rover began to float (null: it has its weight), and whether the trip has been in the air yet.
  let afloatAt = null;
  let aloft = false;
  const hook = () => {
    const now = s.inputs.leg ?? (s.inputs.flight === 'countdown' ? 'countdown' : null);
    if (now !== leg) {
      leg = now;
      seen.legs.push(String(leg));
    }
    if (!ctx.rover.weightless) afloatAt = null;
    else if (afloatAt === null) afloatAt = performance.now();
    if (ctx.worlds.travelling) aloft = true;
    // The arrival's rest: shut at some frame once the trip is down on the world it was bound for.
    if (aloft && !ctx.worlds.travelling && Z.state().world === to && s.gates.rest < 0.1) seen.restAfter = true;
    if (tap.log.some((entry) => entry.type === 'world:change' && entry.payload.carried)) carried = true;
    // No pipe under degree 10 moves before the carried change of world.
    if (!carried && low() !== lows) seen.lowMoved++;
    lows = low();
    const placed = s.notes.pulse - notes;
    notes = s.notes.pulse;
    if (s.inputs.flight === 'countdown') seen.breath = Math.min(seen.breath, s.gates.breath);
    if (leg === 'ascent') {
      seen.climb.frames++;
      seen.climb.low = Math.min(seen.climb.low, s.energy);
      seen.climb.energy = Math.max(seen.climb.energy, s.energy);
      seen.climb.thrust = Math.max(seen.climb.thrust, s.inputs.thrust);
      seen.climb.notes += placed;
    } else if (leg === 'space') {
      seen.space.frames++;
      // (The rhythm is given three seconds to go out.)
      if (seen.space.frames > 240) seen.space.notes += placed;
      // A ship's rover floats from the cut-off (six seconds into this phase on a first trip: the engines burn on past
      // the swap height) and has its weight again in the retro burn. The gate takes a second to shut: it is judged
      // from a second and a half after the rover last began to float.
      if (way === 'ship' && afloatAt !== null) {
        seen.space.afloat++;
        if (performance.now() - afloatAt > 1500 && s.gates.float > 0.1) seen.space.floatOpen++;
      }
      // (As it stands in the last frame of open space: what is judged is the score's world before touchdown.)
      seen.space.world = s.world;
      if (seen.space.frames % 30 === 0) {
        seen.space.energyAt.push(s.energy);
        seen.space.speedAt.push(ctx.rover.velocity.length());
      }
    } else if (leg === 'descent') {
      seen.down.frames++;
      seen.down.notes += placed;
    }
  };
  kit.hooks.add(hook);
  // `launch` answers nothing while another trip is on (`canFly`), and `busy` is true for that other trip too: so
  // whatever is still on is ended first, and the trip has begun when `way` says it is THIS one.
  let ended = false;
  if (ctx.flight.way !== null && typeof flight.end === 'function') {
    ended = true;
    flight.end();
    await kit.until(() => ctx.flight.way === null, 5000);
    await kit.sleep(600);
  }
  if (!ctx.flight.canFly(to, way)) {
    kit.hooks.delete(hook);
    tap.stop();
    return { error: `the flight to ${to} by ${way} cannot begin: \`canFly\` says no (a trip on: ${ctx.flight.way}; the ship stands on ${ctx.flight.at}, whole: ${ctx.flight.built}; the rover on ${Z.state().world})` };
  }
  flight.fly(to, way);
  const began = await kit.until(() => ctx.flight.way === way, 5000);
  if (!began) {
    kit.hooks.delete(hook);
    tap.stop();
    return { error: `the flight to ${to} by ${way} did not begin (a trip on: ${ctx.flight.way}; busy ${ctx.flight.busy})` };
  }
  // A rover that flies itself is flown: Rise to open space, thrust across, Sink down.
  if (way === 'rover') {
    Z.drive({ throttle: 0, steer: 0, boost: false, brake: false, hop: true });
    await kit.until(() => !ctx.flight.busy || ctx.worlds.shown === null, 90000);
    Z.drive({ throttle: 1, steer: 0, boost: false, brake: false, hop: false });
    await kit.until(() => !ctx.flight.busy || ctx.worlds.shown === to, ms);
    Z.drive({ throttle: 0, steer: 0, boost: false, brake: false, hop: false });
  } else {
    // By ship: the burn held through the climb, where the helm lets it; the helm is left again at the climb's end,
    // and the rest of the trip is the one nobody touches.
    await kit.until(() => s.inputs.leg === 'ascent', 60000);
    if (typeof flight.takeHelm === 'function') flight.takeHelm(true);
    Z.drive({ throttle: 1, steer: 0, boost: false, brake: false, hop: true });
    await kit.until(() => s.inputs.leg !== 'ascent', 60000);
    Z.drive(null);
    if (typeof flight.takeHelm === 'function') flight.takeHelm(false);
  }
  // The trip is over when no trip is on (`way`): `busy` stays true for as long as the rover stands in the landed ship.
  const landed = await kit.until(() => ctx.flight.way === null && !ctx.worlds.travelling && Z.state().world === to, ms);
  Z.drive(null);
  // The rest begins where the landing figure plays, at touchdown, and the trip is over a few seconds after it (a
  // ship's doors open first): so it is watched for from touchdown on (the hook), and for three seconds more here.
  const rested = seen.restAfter || (await kit.until(() => s.gates.rest < 0.1, 3000));
  await kit.until(() => s.gates.rest >= 0.99, 12000);
  kit.hooks.delete(hook);
  tap.stop();
  // The score's world in open space: as it stood in the last frame of it (not the first: the world left is still on show then).
  return { from, ended, landed, rested, worldInSpace: seen.space.world, seen, world: s.world, bpm: s.bpm, trips: tap.log.filter((entry) => entry.type === 'flight:trip').length };
}

/** Check 18: a flight called off on the plate; and, with `unmute`, a graph first built in a ship's open space. */
async function pageCalledOff() {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const ctx = Z.ctx;
  const flight = Z.systems.flight.debug;
  const from = Z.state().world;
  if (!flight.solo) return { error: 'no `flight.debug.solo`' };
  const plate = flight.solo.plate;
  ctx.rover.teleport(plate.x, plate.z, 0);
  await kit.sleep(1200);
  await kit.until(() => s.gates.rest >= 1, 10000);
  const began = flight.solo.start('mars') === true;
  // Rise for a third of a second, well under the three metres at which it is a trip, and let go: sunk back onto its
  // tyres the flight is called off without a word (src/world/flight/solo.ts, the leg "pad"). As scripts/solo.mjs
  // calls one off. (Held to two metres, as this was first written, the rover had not come down six seconds on: the
  // flight was still on when it was read, and when the trip by ship was then asked for.)
  Z.drive({ throttle: 0, steer: 0, boost: false, brake: false, hop: true });
  await kit.sleep(300);
  Z.drive({ throttle: 0, steer: 0, boost: false, brake: false, hop: false });
  // Watched until it is called off and three seconds more (twelve at the most): no arrival, so no rest.
  let restShut = 0;
  let over = null;
  const started = performance.now();
  while (performance.now() - started < 12000 && (over === null || performance.now() - over < 3000)) {
    if (over === null && !flight.solo.active && !ctx.rover.weightless) over = performance.now();
    if (s.gates.rest < 0.99) restShut++;
    await kit.frame();
  }
  Z.drive(null);
  const active = flight.solo.active;
  // (A flight that is still on is ended here: whatever comes next needs the rover free.)
  if (active && typeof flight.end === 'function') {
    flight.end();
    await kit.until(() => ctx.flight.way === null, 5000);
  }
  return { from, began, world: s.world, restShut, active, seconds: over === null ? null : (over - started) / 1000, here: Z.state().world };
}

/** Check 19: reduced motion (the page was opened with it), on Earth. */
async function pageCalm() {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  if (!(await kit.to('shore'))) return { error: 'cannot reach Earth' };
  let driven = kit.cruise(12, false);
  if (!driven) s.pin(0.6);
  await kit.sleep(8000);
  const pans = { ...s.pans };
  const lead = s.notes.lead;
  let cruising = 0;
  if (driven) {
    // The boost is asked for with the road ahead. Earth's longest road is 95 m and ends up the lookout's ramp: eight
    // seconds at 12 m/s is its far end, where the governor is turning round and (by its own rule) holds no boost in
    // a turn. So the run is begun again from the road's first point, and boosted once it is back at a cruise.
    kit.run.stop();
    driven = kit.cruise(12, false);
    if (driven) {
      const rover = Z.ctx.rover;
      await kit.until(() => Math.hypot(rover.velocity.x, rover.velocity.z) >= 10, 6000);
      cruising = Math.hypot(rover.velocity.x, rover.velocity.z);
      kit.run.run.boost = true;
    }
  }
  if (!driven) s.pin(1);
  let top = 0;
  let stem = 0;
  const end = performance.now() + 3000;
  while (performance.now() < end) {
    top = Math.max(top, s.energy);
    stem = Math.max(stem, s.stems.lead);
    await kit.frame();
  }
  if (driven) kit.run.run.boost = false;
  const grew = await kit.until(() => s.notes.lead > lead, 12000);
  if (driven) kit.run.stop();
  s.pin(null);
  await kit.halt();
  const d = s.describe('earth');
  // GO of a run: the jump is there for everyone.
  await kit.to('lake');
  const tap = kit.tap(['activity:countdown']);
  Z.ctx.activities.start('lake.sprint');
  const go = await kit.until(() => tap.log.some((entry) => entry.payload.count === 0), 8000);
  await kit.sleep(100);
  const energy = s.energy;
  tap.stop();
  Z.ctx.activities.cancel('checked');
  return { pans, swing: d.arp ? d.arp.swing : 0, top, stem, grew, driven, cruising, go, energy, reduced: Z.ctx.reducedMotion };
}

/** Check 20: oscillators at full energy on a world. */
async function pageSources({ port, id }) {
  const kit = window.__music;
  const s = kit.s();
  if (!(await kit.to(port))) return { error: `cannot reach ${id}` };
  await kit.until(() => s.world === id && s.built, 20000);
  // (Read before a pipe has had the time to drift.)
  const pipes = s.pipes.map((pipe) => pipe.degree);
  s.pin(1);
  // Every voice has had a note by then (the melody's rests are a few bars).
  let most = 0;
  const end = performance.now() + 30000;
  while (performance.now() < end) {
    most = Math.max(most, s.sources);
    await kit.frame();
  }
  const out = { most, voices: { ...s.voices }, pipes };
  s.pin(null);
  return out;
}

/** Check 21: one Music level, standing on Earth with the energy pinned. */
async function pageLevel({ level }) {
  const kit = window.__music;
  const s = kit.s();
  const a = kit.a();
  s.set(level);
  s.pin(1);
  await kit.sleep(3000);
  const mean = await kit.mean(6);
  return { level: s.level, score: mean.score, sends: { ...s.sends }, room: { ...s.room }, trim: a.trims().score };
}

/** Check 22: the score's own tick after a drive of `seconds`. */
async function pageCost({ seconds }) {
  const kit = window.__music;
  const s = kit.s();
  if (!kit.run && !kit.cruise(12, false)) return { error: 'the world has no road to drive' };
  await kit.sleep(seconds * 1000);
  return { cost: { ...s.cost }, sent: s.sent, late: s.late };
}

/** Check 23: the Music control. `how`: 'keyboard', 'nav' or 'touch' (the node side presses the keys and taps). */
async function pageSetting({ how, step }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const radios = () => [...document.querySelectorAll('input[name="zemanister-music"]')];
  if (step === 'open') {
    Z.ctx.events.emit('action:pause');
    await kit.until(() => Z.state().paused, 2000);
    await kit.sleep(400);
    const all = radios();
    if (!all.length) return { none: true };
    const graphics = document.querySelector('input[name^="zemanister-"]:not([name="zemanister-music"])');
    const size = (input) => {
      const box = (input.closest('label') || input).getBoundingClientRect();
      return { width: box.width, height: box.height, right: box.right };
    };
    if (how === 'keyboard') all.find((radio) => radio.checked)?.focus();
    return { level: s.level, segments: all.map(size), other: graphics ? size(graphics) : null, view: window.innerWidth, live: document.querySelector('[aria-live]')?.textContent ?? '' };
  }
  if (step === 'nav') {
    // The pad's way: the focus is moved by 'ui:nav' down to the Music row and along it to Low, and 'ui:accept' chooses.
    const onRow = () => document.activeElement && document.activeElement.name === 'zemanister-music';
    for (let i = 0; i < 40 && !onRow(); i++) {
      Z.ctx.events.emit('ui:nav', { dx: 0, dy: 1 });
      await kit.sleep(60);
    }
    for (const dx of [-1, 1]) {
      for (let i = 0; i < 4 && onRow() && document.activeElement.value !== '1'; i++) {
        Z.ctx.events.emit('ui:nav', { dx, dy: 0 });
        await kit.sleep(60);
      }
    }
    if (!onRow() || document.activeElement.value !== '1') return { level: s.level, live: "the focus never came to the Music row's Low by 'ui:nav'", checked: null };
    Z.ctx.events.emit('ui:accept');
  }
  await kit.sleep(500);
  const live = [...document.querySelectorAll('[aria-live]')].map((node) => node.textContent).join(' | ');
  return { level: s.level, live, checked: (radios().find((radio) => radio.checked) || {}).value ?? null };
}

/** Check 24: the mixing desk. */
async function pageLab({ part }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const a = kit.a();
  const lab = Z.systems.soundlab;
  if (part === 'absent') return { system: Boolean(lab), panel: Boolean(document.querySelector('.soundlab')), chunk: performance.getEntriesByType('resource').some((entry) => /audio\/lab/.test(entry.name)) };
  if (!lab) return { error: 'no `systems.soundlab`: the wiring (main.ts) is not in' };
  const panel = document.querySelector('.soundlab');
  const move = (label, value) => {
    const input = panel.querySelector(`input[type="range"][aria-label="${label}"]`);
    if (!input) return false;
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  if (part === 'trims') {
    const moved = move('score', 0.8) && move('engine', 0.5) && move('reverb', 0.5);
    await kit.sleep(300);
    const trims = { ...a.trims() };
    // A drive that brings the bass in: the room re-sends the engine bus; the trim must hold.
    const driven = kit.cruise(12, false);
    if (!driven) s.pin(0.7);
    await kit.until(() => s.room.engine < 0.9, 15000);
    await kit.sleep(1500);
    const held = { trim: a.trims().engine, gain: a.gains().engine, room: s.room.engine, seated: Z.state().seated === true };
    if (driven) kit.run.stop();
    s.pin(null);
    await kit.halt();
    return { shown: Boolean(panel), moved, trims, held };
  }
  if (part === 'space') return { trim: a.trims().reverb, gain: a.gains().reverb, world: Z.state().world, space: Z.ctx.worlds.current.sound.space?.reverb ?? 1 };
  // Copy numbers.
  const text = lab.debug.copy();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { parses: parsed !== null, engine: parsed?.MIX?.engine, reverb: parsed?.MIX?.reverb, level: parsed?.LEVEL ? Object.keys(parsed.LEVEL).length : 0, open: lab.debug.open };
}

/**
 * Check 25 (a): parked, the output with Music at Mid against the output with it Off, LIKE FOR
 * LIKE. The bed is not still: its pad swells by a decibel and more either way every ninety
 * seconds, its bells ring by chance, its voices wander. Two ten-second windows taken one after
 * the other therefore differ by themselves by half a decibel (so it read, the second time this
 * ran: the bed's own bus 0.55 dB down from the one window to the next), which is a third of
 * what is being measured. So Music is switched Off and to Mid by turns of `seconds` over ONE
 * stretch of the bed, and each state's mean is taken over its own turns: Mid for half a turn,
 * then Off and Mid `turns` times, the last Mid half a turn again, so that both are centred on
 * the same moment and a steady drift of the bed is in both alike. The first `skip` seconds of
 * a turn are left out (the level glides over 0.05 s and a meter looks back 43 ms). A turn Off
 * is shorter than the three seconds after which the score lets its voices go, so the held
 * notes stay as they are from turn to turn.
 */
async function pageParked({ turns, seconds, skip }) {
  const kit = window.__music;
  const s = kit.s();
  const a = kit.a();
  s.set(2);
  await kit.halt();
  await kit.until(() => s.built && s.gates.rest >= 1 && s.gates.curtain >= 1, 15000);
  await kit.sleep(4000);
  const keys = ['master', 'ambience', 'engine', 'score'];
  const sums = { 0: { frames: 0 }, 2: { frames: 0 } };
  for (const level of [0, 2]) for (const key of keys) sums[level][key] = 0;
  const plan = [{ level: 2, seconds: seconds / 2, skip: 0 }];
  for (let turn = 0; turn < turns; turn++) {
    plan.push({ level: 0, seconds, skip });
    plan.push({ level: 2, seconds: turn === turns - 1 ? seconds / 2 : seconds, skip });
  }
  for (const stretch of plan) {
    if (s.level !== stretch.level) s.set(stretch.level);
    const from = performance.now() + stretch.skip * 1000;
    const to = performance.now() + stretch.seconds * 1000;
    while (performance.now() < to) {
      if (performance.now() >= from) {
        const levels = a.levels();
        const sum = sums[stretch.level];
        for (const key of keys) sum[key] += levels[key] * levels[key];
        sum.frames++;
      }
      await kit.frame();
    }
  }
  s.set(2);
  const out = {};
  for (const level of [0, 2]) {
    const sum = sums[level];
    out[level] = { frames: sum.frames };
    for (const key of keys) out[level][key] = 10 * Math.log10(Math.max(sum[key] / Math.max(sum.frames, 1), 1e-20));
  }
  return { off: out[0], mid: out[2], built: s.built, room: { ...s.room } };
}

/**
 * Check 25 (b) to (d): ten-second means at a cruise, with the Music level `level`. Every
 * stretch is begun again from the road's first point: a rover that a turn at the road's end
 * has left off it, or against something, is not measured standing still for the stretches
 * after (so it was, the second time this ran: 10.7 m/s in the first, nothing in the next two).
 */
async function pageHeard({ level, speed, boost }) {
  const kit = window.__music;
  const s = kit.s();
  s.set(level);
  if (kit.run) kit.run.stop();
  if (!kit.cruise(speed, false)) return { error: 'the world has no road to drive' };
  if (boost) {
    // The first three seconds of a boost from the cruise.
    await kit.sleep(6000);
    kit.run.run.boost = true;
    kit.run.lap();
    const mean = await kit.mean(3);
    kit.run.run.boost = false;
    return { mean, room: { ...s.room }, speed: kit.run.lap() };
  }
  await kit.sleep(10000);
  kit.run.lap();
  const mean = await kit.mean(10);
  return { mean, room: { ...s.room }, speed: kit.run.lap(), stems: { ...s.stems } };
}

/** Check 26: the second melody on one world. */
async function pageLead({ id, port }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const a = kit.a();
  if (!(await kit.to(port))) return { error: `cannot reach ${id}` };
  const there = await kit.until(() => s.world === id && s.built, 20000);
  if (!there) return { error: `the score never came up on ${id}` };
  const bells = Z.ctx.worlds.current.sound.bed.bells;
  const driven = kit.cruise(10, false);
  const before = { lead: s.notes.lead, rested: s.rested };
  if (driven) {
    await kit.sleep(5000);
    kit.run.run.boost = true;
    kit.run.run.speed = 30;
  } else {
    // A world of decks is not driven: the energy a boost from a cruise gives, held by hand.
    s.pin(0.9);
  }
  // While the melody has the turn no new bell begins.
  let rose = 0;
  let last = a.info().notesActive;
  let turn = 0;
  let grewAt = null;
  const started = performance.now();
  while (performance.now() - started < 20000) {
    const active = a.info().notesActive;
    if (s.stems.lead > 0.1) {
      turn++;
      // (A bell already struck may still be counted in: only one that begins a second into the turn is a fault.)
      if (active > last && turn > 60) rose++;
    } else {
      turn = 0;
    }
    last = active;
    if (grewAt === null && s.notes.lead > before.lead) grewAt = (performance.now() - started) / 1000;
    await kit.frame();
  }
  const after = { lead: s.notes.lead - before.lead, rested: s.rested - before.rested };
  if (driven) kit.run.stop();
  s.pin(null);
  await kit.halt();
  // Stopped: a bell again within the world's own longest rest and a little more.
  const wait = Math.max(20, (bells ? bells.rest[1] : 20) + 6);
  const base = a.info().notesActive;
  let low = base;
  const bell = await kit.until(() => {
    const active = a.info().notesActive;
    if (active < low) low = active;
    return active > low;
  }, wait * 1000);
  return { driven, grewAt, after, rose, bell, wait };
}

/** Check 27: one of the worst real moments, 20 s, at the Music level in force. `where`: 'gale', 'storm' or 'ascent'. */
async function pageWorst({ where, level }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  s.set(level);
  let weather = 0;
  let thrust = 0;
  const hook = () => {
    weather = Math.max(weather, s.inputs.weather);
    thrust = Math.max(thrust, s.inputs.thrust);
    // Jupiter's storm is called on every frame of its moment: it answers false while it rests (3 s), so a stroke and its thunder every three seconds.
    if (where === 'storm') {
      const storm = Z.systems['jupiter:weather'];
      if (storm && typeof storm.call === 'function') storm.call();
    }
  };
  kit.hooks.add(hook);
  let mean;
  if (where === 'ascent') {
    const flight = Z.systems.flight.debug;
    flight.fly('mars');
    await kit.until(() => s.inputs.leg === 'ascent', 60000);
    if (typeof flight.takeHelm === 'function') flight.takeHelm(true);
    Z.drive({ throttle: 1, steer: 0, boost: false, brake: false, hop: true });
    mean = await kit.mean(20);
    Z.drive(null);
    if (typeof flight.end === 'function') flight.end();
    // (`way`, not `busy`: the rover is still in the ship when the trip has been left.)
    await kit.until(() => Z.ctx.flight.way === null, 30000);
  } else {
    // Boost, in the weather, along the one road that lies in it: up Neptune's pier into the gale,
    // out along Jupiter's Eye Balcony towards the storm (only its far end is near enough to feed
    // the storm over a half). Driven once, to a stand at the road's end (`kit.cruise`). Where the
    // road is not there the rover stands at the port and the check says the moment was not made.
    const driven = kit.cruise(30, true, where === 'gale' ? 'pier' : 'eye-balcony');
    mean = await kit.mean(20);
    if (driven) kit.run.stop();
    await kit.halt();
  }
  kit.hooks.delete(hook);
  return { mean, weather, thrust, level: s.level };
}

/** The build plan's additions: the organ under a tuning tone, in the played finale, and the reading gate under a riding offer. */
async function pageMore({ part }) {
  const kit = window.__music;
  const Z = window.__zemanister;
  const s = kit.s();
  const ctx = Z.ctx;
  const d = s.describe('blackhole');
  // What the energy gives each pipe, by its stop.
  const given = (index, energy) => {
    const stop = d.hold.stops[index];
    const t = Math.min(1, Math.max(0, (energy - stop[0]) / (stop[1] - stop[0])));
    const open = t * t * (3 - 2 * t);
    return index === 0 ? 0.32 + 0.68 * open : open;
  };
  if (part === 'dock' || part === 'orbit') {
    const id = part === 'dock' ? 'blackhole.dock' : 'blackhole.orbit';
    if (!ctx.activities.defs.some((def) => def.id === id)) return { error: `no activity "${id}" on this page` };
    // Started as its pad starts it (the place's own `debug.start()`: the rover on its mark, the count, GO). A run begun on the service alone has no rover on its mark, and its place cancels it inside that call.
    const name = part === 'dock' ? 'blackhole:dock' : 'blackhole:orbit';
    const site = ctx.worlds.site(name);
    if (!site) return { error: `no place "${name}"` };
    await site.ensure();
    const place = Z.systems[name] ? Z.systems[name].debug : null;
    if (!place || !place.start()) return { error: `the ${part} would not start` };
    if (!(await kit.until(() => place.phase === (part === 'dock' ? 'run' : 'orbit'), 8000))) {
      ctx.activities.cancel('checked');
      return { error: `the ${part} never reached GO` };
    }
    // The tuning tones are the pack's to feed. The dock feeds its own from GO; the orbit feeds them only near its limit, and a rover standing on its mark is well outside it: there they are fed here.
    // THE RULE (audio/score.ts `beats`, TUNER_REACH): where the hold swells in stops a fed tone shuts a pipe that has
    // a rank sounding within 16 Hz of it, and no other. It is reckoned here by itself, from the tones as the score
    // was handed them (`inputs.dial`, `.carrier`, hertz), the scale (audio/shared.ts: degree 0 is D2, five to the
    // octave) and the organ's ranks (score/resolve.ts KINDS: the note, its octave, its twelfth; as many as the tier has).
    const REACH = 16;
    const SCALE = [0, 2, 4, 7, 9];
    const hzOf = (degree) => {
      const octave = Math.floor(degree / 5);
      return 440 * 2 ** ((38 + octave * 12 + SCALE[degree - octave * 5] - 69) / 12);
    };
    const ratios = [1, 2, 3].slice(0, d.hold.ranks);
    let fed = false;
    let tuner = 1;
    // The frame in which the organ stood best by the rule: every pipe the energy gives that cannot beat standing, every one that can shut.
    let best = null;
    const end = performance.now() + 12000;
    while (performance.now() < end) {
      if (fed || (s.gates.tuner >= 1 && performance.now() > end - 9000)) {
        ctx.audio.loop('carrier', 0.8, { tone: 0.5 });
        ctx.audio.loop('dial', 0.8, { tone: 0.52 });
        fed = true;
      }
      tuner = Math.min(tuner, s.gates.tuner);
      if (s.gates.tuner < 0.1) {
        const inputs = s.inputs;
        const tones = [inputs.dial, inputs.carrier].filter((hz) => hz > 0);
        const now = { given: 0, free: 0, stood: 0, near: 0, left: 0, shut: [], tones };
        for (let i = 0; i < s.pipes.length; i++) {
          const want = given(i, s.energy);
          if (want <= 0.2) continue;
          now.given++;
          const sounds = hzOf(s.pipes[i].degree);
          if (ratios.some((ratio) => tones.some((tone) => Math.abs(sounds * ratio - tone) <= REACH))) {
            now.near++;
            now.shut.push(s.pipes[i].degree);
            if (s.pipes[i].level > 0.1 * want) now.left++;
          } else {
            now.free++;
            if (s.pipes[i].level >= 0.9 * want) now.stood++;
          }
        }
        if (best === null || now.stood - now.free - now.left > best.stood - best.free - best.left) best = now;
      }
      await kit.frame();
    }
    ctx.activities.cancel('checked');
    return { best, tuner, fed, energy: s.energy, pipes: s.pipes.length };
  }
  if (part === 'finale') {
    // The played finale feeds `swell` with the share of its lights that are up: the same call, by hand.
    let top = 0;
    let order = true;
    const started = performance.now();
    while (performance.now() - started < 6000) {
      const share = Math.min(1, (performance.now() - started) / 3000);
      ctx.audio.swell(share);
      top = Math.max(top, s.energy);
      for (let i = 1; i < s.pipes.length; i++) {
        if (s.pipes[i].level > s.pipes[i - 1].level + 0.02) order = false;
      }
      await kit.frame();
    }
    const whole = kit.whole();
    // Unfed, it is let go within half a second (and the organ with it).
    await kit.sleep(1500);
    return { top, order, whole, after: s.energy, swell: s.inputs.swell };
  }
  // A riding offer in focus for ten seconds: the reading gate stays open.
  const offer = { id: 'music:check-offer', position: ctx.rover.position.clone(), radius: 6, prompt: 'A riding offer', card: { title: 'A riding offer' }, yields: true };
  ctx.interactions.add(offer);
  const focused = await kit.until(() => ctx.interactions.focused && ctx.interactions.focused.id === offer.id, 3000);
  let low = 1;
  const end = performance.now() + 10000;
  while (performance.now() < end) {
    low = Math.min(low, s.gates.reading);
    await kit.frame();
  }
  ctx.interactions.remove(offer.id);
  return { focused, low };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('music.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`music.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('music.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`music.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`music.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('music.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
const longPause = Number(arg('long', '90'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const db = (level) => (level > 0 ? 20 * Math.log10(level) : -200);
const inside = (value, [low, high]) => value >= low && value <= high;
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
  console.log(`  ${mark}  ${name.padEnd(38)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};

console.log('[music] Nothing here can hear: what is judged is what is placed, what is sent and what the meters read. Whether it is music is for a person.');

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

/**
 * What part C's contexts render to, found out once by `findSink` (see the header): 'device' as
 * the browser was launched, 'none' with no sink, 'stalled' where neither clock goes. null:
 * not asked yet (parts A and B make no context).
 */
let sink = null;
/** What every group of part C fails with where no clock goes. */
let stalled = '';

/** A page of its own, with storage of its own (or, with `context`, another page of the same visitor). `sink`: for this page, whatever was found. */
async function open(params = {}, opts = {}) {
  const context =
    opts.context ??
    (await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 }));
  if (!opts.context) await context.addInitScript(installKit, { sinkless: (opts.sink ?? sink) === 'none' });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('q', opts.tier ?? tier);
  url.searchParams.set('rocket', '3');
  // A shower can throw a rover that drives two minutes on the Moon, and the seed's offer is in focus wherever one rests on soil.
  url.searchParams.set('meteors', '0');
  url.searchParams.set('mark', '0');
  if (opts.mute) url.searchParams.set('mute', '1');
  else url.searchParams.set('music', '2');
  for (const [key, value] of Object.entries(params)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The rover on its world and (for part C) the score sounding. An `error` that is not fatal is a check that FAILS. */
async function settle(page, group, sound = true, world = 'moon') {
  const got = await within(page.evaluate(pageSettle, { world, ms: timeout, sound, least: CLOCK.least, seconds: CLOCK.page }), timeout + 60000, `arriving on ${world}`);
  if (got.error && got.fatal) throw new Error(got.error);
  if (got.error) {
    add(group, 'a context runs, the score is up', false, got.error);
    return false;
  }
  return true;
}

/**
 * Before part C, once: what its contexts render to (see the header). A page as the browser
 * was launched; where its clock does not go, the same page with no sink.
 */
async function findSink() {
  if (sink !== null) return;
  console.log('\nthe audio clock (before part C)');
  const tried = {};
  for (const mode of ['device', 'none']) {
    const { context, page } = await open({}, { sink: mode });
    try {
      const got = await within(page.evaluate(pageClock, { ms: timeout, seconds: CLOCK.probe }), timeout + 60000, 'timing the audio clock');
      if (got.error) throw new Error(got.error);
      tried[mode] = got;
    } finally {
      await context.close();
    }
    if (tried[mode].pace >= CLOCK.least) {
      sink = mode;
      break;
    }
  }
  if (sink === null) sink = 'stalled';
  record.clock = { sink, ...tried };
  const said = (got) => `"${got.state}", its clock at ${num(got.pace)} of real time over ${CLOCK.probe} s (unlocked ${got.unlocked}, muted ${got.muted}, hidden ${got.hidden})`;
  if (sink === 'device') {
    add('context', 'the audio clock runs', true, `behind --mute-audio the context is ${said(tried.device)}`);
  } else if (sink === 'none') {
    // Not a pass and not a failure of the game: the browser renders nothing to a device here, and part C is judged on a context that does render.
    add('context', 'the audio clock runs', null, `behind --mute-audio the context is ${said(tried.device)}: the browser renders no audio to a device here (${CLOCK.least} or more is a clock that goes). Part C runs on the game's own graph in a context with NO SINK (sinkId none): ${said(tried.none)}`);
  } else {
    stalled = `no context: behind --mute-audio the AudioContext is ${said(tried.device)}; with no sink, ${said(tried.none)}. Nothing renders audio in this browser: part C cannot be judged here`;
    add('context', 'the audio clock runs', false, stalled);
  }
}

/** A group of part C on a page of its own; `body` is skipped where no context runs. */
async function sounding(group, params, body, opts = {}) {
  await findSink();
  if (sink === 'stalled') {
    add(group, 'a context runs, the score is up', false, stalled);
    return;
  }
  const { context, page } = await open(params, opts);
  try {
    if (await settle(page, group, true, opts.world ?? 'moon')) await body(page, context);
  } finally {
    await context.close();
  }
}

const run = (page, fn, args, ms, what) => within(page.evaluate(fn, args), ms, what);

try {
  /* ------------------------------------------------------------------- data */
  if (only.includes('data')) {
    console.log('\ndata (check 1)');
    const { context, page } = await open({ debug: '1' }, { mute: true });
    await settle(page, 'data', false);
    const got = await run(page, pageData, undefined, 30000, 'the data');
    record.data = got;
    const said = messages.filter((line) => /score/i.test(line));
    add('data', 'the world-data check is silent', said.length === 0 && !got.failures.some((line) => /score/i.test(line)), said.length ? said.slice(0, 3).join(' | ') : 'nothing about a score in the console or in `failures`');
    const broken = Object.entries(got.worlds).filter(([, world]) => world.error);
    add('data', 'every score resolves', broken.length === 0, broken.length ? broken.map(([id, world]) => `${id}: ${world.error}`).join('; ') : `${Object.keys(got.worlds).length} worlds`);
    const odd = Object.entries(got.worlds).filter(([, world]) => !world.error && !(world.full > 0 && world.full <= 0.2 && world.rest > 0 && (world.stops || world.full >= world.rest * 0.5)));
    add('data', 'the reckoned gains are sane', odd.length === 0, odd.length ? odd.map(([id, world]) => `${id}: rest ${num(world.rest, 4)}, full ${num(world.full, 4)}`).join('; ') : 'every hold has a gain between nothing and 0.2');
    for (const [id, world] of Object.entries(got.worlds)) {
      if (!world.error) console.log(`  --    ${id.padEnd(38)}${world.bpm} bpm, ${world.kind} ${world.pipes.join(' ')}, gain ${num(world.rest, 4)} to ${num(world.full, 4)}${world.pulse ? ', pulse' : ''}${world.arp ? ', figure' : ''}${world.lead ? ', melody' : ''}`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- plan */
  if (only.includes('plan')) {
    console.log('\nplan (checks 2 and 3)');
    const { context, page } = await open({}, { mute: true });
    await settle(page, 'plan', false);
    const got = await run(page, pagePlan, PLAN, 300000, 'the plans');
    record.plan = got;
    add('plan', 'every bar is inside the rules', got.bad.length === 0, got.bad.length ? got.bad.slice(0, 6).join(' | ') + (got.bad.length > 6 ? ` … (${got.bad.length})` : '') : `${Object.values(got.report).reduce((sum, world) => sum + world.bars, 0)} bars of ${Object.keys(got.report).length} worlds`);
    const hole = got.report.blackhole;
    add('plan', 'the black hole plays no note', Boolean(hole) && hole.notes === 0, hole ? `${hole.notes} notes in ${hole.bars} bars` : 'no plan of it');
    let figured = 0;
    let nearest = 0;
    let phrases = 0;
    for (const world of Object.values(got.report)) {
      figured += world.figured;
      nearest += world.nearest;
      phrases += world.phrases;
    }
    add('plan', "the figure starts by the landing's", figured > 0 && nearest / figured > 0.6, `${nearest} of ${figured} bars with a figure start on the tone nearest a note of the landing figure (the rest were moved up a tone: see the header)`);
    add('plan', 'the melody plays', phrases > 0, `${phrases} phrases, every one a walk along its world's landing figure`);
    await context.close();
  }

  /* ----------------------------------------------------------- levels, differ */
  if (only.includes('levels') || only.includes('differ')) {
    const all = only.includes('levels');
    console.log(`\n${all ? 'levels (check 4)' : 'differ (check 5)'}`);
    const { context, page } = await open({}, { mute: true });
    await settle(page, 'levels', false);
    const ids = await page.evaluate(() => window.__music.ids());
    const measured = {};
    for (const id of ids) {
      const got = await run(page, pageLevels, { id, seed: 7, all }, 600000, `rendering ${id}`);
      measured[id] = got;
      if (!all) continue;
      const pad = db(got.pad.rms);
      // The relation the resolver holds is the hold's to its pad: the world's own level and the mix's trim on the whole score are taken out.
      const rest = db(got.rest.rms / got.level / got.trim) - pad;
      const full = db(got.full.rms / got.level / got.trim) - pad;
      const finite = [got.rest, got.full, got.quiet, got.loud].every((one) => Number.isFinite(one.rms) && Number.isFinite(one.peak));
      if (got.stops) {
        add('levels', `${id}: the pedal at rest`, rest <= HOLD.stopsRest, `${num(rest, 1)} dB against its pad (${HOLD.stopsRest} or under: next to nothing, by design)`);
        add('levels', `${id}: every stop open`, inside(full, HOLD.stopsFull), `${num(full, 1)} dB over its pad (${HOLD.stopsFull.join(' to ')}; reckoned 8)`);
      } else {
        add('levels', `${id}: the hold parked`, inside(rest, HOLD.rest), `${num(rest, 1)} dB against its pad at ${num(pad, 1)} (${HOLD.rest.join(' to ')}; reckoned -2)`);
        add('levels', `${id}: the hold at full`, inside(full, HOLD.full), `${num(full, 1)} dB over its pad (${HOLD.full.join(' to ')}; reckoned 3)`);
      }
      const swell = db(got.loud.rms) - db(got.quiet.rms);
      add('levels', `${id}: the whole score`, finite && got.loud.peak < HOLD.peak && got.quiet.peak < HOLD.peak && swell >= HOLD.swell, `peak ${num(got.loud.peak, 3)} at full, ${num(swell, 1)} dB from rest to full (${HOLD.swell} or more), every sample a number: ${finite}`);
      if (got.pulse) add('levels', `${id}: a small speaker hears the bass`, got.pulse.onsets > 0 && got.pulse.high >= HOLD.small, `${num(got.pulse.onsets, 2)} notes a second, ${num(got.pulse.high, 3)} of its power at 250 Hz and over (${HOLD.small} or more)`);
    }
    record.levels = measured;
    if (only.includes('differ')) {
      if (all) console.log('\ndiffer (check 5)');
      const alike = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const one = measured[ids[i]];
          const two = measured[ids[j]];
          const apart = (x, y, share) => Math.abs(x - y) > share * Math.max(Math.abs(x), Math.abs(y), 1e-9);
          const differs = Math.abs(one.bpm - two.bpm) >= 8 || apart(one.loud.onsets, two.loud.onsets, 0.3) || apart(one.loud.centroid, two.loud.centroid, 0.2) || Math.abs(one.loud.low - two.loud.low) >= 0.15;
          if (!differs) alike.push(`${ids[i]} and ${ids[j]}`);
        }
      }
      add('differ', 'every pair measures differently', alike.length === 0, alike.length ? `cannot be told apart by tempo, notes a second, centre or low share: ${alike.join('; ')}` : `${(ids.length * (ids.length - 1)) / 2} pairs`);
      const byOnsets = [...ids].sort((x, y) => measured[y].loud.onsets - measured[x].loud.onsets);
      add('differ', 'the busiest and the sparest', byOnsets.slice(0, 2).includes('earth') && measured.blackhole.loud.onsets === 0 && byOnsets.slice(-2).includes('pluto'), `most notes a second: ${byOnsets.slice(0, 3).join(', ')}; fewest: ${byOnsets.slice(-3).join(', ')} (Earth's the most but Neptune's, Pluto's the fewest but the black hole's none)`);
    }
    await context.close();
  }

  /* --------------------------------------------- part C: what renders its contexts */
  if (only.some((name) => GROUPS.indexOf(name) >= GROUPS.indexOf('start'))) await findSink();

  /* ------------------------------------------------------------------ start */
  if (only.includes('start')) {
    console.log('\nstart (check 6)');
    await sounding('start', {}, async (page) => {
      const got = await run(page, pageStart, undefined, 60000, 'the start');
      record.start = got;
      add('start', 'the pipes come up', got.built, `built and sounding within 15 s: ${got.built} (world ${got.world}, Music ${got.level})`);
      add('start', 'nothing else at rest', got.voices.pulse === 0 && got.sources === got.sum && got.room.pad === 1 && got.room.engine === 1, `${got.sources} oscillators (hold ${got.voices.hold}, pulse ${got.voices.pulse}, figure ${got.voices.arp}, melody ${got.voices.lead}); the pad keeps ${got.room.pad}, the motor ${got.room.engine}`);
      add('start', 'the level against the bed', Math.abs(got.mean.score - got.mean.ambience) <= 6, `the score at ${num(got.mean.score, 1)} dB, the bed's bus at ${num(got.mean.ambience, 1)} (within 6; reckoned 2 under)`);
    });
  }

  /* ------------------------------------------------------------------ swell */
  if (only.includes('swell')) {
    console.log('\nswell (check 7)');
    await sounding('swell', {}, async (page) => {
      const got = await run(page, pageSwell, undefined, 120000, 'the swell');
      record.swell = got;
      if (got.error) add('swell', 'a drive', false, got.error);
      else {
        add('swell', 'a steady drive brings the bass', got.fast && got.pulse > 0.5 && got.grew > 0, `energy ${num(got.energy)} within 6 s: ${got.fast}; the pulse's stem ${num(got.pulse)}, ${got.grew} notes (road "${got.road.road}", ${num(got.road.length, 0)} m)`);
        add('swell', 'the score is louder for it', got.driving.score - got.rest.score >= 4, `${num(got.driving.score - got.rest.score, 1)} dB over rest (4 or more; reckoned 6)`);
        add('swell', 'a boost opens the figure', got.top > 0.85 && got.arp > 0.8, `energy ${num(got.top)}, the figure's stem ${num(got.arp)}`);
        // The pad's room to within the hundredth the audio sends by: the energy is still 0.004 to 0.008 when the bass is released, and is set to 0 only some 45 s after the stop.
        add('swell', 'stopping lets it go', got.fallen && got.released && got.room.pad > 0.99 && got.room.engine === 1, `energy under 0.15 within 12 s: ${got.fallen}; pulse and figure released within 40 s: ${got.released}; the pad keeps ${num(got.room.pad, 4)} (over 0.99: a hundredth is the step the audio sends by, and the energy is not yet 0), the motor ${got.room.engine}`);
      }
    });
  }

  /* ----------------------------------------------------------------- timing */
  if (only.includes('timing')) {
    console.log('\ntiming (check 8)');
    await sounding('timing', {}, async (page) => {
      const got = await run(page, pageTiming, { seconds: 60 }, 120000, 'the timing');
      record.timing = got;
      if (got.error) add('timing', 'a drive', false, got.error);
      else {
        add('timing', 'nothing late', got.late <= 2, `${got.late} steps passed over in 60 s (2 at the most); ${got.restarts} restarts of the grid; the rover at ${num(got.speed, 1)} m/s in the mean`);
        add('timing', 'every note on the grid', got.notes > 10 && got.off <= got.restarts, `${got.notes} notes; ${got.off} gaps off a whole number of steps of ${num(got.step * 1000, 0)} ms (the worst by ${num(got.worst * 1000, 1)} ms; one may be off for each restart)`);
        add('timing', 'no bar had to repeat', got.repeats === 0, `${got.repeats} bars stood although they repeat`);
      }
    });
  }

  /* ------------------------------------------------------------------- card */
  if (only.includes('card')) {
    console.log('\ncard (check 9)');
    await sounding('card', {}, async (page) => {
      const got = await run(page, pageCard, undefined, 60000, 'the card');
      record.card = got;
      if (got.error) add('card', 'a board', false, got.error);
      else {
        const ratio = got.before.gain > 0 ? got.during.gain / got.before.gain : 0;
        add('card', 'reading closes the rhythm', got.focused && got.shut && got.during.pulse < 0.05, `"${got.board}" in focus: ${got.focused}; the gate ${num(got.during.reading)} within 2.5 s; the pulse's stem ${num(got.before.pulse)} to ${num(got.during.pulse)}`);
        add('card', 'the hold drops to six tenths', inside(ratio, [0.55, 0.65]), `${num(ratio)} of what it was (0.55 to 0.65)`);
        add('card', 'driven past, it stays open', got.past.seen > 0 && got.past.fastest >= 4 ? got.past.low >= 0.99 : null, got.past.seen > 0 ? `in focus for ${got.past.seen} frames at up to ${num(got.past.fastest, 1)} m/s: the gate never under ${num(got.past.low)}` : 'the board never came into focus on the pass: not judged');
      }
    });
  }

  /* -------------------------------------------------------------------- run */
  if (only.includes('run')) {
    console.log('\nrun (check 10)');
    await sounding('run', {}, async (page) => {
      const got = await run(page, pageRun, { id: 'lake.sprint', zone: 'lake' }, 60000, 'the run');
      record.run = got;
      if (got.error) add('run', 'a run', false, got.error);
      else {
        const others = got.pipes.slice(1);
        add('run', 'the countdown holds its breath', got.held && got.pipes[0] >= 0.9 && others.every((level) => level < 0.1), `the gate shut: ${got.held}; pipes ${got.pipes.map((level) => num(level, 2)).join(' ')} (the pedal alone)`);
        add('run', 'GO', got.go && got.placed && got.delay <= 0.15 && got.energy >= 0.75, `a pulse note ${num(got.delay, 3)} s after GO (0.15 at the most), energy ${num(got.energy)} (0.75 or more)`);
        add('run', 'the fanfare stands alone', got.rested && !got.early && got.open, `the rest shut within 0.4 s: ${got.rested}; open again before 2.3 s: ${got.early}; open ${num(got.seconds, 1)} s after the finish`);
      }
    });
  }

  /* ------------------------------------------------------------------ yield */
  if (only.includes('yield')) {
    console.log('\nyield (check 11)');
    await sounding('yield', {}, async (page) => {
      const garden = await run(page, pageYield, { part: 'garden' }, 60000, 'the garden');
      record.garden = garden;
      add('yield', 'the garden is the instrument', !garden.error && garden.shut && garden.grew === 0, garden.error ?? `the gate shut: ${garden.shut}; ${garden.grew} pulse or figure notes in 5 s at an energy of 0.9 (zone ${garden.zone})`);
      const flurry = await run(page, pageYield, { part: 'flurry' }, timeout + 90000, 'the flurry');
      record.flurry = flurry;
      add('yield', "the visitor's notes", !flurry.error && flurry.playing && flurry.shut && flurry.grew === 0, flurry.error ?? `the melody was playing: ${flurry.playing}; five notes in a second shut the rhythm: ${flurry.shut}; ${flurry.grew} melody notes in the 5 s after`);
      const radio = await run(page, pageYield, { part: 'radio' }, timeout + 90000, 'the radio');
      record.radio = radio;
      const upper = radio.error ? [] : radio.pipes.filter((pipe) => pipe.degree >= 9);
      add('yield', "Jupiter's radio", !radio.error && radio.shut && upper.length > 0 && upper.every((pipe) => pipe.level === 0), radio.error ?? `the tuner's gate shut: ${radio.shut} (the radio is in "${radio.mode}"); pipes ${radio.pipes.map((pipe) => `${pipe.degree}:${num(pipe.level, 2)}`).join(' ')} (every one from degree 9 up at nothing)`);
    });
  }

  /* ------------------------------------------------------------------ pause */
  if (only.includes('pause')) {
    console.log('\npause (check 12)');
    await sounding('pause', {}, async (page) => {
      for (const seconds of [2, longPause]) {
        const got = await run(page, pagePause, { seconds }, (seconds + 60) * 1000, `a pause of ${seconds} s`);
        record[`pause${seconds}`] = got;
        const label = `${seconds} s`;
        if (got.error) {
          add('pause', `${label}: a drive`, false, got.error);
          break;
        }
        add('pause', `${label}: silent, and standing still`, got.silent && got.still, `the output under 1e-4 within 0.5 s: ${got.silent}; notes and the next step stood still: ${got.still}`);
        add('pause', `${label}: back on a fresh bar`, got.any && got.pulseSoon <= 1 && got.first <= 3 && got.restarts === 1 && got.late === 0, `a note ${num(got.pulseSoon, 2)} s after the resume, ${got.first} placed in the first tick (3 at the most), ${got.restarts} restart, ${got.late} late`);
      }
      await page.evaluate(() => window.__music.halt());
    });
  }

  /* ---------------------------------------------------------------- deadman */
  if (only.includes('deadman')) {
    console.log('\ndeadman (check 13)');
    await sounding('deadman', {}, async (page) => {
      const got = await run(page, pageDeadman, undefined, 60000, 'the dead-man');
      record.deadman = got;
      add('deadman', 'unfed, the bus fades by itself', got.faded && got.back > got.before - 3, `under 1e-4 within 4 s of being stalled: ${got.faded}; fed again: ${num(got.back, 1)} dB (it was ${num(got.before, 1)})`);
      add('deadman', 'parked, next to nothing is sent', got.sent <= 160, `${got.sent} calls to AudioParams in 10 s (160 at the most: the dead-man's three, four times a second, and a pipe's step)`);
    });
  }

  /* -------------------------------------------------------------------- off */
  if (only.includes('off')) {
    console.log('\noff (check 14)');
    await sounding('off', {}, async (page, context) => {
      const got = await run(page, pageOff, { key: MUSIC_KEY }, 30000, 'Off');
      record.off = got;
      add('off', 'Off', got.heard && got.silent && got.released && got.room.pad === 1 && got.room.engine === 1, `'music:change' heard: ${got.heard}; the bus silent within 1 s: ${got.silent}; no oscillator within 4 s: ${got.released}; rooms ${got.room.pad} and ${got.room.engine}`);
      add('off', 'kept', got.stored === '{"level":0}', `${MUSIC_KEY} holds ${got.stored}`);
      add('off', 'the menu shows it', got.shown === undefined ? null : got.shown === '0', got.shown === undefined ? 'the page has no Music control yet (the wiring): not judged here, see `setting`' : `with the pause menu open, the checked segment is ${got.shown} (0: Off)`);
      // Another page of the same visitor: still Off; and `?music=3` for one visit.
      const again = await open({ music: null }, { context });
      const kept = await again.page.evaluate(() => window.__music.s().level);
      add('off', 'after a reload', kept === 0, `Music ${kept}`);
      await again.page.close();
      const forced = await open({ music: '3' }, { context });
      await settle(forced.page, 'off');
      const visit = await forced.page.evaluate(async (key) => {
        const kit = window.__music;
        const s = kit.s();
        const first = { level: s.level, stored: localStorage.getItem(key) };
        // On again is only proved from Off: this page's score is running, so it is switched off and seen to go first.
        s.set(0);
        const gone = await kit.until(() => s.sources === 0, 5000);
        s.set(2);
        const built = await kit.until(() => s.built, 2000);
        return { ...first, gone, built, after: localStorage.getItem(key) };
      }, MUSIC_KEY);
      add('off', '`?music=3` for one visit', visit.level === 3 && visit.stored === '{"level":0}', `Music ${visit.level}; ${MUSIC_KEY} still ${visit.stored}`);
      add('off', 'on again', visit.gone && visit.built, `released within 5 s of Off: ${visit.gone}; built within 2 s of Mid: ${visit.built} (and kept: ${visit.after})`);
      await forced.page.close();
    });
  }

  /* ------------------------------------------------------------------- mute */
  if (only.includes('mute')) {
    console.log('\nmute (check 15)');
    await sounding('mute', {}, async (page) => {
      for (const how of ['mute', 'hidden']) {
        const got = await run(page, pageMute, { how }, 30000, how);
        record[how] = got;
        add('mute', `${how}: suspended, then a fresh bar`, got.suspended && got.running && got.started && got.within <= 0.2 && got.late === 0 && got.restarts >= 1, `suspended within 1.5 s: ${got.suspended}; running again: ${got.running}; a bar ${num(got.within, 2)} s later (0.2 at the most); ${got.restarts} restart(s), ${got.late} late`);
      }
    });
  }

  /* ----------------------------------------------------------------- worlds */
  if (only.includes('worlds')) {
    console.log('\nworlds (check 16)');
    await sounding('worlds', {}, async (page) => {
      // Mars must be on the map before the interface takes a quick trip there.
      await page.evaluate(async () => {
        await window.__music.to('base');
        await window.__music.to('landing');
      });
      const trip = await run(page, pageTrip, { zone: 'base' }, timeout + 120000, 'the quick trip');
      record.quick = trip;
      if (trip.error) add('worlds', 'a quick trip to Mars', false, trip.error);
      else {
        add('worlds', 'silent behind the curtain', trip.seen.figure && trip.seen.loud === 0 && trip.seen.open === 0, `${trip.seen.loud} frames with the bus at 1e-4 or more between the curtain's fall and 3.2 s after the landing figure; ${trip.seen.open} frames with the gate open in transit (${trip.seen.frames} frames; the figure played: ${trip.seen.figure})`);
        const stands = trip.at.pipes.length === 0 || trip.at.pipes.every((degree, i) => degree === trip.at.stack[i]);
        add('worlds', "the new world's score at once", trip.at.world === 'mars' && trip.at.bpm === 76 && stands, `as the curtain lifted: ${trip.at.world} at ${trip.at.bpm} bpm, pipes ${trip.at.pipes.join(' ') || 'not built yet'} (Mars's stack: ${trip.at.stack.join(' ')})`);
        add('worlds', 'then the hold rises', trip.open, `open again ${num(trip.rose, 1)} s after the curtain lifted`);
      }
      const near = await run(page, pageTrip, { zone: 'canyon', within: true }, timeout + 120000, 'the quick trip within a world');
      record.near = near;
      if (near.error) add('worlds', 'a quick trip within a world', false, near.error);
      else if (near.immediate) {
        // To a place that stands built the interface moves the rover at once and draws no curtain (src/ui/index.ts `travel`): the score plays on.
        add('worlds', 'a quick trip within a world', near.shut === 0 && near.transits === 0 && near.world === near.here, `to "${near.zone}", which stood built: moved at once, no curtain drawn (${near.transits} 'ui:transit'); ${near.shut} of ${near.frames} frames in the 3 s after with the curtain's or the rest's gate shut (none: nothing is hidden and nothing arrived); the score plays ${near.world}`);
      } else add('worlds', 'a quick trip within a world', near.seen.open === 0 && near.open && near.rose <= 2.5, `to "${near.zone}", behind its curtain (the place was still to be built): ${near.seen.open} frames open in transit; open again ${num(near.rose, 1)} s after its end (2.5 at the most)`);
      console.log('  the tour: every world at full and at rest');
      for (const [id, port] of Object.entries(PORTS)) {
        const got = await run(page, pageWorld, { id, port }, timeout + 120000, `the tour: ${id}`);
        record[`tour:${id}`] = got;
        if (got.error) {
          add('worlds', `${id}`, false, got.error);
          continue;
        }
        const rest = id === 'blackhole' ? BUS.holeRest : BUS.rest;
        add(
          'worlds',
          `${id}`,
          got.full.peak < BUS.peak && got.full.reduction > BUS.reduction && inside(got.full.score, BUS.full) && inside(got.rest.score, rest),
          `at full ${num(got.full.score, 1)} dB (${BUS.full.join(' to ')}), peak ${num(got.full.peak, 2)}, the limiter ${num(got.full.reduction, 1)} dB; at rest ${num(got.rest.score, 1)} dB (${rest.join(' to ')}); ${got.sources} oscillators`,
        );
      }
    });
  }

  /* ------------------------------------------------------------------- hole */
  if (only.includes('hole')) {
    console.log('\nhole (check 17)');
    await sounding('hole', {}, async (page) => {
      const reached = await page.evaluate(async () => (await window.__music.to('horizon')) && (await window.__music.until(() => window.__music.s().world === 'blackhole' && window.__music.s().built, 30000)));
      if (!reached) {
        add('hole', 'the black hole', false, 'the rover could not be put there, or its score never came up');
        return;
      }
      const feed = await run(page, pageHole, { part: 'feed', radii: HOLE.radii }, 60000, 'the feed');
      record.feed = feed;
      const offFeed = feed.out.filter((at, i) => Math.abs(at.weather - HOLE.feed[i]) > 0.03);
      const offPull = feed.out.filter((at, i) => Math.abs(at.push - HOLE.pull[i]) > 0.04);
      add('hole', '(a) what the pack feeds', offFeed.length === 0, feed.out.map((at, i) => `${at.radius} m: ${num(at.weather)} (${HOLE.feed[i]})`).join(', '));
      add('hole', '(a) what the pull reads as', offPull.length === 0, feed.out.map((at, i) => `${at.radius} m: ${num(at.push)} (${HOLE.pull[i]})`).join(', '));
      const stops = await run(page, pageHole, { part: 'stops', pins: HOLE.pins }, 60000, 'the stops');
      record.stops = stops;
      const pipes = stops.out[0].levels.length;
      const want = HOLE.whole[pipes] ?? HOLE.whole[6];
      const counts = stops.out.map((at) => at.levels.filter((level) => level >= 0.9).length);
      const ordered = stops.out.every((at) => at.levels.every((level, i) => i === 0 || level <= at.levels[i - 1] + 1e-6));
      add('hole', '(b) the stops', counts.join() === want.join() && inside(stops.out[0].levels[0], [0.3, 0.35]) && ordered, `${pipes} pipes; whole at an energy of ${HOLE.pins.join(', ')}: ${counts.join(', ')} (${want.join(', ')}); the pedal at rest ${num(stops.out[0].levels[0])} (0.30 to 0.35); never a pipe above the one under it: ${ordered}`);
      const line = await run(page, pageHole, { part: 'line' }, 60000, 'the Safe Line');
      record.line = line;
      add('hole', '(f) parked on the Safe Line', Math.abs(line.mean.score - line.mean.ambience) <= 7, `the organ at ${num(line.mean.score, 1)} dB, the bed's bus at ${num(line.mean.ambience, 1)} (within 7; reckoned 4 under); ${line.whole} pipes whole at an energy of ${num(line.energy)}; the rover ${num(line.moved, 1)} m out`);
      const drive = await run(page, pageHole, { part: 'drive' }, 90000, 'the drive in');
      record.driveIn = drive;
      add('hole', '(c) driven in', drive.crossed && drive.fell === 0 && !drive.short, `the count of whole pipes fell ${drive.fell} times on the way in; under four from 2 s after the Safe Line: ${drive.short}; over the edge: ${drive.falling}`);
      const fall = await run(page, pageHole, { part: 'fall' }, 120000, 'the fall');
      record.fall = fall;
      if (fall.error) add('hole', '(d) the fall', false, fall.error);
      else {
        add('hole', '(d) full by the plunge', fall.seen.energyAtPlunge > 0.85 && fall.seen.wholeAtPlunge === pipes, `energy ${num(fall.seen.energyAtPlunge)} and ${fall.seen.wholeAtPlunge} of ${pipes} pipes whole as the plunge began`);
        add('hole', '(d) afloat in the well', fall.seen.hung > 0 && fall.seen.floatOpen === 0 && fall.seen.pushed === 0, `${fall.seen.hung} frames in the well: the float gate open in ${fall.seen.floatOpen}, a push counted in ${fall.seen.pushed}`);
        add('hole', '(d) it lets go with the drone', fall.seen.atLattice !== null && fall.seen.atLattice < 0.05, `energy ${num(fall.seen.atLattice, 3)} at the lattice (under 0.05; reckoned 0.011)`);
        add('hole', '(f) over the plunge', fall.seen.plunge.frames > 0 && Math.abs(fall.seen.plunge.score - fall.seen.plunge.ambience) <= 9, `the organ at ${num(fall.seen.plunge.score, 1)} dB, the bed's bus at ${num(fall.seen.plunge.ambience, 1)} (within 9)`);
        const whole = fall.pipes.filter((pipe) => pipe.level >= 0.9);
        add('hole', '(e) in the tesseract', fall.inside && whole.length === Math.min(4, pipes - (pipes === 4 ? 1 : 0)) && whole.every((pipe) => pipe.degree < 13), `inside: ${fall.inside}; whole: ${whole.map((pipe) => pipe.degree).join(' ')} at an energy of ${num(fall.energy)} (four on high, none at or above A4)`);
        add('hole', 'no rhythm, ever', feed.rhythm + stops.rhythm + drive.rhythm + fall.seen.rhythm === 0, 'no oscillator of a pulse, a figure or a melody at any time');
      }
      await page.evaluate(async () => window.__music.to('horizon'));
      const dive = await run(page, pageHole, { part: 'dive' }, 120000, 'the dive');
      record.dive = dive;
      if (dive.error) add('hole', '(d) a full dive', false, dive.error);
      else add('hole', '(d) a full dive', dive.seen.atLattice !== null && dive.seen.atLattice < 0.2, `energy ${num(dive.seen.atLattice, 3)} at the lattice with thrust held (under 0.2; reckoned 0.13)`);
    });
  }

  /* ------------------------------------------------------------------- trip */
  if (only.includes('trip')) {
    console.log('\ntrip (check 18)');
    await sounding('trip', {}, async (page) => {
      const off = await run(page, pageCalledOff, undefined, 60000, 'a flight called off');
      record.calledOff = off;
      // (A flight that was never called off made no such moment: not judged, and said.)
      const calledOff = !off.error && off.began && !off.active;
      add(
        'trip',
        'called off on the plate',
        off.error ? false : calledOff ? off.world === off.from && off.restShut === 0 : null,
        off.error ??
          (calledOff
            ? `called off ${num(off.seconds, 1)} s after Rise was let go; the score plays ${off.world} (it left ${off.from}); the rest gate shut in ${off.restShut} frames (none: no arrival)`
            : `the flight ${off.began ? 'was still on twelve seconds after Rise was let go' : 'did not begin on the plate'}: the harness did not call one off, not judged (the score plays ${off.world}; the rest gate shut in ${off.restShut} frames)`),
      );
      const ship = await run(page, pageFly, { to: 'mars', way: 'ship', ms: 420000 }, 600000, 'the trip by ship');
      record.ship = ship;
      if (ship.error) add('trip', 'by ship', false, ship.error);
      else {
        add('trip', 'by ship: the count holds its breath', ship.seen.breath < 0.1, `the breath gate ${num(ship.seen.breath)} in the countdown (${ship.seen.legs.join(' > ')})`);
        add('trip', 'by ship: the climb', ship.seen.climb.frames > 0 && ship.seen.climb.low >= 0.55, `energy never under ${num(ship.seen.climb.low)} (0.55), up to ${num(ship.seen.climb.energy)}`);
        add('trip', 'by ship: a burn held is heard', ship.seen.climb.thrust > 0.5 ? ship.seen.climb.energy > 0.78 : null, ship.seen.climb.thrust > 0.5 ? `thrust ${num(ship.seen.climb.thrust)}: energy ${num(ship.seen.climb.energy)}` : `the 'thrust' loop was fed ${num(ship.seen.climb.thrust)} at the most: the harness did not hold a burn, not judged`);
        add(
          'trip',
          'by ship: open space',
          ship.seen.space.frames > 0 && ship.seen.space.notes === 0 && ship.seen.space.afloat > 0 && ship.seen.space.floatOpen === 0 && ship.worldInSpace === 'mars',
          `${ship.seen.space.frames} frames of it (${ship.seen.legs.join(' > ')}): ${ship.seen.space.notes} pulse notes from 3 s in; afloat in ${ship.seen.space.afloat} frames, the float gate still open 1.5 s and more into a float in ${ship.seen.space.floatOpen} of them (none: it takes a second to shut); the score's world as open space ended: ${ship.worldInSpace}`,
        );
        add('trip', 'by ship: the low pipes wait for the bed', ship.seen.lowMoved === 0, `${ship.seen.lowMoved} frames in which a pipe under degree 10 moved before the carried change of world`);
        add('trip', 'by ship: the arrival', ship.landed && ship.rested && ship.world === 'mars' && ship.bpm === 76, `landed: ${ship.landed}; the rest after touchdown: ${ship.rested}; then ${ship.world} at ${ship.bpm} bpm`);
      }
      await page.evaluate(async () => window.__music.to('landing'));
      const own = await run(page, pageFly, { to: 'mars', way: 'rover', ms: 420000 }, 600000, "the rover's own flight");
      record.own = own;
      if (own.error) add('trip', "the rover's own flight", false, own.error);
      else {
        const energies = own.seen.space.energyAt;
        const speeds = own.seen.space.speedAt;
        // (The rover slows again as it comes over its destination: the highest it came to is what is judged.)
        const rises = energies.length > 2 && Math.max(...energies) > energies[0] + 0.2 && Math.max(...speeds) > speeds[0] + 20;
        add('trip', 'own flight: no breath, a pulse in the climb', own.seen.breath === 1 && own.seen.climb.notes > 0, `the breath gate never under ${num(own.seen.breath)}; ${own.seen.climb.notes} pulse notes in the climb (${own.seen.legs.join(' > ')})`);
        add('trip', 'own flight: open space is heard by its speed', own.seen.space.frames > 0 && own.seen.space.notes === 0 && rises && own.worldInSpace === 'mars', `${own.seen.space.notes} pulse notes; energy ${energies.slice(0, 6).map((e) => num(e)).join(' ')} … at ${speeds.slice(0, 6).map((v) => num(v, 0)).join(' ')} … m/s; the score's world there: ${own.worldInSpace}`);
        add('trip', 'own flight: the low pipes wait for the bed', own.seen.lowMoved === 0, `${own.seen.lowMoved} frames in which a pipe under degree 10 moved before the carried change of world`);
        add('trip', 'own flight: the arrival', own.landed && own.rested && own.world === 'mars', `landed: ${own.landed}; the rest after wheels down: ${own.rested}; then ${own.world}`);
      }
    });
    // A graph first built in a ship's open space: muted until then.
    await findSink();
    if (sink === 'stalled') {
      add('trip', 'unmuted in open space', false, stalled);
    } else {
      const { context, page } = await open({ mute: '1' }, {});
      try {
        await settle(page, 'trip', false);
        const got = await within(
          page.evaluate(
            async ({ ms, least, seconds }) => {
              const kit = window.__music;
              const Z = window.__zemanister;
              Z.systems.flight.debug.fly('mars');
              const there = await kit.until(() => Z.ctx.flight.phase === 'space', ms);
              if (!there) return { error: `the trip never reached open space (phase ${Z.ctx.flight.phase})` };
              Z.ctx.audio.unlock();
              Z.ctx.audio.setMuted(false);
              const running = await kit.until(() => kit.a().info().state === 'running' && kit.s().world !== 'none', 10000);
              if (!running) return { error: `no context after the unmute (${kit.a().info().state})` };
              const notes = kit.s().notes.pulse;
              // No note is no finding on a clock that stands still: the grid is the audio clock's.
              const pace = await kit.pace(seconds);
              if (!(pace >= least)) return { error: `no context after the unmute: its clock goes at ${pace.toFixed(2)} of real time (${least} or more)` };
              const leg = Z.ctx.flight.phase;
              await kit.until(() => Z.ctx.flight.phase !== 'space', 20000);
              const out = { placed: kit.s().notes.pulse - notes, world: kit.s().world, space: kit.s().gates.space, built: kit.s().built, hold: kit.s().voices.hold, leg, pace };
              if (typeof Z.systems.flight.debug.end === 'function') Z.systems.flight.debug.end();
              return out;
            },
            { ms: 240000, least: CLOCK.least, seconds: CLOCK.page },
          ),
          400000,
          'the unmute in open space',
        );
        record.unmuted = got;
        // (Open space that ended while the clock was being timed leaves nothing to count notes in: not judged.)
        add(
          'trip',
          'unmuted in open space',
          got.error ? false : got.leg !== 'space' ? null : got.placed === 0 && got.built,
          got.error ?? `${got.placed} pulse notes placed from the unmute to the end of open space, the clock at ${num(got.pace)} of real time (the leg after it was timed: "${got.leg}"); the score plays ${got.world}, its held notes built: ${got.built} (${got.hold} oscillators)`,
        );
      } finally {
        await context.close();
      }
    }
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 19)');
    await sounding('calm', { motion: 'reduced' }, async (page) => {
      const got = await run(page, pageCalm, undefined, timeout + 120000, 'reduced motion');
      record.calm = got;
      if (got.error) add('calm', 'Earth', false, got.error);
      else {
        add('calm', 'the stereo is narrower', got.reduced && Math.abs(got.pans.hold - 0.12) < 0.001 && Math.abs(got.pans.swing - got.swing * (0.15 / 0.55)) < 0.002, `the pipes at ${num(got.pans.hold, 3)} (0.120), a figure's step ${num(got.pans.swing, 3)} (${num(got.swing * (0.15 / 0.55), 3)}: Earth's ${got.swing} by 0.27)`);
        // On Earth's 95 m road the boost is asked for as soon as the rover is back at a cruise, before the energy has
        // settled: the same drive with ordinary motion reads 0.81 within 3 s (measured), and with reduced motion 0.79 to 0.80.
        add('calm', 'and nothing else differs', got.top > 0.75 && got.stem > 0.5 && got.grew && got.go && got.energy >= 0.75, `${got.driven ? `a boost from a cruise of ${num(got.cruising, 1)} m/s, with the road ahead: within 3 s` : 'the energy held at 1:'} energy ${num(got.top)} (over 0.75; 0.81 with ordinary motion), the melody's stem ${num(got.stem)} (over 0.5), it played within 12 s: ${got.grew}; on GO energy ${num(got.energy)} (0.75 or more)`);
      }
    });
  }

  /* ------------------------------------------------------------------ tiers */
  if (only.includes('tiers')) {
    console.log('\ntiers (check 20)');
    for (const quality of ['low', 'medium', 'high']) {
      await sounding(
        'tiers',
        {},
        async (page) => {
          for (const [id, port] of [['earth', 'shore'], ['blackhole', 'horizon']]) {
            const got = await run(page, pageSources, { id, port }, timeout + 120000, `the sources on ${id}`);
            record[`sources:${quality}:${id}`] = got;
            const want = SOURCES[id][quality];
            add('tiers', `${quality}: ${id}`, !got.error && got.most === want, got.error ?? `${got.most} oscillators at full (${want}); pipes ${got.pipes.join(' ')}`);
            if (id === 'blackhole' && quality === 'medium' && !got.error) add('tiers', 'medium: the organ keeps its ends', got.pipes.join() === '0,5,11,15', `pipes ${got.pipes.join(' ')} (D2, D3, E4 and D5: 0 5 11 15)`);
          }
        },
        { tier: quality },
      );
    }
  }

  /* ------------------------------------------------------------------ level */
  if (only.includes('level')) {
    console.log('\nlevel (check 21)');
    await sounding('level', {}, async (page) => {
      const reached = await page.evaluate(async () => (await window.__music.to('shore')) && (await window.__music.until(() => window.__music.s().world === 'earth' && window.__music.s().built, 30000)));
      if (!reached) {
        add('level', 'Earth', false, 'the rover could not be put there');
        return;
      }
      const at = {};
      for (const level of [2, 1, 3]) at[level] = await run(page, pageLevel, { level }, 60000, `Music ${level}`);
      record.level = at;
      add('level', 'Low and High at the bus', inside(at[2].score - at[1].score, [7, 9]) && inside(at[3].score - at[2].score, [3, 5]), `Low ${num(at[2].score - at[1].score, 1)} dB under Mid (8 ± 1), High ${num(at[3].score - at[2].score, 1)} dB over (4 ± 1)`);
      const sends = [1, 2, 3].every((level) => Math.abs(at[level].sends.echo - MUSIC_GAIN[level] * at[level].trim) < 1e-6 && Math.abs(at[level].sends.verb - MUSIC_GAIN[level] * at[level].trim) < 1e-6 && Math.abs(at[level].sends.dry - MUSIC_GAIN[level]) < 1e-6);
      add('level', 'and at the two sends', sends, [1, 2, 3].map((level) => `Music ${level}: dry ${num(at[level].sends.dry)}, echo and reverb ${num(at[level].sends.echo)}`).join('; '));
      add('level', 'the room grows with it', at[1].room.pad > at[2].room.pad && at[3].room.pad < at[2].room.pad, `the pad keeps ${num(at[1].room.pad)} at Low, ${num(at[2].room.pad)} at Mid, ${num(at[3].room.pad)} at High`);
    });
  }

  /* ------------------------------------------------------------------- cost */
  if (only.includes('cost')) {
    console.log('\ncost (check 22)');
    await sounding('cost', {}, async (page) => {
      const one = await run(page, pageCost, { seconds: 60 }, 120000, 'a minute');
      if (one.error) add('cost', 'a drive', false, one.error);
      else {
        const ten = await run(page, pageCost, { seconds: 540 }, 700000, 'ten minutes');
        record.cost = { one, ten };
        add('cost', 'after a minute', one.cost.worst < 0.5 && one.cost.mean < 0.05, `the worst tick ${num(one.cost.worst, 3)} ms (under 0.5), the mean ${num(one.cost.mean, 4)} ms (under 0.05)`);
        add('cost', 'after ten', ten.cost.mean <= Math.max(one.cost.mean * 1.5, one.cost.mean + 0.01), `the mean ${num(ten.cost.mean, 4)} ms (no higher: the dead-man's events are pruned); ${ten.sent} calls sent in all`);
      }
      await page.evaluate(() => window.__music.halt());
    });
  }

  /* ---------------------------------------------------------------- setting */
  if (only.includes('setting')) {
    console.log('\nsetting (check 23)');
    for (const how of ['keyboard', 'nav', 'touch']) {
      await sounding(
        'setting',
        {},
        async (page) => {
          const opened = await run(page, pageSetting, { how, step: 'open' }, 20000, 'the menu');
          if (opened.none) {
            add('setting', `${how}: the Music control`, false, 'the pause menu has no Music control: the wiring (src/ui/pause.ts, src/ui/index.ts) is not in');
            return;
          }
          if (how === 'keyboard') {
            await page.keyboard.press('ArrowLeft');
          } else if (how === 'touch') {
            const low = page.locator('input[name="zemanister-music"][value="1"]').locator('xpath=ancestor::label[1]');
            await low.tap();
          }
          const got = await run(page, pageSetting, { how, step: how === 'nav' ? 'nav' : 'read' }, 20000, 'the setting');
          record[`setting:${how}`] = { opened, got };
          add('setting', `${how}: sets the level`, got.level === 1 && got.checked === '1', `Music ${opened.level} to ${got.level}; the checked segment ${got.checked}`);
          add('setting', `${how}: said`, /Music low/.test(got.live), `the live region: "${got.live.slice(0, 80)}"`);
          if (how === 'touch') {
            const least = Math.min(...opened.segments.map((segment) => segment.height));
            add('setting', 'touch: finger-sized, and it fits', (!opened.other || least >= opened.other.height - 0.5) && Math.max(...opened.segments.map((segment) => segment.right)) <= opened.view, `segments ${num(least, 0)} px high (the other rows' ${opened.other ? num(opened.other.height, 0) : '?'}); the row ends at ${num(Math.max(...opened.segments.map((segment) => segment.right)), 0)} of ${opened.view} px`);
          }
        },
        { mobile: how === 'touch' },
      );
    }
  }

  /* -------------------------------------------------------------------- lab */
  if (only.includes('lab')) {
    console.log('\nlab (check 24)');
    await sounding('lab', {}, async (page) => {
      const got = await run(page, pageLab, { part: 'absent' }, 10000, 'no desk');
      add('lab', 'without the parameter, nothing', !got.system && !got.panel && !got.chunk, `a system: ${got.system}; a panel: ${got.panel}; its chunk asked for: ${got.chunk}`);
    });
    await sounding('lab', { soundlab: '1' }, async (page) => {
      const got = await run(page, pageLab, { part: 'trims' }, 90000, 'the desk');
      record.lab = got;
      if (got.error) {
        add('lab', 'the desk', false, got.error);
        return;
      }
      add('lab', 'the desk shows and its sliders move the mix', got.shown && got.moved && got.trims.score === 0.8 && got.trims.engine === 0.5 && got.trims.reverb === 0.5, `score ${got.trims.score}, engine ${got.trims.engine}, reverb ${got.trims.reverb}`);
      const seat = got.held.seated ? 1.41 : 1;
      add('lab', 'a trim holds under the room', got.held.trim === 0.5 && Math.abs(got.held.gain - 0.5 * got.held.room * seat) <= 0.011, `engine: the trim ${got.held.trim}, the gain sent ${num(got.held.gain, 3)}, 0.5 by the room ${num(got.held.room, 3)}`);
      // A quick trip to Mars and back: the reverb's trim holds through both changes of space.
      const spaces = [];
      for (const zone of ['base', 'landing']) {
        await page.evaluate(async (id) => {
          const kit = window.__music;
          const Z = window.__zemanister;
          await kit.to(id);
          await kit.until(() => !Z.state().transit, 30000);
          await kit.sleep(6000);
        }, zone);
        spaces.push(await run(page, pageLab, { part: 'space' }, 10000, 'the space'));
      }
      add('lab', 'a trim holds through a change of world', spaces.every((at) => at.trim === 0.5 && Math.abs(at.gain - 0.5 * at.space) < 1e-6), spaces.map((at) => `${at.world}: the trim ${at.trim}, the return at ${num(at.gain, 3)} (0.5 by that world's space, ${at.space})`).join('; '));
      const copy = await run(page, pageLab, { part: 'copy' }, 10000, 'Copy numbers');
      add('lab', 'Copy numbers', copy.parses && copy.engine === 0.5 && copy.reverb === 0.5 && copy.level >= 9, `JSON that parses: ${copy.parses}; MIX.engine ${copy.engine}, MIX.reverb ${copy.reverb}; ${copy.level} lines of LEVEL`);
    });
  }

  /* ------------------------------------------------------------------ heard */
  if (only.includes('heard')) {
    console.log('\nheard (check 25)');
    await sounding('heard', {}, async (page) => {
      const parked = await run(page, pageParked, PARKED, 120000, 'parked, Off and Mid by turns');
      const up = parked.mid.master - parked.off.master;
      add(
        'heard',
        '(a) parked: Music is heard',
        up >= 1.5,
        `the output ${num(up, 1)} dB up with Mid (1.5 or more; reckoned 2), Off and Mid by turns of ${PARKED.seconds} s over the same ${PARKED.turns * PARKED.seconds * 2} s of the bed: the bed's bus at ${num(parked.off.ambience, 1)} dB with Off and ${num(parked.mid.ambience, 1)} with Mid, the motor's at ${num(parked.off.engine, 1)} and ${num(parked.mid.engine, 1)}, the score's at ${num(parked.mid.score, 1)}`,
      );
      const cruise = {};
      for (const level of [0, 2, 3]) cruise[level] = await run(page, pageHeard, { level, speed: 12 }, 90000, `a cruise, Music ${level}`);
      const boost = { off: await run(page, pageHeard, { level: 0, speed: 12, boost: true }, 90000, 'a boost, Off'), mid: await run(page, pageHeard, { level: 2, speed: 12, boost: true }, 90000, 'a boost, Mid') };
      await page.evaluate(() => window.__music.halt());
      record.heard = { parked, cruise, boost };
      if (cruise[0].error) {
        add('heard', '(b) a cruise', false, cruise[0].error);
        return;
      }
      const heldSpeed = [0, 2, 3].every((level) => cruise[level].speed >= 9.5);
      const judged = (ok) => (heldSpeed ? ok : null);
      const speeds = `the rover at ${[0, 2, 3].map((level) => num(cruise[level].speed, 1)).join(', ')} m/s in the mean${heldSpeed ? '' : ': the speed was not held, not judged'}`;
      const S = cruise[2].mean.score;
      const E0 = cruise[0].mean.engine;
      const E2 = cruise[2].mean.engine;
      add('heard', '(b) the score against the motor', judged(Math.abs(S - E0) <= 6), `the score ${num(S, 1)} dB, motor and wheels with Music off ${num(E0, 1)} (within 6; reckoned 3 over); ${speeds}`);
      add('heard', '(b) the room made', judged(inside(E0 - E2, [1.5, 4]) && cruise[2].room.engine < 0.8 && cruise[2].room.pad < 0.9), `the engine bus ${num(E0 - E2, 1)} dB down (1.5 to 4); the motor keeps ${num(cruise[2].room.engine)}, the pad ${num(cruise[2].room.pad)}`);
      add('heard', '(b) the room is filled', judged(cruise[2].mean.master >= cruise[0].mean.master - 0.5), `the output ${num(cruise[2].mean.master - cruise[0].mean.master, 1)} dB against Off (not more than 0.5 down)`);
      add('heard', '(c) a boost', judged(boost.mid.mean.score >= boost.off.mean.engine - 6), `the score ${num(boost.mid.mean.score, 1)} dB in the first 3 s, motor and wheels with Off ${num(boost.off.mean.engine, 1)}`);
      add('heard', '(d) High', judged(inside(cruise[3].mean.score - S, [3, 5])), `${num(cruise[3].mean.score - S, 1)} dB over Mid (4 ± 1)`);
    });
  }

  /* ------------------------------------------------------------------- lead */
  if (only.includes('lead')) {
    console.log('\nlead (check 26)');
    await sounding('lead', {}, async (page) => {
      for (const id of LEAD_WORLDS) {
        const got = await run(page, pageLead, { id, port: PORTS[id] }, timeout + 180000, `the melody on ${id}`);
        record[`lead:${id}`] = got;
        if (got.error) {
          add('lead', id, false, got.error);
          continue;
        }
        add('lead', `${id}: it sounds, in the bells' turn`, got.grewAt !== null && got.grewAt <= 12 + (got.driven ? 5 : 0) && got.after.rested > 0 && got.rose === 0, `${got.driven ? 'a boost from a cruise' : 'the energy held at 0.9'}: ${got.after.lead} notes, the first ${num(got.grewAt, 1)} s in; the turn taken ${got.after.rested} time(s); ${got.rose} bells begun meanwhile`);
        add('lead', `${id}: the bells come back`, got.bell, `a bell within ${got.wait} s of stopping: ${got.bell}`);
      }
    });
  }

  /* ------------------------------------------------------------------ worst */
  if (only.includes('worst')) {
    console.log('\nworst (check 27)');
    const moments = [
      { where: 'gale', port: 'gale', world: 'neptune', need: (got) => got.weather > 0.8, what: 'boost down Neptune in the gale' },
      { where: 'storm', port: 'stormwatch', world: 'jupiter', need: (got) => got.weather > 0.5, what: "boost beside Jupiter's storm" },
      { where: 'ascent', port: 'landing', world: 'moon', need: (got) => got.thrust > 0.8, what: "a ship's ascent with the burn held" },
    ];
    for (const moment of moments) {
      await sounding('worst', {}, async (page) => {
        const reached = await page.evaluate(async (port) => window.__music.to(port), moment.port);
        if (!reached) {
          add('worst', moment.what, false, `the rover could not be put on ${moment.world}`);
          return;
        }
        const at = {};
        for (const level of [0, 2, 3]) {
          at[level] = await run(page, pageWorst, { where: moment.where, level }, 240000, `${moment.what}, Music ${level}`);
          if (moment.where === 'ascent') await page.evaluate(async () => window.__music.to('landing'));
        }
        record[`worst:${moment.where}`] = at;
        const staged = moment.need(at[2]);
        const peak = Math.max(at[0].mean.peak, at[2].mean.peak, at[3].mean.peak);
        // A moment that was not made FAILS: the limiter would otherwise pass on a lesser one.
        add('worst', `${moment.what}: staged`, staged, `the weather fed ${num(at[2].weather)}, the thrust ${num(at[2].thrust)}${staged ? '' : ': the moment was not made, and the limiter below was judged on a lesser one'}`);
        add('worst', `${moment.what}: the limiter`, peak < 0.9 && at[2].mean.reduction >= at[0].mean.reduction - 2 && at[3].mean.reduction >= at[0].mean.reduction - 5, `peak ${num(peak, 2)} (under 0.9); the deepest tenth of the reduction: Off ${num(at[0].mean.reduction, 1)} dB, Mid ${num(at[2].mean.reduction, 1)} (2 deeper at the most), High ${num(at[3].mean.reduction, 1)} (5 at the most)`);
      });
    }
  }

  /* ------------------------------------------------------------------- more */
  if (only.includes('more')) {
    console.log("\nmore (the build plan's additions)");
    await sounding('more', {}, async (page) => {
      const offer = await run(page, pageMore, { part: 'offer' }, 30000, 'a riding offer');
      add('more', 'a riding offer is not a card being read', offer.focused ? offer.low >= 0.99 : null, offer.focused ? `in focus for 10 s: the reading gate never under ${num(offer.low)}` : 'the offer never came into focus (something nearer has it): not judged');
      const reached = await page.evaluate(async () => (await window.__music.to('horizon')) && (await window.__music.until(() => window.__music.s().world === 'blackhole' && window.__music.s().built, 30000)));
      if (!reached) {
        add('more', 'the black hole', false, 'the rover could not be put there');
        return;
      }
      const finale = await run(page, pageMore, { part: 'finale' }, 30000, 'the swell');
      record.finale = finale;
      add('more', "a set-piece's swell raises the organ", finale.top >= 0.8 && finale.order, `energy ${num(finale.top)} (0.8 or more) as the swell was fed from 0 to 1 in 3 s; the pipes opened in order: ${finale.order}; ${finale.whole} whole`);
      add('more', 'unfed, it is let go', finale.swell === 0 && finale.after < 0.3, `1.5 s after the last feed: the swell ${finale.swell}, energy ${num(finale.after)}`);
      // The orbit first: the dock's closing cancel leaves the rover afloat on its reel, and the orbit's start refuses a weightless rover.
      for (const part of ['orbit', 'dock']) {
        const got = await run(page, pageMore, { part }, 60000, `the ${part}`);
        record[part] = got;
        const best = got.error ? null : got.best;
        add(
          'more',
          `the ${part}: the organ stays full under the tones`,
          got.error ? null : got.tuner < 0.1 && best !== null && best.free > 0 && best.stood === best.free && best.left === 0,
          got.error
            ? `${got.error}: not judged`
            : best === null
              ? `the tuner's gate never shut (${num(got.tuner)})${got.fed ? ', though the harness fed the tones' : ''}`
              : `with the tones at ${best.tones.map((hz) => num(hz, 1)).join(' and ')} Hz${got.fed ? ' (fed by the harness)' : ''}: of the ${best.given} pipes the energy (${num(got.energy)}) gives, ${best.stood} of the ${best.free} that have no rank within 16 Hz of a tone stand at 0.9 or more of it (all of them), and ${best.left} of the ${best.near} that have one${best.near ? ` (on degree ${best.shut.join(', ')})` : ''} are left open (none)`,
        );
      }
    });
  }
} catch (error) {
  console.log('[music] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[music] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'music.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { plan: PLAN, hold: HOLD, bus: BUS, hole: HOLE, sources: SOURCES, parked: PARKED }, checks, record, messages }));
  console.log(`[music] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[music] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
