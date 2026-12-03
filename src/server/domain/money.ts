import { Prisma } from '@prisma/client';

const Decimal = Prisma.Decimal;
type Decimal = Prisma.Decimal;

export const DEFAULT_TAX_RATE = new Decimal('0.20');

export type PricedLine = {
  quantity: Decimal | string | number;
  unitPrice: Decimal | string | number;
};

/** Rounds to 2 decimal places, half away from zero (commercial rounding). */
export function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function lineTotal(line: PricedLine): Decimal {
  return round2(new Decimal(line.quantity).mul(new Decimal(line.unitPrice)));
}

export function sumLines(lines: PricedLine[]): Decimal {
  return lines.reduce((sum, l) => sum.add(lineTotal(l)), new Decimal(0));
}

/**
 * Calculates invoice totals with exact decimal arithmetic. Floating point
 * numbers are never used for money because 0.1 + 0.2 !== 0.3.
 */
export function calculateTotals(lines: PricedLine[], taxRate: Decimal | string | number = DEFAULT_TAX_RATE) {
  const rate = new Decimal(taxRate);
  const subtotal = lines.reduce((sum, l) => sum.add(lineTotal(l)), new Decimal(0));
  const taxAmount = round2(subtotal.mul(rate));
  return {
    subtotal: round2(subtotal),
    taxRate: rate,
    taxAmount,
    total: round2(subtotal.add(taxAmount)),
  };
}
