import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderOpen,
  History,
  Layers,
  ListTodo,
  Plus,
  Share2,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  NextStepRecommendation,
  PhaseDefinition,
  ProjectDetailBundle,
  ProjectFileItem,
  ProjectPhase,
  Task,
  TaskStatus,
} from '@shared/types';

export type DashboardFocus = 'all' | 'due_soon' | 'attention';

interface OverviewTabProps {
  lang: AppLanguage;
  bundle: ProjectDetailBundle;
  phases: PhaseDefinition[];
  focusMode: DashboardFocus;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: () => void;
  onExecuteRecommendation: (rec: NextStepRecommendation) => Promise<void>;
  onChangePhase: (phase: ProjectPhase) => Promise<void>;
  onToggleTaskDone: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  onOpenTaskById: (taskId: string) => void;
  onOpenTasks: () => void;
  onOpenDocuments?: () => void;
  onOpenCalendar: () => void;
  onOpenAiTab: () => void;
  onOpenAddTask: () => void;
  onOpenImportAnalyze: () => void;
  onOpenManagePhases: () => void;
  onOpenShareModal: () => void;
  onlineCount: number;
  onExportExcel: () => Promise<void>;
  onExportPdf: () => Promise<void>;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(base: Date, weekOffset: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMon + weekOffset * 7);
  return d;
}

