export type UserRole = 'admin' | 'teacher' | 'student' | 'parent';

export type DeliveryMode = 'in_person' | 'online' | 'hybrid';

export type SessionMode = 'in_person' | 'online';

export type AttendanceStatus =
  | 'present_in_person'
  | 'present_online'
  | 'late'
  | 'absent'
  | 'excused';

export interface SchoolSummary {
  id: number;
  name: string;
  slug: string;
  themeColor: string;
  logoUrl: string | null;
}

export interface UserPublic {
  id: number;
  schoolId: number;
  schoolName: string;
  email: string;
  fullName: string;
  role: UserRole;
  gradeLevel: string | null;
  createdAt: string;
}

export interface LinkedStudentSummary {
  id: number;
  fullName: string;
  email: string;
  gradeLevel: string | null;
}

export interface AuthSessionResponse {
  user: UserPublic;
  school: SchoolSummary;
  children: LinkedStudentSummary[];
}

export interface DemoUserPreview {
  schoolId: number;
  schoolName: string;
  email: string;
  fullName: string;
  role: UserRole;
  gradeLevel: string | null;
  hint: string;
}

export interface UploadedFileRecord {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
}

export interface ClassRecord {
  id: number;
  name: string;
  code: string;
  subject: string;
  gradeLevel: string;
  teacherId: number;
  teacherName: string;
  deliveryMode: DeliveryMode;
  roomNumber: string | null;
  meetingUrl: string | null;
  enrolledCount: number;
}

export interface ScheduleSessionRecord {
  id: number;
  classId: number;
  className: string;
  classCode: string;
  subject: string;
  teacherName: string;
  dayOfWeek: number; // 1 = Monday ... 5 = Friday
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  sessionMode: SessionMode;
  roomNumber: string | null;
  meetingUrl: string | null;
}

export interface LessonRecord {
  id: number;
  classId: number;
  title: string;
  description: string;
  resourceUrl: string | null;
  resourceFileName: string | null;
  videoUrl: string | null;
  publishedAt: string;
}

export interface SubmissionRecord {
  id: number;
  assignmentId: number;
  studentId: number;
  studentName: string;
  content: string;
  attachmentUrl: string | null;
  attachmentFileName: string | null;
  submittedAt: string;
  score: number | null;
  feedback: string | null;
  gradedAt: string | null;
}

export interface AssignmentRecord {
  id: number;
  classId: number;
  className: string;
  title: string;
  instructions: string;
  dueDate: string;
  maxPoints: number;
  createdAt: string;
  mySubmission?: SubmissionRecord | null;
  submissions?: SubmissionRecord[];
}

export interface AttendanceRecord {
  id: number;
  classId: number;
  className: string;
  studentId: number;
  studentName: string;
  sessionDate: string;
  status: AttendanceStatus;
  notes: string | null;
}

export interface AttendanceRosterRow {
  studentId: number;
  studentName: string;
  email: string;
  gradeLevel: string | null;
  status: AttendanceStatus | null;
  notes: string | null;
}

export interface AnnouncementRecord {
  id: number;
  title: string;
  body: string;
  audience: 'all' | 'teachers' | 'students_parents' | 'class';
  classId: number | null;
  className: string | null;
  authorId: number;
  authorName: string;
  authorRole: UserRole;
  createdAt: string;
}

export interface GradeEntry {
  submissionId: number | null;
  assignmentId: number;
  assignmentTitle: string;
  classId: number;
  className: string;
  dueDate: string;
  maxPoints: number;
  score: number | null;
  feedback: string | null;
  submittedAt: string | null;
  gradedAt: string | null;
}

export interface ParentLinkRecord {
  id: number;
  parentId: number;
  parentName: string;
  parentEmail: string;
  studentId: number;
  studentName: string;
  studentEmail: string;
  gradeLevel: string | null;
}

export interface AdminOverview {
  totalStudents: number;
  totalTeachers: number;
  totalParents: number;
  totalClasses: number;
  attendanceSummary: {
    presentInPerson: number;
    presentOnline: number;
    late: number;
    absent: number;
    excused: number;
  };
}
