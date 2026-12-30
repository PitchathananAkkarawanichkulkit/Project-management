import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Crosshair, Diamond, Layers } from 'lucide-react';
import { statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  PhaseDefinition,
  Task,
  TaskStatus,
  UpdateTaskInput,
} from '@shared/types';

interface GanttChartProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  tasks: Task[];
  highlightedTaskId?: string | null;
  onEditTask: (task: Task) => void;
  onUpdateTask?: (input: UpdateTaskInput) => Promise<void>;
}

type ZoomLevel = 'day' | 'week' | 'month';

const DAY_MS = 1000 * 60 * 60 * 24;

function toIsoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDay(raw: string): Date | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}/.test(raw)) return null;
  const [y, m, d] = raw.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function diffDays(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / DAY_MS);
}

function formatShortDate(raw: string, lang: AppLanguage): string {
  const dt = parseIsoDay(raw);
  if (!dt) return '';
  return dt.toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
    day: 'numeric',
    month: 'short',
  });
}

const STATUS_BAR_STYLE: Record<TaskStatus, { bg: string; dot: string }> = {
  todo: { bg: 'bg-[#60A5FA]', dot: 'bg-[#60A5FA]' },
  pending: { bg: 'bg-[#FBBF24]', dot: 'bg-[#FBBF24]' },
  in_progress: { bg: 'bg-[#FF8A5B]', dot: 'bg-[#FF8A5B]' },
  hold: { bg: 'bg-[#9B72F8]', dot: 'bg-[#9B72F8]' },
  done: { bg: 'bg-[#34D399]', dot: 'bg-[#34D399]' },
};

