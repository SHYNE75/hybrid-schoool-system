import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import { createDatabase, type SchoolDb } from '../server/db.js';
import { DEMO_PASSWORD, SAMPLE_SCHOOL_NAME, seedIfEmpty } from '../server/seed.js';

interface TestClient {
  cookie: string;
  request: (method: string, path: string, body?: unknown) => Promise<{ status: number; data: any }>;
  upload: (path: string, fieldName: string, filename: string, content: Buffer, mimeType: string) => Promise<{ status: number; data: any }>;
  raw: (path: string) => Promise<{ status: number; headers: Headers; buffer: Buffer }>;
}

function createHttpClient(baseUrl: string): TestClient {
  const client: TestClient = {
    cookie: '',
    async request(method, reqPath, body) {
      const res = await fetch(`${baseUrl}${reqPath}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(client.cookie ? { Cookie: client.cookie } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        client.cookie = setCookie.split(';')[0];
      }

      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    },
    async upload(reqPath, fieldName, filename, content, mimeType) {
      const form = new FormData();
      form.append(fieldName, new Blob([new Uint8Array(content)], { type: mimeType }), filename);
      const res = await fetch(`${baseUrl}${reqPath}`, {
        method: 'POST',
        headers: client.cookie ? { Cookie: client.cookie } : undefined,
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    },
    async raw(reqPath) {
      const res = await fetch(`${baseUrl}${reqPath}`, {
        headers: client.cookie ? { Cookie: client.cookie } : undefined,
      });
      const buffer = Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, buffer };
    },
  };
  return client;
}

describe('Multi-School Hybrid Platform API & Database', () => {
  let db: SchoolDb;
  let server: http.Server;
  let baseUrl: string;
  let tempUploadDir: string;

  before(async () => {
    db = createDatabase(':memory:');
    seedIfEmpty(db);
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), '.edubridge-test-uploads-'));
    const app = createApp(db, { sessionSecret: 'test-secret', uploadDir: tempUploadDir });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated requests and invalid credentials', async () => {
    const anon = createHttpClient(baseUrl);
    const me = await anon.request('GET', '/api/auth/me');
    assert.equal(me.status, 401);

    const badLogin = await anon.request('POST', '/api/auth/login', {
      email: 'admin@demoacademy.edu',
      password: 'wrong-password',
    });
    assert.equal(badLogin.status, 401);
  });

  it('enforces role permissions and parent-child data isolation', async () => {
    const student = createHttpClient(baseUrl);
    const loginRes = await student.request('POST', '/api/auth/login', {
      email: 'maya.patel@demoacademy.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.role, 'student');
    assert.equal(loginRes.data.school.name, SAMPLE_SCHOOL_NAME);

    const adminOverview = await student.request('GET', '/api/admin/overview');
    assert.equal(adminOverview.status, 403);

    const parentBrooks = createHttpClient(baseUrl);
    const brooksLogin = await parentBrooks.request('POST', '/api/auth/login', {
      email: 'marcus.brooks@demoacademy.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(brooksLogin.status, 200);
    assert.equal(brooksLogin.data.children.length, 1);
    assert.equal(brooksLogin.data.children[0].fullName, 'Noah Brooks');

    const forbiddenGrades = await parentBrooks.request(
      'GET',
      `/api/grades?studentId=${loginRes.data.user.id}`
    );
    assert.equal(forbiddenGrades.status, 403);
  });

  it('allows a new admin to register their school and keeps users/data isolated per school', async () => {
    const sunriseAdmin = createHttpClient(baseUrl);
    const regRes = await sunriseAdmin.request('POST', '/api/auth/register-school', {
      schoolName: 'Sunrise International Academy',
      fullName: 'Grace Okafor',
      email: 'grace@sunrise.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.school.name, 'Sunrise International Academy');
    assert.equal(regRes.data.user.schoolName, 'Sunrise International Academy');
    const sunriseSchoolId = regRes.data.school.id;

    // School appears in public school list for the sign-in page
    const schoolsRes = await createHttpClient(baseUrl).request('GET', '/api/auth/schools');
    assert.equal(schoolsRes.status, 200);
    assert.ok(schoolsRes.data.schools.some((s: any) => s.name === 'Sunrise International Academy'));

    // New school has 0 classes and 0 students initially (isolated from Demo K-12 Academy)
    const overviewRes = await sunriseAdmin.request('GET', '/api/admin/overview');
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.data.totalClasses, 0);
    assert.equal(overviewRes.data.totalStudents, 0);

    // Admin creates a teacher and student in Sunrise International Academy
    const teacherRes = await sunriseAdmin.request('POST', '/api/admin/users', {
      fullName: 'Daniel Lee',
      email: 'daniel@sunrise.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
    });
    assert.equal(teacherRes.status, 201);
    assert.equal(teacherRes.data.user.schoolName, 'Sunrise International Academy');

    // When that teacher signs in, they automatically see Sunrise International Academy
    const teacherClient = createHttpClient(baseUrl);
    const teacherLogin = await teacherClient.request('POST', '/api/auth/login', {
      schoolId: sunriseSchoolId,
      email: 'daniel@sunrise.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(teacherLogin.status, 200);
    assert.equal(teacherLogin.data.user.schoolName, 'Sunrise International Academy');
    assert.equal(teacherLogin.data.school.name, 'Sunrise International Academy');

    // Teacher from Sunrise cannot access Demo K-12 Academy's class #1
    const crossTenantClass = await teacherClient.request('GET', '/api/classes/1');
    assert.equal(crossTenantClass.status, 403);
  });

  it('auto-creates and links parent on student signup and auto-enrolls students by grade level in both directions', async () => {
    const schoolAdmin = createHttpClient(baseUrl);
    const reg = await schoolAdmin.request('POST', '/api/auth/register-school', {
      schoolName: 'Horizon Hybrid School',
      fullName: 'Samuel Cole',
      email: 'samuel@horizon.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(reg.status, 201);
    const schoolId = reg.data.school.id;

    // Create a teacher
    const tRes = await schoolAdmin.request('POST', '/api/admin/users', {
      fullName: 'Hannah Brooks',
      email: 'hannah@horizon.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
    });
    assert.equal(tRes.status, 201);
    const teacherId = tRes.data.user.id;

    // 1. Create a Grade 7 class BEFORE any Grade 7 students exist
    const math7 = await schoolAdmin.request('POST', '/api/admin/classes', {
      name: 'Grade 7 Mathematics',
      code: 'MATH-701',
      subject: 'Mathematics',
      gradeLevel: 'Grade 7',
      teacherId,
      deliveryMode: 'hybrid',
      roomNumber: 'Room 12',
    });
    assert.equal(math7.status, 201);
    assert.equal(math7.data.autoEnrolledCount, 0);

    // 2. Create a Grade 7 student WITH inline new parent details
    const studentRes = await schoolAdmin.request('POST', '/api/admin/users', {
      fullName: 'Liam West',
      email: 'liam@horizon.edu',
      password: DEMO_PASSWORD,
      role: 'student',
      gradeLevel: 'Grade 7',
      parent: {
        mode: 'new',
        fullName: 'Nora West',
        email: 'nora@horizon.edu',
        password: DEMO_PASSWORD,
      },
    });
    assert.equal(studentRes.status, 201);
    assert.equal(studentRes.data.autoEnrolledCount, 1);
    assert.equal(studentRes.data.linkedParent.fullName, 'Nora West');
    const parentId = studentRes.data.linkedParent.id;

    // 3. Create a SECOND Grade 7 class AFTER Liam already exists -> Liam is auto-enrolled!
    const sci7 = await schoolAdmin.request('POST', '/api/admin/classes', {
      name: 'Grade 7 Science',
      code: 'SCI-701',
      subject: 'Science',
      gradeLevel: 'Grade 7',
      teacherId,
      deliveryMode: 'in_person',
      roomNumber: 'Lab 2',
    });
    assert.equal(sci7.status, 201);
    assert.equal(sci7.data.autoEnrolledCount, 1);

    // 4. Create a sibling (Grade 5) linked to existing parent Nora West
    const siblingRes = await schoolAdmin.request('POST', '/api/admin/users', {
      fullName: 'Chloe West',
      email: 'chloe@horizon.edu',
      password: DEMO_PASSWORD,
      role: 'student',
      gradeLevel: 'Grade 5',
      parent: {
        mode: 'existing',
        parentId,
      },
    });
    assert.equal(siblingRes.status, 201);
    assert.equal(siblingRes.data.linkedParent.id, parentId);

    // Parent logs in and sees both children and Liam's 2 auto-enrolled Grade 7 classes
    const parentClient = createHttpClient(baseUrl);
    const pLogin = await parentClient.request('POST', '/api/auth/login', {
      schoolId,
      email: 'nora@horizon.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(pLogin.status, 200);
    assert.equal(pLogin.data.children.length, 2);

    const liamClasses = await parentClient.request(
      'GET',
      `/api/classes?studentId=${studentRes.data.user.id}`
    );
    assert.equal(liamClasses.status, 200);
    assert.equal(liamClasses.data.classes.length, 2);
  });

  it('supports admin user/class/schedule setup, hybrid attendance, and homework grading end-to-end', async () => {
    const admin = createHttpClient(baseUrl);
    await admin.request('POST', '/api/auth/login', {
      email: 'admin@demoacademy.edu',
      password: DEMO_PASSWORD,
    });

    const newStudentRes = await admin.request('POST', '/api/admin/users', {
      fullName: 'Ava Nguyen',
      email: 'ava.nguyen@demoacademy.edu',
      password: DEMO_PASSWORD,
      role: 'student',
      gradeLevel: 'Grade 8',
    });
    assert.equal(newStudentRes.status, 201);
    const avaId = newStudentRes.data.user.id;

    const newParentRes = await admin.request('POST', '/api/admin/users', {
      fullName: 'Linh Nguyen',
      email: 'linh.nguyen@demoacademy.edu',
      password: DEMO_PASSWORD,
      role: 'parent',
    });
    assert.equal(newParentRes.status, 201);
    const linhId = newParentRes.data.user.id;

    const linkRes = await admin.request('POST', '/api/admin/parent-links', {
      parentId: linhId,
      studentId: avaId,
    });
    assert.equal(linkRes.status, 201);

    const teachersRes = await admin.request('GET', '/api/admin/users?role=teacher');
    const rivera = teachersRes.data.users.find((u: any) => u.email === 'ms.rivera@demoacademy.edu');
    assert.ok(rivera);

    const clsRes = await admin.request('POST', '/api/admin/classes', {
      name: 'Robotics & Coding Lab',
      code: 'TECH-805',
      subject: 'Technology',
      gradeLevel: 'Grade 8',
      teacherId: rivera.id,
      deliveryMode: 'hybrid',
      roomNumber: 'Maker Lab 1',
      meetingUrl: 'https://meet.example.edu/tech-805',
    });
    assert.equal(clsRes.status, 201);
    assert.ok(clsRes.data.autoEnrolledCount >= 1);
    const classId = clsRes.data.id;

    const schedRes = await admin.request('POST', '/api/admin/schedules', {
      classId,
      dayOfWeek: 4,
      startTime: '14:00',
      endTime: '15:00',
      sessionMode: 'online',
    });
    assert.equal(schedRes.status, 201);

    const teacher = createHttpClient(baseUrl);
    await teacher.request('POST', '/api/auth/login', {
      email: 'ms.rivera@demoacademy.edu',
      password: DEMO_PASSWORD,
    });

    const attRes = await teacher.request('POST', `/api/classes/${classId}/attendance`, {
      sessionDate: '2026-12-11',
      entries: [{ studentId: avaId, status: 'present_online', notes: 'Joined on time' }],
    });
    assert.equal(attRes.status, 200);

    const assignRes = await teacher.request('POST', `/api/classes/${classId}/assignments`, {
      title: 'Sensor Logic Worksheet',
      instructions: 'Explain how an ultrasonic sensor measures distance.',
      dueDate: '2026-12-21',
      maxPoints: 50,
    });
    assert.equal(assignRes.status, 201);
    const assignmentId = assignRes.data.id;

    const ava = createHttpClient(baseUrl);
    await ava.request('POST', '/api/auth/login', {
      email: 'ava.nguyen@demoacademy.edu',
      password: DEMO_PASSWORD,
    });

    const subRes = await ava.request('POST', `/api/assignments/${assignmentId}/submit`, {
      content: 'It emits sound waves and measures echo travel time.',
    });
    assert.equal(subRes.status, 201);
    const submissionId = subRes.data.id;

    const gradeRes = await teacher.request('POST', `/api/submissions/${submissionId}/grade`, {
      score: 49,
      feedback: 'Spot on explanation!',
    });
    assert.equal(gradeRes.status, 200);

    const parent = createHttpClient(baseUrl);
    const pLogin = await parent.request('POST', '/api/auth/login', {
      email: 'linh.nguyen@demoacademy.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(pLogin.status, 200);
    assert.equal(pLogin.data.children[0].id, avaId);

    const pAttendance = await parent.request('GET', `/api/attendance/summary?studentId=${avaId}`);
    assert.equal(pAttendance.status, 200);
    assert.equal(pAttendance.data.records[0].status, 'present_online');

    const pGrades = await parent.request('GET', `/api/grades?studentId=${avaId}`);
    assert.equal(pGrades.status, 200);
    assert.equal(pGrades.data.grades[0].score, 49);
    assert.equal(pGrades.data.grades[0].feedback, 'Spot on explanation!');
  });

  it('supports school branding/logo upload, direct file uploads with tenant isolation, edit/delete, password change, and demo toggle', async () => {
    const admin = createHttpClient(baseUrl);
    const reg = await admin.request('POST', '/api/auth/register-school', {
      schoolName: 'Emerald Crest Academy',
      themeColor: '#059669',
      fullName: 'Victor Hale',
      email: 'victor@emerald.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(reg.status, 201);
    const schoolId = reg.data.school.id;

    // Update school name & theme color
    const brandPatch = await admin.request('PATCH', '/api/admin/school', {
      name: 'Emerald Crest Prep',
      themeColor: '#0284c7',
    });
    assert.equal(brandPatch.status, 200);
    assert.equal(brandPatch.data.school.name, 'Emerald Crest Prep');
    assert.equal(brandPatch.data.school.themeColor, '#0284c7');

    // Upload custom PNG school logo
    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const logoRes = await admin.upload('/api/admin/school/logo', 'logo', 'crest.png', pngBytes, 'image/png');
    assert.equal(logoRes.status, 200);
    assert.ok(logoRes.data.school.logoUrl);

    const publicLogo = await createHttpClient(baseUrl).raw(logoRes.data.school.logoUrl);
    assert.equal(publicLogo.status, 200);
    assert.equal(publicLogo.buffer.length, pngBytes.length);

    // Create teacher & student, edit user, create & edit class, upload lesson + homework files
    const tRes = await admin.request('POST', '/api/admin/users', {
      fullName: 'Paula Diaz',
      email: 'paula@emerald.edu',
      password: DEMO_PASSWORD,
      role: 'teacher',
    });
    assert.equal(tRes.status, 201);
    const teacherId = tRes.data.user.id;

    const editUserRes = await admin.request('PATCH', `/api/admin/users/${teacherId}`, {
      fullName: 'Paula Diaz-Mendez',
    });
    assert.equal(editUserRes.status, 200);
    assert.equal(editUserRes.data.user.fullName, 'Paula Diaz-Mendez');

    const sRes = await admin.request('POST', '/api/admin/users', {
      fullName: 'Ethan Park',
      email: 'ethan@emerald.edu',
      password: DEMO_PASSWORD,
      role: 'student',
      gradeLevel: 'Grade 6',
      parent: { mode: 'none' },
    });
    assert.equal(sRes.status, 201);

    const clsRes = await admin.request('POST', '/api/admin/classes', {
      name: 'World Geography',
      code: 'GEO-601',
      subject: 'Geography',
      gradeLevel: 'Grade 6',
      teacherId,
      deliveryMode: 'hybrid',
      roomNumber: 'Room 101',
    });
    assert.equal(clsRes.status, 201);
    const classId = clsRes.data.id;

    const editCls = await admin.request('PATCH', `/api/admin/classes/${classId}`, {
      name: 'World Geography Honors',
    });
    assert.equal(editCls.status, 200);

    // Teacher uploads PDF file & creates + edits lesson
    const teacher = createHttpClient(baseUrl);
    await teacher.request('POST', '/api/auth/login', {
      schoolId,
      email: 'paula@emerald.edu',
      password: DEMO_PASSWORD,
    });

    const pdfBytes = Buffer.from('%PDF-1.4\n%Demo lesson handout');
    const upLessonFile = await teacher.upload('/api/uploads', 'file', 'maps-guide.pdf', pdfBytes, 'application/pdf');
    assert.equal(upLessonFile.status, 201);
    const lessonFileUrl = upLessonFile.data.file.url;

    const lessonRes = await teacher.request('POST', `/api/classes/${classId}/lessons`, {
      title: 'Continents & Oceans',
      description: 'Read the uploaded PDF map.',
      resourceUrl: lessonFileUrl,
      resourceFileName: upLessonFile.data.file.originalName,
    });
    assert.equal(lessonRes.status, 201);
    const lessonId = lessonRes.data.id;

    const patchLesson = await teacher.request('PATCH', `/api/lessons/${lessonId}`, {
      title: 'Continents & Oceans (Updated)',
    });
    assert.equal(patchLesson.status, 200);

    // Student in same school downloads file; user in Demo K-12 Academy is blocked (403)
    const student = createHttpClient(baseUrl);
    await student.request('POST', '/api/auth/login', {
      schoolId,
      email: 'ethan@emerald.edu',
      password: DEMO_PASSWORD,
    });
    const downloaded = await student.raw(lessonFileUrl);
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.buffer.toString(), pdfBytes.toString());

    const outsider = createHttpClient(baseUrl);
    await outsider.request('POST', '/api/auth/login', {
      email: 'maya.patel@demoacademy.edu',
      password: DEMO_PASSWORD,
    });
    const blockedDownload = await outsider.raw(lessonFileUrl);
    assert.equal(blockedDownload.status, 403);

    // Teacher creates, edits, and deletes an assignment; student submits with uploaded file
    const assignRes = await teacher.request('POST', `/api/classes/${classId}/assignments`, {
      title: 'Map Sketch',
      instructions: 'Upload your map file.',
      dueDate: '2026-12-30',
      maxPoints: 20,
    });
    assert.equal(assignRes.status, 201);
    const assignId = assignRes.data.id;

    const hwUp = await student.upload(
      '/api/uploads',
      'file',
      'ethan-map.txt',
      Buffer.from('My continent notes'),
      'text/plain'
    );
    assert.equal(hwUp.status, 201);

    const subRes = await student.request('POST', `/api/assignments/${assignId}/submit`, {
      content: 'Uploaded my continent notes.',
      attachmentUrl: hwUp.data.file.url,
      attachmentFileName: hwUp.data.file.originalName,
    });
    assert.equal(subRes.status, 201);

    // Change password works and blocks old password
    const badPw = await student.request('POST', '/api/auth/change-password', {
      currentPassword: 'wrong',
      newPassword: 'newpassword123',
    });
    assert.equal(badPw.status, 401);

    const okPw = await student.request('POST', '/api/auth/change-password', {
      currentPassword: DEMO_PASSWORD,
      newPassword: 'newpassword123',
    });
    assert.equal(okPw.status, 200);

    const oldLogin = await createHttpClient(baseUrl).request('POST', '/api/auth/login', {
      schoolId,
      email: 'ethan@emerald.edu',
      password: DEMO_PASSWORD,
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await createHttpClient(baseUrl).request('POST', '/api/auth/login', {
      schoolId,
      email: 'ethan@emerald.edu',
      password: 'newpassword123',
    });
    assert.equal(newLogin.status, 200);

    // Delete lesson, assignment, and class cleanly
    assert.equal((await teacher.request('DELETE', `/api/lessons/${lessonId}`)).status, 200);
    assert.equal((await teacher.request('DELETE', `/api/assignments/${assignId}`)).status, 200);
    assert.equal((await admin.request('DELETE', `/api/admin/classes/${classId}`)).status, 200);
    assert.equal((await admin.request('DELETE', `/api/admin/users/${teacherId}`)).status, 200);

    // Demo login toggle respects ENABLE_DEMO_LOGIN=false
    const prevFlag = process.env.ENABLE_DEMO_LOGIN;
    process.env.ENABLE_DEMO_LOGIN = 'false';
    try {
      const demoRes = await createHttpClient(baseUrl).request('GET', '/api/auth/demo-users');
      assert.equal(demoRes.status, 200);
      assert.equal(demoRes.data.enabled, false);
      assert.equal(demoRes.data.users.length, 0);

      const schoolsHiddenDemo = await createHttpClient(baseUrl).request('GET', '/api/auth/schools');
      assert.equal(schoolsHiddenDemo.status, 200);
      assert.ok(!schoolsHiddenDemo.data.schools.some((s: any) => s.name === SAMPLE_SCHOOL_NAME));
    } finally {
      if (prevFlag === undefined) {
        delete process.env.ENABLE_DEMO_LOGIN;
      } else {
        process.env.ENABLE_DEMO_LOGIN = prevFlag;
      }
    }
  });
});
