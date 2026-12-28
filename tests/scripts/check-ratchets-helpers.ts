/** Builds the numbered code lines the check-ratchets tests write and diff. */
export const lines = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `const ${prefix}${i} = compute(${i});`);
