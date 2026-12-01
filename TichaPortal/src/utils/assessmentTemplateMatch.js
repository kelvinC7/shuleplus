import { classLabelsMatch, normalizeClassLabel } from './classMatch.js';

export { normalizeClassLabel, classLabelsMatch };

export const ANNUAL_TEMPLATE_TERM = 'Annual';

export function templateTermMatchesSession(templateTerm, sessionTerm) {
  const t = String(templateTerm ?? '').trim();
  const s = String(sessionTerm ?? '').trim();
  if (!s) return true;
  if (t === s) return true;
  if (t === ANNUAL_TEMPLATE_TERM && /^term\s*[123]\b/i.test(s)) return true;
  return false;
}

const LEVEL_ALIASES = {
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

function canonicalLevel(value) {
  const key = String(value ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!key) return '';
  return LEVEL_ALIASES[key] || key;
}

export function classCategoryMatchesTemplateLevel(classCategory, templateLevel) {
  const cat = canonicalLevel(classCategory);
  const level = canonicalLevel(templateLevel);
  if (!cat || !level) return false;
  if (cat === level) return true;
  // Be tolerant of labels such as "Nursery A", "Primary 3" or
  // "Secondary School" that arrive instead of a clean category.
  return cat.startsWith(level) || level.startsWith(cat);
}

export function templateMatchesClass(template, cls, sessionTerm) {
  if (!template || template.status !== 'ACTIVE') return false;
  if (sessionTerm && !templateTermMatchesSession(template.term, sessionTerm)) return false;
  if (!cls) return true;

  const level = cls.educationLevel || cls.category || cls.level || cls.education_level;
  if (level && template.academicLevel && !classCategoryMatchesTemplateLevel(level, template.academicLevel)) {
    return false;
  }

  const assignments = template.assignments || [];
  if (assignments.length > 0) {
    return assignments.some((a) => {
      if (a.classId && cls.id && a.classId === cls.id) return true;
      const name = a.class?.stream
        ? `${a.class.name} ${a.class.stream}`
        : a.class?.name || a.className || '';
      return classLabelsMatch(name, cls.label || [cls.name, cls.stream].filter(Boolean).join(' '));
    });
  }

  return true;
}

export function activeTemplateComponents(template) {
  return (template?.components || []).filter((c) => c.isActive !== false);
}
