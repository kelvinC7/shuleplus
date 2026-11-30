export interface AcademicNavLink {
  label: string;
  href: string;
  icon: AcademicNavIcon;
  tileIcon?: string;
}

export type AcademicNavIcon =
  | 'home'
  | 'dashboard'
  | 'subjects'
  | 'exams'
  | 'marks'
  | 'templates'
  | 'assessments'
  | 'assignments'
  | 'reports'
  | 'grading'
  | 'analytics'
  | 'competency'
  | 'corrections'
  | 'graduation'
  | 'students'
  | 'classes'
  | 'seating'
  | 'invigilators'
  | 'live'
  | 'calendar'
  | 'qr'
  | 'print'
  | 'conflicts'
  | 'rooms'
  | 'schedule'
  | 'settings';

export interface AcademicNavChild {
  label: string;
  href: string;
}

export interface AcademicNavItem {
  label: string;
  href?: string;
  icon: AcademicNavIcon;
  children?: AcademicNavChild[];
}

export const ACADEMIC_TILES: AcademicNavLink[] = [
  { label: 'Academic Dashboard', href: '/academic-dashboard', icon: 'dashboard', tileIcon: '/svg-shapes/dashboard.svg' },
  { label: 'Courses', href: '/courses/catalog', icon: 'subjects', tileIcon: '/svg-shapes/subjects.svg' },
  { label: 'Marks Entry', href: '/marks', icon: 'marks', tileIcon: '/svg-shapes/marks-entry.svg' },
  { label: 'Assessments', href: '/assessments', icon: 'assessments', tileIcon: '/svg-shapes/assessments.svg' },
  { label: 'Examination', href: '/examination-timetable', icon: 'exams', tileIcon: '/svg-shapes/examination.svg' },
  { label: 'Invigilator Desk', href: '/exams/invigilator-desk', icon: 'invigilators', tileIcon: '/svg-shapes/attendance.svg' },
  { label: 'Report Cards', href: '/report-cards/v2', icon: 'reports', tileIcon: '/svg-shapes/report-cards.svg' },
  { label: 'Analytics', href: '/analytics', icon: 'analytics', tileIcon: '/svg-shapes/analytics.svg' },
];

/** Sidebar navigation — flat groups (max two levels), aligned with Student Management layout. */
export const ACADEMIC_NAV: AcademicNavItem[] = [
  { label: 'Home', href: '/home', icon: 'home' },
  { label: 'Academic Dashboard', href: '/academic-dashboard', icon: 'dashboard' },
  {
    label: 'Courses',
    icon: 'subjects',
    children: [
      { label: 'Course catalog', href: '/courses/catalog' },
      { label: 'By class', href: '/courses/by-class' },
    ],
  },
  {
    label: 'Assessment',
    icon: 'assessments',
    children: [
      { label: 'Marks Entry', href: '/marks' },
      { label: 'Course Monitoring', href: '/course-monitoring' },
      { label: 'Reports', href: '/marks-reports' },
      { label: 'Marks Records', href: '/marks-records' },
      { label: 'Assessments', href: '/assessments' },
      { label: 'Templates', href: '/assessment-templates' },
    ],
  },
  {
    label: 'Examination',
    icon: 'exams',
    children: [
      { label: 'Examination Types', href: '/examination-types' },
      { label: 'Examination Timetable', href: '/examination-timetable' },
      { label: 'Examination Lists', href: '/examination-lists' },
      { label: 'Invigilators', href: '/examination-invigilators' },
      { label: 'Examination Attendance', href: '/examination-attendance' },
    ],
  },
  {
    label: 'Results',
    icon: 'reports',
    children: [
      { label: 'Report Cards', href: '/report-cards/v2' },
      { label: 'Report Analysis', href: '/report-analysis' },
      { label: 'Publishing', href: '/publishing' },
      { label: 'Grading Scales', href: '/grading-scales' },
      { label: 'Competency', href: '/competency' },
      { label: 'Mark Corrections', href: '/mark-corrections' },
      { label: 'Teachers permission', href: '/teachers-permission' },
      { label: 'Round roll call', href: '/round-roll-call' },
      { label: 'Graduation', href: '/graduation' },
    ],
  },
  {
    label: 'Academic Performance',
    icon: 'analytics',
    children: [
      { label: 'Beginning', href: '/academic-performance?kind=beginning' },
      { label: 'Mid Term', href: '/academic-performance?kind=midterm' },
      { label: 'Term', href: '/academic-performance?kind=standard' },
      { label: 'Performance Overview', href: '/performance-analysis' },
      { label: 'Overall Proclamation', href: '/performance/proclamation' },
      { label: 'Subject Achievement', href: '/performance/subject-achievement' },
      { label: 'Subject Rankings', href: '/performance/subject-rankings' },
      { label: 'Detailed Marks Analysis', href: '/performance/detailed-marks' },
    ],
  },
  {
    label: 'Nursery',
    icon: 'reports',
    children: [
      { label: 'Reports', href: '/nursery/reports' },
      { label: 'Nursery Settings', href: '/nursery/settings' },
    ],
  },
  {
    label: 'Analytics',
    icon: 'analytics',
    children: [
      { label: 'Overview', href: '/analytics' },
      { label: 'Report footer settings', href: '/analytics/report-footer' },
    ],
  },
];

