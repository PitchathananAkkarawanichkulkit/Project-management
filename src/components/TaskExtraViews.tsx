import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  Flame,
  GripVertical,
  ListChecks,
  Plus,
  Square,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { priorityLabel, statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  PhaseDefinition,
  ProjectPhase,
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskInput,
} from '@shared/types';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const STATUS_RANK: Record<TaskStatus, number> = {
  hold: 0,
  in_progress: 1,
  pending: 2,
  todo: 3,
  done: 4,
};

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  critical: 'bg-rose-50 text-rose-600 border-rose-200',
  high: 'bg-amber-50 text-amber-700 border-amber-200',
  medium: 'bg-blue-50 text-[#4258E8] border-blue-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

const STATUS_PILL: Record<TaskStatus, string> = {
  todo: 'bg-slate-100 text-slate-700 border-slate-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  in_progress: 'bg-[#EEF2FF] text-[#4258E8] border-blue-200',
  hold: 'bg-rose-50 text-[#EC2873] border-rose-200',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const STATUS_BAR_DOT: Record<TaskStatus, string> = {
  todo: 'bg-slate-400',
  pending: 'bg-amber-400',
  in_progress: 'bg-[#4258E8]',
  hold: 'bg-[#EC2873]',
  done: 'bg-emerald-500',
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ============================================================
// 1. GROUPED LIST VIEW (Collapsible Sections + 1-Click Complete + Inline Add + DnD)
// ============================================================
interface TaskTableViewProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  tasks: Task[];
  highlightedTaskId?: string | null;
  onEditTask: (task: Task) => void;
  onCreateTaskInPhase?: (phase: ProjectPhase, title: string) => Promise<void>;
  onOpenManagePhases?: () => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

type SortKey = 'title' | 'phase' | 'status' | 'priority' | 'owner' | 'startDate' | 'dueDate';

export const TaskTableView: React.FC<TaskTableViewProps> = ({
  lang,
  phases,
  tasks,
  highlightedTaskId,
  onEditTask,
  onCreateTaskInPhase,
  onOpenManagePhases,
  onUpdateTask,
  onDeleteTask,
}) => {
  const [groupBySection, setGroupBySection] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>('dueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverPhase, setDragOverPhase] = useState<ProjectPhase | null>(null);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortTaskList = (input: Task[]) => {
    const list = [...input];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'phase': {
          const pa = phases.findIndex((p) => p.id === a.phase);
          const pb = phases.findIndex((p) => p.id === b.phase);
          cmp = pa - pb;
          break;
        }
        case 'status':
          cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status];
          break;
        case 'priority':
          cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
          break;
        case 'owner':
          cmp = (a.owner || a.assignee || 'zzz').localeCompare(b.owner || b.assignee || 'zzz');
          break;
        case 'startDate':
          cmp = (a.startDate || '9999-99-99').localeCompare(b.startDate || '9999-99-99');
          break;
        case 'dueDate':
          cmp = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  };

  const sortedTasks = useMemo(() => sortTaskList(tasks), [tasks, sortKey, sortDir, phases]);

  const handleToggleSubtask = async (task: Task, subId: string) => {
    const nextSubs = (task.subtasks ?? []).map((st) =>
      st.id === subId ? { ...st, isCompleted: !st.isCompleted } : st
    );
    await onUpdateTask({ id: task.id, subtasks: nextSubs });
  };

  const handleInlineAdd = async (phaseId: ProjectPhase) => {
    const title = (inlineDrafts[phaseId] ?? '').trim();
    if (!title || !onCreateTaskInPhase || savingSection) return;
    setSavingSection(phaseId);
    try {
      await onCreateTaskInPhase(phaseId, title);
      setInlineDrafts((prev) => ({ ...prev, [phaseId]: '' }));
    } finally {
      setSavingSection(null);
    }
  };

  const ThBtn: React.FC<{ label: string; col: SortKey; className?: string }> = ({
    label,
    col,
    className = '',
  }) => (
    <th className={`px-3 py-2.5 text-left text-[11px] font-bold text-[#5C6682] ${className}`}>
      <button
        type="button"
        onClick={() => toggleSort(col)}
        className={`inline-flex items-center gap-1 hover:text-[var(--theme-sidebar)] transition ${
          sortKey === col ? 'text-[var(--theme-sidebar)]' : ''
        }`}
      >
        {label}
        <ArrowUpDown className="h-3 w-3 opacity-60" />
      </button>
    </th>
  );

  const renderTaskRow = (task: Task) => {
    const subs = task.subtasks ?? [];
    const doneSubs = subs.filter((s) => s.isCompleted).length;
    const isExpanded = Boolean(expandedRows[task.id]);
    const isHighlighted = highlightedTaskId === task.id;
    const isDone = task.status === 'done';
    const dueDays = !isDone ? daysUntilDate(task.dueDate) : null;
    const isOverdue = dueDays !== null && dueDays < 0;

    return (
      <React.Fragment key={task.id}>
        <tr
          draggable={groupBySection}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', task.id);
            e.dataTransfer.effectAllowed = 'move';
            setDraggingId(task.id);
          }}
          onDragEnd={() => {
            setDraggingId(null);
            setDragOverPhase(null);
          }}
          className={`group transition ${
            draggingId === task.id
              ? 'opacity-45 bg-[var(--theme-panel)]'
              : isHighlighted
              ? 'bg-[var(--theme-panel)]'
              : isOverdue
              ? 'bg-rose-50/40 hover:bg-rose-50/70'
              : 'hover:bg-[#FAF9FF]'
          }`}
        >
          {/* Title + Check Circle + Subtask toggle */}
          <td className="px-3 py-2 align-middle">
            <div className="flex items-center gap-2">
              {groupBySection && (
                <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 opacity-0 group-hover:opacity-100 transition" />
              )}
              {subs.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedRows((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                  }
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-[#232240]"
                  title={tr(lang, 'แสดง/ซ่อนงานย่อย', 'Toggle sub-tasks')}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}

              {/* 1-Click Check Circle */}
              <button
                type="button"
                onClick={() =>
                  void onUpdateTask({ id: task.id, status: isDone ? 'in_progress' : 'done' })
                }
                title={
                  isDone
                    ? tr(lang, 'ยกเลิกเสร็จสิ้น', 'Mark incomplete')
                    : tr(lang, 'ทำเครื่องหมายว่าเสร็จสิ้น', 'Mark complete')
                }
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                  isDone
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : 'border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500'
                }`}
              >
                <Check className="h-3 w-3 stroke-[3]" />
              </button>

              <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onEditTask(task)}
                    className={`text-left font-semibold leading-snug hover:text-[var(--theme-sidebar)] transition ${
                      isDone ? 'text-slate-400 line-through' : 'text-[#232240]'
                    }`}
                  >
                    {task.title}
                  </button>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {subs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRows((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                        }
                        className="inline-flex items-center gap-1 rounded bg-[var(--theme-panel)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--theme-sidebar)]"
                      >
                        <ListChecks className="h-2.5 w-2.5" />
                        {doneSubs}/{subs.length}
                      </button>
                    )}
                    {isOverdue && (
                      <span className="rounded bg-[#F8566D] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {tr(
                          lang,
                          `เลยกำหนด ${Math.abs(dueDays!)} วัน`,
                          `Overdue ${Math.abs(dueDays!)}d`
                        )}
                      </span>
                    )}
                    {task.tags.slice(0, 2).map((tag) => (
                      <span key={tag} className="text-[10px] font-medium text-slate-400">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Hover "Details ›" Button */}
                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  className="opacity-0 group-hover:opacity-100 shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-500 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition"
                >
                  {tr(lang, 'รายละเอียด ›', 'Details ›')}
                </button>
              </div>
            </div>
          </td>

          {/* Phase inline select */}
          {!groupBySection && (
            <td className="px-3 py-2 align-middle">
              <select
                value={task.phase}
                onChange={(e) =>
                  void onUpdateTask({
                    id: task.id,
                    phase: e.target.value as ProjectPhase,
                  })
                }
                className="max-w-[130px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-[var(--theme-sidebar)] focus:outline-none"
              >
                <option value="">{tr(lang, 'ยังไม่ระบุเฟส', 'No Phase')}</option>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortLabel}
                  </option>
                ))}
                {task.phase && !phases.some((p) => p.id === task.phase) && (
                  <option value={task.phase}>{task.phase}</option>
                )}
              </select>
            </td>
          )}

          {/* Status inline select */}
          <td className="px-3 py-2 align-middle">
            <select
              value={task.status}
              onChange={(e) =>
                void onUpdateTask({
                  id: task.id,
                  status: e.target.value as TaskStatus,
                })
              }
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold focus:outline-none ${
                STATUS_PILL[task.status]
              }`}
            >
              <option value="todo">{statusLabel('todo', lang)}</option>
              <option value="pending">{statusLabel('pending', lang)}</option>
              <option value="in_progress">{statusLabel('in_progress', lang)}</option>
              <option value="hold">{statusLabel('hold', lang)}</option>
              <option value="done">{statusLabel('done', lang)}</option>
            </select>
          </td>

          {/* Priority inline select */}
          <td className="px-3 py-2 align-middle">
            <select
              value={task.priority}
              onChange={(e) =>
                void onUpdateTask({
                  id: task.id,
                  priority: e.target.value as TaskPriority,
                })
              }
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase focus:outline-none ${
                PRIORITY_BADGE[task.priority]
              }`}
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </td>

          {/* Owner / Assignee */}
          <td className="px-3 py-2 align-middle">
            <div className="flex items-center gap-1.5">
              {task.owner || task.assignee ? (
                <>
                  <span
                    style={{ backgroundColor: 'var(--theme-sidebar)' }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9.5px] font-bold text-white"
                  >
                    {(task.owner || task.assignee).slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 leading-tight">
                    {task.owner && (
                      <div className="truncate text-[11px] font-semibold text-[#232240]">
                        {task.owner}
                      </div>
                    )}
                    {task.assignee && (
                      <div className="truncate text-[10px] text-slate-400">{task.assignee}</div>
                    )}
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  className="text-[11px] text-slate-300 hover:text-slate-500"
                >
                  + {tr(lang, 'กำหนด Owner', 'Assign')}
                </button>
              )}
            </div>
          </td>

          {/* Start Date */}
          <td className="px-3 py-2 align-middle">
            <input
              type="date"
              value={task.startDate || ''}
              onChange={(e) => void onUpdateTask({ id: task.id, startDate: e.target.value })}
              className="rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] text-slate-600 hover:border-slate-200 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
            />
          </td>

          {/* Due Date */}
          <td className="px-3 py-2 align-middle">
            <input
              type="date"
              value={task.dueDate || ''}
              onChange={(e) => void onUpdateTask({ id: task.id, dueDate: e.target.value })}
              className={`rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] hover:border-slate-200 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none ${
                isOverdue ? 'font-bold text-[#F8566D]' : 'text-slate-600'
              }`}
            />
          </td>

          {/* Actions */}
          <td className="px-3 py-2 align-middle text-right">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEditTask(task)}
                title={tr(lang, 'เปิดแผงรายละเอียด', 'Open details')}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[var(--theme-panel)] hover:text-[var(--theme-sidebar)]"
              >
                <Edit2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void onDeleteTask(task.id)}
                title={tr(lang, 'ลบงาน', 'Delete task')}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </td>
        </tr>

        {/* Expanded Sub-task rows */}
        {isExpanded &&
          subs.map((st) => (
            <tr key={st.id} className="bg-[#FCFBFF]">
              <td colSpan={groupBySection ? 3 : 4} className="py-1.5 pl-14 pr-3">
                <button
                  type="button"
                  onClick={() => void handleToggleSubtask(task, st.id)}
                  className="flex items-center gap-2 text-left text-[11.5px]"
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      st.isCompleted
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-300 bg-white text-transparent hover:border-emerald-500'
                    }`}
                  >
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  <span
                    className={
                      st.isCompleted ? 'line-through text-slate-400' : 'text-slate-700'
                    }
                  >
                    {st.title}
                  </span>
                </button>
              </td>
              <td colSpan={4} className="px-3 py-1.5">
                {st.owner && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                    <UserCheck className="h-2.5 w-2.5" />
                    {st.owner}
                  </span>
                )}
              </td>
            </tr>
          ))}
      </React.Fragment>
    );
  };

  return (
    <div className="soft-card overflow-hidden">
      {/* List Mode Switcher Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EEF8] bg-[#FAF9FF] px-4 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGroupBySection(true)}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              groupBySection
                ? 'theme-btn-primary'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-400'
            }`}
          >
            {tr(lang, 'จัดกลุ่มตามเฟส (Sections)', 'Group by Section')}
          </button>
          <button
            type="button"
            onClick={() => setGroupBySection(false)}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              !groupBySection
                ? 'theme-btn-primary'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-400'
            }`}
          >
            {tr(lang, 'ตารางรวมทั้งหมด (Flat List)', 'Flat Table')}
          </button>
        </div>
        <span className="text-[11px] text-slate-400">
          {tr(
            lang,
            'กดวงกลม ✓ เพื่อจบงานทันที · คลิกชื่องานเพื่อเปิดแผงรายละเอียดด้านขวา · ลากแถวข้ามเฟสได้',
            'Click ○ to complete · Click any task for Right Detail Drawer · Drag rows across sections'
          )}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#ECEAF6] bg-white">
              <ThBtn
                label={tr(lang, 'ชื่องาน & งานย่อย', 'Task Name')}
                col="title"
                className="min-w-[290px]"
              />
              {!groupBySection && <ThBtn label={tr(lang, 'เฟส', 'Section')} col="phase" />}
              <ThBtn label={tr(lang, 'สถานะ', 'Status')} col="status" />
              <ThBtn label={tr(lang, 'ความสำคัญ', 'Priority')} col="priority" />
              <ThBtn label={tr(lang, 'Owner / ผู้รับผิดชอบ', 'Assignee')} col="owner" />
              <ThBtn label={tr(lang, 'วันที่เริ่ม', 'Start')} col="startDate" />
              <ThBtn label={tr(lang, 'กำหนดส่ง', 'Due Date')} col="dueDate" />
              <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[#5C6682]">
                {tr(lang, 'จัดการ', 'Actions')}
              </th>
            </tr>
          </thead>

          {groupBySection ? (
            <tbody>
              {phases.map((phase) => {
                const sectionTasks = sortTaskList(tasks.filter((t) => t.phase === phase.id));
                const doneCount = sectionTasks.filter((t) => t.status === 'done').length;
                const isCollapsed = Boolean(collapsedSections[phase.id]);
                const isOver = dragOverPhase === phase.id;
                const draft = inlineDrafts[phase.id] ?? '';

                return (
                  <React.Fragment key={phase.id}>
                    {/* Collapsible Section Header */}
                    <tr
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverPhase !== phase.id) setDragOverPhase(phase.id);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setDragOverPhase((prev) => (prev === phase.id ? null : prev));
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const taskId = e.dataTransfer.getData('text/plain') || draggingId;
                        setDragOverPhase(null);
                        setDraggingId(null);
                        if (!taskId) return;
                        const dragged = tasks.find((t) => t.id === taskId);
                        if (dragged && dragged.phase !== phase.id) {
                          void onUpdateTask({ id: taskId, phase: phase.id });
                        }
                      }}
                      className={`border-y border-[#ECEAF6] transition ${
                        isOver ? 'bg-[var(--theme-panel)] ring-2 ring-inset ring-[var(--theme-sidebar)]' : 'bg-[#F8F7FC]'
                      }`}
                    >
                      <td colSpan={7} className="px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedSections((prev) => ({
                                ...prev,
                                [phase.id]: !prev[phase.id],
                              }))
                            }
                            className="inline-flex items-center gap-2 text-left text-xs font-bold text-[#232240] hover:text-[var(--theme-sidebar)]"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            )}
                            <span>{phase.label}</span>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-500 border border-[#ECEAF6]">
                              {doneCount}/{sectionTasks.length}
                            </span>
                          </button>

                          {isOver && (
                            <span className="text-[11px] font-bold text-[var(--theme-sidebar)]">
                              {tr(lang, `วางที่นี่เพื่อย้ายเข้า "${phase.shortLabel}"`, `Drop to move to "${phase.shortLabel}"`)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {!isCollapsed && (
                      <>
                        {sectionTasks.map(renderTaskRow)}
                        {/* Rapid-Fire Inline "+ Add task..." Row */}
                        {onCreateTaskInPhase && (
                          <tr className="border-b border-[#F2F0FA] bg-white hover:bg-[#FCFBFF]">
                            <td colSpan={7} className="px-3 py-1.5 pl-12">
                              <div className="flex items-center gap-2">
                                <Plus className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <input
                                  value={draft}
                                  disabled={savingSection === phase.id}
                                  onChange={(e) =>
                                    setInlineDrafts((prev) => ({
                                      ...prev,
                                      [phase.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleInlineAdd(phase.id);
                                    }
                                  }}
                                  placeholder={tr(
                                    lang,
                                    `เพิ่มงานใน "${phase.shortLabel}" แล้วกด Enter...`,
                                    `Add task to "${phase.shortLabel}" + Enter...`
                                  )}
                                  className="w-full max-w-md bg-transparent py-1 text-xs text-[#232240] placeholder:text-slate-400 focus:outline-none"
                                />
                                {draft.trim() && (
                                  <button
                                    type="button"
                                    disabled={savingSection === phase.id}
                                    onClick={() => void handleInlineAdd(phase.id)}
                                    className="theme-btn-primary rounded-full px-3 py-1 text-[10.5px] font-semibold"
                                  >
                                    {tr(lang, 'เพิ่ม', 'Add')}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Unassigned / General Tasks Section (shown when tasks have no matching custom phase or when 0 phases defined) */}
              {(() => {
                const knownIds = new Set(phases.map((p) => p.id));
                const unassignedTasks = sortTaskList(
                  tasks.filter((t) => !t.phase || !knownIds.has(t.phase))
                );
                if (unassignedTasks.length === 0 && phases.length > 0) return null;
                const doneCount = unassignedTasks.filter((t) => t.status === 'done').length;
                const isCollapsed = Boolean(collapsedSections['__unassigned__']);
                const isOver = dragOverPhase === '';
                const draft = inlineDrafts[''] ?? '';

                return (
                  <React.Fragment>
                    <tr
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverPhase !== '') setDragOverPhase('');
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setDragOverPhase((prev) => (prev === '' ? null : prev));
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const taskId = e.dataTransfer.getData('text/plain') || draggingId;
                        setDragOverPhase(null);
                        setDraggingId(null);
                        if (!taskId) return;
                        const dragged = tasks.find((t) => t.id === taskId);
                        if (dragged && dragged.phase !== '') {
                          void onUpdateTask({ id: taskId, phase: '' });
                        }
                      }}
                      className={`border-y border-[#ECEAF6] transition ${
                        isOver
                          ? 'bg-[var(--theme-panel)] ring-2 ring-inset ring-[var(--theme-sidebar)]'
                          : 'bg-[#F8F7FC]'
                      }`}
                    >
                      <td colSpan={7} className="px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedSections((prev) => ({
                                ...prev,
                                __unassigned__: !prev.__unassigned__,
                              }))
                            }
                            className="inline-flex items-center gap-2 text-left text-xs font-bold text-[#232240] hover:text-[var(--theme-sidebar)]"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            )}
                            <span>
                              {phases.length === 0
                                ? tr(lang, 'รายการงานทั้งหมด (ยังไม่ได้กำหนดเฟส)', 'All Tasks (No Phases Defined)')
                                : tr(lang, 'ยังไม่ระบุเฟส (Unassigned)', 'Unassigned Phase')}
                            </span>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-500 border border-[#ECEAF6]">
                              {doneCount}/{unassignedTasks.length}
                            </span>
                          </button>

                          {phases.length === 0 && onOpenManagePhases && (
                            <button
                              type="button"
                              onClick={onOpenManagePhases}
                              className="theme-btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold"
                            >
                              <Plus className="h-3 w-3" />
                              {tr(lang, 'กำหนดเฟสเอง', 'Define Phases')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {!isCollapsed && (
                      <>
                        {unassignedTasks.map(renderTaskRow)}
                        {onCreateTaskInPhase && (
                          <tr className="border-b border-[#F2F0FA] bg-white hover:bg-[#FCFBFF]">
                            <td colSpan={7} className="px-3 py-1.5 pl-12">
                              <div className="flex items-center gap-2">
                                <Plus className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <input
                                  value={draft}
                                  disabled={savingSection === ''}
                                  onChange={(e) =>
                                    setInlineDrafts((prev) => ({
                                      ...prev,
                                      '': e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleInlineAdd('');
                                    }
                                  }}
                                  placeholder={tr(
                                    lang,
                                    'พิมพ์ชื่องานใหม่แล้วกด Enter...',
                                    'Add task + Enter...'
                                  )}
                                  className="w-full max-w-md bg-transparent py-1 text-xs text-[#232240] placeholder:text-slate-400 focus:outline-none"
                                />
                                {draft.trim() && (
                                  <button
                                    type="button"
                                    disabled={savingSection === ''}
                                    onClick={() => void handleInlineAdd('')}
                                    className="theme-btn-primary rounded-full px-3 py-1 text-[10.5px] font-semibold"
                                  >
                                    {tr(lang, 'เพิ่ม', 'Add')}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    )}
                  </React.Fragment>
                );
              })()}
            </tbody>
          ) : (
            <tbody className="divide-y divide-slate-100">
              {sortedTasks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-sm text-slate-400">
                    {tr(lang, 'ยังไม่มีงานตามตัวกรองที่เลือก', 'No tasks match the current filter')}
                  </td>
                </tr>
              ) : (
                sortedTasks.map(renderTaskRow)
              )}
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
};

// ============================================================
// 2. CALENDAR VIEW (Monthly Grid + Quick Add on Date)
// ============================================================
interface TaskCalendarViewProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onQuickAddForDate: (isoDate: string) => void;
}

const WEEKDAYS_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_TH = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const TaskCalendarView: React.FC<TaskCalendarViewProps> = ({
  lang,
  phases,
  tasks,
  onEditTask,
  onQuickAddForDate,
}) => {
  const todayIso = toIsoDate(new Date());
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const cells = useMemo(() => {
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthLastDate = new Date(year, month, 0).getDate();
    const out: Array<{ iso: string; day: number; inCurrentMonth: boolean }> = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDate - i);
      out.push({ iso: toIsoDate(d), day: d.getDate(), inCurrentMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      out.push({ iso: toIsoDate(d), day, inCurrentMonth: true });
    }
    const remaining = (7 - (out.length % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(year, month + 1, day);
      out.push({ iso: toIsoDate(d), day, inCurrentMonth: false });
    }
    return out;
  }, [year, month]);

  const { tasksByDate, unscheduledTasks } = useMemo(() => {
    const map = new Map<string, Array<{ task: Task; marker: 'due' | 'start' | 'span' }>>();
    const unscheduled: Task[] = [];

    for (const task of tasks) {
      const start = task.startDate?.trim();
      const due = task.dueDate?.trim();
      if (!start && !due) {
        unscheduled.push(task);
        continue;
      }
      if (due) {
        const arr = map.get(due) ?? [];
        arr.push({ task, marker: 'due' });
        map.set(due, arr);
      }
      if (start && start !== due) {
        const arr = map.get(start) ?? [];
        arr.push({ task, marker: 'start' });
        map.set(start, arr);
      }
    }
    return { tasksByDate: map, unscheduledTasks: unscheduled };
  }, [tasks]);

  const monthLabel =
    lang === 'th' ? `${MONTHS_TH[month]} ${year + 543}` : `${MONTHS_EN[month]} ${year}`;
  const weekdays = lang === 'th' ? WEEKDAYS_TH : WEEKDAYS_EN;

  return (
    <div className="space-y-4">
      <div className="soft-card p-4">
        {/* Calendar Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-[#4258E8]" />
            <h3 className="text-base font-bold text-[#1B223C]">{monthLabel}</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCursor(new Date(year, month - 1, 1))}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[#4258E8] hover:text-[#4258E8]"
              title={tr(lang, 'เดือนก่อนหน้า', 'Previous month')}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#4258E8] hover:text-[#4258E8]"
            >
              {tr(lang, 'วันนี้', 'Today')}
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date(year, month + 1, 1))}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[#4258E8] hover:text-[#4258E8]"
              title={tr(lang, 'เดือนถัดไป', 'Next month')}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          {(['todo', 'pending', 'in_progress', 'hold', 'done'] as TaskStatus[]).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${STATUS_BAR_DOT[st]}`} />
              {statusLabel(st, lang)}
            </span>
          ))}
          <span className="ml-auto text-[10.5px] text-slate-400">
            {tr(
              lang,
              'คลิกชื่องานเพื่อแก้ไข หรือกด + บนวันที่เพื่อสร้างงานใหม่',
              'Click a task to edit or + on any date to add a task'
            )}
          </span>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1.5 mb-1.5">
          {weekdays.map((wd, idx) => (
            <div
              key={wd}
              className={`py-1 text-center text-[11px] font-bold ${
                idx === 0 || idx === 6 ? 'text-rose-400' : 'text-[#5C6682]'
              }`}
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Day Cells */}
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell) => {
            const items = tasksByDate.get(cell.iso) ?? [];
            const isToday = cell.iso === todayIso;
            return (
              <div
                key={cell.iso}
                className={`group min-h-[108px] rounded-2xl border p-2 transition ${
                  isToday
                    ? 'border-[#4258E8] bg-[#EFF4FF]/70 ring-1 ring-[#4258E8]/25'
                    : cell.inCurrentMonth
                    ? 'border-slate-100 bg-white/85 hover:border-blue-200'
                    : 'border-transparent bg-slate-50/60 text-slate-400'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                      isToday
                        ? 'bg-[#4258E8] text-white'
                        : cell.inCurrentMonth
                        ? 'text-[#1B223C]'
                        : 'text-slate-400'
                    }`}
                  >
                    {cell.day}
                  </span>
                  <button
                    type="button"
                    onClick={() => onQuickAddForDate(cell.iso)}
                    title={tr(lang, `เพิ่มงานวันที่ ${cell.iso}`, `Add task on ${cell.iso}`)}
                    className="opacity-0 group-hover:opacity-100 rounded-lg bg-[#EEF2FF] p-1 text-[#4258E8] hover:bg-[#4258E8] hover:text-white transition"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                <div className="space-y-1">
                  {items.slice(0, 3).map(({ task, marker }) => (
                    <button
                      key={`${task.id}-${marker}`}
                      type="button"
                      onClick={() => onEditTask(task)}
                      title={`${task.title} (${
                        marker === 'due'
                          ? tr(lang, 'กำหนดส่ง', 'Due')
                          : tr(lang, 'วันที่เริ่ม', 'Start')
                      })`}
                      className={`flex w-full items-center gap-1 rounded-lg border px-1.5 py-0.5 text-left text-[10.5px] font-semibold transition hover:brightness-95 ${
                        STATUS_PILL[task.status]
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          STATUS_BAR_DOT[task.status]
                        }`}
                      />
                      <span className="truncate flex-1">
                        {marker === 'start' ? '▶ ' : ''}
                        {task.title}
                      </span>
                    </button>
                  ))}
                  {items.length > 3 && (
                    <div className="px-1 text-[10px] font-semibold text-[#4258E8]">
                      +{items.length - 3} {tr(lang, 'รายการ', 'more')}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unscheduled tasks tray */}
      {unscheduledTasks.length > 0 && (
        <div className="soft-card p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#1B223C]">
              {tr(
                lang,
                `งานที่ยังไม่ระบุวันที่เริ่ม/กำหนดส่ง (${unscheduledTasks.length} รายการ)`,
                `Unscheduled Tasks (${unscheduledTasks.length})`
              )}
            </h4>
            <span className="text-[11px] text-slate-400">
              {tr(lang, 'คลิกเพื่อกำหนดวันที่', 'Click to set dates')}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unscheduledTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => onEditTask(task)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-[#4258E8] hover:text-[#4258E8] transition"
              >
                <span className={`h-2 w-2 rounded-full ${STATUS_BAR_DOT[task.status]}`} />
                <span className="max-w-[240px] truncate">{task.title}</span>
                {task.phase && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                    {phases.find((p) => p.id === task.phase)?.shortLabel ?? task.phase}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 3. OWNER / WORKLOAD VIEW (Grouped by Owner + Capacity Bars)
// ============================================================
interface TaskWorkloadViewProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
}

export const TaskWorkloadView: React.FC<TaskWorkloadViewProps> = ({
  lang,
  phases,
  tasks,
  onEditTask,
  onUpdateTask,
}) => {
  const unassignedKey = '__unassigned__';
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        tasks: Task[];
        subtaskCount: number;
      }
    >();

    const ensureGroup = (key: string, label: string) => {
      let g = map.get(key);
      if (!g) {
        g = { key, label, tasks: [], subtaskCount: 0 };
        map.set(key, g);
      }
      return g;
    };

    for (const task of tasks) {
      const person = (task.owner || task.assignee || '').trim();
      const key = person ? person.toLowerCase() : unassignedKey;
      const label = person || tr(lang, 'ยังไม่ระบุ Owner / ผู้รับผิดชอบ', 'Unassigned');
      ensureGroup(key, label).tasks.push(task);

      for (const st of task.subtasks ?? []) {
        const subOwner = st.owner.trim();
        if (subOwner) {
          ensureGroup(subOwner.toLowerCase(), subOwner).subtaskCount += 1;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.key === unassignedKey) return 1;
      if (b.key === unassignedKey) return -1;
      return b.tasks.length - a.tasks.length;
    });
  }, [tasks, lang]);

  if (groups.length === 0) {
    return (
      <div className="soft-card p-10 text-center text-sm text-slate-400">
        {tr(lang, 'ยังไม่มีงานในโปรเจ็คนี้', 'No tasks in this project')}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {groups.map((group) => {
        const total = group.tasks.length;
        const done = group.tasks.filter((t) => t.status === 'done').length;
        const inProgress = group.tasks.filter((t) => t.status === 'in_progress').length;
        const hold = group.tasks.filter((t) => t.status === 'hold').length;
        const overdue = group.tasks.filter(
          (t) => t.status !== 'done' && (daysUntilDate(t.dueDate) ?? 0) < 0
        ).length;
        const pct = total === 0 ? 0 : Math.round((done / total) * 100);
        const isOver = dragOverGroup === group.key;

        return (
          <div
            key={group.key}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverGroup !== group.key) setDragOverGroup(group.key);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverGroup((prev) => (prev === group.key ? null : prev));
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const taskId = e.dataTransfer.getData('text/plain') || draggingId;
              setDragOverGroup(null);
              setDraggingId(null);
              if (!taskId) return;
              const dragged = tasks.find((t) => t.id === taskId);
              if (!dragged) return;
              if (group.key === unassignedKey) {
                if (dragged.owner || dragged.assignee) {
                  void onUpdateTask({ id: taskId, owner: '', assignee: '' });
                }
              } else if (dragged.owner.trim().toLowerCase() !== group.key) {
                void onUpdateTask({ id: taskId, owner: group.label });
              }
            }}
            className={`soft-card p-4 space-y-3 transition ${
              isOver
                ? 'border-2 border-dashed border-[#4258E8] bg-[#EEF4FF]/90 ring-2 ring-[#4258E8]/20'
                : ''
            }`}
          >
            {/* Owner Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-xs font-bold ${
                    group.key === unassignedKey
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-gradient-to-br from-[#4258E8] to-violet-500 text-white shadow-sm'
                  }`}
                >
                  {group.key === unassignedKey ? (
                    <Users className="h-4 w-4" />
                  ) : (
                    group.label.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#1B223C]">{group.label}</h3>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      {total} {tr(lang, 'งานหลัก', 'tasks')}
                    </span>
                    {group.subtaskCount > 0 && (
                      <span className="text-violet-600 font-medium">
                        • {group.subtaskCount} {tr(lang, 'งานย่อย', 'sub-tasks')}
                      </span>
                    )}
                    {overdue > 0 && (
                      <span className="inline-flex items-center gap-0.5 font-bold text-[#EC2873]">
                        • <AlertTriangle className="h-3 w-3" /> {overdue}{' '}
                        {tr(lang, 'เลยกำหนด', 'overdue')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-extrabold text-[#4258E8]">{pct}%</div>
                <div className="text-[10px] text-slate-400">
                  {done}/{total} {tr(lang, 'เสร็จ', 'done')}
                </div>
              </div>
            </div>

            {/* Workload Progress Bar + Status Pills */}
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8EEF9]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#4258E8] to-emerald-400 transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 font-semibold text-[#4258E8]">
                  {statusLabel('in_progress', lang)}: {inProgress}
                </span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                  {statusLabel('done', lang)}: {done}
                </span>
                {hold > 0 && (
                  <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-[#EC2873]">
                    {statusLabel('hold', lang)}: {hold}
                  </span>
                )}
              </div>
            </div>

            {/* Tasks under this Owner */}
            <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
              {group.tasks.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {tr(lang, 'มีเฉพาะงานย่อยที่ได้รับมอบหมาย', 'Assigned on sub-tasks only')}
                </p>
              ) : (
                group.tasks.map((task) => {
                  const dueDays = task.status !== 'done' ? daysUntilDate(task.dueDate) : null;
                  const isOverdue = dueDays !== null && dueDays < 0;
                  const isDragging = draggingId === task.id;
                  return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', task.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingId(task.id);
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverGroup(null);
                      }}
                      className={`cursor-grab active:cursor-grabbing flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition ${
                        isDragging
                          ? 'opacity-45 border-[#4258E8] bg-[#EFF4FF]'
                          : 'border-slate-100 bg-white/80 hover:border-blue-200'
                      }`}
                    >
                      <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded border px-1 py-0.2 text-[9.5px] font-bold uppercase ${
                              PRIORITY_BADGE[task.priority]
                            }`}
                          >
                            {task.priority}
                          </span>
                          <span
                            className={`truncate text-xs font-semibold ${
                              task.status === 'done'
                                ? 'line-through text-slate-400'
                                : 'text-[#1B223C]'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-400">
                          {task.phase && (
                            <span>
                              {phases.find((p) => p.id === task.phase)?.shortLabel ?? task.phase}
                            </span>
                          )}
                          {task.dueDate && (
                            <span className={isOverdue ? 'font-bold text-[#EC2873]' : ''}>
                              <Clock className="mr-0.5 inline h-2.5 w-2.5" />
                              {task.dueDate}
                            </span>
                          )}
                        </div>
                      </button>

                      <select
                        value={task.status}
                        onChange={(e) =>
                          void onUpdateTask({
                            id: task.id,
                            status: e.target.value as TaskStatus,
                          })
                        }
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[10.5px] font-semibold focus:outline-none ${
                          STATUS_PILL[task.status]
                        }`}
                      >
                        <option value="todo">{statusLabel('todo', lang)}</option>
                        <option value="pending">{statusLabel('pending', lang)}</option>
                        <option value="in_progress">{statusLabel('in_progress', lang)}</option>
                        <option value="hold">{statusLabel('hold', lang)}</option>
                        <option value="done">{statusLabel('done', lang)}</option>
                      </select>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ============================================================
// 4. PRIORITY MATRIX VIEW (2x2 Critical / High / Medium / Low)
// ============================================================
interface TaskPriorityMatrixViewProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
}

export const TaskPriorityMatrixView: React.FC<TaskPriorityMatrixViewProps> = ({
  lang,
  phases,
  tasks,
  onEditTask,
  onUpdateTask,
}) => {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverPriority, setDragOverPriority] = useState<TaskPriority | null>(null);
  const quadrants: Array<{
    id: TaskPriority;
    title: string;
    subtitle: string;
    headerBg: string;
    borderColor: string;
    accentText: string;
  }> = [
    {
      id: 'critical',
      title: priorityLabel('critical', lang),
      subtitle: tr(lang, 'ทำทันที / ส่งผลกระทบสูงมาก', 'Do immediately · highest impact'),
      headerBg: 'bg-rose-50/90',
      borderColor: 'border-rose-200/80',
      accentText: 'text-[#EC2873]',
    },
    {
      id: 'high',
      title: priorityLabel('high', lang),
      subtitle: tr(lang, 'วางแผนทำให้เสร็จเป็นลำดับต้นๆ', 'Schedule & prioritize early'),
      headerBg: 'bg-amber-50/90',
      borderColor: 'border-amber-200/80',
      accentText: 'text-amber-700',
    },
    {
      id: 'medium',
      title: priorityLabel('medium', lang),
      subtitle: tr(lang, 'ดำเนินการตามแผนปกติ', 'Execute on normal schedule'),
      headerBg: 'bg-[#EEF2FF]/90',
      borderColor: 'border-blue-200/80',
      accentText: 'text-[#4258E8]',
    },
    {
      id: 'low',
      title: priorityLabel('low', lang),
      subtitle: tr(lang, 'ทำเมื่อมีเวลาว่าง หรือปรับปรุงเพิ่มเติม', 'Nice to have · flexible timing'),
      headerBg: 'bg-slate-50/90',
      borderColor: 'border-slate-200/80',
      accentText: 'text-slate-600',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {quadrants.map((q) => {
        const qTasks = tasks.filter((t) => t.priority === q.id);
        const doneCount = qTasks.filter((t) => t.status === 'done').length;
        const isOver = dragOverPriority === q.id;

        return (
          <div
            key={q.id}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverPriority !== q.id) setDragOverPriority(q.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverPriority((prev) => (prev === q.id ? null : prev));
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const taskId = e.dataTransfer.getData('text/plain') || draggingId;
              setDragOverPriority(null);
              setDraggingId(null);
              if (!taskId) return;
              const dragged = tasks.find((t) => t.id === taskId);
              if (dragged && dragged.priority !== q.id) {
                void onUpdateTask({ id: taskId, priority: q.id });
              }
            }}
            className={`soft-card overflow-hidden border transition ${
              isOver
                ? 'border-2 border-dashed border-[#4258E8] ring-2 ring-[#4258E8]/25'
                : q.borderColor
            }`}
          >
            <div className={`flex items-center justify-between px-4 py-3 ${q.headerBg}`}>
              <div>
                <div className={`flex items-center gap-1.5 text-sm font-bold ${q.accentText}`}>
                  {q.id === 'critical' ? (
                    <Flame className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {q.title}
                </div>
                <p className="text-[11px] text-slate-500">{q.subtitle}</p>
              </div>
              <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-[#1B223C] shadow-xs">
                {doneCount}/{qTasks.length}
              </span>
            </div>

            <div className="max-h-[360px] space-y-2 overflow-y-auto p-3">
              {qTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 p-6 text-center text-xs text-slate-400">
                  {tr(lang, 'ไม่มีงานในระดับความสำคัญนี้', 'No tasks in this priority')}
                </div>
              ) : (
                qTasks.map((task) => {
                  const subs = task.subtasks ?? [];
                  const doneSubs = subs.filter((s) => s.isCompleted).length;
                  const isDragging = draggingId === task.id;
                  return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', task.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingId(task.id);
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverPriority(null);
                      }}
                      className={`cursor-grab active:cursor-grabbing flex items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                        isDragging
                          ? 'opacity-45 border-[#4258E8] bg-[#EFF4FF]'
                          : 'border-slate-100 bg-white hover:border-blue-200'
                      }`}
                    >
                      <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`text-xs font-bold leading-snug hover:text-[#4258E8] ${
                            task.status === 'done'
                              ? 'line-through text-slate-400'
                              : 'text-[#1B223C]'
                          }`}
                        >
                          {task.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
                          {task.phase && (
                            <span className="rounded bg-[#EEF2FA] px-1.5 py-0.5 text-[10px]">
                              {phases.find((p) => p.id === task.phase)?.shortLabel ?? task.phase}
                            </span>
                          )}
                          {task.owner && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                              <UserCheck className="h-2.5 w-2.5" />
                              {task.owner}
                            </span>
                          )}
                          {subs.length > 0 && (
                            <span className="text-[10px] text-[#4258E8] font-semibold">
                              {doneSubs}/{subs.length} sub
                            </span>
                          )}
                          {task.dueDate && (
                            <span className="text-[10px] text-slate-400">
                              • {task.dueDate}
                            </span>
                          )}
                        </div>
                      </button>

                      <select
                        value={task.status}
                        onChange={(e) =>
                          void onUpdateTask({
                            id: task.id,
                            status: e.target.value as TaskStatus,
                          })
                        }
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[10.5px] font-semibold focus:outline-none ${
                          STATUS_PILL[task.status]
                        }`}
                      >
                        <option value="todo">{statusLabel('todo', lang)}</option>
                        <option value="pending">{statusLabel('pending', lang)}</option>
                        <option value="in_progress">{statusLabel('in_progress', lang)}</option>
                        <option value="hold">{statusLabel('hold', lang)}</option>
                        <option value="done">{statusLabel('done', lang)}</option>
                      </select>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
