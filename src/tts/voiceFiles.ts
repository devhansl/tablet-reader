/** Natural voice: files served by the app under tts/ (see scripts/copy-tts-assets.mjs). */
export const VOICE_CACHE = 'liesl-voice';

export const VOICE_FILES = {
  ortJs: 'tts/ort/ort.wasm.min.js',
  ortMjs: 'tts/ort/ort-wasm-simd-threaded.mjs',
  ortWasm: 'tts/ort/ort-wasm-simd-threaded.wasm',
  piperJs: 'tts/piper/piper_phonemize.js',
  piperWasm: 'tts/piper/piper_phonemize.wasm',
  piperData: 'tts/piper/piper_phonemize.data',
  config: 'tts/voices/de_DE-thorsten-medium.onnx.json',
  model: 'tts/voices/de_DE-thorsten-medium.onnx',
} as const;

export type VoiceFileKey = keyof typeof VOICE_FILES;

/** Approximate download size, shown before downloading. */
export const VOICE_DOWNLOAD_BYTES = 97_000_000;

export function voiceUrls(base = import.meta.env.BASE_URL): Record<VoiceFileKey, string> {
  const origin = typeof location !== 'undefined' ? location.origin : 'http://localhost';
  return Object.fromEntries(Object.entries(VOICE_FILES).map(([key, path]) => [key, new URL(base + path, origin).href])) as Record<VoiceFileKey, string>;
}

function cachesAvailable() {
  return typeof caches !== 'undefined';
}

/** All voice files are stored on the device. */
export async function voiceInstalled(): Promise<boolean> {
  if (!cachesAvailable() || !(await caches.has(VOICE_CACHE))) return false;
  const cache = await caches.open(VOICE_CACHE);
  const hits = await Promise.all(Object.values(voiceUrls()).map((url) => cache.match(url)));
  return hits.every(Boolean);
}

/** Bytes the stored voice occupies. */
export async function voiceSize(): Promise<number> {
  if (!cachesAvailable() || !(await caches.has(VOICE_CACHE))) return 0;
  const cache = await caches.open(VOICE_CACHE);
  let bytes = 0;
  for (const url of Object.values(voiceUrls())) {
    const res = await cache.match(url);
    bytes += Number(res?.headers.get('Content-Length') ?? 0);
  }
  return bytes;
}

/** Downloads the voice once into the device storage; afterwards it works offline. */
export async function installVoice(onProgress?: (loaded: number, total: number) => void, signal?: AbortSignal): Promise<void> {
  const cache = await caches.open(VOICE_CACHE);
  const urls = Object.values(voiceUrls());
  let loaded = 0;
  let total = VOICE_DOWNLOAD_BYTES;
  for (const url of urls) {
    if (await cache.match(url)) continue;
    const res = await fetch(url, { signal, cache: 'no-store' });
    if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen (${res.status})`);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      loaded += value.length;
      total = Math.max(total, loaded);
      onProgress?.(loaded, total);
    }
    const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('Content-Type') ?? 'application/octet-stream' });
    await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type, 'Content-Length': String(size) } }));
  }
  onProgress?.(total, total);
}

export async function removeVoice(): Promise<void> {
  if (cachesAvailable()) await caches.delete(VOICE_CACHE);
}
