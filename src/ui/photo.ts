/**
 * Photo mode: the world stands still, the HUD makes way and the camera is the visitor's. A free
 * orbit round the rover (a drag, a pad's right stick, the arrow keys; the wheel, a pinch or the
 * triggers for the distance), a slim bar of settings along the bottom edge, and Save, which
 * draws one frame and hands it over as a PNG.
 *
 * WHO OWNS WHAT
 *  - index.ts owns the screen. Photo mode is one more owner beside its dialogs: it says when it
 *    goes on or off (`onChange`) and the interface pauses the game, locks the input and makes
 *    the HUD inert exactly as it does for a dialog. So the pause is the pause menu's own
 *    ('pause': physics, activities and every system frozen, the picture still drawn), and a
 *    run in progress goes on where it stopped. The interface also passes on what the input
 *    layers send while the input is locked: Escape, the photo key, the pad's d-pad, A and B.
 *  - The camera rig owns the camera. A paused game does not update it, so the view is handed
 *    to it every frame (`setPhotoView`, which places it at once) from a frame callback of
 *    this module's own, which runs only while photo mode is on. The rig keeps the pose it was
 *    taken over with and puts back exactly that.
 *  - Nothing new is drawn. The "filters" are the two things every frame already goes through:
 *    the exposure of the tone curve (render/tonemap) and how much glows (GLOW in
 *    render/bloom). Both are plain uniforms; what they were is put back on the way out, like
 *    the rover's visibility and the camera.
 *
 * SAVING. The renderer does not keep its drawing buffer, so the frame is rendered and copied
 * to a 2D canvas in one task. The frame (a caption strip with the world's name and the
 * owner's) is drawn on that canvas, under the picture: it covers nothing, and it is never in
 * the scene. On a touch device the file goes to the share sheet where the browser can share
 * files; everywhere else, and where that fails, it is a download.
 */
import type * as THREE from 'three';
import { FONTS, PALETTE, zoneById } from '../config';
import { createOrbitInput, type OrbitDelta } from '../core/camera/orbit-input';
import { GLOW } from '../render/bloom';
import { currentPipeline } from '../render/postfx';
import type { GameContext, InputDevice, InputSystem, PhotoApi, PhotoShot, PhotoView, SfxName } from '../types';
import { DEVICES, PHOTO_HINTS, bindingList } from './controls';
import { focusMove, h, tabbable } from './dom';
import { ICONS } from './icons';

export interface PhotoMode extends PhotoApi {
  /** The layer: the hint line, the caption's preview and the bar. Hangs under the interface's root. */
  readonly el: HTMLElement;
  /** The photo key, the pad's button, the HUD's camera button: in if it may, out if it is on. */
  toggle(): void;
  /**
   * A direction from the input layers while photo mode is on. The keyboard's arrows turn the
   * view (there is no drag without a pointer); a pad's d-pad steps along the bar, and moves
   * the slider it stands on.
   */
  nav(dx: number, dy: number): void;
  /** The pad's A: press what has the focus in the bar. */
  accept(): void;
  /** Call for Tab while photo mode is on: the focus stays among the bar's controls. */
  trapTab(event: KeyboardEvent): void;
  dispose(): void;
}

export interface PhotoOptions {
  /** The interface's root: the layer hangs under it, and it carries `data-photo` while photo mode is on. */
  root: HTMLElement;
  /** The HUD's camera button: where the focus goes when photo mode closes. */
  opener: HTMLElement;
  /** Nothing else has the screen: the visit has started, no dialog, no page view, no cinematic, no curtain. */
  allowed(): boolean;
  /** Photo mode went on or off: the interface settles who owns the screen (the pause, the input lock, the HUD). */
  onChange(): void;
  announce(text: string): void;
  sfx(name: SfxName, volume?: number): void;
}

const DEG = Math.PI / 180;

/* ------------------------------------------------------------------ tuning */

