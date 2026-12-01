/* Liesl – reading aloud with Piper voices in a worker, so synthesis never blocks the reader.
 *
 * All files come from the "liesl-voice" cache filled by the app's download (src/tts/voiceFiles.ts):
 * reading aloud works fully offline and nothing is sent anywhere.
 * Libraries: onnxruntime-web (MIT), piper-phonemize (MIT) with eSpeak NG data (GPL-3.0).
 *
 * Messages in:  { type: 'cancel', ids }   (drop queued speak jobs)
 *               { type: 'init', runtime: { ortJs, ortMjs, ortWasm, piperJs, piperWasm, piperData } }
 *               { type: 'prepare', voice: { id, config, model } }   (load a voice ahead of time)
 *               { type: 'speak', id, voice: { id, config, model }, text, lengthScale }
 * Messages out: { type: 'alive' } (script started) | { type: 'step', step } (progress of init) | { type: 'ready', threads } | { type: 'audio', id, pcm, sampleRate } | { type: 'error', id?, message }
 */
'use strict';

const CACHE = 'liesl-voice';
// Tell the app at once that the script runs (see ALIVE_TIMEOUT_MS in src/tts/speakers.ts).
self.postMessage({ type: 'alive' });
let onnx = null;
let phonemizer = null; // { factory, wasm: WebAssembly.Module, data: ArrayBuffer }
let voice = null; // { id, config, session }
let queue = Promise.resolve();

async function cached(url) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(url);
  if (hit) return hit;
  throw new Error(`Nicht geladen: ${url}`);
}

async function blobUrl(url, type) {
  const blob = await (await cached(url)).blob();
  return URL.createObjectURL(new Blob([blob], { type }));
}

const step = (name) => self.postMessage({ type: 'step', step: name });

async function init(runtime, threads) {
  step('Laufzeit');
  importScripts(await blobUrl(runtime.ortJs, 'text/javascript'));
  onnx = self.ort;
  // Several cores when the page is cross-origin isolated (installed app / service worker),
  // unless the app asks for one (fallback when the multi-core start fails on a device).
  const auto = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  onnx.env.wasm.numThreads = threads === 1 ? 1 : auto;
  onnx.env.wasm.wasmPaths = {
    mjs: await blobUrl(runtime.ortMjs, 'text/javascript'),
    wasm: await blobUrl(runtime.ortWasm, 'application/wasm'),
  };
  step('Aussprache');
  importScripts(await blobUrl(runtime.piperJs, 'text/javascript'));
  phonemizer = {
    factory: self.createPiperPhonemize,
    wasm: await WebAssembly.compile(await (await cached(runtime.piperWasm)).arrayBuffer()),
    data: await (await cached(runtime.piperData)).arrayBuffer(),
  };
  return onnx.env.wasm.numThreads;
}

async function useVoice(next) {
  if (voice && voice.id === next.id) return voice;
  if (voice) await voice.session.release();
  voice = null;
  const config = await (await cached(next.config)).json();
  const model = await (await cached(next.model)).arrayBuffer();
  const session = await onnx.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  voice = { id: next.id, config, session };
  return voice;
}

/** Text → eSpeak phonemes. A fresh module per call: its main() exits. */
function phonemize(text, language) {
  return new Promise((resolve, reject) => {
    let output = null;
    phonemizer
      .factory({
        print: (line) => {
          output = line;
        },
        printErr: () => {},
        instantiateWasm: (imports, done) => {
          WebAssembly.instantiate(phonemizer.wasm, imports).then((instance) => done(instance, phonemizer.wasm));
          return {};
        },
        getPreloadedPackage: () => phonemizer.data,
        locateFile: (name) => name,
      })
      .then((module) => {
        try {
          module.callMain(['-l', language, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
        } catch (e) {
          if (!(e && e.name === 'ExitStatus')) return reject(e);
        }
        if (!output) return reject(new Error('Phonemisierung lieferte nichts'));
        resolve(JSON.parse(output).phonemes);
      }, reject);
  });
}

/** Phonemes → ids with the model's own table: ^ p1 _ p2 _ … $ (Piper's layout). */
function phonemeIds(config, phonemes) {
  const map = config.phoneme_id_map;
  const ids = [...map['^']];
  for (const ph of phonemes) {
    const id = map[ph] || map[ph.normalize('NFC')];
    if (id) ids.push(...id, ...map['_']);
  }
  ids.push(...map['$']);
  return ids;
}

async function speak(next, text, lengthScale) {
  const { config, session } = await useVoice(next);
  const ids = phonemeIds(config, await phonemize(text, config.espeak.voice));
  if (ids.length <= 2) return new Float32Array(0);
  const { noise_scale, length_scale, noise_w } = config.inference;
  const feeds = {
    input: new onnx.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new onnx.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new onnx.Tensor('float32', Float32Array.from([noise_scale, length_scale * lengthScale, noise_w]), [3]),
  };
  if (config.num_speakers > 1) feeds.sid = new onnx.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const out = await session.run(feeds);
  // A short pause after the chunk, like breathing between sentences.
  const speech = out.output.data;
  const pcm = new Float32Array(speech.length + Math.round(config.audio.sample_rate * 0.2));
  pcm.set(speech);
  return pcm;
}

// Failures outside a job (e.g. a thread that cannot start) are reported instead of hanging silently.
self.addEventListener('error', (e) => self.postMessage({ type: 'error', message: String(e.message || e) }));
self.addEventListener('unhandledrejection', (e) => self.postMessage({ type: 'error', message: String((e.reason && e.reason.message) || e.reason) }));

/** Jobs the app no longer needs (reading stopped): skipped when their turn comes. */
const cancelled = new Set();

self.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    for (const id of msg.ids) cancelled.add(id);
    return;
  }
  // One job at a time: the model is not re-entrant.
  queue = queue.then(async () => {
    try {
      if (msg.type === 'init') {
        const threads = await init(msg.runtime, msg.threads);
        // Load the voice and speak a test word: proves that the engine really runs on this device.
        if (msg.voice) {
          step('Stimme');
          await useVoice(msg.voice);
          step('Probelauf');
          await speak(msg.voice, 'Hallo.', 1);
        }
        self.postMessage({ type: 'ready', threads });
      } else if (msg.type === 'prepare') {
        await useVoice(msg.voice);
      } else if (msg.type === 'speak') {
        if (cancelled.delete(msg.id)) return self.postMessage({ type: 'error', id: msg.id, message: 'cancelled' });
        const pcm = await speak(msg.voice, msg.text, msg.lengthScale || 1);
        self.postMessage({ type: 'audio', id: msg.id, pcm, sampleRate: voice.config.audio.sample_rate }, [pcm.buffer]);
      }
    } catch (error) {
      self.postMessage({ type: 'error', id: msg.id, message: String((error && error.message) || error) });
    }
  });
};
