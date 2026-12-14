#!/usr/bin/env node
/**
 * Leave your mark: the seed offered on open ground, the planting, what is kept and how it
 * grows, when a planted thing gives way and when it stops the rover, digging up and putting
 * back, what a returning visitor is told, and what all of it costs. What is built and why is
 * written down in src/world/mark.ts; every number is in src/contract/mark.ts (MARK), the
 * keeper is src/core/marks.ts and the plants' part is `rootAt`, `standBy` and `shareMeshes` in
 * src/world/life/plants/layers.ts. This drives `window.__zemanister.systems.mark.debug` (`m`)
 * and FAILS when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/mark.mjs --url "http://localhost:5191/" --out /abs/mark
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * RUN ONCE, AND CORRECTED FROM THAT RUN (134 of 151 passed; the seven that failed were the
 * script's: a reading at the wrong moment, another system's notice counted as this feature's,
 * a wild plant's snap held against the planted one, a small plant looked for beyond where
 * small plants are drawn). The `budget` and `view` groups were written again after it and
 * have NOT been run as they now stand: whoever runs them first should expect to correct the
 * script as well as the game. Every such place says what it found.
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, companion and the parameters a group needs are set here.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       offer, law, firm, tender, many, no, dig, worlds, budget, wild, carry,
 *                       back, store, moved, calm, ui, off, view, ship, places, spurt, others.
 *   --quality <tier>    high | medium | low. Default high. (The Moon's bound on draw calls is
 *                       that tier's: 360, 345, 235.)
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write mark.json (every check and what each group recorded).
 *                       Default: not written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of the
 * build plan's checks of this feature, 1 to 25):
 *   offer   1, 2    the Moon: the rider is in the list; stopped 3.2 m short of open soil the
 *                   offer stands (the card, the prompt spoken, the list unchanged); interact
 *                   plants: one record, tender, at its first share, one notice, the wild cells
 *                   as they were, two draw calls at most; then the page is loaded again: it
 *                   stands at the same spot, and still does from 400 m off. With the offer up
 *                   the Moon's meteors still count the time as free (asked once the 20 s they
 *                   hold after a rover is put down are over).
 *   law     3       the heights by the law at seven ages for a tree and for a small plant,
 *                   200 ages that never fall, and the system's clock against a planting's age.
 *   firm    4, 5    Venus: a sapling gives way and a tree of seven days stops the rover; a size
 *                   that brings a collider is not laid within 8 m of the rover, and a dug-up tree
 *                   is not put back while the rover stands on its spot (of check 10); a sprout
 *                   grows while watched, and not under its own card. Mars: a bottle tree an hour
 *                   old is no trunk, a day old it is.
 *   tender  6       Saturn and Uranus: planted by the offer and driven straight over at boost:
 *                   not snapped (the planted one: a wild one in the way snaps as it must, and
 *                   is told). Mars: a rust thorn two days old snaps, says so once, and
 *                   stands again when the rover is 30 m on.
 *   many    7, 8    five and no sixth, the spacing, and every refusal by its name.
 *   no      9, 22   the offer goes when the rover pulls away, and under a pause (its white
 *                   band sunk on the very call: a paused game is still drawn); three offers
 *                   driven away from make it wait 4 s, six 20 s; another world puts the count
 *                   back to three, a planting to nought; through all of it the list of
 *                   interactables is the same and the rider is at the spot or parked.
 *   dig     10      one press asks, a second within 4 s digs, a third puts it back as it was;
 *                   dug again and left 30 m behind, it is gone and a seed is offered there.
 *   worlds  11      every world: soil within 150 m of its port, a planting, a name for it.
 *   budget  12      the Moon with the lander standing. Every zone's spawn four ways, bare, to
 *                   find the busiest view; five things planted in it from inside the place
 *                   (each drawn, no shadow caster). Then WHAT WAS PLANTED BY ITSELF: every one
 *                   of those views, and each planted thing from open ground 40 m off, counted
 *                   back to back with nothing planted and with the five full grown: the
 *                   difference is held to what BATCH2-PLAN M9 allots (a call for each mesh of
 *                   a planted species that it opened alone; from open ground one more for
 *                   the rings and one in the shadow pass for a mesh that casts; from a place
 *                   no ring and no caster), and the whole frame to the Moon's budget. Last, A
 *                   STRIKE'S DUST BESIDE IT: the same views with a forced strike, REPORTED.
 *   wild    13      the wild plants as they were: the cells' digest through a planting and a
 *                   digging-up; a wild one still bends, one still snaps, a trunk still stops.
 *   carry   14      Ceres: planted 10 m inside the radius, it stands through the carry. The
 *                   Wheel: planted 15 m inside the north end, drawn and ringed in the frame
 *                   before the carry round and in the frame after.
 *   back    15      a store from five days ago: "Welcome back …" 9 to 12 s after the start;
 *                   none after an hour away; not under a pause; "Yours on Venus: …" once.
 *   store   16      bad stores start the game with exactly the valid entries; a store that
 *                   refuses: planted for the visit, and the one notice says so (and none says
 *                   "keeps it" when the garden is empty again later in that visit).
 *   moved   17      a spot on a road and one in a place are moved to clear ground and said;
 *                   a kind the world does not have becomes what its spot grows.
 *   calm    18      reduced motion: one lay at a planting, a ring that does not breathe, the
 *                   rings gone at once on entering a place of the Moon.
 *   ui      19      the passport's Planted panel with nothing and with two; a tap plants.
 *   off     20      ?mark=0: no rider, no offer, nothing stood, the store untouched.
 *   view    21      Earth: five planted cost nothing from behind and from beyond the grow-in
 *                   ring, and at most a call a species and one for the rings from 40 m (each
 *                   view counted back to back, bare and planted).
 *   ship    23      Mars: the rings hang under the world's root, are not drawn from the
 *                   ship's lift on, and what was planted stays with its world through a climb.
 *   places  24      Venus: the rings stay lit in a place. The Moon: they go, and come back.
 *   spurt   25      Venus: sixty seconds after a planting it stands 15 to 23% taller.
 *   others  —       Earth: with the offer up the wave's wait runs on (BATCH2-PLAN, section 6).
 *
 * WHAT IS REPORTED AND NOT FAILED ON. What a meteor strike adds to a view (the meteors' own:
 * BATCH2-PLAN M9 allots a shower one call, and scripts/meteors.mjs, check 11, holds it to the
 * budget); the count itself at the busiest view with five things planted (M9: the budget there
 * is the owner's number; that it is no more than the meshes they opened IS judged); on a tier
 * other than high, every bound on draw calls.
 *
 * WHAT IS NOT DONE HERE, and where it is:
 *   12  `node scripts/perf.mjs --worlds moon,venus,earth --quality all` with nothing planted.
 *   13  `__plantlab.audit()` and `bench()` with `?lifelab=1`, against a run before the change.
 *   14  `node scripts/seam.mjs --worlds ceres --bearings <the bearing this prints>`.
 *   22  the map dialog's tick at a far planted thing, read from the sheet: for the eye. (That
 *       its interactable is in the list from 400 m off is check 2 here.)
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls are counted, GPU time is
 * not. Whether the ring reads as "tended" or as clutter, whether a first-day sprout is seen
 * among the wild plants of each world, whether the ten-minute spurt reads as growth, whether
 * the offer nags before it goes quiet, and anything on a phone or with a pad in the hand is
 * for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no mark system: the wiring is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['offer', 'law', 'firm', 'tender', 'many', 'no', 'dig', 'worlds', 'budget', 'wild', 'carry', 'back', 'store', 'moved', 'calm', 'ui', 'off', 'view', 'ship', 'places', 'spurt', 'others'];
/** MARK of src/contract/mark.ts, as far as this script holds the game to it. */
const MARK = { perWorld: 5, rest: 1.4, restIgnored: 4, restQuiet: 20, ahead: 3.2, days: 14, first: 0.08, sprout: 0.32, spurt: 10, spurtShare: 0.25, over: 1.15, mend: 30, clear: 8, collarFar: 90, welcome: 9 };
const KEY = 'zemanister.mark.v1';
/** The Moon's draw calls from any ground view, by tier (scripts/perf.mjs). */
const MOON_BUDGET = { high: 360, medium: 345, low: 235 };
/**
 * How far from the eye a plant is drawn in its full shape, metres, by tier: LOD (70) x `lodScale()` (1, 0.8, 0.6) of
 * src/world/life/plants/layers.ts. A species with no simple shape (a small plant) is not drawn beyond it, wild or planted.
 */
const PLANT_NEAR = { high: 70, medium: 56, low: 42 };
/**
 * What this feature says: every notice of src/world/mark.ts, by how it begins. "One notice" is one of these: another
 * system's line in the same seconds (the passport's home stamp, 2.4 s into a first visit) is not the feature's.
 */
const OWN = /^(Planted: |Press again to dig up |Dug up\. |Put back: |Put the .+ back first|Back up a little |You drove through your |Welcome back\. |Yours |A place was built where your )/;
/** RING.length of src/contract/ring.ts: the Wheel, once round, metres. */
const RING_LENGTH = 756.25;
/** The ages of check 3, days. */
const AGES = [0, 1 / 1440, 10 / 1440, 1, 7, 14, 30];
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** The law of src/contract/mark.ts, written out again: the share of its full height a plant of `full` metres stands at after `days`. */
function lawShare(full, days) {
  const first = Math.max(MARK.first, Math.min(1, MARK.sprout / full));
  const spurt = Math.min(first, MARK.spurtShare * (1 - first));
  const left = 1 - Math.min(1, (days * 1440) / MARK.spurt);
  const start = first + spurt * (1 - left * left);
  const rest = 1 - Math.min(1, days / MARK.days);
  return start + (1 - start) * (1 - rest * rest);
}

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: a few helpers at `window.__mk`, and every notice from the game's first moment. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const kit = {
    /** Every 'ui:notice' since the game existed: when (performance.now()) and what. */
    notices: [],
    /** When the visit started (performance.now()); -1 until it has. */
    startedAt: -1,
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
    m: () => window.__zemanister.systems.mark.debug,
    /** A world's definition, by id: the one whose centre the lattice has there. */
    world(id) {
      const Z = window.__zemanister;
      for (let x = -4000; x <= 4000; x += 500) {
        for (let z = -4000; z <= 4000; z += 500) {
          const def = Z.ctx.worlds.at(x, z);
          if (def.id === id) return def;
        }
      }
      throw new Error(`no world "${id}" on the lattice`);
    },
    /** The place of the rover's world whose disc holds (x, z), or null. */
    zoneAt(x, z) {
      for (const zone of window.__zemanister.ctx.worlds.current.zones) {
        if (Math.hypot(zone.center[0] - x, zone.center[1] - z) <= zone.radius) return zone.id;
      }
      return null;
    },
    idle() {
      window.__zemanister.drive(HANDS_OFF);
    },
    /** Put the rover down facing `heading` (0: north), hands off. */
    place(x, z, heading = 0) {
      kit.idle();
      window.__zemanister.ctx.rover.teleport(x, z, heading);
    },
    /** The interact key. */
    press() {
      window.__zemanister.ctx.events.emit('action:interact');
    },
    /** The notices since `at` (performance.now()). */
    said: (at) => kit.notices.filter((notice) => notice.at >= at).map((notice) => notice.text),
    /** Everything that stands in the screen reader's region. */
    spoken() {
      const live = document.querySelector('div.sr-only[role="status"][aria-live="polite"]');
      return live ? [...live.children].map((line) => line.textContent).join(' | ') : '';
    },
    stored() {
      try {
        return JSON.parse(window.localStorage.getItem('zemanister.mark.v1') || 'null');
      } catch {
        return null;
      }
    },
    plants: (world) => window.__zemanister.systems[`${world}:plants`],
    /** One species' instances in the meshes now: near and far. */
    kind(world, id) {
      const row = kit.plants(world).stats().species.find((species) => species.id === id);
      return row ? { near: row.near, far: row.far, all: row.near + row.far } : { near: -1, far: -1, all: -1 };
    },
    /**
     * The draw calls of a whole frame over `ms` milliseconds (twelve frames at the least): the
     * `most` of them, which is what a budget is held to, and the `least`, which is what stands
     * there. The sky's shooting star is one call for 0.85 s every 7 to 19 s (world/sky/extras.ts):
     * it never fills 1.2 s. Something of the Moon's places does, though: of 48 views counted
     * bare and then planted, 8 read FEWER calls planted (seven by one, one by two), which
     * nothing planted can do. So one pair of `least` readings may differ by a call or two that
     * is the view's own, either way: `pair` counts a view that reads over again, whole.
     */
    async steady(ms = 1200) {
      const began = performance.now();
      let least = Infinity;
      let most = 0;
      for (let frames = 0; frames < 12 || performance.now() - began < ms; frames++) {
        const calls = (await window.__zemanister.renderStats()).calls;
        least = Math.min(least, calls);
        most = Math.max(most, calls);
      }
      return { least, most };
    },
    /**
     * What planting `spots` costs from where the rover stands, counted back to back so that
     * nothing else has changed in between: the draw calls with nothing planted (`bare`), then
     * with every spot planted and aged two weeks (`planted`); then all of it is dug up again.
     * Beside the two counts, what the plants and the rings say was drawn for it: `opened`, the
     * meshes of the planted species that hold a plant now and held none before (one call each);
     * `casters`, those of them that are a near mesh with its shadow on (one more call, in the
     * shadow pass); `rings`, whether the rings' mesh is drawn (one call); `bands`, `tight`.
     * `grown`: every one stood at its full height when it was counted (a trunk is not laid
     * within 8 m of the rover). Where the planted count is more than those allow, the whole
     * pair is counted again, bare and then planted, three times at the most (`tries`), and the
     * pair that is the least over what it is allowed is the one given: what planting costs is
     * there every time, a call of the view's own that comes and goes (`steady`) is not there
     * three times running. `counts`: every pair as it read, [bare, planted, allowed], so that
     * the report shows it; `planted.most` is the most of every pair, which is what a budget
     * is held to. `still`: the lens had come to rest before the first count (`kit.still`).
     * `error`: a spot that could not be planted from here.
     * One spot is planted and dug up before anything is counted: no seed is offered within 6 m
     * of where the rover stood at the last planting (MARK.again), so the offer's white ring,
     * which would come up under a rover at rest on soil, is in neither count.
     * `arrive`, for a view from which nothing can be planted (a rover afloat, aboard or in a
     * run plants nothing): they are planted where the rover stands now, `arrive` takes it to
     * the view, and there they are counted, dug up (that is never refused) and counted without.
     */
    async pair(world, spots, arrive) {
      const m = kit.m();
      const root = window.__zemanister.ctx.worlds.root(world);
      const species = [...new Set(spots.map((spot) => spot.species))];
      /** Each planted species' instances in its two meshes now, and whether its near mesh casts a shadow. */
      const held = () =>
        species.map((id) => {
          const near = root.getObjectByName(`plants:${id}:near`);
          return { ...kit.kind(world, id), casts: Boolean(near && near.castShadow) };
        });
      /** All of them planted and aged two weeks: '' or why one was not (and none is left). */
      const plant = () => {
        for (const spot of spots) {
          const id = m.plant(spot);
          if (/^[a-z]+:\d+$/.test(id)) continue;
          m.dig('all');
          return `"${spot.species}" could not be planted from here: ${id}`;
        }
        m.age('all', 14);
        return '';
      };
      // The half-second rise, then the look that lays each at the size of its age.
      const grown = () => kit.until(() => m.list().every((entry) => entry.standing && entry.laid >= entry.height * 0.97), 3000);
      /** What was drawn for them, by the meshes with them planted (`now`) and without (`wild`). */
      const tally = (wild, now) => {
        let opened = 0;
        let casters = 0;
        for (let i = 0; i < species.length; i++) {
          if (wild[i].far === 0 && now[i].far > 0) opened++;
          if (wild[i].near === 0 && now[i].near > 0) {
            opened++;
            if (now[i].casts) casters++;
          }
        }
        return { opened, casters };
      };
      const rings = () => {
        const mesh = kit.collars();
        return { rings: Boolean(mesh && mesh.visible), bands: m.state.collars, tight: m.state.tight };
      };
      /** Dug up, and three frames for the meshes to be packed without them. */
      const dig = async () => {
        m.dig('all');
        for (let i = 0; i < 3; i++) await kit.frame();
      };
      const out = { tries: 0 };
      if (arrive) {
        const error = plant();
        if (error) return { ...out, error };
        out.grown = await grown();
        await arrive();
        out.still = await kit.still();
        out.tries = 1;
        const planted = await kit.steady();
        const now = held();
        Object.assign(out, rings());
        await dig();
        const bare = await kit.steady();
        return { ...out, bare, planted, ...tally(held(), now) };
      }
      const first = m.plant(spots[0]);
      await dig();
      if (!/^[a-z]+:\d+$/.test(first)) return { ...out, error: `"${spots[0].species}" could not be planted from here: ${first}` };
      out.still = await kit.still();
      out.counts = [];
      let most = 0;
      let best = Infinity;
      for (;;) {
        out.tries++;
        const bare = await kit.steady();
        const wild = held();
        const error = plant();
        if (error) return { ...out, bare, error };
        const full = await grown();
        const planted = await kit.steady();
        const got = { grown: full, bare, planted, ...tally(wild, held()), ...rings() };
        await dig();
        const allowed = got.opened + got.casters + (got.rings ? 1 : 0);
        const over = planted.least - bare.least - allowed;
        out.counts.push([bare.least, planted.least, allowed]);
        most = Math.max(most, planted.most);
        if (over < best) {
          best = over;
          Object.assign(out, got);
        }
        if (over <= 0 || out.tries >= 3) {
          out.planted = { least: out.planted.least, most };
          return out;
        }
      }
    },
    /** Are two digests of the plants' cells the same, cell for cell, in the cells both hold? */
    sameCells(a, b) {
      let same = 0;
      for (const key of Object.keys(a)) {
        if (!(key in b)) continue;
        if (a[key] !== b[key]) return -1;
        same++;
      }
      return same;
    },
    /**
     * Open soil within `radius` of (x, z), on a 6 m spiral: a spot the offer would stand at
     * (`m.find` asks every rule but "at rest"), with open soil in no place 3.2 m south of it,
     * where the rover stands to be offered it. `want`: only a spot that grows that species.
     * `lane`: also open soil from 4 to 14 m south of it and 2 to 8 m north, for a drive
     * through it northward.
     */
    spot(x, z, radius = 80, want = null, lane = false) {
      const m = kit.m();
      for (let r = 0; r <= radius; r += 6) {
        const count = r === 0 ? 1 : Math.max(6, Math.round((2 * Math.PI * r) / 6));
        for (let n = 0; n < count; n++) {
          const angle = (n / count) * Math.PI * 2;
          const px = x + Math.sin(angle) * r;
          const pz = z - Math.cos(angle) * r;
          const id = m.soil(px, pz);
          if (!id || (want && id !== want)) continue;
          if (!m.soil(px, pz + 3.2) || kit.zoneAt(px, pz + 3.2) || kit.zoneAt(px, pz)) continue;
          if (lane) {
            let open = true;
            for (let d = 4; d <= 14 && open; d += 1.5) open = Boolean(m.soil(px, pz + d)) && !kit.zoneAt(px, pz + d);
            for (let d = 2; d <= 8 && open; d += 1.5) open = Boolean(m.soil(px, pz - d));
            if (!open) continue;
          }
          if (!m.find(px, pz, 0, want || undefined)) continue;
          return { x: px, z: pz, species: id };
        }
      }
      return null;
    },
    /** Stand 3.2 m south of a spot, facing it, and wait for the offer. */
    async offerAt(spot, ms = 12000) {
      kit.place(spot.x, spot.z + 3.2, 0);
      const from = performance.now();
      const ok = await kit.until(() => kit.m().state.rider === 'offer', ms);
      return { ok, seconds: (performance.now() - from) / 1000, why: kit.m().state.why, rest: kit.m().state.rest };
    },
    /** Go to a world's port as the debug API does (the world is loaded first) and wait for its plants. '' or what went wrong. */
    async go(world, ms = 90000) {
      const Z = window.__zemanister;
      kit.idle();
      const def = kit.world(world);
      const port = def.zones.find((zone) => zone.id === def.port) || def.zones[0];
      const went = await Promise.race([Z.teleport(port.id), kit.sleep(ms).then(() => 'timeout')]);
      if (went !== true) return `"${port.id}" could not be reached (${went})`;
      const ok = await kit.until(() => Z.state().world === world && !Z.state().loading && Boolean(Z.systems[`${world}:plants`]), ms);
      if (!ok) return `no "${world}:plants" on ${world}`;
      await kit.sleep(800);
      return '';
    },
    /** Wait until the stream has nothing more to build round the rover, or 8 s. */
    async built() {
      const stream = window.__zemanister.ctx.stream;
      const arrived = performance.now();
      for (let i = 0; i < 20; i++) await kit.frame();
      for (;;) {
        const s = stream.stats();
        if ((s.waiting === 0 && s.sitesWaiting === 0) || performance.now() - arrived > 8000) break;
        await kit.frame();
      }
    },
    /**
     * The lens has stood still for twenty frames: true, or false after `ms`. (An arrival cuts the
     * view to behind the rover, and then whatever hints the view's rest there eases it for a
     * second or two: a count begun in that time is of a picture that is still turning, and
     * what stands at its edges comes and goes.)
     */
    async still(ms = 5000) {
      const camera = window.__zemanister.ctx.camera;
      const began = performance.now();
      let last = null;
      let frames = 0;
      while (frames < 20) {
        if (performance.now() - began > ms) return false;
        await kit.frame();
        const now = [camera.position.x, camera.position.y, camera.position.z, camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w];
        const was = last;
        frames = was !== null && now.every((value, i) => Math.abs(value - was[i]) < 1e-4) ? frames + 1 : 0;
        last = now;
      }
      return true;
    },
    /** The rings' mesh, under whichever world's root it hangs. */
    collars() {
      const Z = window.__zemanister;
      const root = kit.m().state.collarRoot;
      return root ? Z.ctx.worlds.root(root).getObjectByName('mark:collars') || null : null;
    },
    /** The spawn of the rover's world's port. */
    spawn() {
      const def = window.__zemanister.ctx.worlds.current;
      return (def.zones.find((zone) => zone.id === def.port) || def.zones[0]).spawn;
    },
  };
  const hook = () => {
    const Z = window.__zemanister;
    if (!Z || !Z.ctx) {
      raf(hook);
      return;
    }
    Z.ctx.events.on('ui:notice', ({ text }) => kit.notices.push({ at: performance.now(), text }));
    if (Z.ctx.state.started) kit.startedAt = performance.now();
    else Z.ctx.events.on('start', () => (kit.startedAt = performance.now()));
  };
  raf(hook);
  window.__mk = kit;
}

