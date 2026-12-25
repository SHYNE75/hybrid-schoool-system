import React from 'react';
import { Building2, GraduationCap, Laptop, Layers } from 'lucide-react';
import type { AttendanceStatus, DeliveryMode, SessionMode, UserRole } from '../../../shared/types';

export const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'School Admin',
  teacher: 'Teacher',
  student: 'Student',
  parent: 'Parent / Guardian',
};

export const THEME_PRESETS = [
  { name: 'Indigo', color: '#4f46e5' },
  { name: 'Emerald', color: '#059669' },
  { name: 'Ocean', color: '#0284c7' },
  { name: 'Violet', color: '#7c3aed' },
  { name: 'Crimson', color: '#dc2626' },
  { name: 'Amber', color: '#d97706' },
  { name: 'Slate', color: '#0f172a' },
];

export function SchoolLogoBadge({
  name,
  themeColor,
  logoUrl,
  size = 'md',
}: {
  name: string;
  themeColor?: string;
  logoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        className={`${dims} border border-slate-200 bg-white object-cover shadow-xs`}
      />
    );
  }

  return (
    <div
      className={`${dims} flex items-center justify-center text-white shadow-xs`}
      style={{ backgroundColor: themeColor || '#4f46e5' }}
    >
      <GraduationCap className={iconSize} />
    </div>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  const styles: Record<UserRole, string> = {
    admin: 'bg-amber-100 text-amber-800 border-amber-200',
    teacher: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    student: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    parent: 'bg-sky-100 text-sky-800 border-sky-200',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[role]}`}>
      {ROLE_LABELS[role]}
    </span>
  );
}

export function DeliveryModeBadge({ mode }: { mode: DeliveryMode | SessionMode }) {
  if (mode === 'in_person') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        <Building2 className="h-3 w-3" />
        In-Person
      </span>
    );
  }
  if (mode === 'online') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
        <Laptop className="h-3 w-3" />
        Online
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
      <Layers className="h-3 w-3" />
      Hybrid
    </span>
  );
}

export const ATTENDANCE_META: Record<
  AttendanceStatus,
  { label: string; shortLabel: string; badgeClass: string; activeBtnClass: string }
> = {
  present_in_person: {
    label: 'Present (In-Person)',
    shortLabel: 'In-Person',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
  },
  present_online: {
    label: 'Present (Online)',
    shortLabel: 'Online',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    activeBtnClass: 'bg-blue-600 text-white border-blue-600',
  },
  late: {
    label: 'Late',
    shortLabel: 'Late',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    activeBtnClass: 'bg-amber-500 text-white border-amber-500',
  },
  absent: {
    label: 'Absent',
    shortLabel: 'Absent',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    activeBtnClass: 'bg-rose-600 text-white border-rose-600',
  },
  excused: {
    label: 'Excused',
    shortLabel: 'Excused',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    activeBtnClass: 'bg-slate-600 text-white border-slate-600',
  },
};

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-500">
        Not Marked
      </span>
    );
  }
  const meta = ATTENDANCE_META[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}
