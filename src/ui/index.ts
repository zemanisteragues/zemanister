/**
 * The interface: every DOM element over the canvas.
 *
 * Created before the world is built so it can show loading progress, which means nothing
 * here may touch ctx.input / terrain / rover / cameraRig / audio until `ready` has fired.
 * Three things can own the screen besides the world itself: a modal dialog (pause, map, records),
 * the page view, and the start screen. While a dialog or the page view is up, the game is
 * paused and `ctx.state.inputLocked` is set. Escape always steps back one level: out of a
 * question, to the dialog this one was opened from, out of the page view, to the world.
 *
 * A cinematic (the flight between worlds) is a fourth owner, of another kind: the game keeps
 * running, the HUD makes way for letterbox bars, and none of the other three can open until
 * it is over. Its director sends 'cine:*' events; see cinematic.ts for the layer itself.
 */
import './styles/base.css';
import './styles/start.css';
import './styles/hud.css';
import './styles/activity.css';
import './styles/overlay.css';
import './styles/cinematic.css';
import './styles/page.css';

import { WORLDS, zoneById, type ZoneDef } from '../config';
import { CONTENT } from '../content';
import type {
  AudioSystem,
  GameContext,
  InputDevice,
  InputSystem,
  Interactable,
  QualityTier,
  RoverSystem,
  SfxName,
  System,
  WorldId,
  ZoneId,
} from '../types';
import { createActivityHud } from './activity';
import { createCard } from './card';
import { createCinematicLayer } from './cinematic';
import { Disposer, h, isInteractive } from './dom';
import { createHud } from './hud';
import { ICONS } from './icons';
import { createMapDialog } from './map-dialog';
import type { Modal } from './modal';
import { createPageView, type PageView } from './page';
import { createPauseMenu } from './pause';
import { createRecordsDialog } from './records';
import { createStartScreen } from './start';
import { applyTheme } from './theme';
import { createToasts } from './toasts';
import { worldInSentence } from './zone-info';

type DialogName = 'pause' | 'map' | 'records';

const NEXT_TIER: Record<QualityTier, QualityTier> = { low: 'medium', medium: 'high', high: 'low' };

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
  if (page) url.searchParams.set('view', 'page');
  else url.searchParams.delete('view');
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Put the view in the address bar; with `push` as a history entry of its own. False if the browser refused. */
function rewriteUrl(page: boolean, push = false): boolean {
  try {
    if (push) window.history.pushState(window.history.state, '', viewUrl(page));
    else window.history.replaceState(window.history.state, '', viewUrl(page));
    return true;
  } catch {
    // Sandboxed frames and file: URLs may refuse; the view still switches.
    return false;
  }
}

function urlWantsPage(): boolean {
  return new URL(window.location.href).searchParams.get('view') === 'page';
}

