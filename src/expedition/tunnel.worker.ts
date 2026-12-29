import { shell } from './tunnel';
self.onmessage = ({ data }: MessageEvent<{ seed: number; detailed: boolean }>) => {
  const result = shell(data.seed, data.detailed);
  self.postMessage(result, { transfer: [result.xyz.buffer, result.color.buffer] });
};
