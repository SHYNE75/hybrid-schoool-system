import React, { useEffect, useState } from 'react';
import { Megaphone, Send } from 'lucide-react';
import type { AnnouncementRecord, ClassRecord, UserRole } from '../../../shared/types';
import { api } from '../api';

interface AnnouncementsPanelProps {
  role: UserRole;
  classes: ClassRecord[];
}

const AUDIENCE_LABELS: Record<AnnouncementRecord['audience'], string> = {
  all: 'School-Wide',
  teachers: 'Teachers Only',
  students_parents: 'Students & Parents',
  class: 'Class Notice',
};

export function AnnouncementsPanel({ role, classes }: AnnouncementsPanelProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'teachers' | 'students_parents' | 'class'>(
    role === 'teacher' ? 'class' : 'all'
  );
  const [classId, setClassId] = useState<number>(classes[0]?.id ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function loadAnnouncements() {
    setLoading(true);
    try {
      const res = await api.get<{ announcements: AnnouncementRecord[] }>('/api/announcements');
      setAnnouncements(res.announcements);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load announcements');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAnnouncements();
  }, []);

  useEffect(() => {
    if (classes.length > 0 && !classId) {
      setClassId(classes[0].id);
    }
  }, [classes, classId]);

  const canPost = role === 'admin' || (role === 'teacher' && classes.length > 0);

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.post('/api/announcements', {
        title,
        body,
        audience: role === 'teacher' ? 'class' : audience,
        classId: audience === 'class' || role === 'teacher' ? classId : null,
      });
      setTitle('');
      setBody('');
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish announcement');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">School & Class Announcements</h2>
          <span className="text-xs text-slate-500">{announcements.length} updates</span>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            Loading announcements...
          </div>
        ) : announcements.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No announcements posted yet.
          </div>
        ) : (
          <div className="space-y-3">
            {announcements.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                    <Megaphone className="h-3 w-3" />
                    {item.className ? item.className : AUDIENCE_LABELS[item.audience]}
                  </span>
                  <span className="text-xs text-slate-500">{item.createdAt.slice(0, 10)}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700">{item.body}</p>
                <p className="mt-3 text-xs text-slate-500">Posted by {item.authorName}</p>
              </article>
            ))}
          </div>
        )}
      </div>

      {canPost && (
        <div className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-base font-bold text-slate-900">Post an Announcement</h3>
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              {error}
            </div>
          )}
          <form onSubmit={handlePost} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Friday Virtual Check-in"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            {role === 'admin' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Audience</label>
                <select
                  value={audience}
                  onChange={(e) =>
                    setAudience(e.target.value as 'all' | 'teachers' | 'students_parents' | 'class')
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="all">Everyone (School-Wide)</option>
                  <option value="students_parents">Students & Parents</option>
                  <option value="teachers">Teachers Only</option>
                  <option value="class">Specific Class</option>
                </select>
              </div>
            )}

            {(role === 'teacher' || audience === 'class') && classes.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Class</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Message</label>
              <textarea
                required
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share updates, reminders, or schedule changes..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {saving ? 'Publishing...' : 'Publish Announcement'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
