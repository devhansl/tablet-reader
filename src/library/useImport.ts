import { useCallback, useState } from 'react';
import { importPdfs, type ImportOutcome } from './importBooks';
import { requestPersistentStorage } from '../storage/storage';

export interface ImportState {
  running: boolean;
  done: number;
  total: number;
  current: string;
  results: ImportOutcome[];
}

const IDLE: ImportState = { running: false, done: 0, total: 0, current: '', results: [] };

export function useImport() {
  const [state, setState] = useState<ImportState>(IDLE);

  const run = useCallback(async (files: readonly File[]) => {
    if (files.length === 0) return;
    setState({ ...IDLE, running: true, total: files.length });
    // pdf.js is loaded on demand to keep app start fast.
    const { extractPdfInfo } = await import('../pdf/extract');
    const results = await importPdfs(files, extractPdfInfo, (done, total, current) =>
      setState((s) => ({ ...s, done, total, current })),
    );
    setState((s) => ({ ...s, running: false, results }));
    // Once the library holds data, ask the browser to protect it from eviction.
    if (results.some((r) => r.status === 'imported')) void requestPersistentStorage();
  }, []);

  const dismiss = useCallback(() => setState(IDLE), []);

  return { state, run, dismiss };
}