/** Wait until the visit has started on `world` with nothing else in charge and the mark system installed. */
async function pageSettle({ world, ms }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const ok = await K.until(() => {
    const s = Z.state();
    return s.started && s.world === world && !s.transit && !s.cinematic && !s.loading;
  }, ms);
  if (!ok) {
    const s = Z.state();
    return { error: `the rover never stood on ${world} (world ${s.world}, started ${s.started}, transit ${s.transit}, loading ${s.loading})` };
  }
  if (!Z.systems.mark || !Z.systems.mark.debug) return { error: 'no "mark" system: the wiring (src/main.ts) is not in' };
  await K.sleep(400);
  return { ok: true, enabled: Z.systems.mark.debug.state.enabled };
}

/** Checks 1: the rider, the offer, the planting. */
async function pageOffer() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const world = ctx.worlds.current.id;
  const plants = K.plants(world);
  const meteors = Z.systems[`${world}:meteors`] ? Z.systems[`${world}:meteors`].debug : null;
  const out = {};
  const before = ctx.interactions.all.length;
  out.inList = ctx.interactions.all.some((item) => item.id === 'mark:offer');
  const p = ctx.rover.position;
  const spot = K.spot(p.x, p.z, 220);
  if (!spot) return { error: 'no open soil within 220 m of the spawn' };
  out.spot = spot;
  const offered = await K.offerAt(spot);
  const s = m.state;
  const focused = ctx.interactions.focused;
  out.offered = { ...offered, focused: focused ? focused.id : null, rider: s.rider, offer: s.offer, card: Boolean(focused && focused.card), prompt: focused ? focused.prompt : '', spoken: K.spoken(), items: ctx.interactions.all.length - before };
  if (meteors && offered.ok) {
    // The meteors hold for 20 s after a rover is put down ('placed', METEORS.settle in world/meteors/plan.ts), whatever
    // is in focus, and the offer came 4 s after: they are asked once that is over, with the offer still in focus.
    const from = performance.now();
    await K.until(() => meteors.why !== 'placed' || m.state.rider !== 'offer', 24000);
    const held = ctx.interactions.focused;
    out.meteors = { free: meteors.free, why: meteors.why, offer: m.state.rider === 'offer' && Boolean(held && held.id === 'mark:offer'), waited: (performance.now() - from) / 1000 };
  } else {
    out.meteors = null;
  }
  // No shower from here on: the rest of the page is spent on this ground.
  if (meteors && meteors.quiet) meteors.quiet(true);
  if (!offered.ok || !s.offer) return out;
  // (Should the offer have gone in that wait, it is asked for again: the planting is the next thing checked.)
  if (m.state.rider !== 'offer' && !(await K.offerAt(spot)).ok) return out;
  const species = s.offer.species;
  const digest = plants.digest();
  const calls = (await K.steady()).least;
  const kind = K.kind(world, species).all;
  const at = performance.now();
  K.press();
  out.planted = await K.until(() => m.list().length === 1, 1000);
  // Three seconds: nothing takes the camera or the controls, and one notice is said.
  let taken = false;
  while (performance.now() - at < 3000) {
    await K.frame();
    if (ctx.state.cinematic || ctx.state.inputLocked || (ctx.cameraRig && ctx.cameraRig.scripted)) taken = true;
  }
  const list = m.list();
  const stored = K.stored();
  out.after = {
    entry: list[0] || null,
    stored: stored && Array.isArray(stored.p) ? stored.p.length : -1,
    cells: K.sameCells(digest, plants.digest()),
    calls: (await K.steady()).least - calls,
    taken,
    notices: K.said(at),
    kind: K.kind(world, species).all - kind,
    items: ctx.interactions.all.length - before,
    rider: m.state.rider,
    listed: list[0] ? ctx.interactions.all.some((item) => item.id === `mark:${list[0].id}`) : false,
  };
  return out;
}

/** Check 2, on the page loaded again: it stands where it stood, and still does from far off. */
async function pageAgain({ x, z }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const world = ctx.worlds.current;
  const all = m.list('all');
  const entry = all[0] || null;
  const out = { count: all.length, entry, off: entry ? Math.hypot(entry.x - x, entry.z - z) : null };
  if (!entry) return out;
  const has = () => ctx.interactions.all.some((item) => item.id === `mark:${entry.id}`);
  out.listed = has();
  // As far off as this world lets the rover stand: through its centre and out the other side.
  const dx = world.center[0] - entry.x;
  const dz = world.center[1] - entry.z;
  const toCentre = Math.hypot(dx, dz) || 1;
  const far = Math.min(400, toCentre + world.radius - 30);
  await Z.teleport({ x: entry.x + (dx / toCentre) * far, z: entry.z + (dz / toCentre) * far });
  await K.sleep(900);
  const p = ctx.rover.position;
  out.far = { metres: Math.hypot(p.x - entry.x, p.z - entry.z), standing: (m.list()[0] || {}).standing === true, listed: has(), visited: false };
  K.plants(world.id).forEach((species, px, py, pz) => {
    if (Math.hypot(px - entry.x, pz - entry.z) < 0.6) out.far.visited = true;
  });
  return out;
}

/** Check 3: the law, for a tree and for a small plant; the clock. */
async function pageLaw({ ages, steps, over }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const world = ctx.worlds.current.id;
  const kinds = K.plants(world).species.filter((species) => species.where);
  const p = { x: ctx.rover.position.x, z: ctx.rover.position.z };
  const height = (id) => (m.list().find((entry) => entry.id === id) || {}).height;
  const out = { kinds: {} };
  for (const [name, species] of [
    ['tree', kinds.find((candidate) => candidate.touch === 'solid')],
    ['small', kinds.find((candidate) => candidate.touch !== 'solid')],
  ]) {
    if (!species) {
      out.kinds[name] = { error: `${world} has no such species` };
      continue;
    }
    const spot = K.spot(p.x, p.z, 260, species.id);
    if (!spot) {
      out.kinds[name] = { error: `no spot that grows "${species.id}" within 260 m` };
      continue;
    }
    const id = m.plant(spot);
    if (!/^[a-z]+:\d+$/.test(id)) {
      out.kinds[name] = { error: `"${species.id}" was not planted: ${id}` };
      continue;
    }
    const full = Math.max(species.size[0], species.size[1]) * over * species.shape.height;
    const rows = [];
    for (const days of ages) {
      m.age(id, days);
      rows.push({ days, height: height(id) });
    }
    const row = { species: species.id, full, rows };
    if (name === 'tree') {
      // It never falls: 200 ages from 0 to 15 days, each at least the one before.
      let last = -1;
      row.falls = 0;
      for (let i = 0; i <= steps; i++) {
        m.age(id, (15 * i) / steps);
        const now = height(id);
        if (!(now >= last - 1e-9)) row.falls++;
        last = now;
      }
    }
    out.kinds[name] = row;
  }
  // The system's clock, on a fresh one, against that one's own age.
  const spot = K.spot(p.x, p.z, 260);
  const fresh = spot ? m.plant(spot) : 'no spot';
  if (/^[a-z]+:\d+$/.test(fresh)) {
    m.clock(3);
    const byClock = height(fresh);
    m.clock(null);
    m.age(fresh, 3);
    out.clock = { byClock, byAge: height(fresh), shift: m.state.clock };
  } else {
    out.clock = { error: fresh };
  }
  return out;
}

/** Checks 4 and 5: when a planted tree gives way, when it stops the rover, and when its size is laid. */
async function pageFirm({ species, drives }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const world = ctx.worlds.current.id;
  const plants = K.plants(world);
  const rover = ctx.rover;
  const start = K.spawn();
  const entryOf = (id) => m.list().find((entry) => entry.id === id) || {};
  const out = {};
  const spot = K.spot(start.x, start.z, 240, species, drives);
  if (!spot) return { error: `no spot that grows "${species}" within 240 m of the port${drives ? ' with a lane to drive it on' : ''}` };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `"${species}" was not planted: ${id}` };
  out.spot = spot;
  out.fresh = { firm: entryOf(id).firm, laid: entryOf(id).laid };
  /** Throttle held from 12 m south of the spot: what the plants did, and what became of the rover. */
  const charge = async (seconds) => {
    K.place(spot.x, spot.z + 12, 0);
    await K.sleep(600);
    Z.drive({ throttle: 1 });
    const began = performance.now();
    let bending = 0;
    let passedAt = -1;
    let speedAfter = null;
    let nearest = Infinity;
    while (performance.now() - began < seconds * 1000) {
      await K.frame();
      bending = Math.max(bending, plants.stats().bending);
      nearest = Math.min(nearest, Math.hypot(rover.position.x - spot.x, rover.position.z - spot.z));
      if (passedAt < 0 && rover.position.z < spot.z - 1.5) passedAt = performance.now();
      if (passedAt >= 0 && speedAfter === null && performance.now() - passedAt >= 500) {
        speedAfter = Math.hypot(rover.velocity.x, rover.velocity.z);
        break;
      }
    }
    const end = { speed: Math.hypot(rover.velocity.x, rover.velocity.z), south: rover.position.z - spot.z };
    K.idle();
    return { bending, passed: passedAt >= 0, speedAfter, nearest, end };
  };
  if (drives) out.through = { ...(await charge(7)), broken: entryOf(id).broken };
  return { out, id, spot };
}

/** Check 4's ages, read from a rover 20 m off (so that a size that brings a collider is laid): `firm` at each. */
async function pageFirmAges({ id, x, z, ages }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const world = Z.ctx.worlds.current.id;
  const plants = K.plants(world);
  const entryOf = () => m.list().find((entry) => entry.id === id) || {};
  K.place(x, z + 20, 0);
  await K.sleep(1600);
  const rows = [];
  for (const days of ages) {
    const colliders = plants.stats().colliders;
    m.age(id, days);
    await K.sleep(1400);
    const entry = entryOf();
    rows.push({ days, firm: entry.firm, laid: entry.laid, height: entry.height, colliders: plants.stats().colliders - colliders });
  }
  return rows;
}

/** Check 4's last part: the rover driven at a planted tree that is one. */
async function pageStops({ x, z }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  K.place(x, z + 12, 0);
  await K.sleep(600);
  Z.drive({ throttle: 1 });
  const began = performance.now();
  let fastest = 0;
  while (performance.now() - began < 4500) {
    await K.frame();
    fastest = Math.max(fastest, Math.hypot(rover.velocity.x, rover.velocity.z));
  }
  const out = { fastest, speed: Math.hypot(rover.velocity.x, rover.velocity.z), south: rover.position.z - z, aside: Math.abs(rover.position.x - x) };
  K.idle();
  return out;
}

/** Check 5: a size is not laid into the hull, a sprout grows while watched, and not under its own card. */
async function pageWatched({ species, x, z }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const entryOf = (id) => m.list().find((entry) => entry.id === id) || {};
  const out = {};
  // A second sapling, aged a week with the rover 3.6 m from it (outside its card).
  const second = K.spot(x + 26, z, 70, species);
  const id = second ? m.plant(second) : 'no spot';
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `no second "${species}": ${id}` };
  K.place(second.x, second.z + 3.6, 0);
  await K.sleep(1300);
  const laid = entryOf(id).laid;
  m.age(id, 7);
  await K.sleep(1700);
  out.near = { before: laid, laid: entryOf(id).laid, firm: entryOf(id).firm, focused: Z.state().focused };
  K.place(second.x, second.z + 14, 0);
  await K.sleep(1700);
  out.far = { laid: entryOf(id).laid, height: entryOf(id).height, firm: entryOf(id).firm };
  // That tree, a trunk by now, dug up from beside it and put back: not while the hull stands in the trunk it would
  // go back with (a rover put on the dug spot is asked to back up, and the way back stands), and from beside it, yes.
  K.place(second.x, second.z + 2.4, 0);
  if (await K.until(() => Z.state().focused === `mark:${id}`, 3000)) {
    K.press();
    await K.sleep(700);
    K.press();
    await K.sleep(300);
    const dug = m.state.rider;
    K.place(second.x, second.z + 0.4, 0);
    await K.until(() => Z.state().focused === 'mark:offer', 3000);
    let at = performance.now();
    K.press();
    await K.sleep(400);
    out.under = { dug, notices: K.said(at), rider: m.state.rider, listed: m.list().some((entry) => entry.id === id) };
    K.place(second.x, second.z + 2.4, 0);
    await K.until(() => Z.state().focused === 'mark:offer', 3000);
    at = performance.now();
    K.press();
    await K.sleep(1000);
    // Looked for where it stands, not by the id it had: this page aged it (`m.age`), and what is put back is named by
    // the second it now says it was planted in (core/marks.ts, `add`).
    const back = m.list().find((entry) => Math.hypot(entry.x - second.x, entry.z - second.z) < 0.05) || {};
    out.under.back = { notices: K.said(at), rider: m.state.rider, listed: Boolean(back.id), id: back.id, days: back.days, firm: back.firm };
  } else {
    out.under = null;
  }
  // A fresh sprout watched from 5 m: five minutes on, it has grown where it stands.
  const third = K.spot(x - 26, z, 70, species);
  const sprout = third ? m.plant(third) : 'no spot';
  if (!/^[a-z]+:\d+$/.test(sprout)) return { ...out, error: `no third "${species}": ${sprout}` };
  K.place(third.x, third.z + 5, 0);
  await K.sleep(1400);
  const first = entryOf(sprout).laid;
  m.clock(5 / 1440);
  await K.sleep(1500);
  out.watched = { before: first, laid: entryOf(sprout).laid, focused: Z.state().focused };
  // Under its own card it stands as the card says, until the rover has left the card.
  K.place(third.x, third.z + 2, 0);
  out.card = { up: await K.until(() => Z.state().focused === `mark:${sprout}`, 3000) };
  const under = entryOf(sprout).laid;
  m.clock(9.5 / 1440);
  await K.sleep(1600);
  out.card.before = under;
  out.card.held = entryOf(sprout).laid;
  K.place(third.x, third.z + 6, 0);
  await K.sleep(1600);
  out.card.left = entryOf(sprout).laid;
  m.clock(null);
  return out;
}

