/**
 * THE SPARK STOMP ('jupiter.stomp', a score, roaming): forty-five seconds on the main deck.
 *
 * Charge nodes, glowing discs three metres across, come up out of the plating: two at a time,
 * three from the eighteenth second. Each lives four seconds at the start and two and a half
 * at the end, and its column of light shrinks as its time runs out. Hop, and land within
 * three metres of a node's middle, and it is grounded: one spark. Two (or three) grounded by
 * one landing count double. At this weight a hop is a stomp: up and down in under half a
 * second, so the driving is what takes the time.
 *
 * WHERE. The floor is the middle of the main deck (STOMP_FLOOR in the world's data, kept
 * bare by its `clear` strip), less the ground round the pad: its outline is painted on the
 * plating. A node comes up 6 to 15 m from the rover (5 to 11 by the end), never on top of
 * another, and ahead of it, within a cone of the way it is going: the camera looks where the
 * rover looks, and at this weight the rover cannot be thrown round, so a node that came up
 * behind would be gone before it was reached. The status line says which way the nearest one
 * lies, for a narrow screen. About one in three comes up beside a node that is still fresh,
 * close enough for one landing to take both.
 *
 * STARTING. Two pads start it: one in the middle of the floor and one at the port, a few
 * metres from where the ramp comes down, so a first visit cannot miss it. Either puts the
 * rover on its mark in the middle of the floor and holds it for the count.
 *
 * ENDING. The clock: the sparks are recorded (a run with none is not a result: it is stopped
 * and offered again). The reset key stops it. A fall off the deck does NOT: at this weight it
 * is over in two seconds and the rover is put back where it left the floor, which is penalty
 * enough; only a recall that puts it somewhere else (a fall from another deck) stops the run. Fast
 * travel, boarding the rocket and leaving the world stop it through the service.
 *
 * Every random number comes from one seeded stream that starts again with each run, so the
 * same driving meets the same nodes.
 *
 * THE MARKS (in the world's data: gold 36, silver 24, bronze 12), measured with scripted
 * drivers on this floor. All three know where every node is the moment it comes up, which a
 * visitor does not, so the marks sit under what they score:
 *   "novice"    looks every 0.6 s, goes for what is most nearly ahead, full lock or none,
 *               never brakes or boosts, hops by eye                    25 26 28 28 28 31
 *   "keyboard"  re-plans every 0.3 s for the node it can reach soonest, full lock or none,
 *               brakes for a tight turn                                19 21 25 27 33 35 36 37
 *   "tight"     steers by degrees, brakes into turns, boosts down a straight, lands between
 *               twins (2 to 5 doubles a run)                           35 40 42 44 48
 * So bronze is under half of the weakest of them, silver is what a driver who keeps moving
 * gets, and gold needs doubles or a run with next to nothing wasted (the full-lock driver
 * reached it in two runs of eight). (With nodes anywhere
 * round the rover, as first built, the same drivers scored 1 to 16: the cone ahead is what
 * makes the brief's "stomps twice a second" true.)
 */
import * as THREE from 'three';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverSystem, System } from '../../../types';
import { createPropSet } from '../../../world/props';
import { FLOOR, MARK, PAD_KEEP, TONE, WORLD } from './layout';
import { NODE_RADIUS, createNodeView } from './sparks';
import { PORT_PAD, createStompFloor } from './stomp-floor';

const ACTIVITY = 'jupiter.stomp';
const TAU = Math.PI * 2;

/** Seconds a run lasts. */
const DURATION = 45;
/** A landing this close to a node's middle grounds it, metres. */
const REACH = 3;
/** Nodes up at once, and from when there are three. */
const THIRD_FROM = 18;
const SLOTS = 3;
/** A node's life at the start and at the end of a run, seconds. */
const LIFE = [4, 2.5] as const;
/** Seconds between a node going and the next coming up in its place. */
const GAP = 0.35;
/**
 * How far from the rover a node comes up, at the start and at the end, metres. Near: at this
 * weight the rover turns at under two radians a second at speed, so a node 20 m off to one
 * side has gone before it is reached however well it is driven (tried: scripted drivers who
 * knew where every node was grounded one in three).
 */
const NEAR = [6, 5] as const;
const FAR = [15, 11] as const;
/** Radius of the tightest circle the rover turns at a crawl, metres (measured: 3.5), with a little to spare. */
const TURNING = 4;
/**
 * A node comes up within this many radians of the way the rover is going, most often dead
 * ahead; the second and third are tried when the first finds no room on the floor.
 */
