/**
 * The access rules the API sends with /me ({ "path pattern": "" | "r" | "rw" }). The API enforces
 * them; here they only decide what is shown. The longest matching pattern wins.
 */
export function canAccess(rules: Record<string, string>, path: string, write = false): boolean {
  const pattern = Object.keys(rules)
    .filter(p => matches(p, path))
    .sort((a, b) => b.length - a.length)[0];
  const access = pattern === undefined ? '' : rules[pattern];

  return write ? access === 'rw' : access !== '';
}

function matches(pattern: string, path: string) {
  const source = pattern
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');

  return new RegExp(`^${source}(/.*)?$`).test(path);
}