/** Check 6, first half: planted by the offer and driven straight over at boost. */
async function pageOver({ species }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const world = ctx.worlds.current.id;
  const plants = K.plants(world);
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 240, species);
  if (!spot) return { error: `no spot that grows "${species}" within 240 m of ${world}'s port` };
  const offered = await K.offerAt(spot);
  if (!offered.ok) return { error: `no offer at the spot after ${offered.seconds.toFixed(1)} s (why: ${offered.why})` };
  const offer = m.state.offer;
  K.press();
  if (!(await K.until(() => m.list().length === 1, 1500))) return { error: 'the press planted nothing' };
  const planted = m.list()[0];
  const snapped = plants.stats().snapped;
  Z.drive({ throttle: 1, boost: true });
  const began = performance.now();
  let bending = 0;
  let fastest = 0;
  // How near the rover's centre came to the planted thing, and how fast it was going there: that it went over it.
  let nearest = Infinity;
  let speedThere = 0;
  while (performance.now() - began < 1600) {
    await K.frame();
    bending = Math.max(bending, plants.stats().bending);
    const speed = Math.hypot(ctx.rover.velocity.x, ctx.rover.velocity.z);
    fastest = Math.max(fastest, speed);
    const off = Math.hypot(ctx.rover.position.x - planted.x, ctx.rover.position.z - planted.z);
    if (off < nearest) {
      nearest = off;
      speedThere = speed;
    }
  }
  Z.drive({ throttle: 0, brake: true });
  await K.sleep(900);
  K.idle();
  const entry = m.list()[0] || {};
  // `stats().snapped` counts every plant of the world: what snapped beside the planted one's own is a wild one that stood in the way.
  const all = plants.stats().snapped - snapped;
  return { species: offer ? offer.species : null, bending, fastest, nearest, speedThere, broken: entry.broken, tender: entry.tender, standing: entry.standing, snapped: all, wild: all - (entry.broken ? 1 : 0) };
}

/** Check 6, second half: a plant of a kind that snaps, two days old, driven through; it stands again 30 m on. */
async function pageSnap({ species, mend }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const world = ctx.worlds.current.id;
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 240, species, true);
  if (!spot) return { error: `no spot that grows "${species}" with a lane within 240 m of ${world}'s port` };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `"${species}" was not planted: ${id}` };
  const entryOf = () => m.list().find((entry) => entry.id === id) || {};
  K.place(spot.x, spot.z + 14, 0);
  await K.sleep(600);
  m.age(id, 2);
  await K.sleep(700);
  const out = { tender: entryOf().tender };
  const at = performance.now();
  Z.drive({ throttle: 1, boost: true });
  await K.until(() => rover.position.z < spot.z - 2, 6000);
  await K.sleep(700);
  out.broken = entryOf().broken;
  // On, until it is 30 m behind (or, stopped by something, put there).
  const off = () => Math.hypot(rover.position.x - spot.x, rover.position.z - spot.z);
  out.drove = await K.until(() => off() > mend + 1, 7000);
  if (!out.drove) K.place(spot.x, spot.z - mend - 6, 0);
  const far = performance.now();
  out.mended = await K.until(() => entryOf().broken === false, 2500);
  out.mendedIn = (performance.now() - far) / 1000;
  K.idle();
  out.notices = K.said(at);
  out.world = ctx.worlds.current.id === world;
  return out;
}

/** Checks 7 and 8: five and no sixth, the spacing, the refusals by name. */
async function pageMany() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const start = K.spawn();
  const out = {};
  const first = K.spot(start.x, start.z, 220);
  if (!first) return { error: 'no open soil within 220 m of the spawn' };
  out.ids = [m.plant(first)];
  out.near = m.plant({ x: first.x + 2, z: first.z });
  for (let i = 1; i < 5; i++) {
    const spot = K.spot(start.x, start.z, 220);
    out.ids.push(spot ? m.plant(spot) : 'no spot');
  }
  const sixth = K.spot(start.x, start.z, 220);
  out.sixth = sixth ? m.plant(sixth) : 'no spot';
  if (sixth) {
    K.place(sixth.x, sixth.z + 3.2, 0);
    await K.sleep(6500);
    out.atRest = { why: m.state.why, offer: m.state.offer };
  }
  out.dug = m.dig('all');

  // The refusals. A spot given: only what the spot and the game say; none given: where the rover stands too.
  out.zoneSpot = m.plant({ x: start.x, z: start.z });
  K.place(start.x, start.z, start.heading || 0);
  await K.sleep(900);
  out.zone = m.plant();
  let offered = false;
  const rested = performance.now();
  while (performance.now() - rested < 5000) {
    await K.frame();
    if (m.state.offer) offered = true;
  }
  out.zoneOffer = offered;
  const road = def.roads.find((candidate) => candidate.points.length >= 3);
  if (road) {
    const point = road.points[Math.floor(road.points.length / 2)];
    out.road = m.plant({ x: point[0], z: point[1] });
  }
  const lake = ctx.water && ctx.water.bodies.find((body) => !body.innerRadius);
  if (lake) out.lake = m.plant({ x: lake.x, z: lake.z });
  out.past = m.plant({ x: def.center[0] + def.radius + 5, z: def.center[1] });
  const run = ctx.activities.defs.find((candidate) => def.zones.some((zone) => zone.id === candidate.zone));
  if (run) {
    ctx.activities.start(run.id, { countdown: 0 });
    out.run = m.plant();
    ctx.activities.cancel('scripts/mark.mjs');
  }
  ctx.rover.setWeightless({});
  out.weightless = m.plant();
  ctx.rover.setWeightless(null);
  ctx.events.emit('pause', { paused: true });
  out.paused = m.plant();
  ctx.events.emit('pause', { paused: false });
  const f = Z.systems.flight && Z.systems.flight.debug;
  if (f && typeof f.board === 'function' && f.board('lander')) {
    await K.until(() => ctx.flight.busy, 3000);
    out.busy = m.plant();
  }
  // Driving over open ground: never an offer.
  const lane = K.spot(start.x, start.z, 220, null, true);
  if (lane) {
    K.place(lane.x, lane.z + 14, 0);
    await K.sleep(700);
    Z.drive({ throttle: 0.35 });
    const began = performance.now();
    let seen = false;
    let slowest = Infinity;
    while (performance.now() - began < 4000) {
      await K.frame();
      if (performance.now() - began > 1000) slowest = Math.min(slowest, Math.hypot(ctx.rover.velocity.x, ctx.rover.velocity.z));
      if (m.state.offer) seen = true;
    }
    K.idle();
    out.driving = { seen, slowest };
  }
  return out;
}

/** Checks 9 and 22: the offer goes, takes no for an answer, and never changes the list. */
async function pageNo({ rest }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 220, null, true);
  if (!spot) return { error: 'no open soil with a lane within 220 m of the spawn' };
  const rider = ctx.interactions.all.find((item) => item.id === 'mark:offer');
  const ids = () => ctx.interactions.all.map((item) => item.id).join(',');
  let strayed = 0;
  const watch = () => {
    const at = rider.position;
    if (at.x < 1e6 && Math.hypot(at.x - spot.x, at.z - spot.z) > 1.5) strayed++;
  };
  /** One stop with an offer and one pull-away. */
  const cycle = async (wait) => {
    K.place(spot.x, spot.z + 3.2, 0);
    await K.sleep(1000);
    const a = ids();
    const got = await K.until(() => {
      watch();
      return m.state.rider === 'offer';
    }, wait);
    const row = { got, rest: m.state.rest, why: m.state.why, due: m.state.due };
    if (!got) return row;
    const b = ids();
    row.collarsUp = m.state.collars;
    Z.drive({ throttle: 1 });
    const pulled = performance.now();
    row.gone = await K.until(() => {
      watch();
      return m.state.rider === 'parked';
    }, 1500);
    row.goneIn = (performance.now() - pulled) / 1000;
    await K.sleep(400);
    row.same = a === b && b === ids();
    row.collars = m.state.collars;
    Z.drive({ throttle: 0, brake: true });
    await K.sleep(700);
    K.idle();
    row.ignored = m.state.ignored;
    row.dueAfter = m.state.due;
    return row;
  };
  const out = { cycles: [] };
  for (let i = 0; i < 6; i++) out.cycles.push(await cycle(i < 3 ? 12000 : 16000));
  // Six refusals: nothing after 10 s at rest on soil, an offer after 20.
  K.place(spot.x, spot.z + 3.2, 0);
  let early = false;
  await K.until(() => {
    if (m.state.rider === 'offer' && m.state.rest < 10) early = true;
    return m.state.rest >= 10.5;
  }, 16000);
  out.quiet = { early, at10: m.state.rider, due: m.state.due };
  out.quiet.got = await K.until(() => m.state.rider === 'offer', (rest + 6) * 1000);
  out.quiet.rest = m.state.rest;
  // Under a pause the offer is gone, and nothing of it is drawn: a paused game steps nothing, so the white band (the
  // mesh's last slot) is read as it would be drawn, on the very call: how high it stands, 1 once it is up (it takes
  // 0.4 s to rise: waited for) and 0 once it is sunk.
  if (out.quiet.got) {
    await K.sleep(700);
    const mesh = K.collars();
    const up = (mesh.count - 1) * 16 + 4;
    const high = () => Math.hypot(mesh.instanceMatrix.array[up], mesh.instanceMatrix.array[up + 1], mesh.instanceMatrix.array[up + 2]);
    const before = high();
    ctx.events.emit('pause', { paused: true });
    out.paused = { rider: m.state.rider, collars: m.state.collars, standing: m.state.standing, before, band: high(), visible: mesh.visible };
    ctx.events.emit('pause', { paused: false });
  }
  out.strayed = strayed;
  // Another world: a count above three is three again. A planting: nought.
  out.before = m.state.ignored;
  const went = await K.go('mars');
  if (went) return { ...out, error: went };
  out.landed = m.state.ignored;
  const there = K.spawn();
  const soil = K.spot(there.x, there.z, 220);
  out.plantedId = soil ? m.plant(soil) : 'no spot';
  out.planted = { ignored: m.state.ignored, due: m.state.due };
  return out;
}

/** Check 10: digging up and putting back. */
async function pageDig({ undoFar }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const world = ctx.worlds.current.id;
  const plants = K.plants(world);
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 220);
  if (!spot) return { error: 'no open soil within 220 m of the spawn' };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `nothing was planted: ${id}` };
  m.age(id, 5);
  const out = {};
  const record = () => {
    const stored = K.stored();
    return stored && Array.isArray(stored.p) && stored.p.length === 1 ? stored.p[0] : null;
  };
  const focusOn = async (name) => K.until(() => Z.state().focused === name, 3000);
  K.place(spot.x, spot.z + 2, 0);
  out.focused = await focusOn(`mark:${id}`);
  const card = ctx.interactions.focused && ctx.interactions.focused.card;
  out.title = card ? card.title : '';
  out.prompt = ctx.interactions.focused ? ctx.interactions.focused.prompt : '';
  const kept = record();
  // One press, five seconds, one press: still there.
  let at = performance.now();
  K.press();
  await K.sleep(5000);
  K.press();
  await K.sleep(300);
  out.slow = { there: m.list().length === 1, notices: K.said(at) };
  await K.sleep(4300);
  // Two presses inside four seconds.
  const colliders = plants.stats().colliders;
  at = performance.now();
  K.press();
  await K.sleep(700);
  const asked = { there: m.list().length === 1, notices: K.said(at) };
  K.press();
  await K.sleep(300);
  const stored = K.stored();
  out.dug = { asked, gone: m.list().length === 0, stored: stored && Array.isArray(stored.p) ? stored.p.length : -1, notices: K.said(at), rider: m.state.rider, undo: m.state.undo, colliders: plants.stats().colliders - colliders };
  out.dug.focus = await focusOn('mark:offer');
  out.dug.prompt = ctx.interactions.focused ? ctx.interactions.focused.prompt : '';
  out.dug.spoken = K.spoken();
  // A third press puts it back as it was.
  at = performance.now();
  K.press();
  await K.sleep(1000);
  const back = record();
  out.back = { count: m.list().length, same: Boolean(kept && back) && [2, 3, 4, 5].every((n) => kept[n] === back[n]), kept, back, notices: K.said(at), rider: m.state.rider };
  // Dug again and left behind: it is gone, and the next offer there is a seed.
  const again = m.list()[0];
  if (again && (await focusOn(`mark:${again.id}`))) {
    K.press();
    await K.sleep(600);
    K.press();
    await K.sleep(300);
    out.again = { rider: m.state.rider };
    K.place(spot.x, spot.z + undoFar + 4, 0);
    await K.sleep(900);
    out.left = { undo: m.state.undo, rider: m.state.rider, count: m.list().length };
    const offered = await K.offerAt(spot);
    out.seed = { ok: offered.ok, why: offered.why, prompt: ctx.interactions.focused ? ctx.interactions.focused.prompt : '' };
  } else {
    out.again = null;
  }
  return out;
}

/** Check 11: every world has soil near its port, takes a planting, and has a name for it. */
async function pageWorlds({ ms }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const rows = [];
  for (const world of Object.keys(Z.state().worlds)) {
    const went = await K.go(world, ms);
    if (went) {
      rows.push({ world, error: went });
      continue;
    }
    const start = K.spawn();
    const spot = m.find(start.x, start.z, 150);
    if (!spot) {
      rows.push({ world, error: 'no spot within 150 m of the port' });
      continue;
    }
    const id = m.plant(spot);
    const entry = m.list().find((candidate) => candidate.id === id);
    rows.push({ world, metres: Math.hypot(spot.x - start.x, spot.z - start.z), species: spot.species, id, standing: entry ? entry.standing : false });
  }
  return { rows, audit: m.audit(), failures: Z.failures.slice() };
}

/**
 * Check 12: the Moon's draw calls with the lander standing. What was planted is counted by itself (every view back
 * to back with nothing planted and with the things full grown: `kit.pair`), and a strike's dust beside it.
 * `near`: how far from the eye a species with no simple shape is drawn on this tier, metres.
 */
