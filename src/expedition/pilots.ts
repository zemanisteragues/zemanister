/**
 * Park the rover and hand the live orbit camera to a suit or a scout. One
 * kinematic pilot may be out at a time. Models and winch are built only when
 * needed. Sparks warm up with the scene. The expedition owns a hold while the
 * pilot is deployed and hands back only its own camera subject.
 */
import * as THREE from 'three';
import type { GameContext } from '../types';
import { createPilotModel, type PilotKind } from './pilots/models';
import { deploy, REACH } from './pilots/movement';
import { createWinch } from './pilots/winch';
import { createSparks } from './pilots/sparks';

const STORAGE = 'zemanister.fieldKit.v1';
const UPGRADES = ['Long-range boost', 'All-terrain tyres', 'Hull armour and power winch'];
const SURVEY = 50;

function loadKit() {
  try {
    const kit = JSON.parse(localStorage.getItem(STORAGE) ?? '{}');
    if (Number.isInteger(kit.earned) && kit.earned >= 1 && kit.earned <= UPGRADES.length &&
        Number.isInteger(kit.level) && kit.level >= 0 && kit.level <= kit.earned) {
      return {
        earned: Number(kit.earned), level: Number(kit.level),
        walked: Number.isFinite(kit.walked) && kit.walked >= 0 && kit.walked < SURVEY ? Number(kit.walked) : 0,
      };
    }
  } catch { /* The kit also works with private or damaged storage. */ }
  return { earned: 1, level: 0, walked: 0 };
}