const AHEAD = [1.0, 1.7, 2.6] as const;
/** Two nodes are never nearer than this, unless the second is a twin: then this near. */
const APART = 7;
const TWIN = [3.7, 4.9] as const;
/** A hop counts for a landing this long, seconds: the stomp itself takes 0.4. */
const HOP_WINDOW = 1.2;
/** "Again", where a run ended: how long it is offered and how near the rover must be to it. */
const AGAIN = { seconds: 25, radius: 4.5 } as const;

type Mode = 'idle' | 'countdown' | 'running';

interface Node {
  live: boolean;
  x: number;
  z: number;
  /** The run's clock when it came up, and how long it lives. */
  born: number;
  life: number;
  /** The clock at which its slot next brings one up. */
  nextAt: number;
}

export interface StompDebug {
  readonly mode: Mode;
  readonly floor: typeof FLOOR;
  readonly reach: number;
  /** The nodes that are up: where, and the seconds each has left. */
  nodes(): { x: number; z: number; left: number }[];
  readonly again: number;
  start(): void;
}

export interface StompOptions {
  /** The site's own slice point (`host.breath`). */
  breath(): Promise<void>;
  /** Put back whatever of the deck's furniture lies broken: a run starts on a whole floor. */
  restore?(): void;
}

/** On the floor a node may come up on: inside its circle with `margin` to spare, and clear of the ground round the pad. */
function onFloor(x: number, z: number, margin: number): boolean {
  if (Math.hypot(x - FLOOR.x, z - FLOOR.z) > FLOOR.radius - margin) return false;
  return Math.hypot(x - PAD_KEEP.x, z - PAD_KEEP.z) >= PAD_KEEP.radius + margin;
}

