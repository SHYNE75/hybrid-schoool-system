import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  MapPin,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  AssignmentRecord,
  ClassRecord,
  GradeEntry,
  LessonRecord,
  LinkedStudentSummary,
  ScheduleSessionRecord,
  UploadedFileRecord,
  UserRole,
} from '../../../shared/types';
import { api } from '../api';
import { DAY_NAMES, DeliveryModeBadge } from './badges';

interface ClassDetailPayload {
  classInfo: ClassRecord;
  sessions: ScheduleSessionRecord[];
  lessons: LessonRecord[];
  assignments: AssignmentRecord[];
  roster: LinkedStudentSummary[];
}

interface ClassesViewProps {
  role: UserRole;
  classes: ClassRecord[];
}

export function ClassesView({ role, classes }: ClassesViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ClassDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add lesson form (Teacher/Admin)
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDesc, setLessonDesc] = useState('');
  const [lessonResource, setLessonResource] = useState('');
  const [lessonFileName, setLessonFileName] = useState<string | null>(null);
  const [lessonVideo, setLessonVideo] = useState('');
  const [uploadingLessonFile, setUploadingLessonFile] = useState(false);

  // Edit lesson state
  const [editingLesson, setEditingLesson] = useState<LessonRecord | null>(null);
  const [editLessonTitle, setEditLessonTitle] = useState('');
  const [editLessonDesc, setEditLessonDesc] = useState('');
  const [editLessonResource, setEditLessonResource] = useState('');
  const [editLessonFileName, setEditLessonFileName] = useState<string | null>(null);
  const [editLessonVideo, setEditLessonVideo] = useState('');

  // Add assignment form (Teacher/Admin)
  const [assignTitle, setAssignTitle] = useState('');
  const [assignInstructions, setAssignInstructions] = useState('');
  const [assignDueDate, setAssignDueDate] = useState('2026-12-28');
  const [assignMaxPoints, setAssignMaxPoints] = useState('100');

  // Edit assignment state
  const [editingAssign, setEditingAssign] = useState<AssignmentRecord | null>(null);
  const [editAssignTitle, setEditAssignTitle] = useState('');
  const [editAssignInstructions, setEditAssignInstructions] = useState('');
  const [editAssignDueDate, setEditAssignDueDate] = useState('');
  const [editAssignMaxPoints, setEditAssignMaxPoints] = useState('100');

  // Student submission drafts keyed by assignmentId
  const [subContent, setSubContent] = useState<Record<number, string>>({});
  const [subUrl, setSubUrl] = useState<Record<number, string>>({});
  const [subFileName, setSubFileName] = useState<Record<number, string>>({});
  const [uploadingAssignId, setUploadingAssignId] = useState<number | null>(null);

  // Teacher grading drafts keyed by submissionId
  const [gradeScores, setGradeScores] = useState<Record<number, string>>({});
  const [gradeFeedback, setGradeFeedback] = useState<Record<number, string>>({});

  async function loadDetail(classId: number) {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ClassDetailPayload>(`/api/classes/${classId}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load class details');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedClassId !== null) {
      void loadDetail(selectedClassId);
    }
  }, [selectedClassId]);

  const isStaff = role === 'teacher' || role === 'admin';

  async function uploadSingleFile(file: File): Promise<UploadedFileRecord> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.upload<{ file: UploadedFileRecord }>('/api/uploads', formData);
    return res.file;
  }

  async function handleLessonFileUpload(e: React.ChangeEvent<HTMLInputElement>, forEdit = false) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingLessonFile(true);
    try {
      const uploaded = await uploadSingleFile(file);
      if (forEdit) {
        setEditLessonResource(uploaded.url);
        setEditLessonFileName(uploaded.originalName);
      } else {
        setLessonResource(uploaded.url);
        setLessonFileName(uploaded.originalName);
      }
      setNotice(`Uploaded "${uploaded.originalName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploadingLessonFile(false);
      e.target.value = '';
    }
  }

  async function handleAddLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    try {
      await api.post(`/api/classes/${selectedClassId}/lessons`, {
        title: lessonTitle,
        description: lessonDesc,
        resourceUrl: lessonResource,
        resourceFileName: lessonFileName,
        videoUrl: lessonVideo,
      });
      setLessonTitle('');
      setLessonDesc('');
      setLessonResource('');
      setLessonFileName(null);
      setLessonVideo('');
      setNotice('Lesson published.');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add lesson');
    }
  }

  function startEditLesson(lesson: LessonRecord) {
    setEditingLesson(lesson);
    setEditLessonTitle(lesson.title);
    setEditLessonDesc(lesson.description);
    setEditLessonResource(lesson.resourceUrl ?? '');
    setEditLessonFileName(lesson.resourceFileName ?? null);
    setEditLessonVideo(lesson.videoUrl ?? '');
  }

  async function handleSaveLessonEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLesson || !selectedClassId) return;
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/api/lessons/${editingLesson.id}`, {
        title: editLessonTitle,
        description: editLessonDesc,
        resourceUrl: editLessonResource,
        resourceFileName: editLessonFileName,
        videoUrl: editLessonVideo,
      });
      setEditingLesson(null);
      setNotice('Lesson updated.');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update lesson');
    }
  }

  async function handleDeleteLesson(lessonId: number) {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/api/lessons/${lessonId}`);
      if (editingLesson?.id === lessonId) setEditingLesson(null);
      setNotice('Lesson deleted.');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lesson');
    }
  }

  async function handleAddAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    try {
      await api.post(`/api/classes/${selectedClassId}/assignments`, {
        title: assignTitle,
        instructions: assignInstructions,
        dueDate: assignDueDate,
        maxPoints: Number(assignMaxPoints),
      });
      setAssignTitle('');
      setAssignInstructions('');
      setNotice('Assignment created.');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create assignment');
    }
  }

  function startEditAssignment(assign: AssignmentRecord) {
    setEditingAssign(assign);
    setEditAssignTitle(assign.title);
    setEditAssignInstructions(assign.instructions);
    setEditAssignDueDate(assign.dueDate);
    setEditAssignMaxPoints(String(assign.maxPoints));
  }

  async function handleSaveAssignmentEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAssign || !selectedClassId) return;
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/api/assignments/${editingAssign.id}`, {
        title: editAssignTitle,
        instructions: editAssignInstructions,
        dueDate: editAssignDueDate,
        maxPoints: Number(editAssignMaxPoints),
      });
      setEditingAssign(null);
      setNotice('Assignment updated.');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update assignment');
    }
  }

  async function handleDeleteAssignment(assignmentId: number) {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/api/assignments/${assignmentId}`);
      if (editingAssign?.id === assignmentId) setEditingAssign(null);
      setNotice('Assignment deleted.');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete assignment');
    }
  }

  async function handleStudentFileUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    assignmentId: number
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingAssignId(assignmentId);
    try {
      const uploaded = await uploadSingleFile(file);
      setSubUrl((prev) => ({ ...prev, [assignmentId]: uploaded.url }));
      setSubFileName((prev) => ({ ...prev, [assignmentId]: uploaded.originalName }));
      setNotice(`Attached "${uploaded.originalName}". Click Submit Homework to save.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Homework file upload failed');
    } finally {
      setUploadingAssignId(null);
      e.target.value = '';
    }
  }

  async function handleSubmitHomework(assign: AssignmentRecord) {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    const content = subContent[assign.id] ?? assign.mySubmission?.content ?? '';
    const attachmentUrl = subUrl[assign.id] ?? assign.mySubmission?.attachmentUrl ?? '';
    const attachmentFileName =
      subFileName[assign.id] ?? assign.mySubmission?.attachmentFileName ?? null;
    try {
      await api.post(`/api/assignments/${assign.id}/submit`, {
        content,
        attachmentUrl,
        attachmentFileName,
      });
      setNotice('Homework submitted!');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit homework');
    }
  }

  async function handleGradeSubmission(submissionId: number, currentScore: number | null) {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    const scoreVal = gradeScores[submissionId] ?? (currentScore !== null ? String(currentScore) : '');
    try {
      await api.post(`/api/submissions/${submissionId}/grade`, {
        score: Number(scoreVal),
        feedback: gradeFeedback[submissionId] ?? '',
      });
      setNotice('Grade saved!');
      await loadDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save grade');
    }
  }

  if (selectedClassId === null) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Classes & Digital Lessons</h2>
          <p className="text-xs text-slate-500">
            Select any class to view lessons, uploaded materials, online meeting links, and assignments.
          </p>
        </div>

        {classes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No classes assigned yet.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {classes.map((cls) => (
              <div
                key={cls.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {cls.code}
                    </span>
                    <DeliveryModeBadge mode={cls.deliveryMode} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{cls.name}</h3>
                    <p className="text-xs text-slate-500">
                      {cls.subject} · {cls.gradeLevel} · {cls.teacherName}
                    </p>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600">
                    {cls.roomNumber && (
                      <div className="flex items-center gap-1.5 text-emerald-700">
                        <MapPin className="h-3.5 w-3.5" />
                        Campus: {cls.roomNumber}
                      </div>
                    )}
                    {cls.meetingUrl && (
                      <div className="flex items-center gap-1.5 text-blue-700">
                        <Video className="h-3.5 w-3.5" />
                        Online classroom enabled
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Users className="h-3.5 w-3.5" />
                      {cls.enrolledCount} enrolled student(s)
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    Open Class
                  </button>
                  {cls.meetingUrl && (
                    <a
                      href={cls.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      Join Online
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => {
          setSelectedClassId(null);
          setDetail(null);
          setNotice(null);
          setError(null);
        }}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Classes
      </button>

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

      {loading || !detail ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading class workspace...
        </div>
      ) : (
        <>
          {/* Class Header */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    {detail.classInfo.code}
                  </span>
                  <DeliveryModeBadge mode={detail.classInfo.deliveryMode} />
                </div>
                <h2 className="text-2xl font-bold text-slate-900">{detail.classInfo.name}</h2>
                <p className="text-sm text-slate-600">
                  {detail.classInfo.subject} · {detail.classInfo.gradeLevel} · Teacher:{' '}
                  {detail.classInfo.teacherName}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {detail.classInfo.roomNumber && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                    <MapPin className="h-4 w-4" />
                    {detail.classInfo.roomNumber}
                  </span>
                )}
                {detail.classInfo.meetingUrl && (
                  <a
                    href={detail.classInfo.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Video className="h-4 w-4" />
                    Join Live Classroom
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>

            {detail.sessions.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {detail.sessions.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {DAY_NAMES[s.dayOfWeek]} {s.startTime}-{s.endTime} ({s.sessionMode === 'online' ? 'Online' : 'In-Person'})
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Digital Lessons */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-indigo-600" />
                <h3 className="text-lg font-bold text-slate-900">Digital Lessons & Materials</h3>
              </div>

              {editingLesson && isStaff && (
                <form
                  onSubmit={handleSaveLessonEdit}
                  className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Edit Lesson</span>
                    <button
                      type="button"
                      onClick={() => setEditingLesson(null)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={editLessonTitle}
                    onChange={(e) => setEditLessonTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <textarea
                    required
                    rows={2}
                    value={editLessonDesc}
                    onChange={(e) => setEditLessonDesc(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Replacement File
                      <input
                        type="file"
                        onChange={(e) => void handleLessonFileUpload(e, true)}
                        className="hidden"
                      />
                    </label>
                    {editLessonFileName && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-800">
                        <Paperclip className="h-3 w-3" />
                        {editLessonFileName}
                      </span>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={editLessonResource}
                      onChange={(e) => setEditLessonResource(e.target.value)}
                      placeholder="Resource link or uploaded path"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                    />
                    <input
                      type="url"
                      value={editLessonVideo}
                      onChange={(e) => setEditLessonVideo(e.target.value)}
                      placeholder="Video/Meet link (optional)"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingLesson(null)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Save Lesson
                    </button>
                  </div>
                </form>
              )}

              {detail.lessons.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
                  No lessons published yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {detail.lessons.map((lesson) => (
                    <div key={lesson.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-bold text-slate-900">{lesson.title}</h4>
                        {isStaff && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditLesson(lesson)}
                              title={`Edit ${lesson.title}`}
                              className="rounded-lg p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteLesson(lesson.id)}
                              title={`Delete ${lesson.title}`}
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{lesson.description}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {lesson.resourceUrl && (
                          <a
                            href={lesson.resourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {lesson.resourceFileName ?? 'Study Notes'}
                          </a>
                        )}
                        {lesson.videoUrl && (
                          <a
                            href={lesson.videoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Lesson Video
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {isStaff && (
                <form
                  onSubmit={handleAddLesson}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Plus className="h-4 w-4 text-indigo-600" />
                    Publish New Lesson
                  </div>
                  <input
                    type="text"
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="Lesson title"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <textarea
                    required
                    rows={2}
                    value={lessonDesc}
                    onChange={(e) => setLessonDesc(e.target.value)}
                    placeholder="Instructions or summary for in-person & online students"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingLessonFile ? 'Uploading...' : 'Upload File (PDF, Doc, Image)'}
                      <input
                        type="file"
                        onChange={(e) => void handleLessonFileUpload(e, false)}
                        disabled={uploadingLessonFile}
                        className="hidden"
                      />
                    </label>
                    {lessonFileName && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                        <Paperclip className="h-3 w-3" />
                        {lessonFileName}
                      </span>
                    )}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={lessonResource}
                      onChange={(e) => {
                        setLessonResource(e.target.value);
                        if (!e.target.value) setLessonFileName(null);
                      }}
                      placeholder="Or paste notes/PDF URL (optional)"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                    <input
                      type="url"
                      value={lessonVideo}
                      onChange={(e) => setLessonVideo(e.target.value)}
                      placeholder="Video/Meet link (optional)"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Add Lesson
                  </button>
                </form>
              )}
            </section>

            {/* Assignments & Submissions */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-indigo-600" />
                <h3 className="text-lg font-bold text-slate-900">Assignments & Homework</h3>
              </div>

              {editingAssign && isStaff && (
                <form
                  onSubmit={handleSaveAssignmentEdit}
                  className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Edit Assignment</span>
                    <button
                      type="button"
                      onClick={() => setEditingAssign(null)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={editAssignTitle}
                    onChange={(e) => setEditAssignTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <textarea
                    required
                    rows={2}
                    value={editAssignInstructions}
                    onChange={(e) => setEditAssignInstructions(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="date"
                      required
                      value={editAssignDueDate}
                      onChange={(e) => setEditAssignDueDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      value={editAssignMaxPoints}
                      onChange={(e) => setEditAssignMaxPoints(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingAssign(null)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Save Assignment
                    </button>
                  </div>
                </form>
              )}

              {detail.assignments.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
                  No assignments posted yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {detail.assignments.map((assign) => {
                    const activeAttachmentName =
                      subFileName[assign.id] ?? assign.mySubmission?.attachmentFileName;
                    return (
                      <div
                        key={assign.id}
                        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-bold text-slate-900">{assign.title}</h4>
                            <p className="text-xs text-slate-500">
                              Due {assign.dueDate} · {assign.maxPoints} pts
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {role === 'student' && assign.mySubmission && (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                {assign.mySubmission.score !== null
                                  ? `Graded: ${assign.mySubmission.score}/${assign.maxPoints}`
                                  : 'Submitted'}
                              </span>
                            )}
                            {isStaff && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEditAssignment(assign)}
                                  title={`Edit ${assign.title}`}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAssignment(assign.id)}
                                  title={`Delete ${assign.title}`}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <p className="text-sm text-slate-600">{assign.instructions}</p>

                        {/* Student submission form with direct file upload */}
                        {role === 'student' && (
                          <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                            {assign.mySubmission && (
                              <div className="text-xs text-slate-600">
                                <span className="font-semibold">Your latest submission:</span>{' '}
                                {assign.mySubmission.content}
                                {assign.mySubmission.attachmentUrl && (
                                  <div>
                                    <a
                                      href={assign.mySubmission.attachmentUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="mt-1 inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                                    >
                                      <Paperclip className="h-3 w-3" />
                                      {assign.mySubmission.attachmentFileName ?? 'View Attached File'}
                                    </a>
                                  </div>
                                )}
                                {assign.mySubmission.feedback && (
                                  <div className="mt-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-indigo-800">
                                    Teacher feedback: {assign.mySubmission.feedback}
                                  </div>
                                )}
                              </div>
                            )}
                            <textarea
                              rows={2}
                              value={subContent[assign.id] ?? assign.mySubmission?.content ?? ''}
                              onChange={(e) =>
                                setSubContent((prev) => ({ ...prev, [assign.id]: e.target.value }))
                              }
                              placeholder="Write your homework answer or summary..."
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
                                <Upload className="h-3.5 w-3.5" />
                                {uploadingAssignId === assign.id
                                  ? 'Uploading...'
                                  : 'Upload Homework File'}
                                <input
                                  type="file"
                                  onChange={(e) => void handleStudentFileUpload(e, assign.id)}
                                  disabled={uploadingAssignId === assign.id}
                                  className="hidden"
                                />
                              </label>
                              {activeAttachmentName && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                                  <Paperclip className="h-3 w-3" />
                                  {activeAttachmentName}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                value={subUrl[assign.id] ?? assign.mySubmission?.attachmentUrl ?? ''}
                                onChange={(e) =>
                                  setSubUrl((prev) => ({ ...prev, [assign.id]: e.target.value }))
                                }
                                placeholder="Or paste optional file/drive link..."
                                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSubmitHomework(assign)}
                                className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                {assign.mySubmission ? 'Update Submission' : 'Submit Homework'}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Teacher/Admin grading view */}
                        {isStaff && (
                          <div className="space-y-2 border-t border-slate-100 pt-3">
                            <div className="text-xs font-semibold text-slate-700">
                              Student Submissions ({assign.submissions?.length ?? 0})
                            </div>
                            {!assign.submissions || assign.submissions.length === 0 ? (
                              <p className="text-xs text-slate-400">No submissions received yet.</p>
                            ) : (
                              <div className="space-y-2">
                                {assign.submissions.map((sub) => (
                                  <div
                                    key={sub.id}
                                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-900">
                                        {sub.studentName}
                                      </span>
                                      <span className="text-xs text-slate-500">
                                        {sub.score !== null
                                          ? `Score: ${sub.score}/${assign.maxPoints}`
                                          : 'Needs grading'}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-700">{sub.content}</p>
                                    {sub.attachmentUrl && (
                                      <a
                                        href={sub.attachmentUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                                      >
                                        <Paperclip className="h-3 w-3" />
                                        {sub.attachmentFileName ?? 'View Attachment'}
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                      <input
                                        type="number"
                                        min={0}
                                        max={assign.maxPoints}
                                        placeholder={`Score / ${assign.maxPoints}`}
                                        value={
                                          gradeScores[sub.id] ??
                                          (sub.score !== null ? String(sub.score) : '')
                                        }
                                        onChange={(e) =>
                                          setGradeScores((prev) => ({
                                            ...prev,
                                            [sub.id]: e.target.value,
                                          }))
                                        }
                                        className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-indigo-500"
                                      />
                                      <input
                                        type="text"
                                        placeholder="Feedback..."
                                        value={gradeFeedback[sub.id] ?? sub.feedback ?? ''}
                                        onChange={(e) =>
                                          setGradeFeedback((prev) => ({
                                            ...prev,
                                            [sub.id]: e.target.value,
                                          }))
                                        }
                                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-indigo-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => void handleGradeSubmission(sub.id, sub.score)}
                                        className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                                      >
                                        Save Grade
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {isStaff && (
                <form
                  onSubmit={handleAddAssignment}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Plus className="h-4 w-4 text-indigo-600" />
                    Create New Assignment
                  </div>
                  <input
                    type="text"
                    required
                    value={assignTitle}
                    onChange={(e) => setAssignTitle(e.target.value)}
                    placeholder="Assignment title"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <textarea
                    required
                    rows={2}
                    value={assignInstructions}
                    onChange={(e) => setAssignInstructions(e.target.value)}
                    placeholder="Instructions for students"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">Due Date</label>
                      <input
                        type="date"
                        required
                        value={assignDueDate}
                        onChange={(e) => setAssignDueDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">Max Points</label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={assignMaxPoints}
                        onChange={(e) => setAssignMaxPoints(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Post Assignment
                  </button>
                </form>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

interface GradesViewProps {
  role: UserRole;
  selectedChildId: number | null;
}

export function GradesView({ role, selectedChildId }: GradesViewProps) {
  const [grades, setGrades] = useState<GradeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const query = role === 'parent' && selectedChildId ? `?studentId=${selectedChildId}` : '';
    api
      .get<{ grades: GradeEntry[] }>(`/api/grades${query}`)
      .then((res) => setGrades(res.grades))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load grades'))
      .finally(() => setLoading(false));
  }, [role, selectedChildId]);

  const graded = grades.filter((g) => g.score !== null);
  const totalEarned = graded.reduce((sum, g) => sum + (g.score ?? 0), 0);
  const totalPossible = graded.reduce((sum, g) => sum + g.maxPoints, 0);
  const averagePct = totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="text-xs font-semibold text-indigo-700">Overall Grade Average</div>
          <div className="mt-1 text-2xl font-bold text-indigo-900">
            {averagePct !== null ? `${averagePct}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-600">Graded Assignments</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{graded.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-600">Total Assigned</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{grades.length}</div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-3">
          <h3 className="text-base font-bold text-slate-900">Gradebook & Homework Status</h3>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading grades...</div>
        ) : grades.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No assignments found yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Class</th>
                  <th className="px-5 py-3">Assignment</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Score</th>
                  <th className="px-5 py-3">Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grades.map((g) => (
                  <tr key={g.assignmentId}>
                    <td className="px-5 py-3 font-medium text-slate-900">{g.className}</td>
                    <td className="px-5 py-3 text-slate-700">{g.assignmentTitle}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{g.dueDate}</td>
                    <td className="px-5 py-3">
                      {g.score !== null ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Graded
                        </span>
                      ) : g.submittedAt ? (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                          Submitted
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Not Submitted
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-900">
                      {g.score !== null ? `${g.score} / ${g.maxPoints}` : `— / ${g.maxPoints}`}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{g.feedback ?? '—'}</td>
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
