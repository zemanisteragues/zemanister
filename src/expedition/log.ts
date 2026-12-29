/** Field log. Only completed recoveries and construction persist. */
import type { WorldId } from '../types';

export const MISSIONS = {
  wreck: ['Broken Keel', 'Search a derelict freighter for three drive cores.'],
  cave: ['Glow cavern', 'Collect three mineral samples among the luminous roots.'],
  yard: ['Orbital yard', 'Fly to an open berth to install a station module.'],
  gallery: ['Station museum', 'Fly among the exhibits and open each project diagram.'],
  ruins: ['The observatory', 'Follow the ancient gate sequence and open a passage.'],
  fold: ['Beyond the fold', 'Slip through the moving shields before the star collapses.'],
} as const;
export type Mission = keyof typeof MISSIONS;
export const ORE: Record<WorldId, string> = {
  moon: 'Moon glass',
  mars: 'Hematite',
  earth: 'Beryl',
  wheel: 'Spinel',
  mercury: 'Iron',
  venus: 'Sulfur',
  jupiter: 'Storm opal',
  saturn: 'Ring ice',
  uranus: 'Frost jade',
  neptune: 'Cobalt',
  ceres: 'Halite',
  pluto: 'Blue ice',
  blackhole: 'Dark glass',
};
export const MODULES = ['Solar array', 'Habitat', 'Observatory'];
export const KEY = 'zemanister.expeditions.v1';
export interface Ledger {
  cores: number;
  ore: number;
  samples: WorldId[];
  modules: number;
  open: boolean;
  escapes: number;
}
function itemCount(n: unknown): number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? Math.min(n, 999) : 0;
}
export function readLedger(raw?: string | null): Ledger {
  let data: Partial<Ledger> = {};
  try {
    data = JSON.parse(raw || '{}') ?? {};
  } catch {
    /* A damaged log starts fresh. */
  }
  const samples = Array.isArray(data.samples)
    ? data.samples.filter((w) => typeof w === 'string' && Object.hasOwn(ORE, w))
    : [];
  return {
    cores: itemCount(data.cores),
    ore: itemCount(data.ore),
    samples: [...new Set(samples)],
    modules: itemCount(data.modules) & 7,
    open: data.open === true,
    escapes: itemCount(data.escapes),
  };
}
export function build(log: Ledger, slot: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= MODULES.length || log.modules & (1 << slot) || !log.cores || !log.ore)
    return false;
  log.modules |= 1 << slot;
  log.cores--;
  log.ore--;
  return true;
}
export function recover(log: Ledger, id: Mission, world: WorldId): void {
  if (id === 'wreck') log.cores = itemCount(log.cores + 1);
  if (id === 'cave') {
    log.ore = itemCount(log.ore + 1);
    if (!log.samples.includes(world)) log.samples.push(world);
  }
}
export function save(log: Ledger): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
    return true;
  } catch {
    return false;
  }
}
