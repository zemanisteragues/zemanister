/**
 * Four fictional homes, priced in credits. The city filters by hard limits, then picks
 * a winner. The second bay opens up a different, deliberately transparent ranking model.
 * All scores and building highlights are derived from the same sample data.
 */
import { h } from '../dom';
import { art, choice, readout } from './controls';

const HOMES = [
  { name: 'Aster', rent: 480, rooms: 1, walk: 17 },
  { name: 'Birch', rent: 620, rooms: 2, walk: 11 },
  { name: 'Cove', rent: 790, rooms: 3, walk: 14 },
  { name: 'Dune', rent: 940, rooms: 2, walk: 4 },
];
type Home = typeof HOMES[number];
const facts = (home: Home) => home.rent + ' credits · ' + home.rooms + (home.rooms === 1 ? ' room' : ' rooms') + ' · ' + home.walk + ' min walk';

/** Isometric street intersection. Each block has a home, a roof garden and two trees. */
function district() {
  const map = art('svg', { viewBox: '0 0 400 251', 'aria-hidden': 'true' });
  const point = (x: number, z: number, y: number) => [200 + (x - z) * 1.8, 60 + (x + z) * 0.9 - y];
  function path(points: number[][], fill: string, stroke = 'none') {
    map.append(art('polygon', { points: points.map((p) => p.join(',')).join(' '), fill, stroke }));
  }
  function block(x: number, z: number, y: number, w: number, d: number, height: number, top: string, left: string, right: string) {
    const a = point(x, z, y + height);
    const b = point(x + w, z, y + height);
    const c = point(x + w, z + d, y + height);
    const e = point(x, z + d, y + height);
    const foot = point(x + w, z + d, y);
    path([e, c, foot, point(x, z + d, y)], left);
    path([b, c, foot, point(x + w, z, y)], right);
    path([a, b, c, e], top);
  }
  block(0, 0, -6, 100, 100, 6, '#242f43', '#33435a', '#182235');
  for (let t = 2; t < 99; t += 8) {
    block(t, 50, 0, 4, 0.5, 0, '#a9b8cb', 'none', 'none');
    block(50, t, 0, 0.5, 4, 0, '#a9b8cb', 'none', 'none');
  }
  const lots = HOMES.map((home, i) => {
    const x = 2 + (i % 2) * 54;
    const z = 2 + Math.floor(i / 2) * 54;
    const lot = art('g', {});
    const draw = (node: SVGElement) => lot.append(node);
    const height = [31, 48, 58, 44][i];
    block(x, z, 0, 42, 42, 2, '#455a71', '#354159', '#2d3a52');
    block(x + 6, z + 5, 2, 24, 22, height, '#a8c1cd', '#647490', '#41516c');
    block(x + 7, z + 6, height + 2, 22, 20, 1, '#426468', '#456079', '#486885');
    block(x + 9, z + 11, height + 3, 9, 9, 5, '#ccdcea', '#7792b4', '#53688a');
    for (let dx = 11; dx <= 26; dx += 5) {
      for (let t = 9; t < height; t += 8) {
        const [u,v] = point(x + dx, z + 27, t);
        const [u2,v2] = point(x + 30, z + dx, t);
        draw(art('path', { d: 'M'+u+' '+v+'l4 2v-4l-4 -2z M'+u2+' '+v2+'l4 -2v-4l-4 2z', fill: 'currentColor' }));
      }
    }
    for (const dx of [13, 29]) {
      const [u,v] = point(x + dx, z + 36, 3);
      draw(art('path', {d:'M'+u+' '+v+'v-10', stroke:'#c49679', 'stroke-width':2}));
      draw(art('ellipse', {cx:u,cy:v-11,rx:5,ry:8,fill:'#55ae9f'}));
    }
    const [u,v] = point(x + 20, z + 15, height + 21);
    draw(art('circle', {cx:u,cy:v,r:14,fill:'currentColor',stroke:'#111931','stroke-width':2}));
    const text = art('text', {x:u,y:v+5,'text-anchor':'middle',fill:'#142035','font-size':15,'font-weight':'bold'});
    text.textContent = home.name[0];
    draw(text);
    map.append(lot);
    return lot;
  });
  return { map, lots };
}

