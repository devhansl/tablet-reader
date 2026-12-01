// Provides reading aloud (Piper TTS) under public/tts/, served by the app itself so it never
// depends on a CDN and works fully offline once downloaded in the app:
//   ort/    onnxruntime-web (MIT): neural network runtime as WebAssembly
//   piper/  piper-phonemize (MIT) with eSpeak NG data (GPL-3.0): text → phonemes
//   voices/ the voices of src/tts/catalog.ts – fetched once at build time (pinned revision,
//           checksum-verified) and stored in parts below GitHub Pages' 100 MB file limit
import { cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PART_BYTES, partCount, VOICES } from '../src/tts/catalog.ts';

const root = process.cwd();
const target = join(root, 'public', 'tts');
const cacheDir = join(root, 'node_modules', '.cache', 'liesl-voices');
const ortDist = join(root, 'node_modules', 'onnxruntime-web', 'dist');
const piperBuild = join(root, 'node_modules', '@diffusionstudio', 'piper-wasm', 'build');

// Always rebuilt from scratch: nothing else (old voices, experiments) may end up in a deploy.
rmSync(target, { recursive: true, force: true });

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to);
}

for (const name of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copy(join(ortDist, name), join(target, 'ort', name));
for (const name of ['piper_phonemize.js', 'piper_phonemize.wasm', 'piper_phonemize.data']) copy(join(piperBuild, name), join(target, 'piper', name));

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

async function download(url, file, hash) {
  if (existsSync(file) && (!hash || sha256(file) === hash)) return;
  mkdirSync(dirname(file), { recursive: true });
  console.log(`Lade ${url.split('/').pop()} …`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen: ${url} (${res.status})`);
  const partial = `${file}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(partial));
  if (hash && sha256(partial) !== hash) {
    rmSync(partial);
    throw new Error(`Prüfsumme stimmt nicht: ${url}`);
  }
  renameSync(partial, file);
}

const voicesDir = join(target, 'voices');
mkdirSync(voicesDir, { recursive: true });
for (const voice of VOICES) {
  // Downloads are kept in node_modules/.cache, so rebuilding needs no network.
  const model = join(cacheDir, `${voice.id}.onnx`);
  await download(voice.source, model, voice.sha256);
  await download(`${voice.source}.json`, `${model}.json`, null);
  cpSync(`${model}.json`, join(voicesDir, `${voice.id}.onnx.json`));
  const data = readFileSync(model);
  for (let i = 0; i < partCount(voice); i++) writeFileSync(join(voicesDir, `${voice.id}.onnx.part${i}`), data.subarray(i * PART_BYTES, (i + 1) * PART_BYTES));
}
console.log(`TTS assets ready in public/tts (${readdirSync(voicesDir).length} voice files)`);
