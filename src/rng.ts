/**
 * Uniform random integer in [0, n) from the platform's cryptographic
 * generator. Rejection sampling removes modulo bias, so every number in the
 * range has exactly the same chance.
 */
export function secureInt(n: number): number {
  if (!Number.isInteger(n) || n <= 0 || n > 0xffffffff) {
    throw new RangeError(`secureInt: bad range ${n}`);
  }
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % n;
}

/** Small seeded generator. Only used for looks (star layout), never for the draw. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