export function isAssessmentGroupActive(pathname: string): boolean {
  return (
    pathname.startsWith('/course-monitoring') ||
    pathname.startsWith('/marks-reports') ||
    pathname.startsWith('/marks-records') ||
    pathname.startsWith('/marks') ||
    pathname.startsWith('/assessments') ||
    pathname.startsWith('/assessment-templates') ||
    pathname.startsWith('/mark-entry') ||
    pathname.startsWith('/examinations')
  );
}

export function isExaminationsGroupActive(pathname: string): boolean {
  return pathname.startsWith('/examination-types') ||
    pathname.startsWith('/examination-timetable') || pathname.startsWith('/examination-lists') || pathname.startsWith('/examination-invigilators') || pathname.startsWith('/examination-attendance') || pathname.startsWith('/exams');
}

export function isResultsGroupActive(pathname: string): boolean {
  return (
    pathname.startsWith('/report-cards') ||
    pathname.startsWith('/report-analysis') ||
    pathname.startsWith('/publishing') ||
    pathname.startsWith('/grading-scales') ||
    pathname.startsWith('/competency') ||
    pathname.startsWith('/mark-corrections') ||
    pathname.startsWith('/teachers-permission') ||
    pathname.startsWith('/round-roll-call') ||
    pathname.startsWith('/graduation')
  );
}

export function isCoursesGroupActive(pathname: string): boolean {
  return pathname.startsWith('/courses') || pathname.startsWith('/subjects');
}

export function isAcademicNavGroupActive(label: string, pathname: string): boolean {
  if (label === 'Assessment') return isAssessmentGroupActive(pathname);
  if (label === 'Examination' || label === 'Examinations') return isExaminationsGroupActive(pathname);
  if (label === 'Results') return isResultsGroupActive(pathname);
  if (label === 'Courses') return isCoursesGroupActive(pathname);
  if (label === 'Nursery') return pathname.startsWith('/nursery');
  if (label === 'Academic Performance') return pathname.startsWith('/performance-analysis') || pathname.startsWith('/performance/') || pathname.startsWith('/academic-performance');
  if (label === 'Analytics') return pathname.startsWith('/analytics');
  return false;
}

