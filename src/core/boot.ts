import type RAPIER from '@dimforge/rapier3d-compat';

let loading: Promise<typeof RAPIER> | undefined;

/** Let input and paint run when due without waiting for an entire display refresh. */
export function yieldDuringBoot(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return scheduler?.yield?.() ?? new Promise<void>(resolve => setTimeout(resolve, 0));
}

/** The launcher and game share one import and one streaming WASM initialization. */
export function loadEngine(): Promise<typeof RAPIER> {
  return loading ??= import('@dimforge/rapier3d-compat').then(async ({ default: engine }) => {
    await engine.init();
    return engine;
  });
}
