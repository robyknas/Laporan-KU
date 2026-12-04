export const MONTHS = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
] as const;

export type MonthName = (typeof MONTHS)[number];

export const YEARS = [2024, 2025, 2026, 2027, 2028] as const;

export const DEFAULT_YEAR = 2026;
export const DEFAULT_MONTH: MonthName = 'DESEMBER';

export type UserRole = 'kelompok' | 'desa' | 'daerah';

export interface DaerahUnit {
  id: string;
  name: string;
}

export interface DesaUnit {
  id: string;
  name: string;
  daerahId: string;
  sortOrder: number;
}

export interface KelompokUnit {
  id: string;
  name: string;
  desaId: string;
  desaName: string;
  sortOrder: number;
}

export const DAERAH_UNIT: DaerahUnit = {
  id: 'bjntimur',
  name: 'BJN TIMUR',
};

export const DESA_LIST: readonly DesaUnit[] = [
  { id: 'selatan', name: 'SELATAN', daerahId: 'bjntimur', sortOrder: 1 },
  { id: 'tlogoagung', name: 'TLOGOAGUNG', daerahId: 'bjntimur', sortOrder: 2 },
  { id: 'baureno', name: 'BAURENO', daerahId: 'bjntimur', sortOrder: 3 },
  { id: 'dampet', name: 'DAMPET', daerahId: 'bjntimur', sortOrder: 4 },
];

export const KELOMPOK_LIST: readonly KelompokUnit[] = [
  { id: 'pacing1', name: 'PACING 1', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 1 },
  { id: 'pacing2', name: 'PACING 2', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 2 },
  { id: 'pacing3', name: 'PACING 3', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 3 },
  { id: 'geger', name: 'GEGER', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 4 },
  { id: 'bomo1', name: 'BOMO 1', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 5 },
  { id: 'bomo2', name: 'BOMO 2', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 6 },
  { id: 'kunci1', name: 'KUNCI 1', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 7 },
  { id: 'kunci2', name: 'KUNCI 2', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 8 },
  { id: 'penganten', name: 'PENGANTEN', desaId: 'selatan', desaName: 'SELATAN', sortOrder: 9 },

  { id: 'tlagung_timur', name: 'TL AGUNG TIMUR', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 10 },
  { id: 'tlagung_tengah', name: 'TL AGUNG TENGAH', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 11 },
  { id: 'tlagung_barat', name: 'TL AGUNG BARAT', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 12 },
  { id: 'tlagung_kalipan', name: 'TL AGUNG KALIPAN', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 13 },
  { id: 'tlagung_5', name: 'TL AGUNG 5', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 14 },
  { id: 'tlagung_6', name: 'TL AGUNG 6', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 15 },
  { id: 'tlagung_7', name: 'TL AGUNG 7', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 16 },
  { id: 'jaticilik', name: 'JATICILIK', desaId: 'tlogoagung', desaName: 'TLOGOAGUNG', sortOrder: 17 },

  { id: 'sraturejo', name: 'SRATUREJO', desaId: 'baureno', desaName: 'BAURENO', sortOrder: 18 },
  { id: 'sumberrejo', name: 'SUMBERREJO', desaId: 'baureno', desaName: 'BAURENO', sortOrder: 19 },
  { id: 'sugihwaras', name: 'SUGIHWARAS', desaId: 'baureno', desaName: 'BAURENO', sortOrder: 20 },
  { id: 'sumberagung', name: 'SUMBERAGUNG', desaId: 'baureno', desaName: 'BAURENO', sortOrder: 21 },
  { id: 'kerangkong', name: 'KERANGKONG', desaId: 'baureno', desaName: 'BAURENO', sortOrder: 22 },
  { id: 'pejok', name: 'PEJOK', desaId: 'baureno', desaName: 'BAURENO', sortOrder: 23 },

  { id: 'dampet1', name: 'DAMPET 1', desaId: 'dampet', desaName: 'DAMPET', sortOrder: 24 },
  { id: 'dampet2', name: 'DAMPET 2', desaId: 'dampet', desaName: 'DAMPET', sortOrder: 25 },
  { id: 'dampet3', name: 'DAMPET 3', desaId: 'dampet', desaName: 'DAMPET', sortOrder: 26 },
  { id: 'ngujung', name: 'NGUJUNG', desaId: 'dampet', desaName: 'DAMPET', sortOrder: 27 },
  { id: 'balongrejo', name: 'BALONGREJO', desaId: 'dampet', desaName: 'DAMPET', sortOrder: 28 },
  { id: 'kalicilik', name: 'KALICILIK', desaId: 'dampet', desaName: 'DAMPET', sortOrder: 29 },
];

export interface AuthUser {
  username: string;
  role: UserRole;
  unitId: string;
  displayName: string;
  desaId: string | null;
  desaName: string | null;
}

export interface UnitAccountSummary {
  username: string;
  role: UserRole;
  unitId: string;
  displayName: string;
  desaId: string | null;
  desaName: string | null;
  isActivated: boolean;
  sortOrder: number;
}

export interface KelompokNominalRow {
  no: number;
  kelompokId: string;
  kelompokName: string;
  desaId: string;
  desaName: string;
  year: number;
  month: MonthName;
  nominal: number | null;
  note: string;
  updatedAt: string | null;
}

export interface DesaSummaryRow {
  no: number;
  desaId: string;
  desaName: string;
  year: number;
  month: MonthName;
  nominal: number;
  filledCount: number;
  totalKelompok: number;
}

export interface DaerahSummaryRow {
  no: number;
  daerahId: string;
  daerahName: string;
  year: number;
  month: MonthName;
  nominal: number;
  filledDesa: number;
  totalDesa: number;
  filledKelompok: number;
  totalKelompok: number;
}

export interface KelompokHistoryItem {
  year: number;
  month: MonthName;
  nominal: number;
  note: string;
  updatedAt: string;
}

export function formatNominal(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '';
  }
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRupiah(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Rp0';
  }
  return `Rp${new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(value)}`;
}

export function parseNominalInput(raw: string): number | null {
  const digitsOnly = raw.replace(/[^\d]/g, '');
  if (!digitsOnly) {
    return null;
  }
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999_999_999_999) {
    return null;
  }
  return parsed;
}
