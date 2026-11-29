import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { App, ModuleLayout } from '@/App';
import HomePage from '@/pages/HomePage';
import AcademicHomePage from '@/pages/AcademicHomePage';
import StudentsPage from '@/pages/StudentsPage';
import NewStudentPage from '@/pages/NewStudentPage';
import EditStudentPage from '@/pages/EditStudentPage';
import PromotionPage from '@/pages/PromotionPage';
import ClassesPage from '@/pages/ClassesPage';
import NewClassPage from '@/pages/NewClassPage';
import EditClassPage from '@/pages/EditClassPage';
import CoursesPage from '@/pages/CoursesPage';
import CourseCatalogPage from '@/pages/CourseCatalogPage';
import NewSubjectPage from '@/pages/NewSubjectPage';
import EditSubjectPage from '@/pages/EditSubjectPage';
import ExaminationsPage from '@/pages/ExaminationsPage';
import NewExamPage from '@/pages/NewExamPage';
import EditExamPage from '@/pages/EditExamPage';
import MarksPage from '@/pages/MarksPage';
import MarksRecordsPage from '@/pages/MarksRecordsPage';
import CourseMonitoringPage from '@/pages/CourseMonitoringPage';
import AcademicMarksReportsPage from '@/pages/AcademicMarksReportsPage';
import ReportCardsPage from '@/pages/ReportCardsPage';
import AnalyticsPage from '@/pages/AnalyticsPage';
import AcademicReportFooterSettingsPage from '@/pages/AcademicReportFooterSettingsPage';
import GraduationPage from '@/pages/GraduationPage';
import AssessmentTemplatesPage from '@/pages/AssessmentTemplatesPage';
import NewAssessmentTemplatePage from '@/pages/NewAssessmentTemplatePage';
import EditAssessmentTemplatePage from '@/pages/EditAssessmentTemplatePage';
import AssignmentPage from '@/pages/AssignmentPage';
import AssessmentsPage from '@/pages/AssessmentsPage';
import AssessmentDetailPage from '@/pages/AssessmentDetailPage';
import MarkEntryPage from '@/pages/MarkEntryPage';
import GradingScalePage from '@/pages/GradingScalePage';
import ReportCardV2Page from '@/pages/ReportCardV2Page';
import ReportAnalysisPage from '@/pages/ReportAnalysisPage';
import AcademicPerformancePage from '@/pages/AcademicPerformancePage';
import ProclamationListPage from '@/pages/ProclamationListPage';
import SubjectAchievementPage from '@/pages/SubjectAchievementPage';
import SubjectRankingsPage from '@/pages/SubjectRankingsPage';
import DetailedMarksAnalysisPage from '@/pages/DetailedMarksAnalysisPage';
import ExaminationTypesPage from '@/pages/ExaminationTypesPage';
import NurseryReportsPage from '@/pages/NurseryReportsPage';
import NurserySettingsPage from '@/pages/NurserySettingsPage';
import ReportVerifyPage from '@/pages/ReportVerifyPage';
import MarksDemoPage from '@/pages/MarksDemoPage';
import AcademicDashboardPage from '@/pages/AcademicDashboardPage';
import CompetencyPage from '@/pages/CompetencyPage';
import MarkCorrectionsPage from '@/pages/MarkCorrectionsPage';
import TeachersPermissionPage from '@/pages/TeachersPermissionPage';
import RoundRollCallPage from '@/pages/RoundRollCallPage';
import PublishingPage from '@/pages/PublishingPage';
import TeacherPortalPage from '@/pages/TeacherPortalPage';
import TeacherCreateAssessmentPage from '@/pages/TeacherCreateAssessmentPage';
import TeacherMarkEntryPage from '@/pages/TeacherMarkEntryPage';
import TeacherAssessmentAnalyticsPage from '@/pages/TeacherAssessmentAnalyticsPage';
import ExamDashboardPage from '@/pages/exams/ExamDashboardPage';
import ExamSessionsPage from '@/pages/exams/ExamSessionsPage';
import ExamWizardPage from '@/pages/exams/ExamWizardPage';
import ExamTimetablePage from '@/pages/exams/ExamTimetablePage';
import ExamSeatingPage from '@/pages/exams/ExamSeatingPage';
import ExamInvigilatorsPage from '@/pages/exams/ExamInvigilatorsPage';
import ExamInvigilatorDeskPage from '@/pages/exams/ExamInvigilatorDeskPage';
import ExamLivePage from '@/pages/exams/ExamLivePage';
import ExamPublishedPage from '@/pages/exams/ExamPublishedPage';
import ExamReportsPage from '@/pages/exams/ExamReportsPage';
import ExaminationTimetablePage from '@/pages/ExaminationTimetablePage';
import ExaminationListsPage from '@/pages/ExaminationListsPage';
import ExaminationInvigilatorsPage from '@/pages/ExaminationInvigilatorsPage';
import ExaminationAttendancePage from '@/pages/ExaminationAttendancePage';
import PublicExamRoomPage from '@/pages/PublicExamRoomPage';
import { OrgWideOnly } from '@/components/org-wide-only';
import './index.css';