/** How near and how far the orbit goes, metres: from a close-up of the rover to the place round it. */
const DISTANCE_MIN = 3;
const DISTANCE_MAX = 60;
/**
 * From a little under the rover's roof line (PITCH_UNDER degrees below level: the ground has
 * the last word, in the rig) to nearly overhead. On a world where the look may be raised above
 * the rover (`ViewHints.up`: a ring, where the land goes over its head) the pitch goes as far
 * under level as that world allows instead: the rig keeps the lens level there and turns the
 * rest into a raise of the look (`CameraApi.setPhotoView`), so the zenith is in reach.
 */
const PITCH_UNDER = 12;
const PITCH_MAX = 84 * DEG;
/** The field of view slider, degrees: a long lens to a wide one. */
const FOV_MIN = 16;
const FOV_MAX = 90;
/** The tilt slider, degrees. Coarse steps, so that level is easy to find again. */
const ROLL_MAX = 45;
const ROLL_STEP = 5;

/** Easing of the drawn view towards where the visitor has put it, 1/s: the chase camera's own figures. */
const ORBIT_SMOOTH = 18;
const ZOOM_SMOOTH = 8;
/** The sliders glide to their value rather than jump (a cut with reduced motion). */
const LENS_SMOOTH = 10;
/** A pad's right stick at full tilt, radians a second; its triggers, how many times e the distance changes a second. */
const STICK_YAW = 2.2;
const STICK_PITCH = 1.4;
const TRIGGER_ZOOM = 1.4;
/** One press of an arrow key. */
const KEY_YAW = 9 * DEG;
const KEY_PITCH = 6 * DEG;
/** One press of a pad's d-pad on the field of view slider, in the slider's own steps. */
const PAD_FOV_STEPS = 3;
/** Closer than this to where it was put (radians, metres, degrees), the drawn view is there. */
const SETTLED = 1e-4;

/** The layer is taken out of the layout this long after it has faded (0.2 s in the stylesheet). */
const FADE_OUT_MS = 220;
/** How long Save says "Saved". */
const SAVED_MS = 1600;
/** An object URL is let go this long after the download was started: the browser reads it after the click returns. */
const REVOKE_MS = 10000;

/**
 * What goes with the rover and would hang in the air without it: its contact shadow, its dust,
 * its boost trail and its wake (vehicle/effects.ts adds them to the scene under these names).
 * The tracks stay: they are marks on the ground.
 */
const ROVER_TRAPPINGS: ReadonlySet<string> = new Set(['rover-contact-shadow', 'rover-dust', 'rover-boost-trail', 'rover-wake']);

/**
 * The looks on offer. Each is the picture's own settings, scaled: the exposure of the tone
 * curve, and for the two that need the glow, its strength and where it begins.
 */
interface Filter {
  name: string;
  /** Factor on the exposure: the lit world brightens or darkens, the sky and the lamps keep their own light. */
  exposure: number;
  /** Factor on the glow's strength. */
  glow: number;
  /** Added to the brightness at which things begin to glow. */
  threshold: number;
  /** It is nothing without a glow to change: left out on a tier (or a renderer) without the post chain. */
  needsGlow: boolean;
}

const FILTERS: readonly Filter[] = [
  { name: 'Natural', exposure: 1, glow: 1, threshold: 0, needsGlow: false },
  { name: 'Bright', exposure: 1.28, glow: 1, threshold: 0, needsGlow: false },
  { name: 'Moody', exposure: 0.72, glow: 1.25, threshold: 0, needsGlow: false },
  { name: 'Glow', exposure: 1, glow: 2.1, threshold: -0.14, needsGlow: true },
  { name: 'Matte', exposure: 1, glow: 0, threshold: 0, needsGlow: true },
];
/** No look lowers the glow's threshold past this: the lit ground itself would start to bloom. */
const THRESHOLD_FLOOR = 0.6;

/* ----------------------------------------------------------------- helpers */

const clamp = (value: number, min: number, max: number): number => (value < min ? min : value > max ? max : value);

