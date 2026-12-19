import { DrillRecord, TrainerSettings } from '../types/smc';

const RECORDS_KEY = 'smc_trainer_records_v1';
const SETTINGS_KEY = 'smc_trainer_settings_v1';

export const DEFAULT_SETTINGS: TrainerSettings = {
  colorConvention: 'cn',
  practiceMode: 'blind',
  scenarioSource: 'mixed',
  modelFilter: 'all',
  replaySpeedMs: 1100,
  askModelGuess: true,
  includeTraps: true,
  dataSource: 'textbook',
  realSymbol: 'XAUUSD',
  realInterval: '1h',
  realSliceMode: 'smc_scan',
};

export function loadRecords(): DrillRecord[] {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecords(records: DrillRecord[]): void {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records.slice(0, 300)));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function loadSettings(): TrainerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: TrainerSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function exportRecordsAsJson(records: DrillRecord[]): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    count: records.length,
    records,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smc-trainer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedRecords(jsonText: string): DrillRecord[] | null {
  try {
    const parsed = JSON.parse(jsonText);
    const list = Array.isArray(parsed) ? parsed : parsed?.records;
    if (!Array.isArray(list)) return null;
    const valid = list.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.modelId === 'string' &&
        typeof item.score === 'number' &&
        item.snapshot &&
        Array.isArray(item.snapshot.candles)
    );
    return valid;
  } catch {
    return null;
  }
}