const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <HomePage /> },
      // IAM default launch path; Academic home is /home
      { path: 'dashboard', element: <HomePage /> },
      { path: 'verify/report', element: <ReportVerifyPage /> },
      { path: 'exam-room/:listId/:roomId', element: <PublicExamRoomPage /> },
      {
        element: <ModuleLayout />,
        children: [
          { path: 'home', element: <AcademicHomePage /> },
          { path: 'students/new', element: <NewStudentPage /> },
          { path: 'students/:id/edit', element: <EditStudentPage /> },
          { path: 'students/promotion', element: <PromotionPage /> },
          { path: 'students', element: <StudentsPage /> },
          { path: 'classes/new', element: <OrgWideOnly><NewClassPage /></OrgWideOnly> },
          { path: 'classes/:id/edit', element: <OrgWideOnly><EditClassPage /></OrgWideOnly> },
          { path: 'classes', element: <ClassesPage /> },
          { path: 'courses', element: <Navigate to="/courses/catalog" replace /> },
          { path: 'courses/catalog', element: <CourseCatalogPage /> },
          { path: 'courses/by-class', element: <CoursesPage /> },
          { path: 'subjects/new', element: <OrgWideOnly><NewSubjectPage /></OrgWideOnly> },
          { path: 'subjects/:id/edit', element: <OrgWideOnly><EditSubjectPage /></OrgWideOnly> },
          { path: 'subjects', element: <Navigate to="/courses" replace /> },
          { path: 'examination-types', element: <ExaminationTypesPage /> },
          { path: 'examination-timetable', element: <ExaminationTimetablePage /> },
          { path: 'examination-lists', element: <ExaminationListsPage /> },
          { path: 'examination-invigilators', element: <ExaminationInvigilatorsPage /> },
          { path: 'examination-attendance', element: <ExaminationAttendancePage /> },
          { path: 'exams', element: <ExamDashboardPage /> },
          { path: 'exams/invigilator-desk', element: <ExamInvigilatorDeskPage /> },
          { path: 'exams/sessions/new', element: <ExamWizardPage /> },
          { path: 'exams/sessions/:id/setup', element: <ExamWizardPage /> },
          { path: 'exams/sessions', element: <ExamSessionsPage /> },
          { path: 'exams/timetable', element: <ExamTimetablePage /> },
          { path: 'exams/seating', element: <ExamSeatingPage /> },
          { path: 'exams/seating/:section', element: <ExamSeatingPage /> },
          { path: 'exams/invigilators', element: <ExamInvigilatorsPage /> },
          { path: 'exams/invigilators/:section', element: <ExamInvigilatorsPage /> },
          { path: 'exams/live', element: <ExamLivePage /> },
          { path: 'exams/live/:section', element: <ExamLivePage /> },
          { path: 'exams/published', element: <ExamPublishedPage /> },
          { path: 'exams/reports', element: <ExamReportsPage /> },
          { path: 'exams/reports/:section', element: <ExamReportsPage /> },
          { path: 'examinations/new', element: <NewExamPage /> },
          { path: 'examinations/:id/edit', element: <EditExamPage /> },
          { path: 'examinations', element: <ExaminationsPage /> },
          { path: 'marks', element: <MarksPage /> },
          { path: 'course-monitoring', element: <CourseMonitoringPage /> },
          { path: 'marks-reports', element: <AcademicMarksReportsPage /> },
          { path: 'marks-records', element: <MarksRecordsPage /> },
          { path: 'publishing', element: <PublishingPage /> },
          { path: 'report-cards', element: <ReportCardV2Page /> },
          { path: 'report-cards/v2', element: <ReportCardV2Page /> },
          { path: 'report-cards/legacy', element: <ReportCardsPage /> },
          { path: 'report-analysis', element: <ReportAnalysisPage /> },
          { path: 'academic-performance', element: <AcademicPerformancePage /> },
          { path: 'performance/proclamation', element: <ProclamationListPage /> },
          { path: 'performance/subject-achievement', element: <SubjectAchievementPage /> },
          { path: 'performance/subject-rankings', element: <SubjectRankingsPage /> },
          { path: 'performance/detailed-marks', element: <DetailedMarksAnalysisPage /> },
          { path: 'nursery/reports', element: <NurseryReportsPage /> },
          { path: 'nursery/settings', element: <OrgWideOnly><NurserySettingsPage /></OrgWideOnly> },
          { path: 'marks-demo', element: <MarksDemoPage /> },
          { path: 'grading-scales', element: <OrgWideOnly><GradingScalePage /></OrgWideOnly> },
          { path: 'academic-dashboard', element: <AcademicDashboardPage /> },
          { path: 'competency', element: <CompetencyPage /> },
          { path: 'mark-corrections', element: <MarkCorrectionsPage /> },
          { path: 'teachers-permission', element: <OrgWideOnly><TeachersPermissionPage /></OrgWideOnly> },
          { path: 'round-roll-call', element: <RoundRollCallPage /> },
          { path: 'assessment-templates', element: <AssessmentTemplatesPage /> },
          { path: 'assessment-templates/new', element: <NewAssessmentTemplatePage /> },
          { path: 'assessment-templates/:id/edit', element: <EditAssessmentTemplatePage /> },
          { path: 'assessments', element: <AssessmentsPage /> },
          { path: 'assessments/:assessmentId', element: <AssessmentDetailPage /> },
          { path: 'mark-entry/:assessmentId', element: <MarkEntryPage /> },
          { path: 'assignments', element: <AssignmentPage /> },
          { path: 'analytics', element: <AnalyticsPage /> },
          { path: 'analytics/report-footer', element: <OrgWideOnly><AcademicReportFooterSettingsPage /></OrgWideOnly> },
          { path: 'graduation', element: <GraduationPage /> },
          { path: 'teacher', element: <TeacherPortalPage /> },
          { path: 'teacher/create-assessment', element: <TeacherCreateAssessmentPage /> },
          { path: 'teacher/mark-entry/:assessmentId', element: <TeacherMarkEntryPage /> },
          { path: 'teacher/analytics/:assessmentId', element: <TeacherAssessmentAnalyticsPage /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