export function isAcademicNavActive(pathname: string, href: string, search = ''): boolean {
  if (href === '/home') return pathname === '/home';
  if (href === '/academic-dashboard') return pathname.startsWith('/academic-dashboard');
  if (href === '/assessment-templates') return pathname.startsWith('/assessment-templates');
  if (href === '/assessments') {
    return pathname.startsWith('/assessments') || pathname.startsWith('/mark-entry');
  }
  if (href === '/report-cards/v2' || href === '/report-cards') {
    return pathname.startsWith('/report-cards');
  }
  if (href.startsWith('/academic-performance')) {
    if (!pathname.startsWith('/academic-performance')) return false;
    const targetKind = new URLSearchParams(href.split('?')[1] ?? '').get('kind');
    if (!targetKind) return true;
    return new URLSearchParams(search).get('kind') === targetKind;
  }
  if (href === '/report-analysis') return pathname.startsWith('/report-analysis');
  if (href === '/courses/catalog') return pathname.startsWith('/courses/catalog') || pathname === '/courses';
  if (href === '/courses/by-class') return pathname.startsWith('/courses/by-class');
  if (href === '/courses') return pathname.startsWith('/courses') || pathname.startsWith('/subjects');
  if (href === '/subjects') return pathname.startsWith('/subjects') || pathname.startsWith('/courses');
  if (href === '/examinations') return pathname.startsWith('/examinations');
  if (href === '/examination-types') return pathname.startsWith('/examination-types');
  if (href === '/examination-timetable') return pathname.startsWith('/examination-timetable');
  if (href === '/examination-lists') return pathname.startsWith('/examination-lists');
  if (href === '/examination-invigilators') return pathname.startsWith('/examination-invigilators');
  if (href === '/examination-attendance') return pathname.startsWith('/examination-attendance');
  if (href === '/course-monitoring') return pathname.startsWith('/course-monitoring');
  if (href === '/marks-reports') return pathname.startsWith('/marks-reports');
  if (href === '/marks-records') return pathname.startsWith('/marks-records');
  if (href === '/marks') return pathname === '/marks' || (pathname.startsWith('/marks/') && !pathname.startsWith('/marks-records') && !pathname.startsWith('/marks-reports'));
  if (href === '/students') return pathname.startsWith('/students');
  if (href === '/classes') return pathname.startsWith('/classes');
  if (href === '/exams') return pathname === '/exams';
  if (href === '/exams/invigilator-desk') return pathname.startsWith('/exams/invigilator-desk');
  if (href === '/exams/seating') return pathname.startsWith('/exams/seating');
  if (href === '/exams/invigilators') return pathname.startsWith('/exams/invigilators');
  if (href === '/exams/live') return pathname.startsWith('/exams/live');
  if (href === '/exams/reports') return pathname.startsWith('/exams/reports');
  if (href === '/course-monitoring') return pathname.startsWith('/course-monitoring');
  if (href === '/marks-reports') return pathname.startsWith('/marks-reports');
  if (href === '/analytics') return pathname.startsWith('/analytics') && !pathname.startsWith('/analytics/report-footer');
  if (href === '/analytics/report-footer') return pathname.startsWith('/analytics/report-footer');
  if (href === '/assignments') return pathname.startsWith('/assignments');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function pageTitleFromPath(pathname: string): string {
  if (pathname === '/home' || pathname === '/' || pathname === '/dashboard') return 'Home';
  if (pathname.startsWith('/academic-dashboard')) return 'Academic Dashboard';
  if (/^\/assessment-templates\/[^/]+\/edit/.test(pathname)) return 'Edit Template';
  if (pathname.startsWith('/assessment-templates/new')) return 'New Template';
  if (pathname.startsWith('/assessment-templates')) return 'Assessment Templates';
  if (pathname.startsWith('/mark-entry')) return 'Mark Entry';
  if (pathname.startsWith('/assessments')) return 'Assessments';
  if (pathname.startsWith('/assignments')) return 'Assignments';
  if (pathname.startsWith('/publishing')) return 'Publishing';
  if (pathname.startsWith('/report-cards')) return 'Report Cards';
  if (pathname.startsWith('/report-analysis')) return 'Report Analysis';
  if (pathname.startsWith('/academic-performance')) return 'Academic Performance';
  if (pathname.startsWith('/nursery/settings')) return 'Nursery Settings';
  if (pathname.startsWith('/nursery')) return 'Nursery Reports';
  if (pathname.startsWith('/grading-scales')) return 'Grading Scales';
  if (pathname.startsWith('/courses/catalog') || pathname === '/courses') return 'Course catalog';
  if (pathname.startsWith('/courses/by-class')) return 'Class courses';
  if (pathname.startsWith('/courses') || pathname.startsWith('/subjects')) return 'Courses';
  if (pathname.startsWith('/examination-types')) return 'Examination Types';
  if (pathname.startsWith('/examination-timetable')) return 'Examination Timetable';
  if (pathname.startsWith('/examination-lists')) return 'Examination Lists';
  if (pathname.startsWith('/examination-invigilators')) return 'Invigilators';
  if (pathname.startsWith('/examination-attendance')) return 'Examination Attendance';
  if (pathname.startsWith('/examinations')) return 'Marks Examinations';
  if (pathname.startsWith('/course-monitoring')) return 'Course Monitoring';
  if (pathname.startsWith('/marks-reports')) return 'Marks Reports';
  if (pathname.startsWith('/marks-records')) return 'Marks Records';
  if (pathname.startsWith('/marks')) return 'Marks Entry';
  if (pathname.startsWith('/students')) return 'Students';
  if (pathname.startsWith('/classes')) return 'Classes';
  if (pathname.startsWith('/analytics/report-footer')) return 'Report Footer Settings';
  if (pathname.startsWith('/analytics')) return 'Analytics';
  if (pathname.startsWith('/competency')) return 'Competency';
  if (pathname.startsWith('/mark-corrections')) return 'Corrections';
  if (pathname.startsWith('/graduation')) return 'Graduation';
  if (pathname.startsWith('/exams/invigilator-desk')) return 'Invigilator Dashboard';
  if (pathname.startsWith('/exams/sessions/new') || /\/exams\/sessions\/.+\/setup/.test(pathname)) return 'Create Examination';
  if (pathname.startsWith('/exams/sessions')) return 'Examination Sessions';
  if (pathname.startsWith('/exams/timetable')) return 'Smart Timetable';
  if (pathname.startsWith('/exams/seating')) return 'Seating Arrangement';
  if (pathname.startsWith('/exams/invigilators')) return 'Invigilator Management';
  if (pathname.startsWith('/exams/live')) return 'Live Examinations';
  if (pathname.startsWith('/exams/published')) return 'Published Timetable';
  if (pathname.startsWith('/exams/reports')) return 'Examination Reports';
  if (pathname.startsWith('/exams')) return 'Examinations';
  return 'Academic';
}

