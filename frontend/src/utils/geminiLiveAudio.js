function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function downsampleTo16kInt16(float32Input, sourceSampleRate) {
  const targetRate = 16000;
  if (sourceSampleRate === targetRate) {
    const out = new Int16Array(float32Input.length);
    for (let i = 0; i < float32Input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, float32Input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = sourceSampleRate / targetRate;
  const newLength = Math.max(1, Math.round(float32Input.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(low + 1, float32Input.length - 1);
    const frac = srcIdx - low;
    const sample = float32Input[low] * (1 - frac) + float32Input[high] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function computeRms(float32Input) {
  let sumSq = 0;
  for (let i = 0; i < float32Input.length; i++) {
    sumSq += float32Input[i] * float32Input[i];
  }
  return Math.min(1, Math.sqrt(sumSq / Math.max(1, float32Input.length)) * 3.5);
}

export function createPcmPlayer({ onSpeakingChange } = {}) {
  let audioCtx = null;
  let nextStartTime = 0;
  const activeSources = new Set();

  const notify = (speaking) => {
    if (typeof onSpeakingChange === 'function') {
      onSpeakingChange(speaking);
    }
  };

  const ensureContext = async () => {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx({ sampleRate: 24000 });
      nextStartTime = audioCtx.currentTime;
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    return audioCtx;
  };

  const playChunk = async (base64Pcm) => {
    const ctx = await ensureContext();
    const bytes = base64ToUint8(base64Pcm);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const floatBuf = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      floatBuf[i] = view.getInt16(i * 2, true) / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
    audioBuffer.copyToChannel(floatBuf, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTime);
    nextStartTime = startAt + audioBuffer.duration;

    activeSources.add(source);
    notify(true);

    source.onended = () => {
      activeSources.delete(source);
      if (activeSources.size === 0) {
        notify(false);
      }
    };

    source.start(startAt);
  };

  const flush = () => {
    for (const src of activeSources) {
      try {
        src.onended = null;
        src.stop();
      } catch {}
    }
    activeSources.clear();
    if (audioCtx) {
      nextStartTime = audioCtx.currentTime;
    }
    notify(false);
  };

  const destroy = async () => {
    flush();
    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch {}
      audioCtx = null;
    }
  };

  return {
    ensureContext,
    playChunk,
    flush,
    destroy
  };
}

export async function createMicStreamer({ onAudioChunk, onLevel } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1
    }
  });

  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const source = ctx.createMediaStreamSource(stream);
  let muted = false;
  let stopped = false;
  let workletNode = null;
  let scriptNode = null;
  let pendingSamples = [];
  const TARGET_CHUNK_SAMPLES = 2048;

  const pushSamples = (float32Chunk) => {
    if (stopped) return;
    const level = muted ? 0 : computeRms(float32Chunk);
    if (typeof onLevel === 'function') onLevel(level);
    if (muted) return;

    const pcm16 = downsampleTo16kInt16(float32Chunk, ctx.sampleRate);
    for (let i = 0; i < pcm16.length; i++) {
      pendingSamples.push(pcm16[i]);
    }
    while (pendingSamples.length >= TARGET_CHUNK_SAMPLES) {
      const slice = new Int16Array(pendingSamples.splice(0, TARGET_CHUNK_SAMPLES));
      const base64 = uint8ToBase64(new Uint8Array(slice.buffer));
      if (typeof onAudioChunk === 'function') {
        onAudioChunk(base64);
      }
    }
  };

  const flushRemaining = () => {
    if (pendingSamples.length > 0 && !muted) {
      const slice = new Int16Array(pendingSamples.splice(0, pendingSamples.length));
      const base64 = uint8ToBase64(new Uint8Array(slice.buffer));
      if (typeof onAudioChunk === 'function') {
        onAudioChunk(base64);
      }
    } else {
      pendingSamples = [];
    }
  };

  let blobUrl = null;
  if (ctx.audioWorklet) {
    try {
      const workletCode = `
        class MicPcmProcessor extends AudioWorkletProcessor {
          process(inputs) {
            const ch = inputs[0]?.[0];
            if (ch && ch.length) {
              this.port.postMessage(new Float32Array(ch));
            }
            return true;
          }
        }
        registerProcessor('careerlens-mic-pcm', MicPcmProcessor);
      `;
      blobUrl = URL.createObjectURL(new Blob([workletCode], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(blobUrl);
      workletNode = new AudioWorkletNode(ctx, 'careerlens-mic-pcm');
      workletNode.port.onmessage = (event) => pushSamples(event.data);
      source.connect(workletNode);
      workletNode.connect(ctx.destination);
    } catch {
      workletNode = null;
    }
  }

  if (!workletNode) {
    scriptNode = ctx.createScriptProcessor(4096, 1, 1);
    scriptNode.onaudioprocess = (event) => {
      pushSamples(event.inputBuffer.getChannelData(0));
    };
    source.connect(scriptNode);
    scriptNode.connect(ctx.destination);
  }

  return {
    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (muted && typeof onLevel === 'function') onLevel(0);
    },
    flushRemaining,
    async stop() {
      stopped = true;
      flushRemaining();
      try {
        workletNode?.disconnect();
        scriptNode?.disconnect();
        source.disconnect();
      } catch {}
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      stream.getTracks().forEach((t) => t.stop());
      try {
        await ctx.close();
      } catch {}
    }
  };
}