export function createPilots(ctx: GameContext) {
  const { rover, cameraRig, events } = ctx;
  const kit = loadKit();
  const models: Partial<Record<PilotKind, ReturnType<typeof createPilotModel>>> = {};
  let pilot: ReturnType<typeof deploy> = null;
  let winch: ReturnType<typeof createWinch> | undefined;
  const sparks = createSparks(ctx.scene);
  let health = 100;
  let impactCooldown = 0;
  let linked = false;
  const contact = new THREE.Vector3();
  const tell = (text: string) => events.emit('ui:notice', { text });
  rover.setExpedition(kit.level, health);

  function save() {
    try { localStorage.setItem(STORAGE, JSON.stringify(kit)); }
    catch { /* Keep playing with the in-memory kit. */ }
  }

  function award(): void {
    if (kit.earned >= UPGRADES.length) return;
    kit.earned++;
    if (kit.earned === UPGRADES.length) kit.walked = 0;
    save();
  }

  function unavailable(): boolean {
    return !ctx.state.started || ctx.state.transit || ctx.state.cinematic || ctx.worlds.travelling || !!ctx.flight?.busy ||
      rover.stowed || rover.weightless || !!ctx.activities.current || cameraRig.scripted;
  }

  function recall(blend = 0): void {
    winch?.release();
    if (!pilot) return;
    const old = pilot;
    pilot = null;
    if (cameraRig.subject === old.subject) cameraRig.setSubject(null, { blend });
    old.dispose();
    rover.setHeld(false, 'expedition');
    save();
  }

  function interrupt(): void {
    recall();
    sparks.clear();
  }

  function launch(kind: PilotKind): void {
    if (pilot?.kind === kind) return;
    if (unavailable() || (!pilot && (rover.held || cameraRig.subject))) {
      tell('Finish the current activity or trip before deploying.');
      return;
    }
    if (!rover.grounded && !rover.swimming) {
      tell('Land the rover before deploying.');
      return;
    }
    const model = models[kind] ??= createPilotModel(kind);
    const next = deploy(ctx, kind, model);
    if (!next) {
      tell(kind === 'suit' ? 'Park beside a clear patch of solid ground.' : 'Move into the open to launch the drone.');
      return;
    }
    recall();
    pilot = next;
    linked = false;
    rover.setHeld(true, 'expedition');
    ctx.scene.add(model.group);
    cameraRig.setSubject(pilot.subject, { blend: 0.38 });
    tell('Hop to rise · Brake to descend · Boost to speed up');
  }

  function command(id: string): void {
    switch (id) {
      case 'suit':
      case 'drone':
        launch(id);
        break;
      case 'return':
        recall(0.4);
        break;
      case 'grapple':
        if (winch?.active) {
          winch.release();
        } else if (pilot || unavailable() || rover.held || cameraRig.subject) {
          tell('Return to free driving to fire the winch.');
        } else {
          winch ??= createWinch(ctx);
          tell(winch.fire(kit.level >= 3) ? 'Magnet locked · Brake to release' : 'No anchor ahead · Aim toward solid ground');
        }
        break;
      case 'upgrade':
        if (kit.level === UPGRADES.length) {
          tell('All rover upgrades fitted.');
        } else if (kit.level === kit.earned) {
          tell(`Explore ${Math.ceil(SURVEY - kit.walked)} m more or complete a mission to unlock the next upgrade.`);
        } else {
          kit.level++;
          rover.setExpedition(kit.level, health);
          save();
          tell(`${UPGRADES[kit.level - 1]} fitted`);
        }
        break;
      case 'repair':
        health = 100;
        rover.setExpedition(kit.level, health);
        tell('Hull repaired · Full engine power');
        break;
    }
  }

  // A collision and the landing it caused may both arrive in a single step.
  // Scale by the change in speed so the same knock costs the same on any world.
  function impact(speed: number, landing: boolean) {
    if (impactCooldown > 0 || unavailable() || rover.held || speed <= 3.2 || !Number.isFinite(speed)) return;
    impactCooldown = 0.66;
    const loss = Math.ceil(Math.min(28, (speed - 3.2) * 2.9) * (kit.level >= 3 ? 0.5 : 1));
    health = Math.max(0, health - loss);
    rover.setExpedition(kit.level, health);
    if (landing) contact.set(0.74, -0.65, 0.77);
    else contact.set(0, 0, rover.speed < 0 ? 1.21 : -1.21);
    contact.applyQuaternion(rover.quaternion).add(rover.position);
    sparks.burst(contact, ctx.worlds.current.gravity, ctx.reducedMotion);
    tell(`Hull ${health}% · Repair in Tools`);
  }

  const unsubscribe = [
    events.on('rover:land', ({ speed }) => impact(speed - 6, true)),
    events.on('physics:impact', ({ kind, other, force }) => {
      if (kind === 'rover' || other === 'rover') impact(force * ctx.physics.world.timestep / rover.body.mass(), false);
    }),
    events.on('rover:teleport', interrupt),
    events.on('rover:shift', ({ dx, dy, dz }) => {
      pilot?.shift(dx, dy, dz);
      if (sparks.active) sparks.shift(dx, dy, dz);
      if (winch?.active) {
        winch.anchor.x += dx;
        winch.anchor.y += dy;
        winch.anchor.z += dz;
      }
    }),
    events.on('rover:respawn', interrupt),
    events.on('world:change', interrupt),
    events.on('flight:choose', interrupt),
    events.on('flight:trip', interrupt),
    events.on('cine:begin', interrupt),
    events.on('activity:countdown', interrupt),
    events.on('activity:start', interrupt),
    events.on('rover:weightless', ({ active }) => { if (active) interrupt(); }),
  ];

  const debug = {
    get mode() { return pilot?.kind ?? 'rover'; },
    get position() { return pilot?.position ?? rover.position; },
    get level() { return kit.level; },
    get earned() { return kit.earned; },
    get walked() { return kit.walked; },
    get health() { return health; },
    get grappling() { return winch?.active ?? false; },
    get sparks() { return sparks.active; },
    get plates() { return rover.armour.fitted; },
    get debris() { return rover.armour.flying; },
    get speed() { return pilot?.speed ?? rover.speed; },
    get range() { return pilot?.range ?? 0; },
    command,
  };

  return {
    debug, command, award,
    get active() { return !!pilot; },
    get position() { return debug.position; },
    get status() {
      if (pilot) {
        if (linked) return 'Signal limit · Turn back toward the rover';
        return pilot.kind === 'suit' ? 'EVA · Hop to jet · Boost to run' : 'Drone · Hop to rise · Brake to descend';
      }
      return winch?.active ? 'Winch pulling · Brake to release' : '';
    },
    fixedUpdate(dt: number) {
      if (impactCooldown > 0) impactCooldown -= dt;
      if (!pilot && !winch?.active) return;
      if (unavailable() || (pilot && (!rover.held || cameraRig.subject !== pilot.subject)) || (!pilot && rover.held)) {
        interrupt();
        return;
      }
      if (winch?.active) winch.step(dt);
      if (!pilot) return;
      const metres = pilot.step(dt);
      if (pilot.position.y < Math.max(ctx.worlds.current.fallY + 1, rover.position.y - 19)) {
        interrupt();
        tell('Safety recall · Returned to rover');
        return;
      }
      linked = pilot.range >= REACH - 1;
      if (kit.earned < UPGRADES.length) {
        kit.walked += metres;
        if (kit.walked >= SURVEY) {
          kit.walked -= SURVEY;
          award();
          tell('Survey complete · Rover upgrade ready');
        }
      }
    },
    update(dt: number, _elapsed: number) {
      pilot?.draw(dt);
      if (winch?.active) winch.draw();
      if (sparks.active) sparks.step(dt);
    },
    dispose() {
      for (const off of unsubscribe) off();
      interrupt();
      for (const model of Object.values(models)) model.dispose();
      winch?.dispose();
      sparks.dispose();
      rover.setExpedition(0, 100);
    },
  };
}
