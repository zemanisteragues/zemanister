/**
 * A side view of a hop from level ground. Use the world's actual gravity and hopApex,
 * the same launch as hop() in vehicle/rover.ts, then ignore drag, wind and suspension.
 * Draw every world on fixed axes. The marker follows equal time intervals, not equal
 * lengths along the path. All five checkpoints are available without any animation.
 */
import { WORLDS } from '../../worlds';
import { h } from '../dom';
import { art, button, choice, readout } from './controls';

const WORLDS_TO_PLOT = [WORLDS.earth, WORLDS.moon, WORLDS.mars, WORLDS.pluto];
const X = 25, Y = 182, HORIZONTAL = 9, VERTICAL = 29;
const CHECKPOINTS = [0, 25, 50, 75, 100];

export function hop(el: HTMLElement, still: boolean) {
  let world = WORLDS.moon;
  let speed = 8;
  const plot = art('svg', {viewBox:'0 0 482 218','aria-hidden':'true'});
  const stats = h('div', 'pd-stats');
  const status = readout();
  const controls = h('div','pd-choice');
  const marker = art('g', {});
  marker.append(
    art('path', {d:'M-14 -6v-8h7v-5H6l4 6 5 2v5z', fill:'var(--bay)', stroke:'#111931', 'stroke-width':1}),
    art('path', {d:'M-4 -17h9l3 5H-4z',fill:'#394669'}),
    art('path', {d:'M-11 -12v-11', stroke:'var(--bay)', 'stroke-width':1.6}),
    art('circle',{cx:-11,cy:-23,r:2.5,fill:'#ffd166'}));
  for (const x of [-10, 0, 10]) marker.append(art('circle', {cx:x,cy:-5,r:4.4,stroke:'#edf4ff','stroke-width':1.2,fill:'#121625'}));
  function xy(f: number) {
    const g = Math.abs(world.gravity);
    const launch = Math.sqrt(2 * g * world.feel.hopApex);
    const t = f * 2 * launch / g;
    const x = t * speed;
    const y = t * (launch - 0.5 * g * t);
    return {t, x, y, position:'translate(' + (X + x * HORIZONTAL) + 'px,' + (Y - y * VERTICAL) + 'px)'};
  }
  let playing: Animation | undefined;
  function inspect(percent: number, launch = false) {
    playing?.cancel();
    for (const el of controls.children) el.setAttribute('aria-pressed', String(el.textContent === percent + '%'));
    const { t, x, y, position } = xy(percent / 100);
    marker.style.transform = position;
    status.textContent = world.name + ' · ' + (launch ? 'Landing at ' : 'At ') + t.toFixed(2) + ' s · ' + x.toFixed(2) + ' m across · ' + y.toFixed(2) + ' m up';
    if (launch && !still) {
      const points = Array.from({ length: 61 }, (_, i) => ({ transform: xy(i/60).position }));
      playing = marker.animate(points, {duration: t * 1000, easing: 'linear'});
    }
  }
  function update() {
    const { t, x } = xy(1);
    const apex = world.feel.hopApex;
    const end = X + x * HORIZONTAL;
    plot.replaceChildren();
    for (let m = 0; m <= 48; m += 8) {
      const col = X + HORIZONTAL * m;
      const text = art('text', {x:col, y:204,'text-anchor':'middle'});
      text.textContent = m + 'm';
      plot.append(art('line', {x1:col,y1:18,x2:col,y2:Y,stroke:'#394562'}),text);
    }
    for (const y of [Y, Y - VERTICAL * 2.5, Y - VERTICAL * 5]) {
      plot.append(art('line',{x1:X, y1:y,x2:457,y2:y,stroke:y === Y ? '#aab6d2' : '#394562'}));
    }
    plot.append(art('path', { d:'M'+X+' '+Y+'Q'+((X+end)/2)+' '+(Y-2*apex*VERTICAL)+' '+end+' '+Y,
      fill:'none',stroke:'var(--bay)','stroke-width':2.5 }));
    for (const p of CHECKPOINTS) {
      const at = xy(p / 100);
      plot.append(art('circle', {cx:X+at.x*HORIZONTAL, cy:Y-at.y*VERTICAL, r:4, fill:'var(--bay)'}));
    }
    plot.append(marker);
    stats.replaceChildren(h('div', null, 'Gravity', h('b',null, Math.abs(world.gravity) + ' m/s²')),
      h('div', null,'Apex',h('b', null,apex + ' m')),
      h('div', null,'Airtime',h('b',null,t.toFixed(2)+' s')));
    inspect(50);
  }
  for (const n of CHECKPOINTS) controls.append(button(n + '%', () => inspect(n)));
  el.append(h('h3',{text:'Rover hop simulator'}),
    h('p','pd-note','Game gravity and launch settings · Compare ideal hops on level ground, ignoring wind and drag.'),
    h('div','pd-split pd-physics',
      h('div','pd-plot', plot, stats),
      h('div','pd-stack',
        choice('World', WORLDS_TO_PLOT.map((w) => w.name), world.name, (name) => { world = WORLDS_TO_PLOT.find((w) => w.name === name)!; update(); }),
        choice('Speed · m/s', [4, 8, 12], speed, (n) => { speed = n; update(); }),
        button(still ? 'Show landing' : 'Launch rover', () => inspect(100, true), 'pd-primary'))),
    h('div','pd-setting',h('p', 'pd-label','Inspect a moment in flight'), controls), status);
  update();
  return () => playing?.cancel();
}
