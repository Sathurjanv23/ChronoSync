// eslint-disable-next-line no-control-regex
const FORMULA_TRIGGER_REGEX = /(?:^[\t\r])|(?:^[\s\x00-\x1f]*[=+\-@])/;

/**
 * Prevents spreadsheet formula injection (CSV/DDE injection) on untrusted text cells
 * by prefixing a leading apostrophe when the value begins with `=`, `+`, `-`, `@`,
 * tab, carriage return, or leading whitespace/control characters followed by a formula trigger.
 * Never apply to numeric duration columns.
 */
export function sanitizeCsvText(value: string): string {
  if (!value) {
    return '';
  }
  return FORMULA_TRIGGER_REGEX.test(value) ? `'${value}` : value;
}

/**
 * Escapes a single CSV cell according to RFC 4180.
 */
export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) {
    return '';
  }
  const str = String(raw);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export interface CsvAttendanceRow {
  id: string;
  employeeId: string;
  employeeName: string;
  teamName: string;
  localDate: string;
  timezone: string;
  originalLocalStart: string;
  originalLocalEnd: string | null;
  effectiveLocalStart: string;
  effectiveLocalEnd: string | null;
  breakMinutes: number;
  workedMinutes: number | null;
  status: string;
  correctionStatus: string | null;
  hasApprovedCorrection: boolean;
  missingOriginalClockOut: boolean;
}

export const CSV_HEADERS = [
  'Session ID',
  'Employee ID',
  'Employee Name',
  'Team',
  'Reporting Date',
  'Timezone',
  'Original Clock In',
  'Original Clock Out',
  'Effective Clock In',
  'Effective Clock Out',
  'Break Minutes',
  'Worked Minutes',
  'Attendance Status',
  'Correction Status',
  'Corrected',
  'Missing Original Clock Out',
] as const;

export function buildAttendanceCsv(rows: CsvAttendanceRow[]): string {
  const lines: string[] = [CSV_HEADERS.map((h) => escapeCsvCell(h)).join(',')];

  for (const row of rows) {
    const cells = [
      escapeCsvCell(row.id),
      escapeCsvCell(row.employeeId),
      escapeCsvCell(sanitizeCsvText(row.employeeName)),
      escapeCsvCell(sanitizeCsvText(row.teamName)),
      escapeCsvCell(row.localDate),
      escapeCsvCell(row.timezone),
      escapeCsvCell(row.originalLocalStart),
      escapeCsvCell(row.originalLocalEnd),
      escapeCsvCell(row.effectiveLocalStart),
      escapeCsvCell(row.effectiveLocalEnd),
      escapeCsvCell(row.breakMinutes),
      escapeCsvCell(row.workedMinutes),
      escapeCsvCell(row.status),
      escapeCsvCell(row.correctionStatus ?? 'NONE'),
      escapeCsvCell(row.hasApprovedCorrection ? 'YES' : 'NO'),
      escapeCsvCell(row.missingOriginalClockOut ? 'YES' : 'NO'),
    ];
    lines.push(cells.join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}