async function pageBudget({ near }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const world = def.id;
  const plants = K.plants(world);
  const root = ctx.worlds.root(world);
  const meteors = Z.systems[`${world}:meteors`] ? Z.systems[`${world}:meteors`].debug : null;
  if (meteors && meteors.quiet) meteors.quiet(true);
  const out = { lander: ctx.flight ? ctx.flight.built : null, meteors: Boolean(meteors), views: [], open: [] };
  const lookFrom = async (view) => {
    ctx.rover.teleport(view.x, view.z, view.heading, view.surfaceY);
    await K.built();
  };
  // Every zone's spawn, four ways (0: the way the spawn faces, then a quarter turn to the left each).
  for (const zone of def.zones) {
    for (let quarter = 0; quarter < 4; quarter++) {
      out.views.push({ zone: zone.id, quarter, x: zone.spawn.x, z: zone.spawn.z, heading: (zone.spawn.heading || 0) + (quarter * Math.PI) / 2, surfaceY: zone.spawn.surfaceY });
    }
  }
  // Once round with nothing planted: which view is the busiest. (And every place has been built once: no later count is of a world still being built.)
  for (const view of out.views) {
    await lookFrom(view);
    view.first = (await K.steady()).most;
  }
  // Five things of as many species as take root there, in the busiest view that has soil in it. A species with a simple
  // shape is drawn anywhere inside the grow-in ring round the rover (150 m x the stream's reach, less 6: NEAR of
  // plants/layers.ts); one with none only within `near` of the eye, wild or planted, so its spot is looked for there.
  const kinds = plants.species.filter((species) => species.where).map((species) => species.id);
  const simple = (species) => Boolean(root.getObjectByName(`plants:${species}:far`));
  const ring = Math.max(40, (150 * (ctx.stream.stats().reach || 1) - 6) * 0.8);
  const pick = (view) => {
    const eye = ctx.camera.position;
    const chosen = [];
    const none = new Set();
    // Arcs about the spawn, 3 m apart from 10 m out (a trunk is not laid within 8 m of the rover), to 0.6 rad either
    // side of the way the view looks; the nearest first.
    const seek = (species) => {
      const limit = simple(species) ? Infinity : near * 0.9;
      for (let r = 10; r <= ring; r += 3) {
        for (let n = 0; n <= 12; n++) {
          for (const side of n === 0 ? [0] : [-1, 1]) {
            const bearing = view.heading + side * n * 0.05;
            const px = view.x - Math.sin(bearing) * r;
            const pz = view.z - Math.cos(bearing) * r;
            const off = Math.hypot(px - eye.x, pz - eye.z);
            if (off > limit || K.zoneAt(px, pz) || chosen.some((other) => Math.hypot(other.x - px, other.z - pz) < 6)) continue;
            const found = m.find(px, pz, 0, species);
            if (found) return { x: found.x, z: found.z, species, simple: limit === Infinity, eye: off };
          }
        }
      }
      return null;
    };
    for (let round = 0; round < 5 && chosen.length < 5 && none.size < kinds.length; round++) {
      for (const species of kinds) {
        if (chosen.length >= 5 || none.has(species)) continue;
        const spot = seek(species);
        if (spot) chosen.push(spot);
        else none.add(species);
      }
    }
    return chosen;
  };
  const order = [...out.views].sort((a, b) => b.first - a.first);
  let at = null;
  let spots = [];
  for (const view of order.slice(0, 8)) {
    await lookFrom(view);
    const found = pick(view);
    if (found.length === 0) continue;
    // (And can it be planted from here? A rover aboard, afloat or in a run plants nothing.)
    const tried = m.plant(found[0]);
    m.dig('all');
    for (let i = 0; i < 3; i++) await K.frame();
    if (!/^[a-z]+:\d+$/.test(tried)) continue;
    at = view;
    spots = found;
    break;
  }
  if (!at) return { ...out, error: 'nothing takes root in view of any of the eight busiest spawns, or nothing can be planted from them' };
  // Planted one at a time, seen from inside the place: each is one more instance of its kind in the meshes.
  out.busiest = { zone: at.zone, quarter: at.quarter, first: at.first, rank: order.indexOf(at) + 1, planted: [] };
  const stood = [];
  for (const spot of spots) {
    const before = K.kind(world, spot.species);
    const id = m.plant(spot);
    if (!/^[a-z]+:\d+$/.test(id)) continue;
    await K.sleep(900);
    const after = K.kind(world, spot.species);
    const mesh = root.getObjectByName(`plants:${spot.species}:near`);
    out.busiest.planted.push({ id, species: spot.species, x: spot.x, z: spot.z, simple: spot.simple, eye: spot.eye, drawn: after.all - before.all, caster: after.near > before.near && before.near === 0 && Boolean(mesh && mesh.castShadow) });
    stood.push({ x: spot.x, z: spot.z, species: spot.species });
  }
  out.busiest.tight = m.state.tight;
  m.dig('all');
  if (stood.length === 0) return { ...out, error: 'none of the spots found took a planting' };
  // Every view, back to back: nothing planted, then all of them full grown. Where nothing can be planted from the
  // view itself, they are planted from the busiest spawn (it took them above) and the view is counted on arriving (`around`).
  for (const view of out.views) {
    await lookFrom(view);
    let got = await K.pair(world, stood);
    if (got.error) {
      const refused = got.error;
      await lookFrom(at);
      got = await K.pair(world, stood, () => lookFrom(view));
      if (!got.error) got.around = refused;
    }
    Object.assign(view, got);
  }
  // Each of them from open ground 40 m off, facing it (and 10 m clear of the others): the same.
  for (const spot of stood) {
    const from = [
      [0, 40],
      [40, 0],
      [-40, 0],
      [0, -40],
    ].find(([dx, dz]) => !K.zoneAt(spot.x + dx, spot.z + dz) && m.soil(spot.x + dx, spot.z + dz) && stood.every((other) => Math.hypot(other.x - spot.x - dx, other.z - spot.z - dz) > 10));
    if (!from) continue;
    const stand = { species: spot.species, x: spot.x + from[0], z: spot.z + from[1], heading: Math.atan2(from[0], from[1]) };
    await lookFrom(stand);
    Object.assign(stand, await K.pair(world, stood));
    out.open.push(stand);
  }
  // A strike's dust beside it: the things planted and full grown, a forced strike 15 m ahead at every view, the frame
  // counted while its dust is up.
  for (const spot of stood) m.plant(spot);
  m.age('all', 14);
  await K.until(() => m.list().every((entry) => entry.standing && entry.laid >= entry.height * 0.97), 3000);
  for (const view of out.views) {
    await lookFrom(view);
    view.hit = Boolean(meteors && meteors.strike(view.x - Math.sin(view.heading) * 15, view.z - Math.cos(view.heading) * 15, { big: false, force: true }));
    view.struck = 0;
    const until = performance.now() + 2500;
    for (let frames = 0; performance.now() < until && (frames < 12 || (meteors && meteors.look.drawn)); frames++) {
      view.struck = Math.max(view.struck, (await Z.renderStats()).calls);
    }
  }
  return out;
}

/** Check 13: the wild plants are as they were. */
async function pageWild() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const rover = ctx.rover;
  const def = ctx.worlds.current;
  const world = def.id;
  const plants = K.plants(world);
  const start = K.spawn();
  const out = {};
  const spot = K.spot(start.x, start.z, 220);
  if (!spot) return { error: 'no open soil within 220 m of the spawn' };
  const cells = plants.digest();
  const id = m.plant(spot);
  out.planted = { id, cells: K.sameCells(cells, plants.digest()) };
  m.dig(id);
  out.dug = { cells: K.sameCells(cells, plants.digest()) };

  /** The nearest wild plant of a kind that does `touch`, with open soil from 4 to 13 m south of it. */
  const pick = (touch) => {
    const found = [];
    plants.forEach((species, x, y, z) => {
      if (species.touch === touch) found.push({ id: species.id, x, z });
    });
    found.sort((a, b) => Math.hypot(a.x - rover.position.x, a.z - rover.position.z) - Math.hypot(b.x - rover.position.x, b.z - rover.position.z));
    return (
      found.find((plant) => {
        for (let d = 4; d <= 13; d += 1.5) if (!m.soil(plant.x, plant.z + d) || K.zoneAt(plant.x, plant.z + d)) return false;
        return true;
      }) || null
    );
  };
  /** Look for one from the spawn, then from four points half way out. */
  const seek = async (touch) => {
    const from = [[start.x, start.z]];
    for (const [dx, dz] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]) from.push([def.center[0] + dx * def.radius * 0.55, def.center[1] + dz * def.radius * 0.55]);
    for (const [x, z] of from) {
      await Z.teleport({ x, z });
      await K.built();
      const plant = pick(touch);
      if (plant) return plant;
    }
    return null;
  };
  /** Driven at from 12 m south, northward. */
  const charge = async (plant, boost, seconds) => {
    K.place(plant.x, plant.z + 12, 0);
    await K.sleep(700);
    const before = plants.stats();
    Z.drive({ throttle: 1, boost });
    const began = performance.now();
    let bending = 0;
    let fastest = 0;
    while (performance.now() - began < seconds * 1000) {
      await K.frame();
      bending = Math.max(bending, plants.stats().bending);
      fastest = Math.max(fastest, Math.hypot(rover.velocity.x, rover.velocity.z));
      if (!boost && rover.position.z < plant.z - 3) break;
    }
    const row = { id: plant.id, bending, fastest, snapped: plants.stats().snapped - before.snapped, speed: Math.hypot(rover.velocity.x, rover.velocity.z), south: rover.position.z - plant.z };
    K.idle();
    return row;
  };
  for (const [name, touch, boost, seconds] of [
    ['bends', 'bend', false, 5],
    ['snaps', 'snap', true, 3],
    ['stops', 'solid', false, 4.5],
  ]) {
    const plant = await seek(touch);
    out[name] = plant ? await charge(plant, boost, seconds) : null;
  }
  return out;
}

/** Check 14 on a world that ends in its own curve: planted 10 m inside the radius, it stands through the carry. */
async function pageCarry() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  let spot = null;
  let bearing = 0;
  for (bearing = 0; bearing < 360 && !spot; bearing += 15) {
    const a = (bearing * Math.PI) / 180;
    spot = K.spot(def.center[0] + Math.sin(a) * (def.radius - 10), def.center[1] - Math.cos(a) * (def.radius - 10), 6);
    if (spot) break;
  }
  if (!spot) return { error: `no open soil 10 m inside the radius of ${def.id}` };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `nothing was planted: ${id}` };
  const a = Math.atan2(spot.x - def.center[0], -(spot.z - def.center[1]));
  const entry = () => m.list().find((candidate) => candidate.id === id) || {};
  const first = entry();
  // From 25 m inside the rim, a little aside of it, outward until the rover has been carried round.
  const from = def.radius - 25;
  K.place(def.center[0] + Math.sin(a) * from + Math.cos(a) * 6, def.center[1] - Math.cos(a) * from + Math.sin(a) * 6, -a);
  await K.sleep(700);
  const wraps = Z.state().edge.wraps;
  let fell = 0;
  let moved = 0;
  Z.drive({ throttle: 1 });
  const carried = await K.until(() => {
    const now = entry();
    if (now.standing !== true) fell++;
    if (Math.hypot(now.x - first.x, now.z - first.z) > 0.005) moved++;
    return Z.state().edge.wraps > wraps;
  }, 25000);
  await K.sleep(500);
  K.idle();
  const last = entry();
  return { bearing: Math.round((((a * 180) / Math.PI) % 360 + 360) % 360), metresIn: def.radius - Math.hypot(spot.x - def.center[0], spot.z - def.center[1]), carried, fell, moved, standing: last.standing, off: Math.hypot(last.x - first.x, last.z - first.z) };
}

/** Check 14 on the Wheel: planted 15 m inside the north end, drawn and ringed in the frame before the carry and after. */
async function pageRing({ length }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const rover = ctx.rover;
  const north = def.center[1] - length / 2;
  let spot = null;
  for (const aside of [8, -8, 16, -16, 24, -24, 0]) {
    spot = K.spot(def.center[0] + aside, north + 15, 4, null, false);
    if (spot) break;
  }
  if (!spot) return { error: 'no open soil 15 m inside the north end' };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `nothing was planted: ${id}` };
  K.place(spot.x + 5, north + 45, 0);
  await K.sleep(900);
  const frames = [];
  let carriedAt = -1;
  const off = ctx.events.on('rover:shift', ({ by }) => {
    if (by === 'ring' && carriedAt < 0) carriedAt = frames.length;
  });
  Z.drive({ throttle: 1 });
  const began = performance.now();
  while (performance.now() - began < 20000 && (carriedAt < 0 || frames.length < carriedAt + 3)) {
    await K.frame();
    frames.push({ z: rover.position.z, kind: K.kind(def.id, spot.species).all, collars: m.state.collars, standing: (m.list().find((entry) => entry.id === id) || {}).standing === true });
  }
  off();
  K.idle();
  if (carriedAt < 1) return { error: 'the rover was not carried round in 20 s of driving north', frames: frames.length };
  return { species: spot.species, metresIn: spot.z - north, before: frames[carriedAt - 1], after: frames[Math.min(frames.length - 1, carriedAt)], jump: frames[Math.min(frames.length - 1, carriedAt)].z - frames[carriedAt - 1].z };
}

/** Check 15: what is said, and when, counted from the start of the visit. A pause from `pauseAt` to `resumeAt` seconds, if given. */
async function pageHeard({ seconds, pauseAt, resumeAt }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const since = () => (performance.now() - K.startedAt) / 1000;
  if (pauseAt !== undefined) {
    await K.until(() => since() >= pauseAt, 60000);
    Z.ctx.events.emit('pause', { paused: true });
    await K.until(() => since() >= resumeAt, 90000);
    Z.ctx.events.emit('pause', { paused: false });
  }
  await K.until(() => since() >= seconds, (seconds + 10) * 1000);
  return { notices: K.notices.map((notice) => ({ at: (notice.at - K.startedAt) / 1000, text: notice.text })), list: K.m().list('all') };
}

/** Check 15, the landing: something planted on a world is said once in a visit, on arriving there. */
async function pageArrive({ world }) {
  const K = window.__mk;
  const m = K.m();
  let went = await K.go(world);
  if (went) return { error: went };
  const start = K.spawn();
  const spot = m.find(start.x, start.z, 150);
  const id = spot ? m.plant(spot) : 'no spot';
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `nothing was planted on ${world}: ${id}` };
  m.age(id, 5);
  const out = { arrivals: [] };
  for (let n = 0; n < 2; n++) {
    went = await K.go('moon');
    if (went) return { ...out, error: went };
    const at = performance.now();
    went = await K.go(world);
    if (went) return { ...out, error: went };
    await K.sleep(9000);
    out.arrivals.push(K.said(at));
  }
  return out;
}

/** Check 16: what the game made of a store. */
function pageStore() {
  const Z = window.__zemanister;
  const m = window.__mk.m();
  return { list: m.list('all').map((entry) => ({ world: entry.world, species: entry.species, days: entry.days })), failures: Z.failures.slice(), storage: m.state.storage };
}

/** Check 16: a store that refuses. */
async function pageRefused() {
  const K = window.__mk;
  const m = K.m();
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 220);
  if (!spot) return { error: 'no open soil within 220 m of the spawn' };
  window.Storage.prototype.setItem = () => {
    throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
  };
  const at = performance.now();
  const id = m.plant(spot);
  await K.sleep(1500);
  const out = { id, count: m.list().length, storage: m.state.storage, notices: K.said(at) };
  // Dug up and planted again, the store still refusing: the garden was empty again, and "keeps it" is no truer.
  m.dig('all');
  const later = performance.now();
  const again = m.plant(spot);
  await K.sleep(1500);
  out.again = { id: again, notices: K.said(later) };
  return out;
}

/** Check 17, before the page is loaded again: three records for a world, as they would be stored. */
async function pageInject({ world, days }) {
  const K = window.__mk;
  const m = K.m();
  const went = await K.go(world);
  if (went) return { error: went };
  const def = window.__zemanister.ctx.worlds.current;
  const start = K.spawn();
  const kind = K.plants(world).species.find((species) => species.where);
  const cm = (x, z) => [Math.round((x - def.center[0]) * 100), Math.round((z - def.center[1]) * 100)];
  const planted = Math.floor(Date.now() / 1000) - days * 86400;
  const full = Math.round(Math.max(kind.size[0], kind.size[1]) * 1.15 * kind.shape.height * 100);
  const records = [];
  const spots = {};
  // The middle of a road, off every place.
  for (const road of def.roads) {
    const point = road.points.find(([x, z]) => !K.zoneAt(x, z) && !m.soil(x, z));
    if (!point) continue;
    spots.road = { x: point[0], z: point[1] };
    records.push([world, kind.id, ...cm(point[0], point[1]), planted, 0, full]);
    break;
  }
  // Three metres inside a place's disc, where open soil lies just outside it.
  for (const zone of def.zones) {
    for (let bearing = 0; bearing < 360 && !spots.zone; bearing += 30) {
      const a = (bearing * Math.PI) / 180;
      const at = (r) => [zone.center[0] + Math.sin(a) * r, zone.center[1] - Math.cos(a) * r];
      const [ox, oz] = at(zone.radius + 8);
      if (!m.soil(ox, oz)) continue;
      const [x, z] = at(zone.radius - 3);
      spots.zone = { x, z };
      records.push([world, kind.id, ...cm(x, z), planted + 1, 90, full]);
    }
    if (spots.zone) break;
  }
  // Open ground, as a kind this world does not have.
  const open = m.find(start.x, start.z, 150);
  if (open) {
    spots.open = { x: open.x, z: open.z, species: open.species };
    records.push([world, 'no-such-kind', ...cm(open.x, open.z), planted + 2, 180, 300]);
  }
  window.localStorage.setItem('zemanister.mark.v1', JSON.stringify({ v: 1, p: records, seen: Math.floor(Date.now() / 1000), told: 3 }));
  return { spots, count: records.length };
}

/** Check 17, on the page loaded again: what became of the three. */
async function pageMoved({ world, spots, onFence, wait }) {
  const K = window.__mk;
  const m = K.m();
  const at = performance.now();
  const went = await K.go(world);
  if (went) return { error: went };
  await K.sleep(wait);
  const fence = K.plants(world).fence;
  const stored = K.stored();
  const list = m.list(world);
  const nearest = (spot) => (spot ? list.slice().sort((a, b) => Math.hypot(a.x - spot.x, a.z - spot.z) - Math.hypot(b.x - spot.x, b.z - spot.z))[0] : null);
  const row = (spot) => {
    const entry = nearest(spot);
    return entry ? { standing: entry.standing, asleep: entry.asleep, species: entry.species, days: entry.days, off: Math.hypot(entry.x - spot.x, entry.z - spot.z), clear: fence.clear(entry.x, entry.z, onFence) } : null;
  };
  return { count: list.length, road: row(spots.road), zone: row(spots.zone), open: row(spots.open), stored: stored && Array.isArray(stored.p) ? stored.p.map((record) => record[1]) : [], notices: K.said(at), audit: m.audit() };
}

/** Check 18: reduced motion. */
async function pageCalm() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const plants = K.plants(def.id);
  const out = {};
  // A spot just outside a place, so that the place is one teleport away with the plant within reach of its ring.
  let spot = null;
  let inside = null;
  for (const zone of def.zones) {
    for (let bearing = 0; bearing < 360 && !spot; bearing += 30) {
      const a = (bearing * Math.PI) / 180;
      const found = K.spot(zone.center[0] + Math.sin(a) * (zone.radius + 14), zone.center[1] - Math.cos(a) * (zone.radius + 14), 8);
      if (!found) continue;
      spot = found;
      inside = { x: zone.center[0] + Math.sin(a) * (zone.radius - 3), z: zone.center[1] - Math.cos(a) * (zone.radius - 3) };
    }
    if (spot) break;
  }
  if (!spot) return { error: 'no open soil just outside a place' };
  const offered = await K.offerAt(spot);
  if (!offered.ok) return { error: `no offer at the spot (why: ${offered.why})` };
  // The white ring: its radius on 30 frames.
  const mesh = K.collars();
  const slot = mesh.count - 1;
  const radii = [];
  for (let i = 0; i < 30; i++) {
    await K.frame();
    const e = mesh.instanceMatrix.array;
    radii.push(Math.hypot(e[slot * 16], e[slot * 16 + 1], e[slot * 16 + 2]));
  }
  out.ring = { least: Math.min(...radii), most: Math.max(...radii), visible: mesh.visible };
  // The planting: how often the meshes were packed in the second after the press.
  plants.stats();
  K.press();
  await K.sleep(1000);
  out.packs = plants.stats().pack.count;
  out.planted = m.list().length;
  const entry = m.list()[0] || {};
  out.rose = { laid: entry.laid, height: entry.height };
  // Into the place: the rings are gone within a few frames, not sunk over them.
  out.before = { collars: m.state.collars, visible: mesh.visible };
  K.place(inside.x, inside.z, 0);
  let frames = 0;
  const gone = await K.until(() => {
    frames++;
    return !mesh.visible && m.state.collars === 0;
  }, 2000);
  out.inside = { gone, frames, tight: m.state.tight, zone: Z.state().zone };
  return out;
}

