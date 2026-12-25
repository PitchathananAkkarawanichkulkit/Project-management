import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { statusLabel, tr } from '@shared/i18n';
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
  onExportPdf: () => Promise<void>;
}

const PASTEL_TASK_THEMES = [
  { bg: 'bg-[#FFF2F2]', badgeBg: 'bg-[#FF8A5B]', text: 'text-[#232B42]' },
  { bg: 'bg-[#EEF7FF]', badgeBg: 'bg-[#4F81FF]', text: 'text-[#232B42]' },
  { bg: 'bg-[#ECFCF5]', badgeBg: 'bg-[#34D399]', text: 'text-[#232B42]' },
  { bg: 'bg-[#F4F0FF]', badgeBg: 'bg-[#9B72F8]', text: 'text-[#232B42]' },
];

const PHASE_BAR_COLORS = [
  '#4F81FF', // ClickUp Royal Sky Blue
  '#34D399', // Fresh Mint Green
  '#FF8A5B', // Coral Orange
  '#9B72F8', // Soft Vivid Violet
  '#FBBF24', // Sunny Amber
  '#2DD4BF', // Teal Mint
  '#F472B6', // Candy Pink
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const clampedEnd = Math.min(endAngle, startAngle + 359.6);
  const start = polarToCartesian(cx, cy, r, clampedEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = clampedEnd - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  lang,
  bundle,
  phases,
  focusMode,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onExecuteRecommendation,
  onChangePhase,
  onToggleTaskDone,
  onOpenTaskById,
  onOpenTasks,
  onOpenCalendar,
  onOpenAiTab,
  onOpenAddTask,
}) => {
  const { project, tasks, recommendations } = bundle;
  const { stats } = project;

  const [myTasksDayFilter, setMyTasksDayFilter] = useState<'all' | 'today' | 'upcoming'>('all');
  const [myTasksStatusFilter, setMyTasksStatusFilter] = useState<'ongoing' | TaskStatus | 'all'>(
    'ongoing'
  );
  const [hoveredPhaseIdx, setHoveredPhaseIdx] = useState<number | null>(null);
  const [showPlannedCurve, setShowPlannedCurve] = useState(true);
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
      // ignore storage parse error
    }
    setSelectedPhaseIds(null);
  }, [storageKey]);

  const persistSelectedPhases = (next: string[] | null) => {
    setSelectedPhaseIds(next);
    try {
      if (next === null) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      }
    } catch {
      // ignore storage write error
    }
  };

  // Search + PM Focus filtered tasks for dashboard widgets
  const searchFilteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (focusMode === 'due_soon') {
        if (t.status === 'done') return false;
        const d = daysUntilDate(t.dueDate);
        if (d === null || d < 0 || d > 7) return false;
      } else if (focusMode === 'attention') {
        if (t.status === 'done') return false;
        const d = daysUntilDate(t.dueDate);
        const isOverdue = d !== null && d < 0;
        if (!isOverdue && t.status !== 'hold') return false;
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

  // Left Column: "My Tasks" filtered list
  const myTasksList = useMemo(() => {
    return searchFilteredTasks
      .filter((t) => {
        if (myTasksStatusFilter === 'ongoing') {
          if (t.status === 'done') return false;
        } else if (myTasksStatusFilter !== 'all') {
          if (t.status !== myTasksStatusFilter) return false;
        }

        if (myTasksDayFilter === 'today') {
          const d = daysUntilDate(t.dueDate);
          return d !== null && d <= 0;
        }
        if (myTasksDayFilter === 'upcoming') {
          const d = daysUntilDate(t.dueDate);
          return d !== null && d >= 1 && d <= 14;
        }
        return true;
      })
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
  }, [searchFilteredTasks, myTasksStatusFilter, myTasksDayFilter]);

  // Donut Chart counts (ClickUp 4-tone vibrant donut: Blue, Coral, Amber, Soft Ice)
  const donutMetrics = useMemo(() => {
    const inProgress = searchFilteredTasks.filter((t) => t.status === 'in_progress').length;
    const completed = searchFilteredTasks.filter((t) => t.status === 'done').length;
    const waiting = searchFilteredTasks.filter(
      (t) => t.status === 'pending' || t.status === 'hold'
    ).length;
    const todo = searchFilteredTasks.filter((t) => t.status === 'todo').length;
    const notStarted = waiting + todo;
    const total = Math.max(1, inProgress + completed + notStarted);

    const segments = [
      { key: 'completed', label: tr(lang, 'เสร็จสิ้น', 'Completed'), count: completed, color: '#4F81FF' },
      { key: 'inProgress', label: tr(lang, 'กำลังทำ', 'In Progress'), count: inProgress, color: '#FF8A5B' },
      { key: 'waiting', label: tr(lang, 'Pending / Hold', 'Pending / Hold'), count: waiting, color: '#FBBF24' },
      { key: 'todo', label: tr(lang, 'ยังไม่เริ่ม', 'To Do'), count: todo, color: '#E3EAFB' },
    ];

    let angle = 0;
    const arcs = segments
      .filter((s) => s.count > 0)
      .map((s) => {
        const sweep = (s.count / total) * 360;
        const gap = segments.filter((x) => x.count > 0).length > 1 ? 4 : 0;
        const startAngle = angle + gap / 2;
        const endAngle = angle + sweep - gap / 2;
        angle += sweep;
        return { ...s, startAngle, endAngle };
      });

    return { inProgress, completed, notStarted, total: searchFilteredTasks.length, arcs };
  }, [searchFilteredTasks, lang]);

  // All phase metrics + user-selected phases filter (preserves "โชว์เฉพาะเฟสที่เลือก")
  const allPhaseMetrics = useMemo(() => {
    return phases.map((p) => {
      const pTasks = searchFilteredTasks.filter((t) => t.phase === p.id);
      const total = pTasks.length;
      const done = pTasks.filter((t) => t.status === 'done').length;
      const inProg = pTasks.filter((t) => t.status === 'in_progress').length;
      const pct = total === 0 ? 0 : Math.round((done / total) * 100);
      return {
        id: p.id,
        shortLabel: p.shortLabel,
        label: p.label,
        total,
        done,
        inProg,
        pct,
      };
    });
  }, [phases, searchFilteredTasks]);

  const effectiveSelectedIds = useMemo(() => {
    const validIds = new Set(phases.map((p) => p.id));
    if (selectedPhaseIds !== null) {
      return new Set(selectedPhaseIds.filter((id) => validIds.has(id)));
    }
    const usedIds = allPhaseMetrics.filter((p) => p.total > 0).map((p) => p.id);
    if (usedIds.length > 0) return new Set(usedIds);
    return new Set([project.phase]);
  }, [selectedPhaseIds, phases, allPhaseMetrics, project.phase]);

  const toggleSelectedPhase = (phaseId: string) => {
    const current = new Set(effectiveSelectedIds);
    if (current.has(phaseId)) {
      current.delete(phaseId);
    } else {
      current.add(phaseId);
    }
    persistSelectedPhases(Array.from(current));
  };

  const phaseSeries = useMemo(() => {
    return allPhaseMetrics.filter((p) => effectiveSelectedIds.has(p.id));
  }, [allPhaseMetrics, effectiveSelectedIds]);

  const activeFocusIdx = useMemo(() => {
    if (hoveredPhaseIdx !== null && hoveredPhaseIdx < phaseSeries.length) {
      return hoveredPhaseIdx;
    }
    const idx = phaseSeries.findIndex((p) => p.id === project.phase);
    return idx >= 0 ? idx : Math.max(0, phaseSeries.length - 1);
  }, [hoveredPhaseIdx, phaseSeries, project.phase]);

  // Dual Smooth Area Chart Model (Matches "Income VS Expense" Sky Blue + Orange curves)
  const areaChart = useMemo(() => {
    const width = 320;
    const height = 165;
    const padL = 14;
    const padR = 14;
    const padT = 26;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(3, ...phaseSeries.map((p) => p.total));
    const stepX = phaseSeries.length > 1 ? plotW / (phaseSeries.length - 1) : 0;

    const points = phaseSeries.map((item, idx) => {
      const x = phaseSeries.length > 1 ? padL + idx * stepX : padL + plotW / 2;
      const yTotal = padT + plotH - (item.total / maxVal) * plotH;
      const yDone = padT + plotH - (item.done / maxVal) * plotH;
      return { x, yTotal, yDone, item };
    });

    const buildLine = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length === 0) return '';
      if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = (p0.x + p1.x) / 2;
        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
      return d;
    };

    const buildArea = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length < 2) return '';
      const line = buildLine(pts);
      const baseY = padT + plotH;
      return `${line} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;
    };

    return {
      width,
      height,
      padT,
      plotH,
      points,
      totalLine: buildLine(points.map((p) => ({ x: p.x, y: p.yTotal }))),
      totalArea: buildArea(points.map((p) => ({ x: p.x, y: p.yTotal }))),
      doneLine: buildLine(points.map((p) => ({ x: p.x, y: p.yDone }))),
      doneArea: buildArea(points.map((p) => ({ x: p.x, y: p.yDone }))),
    };
  }, [phaseSeries]);

  const focusedPt = areaChart.points[activeFocusIdx];

  // Right Column Top: Upcoming Schedule / Deadlines (styled like "My Meetings")
  const upcomingSchedule = useMemo(() => {
    const dated = searchFilteredTasks
      .filter((t) => t.status !== 'done' && Boolean(t.dueDate || t.startDate))
      .sort((a, b) =>
        (a.dueDate || a.startDate || '9999-99-99').localeCompare(
          b.dueDate || b.startDate || '9999-99-99'
        )
      );
    return dated.slice(0, 4);
  }, [searchFilteredTasks]);

  const formatShortDate = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
      day: 'numeric',
      month: 'short',
    });
  };

  return (
    <div className="space-y-5 pb-6">
      {/* === HERO TITLE + LARGE PILL SEARCH ROW (Panze Signature Header) === */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              {tr(lang, 'จัดการและติดตามโปรเจ็คของคุณ', 'Manage and track your projects')}
            </span>
            <span className="text-slate-300">•</span>
            <div className="relative inline-flex items-center gap-1 rounded-full bg-white border border-[#E5ECFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#232B42]">
              <Layers className="h-3 w-3 text-[#4F81FF]" />
              <select
                value={project.phase}
                onChange={(e) => void onChangePhase(e.target.value as ProjectPhase)}
                className="appearance-none bg-transparent pr-4 focus:outline-none cursor-pointer"
              >
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortLabel}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-slate-400" />
            </div>
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-tight text-[#232B42] leading-tight">
            {tr(lang, 'Project Dashboard', 'Project Dashboard')}
          </h1>
        </div>

        {/* Large Airy Pill Search Input */}
        <div className="flex w-full max-w-md items-center rounded-full border border-[#E2E9FA] bg-white px-4 py-2.5 transition focus-within:border-[#4F81FF] focus-within:ring-2 focus-within:ring-[#4F81FF]/15 shadow-[0_2px_10px_rgba(79,129,255,0.04)]">
          <Search className="h-4 w-4 text-[#8C98B8] shrink-0" />
          <input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSearchSubmit();
            }}
            placeholder={tr(
              lang,
              'ค้นหางาน, กำหนดส่ง, Owner หรือโปรเจ็ค...',
              'Search Task, Meeting, Projects...'
            )}
            className="w-full bg-transparent pl-3 text-[13px] text-[#232B42] placeholder:text-[#98A4C2] focus:outline-none"
          />
        </div>
      </div>

      {/* === 3-COLUMN PANZE BENTO GRID === */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* -------------------------------------------------------- */}
        {/* LEFT COLUMN (3 cols): MY TASKS WITH PASTEL CARDS         */}
        {/* -------------------------------------------------------- */}
        <section className="soft-card p-5 xl:col-span-3 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-[#232B42]">
              {tr(lang, 'งานของฉัน', 'My Tasks')}
            </h2>
            <button
              type="button"
              onClick={onOpenAddTask}
              title={tr(lang, 'เพิ่มงานใหม่', 'Add New Task')}
              className="panze-icon-btn h-9 w-9"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Day Filter Pills (Today / Upcoming / All) */}
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: tr(lang, 'ทั้งหมด', 'All') },
                { id: 'today', label: tr(lang, 'วันนี้', 'Today') },
                { id: 'upcoming', label: tr(lang, 'เร็วๆ นี้', 'Upcoming') },
              ] as const
            ).map((tab) => {
              const active = myTasksDayFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMyTasksDayFilter(tab.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[#4F81FF] text-white shadow-[0_3px_10px_rgba(79,129,255,0.28)]'
                      : 'border border-[#E5ECFA] bg-white text-slate-600 hover:border-[#4F81FF] hover:text-[#4F81FF]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Status Dropdown Pill with Royal Blue Circular Counter Badge */}
          <div className="relative flex items-center gap-2 rounded-full border border-[#E5ECFA] bg-[#F8FAFF] px-2 py-1.5">
            <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#4F81FF] px-1.5 text-[11px] font-bold text-white">
              {myTasksList.length}
            </span>
            <select
              value={myTasksStatusFilter}
              onChange={(e) =>
                setMyTasksStatusFilter(e.target.value as 'ongoing' | TaskStatus | 'all')
              }
              className="w-full appearance-none bg-transparent pr-6 text-xs font-medium text-[#232B42] focus:outline-none cursor-pointer"
            >
              <option value="ongoing">{tr(lang, 'งานที่กำลังดำเนินการ', 'On Going Tasks')}</option>
              <option value="todo">{statusLabel('todo', lang)}</option>
              <option value="pending">{statusLabel('pending', lang)}</option>
              <option value="in_progress">{statusLabel('in_progress', lang)}</option>
              <option value="hold">{statusLabel('hold', lang)}</option>
              <option value="done">{statusLabel('done', lang)}</option>
              <option value="all">{tr(lang, 'ทุกสถานะ', 'All Statuses')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-slate-400" />
          </div>

          {/* Pastel Task Cards */}
          <div className="max-h-[470px] space-y-3 overflow-y-auto pr-0.5">
            {myTasksList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F8FAFC] p-6 text-center text-xs text-slate-400">
                {tr(lang, 'ไม่มีงานในตัวกรองนี้', 'No tasks in this filter')}
              </div>
            ) : (
              myTasksList.slice(0, 8).map((task: Task, idx) => {
                const theme = PASTEL_TASK_THEMES[idx % PASTEL_TASK_THEMES.length];
                const isDone = task.status === 'done';
                const phaseShort =
                  phases.find((p) => p.id === task.phase)?.shortLabel ?? task.phase;
                return (
                  <div
                    key={task.id}
                    className={`rounded-[20px] p-3.5 transition hover:brightness-[0.98] ${theme.bg}`}
                  >
                    <div className="mb-2.5 flex items-center justify-between">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-xl text-[10px] font-bold text-white shadow-xs ${theme.badgeBg}`}
                      >
                        {(task.owner || phaseShort).slice(0, 2).toUpperCase()}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void onToggleTaskDone(task.id, isDone ? 'in_progress' : 'done')
                        }
                        title={
                          isDone
                            ? tr(lang, 'เปลี่ยนกลับเป็นกำลังทำ', 'Mark in progress')
                            : tr(lang, 'ทำเครื่องหมายว่าเสร็จแล้ว', 'Mark as done')
                        }
                        className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                          isDone
                            ? 'border-[#34D399] bg-[#34D399] text-white'
                            : 'border-slate-300/90 bg-white/80 text-slate-400 hover:border-[#4F81FF] hover:text-[#4F81FF]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenTaskById(task.id)}
                      className="block w-full text-left"
                    >
                      <div
                        className={`text-[13px] font-semibold leading-snug ${
                          isDone ? 'line-through text-slate-400' : theme.text
                        }`}
                      >
                        {task.title}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                        {task.description ||
                          `${phaseShort}${task.owner ? ` · Owner: ${task.owner}` : ''}${
                            task.dueDate ? ` · ${formatShortDate(task.dueDate)}` : ''
                          }`}
                      </p>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* -------------------------------------------------------- */}
        {/* CENTER COLUMN (6 cols): DONUT + DUAL AREA + PHASE BARS   */}
        {/* -------------------------------------------------------- */}
        <div className="space-y-5 xl:col-span-6">
          {/* Top Row: 2 Equal White Cards */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Card 1: Projects / Tasks Overview Donut Chart */}
            <section className="soft-card flex flex-col justify-between p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold text-[#232B42]">
                  {tr(lang, 'ภาพรวมงานทั้งหมด', 'Projects Overview')}
                </h2>
                <button
                  type="button"
                  onClick={onOpenTasks}
                  title={tr(lang, 'เปิดหน้างานทั้งหมด', 'Open Tasks')}
                  className="panze-icon-btn h-8 w-8"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>

              {/* Clean Thick Multi-Segment Donut SVG */}
              <div className="my-3 flex items-center justify-center">
                <div className="relative h-40 w-40">
                  <svg viewBox="0 0 160 160" className="h-full w-full">
                    {donutMetrics.arcs.length === 0 ? (
                      <circle
                        cx="80"
                        cy="80"
                        r="56"
                        fill="none"
                        stroke="#E9EEF3"
                        strokeWidth="22"
                      />
                    ) : (
                      donutMetrics.arcs.map((arc) => (
                        <path
                          key={arc.key}
                          d={describeArc(80, 80, 56, arc.startAngle, arc.endAngle)}
                          fill="none"
                          stroke={arc.color}
                          strokeWidth="22"
                          strokeLinecap="butt"
                        />
                      ))
                    )}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold tracking-tight text-[#232B42]">
                      {stats.progressPercent}%
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-400">
                      {donutMetrics.total} {tr(lang, 'งาน', 'tasks')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Dot Legend (ClickUp Vibrant Blue + Coral + Amber/Ice dots) */}
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11.5px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4F81FF]" />
                  {tr(lang, 'เสร็จสิ้น', 'Completed')}:{' '}
                  <strong className="text-[#232B42]">{donutMetrics.completed}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF8A5B]" />
                  {tr(lang, 'กำลังทำ', 'In Progress')}:{' '}
                  <strong className="text-[#232B42]">{donutMetrics.inProgress}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FBBF24]" />
                  {tr(lang, 'ยังไม่เริ่ม/ค้าง', 'Open')}:{' '}
                  <strong className="text-[#232B42]">{donutMetrics.notStarted}</strong>
                </span>
              </div>
            </section>

            {/* Card 2: Planned vs Completed Dual Smooth Area Chart (Income VS Expense style) */}
            <section className="soft-card flex flex-col justify-between p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-semibold text-[#232B42]">
                  {tr(lang, 'แผนงาน VS เสร็จสิ้น', 'Planned VS Done')}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowPlannedCurve((v) => !v)}
                    title={tr(lang, 'ซ่อน/แสดงเส้นงานทั้งหมด', 'Toggle planned line')}
                    className={`panze-icon-btn h-8 w-8 ${
                      showPlannedCurve ? 'border-[#111C22] text-[#232B42]' : ''
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenTasks}
                    title={tr(lang, 'เปิดกราฟ Gantt / งานทั้งหมด', 'Open Tasks & Gantt')}
                    className="panze-icon-btn h-8 w-8"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="relative mt-2 w-full">
                {phaseSeries.length === 0 ? (
                  <div className="flex h-[165px] items-center justify-center text-xs text-slate-400">
                    {tr(lang, 'เลือกเฟสด้านล่างเพื่อแสดงกราฟ', 'Select phases below to view chart')}
                  </div>
                ) : (
                  <svg
                    viewBox={`0 0 ${areaChart.width} ${areaChart.height}`}
                    className="h-[175px] w-full overflow-visible"
                  >
                    <defs>
                      <linearGradient id="panzeSkyGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#4F81FF" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#4F81FF" stopOpacity="0.01" />
                      </linearGradient>
                      <linearGradient id="panzeOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#34D399" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#34D399" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {/* Vertical dashed guide line on focused phase */}
                    {focusedPt && (
                      <line
                        x1={focusedPt.x}
                        x2={focusedPt.x}
                        y1={areaChart.padT}
                        y2={areaChart.padT + areaChart.plotH}
                        stroke="#CBD5E1"
                        strokeWidth="1.2"
                        strokeDasharray="3 3"
                      />
                    )}

                    {/* Upper Royal Blue Curve (Total / Planned Tasks) */}
                    {showPlannedCurve && areaChart.totalArea && (
                      <path d={areaChart.totalArea} fill="url(#panzeSkyGrad)" />
                    )}
                    {showPlannedCurve && areaChart.totalLine && (
                      <path
                        d={areaChart.totalLine}
                        fill="none"
                        stroke="#4F81FF"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Lower Mint Green Curve (Completed Tasks) */}
                    {areaChart.doneArea && (
                      <path d={areaChart.doneArea} fill="url(#panzeOrangeGrad)" />
                    )}
                    {areaChart.doneLine && (
                      <path
                        d={areaChart.doneLine}
                        fill="none"
                        stroke="#34D399"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Hover Points & X-axis Labels */}
                    {areaChart.points.map((pt, idx) => {
                      const isFocused = idx === activeFocusIdx;
                      return (
                        <g
                          key={pt.item.id}
                          onMouseEnter={() => setHoveredPhaseIdx(idx)}
                          onMouseLeave={() => setHoveredPhaseIdx(null)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={pt.x - 16}
                            y={areaChart.padT}
                            width="32"
                            height={areaChart.plotH + 20}
                            fill="transparent"
                          />
                          {showPlannedCurve && (
                            <circle
                              cx={pt.x}
                              cy={pt.yTotal}
                              r={isFocused ? 4.5 : 2.5}
                              fill="#FFFFFF"
                              stroke="#4F81FF"
                              strokeWidth={isFocused ? 2.5 : 1.5}
                            />
                          )}
                          <circle
                            cx={pt.x}
                            cy={pt.yDone}
                            r={isFocused ? 4.5 : 2.5}
                            fill="#FFFFFF"
                            stroke="#34D399"
                            strokeWidth={isFocused ? 2.5 : 1.5}
                          />
                          <text
                            x={pt.x}
                            y={areaChart.height - 6}
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight={isFocused ? '700' : '500'}
                            fill={isFocused ? '#232B42' : '#94A3B8'}
                          >
                            {pt.item.shortLabel.slice(0, 6)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Floating Crisp White Tooltip Pill */}
                    {focusedPt && (
                      <g
                        transform={`translate(${Math.min(
                          areaChart.width - 118,
                          Math.max(6, focusedPt.x - 56)
                        )}, 2)`}
                      >
                        <rect
                          width="112"
                          height="34"
                          rx="10"
                          fill="#FFFFFF"
                          stroke="#E5ECFA"
                          strokeWidth="1"
                        />
                        <circle cx="11" cy="12" r="2.8" fill="#4F81FF" />
                        <text x="18" y="15" fontSize="8.8" fontWeight="600" fill="#232B42">
                          {tr(lang, 'ทั้งหมด', 'Planned')}: {focusedPt.item.total}
                        </text>
                        <circle cx="11" cy="24" r="2.8" fill="#34D399" />
                        <text x="18" y="27" fontSize="8.8" fontWeight="600" fill="#232B42">
                          {tr(lang, 'เสร็จแล้ว', 'Done')}: {focusedPt.item.done} ({focusedPt.item.pct}%)
                        </text>
                      </g>
                    )}
                  </svg>
                )}
              </div>
            </section>
          </div>

          {/* Bottom Row: Phase Progress Overview (Matches "Invoice Overview" thick colorful rounded bars!) */}
          <section className="soft-card p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-semibold text-[#232B42]">
                  {tr(lang, 'ความคืบหน้าแต่ละเฟส', 'Phase Progress Overview')}
                </h2>
                <p className="text-[11px] text-slate-400">
                  {tr(
                    lang,
                    `แสดง ${phaseSeries.length} เฟสที่เลือก · คะแนนสุขภาพโปรเจ็ค ${stats.healthScore}/100`,
                    `Showing ${phaseSeries.length} selected phases · Health Score ${stats.healthScore}/100`
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPhasePicker((v) => !v)}
                title={tr(lang, 'เลือกเฟสที่ต้องการแสดง', 'Select phases to display')}
                className={`panze-icon-btn h-9 w-9 ${
                  showPhasePicker ? 'border-[#4F81FF] bg-[#4F81FF] text-white' : ''
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>

            {/* Phase Picker Popover (Preserves "ให้โชว์เฉพาะที่เลือก") */}
            {showPhasePicker && (
              <div className="mb-4 rounded-2xl border border-[#E5E9F0] bg-[#F8FAFC] p-3.5 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#232B42]">
                    {tr(lang, 'เลือกเฟสที่ต้องการแสดงบน Dashboard', 'Choose phases to display')}
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => persistSelectedPhases(null)}
                      className="font-semibold text-[#0EA5E9] hover:underline"
                    >
                      {tr(lang, 'เฉพาะที่มีงาน', 'Used only')}
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => persistSelectedPhases(phases.map((p) => p.id))}
                      className="font-semibold text-slate-600 hover:text-[#232B42]"
                    >
                      {tr(lang, 'ทั้งหมด', 'All')}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {allPhaseMetrics.map((ph) => {
                    const checked = effectiveSelectedIds.has(ph.id);
                    return (
                      <label
                        key={ph.id}
                        className="flex cursor-pointer items-center justify-between rounded-xl bg-white px-2.5 py-1.5 border border-slate-100 hover:border-slate-300"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectedPhase(ph.id)}
                            className="h-3.5 w-3.5 accent-[#4F81FF]"
                          />
                          <span className="truncate font-medium text-[#232B42]">
                            {ph.shortLabel}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {ph.done}/{ph.total}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Thick Colorful Rounded Horizontal Bars (Invoice Overview Style) */}
            {phaseSeries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F8FAFC] p-6 text-center text-xs text-slate-400">
                {tr(
                  lang,
                  'ยังไม่ได้เลือกเฟส กดปุ่มตัวกรองมุมขวาบนเพื่อเลือกเฟสที่ต้องการแสดง',
                  'No phases selected. Click the filter icon above to choose phases.'
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {phaseSeries.map((ph, idx) => {
                  const barColor = PHASE_BAR_COLORS[idx % PHASE_BAR_COLORS.length];
                  return (
                    <div
                      key={ph.id}
                      onMouseEnter={() => setHoveredPhaseIdx(idx)}
                      onMouseLeave={() => setHoveredPhaseIdx(null)}
                      className="space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-medium text-[#232B42] truncate">
                          {ph.shortLabel}
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0 text-xs">
                          <span className="font-semibold text-[#232B42]">
                            {ph.done}/{ph.total} {tr(lang, 'งาน', 'tasks')}
                          </span>
                          <span className="text-slate-300">|</span>
                          <span className="w-10 text-right font-semibold text-slate-600">
                            {ph.pct}%
                          </span>
                        </div>
                      </div>
                      <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#ECEFF4]">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${ph.total === 0 ? 0 : Math.max(6, ph.pct)}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* -------------------------------------------------------- */}
        {/* RIGHT COLUMN (3 cols): UPCOMING SCHEDULE + NEXT STEPS    */}
        {/* (Matches "My Meetings" + "Open Tickets" in Image 2!)     */}
        {/* -------------------------------------------------------- */}
        <section className="soft-card p-5 xl:col-span-3 flex flex-col gap-6">
          {/* Top Section: Upcoming Schedule / Deadlines */}
          <div>
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold text-[#232B42]">
                {tr(lang, 'กำหนดการใกล้ถึง', 'My Schedule')}
              </h2>
              <button
                type="button"
                onClick={onOpenCalendar}
                title={tr(lang, 'เปิดมุมมองปฏิทิน', 'Open Calendar View')}
                className="panze-icon-btn h-9 w-9"
              >
                <Calendar className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {upcomingSchedule.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F8FAFC] p-4 text-center text-xs text-slate-400">
                  {tr(lang, 'ยังไม่มีงานที่กำหนดวันที่ส่ง', 'No upcoming dated tasks')}
                </div>
              ) : (
                upcomingSchedule.map((task) => {
                  const dueDays = daysUntilDate(task.dueDate || task.startDate);
                  const isOverdue = dueDays !== null && dueDays < 0;
                  const phaseShort =
                    phases.find((p) => p.id === task.phase)?.shortLabel ?? task.phase;
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onOpenTaskById(task.id)}
                      className="flex w-full items-center justify-between gap-2.5 rounded-2xl border border-[#E9EEFA] bg-white p-3 text-left transition hover:border-[#4F81FF]/40 hover:shadow-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="shrink-0 text-left">
                          <div className="text-[10.5px] text-slate-400">
                            {isOverdue
                              ? tr(lang, 'เลยกำหนด', 'Overdue')
                              : tr(lang, 'กำหนดส่ง', 'Due Date')}
                          </div>
                          <div
                            className={`text-xs font-bold ${
                              isOverdue ? 'text-[#F43F5E]' : 'text-[#232B42]'
                            }`}
                          >
                            {formatShortDate(task.dueDate || task.startDate)}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#232B42]">
                            {task.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                            {task.owner ? (
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <UserCheck className="h-3 w-3 text-[#0EA5E9]" />
                                {task.owner}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <Clock className="h-3 w-3 text-[#F97316]" />
                                {phaseShort}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCalendar}
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#232B42] hover:text-[#0EA5E9] transition"
            >
              {tr(lang, 'ดูกำหนดการทั้งหมด', 'See All Schedule')}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Bottom Section: Smart Next Steps / Action Items (Matches "Open Tickets") */}
          <div className="border-t border-[#E9EEFA] pt-5">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold text-[#232B42]">
                {tr(lang, 'รายการที่ควรทำต่อ', 'Action Items')}
              </h2>
              <button
                type="button"
                onClick={onOpenAiTab}
                title={tr(lang, 'เปิดผู้ช่วย AI Co-Pilot', 'Open AI Co-Pilot')}
                className="panze-icon-btn h-9 w-9"
              >
                <Sparkles className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {recommendations.length === 0 ? (
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 text-center text-xs font-medium text-emerald-700">
                  {tr(lang, 'ทุกอย่างเรียบร้อยดี ไม่มีประเด็นเร่งด่วน', 'Everything is on track!')}
                </div>
              ) : (
                recommendations.slice(0, 3).map((rec: NextStepRecommendation, idx) => {
                  const avatarColors = [
                    'bg-[#EEF2FF] text-[#4F46E5]',
                    'bg-[#FFF3EB] text-[#EA580C]',
                    'bg-[#FDF2FA] text-[#DB2777]',
                  ];
                  return (
                    <div
                      key={rec.id}
                      className="rounded-2xl border border-[#E9EEFA] bg-white p-3.5 transition hover:border-[#4F81FF]/35"
                    >
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            avatarColors[idx % avatarColors.length]
                          }`}
                        >
                          <Bot className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-[#232B42]">
                            {rec.title}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                            {rec.reason}
                          </p>
                          <button
                            type="button"
                            onClick={() => void onExecuteRecommendation(rec)}
                            className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-[#EEF3FF] px-3 py-1 text-[11px] font-semibold text-[#4F81FF] hover:bg-[#4F81FF] hover:text-white transition"
                          >
                            {tr(lang, 'ตรวจสอบ', 'Check')}
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