/** `from`, moved `share` of the way to `to`; once it is as good as there, exactly there (an ease alone never arrives). */
const towards = (from: number, to: number, share: number): number => (Math.abs(to - from) < SETTLED ? to : from + (to - from) * share);

/** `zemanister-<world>-<yyyymmdd-hhmmss>.png`, in the visitor's own time. */
function fileName(world: string, at: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}`;
  const time = `${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `zemanister-${world}-${day}-${time}.png`;
}

/** The caption strip's height for a picture of this size, pixels: it goes by the short side, so a tall phone shot gets no tower of a strip. */
function stripHeight(width: number, height: number): number {
  return Math.round(clamp(Math.min(width, height) * 0.09, 44, 180));
}

/** `text`, cut short with an ellipsis if it is wider than `max` in the font now set. */
function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && g.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

interface CaptionWords {
  /** The small line over the world's name: the site's name, and the place the rover stands in. */
  kicker: string;
  world: string;
  owner: string;
}

/**
 * The frame: a strip under the picture, `strip` pixels tall from `top` down. The interface's
 * own colours and faces, an accent rule along its top edge, the place on the left and the
 * owner's name on the right. Every size goes by the strip's height, so it reads the same on a
 * phone's picture and a 4K one.
 */
function drawCaption(g: CanvasRenderingContext2D, width: number, top: number, strip: number, words: CaptionWords): void {
  const rule = Math.max(2, Math.round(strip * 0.035));
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(0, top, width, strip);
  g.fillStyle = PALETTE.accent;
  g.fillRect(0, top, width, rule);

  const pad = Math.round(strip * 0.4);
  const big = Math.round(strip * 0.33);
  const small = Math.max(8, Math.round(strip * 0.15));
  const gap = Math.round(strip * 0.09);
  const middle = top + rule + (strip - rule) / 2;
  const room = Math.max(0, width - pad * 2);
  g.textBaseline = 'alphabetic';

  // The owner's name on the right, on the middle line. It may take up to half the strip.
  g.font = `600 ${big}px ${FONTS.display}`;
  g.textAlign = 'right';
  g.fillStyle = PALETTE.uiInk;
  const owner = fit(g, words.owner, room * 0.5);
  const ownerWidth = g.measureText(owner).width;
  g.fillText(owner, width - pad, middle + big * 0.34);

  // On the left, two lines centred on the same middle: the kicker over the world's name.
  const left = Math.max(0, room - ownerWidth - pad);
  const blockTop = middle - (small + gap + big * 0.74) / 2;
  g.textAlign = 'left';
  g.font = `600 ${big}px ${FONTS.display}`;
  g.fillText(fit(g, words.world, left), pad, blockTop + small + gap + big * 0.74);
  g.font = `500 ${small}px ${FONTS.mono}`;
  g.fillStyle = PALETTE.uiMuted;
  // Spaced like the interface's own small capitals, where the canvas can do it.
  g.letterSpacing = `${(small * 0.14).toFixed(2)}px`;
  g.fillText(fit(g, words.kicker.toUpperCase(), left), pad, blockTop + small * 0.82);
  g.letterSpacing = '0px';
}

const encode = (picture: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    picture.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded'))), 'image/png');
  });

/** Hand a file to the browser as a download. */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = h('a', { attrs: { href: url, download: name, hidden: true } });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
}

/**
 * Offer a file to the share sheet. 'unavailable' where the browser cannot share files, or
 * refused this time (the tap that asked for it is too long ago): the caller downloads instead.
 */
async function share(file: File, title: string): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const data: ShareData = { files: [file], title };
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || !navigator.canShare(data)) return 'unavailable';
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    // The visitor closed the sheet: that is an answer, not a failure.
    return err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
}

/* ------------------------------------------------------------------- pieces */

interface Slider {
  readonly field: HTMLElement;
  readonly input: HTMLInputElement;
  set(value: number): void;
}

