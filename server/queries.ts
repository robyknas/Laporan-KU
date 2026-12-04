import { getDb } from './db.ts';
import {
  DAERAH_UNIT,
  DESA_LIST,
  KELOMPOK_LIST,
  MONTHS,
  type DaerahSummaryRow,
  type DesaSummaryRow,
  type KelompokHistoryItem,
  type KelompokNominalRow,
  type MonthName,
} from '../src/shared/hierarchy.ts';

interface EntryRow {
  kelompok_id: string;
  year: number;
  month: MonthName;
  nominal: number;
  note: string;
  updated_at: string;
}

const MONTH_INDEX = new Map<string, number>(MONTHS.map((m, i) => [m, i]));

export function isValidMonth(month: string): month is MonthName {
  return MONTH_INDEX.has(month);
}

export function isValidYear(year: number): boolean {
  return Number.isInteger(year) && year >= 2020 && year <= 2035;
}

export function getKelompokOwnData(
  kelompokId: string,
  year: number,
  month: MonthName
): {
  current: KelompokNominalRow | null;
  history: KelompokHistoryItem[];
} {
  const unit = KELOMPOK_LIST.find((k) => k.id === kelompokId);
  if (!unit) {
    return { current: null, history: [] };
  }

  const db = getDb();
  const currentRow = db
    .prepare(
      'SELECT kelompok_id, year, month, nominal, note, updated_at FROM entries WHERE kelompok_id = ? AND year = ? AND month = ?'
    )
    .get(kelompokId, year, month) as EntryRow | undefined;

  const historyRows = db
    .prepare(
      'SELECT kelompok_id, year, month, nominal, note, updated_at FROM entries WHERE kelompok_id = ? ORDER BY year DESC, updated_at DESC'
    )
    .all(kelompokId) as unknown as EntryRow[];

  const sortedHistory: KelompokHistoryItem[] = historyRows
    .map((r) => ({
      year: r.year,
      month: r.month,
      nominal: r.nominal,
      note: r.note,
      updatedAt: r.updated_at,
    }))
    .sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return (MONTH_INDEX.get(b.month) ?? 0) - (MONTH_INDEX.get(a.month) ?? 0);
    });

  return {
    current: {
      no: unit.sortOrder,
      kelompokId: unit.id,
      kelompokName: unit.name,
      desaId: unit.desaId,
      desaName: unit.desaName,
      year,
      month,
      nominal: currentRow ? currentRow.nominal : null,
      note: currentRow ? currentRow.note : '',
      updatedAt: currentRow ? currentRow.updated_at : null,
    },
    history: sortedHistory,
  };
}

export function getDesaDashboardData(
  desaId: string,
  year: number,
  month: MonthName
): {
  desaSummary: DesaSummaryRow | null;
  kelompokRows: KelompokNominalRow[];
} {
  const desa = DESA_LIST.find((d) => d.id === desaId);
  if (!desa) {
    return { desaSummary: null, kelompokRows: [] };
  }

  const db = getDb();
  const rows = db
    .prepare('SELECT kelompok_id, year, month, nominal, note, updated_at FROM entries WHERE year = ? AND month = ?')
    .all(year, month) as unknown as EntryRow[];

  const entryMap = new Map<string, EntryRow>(rows.map((r) => [r.kelompok_id, r]));
  const desaKelompoks = KELOMPOK_LIST.filter((k) => k.desaId === desaId);

  let totalNominal = 0;
  let filledCount = 0;

  const kelompokRows: KelompokNominalRow[] = desaKelompoks.map((k, idx) => {
    const entry = entryMap.get(k.id);
    if (entry) {
      totalNominal += entry.nominal;
      filledCount += 1;
    }
    return {
      no: idx + 1,
      kelompokId: k.id,
      kelompokName: k.name,
      desaId: k.desaId,
      desaName: k.desaName,
      year,
      month,
      nominal: entry ? entry.nominal : null,
      note: entry ? entry.note : '',
      updatedAt: entry ? entry.updated_at : null,
    };
  });

  const desaSummary: DesaSummaryRow = {
    no: desa.sortOrder,
    desaId: desa.id,
    desaName: desa.name,
    year,
    month,
    nominal: totalNominal,
    filledCount,
    totalKelompok: desaKelompoks.length,
  };

  return { desaSummary, kelompokRows };
}

export function getDaerahDashboardData(
  year: number,
  month: MonthName
): {
  daerahSummary: DaerahSummaryRow;
  desaSummaries: DesaSummaryRow[];
  kelompokRows: KelompokNominalRow[];
} {
  const db = getDb();
  const rows = db
    .prepare('SELECT kelompok_id, year, month, nominal, note, updated_at FROM entries WHERE year = ? AND month = ?')
    .all(year, month) as unknown as EntryRow[];

  const entryMap = new Map<string, EntryRow>(rows.map((r) => [r.kelompok_id, r]));

  const kelompokRows: KelompokNominalRow[] = KELOMPOK_LIST.map((k) => {
    const entry = entryMap.get(k.id);
    return {
      no: k.sortOrder,
      kelompokId: k.id,
      kelompokName: k.name,
      desaId: k.desaId,
      desaName: k.desaName,
      year,
      month,
      nominal: entry ? entry.nominal : null,
      note: entry ? entry.note : '',
      updatedAt: entry ? entry.updated_at : null,
    };
  });

  const desaSummaries: DesaSummaryRow[] = DESA_LIST.map((desa) => {
    const desaKelompoks = kelompokRows.filter((k) => k.desaId === desa.id);
    let nominal = 0;
    let filledCount = 0;
    for (const k of desaKelompoks) {
      if (k.nominal !== null) {
        nominal += k.nominal;
        filledCount += 1;
      }
    }
    return {
      no: desa.sortOrder,
      desaId: desa.id,
      desaName: desa.name,
      year,
      month,
      nominal,
      filledCount,
      totalKelompok: desaKelompoks.length,
    };
  });

  const daerahTotal = desaSummaries.reduce((sum, d) => sum + d.nominal, 0);
  const filledDesa = desaSummaries.filter((d) => d.filledCount > 0).length;
  const filledKelompok = desaSummaries.reduce((sum, d) => sum + d.filledCount, 0);

  const daerahSummary: DaerahSummaryRow = {
    no: 1,
    daerahId: DAERAH_UNIT.id,
    daerahName: DAERAH_UNIT.name,
    year,
    month,
    nominal: daerahTotal,
    filledDesa,
    totalDesa: desaSummaries.length,
    filledKelompok,
    totalKelompok: KELOMPOK_LIST.length,
  };

  return { daerahSummary, desaSummaries, kelompokRows };
}
