/**
 * Frame timings from the animation clock and CPU phases of the main loop. The
 * rolling window uses fixed buffers. Only a reader (the optional panel, a check
 * or the console) asks for percentiles. No synchronous GPU waits or pixel reads.
 */
import { TARGET_MS } from './resolution';

const HISTORY = 300;
const GPU_PERIOD = 15;

export class FrameHistory {
  private readonly intervals = new Float32Array(HISTORY);
  private readonly cpu = new Float32Array(HISTORY);
  private cursor = 0;
  private count = 0;
  private stream = 0;
  private physics = 0;
  private update = 0;
  private submit = 0;
  private frames = 0;

  reset(): void {
    this.cursor = this.count = this.frames = 0;
    this.stream = this.physics = this.update = this.submit = 0;
  }

  add(ms: number, stream: number, physics: number, update: number, submit: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.intervals[this.cursor] = ms;
    this.cpu[this.cursor] = stream + physics + update + submit;
    this.cursor = (this.cursor + 1) % HISTORY;
    this.count = Math.min(this.count + 1, HISTORY);
    // A short moving average of the CPU breakdown follows the current scene.
    const w = 1 / Math.min(++this.frames, 60);
    this.stream += (stream - this.stream) * w;
    this.physics += (physics - this.physics) * w;
    this.update += (update - this.update) * w;
    this.submit += (submit - this.submit) * w;
  }

  read(gpuMs: number | null) {
    const n = this.count;
    const times = this.intervals.slice(0, n).sort();
    const costs = this.cpu.slice(0, n).sort();
    let total = 0;
    let cpu = 0;
    let slow = 0;
    let missed = 0;
    const tail = Math.ceil(n / 100);
    for (let i = 0; i < n; i++) {
      total += times[i];
      cpu += costs[i];
      if (i >= n - tail) slow += times[i];
      if (times[i] > TARGET_MS + 1) missed++;
    }
    const frameMs = total / Math.max(n, 1);
    const cpuMs = cpu / Math.max(n, 1);
    // CPU includes command submission, which can also wait on a busy driver.
    // Without a GPU timer we leave unexplained frame time unattributed.
    const limiter = n < 30 ? 'warming up'
      : gpuMs !== null && gpuMs > 0.9 * TARGET_MS && gpuMs >= cpuMs ? 'GPU'
      : this.stream + this.physics + this.update > 0.8 * TARGET_MS ? 'CPU'
      : frameMs <= TARGET_MS + 1 ? 'on target'
      : cpuMs > 0.8 * TARGET_MS ? 'CPU or driver' : 'undetermined';
    return {
      samples: n, fps: total ? 1000 * n / total : 0, frameMs, low1: slow ? 1000 * tail / slow : 0,
      p95Ms: times[Math.ceil(n * 0.95) - 1] ?? 0, p99Ms: times[Math.ceil(n * 0.99) - 1] ?? 0,
      worstMs: times[n - 1] ?? 0, missed, targetMs: TARGET_MS,
      cpuMs, cpuP95Ms: costs[Math.ceil(n * 0.95) - 1] ?? 0, gpuMs, limiter,
      phases: { stream: this.stream, physics: this.physics, update: this.update, submit: this.submit },
    };
  }
}

interface TimerExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/** At most one outstanding query. A lost context or disjoint interval invalidates its time. */
export class GpuTimer {
  private ext: TimerExtension | null = null;
  private query: WebGLQuery | null = null;
  private active = false;
  private pending = false;
  private next = 0;
  private stale = false;
  ms: number | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.restore();
  }

  restore(): void {
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.query = this.ext ? this.gl.createQuery() : null;
    this.pending = this.active = this.stale = false;
    this.ms = null;
    this.next = 0;
  }

  reset(): void {
    this.ms = null;
    this.stale = this.pending;
  }

  begin(): void {
    const { gl, ext, query } = this;
    if (!query || !ext || --this.next > 0 || gl.isContextLost()) return;
    if (this.pending) {
      this.next = 4;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (disjoint || this.stale) this.ms = null;
      else {
        const elapsed = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        if (elapsed > 0 && Number.isFinite(elapsed)) {
          this.ms = this.ms === null ? elapsed : this.ms + 0.3 * (elapsed - this.ms);
        }
      }
      this.pending = this.stale = false;
    }
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    this.active = true;
  }

  end(): void {
    if (!this.active) return;
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.active = false;
    this.pending = true;
    this.next = GPU_PERIOD;
  }
}