export function createUI(ctx: GameContext): System {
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
  };
  let muted = false;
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
  /** A notice that came in during a cinematic, kept for when the HUD is back. */
  let heldNotice = '';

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
  const unlocked = (id: WorldId): boolean => ctx.worlds.unlocked(id);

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

  const start = createStartScreen({
    content,
    isTouch: ctx.isTouch,
    reducedMotion: ctx.reducedMotion,
    pageHref: viewUrl(true),
    onStart: requestStart,
    onPage: () => openPage(),
  });

  const hud = createHud({
    content,
    onMute: toggleMute,
    onQuality: () => setTier(NEXT_TIER[ctx.quality.settings.tier]),
    onMap: () => openDialog('map'),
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
  });
  // The run panel leads the stack: what comes and goes under it never moves it.
  hud.stack.prepend(activity.el, card.el, toasts.signal, toasts.notice);
  hud.el.append(toasts.zone, activity.count);

  const cine = createCinematicLayer({ reducedMotion: ctx.reducedMotion, onSkip: skipCine, onMute: toggleMute });

  const pause = createPauseMenu({
    worldName: content.site.worldName,
    pageHref: viewUrl(true),
    activities: ctx.activities,
    onResume: closeDialog,
    onMute: toggleMute,
    onQuality: setTier,
    onTravel: travel,
    onRecall: () => {
      closeDialog();
      events.emit('action:reset');
    },
    onMap: () => openDialog('map'),
    onRecords: () => openDialog('records'),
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
    onClose: closeDialog,
    onMap: () => openDialog('map'),
    onCleared: () => announce('Records cleared'),
  });
  const modals: Record<DialogName, Modal> = { pause: pause.modal, map: mapDialog.modal, records: records.modal };

  const overlay = h('div', 'overlay', pause.modal.el, mapDialog.modal.el, records.modal.el);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeDialog();
  });

  let page: PageView | null = null;

  // The start screen goes first in the document: once it is removed, the next Tab lands on
  // the HUD toolbar instead of running off the end of the page.
  root.append(start.el, hud.el, cine.el, overlay, live);
  d.add(() => {
    hud.el.remove();
    cine.dispose();
    overlay.remove();
    live.remove();
    page?.el.remove();
    start.dispose();
    toasts.dispose();
    activity.dispose();
  });

  /* ---------------------------------------------------- who owns the screen */

  function syncBlocking(): void {
    const blocked = flags.dialog !== null || flags.page;
    ctx.state.inputLocked = blocked;
    hud.el.inert = blocked || flags.cine;
    start.el.inert = blocked || flags.started;
    ctx.canvas.style.visibility = flags.page ? 'hidden' : '';
    root.dataset.view = flags.page ? 'page' : (flags.dialog ?? 'world');
    if (ctx.state.paused !== blocked) events.emit('pause', { paused: blocked });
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
    if (name === 'pause') {
      pause.sync({
        muted,
        tier: ctx.quality.settings.tier,
        zone: ctx.state.zone,
        world,
        unlocked,
        device: opening ? device : undefined,
      });
      return;
    }
    if (name === 'records') {
      records.refresh();
      return;
    }
    const r = rover();
    mapDialog.refresh({
      zone: ctx.state.zone,
      world,
      unlocked,
      x: r ? r.position.x : 0,
      z: r ? r.position.z : 0,
      heading: r ? r.heading : 0,
      interactables: ctx.interactions.all,
      opening,
    });
  }

  /** `back`: this is a step back to a dialog under the one on show, not a new one on top. */
  function openDialog(name: DialogName, back = false): void {
    // Not during a cinematic: a dialog pauses the game, and with it the clock the flight runs on.
    if (!flags.started || flags.page || flags.dialog === name || inCine()) return;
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
    refreshDialog(name, true);
    // Stepping back lands on the control the visitor left by, when it is still there.
    if (focus && focus.isConnected && focus.getClientRects().length > 0) focus.focus({ preventScroll: true });
    else modals[name].focusInitial();
    sfx(back ? 'ui-close' : 'ui-open');
  }

  function closeDialog(): void {
    if (!flags.dialog) return;
    modals[flags.dialog].hide();
    flags.dialog = null;
    trail.length = 0;
    overlay.classList.remove('is-on');
    syncBlocking();
    restoreFocus();
    sfx('ui-close');
  }

  /** Escape in a dialog: out of the question it is asking, else to the dialog it was opened from, else to the world. */
  function stepBack(): void {
    if (flags.dialog === 'records' && records.cancelAsk()) return;
    const under = trail[trail.length - 1];
    if (under) openDialog(under.name, true);
    else closeDialog();
  }

  /**
   * @param via How it came to open: the visitor asked for it here, the browser's Back or
   *   Forward landed on its history entry, or the site was loaded by the page view's link.
   */
  function openPage(via: 'visitor' | 'history' | 'load' = 'visitor'): void {
    if (flags.page || inCine()) return;
    if (flags.dialog) {
      modals[flags.dialog].hide();
      flags.dialog = null;
      trail.length = 0;
      overlay.classList.remove('is-on');
    } else {
      returnFocus = focusToRestore();
    }
    if (!page) {
      page = createPageView(content, { onEnterWorld: () => closePage(), reducedMotion: ctx.reducedMotion });
      root.append(page.el);
    }
    flags.page = true;
    syncBlocking();
    page.open(flags.started);
    pageOpenedHere = via !== 'load';
    // An entry of its own, so that Back returns to the world instead of leaving the site.
    pageInHistory = via === 'history' || (via === 'visitor' && rewriteUrl(true, true));
    if (via === 'load') rewriteUrl(true);
  }

  /** `fromHistory`: the browser has already moved off the page view's history entry. */
  function closePage(fromHistory = false): void {
    if (!flags.page) return;
    flags.page = false;
    page?.close();
    syncBlocking();
    if (flags.started) restoreFocus();
    else if (flags.ready) start.focusStart();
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
    if (wanted) openPage('history');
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

  /** A place by name, with its world when that is news: "Touchdown Base on Mars". */
  function placeName(zone: ZoneDef, withWorld: boolean): string {
    return withWorld ? `${zone.name} on ${worldInSentence(WORLDS[zone.world])}` : zone.name;
  }

  function travel(id: ZoneId): void {
    const zone = zoneById(id);
    // No way out of a flight by the map, and no way to a world before the rocket has been there.
    if (inCine() || ctx.worlds.travelling || !unlocked(zone.world)) return;
    const crossing = zone.world !== announcedWorld;
    // A run in progress ends here. The run panel says so at the end of this turn; the
    // arrival waits its turn behind that.
    ctx.events.emit('rover:travel', { id });
    // A place on another world: the teleport changes worlds by itself.
    rover()?.teleport(zone.spawn.x, zone.spawn.z, zone.spawn.heading);
    closeDialog();
    toasts.showZone(zone);
    travelledTo = id;
    travelledAt = arrivedAt = performance.now();
    announcedWorld = zone.world;
    queueMicrotask(() => announce(`Moved to ${placeName(zone, crossing)}: ${zone.subtitle}`));
  }

  function arrive(id: ZoneId): void {
    // During a cinematic the HUD is away: where the rover came out is said when it ends.
    if (!flags.started || inCine()) return;
    const zone = zoneById(id);
    toasts.showZone(zone);
    arrivedAt = performance.now();
    const announced = id === travelledTo && arrivedAt - travelledAt < TRAVEL_ARRIVAL_MS;
    travelledTo = null;
    const crossing = zone.world !== announcedWorld;
    announcedWorld = zone.world;
    if (!announced) announce(`${placeName(zone, crossing)}: ${zone.subtitle}`);
  }

  /* ----------------------------------------------------------- cinematics */

  function beginCine(skippable: boolean): void {
    // Nothing else may hold the screen: a dialog would stop the clock the director runs on.
    closeDialog();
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
    if (heldNotice && flags.started) toasts.showNotice(heldNotice, ICONS.map, true);
    heldNotice = '';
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
    if (flags.started && !activity.active) announce(item.card ? `${item.card.title}. ${item.prompt}.` : `${item.prompt}.`);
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
      }
      return;
    }

    if (!flags.started) {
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
    hud.show();
    syncBlocking();
    const active = document.activeElement;
    if (active instanceof HTMLElement && start.el.contains(active)) active.blur();
    // A visit can start away from the moon (a link to a place on Mars).
    const at = ctx.state.zone ? zoneById(ctx.state.zone) : null;
    const here = at ? ` You are at ${placeName(at, at.world !== announcedWorld)}.` : '';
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
        if (zone && !flags.dialog && !flags.page && !inCine()) toasts.showZone(zoneById(zone));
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
      if (flags.page) {
        if (pageOpenedHere) closePage();
      } else if (inCine()) {
        // Nothing pauses a cinematic; a pause press (P, a gamepad's Start) skips it.
        skipCine();
      } else if (flags.dialog) closeDialog();
      else openDialog('pause');
    }),
  );
  d.add(events.on('audio:mute', ({ muted: next }) => setMuted(next)));
  d.add(events.on('quality:change', ({ settings }) => showTier(settings.tier)));
  d.add(events.on('zone:enter', ({ id }) => arrive(id)));
  d.add(events.on('interact:focus', ({ item }) => showCard(item)));
  d.add(events.on('interact:blur', ({ item }) => hideCard(item)));
  d.add(events.on('rover:signal', ({ amount }) => toasts.setSignal(amount)));
  d.add(
    events.on('rover:respawn', () => {
      if (flags.started && !inCine()) toasts.showNotice('Rover recalled', ICONS.recall);
    }),
  );
  d.add(
    events.on('ui:notice', ({ text }) => {
      if (flags.started && text && !inCine()) toasts.showNotice(text);
    }),
  );
  d.add(events.on('ui:page', () => openPage()));

  d.add(
    events.on('world:change', () => {
      drawMap();
      // A dialog that is open shows the world the rover was on; the map turns to the new one.
      if (flags.dialog) refreshDialog(flags.dialog, flags.dialog === 'map');
    }),
  );
  d.add(
    events.on('world:unlock', ({ id }) => {
      const text = `${WORLDS[id].name} is now on your map`;
      // A first landing ends a flight, with the HUD still away: the line waits for it.
      if (inCine()) heldNotice = text;
      else if (flags.started) toasts.showNotice(text, ICONS.map, true);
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
  d.add(events.on('cine:fade', ({ opacity, seconds, color }) => cine.fade(opacity, seconds, color)));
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
    update(dt) {
      // Nothing below may run before `ready`: the systems it reads do not exist until then.
      if (!flags.started || !flags.ready) return;
      const r = rover();
      if (r) hud.tick(dt, r);
      activity.tick();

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
      d.dispose();
      ticked.length = 0;
      ctx.state.inputLocked = false;
      ctx.canvas.style.visibility = '';
      root.classList.remove('ui', 'is-top', 'is-reduced');
      for (const key of ['device', 'view', 'q', 'card', 'run', 'cine']) delete root.dataset[key];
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
  const page = createPageView(CONTENT, {
    notice: 'The 3D world could not start in this browser, so here is everything it holds as a page.',
    noticeDetail: detail ? `Reason: ${detail}.` : undefined,
  });
  root.append(page.el);
  page.open();
}