/** A labelled slider in degrees. `label` is the bar's short word; `name` is what a screen reader calls it, and begins with that word. */
function slider(label: string, name: string, min: number, max: number, step: number, onInput: (value: number) => void): Slider {
  const input = h('input', { class: 'photo-range', attrs: { type: 'range', min, max, step, 'aria-label': name } });
  // Seen, not spoken: the slider says its own value.
  const value = h('output', { class: 'photo-value', attrs: { 'aria-hidden': true } });
  const show = (): void => {
    value.textContent = `${input.value}°`;
    input.setAttribute('aria-valuetext', `${input.value} degrees`);
  };
  input.addEventListener('input', () => {
    show();
    onInput(Number(input.value));
  });
  return {
    field: h('label', 'photo-field', h('span', { class: 'photo-label', text: label }), input, value),
    input,
    set(next) {
      input.value = String(next);
      show();
    },
  };
}

interface Toggle {
  readonly button: HTMLButtonElement;
  set(on: boolean): void;
}

/**
 * An on/off button: a switch to a screen reader, a pill with a lamp to the eye. `name` is a
 * longer name for the screen reader where the bar's word alone says too little; it begins
 * with that word, so that whoever speaks to the page can say what they see.
 */
function toggle(text: string, name: string | null, onChange: (on: boolean) => void): Toggle {
  const button = h(
    'button',
    { class: 'photo-toggle', attrs: { type: 'button', role: 'switch', 'aria-checked': false, 'aria-label': name } },
    h('i', { attrs: { 'aria-hidden': true } }),
    h('span', { text }),
  );
  const set = (on: boolean): void => button.setAttribute('aria-checked', String(on));
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-checked') !== 'true';
    set(next);
    onChange(next);
  });
  return { button, set };
}

/* --------------------------------------------------------------- photo mode */

