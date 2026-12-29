/**
 * The interface: every DOM element over the canvas.
 *
 * Created before the world is built so it can show loading progress, which means nothing
 * here may touch ctx.input / terrain / rover / cameraRig / audio until `ready` has fired.
 * Three things can own the screen besides the world itself: a modal dialog (pause, map,
 * records, the flight's destination chooser), the page view, and the start screen. While a
 * dialog or the page view is up, the game is paused and `ctx.state.inputLocked` is set. Escape
 * always steps back one level: out of a question, to the dialog this one was opened from, out
 * of the page view, to the world.
 *
 * A cinematic (the black hole's finale, where it is still directed) is a fourth owner, of
 * another kind: the game keeps running, the HUD makes way for letterbox bars, and none of the
 * other three can open until it is over. Its director sends 'cine:*' events; see cinematic.ts
 * for the layer itself. A trip between worlds is PLAYED (world/flight): the HUD stays up,
 * 'flight:helm' says while the visitor has a ship's controls, 'flight:trip' when a trip ends.
 *
 * A quick trip that has to wait (another world, or a place that is not built yet) is a fifth:
 * a curtain falls, the world or the place is built behind it, the rover is moved, the curtain
 * lifts. Nothing else can open meanwhile. See `transit` below and 'ui:travel' in types.ts.
 *
 * Photo mode (photo.ts) is a sixth: the game is paused and the input locked as for a dialog,
 * the HUD makes way and the camera is the visitor's. It opens only over the world itself, never
 * over any of the above, and it is left before any of them can open.
 *
 * On the college link (core/college.ts) the start screen ends differently: once the world is
 * built the loading card makes way for the college welcome (college.ts), a dialog that carries
 * the Start button. It holds the input without pausing the game, and starting is the way out.
 *
 * Of all the worlds only the one the rover is on is built: this file is where the interface
 * meets that. It alone speaks for a world that is loading ('world:load': "Approaching Mars" on
 * whatever curtain is down, and the notice when a load fails), and it answers the flight's
 * 'flight:choose' with exactly one 'flight:chosen', whichever way the chooser closes.
 *
 * Four things stand in the HUD that have files of their own and are only placed and fed here:
 * the Grand Tour's strip (tour.ts), which heads the top column while a tour is armed or running
 * (and while its clock runs the map takes the rover nowhere: `travel`); the reader's checklist
 * marker (checklist.ts), made at the first 'ui:checklist' and stood after the place banner; the
 * inside of the rover's head (seat.ts), drawn under every panel while the picture is from the
 * seat ('view:change', `data-seat` on the root); and the two controls the pause menu shows
 * once their systems have spoken ('music:change': Music; 'view:change': View).
 */
import './styles/base.css';
import './styles/start.css';
import './styles/hud.css';
import './styles/activity.css';
import './styles/overlay.css';
import './styles/cinematic.css';
import './styles/page.css';
import './styles/photo.css';
import './styles/passport.css';
import './styles/college.css';

import { HOME_WORLD, WORLDS, WORLD_PACKS, isWorldId, zoneById, type ZoneDef } from '../config';
import { visitPortfolio } from '../core/portfolio';
import { passport } from '../core/passport';
import { COLLEGE_ZONE, isCollegeLink, isCollegeVisit } from '../core/college';
import { tour } from '../core/tour';
import type {
  AudioSystem,
  CameraView,
  FlightWay,
  GameContext,
  GameEvents,
  InputDevice,
  InputSystem,
  Interactable,
  MusicLevel,
  QualityTier,
  RoverSystem,
  SfxName,
  System,
  WorldId,
  WorldLoadState,
  ZoneId,
} from '../types';
import { createActivityHud } from './activity';
import { createCard } from './card';
import { createChecklistChip, type ChecklistChip } from './checklist';
import { createChooserDialog } from './chooser';
import { createCinematicLayer } from './cinematic';
import { createCollegeWelcome } from './college';
import { createDebugReadout } from './debug';
import { Disposer, focusMove, h, isInteractive } from './dom';
import { createHud, type HudDebug } from './hud';
import { ICONS } from './icons';
import { createMapDialog } from './map-dialog';
import type { Modal } from './modal';
import { createPageView, type PageView } from './page';
import { createPassportDialog } from './passport';
import { createPauseMenu } from './pause';
import { createPhotoMode } from './photo';
import { planetSvg } from './planet';
import { createReadout } from './readout';
import { createRecordsDialog } from './records';
import { SEAT_WAITS, SEAT_WORDS, createSeatMarks, type SeatMarksDebug } from './seat';
import { createStartScreen } from './start';
import { applyTheme } from './theme';
import { createTools } from './tools';
import { createToasts } from './toasts';
import { createTourHud } from './tour';
import type { CodeFetch } from './worlds';
import { placeName, worldInSentence, worldShortName } from './zone-info';

type DialogName = 'pause' | 'map' | 'records' | 'chooser' | 'passport' | 'tools';

const NEXT_TIER: Record<QualityTier, QualityTier> = { low: 'medium', medium: 'high', high: 'low' };
/** What a change of the score's level is called aloud. */
const MUSIC_SAID: Record<MusicLevel, string> = { 0: 'Music off', 1: 'Music low', 2: 'Music medium', 3: 'Music high' };

/** Minimap edge in CSS px: roomy on a desktop, small where it shares the top of a phone screen. */
const MAP_SIZE_DESK = 164;
const MAP_SIZE_TABLET = 132;
const MAP_SIZE_PHONE = 92;
/** On the shortest screens the touch buttons reach up to where a 92 px disc would end. */
const MAP_SIZE_SMALL_PHONE = 64;

const POLL_INTERVAL = 0.2;
/** A place entered this soon after a fast travel to it is that same arrival, not a new one. */
const TRAVEL_ARRIVAL_MS = 1500;
/** Announcements closer together than this queue up instead of replacing each other, up to a handful. */
const ANNOUNCE_BURST_MS = 1500;
const ANNOUNCE_BURST_MAX = 4;
/** A key press we acted on must not be acted on again when it comes back as `action:pause`. */
const PAUSE_ECHO_MS = 300;
/** A cinematic whose director dropped `ctx.state.cinematic` without saying 'cine:end' is ended after this long. */
const CINE_ORPHAN_SECONDS = 1;
/** After a cinematic, the place the rover stands in is known for sure this many frames on. */
const CINE_ARRIVAL_FRAMES = 2;
/** A quick trip's curtain: down in this long, up in this long (seconds). */
const CURTAIN_DOWN = 0.25;
const CURTAIN_UP = 0.4;
/** A quick trip that has not arrived after this long is given up: the rover stays where it was. */
const TRANSIT_TIMEOUT_MS = 20000;
/** A load says "Approaching" on the curtain only once it has taken this long. */
const LOAD_SHOWN_MS = 300;
/** The curtain is "drawn" from this opacity up. */
const CURTAIN_DRAWN = 0.99;
/** Worlds the visitor has stood on, as this interface remembers them (which open world is still new). */
const SEEN_KEY = 'zemanister.ui.seen.v1';
/** How far one step of the pad scrolls the page view, CSS px. */
const PAGE_STEP = 160;
/**
 * Frames the interface waits before it speaks for a respawn. By then a run that ended with it
 * has said so in its panel (some places call their run off a step later), and a place that
 * has a line of its own for it has sent it.
 */
const RESPAWN_NOTE_FRAMES = 3;
/** Props knocked over, all visits: worth a line at these counts, and at none between. */
const KNOCK_MILESTONES: ReadonlySet<number> = new Set([1, 10, 50, 100, 250, 500, 1000]);

function mountRoot(): HTMLElement {
  let root = document.getElementById('ui');
  if (!root) {
    root = h('div', { attrs: { id: 'ui' } });
    document.body.append(root);
  }
  root.classList.add('ui');
  return root;
}

/** This page's URL with the page view switched on or off. */
function viewUrl(page: boolean): string {
  const url = new URL(window.location.href);
  // Leave the fragment free for the written page's section links.
  if (url.hash.toLowerCase() === '#college') {
    url.searchParams.set('for', 'college');
    url.hash = '';
  }
  if (page) url.searchParams.set('view', 'page');
  else {
    url.searchParams.delete('view');
    if (/^#(?:pg-|now$|projects$|project-|skills$|experience$|stories$|worlds$|contact$)/.test(url.hash)) url.hash = '';
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Where a page view's history entry keeps the chapter it was opened at, in its state. */
const CHAPTER_STATE = 'zemanisterChapter';

/**
 * Put the view in the address bar; with `push` as a history entry of its own, which remembers
 * `chapter` so that Forward comes back to the same place. False if the browser refused.
 */
function rewriteUrl(page: boolean, push = false, chapter?: WorldId): boolean {
  try {
    const state: unknown = window.history.state;
    if (!push) window.history.replaceState(state, '', viewUrl(page));
    else if (!chapter) window.history.pushState(state, '', viewUrl(page));
    else window.history.pushState({ ...(typeof state === 'object' ? state : null), [CHAPTER_STATE]: chapter }, '', viewUrl(page));
    return true;
  } catch {
    // Sandboxed frames and file: URLs may refuse; the view still switches.
    return false;
  }
}

/** The chapter the history entry the browser is on was opened at, if it was. */
function chapterInHistory(): WorldId | undefined {
  const state: unknown = window.history.state;
  if (typeof state !== 'object' || state === null) return undefined;
  const id: unknown = (state as Record<string, unknown>)[CHAPTER_STATE];
  return isWorldId(id) ? id : undefined;
}

function urlWantsPage(): boolean {
  return new URL(window.location.href).searchParams.get('view') === 'page';
}

/**
 * `target` has this method. The pack loader, the sites, the stream and the flight are systems
 * of their own, and one of them may be missing or lack a call (it failed to build, or it is an
 * older build than this file): each call is made where it exists, and where it does not the
 * interface does what it did before there was one.
 */
function can<T extends object>(target: T | null | undefined, method: keyof T): boolean {
  return target !== null && target !== undefined && typeof target[method] === 'function';
}

function readSeen(): Set<WorldId> {
  const seen = new Set<WorldId>();
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]');
    if (Array.isArray(stored)) for (const id of stored) if (isWorldId(id)) seen.add(id);
  } catch {
    // Private mode or a damaged entry: every open world is new again.
  }
  return seen;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));