const WEEKDAY_SHORT_TH = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const WEEKDAY_SHORT_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const OverviewTab: React.FC<OverviewTabProps> = ({
  lang,
  bundle,
  phases,
  focusMode,
  searchQuery,
  onExecuteRecommendation,
  onChangePhase,
  onToggleTaskDone,
  onOpenTaskById,
  onOpenTasks,
  onOpenDocuments,
  onOpenCalendar,
  onOpenAiTab,
  onOpenAddTask,
  onOpenImportAnalyze,
  onOpenManagePhases,
  onOpenShareModal,
  onlineCount,
  onExportExcel,
}) => {
  const { project, tasks, guidelines, recommendations } = bundle;
  const { stats } = project;

  const todayIso = toIsoDate(new Date());
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [reportWindow, setReportWindow] = useState<'today' | 'week' | 'month'>('week');
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [showPhasePicker, setShowPhasePicker] = useState(false);
  const [selectedPhaseIds, setSelectedPhaseIds] = useState<string[] | null>(null);
  const [recentFiles, setRecentFiles] = useState<ProjectFileItem[]>([]);

  useEffect(() => {
    let active = true;
    if (!window.voxpilot.files) return;
    window.voxpilot.files
      .list(project.id)
      .then((list) => {
        if (active) setRecentFiles(list.slice(0, 4));
      })
      .catch(() => {
        if (active) setRecentFiles([]);
      });
    return () => {
      active = false;
    };
  }, [project.id, bundle.project.updatedAt]);

  const storageKey = `pm_dashboard_selected_phases_${project.id}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setSelectedPhaseIds(parsed.map(String));
          return;
        }
      }
    } catch {
      // ignore
    }
    setSelectedPhaseIds(null);
  }, [storageKey]);

  const persistSelectedPhases = (next: string[] | null) => {
    setSelectedPhaseIds(next);
    try {
      if (next === null) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Filtered tasks based on global search & PM focus bar
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (focusMode === 'due_soon') {
        if (t.status === 'done') return false;
        const d = daysUntilDate(t.dueDate);
        if (d === null || d < 0 || d > 7) return false;
      } else if (focusMode === 'attention') {
        if (t.status === 'done') return false;
        const d = daysUntilDate(t.dueDate);
        if ((d === null || d >= 0) && t.status !== 'hold') return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.owner.toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [tasks, searchQuery, focusMode]);

  // Category Breakdown Aggregation (tags[0] + Uncategorized)
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; total: number; done: number }>();
    for (const cat of project.customCategories ?? []) {
      const clean = cat.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), { label: clean, total: 0, done: 0 });
      }
    }
    for (const t of filteredTasks) {
      const raw = (t.tags?.[0] ?? '').trim();
      const key = raw ? raw.toLowerCase() : '__uncategorized__';
      const label = raw || tr(lang, 'ยังไม่ระบุหมวดหมู่', 'Uncategorized');
      const existing = map.get(key) ?? { label, total: 0, done: 0 };
      existing.total += 1;
      if (t.status === 'done') existing.done += 1;
      map.set(key, existing);
    }
    return Array.from(map.values())
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [filteredTasks, project.customCategories, lang]);

  // Cross-Task Recent Activity & Audit Feed
  const recentAuditFeed = useMemo(() => {
    const items: Array<{
      id: string;
      taskId: string;
      taskTitle: string;
      actor: string;
      summary: string;
      createdAt: string;
      isComment: boolean;
    }> = [];
    for (const t of tasks) {
      for (const act of t.activities ?? []) {
        items.push({
          id: `act_${act.id}`,
          taskId: t.id,
          taskTitle: t.title,
          actor: act.actor || 'Team',
          summary: act.detail ? `${act.action} · ${act.detail}` : act.action,
          createdAt: act.createdAt,
          isComment: false,
        });
      }
      for (const c of t.comments ?? []) {
        items.push({
          id: `cmt_${c.id}`,
          taskId: t.id,
          taskTitle: t.title,
          actor: c.author || 'Team',
          summary: c.text,
          createdAt: c.createdAt,
          isComment: true,
        });
      }
    }
    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return items.slice(0, 5);
  }, [tasks]);

  // 7-Day Week Strip model
  const weekDays = useMemo(() => {
    const mon = getMondayOfWeek(new Date(), weekOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      const iso = toIsoDate(d);
      const dayTasks = filteredTasks.filter((t) => t.dueDate === iso || t.startDate === iso);
      const hasOverdueOrHold = dayTasks.some(
        (t) => t.status === 'hold' || (t.status !== 'done' && (daysUntilDate(t.dueDate) ?? 0) < 0)
      );
      const hasDone = dayTasks.some((t) => t.status === 'done');
      const hasOpen = dayTasks.some((t) => t.status !== 'done');
      return {
        iso,
        dayNum: d.getDate(),
        weekday: lang === 'th' ? WEEKDAY_SHORT_TH[i] : WEEKDAY_SHORT_EN[i],
        dateObj: d,
        tasks: dayTasks,
        hasOverdueOrHold,
        hasDone,
        hasOpen,
      };
    });
  }, [weekOffset, filteredTasks, lang]);

  const weekRangeLabel = useMemo(() => {
    const first = weekDays[0]?.dateObj;
    const last = weekDays[6]?.dateObj;
    if (!first || !last) return '';
    const monthStr = first.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
      month: 'long',
    });
    return `${monthStr} ${first.getDate()}–${last.getDate()}`;
  }, [weekDays, lang]);

  const selectedDayTasks = useMemo(() => {
    const exact = filteredTasks.filter(
      (t) => t.dueDate === selectedDayIso || t.startDate === selectedDayIso
    );
    if (exact.length > 0) return exact.slice(0, 4);
    return filteredTasks
      .filter((t) => t.status !== 'done')
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'))
      .slice(0, 3);
  }, [filteredTasks, selectedDayIso]);

  const hasExactTasksForSelectedDay = useMemo(
    () => filteredTasks.some((t) => t.dueDate === selectedDayIso || t.startDate === selectedDayIso),
    [filteredTasks, selectedDayIso]
  );

  // Weekly Reports 4 KPI Cards
  const reportCounts = useMemo(() => {
    const scope = filteredTasks.filter((t) => {
      if (reportWindow === 'month') return true;
      const d = daysUntilDate(t.dueDate || t.startDate);
      if (d === null) return true;
      if (reportWindow === 'today') return d <= 1;
      return d <= 7;
    });
    const active = scope.length;
    const inProg = scope.filter((t) => t.status === 'in_progress').length;
    const done = scope.filter((t) => t.status === 'done').length;
    const attention = scope.filter(
      (t) => t.status === 'hold' || (t.status !== 'done' && (daysUntilDate(t.dueDate) ?? 0) < 0)
    ).length;
    return { active, inProg, done, attention };
  }, [filteredTasks, reportWindow]);

  // Phase Metrics + Phase Picker
  const allPhaseMetrics = useMemo(() => {
    return phases.map((p) => {
      const pTasks = filteredTasks.filter((t) => t.phase === p.id);
      const total = pTasks.length;
      const done = pTasks.filter((t) => t.status === 'done').length;
      const pct = total === 0 ? 0 : Math.round((done / total) * 100);
      return {
        id: p.id,
        shortLabel: p.shortLabel,
        label: p.label,
        total,
        done,
        pct,
      };
    });
  }, [phases, filteredTasks]);

  const effectiveSelectedIds = useMemo(() => {
    const valid = new Set(phases.map((p) => p.id));
    if (selectedPhaseIds !== null) {
      return new Set(selectedPhaseIds.filter((id) => valid.has(id)));
    }
    const used = allPhaseMetrics.filter((p) => p.total > 0).map((p) => p.id);
    if (used.length > 0) return new Set(used);
    return new Set([project.phase]);
  }, [selectedPhaseIds, phases, allPhaseMetrics, project.phase]);

  const toggleSelectedPhase = (phaseId: string) => {
    const current = new Set(effectiveSelectedIds);
    if (current.has(phaseId)) current.delete(phaseId);
    else current.add(phaseId);
    persistSelectedPhases(Array.from(current));
  };

  const phaseSeries = useMemo(
    () => allPhaseMetrics.filter((p) => effectiveSelectedIds.has(p.id)),
    [allPhaseMetrics, effectiveSelectedIds]
  );

  // Circular ring SVG math
  const ringR = 25;
  const ringCirc = 2 * Math.PI * ringR;
  const checklistPct =
    guidelines.length === 0
      ? 100
      : Math.round((guidelines.filter((g) => g.isCompleted).length / guidelines.length) * 100);

  const openTaskCount = tasks.filter((t) => t.status !== 'done').length;
  const activePhaseObj = phases.find((p) => p.id === project.phase);

  return (
    <div className="grid grid-cols-1 gap-5 pb-6 xl:grid-cols-12 items-start">
      {/* ================================================================ */}
      {/* LEFT / CENTER EXECUTIVE OVERVIEW AREA (8 cols)                   */}
      {/* ================================================================ */}
      <div className="space-y-5 xl:col-span-8">
        {/* 1. EXECUTIVE PROJECT HEADER BANNER */}
        <section className="theme-hero-banner relative overflow-hidden rounded-xl px-6 py-5 text-white shadow-sm">
          {/* Subtle Architectural Grid Accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-white/95">
                  {project.code}
                </span>
                {phases.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                    <Layers className="h-3 w-3 opacity-80" />
                    <select
                      value={
                        phases.some((p) => p.id === project.phase)
                          ? project.phase
                          : phases[0]?.id ?? ''
                      }
                      onChange={(e) => void onChangePhase(e.target.value as ProjectPhase)}
                      className="appearance-none bg-transparent pr-1 font-medium text-white focus:outline-none cursor-pointer [&>option]:text-slate-900"
                    >
                      {phases.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.shortLabel}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="h-3 w-3 opacity-75" />
                  </div>
                )}
                {project.clientName && (
                  <span className="text-[11px] text-white/75">· {project.clientName}</span>
                )}
              </div>

              <h1 className="mt-2 text-2xl font-bold tracking-tight leading-snug truncate">
                {project.name}
              </h1>
              <p className="mt-1 text-xs text-white/80">
                {tr(
                  lang,
                  `สถานะความคืบหน้า: เสร็จสิ้นแล้ว ${stats.doneTasks} จากทั้งหมด ${stats.totalTasks} รายการ`,
                  `Completion status: ${stats.doneTasks} of ${stats.totalTasks} tasks completed`
                )}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddTask}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 shadow-xs hover:bg-slate-100 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {tr(lang, 'เพิ่มงานใหม่', 'New Task')}
                </button>
                <button
                  type="button"
                  onClick={() => void onExportExcel()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {tr(lang, 'ส่งออก Excel', 'Export Excel')}
                </button>
              </div>
            </div>

            {/* Right Executive KPI Summary Box */}
            <div className="hidden sm:flex flex-col items-end justify-center rounded-lg border border-white/15 bg-black/15 px-5 py-3.5 backdrop-blur-xs">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-white/70">
                {tr(lang, 'ความคืบหน้ารวม', 'Overall Progress')}
              </span>
              <span className="mt-1 text-3xl font-bold leading-none tabular-nums">
                {stats.progressPercent}%
              </span>
              <span className="mt-1.5 text-[11px] text-white/80">
                {project.targetGoLive
                  ? `${tr(lang, 'กำหนดส่ง', 'Target')}: ${project.targetGoLive}`
                  : activePhaseObj?.shortLabel || tr(lang, 'ไม่ระบุเฟส', 'General')}
              </span>
            </div>
          </div>
        </section>

        {/* 2. 4-COLUMN EXECUTIVE KPI METRICS */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
              {tr(lang, 'สรุปสถานะงาน (Task Summary)', 'Executive Summary')}
            </h2>
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
              {(
                [
                  { id: 'today', label: tr(lang, 'วันนี้', 'Today') },
                  { id: 'week', label: tr(lang, 'สัปดาห์นี้', 'Week') },
                  { id: 'month', label: tr(lang, 'ทั้งหมด', 'All') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportWindow(tab.id)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    reportWindow === tab.id
                      ? 'bg-slate-900 font-semibold text-white'
                      : 'font-medium text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {/* KPI 1: Total Tasks */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col justify-between p-4 text-left transition hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {tr(lang, 'งานทั้งหมด', 'Total Tasks')}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                  <ListTodo className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {reportCounts.active}
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {tr(lang, 'รายการ', 'items')}
                </span>
              </div>
            </button>

            {/* KPI 2: In Progress */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col justify-between p-4 text-left transition hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {tr(lang, 'กำลังดำเนินการ', 'In Progress')}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-50 text-blue-700">
                  <Clock className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {reportCounts.inProg}
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {tr(lang, 'รายการ', 'active')}
                </span>
              </div>
            </button>

            {/* KPI 3: Completed */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col justify-between p-4 text-left transition hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {tr(lang, 'เสร็จสิ้นแล้ว', 'Completed')}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {reportCounts.done}
                </span>
                <span className="text-[11px] font-medium text-emerald-600">
                  {stats.progressPercent}%
                </span>
              </div>
            </button>

            {/* KPI 4: Hold / Overdue */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col justify-between p-4 text-left transition hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {tr(lang, 'เลยกำหนด / Hold', 'Attention')}
                </span>
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-md ${
                    reportCounts.attention > 0
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <AlertCircle className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span
                  className={`text-2xl font-bold tabular-nums ${
                    reportCounts.attention > 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {reportCounts.attention}
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {tr(lang, 'ต้องติดตาม', 'flagged')}
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* 3. STRUCTURED 7-DAY SCHEDULE STRIP */}
        <section className="soft-card p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-bold text-slate-900">{weekRangeLabel}</h2>
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-slate-600">
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w - 1)}
                  title={tr(lang, 'สัปดาห์ก่อนหน้า', 'Previous week')}
                  className="rounded-md p-1 hover:bg-white hover:text-slate-900 transition"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w + 1)}
                  title={tr(lang, 'สัปดาห์ถัดไป', 'Next week')}
                  className="rounded-md p-1 hover:bg-white hover:text-slate-900 transition"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {weekOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setWeekOffset(0);
                    setSelectedDayIso(todayIso);
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline"
                >
                  {tr(lang, 'กลับวันนี้', 'Today')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              {tr(lang, 'มุมมองปฏิทิน', 'Calendar')}
            </button>
          </div>

          {/* 7-Day Horizontal Grid */}
          <div className="grid grid-cols-7 gap-1.5 rounded-lg border border-slate-100 bg-slate-50/70 p-2">
            {weekDays.map((day) => {
              const isSelected = day.iso === selectedDayIso;
              const isToday = day.iso === todayIso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelectedDayIso(day.iso)}
                  style={isSelected ? { backgroundColor: 'var(--theme-sidebar)' } : undefined}
                  className={`flex flex-col items-center justify-center rounded-lg py-2.5 transition ${
                    isSelected
                      ? 'text-white shadow-xs'
                      : 'text-slate-800 hover:bg-white hover:shadow-2xs'
                  }`}
                >
                  <span
                    className={`text-[10.5px] font-medium ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {day.weekday}
                  </span>
                  <span
                    className={`mt-0.5 text-sm font-bold tabular-nums ${
                      isToday && !isSelected ? 'text-blue-700 underline decoration-2 underline-offset-2' : ''
                    }`}
                  >
                    {day.dayNum}
                  </span>
                  <div className="mt-1.5 flex h-1.5 items-center gap-1">
                    {day.hasOverdueOrHold && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-rose-400' : 'bg-rose-600'
                        }`}
                      />
                    )}
                    {day.hasOpen && !day.hasOverdueOrHold && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-blue-300' : 'bg-blue-600'
                        }`}
                      />
                    )}
                    {day.hasDone && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-emerald-300' : 'bg-emerald-600'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Tasks on Selected Day (or Next Upcoming) */}
          {selectedDayTasks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] font-semibold text-slate-500">
                {hasExactTasksForSelectedDay
                  ? tr(lang, `กำหนดการวันที่ ${selectedDayIso}:`, `Schedule on ${selectedDayIso}:`)
                  : tr(lang, 'งานที่ต้องดำเนินการถัดไป:', 'Upcoming tasks:')}
              </span>
              {selectedDayTasks.map((task: Task) => {
                const isDone = task.status === 'done';
                return (
                  <div
                    key={task.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs hover:border-slate-300 transition"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void onToggleTaskDone(task.id, isDone ? 'in_progress' : 'done')
                      }
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        isDone
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 text-transparent hover:border-slate-500'
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTaskById(task.id)}
                      className={`max-w-[200px] truncate font-medium ${
                        isDone ? 'line-through text-slate-400' : 'text-slate-800'
                      }`}
                    >
                      {task.title}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. DUAL PROGRESS MONITORS */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Left White Ring Card */}
          <div className="soft-card flex items-center justify-between gap-4 px-5 py-4">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {tr(lang, 'ดัชนีงาน', 'Task Completion')}
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                {tr(lang, 'ความคืบหน้าการส่งมอบ', 'Delivery Progress')}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {stats.doneTasks} / {stats.totalTasks} {tr(lang, 'รายการเสร็จสิ้น', 'tasks done')}
              </div>
            </div>
            <div className="flex items-center border-l border-slate-100 pl-4">
              <div className="relative h-16 w-16 shrink-0">
                <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="4.5"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke="var(--theme-accent)"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={
                      ringCirc - (ringCirc * Math.max(2, stats.progressPercent)) / 100
                    }
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-900 tabular-nums">
                  {stats.progressPercent}%
                </span>
              </div>
            </div>
          </div>

          {/* Right Executive Navy Quality Ring Card */}
          <div
            style={{ backgroundColor: 'var(--theme-sidebar)' }}
            className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 px-5 py-4 text-white shadow-sm"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {tr(lang, 'ดัชนีคุณภาพ', 'Quality Index')}
              </div>
              <div className="mt-0.5 text-sm font-bold text-white">
                {tr(lang, 'เช็คลิสต์ & ความพร้อม', 'Health & Compliance')}
              </div>
              <div className="mt-1 text-xs text-slate-300 tabular-nums">
                {tr(
                  lang,
                  `เช็คลิสต์ ${checklistPct}% · เอกสาร ${stats.approvedDocs}/${stats.totalDocs}`,
                  `Checklist ${checklistPct}% · Docs ${stats.approvedDocs}/${stats.totalDocs}`
                )}
              </div>
            </div>
            <div className="flex items-center border-l border-white/15 pl-4">
              <div className="relative h-16 w-16 shrink-0">
                <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="4.5"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={
                      ringCirc - (ringCirc * Math.max(2, stats.healthScore)) / 100
                    }
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white tabular-nums">
                  {stats.healthScore}%
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ================================================================ */}
      {/* RIGHT STRUCTURED EXECUTIVE PANEL (4 cols)                        */}
      {/* ================================================================ */}
      <aside className="space-y-5 xl:col-span-4">
        {/* 1. 2x2 EXECUTIVE QUICK ACTIONS */}
        <div className="soft-card p-4">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            {tr(lang, 'การดำเนินการด่วน (Quick Actions)', 'Quick Actions')}
          </h2>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenTasks}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-left hover:border-slate-300 hover:bg-white transition"
            >
              <div className="flex items-center justify-between">
                <span
                  style={{ backgroundColor: 'var(--theme-sidebar)' }}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-white"
                >
                  <ListTodo className="h-3.5 w-3.5" />
                </span>
                <span className="text-xs font-bold text-slate-700 tabular-nums">{openTaskCount}</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="truncate text-xs font-semibold text-slate-800">
                  {tr(lang, 'บอร์ดงาน', 'Task Board')}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 transition" />
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenImportAnalyze}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-left hover:border-slate-300 hover:bg-white transition"
            >
              <div className="flex items-center justify-between">
                <span
                  style={{ backgroundColor: 'var(--theme-hero)' }}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-white"
                >
                  <FileUp className="h-3.5 w-3.5" />
                </span>
                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600">
                  XLSX
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="truncate text-xs font-semibold text-slate-800">
                  {tr(lang, 'นำเข้าเอกสาร', 'Import Files')}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 transition" />
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenAiTab}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-left hover:border-slate-300 hover:bg-white transition"
            >
              <div className="flex items-center justify-between">
                <span
                  style={{ backgroundColor: 'var(--theme-accent)' }}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-white"
                >
                  <Bot className="h-3.5 w-3.5" />
                </span>
                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-blue-700">
                  AI
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="truncate text-xs font-semibold text-slate-800">
                  {tr(lang, 'ผู้ช่วย AI', 'AI Co-Pilot')}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 transition" />
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenShareModal}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-left hover:border-slate-300 hover:bg-white transition"
            >
              <div className="flex items-center justify-between">
                <span
                  style={{ backgroundColor: 'var(--theme-cyan)' }}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-white"
                >
                  <Share2 className="h-3.5 w-3.5" />
                </span>
                <span className="text-xs font-bold text-slate-700 tabular-nums">{onlineCount}</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="truncate text-xs font-semibold text-slate-800">
                  {tr(lang, 'แชร์ทีมงาน', 'Team Share')}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 transition" />
              </div>
            </button>
          </div>
        </div>

        {/* 2. PHASE PROGRESS ANALYTICS CARD */}
        <div className="soft-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {tr(lang, 'สถิติความคืบหน้าแต่ละเฟส', 'Phase Analytics')}
            </h2>
            <button
              type="button"
              onClick={() => setShowPhasePicker((v) => !v)}
              title={tr(lang, 'เลือกเฟสที่ต้องการแสดง', 'Select phases to display')}
              style={
                showPhasePicker
                  ? { backgroundColor: 'var(--theme-sidebar)', color: '#FFFFFF', borderColor: 'transparent' }
                  : undefined
              }
              className="panze-icon-btn h-7 w-7"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>

          {showPhasePicker && (
            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">
                  {tr(lang, 'เลือกเฟสที่ต้องการแสดง', 'Choose phases')}
                </span>
                <div className="flex items-center gap-2 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => persistSelectedPhases(null)}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    {tr(lang, 'เฉพาะที่มีงาน', 'Used')}
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => persistSelectedPhases(phases.map((p) => p.id))}
                    className="font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {tr(lang, 'ทั้งหมด', 'All')}
                  </button>
                </div>
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                {allPhaseMetrics.map((ph) => (
                  <label
                    key={ph.id}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1 hover:bg-white"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={effectiveSelectedIds.has(ph.id)}
                        onChange={() => toggleSelectedPhase(ph.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                      <span className="truncate font-medium text-slate-800">{ph.shortLabel}</span>
                    </span>
                    <span className="text-[10.5px] text-slate-500 tabular-nums">
                      {ph.done}/{ph.total}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                {activePhaseObj?.shortLabel ?? tr(lang, 'ภาพรวมโปรเจ็ค', 'OVERALL')}
              </div>
              <div className="mt-0.5 text-2xl font-bold text-slate-900 tabular-nums">
                {hoveredBarIdx !== null && phaseSeries[hoveredBarIdx]
                  ? `${phaseSeries[hoveredBarIdx].pct}%`
                  : `${stats.progressPercent}%`}
              </div>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`rounded-md p-1.5 transition ${
                  chartType === 'bar'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setChartType('line')}
                className={`rounded-md p-1.5 transition ${
                  chartType === 'line'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {phaseSeries.length === 0 ? (
            <div className="py-8 text-center space-y-2.5">
              <p className="text-xs text-slate-500">
                {phases.length === 0
                  ? tr(lang, 'ยังไม่ได้กำหนดเฟสของโปรเจ็ค', 'No custom phases defined yet')
                  : tr(lang, 'กดปุ่มตัวกรองด้านบนเพื่อเลือกเฟส', 'Select phases above to view chart')}
              </p>
              {phases.length === 0 && (
                <button
                  type="button"
                  onClick={onOpenManagePhases}
                  className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-[11px] font-semibold"
                >
                  <Plus className="h-3 w-3" />
                  {tr(lang, 'กำหนดเฟสเอง', 'Define Phases')}
                </button>
              )}
            </div>
          ) : chartType === 'bar' ? (
            <div className="mt-4 flex h-40 items-end justify-around gap-2">
              {phaseSeries.slice(0, 7).map((ph, idx) => {
                const isActive = ph.id === project.phase || hoveredBarIdx === idx;
                const fillPct = ph.total === 0 ? 6 : Math.max(10, ph.pct);
                return (
                  <div
                    key={ph.id}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onMouseLeave={() => setHoveredBarIdx(null)}
                    title={`${ph.shortLabel}: ${ph.done}/${ph.total} (${ph.pct}%)`}
                    className="flex h-full flex-col items-center justify-end gap-2 cursor-pointer"
                  >
                    <div className="relative flex h-28 w-4 items-end overflow-hidden rounded-t-sm bg-slate-100">
                      <div
                        className="w-full rounded-t-sm transition-all duration-300"
                        style={{
                          height: `${fillPct}%`,
                          backgroundColor: isActive ? 'var(--theme-accent)' : 'var(--theme-cyan)',
                        }}
                      />
                    </div>
                    <span
                      className={`max-w-[46px] truncate text-[10px] font-semibold ${
                        isActive ? 'text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      {ph.shortLabel.slice(0, 6)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4">
              <svg viewBox="0 0 260 120" className="h-36 w-full overflow-visible">
                {(() => {
                  const pts = phaseSeries.slice(0, 7).map((ph, i, arr) => ({
                    x: arr.length > 1 ? 16 + (i * 228) / (arr.length - 1) : 130,
                    y: 16 + ((100 - ph.pct) / 100) * 76,
                    ph,
                  }));
                  const d = pts
                    .map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`))
                    .join(' ');
                  return (
                    <>
                      <path
                        d={d}
                        fill="none"
                        stroke="var(--theme-accent)"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {pts.map((p, idx) => (
                        <g
                          key={p.ph.id}
                          onMouseEnter={() => setHoveredBarIdx(idx)}
                          onMouseLeave={() => setHoveredBarIdx(null)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r="3.5"
                            fill="#FFFFFF"
                            stroke="var(--theme-sidebar)"
                            strokeWidth="2"
                          />
                          <text
                            x={p.x}
                            y="112"
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="600"
                            fill="#64748B"
                          >
                            {p.ph.shortLabel.slice(0, 6)}
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </div>
          )}
        </div>

        {/* 3. RECOMMENDED NEXT STEPS */}
        {recommendations.length > 0 && (
          <div className="soft-card p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {tr(lang, 'ข้อเสนอแนะถัดไป', 'Recommended Actions')}
            </div>
            {recommendations.slice(0, 2).map((rec) => (
              <div
                key={rec.id}
                className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900">{rec.title}</div>
                  <div className="truncate text-[10.5px] text-slate-500">{rec.reason}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void onExecuteRecommendation(rec)}
                  className="theme-btn-primary shrink-0 rounded-md px-2.5 py-1 text-[10.5px] font-semibold"
                >
                  {tr(lang, 'ดำเนินการ', 'Execute')}
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>

      {/* ================================================================ */}
      {/* FULL-WIDTH EXECUTIVE INSIGHTS STRIP (Category + Vault + Audit)   */}
      {/* ================================================================ */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3 xl:col-span-12">
        {/* 1. CATEGORY BREAKDOWN */}
        <div className="soft-card p-4 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Tag className="h-3.5 w-3.5 text-slate-400" />
              {tr(lang, 'สรุปงานตามหมวดหมู่', 'Category Breakdown')}
            </h2>
            <button
              type="button"
              onClick={onOpenTasks}
              className="text-[11px] font-semibold text-[var(--theme-accent)] hover:underline"
            >
              {tr(lang, 'ดูงานทั้งหมด ›', 'View Tasks ›')}
            </button>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-400">
              {tr(lang, 'ยังไม่มีงานในโปรเจ็คนี้', 'No tasks in this project yet')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {categoryBreakdown.map((cat) => {
                const pct = cat.total === 0 ? 0 : Math.round((cat.done / cat.total) * 100);
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={onOpenTasks}
                    className="block w-full rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-left hover:border-slate-200 hover:bg-white transition"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-800">{cat.label}</span>
                      <span className="shrink-0 text-[11px] font-medium text-slate-500 tabular-nums">
                        {cat.done}/{cat.total} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(cat.done > 0 ? 6 : 0, pct)}%`,
                          backgroundColor: pct === 100 ? '#10B981' : 'var(--theme-accent)',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. RECENT PROJECT VAULT FILES */}
        <div className="soft-card p-4 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
              {tr(lang, 'ไฟล์เอกสารล่าสุด (Vault)', 'Recent Vault Files')}
            </h2>
            {onOpenDocuments && (
              <button
                type="button"
                onClick={onOpenDocuments}
                className="text-[11px] font-semibold text-[var(--theme-accent)] hover:underline"
              >
                {tr(lang, 'เปิดกล่องเอกสาร ›', 'Open Vault ›')}
              </button>
            )}
          </div>

          {recentFiles.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-400">
              <span>{tr(lang, 'ยังไม่มีไฟล์ที่อัปโหลดในกล่องเอกสาร', 'No files stored yet')}</span>
              {onOpenDocuments && (
                <button
                  type="button"
                  onClick={onOpenDocuments}
                  className="theme-btn-primary rounded-md px-3 py-1 text-[11px] font-semibold"
                >
                  {tr(lang, '+ อัปโหลดเอกสาร', '+ Upload File')}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {recentFiles.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 hover:border-slate-200 hover:bg-white transition"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-500">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-800">
                        {f.fileName}
                      </div>
                      <div className="truncate text-[10.5px] text-slate-400">
                        {f.externalUrl
                          ? 'Cloud Link'
                          : f.sizeBytes < 1024 * 1024
                          ? `${Math.max(1, Math.round((f.sizeBytes || 0) / 1024))} KB`
                          : `${(f.sizeBytes / (1024 * 1024)).toFixed(1)} MB`}
                        {f.uploadedBy ? ` · ${f.uploadedBy}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.voxpilot.files) return;
                      void window.voxpilot.files.download(
                        f.id,
                        f.fileName,
                        f.externalUrl || undefined
                      );
                    }}
                    title={tr(lang, 'ดาวน์โหลดไฟล์', 'Download file')}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-slate-400 hover:text-slate-900 transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. RECENT ACTIVITY & AUDIT FEED */}
        <div className="soft-card p-4 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <History className="h-3.5 w-3.5 text-slate-400" />
              {tr(lang, 'ความเคลื่อนไหวล่าสุด (Audit)', 'Recent Activity')}
            </h2>
            <span className="text-[10.5px] font-medium text-slate-400 tabular-nums">
              {recentAuditFeed.length} {tr(lang, 'รายการ', 'events')}
            </span>
          </div>

          {recentAuditFeed.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-400">
              {tr(lang, 'ยังไม่มีประวัติการแก้ไขหรือคอมเมนต์', 'No recent updates or comments yet')}
            </div>
          ) : (
            <div className="space-y-2">
              {recentAuditFeed.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenTaskById(item.taskId)}
                  className="block w-full rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-left hover:border-slate-200 hover:bg-white transition"
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-slate-700 truncate">{item.actor}</span>
                    <span className="shrink-0 text-slate-400 tabular-nums">
                      {new Date(item.createdAt).toLocaleString(
                        lang === 'th' ? 'th-TH' : 'en-US',
                        { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
                      )}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs font-medium text-slate-900">
                    {item.taskTitle}
                  </div>
                  <div className="truncate text-[10.5px] text-slate-500">
                    {item.isComment ? `“${item.summary}”` : item.summary}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