export function createPhotoMode(ctx: GameContext, options: PhotoOptions): PhotoMode {
  const { content } = ctx;

  let on = false;
  /** The frame callback while photo mode is on, and when it last ran (milliseconds). */
  let raf = 0;
  let last = 0;
  /** Where the visitor has put the view, and the view as it is drawn: the one eases to the other. */
  const goal: PhotoView = { yaw: 0, pitch: 0, distance: 12, fov: 42, roll: 0 };
  const view: PhotoView = { yaw: 0, pitch: 0, distance: 12, fov: 42, roll: 0 };
  const delta: OrbitDelta = { yaw: 0, pitch: 0, zoom: 1 };

  /** The settings. The frame is a preference and is kept from one opening to the next; the rest starts afresh. */
  let framed = true;
  let hidden = false;
  let filter = 0;
  /** The looks this renderer can show: without the post chain, only those that need no glow. */
  let looks: readonly Filter[] = FILTERS;
  /** What photo mode found and puts back: the picture's settings, and what it hid with the rover. */
  const found = { exposure: 1, threshold: GLOW.threshold, strength: GLOW.strength };
  const tucked: { object: THREE.Object3D; visible: boolean }[] = [];

  let device: InputDevice = ctx.isTouch ? 'touch' : 'keyboard';
  let saving = false;
  let savedTimer = 0;
  let hideTimer = 0;

  // Only there once the world is built; photo mode cannot open before that.
  const input = (): InputSystem | undefined => ctx.input;

  // The rig's own drag, wheel and pinch stand down while the game is paused; this one listens
  // on the same canvas and is live only while photo mode is on.
  const orbit = createOrbitInput(ctx.canvas, () => on);

  /* ------------------------------------------------------------------ DOM */

  const hints = h('div', { class: 'photo-hints glass', attrs: { 'aria-hidden': true } });
  for (const kind of DEVICES) hints.append(bindingList(PHOTO_HINTS[kind], `cheats on-${kind}`));

  // What the frame will say, in small: the strip itself is drawn when the picture is saved.
  const captionKicker = h('span', 'photo-caption-kicker');
  const captionWorld = h('span', 'photo-caption-world');
  const caption = h(
    'div',
    { class: 'photo-caption', attrs: { 'aria-hidden': true } },
    h('span', 'photo-caption-place', captionKicker, captionWorld),
    h('span', { class: 'photo-caption-owner', text: content.owner.name }),
  );

  const fov = slider('FOV', 'FOV: field of view', FOV_MIN, FOV_MAX, 1, (value) => {
    goal.fov = value;
  });
  const roll = slider('Tilt', 'Tilt', -ROLL_MAX, ROLL_MAX, ROLL_STEP, (value) => {
    // The slider reads as the horizon does: to the right tips the picture clockwise.
    goal.roll = value * DEG;
  });
  const hideToggle = toggle('Hide rover', null, (next) => {
    hideRover(next);
    options.announce(next ? 'Rover hidden' : 'Rover shown');
  });
  const filterName = h('span', 'photo-filter-name');
  const filterButton = h(
    'button',
    { class: 'photo-filter', attrs: { type: 'button' } },
    h('span', { class: 'photo-label', text: 'Filter' }),
    filterName,
  );
  filterButton.addEventListener('click', () => {
    setFilter((filter + 1) % looks.length);
    options.announce(`Filter: ${looks[filter].name}`);
  });
  const frameToggle = toggle('Frame', 'Frame: a caption strip under the saved picture', (next) => {
    framed = next;
    caption.hidden = !next;
    options.announce(next ? 'Frame on: the saved picture carries a caption strip' : 'Frame off');
  });

  const saveIcon = h('span', { class: 'ico', html: ICONS.camera });
  const saveText = h('span', { text: 'Save' });
  const saveButton = h('button', { class: 'btn btn-primary btn-small photo-save', attrs: { type: 'button' } }, saveIcon, saveText);
  saveButton.addEventListener('click', () => void save());
  const closeButton = h('button', {
    class: 'icon-btn photo-close',
    html: `<span class="ico">${ICONS.close}</span>`,
    attrs: { type: 'button', 'aria-label': 'Close photo mode' },
  });
  closeButton.addEventListener('click', close);

  const bar = h(
    'div',
    { class: 'photo-bar glass', attrs: { role: 'group', 'aria-label': 'Photo settings' } },
    fov.field,
    roll.field,
    hideToggle.button,
    filterButton,
    frameToggle.button,
    saveButton,
    closeButton,
  );
  const flash = h('div', { class: 'photo-flash', attrs: { 'aria-hidden': true } });
  const el = h(
    'div',
    { class: 'photo', attrs: { role: 'dialog', 'aria-modal': true, 'aria-label': 'Photo mode', tabindex: -1, hidden: true } },
    flash,
    hints,
    h('div', 'photo-dock', caption, bar),
  );
  el.inert = true;
  el.dataset.device = device;
  options.root.append(el);

  /* -------------------------------------------------------------- settings */

  /** The words of the frame, as they stand now: the place can change between two openings. */
  function words(): CaptionWords {
    const zone = ctx.state.zone;
    return {
      kicker: zone ? `${content.site.worldName} / ${zoneById(zone).name}` : content.site.worldName,
      world: ctx.worlds.current.name,
      owner: content.owner.name,
    };
  }

  function setFilter(index: number): void {
    filter = index;
    const look = looks[index];
    ctx.renderer.toneMappingExposure = found.exposure * look.exposure;
    GLOW.strength = found.strength * look.glow;
    // Never past the floor, and never above where the world's own look already had it.
    GLOW.threshold = look.threshold < 0 ? Math.min(found.threshold, Math.max(THRESHOLD_FLOOR, found.threshold + look.threshold)) : found.threshold;
    filterName.textContent = look.name;
    filterButton.setAttribute('aria-label', `Filter: ${look.name}. Activate for the next one`);
  }

  /** Hide the rover and what goes with it, or put each back as it was found. */
  function hideRover(hide: boolean): void {
    if (hide === hidden) return;
    hidden = hide;
    if (!hide) {
      for (const item of tucked) item.object.visible = item.visible;
      tucked.length = 0;
      return;
    }
    const group = ctx.rover?.group;
    if (group) tucked.push({ object: group, visible: group.visible });
    // Its effects hang at the scene's root, beside it.
    for (const child of ctx.scene.children) {
      if (ROVER_TRAPPINGS.has(child.name)) tucked.push({ object: child, visible: child.visible });
    }
    for (const item of tucked) item.object.visible = false;
  }

  /** Keep a view inside what photo mode offers. */
  function hold(target: PhotoView): void {
    target.pitch = clamp(target.pitch, -Math.max(PITCH_UNDER, ctx.worlds.current.view?.up ?? 0) * DEG, PITCH_MAX);
    target.distance = clamp(target.distance, DISTANCE_MIN, DISTANCE_MAX);
    target.fov = clamp(target.fov, FOV_MIN, FOV_MAX);
    target.roll = clamp(target.roll, -ROLL_MAX * DEG, ROLL_MAX * DEG);
  }

  function showDevice(next: InputDevice): void {
    if (next === device) return;
    device = next;
    el.dataset.device = next;
  }

  /* ----------------------------------------------------------------- frame */

  /** One frame of photo mode: gather what the visitor did, ease the drawn view after it, hand it to the rig. */
  function tick(now: number): void {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
    last = now;
    const controls = input();
    if (controls) showDevice(controls.lastDevice);

    if (orbit.take(delta)) {
      goal.yaw += delta.yaw;
      goal.pitch += delta.pitch;
    }
    goal.distance *= delta.zoom;
    const pad = controls?.look;
    if (pad && (pad.x !== 0 || pad.y !== 0 || pad.zoom !== 0)) {
      // As the stick moves a chase camera in any game: right looks right, so the camera swings
      // left; up looks up, so the camera sinks. The triggers that drive, drive the camera in and out.
      goal.yaw -= pad.x * STICK_YAW * dt;
      goal.pitch += pad.y * STICK_PITCH * dt;
      goal.distance *= Math.exp(-pad.zoom * TRIGGER_ZOOM * dt);
    }
    hold(goal);

    const turn = 1 - Math.exp(-ORBIT_SMOOTH * dt);
    const reach = 1 - Math.exp(-ZOOM_SMOOTH * dt);
    const lens = ctx.reducedMotion ? 1 : 1 - Math.exp(-LENS_SMOOTH * dt);
    view.yaw = towards(view.yaw, goal.yaw, turn);
    view.pitch = towards(view.pitch, goal.pitch, turn);
    view.distance = towards(view.distance, goal.distance, reach);
    view.fov = towards(view.fov, goal.fov, lens);
    view.roll = towards(view.roll, goal.roll, lens);
    // Placed every frame, moved or not: the rig eases the first moments in from the view it was
    // handed, and that goes by the clock, not by what the visitor does.
    ctx.cameraRig.setPhotoView(view);
  }

  /* ---------------------------------------------------------------- saving */

  /**
   * Draw the frame as it stands and copy it out, in one task (the drawing buffer is the
   * browser's to clear once this task ends), with the caption strip under it if the frame is on.
   */
  function take(): { picture: HTMLCanvasElement; name: string; strip: number } {
    if (on) ctx.cameraRig.setPhotoView(view);
    const pipeline = currentPipeline();
    if (pipeline) pipeline.render(0);
    else ctx.renderer.render(ctx.scene, ctx.camera);

    const source = ctx.canvas;
    const width = source.width;
    const height = source.height;
    const strip = framed ? stripHeight(width, height) : 0;
    const picture = document.createElement('canvas');
    picture.width = width;
    picture.height = height + strip;
    const g = picture.getContext('2d');
    if (!g) throw new Error('No 2D canvas to copy the picture to');
    g.drawImage(source, 0, 0);
    if (strip > 0) drawCaption(g, width, height, strip, words());
    return { picture, name: fileName(ctx.worlds.current.id, new Date()), strip };
  }

  async function capture(): Promise<PhotoShot> {
    const shot = take();
    const blob = await encode(shot.picture);
    return { width: shot.picture.width, height: shot.picture.height, bytes: blob.size, name: shot.name, strip: shot.strip };
  }

  function showSaved(): void {
    window.clearTimeout(savedTimer);
    saveIcon.innerHTML = ICONS.check;
    saveText.textContent = 'Saved';
    savedTimer = window.setTimeout(() => {
      saveIcon.innerHTML = ICONS.camera;
      saveText.textContent = 'Save';
    }, SAVED_MS);
  }

  async function save(): Promise<void> {
    if (!on || saving) return;
    saving = true;
    saveButton.setAttribute('aria-busy', 'true');
    try {
      const shot = take();
      if (!ctx.reducedMotion) {
        // The shutter: restarted if the last one is still fading.
        flash.classList.remove('is-on');
        void flash.offsetWidth;
        flash.classList.add('is-on');
      }
      const blob = await encode(shot.picture);
      // The share sheet on a touch device, where the browser can share a file; a download otherwise.
      const touch = ctx.isTouch || input()?.lastDevice === 'touch';
      const shared = touch ? await share(new File([blob], shot.name, { type: 'image/png' }), content.site.title) : 'unavailable';
      if (shared === 'cancelled') return;
      if (shared === 'unavailable') download(blob, shot.name);
      showSaved();
      options.announce(shared === 'shared' ? 'Photo shared' : `Photo saved as ${shot.name}`);
    } catch (err) {
      console.error('[zemanister] the photo could not be saved', err);
      options.announce('The photo could not be saved');
    } finally {
      saving = false;
      saveButton.removeAttribute('aria-busy');
    }
  }

  /* ----------------------------------------------------------- in and out */

  function open(): boolean {
    if (on) return true;
    const rig = ctx.cameraRig;
    const vehicle = ctx.rover;
    // Not over anything else that has the screen, not while the rover is put away, and not
    // before there is a rover and a camera to turn round it. (A played trip is the rover's own
    // picture: photo mode pauses it like the rest of the game.)
    if (!options.allowed() || !rig || !vehicle || vehicle.stowed) return false;
    if (ctx.state.paused || ctx.state.cinematic || ctx.state.transit || (ctx.worlds.travelling && ctx.flight?.way == null)) return false;

    on = true;
    ctx.state.photo = true;
    window.clearTimeout(hideTimer);

    // The picture's settings as they stand: every look is a factor on these, and they go back on the way out.
    found.exposure = ctx.renderer.toneMappingExposure;
    found.threshold = GLOW.threshold;
    found.strength = GLOW.strength;
    const nofx = ctx.params.get('nofx');
    const glows = ctx.quality.settings.bloom && (nofx === null || nofx === '0');
    looks = glows ? FILTERS : FILTERS.filter((look) => !look.needsGlow);
    setFilter(0);
    hideToggle.set(false);
    frameToggle.set(framed);
    caption.hidden = !framed;
    const said = words();
    captionKicker.textContent = said.kicker;
    captionWorld.textContent = said.world;

    // The orbit starts where the camera is: taking it over only turns it to put the rover in the middle.
    rig.readOrbit(goal);
    hold(goal);
    Object.assign(view, goal);
    fov.set(Math.round(goal.fov));
    goal.fov = view.fov = Number(fov.input.value);
    roll.set(0);
    orbit.take(delta);
    rig.setPhotoView(view);

    const controls = input();
    if (controls) showDevice(controls.lastDevice);
    el.hidden = false;
    el.inert = false;
    options.root.dataset.photo = 'on';
    // Read the layout, so the layer fades in from clear instead of appearing.
    void el.offsetWidth;
    el.classList.add('is-on');
    // The interface pauses the game, locks the input and puts the HUD away.
    options.onChange();
    el.focus({ preventScroll: true });
    options.sfx('ui-open');
    options.announce(
      device === 'gamepad'
        ? 'Photo mode. The game is paused. The right stick looks around, the triggers zoom, the d-pad reaches the settings, B closes.'
        : device === 'touch'
          ? 'Photo mode. The game is paused. Drag to look around, pinch to zoom.'
          : 'Photo mode. The game is paused. Drag or use the arrow keys to look around, Tab reaches the settings, Escape closes.',
    );
    last = performance.now();
    raf = requestAnimationFrame(tick);
    return true;
  }

  function close(): void {
    if (!on) return;
    on = false;
    cancelAnimationFrame(raf);
    raf = 0;
    // Whatever drag was under way belongs to no view now.
    orbit.take(delta);

    // Everything as it was found: the picture's settings, the rover, the camera.
    ctx.renderer.toneMappingExposure = found.exposure;
    GLOW.threshold = found.threshold;
    GLOW.strength = found.strength;
    hideRover(false);
    ctx.cameraRig?.setPhotoView(null);
    ctx.state.photo = false;

    window.clearTimeout(savedTimer);
    saveIcon.innerHTML = ICONS.camera;
    saveText.textContent = 'Save';
    flash.classList.remove('is-on');
    el.classList.remove('is-on');
    el.inert = true;
    delete options.root.dataset.photo;
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(
      () => {
        if (!on) el.hidden = true;
      },
      ctx.reducedMotion ? 0 : FADE_OUT_MS,
    );

    // The interface lets the game run again and brings the HUD back: only then can its button take the focus.
    options.onChange();
    const opener = options.opener;
    if (opener.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement && el.contains(document.activeElement)) document.activeElement.blur();
    options.sfx('ui-close');
    options.announce('Photo mode closed');
  }

  // No world changes under a paused game in a visit; a test's teleport can. The picture's
  // settings belong to the world that was left (the sky sets the new one's right after this).
  const offWorld = ctx.events.on('world:change', close);

  const api: PhotoMode = {
    el,
    get on() {
      return on;
    },
    open,
    close,
    capture,
    toggle() {
      if (on) close();
      else open();
    },
    nav(dx, dy) {
      if (!on) return;
      if (input()?.lastDevice === 'keyboard') {
        // The camera goes the way the arrow points: right round the rover, or up over it.
        goal.yaw += dx * KEY_YAW;
        goal.pitch -= dy * KEY_PITCH;
        return;
      }
      showDevice('gamepad');
      const active = document.activeElement;
      if (dx !== 0 && active instanceof HTMLInputElement && active.type === 'range' && bar.contains(active)) {
        // A pad has no fine key repeat: the one-degree slider moves a few degrees a press.
        const steps = active === fov.input ? PAD_FOV_STEPS : 1;
        if (dx > 0) active.stepUp(steps);
        else active.stepDown(steps);
        active.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (focusMove(bar, dx, dy)) return;
      // The bar is one row where it fits: up and down step along it as left and right do.
      const stops = tabbable(bar);
      const at = active instanceof HTMLElement ? stops.indexOf(active) : -1;
      const next = stops[at + (dx + dy > 0 ? 1 : -1)];
      if (at >= 0 && next) next.focus();
    },
    accept() {
      if (!on) return;
      showDevice('gamepad');
      const active = document.activeElement;
      if (active instanceof HTMLElement && bar.contains(active)) active.click();
      else focusMove(bar, 1, 0);
    },
    trapTab(event) {
      const stops = tabbable(bar);
      if (stops.length === 0) {
        event.preventDefault();
        el.focus({ preventScroll: true });
        return;
      }
      const first = stops[0];
      const final = stops[stops.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && bar.contains(active);
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          final.focus();
        }
      } else if (!inside || active === final) {
        event.preventDefault();
        first.focus();
      }
    },
    dispose() {
      close();
      offWorld();
      orbit.dispose();
      window.clearTimeout(hideTimer);
      window.clearTimeout(savedTimer);
      el.remove();
      if (ctx.photo === api) ctx.photo = undefined;
    },
  };
  ctx.photo = api;
  return api;
}
