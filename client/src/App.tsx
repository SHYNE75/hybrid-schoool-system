import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Megaphone,
  ShieldCheck,
} from 'lucide-react';
import type {
  AuthSessionResponse,
  ClassRecord,
  LinkedStudentSummary,
  ScheduleSessionRecord,
  SchoolSummary,
  UserPublic,
} from '../../shared/types';
import { api } from './api';
import { AdminPortal } from './components/AdminPortal';
import { AnnouncementsPanel } from './components/AnnouncementsPanel';
import { ClassesView, GradesView } from './components/ClassesAndGradesViews';
import { Layout, type NavTab } from './components/Layout';
import { LoginView } from './components/LoginView';
import { AttendanceView, ScheduleView } from './components/ScheduleAndAttendanceViews';

export function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [school, setSchool] = useState<SchoolSummary | null>(null);
  const [childrenList, setChildrenList] = useState<LinkedStudentSummary[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('schedule');
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sessions, setSessions] = useState<ScheduleSessionRecord[]>([]);

  const applySession = useCallback((session: AuthSessionResponse) => {
    setUser(session.user);
    setSchool(session.school);
    setChildrenList(session.children);
    setSelectedChildId(session.children[0]?.id ?? null);
    setActiveTab(session.user.role === 'admin' ? 'admin' : 'schedule');
  }, []);

  const handleSchoolUpdated = useCallback((updatedSchool: SchoolSummary) => {
    setSchool(updatedSchool);
    setUser((prev) => (prev ? { ...prev, schoolName: updatedSchool.name } : prev));
  }, []);

  useEffect(() => {
    document.title = school
      ? `${school.name} — EduBridge Hybrid`
      : 'EduBridge Hybrid — Multi-School Learning Platform';
  }, [school]);

  useEffect(() => {
    api
      .get<AuthSessionResponse>('/api/auth/me')
      .then(applySession)
      .catch(() => {
        setUser(null);
        setSchool(null);
      })
      .finally(() => setBooting(false));
  }, [applySession]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    const query =
      user.role === 'parent' && selectedChildId ? `?studentId=${selectedChildId}` : '';
    const [clsRes, schedRes] = await Promise.all([
      api.get<{ classes: ClassRecord[] }>(`/api/classes${query}`),
      api.get<{ sessions: ScheduleSessionRecord[] }>(`/api/schedule${query}`),
    ]);
    setClasses(clsRes.classes);
    setSessions(schedRes.sessions);
  }, [user, selectedChildId]);

  useEffect(() => {
    if (user) {
      void loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  const tabs: NavTab[] = useMemo(() => {
    if (!user) return [];
    const base: NavTab[] = [
      { id: 'schedule', label: 'Hybrid Schedule', icon: <CalendarDays className="h-4 w-4" /> },
      { id: 'classes', label: 'Classes & Lessons', icon: <BookOpen className="h-4 w-4" /> },
      {
        id: 'attendance',
        label: user.role === 'teacher' || user.role === 'admin' ? 'Take Attendance' : 'Attendance',
        icon: <CheckSquare className="h-4 w-4" />,
      },
    ];

    if (user.role === 'student' || user.role === 'parent') {
      base.push({ id: 'grades', label: 'Grades', icon: <Award className="h-4 w-4" /> });
    }

    base.push({
      id: 'announcements',
      label: 'Announcements',
      icon: <Megaphone className="h-4 w-4" />,
    });

    if (user.role === 'admin') {
      return [
        { id: 'admin', label: 'Admin Console', icon: <ShieldCheck className="h-4 w-4" /> },
        ...base,
      ];
    }
    return base;
  }, [user]);

  async function handleLogout() {
    await api.post('/api/auth/logout');
    setUser(null);
    setSchool(null);
    setChildrenList([]);
    setSelectedChildId(null);
    setClasses([]);
    setSessions([]);
  }

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-500">
        Loading EduBridge Hybrid...
      </div>
    );
  }

  if (!user || !school) {
    return <LoginView onSuccess={applySession} />;
  }

  return (
    <Layout
      user={user}
      school={school}
      childrenList={childrenList}
      selectedChildId={selectedChildId}
      onSelectChild={setSelectedChildId}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={() => void handleLogout()}
    >
      {activeTab === 'admin' && user.role === 'admin' && (
        <AdminPortal
          currentUserId={user.id}
          school={school}
          classes={classes}
          sessions={sessions}
          onDataChanged={loadWorkspaceData}
          onSchoolUpdated={handleSchoolUpdated}
        />
      )}
      {activeTab === 'schedule' && <ScheduleView sessions={sessions} />}
      {activeTab === 'classes' && <ClassesView role={user.role} classes={classes} />}
      {activeTab === 'attendance' && (
        <AttendanceView role={user.role} classes={classes} selectedChildId={selectedChildId} />
      )}
      {activeTab === 'grades' && (user.role === 'student' || user.role === 'parent') && (
        <GradesView role={user.role} selectedChildId={selectedChildId} />
      )}
      {activeTab === 'announcements' && (
        <AnnouncementsPanel role={user.role} classes={classes} />
      )}
    </Layout>
  );
}
