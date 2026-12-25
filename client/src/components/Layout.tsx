import React, { useState } from 'react';
import { CheckCircle2, KeyRound, LogOut, Users, X } from 'lucide-react';
import type { LinkedStudentSummary, SchoolSummary, UserPublic } from '../../../shared/types';
import { api } from '../api';
import { RoleBadge, SchoolLogoBadge } from './badges';

export interface NavTab {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface LayoutProps {
  user: UserPublic;
  school: SchoolSummary;
  childrenList: LinkedStudentSummary[];
  selectedChildId: number | null;
  onSelectChild: (id: number) => void;
  tabs: NavTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function Layout({
  user,
  school,
  childrenList,
  selectedChildId,
  onSelectChild,
  tabs,
  activeTab,
  onTabChange,
  onLogout,
  children,
}: LayoutProps) {
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const themeColor = school.themeColor || '#4f46e5';

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    setSavingPw(true);
    try {
      await api.post('/api/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwSuccess('Password updated successfully!');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Unable to change password');
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="h-1.5 w-full" style={{ backgroundColor: themeColor }} />

      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <SchoolLogoBadge
              name={school.name}
              themeColor={themeColor}
              logoUrl={school.logoUrl}
              size="md"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-slate-900">{school.name}</span>
                <RoleBadge role={user.role} />
              </div>
              <p className="text-xs text-slate-500">
                Signed in as <span className="font-medium text-slate-700">{user.fullName}</span>
                {user.gradeLevel ? ` · ${user.gradeLevel}` : ''} · EduBridge Hybrid
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user.role === 'parent' && childrenList.length > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                <Users className="h-4 w-4 text-sky-600" />
                <span className="text-xs font-medium text-slate-600">Viewing child:</span>
                <select
                  aria-label="Select child"
                  value={selectedChildId ?? ''}
                  onChange={(e) => onSelectChild(Number(e.target.value))}
                  className="bg-transparent text-sm font-semibold text-slate-900 outline-none"
                >
                  {childrenList.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.fullName} ({child.gradeLevel ?? 'Student'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setShowPasswordModal(true);
                setPwError(null);
                setPwSuccess(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Password
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                style={active ? { backgroundColor: `${themeColor}15`, color: themeColor } : undefined}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active ? 'font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <KeyRound className="h-4 w-4" style={{ color: themeColor }} />
                Change Your Password
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pwError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {pwError}
              </div>
            )}
            {pwSuccess && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                {pwSuccess}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  New Password (minimum 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingPw}
                  style={{ backgroundColor: themeColor }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  {savingPw ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