export async function createStomp(ctx: GameContext, opts: StompOptions): Promise<System & { debug: StompDebug }> {
  const found = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  if (!found) throw new Error(`[zemanister] ${ACTIVITY} is not in the world's data`);
  const def: ActivityDef = found;
  const color = TONE.spark;
  const props = createPropSet(ctx, 'jupiter-stomp');

  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;

  // The floor's painted outline and lettering, and the board at the port.
  const floor = await createStompFloor(ctx, props.group, opts.breath);

  const view = createNodeView(ctx, props.group, SLOTS);
  await opts.breath();

  /* ----------------------------------------------------------- the record */
  const marks = def.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ACTIVITY);
    const facts = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (marks) facts.push({ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] });
    return facts;
  };
  const card: CardData = {
    kicker: 'Stormwatch Deck · Main deck',
    title: def.title,
    body: `Charge nodes come up out of the main deck for ${DURATION} seconds. Hop and land on one before its light runs out to ground it. Two in one landing count double.`,
    facts: factsFor(),
    tags: ['Score', `${DURATION} s`, 'Hop to stomp'],
    accent: color,
  };
  const boardCard = (): CardData => {
    const record = ctx.activities.record(ACTIVITY);
    return {
      kicker: 'Spark stomp · main deck',
      title: record.best === null ? 'No sparks yet' : `Best: ${formatResult(def, record.best)}`,
      body: marks ? `Gold ${marks[0]} · Silver ${marks[1]} · Bronze ${marks[2]}` : `${DURATION} seconds. Hop onto the charge nodes.`,
      accent: color,
    };
  };
  floor.show(boardCard());
  await opts.breath();
  let boardDirty = false;
  const refreshRecords = (): void => {
    card.facts = factsFor();
    boardDirty = true;
  };

  /* -------------------------------------------------------------- the run */
  let mode: Mode = 'idle';
  let holding = false;
  let score = 0;
  let grounded = 0;
  /** Seconds since the last hop left the deck; beyond HOP_WINDOW a landing is no stomp. */
  let sinceHop = Infinity;
  let resetPressed = false;
  /** The rover was put somewhere since the last step: by the reset key, or recalled after a fall. */
  let respawned = false;
  /** The second last written into the status line, and how long a "Double!" still stands in it. */
  let shownSecond = -1;
  let shout = 0;
  const nodes: Node[] = [];
  for (let i = 0; i < SLOTS; i++) nodes.push({ live: false, x: 0, z: 0, born: 0, life: 0, nextAt: 0 });

  let seed = 1;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // The lines for the HUD, made once: the seconds left, and which way the nearest node lies.
  const STATUS_READY = 'Hop onto the charge nodes before their light runs out';
  const WHERE = [' · nearest node ahead', ' · nearest node to the left', ' · nearest node to the right', ' · nearest node behind', ''] as const;
  const leftLine: string[][] = [];
  for (let s = 0; s <= DURATION; s++) leftLine.push(WHERE.map((where) => `${s} s left${where}`));
  let shownWhere = -1;
  const SHOUT = ['', '', 'Double! Two in one landing', 'Triple! Three in one landing'] as const;

  const hold = (on: boolean): void => {
    const rover = roverOf();
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  const lerp = (pair: readonly [number, number], t: number): number => pair[0] + (pair[1] - pair[0]) * Math.min(1, Math.max(0, t / DURATION));

  /** Bring a node up in `slot` at run time `time`. */
  const raise = (slot: number, time: number): void => {
    const node = nodes[slot];
    const rover = roverOf();
    // Measured from the rover, or from the nearest point of the floor when it is off it.
    let rx = rover ? rover.position.x : MARK.x;
    let rz = rover ? rover.position.z : MARK.z;
    const off = Math.hypot(rx - FLOOR.x, rz - FLOOR.z);
    if (off > FLOOR.radius - 4) {
      rx = FLOOR.x + ((rx - FLOOR.x) / off) * (FLOOR.radius - 4);
      rz = FLOOR.z + ((rz - FLOOR.z) / off) * (FLOOR.radius - 4);
    }
    const life = lerp(LIFE, time);
    let partner: Node | null = null;
    if (random() < 0.34) {
      for (const other of nodes) if (other.live && other !== node && other.born + other.life - time > 0.62 * life) partner = other;
    }
    // The way it is going: where it is moving to once it moves, where it points while it stands.
    const moving = rover ? Math.hypot(rover.velocity.x, rover.velocity.z) > 2.5 : false;
    const heading = rover ? (moving ? Math.atan2(-rover.velocity.x, -rover.velocity.z) : rover.heading) : 0;
    let x = MARK.x;
    let z = MARK.z;
    let placed = false;
    for (let tries = 0; tries < 40 && !placed; tries++) {
      const a = random() * TAU;
      const u = random();
      const side = random() + random() - 1;
      if (partner && tries < 14) {
        const d = TWIN[0] + (TWIN[1] - TWIN[0]) * u;
        x = partner.x + Math.cos(a) * d;
        z = partner.z + Math.sin(a) * d;
      } else {
        const d = lerp(NEAR, time) + (lerp(FAR, time) - lerp(NEAR, time)) * Math.sqrt(u);
        // Ahead of the rover, in a cone that opens up the longer no room is found in it (the
        // rover is looking at the kerb): at last, any way at all.
        const cone = tries < 12 ? AHEAD[0] : tries < 22 ? AHEAD[1] : tries < 30 ? AHEAD[2] : Math.PI;
        const off = cone < Math.PI ? side * cone : a - Math.PI;
        // Not inside the circle the rover turns in at full lock: a node there cannot be
        // driven to, only circled.
        if (d < 2 * TURNING * Math.abs(Math.sin(Math.min(Math.abs(off), Math.PI / 2))) + 1) continue;
        x = rx - Math.sin(heading + off) * d;
        z = rz - Math.cos(heading + off) * d;
      }
      if (!onFloor(x, z, NODE_RADIUS + 1)) continue;
      // Never under the rover: a node is driven to.
      if (Math.hypot(x - rx, z - rz) < 4.5) continue;
      placed = true;
      for (const other of nodes) {
        if (!other.live || other === node) continue;
        const gap = Math.hypot(x - other.x, z - other.z);
        if (gap < (other === partner && tries < 14 ? TWIN[0] - 0.2 : APART)) placed = false;
      }
    }
    if (!placed) {
      // A crowded corner: anywhere on the floor will do.
      for (let tries = 0; tries < 30 && !placed; tries++) {
        const a = random() * TAU;
        const d = (FLOOR.radius - 3) * Math.sqrt(random());
        x = FLOOR.x + Math.cos(a) * d;
        z = FLOOR.z + Math.sin(a) * d;
        placed = onFloor(x, z, NODE_RADIUS + 1);
      }
    }
    node.live = true;
    node.x = x;
    node.z = z;
    node.born = time;
    node.life = life;
  };

  const clearNodes = (): void => {
    for (const node of nodes) node.live = false;
    view.hideAll();
  };

  /** A run of ours is over, however it ended. */
  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    hold(false);
    clearNodes();
    startPad.setListed(true);
    portPad.setListed(true);
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /* --------------------------------------------------------------- again */
  // One key away from wherever a run ended: a prompt that rides with the rover for a while.
  // It stands back for whatever else the rover drives up to. Riding on the rover it is always
  // the nearest thing there is: for its whole time it kept the chapter boards' cards shut,
  // and in the rocket's bay it stood where the prompt to board belongs.
  const again: Interactable = { id: 'jupiter:stomp-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Stomp again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  let againListed = false;
  const listAgain = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(again);
    else ctx.interactions.remove(again.id);
  };
  const dropAgain = (): void => {
    againFor = 0;
    listAgain(false);
  };
  /** The rover stands within reach of something else to use. */
  const elsewhere = (x: number, z: number): boolean => {
    // Asked every step while the offer rides: an indexed walk, so no iterator is made.
    const items = ctx.interactions.all;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item !== again && Math.hypot(item.position.x - x, item.position.z - z) <= item.radius) return true;
    }
    return false;
  };
  const offerAgain = (prompt: string): void => {
    const rover = roverOf();
    if (!rover || ctx.worlds.current.id !== WORLD) return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    againFor = AGAIN.seconds;
    listAgain(!elsewhere(rover.position.x, rover.position.z));
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = roverOf();
    if (!rover) return;
    // It goes when its time is up or the rover has left the main deck and the port.
    const p = rover.position;
    if (againFor <= dt || Math.hypot(p.x - FLOOR.x, p.z - FLOOR.z) > FLOOR.radius + 60) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(p);
    listAgain(!elsewhere(p.x, p.z));
  };

  function startRun(): void {
    const rover = roverOf();
    if (!rover || counting() || ctx.state.cinematic || ctx.flight?.busy) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    opts.restore?.();
    rover.teleport(MARK.x, MARK.z, MARK.heading);
    rover.refillBoost();
    hold(true);
    mode = 'countdown';
    score = 0;
    grounded = 0;
    sinceHop = Infinity;
    resetPressed = false;
    respawned = false;
    shownSecond = -1;
    shownWhere = -1;
    shout = 0;
    seed = 0x5a17c3;
    clearNodes();
    for (let i = 0; i < SLOTS; i++) nodes[i].nextAt = i < 2 ? 0 : THIRD_FROM;
    startPad.setListed(false);
    portPad.setListed(false);
    ctx.activities.setStatus(STATUS_READY);
  }

  /** The rover came down from a hop at (x, z): every node within reach is grounded. */
  const stomp = (x: number, z: number, time: number): void => {
    let count = 0;
    for (const node of nodes) if (node.live && Math.hypot(x - node.x, z - node.z) <= REACH) count++;
    if (count === 0) return;
    for (let i = 0; i < SLOTS; i++) {
      const node = nodes[i];
      if (!node.live || Math.hypot(x - node.x, z - node.z) > REACH) continue;
      node.live = false;
      node.nextAt = Math.max(node.nextAt, time + GAP);
      view.hide(i);
      view.burst(node.x, node.z, count);
    }
    score += count >= 2 ? count * 2 : count;
    ctx.activities.setScore(score);
    // One step up the scale for every node grounded, and a second voice for a double.
    audio()?.play('collect', { rate: 0.5 * 2 ** ((grounded % 15) / 5), volume: 0.7 });
    if (count >= 2) {
      audio()?.play('score', { volume: 0.6 });
      shout = 1.4;
      ctx.activities.setStatus(SHOUT[Math.min(count, 3)]);
    }
    grounded += count;
  };

  await opts.breath();

  /* ------------------------------------------------------------- the pads */
  const startPad = props.beacon(
    { id: 'jupiter:stomp-start', position: new THREE.Vector3(MARK.x, 0, MARK.z), radius: 3.2, prompt: 'Start the Spark stomp', card, onActivate: startRun },
    { color, radius: 1.9, focusGlow: 0.6 },
  );
  const portPad = props.beacon(
    { id: 'jupiter:stomp-port', position: new THREE.Vector3(PORT_PAD.x, 0, PORT_PAD.z), radius: 3, prompt: 'Start the Spark stomp on the main deck', card, onActivate: startRun },
    { color, radius: 1.7, focusGlow: 0.6 },
  );

  /* --------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') mode = 'running';
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      refreshRecords();
      offerAgain('Stomp again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      endRun();
      refreshRecords();
      // Wherever the run was stopped, the next one is a key press away (unless the rover has left).
      if (!restart && reason !== 'Fast travel' && reason !== 'Left for another world' && reason !== 'Boarded the rocket') offerAgain('Try again');
    }),
    ctx.events.on('activity:records', refreshRecords),
    ctx.events.on('action:reset', () => {
      resetPressed = true;
    }),
    ctx.events.on('rover:hop', () => {
      if (ctx.worlds.current.id === WORLD) sinceHop = 0;
    }),
    ctx.events.on('rover:land', () => {
      if (mode !== 'running' || sinceHop > HOP_WINDOW) return;
      const run = ctx.activities.current;
      const rover = roverOf();
      if (!run || run.def.id !== ACTIVITY || run.phase !== 'running' || !rover) return;
      sinceHop = Infinity;
      stomp(rover.position.x, rover.position.z, run.time);
    }),
    // Judged at the next step, not here: the rover answers the reset key from inside the key's
    // own event, before this pack's listener for that key has been told of it.
    ctx.events.on('rover:respawn', () => {
      respawned = true;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const debug: StompDebug = {
    get mode() {
      return mode;
    },
    floor: FLOOR,
    reach: REACH,
    nodes() {
      const run = ctx.activities.current;
      const time = run && run.def.id === ACTIVITY ? run.time : 0;
      return nodes.filter((node) => node.live).map((node) => ({ x: node.x, z: node.z, left: node.born + node.life - time }));
    },
    get again() {
      return againFor;
    },
    start: startRun,
  };

  return {
    debug,

    fixedUpdate(dt) {
      const reset = resetPressed;
      const moved = respawned;
      resetPressed = false;
      respawned = false;
      sinceHop += dt;
      if (mode === 'idle') return;
      if (moved) {
        const rover = roverOf();
        // The reset key, or a recall that did not bring the rover back to the floor: that run
        // is over. A fall that ends where it began costs its two seconds and no more.
        if (reset) {
          ctx.activities.cancel('Rover reset');
          return;
        }
        // The rover is put back on the deck it fell from, which need not be the port's.
        if (rover && Math.hypot(rover.position.x - FLOOR.x, rover.position.z - FLOOR.z) > FLOOR.radius + 12) {
          ctx.activities.cancel('Fell off another deck');
          return;
        }
      }
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'running';
        hold(false);
      }
      const time = run.time;
      if (time >= DURATION) {
        if (score > 0) ctx.activities.finish(score);
        else ctx.activities.cancel('No node grounded');
        return;
      }
      const wanted = time < THIRD_FROM ? 2 : 3;
      for (let i = 0; i < SLOTS; i++) {
        const node = nodes[i];
        if (node.live && time >= node.born + node.life) {
          node.live = false;
          node.nextAt = time + GAP;
          view.hide(i);
          view.fizzle(node.x, node.z);
        }
        if (!node.live && i < wanted && time >= node.nextAt) raise(i, time);
      }
      if (shout > 0) {
        shout -= dt;
        shownSecond = -1;
        return;
      }
      // Which way the nearest node lies, as the driver sees it.
      const rover = roverOf();
      let where = 4;
      if (rover) {
        let nearest = Infinity;
        for (const node of nodes) {
          if (!node.live) continue;
          const dx = node.x - rover.position.x;
          const dz = node.z - rover.position.z;
          const gap = dx * dx + dz * dz;
          if (gap >= nearest) continue;
          nearest = gap;
          const turn = Math.atan2(-dx, -dz) - rover.heading;
          const off = Math.atan2(Math.sin(turn), Math.cos(turn));
          where = Math.abs(off) < 0.6 ? 0 : Math.abs(off) > 2.2 ? 3 : off > 0 ? 1 : 2;
        }
      }
      const second = Math.ceil(DURATION - time);
      if (second !== shownSecond || where !== shownWhere) {
        shownSecond = second;
        shownWhere = where;
        ctx.activities.setStatus(leftLine[second][where]);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      const run = ctx.activities.current;
      if (mode === 'running' && run && run.def.id === ACTIVITY) {
        for (let i = 0; i < SLOTS; i++) {
          const node = nodes[i];
          if (node.live) view.show(i, node.x, node.z, Math.max(0, 1 - (run.time - node.born) / node.life), run.time - node.born);
        }
      }
      view.update(dt);
      followAgain(dt);
      if (boardDirty) {
        boardDirty = false;
        floor.show(boardCard());
      }
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The deck closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      view.dispose();
      floor.dispose();
      props.dispose();
    },
  };
}
