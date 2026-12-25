import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, ExternalLink, MapPin, Save } from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceRosterRow,
  AttendanceStatus,
  ClassRecord,
  ScheduleSessionRecord,
  UserRole,
} from '../../../shared/types';
import { api } from '../api';
import {
  ATTENDANCE_META,
  AttendanceStatusBadge,
  DAY_NAMES,
  DeliveryModeBadge,
} from './badges';

interface ScheduleViewProps {
  sessions: ScheduleSessionRecord[];
}

export function ScheduleView({ sessions }: ScheduleViewProps) {
  const days = [1, 2, 3, 4, 5];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Weekly Hybrid Schedule</h2>
          <p className="text-xs text-slate-500">
            Green badges indicate in-person campus rooms; blue badges include live online class links.
          </p>
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          No scheduled sessions yet.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-5">
          {days.map((day) => {
            const daySessions = sessions.filter((s) => s.dayOfWeek === day);
            return (
              <div key={day} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2">
                  <CalendarDays className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">{DAY_NAMES[day]}</h3>
                </div>

                {daySessions.length === 0 ? (
                  <p className="text-xs text-slate-400">No classes scheduled</p>
                ) : (
                  <div className="space-y-3">
                    {daySessions.map((session) => (
                      <div
                        key={session.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-600">
                            {session.startTime} - {session.endTime}
                          </span>
                          <DeliveryModeBadge mode={session.sessionMode} />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900">{session.className}</div>
                          <div className="text-xs text-slate-500">{session.teacherName}</div>
                        </div>

                        {session.sessionMode === 'in_person' && session.roomNumber && (
                          <div className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <MapPin className="h-3.5 w-3.5" />
                            {session.roomNumber}
                          </div>
                        )}

                        {session.sessionMode === 'online' && session.meetingUrl && (
                          <a
                            href={session.meetingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                          >
                            Join Online Class
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface AttendanceViewProps {
  role: UserRole;
  classes: ClassRecord[];
  selectedChildId: number | null;
}

const STATUS_ORDER: AttendanceStatus[] = [
  'present_in_person',
  'present_online',
  'late',
  'absent',
  'excused',
];

export function AttendanceView({ role, classes, selectedChildId }: AttendanceViewProps) {
  const isMarker = role === 'teacher' || role === 'admin';
  const [selectedClassId, setSelectedClassId] = useState<number>(classes[0]?.id ?? 0);
  const [sessionDate, setSessionDate] = useState<string>('2026-12-11');
  const [roster, setRoster] = useState<AttendanceRosterRow[]>([]);
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (!isMarker || !selectedClassId) return;
    setLoading(true);
    setError(null);
    api
      .get<{ roster: AttendanceRosterRow[] }>(
        `/api/classes/${selectedClassId}/attendance?date=${encodeURIComponent(sessionDate)}`
      )
      .then((res) => setRoster(res.roster))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load roster'))
      .finally(() => setLoading(false));
  }, [isMarker, selectedClassId, sessionDate]);

  useEffect(() => {
    if (isMarker) return;
    setLoading(true);
    const query = role === 'parent' && selectedChildId ? `?studentId=${selectedChildId}` : '';
    api
      .get<{ records: AttendanceRecord[] }>(`/api/attendance/summary${query}`)
      .then((res) => setHistory(res.records))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load attendance'))
      .finally(() => setLoading(false));
  }, [isMarker, role, selectedChildId]);

  function updateRow(studentId: number, patch: Partial<AttendanceRosterRow>) {
    setNotice(null);
    setRoster((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, ...patch } : r)));
  }

  async function saveAttendance() {
    setError(null);
    setNotice(null);
    const marked = roster.filter((r) => r.status !== null);
    if (marked.length === 0) {
      setError('Please select an attendance status for at least one student.');
      return;
    }

    setSaving(true);
    try {
      await api.post(`/api/classes/${selectedClassId}/attendance`, {
        sessionDate,
        entries: marked.map((r) => ({
          studentId: r.studentId,
          status: r.status,
          notes: r.notes ?? '',
        })),
      });
      setNotice(`Saved hybrid attendance for ${marked.length} student(s) on ${sessionDate}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance');
    } finally {
      setSaving(false);
    }
  }

  if (isMarker) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Take Hybrid Attendance</h2>
            <p className="text-xs text-slate-500">
              Record whether each student joined in person on campus or online via video.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Class</label>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Session Date</label>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            {notice}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading class roster...</div>
          ) : roster.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No students enrolled in this class yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {roster.map((row) => (
                <div
                  key={row.studentId}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">{row.studentName}</div>
                    <div className="text-xs text-slate-500">
                      {row.gradeLevel ?? 'Student'} · {row.email}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {STATUS_ORDER.map((status) => {
                      const meta = ATTENDANCE_META[status];
                      const active = row.status === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          onClick={() => updateRow(row.studentId, { status })}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                            active
                              ? meta.activeBtnClass
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {meta.shortLabel}
                        </button>
                      );
                    })}
                    <input
                      type="text"
                      value={row.notes ?? ''}
                      onChange={(e) => updateRow(row.studentId, { notes: e.target.value })}
                      placeholder="Optional note..."
                      className="ml-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {roster.length > 0 && (
            <div className="flex justify-end border-t border-slate-100 px-4 py-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveAttendance()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Student or Parent read-only attendance view
  const inPersonCount = history.filter((h) => h.status === 'present_in_person').length;
  const onlineCount = history.filter((h) => h.status === 'present_online').length;
  const otherCount = history.length - inPersonCount - onlineCount;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="text-xs font-semibold text-emerald-700">Present In-Person</div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{inPersonCount}</div>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="text-xs font-semibold text-blue-700">Present Online</div>
          <div className="mt-1 text-2xl font-bold text-blue-900">{onlineCount}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-600">Late / Absent / Excused</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{otherCount}</div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-3">
          <h3 className="text-base font-bold text-slate-900">Attendance History</h3>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading attendance...</div>
        ) : history.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No attendance records yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Class</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{item.sessionDate}</td>
                    <td className="px-5 py-3 text-slate-700">{item.className}</td>
                    <td className="px-5 py-3">
                      <AttendanceStatusBadge status={item.status} />
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{item.notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
