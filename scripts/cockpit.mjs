#!/usr/bin/env node
/**
 * The cockpit view: the picture from the rover's own eye, the camera on its mast. The choice
 * and where it is kept, the pose, looking round, the head's place (the neck), the water, the
 * way in and out over the head, every mode that has the camera instead, the ships, the runs
 * that are played at the bumper, reduced motion, the top row with a seventh button, the sound.
 * What is built and why is written down in src/core/camera/seat.ts (the numbers are there and
 * in src/contract/seat.ts), src/core/camera.ts and src/ui/seat.ts. This drives
 * `window.__zemanister.systems.camera.debug.seat` (`d`) and FAILS when an expectation is not
 * met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/cockpit.mjs --url "http://localhost:5191/" --out /abs/cockpit
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, companion, meteors, mark and the parameters a group needs are
 *                       set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       choice, pose, look, head, water, inout, modes, ships, runs, rests,
 *                       calm, row, sound.
 *   --quality <tier>    high | medium | low. Default high. (Nothing here follows the tier.)
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write cockpit.json (every check and what each recorded).
 *                       Default: not written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on pages of its own, with storage of its own unless it says otherwise; the
 * numbers are those of the proposal's checks, cockpit.md 7.2, and of the build plan's
 * additions to them):
 *   choice  1-5    fresh storage; V; what is said, kept and shown; a reload with the choice
 *                  kept (the start pressed, and autostart); ?seat=0; the pause menu's View
 *                  row; a choice the picture cannot follow, and the UI disposed.
 *   pose    6-9    the eye at rest; rigid with the nose; the springs; the steepest ground.
 *   look    10-13  the gaze, nothing of the rover cut over 125 poses at four lenses and once
 *                  across a slope; parked and driven on; the wheel; the look keys, a pad's
 *                  glance, and the keys on the weightless chase view in the tesseract.
 *   head    14-18  a slab over the head, a beam met under way, a ball of rock, a crate
 *                  adrift, a wall met nose-on.
 *   water   19     a lake; the wave on Earth.
 *   inout   20     in over the head and out over it: at rest, under way, from the front, on
 *                  a phone with boost held.
 *   modes   21-25  on its roof; a director's shot; a subject's view (the head is given
 *                  back); photo mode; a teleport; the fall into the black hole; a ceiling.
 *   ships   26     the bridge; the helm's two views; the wheel and the view key there.
 *   runs           two runs that are played at the bumper: the chase view, one notice, and
 *                  the view key that brings the seat back.
 *   rests          where a place hints the view's rest: the lander's cabin, a Mars ship from
 *                  62 m, an orbit run's horizon, the played finale's lights.
 *   calm    29     reduced motion.
 *   row     30     the top row at eight sizes, and the tape among the HUD's boxes.
 *   sound   31     the motor up and the bed down from the seat.
 *   (32: `__zemanister.failures` and the console, judged for every page of every group.)
 * Checks 27 and 28 are other scripts with `?seat=1` in their URL, and are run by hand:
 *   node scripts/seam.mjs --url "<url>?seat=1" --worlds moon,ceres --bearings 0,90,37
 *   node scripts/perf.mjs --url "<url>?seat=1" --worlds moon,wheel,ceres,mars,saturn,blackhole --quality all
 *   (and the same once without ?seat=1 and once with ?seat=1&seatfov=50, beside it)
 *
 * WHAT IS DIFFERENT FROM THE PROPOSAL'S CHECKS.
 *   d    The rig had a debug object before the seat (`view`: what placed the camera last,
 *        which other scripts read), so the seat's is one level down: `debug.seat`.
 *   6    The eye is looked for where the head has it with the gaze at its resting pitch (the
 *        arm it swings on turns with the gaze): the proposal's point is that of a level gaze,
 *        1.9 cm off, which would leave the 2 cm it allows to nothing.
 *   7    `cameraRig.yaw` is the heading of the view AS PLACED. With the picture squatting and
 *        rolling on the springs and the gaze 4 degrees down, that differs from heading plus
 *        gaze by the tilt's cross terms (reckoned under 0.01 rad): judged to 0.02, not 0.002.
 *   10   The 49 degree lens is made with ?seatfov=49 (the same lens, with nothing to keep at
 *        speed). The 67 degree one is a phone with boost held and refilled, circling at full
 *        lock: that circle holds about 5 m/s and the kick is whole from 12, so the lens as
 *        drawn reaches 61. The poses are judged on the rectangle of the widest picture itself,
 *        the resting 60 and the whole kick (`debug.selfInView(lens)`: the pose is the same at
 *        every lens). A pose on which the seat was stood down by what the circle met is
 *        counted and not judged.
 *   11   The lens is zoomed to 1.6 before the gaze is left (the proposal's check never zooms
 *        it): the gaze is judged after the proposal's 5 s, the lens when it is back at 1,
 *        which its own rates make 5.9 s (2.6 s of waiting, then 2 a second), within 7.
 *   11, 13  "Driving on" is throttle held against the handbrake: the gaze's rule goes by the
 *        throttle, and the rover stays on the pad.
 *   12   The wheel is turned 0.7 s after the picture came to the seat: for its first 0.4 s
 *        no zoom-in is taken (the build plan's amendment 4: check 26's "no long lens").
 *   13   The glance IS judged: the page is handed a pad (`kit.pad`: `navigator.getGamepads`
 *        stood in for with one object of the standard layout), its right stick is held, and
 *        the game polls and maps it itself.
 *   14   The slab is conjured through the head. Judged: out in three frames, counted once,
 *        no picture of the seat's from inside it, not back while it stands. The chase view's
 *        lens under it is counted and reported (see below).
 *   15   The 0.25 m from the beam is judged on the frames whose picture is the seat's.
 *   15, 20  V is 'action:view' sent as the key sends it, where the frame after it matters.
 *   16   The rock is stood 3 m clear of the hull and met. With its side against the belt (the
 *        proposal's 2.96 m) a ball of 3 m has the eye 0.7 m inside it before anything moves:
 *        its face at the eye's height is 1.1 m nearer than at the belt's.
 *   19   The wave's marks are [x, z, heading]. The eye's distance from the head's is judged
 *        once the crest of a flight back in is off it (the crest is 0.45 m by itself).
 *        "Awash" is judged if the lifted sea ever stands over the eye: the wall heaves a
 *        rover up with it, and one that rides it is never awash. "And back" counts from the
 *        last frame on which anything held the seat out (the wall may also throw it over).
 *   21   What must not be said is a word of the VIEW. Another line may come up in the same
 *        seconds (one that waited behind the notice on show): it is shown, and is no failure.
 *   22   Beside the director's shot, a subject's view is set and the head is looked at: the
 *        plan's "during the yard's stack view the head's yaw follows the steering", without
 *        a crane. The steer is held with throttle against the handbrake: a rover parked for
 *        2.5 s looks about itself instead, whatever its wheels are turned to.
 *   25   A frame of the fall on which the rover is put away is not the seat's to have.
 *   26   The hand-over's length is read on the frame the subject changes, and all three ways
 *        of standing down are counted.
 *   31   The page is opened with NO `mute` in its address: `?mute=0` is silent too (the game
 *        asks whether the parameter is there), and a silent game builds no graph. Each bus is
 *        judged as a share of its trim, the motor's also of the room it makes for the score.
 *   finale  The ring hangs round the rover: "every light in the frame" is no picture's to
 *        have. Counted: the lights within the picture's width that stand outside its height.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. Whatever needs a hook that is not on the page yet (a
 * pack's debug, the pause menu's row, `state().view`): the line says which, as `--`. The
 * speed a wall was met at. How often the seat stood down in a group. Where the CHASE view's
 * lens goes once the seat has stood down for a slab or a beam (checks 14 and 15): that view
 * comes in through whatever gets between it and the rover, and under a thing 0.34 m over its
 * pivot it stops 1.2 m off, in it (src/core/camera.ts: CLIP_ESCAPE_RATE, MIN_DISTANCE and the
 * note at AFLOAT_HEADROOM), cockpit or no cockpit. The played finale's lights that pass ahead
 * over the picture's top (the remedy is a lift on the finale's own hint: the build plan
 * says "reported"). The wave's awash rule, where the rover rides the wall.
 *
 * WHAT IT CANNOT SEE. The pad is a stand-in: what a thumb does on a real stick is not here.
 * Headless Chrome has no real GPU. Whether the view is comfortable, whether in over
 * the head and down reads as one motion, whether the brim reads as a visor or as a bar, whether
 * the motor 3 dB up is right: a person must drive it, with a mouse, on a phone and with a pad.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `camera.debug.seat`: the package is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['choice', 'pose', 'look', 'head', 'water', 'inout', 'modes', 'ships', 'runs', 'rests', 'calm', 'row', 'sound'];
const DEG = Math.PI / 180;
/** src/ui/seat.ts: SEAT_WORDS, SEAT_WAITS. src/core/camera/seat.ts: RUN_NOTICE, KEY. */
const WORDS = {
  keyboard: 'Cockpit view. Drag or I J K L to look, V to step back out.',
  gamepad: 'Cockpit view. The right stick looks, d-pad up steps back out.',
  touch: 'Cockpit view. Drag to look. The view button steps back out.',
};
const WAITS = 'Cockpit view, once the rover has the picture.';
const RUN_NOTICE = 'Chase view for this run. The view key or button brings the seat back.';
const STORE = 'zemanister.view.v1';
/** src/core/camera/seat.ts: where the gaze rests, how far down it goes ahead and astern, the least ball, the lift's most, the blends. */
const REST_PITCH = -4 * DEG;
const GAZE_DOWN = -55 * DEG;
const GAZE_ASTERN = -30 * DEG;
const TURN_LOOK = 8 * DEG;
/** The same file: how far up the gaze goes, and how far to a side a pad's stick glances at full tilt. */
const GAZE_UP = 75 * DEG;
const GLANCE_YAW = 120 * DEG;
/** src/core/camera.ts FOV_KICK: the most the boost widens the lens, degrees (whole from 12 m/s). */
const KICK = 7;
const BALL = 0.3;
const AWASH = 0.3;
const NECK_GIVE = 0.9;
/** The rig's margins over the ground and over water (src/core/camera.ts: SIGHT_MARGIN, WATER_MARGIN), less a hair. */
const OVER_GROUND = 0.34;
const OVER_WATER = 0.49;
/** Check 10: the yaws and the pitches wanted, degrees. */
const POSE_YAWS = Array.from({ length: 25 }, (_, i) => -180 + i * 15);
const POSE_PITCHES = [-75, -55, -30, 0, 75];
/** Check 30: the sizes of the top row. `touch`: the touch arrangement. */
const ROWS = [
  { width: 320, height: 568, touch: true },
  { width: 360, height: 740, touch: true },
  { width: 390, height: 844, touch: true },
  { width: 430, height: 932, touch: true },
  { width: 667, height: 375, touch: true },
  { width: 844, height: 390, touch: true },
  { width: 1000, height: 700, touch: false },
  { width: 1100, height: 700, touch: false },
];

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: call hooks at the end of every frame, and leave a few helpers at `window.__cockpit`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const TAU = Math.PI * 2;
  let seat = null;
  const kit = {
    /** Called at the end of every animation frame the page asks for. */
    hooks: new Set(),
    /** Frames since the page was opened; the first on which the visit had started, and the first on which the picture was the seat's (-1: not yet). */
    boot: { frames: 0, started: -1, seated: -1 },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    async frames(n) {
      for (let i = 0; i < n; i++) await kit.frame();
    },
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
    /** The seat's debug object (one object: kept). */
    d: () => (seat ??= window.__zemanister.systems.camera.debug.seat),
    /** Hold these controls and no others; `free()` hands the devices back. */
    drive(controls = {}) {
      window.__zemanister.drive({ ...HANDS_OFF, ...controls });
    },
    free() {
      window.__zemanister.drive(null);
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. Payloads are copied. */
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
    /** Call `each` at the end of every frame for `ms`, or until it answers true. */
    async watch(ms, each) {
      let done = false;
      const hook = () => {
        if (each() === true) done = true;
      };
      kit.hooks.add(hook);
      await kit.until(() => done, ms);
      kit.hooks.delete(hook);
    },
    wrap: (angle) => angle - TAU * Math.round(angle / TAU),
    /** `v` turned by the quaternion `q`. */
    rot(q, v) {
      const { x, y, z, w } = q;
      const ix = w * v[0] + y * v[2] - z * v[1];
      const iy = w * v[1] + z * v[0] - x * v[2];
      const iz = w * v[2] + x * v[1] - y * v[0];
      const iw = -x * v[0] - y * v[1] - z * v[2];
      return [ix * w - iw * x - iy * z + iz * y, iy * w - iw * y - iz * x + ix * z, iz * w - iw * z - ix * y + iy * x];
    },
    /** The angle between two vectors, radians. */
    between(a, b) {
      const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const size = Math.hypot(a[0], a[1], a[2]) * Math.hypot(b[0], b[1], b[2]);
      return size > 0 ? Math.acos(Math.min(1, Math.max(-1, dot / size))) : 0;
    },
    /** The camera's forward, and its pitch above level. */
    camForward: () => kit.rot(window.__zemanister.ctx.camera.quaternion, [0, 0, -1]),
    camPitch: () => Math.asin(Math.min(1, Math.max(-1, kit.camForward()[1]))),
    /** The head's group (the skull's parent), its eye as drawn, and whether the lens is inside the skull's or the visor's box. */
    head() {
      const skull = window.__zemanister.ctx.rover.group.getObjectByName('rover-head');
      return skull ? skull.parent : null;
    },
    headEye() {
      const head = kit.head();
      if (!head) return null;
      head.updateWorldMatrix(true, false);
      const e = head.matrixWorld.elements;
      const v = [0, 0.135, -0.24];
      return [e[0] * v[0] + e[4] * v[1] + e[8] * v[2] + e[12], e[1] * v[0] + e[5] * v[1] + e[9] * v[2] + e[13], e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14]];
    },
    inHead() {
      const head = kit.head();
      if (!head) return false;
      head.updateWorldMatrix(true, false);
      const p = head.worldToLocal(window.__zemanister.ctx.camera.position.clone());
      const skull = Math.abs(p.x) <= 0.29 && p.y >= 0.03 && p.y <= 0.25 && Math.abs(p.z) <= 0.15;
      const visor = Math.abs(p.x) <= 0.31 && p.y >= 0.245 && p.y <= 0.29 && p.z >= -0.175 && p.z <= -0.005;
      return skull || visor;
    },
    /** A point of the scene in the picture: -1 … 1 across and up, and whether it is ahead of the lens. */
    project(x, y, z) {
      const camera = window.__zemanister.ctx.camera;
      camera.updateMatrixWorld();
      const v = camera.matrixWorldInverse.elements;
      const cx = v[0] * x + v[4] * y + v[8] * z + v[12];
      const cy = v[1] * x + v[5] * y + v[9] * z + v[13];
      const cz = v[2] * x + v[6] * y + v[10] * z + v[14];
      const p = camera.projectionMatrix.elements;
      const w = p[3] * cx + p[7] * cy + p[11] * cz + p[15];
      return { x: (p[0] * cx + p[4] * cy + p[8] * cz + p[12]) / w, y: (p[1] * cx + p[5] * cy + p[9] * cz + p[13]) / w, ahead: cz < 0 };
    },
    notice: () => document.querySelector('.notice-text')?.textContent ?? '',
    noticeUp: () => document.querySelector('.notice')?.classList.contains('is-on') === true,
    live: () => [...document.querySelectorAll('.sr-only[aria-live]')].map((node) => node.textContent).join(' | '),
    /** What the page shows of the view, as plain values. */
    read() {
      const Z = window.__zemanister;
      const d = kit.d();
      const state = Z.state();
      const ui = document.querySelector('.ui');
      const button = document.querySelector('.hud-view');
      return {
        view: d.view,
        seated: d.seated,
        why: d.why,
        blend: d.blend,
        crest: d.crest,
        lens: d.lens,
        fov: d.fov,
        near: d.near,
        ball: d.ball,
        neck: d.neck,
        lift: d.lift,
        gaze: { ...d.gaze },
        tilt: { ...d.tilt },
        counts: { ...d.counts },
        stored: d.stored,
        placed: Z.systems.camera.debug.view,
        dataSeat: ui ? ui.getAttribute('data-seat') : null,
        pressed: button ? button.getAttribute('aria-pressed') : null,
        notice: kit.notice(),
        noticeUp: kit.noticeUp(),
        live: kit.live(),
        stateView: state.view,
        stateSeated: state.seated,
        subject: state.subject,
        scripted: state.scripted,
        zoom: Z.ctx.cameraRig.zoom,
        world: state.world,
        failures: [...Z.failures],
      };
    },
    /** A world's definition, by id: the one whose centre the lattice has there; null if there is none. */
    world(id) {
      const Z = window.__zemanister;
      for (let x = -3000; x <= 4000; x += 1000) {
        for (let z = -3000; z <= 3000; z += 1000) {
          const def = Z.ctx.worlds.at(x, z);
          if (def.id === id) return def;
        }
      }
      return null;
    },
    /** Load a world and stand the rover on its landing place (nothing if it is there). What went wrong, in words, or null. */
    async go(id) {
      const Z = window.__zemanister;
      if (Z.state().world === id) return null;
      const def = kit.world(id);
      if (!def) return `no world "${id}" on the lattice`;
      if (!(await Z.load(id))) return `${id} did not load`;
      await Z.teleport(def.home);
      if (!(await kit.until(() => Z.state().world === id, 30000))) return `the rover never stood on ${id}`;
      await kit.sleep(2500);
      return null;
    },
    /** A cut to the seat with the gaze at rest and the lens at 1, wherever the view stood. */
    async reseat() {
      const d = kit.d();
      d.set('chase', { cut: true });
      await kit.frames(4);
      d.set('cockpit', { cut: true });
      await kit.until(() => d.seated, 3000);
      await kit.frames(6);
      return d.seated;
    },
    /**
     * A pad in the page's hands. Headless Chrome has none to hold, so `navigator.getGamepads`
     * is stood in for with one object of the W3C standard layout (src/input/gamepad.ts reads
     * no more of a pad than this: `GamepadLike`), and its `axes` are the sticks. Everything
     * from the poll on is the game's own. `plug()`: false if the page will not take it.
     */
    pad: (() => {
      const axes = [0, 0, 0, 0];
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      const device = { id: 'cockpit.mjs (standard layout)', index: 0, connected: true, mapping: 'standard', axes, buttons, timestamp: 0 };
      const say = (type) => {
        const event = new Event(type);
        Object.defineProperty(event, 'gamepad', { value: device });
        window.dispatchEvent(event);
      };
      let plugged = false;
      return {
        axes,
        plug() {
          if (plugged) return true;
          try {
            Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [device] });
            say('gamepadconnected');
            plugged = navigator.getGamepads()[0] === device;
          } catch {
            plugged = false;
          }
          return plugged;
        },
        unplug() {
          axes.fill(0);
          if (!plugged) return;
          plugged = false;
          try {
            delete navigator.getGamepads;
            say('gamepaddisconnected');
          } catch {
            // (Nothing to put back.)
          }
        },
      };
    })(),
  };
  kit.hooks.add(() => {
    const Z = window.__zemanister;
    if (Z && Z.ctx && Z.ctx.state.started) {
      if (kit.boot.started < 0) kit.boot.started = kit.boot.frames;
      if (kit.boot.seated < 0 && Z.ctx.cameraRig && Z.ctx.cameraRig.seated) kit.boot.seated = kit.boot.frames;
    }
    kit.boot.frames++;
  });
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
  window.__cockpit = kit;
}