/** Resolve when `count` frames have been drawn, or shortly after if the tab gets none. */
function frames(count: number): Promise<void> {
  return new Promise((resolve) => {
    let left = count;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      resolve();
    };
    const tick = (): void => {
      if (--left <= 0) finish();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.setTimeout(finish, 120 * count);
  });
}

/**
 * What `make` resolves with, or 'timeout' if it has not settled by `deadline` (a
 * `performance.now()` time), or `failed` if it threw or rejected. A quick trip waits on other
 * systems behind a curtain that only it can lift: whatever they do, it gets an answer.
 */
function within<T>(make: () => Promise<T>, deadline: number, failed: T): Promise<T | 'timeout'> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve('timeout'), Math.max(0, deadline - performance.now()));
    const settle = (value: T | 'timeout'): void => {
      window.clearTimeout(timer);
      resolve(value);
    };
    const fail = (err: unknown): void => {
      console.error('[zemanister] a quick trip could not wait for what it asked for', err);
      settle(failed);
    };
    try {
      make().then(settle, fail);
    } catch (err) {
      fail(err);
    }
  });
}

/**
 * DEBUG: `window.__zemanister.systems.ui.debug.hud` is the HUD's own (hud.ts `HudDebug`): its hints, its mark, the minimap in open space;
 * `.seat` is the seat marks' (seat.ts `SeatMarksDebug`): the tape's bearing, the caret, the level line.
 */
