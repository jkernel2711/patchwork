// All amounts are whole cents.
export const percent = (cents, pct) => Math.round(cents * pct / 100);
export const format = cents => '$' + (cents / 100).toFixed(2);
