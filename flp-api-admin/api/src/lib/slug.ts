// "Sales Mastery: Level 1!" → "sales-mastery-level-1".
export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'course';
}

export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
