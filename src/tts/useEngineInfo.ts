import { useEffect, useState } from 'react';
import { engineInfo, onEngineInfo, type EngineInfo } from './speakers';

/** Live state of the speech engine (step while starting, cores, last error). */
export function useEngineInfo(): EngineInfo {
  const [info, setInfo] = useState<EngineInfo>(engineInfo);
  useEffect(() => onEngineInfo(setInfo), []);
  return info;
}

export function describeEngine(info: EngineInfo): string | null {
  if (info.state === 'starting') return `Stimme wird gestartet … ${info.step ?? ''}`.trim();
  if (info.state === 'ready') return `Sprach-Engine läuft · ${info.threads === 1 ? '1 Kern' : `${info.threads} Kerne`}`;
  if (info.state === 'failed') return `Sprach-Engine: ${info.error ?? 'Fehler'}`;
  return null;
}
