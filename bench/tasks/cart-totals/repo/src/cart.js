import { percent } from './money.js';
import { discountFor } from './coupons.js';

export function summarize(items, { taxRate = 0, coupon = null } = {}) {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const discount = discountFor(coupon, subtotal);
  const tax = percent(subtotal, taxRate);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}
