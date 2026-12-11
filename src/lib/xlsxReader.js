import * as XLSX from 'xlsx';

const normalizeHeader = value => String(value ?? '').replace(/^\uFEFF/, '').replace(/\u00A0/g, ' ').trim().toLowerCase().replace(/\s+/g, ' ');

export async function parseWorkbook(file) {
  const workbook = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const sheets = workbook.SheetNames.filter(name => normalizeHeader(name) !== 'summary').map(name => {
    const worksheet = workbook.Sheets[name];
    if (!worksheet) return { name, rows: [], count: 0, headers: [], businessSheet: false };
    const range = worksheet['!ref'] ? XLSX.utils.decode_range(worksheet['!ref']) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
    let headerRowIndex = -1;
    for (let rowIndex = range.s.r; rowIndex <= Math.min(range.e.r, 9); rowIndex++) {
      for (let columnIndex = range.s.c; columnIndex <= range.e.c; columnIndex++) {
        const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
        if (normalizeHeader(worksheet[address]?.v) === 'business name') { headerRowIndex = rowIndex; break; }
      }
      if (headerRowIndex >= 0) break;
    }
    if (headerRowIndex < 0) return { name, rows: [], count: 0, headers: [], businessSheet: false };
    const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, range: headerRowIndex, defval: '', raw: false, blankrows: false });
    const headers = (matrix[0] || []).map(value => String(value ?? '').replace(/^\uFEFF/, '').trim());
    const rows = matrix.slice(1).map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))).filter(row => Object.values(row).some(value => String(value ?? '').trim()));
    const nameHeader = headers.find(header => normalizeHeader(header) === 'business name');
    return { name, rows, count: rows.filter(row => String(row[nameHeader] ?? '').trim()).length, headers, headerRowIndex, businessSheet: true };
  });
  return { sheetNames: sheets.filter(sheet => sheet.businessSheet).map(sheet => sheet.name), sheets, readSheet: name => sheets.find(sheet => sheet.name === name)?.rows || [] };
}