/** Wait until the page has the seat's debug object and, with `started`, the rover has arrived (30 frames on). */
async function pageSettle({ ms, started }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const camera = Z.systems.camera;
    return Boolean(camera && camera.debug && camera.debug.seat && Z.ctx.rover) && (!started || Z.state().started);
  }, ms);
  if (!ok) {
    const camera = Z.systems.camera;
    return { error: `the page never had the seat to drive (camera ${Boolean(camera)}, debug.seat ${Boolean(camera && camera.debug && camera.debug.seat)}, started ${Z.state().started})` };
  }
  if (started) await kit.frames(30);
  return { ok: true };
}

/** Wait for the picture to be the seat's, or not; `settled`: and for the flight and the crest to be over. */
async function pageUntilSeated({ want, ms, settled }) {
  const kit = window.__cockpit;
  const d = kit.d();
  const from = performance.now();
  const ok = await kit.until(() => d.seated === want && (!settled || (d.blend === 0 && d.crest === 0)), ms);
  return { ok, waited: performance.now() - from, ...kit.read() };
}

/** Checks 6: the eye at rest, the lens, the ball. */
async function pagePose() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  kit.drive({ brake: true });
  d.set('chase', { cut: true });
  await kit.frames(30);
  const chaseFov = camera.fov;
  d.set('cockpit', { cut: true });
  await kit.until(() => d.seated, 3000);
  await kit.sleep(1200);
  const pitch = d.gaze.pitch;
  // Where the head has the eye: the mast's top, and the arm the eye swings on, turned by the gaze's pitch.
  const arm = [0, 0.94 + 0.135 * Math.cos(pitch) + 0.24 * Math.sin(pitch), -0.7 + 0.135 * Math.sin(pitch) - 0.24 * Math.cos(pitch)];
  const at = kit.rot(rover.quaternion, arm);
  const eye = d.eye;
  const off = Math.hypot(eye.x - rover.position.x - at[0], eye.y - rover.position.y - at[1], eye.z - rover.position.z - at[2]);
  const angle = kit.between(kit.camForward(), kit.rot(rover.quaternion, [0, 0, -1]));
  kit.free();
  return { off, angle, pitch, fov: d.fov, chaseFov, near: d.near, ball: d.ball, seated: d.seated, why: d.why };
}

/** Check 7: rigid with the nose through a hard turn. */
async function pageRigid({ seconds }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const rig = Z.ctx.cameraRig;
  await kit.reseat();
  const seen = { frames: 0, worst: 0, yawMin: Infinity, yawMax: -Infinity, unseated: 0, roll: 0, sway: 0 };
  kit.drive({ throttle: 1, steer: 1 });
  await kit.watch(seconds * 1000, () => {
    seen.frames++;
    if (!d.seated) {
      seen.unseated++;
      return;
    }
    const g = d.gaze;
    seen.worst = Math.max(seen.worst, Math.abs(kit.wrap(rig.yaw - rover.heading - g.yaw)));
    seen.yawMin = Math.min(seen.yawMin, g.yaw);
    seen.yawMax = Math.max(seen.yawMax, g.yaw);
    seen.roll = Math.max(seen.roll, Math.abs(d.tilt.roll));
    seen.sway = Math.max(seen.sway, Math.abs(d.tilt.swayPitch));
  });
  kit.drive({ brake: true });
  await kit.sleep(1500);
  kit.free();
  return seen;
}

/** Check 8: the springs in the picture, and the eye where the head is drawn. */
async function pageSprings() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(800);
  const seen = { frames: 0, squat: 0, dive: 0, swayOff: 0, pitchOff: 0, eyeOff: 0, unseated: 0, hasSway: Boolean(rover.sway) };
  const each = () => {
    seen.frames++;
    if (!d.seated) {
      seen.unseated++;
      return;
    }
    const t = d.tilt;
    seen.squat = Math.max(seen.squat, t.swayPitch);
    seen.dive = Math.min(seen.dive, t.swayPitch);
    if (rover.sway) seen.swayOff = Math.max(seen.swayOff, Math.abs(rover.sway.pitch - t.swayPitch));
    const g = d.gaze;
    if (Math.abs(g.yaw) < 0.01) seen.pitchOff = Math.max(seen.pitchOff, Math.abs(kit.camPitch() - g.pitch - t.pitch - t.swayPitch));
    const drawn = kit.headEye();
    const eye = d.eye;
    if (drawn && d.crest === 0 && d.neck >= 0.999 && d.lift === 0) seen.eyeOff = Math.max(seen.eyeOff, Math.hypot(eye.x - drawn[0], eye.y - drawn[1], eye.z - drawn[2]));
  };
  rover.refillBoost();
  kit.drive({ throttle: 1, boost: true });
  await kit.watch(1000, each);
  kit.drive({ brake: true });
  await kit.watch(1000, each);
  kit.free();
  return seen;
}

/**
 * Checks 9 and 10: the steepest ground within the rim (at least `least` degrees), found from
 * the ground itself, outside every place and off any water; the rover is stood on it facing
 * up it (`across`: across it) with the handbrake on.
 */
async function pageSlope({ least, across }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const world = Z.ctx.worlds.current;
  const terrain = Z.ctx.terrain;
  const water = Z.ctx.water;
  const reach = world.radius * 0.8;
  let best = null;
  for (let x = world.center[0] - reach; x <= world.center[0] + reach; x += 7) {
    for (let z = world.center[1] - reach; z <= world.center[1] + reach; z += 7) {
      if (Math.hypot(x - world.center[0], z - world.center[1]) > reach) continue;
      if (world.zones.some((zone) => Math.hypot(x - zone.center[0], z - zone.center[1]) < zone.radius + 12)) continue;
      if (water && water.bodyAt(x, z)) continue;
      const gx = (terrain.heightAt(x + 1.5, z) - terrain.heightAt(x - 1.5, z)) / 3;
      const gz = (terrain.heightAt(x, z + 1.5) - terrain.heightAt(x, z - 1.5)) / 3;
      const slope = Math.atan(Math.hypot(gx, gz));
      // (A cliff is no place to stand: the steepest that a rover holds on.)
      if (!Number.isFinite(slope) || slope > 0.42) continue;
      if (!best || slope > best.slope) best = { x, z, gx, gz, slope };
    }
  }
  if (!best || best.slope < least) return { found: false, slope: best ? best.slope : 0 };
  // Forward is (-sin h, -cos h): up the slope, or a quarter turn off it.
  const up = Math.atan2(-best.gx, -best.gz);
  kit.drive({ brake: true });
  await Z.teleport({ x: best.x, z: best.z, heading: across ? up + Math.PI / 2 : up });
  await kit.until(() => d.seated, 3000);
  await kit.sleep(1000);
  const chassis = Math.asin(Math.min(1, Math.max(-1, kit.rot(rover.quaternion, [0, 0, -1])[1])));
  const seen = { found: true, slope: best.slope, at: [best.x, best.z], chassis, tilt: d.tilt.pitch, roll: d.tilt.roll, low: Infinity, frames: 0, unseated: 0 };
  await kit.watch(1500, () => {
    seen.frames++;
    if (!d.seated) {
      seen.unseated++;
      return;
    }
    const eye = d.eye;
    seen.low = Math.min(seen.low, eye.y - terrain.heightAt(eye.x, eye.z));
  });
  return seen;
}

/**
 * Check 10: the gaze goes where it is put; and over 125 poses nothing of the rover is cut.
 * `controls`: held meanwhile. `kick`: degrees the boost widens the lens by at speed. The poses
 * are then judged on the rectangle of the picture's WIDEST, the resting lens and that whole
 * kick (`debug.selfInView(lens)`: the pose is the same at every lens), whatever speed the
 * drive holds: a rover circling at full lock holds about 5 m/s, and the kick is whole from 12.
 */
async function pagePoses({ yaws, pitches, controls, refill, kick }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const DEG = Math.PI / 180;
  const rover = Z.ctx.rover;
  const out = { cut: [], skipped: 0, judged: 0, guard: 0, astern: null, ahead: null, fov: 0, base: Z.ctx.camera.fov, judgedAt: 0, speed: 0 };
  // (Read before anything is held: the lens at rest.)
  const widest = kick ? out.base + kick : undefined;
  kit.drive(controls);
  const top = () => {
    if (refill) rover.refillBoost();
  };
  kit.hooks.add(top);
  if (refill) await kit.sleep(2500);
  for (const yaw of yaws) {
    for (const pitch of pitches) {
      d.look(yaw * DEG, pitch * DEG);
      await kit.sleep(350);
      out.fov = Math.max(out.fov, Z.ctx.camera.fov);
      out.speed = Math.max(out.speed, Math.abs(rover.speed));
      if (!d.seated) {
        out.skipped++;
        continue;
      }
      out.judged++;
      out.judgedAt = Math.max(out.judgedAt, widest ?? Z.ctx.camera.fov);
      const g = d.gaze;
      out.guard = Math.max(out.guard, g.guard);
      if (d.selfInView(widest)) out.cut.push({ yaw, pitch, drawn: g.pitch / DEG });
      if (pitch === pitches[0] && Math.abs(yaw) === 180) out.astern = out.astern === null ? g.pitch : Math.min(out.astern, g.pitch);
      if (pitch === pitches[0] && yaw === 0) out.ahead = g.pitch;
    }
  }
  kit.hooks.delete(top);
  kit.drive({ brake: true });
  await kit.sleep(refill ? 2000 : 300);
  kit.free();
  return out;
}

/** Check 10's first line and 11: put the gaze somewhere, park, then drive on (throttle against the handbrake). */
async function pageGazeStays() {
  const kit = window.__cockpit;
  const d = kit.d();
  await kit.reseat();
  kit.drive({ brake: true });
  d.look(2.0, 0.5);
  await kit.sleep(500);
  const put = { ...d.gaze };
  d.look(1.0, 0.3);
  d.zoom(1.6);
  await kit.sleep(600);
  const before = { ...d.gaze };
  await kit.sleep(4000);
  const parked = { ...d.gaze };
  const lensParked = d.lens;
  kit.drive({ throttle: 0.3, brake: true });
  const from = performance.now();
  await kit.sleep(5200);
  const after = { ...d.gaze };
  const lensThen = d.lens;
  // The lens was put at 1.6 here (the proposal's check 11 never zooms it), and it goes back
  // with the gaze: nothing for the 2.6 s of driving on that the gaze waits, then to 1 at 2 a
  // second, where it is put once it is within a thousandth: 5.9 s from 1.6, not the 5 s that
  // are the gaze's. Driven on until it is there, and no longer than 7 s in all.
  await kit.until(() => d.lens === 1, 1800);
  const lens = d.lens;
  const lensAfter = (performance.now() - from) / 1000;
  kit.free();
  return { put, before, parked, lensParked, after, lensThen, lens, lensAfter, seated: d.seated };
}

/** Check 12: what the lens does while the wheel is turned (the wheel is turned from outside the page). */
async function pageLens({ ms }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const seen = { fovMax: 0, lensMax: 0, zoom: Z.ctx.cameraRig.zoom };
  await kit.watch(ms, () => {
    seen.fovMax = Math.max(seen.fovMax, d.fov);
    seen.lensMax = Math.max(seen.lensMax, d.lens);
  });
  return { ...seen, lens: d.lens, fov: d.fov, zoomAfter: Z.ctx.cameraRig.zoom, seated: d.seated, manual: d.gaze.manual };
}

/**
 * Check 13: the glance. A pad's right stick is a place to look: the gaze goes where it points
 * and springs back when it is let go, and it is never the visitor's own gaze (`manual`). The
 * pad is `kit.pad`: the stick's two axes are written, and the game polls and maps it itself.
 */
async function pageGlance() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(500);
  const rest = { ...d.gaze };
  if (!kit.pad.plug()) {
    kit.free();
    return { error: 'the page would not take a pad (navigator.getGamepads could not be stood in for)' };
  }
  const look = Z.ctx.input.look;
  /** Hold the right stick there (x +1 is right, y +1 is down) and read the gaze after `ms`. */
  const hold = async (x, y, ms = 900) => {
    kit.pad.axes[2] = x;
    kit.pad.axes[3] = y;
    await kit.sleep(ms);
    return { ...d.gaze, lookX: look.x, lookY: look.y, seated: d.seated };
  };
  const full = await hold(1, 0);
  if (full.lookX === 0) {
    kit.pad.unplug();
    kit.free();
    return { error: "the stick never reached `input.look` (the page did not poll the pad it was handed)" };
  }
  // Part-way, read twice: it holds an angle of its own.
  const part = await hold(0.57, 0);
  const held = await hold(0.57, 0, 400);
  const up = await hold(0, -1);
  const down = await hold(0, 1);
  const back = await hold(0, 0);
  const device = Z.ctx.input.lastDevice;
  kit.pad.unplug();
  kit.free();
  return { rest, full, part, held, up, down, back, device };
}

/** Check 13: into the tesseract, where the rover is weightless and the view is the chase view. */
async function pageTesseract() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const wrong = await kit.go('blackhole');
  if (wrong) return { error: wrong };
  const tess = () => Z.systems['blackhole:tesseract'];
  await kit.until(() => tess() && tess().debug, 30000);
  if (!tess() || !tess().debug || !tess().debug.enter) return { error: 'the tesseract has no debug.enter()' };
  const went = await tess().debug.enter();
  await kit.until(() => Z.ctx.rover.weightless === true, 8000);
  d.set('chase', { cut: true });
  await kit.sleep(1200);
  return { went, weightless: Z.ctx.rover.weightless === true, yaw: Z.ctx.cameraRig.yaw, seated: d.seated };
}

