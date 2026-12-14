/**
 * The lens: real light-bending at the black hole. What the hole's gravity makes of whatever
 * lies behind it is drawn, where it used to be modelled: the far side of the disc arched over
 * the shadow, the thin ring of light that has been all the way round, a shadow that is round to
 * the pixel. The picture is the sheet's (lens/sheet.ts), by the law of lens/law.ts, and the disc
 * lends it its light and steps aside for it (disc.ts). This system only decides WHETHER, and
 * changes over between the two pictures of the hole so that nobody ever sees both.
 *
 * WANTED: on the medium and high tiers (or with `?lens=1` on any), not with `?lens=0`, and not
 * while `debug.set(false)` holds it off. The low tier keeps the modelled rim, arch and ring: the
 * lens is a fragment shader over the whole ring of sky round the hole, and the low tier is for
 * machines that cannot afford one. While it is not wanted the sheet is not in the scene at all.
 * Hidden would not do: the loader's upload draw takes the hidden things too, and so does the
 * compile of the whole scene that the game makes after every change of tier
 * (`sceneWarmer` in src/render/postfx.ts: three keys a program on the shadows, so a change of
 * tier links every program of the scene anew), and each would link the sheet's program on the
 * very tier that never draws it. Out of the scene it costs that tier nothing; back on a tier
 * that draws it, the program it was first drawn with is still the material's, and nothing is
 * linked.
 *
 * THE VERDICT COMES FROM THE SHEET'S OWN FIRST DRAW. A program that does not link must leave the
 * modelled look standing, and three says nothing about a healthy one: it writes
 * `program.diagnostics` only for a program that failed or left a log. So nothing is waited
 * for. While the lens is wanted and not yet judged, the sheet is in the scene with `uArmed` 0:
 * it is drawn and draws nothing. The first time three has drawn it (the mesh's
 * `onAfterRender`), the program named `blackhole-lens` is looked up in `renderer.info.programs`:
 *   no diagnostics, or runnable   the lens is on: `uArmed` 1, and the disc is told
 *                                 (`setLensed`: the modelled rim, arch and ring step aside)
 *   not runnable                  the sheet is taken out for good, one warning, and the
 *                                 modelled look stays
 * That first draw is, as a rule, not one the visitor sees. The loader draws every object of a
 * world once into a corner of the picture before the world is shown, the hidden ones too
 * (the upload draw of src/core/worlds.ts), so the verdict is in before the first frame and the
 * first picture of the hole is the lens (`armedAt` 0). A sheet that has not been drawn by then
 * stays 'arming' and is judged by the first frame that draws it: that frame is the modelled
 * picture, the next is the lens, and no frame has the ring and the arch twice. There is no
 * frame count and no timer in it.
 *
 * WHAT IT COSTS: one draw call, and three fewer while it is on (the ring, the rim and the arch
 * are not drawn). 'quality:change' re-applies: two uniforms, three `visible` flags, and the
 * sheet into the scene or out of it.
 *
 * OFF (the low tier, `?lens=0`, `?skip=blackhole:lens`, a program that failed, no disc): the
 * hole is exactly as it was modelled. REDUCED MOTION changes nothing: the lens is a still
 * mapping of a disc whose clock is frozen already. There is no control for it, nothing on the
 * HUD and nothing for a screen reader: it is a picture.
 *
 * RULES IT KEEPS. Nothing is worked out per frame: `update` counts the frames of an arming and
 * does nothing once a verdict is in, and `onAfterRender` likewise. Nothing is built for a
 * world that is not shown (the pack is fetched with its world). `dispose` hands the disc back
 * as it was modelled.
 *
 * DEBUG: `__zemanister.systems['blackhole:lens'].debug`:
 *   on, why          the lens is drawn; and why it is or is not
 *   set(on | null)   hold it on or off for a check; null: by the tier and the URL again
 *   law, bend(pass)  the table of law.ts, and the bend at `pass` shadow radii
 *   shadow()         where the shadow is on the canvas, how large and how far
 *   probe(pass, clock), trace(pass, clock)
 *                    the pixel a ray lands on that passes the hole at `pass` radii, `clock`
 *                    degrees round it (0 up, 90 right), and what the sheet makes of that ray
 *   parts            which of the sheet, the modelled rim, the arch and the ring are drawn
 *   armedAt          frames of this world on show before the verdict came (-1: none yet)
 *   rearm()          forget the verdict, so that a check can watch the frame that gives it
 */