/** Check 19: the Planted panel as the passport dialog shows it. */
function pagePanel() {
  const panel = document.querySelector('#passport .pl');
  if (!panel) return null;
  const body = document.querySelector('#passport .modal-body');
  return {
    count: (panel.querySelector('.pl-count') || {}).textContent || '',
    note: (panel.querySelector('.pl-note') || {}).textContent || '',
    lines: [...panel.querySelectorAll('.pl-item')].map((line) => line.textContent),
    inBody: Boolean(body && body.contains(panel)),
    stops: panel.querySelectorAll('a, button, input, select, textarea, [tabindex]').length,
  };
}

/** Check 19: one planted on each of two worlds. */
async function pageTwo() {
  const K = window.__mk;
  const m = K.m();
  const ids = [];
  for (const world of ['moon', 'mars']) {
    if (window.__zemanister.state().world !== world) {
      const went = await K.go(world);
      if (went) return { error: went };
    }
    const start = K.spawn();
    const spot = m.find(start.x, start.z, 150);
    ids.push(spot ? m.plant(spot) : 'no spot');
  }
  return { ids };
}

/** Check 19, a phone: the offer's chip is a button. */
async function pageChip() {
  const K = window.__mk;
  const m = K.m();
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 220);
  if (!spot) return { error: 'no open soil within 220 m of the spawn' };
  const offered = await K.offerAt(spot);
  const go = document.querySelector('.card-go');
  const box = go ? go.getBoundingClientRect() : null;
  return { offered: offered.ok, why: offered.why, button: Boolean(go && go.tagName === 'BUTTON'), shown: Boolean(box && box.width > 0 && box.height > 0), label: go ? go.textContent : '', count: m.list().length };
}

/** Check 20: ?mark=0. */
async function pageOff() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const port = def.zones.find((zone) => zone.id === def.port) || def.zones[0];
  // Out of the port, at rest on whatever ground lies 30 m beyond its disc.
  const heading = port.spawn.heading || 0;
  let reach = 0;
  while (reach < 300 && K.zoneAt(port.spawn.x - Math.sin(heading) * reach, port.spawn.z - Math.cos(heading) * reach)) reach += 4;
  await Z.teleport({ x: port.spawn.x - Math.sin(heading) * (reach + 30), z: port.spawn.z - Math.cos(heading) * (reach + 30), heading });
  let focused = false;
  const began = performance.now();
  while (performance.now() - began < 6000) {
    await K.frame();
    if (Z.state().focused === 'mark:offer') focused = true;
  }
  return { state: m.state, rider: ctx.interactions.all.some((item) => item.id === 'mark:offer'), focused, zone: Z.state().zone, planted: m.plant(), list: m.list('all').length, stored: window.localStorage.getItem('zemanister.mark.v1') };
}

/** Check 21: out of view it costs nothing. */
async function pageView({ outer }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const start = K.spawn();
  const kinds = K.plants(def.id)
    .species.filter((species) => species.where)
    .map((species) => species.id);
  // A cluster: the first spot found, then others of other kinds within 30 m of it. (Planted to find them: each is looked for clear of the ones before it.)
  const first = K.spot(start.x, start.z, 200);
  if (!first) return { error: 'no open soil within 200 m of the port' };
  const spots = [];
  for (let round = 0; round < 2 && spots.length < 5; round++) {
    for (const species of kinds) {
      if (spots.length >= 5) break;
      const spot = K.spot(first.x, first.z, 30, species);
      if (!spot) continue;
      if (/^[a-z]+:\d+$/.test(m.plant(spot))) spots.push({ x: spot.x, z: spot.z, species });
    }
  }
  m.dig('all');
  if (spots.length === 0) return { error: 'nothing could be planted round the first spot' };
  const cx = spots.reduce((sum, spot) => sum + spot.x, 0) / spots.length;
  const cz = spots.reduce((sum, spot) => sum + spot.z, 0) / spots.length;
  // Along the line from the cluster through the world's centre: 40 m (facing it), 120 m (facing away), and as far as the ground goes (facing it).
  const dx = def.center[0] - cx;
  const dz = def.center[1] - cz;
  const length = Math.hypot(dx, dz) || 1;
  const ux = dx / length;
  const uz = dz / length;
  const towards = Math.atan2(ux, uz);
  const far = Math.min(300, length + def.radius - 25);
  // The rover stands on open soil for each (afloat, or in a place, it is another view or plants nothing): the nearest
  // such point on the line within `reach` of the distance wanted, looked for `step` apart; the distance itself if none.
  const open = (off) => Boolean(m.soil(cx + ux * off, cz + uz * off)) && !K.zoneAt(cx + ux * off, cz + uz * off);
  const onSoil = (off, reach, step, inward) => {
    for (let d = 0; d <= reach; d += step) {
      if (open(off - d)) return off - d;
      if (!inward && d > 0 && open(off + d)) return off + d;
    }
    return off;
  };
  const views = [
    { name: 'near', off: onSoil(40, 6, 2, false), heading: towards },
    { name: 'behind', off: onSoil(120, 20, 4, false), heading: towards + Math.PI },
    { name: 'beyond', off: onSoil(far, Math.max(0, far - outer - 12), 5, true), heading: towards },
  ];
  const stand = async (view) => {
    await Z.teleport({ x: cx + ux * view.off, z: cz + uz * view.off, heading: view.heading });
    await K.built();
  };
  const out = { species: new Set(spots.map((spot) => spot.species)).size, count: spots.length, outer, views: {} };
  // Once round first: every view has been built once before it is counted.
  for (const view of views) await stand(view);
  // Then each back to back: nothing planted, the cluster planted and full grown (kit.pair).
  for (const view of views) {
    await stand(view);
    await K.sleep(900);
    const p = ctx.rover.position;
    out.views[view.name] = { ...(await K.pair(def.id, spots)), metres: Math.hypot(p.x - cx, p.z - cz) };
  }
  return out;
}

/** Check 23: the rings under a ship. */
async function pageShip({ to, ms }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const def = ctx.worlds.current;
  const f = Z.systems.flight ? Z.systems.flight.debug : null;
  if (!f) return { error: 'no flight system' };
  const spot = m.find(def.pad.x, def.pad.z, 200);
  if (!spot) return { error: 'no spot within 200 m of the pad' };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `nothing was planted: ${id}` };
  const out = { metres: Math.hypot(spot.x - def.pad.x, spot.z - def.pad.z) };
  // On open ground 10 m from it: its ring is lit, and hangs under this world's root.
  const stand = [
    [0, 10],
    [10, 0],
    [-10, 0],
    [0, -10],
  ].find(([dx, dz]) => !K.zoneAt(spot.x + dx, spot.z + dz));
  K.place(spot.x + (stand ? stand[0] : 0), spot.z + (stand ? stand[1] : 10), 0);
  await K.sleep(1500);
  const mesh = K.collars();
  out.ground = { root: m.state.collarRoot, parent: Boolean(mesh && mesh.parent === ctx.worlds.root(def.id)), collars: m.state.collars, busy: ctx.flight.busy, zone: Z.state().zone };
  // Aboard: no ring, no offer, for as long as the flight is busy.
  if (!f.board('liner', 0)) return { ...out, error: 'the Mars ship does not stand here' };
  await K.until(() => ctx.flight.busy, 3000);
  let rings = 0;
  let offers = 0;
  const began = performance.now();
  while (performance.now() - began < 3000) {
    await K.frame();
    if (ctx.flight.busy && m.state.collars !== 0) rings++;
    if (m.state.offer) offers++;
  }
  out.aboard = { busy: ctx.flight.busy, rings, offers, why: m.state.why };
  // The climb: what was planted stays with its world, and nothing of this feature hangs at the scene's root.
  // (The trip's own clock four times as fast, where the flight lets a test set it: a wait is never hurried.)
  try {
    f.rate = 4;
  } catch {
    // No such knob: the trip takes its own time.
  }
  f.fly(to);
  let fell = 0;
  let loose = 0;
  let lit = 0;
  const changed = await K.until(() => {
    if (Z.state().world === def.id) {
      const entry = m.list(def.id).find((candidate) => candidate.id === id) || {};
      if (entry.standing !== true) fell++;
      const now = K.collars();
      if (!now || now.parent !== ctx.worlds.root(def.id)) loose++;
    }
    if (m.state.collars !== 0) lit++;
    return Z.state().world === to;
  }, ms);
  out.climb = { changed, fell, loose, lit, root: m.state.collarRoot, left: (m.list(def.id).find((candidate) => candidate.id === id) || {}).standing };
  return out;
}

/** Check 24: the rings in a place, on a world that is not tight and on one that is. */
async function pagePlaces() {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const def = Z.ctx.worlds.current;
  let spot = null;
  let inside = null;
  let outside = null;
  for (const zone of def.zones) {
    for (let bearing = 0; bearing < 360 && !spot; bearing += 30) {
      const a = (bearing * Math.PI) / 180;
      const at = (r) => ({ x: zone.center[0] + Math.sin(a) * r, z: zone.center[1] - Math.cos(a) * r });
      const found = K.spot(at(zone.radius + 30).x, at(zone.radius + 30).z, 10);
      if (!found) continue;
      spot = found;
      inside = at(zone.radius - 3);
      outside = at(zone.radius + 8);
    }
    if (spot) break;
  }
  if (!spot) return { error: `no open soil 30 m outside a place of ${def.id}` };
  const id = m.plant(spot);
  if (!/^[a-z]+:\d+$/.test(id)) return { error: `nothing was planted: ${id}` };
  const read = () => ({ collars: m.state.collars, tight: m.state.tight, zone: Z.state().zone });
  K.place(outside.x, outside.z, 0);
  await K.sleep(1500);
  const out = { before: read() };
  K.place(inside.x, inside.z, 0);
  await K.sleep(600);
  out.inside = read();
  K.place(outside.x, outside.z, 0);
  await K.sleep(1500);
  out.after = read();
  return out;
}

/** Check 25: the first spurt, by the real clock. */
async function pageSpurt({ species, seconds }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const ctx = Z.ctx;
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 240, species);
  if (!spot) return { error: `no spot that grows "${species}" within 240 m of the port` };
  const offered = await K.offerAt(spot);
  if (!offered.ok) return { error: `no offer at the spot (why: ${offered.why})` };
  K.press();
  if (!(await K.until(() => m.list().length === 1, 1500))) return { error: 'the press planted nothing' };
  await K.sleep(1200);
  const id = m.list()[0].id;
  const first = m.list()[0].laid;
  K.place(spot.x, spot.z + 13, 0);
  await K.sleep(seconds * 1000);
  const laid = m.list()[0].laid;
  K.place(spot.x, spot.z + 2, 0);
  const up = await K.until(() => Z.state().focused === `mark:${id}`, 3000);
  const card = ctx.interactions.focused && ctx.interactions.focused.card;
  return { first, laid, up, title: card ? card.title : '', body: card ? card.body : '', facts: card && card.facts ? card.facts.map((fact) => `${fact.label} ${fact.value}`) : [] };
}

