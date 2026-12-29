/**
 * One silent local clip. Start only from a button. The stream is the chosen
 * canvas alone, so neither the desktop nor a microphone can enter it.
 */
import type { GameContext } from '../../types';

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Capture = ReturnType<typeof createCapture>;
export function createCapture(ctx: GameContext, changed: () => void) {
  let file: File | null = null;
  let recorder: MediaRecorder | null = null;
  let error = '';
  let live = false;
  let timer = 0;
  let disposed = false;
  const supported = typeof MediaRecorder !== 'undefined' && typeof ctx.canvas.captureStream === 'function';
  function stop() {
    if (!recorder) return;
    window.clearTimeout(timer);
    if (recorder.state !== 'inactive') recorder.stop();
    for (const track of recorder.stream.getTracks()) track.stop();
    document.removeEventListener('visibilitychange', visibility);
  }
  function visibility() { if (document.hidden) stop(); }
  const off = ctx.events.on('pause', ({ paused }) => { if (live && paused) stop(); });
  const offScene = ctx.events.on('expedition:scene', () => { if (live) stop(); });
  function start(canvas: HTMLCanvasElement, gameplay: boolean) {
    if (!supported || recorder || disposed) return false;
    live = gameplay;
    error = '';
    let stream: MediaStream | undefined;
    try {
      stream = canvas.captureStream(24);
      const parts: Blob[] = [];
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
      recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      recorder.onerror = () => {
        error = 'The browser stopped recording. Try a shorter clip or save a frame.';
        stop();
      };
      recorder.onstop = () => {
        stop();
        recorder = null;
        if (disposed) return;
        if (!error && parts.length) {
          const type = parts[0].type || mimeType || 'video/webm';
          const name = gameplay ? 'drive' : 'trailer';
          file = new File(parts, 'zemanister-' + name + (type.includes('mp4') ? '.mp4' : '.webm'), { type });
        } else if (!error) error = 'No frames were captured. Try recording again.';
        changed();
        if (gameplay) ctx.events.emit('ui:notice', { text: error || 'Clip ready. Open Tools → Archive to save it.' });
      };
      recorder.start();
      document.addEventListener('visibilitychange', visibility);
      timer = window.setTimeout(stop, gameplay ? 12000 : 15000);
      changed();
      return true;
    } catch {
      for (const track of stream?.getTracks() ?? []) track.stop();
      recorder = null;
      error = 'This browser cannot record that canvas. You can still save a replay frame.';
      changed();
      return false;
    }
  }
  return {
    supported, start, stop,
    get recording() { return !!recorder; },
    get trailer() { return !!recorder && !live; },
    get file() { return file; },
    get error() { return error; },
    clear() { file = null; error = ''; changed(); },
    dispose() {
      disposed = true;
      off();
      offScene();
      stop();
      file = null;
    },
  };
}
