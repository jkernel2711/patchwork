/** Turns CSV text into rows of strings. */
export function parseRows(text) {
  const rows = [];
  let row = [], cell = '', quoted = false, any = false;
  const endRow = () => { if (any) { row.push(cell); rows.push(row); } row = []; cell = ''; any = false; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') { quoted = true; any = true; }
    else if (c === ',') { row.push(cell); cell = ''; any = true; }
    else if (c === '\n') endRow();
    else if (c === '\r' && text[i + 1] === '\n') continue;
    else { cell += c; any = true; }
  }
  endRow();
  return rows;
}
