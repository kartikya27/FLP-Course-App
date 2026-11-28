// Compares dotted app versions ("1.2" < "1.10"); missing parts count as 0.
export function isOlderVersion(version: string, than: string): boolean {
  const a = version.split('.').map(n => Number.parseInt(n, 10) || 0);
  const b = than.split('.').map(n => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}