import * as THREE from 'three';
import type { GameContext, System } from '../../../types';
import type { DiscSystem } from './disc';
import { CX, CZ } from './layout';
import { LENS, lensBend } from './lens/law';
import { SHEET_PROGRAM, imageOf, makeSheet, rayAt, type LensImage, type LensPoint } from './lens/sheet';

/** 'on', or why not: the tier is low, `?lens=0`, held off by `debug.set`, not judged yet, the program failed, there is no disc. */
export type LensWhy = 'on' | 'tier' | 'param' | 'forced' | 'arming' | 'shader' | 'no-disc';

export interface Lens extends System {
  readonly debug: {
    /** The sheet draws the bent light (and the disc's modelled rim, arch and ring are hidden). */
    readonly on: boolean;
    readonly why: LensWhy;
    /** Hold the lens on (whatever the tier and the URL say) or off; null: as the tier and the URL say. A program that failed stays off. */
    set(on: boolean | null): void;
    readonly law: typeof LENS;
    /** Radians a ray is turned that passes the hole's middle at `pass` shadow radii, looked at straight. */
    bend(pass: number): number;
    /**
     * The shadow as the camera has it: its middle on the canvas (CSS pixels from the top left),
     * its radius there (to its edge at 3 o'clock; NaN from inside the hole), metres from the eye
     * to the hole's middle, and whether that middle is in front of the camera.
     */
    shadow(): { x: number; y: number; radius: number; distance: number; ahead: boolean };
    /** The pixel (CSS pixels from the canvas's top left) of the ray that passes at `pass` radii, `clock` degrees round the shadow; `inView` false, with NaN, where the eye has no such ray. */
    probe(pass: number, clock: number): { x: number; y: number; inView: boolean };
    /** What the sheet makes of that ray (`imageOf` in lens/sheet.ts). No such ray: 'sky'. */
    trace(pass: number, clock: number): LensImage;
    /** What is drawn of the hole's bent light: the sheet, or the three meshes that model it. */
    readonly parts: { sheet: boolean; rim: boolean; arch: boolean; ring: boolean };
    /** Frames of this world on show before the verdict on the sheet's program came: 0 if the loader's own draw gave it, 1 if the first frame shown did. -1: no verdict yet. */
    readonly armedAt: number;
    /** DEBUG ONLY. Forget the verdict: the lens is 'arming' again and is judged by the next draw of the sheet. */
    rearm(): void;
  };
}

/** A program as three keeps it after its first use: `diagnostics` is there only if it failed to link or left a log. */
type Judged = THREE.WebGLProgram & { diagnostics?: { runnable: boolean } };

