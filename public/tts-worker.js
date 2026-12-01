/* Liesl – natural voice (Piper TTS) in a worker, so synthesis never blocks the reader.
 *
 * All runtime files come from the "liesl-voice" cache filled by the app's download
 * (src/tts/voiceFiles.ts) – reading aloud works fully offline, nothing is sent anywhere.
 * Libraries: onnxruntime-web (MIT), piper-phonemize with eSpeak NG data (MIT / GPL-3.0),
 * voice "Thorsten" (CC0).
 *
 * Messages in:  { type: 'init', files: { [name]: url } }
 *               { type: 'speak', id, text, lengthScale }
 * Messages out: { type: 'ready' } | { type: 'audio', id, pcm, sampleRate } | { type: 'error', id?, message }
 */
'use strict';

const CACHE = 'liesl-voice';
let onnx = null;
let session = null;
let config = null;
let phonemizer = null; // { wasm: WebAssembly.Module, data: ArrayBuffer, factory }
let queue = Promise.resolve();

async function cached(url) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(url);
  if (hit) return hit;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
}

async function blobUrl(url, type) {
  const blob = await (await cached(url)).blob();
  return URL.createObjectURL(new Blob([blob], { type }));
}

async function init(files) {
  // onnxruntime-web: script and its WebAssembly, both from the cache.
  importScripts(await blobUrl(files.ortJs, 'text/javascript'));
  onnx = self.ort;
  onnx.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  onnx.env.wasm.wasmPaths = {
    mjs: await blobUrl(files.ortMjs, 'text/javascript'),
    wasm: await blobUrl(files.ortWasm, 'application/wasm'),
  };

  config = await (await cached(files.config)).json();
  const model = await (await cached(files.model)).arrayBuffer();
  session = await onnx.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

  importScripts(await blobUrl(files.piperJs, 'text/javascript'));
  phonemizer = {
    factory: self.createPiperPhonemize,
    wasm: await WebAssembly.compile(await (await cached(files.piperWasm)).arrayBuffer()),
    data: await (await cached(files.piperData)).arrayBuffer(),
  };
}

/** Text → eSpeak phonemes (one list per sentence). A fresh module per call: its main() exits. */
function phonemize(text) {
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
          module.callMain(['-l', config.espeak.voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
        } catch (e) {
          // exit() of main is reported as an exception
          if (!(e && e.name === 'ExitStatus')) return reject(e);
        }
        if (!output) return reject(new Error('Phonemisierung lieferte nichts'));
        resolve(JSON.parse(output));
      }, reject);
  });
}

/** Phonemes → ids with the model's own table: ^ p1 _ p2 _ … $ (Piper's layout). */
function phonemeIds(phonemes) {
  const map = config.phoneme_id_map;
  const ids = [...map['^']];
  for (const ph of phonemes) {
    const id = map[ph];
    if (!id) continue; // unknown symbol: skip rather than fail
    ids.push(...id, ...map['_']);
  }
  ids.push(...map['$']);
  return ids;
}

async function speak(text, lengthScale) {
  // A flat list of phoneme symbols for the whole chunk (sentence ends included as ".").
  const { phonemes } = await phonemize(text);
  const ids = phonemeIds(phonemes);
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
  const voice = out.output.data;
  const pcm = new Float32Array(voice.length + Math.round(config.audio.sample_rate * 0.2));
  pcm.set(voice);
  return pcm;
}

self.onmessage = (event) => {
  const msg = event.data;
  // One job at a time: the model is not re-entrant.
  queue = queue.then(async () => {
    try {
      if (msg.type === 'init') {
        await init(msg.files);
        self.postMessage({ type: 'ready' });
      } else if (msg.type === 'speak') {
        const pcm = await speak(msg.text, msg.lengthScale || 1);
        self.postMessage({ type: 'audio', id: msg.id, pcm, sampleRate: config.audio.sample_rate }, [pcm.buffer]);
      }
    } catch (error) {
      self.postMessage({ type: 'error', id: msg.id, message: String((error && error.message) || error) });
    }
  });
};
