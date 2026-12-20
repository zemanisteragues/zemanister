/**
 * A short, opt-in portfolio visit. Only the ordinary quick-trip service moves the rover.
 * The visitor can drive, pause to try a demo, advance or leave at any time. The five stops
 * get 18 seconds of driving time each. Time behind a curtain or menu is never charged.
 */
import { zoneById } from '../config';
import { tour } from '../core/tour';
import type { GameContext, ZoneId } from '../types';
import { h } from './dom';
import { hasProjectDemo } from './projectDemos';
import { openTool, registerTool } from './tools';

const STOPS = ['projects', 'projects', 'skills', 'about', 'contact'] as const;
const SECONDS = 18;

export function createRoute(ctx: GameContext) {
  const { content, events } = ctx;
  const debug = { active: false, index: -1, seconds: 0, finished: 0 };
  const label = h('span', 'route-label');
  const clock = h('span', { attrs: { 'aria-hidden': true } });
  const title = h('strong');
  const summary = h('p');
  const actions = h('div', 'route-actions');
  const strip = h(
    'section',
    { class: 'route-strip glass', attrs: { hidden: true, 'aria-label': 'Portfolio tour' } },
    h('div', 'route-head', label, clock),
    h('div', { attrs: { 'aria-live': 'polite' } }, title, summary),
    actions,
  );
  document.querySelector('.hud-stack')!.prepend(strip);
  const button = (text: string, click: () => void) => {
    const el = h('button', { class: 'btn btn-ghost', text, attrs: { type: 'button' } });
    el.onclick = click;
    return el;
  };
  const next = button('Next', () => visit(debug.index + 1));
  const end = button('End tour', finish);
  let restoreAction: HTMLButtonElement | null = null;
  let pending = ctx.params.get('for') === 'recruiter';
  let target: ZoneId | null = null;
  let previousSecond = -1;
  let travelling = false;
  function finish() {
    pending = false;
    restoreAction = null;
    debug.active = false;
    target = null;
    strip.hidden = true;
  }
  function allowed() {
    return !tour.on && !ctx.flight?.busy && !ctx.activities.current && !ctx.state.cinematic;
  }
  function visit(i: number) {
    if (!allowed() || i < 0 || i >= STOPS.length) return;
    const active = document.activeElement;
    const keepFocus = active && actions.contains(active) && active.matches(':focus-visible');
    const zone = STOPS[i];
    const previous = debug.index;
    debug.index = i;
    debug.active = true;
    debug.seconds = 0;
    previousSecond = -1;
    target = zone;
    travelling = true;
    if (previous < 0 || ctx.state.zone !== zone) events.emit('ui:travel', { id: zone });
    travelling = false;
    strip.hidden = ctx.state.transit;
    label.textContent = i + 1 + ' / ' + STOPS.length + ' · ' + zoneById(zone).name;
    actions.replaceChildren();
    if (i < 2) {
      const project = content.projects[i];
      title.textContent = project?.title ?? content.owner.name;
      summary.textContent = project?.summary ?? content.owner.tagline;
      if (project && hasProjectDemo(project.id)) {
        actions.append(button('Try demo', () => openTool(ctx, 'demos', project.id)));
      } else if (project?.links[0]) {
        const { label, href } = project.links[0];
        actions.append(h('a', { class: 'btn btn-ghost', text: label, attrs: { href, target: '_blank', rel: 'noopener' } }));
      }
    } else if (zone === 'skills') {
      title.textContent = 'Skills';
      summary.textContent = content.skills
        .map((g) => g.items.slice(0, 2).join(', '))
        .filter(Boolean)
        .join(' · ');
    } else if (zone === 'about') {
      title.textContent = 'Experience';
      summary.textContent = content.experience
        .slice(0, 2)
        .map((e) => e.title + ' · ' + e.org)
        .join(' / ');
    } else {
      title.textContent = content.owner.name;
      summary.textContent = content.owner.role;
      for (const c of content.contact.slice(0, 2))
        actions.append(h('a', { class: 'btn btn-ghost', text: c.label, attrs: { href: c.href, target: '_blank', rel: 'noopener' } }));
    }
    const last = i === STOPS.length - 1;
    if (!last) actions.append(next);
    end.textContent = last ? 'Finish' : 'End tour';
    actions.append(end);
    if (keepFocus) {
      restoreAction = last || active === end ? end : active === next ? next : actions.querySelector('button');
    }
    displayClock();
  }
  function displayClock() {
    const second = Math.ceil((STOPS.length - debug.index) * SECONDS - debug.seconds);
    if (previousSecond === second) return;
    previousSecond = second;
    clock.textContent = second + 's left';
  }
  const remove = registerTool(ctx, {
    id: 'route',
    title: '90-second portfolio tour',
    kicker: 'Moon · Five stops',
    description: 'Visit two projects, skills, experience and contact details. Drive freely between stops.',
    mount(body, options) {
      body.append(
        h('p', { text: 'The rover travels to the next stop every 18 seconds. Open a demo or pause the game to hold the clock.' }),
      );
      const row = h('div', 'route-actions');
      if (!allowed()) body.append(h('p', { text: 'Finish the active flight, activity or Grand Tour to start.' }));
      else if (debug.active) {
        row.append(button('Resume', options.close));
        if (debug.index < 4)
          row.append(
            button('Next stop', () => {
              options.close();
              visit(debug.index + 1);
            }),
          );
        row.append(
          button('End tour', () => {
            finish();
            options.close();
          }),
        );
      } else {
        row.append(
          button('Start tour', () => {
            options.close();
            pending = true;
          }),
        );
      }
      row.append(button('Written portfolio', () => events.emit('ui:page')));
      body.append(row);
    },
  });
  const off = [
    events.on('lab:enter', finish),
    events.on('rover:travel', ({ id }) => {
      if (!travelling && id !== target) finish();
    }),
    events.on('ui:transit', ({ active, arrived }) => {
      if (!active && !arrived && debug.active) finish();
    }),
  ];
  return {
    debug,
    update(dt: number) {
      if (!ctx.state.started || ctx.state.transit || ctx.state.inputLocked || ctx.state.paused) return;
      if (pending) {
        pending = false;
        debug.index = -1;
        visit(0);
        return;
      }
      if (!debug.active) return;
      if (!allowed() || ctx.worlds.current.id !== 'moon') {
        finish();
        return;
      }
      if (strip.hidden) strip.hidden = false;
      // The HUD is inert under a travel curtain. Restore keyboard focus once it lifts.
      if (restoreAction) {
        if (document.activeElement === document.body) restoreAction.focus();
        restoreAction = null;
      }
      debug.seconds += dt;
      if (debug.seconds < SECONDS) {
        displayClock();
        return;
      }
      if (debug.index < STOPS.length - 1) visit(debug.index + 1);
      else {
        finish();
        debug.finished++;
        events.emit('ui:notice', { text: 'Portfolio tour complete. Drive up to a transmitter to get in touch.' });
      }
    },
    dispose() {
      remove();
      off.forEach((fn) => fn());
      strip.remove();
    },
  };
}