export function createLens(ctx: GameContext, disc: DiscSystem | null): Lens {
  const param = ctx.params.get('lens');
  /** `debug.set`: held on, held off, or neither. */
  let forced: boolean | null = null;
  /** What the sheet's first draw said of its program. */
  let health: 'unknown' | 'ok' | 'failed' = 'unknown';
  /** Frames of this world on show with the sheet in the scene and no verdict on it yet. */
  let frames = 0;
  let armedAt = -1;

  // (Not in the scene yet: `apply` puts it there if it is wanted.)
  const sheet = disc ? makeSheet(disc.material) : null;
  // The disc's own three, by the names disc.ts gives them: for `parts`.
  const rim = disc ? ctx.scene.getObjectByName('shadow-rim') : undefined;
  const arch = disc ? ctx.scene.getObjectByName('far-side-arch') : undefined;
  const ring = disc ? ctx.scene.getObjectByName('ring-of-light') : undefined;
  /** The rover as the disc's shader has it: x, z (and the strength of the patch under it). */
  const rover = disc ? (disc.material.uniforms.uRover.value as THREE.Vector3) : null;

  const wanted = (): boolean => forced ?? (param === '0' ? false : param === '1' || ctx.quality.settings.tier !== 'low');

  /** Two uniforms, three `visible` flags (the disc's ring and modelled pair), and the sheet into the scene or out of it. */
  const apply = (): void => {
    if (!disc || !sheet) return;
    const want = wanted();
    const on = want && health === 'ok';
    // In the scene while it is wanted: drawing the bent light, or (not judged yet) drawing nothing.
    // Out of it otherwise, and not merely hidden: what is hidden is still compiled (see the header).
    const show = want && health !== 'failed';
    if (show && sheet.group.parent !== ctx.scene) ctx.scene.add(sheet.group);
    else if (!show && sheet.group.parent) sheet.group.removeFromParent();
    sheet.armed.value = on ? 1 : 0;
    disc.setLensed(on);
  };

  if (sheet) {
    sheet.mesh.onAfterRender = (renderer, _scene, _camera, _geometry, material) => {
      // Once, and only for a draw with the sheet's own program (not a pass that draws the scene in one material).
      if (health !== 'unknown' || material !== sheet.material) return;
      const programs = renderer.info.programs;
      if (!programs) return;
      let found = false;
      let failed = false;
      for (let i = 0; i < programs.length; i++) {
        const program = programs[i] as Judged;
        if (program.name !== SHEET_PROGRAM) continue;
        found = true;
        if (program.diagnostics && program.diagnostics.runnable === false) failed = true;
      }
      // A program three does not list under that name cannot be judged: the modelled look stays, and `why` says 'arming'.
      if (!found) return;
      health = failed ? 'failed' : 'ok';
      armedAt = frames;
      if (failed) console.warn('[zemanister] the black hole\'s lens could not be compiled on this machine: the modelled rim and arch are shown instead');
      apply();
    };
  }
  apply();
  const off = ctx.events.on('quality:change', apply);

  const point = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const ray: LensPoint = { x: 0, y: 0, z: 0 };

  /** Where the direction (dx, dy, dz) from the eye lands on the canvas. */
  const project = (dx: number, dy: number, dz: number): { x: number; y: number; inView: boolean; ahead: boolean } => {
    const camera = ctx.camera;
    const ahead = camera.getWorldDirection(forward).dot(point.set(dx, dy, dz)) > 0;
    point.add(camera.position).project(camera);
    return {
      x: (point.x * 0.5 + 0.5) * ctx.canvas.clientWidth,
      y: (0.5 - point.y * 0.5) * ctx.canvas.clientHeight,
      inView: ahead && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1,
      ahead,
    };
  };
  /** Drawn, as far as this world's own flags go: in the scene, and neither itself nor anything it hangs under hidden. */
  const drawn = (object: THREE.Object3D | undefined): boolean => {
    if (!object) return false;
    let node: THREE.Object3D | null = object;
    for (; node && node !== ctx.scene; node = node.parent) {
      if (!node.visible) return false;
    }
    return node === ctx.scene;
  };
  const isOn = (): boolean => sheet !== null && sheet.armed.value === 1;

  return {
    update() {
      // Only an arming is counted: the sheet in the scene and not yet judged. With a verdict in, or the lens not wanted, there is nothing to do per frame.
      if (health === 'unknown' && sheet !== null && sheet.group.parent !== null) frames++;
    },
    dispose() {
      off();
      disc?.setLensed(false);
      sheet?.dispose();
    },
    debug: {
      get on() {
        return isOn();
      },
      get why() {
        if (!disc) return 'no-disc';
        if (forced === false) return 'forced';
        if (forced === null && param === '0') return 'param';
        if (forced === null && param !== '1' && ctx.quality.settings.tier === 'low') return 'tier';
        return health === 'failed' ? 'shader' : health === 'unknown' ? 'arming' : 'on';
      },
      set(on) {
        forced = on;
        apply();
      },
      law: LENS,
      bend: (pass) => lensBend(pass),
      shadow() {
        const eye = ctx.camera.position;
        const middle = project(CX - eye.x, -eye.y, CZ - eye.z);
        const edge = rayAt(eye, 1, 90, ray) ? project(ray.x, ray.y, ray.z) : null;
        return {
          x: middle.x,
          y: middle.y,
          radius: edge ? Math.hypot(edge.x - middle.x, edge.y - middle.y) : NaN,
          distance: Math.hypot(eye.x - CX, eye.y, eye.z - CZ),
          ahead: middle.ahead,
        };
      },
      probe(pass, clock) {
        if (!rayAt(ctx.camera.position, pass, clock, ray)) return { x: NaN, y: NaN, inView: false };
        const at = project(ray.x, ray.y, ray.z);
        return { x: at.x, y: at.y, inView: at.inView };
      },
      trace(pass, clock) {
        const eye = ctx.camera.position;
        if (!rayAt(eye, pass, clock, ray)) return { kind: 'sky', bend: 0, x: NaN, z: NaN, radius: NaN, covered: false };
        return imageOf(eye, ray, rover ? rover.x : Infinity, rover ? rover.y : Infinity);
      },
      get parts() {
        return { sheet: isOn() && drawn(sheet?.mesh), rim: drawn(rim), arch: drawn(arch), ring: drawn(ring) };
      },
      get armedAt() {
        return armedAt;
      },
      rearm() {
        health = 'unknown';
        frames = 0;
        armedAt = -1;
        apply();
      },
    },
  };
}