/** Check 14: a slab over the head. */
async function pageSlab() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(500);
  const p = rover.position;
  const ground = Z.ctx.terrain.heightAt(p.x, p.z);
  const ducksBefore = d.counts.ducks;
  const at = { x: p.x, y: ground + 1.8, z: p.z };
  const slab = Z.ctx.physics.addStaticBox(at, { x: 2, y: 0.1, z: 2 });
  // The slab is conjured THROUGH the head (its top is 2 cm under the eye): what is the seat's
  // to keep is that the picture is not its own for one frame more than it takes to find out,
  // nor again while the slab stands, and that no picture of its own is from inside it. Where
  // the lens goes then is the chase view's rule, counted beside it: under a ceiling 0.34 m
  // over its pivot the rig's pull-in stops at MIN_DISTANCE, in whatever the ceiling is
  // (src/core/camera.ts, at AFLOAT_HEADROOM: "No world with gravity puts a ceiling there").
  const seen = { frames: 0, outAfter: -1, why: null, inside: 0, insideSeated: 0, seatedAfter: 0, sweep: 0, back: -1 };
  await kit.watch(1500, () => {
    seen.frames++;
    if (seen.outAfter < 0 && !d.seated) {
      seen.outAfter = seen.frames;
      seen.why = d.why;
    } else if (seen.outAfter >= 0 && d.seated) {
      seen.seatedAfter++;
    }
    // How far the neck's sweep gets with the slab there, once it has stood the seat down (short of 0.9 it does; whole, the seat would be back).
    if (seen.outAfter >= 0) seen.sweep = Math.max(seen.sweep, d.sweeps.now);
    const c = camera.position;
    if (Math.abs(c.x - at.x) < 2 && Math.abs(c.z - at.z) < 2 && Math.abs(c.y - at.y) < 0.1) {
      seen.inside++;
      if (d.seated) seen.insideSeated++;
    }
  });
  const whyHeld = d.why;
  const ducks = d.counts.ducks - ducksBefore;
  Z.ctx.physics.removeStatic(slab);
  const from = performance.now();
  const back = await kit.until(() => d.seated, 3000);
  seen.back = back ? performance.now() - from : -1;
  await kit.sleep(300);
  kit.free();
  return { ...seen, whyHeld, ducks, whyAfter: d.why };
}

/** Check 15: a beam met under way. */
async function pageBeam() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  await kit.reseat();
  const p = rover.position;
  const h = rover.heading;
  const fx = -Math.sin(h);
  const fz = -Math.cos(h);
  const cx = p.x + fx * 8;
  const cz = p.z + fz * 8;
  // 0.4 m deep and 0.9 m tall: the neck's sweep takes no heed of a rod, a box under 0.8 m in
  // its two smaller dimensions (src/core/camera/occlusion.ts: THIN), as the chase view's rays
  // take none. Its underside is 1.70 m up, over the deck's 1.56.
  const half = { x: 3, y: 0.45, z: 0.2 };
  const cy = Z.ctx.terrain.heightAt(cx, cz) + 1.7 + half.y;
  const beam = Z.ctx.physics.addStaticBox({ x: cx, y: cy, z: cz }, half, h);
  // The lens's distance from the box, in the box's own axes (it is turned by the heading about the vertical).
  const away = (q) => {
    const dx = q.x - cx;
    const dz = q.z - cz;
    const lx = dx * Math.cos(h) - dz * Math.sin(h);
    const lz = dx * Math.sin(h) + dz * Math.cos(h);
    return Math.hypot(Math.max(0, Math.abs(lx) - half.x), Math.max(0, Math.abs(q.y - cy) - half.y), Math.max(0, Math.abs(lz) - half.z));
  };
  const seen = { frames: 0, ducked: false, near: Infinity, nearFrames: 0, nearSeated: Infinity, seatedFrames: 0, pastAt: -1, back: -1, speed: 0 };
  kit.drive({ throttle: 1 });
  await kit.watch(7000, () => {
    seen.frames++;
    seen.speed = Math.max(seen.speed, rover.speed);
    if (d.why === 'ducked') seen.ducked = true;
    const off = away(camera.position);
    // On the frames whose picture is the seat's: judged. On the others the lens is the chase
    // view's, which comes in past a wall that gets between it and the rover: reported.
    if (d.seated) {
      seen.seatedFrames++;
      seen.nearSeated = Math.min(seen.nearSeated, off);
    } else {
      seen.near = Math.min(seen.near, off);
      if (off < 0.25) seen.nearFrames++;
    }
    // How far the head is past the beam, along the way.
    const head = d.head;
    const past = (head.x - cx) * fx + (head.z - cz) * fz;
    const now = performance.now();
    if (seen.pastAt < 0 && past > 0.5) seen.pastAt = now;
    if (seen.pastAt >= 0 && seen.back < 0 && d.seated) seen.back = now - seen.pastAt;
    return seen.back >= 0 || (seen.pastAt >= 0 && now - seen.pastAt > 2500);
  });
  kit.drive({ brake: true });
  await kit.sleep(1500);
  Z.ctx.physics.removeStatic(beam);
  kit.free();
  return seen;
}

/**
 * Check 16: a ball of rock standing on the ground, driven into. It overhangs the nose: at the
 * eye's height its face is 1.1 m nearer the rover than where the belt would meet it. So it is
 * stood `run` metres clear of the hull and MET, as a visitor meets one: conjured with its side
 * against the belt (the proposal's 2.96 m ahead) it has the eye 0.7 m inside it from the first
 * frame, and the hull's nose in it too.
 */
async function pageRock({ run }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  await kit.reseat();
  kit.drive({ brake: true });
  // (At rest first: the beam before this was left behind at speed.)
  await kit.until(() => Math.abs(rover.speed) < 0.2, 6000);
  await kit.sleep(400);
  const p = rover.position;
  const h = rover.heading;
  // What of the hull meets a ball of 3 m first is the nose's upper edge (1.2 m ahead of the
  // chassis centre, 1.14 m up: src/vehicle/rover.ts `hullPoints`), with the ball's middle 3.55 m ahead.
  const ahead = 3.55 + run;
  const cx = p.x - Math.sin(h) * ahead;
  const cz = p.z - Math.cos(h) * ahead;
  const cy = Z.ctx.terrain.heightAt(cx, cz) + 3;
  const rock = Z.ctx.physics.addStatic(Z.ctx.rapier.ColliderDesc.ball(3), { position: { x: cx, y: cy, z: cz } });
  await kit.frames(3);
  const seen = { frames: 0, near: Infinity, ducked: false, seatedFrames: 0, seatedFirst: d.seated, clearance: Infinity, neck: Infinity, ball: d.ball, duckedAt: null, reach: Infinity, speed: 0 };
  kit.drive({ throttle: 1 });
  await kit.watch(3500, () => {
    seen.frames++;
    const c = camera.position;
    seen.near = Math.min(seen.near, Math.hypot(c.x - cx, c.y - cy, c.z - cz));
    seen.speed = Math.max(seen.speed, rover.speed);
    // How near the head's own eye comes to the rock's face (under 0: it is in the bulge).
    const head = d.head;
    const face = Math.hypot(head.x - cx, head.y - cy, head.z - cz) - 3;
    seen.reach = Math.min(seen.reach, face);
    if (d.why === 'ducked' && !seen.ducked) {
      seen.ducked = true;
      seen.duckedAt = face;
    }
    if (d.seated) {
      seen.seatedFrames++;
      seen.clearance = Math.min(seen.clearance, d.clearance());
      seen.neck = Math.min(seen.neck, d.neck);
    }
  });
  kit.drive({ brake: true });
  Z.ctx.physics.removeStatic(rock);
  await kit.sleep(1500);
  kit.free();
  return seen;
}

/** Check 17: a crate adrift through the head's place. */
async function pageCrate() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(600);
  const head = { x: d.head.x, y: d.head.y, z: d.head.z };
  const h = rover.heading;
  // The rover's right, on the level.
  const rx = Math.cos(h);
  const rz = -Math.sin(h);
  const half = 0.45;
  const Object3D = Object.getPrototypeOf(Z.ctx.scene.constructor);
  const object = new Object3D();
  // Over the deck's top by a hair, so that it is the head it meets and not the hull.
  object.position.set(head.x + rx * 2, head.y + 0.1, head.z + rz * 2);
  Z.ctx.scene.add(object);
  const crate = Z.ctx.physics.addDynamic(object, Z.ctx.rapier.ColliderDesc.cuboid(half, half, half), { mass: 5, startAsleep: false, linearDamping: 0, angularDamping: 0 });
  crate.body.setGravityScale(0, true);
  crate.body.setLinvel({ x: -rx, y: 0, z: -rz }, true);
  const ducksBefore = d.counts.ducks;
  const seen = { frames: 0, duckedAt: -1, inside: 0, passedAt: -1, back: -1, ball: d.ball };
  await kit.watch(9000, () => {
    seen.frames++;
    const t = crate.body.translation();
    // From the head to the crate's box (it does not turn: nothing has touched it).
    const reach = Math.hypot(Math.max(0, Math.abs(head.x - t.x) - half), Math.max(0, Math.abs(head.y - t.y) - half), Math.max(0, Math.abs(head.z - t.z) - half));
    if (seen.duckedAt < 0 && d.why === 'ducked') seen.duckedAt = reach;
    const c = camera.position;
    if (Math.abs(c.x - t.x) < half && Math.abs(c.y - t.y) < half && Math.abs(c.z - t.z) < half) seen.inside++;
    const along = (t.x - head.x) * -rx + (t.z - head.z) * -rz;
    const now = performance.now();
    if (seen.passedAt < 0 && along > 1.5) seen.passedAt = now;
    if (seen.passedAt >= 0 && seen.back < 0 && d.seated) seen.back = now - seen.passedAt;
    return seen.back >= 0 || (seen.passedAt >= 0 && now - seen.passedAt > 2500);
  });
  const ducks = d.counts.ducks - ducksBefore;
  Z.ctx.physics.remove(crate);
  object.removeFromParent();
  kit.free();
  return { ...seen, ducks };
}

/** Check 18: nose-on to a wall, and held there. */
async function pageWall() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  await kit.reseat();
  const p = rover.position;
  const h = rover.heading;
  const cx = p.x - Math.sin(h) * 6;
  const cz = p.z - Math.cos(h) * 6;
  const wall = Z.ctx.physics.addStaticBox({ x: cx, y: Z.ctx.terrain.heightAt(cx, cz) + 1.5, z: cz }, { x: 4, y: 1.5, z: 0.3 }, h);
  await kit.frames(3);
  const seen = { frames: 0, unseated: 0, why: null, clearance: Infinity, speed: 0, neck: Infinity, ball: d.ball };
  kit.drive({ throttle: 0.45 });
  await kit.watch(4500, () => {
    seen.frames++;
    seen.speed = Math.max(seen.speed, rover.speed);
    if (!d.seated) {
      seen.unseated++;
      seen.why = d.why;
      return;
    }
    seen.clearance = Math.min(seen.clearance, d.clearance());
    seen.neck = Math.min(seen.neck, d.neck);
  });
  kit.drive({ brake: true });
  Z.ctx.physics.removeStatic(wall);
  await kit.sleep(800);
  kit.free();
  return seen;
}

/** Check 19, the lake: find water near the rover, drive into it, and watch the eye over it. */
async function pageLake({ zone }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const water = Z.ctx.water;
  if (!Z.state().zones.includes(zone)) return { error: `no place "${zone}"` };
  await Z.teleport(zone);
  await kit.sleep(2500);
  const p = rover.position;
  let aim = null;
  for (let r = 4; r <= 90 && !aim; r += 2) {
    for (let k = 0; k < 48 && !aim; k++) {
      const a = (k / 48) * Math.PI * 2;
      const x = p.x + Math.sin(a) * r;
      const z = p.z + Math.cos(a) * r;
      if (water.bodyAt(x, z) && water.bodyAt(x + Math.sin(a) * 6, z + Math.cos(a) * 6)) aim = { x, z, r };
    }
  }
  if (!aim) return { error: 'no water within 90 m of the place' };
  await Z.teleport({ x: p.x, z: p.z, heading: Math.atan2(-(aim.x - p.x), -(aim.z - p.z)) });
  await kit.reseat();
  const seen = { frames: 0, wet: 0, lift: 0, low: Infinity, out: {}, r: aim.r };
  kit.drive({ throttle: 1 });
  let hopped = false;
  await kit.watch(9000, () => {
    seen.frames++;
    const here = rover.position;
    if (!hopped && Math.hypot(here.x - p.x, here.z - p.z) > aim.r - 3) {
      hopped = true;
      kit.drive({ throttle: 1, hop: true });
    }
    if (!d.seated) {
      const why = String(d.why);
      seen.out[why] = (seen.out[why] ?? 0) + 1;
      return;
    }
    seen.lift = Math.max(seen.lift, d.lift);
    const eye = d.eye;
    const body = water.bodyAt(eye.x, eye.z);
    if (body) {
      seen.wet++;
      seen.low = Math.min(seen.low, eye.y - (body.level + water.liftAt(eye.x, eye.z)));
    }
  });
  kit.drive({ brake: true });
  await kit.sleep(800);
  kit.free();
  return seen;
}

/** Check 19, the wave: on Earth's beach, seated, with the wave called. */
async function pageWave({ ms }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const camera = Z.ctx.camera;
  const water = Z.ctx.water;
  const terrain = Z.ctx.terrain;
  const wrong = await kit.go('earth');
  if (wrong) return { error: wrong };
  await kit.until(() => Z.systems['earth:wave'] && Z.systems['earth:wave'].debug, 40000);
  const wave = Z.systems['earth:wave'] ? Z.systems['earth:wave'].debug : null;
  if (!wave || !wave.marks || !wave.marks.beach || !wave.start) return { error: "Earth's wave has no debug to call it with" };
  if (wave.missing) return { error: 'Earth has no sea for a wave to roll in on' };
  // A mark is [x, z, heading] (src/worlds/earth/pack/wave.ts `WaveMark`): on the sand, nose up the beach.
  const [mx, mz, mh] = wave.marks.beach;
  await Z.teleport({ x: mx, z: mz, heading: mh });
  // (The beach is built round the rover as it arrives.)
  await kit.sleep(1500);
  const seatedFirst = await kit.reseat();
  kit.drive({ brake: true });
  const started = wave.start({ lands: 6, force: true });
  // The sea as it stands lifted at a point, or null where there is none.
  const sea = (x, z) => {
    const body = water.bodyAt(x, z);
    return body ? body.level + water.liftAt(x, z) : null;
  };
  const seen = { started, seatedFirst, frames: 0, seated: 0, lift: 0, apart: 0, under: 0, seatedUnder: 0, overMost: -Infinity, awash: 0, low: Infinity, back: -1, backFrom: null, returns: 0, stillOut: false, out: {} };
  /** The last frame on which something held the seat out, and what; whether the last frame's picture was not the seat's; when the sea was last lifted. */
  let heldAt = -1;
  let heldBy = null;
  let wasOut = false;
  let rolled = false;
  let calmSince = -1;
  await kit.watch(ms, () => {
    seen.frames++;
    const head = d.head;
    const level = sea(head.x, head.z);
    // What the seat asks at the head's own eye: how far the sea as it stands lifted, or the
    // ground, is over where the eye may stand (0.35 m over the ground, 0.15 m more over a
    // liquid: src/core/camera.ts SIGHT_MARGIN, WATER_MARGIN).
    const wet = level === null ? -Infinity : level + 0.15 + 0.35 - head.y;
    const pressed = Math.max(wet, terrain.heightAt(head.x, head.z) + 0.35 - head.y);
    seen.overMost = Math.max(seen.overMost, wet);
    // (A hair over the 0.3 m the eye follows: the eye is asked with last frame's gaze.)
    if (wet > 0.36) seen.under++;
    const c = camera.position;
    const below = sea(c.x, c.z);
    if (below !== null) seen.low = Math.min(seen.low, c.y - below);
    const now = performance.now();
    if (d.seated) {
      seen.seated++;
      seen.lift = Math.max(seen.lift, d.lift);
      // (The eye's own place: the crest of a flight back in stands 0.45 m over it while it is flown.)
      if (d.crest === 0) {
        const eye = d.eye;
        seen.apart = Math.max(seen.apart, Math.hypot(eye.x - head.x, eye.y - head.y, eye.z - head.z));
      }
      if (wet > 0.36) seen.seatedUnder++;
      if (wasOut) {
        // Back: so long after the last frame on which anything held it out.
        seen.returns++;
        const took = now - heldAt;
        if (took > seen.back) {
          seen.back = took;
          seen.backFrom = heldBy;
        }
      }
      wasOut = false;
    } else {
      const why = String(d.why);
      seen.out[why] = (seen.out[why] ?? 0) + 1;
      if (why === 'awash') seen.awash++;
      // Held out: by the water or the ground while either is over the eye by the 0.1 m it comes
      // back under, or by anything else that stands the seat down (thrown over by the wall, a
      // deck chair adrift in the head's place).
      if (why !== 'awash' || pressed >= 0.1 || heldAt < 0) {
        heldAt = now;
        heldBy = why;
      }
      wasOut = true;
    }
    // Over once the sea has been calm again for three seconds with the picture the seat's.
    if (wave.phase !== 'calm') {
      rolled = true;
      calmSince = -1;
    } else if (calmSince < 0) {
      calmSince = now;
    }
    return rolled && calmSince >= 0 && now - calmSince > 3000 && d.seated;
  });
  seen.stillOut = wasOut;
  kit.free();
  return seen;
}

/**
 * Check 20: one flight, in (`to` 'cockpit') or out, sent as the view key sends it; every
 * frame of it, whether the near plane cuts the rover and whether the lens is in the head.
 */
