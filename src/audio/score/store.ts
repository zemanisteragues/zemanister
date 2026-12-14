/**
 * The visitor's level of the SCORE (the generated music under the bed, audio/score.ts), kept
 * between visits. The visitor's word for it is Music: the pause menu's control sends
 * 'music:set', the audio keeps the choice here and answers with 'music:change'.
 *
 * WHY its own level: the Sound switch mutes everything. A visitor who wants the world and not
 * the music, or the music quieter under the motor, had no way to say so.
 *
 * RULES IT KEEPS. The key begins with zemanister. and holds `{ "level": 0 … 3 }` and nothing
 * else. Storage is wrapped: where it is unavailable the choice lasts for this visit only.
 * `?music=0..3` sets the level for ONE visit and is never written (as `?mute=1` is not); a
 * choice the visitor then makes by hand is kept as any other. A first visit starts at Mid (2).
 * Kept when the records are cleared: it is a setting, not a result.
 *
 * DEBUG: none of its own. `window.__zemanister.systems.audio.debug.score.level` is the level
 * in force and `.set(level)` does what 'music:set' does.
 */
import type { MusicLevel } from '../../types';

export const MUSIC_KEY = 'zemanister.music.v1';
/** The level of a first visit: as the score was mixed. */
export const MUSIC_DEFAULT: MusicLevel = 2;
/**
 * What each level multiplies the score by: off, -8 dB, as mixed, +4 dB. High is not twice:
 * a full-tilt downbeat at twice would sit on top of the limiter's knee (audio/graph.ts), and
 * the room the pad and the motor make for the score grows with the level instead.
 */
export const MUSIC_GAIN: readonly [number, number, number, number] = [0, 0.4, 1, 1.6];

function levelOf(value: unknown): MusicLevel | null {
  return value === 0 || value === 1 || value === 2 || value === 3 ? value : null;
}

/** The level this visit begins with: `?music=`, else what was kept, else Mid. */
export function readMusic(params: URLSearchParams): MusicLevel {
  const asked = params.get('music');
  // (An empty `?music=` is no number: `Number('')` is 0, which would switch the music off.)
  const forced = asked === null || asked.trim() === '' ? null : levelOf(Number(asked));
  if (forced !== null) return forced;
  try {
    const kept = localStorage.getItem(MUSIC_KEY);
    if (kept !== null) {
      const level = levelOf((JSON.parse(kept) as { level?: unknown } | null)?.level);
      if (level !== null) return level;
    }
  } catch {
    /* storage unavailable, or not what was written: the default */
  }
  return MUSIC_DEFAULT;
}

/** Keep the visitor's choice for the next visit. */
export function storeMusic(level: MusicLevel): void {
  try {
    localStorage.setItem(MUSIC_KEY, JSON.stringify({ level }));
  } catch {
    /* storage unavailable: the choice lasts for this visit only */
  }
}
