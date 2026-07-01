import { describe, expect, it } from 'vitest';
import { escapeCsvCell, serializeCsv } from '../../src/utils/csv';

describe('CSV safety', () => {
  it.each(['=1+1', '+cmd', '-2+3', '@SUM(A1:A2)', '  =HYPERLINK("x")'])(
    'neutralizes formula-like value %s',
    (value) => {
      expect(escapeCsvCell(value)).toBe(`"'${value.replace(/"/g, '""')}"`);
    }
  );

  it('quotes every cell and doubles embedded quotes', () => {
    expect(escapeCsvCell('a,"b"\r\nc')).toBe('"a,""b""\r\nc"');
  });

  it('emits UTF-8 BOM and CRLF rows', () => {
    expect(serializeCsv([['name', 'comment'], ['Alice', 'hello']])).toBe(
      '\uFEFF"name","comment"\r\n"Alice","hello"\r\n'
    );
  });
});