async function pageFlight({ to, controls, wait, refill }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const top = () => {
    if (refill) rover.refillBoost();
  };
  kit.hooks.add(top);
  if (controls) kit.drive(controls);
  if (wait) await kit.until(() => Math.abs(rover.speed) >= wait.speed, wait.ms);
  const speed = rover.speed;
  const seen = { speed, frames: 0, cut: 0, inHead: 0, blend: 0, crestHigh: 0, crestEarly: false, why: {}, fov: 0 };
  let flown = false;
  Z.ctx.events.emit('action:view');
  await kit.watch(4000, () => {
    seen.frames++;
    seen.fov = Math.max(seen.fov, Z.ctx.camera.fov);
    seen.blend = Math.max(seen.blend, d.blend);
    seen.crestHigh = Math.max(seen.crestHigh, d.crest);
    if (d.selfInView()) seen.cut++;
    if (kit.inHead()) seen.inHead++;
    if (to === 'cockpit') {
      // The crest is on for as long as the flight is, and comes down after it.
      if (d.seated && d.blend > 0.05 && d.crest < 0.999) seen.crestEarly = true;
      if (d.blend > 0) flown = true;
      if (!d.seated && d.why) seen.why[d.why] = (seen.why[d.why] ?? 0) + 1;
      return d.seated && d.blend === 0 && d.crest === 0 && seen.frames > 3;
    }
    if (d.blend > 0) flown = true;
    return !d.seated && d.blend === 0 && seen.frames > 3;
  });
  kit.hooks.delete(top);
  return { ...seen, flown, view: d.view, seated: d.seated, crest: d.crest };
}

/** Check 21: on its roof. */
async function pageRoof() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  const terrain = Z.ctx.terrain;
  await kit.reseat();
  kit.drive({});
  await kit.sleep(500);
  const before = { notice: kit.notice(), live: kit.live(), thrown: d.counts.thrown };
  const tap = kit.tap(['view:change']);
  // Whatever is put up or spoken meanwhile, as it changes: the notice's line and each live
  // region's. (A line that was waiting behind the one on show comes up by itself in these
  // seconds, a stamp's or the map's: what must not come is a word of the VIEW.)
  const said = [];
  let noticeWas = before.notice;
  const lives = [...document.querySelectorAll('.sr-only[aria-live]')];
  const liveWas = lives.map((node) => node.textContent);
  // Half a turn about the nose's own axis: wheels up.
  const h = rover.heading;
  const fx = -Math.sin(h);
  const fz = -Math.cos(h);
  const t = rover.body.translation();
  rover.body.setTranslation({ x: t.x, y: t.y + 0.6, z: t.z }, true);
  rover.body.setRotation({ x: fx, y: 0, z: fz, w: 0 }, true);
  const seen = { frames: 0, outAfter: -1, why: null, low: Infinity, uprightAt: -1, back: -1 };
  const from = performance.now();
  await kit.watch(9000, () => {
    seen.frames++;
    const now = performance.now();
    const c = camera.position;
    seen.low = Math.min(seen.low, c.y - terrain.heightAt(c.x, c.z));
    const notice = kit.notice();
    if (notice !== noticeWas) {
      noticeWas = notice;
      if (notice) said.push(notice);
    }
    for (let i = 0; i < lives.length; i++) {
      const text = lives[i].textContent;
      if (text === liveWas[i]) continue;
      // (Lines spoken close together are kept side by side in the region: what is new is what was added.)
      const added = text.startsWith(liveWas[i]) ? text.slice(liveWas[i].length) : text;
      liveWas[i] = text;
      if (added) said.push(added);
    }
    if (seen.outAfter < 0 && !d.seated) {
      seen.outAfter = now - from;
      seen.why = d.why;
    }
    const up = kit.rot(rover.quaternion, [0, 1, 0])[1];
    if (seen.outAfter >= 0 && seen.uprightAt < 0 && up > 0.72 && rover.grounded) seen.uprightAt = now;
    if (seen.uprightAt >= 0 && seen.back < 0 && d.seated) seen.back = now - seen.uprightAt;
    return seen.back >= 0;
  });
  tap.stop();
  kit.free();
  return { ...seen, stood: seen.uprightAt >= 0 ? seen.uprightAt - from : -1, thrown: d.counts.thrown - before.thrown, changes: tap.log.map((entry) => entry.payload), said, noticeSame: kit.notice() === before.notice, liveSame: kit.live() === before.live };
}

/** Check 22: a director's shot and a subject's view have the camera; the head is given back; the seat has it again after. */
async function pageHeld({ kind }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const rig = Z.ctx.cameraRig;
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(300);
  const p = rover.position;
  if (kind === 'scripted') rig.setScripted({ position: { x: p.x + 6, y: p.y + 4, z: p.z + 9 }, target: { x: p.x, y: p.y, z: p.z } });
  else rig.setSubject({ position: { x: p.x, y: p.y + 2, z: p.z }, heading: rover.heading, distance: 30 });
  await kit.frames(4);
  const why = d.why;
  const seated = d.seated;
  // Given back, the head looks into a turn again. Throttle against the handbrake, as in checks
  // 11 and 13: a rover that is parked (no throttle, no speed) for 2.5 s looks ABOUT itself
  // instead (src/vehicle/rover.ts `animateBody`: the idle scan), whatever its wheels are
  // turned to, and by this check the rover of this page has been parked far longer.
  kit.drive({ throttle: 0.3, brake: true, steer: 1 });
  await kit.sleep(1200);
  const head = kit.head();
  const headYaw = head ? head.rotation.y : null;
  kit.drive({ brake: true });
  await kit.sleep(700);
  if (kind === 'scripted') rig.setScripted(null, { blend: 0 });
  else rig.setSubject(null);
  let framesBack = 0;
  await kit.watch(1500, () => {
    framesBack++;
    return d.seated;
  });
  const g = { ...d.gaze };
  kit.free();
  return { why, seated, headYaw, framesBack, back: d.seated, gaze: g, hasGaze: typeof rover.setGaze === 'function' };
}

/** Check 23: photo mode from the seat, and back. */
async function pagePhoto() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(600);
  kit.free();
  const gaze = kit.camForward();
  const before = { p: camera.position.toArray(), q: camera.quaternion.toArray(), fov: camera.fov };
  const opened = Z.photo.open();
  if (!opened) return { opened };
  await kit.sleep(700);
  const state = Z.state();
  const c = camera.position;
  const p = rover.position;
  const away = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z);
  const angle = kit.between([p.x - c.x, p.y - c.y, p.z - c.z], gaze);
  const during = { seated: d.seated, stateSeated: state.seated, why: d.why, dataSeat: document.querySelector('.ui').getAttribute('data-seat') };
  Z.photo.close();
  const after = { p: camera.position.toArray(), q: camera.quaternion.toArray() };
  const moved = Math.max(...before.p.map((v, i) => Math.abs(v - after.p[i])), ...before.q.map((v, i) => Math.abs(v - after.q[i])));
  const back = await kit.until(() => d.seated, 2000);
  return { opened, away, angle, during, moved, back };
}

/** Check 24: a teleport. */
async function pageTeleport({ zone }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  await kit.reseat();
  d.look(1.2, 0.3);
  await kit.sleep(400);
  await Z.teleport(zone);
  await kit.frames(2);
  return { seated: d.seated, gaze: { ...d.gaze }, blend: d.blend, crest: d.crest, lens: d.lens };
}

/** Check 25: the fall into the black hole, from the seat. */
async function pageFall({ ms }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const wrong = await kit.go('blackhole');
  if (wrong) return { error: wrong };
  await kit.until(() => Z.systems['blackhole:hole'] && Z.systems['blackhole:hole'].debug, 40000);
  const hole = Z.systems['blackhole:hole'] ? Z.systems['blackhole:hole'].debug : null;
  if (!hole || !hole.play) return { error: 'the hole has no debug.play()' };
  await kit.reseat();
  const played = hole.play();
  const seen = { played, frames: 0, falling: 0, unseated: {}, scripted: 0, up: -Infinity, down: Infinity, beats: [] };
  await kit.watch(ms, () => {
    seen.frames++;
    const fall = hole.fall;
    if (!fall || !fall.playing) return seen.falling > 30;
    seen.falling++;
    if (seen.beats[seen.beats.length - 1] !== fall.beat) seen.beats.push(fall.beat);
    if (Z.ctx.cameraRig.scripted) seen.scripted++;
    // (Put away, the rover has no picture to give; at the lip the last second is the chase view's.)
    if (rover.stowed || d.why === 'awash') return false;
    if (!d.seated) {
      const key = `${fall.beat}:${d.why}`;
      seen.unseated[key] = (seen.unseated[key] ?? 0) + 1;
      return false;
    }
    const pitch = d.gaze.pitch;
    if (fall.beat === 'horizon') seen.up = Math.max(seen.up, pitch);
    if (fall.beat === 'lattice') seen.down = Math.min(seen.down, pitch);
    return false;
  });
  return seen;
}

/** Check 25: under a ceiling of the tesseract, Rise held. */
async function pageCeiling({ ms }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const camera = Z.ctx.camera;
  const tess = Z.systems['blackhole:tesseract'] ? Z.systems['blackhole:tesseract'].debug : null;
  if (!tess || !tess.enter) return { error: 'the tesseract has no debug.enter()' };
  if (!tess.inside) await tess.enter();
  await kit.until(() => rover.weightless === true, 8000);
  await kit.reseat();
  const up = { x: 0, y: 1, z: 0 };
  const seen = { frames: 0, ducked: false, duckedAt: null, over: 0, ball: d.ball, top: -Infinity };
  kit.drive({ hop: true });
  await kit.watch(ms, () => {
    seen.frames++;
    const head = d.head;
    const hit = Z.ctx.physics.castRay({ x: head.x, y: head.y, z: head.z }, up, 12, rover.body);
    if (!seen.ducked && d.why === 'ducked') {
      seen.ducked = true;
      seen.duckedAt = hit ? hit.distance : null;
    }
    // The ceiling's face over the rover, and the lens under it.
    const roof = Z.ctx.physics.castRay({ x: rover.position.x, y: rover.position.y, z: rover.position.z }, up, 14, rover.body);
    if (roof && camera.position.y > roof.point.y) seen.over++;
    seen.top = Math.max(seen.top, rover.position.y);
    return false;
  });
  kit.free();
  return seen;
}

/** Check 26: aboard a ship, on its bridge (or in the lander's cabin). */
async function pageAboard({ ship, world }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const f = Z.systems.flight ? Z.systems.flight.debug : null;
  if (!f || !f.board) return { error: 'the flight has no debug.board()' };
  const wrong = await kit.go(world);
  if (wrong) return { error: wrong };
  const went = f.board(ship);
  if (!went) return { error: `no ${ship} to board on ${world} (rocket=3 stands it there)` };
  await kit.sleep(2500);
  await kit.reseat();
  await kit.sleep(1500);
  const rest = Z.ctx.cameraRig.rest;
  return { seated: d.seated, why: d.why, pitch: d.gaze.pitch, clearance: d.clearance(), ball: d.ball, rest: { pitch: rest.pitch, distance: rest.distance, fov: rest.fov, lift: rest.lift }, aboard: Z.ctx.flight.aboard };
}

/** Check 26: the helm. Begins a trip and takes the helm; the rest is asked step by step from outside the page. */
async function pageHelm({ to }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const f = Z.systems.flight.debug;
  f.fly(to);
  await kit.until(() => Z.ctx.flight.phase !== null, 8000);
  f.takeHelm(true);
  const got = await kit.until(() => Z.ctx.flight.helm && Z.ctx.cameraRig.subject !== null, 8000);
  await kit.sleep(1500);
  return { helm: Z.ctx.flight.helm, outside: got, ...kit.read() };
}

/** Check 26: watch the helm's switch: the hand-over's first length, whether the seat stood down, the lens while it is held. */
async function pageSwitch({ ms, want }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rig = Z.ctx.cameraRig;
  const stoodDown = () => d.counts.thrown + d.counts.ducks + d.counts.awash;
  const stood = stoodDown();
  // (`handOver` and `stood`, not `blend` and `thrown`: `kit.read()` is spread over this below,
  // and its `blend` is what is left of the hand-over when the watch ENDS.)
  const seen = { frames: 0, handOver: 0, lensMax: 0, lensEarly: 0, seatedAt: -1, subjectAt: -1, zoomMax: 0 };
  const from = performance.now();
  let was = rig.subject !== null;
  let seatedWas = d.seated;
  let frameAt = from;
  await kit.watch(ms, () => {
    seen.frames++;
    const now = performance.now() - from;
    const subject = rig.subject !== null;
    // The hand-over a change of subject begins: how long it is. What is left of it after its
    // first frame, and that frame (the game steps a frame by 0.1 s at the most).
    if (subject !== was && seen.handOver === 0) seen.handOver = d.blend + Math.min(0.1, Math.max(0, (now + from - frameAt) / 1000));
    frameAt = now + from;
    was = subject;
    if (subject && seen.subjectAt < 0) seen.subjectAt = now;
    if (d.seated && !seatedWas && seen.seatedAt < 0) seen.seatedAt = now;
    seatedWas = d.seated;
    seen.zoomMax = Math.max(seen.zoomMax, rig.zoom);
    if (d.seated) {
      seen.lensMax = Math.max(seen.lensMax, d.lens);
      if (seen.seatedAt >= 0 && now - seen.seatedAt < 400) seen.lensEarly = Math.max(seen.lensEarly, d.lens);
    }
    return want === 'subject' ? subject && now > 600 : d.seated && seen.seatedAt >= 0 && now - seen.seatedAt > 700;
  });
  return { ...kit.read(), ...seen, stood: stoodDown() - stood };
}

/** The runs that are played at the bumper: the chase view, the notice, the key that brings the seat back. */
async function pageRun({ id, zone, world }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const activities = Z.ctx.activities;
  if (!Z.state().zones.includes(zone)) return { error: `no place "${zone}"` };
  if (world && !(await Z.load(world))) return { error: `${world} did not load` };
  await Z.teleport(zone);
  await kit.sleep(3000);
  if (!activities.defs.some((def) => def.id === id)) return { error: `no activity "${id}" is declared` };
  await kit.reseat();
  const tap = kit.tap(['ui:notice']);
  activities.start(id, { countdown: 0 });
  const out = await kit.until(() => !d.seated && d.why === 'run', 2000);
  const why = d.why;
  const running = activities.current ? activities.current.def.id : null;
  await kit.sleep(900);
  const told = tap.log.filter((entry) => entry.payload && typeof entry.payload.text === 'string' && entry.payload.text.startsWith('Chase view for this run')).map((entry) => entry.payload.text);
  // The view key, as the key sends it: the seat back for this run, the choice as it was.
  Z.ctx.events.emit('action:view');
  const back = await kit.until(() => d.seated, 3000);
  const view = d.view;
  const still = activities.current ? activities.current.def.id : null;
  activities.cancel('checked');
  await kit.sleep(600);
  tap.stop();
  return { out, why, running, told, back, view, still, after: d.seated };
}

/** Where a place hints the view's rest: a Mars ship from 62 m south of its pad. */
async function pageShipTop({ world, south }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const f = Z.systems.flight ? Z.systems.flight.debug : null;
  if (!f || !f.anchor) return { error: 'the flight has no debug.anchor()' };
  const wrong = await kit.go(world);
  if (wrong) return { error: wrong };
  const pad = Z.ctx.worlds.current.pad;
  await Z.teleport({ x: pad.x, z: pad.z + south, heading: 0 });
  await kit.reseat();
  kit.drive({ brake: true });
  await kit.sleep(3500);
  const top = f.anchor('liner', 'top');
  const at = kit.project(top.x, top.y, top.z);
  kit.free();
  const rest = Z.ctx.cameraRig.rest;
  return { seated: d.seated, why: d.why, top, at, pitch: d.gaze.pitch, rest: { pitch: rest.pitch, lift: rest.lift, fov: rest.fov, distance: rest.distance } };
}

/** Where a place hints the view's rest: an orbit run at the black hole, the horizon in the picture. */
async function pageOrbit({ ms }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const wrong = await kit.go('blackhole');
  if (wrong) return { error: wrong };
  const site = Z.ctx.worlds.site('blackhole:orbit');
  if (!site) return { error: 'no place "blackhole:orbit"' };
  await site.ensure();
  const orbit = Z.systems['blackhole:orbit'] ? Z.systems['blackhole:orbit'].debug : null;
  if (!orbit || !orbit.start) return { error: 'the orbit has no debug.start()' };
  await kit.reseat();
  const started = orbit.start();
  const seen = { started, frames: 0, seated: 0, inPicture: 0, pitchMin: Infinity, pitchMax: -Infinity, why: {} };
  kit.drive({ throttle: 1 });
  await kit.watch(ms, () => {
    if (!Z.ctx.activities.current) return seen.frames > 60;
    seen.frames++;
    if (!d.seated) {
      seen.why[String(d.why)] = (seen.why[String(d.why)] ?? 0) + 1;
      return false;
    }
    seen.seated++;
    const pitch = kit.camPitch();
    seen.pitchMin = Math.min(seen.pitchMin, pitch);
    seen.pitchMax = Math.max(seen.pitchMax, pitch);
    // The horizon is level with the eye: in the picture while the view is pitched by less than half the lens.
    if (Math.abs(pitch) < ((Z.ctx.camera.fov / 2) * Math.PI) / 180) seen.inPicture++;
    return false;
  });
  kit.free();
  if (Z.ctx.activities.current) Z.ctx.activities.cancel('checked');
  return seen;
}

