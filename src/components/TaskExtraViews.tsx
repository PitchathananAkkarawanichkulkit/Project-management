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
  Copy,
  Diamond,
  Edit2,
  Flame,
  FolderPlus,
  GripVertical,
  Layers,
  ListChecks,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  ShieldCheck,
  Square,
  Tag,
  Timer,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { formatDependencyBlockedMessage } from '@shared/automation';
import { formatMinutesAsDuration } from '@shared/integrations';
import { priorityLabel, statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CustomFieldDefinition,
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
  medium: 'bg-blue-50 text-[var(--theme-accent)] border-blue-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

const STATUS_PILL: Record<TaskStatus, string> = {
  todo: 'bg-slate-100 text-slate-700 border-slate-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  in_progress: 'bg-[var(--theme-panel)] text-[var(--theme-accent)] border-blue-200',
  hold: 'bg-rose-50 text-rose-700 border-rose-200',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const STATUS_BAR_DOT: Record<TaskStatus, string> = {
  todo: 'bg-slate-400',
  pending: 'bg-amber-400',
  in_progress: 'bg-[var(--theme-accent)]',
  hold: 'bg-rose-600',
  done: 'bg-emerald-500',
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ============================================================
// 1. GROUPED LIST VIEW (Multi-Mode Group By + Collapsible Sections + 1-Click Complete + Inline Add + DnD)
// ============================================================
export type TaskGroupByMode =
  | 'phase'
  | 'category'
  | 'status'
  | 'owner'
  | 'priority'
  | 'none';

const GROUP_BY_STORAGE_KEY = 'pm_tasks_group_by_v1';

function loadSavedGroupBy(): TaskGroupByMode {
  try {
    const saved = window.localStorage.getItem(GROUP_BY_STORAGE_KEY);
    if (
      saved === 'phase' ||
      saved === 'category' ||
      saved === 'status' ||
      saved === 'owner' ||
      saved === 'priority' ||
      saved === 'none'
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'phase';
}

interface TaskTableViewProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  customCategories?: string[];
  onAddCustomCategory?: (name: string) => void | Promise<void>;
  onDeleteCustomCategory?: (name: string) => void | Promise<void>;
  onOpenManageCategories?: () => void;
  customFields?: CustomFieldDefinition[];
  tasks: Task[];
  highlightedTaskId?: string | null;
  onEditTask: (task: Task) => void;
  onCreateTaskInPhase?: (phase: ProjectPhase, title: string) => Promise<void>;
  onQuickCreateTask?: (payload: {
    title: string;
    phase?: ProjectPhase;
    status?: TaskStatus;
    priority?: TaskPriority;
    owner?: string;
    tags?: string[];
  }) => Promise<void>;
  onOpenManagePhases?: () => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onDuplicateTask?: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

type SortKey =
  | 'manual'
  | 'title'
  | 'phase'
  | 'status'
  | 'priority'
  | 'owner'
  | 'startDate'
  | 'dueDate';

function addDaysToIso(isoDate: string, delta: number): string {
  const base =
    isoDate && /^\d{4}-\d{2}-\d{2}/.test(isoDate)
      ? new Date(`${isoDate.slice(0, 10)}T00:00:00`)
      : new Date();
  base.setDate(base.getDate() + delta);
  return toIsoDate(base);
}

export const TaskTableView: React.FC<TaskTableViewProps> = ({
  lang,
  phases,
  customCategories: externalCategories,
  onAddCustomCategory,
  onDeleteCustomCategory,
  onOpenManageCategories,
  customFields = [],
  tasks,
  highlightedTaskId,
  onEditTask,
  onCreateTaskInPhase,
  onQuickCreateTask,
  onOpenManagePhases,
  onUpdateTask,
  onDuplicateTask,
  onDeleteTask,
}) => {
  const [groupBy, setGroupBy] = useState<TaskGroupByMode>(loadSavedGroupBy);
  const handleChangeGroupBy = (mode: TaskGroupByMode) => {
    setGroupBy(mode);
    setCollapsedSections({});
    try {
      window.localStorage.setItem(GROUP_BY_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };
  const [localCategories, setLocalCategories] = useState<string[]>([]);
  const customCategories = externalCategories ?? localCategories;
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('manual');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverGroupKey, setDragOverGroupKey] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  // Inline Title / Owner editing
  const [inlineEditTitleId, setInlineEditTitleId] = useState<string | null>(null);
  const [inlineEditTitleValue, setInlineEditTitleValue] = useState('');
  const [inlineEditOwnerId, setInlineEditOwnerId] = useState<string | null>(null);
  const [inlineEditOwnerValue, setInlineEditOwnerValue] = useState('');

  // Multi-select & Floating Bulk Action Bar
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [bulkOwner, setBulkOwner] = useState('');
  const [bulkCategory, setBulkCategory] = useState('');
  const [runningBulk, setRunningBulk] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const showPhaseColumn = groupBy !== 'phase';
  const totalCols = (showPhaseColumn ? 9 : 8) + customFields.length;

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
        case 'manual':
          cmp = (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAt.localeCompare(b.createdAt);
          break;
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

  const toggleSelectTask = (taskId: string, shiftKey: boolean) => {
    if (shiftKey && lastSelectedId) {
      const orderedIds = sortedTasks.map((t) => t.id);
      const a = orderedIds.indexOf(lastSelectedId);
      const b = orderedIds.indexOf(taskId);
      if (a >= 0 && b >= 0) {
        const [start, end] = a < b ? [a, b] : [b, a];
        const range = orderedIds.slice(start, end + 1);
        setSelectedIds((prev) => Array.from(new Set([...prev, ...range])));
        setLastSelectedId(taskId);
        return;
      }
    }
    setSelectedIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
    setLastSelectedId(taskId);
  };

  const handleReorderDropOnRow = async (draggedId: string, targetTask: Task) => {
    if (!draggedId || draggedId === targetTask.id) return;
    const dragged = tasks.find((t) => t.id === draggedId);
    if (!dragged) return;
    const targetPhase = targetTask.phase;
    const siblings = sortTaskList(
      tasks.filter((t) => t.phase === targetPhase && t.id !== draggedId)
    );
    const targetIndex = siblings.findIndex((t) => t.id === targetTask.id);
    const nextOrderList = [...siblings];
    nextOrderList.splice(targetIndex < 0 ? nextOrderList.length : targetIndex, 0, {
      ...dragged,
      phase: targetPhase,
    });
    setSortKey('manual');
    setSortDir('asc');
    for (let idx = 0; idx < nextOrderList.length; idx++) {
      const item = nextOrderList[idx];
      const needsPhase = item.id === draggedId && dragged.phase !== targetPhase;
      const needsOrder = (item.sortOrder ?? idx) !== idx;
      if (needsPhase || needsOrder) {
        await onUpdateTask({
          id: item.id,
          ...(needsPhase ? { phase: targetPhase } : {}),
          sortOrder: idx,
        });
      }
    }
  };

  const runBulkAction = async (fn: (task: Task) => Promise<void>) => {
    if (runningBulk || selectedIds.length === 0) return;
    setRunningBulk(true);
    try {
      const targets = tasks.filter((t) => selectedSet.has(t.id));
      await Promise.all(targets.map((t) => fn(t)));
      setSelectedIds([]);
      setBulkOwner('');
      setBulkCategory('');
    } finally {
      setRunningBulk(false);
    }
  };

  const commitInlineTitle = async (task: Task) => {
    const clean = inlineEditTitleValue.trim();
    setInlineEditTitleId(null);
    if (clean && clean !== task.title) {
      await onUpdateTask({ id: task.id, title: clean });
    }
  };

  const commitInlineOwner = async (task: Task) => {
    const clean = inlineEditOwnerValue.trim();
    setInlineEditOwnerId(null);
    if (clean !== task.owner) {
      await onUpdateTask({ id: task.id, owner: clean });
    }
  };

  const handleToggleSubtask = async (task: Task, subId: string) => {
    const nextSubs = (task.subtasks ?? []).map((st) =>
      st.id === subId ? { ...st, isCompleted: !st.isCompleted } : st
    );
    await onUpdateTask({ id: task.id, subtasks: nextSubs });
  };

  const handleInlineAddInGroup = async (
    groupKey: string,
    createPayload: (title: string) => {
      title: string;
      phase?: ProjectPhase;
      status?: TaskStatus;
      priority?: TaskPriority;
      owner?: string;
      tags?: string[];
    }
  ) => {
    const title = (inlineDrafts[groupKey] ?? '').trim();
    if (!title || savingSection) return;
    setSavingSection(groupKey);
    try {
      const payload = createPayload(title);
      if (onQuickCreateTask) {
        await onQuickCreateTask(payload);
      } else if (onCreateTaskInPhase) {
        await onCreateTaskInPhase(payload.phase ?? '', title);
      }
      setInlineDrafts((prev) => ({ ...prev, [groupKey]: '' }));
    } finally {
      setSavingSection(null);
    }
  };

  interface TableGroupSection {
    key: string;
    label: string;
    shortLabel: string;
    dotClass?: string;
    isTagGroup?: boolean;
    tasks: Task[];
    onDropTask: (task: Task) => Promise<void>;
    createPayload: (title: string) => {
      title: string;
      phase?: ProjectPhase;
      status?: TaskStatus;
      priority?: TaskPriority;
      owner?: string;
      tags?: string[];
    };
    showDefinePhasesCta?: boolean;
  }

  const groupSections = useMemo<TableGroupSection[]>(() => {
    if (groupBy === 'none') return [];

    if (groupBy === 'phase') {
      const sections: TableGroupSection[] = phases.map((phase) => ({
        key: `phase:${phase.id}`,
        label: phase.label,
        shortLabel: phase.shortLabel,
        dotClass: 'bg-[var(--theme-sidebar)]',
        tasks: sortTaskList(tasks.filter((t) => t.phase === phase.id)),
        onDropTask: async (dragged) => {
          if (dragged.phase !== phase.id) {
            await onUpdateTask({ id: dragged.id, phase: phase.id });
          }
        },
        createPayload: (title) => ({ title, phase: phase.id }),
      }));

      const knownIds = new Set(phases.map((p) => p.id));
      const unassignedTasks = sortTaskList(
        tasks.filter((t) => !t.phase || !knownIds.has(t.phase))
      );
      if (unassignedTasks.length > 0 || phases.length === 0) {
        sections.push({
          key: 'phase:__unassigned__',
          label:
            phases.length === 0
              ? tr(lang, 'รายการงานทั้งหมด (ยังไม่ได้กำหนดเฟส)', 'All Tasks (No Phases Defined)')
              : tr(lang, 'ยังไม่ระบุเฟส (Unassigned)', 'Unassigned Phase'),
          shortLabel: tr(lang, 'ทั่วไป', 'General'),
          dotClass: 'bg-slate-400',
          tasks: unassignedTasks,
          onDropTask: async (dragged) => {
            if (dragged.phase !== '') {
              await onUpdateTask({ id: dragged.id, phase: '' });
            }
          },
          createPayload: (title) => ({ title, phase: '' }),
          showDefinePhasesCta: phases.length === 0 && Boolean(onOpenManagePhases),
        });
      }
      return sections;
    }

    if (groupBy === 'category') {
      const categoryOrder: string[] = [];
      const seen = new Set<string>();
      for (const c of customCategories) {
        const clean = c.trim();
        if (clean && !seen.has(clean.toLowerCase())) {
          seen.add(clean.toLowerCase());
          categoryOrder.push(clean);
        }
      }
      for (const t of tasks) {
        const primary = (t.tags?.[0] ?? '').trim();
        if (primary && !seen.has(primary.toLowerCase())) {
          seen.add(primary.toLowerCase());
          categoryOrder.push(primary);
        }
      }

      const sections: TableGroupSection[] = categoryOrder.map((cat) => {
        const catLower = cat.toLowerCase();
        return {
          key: `cat:${catLower}`,
          label: cat,
          shortLabel: cat,
          isTagGroup: true,
          tasks: sortTaskList(
            tasks.filter((t) => (t.tags?.[0] ?? '').trim().toLowerCase() === catLower)
          ),
          onDropTask: async (dragged) => {
            const currentPrimary = (dragged.tags?.[0] ?? '').trim().toLowerCase();
            if (currentPrimary === catLower) return;
            const remaining = (dragged.tags ?? []).filter(
              (tag) => tag.trim().toLowerCase() !== catLower
            );
            await onUpdateTask({ id: dragged.id, tags: [cat, ...remaining] });
          },
          createPayload: (title) => ({ title, tags: [cat] }),
        };
      });

      const uncategorized = sortTaskList(
        tasks.filter((t) => !(t.tags?.[0] ?? '').trim())
      );
      if (uncategorized.length > 0 || sections.length === 0) {
        sections.push({
          key: 'cat:__uncategorized__',
          label: tr(lang, 'ยังไม่ระบุหมวดหมู่ (Uncategorized)', 'Uncategorized'),
          shortLabel: tr(lang, 'ไม่ระบุหมวดหมู่', 'Uncategorized'),
          dotClass: 'bg-slate-400',
          tasks: uncategorized,
          onDropTask: async (dragged) => {
            if ((dragged.tags ?? []).length > 0) {
              await onUpdateTask({ id: dragged.id, tags: [] });
            }
          },
          createPayload: (title) => ({ title, tags: [] }),
        });
      }
      return sections;
    }

    if (groupBy === 'status') {
      const statuses: Array<{ id: TaskStatus; dot: string }> = [
        { id: 'in_progress', dot: 'bg-blue-600' },
        { id: 'todo', dot: 'bg-slate-400' },
        { id: 'pending', dot: 'bg-amber-400' },
        { id: 'hold', dot: 'bg-rose-600' },
        { id: 'done', dot: 'bg-emerald-500' },
      ];
      return statuses.map((s) => ({
        key: `status:${s.id}`,
        label: statusLabel(s.id, lang),
        shortLabel: statusLabel(s.id, lang),
        dotClass: s.dot,
        tasks: sortTaskList(tasks.filter((t) => t.status === s.id)),
        onDropTask: async (dragged) => {
          if (dragged.status !== s.id) {
            await onUpdateTask({ id: dragged.id, status: s.id });
          }
        },
        createPayload: (title) => ({ title, status: s.id }),
      }));
    }

    if (groupBy === 'priority') {
      const priorities: Array<{ id: TaskPriority; dot: string }> = [
        { id: 'critical', dot: 'bg-rose-600' },
        { id: 'high', dot: 'bg-amber-500' },
        { id: 'medium', dot: 'bg-blue-500' },
        { id: 'low', dot: 'bg-slate-400' },
      ];
      return priorities.map((p) => ({
        key: `priority:${p.id}`,
        label: priorityLabel(p.id, lang),
        shortLabel: priorityLabel(p.id, lang),
        dotClass: p.dot,
        tasks: sortTaskList(tasks.filter((t) => t.priority === p.id)),
        onDropTask: async (dragged) => {
          if (dragged.priority !== p.id) {
            await onUpdateTask({ id: dragged.id, priority: p.id });
          }
        },
        createPayload: (title) => ({ title, priority: p.id }),
      }));
    }

    // groupBy === 'owner'
    const ownerList: string[] = [];
    const seenOwners = new Set<string>();
    for (const t of tasks) {
      const name = (t.owner || t.assignee || '').trim();
      if (name && !seenOwners.has(name.toLowerCase())) {
        seenOwners.add(name.toLowerCase());
        ownerList.push(name);
      }
    }
    ownerList.sort((a, b) => a.localeCompare(b));

    const sections: TableGroupSection[] = ownerList.map((ownerName) => {
      const lower = ownerName.toLowerCase();
      return {
        key: `owner:${lower}`,
        label: ownerName,
        shortLabel: ownerName,
        dotClass: 'bg-violet-500',
        tasks: sortTaskList(
          tasks.filter((t) => (t.owner || t.assignee || '').trim().toLowerCase() === lower)
        ),
        onDropTask: async (dragged) => {
          if (dragged.owner.trim().toLowerCase() !== lower) {
            await onUpdateTask({ id: dragged.id, owner: ownerName });
          }
        },
        createPayload: (title) => ({ title, owner: ownerName }),
      };
    });

    const unassignedOwners = sortTaskList(
      tasks.filter((t) => !(t.owner || t.assignee || '').trim())
    );
    if (unassignedOwners.length > 0 || sections.length === 0) {
      sections.push({
        key: 'owner:__unassigned__',
        label: tr(lang, 'ยังไม่ระบุผู้รับผิดชอบ (Unassigned)', 'Unassigned'),
        shortLabel: tr(lang, 'ไม่ระบุผู้รับผิดชอบ', 'Unassigned'),
        dotClass: 'bg-slate-400',
        tasks: unassignedOwners,
        onDropTask: async (dragged) => {
          if (dragged.owner || dragged.assignee) {
            await onUpdateTask({ id: dragged.id, owner: '', assignee: '' });
          }
        },
        createPayload: (title) => ({ title, owner: '' }),
      });
    }
    return sections;
  }, [groupBy, phases, tasks, customCategories, sortKey, sortDir, lang]);

  const allGroupsCollapsed =
    groupSections.length > 0 && groupSections.every((g) => Boolean(collapsedSections[g.key]));

  const handleToggleCollapseAll = () => {
    if (allGroupsCollapsed) {
      setCollapsedSections({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of groupSections) next[g.key] = true;
      setCollapsedSections(next);
    }
  };

  const handleAddCustomCategory = () => {
    const clean = newCategoryName.trim();
    if (!clean) return;
    if (onAddCustomCategory) {
      void onAddCustomCategory(clean);
    } else {
      setLocalCategories((prev) =>
        prev.some((c) => c.toLowerCase() === clean.toLowerCase()) ? prev : [clean, ...prev]
      );
    }
    setNewCategoryName('');
    setShowNewCategoryInput(false);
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
    const isSelected = selectedSet.has(task.id);
    const isRowDragOver = dragOverTaskId === task.id && draggingId !== task.id;
    const unresolvedDeps = (task.dependsOn ?? [])
      .map((depId) => tasks.find((t) => t.id === depId))
      .filter((dep): dep is Task => Boolean(dep && dep.status !== 'done'));
    const commentCount = task.comments?.length ?? 0;
    const attachmentCount = task.attachments?.length ?? 0;
    const hasTime =
      (task.loggedMinutes ?? 0) > 0 ||
      (task.estimatedHours ?? 0) > 0 ||
      Boolean(task.timerStartedAt);
    const approvalLabelMap: Record<string, { label: string; cls: string }> = {
      pending: { label: tr(lang, 'รออนุมัติ', 'Pending Approval'), cls: 'bg-amber-50 text-amber-700' },
      approved: { label: tr(lang, 'อนุมัติแล้ว ✓', 'Approved ✓'), cls: 'bg-emerald-50 text-emerald-700' },
      changes_requested: { label: tr(lang, 'ขอแก้ไข', 'Changes Req'), cls: 'bg-orange-50 text-orange-700' },
      rejected: { label: tr(lang, 'ไม่อนุมัติ', 'Rejected'), cls: 'bg-rose-50 text-rose-700' },
    };
    const approvalPill =
      task.approvalStatus && task.approvalStatus !== 'none'
        ? approvalLabelMap[task.approvalStatus]
        : null;

    return (
      <React.Fragment key={task.id}>
        <tr
          draggable={inlineEditTitleId !== task.id && inlineEditOwnerId !== task.id}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', task.id);
            e.dataTransfer.effectAllowed = 'move';
            setDraggingId(task.id);
          }}
          onDragOver={(e) => {
            if (!draggingId || draggingId === task.id) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dragOverTaskId !== task.id) setDragOverTaskId(task.id);
          }}
          onDragLeave={() => {
            if (dragOverTaskId === task.id) setDragOverTaskId(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const dId = e.dataTransfer.getData('text/plain') || draggingId;
            setDragOverTaskId(null);
            setDragOverGroupKey(null);
            setDraggingId(null);
            if (dId) void handleReorderDropOnRow(dId, task);
          }}
          onDragEnd={() => {
            setDraggingId(null);
            setDragOverGroupKey(null);
            setDragOverTaskId(null);
          }}
          className={`group transition ${
            isRowDragOver
              ? 'border-t-2 border-t-[var(--theme-sidebar)] bg-[var(--theme-panel)]/60'
              : draggingId === task.id
              ? 'opacity-45 bg-[var(--theme-panel)]'
              : isSelected
              ? 'bg-[var(--theme-panel)]/80'
              : isHighlighted
              ? 'bg-[var(--theme-panel)]'
              : isOverdue
              ? 'bg-rose-50/40 hover:bg-rose-50/70'
              : 'hover:bg-slate-50'
          }`}
        >
          {/* Multi-select checkbox */}
          <td className="w-8 pl-3 pr-1 py-2 align-middle">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => {}}
              onClick={(e) => {
                e.stopPropagation();
                toggleSelectTask(task.id, e.shiftKey);
              }}
              aria-label={`Select ${task.title}`}
              className="h-3.5 w-3.5 cursor-pointer accent-[var(--theme-sidebar)]"
            />
          </td>

          {/* Title + Check Circle + Subtask toggle */}
          <td className="px-3 py-2 align-middle">
            <div className="flex items-center gap-2">
              <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 opacity-0 group-hover:opacity-100 transition" />
              {subs.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedRows((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                  }
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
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
                    : unresolvedDeps.length > 0
                    ? formatDependencyBlockedMessage(unresolvedDeps, lang)
                    : tr(lang, 'ทำเครื่องหมายว่าเสร็จสิ้น', 'Mark complete')
                }
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                  isDone
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : unresolvedDeps.length > 0
                    ? 'border-rose-200 bg-rose-50 text-rose-500 hover:border-rose-400'
                    : 'border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500'
                }`}
              >
                {!isDone && unresolvedDeps.length > 0 ? (
                  <Lock className="h-2.5 w-2.5 stroke-[2.5]" />
                ) : (
                  <Check className="h-3 w-3 stroke-[3]" />
                )}
              </button>

              {task.isMilestone && (
                <span title="Milestone" className="shrink-0">
                  <Diamond className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                </span>
              )}

              <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {inlineEditTitleId === task.id ? (
                    <input
                      autoFocus
                      value={inlineEditTitleValue}
                      onChange={(e) => setInlineEditTitleValue(e.target.value)}
                      onBlur={() => void commitInlineTitle(task)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void commitInlineTitle(task);
                        } else if (e.key === 'Escape') {
                          setInlineEditTitleId(null);
                        }
                      }}
                      className="w-full rounded-lg border border-[var(--theme-sidebar)] bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setInlineEditTitleId(task.id);
                        setInlineEditTitleValue(task.title);
                      }}
                      title={tr(lang, 'คลิกเพื่อแก้ไขชื่อทันที', 'Click to edit title inline')}
                      className={`text-left font-semibold leading-snug hover:text-[var(--theme-sidebar)] transition ${
                        isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                      }`}
                    >
                      {task.title}
                    </button>
                  )}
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
                    {unresolvedDeps.length > 0 && (
                      <span
                        title={unresolvedDeps.map((d) => d.title).join(', ')}
                        className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        {tr(lang, `รอ ${unresolvedDeps.length}`, `Wait ${unresolvedDeps.length}`)}
                      </span>
                    )}
                    {commentCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200"
                      >
                        <MessageSquare className="h-2.5 w-2.5" />
                        {commentCount}
                      </button>
                    )}
                    {approvalPill && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${approvalPill.cls}`}
                      >
                        <ShieldCheck className="h-2.5 w-2.5" />
                        {approvalPill.label}
                      </span>
                    )}
                    {attachmentCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-100"
                      >
                        <Paperclip className="h-2.5 w-2.5" />
                        {attachmentCount}
                      </button>
                    )}
                    {hasTime && (
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          task.timerStartedAt
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <Timer className={`h-2.5 w-2.5 ${task.timerStartedAt ? 'animate-pulse text-emerald-500' : ''}`} />
                        {formatMinutesAsDuration(task.loggedMinutes ?? 0)}
                        {(task.estimatedHours ?? 0) > 0 ? `/${task.estimatedHours}h` : ''}
                      </button>
                    )}
                    {isOverdue && (
                      <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {tr(
                          lang,
                          `เลยกำหนด ${Math.abs(dueDays!)} วัน`,
                          `Overdue ${Math.abs(dueDays!)}d`
                        )}
                      </span>
                    )}
                    {task.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                      >
                        <Tag className="h-2.5 w-2.5 text-slate-400" />
                        {tag}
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
          {showPhaseColumn && (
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

          {/* Owner / Assignee (Inline Editable) */}
          <td className="px-3 py-2 align-middle">
            {inlineEditOwnerId === task.id ? (
              <input
                autoFocus
                list="pm-team-owners"
                value={inlineEditOwnerValue}
                onChange={(e) => setInlineEditOwnerValue(e.target.value)}
                onBlur={() => void commitInlineOwner(task)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitInlineOwner(task);
                  } else if (e.key === 'Escape') {
                    setInlineEditOwnerId(null);
                  }
                }}
                placeholder={tr(lang, 'พิมพ์ชื่อ Owner...', 'Owner name...')}
                className="w-28 rounded-lg border border-[var(--theme-sidebar)] bg-white px-2 py-1 text-[11px] font-medium text-slate-900 focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setInlineEditOwnerId(task.id);
                  setInlineEditOwnerValue(task.owner || '');
                }}
                title={tr(lang, 'คลิกเพื่อเปลี่ยน Owner ทันที', 'Click to edit Owner inline')}
                className="flex items-center gap-1.5 text-left hover:opacity-80"
              >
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
                        <div className="truncate max-w-[100px] text-[11px] font-semibold text-slate-900">
                          {task.owner}
                        </div>
                      )}
                      {task.assignee && (
                        <div className="truncate max-w-[100px] text-[10px] text-slate-400">
                          {task.assignee}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="text-[11px] text-slate-300 hover:text-slate-500">
                    + {tr(lang, 'กำหนด Owner', 'Assign')}
                  </span>
                )}
              </button>
            )}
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
                isOverdue ? 'font-bold text-rose-600' : 'text-slate-600'
              }`}
            />
          </td>

          {/* Custom Field Inline Cells */}
          {customFields.map((cf) => {
            const val = task.customFields?.[cf.id] ?? '';
            return (
              <td key={cf.id} className="px-3 py-2 align-middle">
                {cf.type === 'select' ? (
                  <select
                    value={val}
                    onChange={(e) =>
                      void onUpdateTask({
                        id: task.id,
                        customFields: { ...(task.customFields ?? {}), [cf.id]: e.target.value },
                      })
                    }
                    className="max-w-[115px] rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] text-slate-700 hover:border-slate-200 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                  >
                    <option value="">—</option>
                    {(cf.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={cf.type === 'number' ? 'number' : 'text'}
                    defaultValue={val}
                    key={`${task.id}_${cf.id}_${val}`}
                    onBlur={(e) => {
                      if (e.target.value !== val) {
                        void onUpdateTask({
                          id: task.id,
                          customFields: { ...(task.customFields ?? {}), [cf.id]: e.target.value },
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                    placeholder="—"
                    className="w-24 rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] text-slate-700 hover:border-slate-200 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                  />
                )}
              </td>
            );
          })}

          {/* Actions */}
          <td className="px-3 py-2 align-middle text-right">
            <div className="inline-flex items-center gap-0.5">
              {onDuplicateTask && (
                <button
                  type="button"
                  onClick={() => void onDuplicateTask(task.id)}
                  title={tr(lang, 'คัดลอกงาน', 'Duplicate task')}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-[var(--theme-panel)] hover:text-[var(--theme-sidebar)]"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              )}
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
            <tr key={st.id} className="bg-slate-50/70">
              <td colSpan={showPhaseColumn ? 5 : 4} className="py-1.5 pl-16 pr-3">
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
              <td colSpan={Math.max(1, totalCols - (showPhaseColumn ? 5 : 4))} className="px-3 py-1.5">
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
    <div className="soft-card relative overflow-hidden">
      {/* Multi-Mode Group By Toolbar Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/90 px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-0.5">
            <Layers className="h-3.5 w-3.5 text-slate-400" />
            {tr(lang, 'จัดกลุ่มตาม:', 'Group by:')}
          </span>
          {(
            [
              { id: 'phase', label: tr(lang, 'เฟส', 'Phase') },
              { id: 'category', label: tr(lang, 'หมวดหมู่', 'Category') },
              { id: 'status', label: tr(lang, 'สถานะ', 'Status') },
              { id: 'owner', label: tr(lang, 'ผู้รับผิดชอบ', 'Owner') },
              { id: 'priority', label: tr(lang, 'ความสำคัญ', 'Priority') },
              { id: 'none', label: tr(lang, 'ไม่จัดกลุ่ม', 'None') },
            ] as Array<{ id: TaskGroupByMode; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleChangeGroupBy(opt.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                groupBy === opt.id
                  ? 'theme-btn-primary shadow-2xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}

          {groupBy === 'category' && (
            showNewCategoryInput ? (
              <div className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5">
                <input
                  autoFocus
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomCategory();
                    } else if (e.key === 'Escape') {
                      setShowNewCategoryInput(false);
                      setNewCategoryName('');
                    }
                  }}
                  placeholder={tr(lang, 'ชื่อหมวดหมู่ใหม่...', 'New category name...')}
                  className="w-32 bg-transparent text-[11px] text-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCustomCategory}
                  className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-700"
                >
                  {tr(lang, 'เพิ่ม', 'Add')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewCategoryInput(false);
                    setNewCategoryName('');
                  }}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowNewCategoryInput(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-slate-500 hover:text-slate-900 transition"
                >
                  <FolderPlus className="h-3 w-3" />
                  {tr(lang, 'เพิ่มหมวดหมู่', 'New Category')}
                </button>
                {onOpenManageCategories && (
                  <button
                    type="button"
                    onClick={onOpenManageCategories}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 transition"
                  >
                    <Tag className="h-3 w-3" />
                    {tr(lang, 'จัดการ/ลบ', 'Manage')}
                  </button>
                )}
              </div>
            )
          )}

          {sortKey !== 'manual' && (
            <button
              type="button"
              onClick={() => {
                setSortKey('manual');
                setSortDir('asc');
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-500 hover:text-[var(--theme-sidebar)]"
            >
              {tr(lang, 'กลับลำดับลากเอง', 'Manual Order')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {groupBy !== 'none' && groupSections.length > 0 && (
            <button
              type="button"
              onClick={handleToggleCollapseAll}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 transition whitespace-nowrap"
            >
              {allGroupsCollapsed
                ? tr(lang, 'กางทุกกลุ่ม', 'Expand All')
                : tr(lang, 'ย่อทุกกลุ่ม', 'Collapse All')}
            </button>
          )}
          <span className="hidden xl:inline text-[11px] text-slate-400">
            {tr(
              lang,
              'ลากงานข้ามกลุ่มได้ · คลิกชื่องานเพื่อแก้ทันที',
              'Drag tasks across groups · Click title to edit inline'
            )}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-white">
              <th className="w-8 pl-3 pr-1 py-2.5 text-left">
                <input
                  type="checkbox"
                  checked={tasks.length > 0 && selectedIds.length === tasks.length}
                  onChange={(e) =>
                    setSelectedIds(e.target.checked ? tasks.map((t) => t.id) : [])
                  }
                  aria-label="Select all tasks"
                  className="h-3.5 w-3.5 cursor-pointer accent-[var(--theme-sidebar)]"
                />
              </th>
              <ThBtn
                label={tr(lang, 'ชื่องาน & งานย่อย', 'Task Name')}
                col="title"
                className="min-w-[290px]"
              />
              {showPhaseColumn && <ThBtn label={tr(lang, 'เฟส', 'Section')} col="phase" />}
              <ThBtn label={tr(lang, 'สถานะ', 'Status')} col="status" />
              <ThBtn label={tr(lang, 'ความสำคัญ', 'Priority')} col="priority" />
              <ThBtn label={tr(lang, 'Owner / ผู้รับผิดชอบ', 'Assignee')} col="owner" />
              <ThBtn label={tr(lang, 'วันที่เริ่ม', 'Start')} col="startDate" />
              <ThBtn label={tr(lang, 'กำหนดส่ง', 'Due Date')} col="dueDate" />
              {customFields.map((cf) => (
                <th
                  key={cf.id}
                  className="px-3 py-2.5 text-left text-[11px] font-bold text-[#5C6682] whitespace-nowrap"
                >
                  {cf.name}
                  {cf.unit ? ` (${cf.unit})` : ''}
                </th>
              ))}
              <th className="px-3 py-2.5 text-right text-[11px] font-bold text-[#5C6682]">
                {tr(lang, 'จัดการ', 'Actions')}
              </th>
            </tr>
          </thead>

          {groupBy !== 'none' ? (
            <tbody>
              {groupSections.map((group) => {
                const sectionTasks = group.tasks;
                const doneCount = sectionTasks.filter((t) => t.status === 'done').length;
                const pct =
                  sectionTasks.length === 0
                    ? 0
                    : Math.round((doneCount / sectionTasks.length) * 100);
                const isCollapsed = Boolean(collapsedSections[group.key]);
                const isOver = dragOverGroupKey === group.key;
                const draft = inlineDrafts[group.key] ?? '';
                const canInlineAdd = Boolean(onQuickCreateTask || onCreateTaskInPhase);

                return (
                  <React.Fragment key={group.key}>
                    {/* Collapsible Group Header */}
                    <tr
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverGroupKey !== group.key) setDragOverGroupKey(group.key);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setDragOverGroupKey((prev) => (prev === group.key ? null : prev));
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const taskId = e.dataTransfer.getData('text/plain') || draggingId;
                        setDragOverGroupKey(null);
                        setDraggingId(null);
                        if (!taskId) return;
                        const dragged = tasks.find((t) => t.id === taskId);
                        if (dragged) {
                          void group.onDropTask(dragged);
                        }
                      }}
                      className={`border-y border-slate-200 transition ${
                        isOver
                          ? 'bg-[var(--theme-panel)] ring-2 ring-inset ring-[var(--theme-sidebar)]'
                          : 'bg-slate-50/90'
                      }`}
                    >
                      <td colSpan={totalCols} className="px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedSections((prev) => ({
                                  ...prev,
                                  [group.key]: !prev[group.key],
                                }))
                              }
                              className="inline-flex items-center gap-2 text-left text-xs font-bold text-slate-900 hover:text-[var(--theme-sidebar)]"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                              )}
                              {group.isTagGroup ? (
                                <Tag className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                              ) : (
                                <span
                                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                                    group.dotClass ?? 'bg-slate-400'
                                  }`}
                                />
                              )}
                              <span>{group.label}</span>
                            </button>

                            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 border border-slate-200 tabular-nums">
                              {doneCount}/{sectionTasks.length}
                            </span>

                            {sectionTasks.length > 0 && (
                              <div className="hidden sm:flex items-center gap-1.5">
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200/80">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      pct === 100 ? 'bg-emerald-500' : 'bg-[var(--theme-accent)]'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                                  {pct}%
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {isOver && (
                              <span className="text-[11px] font-bold text-[var(--theme-sidebar)]">
                                {tr(
                                  lang,
                                  `วางที่นี่เพื่อย้ายเข้า "${group.shortLabel}"`,
                                  `Drop to move to "${group.shortLabel}"`
                                )}
                              </span>
                            )}
                            {group.isTagGroup && onDeleteCustomCategory && (
                              <button
                                type="button"
                                onClick={() => void onDeleteCustomCategory(group.label)}
                                title={tr(
                                  lang,
                                  `ลบหมวดหมู่ "${group.label}"`,
                                  `Delete category "${group.label}"`
                                )}
                                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {group.showDefinePhasesCta && onOpenManagePhases && (
                              <button
                                type="button"
                                onClick={onOpenManagePhases}
                                className="theme-btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold"
                              >
                                <Plus className="h-3 w-3" />
                                {tr(lang, 'กำหนดเฟสเอง', 'Define Phases')}
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>

                    {!isCollapsed && (
                      <>
                        {sectionTasks.map(renderTaskRow)}
                        {/* Rapid-Fire Inline "+ Add task..." Row */}
                        {canInlineAdd && (
                          <tr className="border-b border-slate-200/80 bg-white hover:bg-slate-50/70">
                            <td colSpan={totalCols} className="px-3 py-1.5 pl-12">
                              <div className="flex items-center gap-2">
                                <Plus className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <input
                                  value={draft}
                                  disabled={savingSection === group.key}
                                  onChange={(e) =>
                                    setInlineDrafts((prev) => ({
                                      ...prev,
                                      [group.key]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleInlineAddInGroup(group.key, group.createPayload);
                                    }
                                  }}
                                  placeholder={tr(
                                    lang,
                                    `เพิ่มงานใน "${group.shortLabel}" แล้วกด Enter...`,
                                    `Add task to "${group.shortLabel}" + Enter...`
                                  )}
                                  className="w-full max-w-md bg-transparent py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                                />
                                {draft.trim() && (
                                  <button
                                    type="button"
                                    disabled={savingSection === group.key}
                                    onClick={() =>
                                      void handleInlineAddInGroup(group.key, group.createPayload)
                                    }
                                    className="theme-btn-primary rounded-md px-3 py-1 text-[10.5px] font-semibold"
                                  >
                                    {tr(lang, 'เพิ่ม', 'Add')}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                        {/* Numeric Custom Fields Section Summary Footer */}
                        {customFields.some((cf) => cf.type === 'number') &&
                          sectionTasks.length > 0 && (
                            <tr className="bg-slate-50/70 border-b border-slate-200 text-[10.5px] font-bold text-slate-500">
                              <td
                                colSpan={showPhaseColumn ? 8 : 7}
                                className="px-3 py-1.5 text-right"
                              >
                                {tr(lang, 'สรุปยอดในกลุ่มนี้:', 'Group Sum:')}
                              </td>
                              {customFields.map((cf) => {
                                if (cf.type !== 'number') {
                                  return <td key={cf.id} className="px-3 py-1.5" />;
                                }
                                const sum = sectionTasks.reduce((acc, t) => {
                                  const n = Number(t.customFields?.[cf.id] ?? '');
                                  return Number.isFinite(n) ? acc + n : acc;
                                }, 0);
                                return (
                                  <td
                                    key={cf.id}
                                    className="px-3 py-1.5 text-[var(--theme-sidebar)]"
                                  >
                                    {sum.toLocaleString()}
                                    {cf.unit ? ` ${cf.unit}` : ''}
                                  </td>
                                );
                              })}
                              <td />
                            </tr>
                          )}
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          ) : (
            <tbody className="divide-y divide-slate-100">
              {sortedTasks.length === 0 ? (
                <tr>
                  <td colSpan={totalCols} className="p-10 text-center text-sm text-slate-400">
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

      {/* Floating Multi-Select Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="sticky bottom-3 z-30 mx-3 my-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs text-white shadow-2xl">
          <div className="flex items-center gap-2 font-bold">
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--theme-hero)] px-2 text-[11px]">
              {selectedIds.length}
            </span>
            <span>{tr(lang, 'รายการที่เลือก', 'selected')}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Bulk Status */}
            <select
              disabled={runningBulk}
              value=""
              onChange={(e) => {
                const st = e.target.value as TaskStatus;
                if (!st) return;
                void runBulkAction((t) => onUpdateTask({ id: t.id, status: st }));
              }}
              className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white border border-white/15 focus:outline-none"
            >
              <option value="" className="text-slate-800">
                {tr(lang, 'เปลี่ยนสถานะ...', 'Set Status...')}
              </option>
              <option value="todo" className="text-slate-800">{statusLabel('todo', lang)}</option>
              <option value="pending" className="text-slate-800">{statusLabel('pending', lang)}</option>
              <option value="in_progress" className="text-slate-800">{statusLabel('in_progress', lang)}</option>
              <option value="hold" className="text-slate-800">{statusLabel('hold', lang)}</option>
              <option value="done" className="text-slate-800">{statusLabel('done', lang)}</option>
            </select>

            {/* Bulk Move Phase */}
            <select
              disabled={runningBulk}
              value=""
              onChange={(e) => {
                const ph = e.target.value;
                if (ph === '__none__') return;
                void runBulkAction((t) =>
                  onUpdateTask({ id: t.id, phase: ph === '__unassigned__' ? '' : ph })
                );
              }}
              className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white border border-white/15 focus:outline-none"
            >
              <option value="__none__" className="text-slate-800">
                {tr(lang, 'ย้ายเฟส...', 'Move Phase...')}
              </option>
              <option value="__unassigned__" className="text-slate-800">
                {tr(lang, 'ยังไม่ระบุเฟส', 'Unassigned')}
              </option>
              {phases.map((p) => (
                <option key={p.id} value={p.id} className="text-slate-800">
                  {p.shortLabel}
                </option>
              ))}
            </select>

            {/* Bulk Set Category / Group */}
            <div className="inline-flex items-center gap-1 rounded-full bg-white/10 pl-2.5 pr-1 py-0.5 border border-white/15">
              <Tag className="h-3 w-3 text-white/60 shrink-0" />
              <input
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                placeholder={tr(lang, 'หมวดหมู่...', 'Category...')}
                className="w-24 bg-transparent text-[11px] text-white placeholder:text-white/50 focus:outline-none"
              />
              <button
                type="button"
                disabled={runningBulk || !bulkCategory.trim()}
                onClick={() => {
                  const cat = bulkCategory.trim();
                  const catLower = cat.toLowerCase();
                  void runBulkAction((t) => {
                    const rest = (t.tags ?? []).filter(
                      (tag) => tag.trim().toLowerCase() !== catLower
                    );
                    return onUpdateTask({ id: t.id, tags: [cat, ...rest] });
                  });
                }}
                className="rounded-full bg-white/20 px-2 py-1 text-[10.5px] font-semibold hover:bg-white/30 disabled:opacity-35"
              >
                {tr(lang, 'จัดหมวด', 'Set')}
              </button>
            </div>

            {/* Bulk Assign Owner */}
            <div className="inline-flex items-center gap-1 rounded-full bg-white/10 pl-2.5 pr-1 py-0.5 border border-white/15">
              <input
                list="pm-team-owners"
                value={bulkOwner}
                onChange={(e) => setBulkOwner(e.target.value)}
                placeholder={tr(lang, 'Owner...', 'Owner...')}
                className="w-24 bg-transparent text-[11px] text-white placeholder:text-white/50 focus:outline-none"
              />
              <button
                type="button"
                disabled={runningBulk || !bulkOwner.trim()}
                onClick={() =>
                  void runBulkAction((t) => onUpdateTask({ id: t.id, owner: bulkOwner.trim() }))
                }
                className="rounded-full bg-white/20 px-2 py-1 text-[10.5px] font-semibold hover:bg-white/30 disabled:opacity-35"
              >
                {tr(lang, 'ตั้ง', 'Set')}
              </button>
            </div>

            {/* Bulk Shift Due Date +7 days */}
            <button
              type="button"
              disabled={runningBulk}
              onClick={() =>
                void runBulkAction((t) =>
                  onUpdateTask({
                    id: t.id,
                    dueDate: addDaysToIso(t.dueDate, 7),
                    ...(t.startDate ? { startDate: addDaysToIso(t.startDate, 7) } : {}),
                  })
                )
              }
              className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold hover:bg-white/20 border border-white/15"
            >
              {tr(lang, 'เลื่อนส่ง +7 วัน', 'Shift +7d')}
            </button>

            {/* Bulk Delete */}
            <button
              type="button"
              disabled={runningBulk}
              onClick={() => void runBulkAction((t) => onDeleteTask(t.id))}
              className="inline-flex items-center gap-1 rounded-full bg-rose-500/85 px-3 py-1.5 text-[11px] font-semibold hover:bg-rose-500"
            >
              <Trash2 className="h-3 w-3" />
              {tr(lang, 'ลบที่เลือก', 'Delete')}
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
              title={tr(lang, 'ยกเลิกการเลือก', 'Clear selection')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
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
            <CalendarIcon className="h-4 w-4 text-[var(--theme-accent)]" />
            <h3 className="text-base font-bold text-[#1B223C]">{monthLabel}</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCursor(new Date(year, month - 1, 1))}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]"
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
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]"
            >
              {tr(lang, 'วันนี้', 'Today')}
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date(year, month + 1, 1))}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]"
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
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]/70 ring-1 ring-[var(--theme-accent)]/25'
                    : cell.inCurrentMonth
                    ? 'border-slate-100 bg-white/85 hover:border-blue-200'
                    : 'border-transparent bg-slate-50/60 text-slate-400'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                      isToday
                        ? 'bg-[var(--theme-accent)] text-white'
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
                    className="opacity-0 group-hover:opacity-100 rounded-lg bg-[var(--theme-panel)] p-1 text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white transition"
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
                    <div className="px-1 text-[10px] font-semibold text-[var(--theme-accent)]">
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] transition"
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
                ? 'border-2 border-dashed border-[var(--theme-accent)] bg-[var(--theme-panel)]/90 ring-2 ring-[var(--theme-accent)]/20'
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
                      : 'bg-gradient-to-br from-[var(--theme-accent)] to-violet-500 text-white shadow-sm'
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
                      <span className="inline-flex items-center gap-0.5 font-bold text-[#E11D48]">
                        • <AlertTriangle className="h-3 w-3" /> {overdue}{' '}
                        {tr(lang, 'เลยกำหนด', 'overdue')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-extrabold text-[var(--theme-accent)]">{pct}%</div>
                <div className="text-[10px] text-slate-400">
                  {done}/{total} {tr(lang, 'เสร็จ', 'done')}
                </div>
              </div>
            </div>

            {/* Workload Progress Bar + Status Pills */}
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8EEF9]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--theme-accent)] to-emerald-400 transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                <span className="rounded-md bg-[var(--theme-panel)] px-2 py-0.5 font-semibold text-[var(--theme-accent)]">
                  {statusLabel('in_progress', lang)}: {inProgress}
                </span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                  {statusLabel('done', lang)}: {done}
                </span>
                {hold > 0 && (
                  <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-[#E11D48]">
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
                          ? 'opacity-45 border-[var(--theme-accent)] bg-[var(--theme-panel)]'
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
                            <span className={isOverdue ? 'font-bold text-[#E11D48]' : ''}>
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
      accentText: 'text-[#E11D48]',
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
      headerBg: 'bg-[var(--theme-panel)]/90',
      borderColor: 'border-blue-200/80',
      accentText: 'text-[var(--theme-accent)]',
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
                ? 'border-2 border-dashed border-[var(--theme-accent)] ring-2 ring-[var(--theme-accent)]/25'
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
                          ? 'opacity-45 border-[var(--theme-accent)] bg-[var(--theme-panel)]'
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
                          className={`text-xs font-bold leading-snug hover:text-[var(--theme-accent)] ${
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
                            <span className="text-[10px] text-[var(--theme-accent)] font-semibold">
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