export const GanttChart: React.FC<GanttChartProps> = ({
  lang,
  phases,
  tasks,
  highlightedTaskId,
  onEditTask,
  onUpdateTask,
}) => {
  const [zoom, setZoom] = useState<ZoomLevel>('day');
  const [groupByPhase, setGroupByPhase] = useState(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Interactive Drag-to-Move / Drag-to-Resize state
  const [dragState, setDragState] = useState<{
    taskId: string;
    mode: 'move' | 'resize-start' | 'resize-end';
    originX: number;
    origStart: Date;
    origEnd: Date;
    deltaDays: number;
  } | null>(null);
  const justDraggedRef = useRef(false);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const dayWidth = zoom === 'day' ? 36 : zoom === 'week' ? 18 : 9;

  useEffect(() => {
    if (!dragState) return;
    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragState.originX;
      const deltaDays = Math.round(dx / dayWidth);
      if (deltaDays !== dragState.deltaDays) {
        setDragState((prev) => (prev ? { ...prev, deltaDays } : null));
      }
    };
    const onMouseUp = () => {
      const finalState = dragState;
      setDragState(null);
      if (!finalState || finalState.deltaDays === 0 || !onUpdateTask) return;
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 150);

      let nextStart = finalState.origStart;
      let nextEnd = finalState.origEnd;
      if (finalState.mode === 'move') {
        nextStart = addDays(finalState.origStart, finalState.deltaDays);
        nextEnd = addDays(finalState.origEnd, finalState.deltaDays);
      } else if (finalState.mode === 'resize-start') {
        nextStart = addDays(finalState.origStart, finalState.deltaDays);
        if (nextStart > nextEnd) nextStart = nextEnd;
      } else if (finalState.mode === 'resize-end') {
        nextEnd = addDays(finalState.origEnd, finalState.deltaDays);
        if (nextEnd < nextStart) nextEnd = nextStart;
      }
      void onUpdateTask({
        id: finalState.taskId,
        startDate: toIsoDay(nextStart),
        dueDate: toIsoDay(nextEnd),
      });
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [dragState, dayWidth, onUpdateTask]);

  // Compute timeline start & end covering all task dates + Today with generous padding
  const timeline = useMemo(() => {
    let minDate = addDays(today, -5);
    let maxDate = addDays(today, 25);

    for (const t of tasks) {
      const s = parseIsoDay(t.startDate);
      const e = parseIsoDay(t.dueDate);
      if (s && s < minDate) minDate = s;
      if (e && e < minDate) minDate = e;
      if (s && s > maxDate) maxDate = s;
      if (e && e > maxDate) maxDate = e;
    }

    const padBefore = zoom === 'day' ? 4 : zoom === 'week' ? 7 : 14;
    const padAfter = zoom === 'day' ? 10 : zoom === 'week' ? 14 : 30;
    const start = addDays(minDate, -padBefore);
    const rawEnd = addDays(maxDate, padAfter);
    const minTotalDays = zoom === 'day' ? 32 : zoom === 'week' ? 60 : 120;
    const totalDays = Math.max(minTotalDays, diffDays(start, rawEnd) + 1);
    const days = Array.from({ length: totalDays }, (_, i) => addDays(start, i));

    // Month header groups
    const months: Array<{ key: string; label: string; startIdx: number; span: number }> = [];
    days.forEach((d, idx) => {
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const last = months[months.length - 1];
      if (last && last.key === key) {
        last.span += 1;
      } else {
        months.push({
          key,
          label: d.toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
            month: 'short',
            year: 'numeric',
          }),
          startIdx: idx,
          span: 1,
        });
      }
    });

    const todayOffsetDays = diffDays(start, today);
    return { start, totalDays, days, months, todayOffsetDays };
  }, [tasks, today, zoom, lang]);

  const scrollToToday = () => {
    if (!scrollRef.current) return;
    const targetX = timeline.todayOffsetDays * dayWidth - 180;
    scrollRef.current.scrollTo({ left: Math.max(0, targetX), behavior: 'smooth' });
  };

  useEffect(() => {
    if (!scrollRef.current) return;
    const targetX = timeline.todayOffsetDays * dayWidth - 160;
    scrollRef.current.scrollLeft = Math.max(0, targetX);
  }, [zoom, timeline.todayOffsetDays, dayWidth]);

  // Build rows (either grouped by phase or flat sorted by start/due date)
  const rows = useMemo(() => {
    type RowItem =
      | { kind: 'phase'; id: string; label: string; count: number; done: number }
      | { kind: 'task'; task: Task };

    const sortTasks = (list: Task[]) =>
      [...list].sort((a, b) => {
        const da = a.startDate || a.dueDate || '9999-12-31';
        const db = b.startDate || b.dueDate || '9999-12-31';
        return da.localeCompare(db);
      });

    if (!groupByPhase) {
      return sortTasks(tasks).map((task): RowItem => ({ kind: 'task', task }));
    }

    const result: RowItem[] = [];
    for (const ph of phases) {
      const phTasks = sortTasks(tasks.filter((t) => t.phase === ph.id));
      if (phTasks.length === 0) continue;
      result.push({
        kind: 'phase',
        id: ph.id,
        label: ph.label,
        count: phTasks.length,
        done: phTasks.filter((t) => t.status === 'done').length,
      });
      for (const task of phTasks) {
        result.push({ kind: 'task', task });
      }
    }

    // Any tasks with unknown phase IDs
    const knownPhaseIds = new Set(phases.map((p) => p.id));
    const orphans = sortTasks(tasks.filter((t) => !knownPhaseIds.has(t.phase)));
    for (const task of orphans) {
      result.push({ kind: 'task', task });
    }
    return result;
  }, [phases, tasks, groupByPhase]);

  const totalTimelineWidth = timeline.totalDays * dayWidth;
  const todayX = timeline.todayOffsetDays * dayWidth + dayWidth / 2;
  const scheduledCount = tasks.filter((t) => t.startDate || t.dueDate).length;

  return (
    <div className="soft-card overflow-hidden">
      {/* Gantt Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#111C22]">
            <Calendar className="h-4 w-4 text-[#111C22]" />
            Gantt Timeline
          </span>
          <span className="rounded-full bg-[var(--theme-panel)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--theme-accent)]">
            {scheduledCount}/{tasks.length} {tr(lang, 'งานที่กำหนดวันแล้ว', 'scheduled')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Group by Phase Toggle */}
          <button
            type="button"
            onClick={() => setGroupByPhase((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              groupByPhase
                ? 'border-[var(--theme-accent)]/40 bg-[var(--theme-panel)] text-[var(--theme-accent)]'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {tr(lang, 'จัดกลุ่มตามเฟส', 'Group by Phase')}
          </button>

          {/* Zoom Level Selector */}
          <div className="inline-flex rounded-xl bg-[#EEF2FA] p-0.5 text-[11px]">
            {(
              [
                { id: 'day', label: tr(lang, 'วัน', 'Day') },
                { id: 'week', label: tr(lang, 'สัปดาห์', 'Week') },
                { id: 'month', label: tr(lang, 'เดือน', 'Month') },
              ] as Array<{ id: ZoomLevel; label: string }>
            ).map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => setZoom(z.id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  zoom === z.id
                    ? 'theme-btn-primary shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {z.label}
              </button>
            ))}
          </div>

          {/* Scroll to Today */}
          <button
            type="button"
            onClick={scrollToToday}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E11D48]/30 bg-[#FFF1F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#E11D48] hover:bg-[#E11D48] hover:text-white transition"
          >
            <Crosshair className="h-3.5 w-3.5" />
            {tr(lang, 'วันนี้', 'Today')}
          </button>
        </div>
      </div>

      {/* Main Split Timeline Area */}
      {tasks.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-400">
          {tr(lang, 'ยังไม่มีงานในตัวกรองนี้', 'No tasks match the current filter.')}
        </div>
      ) : (
        <div className="flex overflow-hidden">
          {/* Left Fixed Task Column */}
          <div className="w-64 shrink-0 border-r border-slate-100 bg-white/85">
            {/* Matching Header Height */}
            <div className="flex h-[54px] items-center justify-between border-b border-slate-100 px-3.5 text-[11px] font-bold uppercase tracking-wider text-[#7D87A3]">
              <span>{tr(lang, 'ชื่องาน / เฟส', 'Task / Phase')}</span>
              <span>{tr(lang, 'ช่วงเวลา', 'Dates')}</span>
            </div>

            <div>
              {rows.map((row) => {
                if (row.kind === 'phase') {
                  return (
                    <div
                      key={`left-phase-${row.id}`}
                      className="flex h-9 items-center justify-between border-b border-slate-100 bg-[#F8FAFC] px-3.5 text-[11px] font-bold text-[#111C22]"
                    >
                      <span className="truncate">{row.label}</span>
                      <span className="ml-2 shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] text-[#5C6682]">
                        {row.done}/{row.count}
                      </span>
                    </div>
                  );
                }

                const { task } = row;
                const isHighlighted = highlightedTaskId === task.id;
                const dateText =
                  task.startDate && task.dueDate
                    ? `${formatShortDate(task.startDate, lang)} – ${formatShortDate(task.dueDate, lang)}`
                    : task.dueDate
                    ? formatShortDate(task.dueDate, lang)
                    : task.startDate
                    ? formatShortDate(task.startDate, lang)
                    : tr(lang, 'ยังไม่ระบุ', 'Unscheduled');

                const subtasks = task.subtasks ?? [];
                const doneSubs = subtasks.filter((st) => st.isCompleted).length;
                const ownerOrAssignee = task.owner || task.assignee;

                return (
                  <button
                    key={`left-task-${task.id}`}
                    type="button"
                    onClick={() => onEditTask(task)}
                    title={task.title}
                    className={`flex h-11 w-full items-center justify-between gap-2 border-b border-slate-100/80 px-3.5 text-left transition hover:bg-[var(--theme-panel)]/60 ${
                      isHighlighted ? 'bg-[var(--theme-panel)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${STATUS_BAR_STYLE[task.status].dot}`}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#111C22]">
                          {task.title}
                        </div>
                        {(ownerOrAssignee || subtasks.length > 0) && (
                          <div className="flex items-center gap-1.5 truncate text-[10px] text-[#8C95AD]">
                            {ownerOrAssignee && <span className="truncate">{ownerOrAssignee}</span>}
                            {subtasks.length > 0 && (
                              <span className="shrink-0 font-semibold text-[#0EA5E9]">
                                ✓{doneSubs}/{subtasks.length}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#7D87A3]">{dateText}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Horizontally Scrollable Timeline Grid */}
          <div ref={scrollRef} className="flex-1 overflow-x-auto bg-white/50">
            <div style={{ width: `${totalTimelineWidth}px` }} className="relative">
              {/* Two-Tier Date Header (54px height) */}
              <div className="sticky top-0 z-10 h-[54px] border-b border-slate-100 bg-white/90">
                {/* Tier 1: Months */}
                <div className="relative flex h-[26px] border-b border-slate-100/80">
                  {timeline.months.map((m) => (
                    <div
                      key={m.key}
                      style={{ width: `${m.span * dayWidth}px` }}
                      className="flex items-center border-r border-slate-100 px-2 text-[11px] font-bold text-[#111C22] truncate"
                    >
                      {m.label}
                    </div>
                  ))}
                </div>

                {/* Tier 2: Days / Week Ticks */}
                <div className="relative flex h-[28px]">
                  {timeline.days.map((d, idx) => {
                    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                    const isToday = idx === timeline.todayOffsetDays;
                    const showLabel =
                      zoom === 'day' ||
                      (zoom === 'week' && d.getDay() === 1) ||
                      (zoom === 'month' && (d.getDate() === 1 || d.getDate() === 15));

                    return (
                      <div
                        key={idx}
                        style={{ width: `${dayWidth}px` }}
                        className={`flex items-center justify-center border-r border-slate-100/60 text-[10px] ${
                          isToday
                            ? 'bg-[#E11D48]/12 font-extrabold text-[#E11D48]'
                            : isWeekend && zoom === 'day'
                            ? 'bg-slate-50/90 text-slate-400'
                            : 'text-[#8C95AD]'
                        }`}
                      >
                        {showLabel ? d.getDate() : ''}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Background Grid & Today Marker Line */}
              <div className="relative">
                {/* Vertical Grid Lines & Weekend Shading */}
                <div className="pointer-events-none absolute inset-0 flex">
                  {timeline.days.map((d, idx) => {
                    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                    const showLine =
                      zoom === 'day' ||
                      (zoom === 'week' && d.getDay() === 1) ||
                      (zoom === 'month' && d.getDate() === 1);
                    return (
                      <div
                        key={idx}
                        style={{ width: `${dayWidth}px` }}
                        className={`h-full ${showLine ? 'border-r border-slate-100/80' : ''} ${
                          isWeekend && zoom === 'day' ? 'bg-slate-50/55' : ''
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Today Vertical Marker */}
                {timeline.todayOffsetDays >= 0 && timeline.todayOffsetDays < timeline.totalDays && (
                  <div
                    style={{ left: `${todayX}px` }}
                    className="pointer-events-none absolute bottom-0 top-0 z-10 w-[2px] bg-[#E11D48]/75"
                  >
                    <span className="absolute -left-5 -top-5 rounded-full bg-[#E11D48] px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs">
                      {tr(lang, 'วันนี้', 'Today')}
                    </span>
                  </div>
                )}

                {/* SVG Dependency Arrows Overlay */}
                {(() => {
                  const rowCoords = new Map<
                    string,
                    { leftPx: number; rightPx: number; centerY: number }
                  >();
                  let yCursor = 0;
                  for (const row of rows) {
                    if (row.kind === 'phase') {
                      yCursor += 36;
                      continue;
                    }
                    const t = row.task;
                    const sD = parseIsoDay(t.startDate);
                    const eD = parseIsoDay(t.dueDate);
                    if (sD || eD) {
                      let bStart = sD ?? eD!;
                      let bEnd = eD ?? sD!;
                      if (bEnd < bStart) {
                        const tmp = bStart;
                        bStart = bEnd;
                        bEnd = tmp;
                      }
                      const sOff = diffDays(timeline.start, bStart);
                      const spDays = Math.max(1, diffDays(bStart, bEnd) + 1);
                      const lp = sOff * dayWidth + 2;
                      const wp = Math.max(dayWidth - 4, spDays * dayWidth - 4);
                      rowCoords.set(t.id, {
                        leftPx: lp,
                        rightPx: lp + wp,
                        centerY: yCursor + 22,
                      });
                    }
                    yCursor += 44;
                  }

                  const edges: Array<{
                    key: string;
                    from: { rightPx: number; centerY: number };
                    to: { leftPx: number; centerY: number };
                    blocked: boolean;
                  }> = [];
                  for (const row of rows) {
                    if (row.kind !== 'task') continue;
                    const to = rowCoords.get(row.task.id);
                    if (!to) continue;
                    for (const depId of row.task.dependsOn ?? []) {
                      const from = rowCoords.get(depId);
                      const depTask = tasks.find((x) => x.id === depId);
                      if (!from) continue;
                      edges.push({
                        key: `${depId}->${row.task.id}`,
                        from,
                        to,
                        blocked: Boolean(depTask && depTask.status !== 'done'),
                      });
                    }
                  }
                  if (edges.length === 0) return null;

                  return (
                    <svg
                      width={totalTimelineWidth}
                      height={yCursor}
                      className="pointer-events-none absolute inset-0 z-10 overflow-visible"
                    >
                      <defs>
                        <marker
                          id="gantt-dep-arrow"
                          markerWidth="7"
                          markerHeight="7"
                          refX="6"
                          refY="3.5"
                          orient="auto"
                        >
                          <path d="M 0 0 L 7 3.5 L 0 7 z" fill="#6366F1" />
                        </marker>
                        <marker
                          id="gantt-dep-arrow-blocked"
                          markerWidth="7"
                          markerHeight="7"
                          refX="6"
                          refY="3.5"
                          orient="auto"
                        >
                          <path d="M 0 0 L 7 3.5 L 0 7 z" fill="#E11D48" />
                        </marker>
                      </defs>
                      {edges.map((edge) => {
                        const x1 = edge.from.rightPx;
                        const y1 = edge.from.centerY;
                        const x2 = edge.to.leftPx;
                        const y2 = edge.to.centerY;
                        const midX = x2 > x1 + 14 ? (x1 + x2) / 2 : x1 + 12;
                        const pathD =
                          x2 > x1 + 14
                            ? `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 2} ${y2}`
                            : `M ${x1} ${y1} L ${x1 + 12} ${y1} L ${x1 + 12} ${(y1 + y2) / 2} L ${x2 - 12} ${(y1 + y2) / 2} L ${x2 - 12} ${y2} L ${x2 - 2} ${y2}`;
                        return (
                          <path
                            key={edge.key}
                            d={pathD}
                            fill="none"
                            stroke={edge.blocked ? '#E11D48' : '#6366F1'}
                            strokeWidth="1.6"
                            strokeDasharray={edge.blocked ? '4 2' : undefined}
                            markerEnd={
                              edge.blocked
                                ? 'url(#gantt-dep-arrow-blocked)'
                                : 'url(#gantt-dep-arrow)'
                            }
                            opacity="0.8"
                          />
                        );
                      })}
                    </svg>
                  );
                })()}

                {/* Task & Phase Rows */}
                {rows.map((row) => {
                  if (row.kind === 'phase') {
                    return (
                      <div
                        key={`right-phase-${row.id}`}
                        className="h-9 border-b border-slate-100 bg-[#F4F7FE]/60"
                      />
                    );
                  }

                  const { task } = row;
                  const sDate = parseIsoDay(task.startDate);
                  const eDate = parseIsoDay(task.dueDate);
                  const hasDates = Boolean(sDate || eDate);
                  const isHighlighted = highlightedTaskId === task.id;

                  if (!hasDates) {
                    const promptX = Math.max(12, todayX - 48);
                    return (
                      <div
                        key={`right-task-${task.id}`}
                        className={`relative flex h-11 items-center border-b border-slate-100/80 ${
                          isHighlighted ? 'bg-[var(--theme-panel)]/60' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          style={{ left: `${promptX}px` }}
                          className="absolute rounded-lg border border-dashed border-slate-300 bg-white/80 px-2.5 py-1 text-[10px] font-medium text-slate-400 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] transition"
                        >
                          + {tr(lang, 'กำหนดวันที่เริ่ม / กำหนดส่ง', 'Set start / due dates')}
                        </button>
                      </div>
                    );
                  }

                  let barStart = sDate ?? eDate!;
                  let barEnd = eDate ?? sDate!;
                  const isInvalidRange = Boolean(sDate && eDate && eDate < sDate);
                  if (isInvalidRange) {
                    const tmp = barStart;
                    barStart = barEnd;
                    barEnd = tmp;
                  }

                  // Apply live drag preview if this bar is currently being dragged/resized
                  const isActiveDrag = dragState?.taskId === task.id;
                  let displayStart = barStart;
                  let displayEnd = barEnd;
                  if (isActiveDrag && dragState) {
                    if (dragState.mode === 'move') {
                      displayStart = addDays(dragState.origStart, dragState.deltaDays);
                      displayEnd = addDays(dragState.origEnd, dragState.deltaDays);
                    } else if (dragState.mode === 'resize-start') {
                      displayStart = addDays(dragState.origStart, dragState.deltaDays);
                      if (displayStart > displayEnd) displayStart = displayEnd;
                    } else if (dragState.mode === 'resize-end') {
                      displayEnd = addDays(dragState.origEnd, dragState.deltaDays);
                      if (displayEnd < displayStart) displayEnd = displayStart;
                    }
                  }

                  const startOffset = diffDays(timeline.start, displayStart);
                  const spanDays = Math.max(1, diffDays(displayStart, displayEnd) + 1);
                  const leftPx = startOffset * dayWidth + 2;
                  const widthPx = Math.max(dayWidth - 4, spanDays * dayWidth - 4);
                  const isOverdue =
                    task.status !== 'done' && Boolean(eDate) && diffDays(today, eDate!) < 0;

                  const subs = task.subtasks ?? [];
                  const doneSubsCount = subs.filter((st) => st.isCompleted).length;
                  const tooltipText = `${task.title}${task.isMilestone ? ' ◆ Milestone' : ''}\n${statusLabel(task.status, lang)}${
                    task.owner ? ` · Owner: ${task.owner}` : ''
                  }${task.assignee ? ` · ${task.assignee}` : ''}${
                    subs.length > 0 ? `\nSub-tasks: ${doneSubsCount}/${subs.length}` : ''
                  }\n${toIsoDay(displayStart)} → ${toIsoDay(displayEnd)} (${spanDays} ${tr(
                    lang,
                    'วัน',
                    spanDays === 1 ? 'day' : 'days'
                  )})`;

                  return (
                    <div
                      key={`right-task-${task.id}`}
                      className={`relative flex h-11 items-center border-b border-slate-100/80 ${
                        isHighlighted ? 'bg-[var(--theme-panel)]/60' : ''
                      }`}
                    >
                      {task.isMilestone ? (
                        <div
                          onMouseDown={(e) => {
                            if (!onUpdateTask) return;
                            e.preventDefault();
                            setDragState({
                              taskId: task.id,
                              mode: 'move',
                              originX: e.clientX,
                              origStart: barStart,
                              origEnd: barEnd,
                              deltaDays: 0,
                            });
                          }}
                          onClick={() => {
                            if (!justDraggedRef.current) onEditTask(task);
                          }}
                          title={tooltipText}
                          style={{ left: `${leftPx + dayWidth / 2 - 12}px` }}
                          className={`absolute z-20 flex items-center gap-1.5 select-none ${
                            onUpdateTask ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-lg border-2 shadow-sm transition ${
                              task.status === 'done'
                                ? 'border-emerald-500 bg-emerald-400 text-white'
                                : 'border-amber-500 bg-amber-400 text-white'
                            } ${isActiveDrag ? 'scale-110 ring-2 ring-amber-300' : ''}`}
                          >
                            <Diamond className="h-3.5 w-3.5 fill-white text-white" />
                          </span>
                          <span className="whitespace-nowrap rounded-md bg-white/95 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-900 shadow-2xs border border-amber-200">
                            {task.title}
                            {isActiveDrag && (
                              <span className="ml-1 text-amber-600">
                                ({toIsoDay(displayEnd)})
                              </span>
                            )}
                          </span>
                        </div>
                      ) : (
                        <div
                          onMouseDown={(e) => {
                            if (!onUpdateTask) return;
                            e.preventDefault();
                            setDragState({
                              taskId: task.id,
                              mode: 'move',
                              originX: e.clientX,
                              origStart: barStart,
                              origEnd: barEnd,
                              deltaDays: 0,
                            });
                          }}
                          onClick={() => {
                            if (!justDraggedRef.current) onEditTask(task);
                          }}
                          title={tooltipText}
                          style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                          className={`group absolute z-20 flex h-7 select-none items-center justify-between gap-1.5 rounded-lg px-2 text-left text-[11px] font-semibold text-white shadow-xs transition hover:brightness-105 ${
                            STATUS_BAR_STYLE[task.status].bg
                          } ${
                            onUpdateTask ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          } ${
                            isActiveDrag
                              ? 'ring-2 ring-slate-900 shadow-md opacity-95'
                              : isOverdue || isInvalidRange
                              ? 'ring-2 ring-[#E11D48] ring-offset-1'
                              : ''
                          }`}
                        >
                          {/* Left Resize Handle (Start Date) */}
                          {onUpdateTask && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setDragState({
                                  taskId: task.id,
                                  mode: 'resize-start',
                                  originX: e.clientX,
                                  origStart: barStart,
                                  origEnd: barEnd,
                                  deltaDays: 0,
                                });
                              }}
                              title={tr(lang, 'ลากเพื่อปรับวันที่เริ่ม', 'Drag to resize start date')}
                              className="absolute bottom-0 left-0 top-0 w-2 cursor-ew-resize rounded-l-lg bg-white/0 hover:bg-white/40 transition"
                            />
                          )}

                          <span className="truncate">{task.title}</span>
                          {widthPx >= 72 && (
                            <span className="shrink-0 rounded bg-black/15 px-1 text-[9.5px] font-bold">
                              {spanDays}
                              {tr(lang, 'ว', 'd')}
                            </span>
                          )}

                          {/* Right Resize Handle (Due Date) */}
                          {onUpdateTask && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setDragState({
                                  taskId: task.id,
                                  mode: 'resize-end',
                                  originX: e.clientX,
                                  origStart: barStart,
                                  origEnd: barEnd,
                                  deltaDays: 0,
                                });
                              }}
                              title={tr(lang, 'ลากเพื่อปรับกำหนดส่ง', 'Drag to resize due date')}
                              className="absolute bottom-0 right-0 top-0 w-2 cursor-ew-resize rounded-r-lg bg-white/0 hover:bg-white/40 transition"
                            />
                          )}

                          {/* Live Drag Date Preview Pill */}
                          {isActiveDrag && (
                            <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-2 py-0.5 text-[9.5px] font-bold text-white shadow-md">
                              {toIsoDay(displayStart)} → {toIsoDay(displayEnd)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white/75 px-4 py-2.5 text-[11px] text-[#5C6682]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#818CF8]" />
            {statusLabel('todo', lang)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
            {statusLabel('pending', lang)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF8A5B]" />
            {statusLabel('in_progress', lang)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E11D48]" />
            {statusLabel('hold', lang)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
            {statusLabel('done', lang)}
          </span>
        </div>
        <span className="text-[10.5px] text-[#8C95AD]">
          {tr(
            lang,
            'ลากแท่งงานซ้าย-ขวาเพื่อเลื่อนวัน · ดึงขอบซ้าย/ขวาเพื่อยืด-หดวัน · คลิกเพื่อเปิดรายละเอียด',
            'Drag bars to reschedule · Drag edges to resize dates · Click to open details'
          )}
        </span>
      </div>
    </div>
  );
};
