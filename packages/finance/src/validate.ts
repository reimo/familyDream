/** Internal input guards. Every guard throws a RangeError with a readable message. */

export function assertFiniteNumber(value: number, name: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number (got ${String(value)})`);
  }
}

/** integer cents, any sign */
export function assertCents(value: number, name: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a whole number of cents (got ${String(value)})`);
  }
}

/** integer cents, >= 0 */
export function assertNonNegativeCents(value: number, name: string): void {
  assertCents(value, name);
  if (value < 0) throw new RangeError(`${name} must not be negative (got ${value})`);
}

export function assertNonNegative(value: number, name: string): void {
  assertFiniteNumber(value, name);
  if (value < 0) throw new RangeError(`${name} must not be negative (got ${value})`);
}

export function assertPositiveInteger(value: number, name: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a positive whole number (got ${String(value)})`);
  }
}

export function assertNonNegativeInteger(value: number, name: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative whole number (got ${String(value)})`);
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
