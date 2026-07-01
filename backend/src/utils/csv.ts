const FORMULA_PREFIX = /^\s*[=+\-@]/;

export const escapeCsvCell = (value: unknown): string => {
  let text = value == null ? '' : String(value);
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
};

export const serializeCsv = (rows: ReadonlyArray<ReadonlyArray<unknown>>): string => {
  const body = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${body}${rows.length > 0 ? '\r\n' : ''}`;
};
