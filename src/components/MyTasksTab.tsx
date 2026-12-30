import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Diamond,
  ExternalLink,
  FolderKanban,
  Lock,
  Plus,
  Search,
  UserCheck,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import {
  formatDependencyBlockedMessage,
  getUnresolvedDependencies,
} from '@shared/automation';
import { priorityLabel, statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CreateTaskInput,
  CrossProjectTask,
  ProjectWithStats,
  TaskStatus,
  UpdateTaskInput,
} from '@shared/types';

interface MyTasksTabProps {
  lang: AppLanguage;
  allTasks: CrossProjectTask[];
  projects: ProjectWithStats[];
  myName: string;
  isReadOnly?: boolean;
  initialProjectFilter?: string;
  isSharedAssigneeView?: boolean;
  onChangeMyName: (name: string) => void;
  onClearSharedAssigneeView?: () => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onOpenProjectTask: (projectId: string, taskId: string) => void;
}

const PRIORITY_BADGE: Record<string, string> = {
  critical: 'bg-rose-50 text-rose-600 border-rose-200',
  high: 'bg-amber-50 text-amber-700 border-amber-200',
  medium: 'bg-blue-50 text-[var(--theme-accent)] border-blue-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const MyTasksTab: React.FC<MyTasksTabProps> = ({
  lang,
  allTasks,
  projects,
  myName,
  isReadOnly = false,
  initialProjectFilter = '',
  isSharedAssigneeView = false,
  onChangeMyName,
  onClearSharedAssigneeView,
  onUpdateTask,
  onCreateTask,
  onOpenProjectTask,
}) => {
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const appliedInitialProjectRef = useRef(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    completed: true,
  });

  useEffect(() => {
    if (
      !appliedInitialProjectRef.current &&
      initialProjectFilter &&
      projects.some((p) => p.id === initialProjectFilter)
    ) {
      setProjectFilter(initialProjectFilter);
      appliedInitialProjectRef.current = true;
    }
  }, [initialProjectFilter, projects]);

  // Quick add inside My Tasks
  const [quickTitle, setQuickTitle] = useState('');
  const [quickProjectId, setQuickProjectId] = useState<string>(projects[0]?.id ?? '');
  const [quickDueDate, setQuickDueDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [savingQuick, setSavingQuick] = useState(false);

  const effectiveQuickProjectId =
    projectFilter !== 'all' ? projectFilter : quickProjectId || projects[0]?.id || '';

  const handleCopyCurrentLink = async () => {
    const cleanName = myName.trim();
    const params = new URLSearchParams();
    params.set('tab', 'mytasks');
    if (projectFilter !== 'all') params.set('project', projectFilter);
    if (cleanName) params.set('assignee', cleanName);
    if (isReadOnly) params.set('mode', 'readonly');
    const url = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const knownPeople = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      for (const m of p.teamMembers ?? []) {
        const n = m.name.trim();
        if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
      }
    }
    for (const t of allTasks) {
      for (const raw of [t.owner, t.assignee, ...(t.subtasks ?? []).map((st) => st.owner)]) {
        const n = (raw || '').trim();
        if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [projects, allTasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const who = myName.trim().toLowerCase();
    return allTasks.filter((t) => {
      if (projectFilter !== 'all' && t.projectId !== projectFilter) return false;
      if (who) {
        const matchMain =
          t.owner.trim().toLowerCase() === who || t.assignee.trim().toLowerCase() === who;
        const matchSub = (t.subtasks ?? []).some(
          (st) => st.owner.trim().toLowerCase() === who
        );
        if (!matchMain && !matchSub) return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.projectName.toLowerCase().includes(q) ||
        t.projectCode.toLowerCase().includes(q) ||
        t.owner.toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q)
      );
    });
  }, [allTasks, myName, projectFilter, search]);

  const buckets = useMemo(() => {
    const overdue: CrossProjectTask[] = [];
    const today: CrossProjectTask[] = [];
    const thisWeek: CrossProjectTask[] = [];
    const later: CrossProjectTask[] = [];
    const completed: CrossProjectTask[] = [];

    for (const t of filteredTasks) {
      if (t.status === 'done') {
        completed.push(t);
        continue;
      }
      const d = daysUntilDate(t.dueDate);
      if (d !== null && d < 0) overdue.push(t);
      else if (d === 0) today.push(t);
      else if (d !== null && d > 0 && d <= 7) thisWeek.push(t);
      else later.push(t);
    }

    return [
      {
        id: 'overdue',
        title: tr(lang, 'เลยกำหนด (Overdue)', 'Overdue'),
        accent: 'text-rose-600',
        badgeBg: 'bg-rose-50 text-rose-600 border-rose-200',
        items: overdue,
      },
      {
        id: 'today',
        title: tr(lang, 'ครบกำหนดวันนี้ (Today)', 'Due Today'),
        accent: 'text-amber-600',
        badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
        items: today,
      },
      {
        id: 'week',
        title: tr(lang, 'สัปดาห์นี้ (Next 7 Days)', 'This Week'),
        accent: 'text-[var(--theme-sidebar)]',
        badgeBg: 'bg-[var(--theme-panel)] text-[var(--theme-sidebar)] border-[#E4E0F5]',
        items: thisWeek,
      },
      {
        id: 'later',
        title: tr(lang, 'ภายหลัง / ยังไม่กำหนดวัน (Later)', 'Later / Unscheduled'),
        accent: 'text-slate-600',
        badgeBg: 'bg-slate-100 text-slate-600 border-slate-200',
        items: later,
      },
      {
        id: 'completed',
        title: tr(lang, 'เสร็จสิ้นแล้ว (Completed)', 'Completed'),
        accent: 'text-emerald-600',
        badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        items: completed,
      },
    ];
  }, [filteredTasks, lang]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjectId = effectiveQuickProjectId;
    if (!quickTitle.trim() || !targetProjectId || savingQuick || isReadOnly) return;
    setSavingQuick(true);
    try {
      const prj = projects.find((p) => p.id === targetProjectId);
      const ownerName = myName.trim();
      await onCreateTask({
        projectId: targetProjectId,
        title: quickTitle.trim(),
        phase: prj?.phase ?? prj?.customPhases[0]?.id ?? '',
        priority: 'medium',
        owner: ownerName,
        assignee: ownerName,
        dueDate: quickDueDate,
      });
      setQuickTitle('');
    } finally {
      setSavingQuick(false);
    }
  };

  const activeProjectLabel = useMemo(() => {
    if (projectFilter === 'all') return '';
    const p = projects.find((item) => item.id === projectFilter);
    return p ? `${p.name} (${p.code})` : '';
  }, [projectFilter, projects]);

  const overdueCount = buckets[0].items.length;
  const todayCount = buckets[1].items.length;
  const weekCount = buckets[2].items.length;
  const doneCount = buckets[4].items.length;

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-400">
            {tr(
              lang,
              'ศูนย์รวมงานส่วนตัวข้ามทุกโปรเจ็ค แยกตามความเร่งด่วนและกำหนดส่งอัตโนมัติ',
              'Personal cross-project workspace grouped automatically by urgency & due date'
            )}
          </p>
          <h1 className="text-[28px] font-semibold tracking-tight text-slate-900 leading-tight">
            {tr(lang, 'งานของฉัน (My Tasks)', 'My Tasks')}
          </h1>
        </div>

        {/* My Name Profile Selector */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs">
          <UserCheck className="h-4 w-4 text-[var(--theme-sidebar)]" />
          <span className="text-xs font-semibold text-slate-500">
            {tr(lang, 'แสดงงานของ:', 'Show tasks for:')}
          </span>
          <input
            list="my-tasks-people"
            value={myName}
            onChange={(e) => onChangeMyName(e.target.value)}
            placeholder={tr(lang, 'ทุกคน (พิมพ์ชื่อคุณเพื่อกรอง)', 'Everyone (type your name)')}
            className="w-48 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
          />
          <datalist id="my-tasks-people">
            {knownPeople.map((person) => (
              <option key={person} value={person} />
            ))}
          </datalist>
          {myName && (
            <button
              type="button"
              onClick={() => {
                onChangeMyName('');
                onClearSharedAssigneeView?.();
              }}
              className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-500 hover:bg-slate-200"
            >
              {tr(lang, 'ดูทุกคน', 'All')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyCurrentLink()}
            title={tr(lang, 'คัดลอกลิงก์หน้า My Tasks นี้', 'Copy this My Tasks link')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            {copiedLink ? (
              <>
                <Check className="h-3 w-3 text-emerald-600" />
                {tr(lang, 'คัดลอกแล้ว', 'Copied')}
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                {tr(lang, 'คัดลอกลิงก์', 'Copy Link')}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Shared Assignee View Banner */}
      {isSharedAssigneeView && myName.trim() && (
        <div
          style={{ borderColor: 'var(--theme-panel)', backgroundColor: 'var(--theme-panel)' }}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2 text-slate-800">
            <UserCheck className="h-4 w-4 shrink-0 text-[var(--theme-accent)]" />
            <span>
              {tr(lang, 'กำลังแสดงงานที่รับผิดชอบของ', 'Viewing assigned tasks for')}{' '}
              <strong className="font-bold text-slate-900">{myName.trim()}</strong>
              {activeProjectLabel ? (
                <>
                  {' · '}
                  <span className="font-medium text-slate-600">{activeProjectLabel}</span>
                </>
              ) : (
                <>
                  {' · '}
                  <span className="font-medium text-slate-600">
                    {tr(lang, 'ทุกโปรเจ็ค', 'All Projects')}
                  </span>
                </>
              )}
              {isReadOnly && (
                <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                  {tr(lang, 'ดูอย่างเดียว', 'Read-Only')}
                </span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onChangeMyName('');
              setProjectFilter('all');
              onClearSharedAssigneeView?.();
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            {tr(lang, 'แสดงงานทุกคน', 'Show Everyone')}
          </button>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="soft-card p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-500">
            <AlertCircle className="h-3.5 w-3.5" />
            {tr(lang, 'เลยกำหนด', 'Overdue')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{overdueCount}</div>
        </div>
        <div className="soft-card p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-600">
            <Clock className="h-3.5 w-3.5" />
            {tr(lang, 'ครบกำหนดวันนี้', 'Due Today')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{todayCount}</div>
        </div>
        <div className="soft-card p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--theme-sidebar)]">
            <Calendar className="h-3.5 w-3.5" />
            {tr(lang, 'สัปดาห์นี้', 'This Week')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{weekCount}</div>
        </div>
        <div className="soft-card p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {tr(lang, 'เสร็จสิ้นแล้ว', 'Completed')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{doneCount}</div>
        </div>
      </div>

      {/* Filter & Quick Add Bar */}
      <div className="soft-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(lang, 'ค้นหางานข้ามทุกโปรเจ็ค...', 'Search tasks across all projects...')}
              className="w-full rounded-full border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
          >
            <option value="all">
              {tr(lang, `ทุกโปรเจ็ค (${projects.length})`, `All Projects (${projects.length})`)}
            </option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.code}] {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Quick Add Task to Any Project */}
        {projects.length > 0 && !isReadOnly && (
          <form
            onSubmit={(e) => void handleQuickAdd(e)}
            className="flex flex-wrap items-center gap-2 border-t border-[#F0EEF8] pt-2.5"
          >
            <Plus className="h-4 w-4 text-[var(--theme-sidebar)] shrink-0" />
            <input
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={
                myName.trim()
                  ? tr(
                      lang,
                      `เพิ่มงานด่วนมอบหมายให้ ${myName.trim()}...`,
                      `Quick add a task assigned to ${myName.trim()}...`
                    )
                  : tr(lang, 'เพิ่มงานด่วนเข้าโปรเจ็ค...', 'Quick add a task to any project...')
              }
              className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
            />
            <select
              value={effectiveQuickProjectId}
              onChange={(e) => setQuickProjectId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={quickDueDate}
              onChange={(e) => setQuickDueDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            />
            <button
              type="submit"
              disabled={savingQuick || !quickTitle.trim()}
              className="theme-btn-primary rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              {tr(lang, 'เพิ่มงาน', 'Add Task')}
            </button>
          </form>
        )}
      </div>

      {/* Grouped Buckets */}
      <div className="space-y-3">
        {buckets.map((bucket) => {
          const isCollapsed = Boolean(collapsed[bucket.id]);
          return (
            <div key={bucket.id} className="soft-card overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  setCollapsed((prev) => ({ ...prev, [bucket.id]: !prev[bucket.id] }))
                }
                className="flex w-full items-center justify-between bg-slate-50 px-4 py-2.5 text-left hover:bg-[#F3F1FC] transition"
              >
                <div className="flex items-center gap-2">
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                  <span className={`text-xs font-bold ${bucket.accent}`}>{bucket.title}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${bucket.badgeBg}`}
                  >
                    {bucket.items.length}
                  </span>
                </div>
              </button>

              {!isCollapsed && (
                <div className="divide-y divide-slate-200">
                  {bucket.items.length === 0 ? (
                    <div className="px-5 py-4 text-xs text-slate-400">
                      {tr(lang, 'ไม่มีงานในหมวดนี้', 'No tasks in this bucket')}
                    </div>
                  ) : (
                    bucket.items.map((task) => {
                      const isDone = task.status === 'done';
                      const unresolvedDeps = getUnresolvedDependencies(
                        task.dependsOn,
                        allTasks,
                        task.id
                      );
                      const isDepBlocked = !isDone && unresolvedDeps.length > 0;
                      const phaseName =
                        task.projectPhases.find((p) => p.id === task.phase)?.shortLabel ??
                        task.phase;
                      const who = myName.trim().toLowerCase();
                      const isDirectOwner =
                        Boolean(who) &&
                        (task.owner.trim().toLowerCase() === who ||
                          task.assignee.trim().toLowerCase() === who);
                      const matchedSubtasks = who
                        ? (task.subtasks ?? []).filter(
                            (st) => st.owner.trim().toLowerCase() === who
                          )
                        : [];
                      const showSubtaskBadge = Boolean(who) && !isDirectOwner && matchedSubtasks.length > 0;
                      const matchedSubDone = matchedSubtasks.filter((st) => st.isCompleted).length;
                      return (
                        <div
                          key={task.id}
                          className="group flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 transition text-xs"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <button
                              type="button"
                              disabled={isReadOnly}
                              onClick={() =>
                                void onUpdateTask({
                                  id: task.id,
                                  status: isDone ? 'in_progress' : 'done',
                                  actor: myName || 'Team',
                                })
                              }
                              title={
                                isDepBlocked
                                  ? formatDependencyBlockedMessage(unresolvedDeps, lang)
                                  : isDone
                                  ? tr(lang, 'ยกเลิกเสร็จสิ้น', 'Mark incomplete')
                                  : tr(lang, 'ทำเครื่องหมายว่าเสร็จสิ้น', 'Mark complete')
                              }
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                                isDone
                                  ? 'border-emerald-500 bg-emerald-500 text-white'
                                  : isDepBlocked
                                  ? 'border-rose-200 bg-rose-50 text-rose-500 hover:border-rose-400'
                                  : 'border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500'
                              } ${isReadOnly ? 'cursor-default opacity-70' : ''}`}
                            >
                              {isDepBlocked ? (
                                <Lock className="h-2.5 w-2.5 stroke-[2.5]" />
                              ) : (
                                <Check className="h-3 w-3 stroke-[3]" />
                              )}
                            </button>

                            {task.isMilestone && (
                              <Diamond className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                            )}

                            <button
                              type="button"
                              onClick={() => onOpenProjectTask(task.projectId, task.id)}
                              className={`truncate text-left font-semibold hover:text-[var(--theme-sidebar)] transition ${
                                isDone ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {task.title}
                            </button>

                            {isDepBlocked && (
                              <span
                                title={formatDependencyBlockedMessage(unresolvedDeps, lang)}
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600"
                              >
                                <Lock className="h-2.5 w-2.5" />
                                {tr(lang, `รอ ${unresolvedDeps.length}`, `Wait ${unresolvedDeps.length}`)}
                              </span>
                            )}

                            {showSubtaskBadge && (
                              <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {tr(lang, 'งานย่อยของคุณ', 'Your subtasks')} {matchedSubDone}/{matchedSubtasks.length}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => onOpenProjectTask(task.projectId, task.id)}
                              className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--theme-panel)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--theme-sidebar)] hover:opacity-80"
                            >
                              <FolderKanban className="h-2.5 w-2.5" />
                              {task.projectCode || task.projectName}
                              {phaseName ? ` · ${phaseName}` : ''}
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                PRIORITY_BADGE[task.priority] ?? PRIORITY_BADGE.medium
                              }`}
                            >
                              {priorityLabel(task.priority, lang)}
                            </span>

                            <select
                              value={task.status}
                              disabled={isReadOnly}
                              onChange={(e) =>
                                void onUpdateTask({
                                  id: task.id,
                                  status: e.target.value as TaskStatus,
                                  actor: myName || 'Team',
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 disabled:opacity-70"
                            >
                              <option value="todo">{statusLabel('todo', lang)}</option>
                              <option value="pending">{statusLabel('pending', lang)}</option>
                              <option value="in_progress">{statusLabel('in_progress', lang)}</option>
                              <option value="hold">{statusLabel('hold', lang)}</option>
                              <option value="done">{statusLabel('done', lang)}</option>
                            </select>

                            <input
                              type="date"
                              value={task.dueDate || ''}
                              disabled={isReadOnly}
                              onChange={(e) =>
                                void onUpdateTask({
                                  id: task.id,
                                  dueDate: e.target.value,
                                  actor: myName || 'Team',
                                })
                              }
                              className="rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] text-slate-600 hover:border-slate-200 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none disabled:opacity-70"
                            />

                            <button
                              type="button"
                              onClick={() => onOpenProjectTask(task.projectId, task.id)}
                              title={tr(lang, 'เปิดในโปรเจ็ค', 'Open in project')}
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-[var(--theme-sidebar)]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
