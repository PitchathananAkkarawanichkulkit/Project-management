import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileUp,
  Layers,
  ListTodo,
  Plus,
  Share2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  NextStepRecommendation,
  PhaseDefinition,
  ProjectDetailBundle,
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
    // Fallback: show top upcoming open tasks so the strip always feels alive
    return filteredTasks
      .filter((t) => t.status !== 'done')
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'))
      .slice(0, 3);
  }, [filteredTasks, selectedDayIso]);

  const hasExactTasksForSelectedDay = useMemo(
    () => filteredTasks.some((t) => t.dueDate === selectedDayIso || t.startDate === selectedDayIso),
    [filteredTasks, selectedDayIso]
  );

  // Weekly Reports 4 KPI Cards (responds to Today / Week / Month toggle)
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

  // Phase Metrics + Phase Picker ("โชว์เฉพาะที่เลือก")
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

  // Circular ring SVG math (for Dual Progress Monitor cards)
  const ringR = 26;
  const ringCirc = 2 * Math.PI * ringR;
  const checklistPct =
    guidelines.length === 0
      ? 100
      : Math.round((guidelines.filter((g) => g.isCompleted).length / guidelines.length) * 100);

  const openTaskCount = tasks.filter((t) => t.status !== 'done').length;
  const activePhaseObj = phases.find((p) => p.id === project.phase);

  return (
    <div className="grid grid-cols-1 gap-6 pb-6 xl:grid-cols-12 items-start">
      {/* ================================================================ */}
      {/* LEFT / CENTER MAIN WHITE AREA (8 cols)                           */}
      {/* ================================================================ */}
      <div className="space-y-6 xl:col-span-8">
        {/* 1. HERO GOLDEN WELCOME BANNER (Matches "Hello, Barbara!" banner) */}
        <section className="theme-hero-banner relative overflow-hidden rounded-[26px] px-7 py-6 text-white shadow-[0_12px_30px_rgba(255,164,0,0.22)]">
          {/* Subtle decorative geometric arcs */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/15 blur-xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-24 h-28 w-28 rounded-full bg-white/10 blur-lg"
          />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 max-w-xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                <Layers className="h-3.5 w-3.5" />
                <select
                  value={project.phase}
                  onChange={(e) => void onChangePhase(e.target.value as ProjectPhase)}
                  className="appearance-none bg-transparent pr-1 font-semibold text-white focus:outline-none cursor-pointer [&>option]:text-[#232240]"
                >
                  {phases.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortLabel}
                    </option>
                  ))}
                </select>
                <ChevronDown className="h-3 w-3 opacity-85" />
              </div>

              <h1 className="mt-2.5 text-[26px] font-bold tracking-tight leading-tight truncate">
                {project.name}
              </h1>
              <p className="mt-1 text-xs text-white/90">
                {tr(
                  lang,
                  `รหัส ${project.code}${project.clientName ? ` · ${project.clientName}` : ''} · งานเสร็จแล้ว ${stats.doneTasks}/${stats.totalTasks} รายการ`,
                  `${project.code}${project.clientName ? ` · ${project.clientName}` : ''} · ${stats.doneTasks}/${stats.totalTasks} tasks completed`
                )}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddTask}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#232240] shadow-sm hover:bg-white/90 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {tr(lang, 'เพิ่มงานใหม่', 'New Task')}
                </button>
                <button
                  type="button"
                  onClick={() => void onExportExcel()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-xs hover:bg-white/30 transition"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {tr(lang, 'ส่งออก Excel', 'Export Excel')}
                </button>
              </div>
            </div>

            {/* Right Stylized Glass Metric Card (Editorial Accent) */}
            <div className="hidden sm:flex flex-col items-end justify-center rounded-2xl border border-white/25 bg-white/15 px-5 py-3.5 backdrop-blur-md">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-white/85">
                {tr(lang, 'ความคืบหน้ารวม', 'Overall Progress')}
              </span>
              <span className="mt-0.5 text-3xl font-extrabold leading-none">
                {stats.progressPercent}%
              </span>
              <span className="mt-1 text-[11px] text-white/85">
                {project.targetGoLive
                  ? `${tr(lang, 'เป้าหมาย', 'Target')} ${project.targetGoLive}`
                  : activePhaseObj?.shortLabel}
              </span>
            </div>
          </div>
        </section>

        {/* 2. INTERACTIVE 7-DAY WEEKLY STRIP (Matches "December 2–8" + Coral active day pill) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <h2 className="text-[17px] font-bold text-[#232240]">{weekRangeLabel}</h2>
              {/* Coral Prev/Next Pill */}
              <div
                style={{ backgroundColor: 'var(--theme-accent)' }}
                className="inline-flex items-center rounded-full px-1.5 py-1 text-white shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w - 1)}
                  title={tr(lang, 'สัปดาห์ก่อนหน้า', 'Previous week')}
                  className="rounded-full p-0.5 hover:bg-white/20 transition"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset((w) => w + 1)}
                  title={tr(lang, 'สัปดาห์ถัดไป', 'Next week')}
                  className="rounded-full p-0.5 hover:bg-white/20 transition"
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
                  className="text-[11px] font-semibold text-slate-400 hover:text-[#232240]"
                >
                  {tr(lang, 'กลับวันนี้', 'Today')}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#ECEAF6] bg-[#FAF9FF] px-3 py-1.5 text-xs font-semibold text-[#5B5978] hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition"
            >
              <Calendar className="h-3.5 w-3.5" />
              {tr(lang, 'รายเดือน (Calendar)', 'Month')}
            </button>
          </div>

          {/* 7-Day Horizontal Grid */}
          <div className="grid grid-cols-7 gap-2 rounded-3xl border border-[#F2F0FA] bg-[#FCFBFF] p-3">
            {weekDays.map((day) => {
              const isSelected = day.iso === selectedDayIso;
              const isToday = day.iso === todayIso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelectedDayIso(day.iso)}
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--theme-accent)',
                          boxShadow: '0 8px 20px -4px color-mix(in srgb, var(--theme-accent) 45%, transparent)',
                        }
                      : undefined
                  }
                  className={`flex flex-col items-center justify-center rounded-2xl py-3 transition ${
                    isSelected
                      ? 'text-white scale-[1.03]'
                      : 'text-[#232240] hover:bg-white hover:shadow-xs'
                  }`}
                >
                  <span
                    className={`text-[11px] font-medium ${
                      isSelected ? 'text-white/90' : 'text-slate-400'
                    }`}
                  >
                    {day.weekday}
                  </span>
                  <span
                    className={`mt-1 text-sm font-bold ${
                      isToday && !isSelected ? 'underline decoration-2' : ''
                    }`}
                  >
                    {day.dayNum}
                  </span>
                  {/* Task Indicator Dots */}
                  <div className="mt-1.5 flex h-1.5 items-center gap-1">
                    {day.hasOverdueOrHold && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-white' : 'bg-[#F8566D]'
                        }`}
                      />
                    )}
                    {day.hasOpen && !day.hasOverdueOrHold && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-white' : 'bg-[#FFA400]'
                        }`}
                      />
                    )}
                    {day.hasDone && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-white/80' : 'bg-[#6FD3EA]'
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
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-400">
                {hasExactTasksForSelectedDay
                  ? tr(lang, `งานวันที่ ${selectedDayIso}:`, `Tasks on ${selectedDayIso}:`)
                  : tr(lang, 'งานที่ต้องทำถัดไป:', 'Up next:')}
              </span>
              {selectedDayTasks.map((task: Task) => {
                const isDone = task.status === 'done';
                return (
                  <div
                    key={task.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#ECEAF6] bg-white px-2.5 py-1 text-xs shadow-2xs hover:border-[var(--theme-sidebar)] transition"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void onToggleTaskDone(task.id, isDone ? 'in_progress' : 'done')
                      }
                      style={
                        isDone
                          ? { backgroundColor: 'var(--theme-cyan)', borderColor: 'var(--theme-cyan)' }
                          : undefined
                      }
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        isDone ? 'text-white' : 'border-slate-300 text-transparent hover:border-slate-500'
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTaskById(task.id)}
                      className={`max-w-[200px] truncate font-medium ${
                        isDone ? 'line-through text-slate-400' : 'text-[#232240]'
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

        {/* 3. 4-COLUMN WEEKLY REPORTS / KPI CARDS (Matches "Weekly Reports" 4 cards) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold text-[#232240]">
              {tr(lang, 'สรุปรายงานงาน (Task Reports)', 'Weekly Reports')}
            </h2>
            <div className="flex items-center gap-3 text-xs">
              {(
                [
                  { id: 'today', label: tr(lang, 'วันนี้', 'Today') },
                  { id: 'week', label: tr(lang, 'สัปดาห์นี้', 'Week') },
                  { id: 'month', label: tr(lang, 'ทั้งหมด', 'Month') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportWindow(tab.id)}
                  className={`transition ${
                    reportWindow === tab.id
                      ? 'font-bold text-[#232240]'
                      : 'font-medium text-slate-400 hover:text-[#232240]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            {/* Card 1: Highlighted Golden Pill Card (Matches "System Junk 35 Gb") */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col items-center justify-between p-4 text-center transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div
                style={{ backgroundColor: 'var(--theme-hero)' }}
                className="flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-sm"
              >
                <ListTodo className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-[11.5px] font-medium text-slate-500">
                {tr(lang, 'งานทั้งหมด', 'Total Tasks')}
              </div>
              <div
                style={{ backgroundColor: 'var(--theme-hero)' }}
                className="mt-2.5 w-full rounded-2xl py-2 text-sm font-bold text-white shadow-xs"
              >
                {reportCounts.active} {tr(lang, 'งาน', 'Tasks')}
              </div>
            </button>

            {/* Card 2: In Progress */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col items-center justify-between p-4 text-center transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-100 bg-rose-50 text-[#F8566D]">
                <Clock className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-[11.5px] font-medium text-slate-500">
                {tr(lang, 'กำลังดำเนินการ', 'In Progress')}
              </div>
              <div className="mt-2.5 py-2 text-base font-extrabold text-[#232240]">
                {reportCounts.inProg} {tr(lang, 'งาน', '')}
              </div>
            </button>

            {/* Card 3: Completed */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col items-center justify-between p-4 text-center transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-cyan-100 bg-cyan-50 text-[#0891B2]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-[11.5px] font-medium text-slate-500">
                {tr(lang, 'เสร็จสิ้นแล้ว', 'Completed')}
              </div>
              <div className="mt-2.5 py-2 text-base font-extrabold text-[#232240]">
                {reportCounts.done} {tr(lang, 'งาน', '')}
              </div>
            </button>

            {/* Card 4: Hold / Overdue */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="soft-card flex flex-col items-center justify-between p-4 text-center transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-indigo-100 bg-[#F5F3FF] text-[#332687]">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-[11.5px] font-medium text-slate-500">
                {tr(lang, 'เลยกำหนด / Hold', 'Hold / Due')}
              </div>
              <div className="mt-2.5 py-2 text-base font-extrabold text-[#232240]">
                {reportCounts.attention} {tr(lang, 'งาน', '')}
              </div>
            </button>
          </div>
        </section>

        {/* 4. DUAL PROGRESS MONITORS (Matches "Updating Monitoring" White + Dark Indigo Ring Cards!) */}
        <section className="space-y-3">
          <h2 className="text-[17px] font-bold text-[#232240]">
            {tr(lang, 'ติดตามความพร้อมโปรเจ็ค (Progress Monitoring)', 'Project Monitoring')}
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Left White Ring Card */}
            <div className="soft-card flex items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#232240]">
                  {tr(lang, 'ความคืบหน้างาน', 'Task Completion')}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {stats.doneTasks} / {stats.totalTasks} {tr(lang, 'งานเสร็จสิ้น', 'tasks done')}
                </div>
              </div>
              <div className="flex items-center gap-4 border-l border-slate-100 pl-4">
                <div className="relative h-16 w-16 shrink-0">
                  <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                    <circle
                      cx="32"
                      cy="32"
                      r={ringR}
                      fill="none"
                      stroke="#F1EFFA"
                      strokeWidth="5"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r={ringR}
                      fill="none"
                      stroke="var(--theme-accent)"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={
                        ringCirc - (ringCirc * Math.max(4, stats.progressPercent)) / 100
                      }
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold text-[#232240]">
                    {stats.progressPercent}%
                  </span>
                </div>
              </div>
            </div>

            {/* Right Solid Colored Ring Card (Matches Deep Indigo "Applications 50%" card!) */}
            <div
              style={{ backgroundColor: 'var(--theme-sidebar)' }}
              className="flex items-center justify-between gap-4 rounded-3xl px-5 py-4 text-white shadow-[0_10px_28px_rgba(51,38,135,0.22)]"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">
                  {tr(lang, 'เช็คลิสต์ & สุขภาพ', 'Health & Quality')}
                </div>
                <div className="mt-0.5 text-[11px] text-white/75">
                  {tr(lang, `เช็คลิสต์ ${checklistPct}% · เอกสาร ${stats.approvedDocs}/${stats.totalDocs}`, `Checklist ${checklistPct}% · Docs ${stats.approvedDocs}/${stats.totalDocs}`)}
                </div>
              </div>
              <div className="flex items-center gap-4 border-l border-white/15 pl-4">
                <div className="relative h-16 w-16 shrink-0">
                  <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                    <circle
                      cx="32"
                      cy="32"
                      r={ringR}
                      fill="none"
                      stroke="rgba(255,255,255,0.18)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r={ringR}
                      fill="none"
                      stroke="var(--theme-hero)"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={
                        ringCirc - (ringCirc * Math.max(4, stats.healthScore)) / 100
                      }
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold text-white">
                    {stats.healthScore}%
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ================================================================ */}
      {/* RIGHT SOFT-LAVENDER UTILITY PANEL (4 cols)                       */}
      {/* (Matches "Other Functions" 2x2 + "Statistics of Cleaning" chart!) */}
      {/* ================================================================ */}
      <aside className="theme-panel p-5 space-y-5 xl:col-span-4">
        {/* 1. 2x2 VIVID QUICK FUNCTIONS CARDS (Matches "Other Functions") */}
        <div>
          <h2 className="mb-3.5 text-[16px] font-bold text-[#232240]">
            {tr(lang, 'เมนูลัดจัดการโปรเจ็ค', 'Quick Functions')}
          </h2>

          <div className="grid grid-cols-2 gap-3">
            {/* Tile 1: Coral — Tasks */}
            <button
              type="button"
              onClick={onOpenTasks}
              className="group flex flex-col justify-between rounded-2xl bg-white p-2.5 text-left shadow-xs hover:shadow-md transition"
            >
              <div
                style={{ backgroundColor: 'var(--theme-accent)' }}
                className="flex h-11 items-center justify-between rounded-xl px-3 text-white"
              >
                <ListTodo className="h-4 w-4" />
                <span className="text-[11px] font-bold">{openTaskCount}</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between px-1">
                <span className="truncate text-[11.5px] font-semibold text-[#232240]">
                  {tr(lang, 'บอร์ดงาน', 'Tasks')}
                </span>
                <span
                  style={{ backgroundColor: 'var(--theme-accent)' }}
                  className="inline-flex h-4 w-7 items-center justify-end rounded-full p-0.5"
                >
                  <span className="h-3 w-3 rounded-full bg-white" />
                </span>
              </div>
            </button>

            {/* Tile 2: Golden — Import Excel/Docs */}
            <button
              type="button"
              onClick={onOpenImportAnalyze}
              className="group flex flex-col justify-between rounded-2xl bg-white p-2.5 text-left shadow-xs hover:shadow-md transition"
            >
              <div
                style={{ backgroundColor: 'var(--theme-hero)' }}
                className="flex h-11 items-center justify-between rounded-xl px-3 text-white"
              >
                <FileUp className="h-4 w-4" />
                <span className="text-[10px] font-bold">XLSX</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between px-1">
                <span className="truncate text-[11.5px] font-semibold text-[#232240]">
                  {tr(lang, 'นำเข้าไฟล์', 'Import')}
                </span>
                <span
                  style={{ backgroundColor: 'var(--theme-hero)' }}
                  className="inline-flex h-4 w-7 items-center justify-end rounded-full p-0.5"
                >
                  <span className="h-3 w-3 rounded-full bg-white" />
                </span>
              </div>
            </button>

            {/* Tile 3: Cyan — AI Co-Pilot */}
            <button
              type="button"
              onClick={onOpenAiTab}
              className="group flex flex-col justify-between rounded-2xl bg-white p-2.5 text-left shadow-xs hover:shadow-md transition"
            >
              <div
                style={{ backgroundColor: 'var(--theme-cyan)' }}
                className="flex h-11 items-center justify-between rounded-xl px-3 text-white"
              >
                <Bot className="h-4 w-4" />
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2.5 flex items-center justify-between px-1">
                <span className="truncate text-[11.5px] font-semibold text-[#232240]">
                  {tr(lang, 'ผู้ช่วย AI', 'AI Co-Pilot')}
                </span>
                <span
                  style={{ backgroundColor: 'var(--theme-cyan)' }}
                  className="inline-flex h-4 w-7 items-center justify-end rounded-full p-0.5"
                >
                  <span className="h-3 w-3 rounded-full bg-white" />
                </span>
              </div>
            </button>

            {/* Tile 4: Soft Lavender — Share Team */}
            <button
              type="button"
              onClick={onOpenShareModal}
              className="group flex flex-col justify-between rounded-2xl border border-[#E6E1F8] bg-white/80 p-2.5 text-left shadow-2xs hover:bg-white hover:shadow-md transition"
            >
              <div className="flex h-11 items-center justify-between rounded-xl bg-[#EDEAF9] px-3 text-[#6B629E]">
                <Share2 className="h-4 w-4" />
                <span className="text-[10.5px] font-bold">{onlineCount}</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between px-1">
                <span className="truncate text-[11.5px] font-semibold text-[#5B5978]">
                  {tr(lang, 'แชร์ทีม', 'Team Share')}
                </span>
                <span className="inline-flex h-4 w-7 items-center justify-start rounded-full bg-[#DED8F6] p-0.5">
                  <span className="h-3 w-3 rounded-full bg-[#9B92C9]" />
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* 2. VERTICAL PILL BAR STATISTICS CARD (Matches "Statistics of Cleaning" + Phase Picker!) */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#232240]">
              {tr(lang, 'สถิติแต่ละเฟส', 'Phase Statistics')}
            </h2>
            <button
              type="button"
              onClick={() => setShowPhasePicker((v) => !v)}
              title={tr(lang, 'เลือกเฟสที่ต้องการแสดง', 'Select phases to display')}
              style={
                showPhasePicker
                  ? { backgroundColor: 'var(--theme-sidebar)', color: '#FFFFFF' }
                  : undefined
              }
              className="panze-icon-btn h-8 w-8"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>

          {showPhasePicker && (
            <div className="mb-3 rounded-2xl border border-[#E6E1F8] bg-white p-3 text-xs shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#232240]">
                  {tr(lang, 'เลือกเฟสที่ต้องการแสดง', 'Choose phases')}
                </span>
                <div className="flex items-center gap-2 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => persistSelectedPhases(null)}
                    style={{ color: 'var(--theme-sidebar)' }}
                    className="font-semibold hover:underline"
                  >
                    {tr(lang, 'เฉพาะที่มีงาน', 'Used')}
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => persistSelectedPhases(phases.map((p) => p.id))}
                    className="font-semibold text-slate-500 hover:text-[#232240]"
                  >
                    {tr(lang, 'ทั้งหมด', 'All')}
                  </button>
                </div>
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                {allPhaseMetrics.map((ph) => (
                  <label
                    key={ph.id}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1 hover:bg-[#FAF9FF]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={effectiveSelectedIds.has(ph.id)}
                        onChange={() => toggleSelectedPhase(ph.id)}
                        className="h-3.5 w-3.5"
                      />
                      <span className="truncate font-medium text-[#232240]">{ph.shortLabel}</span>
                    </span>
                    <span className="text-[10.5px] text-slate-400">
                      {ph.done}/{ph.total}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-3xl bg-white p-5 shadow-xs">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {activePhaseObj?.shortLabel ?? tr(lang, 'ภาพรวมเฟส', 'CURRENT PHASE')}
                </div>
                <div className="mt-0.5 text-2xl font-extrabold text-[#232240]">
                  {hoveredBarIdx !== null && phaseSeries[hoveredBarIdx]
                    ? `${phaseSeries[hoveredBarIdx].pct}%`
                    : `${stats.progressPercent}%`}
                </div>
              </div>

              {/* Bar / Line Toggle Pill (Matches Orange Bar + Line Switcher!) */}
              <div className="inline-flex rounded-xl border border-[#ECEAF6] p-0.5">
                <button
                  type="button"
                  onClick={() => setChartType('bar')}
                  style={
                    chartType === 'bar' ? { backgroundColor: 'var(--theme-hero)' } : undefined
                  }
                  className={`rounded-lg p-1.5 transition ${
                    chartType === 'bar' ? 'text-white' : 'text-slate-400 hover:text-[#232240]'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setChartType('line')}
                  style={
                    chartType === 'line' ? { backgroundColor: 'var(--theme-hero)' } : undefined
                  }
                  className={`rounded-lg p-1.5 transition ${
                    chartType === 'line' ? 'text-white' : 'text-slate-400 hover:text-[#232240]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {phaseSeries.length === 0 ? (
              <div className="py-8 text-center space-y-2.5">
                <p className="text-xs text-slate-400">
                  {phases.length === 0
                    ? tr(lang, 'ยังไม่ได้กำหนดเฟสของโปรเจ็ค', 'No custom phases defined yet')
                    : tr(lang, 'กดปุ่มตัวกรองด้านบนเพื่อเลือกเฟส', 'Select phases above to view chart')}
                </p>
                {phases.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenManagePhases}
                    className="theme-btn-primary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-semibold"
                  >
                    <Plus className="h-3 w-3" />
                    {tr(lang, 'กำหนดเฟสเอง', 'Define Phases')}
                  </button>
                )}
              </div>
            ) : chartType === 'bar' ? (
              /* Vertical Pill Bars (Exact match for cyan bars + highlighted golden bar!) */
              <div className="mt-5 flex h-40 items-end justify-around gap-2">
                {phaseSeries.slice(0, 7).map((ph, idx) => {
                  const isActive = ph.id === project.phase || hoveredBarIdx === idx;
                  const fillPct = ph.total === 0 ? 8 : Math.max(12, ph.pct);
                  return (
                    <div
                      key={ph.id}
                      onMouseEnter={() => setHoveredBarIdx(idx)}
                      onMouseLeave={() => setHoveredBarIdx(null)}
                      title={`${ph.shortLabel}: ${ph.done}/${ph.total} (${ph.pct}%)`}
                      className="flex h-full flex-col items-center justify-end gap-2 cursor-pointer"
                    >
                      <div className="relative flex h-28 w-2.5 items-end overflow-hidden rounded-full bg-[#F1EFF9]">
                        <div
                          className="w-full rounded-full transition-all duration-500"
                          style={{
                            height: `${fillPct}%`,
                            backgroundColor: isActive ? 'var(--theme-hero)' : 'var(--theme-cyan)',
                          }}
                        />
                      </div>
                      <span
                        className={`max-w-[44px] truncate text-[10px] font-bold ${
                          isActive ? 'text-[#232240]' : 'text-slate-400'
                        }`}
                      >
                        {ph.shortLabel.slice(0, 5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Smooth Line Chart Mode */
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
                          stroke="var(--theme-hero)"
                          strokeWidth="2.5"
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
                              r="4"
                              fill="#FFFFFF"
                              stroke="var(--theme-sidebar)"
                              strokeWidth="2.2"
                            />
                            <text
                              x={p.x}
                              y="112"
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="600"
                              fill="#94A3B8"
                            >
                              {p.ph.shortLabel.slice(0, 5)}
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
        </div>

        {/* 3. COMPACT SMART NEXT STEPS */}
        {recommendations.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#232240]">
              {tr(lang, 'แนะนำขั้นตอนถัดไป', 'Smart Next Steps')}
            </div>
            {recommendations.slice(0, 2).map((rec) => (
              <div
                key={rec.id}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white p-3 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[#232240]">{rec.title}</div>
                  <div className="truncate text-[10.5px] text-slate-400">{rec.reason}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void onExecuteRecommendation(rec)}
                  className="theme-btn-primary shrink-0 rounded-full px-3 py-1 text-[10.5px] font-semibold"
                >
                  {tr(lang, 'ทำเลย', 'Go')}
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
};
