import { useEffect, useState } from 'react';

export type AudioRange = { start: number; end: number };
export type AudioExcerpt = { ranges: AudioRange[] };
export type AudioSource = { url?: string; error?: string };

const decodedSources = new Map<string, Promise<AudioBuffer>>();

async function fetchAndDecode(source: string): Promise<AudioBuffer> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error(`Source audio failed to load (${response.status}).`);
      const buf = await response.arrayBuffer();
      const context = new AudioContext();
      try {
        return await context.decodeAudioData(buf);
      } finally {
        await context.close().catch(() => {});
      }
    } catch (err) {
      lastError = err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 350));
    }
  }
  throw lastError;
}

function decodeSource(source: string) {
  let pending = decodedSources.get(source);
  if (pending) {
    decodedSources.delete(source);
    decodedSources.set(source, pending);
  }
  if (!pending) {
    pending = fetchAndDecode(source);
    decodedSources.set(source, pending);
    while (decodedSources.size > 2) decodedSources.delete(decodedSources.keys().next().value!);
    pending.catch(() => {
      if (decodedSources.get(source) === pending) decodedSources.delete(source);
    });
  }
  return pending;
}

function excerptWav(audio: AudioBuffer, { ranges }: AudioExcerpt) {
  const spans = ranges.map(({ start, end }) => ({
    first: Math.max(0, Math.round(start * audio.sampleRate)),
    last: Math.min(audio.length, Math.round(end * audio.sampleRate)),
  }));
  if (spans.some(({ first, last }) => last <= first)) throw new Error('Source audio excerpt has invalid boundaries.');
  const frames = spans.reduce((sum, { first, last }) => sum + last - first, 0);
  if (frames <= 0) throw new Error('Source audio excerpt has invalid boundaries.');
  const channels = audio.numberOfChannels;
  const bytes = frames * channels * 2;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  const label = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
  };
  label(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); label(8, 'WAVE');
  label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, channels, true); view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  label(36, 'data'); view.setUint32(40, bytes, true);
  const samples = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
  let offset = 44;
  for (const { first, last } of spans) {
    for (let frame = first; frame < last; frame++) {
      for (const channel of samples) {
        const sample = Math.max(-1, Math.min(1, channel[frame]));
        view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
        offset += 2;
      }
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function useAudioExcerpt(source: string, excerpt?: AudioExcerpt): AudioSource {
  const [state, setState] = useState<AudioSource & { request?: string }>({});
  const signature = excerpt ? JSON.stringify(excerpt.ranges) : undefined;
  const request = signature ? `${source}|${signature}` : undefined;
  useEffect(() => {
    if (!signature || !source) return;
    let cancelled = false;
    let url: string | undefined;
    setState({});
    const ranges: AudioRange[] = JSON.parse(signature);
    decodeSource(source).then((audio) => {
      if (cancelled) return;
      url = URL.createObjectURL(excerptWav(audio, { ranges }));
      setState({ url, request });
    }).catch(() => {
      // Resilient fallback: never leave a learner with a dead 0:00 audio bar
      if (!cancelled) {
        const first = ranges[0];
        const last = ranges[ranges.length - 1];
        const frag = first && last ? `#t=${first.start.toFixed(2)},${last.end.toFixed(2)}` : '';
        setState({ url: `${source}${frag}`, request });
      }
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, signature, request]);
  return excerpt ? state.request === request ? state : {} : { url: source };
}
