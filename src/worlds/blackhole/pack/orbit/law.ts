/**
 * THE HOLD LAW of the black hole's orbit run (pack/orbit.ts), pure: what speed round the hole
 * holds a rover on a circle when its tyres carry only `hold` m/s² sideways, and the status
 * lines that say so.
 *
 * WHAT. On a circle of radius r at speed v round the hole a rover needs v² / r towards the
 * centre. The pull gives pull(r); the tyres must carry the rest, pull(r) - v² / r, outward,
 * and can while that is at most `hold`. So:
 *   need(r)   = sqrt(r x max(0, pull(r) - hold))   the least speed that holds at r
 *   limit(v)  = the least r with need(r) <= v      the nearest circle that speed holds
 * It is the law of a rover GOING ROUND with its engine idling (flat out at its top speed, or
 * on boost at the boost's): a tyre has one budget for driving and for holding sideways, so
 * while the engine pulls hard the hold is less than this says, for a moment.
 *
 * WHY HERE. The lit ring on the disc, the line on the run panel and the slip that is felt are
 * to be one law: the ring and the line are made from these two functions, and `pull` and
 * `hold` are handed in from the very numbers the physics obeys (orbit.ts). Nothing of theirs
 * is copied here, so a retune of the pull flows through.
 *
 * HOW `limit` IS FOUND. A table of `need` every half metre from the disc's inner edge to the
 * Safe Line (`ORBIT.table`: 133 entries), made once and searched by halves. The search runs on
 * the least need met from the inside out to each entry, which never rises with the radius
 * whatever the pull does, so "the least r" is right by construction. Between the two entries
 * it lands on, the answer is read along need², which is r x (pull(r) - hold): all but a
 * straight line in r, and kept with its sign, so that the radius where the tyres begin to hold
 * at any speed (need 0) is found where that line crosses nothing, not at the entry after it.
 * Inside the table's first entry the answer is that entry (the lip); where no entry holds, the
 * last (the line).
 *
 * RULES KEPT. No three, no systems, no state but the table: `need` and `limit` allocate
 * nothing and take any number (one that is none counts as nothing). The status lines are made
 * once, by `statusOf`: a run makes no string.
 *
 * No DEBUG of its own: orbit.ts shows it (`debug.need`, `debug.limit`, `debug.words`).
 */
import { ORBIT, STATUS } from './plan';

export interface Law {
  /** What the tyres hold sideways under it, m/s². */
  readonly hold: number;
  /** The least speed round the hole that holds a circle of `radius` metres, m/s: 0 where the tyres hold a rover at any speed. */
  need(radius: number): number;
  /** The nearest circle that `speed` (m/s round the hole) holds, metres from the axis: within the table's span. */
  limit(speed: number): number;
  /** `need` every `ORBIT.table.step` metres from `ORBIT.table.from` to `ORBIT.table.to`. */
  readonly table: Float32Array;
}

/** The law for a pull (m/s² towards the centre at a radius) and a hold (m/s²). */
export function makeLaw(pull: (radius: number) => number, hold: number): Law {
  const { from, to, step } = ORBIT.table;
  const count = Math.round((to - from) / step) + 1;
  const need = (radius: number): number => {
    const r = Number.isFinite(radius) ? Math.max(1, radius) : 1;
    const spare = pull(r) - hold;
    return spare > 0 ? Math.sqrt(r * spare) : 0;
  };
  const table = new Float32Array(count);
  /** The least need met from the first entry out to each: what `limit` searches. */
  const least = new Float32Array(count);
  /** need² at each entry with its sign, r x (pull(r) - hold): what `limit` reads between two entries. */
  const square = new Float32Array(count);
  let low = Infinity;
  for (let i = 0; i < count; i++) {
    const r = from + i * step;
    table[i] = need(r);
    square[i] = r * (pull(r) - hold);
    low = Math.min(low, table[i]);
    least[i] = low;
  }
  return {
    hold,
    need,
    limit(speed) {
      const v = Number.isFinite(speed) ? Math.max(0, speed) : 0;
      if (least[0] <= v) return from;
      if (least[count - 1] > v) return to;
      // least[lo] > v >= least[hi], and the two close in on the first entry that holds.
      let lo = 0;
      let hi = count - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (least[mid] > v) lo = mid;
        else hi = mid;
      }
      // (The entry before the first that holds needs more than v, and that one no more: need² falls across v² between the two.)
      const inner = square[lo];
      const outer = square[hi];
      const span = inner - outer;
      return from + step * (lo + (span > 0 ? Math.min(1, Math.max(0, (inner - v * v) / span)) : 1));
    },
    table,
  };
}

export interface StatusLines {
  /** The radius of the first line, whole metres: line `i` is for `from + i` metres. */
  readonly from: number;
  /** One line a metre while the rover holds, and while it slips in. */
  readonly steady: readonly string[];
  readonly slipping: readonly string[];
  /** Characters of the longest of them (the run panel shows about 60 in two rows). */
  readonly longest: number;
}

/**
 * The speed a line names, km/h as the HUD's speedometer counts it: rounded UP (the speed
 * named is one that holds), and never over what the speedometer itself shows at `most` m/s.
 */
function shown(need: number, most: number): number {
  return Math.min(Math.ceil(need * 3.6 - 1e-9), Math.round(most * 3.6));
}

/**
 * The status lines of a law, one per whole metre of its table: the radius, and the speed to
 * go round at there. `top` and `boost`: the rover's top speed and its top speed on boost, m/s
 * (where `need` is over the first only the boost reaches it, and the line says BOOST; over the
 * second nothing holds).
 */
export function statusOf(law: Law, top: number, boost: number): StatusLines {
  const from = Math.ceil(ORBIT.table.from);
  const to = Math.floor(ORBIT.table.to);
  const steady: string[] = [];
  const slipping: string[] = [];
  let longest = 0;
  for (let metres = from; metres <= to; metres++) {
    const need = law.need(metres);
    const head = `Radius ${metres} m · `;
    let plain: string;
    let slid: string;
    if (need <= 0) {
      // The tyres hold a rover at any speed here: nothing slips.
      plain = slid = head + STATUS.holds;
    } else if (need > boost) {
      plain = slid = head + STATUS.nothing;
    } else {
      const speed = need > top ? `${STATUS.boost} ${shown(need, boost)} km/h` : `${STATUS.go} ${shown(need, top)} km/h`;
      plain = head + speed;
      slid = `${head}${STATUS.slipping} · ${speed}`;
    }
    steady.push(plain);
    slipping.push(slid);
    longest = Math.max(longest, plain.length, slid.length);
  }
  return { from, steady, slipping, longest };
}