/** Where a place hints the view's rest: the played finale, every light in the picture at rest. */
async function pageFinale({ ms }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const wrong = await kit.go('blackhole');
  if (wrong) return { error: wrong };
  await kit.until(() => Z.systems['blackhole:finale'] && Z.systems['blackhole:finale'].debug, 40000);
  const finale = Z.systems['blackhole:finale'] ? Z.systems['blackhole:finale'].debug : null;
  if (!finale || !finale.play) return { error: 'the finale has no debug.play()' };
  Z.passport.grant('all');
  if (finale.pad) await Z.teleport({ x: finale.pad.x, z: finale.pad.z, heading: finale.pad.heading });
  await kit.reseat();
  kit.drive({ brake: true });
  const played = finale.play();
  // The played finale's ring hangs ROUND the rover (finale.ts: 12 m out, 7.5 m up, turning): no
  // picture that looks ahead has every light in it. What a rest can do is frame the ones that
  // pass ahead: `cut` counts the lights within the picture's width that stand over its top or
  // under its bottom (the most on any frame, and how far: `high`, in half heights of the
  // picture), `top` is how high the highest one IN the picture stands, `inside` the fewest and
  // the most in the picture at once.
  const seen = { played, mode: finale.mode, frames: 0, lights: 0, outside: 0, worst: [], cut: 0, high: 0, top: 0, inside: [Infinity, 0], seated: 0, pitch: null, rest: null };
  await kit.until(() => finale.playing, 5000);
  // At rest: once every light is up and the gaze has come to its hint.
  await kit.watch(ms, () => {
    if (!finale.playing) return seen.frames > 0;
    const lights = finale.lights.filter((light) => light.scale > 0.95);
    if (lights.length < finale.lights.length || !d.seated) return false;
    seen.frames++;
    seen.seated++;
    seen.lights = lights.length;
    seen.pitch = d.gaze.pitch;
    seen.rest = finale.rest;
    const off = lights.map((light) => ({ light, at: kit.project(light.x, light.y, light.z) })).filter(({ at }) => !at.ahead || Math.abs(at.x) > 1 || Math.abs(at.y) > 1);
    // (Judged where the gaze rests ahead: a light behind the rover is never in a picture that looks ahead.)
    if (off.length > seen.outside) {
      seen.outside = off.length;
      seen.worst = off.slice(0, 4).map(({ at }) => ({ x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100, ahead: at.ahead }));
    }
    let cut = 0;
    for (const { at } of off) {
      // Beside the picture or behind the lens: a ring round the rover always has those.
      if (!at.ahead || Math.abs(at.x) > 1) continue;
      cut++;
      seen.high = Math.max(seen.high, Math.abs(at.y));
    }
    seen.cut = Math.max(seen.cut, cut);
    const inside = lights.length - off.length;
    seen.inside[0] = Math.min(seen.inside[0], inside);
    seen.inside[1] = Math.max(seen.inside[1], inside);
    for (const light of lights) {
      const at = kit.project(light.x, light.y, light.z);
      if (at.ahead && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1) seen.top = Math.max(seen.top, at.y);
    }
    // Five seconds and a half of it: the ring turns 0.42 rad a second, so that some seven of
    // the thirteen pass ahead meanwhile, each at its own height. (Or as long as the lights stay.)
    return seen.frames > 330;
  });
  if (finale.playing && finale.leave) finale.leave();
  kit.free();
  return seen;
}

/** Check 29: reduced motion: no flight, no crest, no kick, no bank. */
async function pageCalm() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const rover = Z.ctx.rover;
  const out = { switches: [], fovRest: 0, fovBoost: 0, turn: 0, roll: 0, sway: 0 };
  d.set('chase', { cut: true });
  await kit.frames(10);
  for (let i = 0; i < 4; i++) {
    let blend = 0;
    let crest = 0;
    Z.ctx.events.emit('action:view');
    await kit.watch(900, () => {
      blend = Math.max(blend, d.blend);
      crest = Math.max(crest, d.crest);
    });
    out.switches.push({ view: d.view, seated: d.seated, blend, crest });
  }
  if (d.view !== 'cockpit') Z.ctx.events.emit('action:view');
  await kit.until(() => d.seated, 2000);
  out.fovRest = Z.ctx.camera.fov;
  rover.refillBoost();
  kit.drive({ throttle: 1, steer: 1, boost: true });
  await kit.watch(3000, () => {
    out.fovBoost = Math.max(out.fovBoost, Z.ctx.camera.fov);
    out.turn = Math.max(out.turn, Math.abs(d.gaze.yaw));
    out.roll = Math.max(out.roll, Math.abs(d.tilt.roll));
    out.sway = Math.max(out.sway, Math.abs(d.tilt.swayPitch));
  });
  kit.drive({ brake: true });
  await kit.sleep(1500);
  kit.free();
  return out;
}

/** Check 30: the boxes of the top row and of the tape, as the page lays them out. `readout`: with a standing readout fed meanwhile. */
async function pageRow({ readout }) {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  await kit.reseat();
  await kit.sleep(600);
  let feed = null;
  if (readout) {
    const payload = { id: 'cockpit:check', title: 'Check', cells: [{ label: 'Range', value: '100 m' }], say: 'Check' };
    feed = () => Z.ctx.events.emit('ui:readout', payload);
    kit.hooks.add(feed);
    await kit.sleep(800);
  }
  const box = (selector) => {
    const node = document.querySelector(selector);
    if (!node) return null;
    const style = getComputedStyle(node);
    const r = node.getBoundingClientRect();
    const shown = style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    return { selector, shown, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width };
  };
  const all = (selector) => [...document.querySelectorAll(selector)].map((node, i) => {
    const style = getComputedStyle(node);
    const r = node.getBoundingClientRect();
    return { selector: `${selector}[${i}]`, shown: style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width };
  });
  const out = {
    seated: d.seated,
    dataSeat: document.querySelector('.ui').getAttribute('data-seat'),
    top: document.querySelector('.ui').classList.contains('is-top'),
    buttons: all('.hud-actions > *'),
    id: box('.hud-id'),
    view: box('.hud-view'),
    quality: box('.hud-quality'),
    tape: box('.seat-tape'),
    readout: box('.readout'),
    // What the tape must stand clear of: the HUD's own boxes and the touch controls a visitor sees.
    others: [box('.hud-id'), box('.hud-tel'), box('.hud-map'), box('.hud-hints'), box('.hud-actions'), box('.card'), box('.readout'), box('.run'), ...all('#touch-controls .touch-stick'), ...all('#touch-controls .touch-btn')].filter(Boolean),
  };
  if (feed) kit.hooks.delete(feed);
  return out;
}

