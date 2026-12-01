/**
 * Voices for reading aloud (Piper, high quality). Plain TS without runtime types, so
 * scripts/copy-tts-assets.mjs can import it with Node. Models are served by the app
 * itself in parts below GitHub Pages' 100 MB file limit and joined again on download.
 */
export interface VoiceEntry {
  id: string;
  name: string;
  gender: 'weiblich' | 'männlich';
  description: string;
  license: string;
  /** Pinned source (revision), fetched at build time and checksum-verified. */
  source: string;
  sha256: string;
  bytes: number;
}

export const VOICES: VoiceEntry[] = [
  {
    id: 'thorsten-high',
    name: 'Thorsten',
    gender: 'männlich',
    description: 'Klare, ruhige Männerstimme.',
    license: 'Frei (CC0)',
    source: 'https://huggingface.co/rhasspy/piper-voices/resolve/a2a2ad2739cb8a08e4fca97d6d08cd635d8333b7/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx',
    sha256: '9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1',
    bytes: 113_895_201,
  },
  {
    id: 'lila-high',
    name: 'Lila',
    gender: 'weiblich',
    description: 'Warme Frauenstimme im Hörbuch-Stil.',
    license: 'Forschungslizenz, privat nutzbar',
    source: 'https://huggingface.co/mahihossain/lila-piper-voices-de/resolve/ca423458ad90e9f6767d9db678163547593846a1/de_DE-lila_hokuspokus-high.onnx',
    sha256: '3bc3a5331c8877183ae983d6a4a2987c86cc7fbfb33d8e896e620104bf997475',
    bytes: 114_204_024,
  },
];

/** Model parts stay below GitHub Pages' 100 MB per-file limit. */
export const PART_BYTES = 48 * 1024 * 1024;

export function partCount(voice: VoiceEntry): number {
  return Math.ceil(voice.bytes / PART_BYTES);
}

/** Paths relative to the app base. */
export const RUNTIME_FILES = {
  ortJs: 'tts/ort/ort.wasm.min.js',
  ortMjs: 'tts/ort/ort-wasm-simd-threaded.mjs',
  ortWasm: 'tts/ort/ort-wasm-simd-threaded.wasm',
  piperJs: 'tts/piper/piper_phonemize.js',
  piperWasm: 'tts/piper/piper_phonemize.wasm',
  piperData: 'tts/piper/piper_phonemize.data',
} as const;

/** Download size of the runtime shared by all voices. */
export const RUNTIME_BYTES = 33_700_000;

export const voicePaths = (id: string) => ({
  model: `tts/voices/${id}.onnx`,
  config: `tts/voices/${id}.onnx.json`,
  part: (i: number) => `tts/voices/${id}.onnx.part${i}`,
  sample: `voice-samples/${id}.wav`,
});
