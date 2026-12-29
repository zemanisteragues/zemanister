/** Controls run on the dialog clock while the main game is paused. */
import type { GameContext } from '../../types';
import { h } from '../../ui/dom';
import { button } from './controls';
import { type Capture, download } from './capture';
import { createScene } from './scene';
import { type createTakes, STRIDE, Take } from './takes';

export function replayPanel(
  ctx: GameContext,
  panel: HTMLElement,
  close: () => void,
  takes: ReturnType<typeof createTakes>,
  capture: Capture,
) {
  takes.snapshot();
  const canvas = h('canvas', { class: 'arc-view', attrs: { width: 960, height: 500, role: 'img' } });
  const draw = createScene(canvas, ctx.content.site.worldName);
  const preview = new Take();
  preview.world = ctx.worlds.current.name;
  preview.count = 1;
  ctx.rover.position.toArray(preview.poses, 0);
  ctx.rover.quaternion.toArray(preview.poses, 3);
  const ready = takes.best.count > 0;
  let take = ready ? takes.best : preview;
  let seconds = 0;
  let playing = false;
  let wide = ctx.reducedMotion;
  let frame = 0;
  let previous = 0;
  let azimuth = 1.03;
  let disposed = false;
  let compact = false;
  let resizePending = false;
  const info = h('p', 'arc-fine');
  const status = h('p', { class: 'arc-fine', attrs: { role: 'status' } });
  const scrub = h('input', {
    attrs: { type: 'range', min: 0, step: 'any', value: 0, 'aria-label': 'Replay position in seconds' },
  });
  const play = button('Play', () => (playing ? stop() : start()), 'play');
  play.className = 'btn btn-primary';
  const angle = button(
    'Rotate',
    () => {
      azimuth += Math.PI / 3;
      paint();
    },
    'rotate',
  );
  const lens = button(
    'Full route',
    () => {
      wide = !wide;
      paint();
    },
    'lens',
  );
  const best = button('Highlight', () => select(takes.best), 'best');
  const latest = button('Latest', () => select(takes.latest), 'latest');
  const poster = button(
    'Save frame',
    () => {
      canvas.toBlob((blob) => {
        if (!disposed && blob) download(blob, 'zemanister-frame.png');
      });
    },
    'frame',
  );
  const trailer = button(
    'Make trailer',
    () => {
      if (capture.trailer) {
        stop();
        return;
      }
      stop();
      seconds = 0;
      if (capture.start(canvas, false)) start();
    },
    'trailer',
  );
  const record = button(
    'Record 12 s of gameplay',
    () => {
      if (!capture.start(ctx.expedition?.canvas ?? ctx.canvas, true)) return;
      close();
      ctx.events.emit('ui:notice', { text: 'Recording a silent clip for 12 seconds. Pause to stop.' });
    },
    'record',
  );
  const save = button(
    'Download video',
    () => {
      if (capture.file) download(capture.file, capture.file.name);
    },
    'save',
  );
  const share = button(
    'Share video',
    async () => {
      if (!capture.file) return;
      try {
        await navigator.share({ files: [capture.file] });
      } catch (error) {
        if ((error as Error).name !== 'AbortError')
          status.textContent = 'Sharing is unavailable here. Download the video instead.';
      }
    },
    'share',
  );
  const clear = button('Delete video', () => capture.clear(), 'clear');
  function refresh() {
    if (resizePending && !capture.trailer) resize();
    const busy = capture.recording;
    record.disabled = busy;
    save.hidden = share.hidden = clear.hidden = !capture.file || busy;
    if (capture.file && !busy) share.hidden = !navigator.share || !navigator.canShare?.({ files: [capture.file] });
    trailer.textContent = capture.trailer ? 'Finish trailer' : 'Make trailer';
    trailer.disabled = busy && !capture.trailer;
    best.disabled = latest.disabled = scrub.disabled = capture.trailer;
    status.textContent =
      capture.error ||
      (busy
        ? 'Recording locally…'
        : capture.file
          ? 'Video ready · ' + (capture.file.size / 1048576).toFixed(1) + ' MB. A new clip replaces it.'
          : capture.supported
            ? 'Silent video stays in this tab until you save or share it.'
            : 'Video capture is unavailable in this browser. You can save a frame.');
  }
  function paint() {
    // A long trailer opens out to reveal the driven route. Short takes and
    // reduced motion keep the chosen framing.
    const moving = capture.trailer && !ctx.reducedMotion;
    const pullback = moving && take.duration > 4 ? Math.max(0, (seconds / take.duration - 0.6) / 0.4) : 0;
    const route = wide ? 1 : pullback * pullback * (3 - 2 * pullback);
    draw(take, seconds, azimuth + (moving ? seconds * 0.28 : 0), route, capture.trailer, compact);
    scrub.valueAsNumber = seconds;
    lens.textContent = wide ? 'Follow rover' : 'Full route';
  }
  // Canvas uses object-fit: contain. Size the backing store to the visible
  // picture in device pixels, retaining 960×500 as the minimum export size.
  // Keep the encoder's dimensions fixed until an active recording finishes.
  function resize() {
    if (disposed) return;
    resizePending = capture.trailer;
    if (resizePending) return;
    const css = Math.min(canvas.clientWidth / 960, canvas.clientHeight / 500);
    if (!css) return;
    const scale = Math.min(2, Math.max(1, css * (window.devicePixelRatio || 1)));
    const width = 2 * Math.round(480 * scale);
    const height = 2 * Math.round(250 * scale);
    const small = css < 0.6;
    if (width === canvas.width && height === canvas.height && compact === small) return;
    compact = small;
    canvas.width = width;
    canvas.height = height;
    paint();
  }
  function stop() {
    if (capture.trailer) capture.stop();
    playing = false;
    play.textContent = seconds >= take.duration ? 'Replay' : 'Play';
    cancelAnimationFrame(frame);
  }
  function tick(time: number) {
    if (!playing) return;
    if (!previous) previous = time;
    if (time - previous >= 1000 / 30 - 1) {
      seconds = Math.min(take.duration, seconds + (time - previous) / 1000);
      previous = time;
      paint();
    }
    if (seconds >= take.duration) stop();
    else frame = requestAnimationFrame(tick);
  }
  function start() {
    if (seconds >= take.duration) seconds = 0;
    playing = true;
    previous = 0;
    play.textContent = 'Pause';
    paint();
    frame = requestAnimationFrame(tick);
  }
  function select(next: Take) {
    stop();
    take = next;
    seconds = 0;
    scrub.max = String(take.duration);
    best.setAttribute('aria-pressed', String(take === takes.best));
    latest.setAttribute('aria-pressed', String(take === takes.latest));
    let fastest = 0;
    for (let i = 0; i < take.count; i++) fastest = Math.max(fastest, take.poses[i * STRIDE + 7]);
    info.textContent = ready
      ? take.world +
        ' · ' +
        take.duration.toFixed(1) +
        ' s · Top speed ' +
        Math.round(fastest * 3.6) +
        ' km/h · 3D reconstruction'
      : 'Drive for a moment to unlock replays. The recorder keeps your best eight seconds and your latest run in this tab.';
    canvas.setAttribute('aria-label', info.textContent);
    paint();
  }
  scrub.oninput = () => {
    stop();
    seconds = scrub.valueAsNumber;
    paint();
  };
  const visibility = () => {
    if (document.hidden) stop();
  };
  document.addEventListener('visibilitychange', visibility);
  panel.append(h('div', 'arc-stage', canvas, ready && h('div', 'arc-picks', best, latest)), info);
  if (ready) panel.append(h('div', 'arc-row', play, scrub, lens, angle));
  panel.append(
    h('div', 'arc-row', capture.supported && record, ready && capture.supported && trailer, poster, save, share, clear),
    status,
  );
  select(take);
  refresh();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener('resize', resize);
  return {
    refresh,
    dispose() {
      disposed = true;
      stop();
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
