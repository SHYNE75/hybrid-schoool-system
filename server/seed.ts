import { hashPassword } from './auth.js';
import type { SchoolDb } from './db.js';

export const DEMO_PASSWORD = 'demo1234';
export const SAMPLE_SCHOOL_NAME = 'Demo K-12 Academy';

/**
 * Populates a sample school ("Demo K-12 Academy") if it does not already exist so users can preview the platform.
 */
export function seedIfEmpty(db: SchoolDb): void {
  const existing = db
    .prepare('SELECT id FROM schools WHERE name = ?')
    .get(SAMPLE_SCHOOL_NAME) as { id: number } | undefined;
  if (existing) return;

  const schoolId = Number(
    db
      .prepare('INSERT INTO schools (name, slug) VALUES (?, ?)')
      .run(SAMPLE_SCHOOL_NAME, 'demo-k12-academy').lastInsertRowid
  );

  const passwordHash = hashPassword(DEMO_PASSWORD);
  const insertUser = db.prepare(
    'INSERT INTO users (school_id, email, password_hash, full_name, role, grade_level) VALUES (?, ?, ?, ?, ?, ?)'
  );

  // Admin & Teachers
  const adminId = Number(
    insertUser.run(schoolId, 'admin@demoacademy.edu', passwordHash, 'Principal Elena Vance', 'admin', null)
      .lastInsertRowid
  );
  const teacherRiveraId = Number(
    insertUser.run(schoolId, 'ms.rivera@demoacademy.edu', passwordHash, 'Sofia Rivera', 'teacher', null)
      .lastInsertRowid
  );
  const teacherChenId = Number(
    insertUser.run(schoolId, 'mr.chen@demoacademy.edu', passwordHash, 'David Chen', 'teacher', null)
      .lastInsertRowid
  );

  // Students
  const mayaId = Number(
    insertUser.run(schoolId, 'maya.patel@demoacademy.edu', passwordHash, 'Maya Patel', 'student', 'Grade 8')
      .lastInsertRowid
  );
  const leoId = Number(
    insertUser.run(schoolId, 'leo.patel@demoacademy.edu', passwordHash, 'Leo Patel', 'student', 'Grade 5')
      .lastInsertRowid
  );
  const noahId = Number(
    insertUser.run(schoolId, 'noah.brooks@demoacademy.edu', passwordHash, 'Noah Brooks', 'student', 'Grade 8')
      .lastInsertRowid
  );
  const zoeId = Number(
    insertUser.run(schoolId, 'zoe.kim@demoacademy.edu', passwordHash, 'Zoe Kim', 'student', 'Grade 10')
      .lastInsertRowid
  );

  // Parents
  const parentPatelId = Number(
    insertUser.run(schoolId, 'priya.patel@demoacademy.edu', passwordHash, 'Priya Patel', 'parent', null)
      .lastInsertRowid
  );
  const parentBrooksId = Number(
    insertUser.run(schoolId, 'marcus.brooks@demoacademy.edu', passwordHash, 'Marcus Brooks', 'parent', null)
      .lastInsertRowid
  );

  // Parent-Student Links
  const insertLink = db.prepare('INSERT INTO parent_links (parent_id, student_id) VALUES (?, ?)');
  insertLink.run(parentPatelId, mayaId);
  insertLink.run(parentPatelId, leoId);
  insertLink.run(parentBrooksId, noahId);

  // Classes (covering Hybrid, In-Person, and Online modes)
  const insertClass = db.prepare(
    `INSERT INTO classes (school_id, name, code, subject, grade_level, teacher_id, delivery_mode, room_number, meeting_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const math8Id = Number(
    insertClass.run(
      schoolId,
      'Algebra & Pre-Calculus Prep',
      'MATH-801',
      'Mathematics',
      'Grade 8',
      teacherRiveraId,
      'hybrid',
      'Room 204',
      'https://meet.example.edu/math-801'
    ).lastInsertRowid
  );
  const science8Id = Number(
    insertClass.run(
      schoolId,
      'Physical Science Lab',
      'SCI-802',
      'Science',
      'Grade 8',
      teacherRiveraId,
      'in_person',
      'Lab B',
      null
    ).lastInsertRowid
  );
  const english5Id = Number(
    insertClass.run(
      schoolId,
      'Reading & Creative Writing',
      'ENG-501',
      'English',
      'Grade 5',
      teacherChenId,
      'hybrid',
      'Room 108',
      'https://meet.example.edu/eng-501'
    ).lastInsertRowid
  );
  const history10Id = Number(
    insertClass.run(
      schoolId,
      'Modern World History Seminar',
      'HIST-1001',
      'History',
      'Grade 10',
      teacherChenId,
      'online',
      null,
      'https://meet.example.edu/hist-1001'
    ).lastInsertRowid
  );

  // Enrollments
  const insertEnrollment = db.prepare('INSERT INTO enrollments (class_id, student_id) VALUES (?, ?)');
  insertEnrollment.run(math8Id, mayaId);
  insertEnrollment.run(math8Id, noahId);
  insertEnrollment.run(science8Id, mayaId);
  insertEnrollment.run(science8Id, noahId);
  insertEnrollment.run(english5Id, leoId);
  insertEnrollment.run(history10Id, zoeId);
  insertEnrollment.run(history10Id, mayaId);

  // Weekly Schedule Sessions
  const insertSchedule = db.prepare(
    `INSERT INTO schedule_sessions (class_id, day_of_week, start_time, end_time, session_mode, room_override, meeting_url_override)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertSchedule.run(math8Id, 1, '09:00', '09:50', 'in_person', null, null);
  insertSchedule.run(math8Id, 3, '09:00', '09:50', 'in_person', null, null);
  insertSchedule.run(math8Id, 5, '09:00', '09:50', 'online', null, null);
  insertSchedule.run(science8Id, 2, '10:15', '11:15', 'in_person', null, null);
  insertSchedule.run(science8Id, 4, '10:15', '11:15', 'in_person', null, null);
  insertSchedule.run(english5Id, 1, '10:00', '10:50', 'in_person', null, null);
  insertSchedule.run(english5Id, 2, '10:00', '10:50', 'online', null, null);
  insertSchedule.run(english5Id, 4, '10:00', '10:50', 'in_person', null, null);
  insertSchedule.run(history10Id, 3, '13:00', '14:00', 'online', null, null);
  insertSchedule.run(history10Id, 5, '13:00', '14:00', 'online', null, null);

  // Digital Lessons
  const insertLesson = db.prepare(
    `INSERT INTO lessons (class_id, title, description, resource_url, video_url)
     VALUES (?, ?, ?, ?, ?)`
  );
  insertLesson.run(
    math8Id,
    'Unit 4: Linear Equations & Slope',
    'Review the slope-intercept form y = mx + b and complete the 5 warm-up problems before Friday online check-in.',
    'https://docs.example.edu/math-unit4-notes.pdf',
    'https://meet.example.edu/math-801-recording'
  );
  insertLesson.run(
    science8Id,
    'Lab Safety & Chemical Reactions',
    'Read the lab procedure handout and bring safety goggles for Tuesday in-person lab.',
    'https://docs.example.edu/lab-safety-guide.pdf',
    null
  );
  insertLesson.run(
    english5Id,
    'Story Structure & Character Voice',
    'Explore how dialogue reveals character personality. Join Tuesday online workshop for live peer reading.',
    'https://docs.example.edu/story-arc-worksheet.pdf',
    'https://meet.example.edu/eng-501'
  );
  insertLesson.run(
    history10Id,
    'Primary Sources: Industrial Revolution',
    'Compare factory worker diaries and parliamentary reports ahead of our online seminar discussion.',
    'https://docs.example.edu/industrial-sources.pdf',
    'https://meet.example.edu/hist-1001'
  );

  // Assignments
  const insertAssignment = db.prepare(
    `INSERT INTO assignments (class_id, title, instructions, due_date, max_points)
     VALUES (?, ?, ?, ?, ?)`
  );
  const mathHwId = Number(
    insertAssignment.run(
      math8Id,
      'Graphing Linear Equations Practice',
      'Solve problems 1-8 from the Unit 4 packet and explain how you found the y-intercept for #7.',
      '2026-12-18',
      100
    ).lastInsertRowid
  );
  const scienceHwId = Number(
    insertAssignment.run(
      science8Id,
      'Reaction Observation Sheet',
      'Record color, temperature change, and gas formation from Tuesday lab.',
      '2026-12-19',
      50
    ).lastInsertRowid
  );
  const englishHwId = Number(
    insertAssignment.run(
      english5Id,
      'Short Story Opening Paragraph',
      'Write a 150-word opening scene introducing your main character and setting.',
      '2026-12-17',
      50
    ).lastInsertRowid
  );
  insertAssignment.run(
    history10Id,
    'Primary Source Analysis Response',
    'Write a 2-paragraph analysis comparing the two assigned readings.',
    '2026-12-20',
    100
  );

  // Submissions & Sample Grades
  const insertSubmission = db.prepare(
    `INSERT INTO submissions (assignment_id, student_id, content, attachment_url, score, feedback, graded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertSubmission.run(
    mathHwId,
    mayaId,
    'Completed all 8 problems. For #7, setting x = 0 gave y = -4, so the y-intercept is (0, -4).',
    'https://drive.example.edu/maya-unit4.pdf',
    95,
    'Clear step-by-step reasoning and accurate graphs!',
    '2026-12-10 15:30:00'
  );
  insertSubmission.run(
    mathHwId,
    noahId,
    'Finished problems 1-8 and uploaded my graph paper scan.',
    'https://drive.example.edu/noah-unit4.pdf',
    null,
    null,
    null
  );
  insertSubmission.run(
    scienceHwId,
    mayaId,
    'Observed fizzing and temperature rise of 4 degrees C in beaker B.',
    null,
    48,
    'Great detail on the temperature measurements.',
    '2026-12-10 16:00:00'
  );
  insertSubmission.run(
    englishHwId,
    leoId,
    'Rain tapped against the lighthouse window as Milo unfolded the faded map from his grandfather.',
    null,
    47,
    'Awesome imagery right from the first sentence!',
    '2026-12-10 14:20:00'
  );

  // Attendance Records
  const insertAttendance = db.prepare(
    `INSERT INTO attendance (class_id, student_id, session_date, status, notes, marked_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insertAttendance.run(math8Id, mayaId, '2026-12-09', 'present_in_person', null, teacherRiveraId);
  insertAttendance.run(math8Id, noahId, '2026-12-09', 'present_online', 'Joined via home link (mild cold)', teacherRiveraId);
  insertAttendance.run(math8Id, mayaId, '2026-12-11', 'present_online', 'Friday virtual session', teacherRiveraId);
  insertAttendance.run(math8Id, noahId, '2026-12-11', 'late', 'Joined 7 minutes after bell', teacherRiveraId);
  insertAttendance.run(science8Id, mayaId, '2026-12-10', 'present_in_person', null, teacherRiveraId);
  insertAttendance.run(english5Id, leoId, '2026-12-10', 'present_in_person', null, teacherChenId);
  insertAttendance.run(history10Id, zoeId, '2026-12-09', 'present_online', null, teacherChenId);

  // Announcements
  const insertAnnouncement = db.prepare(
    `INSERT INTO announcements (school_id, title, body, audience, class_id, author_id)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insertAnnouncement.run(
    schoolId,
    'Winter Hybrid Schedule Reminder',
    'Fridays remain online-first for Grade 8 Math and Grade 10 History. Campus study rooms stay open 8:30 AM - 3:30 PM for students who need quiet Wi-Fi.',
    'all',
    null,
    adminId
  );
  insertAnnouncement.run(
    schoolId,
    'Friday Online Math Office Hours',
    'Join the Algebra room 15 minutes early this Friday if you want extra help with slope-intercept graphing.',
    'class',
    math8Id,
    teacherRiveraId
  );
  insertAnnouncement.run(
    schoolId,
    'Parent-Teacher Hybrid Conferences Next Week',
    'Parents can book either an in-person campus slot or a 15-minute video slot through the front office.',
    'students_parents',
    null,
    adminId
  );
}
