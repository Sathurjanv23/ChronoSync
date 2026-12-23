import { buildAttendanceCsv, escapeCsvCell, sanitizeCsvText } from './csv-export.util';

describe('CSV Export Utility', () => {
  it('sanitizes formula-injection triggers on text cells without altering normal text', () => {
    expect(sanitizeCsvText('=CMD()')).toBe("'=CMD()");
    expect(sanitizeCsvText('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvText('-SUM(A1)')).toBe("'-SUM(A1)");
    expect(sanitizeCsvText('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvText('\tcalc')).toBe("'\tcalc");
    expect(sanitizeCsvText('\rcalc')).toBe("'\rcalc");
    expect(sanitizeCsvText(' =CMD()')).toBe("' =CMD()");
    expect(sanitizeCsvText('\n+1')).toBe("'\n+1");
    expect(sanitizeCsvText('\u0000@SUM(A1)')).toBe("'\u0000@SUM(A1)");
    expect(sanitizeCsvText('Kasun Silva')).toBe('Kasun Silva');
  });

  it('escapes commas, quotes, newlines, and preserves numeric 0 vs null', () => {
    expect(escapeCsvCell('A, "B"\nC')).toBe('"A, ""B""\nC"');
    expect(escapeCsvCell(0)).toBe('0');
    expect(escapeCsvCell(450)).toBe('450');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('builds valid CSV rows with formula sanitization and null vs 0 distinction', () => {
    const csv = buildAttendanceCsv([
      {
        id: 's1',
        employeeId: 'e1',
        employeeName: '=HYPERLINK("http://evil")',
        teamName: 'Eng, "Core"',
        localDate: '2026-12-15',
        timezone: 'Asia/Colombo',
        originalLocalStart: '2026-12-15T09:00:00.000+05:30',
        originalLocalEnd: '2026-12-15T17:00:00.000+05:30',
        effectiveLocalStart: '2026-12-15T09:00:00.000+05:30',
        effectiveLocalEnd: '2026-12-15T17:00:00.000+05:30',
        breakMinutes: 0,
        workedMinutes: 0,
        status: 'COMPLETED',
        correctionStatus: null,
        hasApprovedCorrection: false,
        missingOriginalClockOut: false,
      },
      {
        id: 's2',
        employeeId: 'e2',
        employeeName: 'Amaya',
        teamName: 'Eng',
        localDate: '2026-12-15',
        timezone: 'Asia/Colombo',
        originalLocalStart: '2026-12-15T09:00:00.000+05:30',
        originalLocalEnd: null,
        effectiveLocalStart: '2026-12-15T09:00:00.000+05:30',
        effectiveLocalEnd: null,
        breakMinutes: 0,
        workedMinutes: null,
        status: 'OVERDUE',
        correctionStatus: null,
        hasApprovedCorrection: false,
        missingOriginalClockOut: true,
      },
    ]);

    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"Eng, ""Core"""');
    // s1 has workedMinutes=0, s2 has workedMinutes='' (empty)
    const lines = csv.trim().split('\r\n');
    expect(lines[1]).toContain(',0,0,COMPLETED,NONE,NO,NO');
    expect(lines[2]).toContain(',0,,OVERDUE,NONE,NO,YES');
  });
});
