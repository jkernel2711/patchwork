/** Turns CSV text into rows of strings. */
export function parseRows(text) {
  return text
    .split('\n')
    .filter(line => line.length > 0)
    .map(line => line.split(',').map(cell => cell.replace(/^"|"$/g, '')));
}