/** BATCH2-PLAN section 6: with the offer up, Earth's wave goes on counting its wait down. */
async function pageWave({ seconds }) {
  const K = window.__mk;
  const Z = window.__zemanister;
  const m = K.m();
  const wave = Z.systems['earth:wave'] ? Z.systems['earth:wave'].debug : null;
  if (!wave) return { error: 'no "earth:wave"' };
  const start = K.spawn();
  const spot = K.spot(start.x, start.z, 220);
  if (!spot) return { error: 'no open soil within 220 m of the port' };
  const offered = await K.offerAt(spot, 14000);
  if (!offered.ok) return { error: `no offer at the spot (why: ${offered.why})` };
  const next = wave.next;
  const held = new Set();
  let up = 0;
  let frames = 0;
  const began = performance.now();
  while (performance.now() - began < seconds * 1000) {
    await K.frame();
    frames++;
    if (Z.state().focused === 'mark:offer') up++;
    held.add(wave.held);
  }
  return { next, after: wave.next, held: [...held], up: up / frames, phase: wave.phase };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('mark.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`mark.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('mark.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`mark.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`mark.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('mark.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const isId = (value) => typeof value === 'string' && /^[a-z]+:\d+$/.test(value);
const show = (list) => (list && list.length ? list.map((text) => `"${text}"`).join(' | ') : 'nothing');
/** The feature's own among a list of notices (OWN). */
const own = (list) => (list || []).filter((text) => OWN.test(text));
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
/** One expectation: `ok` null is "not judged" (reported). */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(38)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};
/** A bound on draw calls: failed on high, reported on another tier. */
const bound = (ok) => (tier === 'high' ? ok : null);

console.log('[mark] Headless Chrome has no real GPU: what is judged is what stands, what is drawn, what is said and what is kept, not GPU time.');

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

/** The browser contexts a group has open: closed when the group ends, however it ends. */
const opened = new Set();

/**
 * A page of its own, with storage of its own (or `opts.context`'s, for a second visit).
 * `opts.store`: what `zemanister.mark.v1` holds before the page's own scripts run.
 */
async function open(params = {}, opts = {}) {
  const context =
    opts.context ??
    (await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 }));
  if (!opts.context) {
    opened.add(context);
    await context.addInitScript(installKit);
    if (opts.store !== undefined) {
      await context.addInitScript(
        ([key, value]) => {
          try {
            window.localStorage.setItem(key, value);
          } catch {
            // No storage: the page starts with none.
          }
        },
        [KEY, opts.store],
      );
    }
  }
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  url.searchParams.set('rocket', '3');
  url.searchParams.set('companion', '0');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The visit started on `world` and the mark system installed, or the script has failed: nothing can be checked. */
async function settle(page, world = 'moon') {
  const got = await within(page.evaluate(pageSettle, { world, ms: timeout }), timeout + 20000, `arriving on ${world}`);
  if (got.error) {
    const error = new Error(got.error);
    error.fatal = true;
    throw error;
  }
  return got;
}

const run = (page, fn, args, ms, what) => within(page.evaluate(fn, args), ms, what);
const go = async (page, world) => {
  const went = await run(page, (id) => window.__mk.go(id), world, timeout + 30000, `going to ${world}`);
  if (went) throw new Error(went);
};
/** No showers while a page drives the Moon or Mercury on its own business. */
const QUIET = { meteors: '0' };

/**
 * One group, if it was asked for. A group that throws has failed, and the next one is still
 * run on a page of its own; only a page with no mark system at all ends the script (the wiring
 * is not in: nothing can be checked). Whatever the group left open is closed.
 */
async function group(name, body) {
  if (!only.includes(name)) return;
  try {
    await body();
  } catch (error) {
    if (error.fatal) throw error;
    add(name, 'the group ran to its end', false, error.message);
  } finally {
    for (const context of opened) await context.close().catch(() => {});
    opened.clear();
  }
}

try {
  /* ---------------------------------------------------------------- offer */
  await group('offer', async () => {
    console.log('\n[mark] offer (checks 1, 2): the rider, the offer, the planting, and the page loaded again');
    const { context, page } = await open();
    await settle(page);
    const got = await run(page, pageOffer, undefined, 90000, 'the offer');
    record.offer = got;
    if (got.error) {
      add('offer', '1 a spot', false, got.error);
    } else {
      const o = got.offered;
      add('offer', '1 the rider is in the list', got.inList, got.inList ? "'mark:offer' is among the interactables before any stop" : "'mark:offer' is not in ctx.interactions.all");
      add('offer', '1 the offer stands', o.ok && o.focused === 'mark:offer' && o.rider === 'offer', o.ok ? `${num(o.seconds, 1)} s after the rover was put down (4 s since it was placed, ${MARK.rest} s of rest); focused "${o.focused}"` : `no offer in ${num(o.seconds, 1)} s: why "${o.why}"`);
      if (o.ok) {
        add('offer', '1 it is what the spot grows', Boolean(o.offer) && o.offer.species === got.spot.species, `offered "${o.offer && o.offer.species}", the spot was found as "${got.spot.species}"`);
        add('offer', '1 the first is a card', Boolean(o.offer) && o.offer.card === true && o.card, `state.offer.card ${o.offer && o.offer.card}; the focused item ${o.card ? 'carries a card' : 'carries none'}`);
        add('offer', '1 the prompt is spoken', /Plant an? /.test(o.spoken) && /^Plant an? .+ here$/.test(o.prompt), `prompt "${o.prompt}"; the live region: "${o.spoken}"`);
        add('offer', '1 the list did not change', o.items === 0, `${o.items} more interactables than before the stop`);
        add(
          'offer',
          'the meteors count it free',
          got.meteors === null ? null : got.meteors.free === true && got.meteors.offer === true,
          got.meteors === null
            ? 'no meteors on this world'
            : `free ${got.meteors.free}${got.meteors.free ? '' : ` (why "${got.meteors.why}")`} with the offer ${got.meteors.offer ? 'still in focus' : 'gone'}, ${num(got.meteors.waited, 1)} s on: once the 20 s the meteors hold after a rover is put down were over`,
        );
        const a = got.after;
        if (!got.planted || !a || !a.entry) {
          add('offer', '1 interact plants', false, 'nothing was listed within 1 s of the press');
        } else {
          const full = a.entry.height / a.entry.share;
          const first = Math.max(MARK.first, Math.min(1, MARK.sprout / full));
          add('offer', '1 interact plants', a.entry.days < 0.01 && a.entry.tender === true && a.entry.standing === true, `"${a.entry.species}", ${num(a.entry.days * 86400, 0)} s old, tender ${a.entry.tender}, standing ${a.entry.standing}`);
          add('offer', '1 at its first share', Math.abs(a.entry.share - first) / first <= 0.03, `share ${num(a.entry.share, 4)} of ${num(full)} m; the law's first share is ${num(first, 4)}`);
          add('offer', '1 it is kept', a.stored === 1, `${a.stored} record(s) under ${KEY}`);
          add('offer', '1 the wild cells as they were', a.cells > 0, a.cells > 0 ? `${a.cells} cells held before and after: the same digest` : a.cells === 0 ? 'no cell was held both before and after' : 'a cell changed');
          add('offer', '1 it is drawn', a.kind === 1, `${a.kind} more instance(s) of its kind in the meshes`);
          add('offer', '1 draw calls', bound(a.calls <= 2), `${a.calls} more than before the press (its ring, and its kind's mesh if no wild one was in the picture)`);
          add('offer', '1 nothing is taken', a.taken === false, a.taken ? 'a cinematic, a locked input or a scripted view in the 3 s after' : 'no cinematic, the input and the camera the visitor\'s');
          add('offer', '1 one notice', own(a.notices).length === 1 && own(a.notices)[0].startsWith('Planted:'), show(a.notices));
          add('offer', '1 its card joins the list', a.items === 1 && a.listed && a.rider === 'parked', `${a.items} more interactable(s), its own ${a.listed ? 'among them' : 'missing'}; the rider "${a.rider}"`);

          // Check 2: the same browser, the page loaded again.
          await page.reload({ waitUntil: 'load', timeout });
          await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
          await settle(page);
          const again = await run(page, pageAgain, { x: a.entry.x, z: a.entry.z }, 60000, 'the second visit');
          record.again = again;
          add('offer', '2 it is there again', again.count === 1 && Boolean(again.entry) && again.entry.standing === true && again.off < 0.011 && again.listed, again.entry ? `${again.count} kept; standing ${again.entry.standing}, ${num(again.off * 100, 1)} cm from where it was planted, its card ${again.listed ? 'in the list' : 'missing'}` : `${again.count} kept`);
          if (again.far) add('offer', '2 wherever the rover is', again.far.standing && again.far.listed && again.far.visited, `from ${num(again.far.metres, 0)} m: standing ${again.far.standing}, its card in the list ${again.far.listed}, visited by the plants' forEach ${again.far.visited}`);
        }
      }
    }
    await context.close();
  });

  /* ------------------------------------------------------------------ law */
  await group('law', async () => {
    console.log('\n[mark] law (check 3): the heights by the law');
    const { context, page } = await open(QUIET);
    await settle(page);
    const got = await run(page, pageLaw, { ages: AGES, steps: 200, over: MARK.over }, 120000, 'the law');
    record.law = got;
    for (const name of ['tree', 'small']) {
      const kind = got.kinds[name];
      if (kind.error) {
        add('law', `3 a ${name}`, false, kind.error);
        continue;
      }
      const worst = kind.rows.reduce((most, row) => Math.max(most, Math.abs(row.height - kind.full * lawShare(kind.full, row.days)) / (kind.full * lawShare(kind.full, row.days))), 0);
      add('law', `3 a ${name}: seven ages`, worst <= 0.01, `"${kind.species}", ${num(kind.full)} m full grown: ${kind.rows.map((row) => `${num(row.height)} m`).join(', ')} at 0, 1 min, 10 min, 1, 7, 14 and 30 days; furthest from the law ${num(worst * 100, 2)}%`);
      const grown = kind.rows[kind.rows.length - 1].height;
      add('law', `3 a ${name}: full grown`, Math.abs(grown - kind.full) / kind.full <= 0.01, `${num(grown)} m at 30 days; its largest size x ${MARK.over} x its shape's height is ${num(kind.full)} m`);
      if (name === 'tree') add('law', '3 it never falls', kind.falls === 0, `${kind.falls} of 200 ages from 0 to 15 days stood lower than the one before`);
    }
    add('law', '3 the clock', !got.clock.error && Math.abs(got.clock.byClock - got.clock.byAge) / got.clock.byAge <= 0.01 && got.clock.shift === 0, got.clock.error ? got.clock.error : `${num(got.clock.byClock, 3)} m with the clock three days on, ${num(got.clock.byAge, 3)} m planted three days ago; the clock put back (${got.clock.shift})`);
    await context.close();
  });

  /* ----------------------------------------------------------------- firm */
  await group('firm', async () => {
    console.log('\n[mark] firm (checks 4, 5): a sapling gives way, a tree stops the rover');
    const { context, page } = await open();
    await settle(page);
    await go(page, 'venus');
    const first = await run(page, pageFirm, { species: 'ember-tree', drives: true }, 90000, 'the sapling');
    record.firm = { first };
    if (first.error) {
      add('firm', '4 a spot', false, first.error);
    } else {
      const { out: seen, id, spot } = first;
      add('firm', '4 a sprout is no trunk', seen.fresh.firm === false, `firm ${seen.fresh.firm} at ${num(seen.fresh.laid)} m`);
      add('firm', '4 it gives way', seen.through.passed && seen.through.speedAfter > 4 && seen.through.bending > 0 && seen.through.broken === false, seen.through.passed ? `driven over: ${num(seen.through.speedAfter, 1)} m/s half a second past it, ${seen.through.bending} plant(s) bending on the way, broken ${seen.through.broken}` : `the rover did not get past it (nearest ${num(seen.through.nearest, 1)} m, ${num(seen.through.end.south, 1)} m south of it at the end)`);
      const ages = await run(page, pageFirmAges, { id, x: spot.x, z: spot.z, ages: [0.5, 7] }, 30000, 'the ages');
      record.firm.ages = ages;
      add('firm', '4 half a day: a sapling', ages[0].firm === false, `firm ${ages[0].firm} at ${num(ages[0].laid)} m`);
      add('firm', '4 a week: a tree', ages[1].firm === true && ages[1].colliders === 1, `firm ${ages[1].firm} at ${num(ages[1].laid)} m, ${ages[1].colliders} more collider(s)`);
      const stopped = await run(page, pageStops, { x: spot.x, z: spot.z }, 30000, 'the drive at the tree');
      record.firm.stopped = stopped;
      add('firm', '4 it stops the rover', stopped.south > 0.3 && stopped.speed < 0.5 && stopped.fastest > 3, `after 4.5 s of throttle: ${num(stopped.speed, 1)} m/s, ${num(stopped.south, 1)} m short of it and ${num(stopped.aside, 1)} m aside (it came at ${num(stopped.fastest, 1)} m/s)`);
      const watched = await run(page, pageWatched, { species: 'ember-tree', x: spot.x, z: spot.z }, 90000, 'the sizes');
      record.firm.watched = watched;
      if (watched.near) {
        add('firm', '5 not into the hull', Math.abs(watched.near.laid - watched.near.before) < 1e-6 && watched.near.firm === false, `aged a week 3.6 m from the rover: ${num(watched.near.before)} m before, ${num(watched.near.laid)} m after, firm ${watched.near.firm}`);
        add('firm', '5 once the rover has left', watched.far.firm === true && Math.abs(watched.far.laid - watched.far.height) / watched.far.height <= 0.03, `from 14 m: ${num(watched.far.laid)} m of the law's ${num(watched.far.height)} m, firm ${watched.far.firm}`);
      }
      if (watched.under) add('firm', '10 not put back into the hull', watched.under.dug === 'undo' && watched.under.notices.some((text) => text.startsWith('Back up a little')) && watched.under.rider === 'undo' && !watched.under.listed && watched.under.back.notices.some((text) => text.startsWith('Put back: your ')) && watched.under.back.listed === true && watched.under.back.firm === true, `dug up (the rider "${watched.under.dug}"); with the rover on the spot: ${show(watched.under.notices)}, the rider "${watched.under.rider}", listed ${watched.under.listed}; from 2.4 m: ${show(watched.under.back.notices)}, standing on its spot ${watched.under.back.listed} (as "${watched.under.back.id}", ${num(watched.under.back.days, 1)} days old), firm ${watched.under.back.firm}`);
      else if (watched.under === null) add('firm', '10 not put back into the hull', false, 'the card of the tree did not come up from 2.4 m');
      if (watched.watched) add('firm', '5 a sprout grows while watched', watched.watched.laid > watched.watched.before * 1.5, `from 5 m, five minutes on: ${num(watched.watched.before)} m to ${num(watched.watched.laid)} m`);
      if (watched.card) add('firm', '5 not under its own card', watched.card.up && Math.abs(watched.card.held - watched.card.before) < 1e-6 && watched.card.left > watched.card.before * 1.02, watched.card.up ? `${num(watched.card.before, 3)} m with the card up, ${num(watched.card.held, 3)} m 1.6 s on, ${num(watched.card.left, 3)} m once the rover had left it` : 'its card did not come up from 2 m');
      if (watched.error) add('firm', '5 the sizes', false, watched.error);
    }
    await go(page, 'mars');
    const bottle = await run(page, pageFirm, { species: 'bottle-tree', drives: false }, 60000, 'the bottle tree');
    if (bottle.error) {
      add('firm', '4 a bottle tree', false, bottle.error);
    } else {
      const ages = await run(page, pageFirmAges, { id: bottle.id, x: bottle.spot.x, z: bottle.spot.z, ages: [1 / 24, 1] }, 30000, 'the bottle tree\'s ages');
      record.firm.bottle = ages;
      add('firm', '4 a bottle an hour old', ages[0].firm === false, `firm ${ages[0].firm} at ${num(ages[0].laid)} m (a bulb, not a trunk)`);
      add('firm', '4 a bottle a day old', ages[1].firm === true, `firm ${ages[1].firm} at ${num(ages[1].laid)} m`);
    }
    await context.close();
  });

  /* --------------------------------------------------------------- tender */
  await group('tender', async () => {
    console.log('\n[mark] tender (check 6): what was just planted does not snap; a grown one does, and comes back');
    for (const [world, species] of [
      ['saturn', 'frost-fern'],
      ['uranus', 'flat-pine'],
    ]) {
      const { context, page } = await open();
      await settle(page);
      await go(page, world);
      const got = await run(page, pageOver, { species }, 60000, `driving on over the ${species}`);
      record[`tender-${world}`] = got;
      // The rover's centre within its half width (0.93 m) of the plant, at a wild snapping plant's speed (2.5 m/s) or more:
      // it went over it. What the world counts as snapped beside the planted one is a wild plant that stood in the way
      // (a wild frost fern must snap: check 13), so it is told, not held against the planted one.
      const over = !got.error && got.nearest <= 0.93 && got.speedThere >= 2.5;
      add(
        'tender',
        `6 ${world}: driven straight on`,
        got.error ? false : !over ? null : got.broken === false && got.tender === true && got.standing === true && got.bending > 0,
        got.error
          ? got.error
          : `"${got.species}" planted by the offer, the rover on at boost (${num(got.fastest, 1)} m/s; ${num(got.speedThere, 1)} m/s where its centre passed ${num(got.nearest, 2)} m from the plant${over ? '' : ': it did not go over it'}): broken ${got.broken}, tender ${got.tender}, standing ${got.standing}, ${got.bending} bending on the way; ${got.wild} wild one(s) in its way snapped`,
      );
      await context.close();
    }
    const { context, page } = await open();
    await settle(page);
    await go(page, 'mars');
    const got = await run(page, pageSnap, { species: 'rust-thorn', mend: MARK.mend }, 60000, 'the rust thorn');
    record['tender-mars'] = got;
    if (got.error) {
      add('tender', '6 a rust thorn', false, got.error);
    } else {
      const told = got.notices.filter((text) => text.startsWith('You drove through'));
      add('tender', '6 two days old it snaps', got.tender === false && got.broken === true, `tender ${got.tender}; driven through at boost: broken ${got.broken}`);
      add('tender', '6 said once', told.length === 1, show(got.notices));
      add('tender', '6 it stands again', got.mended && got.mendedIn <= 1.5 && got.world, `${got.drove ? 'driven' : 'put'} ${MARK.mend} m on: standing again ${got.mended ? `${num(got.mendedIn, 1)} s later` : 'never'}, on the same world ${got.world}`);
    }
    await context.close();
  });

  /* ----------------------------------------------------------------- many */
  await group('many', async () => {
    console.log('\n[mark] many (checks 7, 8): five and no sixth; the refusals');
    const { context, page } = await open(QUIET);
    await settle(page);
    const got = await run(page, pageMany, undefined, 120000, 'the refusals');
    record.many = got;
    if (got.error) {
      add('many', '7 a spot', false, got.error);
    } else {
      add('many', '7 five', got.ids.length === MARK.perWorld && got.ids.every(isId) && new Set(got.ids).size === MARK.perWorld, got.ids.join(', '));
      add('many', '7 no sixth', got.sixth === 'full' && got.dug === MARK.perWorld, `a sixth: "${got.sixth}"; ${got.dug} dug up afterwards`);
      if (got.atRest) add('many', '7 at rest: full', got.atRest.why === 'full' && got.atRest.offer === null, `why "${got.atRest.why}" after 6.5 s at rest on soil`);
      add('many', '7 two metres from another', got.near === 'near-another', `"${got.near}"`);
      add('many', '8 a place', got.zone === 'zone' && got.zoneSpot === 'no-soil' && got.zoneOffer === false, `standing in it: "${got.zone}"; its spawn as a spot: "${got.zoneSpot}"; an offer in 5 s at rest there: ${got.zoneOffer}`);
      add('many', '8 a road', got.road === undefined ? null : got.road === 'no-soil', got.road === undefined ? 'this world has no road of three points' : `"${got.road}"`);
      add('many', '8 the lake', got.lake === undefined ? null : got.lake === 'no-soil', got.lake === undefined ? 'no body of water here' : `"${got.lake}"`);
      add('many', '8 past the radius', got.past === 'no-soil', `"${got.past}"`);
      add('many', '8 a run', got.run === undefined ? null : got.run === 'run', got.run === undefined ? 'no activity of this world to start' : `"${got.run}"`);
      add('many', '8 weightless', got.weightless === 'weightless', `"${got.weightless}"`);
      add('many', '8 paused', got.paused === 'paused', `"${got.paused}"`);
      add('many', '8 aboard', got.busy === undefined ? null : got.busy === 'busy', got.busy === undefined ? 'the lander could not be boarded' : `"${got.busy}"`);
      if (got.driving) add('many', '8 driving: never an offer', got.driving.seen === false && got.driving.slowest > 0.6, `4 s over open ground at ${num(got.driving.slowest, 1)} m/s or more: an offer ${got.driving.seen ? 'was seen' : 'was never up'}`);
    }
    await context.close();
  });

  /* ------------------------------------------------------------------- no */
  await group('no', async () => {
    console.log('\n[mark] no (checks 9, 22): the offer goes, takes no for an answer, and never changes the list');
    const { context, page } = await open(QUIET);
    await settle(page);
    const got = await run(page, pageNo, { rest: MARK.restQuiet }, 300000, 'the refusals in a row');
    record.no = got;
    if (got.error && !got.cycles) {
      add('no', '9 a spot', false, got.error);
    } else {
      const c = got.cycles;
      const all = c.every((row) => row.got);
      add('no', '9 six offers', all, all ? `after ${c.map((row) => num(row.rest, 1)).join(', ')} s of rest` : `offer ${c.findIndex((row) => !row.got) + 1} never came (why "${(c.find((row) => !row.got) || {}).why}")`);
      if (all) {
        add('no', '9 gone on pulling away', c.every((row) => row.gone && row.goneIn <= 0.35), `parked ${c.map((row) => num(row.goneIn, 2)).join(', ')} s after the throttle`);
        add('no', '9 its ring with it', c.every((row) => row.collars === 0 && row.collarsUp === 1), `${c.map((row) => `${row.collarsUp} to ${row.collars}`).join(', ')} band(s)`);
        add('no', '9 three: a 4 s stop', c[2].dueAfter === MARK.restIgnored && c[3].rest >= MARK.restIgnored - 0.1, `due ${c[2].dueAfter} s after the third; the fourth came at ${num(c[3].rest, 1)} s of rest`);
        add('no', '9 six: a 20 s stop', c[5].dueAfter === MARK.restQuiet && c[5].ignored === 6, `due ${c[5].dueAfter} s, ${c[5].ignored} in a row`);
        add('no', '9 quiet', got.quiet.early === false && got.quiet.at10 === 'parked' && got.quiet.got && got.quiet.rest >= MARK.restQuiet - 0.1, `nothing in the first 10 s at rest (${got.quiet.at10}); an offer at ${num(got.quiet.rest, 1)} s: ${got.quiet.got}`);
        add('no', '22 the list is the same', c.every((row) => row.same), c.every((row) => row.same) ? 'the same items in the same order before each stop, with the offer up and after each pull-away' : 'the list of interactables changed round an offer');
        add('no', '22 the rider at the spot or parked', got.strayed === 0, `${got.strayed} frame(s) with the rider anywhere else`);
      }
      if (got.paused) add('no', '9 a pause', got.paused.rider === 'parked' && got.paused.collars === 0 && got.paused.before > 0.9 && got.paused.band === 0, `the rider "${got.paused.rider}", ${got.paused.collars} band(s) wanted, the white band ${num(got.paused.before, 2)} of its height before and ${num(got.paused.band, 2)} after, the mesh ${got.paused.visible ? 'drawn' : 'hidden'}, on the very call`);
      if (got.error) {
        add('no', '9 another world', false, got.error);
      } else {
        add('no', '9 another world', got.before > 3 && got.landed === 3, `${got.before} in a row before, ${got.landed} on landing`);
        add('no', '9 a planting', isId(got.plantedId) && got.planted.ignored === 0 && got.planted.due === MARK.rest, `"${got.plantedId}": ${got.planted.ignored} in a row, due ${got.planted.due} s`);
      }
    }
    await context.close();
  });

  /* ------------------------------------------------------------------ dig */
  await group('dig', async () => {
    console.log('\n[mark] dig (check 10): digging up, and putting back');
    const { context, page } = await open(QUIET);
    await settle(page);
    const got = await run(page, pageDig, { undoFar: 30 }, 120000, 'the digging');
    record.dig = got;
    if (got.error) {
      add('dig', '10 a spot', false, got.error);
    } else {
      add('dig', '10 its card', got.focused && got.title.startsWith('Your ') && got.prompt === 'Dig it up', `"${got.title}", prompt "${got.prompt}"`);
      // (What the feature said: the passport's home stamp is said in these seconds of a first visit, and is not its line.)
      add('dig', '10 one press, 5 s, one press', got.slow.there && own(got.slow.notices).length === 2 && own(got.slow.notices).every((text) => text.startsWith('Press again')), `still there ${got.slow.there}; said: ${show(got.slow.notices)}`);
      add('dig', '10 the first press asks', got.dug.asked.there && own(got.dug.asked.notices).length === 1 && own(got.dug.asked.notices)[0].startsWith('Press again to dig up'), show(got.dug.asked.notices));
      add('dig', '10 the second digs', got.dug.gone && got.dug.stored === 0 && got.dug.colliders <= 0 && got.dug.notices.includes('Dug up. Press again here to put it back.'), `listed ${got.dug.gone ? 'no more' : 'still'}, ${got.dug.stored} kept, ${got.dug.colliders} collider(s) more; said: ${show(got.dug.notices)}`);
      add('dig', '10 the way back is offered', got.dug.rider === 'undo' && got.dug.focus && /^Put the .+ back$/.test(got.dug.prompt) && got.dug.spoken.includes('Put the'), `the rider "${got.dug.rider}", prompt "${got.dug.prompt}"; the live region: "${got.dug.spoken}"`);
      add('dig', '10 a third press puts it back', got.back.count === 1 && got.back.same && got.back.rider === 'parked' && got.back.notices.some((text) => text.startsWith('Put back: your ')), `${got.back.count} listed; the record ${got.back.same ? 'as it was' : `changed: ${JSON.stringify(got.back.kept)} to ${JSON.stringify(got.back.back)}`}; said: ${show(got.back.notices)}`);
      if (got.again === null) {
        add('dig', '10 dug again', false, 'the card of the plant that was put back did not come up');
      } else {
        add('dig', '10 left behind: final', got.left.undo === null && got.left.rider === 'parked' && got.left.count === 0, `34 m off: undo ${JSON.stringify(got.left.undo)}, the rider "${got.left.rider}", ${got.left.count} listed`);
        add('dig', '10 a seed again', got.seed.ok && /^Plant an? /.test(got.seed.prompt), got.seed.ok ? `"${got.seed.prompt}"` : `no offer at the spot (why "${got.seed.why}")`);
      }
    }
    await context.close();
  });

  /* --------------------------------------------------------------- worlds */
  await group('worlds', async () => {
    console.log('\n[mark] worlds (check 11): every world has soil, and a name for what grows');
    const { context, page } = await open(QUIET);
    await settle(page);
    const got = await run(page, pageWorlds, { ms: timeout }, 1500000, 'the tour of the worlds');
    record.worlds = got;
    for (const row of got.rows) {
      add('worlds', `11 ${row.world}`, !row.error && isId(row.id) && row.standing === true, row.error ? row.error : `"${row.species}" ${num(row.metres, 0)} m from the port's spawn: ${row.id}, standing ${row.standing}`);
    }
    add('worlds', '11 a name for each', got.audit.length === 0, got.audit.length === 0 ? `${got.rows.length} worlds, every species that takes root has a singular, nothing sleeps` : got.audit.join('; '));
    add('worlds', '11 no failure', got.failures.length === 0, got.failures.length === 0 ? '__zemanister.failures is empty' : got.failures.join('; '));
    await context.close();
  });

  /* --------------------------------------------------------------- budget */
  await group('budget', async () => {
    console.log('\n[mark] budget (check 12): the Moon, the lander standing: what was planted by itself, and a strike\'s dust beside it');
    const { context, page } = await open();
    await settle(page);
    const got = await run(page, pageBudget, { near: PLANT_NEAR[tier] }, 1800000, 'the views');
    record.budget = got;
    const limit = MOON_BUDGET[tier];
    add('budget', '12 the lander stands', got.lander === true, `ctx.flight.built ${got.lander}`);
    if (got.error) {
      add('budget', '12 five in view', false, got.error);
    } else {
      const WAYS = ['ahead', 'to the left', 'behind', 'to the right'];
      const where = (view) => `"${view.zone}" looking ${WAYS[view.quarter]}`;
      const signed = (count) => `${count >= 0 ? '+' : ''}${count}`;
      // What planting cost a view, by its two steady counts (kit.pair), and what the plants and the rings say was drawn for it.
      const cost = (view) => view.planted.least - view.bare.least;
      const allotted = (view) => view.opened + view.casters + (view.rings ? 1 : 0);
      const byZone = (views, pick) => [...new Set(views.map((view) => view.zone))].map((zone) => `${zone} ${Math.max(...views.filter((view) => view.zone === zone).map(pick))}`).join(', ');
      const b = got.busiest;
      const species = new Set(b.planted.map((plant) => plant.species)).size;
      add(
        'budget',
        '12 five in view',
        b.planted.length === 5 && species >= 3 ? true : null,
        `${b.planted.length} planted of ${species} species in the busiest view${b.rank > 1 ? ` that has soil in it (number ${b.rank} of the busiest)` : ''}, ${where(b)}, ${b.first} draw calls with nothing planted: ${b.planted.map((plant) => plant.species).join(', ')}`,
      );
      add(
        'budget',
        '12 every one is drawn',
        b.planted.length > 0 && b.tight === true && b.planted.every((plant) => plant.drawn === 1),
        `planted from inside the place (tight ${b.tight}): ${b.planted.map((plant) => `${plant.species} +${plant.drawn} (${num(plant.eye, 0)} m from the eye${plant.simple ? '' : `: no simple shape, drawn within ${PLANT_NEAR[tier]} m`})`).join(', ')}`,
      );
      add('budget', '12 none casts a shadow there', b.planted.every((plant) => !plant.caster), b.planted.some((plant) => plant.caster) ? `a caster was opened for: ${b.planted.filter((plant) => plant.caster).map((plant) => plant.species).join(', ')}` : 'no near mesh was opened with its shadow on');
      // The views that could be counted with the things planted, and those from which they could not be planted.
      const seen = got.views.filter((view) => !view.error);
      const blind = got.views.filter((view) => view.error);
      const around = seen.filter((view) => view.around);
      const untold = `${around.length > 0 ? `; ${around.length} of them counted with the things planted from the busiest spawn, nothing being planted from there (${where(around[0])}: ${around[0].around})` : ''}${blind.length > 0 ? `; NOT COUNTED: ${blind.map((view) => `${where(view)} (${view.error})`).join('; ')}` : ''}`;
      if (seen.length === 0) {
        add('budget', '12 from every place', false, `no view could be counted with the things planted${untold}`);
      } else {
        const most = seen.reduce((a, c) => (c.planted.most > a.planted.most ? c : a));
        add(
          'budget',
          '12 from every place',
          most.planted.most > limit ? bound(false) : blind.length > 0 ? null : bound(true),
          `most draw calls ${most.planted.most} of ${limit} at ${where(most)} with ${b.planted.length} planted and full grown and no strike (${byZone(seen, (view) => view.planted.most)})${untold}`,
        );
        // From a place of the Moon the plan allots what was planted one call for each mesh of its kinds that it opens alone,
        // and nothing else: no ring, no shadow caster (BATCH2-PLAN M9).
        const over = seen.filter((view) => cost(view) > view.opened || view.casters > 0 || view.opened > species);
        const dearest = seen.reduce((a, c) => (cost(c) > cost(a) ? c : a));
        // Every pair of a view as it read (kit.pair): a view that read over was counted again, whole, and the pair least over is the one judged.
        const pairs = (view) => (view.counts ?? []).map(([bare, planted, allowed]) => `${bare} bare and ${planted} planted for ${allowed} allowed`).join(', then ');
        const again = seen.filter((view) => view.tries > 1);
        add(
          'budget',
          '12 what was planted costs',
          over.length > 0 ? false : blind.length > 0 ? null : true,
          over.length > 0
            ? `more than the meshes it opened at: ${over.map((view) => `${where(view)} ${signed(cost(view))} (${view.planted.least} planted, ${view.bare.least} bare; ${view.opened} mesh(es) opened, ${view.casters} caster(s), the rings ${view.rings ? 'drawn' : 'not drawn'}; counted ${view.tries} time(s)${view.tries > 1 ? `, the pair least over is the one given: ${pairs(view)}` : ''})`).join('; ')}`
            : `by itself, each of ${seen.length} views back to back with the same view bare: at most ${signed(cost(dearest))} at ${where(dearest)} (${dearest.opened} mesh(es) of its kinds opened there), nothing at ${seen.filter((view) => cost(view) <= 0).length} of them; allotted (BATCH2-PLAN M9): one call for each planted species with no wild one of its kind in an open mesh (${species} planted), no ring, no caster${again.length > 0 ? `; ${again.length} view(s) read over at first and were counted again, whole: ${again.map((view) => `${where(view)} (${pairs(view)})`).join('; ')}` : ''}${untold}`,
        );
        add('budget', '12 tight in every place', seen.every((view) => view.tight && !view.rings), seen.every((view) => view.tight && !view.rings) ? 'state.tight at every spawn, the rings never visible' : `not so at: ${seen.filter((view) => !view.tight || view.rings).map(where).join(', ')}`);
        const top = got.views.find((view) => view.zone === b.zone && view.quarter === b.quarter);
        add(
          'budget',
          '12 the busiest view, planted',
          top.error ? null : cost(top) <= top.opened,
          top.error
            ? top.error
            : `${top.planted.least} draw calls with ${b.planted.length} planted and full grown (${top.planted.most} at the most), ${top.bare.least} before: ${signed(cost(top))} for ${top.opened} mesh(es) opened; of ${limit} (the count is REPORTED, BATCH2-PLAN M9; judged: it costs no more than the meshes it opened)`,
        );
        add('budget', '12 still tight there', top.error ? null : top.tight === true && top.rings === false, top.error ? top.error : `tight ${top.tight}, the rings visible ${top.rings}`);
      }
      // From open ground: the rings' one call, a call for each mesh opened, and one more in the shadow pass for a near mesh that casts.
      if (got.open.length === 0) add('budget', '12 open ground', null, 'no open soil 40 m from any of them to stand on');
      got.open.forEach((view, i) => {
        add(
          'budget',
          `12 open ground ${i + 1}: ${view.species}`,
          view.error ? null : cost(view) > allotted(view) ? false : bound(view.planted.most <= limit),
          view.error
            ? view.error
            : `${view.planted.least} draw calls from 40 m facing it (${view.planted.most} at the most, of ${limit}), ${view.bare.least} with nothing planted: ${signed(cost(view))} for ${view.opened} mesh(es) opened, ${view.casters} of them casting, and the rings (${view.bands} band(s), ${view.rings ? 'drawn' : 'not drawn'}); tight ${view.tight}`,
        );
      });
      add('budget', '12 a strike at every view', got.meteors ? got.views.every((view) => view.hit) : null, got.meteors ? `${got.views.filter((view) => view.hit).length} forced strikes over ${got.views.length} views` : 'no meteors system on this page: the views were counted without dust');
      // The strike's own cost is the meteors' (BATCH2-PLAN M9 allots a shower one call; scripts/meteors.mjs, check 11, holds it
      // to the budget): told here beside what was planted, by the same views with the same things planted.
      if (got.meteors && seen.length > 0) {
        const hardest = seen.reduce((a, c) => (c.struck > a.struck ? c : a));
        add(
          'budget',
          '12 a strike\'s dust beside it',
          null,
          `REPORTED, the meteors': with a strike's dust up the most is ${hardest.struck} of ${limit} at ${where(hardest)}: ${hardest.planted.least} there without it, of which ${signed(cost(hardest))} is what was planted, and ${signed(hardest.struck - hardest.planted.least)} the strike's. The strike's most by place: ${byZone(seen, (view) => view.struck - view.planted.least)}`,
        );
      }
    }
    add('budget', '12 the lap', null, 'not run here: node scripts/perf.mjs --worlds moon,venus,earth --quality all (nothing planted: unchanged from the last run on record)');
    await context.close();
  });

  /* ----------------------------------------------------------------- wild */
  await group('wild', async () => {
    console.log('\n[mark] wild (check 13): the wild plants are as they were');
    const { context, page } = await open(QUIET);
    await settle(page);
    const got = await run(page, pageWild, undefined, 180000, 'the wild plants');
    record.wild = got;
    if (got.error) {
      add('wild', '13 a spot', false, got.error);
    } else {
      add('wild', '13 the cells through a planting', got.planted.cells > 0 && got.dug.cells > 0, `${got.planted.cells} cells the same after the planting, ${got.dug.cells} after the digging-up (-1: one changed)`);
      add('wild', '13 a wild one bends', got.bends === null ? null : got.bends.bending > 0, got.bends === null ? 'no wild plant that bends with a lane to it was found' : `"${got.bends.id}": ${got.bends.bending} bending as the rover drove through`);
      add('wild', '13 a wild one snaps', got.snaps === null ? null : got.snaps.snapped >= 1, got.snaps === null ? 'no wild plant that snaps with a lane to it was found' : `"${got.snaps.id}": ${got.snaps.snapped} snapped at ${num(got.snaps.fastest, 1)} m/s`);
      add('wild', '13 a wild trunk stops the rover', got.stops === null ? null : got.stops.south > 0.2 && got.stops.speed < 1, got.stops === null ? 'no wild trunk with a lane to it was found' : `"${got.stops.id}": ${num(got.stops.speed, 1)} m/s and ${num(got.stops.south, 1)} m short of it after 4.5 s of throttle`);
    }
    add('wild', '13 the lab', null, 'not run here: __plantlab.audit() and bench() with ?lifelab=1, against a run before the change');
    await context.close();
  });

  /* ---------------------------------------------------------------- carry */
  await group('carry', async () => {
    console.log('\n[mark] carry (check 14): the carry, and the ring');
    {
      const { context, page } = await open();
      await settle(page);
      await go(page, 'ceres');
      const got = await run(page, pageCarry, undefined, 90000, 'the carry');
      record.carry = got;
      if (got.error) {
        add('carry', '14 a spot on Ceres', false, got.error);
      } else {
        add('carry', '14 it stands through the carry', got.carried && got.fell === 0 && got.moved === 0 && got.standing === true && got.off < 0.005, got.carried ? `planted ${num(got.metresIn, 1)} m inside the radius at bearing ${got.bearing}: standing on every frame (${got.fell} not), ${num(got.off * 100, 2)} cm from where it was` : 'the rover was not carried round in 25 s of driving out');
        add('carry', '14 no jump', null, `not judged here: node scripts/seam.mjs --url <url> --worlds ceres --bearings ${got.bearing}`);
      }
      await context.close();
    }
    {
      const { context, page } = await open();
      await settle(page);
      await go(page, 'wheel');
      const got = await run(page, pageRing, { length: RING_LENGTH }, 90000, 'the carry round the ring');
      record.ring = got;
      if (got.error) {
        add('carry', '14 the Wheel', false, got.error);
      } else {
        add('carry', '14 drawn before and after', got.before.kind >= 1 && got.after.kind >= 1 && got.before.standing && got.after.standing, `"${got.species}" ${num(got.metresIn, 1)} m inside the north end: ${got.before.kind} of its kind in the meshes the frame before the carry, ${got.after.kind} the frame after (the rover moved ${num(got.jump, 1)} m along z)`);
        add('carry', '14 ringed before and after', got.before.collars >= 1 && got.after.collars >= 1, `${got.before.collars} band(s) before, ${got.after.collars} after`);
      }
      await context.close();
    }
  });

  /* ----------------------------------------------------------------- back */
  await group('back', async () => {
    console.log('\n[mark] back (check 15): what a returning visitor is told');
    const seconds = Math.floor(Date.now() / 1000);
    // One ember tree on Venus (9.02 m full grown), planted five days ago.
    const store = (seen) => JSON.stringify({ v: 1, p: [['venus', 'ember-tree', 4000, 6000, seconds - 5 * 86400, 214, 902]], seen, told: 3 });
    const line = `Welcome back. The ember tree you planted on Venus is 5 days old and stands ${num(9.02 * lawShare(9.02, 5), 1)} m.`;
    {
      const { context, page } = await open(QUIET, { store: store(seconds - 5 * 86400) });
      await settle(page);
      const got = await run(page, pageHeard, { seconds: 15 }, 60000, 'the welcome');
      record.back = got;
      const said = got.notices.filter((notice) => notice.text.startsWith('Welcome back'));
      add('back', '15 welcome back', said.length === 1 && said[0].text === line && said[0].at >= MARK.welcome - 0.3 && said[0].at <= 12, said.length ? `"${said[0].text}" ${num(said[0].at, 1)} s after the start (${said.length} said)` : `not said in 15 s; said: ${show(got.notices.map((notice) => notice.text))}`);
      await context.close();
    }
    {
      const { context, page } = await open(QUIET, { store: store(seconds - 3600) });
      await settle(page);
      const got = await run(page, pageHeard, { seconds: 15 }, 60000, 'the hour away');
      add('back', '15 an hour away: nothing', !got.notices.some((notice) => notice.text.startsWith('Welcome back')), show(got.notices.map((notice) => notice.text)));
      await context.close();
    }
    {
      const { context, page } = await open(QUIET, { store: store(seconds - 5 * 86400) });
      await settle(page);
      const got = await run(page, pageHeard, { seconds: 32, pauseAt: 3, resumeAt: 20 }, 90000, 'the paused welcome');
      const said = got.notices.filter((notice) => notice.text.startsWith('Welcome back'));
      add('back', '15 not under a pause', said.length === 1 && said[0].at >= 25.5 && said[0].at <= 30, said.length ? `said ${num(said[0].at, 1)} s after the start, paused from 3 to 20 s (nine seconds of free time: 26 s)` : 'not said in 32 s');
      await context.close();
    }
    {
      const { context, page } = await open(QUIET);
      await settle(page);
      const got = await run(page, pageArrive, { world: 'venus' }, 300000, 'the arrivals');
      record.arrive = got;
      if (got.error) {
        add('back', '15 on landing', false, got.error);
      } else {
        const first = got.arrivals[0].filter((text) => text.startsWith('Yours on Venus:'));
        add('back', '15 on landing', first.length === 1 && (POINTS.some((point) => first[0].includes(`to the ${point}`)) || first[0].includes('beside the rover')), show(got.arrivals[0]));
        add('back', '15 once a visit', !got.arrivals[1].some((text) => text.startsWith('Yours ')), `a second arrival: ${show(got.arrivals[1])}`);
      }
      await context.close();
    }
  });

  /* ---------------------------------------------------------------- store */
  await group('store', async () => {
    console.log('\n[mark] store (check 16): bad stores, and a store that refuses');
    const seconds = Math.floor(Date.now() / 1000);
    const good = (world, n) => [world, 'glass-lily', 1000 + n * 700, -2000, seconds - (n + 1) * 3600, 30, 150];
    const mixed = JSON.stringify({
      v: 1,
      p: [['nowhere', 'glass-lily', 0, 0, seconds, 0, 150], ['moon', '<script>', 0, 0, seconds, 0, 150], ['moon', 'glass-lily', 0, 0, 5, 0, 150], ...Array.from({ length: 9 }, (_, n) => good('moon', n)), good('mars', 20)],
      seen: seconds,
      told: 0,
    });
    for (const [name, store, expect] of [
      ['broken JSON', '{', 0],
      ['another version', '{"v":2,"p":[]}', 0],
      ['13 000 characters', JSON.stringify({ v: 1, p: [good('moon', 0)], seen: seconds, told: 0, pad: 'x'.repeat(13000) }), 0],
      ['bad entries among good ones', mixed, 6],
    ]) {
      const { context, page } = await open(QUIET, { store });
      await settle(page);
      const got = await run(page, pageStore, undefined, 20000, `the store: ${name}`);
      record[`store-${name}`] = got;
      const moon = got.list.filter((entry) => entry.world === 'moon');
      const oldest = moon.length === 0 || moon.every((entry) => entry.days * 24 > 4.5);
      add('store', `16 ${name}`, got.failures.length === 0 && got.list.length === expect && (expect !== 6 || (moon.length === MARK.perWorld && oldest)), `the game started, ${got.failures.length} failure(s), ${got.list.length} planted thing(s) of ${expect}${expect === 6 ? `: ${moon.length} on the Moon${oldest ? ', the oldest' : ', NOT the oldest'}, ${got.list.length - moon.length} on Mars` : ''}`);
      if (name === 'bad entries among good ones') {
        await run(page, () => window.__mk.m().dig('all'), undefined, 10000, 'clearing the page');
        const refused = await run(page, pageRefused, undefined, 30000, 'the refusing store');
        record.refused = refused;
        add('store', '16 a store that refuses', !refused.error && isId(refused.id) && refused.count === 1 && refused.storage === 'full', refused.error ? refused.error : `planted "${refused.id}", ${refused.count} listed for the visit, storage "${refused.storage}"`);
        // (One notice of the feature's: the passport's home stamp is said in these seconds of a first visit. "keeps it" is looked for in all that was said.)
        if (!refused.error) add('store', '16 the one notice says so', own(refused.notices).length === 1 && /^Planted: .+ This browser is not keeping it: it will last for this visit only\.$/.test(own(refused.notices)[0]) && !refused.notices.some((text) => text.includes('keeps it')), show(refused.notices));
        if (!refused.error) add('store', '16 nor "keeps it" later in the visit', isId(refused.again.id) && own(refused.again.notices).length === 1 && / left for /.test(own(refused.again.notices)[0]) && !refused.again.notices.some((text) => text.includes('keeps it')), `dug up and planted again ("${refused.again.id}"): ${show(refused.again.notices)}`);
      }
      await context.close();
    }
  });

  /* ---------------------------------------------------------------- moved */
  await group('moved', async () => {
    console.log('\n[mark] moved (check 17): a world that changed under a planted thing');
    const { context, page } = await open(QUIET);
    await settle(page);
    const injected = await run(page, pageInject, { world: 'venus', days: 5 }, 120000, 'the injection');
    record.inject = injected;
    if (injected.error) {
      add('moved', '17 the injection', false, injected.error);
    } else {
      await page.reload({ waitUntil: 'load', timeout });
      await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
      await settle(page);
      // The arrival's line and the two that say what was moved wait five free seconds each.
      const got = await run(page, pageMoved, { world: 'venus', spots: injected.spots, onFence: 0.5, wait: 19000 }, 150000, 'the arrival');
      record.moved = got;
      if (got.error) {
        add('moved', '17 the arrival', false, got.error);
      } else {
        const moved = got.notices.filter((text) => text.includes('was moved'));
        for (const [name, key] of [
          ['on a road', 'road'],
          ['in a place', 'zone'],
        ]) {
          const row = got[key];
          add('moved', `17 ${name}`, row === null ? null : row.standing === true && row.off > 0 && row.off <= 12.5 && row.clear === true, row === null ? 'no such spot was found on Venus' : `standing ${row.standing}, moved ${num(row.off, 1)} m, off fenced ground ${row.clear}${row.asleep ? ' (asleep)' : ''}`);
        }
        add('moved', '17 said', moved.length === [got.road, got.zone].filter((row) => row && row.standing).length && moved.length > 0, show(got.notices));
        if (got.open) add('moved', '17 a kind the world does not have', got.open.standing === true && got.open.species === injected.spots.open.species && Math.abs(got.open.days - 5) < 0.01 && got.open.off < 0.02, `stands as "${got.open.species}" (the spot grows "${injected.spots.open.species}"), ${num(got.open.days, 2)} days old, ${num(got.open.off * 100, 1)} cm from its spot`);
        add('moved', '17 saved as it stands', got.count === injected.count && !got.stored.includes('no-such-kind'), `${got.count} of ${injected.count} listed; kept as: ${got.stored.join(', ')}; audit: ${got.audit.length ? got.audit.join('; ') : 'nothing'}`);
      }
    }
    await context.close();
  });

  /* ----------------------------------------------------------------- calm */
  await group('calm', async () => {
    console.log('\n[mark] calm (check 18): reduced motion');
    const { context, page } = await open({ ...QUIET, motion: 'reduced' });
    await settle(page);
    const got = await run(page, pageCalm, undefined, 60000, 'reduced motion');
    record.calm = got;
    if (got.error) {
      add('calm', '18 a spot', false, got.error);
    } else {
      add('calm', '18 the ring does not breathe', got.ring.visible && got.ring.most - got.ring.least < 1e-6 && got.ring.most > 0.5, `its radius on 30 frames: ${num(got.ring.least, 4)} to ${num(got.ring.most, 4)} m`);
      add('calm', '18 one lay', got.planted === 1 && got.packs <= 2 && Math.abs(got.rose.laid - got.rose.height) / got.rose.height < 0.03, `${got.packs} packing(s) of the meshes in the second after the press (six with the rise); it stands ${num(got.rose.laid, 3)} m of ${num(got.rose.height, 3)} m at once`);
      add('calm', '18 gone at once in a place', got.inside.gone && got.inside.frames <= 6 && got.inside.tight === true && got.before.collars >= 1, `${got.before.collars} band(s) outside; inside "${got.inside.zone}": gone after ${got.inside.frames} frame(s), tight ${got.inside.tight}`);
    }
    await context.close();
  });

  /* ------------------------------------------------------------------- ui */
  await group('ui', async () => {
    console.log('\n[mark] ui (check 19): the passport\'s panel, and a tap');
    const { context, page } = await open(QUIET);
    await settle(page);
    const openPanel = async () => {
      await page.click('.hud-passport');
      await page.waitForFunction(() => document.querySelector('#passport')?.classList.contains('is-on') === true, null, { timeout: 5000 });
      await page.waitForTimeout(400);
      const panel = await page.evaluate(pagePanel);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      return panel;
    };
    const empty = await openPanel();
    if (empty === null) {
      add('ui', '19 the panel', null, 'no ".pl" in the passport dialog: the wiring (src/ui/passport.ts) is not in');
    } else {
      add('ui', '19 nothing planted', empty.count.startsWith('Nothing planted yet. Stop on open ground') && empty.lines.length === 0, `"${empty.count}"`);
      const two = await run(page, pageTwo, undefined, 180000, 'two plantings');
      const full = two.error ? null : await openPanel();
      record.ui = { empty, two, full };
      add('ui', '19 two on two worlds', full !== null && two.ids.every(isId) && full.count === '2 planted on 2 worlds' && full.lines.length === 2, full === null ? two.error : `"${full.count}": ${show(full.lines)}`);
      if (full) add('ui', '19 read-only, in the scroll', full.inBody && full.stops === 0, `inside the dialog's body ${full.inBody}; ${full.stops} thing(s) Tab would stop at; the note: "${full.note}"`);
    }
    await context.close();
    const phone = await open(QUIET, { mobile: true });
    await settle(phone.page);
    const chip = await run(phone.page, pageChip, undefined, 60000, 'the chip');
    if (chip.error || !chip.offered) {
      add('ui', '19 a tap plants', false, chip.error || `no offer on the phone (why "${chip.why}")`);
    } else {
      await phone.page.tap('.card-go');
      await phone.page.waitForTimeout(1200);
      const count = await phone.page.evaluate(() => window.__mk.m().list().length);
      add('ui', '19 a tap plants', chip.button && chip.shown && count === 1, `the prompt is a ${chip.button ? 'button' : 'thing that is no button'} ("${chip.label.trim()}"); ${count} planted after the tap`);
    }
    await phone.context.close();
  });

  /* ------------------------------------------------------------------ off */
  await group('off', async () => {
    console.log('\n[mark] off (check 20): ?mark=0');
    const { context, page } = await open({ ...QUIET, mark: '0' });
    await settle(page);
    const got = await run(page, pageOff, undefined, 60000, 'the switch');
    record.off = got;
    add('off', '20 off', got.state.enabled === false && got.rider === false && got.focused === false && got.planted === 'off', `enabled ${got.state.enabled}; 'mark:offer' in the list ${got.rider}; offered in 6 s at rest (zone ${got.zone}) ${got.focused}; plant() "${got.planted}"`);
    add('off', '20 nothing stood, nothing kept', got.list === 0 && got.stored === null, `${got.list} listed; ${KEY}: ${got.stored === null ? 'not written' : got.stored}`);
    await context.close();
  });

  /* ----------------------------------------------------------------- view */
  await group('view', async () => {
    console.log('\n[mark] view (check 21): out of view it costs nothing');
    const { context, page } = await open();
    await settle(page);
    await go(page, 'earth');
    const got = await run(page, pageView, { outer: 144 }, 240000, 'the views');
    record.view = got;
    if (got.error) {
      add('view', '21 a cluster', false, got.error);
    } else {
      const v = got.views;
      // Each view was counted back to back, with nothing planted and with the cluster full grown (kit.pair): what else
      // stands there is in both counts. Out of view nothing may be drawn for it, by what the plants and the rings say
      // (no mesh opened, no ring) and by the two counts.
      const signed = (count) => `${count >= 0 ? '+' : ''}${count}`;
      const cost = (view) => view.planted.least - view.bare.least;
      const nothing = (view) => (view.error ? null : view.opened + view.casters > 0 || view.rings ? false : cost(view) <= 0 ? true : bound(false));
      const told = (view) => (view.error ? view.error : `${view.planted.least} with them planted and full grown, ${view.bare.least} with nothing planted (${signed(cost(view))}); ${view.opened} mesh(es) opened for them, the rings ${view.rings ? 'drawn' : 'not drawn'}`);
      add('view', '21 planted', got.count === 5 && got.species >= 3 ? true : null, `${got.count} planted of ${got.species} species`);
      add('view', '21 behind the camera', nothing(v.behind), `draw calls looking away from ${num(v.behind.metres, 0)} m: ${told(v.behind)}`);
      add('view', '21 beyond the grow-in ring', v.beyond.metres < got.outer + 10 ? null : nothing(v.beyond), `draw calls looking at them from ${num(v.beyond.metres, 0)} m (the ring is ${got.outer} m on high): ${told(v.beyond)}`);
      // In view: a call for each mesh of a planted species that it opened alone (one more in the shadow pass if that mesh casts), and one for the rings.
      add(
        'view',
        `21 from ${num(v.near.metres, 0)} m`,
        v.near.error ? null : bound(cost(v.near) <= v.near.opened + v.near.casters + (v.near.rings ? 1 : 0) && v.near.opened <= got.species),
        v.near.error ? v.near.error : `draw calls: ${told(v.near)} (${v.near.bands} band(s)), ${v.near.casters} of the meshes casting; ${got.species} species planted`,
      );
    }
    await context.close();
  });

  /* ----------------------------------------------------------------- ship */
  await group('ship', async () => {
    console.log('\n[mark] ship (check 23): under a ship');
    const { context, page } = await open();
    await settle(page);
    await go(page, 'mars');
    const got = await run(page, pageShip, { to: 'saturn', ms: 420000 }, 520000, 'the climb');
    record.ship = got;
    if (got.error && !got.ground) {
      add('ship', '23 a spot', false, got.error);
    } else {
      add('ship', '23 under the world\'s root', got.ground.root === 'mars' && got.ground.parent && got.ground.collars >= 1, `planted ${num(got.metres, 0)} m from the pad; from 10 m: ${got.ground.collars} band(s), collarRoot "${got.ground.root}", the mesh under Mars's root ${got.ground.parent} (busy ${got.ground.busy}, zone ${got.ground.zone})`);
      if (got.aboard) add('ship', '23 aboard: no ring, no offer', got.aboard.busy && got.aboard.rings === 0 && got.aboard.offers === 0, `busy ${got.aboard.busy}; ${got.aboard.rings} frame(s) with a band, ${got.aboard.offers} with an offer in 3 s (why "${got.aboard.why}")`);
      if (got.climb) add('ship', '23 it goes with its world', got.climb.changed && got.climb.fell === 0 && got.climb.loose === 0 && got.climb.lit === 0 && got.climb.root === 'saturn', got.climb.changed ? `to the change of world: standing on every frame (${got.climb.fell} not), the rings under Mars's root (${got.climb.loose} not) and never lit (${got.climb.lit}); then collarRoot "${got.climb.root}"` : 'the trip did not reach the change of world in 7 minutes');
      if (got.error) add('ship', '23 the ship', false, got.error);
    }
    await context.close();
  });

  /* --------------------------------------------------------------- places */
  await group('places', async () => {
    console.log('\n[mark] places (check 24): the rings in a place');
    const { context, page } = await open(QUIET);
    await settle(page);
    const moon = await run(page, pagePlaces, undefined, 60000, 'the Moon\'s place');
    await go(page, 'venus');
    const venus = await run(page, pagePlaces, undefined, 60000, 'Venus\'s place');
    record.places = { moon, venus };
    add('places', '24 Venus: they stay lit', !venus.error && venus.before.collars >= 1 && venus.inside.collars === venus.before.collars && venus.inside.tight === false && venus.inside.zone !== null, venus.error ? venus.error : `${venus.before.collars} band(s) outside, ${venus.inside.collars} inside "${venus.inside.zone}", tight ${venus.inside.tight}`);
    add('places', '24 the Moon: they go', !moon.error && moon.before.collars >= 1 && moon.inside.collars === 0 && moon.inside.tight === true && moon.inside.zone !== null, moon.error ? moon.error : `${moon.before.collars} band(s) outside, ${moon.inside.collars} within 0.6 s of entering "${moon.inside.zone}", tight ${moon.inside.tight}`);
    if (!moon.error) add('places', '24 and come back', moon.after.collars >= 1 && moon.after.tight === false, `${moon.after.collars} band(s) outside again, tight ${moon.after.tight}`);
    await context.close();
  });

  /* ---------------------------------------------------------------- spurt */
  await group('spurt', async () => {
    console.log('\n[mark] spurt (check 25): the first spurt, by the real clock (a minute)');
    const { context, page } = await open();
    await settle(page);
    await go(page, 'venus');
    const got = await run(page, pageSpurt, { species: 'ember-tree', seconds: 60 }, 150000, 'the minute');
    record.spurt = got;
    if (got.error) {
      add('spurt', '25 a planting', false, got.error);
    } else {
      const grown = got.laid / got.first - 1;
      add('spurt', '25 a minute on', grown >= 0.15 && grown <= 0.23, `${num(got.first, 3)} m as it went in, ${num(got.laid, 3)} m a minute later: ${num(grown * 100, 1)}% taller`);
      add('spurt', '25 its card says so', got.up && got.body.startsWith('Just planted: it went in at '), got.up ? `"${got.title}": "${got.body}" (${got.facts.join('; ')})` : 'its card did not come up from 2 m');
    }
    await context.close();
  });

  /* --------------------------------------------------------------- others */
  await group('others', async () => {
    console.log('\n[mark] others (BATCH2-PLAN section 6): the offer is no card being read');
    const { context, page } = await open();
    await settle(page);
    await go(page, 'earth');
    const got = await run(page, pageWave, { seconds: 30 }, 90000, 'the wave\'s wait');
    record.wave = got;
    add('others', 'the wave\'s wait runs on', !got.error && got.up > 0.9 && got.held.length === 1 && got.held[0] === '' && got.next - got.after >= 25, got.error ? got.error : `the offer in focus for ${num(got.up * 100, 0)}% of 30 s: held ${JSON.stringify(got.held)}, the wait from ${num(got.next, 0)} to ${num(got.after, 0)} s`);
    await context.close();
  });
} catch (error) {
  console.log('[mark] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[mark] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'mark.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { mark: MARK, moon: MOON_BUDGET }, checks, record, messages }));
  console.log(`[mark] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[mark] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
