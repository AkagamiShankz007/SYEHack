/**
 * Static AudioWorklet processor emitting ~100 ms Int16 mono PCM chunks at 16 kHz.
 * Served from /pcm16-worklet.js (never a Blob URL).
 */
class Pcm16ChunkProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSamples = 1600; // 100 ms at 16 kHz
    this.buffer = [];
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input || input.length === 0) return true;

    let sumSq = 0;
    for (let i = 0; i < input.length; i += 1) {
      const sample = Math.max(-1, Math.min(1, input[i]));
      sumSq += sample * sample;
      this.buffer.push(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
    }

    const level = Math.sqrt(sumSq / input.length);
    if (this.buffer.length >= this.targetSamples) {
      const chunk = new Int16Array(this.buffer.splice(0, this.targetSamples));
      this.port.postMessage({ pcm16: chunk.buffer, level }, [chunk.buffer]);
    }
    return true;
  }
}

registerProcessor('pcm16-chunk-processor', Pcm16ChunkProcessor);
