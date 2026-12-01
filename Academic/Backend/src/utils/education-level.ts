const LEVEL_ALIASES: Record<string, string> = {
  PRE_PRIMARY: 'NURSERY',
  PREPRIMARY: 'NURSERY',
  PRE_PRIMARY_SCHOOL: 'NURSERY',
  NURSERY_SCHOOL: 'NURSERY',
  ECD: 'NURSERY',
  EARLY_CHILDHOOD: 'NURSERY',
  KINDERGARTEN: 'NURSERY',
  KG: 'NURSERY',
  DAYCARE: 'NURSERY',
  BABY_CLASS: 'NURSERY',
  PRIMARY_SCHOOL: 'PRIMARY',
  PRIMARYSCHOOL: 'PRIMARY',
  O_LEVEL: 'SECONDARY',
  OLEVEL: 'SECONDARY',
  A_LEVEL: 'SECONDARY',
  ALEVEL: 'SECONDARY',
  HIGH_SCHOOL: 'SECONDARY',
  SECONDARY_SCHOOL: 'SECONDARY',
  UNIVERSITY: 'TVET',
  HIGHER_EDUCATION: 'TVET',
  COLLEGE: 'TVET',
};

function canonicalLevel(value: string | null | undefined): string {
  const key = String(value ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!key) return '';
  return LEVEL_ALIASES[key] || key;
}

export function classCategoryMatchesTemplateLevel(
  classCategory: string | null | undefined,
  templateLevel: string
): boolean {
  const cat = canonicalLevel(classCategory);
  const level = canonicalLevel(templateLevel);
  if (!cat || !level) return false;
  if (cat === level) return true;
  return cat.startsWith(level) || level.startsWith(cat);
}
