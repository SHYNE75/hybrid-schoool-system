import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  GraduationCap,
  ImagePlus,
  Link2,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminOverview,
  ClassRecord,
  DeliveryMode,
  ParentLinkRecord,
  ScheduleSessionRecord,
  SchoolSummary,
  SessionMode,
  UserPublic,
  UserRole,
} from '../../../shared/types';
import { api } from '../api';
import { DAY_NAMES, DeliveryModeBadge, RoleBadge, SchoolLogoBadge, THEME_PRESETS } from './badges';

const GRADE_LEVELS = [
  'Kindergarten',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
];

interface AdminPortalProps {
  currentUserId: number;
  school: SchoolSummary;
  classes: ClassRecord[];
  sessions: ScheduleSessionRecord[];
  onDataChanged: () => Promise<void>;
  onSchoolUpdated: (school: SchoolSummary) => void;
}

export function AdminPortal({
  currentUserId,
  school,
  classes,
  sessions,
  onDataChanged,
  onSchoolUpdated,
}: AdminPortalProps) {
  const [section, setSection] = useState<'overview' | 'people' | 'academics' | 'branding'>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [parentLinks, setParentLinks] = useState<ParentLinkRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add user form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('demo1234');
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [newGrade, setNewGrade] = useState('Grade 8');

  // Edit user state
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserGrade, setEditUserGrade] = useState('Grade 8');
  const [editUserPassword, setEditUserPassword] = useState('');

  // Inline parent details when creating a student
  const [parentMode, setParentMode] = useState<'new' | 'existing' | 'none'>('new');
  const [existingParentId, setExistingParentId] = useState<number>(0);
  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentPassword, setParentPassword] = useState('demo1234');

  // Optional quick link form
  const [linkParentId, setLinkParentId] = useState<number>(0);
  const [linkStudentId, setLinkStudentId] = useState<number>(0);

  // Create class form
  const [clsName, setClsName] = useState('');
  const [clsCode, setClsCode] = useState('');
  const [clsSubject, setClsSubject] = useState('');
  const [clsGrade, setClsGrade] = useState('Grade 8');
  const [clsTeacherId, setClsTeacherId] = useState<number>(0);
  const [clsMode, setClsMode] = useState<DeliveryMode>('hybrid');
  const [clsRoom, setClsRoom] = useState('');
  const [clsMeeting, setClsMeeting] = useState('');

  // Edit class state
  const [editingClass, setEditingClass] = useState<ClassRecord | null>(null);
  const [editClsName, setEditClsName] = useState('');
  const [editClsCode, setEditClsCode] = useState('');
  const [editClsSubject, setEditClsSubject] = useState('');
  const [editClsGrade, setEditClsGrade] = useState('Grade 8');
  const [editClsTeacherId, setEditClsTeacherId] = useState<number>(0);
  const [editClsMode, setEditClsMode] = useState<DeliveryMode>('hybrid');
  const [editClsRoom, setEditClsRoom] = useState('');
  const [editClsMeeting, setEditClsMeeting] = useState('');

  // Add schedule session form
  const [schedClassId, setSchedClassId] = useState<number>(0);
  const [schedDay, setSchedDay] = useState<number>(1);
  const [schedStart, setSchedStart] = useState('11:00');
  const [schedEnd, setSchedEnd] = useState('11:50');
  const [schedMode, setSchedMode] = useState<SessionMode>('online');

  // School branding form
  const [brandName, setBrandName] = useState(school.name);
  const [brandColor, setBrandColor] = useState(school.themeColor);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    setBrandName(school.name);
    setBrandColor(school.themeColor);
  }, [school]);

  async function loadAdminData() {
    try {
      const [ov, usr, links] = await Promise.all([
        api.get<AdminOverview>('/api/admin/overview'),
        api.get<{ users: UserPublic[] }>('/api/admin/users'),
        api.get<{ links: ParentLinkRecord[] }>('/api/admin/parent-links'),
      ]);
      setOverview(ov);
      setUsers(usr.users);
      setParentLinks(links.links);

      const teachers = usr.users.filter((u) => u.role === 'teacher');
      const students = usr.users.filter((u) => u.role === 'student');
      const parents = usr.users.filter((u) => u.role === 'parent');

      if (!clsTeacherId && teachers[0]) setClsTeacherId(teachers[0].id);
      if (!existingParentId && parents[0]) setExistingParentId(parents[0].id);
      if (!linkParentId && parents[0]) setLinkParentId(parents[0].id);
      if (!linkStudentId && students[0]) setLinkStudentId(students[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    }
  }

  useEffect(() => {
    void loadAdminData();
  }, []);

  useEffect(() => {
    if (classes[0] && !schedClassId) {
      setSchedClassId(classes[0].id);
    }
  }, [classes, schedClassId]);

  const teachers = users.filter((u) => u.role === 'teacher');
  const students = users.filter((u) => u.role === 'student');
  const parents = users.filter((u) => u.role === 'parent');

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const payload: Record<string, unknown> = {
      fullName: newName,
      email: newEmail,
      password: newPassword,
      role: newRole,
      gradeLevel: newRole === 'student' ? newGrade : null,
    };

    if (newRole === 'student' && parentMode !== 'none') {
      payload.parent =
        parentMode === 'existing'
          ? { mode: 'existing', parentId: existingParentId }
          : {
              mode: 'new',
              fullName: parentName,
              email: parentEmail,
              password: parentPassword,
            };
    }

    try {
      const res = await api.post<{
        user: UserPublic;
        linkedParent: UserPublic | null;
        autoEnrolledCount: number;
      }>('/api/admin/users', payload);

      setNewName('');
      setNewEmail('');
      setParentName('');
      setParentEmail('');

      if (newRole === 'student') {
        const parts = [`Student "${res.user.fullName}" (${res.user.gradeLevel}) created`];
        if (res.linkedParent) {
          parts.push(`linked to parent "${res.linkedParent.fullName}"`);
        }
        parts.push(`auto-assigned to ${res.autoEnrolledCount} ${res.user.gradeLevel} class(es)`);
        setNotice(`${parts.join(', ')}.`);
      } else {
        setNotice(`Account "${res.user.fullName}" created.`);
      }

      await Promise.all([loadAdminData(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create account');
    }
  }

  function startEditUser(u: UserPublic) {
    setEditingUser(u);
    setEditUserName(u.fullName);
    setEditUserEmail(u.email);
    setEditUserGrade(u.gradeLevel ?? 'Grade 8');
    setEditUserPassword('');
  }

  async function handleSaveUserEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/api/admin/users/${editingUser.id}`, {
        fullName: editUserName,
        email: editUserEmail,
        gradeLevel: editingUser.role === 'student' ? editUserGrade : null,
        password: editUserPassword || undefined,
      });
      setEditingUser(null);
      setNotice('User account updated.');
      await Promise.all([loadAdminData(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    }
  }

  async function handleDeleteUser(u: UserPublic) {
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/api/admin/users/${u.id}`);
      if (editingUser?.id === u.id) setEditingUser(null);
      setNotice(`Removed account "${u.fullName}".`);
      await Promise.all([loadAdminData(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove user');
    }
  }

  async function handleLinkParent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.post('/api/admin/parent-links', {
        parentId: linkParentId,
        studentId: linkStudentId,
      });
      setNotice('Parent linked to student.');
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link parent');
    }
  }

  async function handleDeleteParentLink(id: number) {
    setError(null);
    try {
      await api.delete(`/api/admin/parent-links/${id}`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove link');
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ id: number; autoEnrolledCount: number }>('/api/admin/classes', {
        name: clsName,
        code: clsCode,
        subject: clsSubject,
        gradeLevel: clsGrade,
        teacherId: clsTeacherId,
        deliveryMode: clsMode,
        roomNumber: clsRoom,
        meetingUrl: clsMeeting,
      });
      const createdGrade = clsGrade;
      const createdName = clsName;
      setClsName('');
      setClsCode('');
      setClsSubject('');
      setClsRoom('');
      setClsMeeting('');
      setNotice(
        `Class "${createdName}" created and automatically assigned to ${res.autoEnrolledCount} ${createdGrade} student(s).`
      );
      await Promise.all([loadAdminData(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create class');
    }
  }

  function startEditClass(c: ClassRecord) {
    setEditingClass(c);
    setEditClsName(c.name);
    setEditClsCode(c.code);
    setEditClsSubject(c.subject);
    setEditClsGrade(c.gradeLevel);
    setEditClsTeacherId(c.teacherId);
    setEditClsMode(c.deliveryMode);
    setEditClsRoom(c.roomNumber ?? '');
    setEditClsMeeting(c.meetingUrl ?? '');
  }

  async function handleSaveClassEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClass) return;
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/api/admin/classes/${editingClass.id}`, {
        name: editClsName,
        code: editClsCode,
        subject: editClsSubject,
        gradeLevel: editClsGrade,
        teacherId: editClsTeacherId,
        deliveryMode: editClsMode,
        roomNumber: editClsRoom,
        meetingUrl: editClsMeeting,
      });
      setEditingClass(null);
      setNotice('Class updated.');
      await Promise.all([loadAdminData(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update class');
    }
  }

  async function handleDeleteClass(c: ClassRecord) {
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/api/admin/classes/${c.id}`);
      if (editingClass?.id === c.id) setEditingClass(null);
      setNotice(`Deleted class "${c.name}".`);
      await Promise.all([loadAdminData(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete class');
    }
  }

  async function handleAddSchedule(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.post('/api/admin/schedules', {
        classId: schedClassId,
        dayOfWeek: schedDay,
        startTime: schedStart,
        endTime: schedEnd,
        sessionMode: schedMode,
      });
      setNotice('Schedule session added.');
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add schedule session');
    }
  }

  async function handleDeleteSchedule(id: number) {
    setError(null);
    try {
      await api.delete(`/api/admin/schedules/${id}`);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete schedule session');
    }
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.patch<{ school: SchoolSummary }>('/api/admin/school', {
        name: brandName,
        themeColor: brandColor,
      });
      onSchoolUpdated(res.school);
      setNotice('School name and theme color saved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update school branding');
    }
  }

  async function handleUploadLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('logo', file);
      const res = await api.upload<{ school: SchoolSummary }>('/api/admin/school/logo', formData);
      onSchoolUpdated(res.school);
      setNotice('Custom school logo uploaded!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  }

  async function handleRemoveLogo() {
    setError(null);
    setNotice(null);
    try {
      const res = await api.delete<{ school: SchoolSummary }>('/api/admin/school/logo');
      onSchoolUpdated(res.school);
      setNotice('School logo removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove logo');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{school.name} — Administration</h2>
          <p className="text-xs text-slate-500">
            Accounts, classes, schedules, and branding here belong exclusively to {school.name}.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'people', label: 'People & Families' },
            { id: 'academics', label: 'Classes & Schedules' },
            { id: 'branding', label: 'School Branding' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id as 'overview' | 'people' | 'academics' | 'branding')}
              style={section === item.id ? { backgroundColor: school.themeColor } : undefined}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                section === item.id ? 'text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {section === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Students</div>
              <div className="mt-1 text-3xl font-bold text-slate-900">{overview.totalStudents}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Teachers</div>
              <div className="mt-1 text-3xl font-bold text-slate-900">{overview.totalTeachers}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Parents / Guardians</div>
              <div className="mt-1 text-3xl font-bold text-slate-900">{overview.totalParents}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Active Classes</div>
              <div className="mt-1 text-3xl font-bold text-slate-900">{overview.totalClasses}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-base font-bold text-slate-900">
              Recorded Hybrid Attendance Breakdown
            </h3>
            <div className="grid gap-3 sm:grid-cols-5">
              <div className="rounded-xl bg-emerald-50 p-3">
                <div className="text-xs font-semibold text-emerald-700">In-Person</div>
                <div className="text-xl font-bold text-emerald-900">
                  {overview.attendanceSummary.presentInPerson}
                </div>
              </div>
              <div className="rounded-xl bg-blue-50 p-3">
                <div className="text-xs font-semibold text-blue-700">Online</div>
                <div className="text-xl font-bold text-blue-900">
                  {overview.attendanceSummary.presentOnline}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <div className="text-xs font-semibold text-amber-700">Late</div>
                <div className="text-xl font-bold text-amber-900">
                  {overview.attendanceSummary.late}
                </div>
              </div>
              <div className="rounded-xl bg-rose-50 p-3">
                <div className="text-xs font-semibold text-rose-700">Absent</div>
                <div className="text-xl font-bold text-rose-900">
                  {overview.attendanceSummary.absent}
                </div>
              </div>
              <div className="rounded-xl bg-slate-100 p-3">
                <div className="text-xs font-semibold text-slate-600">Excused</div>
                <div className="text-xl font-bold text-slate-900">
                  {overview.attendanceSummary.excused}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'people' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {editingUser && (
              <form
                onSubmit={handleSaveUserEdit}
                className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Edit Account: {editingUser.fullName}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={editUserName}
                    onChange={(e) => setEditUserName(e.target.value)}
                    placeholder="Full name"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <input
                    type="email"
                    required
                    value={editUserEmail}
                    onChange={(e) => setEditUserEmail(e.target.value)}
                    placeholder="Email"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {editingUser.role === 'student' && (
                    <select
                      value={editUserGrade}
                      onChange={(e) => setEditUserGrade(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    >
                      {GRADE_LEVELS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    minLength={4}
                    value={editUserPassword}
                    onChange={(e) => setEditUserPassword(e.target.value)}
                    placeholder="New password (leave blank to keep)"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-3">
                <h3 className="text-base font-bold text-slate-900">School Directory ({users.length})</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Name</th>
                      <th className="px-5 py-2.5">Email</th>
                      <th className="px-5 py-2.5">Role</th>
                      <th className="px-5 py-2.5">Grade</th>
                      <th className="px-5 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-5 py-2.5 font-medium text-slate-900">{u.fullName}</td>
                        <td className="px-5 py-2.5 text-xs text-slate-500">{u.email}</td>
                        <td className="px-5 py-2.5">
                          <RoleBadge role={u.role} />
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-600">{u.gradeLevel ?? '—'}</td>
                        <td className="px-5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditUser(u)}
                              title={`Edit ${u.fullName}`}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {u.id !== currentUserId && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteUser(u)}
                                title={`Delete ${u.fullName}`}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-3">
                <h3 className="text-base font-bold text-slate-900">Parent-Student Family Links</h3>
              </div>
              {parentLinks.length === 0 ? (
                <div className="px-5 py-4 text-xs text-slate-500">
                  No family links yet. Creating a Student with Parent details automatically adds a link here.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {parentLinks.map((link) => (
                    <div key={link.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div>
                        <span className="font-semibold text-slate-900">{link.parentName}</span>{' '}
                        <span className="text-slate-400">→</span>{' '}
                        <span className="font-semibold text-indigo-700">{link.studentName}</span>{' '}
                        <span className="text-xs text-slate-500">({link.gradeLevel ?? 'Student'})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteParentLink(link.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remove link"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <form
              onSubmit={handleCreateUser}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                Add User Account
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Account Role</label>
                <select
                  aria-label="Account Role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium outline-none focus:border-indigo-500"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="parent">Parent / Guardian</option>
                  <option value="admin">School Admin</option>
                </select>
              </div>

              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={newRole === 'student' ? 'Student full name' : 'Full name'}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder={newRole === 'student' ? 'Student email address' : 'Email address'}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Initial password"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />

              {newRole === 'student' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Grade Level (auto-assigns matching classes)
                    </label>
                    <select
                      aria-label="Student Grade Level"
                      value={newGrade}
                      onChange={(e) => setNewGrade(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    >
                      {GRADE_LEVELS.map((grade) => (
                        <option key={grade} value={grade}>
                          {grade}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                      <Users className="h-3.5 w-3.5 text-indigo-600" />
                      Parent / Guardian Details (Auto-Linked)
                    </div>

                    <div className="grid grid-cols-3 gap-1 rounded-lg border border-indigo-100 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setParentMode('new')}
                        className={`rounded-md py-1 text-[11px] font-semibold transition ${
                          parentMode === 'new'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        New Parent
                      </button>
                      <button
                        type="button"
                        disabled={parents.length === 0}
                        onClick={() => setParentMode('existing')}
                        className={`rounded-md py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                          parentMode === 'existing'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setParentMode('none')}
                        className={`rounded-md py-1 text-[11px] font-semibold transition ${
                          parentMode === 'none'
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Skip
                      </button>
                    </div>

                    {parentMode === 'new' && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          required
                          value={parentName}
                          onChange={(e) => setParentName(e.target.value)}
                          placeholder="Parent full name"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                        />
                        <input
                          type="email"
                          required
                          value={parentEmail}
                          onChange={(e) => setParentEmail(e.target.value)}
                          placeholder="Parent email address"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                        />
                        <input
                          type="text"
                          required
                          minLength={4}
                          value={parentPassword}
                          onChange={(e) => setParentPassword(e.target.value)}
                          placeholder="Parent password"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}

                    {parentMode === 'existing' && (
                      <select
                        aria-label="Existing Parent"
                        value={existingParentId}
                        onChange={(e) => setExistingParentId(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                      >
                        {parents.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} ({p.email})
                          </option>
                        ))}
                      </select>
                    )}

                    {parentMode === 'none' && (
                      <p className="text-[11px] text-slate-500">
                        You can link a parent later below if needed.
                      </p>
                    )}
                  </div>
                </>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                {newRole === 'student' && parentMode !== 'none'
                  ? 'Create Student & Link Parent'
                  : 'Create Account'}
              </button>
            </form>

            {parents.length > 0 && students.length > 0 && (
              <form
                onSubmit={handleLinkParent}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Link2 className="h-4 w-4 text-indigo-600" />
                  Link Another Parent & Student
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Parent / Guardian
                  </label>
                  <select
                    aria-label="Select Parent to Link"
                    value={linkParentId}
                    onChange={(e) => setLinkParentId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    {parents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Student</label>
                  <select
                    aria-label="Select Student to Link"
                    value={linkStudentId}
                    onChange={(e) => setLinkStudentId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.gradeLevel ?? 'Student'})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Link Family
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {section === 'academics' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <form
              onSubmit={handleCreateClass}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Plus className="h-4 w-4 text-indigo-600" />
                Create Hybrid / Campus / Online Class
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs text-indigo-900">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <span>
                  Automatic grade enrollment is on: all students in the selected Grade Level are
                  assigned to this class automatically.
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={clsName}
                  onChange={(e) => setClsName(e.target.value)}
                  placeholder="Class name"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  required
                  value={clsCode}
                  onChange={(e) => setClsCode(e.target.value)}
                  placeholder="Code (e.g. BIO-801)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={clsSubject}
                  onChange={(e) => setClsSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <select
                  aria-label="Class Grade Level"
                  value={clsGrade}
                  onChange={(e) => setClsGrade(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  {GRADE_LEVELS.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  aria-label="Class Teacher"
                  value={clsTeacherId}
                  onChange={(e) => setClsTeacherId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  {teachers.length === 0 ? (
                    <option value="">Add a teacher first</option>
                  ) : (
                    teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName}
                      </option>
                    ))
                  )}
                </select>
                <select
                  aria-label="Delivery Mode"
                  value={clsMode}
                  onChange={(e) => setClsMode(e.target.value as DeliveryMode)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="hybrid">Hybrid (Campus + Online)</option>
                  <option value="in_person">In-Person Only</option>
                  <option value="online">Online Only</option>
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={clsRoom}
                  onChange={(e) => setClsRoom(e.target.value)}
                  placeholder="Room # (optional)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <input
                  type="url"
                  value={clsMeeting}
                  onChange={(e) => setClsMeeting(e.target.value)}
                  placeholder="Meeting URL (optional)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="submit"
                disabled={teachers.length === 0}
                className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Create Class
              </button>
            </form>

            {editingClass && (
              <form
                onSubmit={handleSaveClassEdit}
                className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Edit Class: {editingClass.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingClass(null)}
                    className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={editClsName}
                    onChange={(e) => setEditClsName(e.target.value)}
                    placeholder="Class name"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <input
                    type="text"
                    required
                    value={editClsCode}
                    onChange={(e) => setEditClsCode(e.target.value)}
                    placeholder="Code"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={editClsSubject}
                    onChange={(e) => setEditClsSubject(e.target.value)}
                    placeholder="Subject"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <select
                    value={editClsGrade}
                    onChange={(e) => setEditClsGrade(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    {GRADE_LEVELS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={editClsTeacherId}
                    onChange={(e) => setEditClsTeacherId(Number(e.target.value))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editClsMode}
                    onChange={(e) => setEditClsMode(e.target.value as DeliveryMode)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    <option value="hybrid">Hybrid</option>
                    <option value="in_person">In-Person</option>
                    <option value="online">Online</option>
                  </select>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={editClsRoom}
                    onChange={(e) => setEditClsRoom(e.target.value)}
                    placeholder="Room #"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <input
                    type="url"
                    value={editClsMeeting}
                    onChange={(e) => setEditClsMeeting(e.target.value)}
                    placeholder="Meeting URL"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingClass(null)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Save Class
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-base font-bold text-slate-900">
                    Classes & Auto-Enrolled Students ({classes.length})
                  </h3>
                </div>
              </div>
              {classes.length === 0 ? (
                <div className="px-5 py-4 text-xs text-slate-500">
                  No classes yet. Create a class above and matching grade students will enroll automatically.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {classes.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">
                          {c.name} ({c.code})
                        </div>
                        <div className="text-slate-500">
                          {c.gradeLevel} · {c.teacherName} · {c.enrolledCount} student(s)
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditClass(c)}
                          title={`Edit ${c.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteClass(c)}
                          title={`Delete ${c.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <form
              onSubmit={handleAddSchedule}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h3 className="text-base font-bold text-slate-900">Add Weekly Schedule Session</h3>
              <select
                value={schedClassId}
                onChange={(e) => setSchedClassId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={schedDay}
                  onChange={(e) => setSchedDay(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  {[1, 2, 3, 4, 5].map((d) => (
                    <option key={d} value={d}>
                      {DAY_NAMES[d]}
                    </option>
                  ))}
                </select>
                <select
                  value={schedMode}
                  onChange={(e) => setSchedMode(e.target.value as SessionMode)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="in_person">In-Person Session</option>
                  <option value="online">Online Session</option>
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="time"
                  required
                  value={schedStart}
                  onChange={(e) => setSchedStart(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <input
                  type="time"
                  required
                  value={schedEnd}
                  onChange={(e) => setSchedEnd(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="submit"
                disabled={classes.length === 0}
                className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Add Session
              </button>
            </form>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-3">
                <h3 className="text-base font-bold text-slate-900">
                  Existing Schedule Blocks ({sessions.length})
                </h3>
              </div>
              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                {sessions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900">
                        {DAY_NAMES[s.dayOfWeek]} {s.startTime}-{s.endTime} · {s.className}
                      </div>
                      <DeliveryModeBadge mode={s.sessionMode} />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSchedule(s.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete session"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'branding' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleSaveBranding}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Palette className="h-5 w-5" style={{ color: brandColor }} />
              School Name & Theme Color
            </div>
            <p className="text-xs text-slate-500">
              Customize how your school appears on the Sign-In page and in every user’s dashboard.
            </p>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">School Name</label>
              <input
                type="text"
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-slate-700">
                School Accent / Theme Color
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.color}
                    type="button"
                    onClick={() => setBrandColor(preset.color)}
                    title={preset.name}
                    className={`h-8 w-8 rounded-full border-2 transition ${
                      brandColor.toLowerCase() === preset.color.toLowerCase()
                        ? 'scale-110 border-slate-900'
                        : 'border-white shadow-xs'
                    }`}
                    style={{ backgroundColor: preset.color }}
                  />
                ))}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700">
                  Custom:
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              style={{ backgroundColor: brandColor }}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-white hover:opacity-95"
            >
              Save Name & Theme Color
            </button>
          </form>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ImagePlus className="h-5 w-5" style={{ color: brandColor }} />
              Custom School Logo
            </div>
            <p className="text-xs text-slate-500">
              Upload a PNG, JPG, WebP, or GIF image (up to 3 MB). It will appear in the top header and
              on the Sign-In page when users select your school.
            </p>

            <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <SchoolLogoBadge
                name={brandName || school.name}
                themeColor={brandColor}
                logoUrl={school.logoUrl}
                size="lg"
              />
              <div>
                <div className="text-sm font-bold text-slate-900">{brandName || school.name}</div>
                <div className="text-xs text-slate-500">Live header & sign-in preview</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label
                style={{ backgroundColor: brandColor }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
              >
                <ImagePlus className="h-4 w-4" />
                {uploadingLogo ? 'Uploading...' : 'Upload Logo Image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleUploadLogo(e)}
                  disabled={uploadingLogo}
                  className="hidden"
                />
              </label>

              {school.logoUrl && (
                <button
                  type="button"
                  onClick={() => void handleRemoveLogo()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Logo
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
