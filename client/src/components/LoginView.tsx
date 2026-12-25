import React, { useEffect, useState } from 'react';
import { Building2, GraduationCap, KeyRound, Loader2, PlusCircle, Sparkles } from 'lucide-react';
import type { AuthSessionResponse, DemoUserPreview, SchoolSummary } from '../../../shared/types';
import { api } from '../api';
import { RoleBadge, SchoolLogoBadge, THEME_PRESETS } from './badges';

interface LoginViewProps {
  onSuccess: (session: AuthSessionResponse) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [schools, setSchools] = useState<SchoolSummary[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<number>(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // New school admin registration fields
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newThemeColor, setNewThemeColor] = useState('#4f46e5');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [demoUsers, setDemoUsers] = useState<DemoUserPreview[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<{ schools: SchoolSummary[] }>('/api/auth/schools'),
      api.get<{ enabled?: boolean; users: DemoUserPreview[] }>('/api/auth/demo-users'),
    ])
      .then(([schoolsRes, demoRes]) => {
        setSchools(schoolsRes.schools);
        if (schoolsRes.schools.length > 0) {
          setSelectedSchoolId(schoolsRes.schools[0].id);
        }
        setDemoUsers(demoRes.enabled === false ? [] : demoRes.users);
      })
      .catch(() => {
        // Ignore initial fetch errors if offline
      });
  }, []);

  const selectedSchool = schools.find((s) => s.id === selectedSchoolId) ?? null;

  async function loginWith(targetSchoolId: number | null, targetEmail: string, targetPassword: string) {
    setError(null);
    setSubmitting(true);
    try {
      const session = await api.post<AuthSessionResponse>('/api/auth/login', {
        schoolId: targetSchoolId || undefined,
        email: targetEmail,
        password: targetPassword,
      });
      onSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    void loginWith(selectedSchoolId || null, email, password);
  }

  async function handleRegisterSchool(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await api.post<AuthSessionResponse>('/api/auth/register-school', {
        schoolName: newSchoolName,
        themeColor: newThemeColor,
        fullName: adminFullName,
        email: adminEmail,
        password: adminPassword,
      });
      onSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create school');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/40 to-emerald-50/40 px-4 py-10">
      <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-2 lg:items-center">
        {/* Left column: Multi-school platform overview & optional sample demo */}
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 shadow-xs">
            <Sparkles className="h-3.5 w-3.5" />
            Multi-School Hybrid Learning Platform
          </div>

          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                EduBridge Hybrid
              </h1>
              <p className="text-sm text-slate-600">
                Create your own school workspace for in-person classrooms and online learning
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-xs space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Building2 className="h-4 w-4 text-indigo-600" />
              How schools work here
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Any School Admin can register their school name, custom logo, and brand color under{' '}
              <span className="font-semibold text-slate-800">Create School</span>. Teachers, students,
              and parents added by that Admin automatically belong to that school and see your school’s
              branding whenever they sign in.
            </p>
          </div>

          {demoUsers.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Sample School Demo ({demoUsers[0].schoolName})
                </h2>
                <span className="text-xs text-slate-500">Password: demo1234</span>
              </div>
              <p className="mb-4 text-xs text-slate-600">
                Try these sample accounts to preview the platform before creating your own school.
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {demoUsers.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => void loginWith(demo.schoolId, demo.email, demo.hint)}
                    className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-indigo-300 hover:bg-indigo-50/50 disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <RoleBadge role={demo.role} />
                      {demo.gradeLevel && (
                        <span className="text-[11px] font-medium text-slate-500">{demo.gradeLevel}</span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{demo.fullName}</div>
                    <div className="truncate text-xs text-slate-500">{demo.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right column: Sign In (with School Name + Logo) or Create School (Admin) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'login' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'register'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Create School (Admin)
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <>
              <div className="mb-5 flex items-center gap-3">
                {selectedSchool ? (
                  <SchoolLogoBadge
                    name={selectedSchool.name}
                    themeColor={selectedSchool.themeColor}
                    logoUrl={selectedSchool.logoUrl}
                    size="md"
                  />
                ) : (
                  <SchoolLogoBadge name="School" size="md" />
                )}
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    {selectedSchool ? selectedSchool.name : 'Select your school'}
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {selectedSchool ? `Sign in to ${selectedSchool.name}` : 'Sign in to your school'}
                  </h2>
                </div>
              </div>

              {schools.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                  No schools have been registered yet. Click <strong>Create School (Admin)</strong> above to set up the first school.
                </div>
              ) : (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="school" className="mb-1.5 block text-sm font-medium text-slate-700">
                      School Name
                    </label>
                    <select
                      id="school"
                      value={selectedSchoolId}
                      onChange={(e) => setSelectedSchoolId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    >
                      {schools.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Email Address
                    </label>
                    <input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@yourschool.edu"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
                      Password
                    </label>
                    <input
                      id="password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    style={{ backgroundColor: selectedSchool?.themeColor || '#4f46e5' }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Sign In
                  </button>
                </form>
              )}
            </>
          ) : (
            <>
              <div className="mb-5">
                <h2 className="text-xl font-bold text-slate-900">Register a New School</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Your school name and theme color are saved automatically for everyone in your school.
                </p>
              </div>

              <form onSubmit={handleRegisterSchool} className="space-y-3.5">
                <div>
                  <label htmlFor="newSchoolName" className="mb-1 block text-sm font-medium text-slate-700">
                    School Name
                  </label>
                  <input
                    id="newSchoolName"
                    type="text"
                    required
                    value={newSchoolName}
                    onChange={(e) => setNewSchoolName(e.target.value)}
                    placeholder="e.g. Sunrise International Academy"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    School Theme Color (you can upload a logo too after signing in)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {THEME_PRESETS.map((preset) => (
                      <button
                        key={preset.color}
                        type="button"
                        onClick={() => setNewThemeColor(preset.color)}
                        title={preset.name}
                        className={`h-7 w-7 rounded-full border-2 transition ${
                          newThemeColor === preset.color ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
                        }`}
                        style={{ backgroundColor: preset.color }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom theme color"
                      value={newThemeColor}
                      onChange={(e) => setNewThemeColor(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="adminFullName" className="mb-1 block text-sm font-medium text-slate-700">
                    Admin Full Name
                  </label>
                  <input
                    id="adminFullName"
                    type="text"
                    required
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label htmlFor="adminEmail" className="mb-1 block text-sm font-medium text-slate-700">
                    Admin Email
                  </label>
                  <input
                    id="adminEmail"
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@yourschool.edu"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label htmlFor="adminPassword" className="mb-1 block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <input
                    id="adminPassword"
                    type="password"
                    required
                    minLength={4}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Create a password (min 4 characters)"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: newThemeColor }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create School & Sign In
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