export function createUI(ctx: GameContext): System & { readonly debug: { readonly hud: HudDebug; readonly seat: SeatMarksDebug } } {
  const { events, content } = ctx;
  const d = new Disposer();
  const root = mountRoot();

  applyTheme();
  document.title = content.site.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', content.site.description);

  const flags = {
    ready: false,
    started: ctx.state.started,
    dialog: null as DialogName | null,
    page: false,
    /** Between 'cine:begin' and 'cine:end': the letterbox is up and the HUD away. */
    cine: false,
    /** A quick trip is behind its curtain, from before it falls until it has lifted. */
    transit: false,
  };
  /** That quick trip still holds the game paused: until the rover has been moved. */
  let transitHold = false;
  let disposed = false;
  /** The flight has asked where to, and how the trip is to be made, and has not been answered yet. */
  let pendingChoice: { from: WorldId; way: FlightWay } | null = null;
  /** The map dialog is to open at its world picker (the pause menu's Worlds button). */
  let mapAtPicker = false;
  const seen = readSeen();
  /** The world that is being loaded, as 'world:load' last said. */
  let loadingWorld: WorldId | null = null;
  /**
   * What a curtain may have to say while something is built behind it: "Approaching Mars",
   * once the wait has passed 300 ms. A load begins one (the flight's curtain may be down, or
   * about to fall); a quick trip keeps one for its whole wait, the place and the dressing
   * round it included.
   */
  const approach = { on: false, title: '', spoken: '', glyph: '', since: 0, timer: 0, shown: false, progress: 0, label: '' };
  /** The world whose failed load has been reported (so a quick trip does not say it twice). */
  let failedLoad: WorldId | null = null;
  let muted = false;
  /** The companion's switch, as 'companion:change' last said; null until there is a companion to say it. */
  let companionAlong: boolean | null = null;
  /** The score's level, as 'music:change' last said; null until the audio has said it (audio/score.ts). */
  let musicLevel: MusicLevel | null = null;
  /** The view of the rover the visitor has chosen, as 'view:change' last said; null until the rig has said it (core/camera/seat.ts). */
  let roverView: CameraView | null = null;
  /** The how-to of the cockpit view has been said in this visit. */
  let seatMet = false;
  /** The last frame's picture was from the seat: the marks over it are kept in step. */
  let seatOn = false;
  /** The ghosts' switch, as 'ghost:change' last said; null until the ghost system has said it (core/ghosts.ts). */
  let ghostsShown: boolean | null = null;
  let device: InputDevice = ctx.isTouch ? 'touch' : 'keyboard';
  let returnFocus: HTMLElement | null = null;
  /** The dialogs under the one on show, oldest first, each with the control that opened the next. */
  const trail: { name: DialogName; opener: HTMLElement | null }[] = [];
  /** The visitor opened the page view from here, so there is something to step back to (a page view loaded by its link is the way in). */
  let pageOpenedHere = false;
  /** That page view has a history entry of its own: Back closes it, and closing it takes the entry away. */
  let pageInHistory = false;
  /** The run panel was showing at the last change of its state. */
  let runShown = false;
  let pauseHandledAt = -Infinity;
  let pollClock = 0;
  let mapSize = 0;
  let mapDpr = 0;
  /** The interactables as the minimap last drew them. */
  const ticked: Interactable[] = [];
  /** Where the last fast travel went, and when: that arrival has been announced already. */
  let travelledTo: ZoneId | null = null;
  let travelledAt = -Infinity;
  /** The world of the last place announced: an arrival on another one says which. */
  let announcedWorld: WorldId = ctx.worlds.current.id;
  /** When a place's banner was last shown, and when the last cinematic ended. */
  let arrivedAt = -Infinity;
  let cineEndedAt = -Infinity;
  /** Frames left until the place the rover came out at is announced; 0: nothing due. */
  let cineArrival = 0;
  /** Seconds the letterbox has been up without `ctx.state.cinematic` to back it. */
  let cineOrphan = 0;
  let skipAt = -Infinity;
  /** A notice that came in during a cinematic or behind a curtain, kept for when the HUD is back. */
  let heldNotice = '';
  let heldIcon: string = ICONS.map;
  /** Frames drawn since the start: tells what came in the same frame from what came before. */
  let frame = 0;
  /** The frame in which a place last sent a notice of its own, and in which a run was last called off. */
  let noticedAt = -1;
  let runEndedAt = -1;
  /** A respawn the interface has still to speak for: its line, the frames left to wait, the frame it came in. */
  const respawnNote = { text: '', wait: 0, at: 0 };

  const narrow = window.matchMedia('(max-width: 720px)');
  const short = window.matchMedia('(max-height: 500px)');
  const veryShort = window.matchMedia('(max-height: 340px)');

  root.dataset.device = device;
  root.dataset.view = 'world';
  root.dataset.q = ctx.quality.settings.tier;
  root.classList.toggle('is-reduced', ctx.reducedMotion);

  // Systems that are only there once the world is built (and might be missing if one failed).
  const rover = (): RoverSystem | undefined => (flags.ready ? ctx.rover : undefined);
  const audio = (): AudioSystem | undefined => (flags.ready ? ctx.audio : undefined);
  const input = (): InputSystem | undefined => (flags.ready ? ctx.input : undefined);
  /** A cinematic has the screen: the director's flag, or our own between its begin and end. */
  const inCine = (): boolean => flags.cine || ctx.state.cinematic;
  /** A ship's trip is on, from its doors closing to touchdown: no way out of it by the map. (The rover's own flight is left by the map: the trip ends it.) */
  const shipTrip = (): boolean => ctx.flight?.phase != null;
  /** Real progression also drives the records and visited badges during local testing. */
  const unlocked = (id: WorldId): boolean => ctx.worlds.unlocked(id);
  /** The visitor has stood on it. (An open world is unlocked before that: this is what tells it "new".) */
  const visited = (id: WorldId): boolean => unlocked(id) && (!WORLDS[id].open || seen.has(id));
  const noteSeen = (id: WorldId): void => {
    if (seen.has(id)) return;
    seen.add(id);
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    } catch {
      // It lasts for this visit only.
    }
  };
  noteSeen(ctx.worlds.current.id);

  /* The game's side of the worlds, each part used where it exists. */
  const loadState = (id: WorldId): WorldLoadState | null => (can(ctx.worlds, 'state') ? ctx.worlds.state(id) : null);
  const loadWorld = (id: WorldId): Promise<boolean> => (can(ctx.worlds, 'load') ? ctx.worlds.load(id) : Promise.resolve(true));
  const siteOf = (id: string) => (can(ctx.worlds, 'site') ? ctx.worlds.site(id) : null);
  /** A world has code to fetch. One that has none is still to be written: no connection will bring it. */
  const hasCode = (id: WorldId): boolean => id === HOME_WORLD || WORLD_PACKS[id] !== undefined;
  /** ?bare=1 (a test aid of the pack loader's): a world without a pack loads as bare ground and sky. */
  const bare = ctx.params.has('bare') && ctx.params.get('bare') !== '0';
  /** Known without asking: there is nothing to load this world from yet. */
  const unbuilt = (id: WorldId): boolean => !hasCode(id) && !bare && loadState(id) !== 'ready';
  /** Fetch a world's code without building it, for the pickers: how it went, and why when it did not. */
  const fetchCode: CodeFetch | null = can(ctx.worlds, 'prefetch')
    ? (id) => ctx.worlds.prefetch(id).then((ok) => (ok ? 'ok' : hasCode(id) ? 'failed' : 'missing'))
    : null;
  /** The places of a loaded world that are still to be built, or nothing where all are. */
  const wakingOf = (world: WorldId): ReadonlySet<string> | undefined => {
    if (!can(ctx.worlds, 'sites')) return undefined;
    let waking: Set<string> | undefined;
    for (const site of ctx.worlds.sites(world)) {
      if (site.state === 'waiting' || site.state === 'building') (waking ??= new Set()).add(site.id);
    }
    return waking;
  };
  /**
   * A trip there could begin now, made that way: by ship (which waits for the lander to be
   * complete), or the rover flying itself (which does not). Before the flight can say so
   * itself: by ship the lander is built, and the rover is not on that world.
   */
  const canFly = (id: WorldId, way: FlightWay = 'ship'): boolean => {
    const flight = flags.ready ? ctx.flight : undefined;
    if (!flight) return false;
    if (can(flight, 'canFly')) return flight.canFly(id, way);
    return (way === 'rover' ? ctx.worlds.current.id !== id : flight.built && flight.at !== id) && !ctx.worlds.travelling;
  };

  const live = h('div', { class: 'sr-only', attrs: { role: 'status', 'aria-live': 'polite' } });
  let saidAt = -Infinity;
  let said = '';
  /**
   * Each message is a node of its own. A polite region reads what is added, in order, so a
   * message that follows hard on another (a result, then the prompt of the pad that turns
   * up under the rover) no longer replaces it unread.
   */
  const announce = (text: string): void => {
    const now = performance.now();
    const burst = now - saidAt < ANNOUNCE_BURST_MS;
    if (burst && text === said) return;
    if (!burst || live.childElementCount >= ANNOUNCE_BURST_MAX) live.replaceChildren();
    live.append(h('p', { text }));
    saidAt = now;
    said = text;
  };
  const sfx = (name: SfxName, volume = 1): void => {
    if (flags.started) audio()?.play(name, { volume });
  };

  /* ------------------------------------------------------------ pieces */

  const college = isCollegeVisit(ctx.params);
  // A plain Vite server without the site plugin only has the in-game reader.
  const inGamePage = college || !document.querySelector('.boot-nav');
  const start = createStartScreen({
    content,
    tourFirst: ctx.params.get('for') === 'recruiter',
    isTouch: ctx.isTouch,
    reducedMotion: ctx.reducedMotion,
    pageHref: inGamePage ? viewUrl(true) : './portfolio/',
    onStart: requestStart,
    onTour() { requestStart(); openDialog('tools', false, { id: 'route' }); },
    onPage: inGamePage ? () => openPage() : undefined,
  });
  /**
   * The college link (core/college.ts): an admissions reader. Once the world is built the
   * loading card makes way for a welcome of its own, which carries the Start button; it owns the
   * input while it is up, as a dialog does, but the game runs on behind it as behind the start
   * screen. (?autostart skips it, as it skips the start screen.)
   */
  const welcome =
    college && !ctx.params.has('autostart')
      ? createCollegeWelcome({ content, pageHref: viewUrl(true), onStart: requestStart, onPage: () => openPage() })
      : null;

  const hud = createHud({
    content,
    onMute: toggleMute,
    onQuality: () => setTier(NEXT_TIER[ctx.quality.settings.tier]),
    onPhoto: () => photo.toggle(),
    // The view button: the other view from the one chosen (the rig keeps the choice and answers with 'view:change').
    onView: () => events.emit('view:set', { view: roverView === 'cockpit' ? 'chase' : 'cockpit' }),
    onMap: () => openDialog('map'),
    onPassport: () => openDialog('passport'),
    onHelp: () => openDialog('pause'),
  });

  const card = createCard(() => events.emit('action:interact'));
  const toasts = createToasts();
  const activity = createActivityHud({
    activities: ctx.activities,
    events,
    reducedMotion: ctx.reducedMotion,
    announce,
    onChange: syncRun,
    boarded: () => (ctx.flight?.way === 'rover' ? 'Lifted off' : 'Went aboard'),
  });
  const readout = createReadout(announce);
  /** The reader's checklist (college link): made at the first 'ui:checklist', which only Ceres's pack sends, and only on that link. */
  let checklistChip: ChecklistChip | null = null;
  const tourHud = createTourHud({ events, announce, reducedMotion: ctx.reducedMotion });
  // The run panel leads the stack: what comes and goes under it never moves it. Only the
  // standing readout goes before it, and the two do not meet: no run starts where one is fed.
  // The Grand Tour's strip heads the column over both for as long as a tour is armed or running
  // (a direct child of the stack: styles/tour.css makes room for it by that).
  hud.stack.prepend(readout.el, activity.el, card.el, toasts.signal, toasts.notice);
  hud.stack.prepend(tourHud.el);
  hud.el.append(toasts.zone, activity.count);
  // The inside of the rover's head (seat.ts): the HUD's first child, so that every panel is drawn over it.
  const seatMarks = createSeatMarks(ctx);
  hud.el.prepend(seatMarks.el);

  const cine = createCinematicLayer({ reducedMotion: ctx.reducedMotion, onSkip: skipCine, onMute: toggleMute });

  /**
   * Photo mode (photo.ts): one more owner of the screen, beside the dialogs and the page view.
   * It asks here whether it may open (never over one of those, a cinematic or a curtain) and
   * says when it went on or off, so that the pause, the input lock and the HUD follow as they
   * do for a dialog.
   */
  const photo = createPhotoMode(ctx, {
    root,
    opener: hud.photo,
    allowed: () => flags.ready && flags.started && flags.dialog === null && !flags.page && !inCine() && !flags.transit && cine.curtain < CURTAIN_DRAWN,
    onChange: () => {
      syncBlocking();
      // A Back or Forward pressed meanwhile could not be followed then.
      if (!photo.on) onPopState();
    },
    announce,
    sfx,
  });
  d.add(() => photo.dispose());

  const tools = createTools(ctx, { close: closeDialog, announce, photo() { closeDialog(); photo.open(); } });
  d.add(tools.dispose);

  const pause = createPauseMenu({
    worldName: content.site.worldName,
    pageHref: viewUrl(true),
    activities: ctx.activities,
    onResume: closeDialog,
    onTools: () => openDialog('tools'),
    onMute: toggleMute,
    onMusic: setMusic,
    // The View row: the view named (the rig keeps the choice and answers with 'view:change').
    onView: (view) => events.emit('view:set', { view }),
    onCompanion: toggleCompanion,
    onGhosts: toggleGhosts,
    onQuality: setTier,
    onSharpness: level => ctx.quality.setSharpness(level),
    onAdaptive: on => ctx.quality.setAdaptive(on),
    onStats: on => { ctx.performance.visible = on; },
    onTravel: travel,
    onRecall: () => {
      closeDialog();
      events.emit('action:reset');
    },
    onMap: () => openDialog('map'),
    onWorlds: () => {
      mapAtPicker = true;
      openDialog('map');
      mapAtPicker = false;
    },
    onRecords: () => openDialog('records'),
    onPassport: () => openDialog('passport'),
    onPage: () => openPage(),
  });
  const mapDialog = createMapDialog({
    content,
    activities: ctx.activities,
    onTravel: travel,
    onClose: closeDialog,
    onRecords: () => openDialog('records'),
  });
  const records = createRecordsDialog({
    worldName: content.site.worldName,
    activities: ctx.activities,
    breakables: ctx.breakables,
    unlocked,
    current: () => ctx.worlds.current.id,
    onClose: closeDialog,
    onMap: () => openDialog('map'),
    onCleared: () => announce('Records cleared'),
  });
  const chooser = createChooserDialog({
    content,
    onLaunch: (to, tour) => {
      // The dialog goes first, then the one answer: a world (and, by ship, whether the long way round was asked for).
      const choice = pendingChoice;
      pendingChoice = null;
      closeDialog();
      if (choice) events.emit('flight:chosen', { from: choice.from, to, tour });
    },
    onCancel: closeDialog,
  });
  const passportDialog = createPassportDialog({
    content,
    onClose: closeDialog,
    onMap: () => openDialog('map'),
    onTour: (order) => {
      // Armed, the tour is driven: the dialog makes way. Called off or ended, the panel says so in place.
      if (order === 'arm') closeDialog();
      events.emit('tour:order', { order });
    },
  });
  const modals: Record<DialogName, Modal> = {
    tools: tools.modal,
    pause: pause.modal,
    map: mapDialog.modal,
    records: records.modal,
    chooser: chooser.modal,
    passport: passportDialog.modal,
  };

  const overlay = h('div', 'overlay', pause.modal.el, mapDialog.modal.el, records.modal.el, chooser.modal.el, passportDialog.modal.el, tools.modal.el);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeDialog();
  });

  let page: PageView | null = null;
  const debug = createDebugReadout(ctx);
  hud.stack.append(debug.el);

  // The start screen goes first in the document: once it is removed, the next Tab lands on
  // the HUD toolbar instead of running off the end of the page.
  // Keep the painted heading in place. Reparenting it would trigger a new LCP
  // candidate when the physics download finishes, long after the first paint.
  if (start.el.parentElement !== root) root.prepend(start.el);
  root.append(hud.el, cine.el, overlay, live);
  // The college welcome stands where the start screen does, and goes when the interface does.
  if (welcome) {
    start.el.after(welcome.el);
    d.add(() => welcome.dispose());
  }
  d.add(() => {
    hud.dispose();
    hud.el.remove();
    cine.dispose();
    overlay.remove();
    live.remove();
    page?.el.remove();
    start.dispose();
    toasts.dispose();
    activity.dispose();
    readout.dispose();
    checklistChip?.dispose();
    tourHud.dispose();
    debug.dispose();
    window.clearTimeout(approach.timer);
  });

  /* ---------------------------------------------------- who owns the screen */

  function syncBlocking(): void {
    const owned = flags.dialog !== null || flags.page || photo.on;
    // A quick trip keeps the controls for its whole length, and the game paused until the
    // rover has been moved: from then on the world runs under the curtain, so that the camera,
    // the sky and the sound have found the new place by the time it lifts.
    const blocked = owned || flags.transit;
    const paused = owned || transitHold;
    // (The college welcome holds the input as well, with the game running on: that is what lets a pad press its button.)
    ctx.state.inputLocked = blocked || (welcome !== null && welcome.open);
    hud.el.inert = blocked || flags.cine;
    start.el.inert = blocked || flags.started;
    if (welcome) welcome.el.inert = owned || !welcome.open;
    ctx.canvas.style.visibility = flags.page ? 'hidden' : '';
    root.dataset.view = flags.page ? 'page' : (flags.dialog ?? 'world');
    if (ctx.state.paused !== paused) events.emit('pause', { paused });
  }

  /** Where focus should go back to: only something the visitor reached with the keyboard. */
  function focusToRestore(): HTMLElement | null {
    const active = document.activeElement;
    return active instanceof HTMLElement && active !== document.body && active.matches(':focus-visible') ? active : null;
  }

  function restoreFocus(): void {
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected && !target.closest('[inert]')) target.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /** `opening` also resets what the dialog shows by default (e.g. controls for the device in use). */
  function refreshDialog(name: DialogName, opening = false): void {
    const world = ctx.worlds.current.id;
    if (name === 'tools') return;
    if (name === 'pause') {
      const nofx = ctx.params.get('nofx');
      pause.sync({
        muted,
        music: musicLevel,
        view: roverView,
        tier: ctx.quality.settings.tier,
        sharpness: ctx.quality.settings.bloom && (nofx === null || nofx === '0') ? ctx.quality.sharpness : null,
        adaptive: ctx.quality.adaptive,
        stats: ctx.performance.visible,
        zone: ctx.state.zone,
        world,
        waking: wakingOf(world),
        device: opening ? device : undefined,
        companion: companionAlong,
        ghosts: ghostsShown,
      });
      return;
    }
    if (name === 'records') {
      records.refresh(opening);
      return;
    }
    if (name === 'passport') {
      passportDialog.refresh();
      return;
    }
    if (name === 'chooser') {
      chooser.refresh({
        // The world the ship stands on (or the rover lifts off from) is the one being left, wherever the question came from.
        from: pendingChoice?.from ?? world,
        way: pendingChoice?.way ?? 'ship',
        // A Grand Tour's clock runs: the picker opens on the world the tour would fly to, and its beads say toured or still to tour.
        suggest: tour.running ? tour.fly : null,
        toured: tour.running ? (id) => tour.has(id) : undefined,
        visited,
        canFly,
        unbuilt,
        prefetch: fetchCode,
        opening,
      });
      return;
    }
    const r = rover();
    const flight = flags.ready ? ctx.flight : undefined;
    mapDialog.refresh({
      zone: ctx.state.zone,
      world,
      unlocked: ctx.worlds.canQuickTravel,
      visited,
      rocket: flight ? { built: flight.built, at: flight.at } : null,
      loadState,
      unbuilt,
      prefetch: fetchCode,
      waking: wakingOf,
      x: r ? r.position.x : 0,
      z: r ? r.position.z : 0,
      heading: r ? r.heading : 0,
      interactables: ctx.interactions.all,
      opening,
      picker: opening && mapAtPicker,
    });
  }

  /** Where the focus belongs in a dialog that has just come on show. */
  function focusDialog(name: DialogName): void {
    if (name === 'chooser') chooser.focus();
    else if (name === 'map') mapDialog.focus();
    else modals[name].focusInitial();
  }

  /** Send the flight its one answer, if it is still waiting for one. */
  function answerChoice(to: WorldId | null): void {
    const choice = pendingChoice;
    if (!choice) return;
    pendingChoice = null;
    events.emit('flight:chosen', { from: choice.from, to });
  }

  /**
   * `back`: this is a step back to a dialog under the one on show, not a new one on top.
   * False when the dialog could not open.
   */
  function openDialog(name: DialogName, back = false, tool?: GameEvents['ui:tool']): boolean {
    if (flags.dialog === name) {
      if (name === 'tools' && tool?.id) tools.show(tool.id, tool.detail);
      return true;
    }
    // Not during a cinematic: a dialog pauses the game, and with it the clock its director runs on.
    // (A played trip between worlds is no cinematic: a dialog pauses it like the rest of the game.)
    // Not behind a quick trip's curtain either, and not over photo mode: that is left first.
    if (!flags.started || flags.page || inCine() || flags.transit || photo.on) return false;
    let focus: HTMLElement | null = null;
    if (flags.dialog) {
      const from = modals[flags.dialog];
      const under = trail.findIndex((entry) => entry.name === name);
      if (under >= 0) {
        // Back to a dialog this one came from, however it is reached: the trail unwinds to it.
        focus = trail[under].opener;
        trail.length = under;
      } else {
        const active = document.activeElement;
        trail.push({ name: flags.dialog, opener: active instanceof HTMLElement && from.el.contains(active) ? active : null });
      }
      from.hide();
    } else {
      returnFocus = focusToRestore();
    }
    flags.dialog = name;
    overlay.classList.add('is-on');
    modals[name].show();
    syncBlocking();
    // A shortcut opens its tool directly. Building and focusing the menu first would
    // force a layout for tiles that disappear again in the same click.
    if (name === 'tools') tools.show(tool?.id, tool?.detail);
    else refreshDialog(name, true);
    // Stepping back lands on the control the visitor left by, when it is still there.
    if (focus && focus.isConnected && focus.getClientRects().length > 0) focus.focus({ preventScroll: true });
    else if (name !== 'tools') focusDialog(name); // tools.show already sets focus.
    sfx(back ? 'ui-close' : 'ui-open');
    // The chooser was stepped out of for good (to a dialog it had been opened over): that is a no.
    if (name !== 'chooser' && !trail.some((entry) => entry.name === 'chooser')) answerChoice(null);
    return true;
  }

  /** Take the dialog on show off the screen. The caller settles who owns the screen next. */
  function dropDialog(): void {
    if (!flags.dialog) return;
    modals[flags.dialog].hide();
    flags.dialog = null;
    trail.length = 0;
    overlay.classList.remove('is-on');
  }

  function closeDialog(): void {
    if (!flags.dialog) return;
    dropDialog();
    syncBlocking();
    restoreFocus();
    sfx('ui-close');
    // Every way a dialog closes without a world picked is the visitor backing out of the flight.
    answerChoice(null);
  }

  /** Escape in a dialog: out of the question it is asking, else to the dialog it was opened from, else to the world. */
  function stepBack(): void {
    if (flags.dialog === 'tools' && tools.toMenu()) return;
    if (flags.dialog === 'records' && records.cancelAsk()) return;
    if (flags.dialog === 'passport' && passportDialog.cancelAsk()) return;
    if (flags.dialog === 'map' && mapDialog.back()) return;
    const under = trail[trail.length - 1];
    if (under) openDialog(under.name, true);
    else closeDialog();
  }

  /**
   * @param via How it came to open: the visitor asked for it here, the browser's Back or
   *   Forward landed on its history entry, or the site was loaded by the page view's link.
   * @param chapter Open it at this world's chapter instead of at its top ('ui:chapter').
   */
  function openPage(via: 'visitor' | 'history' | 'load' = 'visitor', chapter?: WorldId): void {
    if (inCine() || flags.transit || photo.on) return;
    if (flags.page) {
      // Already up: only the place on it changes.
      if (chapter) page?.showChapter(chapter);
      return;
    }
    if (flags.dialog) dropDialog();
    else returnFocus = focusToRestore();
    if (!page) {
      page = createPageView(content, { onEnterWorld: () => closePage(), reducedMotion: ctx.reducedMotion, college });
      root.append(page.el);
    }
    flags.page = true;
    syncBlocking();
    page.open(flags.started, chapter);
    // A chooser that was open is gone with the other dialogs: the flight is told no.
    answerChoice(null);
    pageOpenedHere = via !== 'load';
    // An entry of its own, so that Back returns to the world instead of leaving the site.
    pageInHistory = via === 'history' || (via === 'visitor' && rewriteUrl(true, true, chapter));
    if (via === 'load') rewriteUrl(true);
  }

  /** `fromHistory`: the browser has already moved off the page view's history entry. */
  function closePage(fromHistory = false): void {
    if (!flags.page) return;
    flags.page = false;
    page?.close();
    syncBlocking();
    if (flags.started) restoreFocus();
    else if (flags.ready) (welcome ?? start).focusStart();
    const ownEntry = pageInHistory;
    pageOpenedHere = false;
    pageInHistory = false;
    if (fromHistory) return;
    if (!ownEntry) {
      rewriteUrl(false);
      return;
    }
    // Closed from the page itself: its entry goes too, or Back would later stop on it for nothing.
    try {
      window.history.back();
    } catch {
      rewriteUrl(false);
    }
  }

  /** Back and Forward move between the world and a page view opened from it. */
  function onPopState(): void {
    const wanted = urlWantsPage();
    if (wanted === flags.page) return;
    if (wanted) openPage('history', chapterInHistory());
    else closePage(true);
  }

  /* ------------------------------------------------------------- actions */

  function requestStart(): void {
    if (flags.ready && !flags.started) events.emit('start');
  }

  function setMuted(next: boolean): void {
    muted = next;
    hud.setMuted(next);
    cine.setMuted(next);
    if (flags.dialog === 'pause') refreshDialog('pause');
  }

  function toggleMute(): void {
    events.emit('action:mute');
    // The audio system answers synchronously; read the result back in case it sent no event.
    const system = audio();
    if (system && system.muted !== muted) setMuted(system.muted);
    announce(muted ? 'Sound off' : 'Sound on');
  }

  /** The pause menu's Music control: the audio keeps the choice and answers with 'music:change'. */
  function setMusic(level: MusicLevel): void {
    if (musicLevel === null || level === musicLevel) return;
    events.emit('music:set', { level });
    announce(MUSIC_SAID[level]);
  }

  /** The pause menu's Companion switch: the companion keeps the choice and answers with 'companion:change'. */
  function toggleCompanion(): void {
    if (companionAlong === null) return;
    events.emit('companion:show', { shown: !companionAlong });
    announce(companionAlong ? 'Companion on' : 'Companion off');
  }

  /** The pause menu's Ghost runs switch: the ghost system keeps the choice and answers with 'ghost:change'. */
  function toggleGhosts(): void {
    if (ghostsShown === null) return;
    events.emit('ghost:show', { shown: !ghostsShown });
    announce(ghostsShown ? 'Ghost runs on' : 'Ghost runs off');
  }

  function showTier(tier: QualityTier): void {
    root.dataset.q = tier;
    hud.setQuality(tier);
    if (flags.dialog === 'pause') refreshDialog('pause');
  }

  function setTier(tier: QualityTier): void {
    if (tier === ctx.quality.settings.tier) return;
    ctx.quality.set(tier);
    announce(`Graphics quality ${tier}`);
  }

  /** The rover has been put down at a place by a quick trip: the banner, and the line for screen readers. */
  function noteArrival(zone: ZoneDef, crossing: boolean): void {
    toasts.showZone(zone, crossing ? worldShortName(WORLDS[zone.world]) : undefined);
    travelledTo = zone.id;
    travelledAt = arrivedAt = performance.now();
    announcedWorld = zone.world;
    queueMicrotask(() => announce(`Moved to ${placeName(zone, crossing)}: ${zone.subtitle}`));
  }

  /**
   * A quick trip, from the map, the menu or 'ui:travel'. To a place that stands built on the
   * rover's own world it is immediate; anywhere else it goes through the curtain.
   */
  function travel(id: ZoneId): void {
    const zone = zoneById(id);
    // No way out of a ship's trip by the map (the rover's own flight is left by it: the trip
    // ends that), no second trip behind a curtain, and no way to a world the visitor may not
    // travel to yet.
    const flying = shipTrip() || (ctx.worlds.travelling && ctx.flight?.way !== 'rover');
    if (!flags.started || inCine() || flying || flags.transit || ctx.state.transit || photo.on || !ctx.worlds.canQuickTravel(zone.world)) return;
    // A Grand Tour is flown and driven, never tapped: while its clock runs the map takes the rover nowhere.
    if (tour.running) {
      closeDialog();
      toasts.showNotice('Quick trips are off while the Grand Tour clock runs. End the tour in the passport to use the map.', ICONS.alert, true);
      return;
    }
    const from = ctx.worlds.current.id;
    // A flight that is waiting to be told where to is told no, before the rover moves.
    answerChoice(null);
    const site = siteOf(id);
    if (zone.world !== from || (site !== null && site.state !== 'ready' && site.state !== 'failed')) {
      transit(zone, from).catch((err: unknown) => {
        // Nothing in a trip is meant to throw; if something did, the curtain must not stay down.
        console.error(`[zemanister] the quick trip to "${id}" fell over`, err);
        if (!flags.transit || disposed) return;
        transitHold = false;
        flags.transit = false;
        ctx.state.transit = false;
        endApproach();
        cine.fade(0, 0);
        syncBlocking();
        events.emit('ui:transit', { from, to: zone.world, active: false, arrived: ctx.worlds.current.id === zone.world && zone.world !== from });
        toasts.showNotice(`${WORLDS[zone.world].name} could not be reached. Try again in a moment.`, ICONS.alert, true);
      });
      return;
    }
    // A run in progress ends here. The run panel says so at the end of this turn; the
    // arrival waits its turn behind that.
    ctx.events.emit('rover:travel', { id });
    rover()?.teleport(zone.spawn.x, zone.spawn.z, zone.spawn.heading);
    closeDialog();
    noteArrival(zone, zone.world !== announcedWorld);
  }

  /** Show a notice now, or once the HUD is back if a cinematic or a curtain has it, or at the end of a trip between worlds that is under way ('flight:trip'). */
  function noticeWhenSeen(text: string, icon: string): void {
    if (inCine() || ctx.worlds.travelling || flags.transit || cine.curtain >= CURTAIN_DRAWN) {
      heldNotice = text;
      heldIcon = icon;
    } else if (flags.started) {
      toasts.showNotice(text, icon, true);
    }
  }

  function showHeldNotice(): void {
    if (heldNotice && flags.started) toasts.showNotice(heldNotice, heldIcon, true);
    heldNotice = '';
  }

  /**
   * The seat's two lines ('view:change'). A played trip has the HUD up and the view key live:
   * they are said now, not held for the trip's end, where a first landing's line
   * ('world:unlock') would take the one held slot and the how-to would never be said.
   */
  function noticeOfSeat(text: string): void {
    if (ctx.worlds.travelling && !inCine() && !flags.transit && cine.curtain < CURTAIN_DRAWN) toasts.showNotice(text, ICONS.view, true);
    else noticeWhenSeen(text, ICONS.view);
  }

  /**
   * A quick trip through the curtain, in the order 'ui:travel' fixes: the transit is announced
   * and the game paused; the curtain falls; the world is loaded (`ctx.worlds.load`, which says
   * "Approaching" through 'world:load'), then the place the rover arrives at and the ground's
   * dressing round it are built; the rover is moved; the curtain lifts; the transit ends. A
   * load that fails, or 20 s without arriving, leaves the rover where it was, with a notice.
   */
  async function transit(zone: ZoneDef, from: WorldId): Promise<void> {
    const to = zone.world;
    const crossing = to !== from;
    const still = ctx.reducedMotion ? 0 : 1;
    flags.transit = true;
    transitHold = true;
    ctx.state.transit = true;
    failedLoad = null;
    if (flags.dialog) dropDialog();
    else returnFocus = focusToRestore();
    syncBlocking();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    events.emit('ui:transit', { from, to, active: true, arrived: false });
    cine.fade(1, CURTAIN_DOWN);
    // What the curtain says if the wait is long: the world on the way to another, the place within one.
    if (crossing) beginApproach(WORLDS[to].name, worldInSentence(WORLDS[to]), to);
    else beginApproach(zone.name, zone.name, to);
    const deadline = performance.now() + TRANSIT_TIMEOUT_MS;
    await wait(CURTAIN_DOWN * 1000 * still);

    let outcome: 'arrived' | 'failed' | 'timeout' = 'arrived';
    const loaded = await within(() => loadWorld(to), deadline, false);
    if (loaded === 'timeout') outcome = 'timeout';
    else if (!loaded) outcome = 'failed';
    if (outcome === 'arrived') {
      // The place itself, and what grows round where the rover will stand. A place whose
      // build failed is no reason to stay: its world goes on without it, and so does the trip.
      const built = await within(
        () => {
          const site = siteOf(zone.id);
          const place = site ? site.ensure().then(() => undefined) : Promise.resolve();
          const dressing = can(ctx.stream, 'warm') ? ctx.stream.warm({ world: to, x: zone.spawn.x, z: zone.spawn.z }) : Promise.resolve();
          return Promise.all([place, dressing]).then(() => undefined);
        },
        deadline,
        undefined,
      );
      if (built === 'timeout') outcome = 'timeout';
    }
    if (disposed) return;

    const r = rover();
    if (outcome === 'arrived') {
      let moved = false;
      try {
        if (r) {
          ctx.events.emit('rover:travel', { id: zone.id });
          r.teleport(zone.spawn.x, zone.spawn.z, zone.spawn.heading);
          moved = true;
        }
      } catch (err) {
        console.error(`[zemanister] the rover could not be moved to "${zone.id}"`, err);
      }
      // A teleport onto a world that is not there is refused: then the rover has not moved.
      if (!moved || ctx.worlds.current.id !== to) outcome = 'failed';
      else noteArrival(zone, crossing);
    }

    // The wait is over: a card that has not come up by now would only flash, and be read out
    // after the arrival. One that is up stays until the curtain lifts.
    window.clearTimeout(approach.timer);
    approach.on = false;

    // The world runs again under the curtain (the controls stay locked): two frames for the
    // camera to cut behind the rover and the sky to turn, then the curtain lifts on that.
    transitHold = false;
    syncBlocking();
    await frames(2);
    endApproach();
    cine.fade(0, CURTAIN_UP);
    await wait(CURTAIN_UP * 1000 * still);
    if (disposed) return;

    flags.transit = false;
    ctx.state.transit = false;
    syncBlocking();
    restoreFocus();
    events.emit('ui:transit', { from, to, active: false, arrived: outcome === 'arrived' });
    if (outcome === 'timeout') {
      heldNotice = `${WORLDS[to].name} is taking too long. Try again in a moment.`;
      heldIcon = ICONS.alert;
    } else if (outcome === 'failed' && failedLoad !== to) {
      heldNotice = `${WORLDS[to].name} could not be reached. Try again in a moment.`;
      heldIcon = ICONS.alert;
    }
    showHeldNotice();
    // A Back or Forward pressed meanwhile could not be followed then.
    onPopState();
  }

  function arrive(id: ZoneId): void {
    // During a cinematic the HUD is away: where the rover came out is said when it ends.
    if (!flags.started || inCine()) return;
    const zone = zoneById(id);
    const now = performance.now();
    // The place a quick trip has just put the rover in: its banner is up and it has been said.
    const tripped = id === travelledTo && now - travelledAt < TRAVEL_ARRIVAL_MS;
    travelledTo = null;
    if (tripped) return;
    const crossing = zone.world !== announcedWorld;
    toasts.showZone(zone, crossing ? worldShortName(WORLDS[zone.world]) : undefined);
    arrivedAt = now;
    announcedWorld = zone.world;
    announce(`${placeName(zone, crossing)}: ${zone.subtitle}`);
  }

  /* ---------------------------------------------------------------- loading */

  /** Something is being built that a curtain may have to wait for. `spoken` is its name in a sentence. */
  function beginApproach(title: string, spoken: string, world: WorldId): void {
    window.clearTimeout(approach.timer);
    if (approach.shown) cine.transit(null);
    approach.on = true;
    approach.shown = false;
    approach.title = title;
    approach.spoken = spoken;
    approach.glyph = planetSvg(WORLDS[world].words.glyph);
    approach.since = performance.now();
    approach.progress = 0;
    approach.label = '';
    approach.timer = window.setTimeout(showApproach, LOAD_SHOWN_MS + 10);
  }

  /** The wait has passed 300 ms: say so, on whatever curtain is down. */
  function showApproach(): void {
    if (!approach.on || approach.shown || cine.curtain < CURTAIN_DRAWN) return;
    if (performance.now() - approach.since < LOAD_SHOWN_MS) return;
    approach.shown = true;
    cine.transit({ kicker: 'Approaching', title: approach.title, glyph: approach.glyph });
    cine.transitProgress(approach.progress, approach.label);
    announce(`Approaching ${approach.spoken}`);
  }

  /** The curtain lifted with the wait still on: the words go with it, and come back with the next curtain. */
  function hideApproach(): void {
    if (!approach.shown) return;
    approach.shown = false;
    cine.transit(null);
  }

  function endApproach(): void {
    window.clearTimeout(approach.timer);
    approach.on = false;
    hideApproach();
  }

  /** 'world:load': the one place a load is spoken for. The payload is reused: nothing of it is kept. */
  function onWorldLoad(id: WorldId, state: WorldLoadState, progress: number, label: string): void {
    if (state === 'loading') {
      if (loadingWorld !== id) {
        loadingWorld = id;
        // A quick trip has begun its own wait, which this load is part of.
        if (!flags.transit) beginApproach(WORLDS[id].name, worldInSentence(WORLDS[id]), id);
        // A picker on show marks the bead.
        if (flags.dialog === 'map') refreshDialog('map');
      }
      approach.progress = progress;
      approach.label = label;
      if (approach.shown) cine.transitProgress(progress, label);
      return;
    }
    if (loadingWorld === id) {
      loadingWorld = null;
      if (!flags.transit) endApproach();
    }
    if (state === 'failed') {
      failedLoad = id;
      noticeWhenSeen(
        hasCode(id) ? `${WORLDS[id].name} could not be reached. Check the connection.` : `${WORLDS[id].name} is not built yet.`,
        ICONS.alert,
      );
    }
    if (flags.dialog === 'map') refreshDialog('map');
  }

  /* ------------------------------------------------------------- pad in menus */

  /** The pad's d-pad or stick while a dialog or the page view is up. */
  function navigate(dx: number, dy: number): void {
    if (flags.transit || inCine()) return;
    if (welcome?.open && !flags.page) {
      // The college welcome: a direction moves the focus between its controls. Its key caps are
      // the sending device's own, and nothing else tells the devices apart before the start.
      const controls = input();
      if (controls) setDevice(controls.lastDevice);
      welcome.nav(dx, dy);
      return;
    }
    if (photo.on) {
      // Photo mode: the arrows turn the view, a pad's d-pad steps along its bar.
      photo.nav(dx, dy);
      return;
    }
    // The focus is moved by script from here on: show its ring as for the keyboard.
    setDevice('gamepad');
    if (flags.page) {
      page?.el.scrollBy({ top: dy * PAGE_STEP, left: 0, behavior: ctx.reducedMotion ? 'auto' : 'smooth' });
      return;
    }
    const name = flags.dialog;
    if (!name) return;
    if (name === 'chooser' && chooser.nav(dx, dy)) return;
    if (name === 'map' && mapDialog.nav(dx, dy)) return;
    focusMove(modals[name].el, dx, dy);
  }

  /** The pad's A: press what has the focus in the dialog. */
  function accept(): void {
    if (flags.transit || inCine()) return;
    if (welcome?.open && !flags.page) {
      // The college welcome: A presses the control in focus there, and starts with none in focus.
      setDevice('gamepad');
      if (!welcome.accept()) requestStart();
      return;
    }
    if (photo.on) {
      photo.accept();
      return;
    }
    const name = flags.dialog;
    if (!name) return;
    setDevice('gamepad');
    if (name === 'chooser' && chooser.accept()) return;
    if (name === 'map' && mapDialog.accept()) return;
    const active = document.activeElement;
    const el = modals[name].el;
    if (active instanceof HTMLElement && active !== el && el.contains(active)) active.click();
    else focusDialog(name);
  }

  /* ----------------------------------------------------------- cinematics */

  function beginCine(skippable: boolean): void {
    // Nothing else may hold the screen: a dialog would stop the clock the director runs on.
    closeDialog();
    photo.close();
    flags.cine = true;
    cineOrphan = 0;
    cineArrival = 0;
    root.dataset.cine = 'on';
    cine.begin(skippable);
    syncBlocking();
    const active = document.activeElement;
    if (active instanceof HTMLElement && hud.el.contains(active)) active.blur();
  }

  function endCine(): void {
    if (!flags.cine) return;
    flags.cine = false;
    delete root.dataset.cine;
    cine.end();
    syncBlocking();
    cineEndedAt = performance.now();
    // The rover came out somewhere while the HUD was away. The place is announced a couple of
    // frames on, when the zone it stands in is known for sure.
    cineArrival = CINE_ARRIVAL_FRAMES;
    hideApproach();
    showHeldNotice();
    // A Back or Forward pressed meanwhile could not be followed then.
    onPopState();
  }

  /** The Skip button, or a key that stands for it. */
  function skipCine(): void {
    if (!inCine() || (flags.cine && !cine.skippable)) return;
    // One press, one request: a key and the action it also raises are the same press.
    if (performance.now() - skipAt < PAUSE_ECHO_MS) return;
    events.emit('cine:skip');
  }

  /** The layout rules key off what the card is showing: a full card moves the HUD aside. */
  function syncCard(): void {
    // Where the card shares the top of a small screen with the run panel, a run leaves it
    // only its prompt: the clock and the view ahead matter more than the reading. A phone
    // held sideways has no height for both even while the result is up.
    const crowded = short.matches ? activity.visible : activity.active;
    card.setCompact(crowded && root.classList.contains('is-top'));
    const kind = card.kind;
    if (kind) root.dataset.card = kind;
    else delete root.dataset.card;
  }

  function showCard(item: Interactable): void {
    card.show(item);
    syncCard();
    // Not during a run: the rover crosses start pads on its way, and the run has the floor.
    if (flags.started && !activity.active) announce((item.card ? `${item.card.title}. ${item.prompt}.` : `${item.prompt}.`) + (item.secondary ? ` ${item.secondary.label}.` : ''));
  }

  function hideCard(item: Interactable): void {
    card.hide(item);
    if (card.kind === null && root.dataset.run === 'held') delete root.dataset.run;
    syncCard();
  }

  function syncRun(): void {
    const shown = activity.visible;
    if (activity.active) root.dataset.run = 'on';
    // The panel has timed out over a card that shares its column: its slot is held until the
    // card goes, so the card's button does not slide away from under a finger.
    else if (!shown && runShown && card.kind !== null) root.dataset.run = 'held';
    else delete root.dataset.run;
    runShown = shown;
    syncCard();
  }

  /** Remember the list the minimap is about to draw, to tell later whether it has changed. */
  function noteTicks(all: readonly Interactable[]): void {
    ticked.length = all.length;
    for (let i = 0; i < all.length; i++) ticked[i] = all[i];
  }

  /** Draw the minimap's static layer, with a tick for everything there is to drive up to right now. */
  function drawMap(): void {
    const all = flags.ready ? ctx.interactions.all : [];
    noteTicks(all);
    // The minimap shows the world the rover is on (not the one under it: a flight sets that late).
    hud.layoutMap(mapSize, all, ctx.worlds.current, rover());
  }

  /** Places add and take away start pads as they go; has the list changed since the map was drawn? */
  function ticksStale(): boolean {
    const all = ctx.interactions.all;
    if (all.length !== ticked.length) return true;
    for (let i = 0; i < all.length; i++) if (all[i] !== ticked[i]) return true;
    return false;
  }

  /* -------------------------------------------------------------- layout */

  function applyLayout(): void {
    const compact = narrow.matches || short.matches;
    const top = ctx.isTouch || compact;
    root.classList.toggle('is-top', top);
    syncCard();
    const size = !top ? MAP_SIZE_DESK : !compact ? MAP_SIZE_TABLET : veryShort.matches ? MAP_SIZE_SMALL_PHONE : MAP_SIZE_PHONE;
    const dpr = window.devicePixelRatio || 1;
    if (size !== mapSize || dpr !== mapDpr) {
      mapSize = size;
      mapDpr = dpr;
      root.style.setProperty('--map-size', `${size}px`);
      drawMap();
    }
    if (flags.dialog === 'map') refreshDialog('map');
  }

  /* ---------------------------------------------------------------- keys */

  function onKeyDown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const code = event.code;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    const tap = plain && !event.repeat;

    // A quick trip behind its curtain leaves the keyboard one thing: the sound.
    if (flags.transit && !flags.page) {
      if (!plain) return;
      if (code === 'KeyN') {
        event.preventDefault();
        if (tap && flags.ready) toggleMute();
      } else if (code === 'KeyM' || code === 'Escape' || code === 'KeyP' || code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        claim(event);
      }
      return;
    }

    // A cinematic leaves the keyboard two things: the sound, and skipping.
    if (inCine() && !flags.page) {
      if (!plain) return;
      if (code === 'KeyN') {
        event.preventDefault();
        if (tap && flags.ready) toggleMute();
      } else if (code === 'KeyM') {
        event.preventDefault();
      } else if (code === 'Escape') {
        claim(event);
        if (tap) skipCine();
      } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        // A control of the layer that has the focus keeps its own Enter and Space.
        if (event.target instanceof Element && cine.el.contains(event.target)) return;
        claim(event);
        if (tap) skipCine();
      }
      return;
    }

    if (flags.dialog === 'tools' && code !== 'Escape' && code !== 'Tab' && event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return;
    if (tap && code === 'KeyT' && !flags.dialog && !photo.on && flags.started && !flags.page) {
      claim(event);
      openDialog('tools');
      return;
    }
    // M is the map and N the sound, wherever the visitor is. Both presses end here: the
    // input system must not act on them as well.
    if (plain && (code === 'KeyM' || code === 'KeyN')) {
      event.preventDefault();
      if (!tap) return;
      if (code === 'KeyN') {
        if (flags.ready && !flags.page) toggleMute();
      } else if (flags.dialog === 'map') {
        stepBack();
      } else {
        openDialog('map');
      }
      return;
    }

    if (flags.page) {
      if (tap && code === 'Escape' && pageOpenedHere) {
        claim(event);
        closePage();
      }
      return;
    }

    if (flags.dialog) {
      if (code === 'Tab') {
        modals[flags.dialog].trapTab(event);
      } else if (tap && code === 'Escape') {
        claim(event);
        stepBack();
      } else if (tap && code === 'KeyP') {
        claim(event);
        closeDialog();
      } else if (plain && flags.dialog === 'map' && (code === 'BracketLeft' || code === 'BracketRight')) {
        // Along the string of worlds, one at a time.
        event.preventDefault();
        if (tap) mapDialog.step(code === 'BracketLeft' ? -1 : 1);
      }
      return;
    }

    if (photo.on) {
      // Photo mode keeps Tab among its own controls; Escape, or P as in a dialog, leaves it.
      if (code === 'Tab') {
        photo.trapTab(event);
      } else if (tap && (code === 'Escape' || code === 'KeyP')) {
        claim(event);
        photo.close();
      }
      return;
    }

    if (!flags.started) {
      // The college welcome keeps Tab among its own controls, as a dialog does.
      if (code === 'Tab' && welcome?.open) {
        welcome.trapTab(event);
        return;
      }
      const startKey = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
      // A focused button or link keeps its own Enter/Space; anywhere else they start the game.
      if (flags.ready && tap && startKey && !isInteractive(event.target)) {
        claim(event);
        requestStart();
      }
      return;
    }

    if (tap && (code === 'Escape' || code === 'KeyP')) {
      claim(event);
      openDialog('pause');
    }
  }

  /** Mark a key press as dealt with: the input system skips cancelled events. */
  function claim(event: KeyboardEvent): void {
    event.preventDefault();
    pauseHandledAt = performance.now();
  }

  function onHover(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
    const control = event.target.closest('button, a[href], .seg-item');
    if (!control) return;
    // Moving between a control's own children is not a new hover.
    if (event.relatedTarget instanceof Node && control.contains(event.relatedTarget)) return;
    sfx('ui-hover', 0.5);
  }

  /* -------------------------------------------------------------- wiring */

  function onReady(): void {
    if (flags.ready) return;
    flags.ready = true;
    const system = audio();
    if (system) setMuted(system.muted);
    else hud.el.classList.add('no-audio');
    cine.setAudio(system !== undefined);
    showTier(ctx.quality.settings.tier);
    const controls = input();
    if (controls) setDevice(controls.lastDevice);
    // The static map layer was drawn before the fonts and the interactables existed.
    mapSize = 0;
    applyLayout();
    if (welcome) {
      // The college link: the loading card makes way for the welcome, which carries the Start
      // button. A visit that could not begin on Ceres after all says so there.
      const world = zoneById(COLLEGE_ZONE).world;
      const missed = ctx.worlds.current.id !== world && loadState(world) === 'failed';
      start.leave();
      welcome.show(
        missed
          ? `${WORLDS[world].name} could not be reached just now, so this visit starts on ${worldInSentence(WORLDS[HOME_WORLD])}. The map leads there.`
          : undefined,
      );
      syncBlocking();
      if (!flags.page) welcome.focusStart();
      return;
    }
    start.setReady();
    // Offer the Start button to the keyboard, unless the visitor already went somewhere else.
    const active = document.activeElement;
    if (!flags.page && (!active || active === document.body)) start.focusStart();
  }

  function onStart(): void {
    if (flags.started) return;
    if (!flags.ready) onReady();
    flags.started = true;
    start.leave();
    // (Before the blocking is settled: the college welcome gives the input back as it goes.)
    welcome?.leave();
    hud.show();
    syncBlocking();
    const active = document.activeElement;
    if (active instanceof HTMLElement && (start.el.contains(active) || welcome?.el.contains(active))) active.blur();
    // A visit can start away from the home world (a link to a place on another).
    const at = ctx.state.zone ? zoneById(ctx.state.zone) : null;
    const away = at !== null && at.world !== announcedWorld;
    const here = at ? ` You are at ${placeName(at, away)}.` : '';
    if (at) announcedWorld = at.world;
    announce(
      (ctx.isTouch
        ? 'The rover is yours. The Help button has the controls, the map and fast travel.'
        : 'The rover is yours. Press Escape for the controls, the map and fast travel.') + here,
    );
    // Greet with the place name once the intro camera has had a moment.
    d.timeout(
      () => {
        const zone = ctx.state.zone;
        if (zone && !flags.dialog && !flags.page && !inCine() && !flags.transit) {
          toasts.showZone(zoneById(zone), away ? worldShortName(WORLDS[zoneById(zone).world]) : undefined);
        }
      },
      ctx.reducedMotion ? 500 : 1600,
    );
  }

  function setDevice(next: InputDevice): void {
    if (next === device) return;
    device = next;
    root.dataset.device = next;
  }

  d.add(events.on('load:progress', ({ progress, label }) => start.setProgress(progress, label)));
  d.add(events.on('ready', onReady));
  d.add(events.on('start', onStart));
  d.add(
    events.on('action:pause', () => {
      if (performance.now() - pauseHandledAt < PAUSE_ECHO_MS) return;
      // Nothing pauses, opens or closes behind a quick trip's curtain.
      if (flags.transit) return;
      if (flags.page) {
        if (pageOpenedHere) closePage();
      } else if (welcome?.open) {
        // The college welcome: a pad's Start starts. Escape and P do nothing, as on the start screen.
        if (input()?.lastDevice === 'gamepad') requestStart();
      } else if (inCine()) {
        // Nothing pauses a cinematic; a pause press (P, a gamepad's Start) skips it.
        skipCine();
      } else if (flags.dialog) closeDialog();
      // Photo mode is left as a dialog is (a pad's Start).
      else if (photo.on) photo.close();
      else openDialog('pause');
    }),
  );
  d.add(events.on('action:photo', () => photo.toggle()));
  d.add(events.on('audio:mute', ({ muted: next }) => setMuted(next)));
  d.add(
    events.on('music:change', ({ level }) => {
      musicLevel = level;
      if (flags.dialog === 'pause') refreshDialog('pause');
    }),
  );
  d.add(
    events.on('companion:change', ({ shown }) => {
      companionAlong = shown;
      if (flags.dialog === 'pause') refreshDialog('pause');
    }),
  );
  d.add(
    events.on('view:change', ({ view, seated }) => {
      const changed = roverView !== null && view !== roverView;
      roverView = view;
      seatOn = seated;
      hud.setView(view);
      if (seated) root.dataset.seat = 'on';
      else delete root.dataset.seat;
      if (flags.dialog === 'pause') refreshDialog('pause');
      if (!flags.started) return;
      if (seated && !seatMet && flags.dialog === null) {
        // Once a visit, the first time the picture is the rover's own (after V, after the opening
        // sweep of a visit that began with the choice kept): how to look and how to get back, in
        // the words of the device in hand.
        seatMet = true;
        noticeOfSeat(SEAT_WORDS[device]);
      } else if (changed && view === 'cockpit' && !seated && flags.dialog === null) {
        // Chosen while something else has the picture: say so, and keep the how-to for when it comes.
        noticeOfSeat(SEAT_WAITS);
      } else if (changed) {
        announce(view === 'cockpit' ? 'Cockpit view' : 'Chase view');
      }
    }),
  );
  d.add(
    events.on('ghost:change', ({ shown }) => {
      ghostsShown = shown;
      if (flags.dialog === 'pause') refreshDialog('pause');
    }),
  );
  d.add(events.on('quality:change', ({ settings }) => showTier(settings.tier)));
  d.add(events.on('zone:enter', ({ id }) => arrive(id)));
  d.add(events.on('interact:focus', ({ item }) => showCard(item)));
  d.add(events.on('interact:blur', ({ item }) => hideCard(item)));
  d.add(events.on('rover:signal', ({ amount }) => toasts.setSignal(amount)));
  d.add(
    events.on('rover:respawn', ({ cause }) => {
      if (!flags.started || inCine() || flags.transit) return;
      // The visitor's own reset is not a recall. The line waits a few frames: see `update`.
      respawnNote.text = cause === 'reset' ? 'Rover reset' : 'Rover recalled';
      respawnNote.wait = RESPAWN_NOTE_FRAMES;
      respawnNote.at = frame;
    }),
  );
  d.add(
    events.on('ui:notice', ({ text }) => {
      if (!flags.started || !text || inCine()) return;
      noticedAt = frame;
      toasts.showNotice(text);
    }),
  );
  d.add(
    events.on('ui:readout', (payload) => {
      // Fed every frame by whoever shows it; before the start there is no HUD to show it in.
      if (flags.started) readout.feed(payload);
    }),
  );
  d.add(
    events.on('ui:checklist', (payload) => {
      // Fed every frame while the reader is on Ceres; before the start there is no HUD to show it in.
      if (!flags.started) return;
      if (!checklistChip) {
        checklistChip = createChecklistChip({
          // The HUD's card: it carries the word and the line while one of the checklist's cards is read. Nothing is written on the root.
          card: card.el,
          announce,
          // A ring on the maps changed (a place was told, a group was finished or begun again): both are drawn again.
          onMarks: () => {
            drawMap();
            if (flags.dialog === 'map') refreshDialog('map');
          },
        });
        // Right after the place banner, whose slot it stands in and to which it gives way.
        toasts.zone.after(checklistChip.el);
      }
      checklistChip.feed(payload);
    }),
  );
  d.add(
    events.on('activity:cancel', ({ restart }) => {
      if (!restart) runEndedAt = frame;
    }),
  );
  d.add(events.on('ui:tool', (tool) => openDialog('tools', false, tool)));
  d.add(events.on('ui:page', () => openPage()));
  d.add(events.on('ui:chapter', ({ world }) => openPage('visitor', world)));
  d.add(events.on('ui:travel', ({ id }) => travel(id)));
  d.add(events.on('ui:nav', ({ dx, dy }) => navigate(dx, dy)));
  d.add(events.on('ui:accept', accept));
  d.add(
    events.on('ui:back', () => {
      if (flags.transit || inCine()) return;
      if (flags.page) {
        if (pageOpenedHere) closePage();
      } else if (flags.dialog) {
        setDevice('gamepad');
        stepBack();
      } else if (photo.on) {
        photo.close();
      }
    }),
  );

  d.add(
    events.on('flight:choose', ({ from, way }) => {
      // One question at a time: an older one that was never answered is answered no.
      answerChoice(null);
      pendingChoice = { from, way: way ?? 'ship' };
      const asking = flags.dialog === 'chooser';
      // Where the chooser cannot open (the page view is up, a curtain is down), the answer is no, at once.
      if (!openDialog('chooser')) answerChoice(null);
      // Still open from the older question: it is asked afresh, from where this one comes.
      else if (asking) {
        refreshDialog('chooser', true);
        focusDialog('chooser');
      }
    }),
  );
  d.add(events.on('world:load', ({ id, state, progress, label }) => onWorldLoad(id, state, progress, label)));
  d.add(
    events.on('site:state', () => {
      // A place woke (or began to): the map and the travel tiles that mark it follow.
      if (flags.dialog === 'map' || flags.dialog === 'pause') refreshDialog(flags.dialog);
    }),
  );

  d.add(
    events.on('world:change', ({ to }) => {
      noteSeen(to);
      drawMap();
      // A dialog that is open shows the world the rover was on; the map turns to the new one.
      if (flags.dialog) refreshDialog(flags.dialog, flags.dialog === 'map');
    }),
  );
  d.add(
    events.on('world:unlock', ({ id }) => {
      // A world that is open to all was on the map before this first landing: nothing is new.
      if (WORLDS[id].open) return;
      // A first landing comes inside a trip (the world is entered in open space, or behind a
      // quick trip's curtain): the line waits for the trip's end, or for the curtain.
      noticeWhenSeen(`${WORLDS[id].name} is now on your map`, ICONS.map);
    }),
  );
  d.add(
    events.on('prop:break', ({ total }) => {
      if (flags.dialog === 'records') refreshDialog('records');
      // A row of cones must not become a row of notices: the first, then round numbers.
      if (!flags.started || inCine() || !KNOCK_MILESTONES.has(total)) return;
      toasts.showNotice(total === 1 ? 'First prop knocked over. Records keeps count.' : `${total} props knocked over`);
    }),
  );

  d.add(events.on('cine:begin', ({ skippable }) => beginCine(skippable)));
  d.add(
    events.on('cine:caption', ({ text, kicker }) => {
      if (!flags.cine) return;
      cine.caption(text, kicker);
      const line = text.trim();
      if (line) announce(kicker ? `${kicker}. ${line}` : line);
    }),
  );
  d.add(
    events.on('cine:fade', ({ opacity, seconds, color }) => {
      cine.fade(opacity, seconds, color);
      // A world may be loading behind the director's own curtain: the words go on it, and off with it.
      if (opacity >= CURTAIN_DRAWN) showApproach();
      else hideApproach();
    }),
  );
  d.add(events.on('cine:end', endCine));
  d.add(
    events.on('cine:skip', () => {
      skipAt = performance.now();
    }),
  );
  // A dialog that shows results (the records list, the medals on the travel tiles) follows them.
  const refreshOpenDialog = (): void => {
    if (flags.dialog) refreshDialog(flags.dialog);
  };
  d.add(events.on('activity:finish', refreshOpenDialog));
  d.add(events.on('activity:records', refreshOpenDialog));
  d.add(events.on('rover:boost', ({ active }) => hud.setBoosting(active)));
  d.add(
    events.on('rover:weightless', ({ active }) => {
      // The hints say what the controls do there, and take the ordinary ones' place meanwhile.
      hud.setDrift(active);
      if (active) announce('Weightless. Thrust and turn as before; hold hop to rise, boost to sink.');
    }),
  );
  // At a ship's helm the hints say what the controls do there, leg by leg. (The readout's `say` speaks for the trip.)
  d.add(events.on('flight:helm', ({ active, leg }) => hud.setFlight(active, leg)));
  // A rover that flies itself: the bracket on where it is bound.
  d.add(events.on('ui:mark', (mark) => hud.setMark(mark)));
  // A trip is over: what waited for it (a world now on the map) is said. The place is announced by 'zone:enter', which the trip held back.
  d.add(
    events.on('flight:trip', ({ active }) => {
      if (!active) showHeldNotice();
    }),
  );
  // A stamp that lands while the passport is open (the debug API's grant) shows at once.
  d.add(
    passport.onChange(() => {
      if (flags.dialog === 'passport') refreshDialog('passport');
    }),
  );
  // The tour's phase, its stops and what is kept of it show in the passport and in the records.
  d.add(
    tour.onChange(() => {
      if (flags.dialog === 'passport' || flags.dialog === 'records') refreshDialog(flags.dialog);
    }),
  );
  d.add(events.on('resize', applyLayout));

  d.listen(window, 'keydown', onKeyDown, true);
  d.listen(window, 'popstate', onPopState);
  d.listen(root, 'pointerover', onHover, { passive: true });
  const breakpoints = [narrow, short, veryShort];
  for (const query of breakpoints) query.addEventListener('change', applyLayout);
  d.add(() => {
    for (const query of breakpoints) query.removeEventListener('change', applyLayout);
  });

  hud.setMuted(muted);
  showTier(ctx.quality.settings.tier);
  applyLayout();
  if (ctx.params.get('view') === 'page') openPage('load');

  return {
    // What a script reads of the interface: the HUD's own (`window.__zemanister.systems.ui.debug.hud`) and the seat marks' (`.seat`).
    debug: { hud: hud.debug, seat: seatMarks.debug },
    update(dt) {
      // Nothing below may run before `ready`: the systems it reads do not exist until then.
      if (!flags.started || !flags.ready) return;
      const r = rover();
      if (r) hud.tick(dt, r);
      if (seatOn) seatMarks.tick();
      // With no world on show (a trip's open space) the minimap has nothing to draw: it says so.
      hud.setSpace(ctx.worlds.shown === null);
      activity.tick();
      tourHud.tick();
      readout.tick(dt);
      checklistChip?.tick(dt);
      debug.tick(dt);

      frame++;
      if (respawnNote.wait > 0 && --respawnNote.wait === 0) {
        // One line for one event: a run that ended with the respawn has said why in its panel,
        // and a place that sent a line of its own in that frame or since has spoken for it.
        const spoken = runEndedAt >= respawnNote.at || noticedAt >= respawnNote.at;
        if (!spoken && !inCine() && !flags.transit) toasts.showNotice(respawnNote.text, ICONS.recall);
      }

      if (flags.cine) {
        // A director that fell over must not leave the HUD away for good.
        cineOrphan = ctx.state.cinematic ? 0 : cineOrphan + dt;
        if (cineOrphan > CINE_ORPHAN_SECONDS) endCine();
      } else if (cineArrival > 0 && !ctx.state.cinematic && --cineArrival === 0) {
        const zone = ctx.state.zone;
        // An arrival seen since the cinematic ended has had its banner already.
        if (zone && arrivedAt < cineEndedAt) arrive(zone);
      }

      pollClock += dt;
      if (pollClock < POLL_INTERVAL) return;
      pollClock = 0;
      const controls = input();
      if (controls) setDevice(controls.lastDevice);
      const system = audio();
      if (system && system.muted !== muted) setMuted(system.muted);
      if (ticksStale()) {
        noteTicks(ctx.interactions.all);
        hud.refreshMap(ctx.interactions.all, ctx.worlds.current);
      }
    },
    dispose() {
      disposed = true;
      d.dispose();
      ticked.length = 0;
      ctx.state.inputLocked = false;
      ctx.state.transit = false;
      ctx.canvas.style.visibility = '';
      root.classList.remove('ui', 'is-top', 'is-reduced');
      for (const key of ['device', 'view', 'q', 'card', 'run', 'cine', 'seat']) delete root.dataset[key];
      root.style.removeProperty('--map-size');
    },
  };
}

/** Shown instead of the 3D world when it cannot run (no WebGL, or the engine failed to load). */
export function showUnsupported(reason: string): void {
  applyTheme();
  const root = mountRoot();
  root.dataset.view = 'page';
  document.getElementById('boot')?.remove();
  const canvas = document.getElementById('scene');
  if (canvas) canvas.style.display = 'none';

  // Library errors arrive as "Some.Class: message"; the message is the part worth showing.
  const detail = reason
    .replace(/^(?:[\w.]+:\s*)+/, '')
    .trim()
    .replace(/[.\s]+$/, '')
    .slice(0, 160);
  const page = createPageView(visitPortfolio(new URLSearchParams(window.location.search)), {
    notice: 'The 3D world could not start in this browser, so here is everything it holds as a page.',
    noticeDetail: detail ? `Reason: ${detail}.` : undefined,
    // No game to ask here: the address itself says whether this is the college link.
    college: isCollegeLink(),
  });
  root.append(page.el);
  page.open();
}
