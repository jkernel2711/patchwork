import { percent } from './money.js';
import { discountFor } from './coupons.js';

export function summarize(items, { taxRate = 0, coupon = null } = {}) {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const discount = Math.min(discountFor(coupon, subtotal), subtotal);
  const tax = percent(subtotal - discount, taxRate);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}