export function city(el: HTMLElement) {
  let cap = 800, rooms = 2, priority = 'Short walk';
  const { map, lots } = district();
  const answer = readout();
  const results = h('div', 'pd-lots');
  const update = () => {
    const matches = HOMES.filter((home) => home.rent <= cap && home.rooms >= rooms);
    matches.sort((a,b) => priority === 'Short walk' ? a.walk - b.walk : a.rent - b.rent);
    const first = matches[0];
    answer.textContent = first ? 'Best fit · ' + first.name + ' — ' + facts(first) : 'No homes fit. Raise the budget or try fewer rooms.';
    results.replaceChildren();
    HOMES.forEach((home, i) => {
      const fit = matches.includes(home);
      lots[i].style.color = home === first ? 'var(--bay)' : fit ? '#ffd166' : '#97a6ba';
      const line = h('div', { class: 'pd-lot', attrs: { 'data-fit': home === first ? 'best' : fit ? 'yes' : 'no' } },
        h('b', { text: home.name }), h('small', { text: facts(home) }));
      results.append(line);
    });
  };
  el.append(h('h3', { text:'Find a home near the station' }),
    h('p', 'pd-note', 'Fictional city · Pick a rent limit and room count, then choose how to break a tie.'),
    h('div', 'pd-split', h('div', 'pd-plot', map), h('div', 'pd-stack',
      choice('Rent limit · credits', [500, 800, 1000], cap, (v) => { cap = v; update(); }),
      choice('Minimum rooms', [1, 2, 3], rooms, (v) => { rooms = v; update(); }),
      choice('First priority', ['Short walk', 'Low rent'], priority, (v) => { priority = v; update(); }))),
    answer, results);
  update();
}

export function ranking(el: HTMLElement) {
  const metrics = [
    { title: 'Low rent', value: (p: Home) => -p.rent },
    { title: 'More rooms', value: (p: Home) => p.rooms },
    { title: 'Short walk', value: (p: Home) => -p.walk },
  ];
  const weights = [2, 1, 1];
  const scores = metrics.map(({ value }) => {
    const input = HOMES.map(value);
    const lo = Math.min(...input), hi = Math.max(...input);
    return input.map((v) => hi === lo ? 1 : (v - lo) / (hi - lo));
  });
  const list = h('ol', 'pd-ranks');
  const status = readout();
  function update() {
    const total = weights.reduce((a,b) => a + b, 0);
    const rows = HOMES.map((home, i) => {
      const terms = scores.map((values, j) => 100 * values[i] * weights[j] / total);
      return { home, terms, score: terms.reduce((a,b) => a + b, 0) };
    }).sort((a,b) => b.score - a.score);
    list.replaceChildren();
    for (const { home, terms, score } of rows) {
      const bar = h('div', 'pd-bar');
      terms.forEach((v, j) => {
        const part = h('span', null, h('span', {class: 'sr-only', text: metrics[j].title + ' adds ' + v.toFixed(1) + ' points. '}));
        part.style.width = v + '%';
        bar.append(part);
      });
      list.append(h('li', null, h('b', {text:home.name}), bar, h('strong', {text:score.toFixed(1)}), h('small',{text:facts(home)})));
    }
    status.textContent = rows[0].home.name + ' ranks first with ' + rows[0].score.toFixed(1) + ' out of 100.';
  }
  el.append(h('h3', {text:'What changes the ranking?'}),
    h('p', 'pd-note', 'Sample model · Each factor runs from 0 for the worst value to 100 for the best. The score is their weighted average.'),
    h('div', 'pd-weights', ...metrics.map(({ title }, i) =>
      choice(title, [1, 2, 4], weights[i], (value) => { weights[i] = value; update(); }, (n) => n + '×'))),
    list, status);
  update();
}