/** Check 31: the two buses' gains, from the seat and back out of it. */
async function pageSound() {
  const kit = window.__cockpit;
  const Z = window.__zemanister;
  const d = kit.d();
  const audio = Z.systems.audio ? Z.systems.audio.debug : null;
  if (!audio) return { error: 'the audio has no debug object' };
  // A graph, and a context that runs: before there is one `debug.gains()` answers the mix the
  // graph would start with, whatever the view, and a muted or suspended context is sent nothing.
  const info = () => (typeof audio.info === 'function' ? audio.info() : null);
  const running = await kit.until(() => {
    const now = info();
    return now !== null && now.state === 'running' && !now.muted;
  }, 10000);
  if (!running) {
    const now = info();
    return { error: `no sound to read: the AudioContext is "${now ? now.state : 'not shown'}" (unlocked ${now ? now.unlocked : '?'}, muted ${now ? now.muted : '?'})` };
  }
  // What each bus was last sent (src/audio/audio.ts `debug.gains()`: the trim, the fade and the
  // room together), the trims as they stand, and the room the engine bus makes for the score's
  // bass (`debug.score.room.engine`, 0.5 … 1: 1 with no bass sounding).
  const read = () => {
    const gains = typeof audio.gains === 'function' ? audio.gains() : null;
    const trims = typeof audio.trims === 'function' ? audio.trims() : null;
    if (!gains || !trims || typeof gains.engine !== 'number' || typeof gains.ambience !== 'number' || typeof trims.engine !== 'number' || typeof trims.ambience !== 'number') return null;
    const room = audio.score && audio.score.room && typeof audio.score.room.engine === 'number' ? audio.score.room.engine : 1;
    return { engine: gains.engine, ambience: gains.ambience, trimEngine: trims.engine, trimAmbience: trims.ambience, room, seated: d.seated };
  };
  d.set('chase', { cut: true });
  await kit.sleep(2200);
  const chase = read();
  if (!chase || !(chase.engine > 0) || !(chase.ambience > 0)) return { error: 'the audio shows no engine and ambience gain to read (debug.gains(): is there a graph yet?)' };
  d.set('cockpit');
  await kit.until(() => d.seated, 3000);
  await kit.sleep(2200);
  const seat = read();
  d.set('chase');
  await kit.sleep(3200);
  const back = read();
  if (!seat || !back) return { error: 'the audio stopped showing its gains' };
  return { chase, seat, back };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('cockpit.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`cockpit.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('cockpit.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`cockpit.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`cockpit.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('cockpit.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const deg = (value, digits = 1) => (typeof value === 'number' && Number.isFinite(value) ? `${(value / DEG).toFixed(digits)}°` : String(value));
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
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const checks = [];
const messages = [];
const record = {};
const failures = [];
let exitCode = 0;
/** One expectation: `ok` null is "not judged". */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(38)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};
/** A page function answered `{ error }`: the hook it needs is not there. Reported, not failed. */
const missing = (group, name, got) => {
  if (!got || !got.error) return false;
  add(group, name, null, `not judged: ${got.error}`);
  return true;
};

console.log('[cockpit] Headless Chrome has no real GPU, and the pad of check 13 is a stand-in the page is handed: what is judged is where the lens is, what it cuts, what is said and kept.');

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
 * A page. `opts.context`: in that context (its storage), else in one of its own. `opts.size`:
 * `[width, height]`; `opts.touch`: a touch device of that size; `opts.start` false: the start
 * screen is left up (no autostart).
 */
async function open(params = {}, opts = {}) {
  const [width, height] = opts.size ?? [viewWidth, viewHeight];
  const context =
    opts.context ??
    (await browser.newContext(opts.touch ? { viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width, height }, deviceScaleFactor: 1 }));
  if (!opts.context) await context.addInitScript(installKit);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  if (opts.start !== false) url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  url.searchParams.set('rocket', '3');
  url.searchParams.set('companion', '0');
  // (A shower can throw the rover of a check that stands two minutes on the Moon, and the seed's offer is in focus wherever a rover rests on soil.)
  url.searchParams.set('meteors', '0');
  url.searchParams.set('mark', '0');
  for (const [key, value] of Object.entries(params)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The seat's debug on the page and, unless `started` is false, the rover arrived: or the script has failed. */
async function settle(page, started = true) {
  const got = await within(page.evaluate(pageSettle, { ms: timeout, started }), timeout + 20000, 'the page settling');
  if (got.error) throw new Error(got.error);
}

/** What a page leaves behind: check 32's `failures`, kept for the end. */
async function done(page, group, context) {
  try {
    const left = await page.evaluate(() => [...window.__zemanister.failures]);
    for (const failure of left) failures.push(`${group}: ${failure}`);
  } catch {
    // (The page is gone: a UI disposed on purpose, or a crash the checks have already said.)
  }
  if (context) await context.close();
}

const read = (page) => page.evaluate(() => window.__cockpit.read());
const untilSeated = (page, want, ms = 4000, settled = true) => within(page.evaluate(pageUntilSeated, { want, ms, settled }), ms + 20000, 'waiting for the seat');
/** Turn the wheel over the picture: `total` pixels in events of at most 300 (the page takes no more than 400 of one). */
async function wheel(page, total) {
  await page.mouse.move(viewWidth / 2, viewHeight / 2);
  const step = total < 0 ? -300 : 300;
  for (let turned = 0; Math.abs(turned) < Math.abs(total); turned += step) {
    await page.mouse.wheel(0, step);
    await pause(40);
  }
}
/** Nothing of the rover in the picture, of the poses that were judged. */
function judgePoses(group, label, got) {
  record[`poses ${label}`] = got;
  add(group, `10 ${label}: nothing cut`, got.cut.length === 0 && got.judged > 0, got.cut.length === 0 ? `${got.judged} poses judged at a lens of ${num(got.judgedAt, 0)}° (${got.skipped} not judged: the seat was stood down); the guard lifted the pitch by ${deg(got.guard)} at the most` : `the near plane cuts the rover at ${got.cut.slice(0, 8).map((pose) => `yaw ${pose.yaw} pitch ${pose.pitch} (drawn ${num(pose.drawn, 0)})`).join('; ')}${got.cut.length > 8 ? ` and ${got.cut.length - 8} more` : ''}`);
}

try {
  /* ----------------------------------------------------------------- choice */
  if (only.includes('choice')) {
    console.log('\nchoice (checks 1 to 5)');
    const { context, page } = await open();
    await settle(page);
    const fresh = await read(page);
    record.fresh = fresh;
    add('choice', '1 fresh storage', fresh.view === 'chase' && fresh.seated === false && (fresh.stateView === undefined || fresh.stateView === 'chase'), `view ${fresh.view}, seated ${fresh.seated}, state().view ${fresh.stateView === undefined ? 'not there yet (the wiring)' : fresh.stateView}, kept ${fresh.stored}`);

    await page.evaluate(() => {
      window.__tap = window.__cockpit.tap(['view:change']);
    });
    await page.keyboard.press('KeyV');
    const seated = await untilSeated(page, true, 4000);
    const heard = await page.evaluate(() => window.__tap.log.map((entry) => entry.payload));
    record.pressed = { seated, heard };
    add('choice', '2 V: in the seat', seated.ok && seated.why === null && seated.blend === 0 && seated.crest === 0, `seated ${seated.seated} after ${num(seated.waited / 1000, 2)} s, why ${seated.why}, blend ${num(seated.blend)}, crest ${num(seated.crest)}`);
    add('choice', '2 one view:change', heard.length === 1 && heard[0].view === 'cockpit' && heard[0].seated === true, JSON.stringify(heard));
    add('choice', '2 kept', typeof seated.stored === 'string' && seated.stored.includes('cockpit'), `${STORE} holds ${seated.stored}`);
    add('choice', '2 the page says so', seated.dataSeat === 'on' && seated.pressed === 'true', seated.pressed === null ? `no .hud-view on the page (the wiring); .ui[data-seat] ${seated.dataSeat}` : `.ui[data-seat] ${seated.dataSeat}, .hud-view aria-pressed ${seated.pressed}`);
    add('choice', '2 the notice', seated.notice === WORDS.keyboard, `"${seated.notice}"`);

    // 3: a reload with the choice kept: the start pressed, then autostart, then ?seat=0.
    {
      const next = await open({}, { context, start: false });
      await settle(next.page, false);
      await next.page.locator('#boot-start').click({ timeout: 10000 });
      const got = await untilSeated(next.page, true, 12000);
      add('choice', '3 kept, the start pressed', got.ok && got.notice === WORDS.keyboard, `seated ${got.seated} ${num(got.waited / 1000, 1)} s after the start; the notice "${got.notice}"`);
      await done(next.page, 'choice');
      await next.page.close();
    }
    const auto = await open({}, { context });
    await settle(auto.page);
    {
      const got = await read(auto.page);
      const boot = await auto.page.evaluate(() => window.__cockpit.boot);
      const frames = boot.seated < 0 ? -1 : boot.seated - boot.started;
      add('choice', '3 kept, autostart', got.seated && frames >= 0 && frames <= 10 && got.notice === WORDS.keyboard, `seated ${frames} frames after the start; the notice "${got.notice}"`);
    }
    {
      const next = await open({ seat: '0' }, { context });
      await settle(next.page);
      const got = await read(next.page);
      add('choice', '3 ?seat=0', got.view === 'chase' && typeof got.stored === 'string' && got.stored.includes('cockpit'), `view ${got.view}; kept ${got.stored}`);
      await done(next.page, 'choice');
      await next.page.close();
    }

    // 4: the pause menu's View row.
    {
      const before = await read(auto.page);
      await auto.page.keyboard.press('Escape');
      await pause(700);
      const row = auto.page.locator('label:has(input[name="zemanister-view"][value="chase"])');
      if ((await row.count()) === 0) {
        add('choice', '4 the pause menu', null, 'not judged: no View row in the pause menu yet (the wiring)');
        await auto.page.keyboard.press('Escape');
      } else {
        await row.first().click({ timeout: 5000 });
        await pause(400);
        const open4 = await auto.page.evaluate(() => ({ checked: document.querySelector('input[name="zemanister-view"][value="chase"]').checked, notice: window.__cockpit.notice(), up: window.__cockpit.noticeUp(), view: window.__cockpit.d().view }));
        await auto.page.keyboard.press('Escape');
        const got = await untilSeated(auto.page, false, 4000, false);
        await pause(1500);
        const after = await read(auto.page);
        add('choice', '4 the pause menu: Chase', open4.view === 'chase' && open4.checked && got.ok && after.view === 'chase', `view ${after.view}, the radio checked ${open4.checked}, seated ${after.seated}`);
        add('choice', '4 said, not noticed', after.live.includes('Chase view') && open4.notice === before.notice, `the live region: "${after.live}"; the notice while the dialog was open: "${open4.notice}"`);
      }
    }
    await done(auto.page, 'choice', context);

    // 5: a choice the picture cannot follow; then the UI disposed.
    {
      const next = await open();
      await settle(next.page);
      await next.page.evaluate(() => {
        const Z = window.__zemanister;
        const p = Z.ctx.rover.position;
        Z.ctx.cameraRig.setScripted({ position: { x: p.x + 6, y: p.y + 4, z: p.z + 9 }, target: { x: p.x, y: p.y, z: p.z } });
      });
      await pause(300);
      await next.page.keyboard.press('KeyV');
      await pause(900);
      const waits = await read(next.page);
      add('choice', '5 chosen under a shot', waits.view === 'cockpit' && waits.seated === false && waits.why === 'scripted' && waits.notice === WAITS, `view ${waits.view}, seated ${waits.seated}, why ${waits.why}; the notice "${waits.notice}"`);
      await next.page.evaluate(() => window.__zemanister.ctx.cameraRig.setScripted(null));
      const got = await untilSeated(next.page, true, 4000);
      await pause(400);
      const told = await read(next.page);
      add('choice', '5 the shot let go', got.ok && told.notice === WORDS.keyboard, `seated ${got.seated}; the notice "${told.notice}"`);
      const left = await next.page.evaluate(() => {
        const ui = window.__zemanister.systems.ui;
        if (!ui || typeof ui.dispose !== 'function') return null;
        ui.dispose();
        return document.querySelector('[data-seat]') !== null;
      });
      add('choice', '5 the UI disposed', left === null ? null : left === false, left === null ? 'not judged: the interface has no dispose to call' : left ? 'data-seat is still on the page' : 'no data-seat left');
      await next.context.close();
    }
  }

  /* ------------------------------------------------------------------- pose */
  if (only.includes('pose')) {
    console.log('\npose (checks 6 to 9)');
    const { context, page } = await open({ seat: '1' });
    await settle(page);
    const pose = await within(page.evaluate(pagePose), 30000, 'the pose');
    record.pose = pose;
    add('pose', '6 the eye', pose.seated && pose.off <= 0.02, `${num(pose.off * 100, 1)} cm from where the head has it (seated ${pose.seated}${pose.seated ? '' : `, why ${pose.why}`})`);
    add('pose', '6 ahead', pose.angle <= 5 * DEG && Math.abs(pose.pitch - REST_PITCH) <= 0.5 * DEG, `${deg(pose.angle)} off the nose; the gaze ${deg(pose.pitch)}`);
    add('pose', '6 the lens', Math.abs(pose.fov - pose.chaseFov) <= 0.05 && pose.near === 0.2 && pose.ball >= BALL, `${num(pose.fov)}° (the chase view's: ${num(pose.chaseFov)}°), near ${pose.near}, the ball ${num(pose.ball, 3)} m`);

    const rigid = await within(page.evaluate(pageRigid, { seconds: 3 }), 30000, 'the turn');
    record.rigid = rigid;
    add('pose', '7 rigid with the nose', rigid.unseated === 0 && rigid.worst < 0.02, `${num(rigid.worst, 4)} rad at the worst over ${rigid.frames} frames (${rigid.unseated} not seated); the picture rolled ${deg(rigid.roll)} and squatted ${deg(rigid.sway)}`);
    add('pose', '7 into the turn', rigid.yawMin >= -0.002 && rigid.yawMax <= TURN_LOOK + 0.002 && rigid.yawMax > 1 * DEG, `the gaze ${deg(rigid.yawMin)} to ${deg(rigid.yawMax)}`);

    const springs = await within(page.evaluate(pageSprings), 30000, 'the springs');
    record.springs = springs;
    if (!springs.hasSway) add('pose', '8 the springs', null, 'not judged: the rover does not say how it leans yet (`sway`: the wiring)');
    else {
      add('pose', '8 the squat and the dive', springs.squat > 0.03 && springs.dive < -0.02 && springs.swayOff < 1e-6, `${num(springs.squat, 3)} rad back under boost, ${num(springs.dive, 3)} under the brake; off the rover's own by ${num(springs.swayOff, 6)}`);
      add('pose', '8 in the picture', springs.pitchOff <= 0.005, `the camera's pitch less the gaze's, the gimbal's and the sway: ${num(springs.pitchOff, 4)} rad at the worst`);
    }
    add('pose', '8 the eye is the head\'s', springs.eyeOff <= 0.02 && springs.unseated === 0, `${num(springs.eyeOff * 100, 1)} cm from the drawn head's eye at the worst (${springs.unseated} frames not seated)`);

    const slope = await within(page.evaluate(pageSlope, { least: 12 * DEG, across: false }), 60000, 'the slope');
    record.slope = slope;
    if (!slope.found) add('pose', '9 on a slope', null, `not judged: the steepest ground found within the rim is ${deg(slope.slope)}`);
    else {
      add('pose', '9 the pitch follows', Math.abs(slope.tilt - slope.chassis) <= 2 * DEG && slope.unseated === 0, `the view ${deg(slope.tilt)}, the chassis ${deg(slope.chassis)}, on ${deg(slope.slope)} of slope at (${num(slope.at[0], 0)}, ${num(slope.at[1], 0)}); ${slope.unseated} frames not seated`);
      add('pose', '9 over the ground', slope.low >= OVER_GROUND, `the eye ${num(slope.low)} m over the ground at the least`);
    }
    await done(page, 'pose', context);
  }

  /* ------------------------------------------------------------------- look */
  if (only.includes('look')) {
    console.log('\nlook (checks 10 to 13)');
    const { context, page } = await open({ seat: '1' });
    await settle(page);
    const stays = await within(page.evaluate(pageGazeStays), 40000, 'the gaze');
    record.stays = stays;
    add('look', '10 the gaze goes there', Math.abs(stays.put.yaw - 2.0) <= 0.02 && Math.abs(stays.put.pitch - 0.5) <= 0.02, `yaw ${num(stays.put.yaw, 3)}, pitch ${num(stays.put.pitch, 3)} (asked 2.0, 0.5)`);
    add('look', '11 parked, it stays', Math.abs(stays.parked.yaw - stays.before.yaw) < 0.005 && Math.abs(stays.parked.pitch - stays.before.pitch) < 0.005 && stays.lensParked > 1.5, `yaw ${num(stays.before.yaw, 3)} then ${num(stays.parked.yaw, 3)}, pitch ${num(stays.before.pitch, 3)} then ${num(stays.parked.pitch, 3)}, the lens ${num(stays.lensParked)}x`);
    add('look', '11 driven on, back ahead', Math.abs(stays.after.yaw) <= 0.03 && Math.abs(stays.after.pitch - REST_PITCH) <= 0.03 && stays.lens === 1, `yaw ${num(stays.after.yaw, 3)}, pitch ${num(stays.after.pitch, 3)} (rest ${num(REST_PITCH, 3)}) after 5.2 s; the lens ${num(stays.lensThen, 4)}x then, and ${stays.lens} after ${num(stays.lensAfter, 1)} s (from 1.6x: 2.6 s of waiting and 2 a second)`);

    const poses = await within(page.evaluate(pagePoses, { yaws: POSE_YAWS, pitches: POSE_PITCHES, controls: { brake: true, steer: 1 }, refill: false }), 240000, 'the poses');
    judgePoses('look', 'at 42°', poses);
    add('look', '10 the limits', poses.astern !== null && poses.astern >= GAZE_ASTERN - 0.5 * DEG && poses.ahead !== null && Math.abs(poses.ahead - GAZE_DOWN) <= 0.5 * DEG, `astern the gaze goes down to ${deg(poses.astern)}, ahead to ${deg(poses.ahead)}`);

    // 12: the wheel. (Not in the first 0.4 s of a picture from the seat: no zoom-in is taken
    // then, so that the run-on of a wheel that let a ship's outside view go is no long lens
    // on the bridge: src/core/camera/seat.ts LENS_HOLD, and check 26.)
    await page.evaluate(() => window.__cockpit.reseat());
    const base = (await read(page)).fov;
    await pause(700);
    await wheel(page, -600);
    const zoomed = await within(page.evaluate(pageLens, { ms: 1400 }), 20000, 'the lens');
    add('look', '12 the wheel in', zoomed.lens > 1.5 && zoomed.fov < base / 1.4, `the lens ${num(zoomed.lens)}x, ${num(zoomed.fov)}° (at rest ${num(base)}°)`);
    const turning = within(page.evaluate(pageLens, { ms: 2600 }), 20000, 'the lens');
    await wheel(page, 3000);
    const wide = await turning;
    record.lens = { base, zoomed, wide };
    add('look', '12 the wheel out', wide.lens === 1 && wide.fovMax <= base + 0.05 && wide.zoomAfter === 1, `the lens ${wide.lens}, never wider than ${num(wide.fovMax)}°; the rig's own zoom ${wide.zoomAfter}`);

    // 13: the look keys.
    await page.evaluate(() => window.__cockpit.reseat());
    await page.keyboard.down('KeyJ');
    await pause(250);
    await page.keyboard.up('KeyJ');
    await pause(150);
    const turned = await read(page);
    await pause(2000);
    const held = await read(page);
    add('look', '13 J turns it, at a rate', turned.gaze.goalYaw >= 0.3 && turned.gaze.goalYaw <= 0.75, `the gaze's goal ${num(turned.gaze.goalYaw, 3)} rad after a quarter of a second`);
    add('look', '13 and it stays', Math.abs(held.gaze.goalYaw - turned.gaze.goalYaw) < 0.01 && held.gaze.manual, `${num(held.gaze.goalYaw, 3)} two seconds on, the visitor's ${held.gaze.manual}`);
    await page.keyboard.down('KeyK');
    await pause(500);
    await page.keyboard.up('KeyK');
    await pause(300);
    const lowered = await read(page);
    const fell = held.gaze.pitch - lowered.gaze.pitch;
    add('look', '13 K lowers it', fell >= 0.5 && fell <= 0.9 && lowered.gaze.pitch >= lowered.gaze.floor - 0.001, `down by ${num(fell, 3)} rad to ${num(lowered.gaze.pitch, 3)} (the limit there ${num(lowered.gaze.floor, 3)})`);
    await page.evaluate(() => window.__cockpit.drive({ throttle: 0.3, brake: true }));
    await pause(5200);
    const home = await read(page);
    await page.evaluate(() => window.__cockpit.free());
    add('look', '13 driven on, back ahead', Math.abs(home.gaze.yaw) <= 0.03 && Math.abs(home.gaze.pitch - REST_PITCH) <= 0.03, `yaw ${num(home.gaze.yaw, 3)}, pitch ${num(home.gaze.pitch, 3)}`);

    // 13: the glance, with a pad the page is handed (headless Chrome has none to hold).
    const glance = await within(page.evaluate(pageGlance), 30000, 'the glance');
    record.glance = glance;
    if (!missing('look', '13 the glance', glance)) {
      const { rest, full, part, held, up, down, back } = glance;
      const seated = full.seated && part.seated && up.seated && down.seated && back.seated;
      // (The stick's own shaping is the input's: what is judged is that the gaze stands where `input.look` points.)
      const side = Math.abs(full.yaw + full.lookX * GLANCE_YAW) <= 0.03 && full.lookX > 0.99 && Math.abs(part.yaw + part.lookX * GLANCE_YAW) <= 0.03 && part.lookX > 0.1 && part.lookX < 0.9 && Math.abs(held.yaw - part.yaw) <= 0.01;
      const high = Math.abs(up.pitch - Math.min(rest.pitch + GAZE_UP, GAZE_UP)) <= 0.03;
      const low = Math.abs(down.pitch - GAZE_DOWN) <= 0.03 && down.pitch >= down.floor - 0.001;
      const home2 = Math.abs(back.yaw - rest.yaw) <= 0.03 && Math.abs(back.pitch - rest.pitch) <= 0.03;
      // A glance is no drag: the gaze's own goal never moves and is never the visitor's.
      const own = [full, part, held, up, down, back].every((at) => !at.manual && Math.abs(at.goalYaw - rest.goalYaw) <= 1e-6 && Math.abs(at.goalPitch - rest.goalPitch) <= 1e-6);
      add('look', '13 the glance', seated && side && high && low && home2 && own, `the stick full right: ${deg(full.yaw)}; part-way (${num(part.lookX)} of it): ${deg(part.yaw)}, and ${deg(held.yaw)} held; up: ${deg(up.pitch)}; down: ${deg(down.pitch)} (the limit there ${deg(down.floor)}); let go: ${deg(back.yaw)} / ${deg(back.pitch)} (at rest ${deg(rest.yaw)} / ${deg(rest.pitch)}); the gaze's own goal ${own ? 'never moved' : 'MOVED'}; the device in hand: ${glance.device}${seated ? '' : '; NOT seated throughout'}`);
    }

    // 10, across a slope: where the guard may act.
    const across = await within(page.evaluate(pageSlope, { least: 12 * DEG, across: true }), 60000, 'the slope');
    if (!across.found) add('look', '10 across a slope', null, `not judged: the steepest ground found within the rim is ${deg(across.slope)}`);
    else judgePoses('look', `across ${deg(across.slope, 0)}`, await within(page.evaluate(pagePoses, { yaws: POSE_YAWS, pitches: POSE_PITCHES, controls: { brake: true, steer: 1 }, refill: false }), 240000, 'the poses'));

    // 13: the keys on the weightless chase view.
    const inside = await within(page.evaluate(pageTesseract), 120000, 'the tesseract');
    if (!missing('look', '13 keys, weightless', inside)) {
      await page.keyboard.down('KeyJ');
      await pause(500);
      await page.keyboard.up('KeyJ');
      await pause(400);
      const yaw = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
      const swung = Math.abs(yaw - inside.yaw) % (Math.PI * 2);
      add('look', '13 keys, weightless', inside.weightless && !inside.seated && Math.min(swung, Math.PI * 2 - swung) > 0.5, `the chase view turned ${num(Math.min(swung, Math.PI * 2 - swung), 2)} rad on J held half a second (weightless ${inside.weightless})`);
    }
    await done(page, 'look', context);

    // 10 at the other lenses: ?seatfov=49; a phone; a phone with boost held.
    for (const lens of [
      { label: 'at 49°', params: { seat: '1', seatfov: '49' }, opts: {}, controls: { brake: true, steer: 1 }, refill: false, fov: 49 },
      { label: 'on a phone, 60°', params: { seat: '1' }, opts: { size: [390, 844], touch: true }, controls: { brake: true, steer: 1 }, refill: false, fov: 60 },
      // (Boost held and refilled in a full-lock circle, for the squat and the roll of it; the
      // circle holds about 5 m/s and the kick is whole from 12, so the rectangle judged is that
      // of the widest picture itself: the resting 60 degrees and the whole kick.)
      { label: 'on a phone with boost, 67°', params: { seat: '1' }, opts: { size: [390, 844], touch: true }, controls: { throttle: 1, steer: 1, boost: true }, refill: true, fov: 67, kick: KICK },
    ]) {
      const other = await open(lens.params, lens.opts);
      await settle(other.page);
      const got = await within(other.page.evaluate(pagePoses, { yaws: POSE_YAWS, pitches: POSE_PITCHES, controls: lens.controls, refill: lens.refill, kick: lens.kick ?? 0 }), 300000, 'the poses');
      judgePoses('look', lens.label, got);
      add('look', `10 ${lens.label}: the lens`, got.judgedAt >= lens.fov - 0.5, lens.kick ? `judged at ${num(got.judgedAt, 1)}° (${num(got.base, 1)}° at rest and the boost's whole kick of ${lens.kick}°); as drawn ${num(got.fov, 1)}° at the widest, at up to ${num(got.speed, 1)} m/s in the circle` : `${num(got.judgedAt, 1)}° at the widest`);
      await done(other.page, 'look', other.context);
    }
  }

  /* ------------------------------------------------------------------- head */
  if (only.includes('head')) {
    console.log("\nhead (checks 14 to 18: the head's place)");
    const { context, page } = await open({ seat: '1' });
    await settle(page);

    const slab = await within(page.evaluate(pageSlab), 30000, 'the slab');
    record.slab = slab;
    add('head', '14 a slab over the head', slab.outAfter >= 0 && slab.outAfter <= 3 && slab.why === 'ducked' && slab.ducks === 1 && slab.insideSeated === 0 && slab.seatedAfter === 0 && slab.sweep < NECK_GIVE, `out after ${slab.outAfter} frames (${slab.why}), ${slab.ducks} stand-down counted; a picture of the seat's from inside the slab on ${slab.insideSeated} frames, the seat back under it on ${slab.seatedAfter}, the neck's sweep ${num(slab.sweep, 2)} of the way at the most; stood down, the chase view's lens was in the slab's box on ${slab.inside} of ${slab.frames} frames (reported: the slab is 0.34 m over that view's pivot, where its pull-in stops at 1.2 m)`);
    add('head', '14 and back', slab.back >= 0 && slab.back <= 1500 && slab.whyAfter === null, `seated again ${num(slab.back / 1000, 2)} s after it was taken away`);

    const beam = await within(page.evaluate(pageBeam), 40000, 'the beam');
    record.beam = beam;
    // Judged on the frames whose picture is the seat's: that is the lens this view keeps out of
    // things. Stood down, the lens is the chase view's, and that view comes in THROUGH whatever
    // gets between it and the rover, by its own long-standing rule (src/core/camera.ts,
    // CLIP_ESCAPE_RATE: "while the lens is still on the far side of whatever blocks the view"),
    // and stops 1.2 m from its pivot under a thing as low as this beam: reported beside it.
    add('head', '15 a beam met under way', beam.ducked && beam.seatedFrames > 0 && beam.nearSeated >= 0.25, `ducked ${beam.ducked} at up to ${num(beam.speed, 1)} m/s; the lens ${num(beam.nearSeated)} m from the beam at the nearest on the ${beam.seatedFrames} frames whose picture was the seat's; stood down, the chase view's lens ${num(beam.near)} m from it at the nearest, and within 0.25 m on ${beam.nearFrames} frames (reported: it comes in past what gets between it and the rover)`);
    add('head', '15 and back', beam.back >= 0 && beam.back <= 1500, beam.pastAt < 0 ? 'the head never came half a metre past the beam' : `seated again ${num(beam.back / 1000, 2)} s after the head was half a metre past it`);

    const rock = await within(page.evaluate(pageRock, { run: 3 }), 30000, 'the rock');
    record.rock = rock;
    add('head', '16 a ball of rock', rock.seatedFirst && rock.seatedFrames > 0 && rock.near >= 3.25 && rock.ducked && rock.clearance >= rock.ball - 0.01 && rock.neck >= NECK_GIVE, `met from 3 m off at up to ${num(rock.speed, 1)} m/s: the lens ${num(rock.near)} m from its middle at the nearest on any frame (its face is at 3); on the ${rock.seatedFrames} seated frames ${num(rock.clearance)} m clear (the ball ${num(rock.ball, 3)}) and at ${num(rock.neck, 3)} of the neck; ducked ${rock.ducked}${rock.ducked ? ` with the eye ${num(rock.duckedAt)} m from its face` : ''}, which the head then came ${num(rock.reach)} m to (under 0: in the bulge)`);

    const crate = await within(page.evaluate(pageCrate), 40000, 'the crate');
    record.crate = crate;
    add('head', '17 a crate adrift', crate.duckedAt >= crate.ball - 0.05 && crate.inside === 0, crate.duckedAt < 0 ? 'the seat never stood down for it' : `stood down with the crate ${num(crate.duckedAt)} m from the head (the ball ${num(crate.ball, 3)}); the lens in the crate on ${crate.inside} frames`);
    add('head', '17 and back', crate.back >= 0 && crate.back <= 1500, crate.passedAt < 0 ? 'the crate never passed the head' : `seated again ${num(crate.back / 1000, 2)} s after it had passed`);

    const wall = await within(page.evaluate(pageWall), 30000, 'the wall');
    record.wall = wall;
    add('head', '18 nose-on to a wall', wall.unseated === 0 && wall.clearance >= wall.ball - 0.01, `seated on ${wall.frames - wall.unseated} of ${wall.frames} frames${wall.unseated ? ` (out: ${wall.why})` : ''}; ${num(wall.clearance)} m clear at the least (the ball ${num(wall.ball, 3)}), ${num(wall.neck, 3)} of the neck; met at ${num(wall.speed, 1)} m/s (reported)`);
    await done(page, 'head', context);
  }

  /* ------------------------------------------------------------------ water */
  if (only.includes('water')) {
    console.log('\nwater (check 19)');
    const { context, page } = await open({ seat: '1' });
    await settle(page);
    const lake = await within(page.evaluate(pageLake, { zone: 'lake' }), 60000, 'the lake');
    record.lake = lake;
    if (!missing('water', '19 the lake', lake)) {
      add('water', '19 the lake', lake.lift <= AWASH + 1e-6 && (lake.wet === 0 || lake.low >= OVER_WATER), `the eye moved ${num(lake.lift)} m at the most; over water on ${lake.wet} seated frames, ${lake.wet ? num(lake.low) : '-'} m over it at the least; out: ${JSON.stringify(lake.out)}`);
    }
    const wave = await within(page.evaluate(pageWave, { ms: 45000 }), 140000, 'the wave');
    record.wave = wave;
    if (!missing('water', '19 the wave', wave)) {
      const outs = Object.keys(wave.out).length;
      add('water', '19 the wave: the eye', wave.started && wave.seatedFirst && wave.seated > 0 && wave.lift <= AWASH + 1e-6 && wave.apart <= 0.31, `called ${wave.started}, seated as it was ${wave.seatedFirst}; on ${wave.seated} seated frames of ${wave.frames} the eye moved ${num(wave.lift)} m at the most and stood ${num(wave.apart)} m from the head's at the most`);
      // The rule: never a picture from the seat with the lifted sea over the eye by more than the
      // eye follows. Whether the sea ever stands there is the wave's and the rover's to say (the
      // wall heaves a rover up with it: src/worlds/earth/pack/wave/force.ts): where it never
      // does, the rule had nothing to do, and that is said and not judged.
      add('water', '19 the wave: awash', wave.under === 0 ? null : wave.seatedUnder === 0, wave.under === 0 ? `not judged: the lifted sea never stood more than the 0.3 m the eye follows over where the eye would be (${num(wave.overMost)} m at the most): the rover rode it; out meanwhile: ${JSON.stringify(wave.out)}` : `the lifted sea stood over where the eye would be, by more than the eye follows, on ${wave.under} frames (by ${num(wave.overMost)} m at the most): the picture was the seat's on ${wave.seatedUnder} of them; awash on ${wave.awash} frames; out: ${JSON.stringify(wave.out)}`);
      add('water', '19 the wave: over it', Number.isFinite(wave.low) ? wave.low >= OVER_WATER : null, Number.isFinite(wave.low) ? `the lens ${num(wave.low)} m over the lifted sea at the least, seat or chase` : 'not judged: the lens never stood over the sea');
      add('water', '19 the wave: and back', outs === 0 ? null : !wave.stillOut && wave.back >= 0 && wave.back <= 2000, outs === 0 ? 'not judged: the seat kept the picture through the whole wave' : wave.stillOut ? `not seated again after it (out: ${JSON.stringify(wave.out)})` : `seated again ${num(wave.back / 1000, 2)} s, at the longest of ${wave.returns} times, after the last frame that held it out (${wave.backFrom})`);
    }
    await done(page, 'water', context);
  }

  /* ------------------------------------------------------------------ inout */
  if (only.includes('inout')) {
    console.log('\ninout (check 20: in over the head, out over the head)');
    const judgeFlight = (label, got, to) => {
      record[`flight ${label}`] = got;
      const landed = to === 'cockpit' ? got.seated && got.crest === 0 : !got.seated;
      add('inout', `20 ${label}`, landed && got.cut === 0 && got.inHead === 0 && got.flown && (to !== 'cockpit' || !got.crestEarly), `${got.frames} frames at ${num(got.speed, 1)} m/s: the near plane cut the rover on ${got.cut}, the lens was in the head on ${got.inHead}; flown ${got.flown} (${num(got.blend)} s), the crest ${num(got.crestHigh)} at the most${got.crestEarly ? ', and coming down before the flight was over' : ''}; seated ${got.seated}${Object.keys(got.why).length ? `, out meanwhile: ${JSON.stringify(got.why)}` : ''}`);
    };
    {
      const { context, page } = await open({ seat: '0' });
      await settle(page);
      await page.evaluate(() => window.__cockpit.drive({ brake: true }));
      judgeFlight('in, at rest', await within(page.evaluate(pageFlight, { to: 'cockpit' }), 30000, 'the flight'), 'cockpit');
      judgeFlight('out, at rest', await within(page.evaluate(pageFlight, { to: 'chase' }), 30000, 'the flight'), 'chase');
      // From the front: the chase view dragged half way round first.
      await page.mouse.move(300, viewHeight / 2);
      await page.mouse.down();
      await page.mouse.move(1000, viewHeight / 2, { steps: 14 });
      await page.mouse.up();
      await pause(700);
      judgeFlight('in, from the front', await within(page.evaluate(pageFlight, { to: 'cockpit' }), 30000, 'the flight'), 'cockpit');
      judgeFlight('out again', await within(page.evaluate(pageFlight, { to: 'chase' }), 30000, 'the flight'), 'chase');
      // Under way.
      await page.evaluate(() => window.__cockpit.free());
      judgeFlight('in, under way', await within(page.evaluate(pageFlight, { to: 'cockpit', controls: { throttle: 1, boost: true }, wait: { speed: 15, ms: 4000 }, refill: true }), 30000, 'the flight'), 'cockpit');
      judgeFlight('out, under way', await within(page.evaluate(pageFlight, { to: 'chase', controls: { throttle: 1, boost: true }, refill: true }), 30000, 'the flight'), 'chase');
      await page.evaluate(() => window.__cockpit.drive({ brake: true }));
      await pause(1500);
      await done(page, 'inout', context);
    }
    {
      const { context, page } = await open({ seat: '0' }, { size: [390, 844], touch: true });
      await settle(page);
      judgeFlight('in, a phone with boost', await within(page.evaluate(pageFlight, { to: 'cockpit', controls: { throttle: 1, boost: true }, wait: { speed: 8, ms: 3000 }, refill: true }), 30000, 'the flight'), 'cockpit');
      judgeFlight('out, a phone with boost', await within(page.evaluate(pageFlight, { to: 'chase', controls: { throttle: 1, boost: true }, refill: true }), 30000, 'the flight'), 'chase');
      await page.evaluate(() => window.__cockpit.drive({ brake: true }));
      await pause(1500);
      await done(page, 'inout', context);
    }
  }

  /* ------------------------------------------------------------------ modes */
  if (only.includes('modes')) {
    console.log('\nmodes (checks 21 to 25)');
    const { context, page } = await open({ seat: '1' });
    await settle(page);

    const roof = await within(page.evaluate(pageRoof), 40000, 'the roof');
    record.roof = roof;
    add('modes', '21 on its roof', roof.outAfter >= 0 && roof.outAfter <= 500 && roof.why === 'thrown' && roof.low >= OVER_GROUND, `out after ${num(roof.outAfter / 1000, 2)} s (${roof.why}); the lens ${num(roof.low)} m over the ground at the least`);
    add('modes', '21 righted, and back', roof.stood >= 0 && roof.stood <= 4500 && roof.back >= 0 && roof.back <= 1500, roof.stood < 0 ? 'the rover never stood again' : `on its wheels after ${num(roof.stood / 1000, 1)} s, seated again ${num(roof.back / 1000, 2)} s later`);
    // Nothing of the VIEW is put up or spoken for a stand-down and a coming back: every word the
    // view has begins "Cockpit view" or "Chase view" (src/ui/seat.ts, src/ui/index.ts, RUN_NOTICE).
    // A line of somebody else's that comes up in the same seconds is theirs, and is shown here.
    const ofTheView = roof.said.filter((text) => /cockpit view|chase view/i.test(text));
    add('modes', '21 nothing said', ofTheView.length === 0 && roof.changes.every((change) => change.view === 'cockpit'), `of the view: ${ofTheView.length ? JSON.stringify(ofTheView) : 'nothing put up or spoken'}${roof.said.length > ofTheView.length ? `; of others meanwhile: ${JSON.stringify(roof.said.filter((text) => !ofTheView.includes(text)).slice(0, 3))}` : ''}; view:change heard ${JSON.stringify(roof.changes)}`);

    for (const kind of ['scripted', 'subject']) {
      const held = await within(page.evaluate(pageHeld, { kind }), 30000, `the ${kind} view`);
      record[`held ${kind}`] = held;
      add('modes', `22 a ${kind === 'scripted' ? "director's shot" : "subject's view"}`, !held.seated && held.why === kind, `seated ${held.seated}, why ${held.why}`);
      add('modes', `22 ${kind}: the head given back`, held.hasGaze ? held.headYaw !== null && held.headYaw > 0.3 : null, held.hasGaze ? `the head turned ${num(held.headYaw, 2)} rad into a full steer` : 'not judged: the rover has no `setGaze` yet (the wiring): its head is never held');
      add('modes', `22 ${kind}: and back`, held.back && held.framesBack <= 3 && Math.abs(held.gaze.yaw) <= 0.02 && Math.abs(held.gaze.pitch - REST_PITCH) <= 0.02, `seated ${held.framesBack} frames after it let go, the gaze ${deg(held.gaze.yaw)} / ${deg(held.gaze.pitch)}`);
    }

    const photo = await within(page.evaluate(pagePhoto), 30000, 'photo mode');
    record.photo = photo;
    if (!photo.opened) add('modes', '23 photo mode', false, 'photo mode did not open from the seat');
    else {
      add('modes', '23 photo mode pulls back', photo.away >= 12 && photo.away <= 14 && photo.angle <= 15 * DEG, `${num(photo.away, 1)} m from the rover, ${deg(photo.angle)} off the gaze before`);
      add('modes', '23 not seated there', photo.during.seated === false && photo.during.stateSeated !== true, `seated ${photo.during.seated}, state().seated ${photo.during.stateSeated === undefined ? 'not there yet (the wiring)' : photo.during.stateSeated}`);
      add('modes', '23 and exactly back', photo.moved <= 1e-6 && photo.back, `the pose differs by ${photo.moved.toExponential(1)}; seated again ${photo.back}`);
    }

    const moved = await within(page.evaluate(pageTeleport, { zone: 'projects' }), 30000, 'the teleport');
    record.teleport = moved;
    add('modes', '24 a teleport', moved.seated && Math.abs(moved.gaze.yaw) <= 0.02 && Math.abs(moved.gaze.pitch - REST_PITCH) <= 0.02 && moved.blend === 0 && moved.crest === 0 && moved.lens === 1, `seated ${moved.seated}, the gaze ${deg(moved.gaze.yaw)} / ${deg(moved.gaze.pitch)}, blend ${moved.blend}, crest ${moved.crest}`);

    const fall = await within(page.evaluate(pageFall, { ms: 60000 }), 200000, 'the fall');
    record.fall = fall;
    if (!missing('modes', '25 the fall', fall)) {
      const outs = Object.keys(fall.unseated);
      add('modes', '25 the fall, ridden', fall.played && fall.falling > 0 && fall.scripted === 0 && outs.length === 0, `${fall.falling} frames of the fall (${fall.beats.join(' > ')}), a director's shot on ${fall.scripted}; not seated: ${outs.length ? JSON.stringify(fall.unseated) : 'never, but put away or at the lip'}`);
      add('modes', '25 up at the ring', fall.up >= 60 * DEG, `the gaze ${deg(fall.up)} up in 'horizon'`);
      add('modes', '25 down at the lattice', fall.down <= -20 * DEG, `the gaze ${deg(fall.down)} in 'lattice'`);
    }
    const ceiling = await within(page.evaluate(pageCeiling, { ms: 20000 }), 80000, 'the ceiling');
    record.ceiling = ceiling;
    if (!missing('modes', '25 under a ceiling', ceiling)) {
      add('modes', '25 under a ceiling', ceiling.ducked && (ceiling.duckedAt === null || ceiling.duckedAt >= ceiling.ball - 0.05) && ceiling.over === 0, `ducked ${ceiling.ducked} with the ceiling ${ceiling.duckedAt === null ? 'not found over the head' : `${num(ceiling.duckedAt)} m over the head`} (the ball ${num(ceiling.ball, 3)}); the lens over the ceiling's face on ${ceiling.over} frames`);
    }
    await done(page, 'modes', context);
  }

  /* ------------------------------------------------------------------ ships */
  if (only.includes('ships')) {
    console.log('\nships (check 26)');
    const { context, page } = await open({ seat: '1' });
    await settle(page);
    const open1 = await page.evaluate(pageLens, { ms: 200 });
    await wheel(page, 900);
    const still = await page.evaluate(pageLens, { ms: 600 });
    add('ships', '26 a wheel-out in open driving', still.zoomAfter === 1 && open1.zoom === 1, `the rig's own zoom ${still.zoomAfter} (it was ${open1.zoom})`);

    const bridge = await within(page.evaluate(pageAboard, { ship: 'liner', world: 'mars' }), 120000, 'going aboard');
    record.bridge = bridge;
    if (!missing('ships', '26 the bridge', bridge)) {
      add('ships', '26 the bridge', bridge.seated && Math.abs(bridge.pitch - REST_PITCH) <= 1 * DEG && bridge.clearance >= bridge.ball - 0.01, `seated ${bridge.seated}${bridge.seated ? '' : ` (${bridge.why})`}, the gaze ${deg(bridge.pitch)} (the room's hint: ${JSON.stringify(bridge.rest)}), ${num(bridge.clearance)} m clear (the ball ${num(bridge.ball, 3)})`);
      const helm = await within(page.evaluate(pageHelm, { to: 'moon' }), 60000, 'taking the helm');
      record.helm = helm;
      add('ships', '26 the helm, outside', helm.helm && helm.subject === true && helm.seated === false && helm.why === 'subject', `helm ${helm.helm}, the subject's view ${helm.subject}, seated ${helm.seated}, why ${helm.why}`);
      if (helm.helm && helm.subject) {
        // Wheel in: the helm lets its subject go, and the seat has the bridge; no zoom-in for 0.4 s.
        let watching = within(page.evaluate(pageSwitch, { ms: 6000, want: 'seat' }), 30000, 'the switch');
        await wheel(page, -1500);
        const inside = await watching;
        record.helmIn = inside;
        add('ships', '26 the helm, zoomed in', inside.seated && inside.subject === false, `seated ${inside.seated}, the subject's view ${inside.subject}, the zoom ${num(inside.zoom)}`);
        add('ships', '26 no long lens on the bridge', inside.lensEarly <= 1.001, `the lens ${num(inside.lensEarly, 3)}x at the most in the first 0.4 s (the wheel was still turning)`);
        await page.evaluate(() => window.__cockpit.d().zoom(1));
        await pause(600);
        // Wheel out from the seat: back to the outside view, by the helm's own hand-over.
        watching = within(page.evaluate(pageSwitch, { ms: 6000, want: 'subject' }), 30000, 'the switch');
        await wheel(page, 1800);
        const outside = await watching;
        record.helmOut = outside;
        add('ships', '26 a wheel-out from the seat', outside.subject === true && outside.zoomMax > 0.7 && Math.abs(outside.handOver - 0.9) <= 0.05 && outside.stood === 0, `the subject's view ${outside.subject}, the zoom up to ${num(outside.zoomMax)}, the hand-over ${num(outside.handOver)} s long (${num(outside.blend)} s of it left when the watch ended), ${outside.stood} stand-downs counted`);
        // The view key at the helm, as a pad sends it: the bridge, then the outside; the choice stands.
        watching = within(page.evaluate(pageSwitch, { ms: 6000, want: 'seat' }), 30000, 'the switch');
        await page.evaluate(() => window.__zemanister.ctx.events.emit('action:view'));
        const first = await watching;
        watching = within(page.evaluate(pageSwitch, { ms: 6000, want: 'subject' }), 30000, 'the switch');
        await page.evaluate(() => window.__zemanister.ctx.events.emit('action:view'));
        const second = await watching;
        record.helmKey = { first, second };
        add('ships', '26 the view key at the helm', first.seated && first.subject === false && second.subject === true && first.view === 'cockpit' && second.view === 'cockpit', `once: seated ${first.seated}, the subject's view ${first.subject}; twice: the subject's view ${second.subject}; the choice ${second.view}`);
      }
      await page.evaluate(() => window.__zemanister.systems.flight.debug.end());
      await pause(1500);
    }
    await done(page, 'ships', context);
  }

  /* ------------------------------------------------------------------- runs */
  if (only.includes('runs')) {
    console.log('\nruns (the runs that are played at the bumper)');
    const { context, page } = await open({ seat: '1' });
    await settle(page);
    let told = 0;
    for (const run of [
      { id: 'stadium.penalties', zone: 'stadium', world: null },
      { id: 'ceres.hop', zone: 'commons', world: 'ceres' },
    ]) {
      const got = await within(page.evaluate(pageRun, run), 120000, `the run ${run.id}`);
      record[`run ${run.id}`] = got;
      if (missing('runs', run.id, got)) continue;
      told += got.told.length;
      add('runs', `${run.id}: the chase view`, got.out && got.why === 'run' && got.running === run.id, `out ${got.out} (${got.why}) with ${got.running} on`);
      add('runs', `${run.id}: the key brings it back`, got.back && got.view === 'cockpit' && got.still === run.id, `seated ${got.back} on the view key, the choice ${got.view}, the run ${got.still === run.id ? 'still on' : 'gone'}`);
    }
    add('runs', 'one notice a visit', told === 1, `${told} heard${told ? `: "${RUN_NOTICE}"` : ''}`);
    await done(page, 'runs', context);
  }

  /* ------------------------------------------------------------------ rests */
  if (only.includes('rests')) {
    console.log("\nrests (where a place hints the view's rest)");
    const { context, page } = await open({ seat: '1' });
    await settle(page);
    const cabin = await within(page.evaluate(pageAboard, { ship: 'lander', world: 'moon' }), 60000, 'the cabin');
    record.cabin = cabin;
    if (!missing('rests', 'parked in the lander', cabin)) add('rests', 'parked in the lander', cabin.seated && Math.abs(cabin.pitch) <= 6 * DEG, `seated ${cabin.seated}${cabin.seated ? '' : ` (${cabin.why})`}, the gaze ${deg(cabin.pitch)} (the room's hint: ${JSON.stringify(cabin.rest)})`);
    await page.evaluate(() => window.__zemanister.teleport('landing'));
    await pause(1500);

    const top = await within(page.evaluate(pageShipTop, { world: 'mars', south: 62 }), 120000, 'the ship from 62 m');
    record.shipTop = top;
    if (!missing('rests', 'a Mars ship from 62 m', top)) add('rests', 'a Mars ship from 62 m', top.seated && top.at.ahead && Math.abs(top.at.x) <= 1 && Math.abs(top.at.y) <= 1, `seated ${top.seated}; its top at (${num(top.at.x)}, ${num(top.at.y)}) of the picture, the gaze ${deg(top.pitch)} (the port's hint: ${JSON.stringify(top.rest)})`);

    const orbit = await within(page.evaluate(pageOrbit, { ms: 20000 }), 120000, 'the orbit run');
    record.orbit = orbit;
    if (!missing('rests', 'an orbit run', orbit)) add('rests', 'an orbit run: the horizon', orbit.started && orbit.seated > 0 && orbit.inPicture >= orbit.seated * 0.9, `in the picture on ${orbit.inPicture} of ${orbit.seated} seated frames; the view pitched ${deg(orbit.pitchMin)} to ${deg(orbit.pitchMax)}; out: ${JSON.stringify(orbit.why)}`);

    const finale = await within(page.evaluate(pageFinale, { ms: 40000 }), 160000, 'the finale');
    record.finale = finale;
    if (!missing('rests', 'the played finale', finale)) {
      if (finale.mode !== 'played' || finale.frames === 0) add('rests', 'the played finale', null, `not judged: mode ${finale.mode}, played ${finale.played}, ${finale.frames} frames with every light up from the seat`);
      // The plan's check is "every light projects inside the frame at rest", and its remedy "a
      // lift on the finale's own hint: reported". The ring hangs round the rover, so most of it
      // is beside or behind any picture that looks ahead, by any rest; what a lift can remedy is
      // a light that passes ahead and stands over the picture's top. Judged when none does;
      // where one does it is reported, as the plan has it (the hint is finale.ts's, and it is
      // the chase view's rest as well: the owner's eye decides).
      else add('rests', 'the played finale: the lights ahead', finale.cut === 0 && finale.inside[1] > 0 ? true : null, `over ${finale.frames} frames at rest, the gaze ${deg(finale.pitch)} (the finale's hint: ${num(finale.rest, 2)} rad): ${finale.inside[0]} to ${finale.inside[1]} of ${finale.lights} lights in the picture at once, the highest ${num(finale.top)} of its half height up; of those within its width, ${finale.cut} at the most stood outside its height${finale.cut ? ` (to ${num(finale.high)} half heights from its middle: over its top edge; the visor's brim darkens what stands over 0.9 in the middle of the picture and over 0.76 at its corners)` : ''}; the rest stand beside or behind it, as a ring round the rover does${finale.cut ? ". Not judged: the remedy is a lift on the finale's own hint (src/worlds/blackhole/pack/finale.ts `low`), which raises the chase view's look too: reported" : ''}`);
    }
    await done(page, 'rests', context);
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 29: reduced motion)');
    const { context, page } = await open({ seat: '0', motion: 'reduced' });
    await settle(page);
    const calm = await within(page.evaluate(pageCalm), 60000, 'reduced motion');
    record.calm = calm;
    const flown = calm.switches.filter((one) => one.blend > 0 || one.crest > 0);
    add('calm', '29 every switch a cut', flown.length === 0 && calm.switches.length === 4, `${calm.switches.map((one) => `${one.view} ${one.seated ? 'seated' : 'out'} (blend ${num(one.blend)}, crest ${num(one.crest)})`).join('; ')}`);
    add('calm', '29 no kick', Math.abs(calm.fovBoost - calm.fovRest) <= 0.05, `${num(calm.fovRest)}° at rest, ${num(calm.fovBoost)}° under boost`);
    add('calm', '29 level, and dead ahead', calm.turn === 0 && calm.roll === 0 && calm.sway === 0, `the gaze turned ${deg(calm.turn)}, the picture rolled ${deg(calm.roll)} and swayed ${deg(calm.sway)} in a hard turn under boost`);
    const slope = await within(page.evaluate(pageSlope, { least: 12 * DEG, across: true }), 60000, 'the slope');
    if (!slope.found) add('calm', '29 across a slope', null, `not judged: the steepest ground found within the rim is ${deg(slope.slope)}`);
    else add('calm', '29 across a slope', slope.roll === 0, `the picture's roll ${deg(slope.roll)} across ${deg(slope.slope)} of slope`);
    await done(page, 'calm', context);
  }

  /* -------------------------------------------------------------------- row */
  if (only.includes('row')) {
    console.log('\nrow (check 30: the top row with a seventh button)');
    const overlap = (a, b) => a.shown && b.shown && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    for (const size of ROWS) {
      const label = `${size.width} x ${size.height}${size.touch ? ' touch' : ''}`;
      const widths = {};
      for (const seat of ['1', null]) {
        const { context, page } = await open(seat ? { seat } : { seat: '0' }, { size: [size.width, size.height], touch: size.touch });
        await settle(page);
        // (Without the seat's button the row is today's six: the chip's width there is what it must still be.)
        if (!seat) await page.evaluate(() => document.querySelector('.hud-view')?.remove());
        if (!seat) await page.evaluate(() => document.querySelector('.hud').style.setProperty('--hud-tools', String(document.querySelector('.hud-actions').childElementCount)));
        const got = seat ? await within(page.evaluate(pageRow, { readout: false }), 30000, 'the row') : await page.evaluate(() => ({ id: (() => { const node = document.querySelector('.hud-id'); const r = node.getBoundingClientRect(); return getComputedStyle(node).display === 'none' ? 0 : r.width; })() }));
        if (!seat) {
          widths.six = got.id;
          await done(page, 'row', context);
          continue;
        }
        record[`row ${label}`] = got;
        if (got.view === null) {
          add('row', `30 ${label}`, null, 'not judged: no .hud-view on the page yet (the wiring)');
          await done(page, 'row', context);
          break;
        }
        widths.seven = got.id && got.id.shown ? got.id.width : 0;
        const shown = got.buttons.filter((button) => button.shown);
        const clash = [];
        for (let a = 0; a < shown.length; a++) for (let b = a + 1; b < shown.length; b++) if (overlap(shown[a], shown[b])) clash.push(`${shown[a].selector} and ${shown[b].selector}`);
        if (got.id && got.id.shown) for (const button of shown) if (overlap(got.id, button)) clash.push(`the chip and ${button.selector}`);
        const seven = !size.touch && size.width >= 1048;
        add('row', `30 ${label}: the row`, clash.length === 0 && got.view.shown && Boolean(got.quality && got.quality.shown) === seven, `${shown.length} buttons, the view button ${got.view.shown ? 'shown' : 'NOT shown'}, Graphics ${got.quality && got.quality.shown ? 'shown' : 'stepped back'}${clash.length ? `; overlapping: ${clash.join(', ')}` : ''}`);
        const tapes = got.tape && got.tape.shown ? got.others.filter((other) => overlap(got.tape, other)).map((other) => other.selector) : null;
        add('row', `30 ${label}: the tape`, tapes === null ? (got.seated ? false : null) : tapes.length === 0, tapes === null ? (got.seated ? 'the tape is not on the page with the seat on' : 'not judged: not seated') : tapes.length === 0 ? `${num(got.tape.width, 0)} px wide, clear of the HUD's boxes and of the touch controls` : `it overlaps ${tapes.join(', ')}`);
        if (size.width === 1000 && !size.touch) {
          const fed = await within(page.evaluate(pageRow, { readout: true }), 30000, 'the readout');
          add('row', '30 a readout at 1000 px', fed.readout && fed.readout.shown ? Math.abs(fed.readout.width - 272) <= 1 : null, fed.readout && fed.readout.shown ? `${num(fed.readout.width, 0)} px wide` : 'not judged: no standing readout came up on the page');
        }
        await done(page, 'row', context);
      }
      if (widths.seven !== undefined && widths.six !== undefined) add('row', `30 ${label}: the chip`, Math.abs(widths.seven - widths.six) <= 1, `${num(widths.seven, 0)} px wide with the view button, ${num(widths.six, 0)} px with today's six`);
    }
  }

  /* ------------------------------------------------------------------ sound */
  if (only.includes('sound')) {
    console.log('\nsound (check 31)');
    // No `mute` at all in the address: the game is silent wherever the parameter is PRESENT,
    // `?mute=0` too (src/audio/audio.ts: `ctx.params.has('mute')`; src/main.ts the same), and a
    // silent game builds no graph: `debug.gains()` then answers the mix a graph would start with.
    const { context, page } = await open({ seat: '0', mute: null });
    await settle(page);
    await page.mouse.click(viewWidth / 2, viewHeight / 2);
    await pause(800);
    const sound = await within(page.evaluate(pageSound), 60000, 'the sound');
    record.sound = sound;
    if (!missing('sound', '31 from the seat', sound)) {
      // Each bus as a share of its place in the mix: what it was sent over its trim (the motor's
      // over the room it makes for the score's bass as well, which the audio follows in steps of 0.01).
      const share = (at) => ({ engine: at.engine / (at.trimEngine * at.room), bed: at.ambience / at.trimAmbience, slack: 0.01 / at.room });
      const chase = share(sound.chase);
      const seat = share(sound.seat);
      const back = share(sound.back);
      add('sound', '31 from the seat', sound.seat.seated && !sound.chase.seated && Math.abs(chase.engine - 1) <= 0.02 + chase.slack && Math.abs(chase.bed - 1) <= 0.02 && Math.abs(seat.engine - 1.41) <= 0.03 + seat.slack && Math.abs(seat.bed - 0.79) <= 0.02, `the motor's bus ${num(seat.engine)} of its place in the mix (1.41), the bed's ${num(seat.bed)} (0.79); from behind they were ${num(chase.engine)} and ${num(chase.bed)}; the room for the score ${num(sound.seat.room)}`);
      add('sound', '31 and back', !sound.back.seated && Math.abs(back.engine - 1) <= 0.02 + back.slack && Math.abs(back.bed - 1) <= 0.02, `the motor ${num(back.engine, 3)} of its place (1), the bed ${num(back.bed, 3)} (1); sent ${num(sound.back.engine, 3)} and ${num(sound.back.ambience, 3)} (from behind before: ${num(sound.chase.engine, 3)} and ${num(sound.chase.ambience, 3)})`);
    }
    await done(page, 'sound', context);
  }

  /* --------------------------------------------------------------- the end */
  console.log('\nlast (check 32, and the two that are other scripts)');
  const errors = messages.filter((message) => message.includes('[zemanister]') && message.startsWith('[console.error]'));
  const thrown = messages.filter((message) => message.startsWith('[pageerror]'));
  add('last', '32 failures', failures.length === 0, failures.length === 0 ? 'none on any page' : failures.slice(0, 6).join(' | '));
  add('last', '32 the console', errors.length === 0 && thrown.length === 0, errors.length + thrown.length === 0 ? 'no [zemanister] error and nothing thrown' : [...thrown, ...errors].slice(0, 4).join(' | '));
  add('last', '27 the carry', null, `run by hand: node scripts/seam.mjs --url "${baseUrl}${baseUrl.includes('?') ? '&' : '?'}seat=1" --worlds moon,ceres --bearings 0,90,37`);
  add('last', '28 the budgets', null, `run by hand, three times (without ?seat=1, with it, with ?seat=1&seatfov=50): node scripts/perf.mjs --url "..." --worlds moon,wheel,ceres,mars,saturn,blackhole --quality all`);
} catch (error) {
  console.log('[cockpit] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[cockpit] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'cockpit.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, checks, record, messages, failures }));
  console.log(`[cockpit] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[cockpit] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
