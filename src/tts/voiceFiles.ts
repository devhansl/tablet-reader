import { partCount, RUNTIME_BYTES, RUNTIME_FILES, VOICES, voicePaths, type VoiceEntry } from './catalog';

/** Cache holding the speech runtime and every downloaded voice. */
export const VOICE_CACHE = 'liesl-voice';

const absolute = (path: string) => new URL(import.meta.env.BASE_URL + path, typeof location !== 'undefined' ? location.origin : 'http://localhost').href;

export function runtimeUrls(): Record<keyof typeof RUNTIME_FILES, string> {
  return Object.fromEntries(Object.entries(RUNTIME_FILES).map(([key, path]) => [key, absolute(path)])) as Record<keyof typeof RUNTIME_FILES, string>;
}

export function voiceUrls(id: string) {
  const p = voicePaths(id);
  return { id, model: absolute(p.model), config: absolute(p.config), sample: absolute(p.sample) };
}

export function findVoice(id: string): VoiceEntry | undefined {
  return VOICES.find((v) => v.id === id);
}

const cachesAvailable = () => typeof caches !== 'undefined';

async function openCache(): Promise<Cache | null> {
  if (!cachesAvailable() || !(await caches.has(VOICE_CACHE))) return null;
  return caches.open(VOICE_CACHE);
}

async function allCached(cache: Cache, urls: string[]): Promise<boolean> {
  return (await Promise.all(urls.map((u) => cache.match(u)))).every(Boolean);
}

/** Ids of the voices stored on the device (runtime included). */
export async function installedVoices(): Promise<string[]> {
  const cache = await openCache();
  if (!cache || !(await allCached(cache, Object.values(runtimeUrls())))) return [];
  const result: string[] = [];
  for (const v of VOICES) {
    const u = voiceUrls(v.id);
    if (await allCached(cache, [u.model, u.config])) result.push(v.id);
  }
  return result;
}

/** Removes anything in the voice cache that no current voice needs (e.g. voices of earlier versions). */
export async function cleanUpVoices(): Promise<void> {
  const cache = await openCache();
  if (!cache) return;
  const keep = new Set([...Object.values(runtimeUrls()), ...VOICES.flatMap((v) => [voiceUrls(v.id).model, voiceUrls(v.id).config])]);
  for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
}

async function fetchWithProgress(url: string, onBytes: (n: number) => void, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen (${res.status})`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Blob(chunks as BlobPart[], { type: res.headers.get('Content-Type') ?? 'application/octet-stream' });
}

async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const store = (cache: Cache, url: string, blob: Blob) =>
  cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream', 'Content-Length': String(blob.size) } }));

/** Download size of a voice; the shared runtime is added for the first voice. */
export async function downloadSize(voice: VoiceEntry): Promise<number> {
  const runtimeMissing = !(await installedVoices()).length;
  return voice.bytes + (runtimeMissing ? RUNTIME_BYTES : 0);
}

/** Downloads a voice once into the device storage (in parts, checked); afterwards it works offline. */
export async function installVoice(voice: VoiceEntry, onProgress?: (loaded: number, total: number) => void, signal?: AbortSignal): Promise<void> {
  const cache = await caches.open(VOICE_CACHE);
  const total = await downloadSize(voice);
  let loaded = 0;
  const bytes = (n: number) => {
    loaded += n;
    onProgress?.(Math.min(loaded, total), total);
  };

  for (const url of Object.values(runtimeUrls())) {
    if (!(await cache.match(url))) await store(cache, url, await fetchWithProgress(url, bytes, signal));
  }

  const urls = voiceUrls(voice.id);
  const paths = voicePaths(voice.id);
  const parts: Blob[] = [];
  for (let i = 0; i < partCount(voice); i++) parts.push(await fetchWithProgress(absolute(paths.part(i)), bytes, signal));
  const model = new Blob(parts, { type: 'application/octet-stream' });
  if (model.size !== voice.bytes || (await sha256(model)) !== voice.sha256) throw new Error('Die Stimme wurde beschädigt übertragen.');
  await store(cache, urls.config, await fetchWithProgress(urls.config, bytes, signal));
  await store(cache, urls.model, model);
  onProgress?.(total, total);
}

/** Removes a voice; the runtime goes with the last voice. */
export async function removeVoice(id: string): Promise<void> {
  const cache = await openCache();
  if (!cache) return;
  const u = voiceUrls(id);
  await cache.delete(u.model);
  await cache.delete(u.config);
  if ((await installedVoices()).length === 0) await caches.delete(VOICE_CACHE);
}

/** Bytes all stored voices occupy. */
export async function voiceStorageBytes(): Promise<number> {
  const cache = await openCache();
  if (!cache) return 0;
  let bytes = 0;
  for (const request of await cache.keys()) bytes += Number((await cache.match(request))?.headers.get('Content-Length') ?? 0);
  return bytes;
}
