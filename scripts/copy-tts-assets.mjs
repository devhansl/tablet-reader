// Provides the natural voice (Piper TTS) under public/tts/, served by the app itself so
// reading aloud never depends on a CDN and works fully offline once downloaded in the app:
//   ort/    onnxruntime-web (MIT): neural network runtime as WebAssembly
//   piper/  piper-phonemize (MIT) with eSpeak NG data: text → phonemes
//   voices/ Thorsten (de_DE, medium, CC0) – fetched once at build time, checksum-verified
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const target = join(process.cwd(), 'public', 'tts');
const ortDist = join(process.cwd(), 'node_modules', 'onnxruntime-web', 'dist');
const piperBuild = join(process.cwd(), 'node_modules', '@diffusionstudio', 'piper-wasm', 'build');

const VOICE_SOURCE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium';
export const VOICE = {
  id: 'de_DE-thorsten-medium',
  files: {
    'de_DE-thorsten-medium.onnx': 'fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f',
    'de_DE-thorsten-medium.onnx.json': null,
  },
};

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to);
}

for (const name of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copy(join(ortDist, name), join(target, 'ort', name));
for (const name of ['piper_phonemize.js', 'piper_phonemize.wasm', 'piper_phonemize.data']) copy(join(piperBuild, name), join(target, 'piper', name));

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

for (const [name, hash] of Object.entries(VOICE.files)) {
  const file = join(target, 'voices', name);
  if (existsSync(file) && (!hash || sha256(file) === hash)) continue;
  mkdirSync(dirname(file), { recursive: true });
  console.log(`Lade Stimme ${name} …`);
  const res = await fetch(`${VOICE_SOURCE}/${name}`);
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen: ${name} (${res.status})`);
  const partial = `${file}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(partial));
  if (hash && sha256(partial) !== hash) {
    rmSync(partial);
    throw new Error(`Prüfsumme stimmt nicht: ${name}`);
  }
  renameSync(partial, file);
}
console.log('TTS assets ready in public/tts');
