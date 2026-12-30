import { h } from './dom';

/** An object URL is let go this long after the download was started: the browser reads it after the click returns. */
const REVOKE_MS = 10000;

export const encode = (picture: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    picture.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded'))), 'image/png');
  });

/** Hand a file to the browser as a download. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = h('a', { attrs: { href: url, download: name, hidden: true } });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
}

/**
 * Offer a file to the share sheet. 'unavailable' where the browser cannot share files, or
 * refused this time (the tap that asked for it is too long ago): the caller downloads instead.
 */
export async function share(file: File, title: string): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const data: ShareData = { files: [file], title };
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || !navigator.canShare(data)) return 'unavailable';
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    // The visitor closed the sheet: that is an answer, not a failure.
    return err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
}
