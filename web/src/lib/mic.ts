/**
 * Pure PCM16 encoder helper (testable in Node without AudioContext) +
 * browser getUserMedia capture wrapper using /pcm16-worklet.js.
 */

export function float32ToInt16Chunk(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function int16ToBase64(chunk: Int16Array): string {
  const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export interface MicController {
  stop: () => void;
  cancel: () => void;
}

export async function startMicCapture(handlers: {
  onChunk: (base64Pcm16: string, level: number) => void;
  onError: (err: Error) => void;
}): Promise<MicController> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });

  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule('/pcm16-worklet.js');

  const source = ctx.createMediaStreamSource(stream);
  const worklet = new AudioWorkletNode(ctx, 'pcm16-chunk-processor');
  worklet.port.onmessage = (event: MessageEvent<{ pcm16: ArrayBuffer; level: number }>) => {
    const chunk = new Int16Array(event.data.pcm16);
    handlers.onChunk(int16ToBase64(chunk), event.data.level);
  };

  source.connect(worklet);
  const cleanup = () => {
    worklet.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  };

  return {
    stop: cleanup,
    cancel: cleanup,
  };
}
