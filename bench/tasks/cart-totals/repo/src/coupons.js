import { percent } from './money.js';

export function discountFor(coupon, subtotal) {
  if (!coupon) return 0;
  if (coupon.type === 'percent') return percent(subtotal, coupon.value);
  if (coupon.type === 'fixed') return coupon.value;
  throw new Error('Unknown coupon type: ' + coupon.type);
}
