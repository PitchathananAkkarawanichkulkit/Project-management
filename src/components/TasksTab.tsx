import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Diamond,
  Edit2,
  FileSpreadsheet,
  FileUp,
  Filter,
  GanttChartSquare,
  GripVertical,
  Hourglass,
  Kanban,
  Layers,
  LayoutGrid,
  Link2,
  ListChecks,
  ListTree,
  Lock,
  MessageSquare,
  PauseCircle,
  Plus,
  Save,
  Send,
  SlidersHorizontal,
  Square,
  Table2,
  Trash2,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { priorityLabel, statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CreateTaskInput,
  CustomFieldDefinition,
  PhaseDefinition,
  ProjectPhase,
  SubTask,
  Task,
  TaskComment,
  TaskPriority,
  TaskStatus,
  TeamMember,
  UpdateTaskInput,
} from '@shared/types';
import { GanttChart } from './GanttChart';
import {
  TaskCalendarView,
  TaskPriorityMatrixView,
  TaskTableView,
  TaskWorkloadView,
} from './TaskExtraViews';

type TaskViewMode = 'kanban' | 'table' | 'roadmap' | 'gantt' | 'calendar' | 'owner' | 'matrix';
const VIEW_MODE_STORAGE_KEY = 'pm_tasks_view_mode';

function loadSavedViewMode(): TaskViewMode {
  try {
    const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (
      saved === 'kanban' ||
      saved === 'table' ||
      saved === 'roadmap' ||
      saved === 'gantt' ||
      saved === 'calendar' ||
      saved === 'owner' ||
      saved === 'matrix'
    ) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'table';
}

const ADD_CUSTOM_PHASE_VALUE = '__add_custom_phase__';

function makeSubTaskId(): string {
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

interface TasksTabProps {
  lang: AppLanguage;
  projectId: string;
  currentPhase: ProjectPhase;
  phases: PhaseDefinition[];
  customFields?: CustomFieldDefinition[];
  tasks: Task[];
  teamMembers?: TeamMember[];
  myName?: string;
  searchQuery?: string;
  highlightedTaskId?: string | null;
  openAddInitially?: boolean;
  onConsumedOpenAdd?: () => void;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onDuplicateTask?: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onAddCustomPhase: (
    name: string,
    description?: string,
    shortLabel?: string
  ) => Promise<PhaseDefinition>;
  onOpenManagePhases: () => void;
  onOpenManageCustomFields?: () => void;
  onOpenManageRules?: () => void;
  onOpenImportAnalyze: () => void;
  onExportExcel?: () => Promise<void> | void;
}

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  critical: 'bg-rose-50 text-rose-600 border-rose-200',
  high: 'bg-amber-50 text-amber-600 border-amber-200',
  medium: 'bg-blue-50 text-[#4258E8] border-blue-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const TasksTab: React.FC<TasksTabProps> = ({
  lang,
  projectId,
  currentPhase,
  phases,
  customFields = [],
  tasks,
  teamMembers = [],
  myName = '',
  searchQuery = '',
  highlightedTaskId,
  openAddInitially,
  onConsumedOpenAdd,
  onCreateTask,
  onUpdateTask,
  onDuplicateTask,
  onDeleteTask,
  onAddCustomPhase,
  onOpenManagePhases,
  onOpenManageCustomFields,
  onOpenManageRules,
  onOpenImportAnalyze,
  onExportExcel,
}) => {
  const [viewMode, setViewMode] = useState<TaskViewMode>(loadSavedViewMode);
  const handleChangeViewMode = (mode: TaskViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };
  const handleQuickAddForDate = (isoDate: string) => {
    setNewTask((prev) => ({
      ...prev,
      startDate: isoDate,
      dueDate: isoDate,
    }));
    setShowAddForm(true);
  };
  const [phaseFilter, setPhaseFilter] = useState<ProjectPhase | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all' | 'overdue'>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');

  // Kanban quick inline add per status column
  const [quickAddCol, setQuickAddCol] = useState<TaskStatus | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState('');
  const [savingQuickAdd, setSavingQuickAdd] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [inlinePhaseTarget, setInlinePhaseTarget] = useState<'new' | 'edit' | null>(null);
  const [inlinePhaseName, setInlinePhaseName] = useState('');
  const [savingInlinePhase, setSavingInlinePhase] = useState(false);

  // Drag & Drop state (Kanban status columns & Roadmap phase sections)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [dragOverPhase, setDragOverPhase] = useState<ProjectPhase | null>(null);

  // Expanded sub-tasks state per card + inline quick-add draft per card
  const [expandedCardSubtasks, setExpandedCardSubtasks] = useState<Record<string, boolean>>({});
  const [cardSubDrafts, setCardSubDrafts] = useState<
    Record<string, { title: string; owner: string }>
  >({});

  // Draft sub-task inputs for Add Form and Edit Modal
  const [newFormSubDraft, setNewFormSubDraft] = useState({ title: '', owner: '' });
  const [editModalSubDraft, setEditModalSubDraft] = useState({ title: '', owner: '' });

  // Comments & Activity Feed inside Detail Drawer
  const [drawerFeedTab, setDrawerFeedTab] = useState<'comments' | 'activity'>('comments');
  const [commentText, setCommentText] = useState('');
  const [commentAuthor, setCommentAuthor] = useState(myName || '');
  const [postingComment, setPostingComment] = useState(false);

  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    phase: currentPhase,
    status: 'todo' as TaskStatus,
    priority: 'medium' as TaskPriority,
    owner: '',
    assignee: '',
    startDate: '',
    dueDate: '',
    isMilestone: false,
    dependsOn: [] as string[],
    customFields: {} as Record<string, string>,
    subtasks: [] as SubTask[],
    tags: '',
  });
  const [newTask, setNewTask] = useState({
    title: '',
    description: '',
    phase: currentPhase,
    priority: 'high' as TaskPriority,
    owner: '',
    assignee: '',
    startDate: '',
    dueDate: '',
    subtasks: [] as SubTask[],
    tags: '',
  });

  const statusColumns: Array<{
    id: TaskStatus;
    label: string;
    dotColor: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'todo', label: statusLabel('todo', lang), dotColor: 'text-slate-500', icon: Circle },
    { id: 'pending', label: statusLabel('pending', lang), dotColor: 'text-amber-500', icon: Hourglass },
    { id: 'in_progress', label: statusLabel('in_progress', lang), dotColor: 'text-[#4258E8]', icon: Clock },
    { id: 'hold', label: statusLabel('hold', lang), dotColor: 'text-[#EC2873]', icon: PauseCircle },
    { id: 'done', label: statusLabel('done', lang), dotColor: 'text-emerald-500', icon: CheckCircle2 },
  ];

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setEditModalSubDraft({ title: '', owner: '' });
    setCommentText('');
    setCommentAuthor((prev) => prev || myName || '');
    setDrawerFeedTab('comments');
    setEditForm({
      title: task.title,
      description: task.description,
      phase: task.phase,
      status: task.status,
      priority: task.priority,
      owner: task.owner || '',
      assignee: task.assignee || '',
      startDate: task.startDate || '',
      dueDate: task.dueDate || '',
      isMilestone: Boolean(task.isMilestone),
      dependsOn: [...(task.dependsOn ?? [])],
      customFields: { ...(task.customFields ?? {}) },
      subtasks: (task.subtasks ?? []).map((st) => ({ ...st })),
      tags: task.tags.join(', '),
    });
  };

  // Keep live editingTask synchronized with latest tasks array (e.g. comments/activities)
  const liveEditingTask = useMemo(
    () => (editingTask ? tasks.find((t) => t.id === editingTask.id) ?? editingTask : null),
    [editingTask, tasks]
  );

  const handlePostComment = async () => {
    if (!liveEditingTask || !commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const author = commentAuthor.trim() || myName.trim() || 'Team';
      const text = commentText.trim();
      const mentions = Array.from(text.matchAll(/@([^\s@,;]+)/g)).map((m) => m[1]);
      const nextComment: TaskComment = {
        id: `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        author,
        text,
        mentions,
        createdAt: new Date().toISOString(),
      };
      const nextComments = [...(liveEditingTask.comments ?? []), nextComment];
      await onUpdateTask({
        id: liveEditingTask.id,
        comments: nextComments,
        actor: author,
      });
      setCommentText('');
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !editForm.title.trim()) return;
    await onUpdateTask({
      id: editingTask.id,
      title: editForm.title.trim(),
      description: editForm.description.trim(),
      phase: editForm.phase,
      status: editForm.status,
      priority: editForm.priority,
      owner: editForm.owner.trim(),
      assignee: editForm.assignee.trim(),
      startDate: editForm.startDate,
      dueDate: editForm.dueDate,
      isMilestone: editForm.isMilestone,
      dependsOn: editForm.dependsOn,
      customFields: editForm.customFields,
      subtasks: editForm.subtasks
        .filter((st) => st.title.trim())
        .map((st) => ({ ...st, title: st.title.trim(), owner: st.owner.trim() })),
      tags: editForm.tags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      actor: myName || 'Team',
    });
    setEditingTask(null);
  };

  const handleCreateInlinePhase = async () => {
    const clean = inlinePhaseName.trim();
    if (!clean || !inlinePhaseTarget || savingInlinePhase) return;
    setSavingInlinePhase(true);
    try {
      const created = await onAddCustomPhase(clean);
      if (inlinePhaseTarget === 'new') {
        setNewTask((prev) => ({ ...prev, phase: created.id }));
      } else {
        setEditForm((prev) => ({ ...prev, phase: created.id }));
      }
      setInlinePhaseName('');
      setInlinePhaseTarget(null);
    } finally {
      setSavingInlinePhase(false);
    }
  };

  // Inline card sub-task mutations
  const handleToggleCardSubtask = async (task: Task, subId: string) => {
    const nextSubs = (task.subtasks ?? []).map((st) =>
      st.id === subId ? { ...st, isCompleted: !st.isCompleted } : st
    );
    await onUpdateTask({ id: task.id, subtasks: nextSubs });
  };

  const handleDeleteCardSubtask = async (task: Task, subId: string) => {
    const nextSubs = (task.subtasks ?? []).filter((st) => st.id !== subId);
    await onUpdateTask({ id: task.id, subtasks: nextSubs });
  };

  const handleQuickAddCardSubtask = async (task: Task) => {
    const draft = cardSubDrafts[task.id] ?? { title: '', owner: '' };
    const cleanTitle = draft.title.trim();
    if (!cleanTitle) return;
    const nextSubs: SubTask[] = [
      ...(task.subtasks ?? []),
      {
        id: makeSubTaskId(),
        title: cleanTitle,
        owner: draft.owner.trim(),
        isCompleted: false,
      },
    ];
    setCardSubDrafts((prev) => ({ ...prev, [task.id]: { title: '', owner: '' } }));
    await onUpdateTask({ id: task.id, subtasks: nextSubs });
  };

  const handleAddSubtaskToNewForm = () => {
    const cleanTitle = newFormSubDraft.title.trim();
    if (!cleanTitle) return;
    setNewTask((prev) => ({
      ...prev,
      subtasks: [
        ...prev.subtasks,
        {
          id: makeSubTaskId(),
          title: cleanTitle,
          owner: newFormSubDraft.owner.trim(),
          isCompleted: false,
        },
      ],
    }));
    setNewFormSubDraft({ title: '', owner: '' });
  };

  const handleAddSubtaskToEditModal = () => {
    const cleanTitle = editModalSubDraft.title.trim();
    if (!cleanTitle) return;
    setEditForm((prev) => ({
      ...prev,
      subtasks: [
        ...prev.subtasks,
        {
          id: makeSubTaskId(),
          title: cleanTitle,
          owner: editModalSubDraft.owner.trim(),
          isCompleted: false,
        },
      ],
    }));
    setEditModalSubDraft({ title: '', owner: '' });
  };

  useEffect(() => {
    if (phaseFilter !== 'all' && !phases.some((p) => p.id === phaseFilter)) {
      setPhaseFilter('all');
    }
  }, [phases, phaseFilter]);

  useEffect(() => {
    if (openAddInitially) {
      setShowAddForm(true);
      onConsumedOpenAdd?.();
    }
  }, [openAddInitially, onConsumedOpenAdd]);

  useEffect(() => {
    if (!editingTask) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && inlinePhaseTarget !== 'edit') {
        setEditingTask(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTask, inlinePhaseTarget]);

  const ownerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of teamMembers) {
      const name = m.name.trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), name);
      }
    }
    for (const t of tasks) {
      const person = (t.owner || t.assignee || '').trim();
      if (person && !map.has(person.toLowerCase())) {
        map.set(person.toLowerCase(), person);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [tasks, teamMembers]);

  const hasActiveFilters =
    phaseFilter !== 'all' ||
    ownerFilter !== 'all' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all';

  const resetAllFilters = () => {
    setPhaseFilter('all');
    setOwnerFilter('all');
    setStatusFilter('all');
    setPriorityFilter('all');
  };

  const handleQuickAddColumnTask = async (colStatus: TaskStatus) => {
    const title = quickAddTitle.trim();
    if (!title || savingQuickAdd) return;
    setSavingQuickAdd(true);
    try {
      await onCreateTask({
        projectId,
        title,
        phase: phaseFilter !== 'all' ? phaseFilter : currentPhase,
        status: colStatus,
        priority: priorityFilter !== 'all' ? priorityFilter : 'medium',
        owner:
          ownerFilter !== 'all' && ownerFilter !== '__unassigned__' ? ownerFilter : '',
      });
      setQuickAddTitle('');
      setQuickAddCol(null);
    } finally {
      setSavingQuickAdd(false);
    }
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (phaseFilter !== 'all' && t.phase !== phaseFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (statusFilter === 'overdue') {
        const d = t.status !== 'done' ? daysUntilDate(t.dueDate) : null;
        if (d === null || d >= 0) return false;
      } else if (statusFilter !== 'all' && t.status !== statusFilter) {
        return false;
      }
      if (ownerFilter === '__unassigned__') {
        if ((t.owner || t.assignee || '').trim()) return false;
      } else if (ownerFilter !== 'all') {
        const key = ownerFilter.toLowerCase();
        const matchesMain =
          t.owner.trim().toLowerCase() === key || t.assignee.trim().toLowerCase() === key;
        const matchesSub = (t.subtasks ?? []).some(
          (st) => st.owner.trim().toLowerCase() === key
        );
        if (!matchesMain && !matchesSub) return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.owner.toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        (t.subtasks ?? []).some(
          (st) => st.title.toLowerCase().includes(q) || st.owner.toLowerCase().includes(q)
        )
      );
    });
  }, [tasks, phaseFilter, ownerFilter, statusFilter, priorityFilter, searchQuery]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.title.trim()) return;
    await onCreateTask({
      projectId,
      title: newTask.title.trim(),
      description: newTask.description.trim(),
      phase: newTask.phase,
      priority: newTask.priority,
      owner: newTask.owner.trim(),
      assignee: newTask.assignee.trim(),
      startDate: newTask.startDate,
      dueDate: newTask.dueDate,
      subtasks: newTask.subtasks,
      tags: newTask.tags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setNewTask({
      title: '',
      description: '',
      phase: currentPhase,
      priority: 'high',
      owner: '',
      assignee: '',
      startDate: '',
      dueDate: '',
      subtasks: [],
      tags: '',
    });
    setNewFormSubDraft({ title: '', owner: '' });
    setShowAddForm(false);
  };

  const renderTaskCard = (task: Task) => {
    const isHighlighted = highlightedTaskId === task.id;
    const dueDays = task.status !== 'done' ? daysUntilDate(task.dueDate) : null;
    const isOverdue = dueDays !== null && dueDays < 0;
    const isDueSoon = dueDays !== null && dueDays >= 0 && dueDays <= 3;
    const isDateRangeInvalid =
      Boolean(task.startDate && task.dueDate) && task.dueDate < task.startDate;

    const subtasks = task.subtasks ?? [];
    const doneSubs = subtasks.filter((st) => st.isCompleted).length;
    const subPct = subtasks.length === 0 ? 0 : Math.round((doneSubs / subtasks.length) * 100);
    const isSubExpanded = Boolean(expandedCardSubtasks[task.id]);
    const cardDraft = cardSubDrafts[task.id] ?? { title: '', owner: '' };

    const isDragging = draggingTaskId === task.id;
    const unresolvedDeps = (task.dependsOn ?? [])
      .map((depId) => tasks.find((t) => t.id === depId))
      .filter((dep): dep is Task => Boolean(dep && dep.status !== 'done'));
    const commentCount = task.comments?.length ?? 0;

    return (
      <div
        key={task.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', task.id);
          e.dataTransfer.effectAllowed = 'move';
          setDraggingTaskId(task.id);
        }}
        onDragEnd={() => {
          setDraggingTaskId(null);
          setDragOverStatus(null);
          setDragOverPhase(null);
        }}
        className={`cursor-grab active:cursor-grabbing rounded-2xl border p-3 transition ${
          isDragging
            ? 'opacity-45 scale-[0.98] border-[#4258E8] bg-[#EFF4FF] ring-2 ring-[#4258E8]/40'
            : isHighlighted
            ? 'border-[#4258E8] bg-[#EFF4FF] ring-2 ring-[#4258E8]/25'
            : isOverdue
            ? 'border-rose-200/80 bg-rose-50/50 shadow-sm hover:shadow-md'
            : 'border-white/95 bg-white/90 shadow-[0_4px_16px_rgba(66,88,232,0.045)] hover:border-[#4258E8]/35 hover:shadow-md'
        }`}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <span
              title={tr(lang, 'ลากเพื่อย้ายคอลัมน์', 'Drag to move column')}
              className="text-slate-300 hover:text-[#4258E8] -ml-0.5"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
            <span
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                PRIORITY_BADGE[task.priority]
              }`}
            >
              {task.priority}
            </span>
            {task.isMilestone && (
              <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                <Diamond className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                Milestone
              </span>
            )}
            {unresolvedDeps.length > 0 && (
              <span
                title={unresolvedDeps.map((d) => d.title).join(', ')}
                className="inline-flex items-center gap-0.5 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600"
              >
                <Lock className="h-2.5 w-2.5" />
                {tr(lang, `รอ ${unresolvedDeps.length} งาน`, `Waiting ${unresolvedDeps.length}`)}
              </span>
            )}
            {isOverdue && (
              <span className="rounded-md bg-[#EC2873] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {tr(
                  lang,
                  `เลยกำหนด ${Math.abs(dueDays!)} วัน`,
                  `Overdue ${Math.abs(dueDays!)}d`
                )}
              </span>
            )}
            {isDueSoon && (
              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                {dueDays === 0
                  ? tr(lang, 'ครบกำหนดวันนี้', 'Due today')
                  : tr(lang, `อีก ${dueDays} วัน`, `In ${dueDays}d`)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            {onDuplicateTask && (
              <button
                onClick={() => void onDuplicateTask(task.id)}
                title={tr(lang, 'คัดลอกงานนี้', 'Duplicate task')}
                className="rounded-md p-1 text-slate-400 hover:bg-[#EEF2FF] hover:text-[#4258E8] transition"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={() => openEditModal(task)}
              title={tr(lang, 'แก้ไขงานนี้', 'Edit task')}
              className="rounded-md p-1 text-slate-400 hover:bg-[#EEF2FF] hover:text-[#4258E8] transition"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => void onDeleteTask(task.id)}
              title={tr(lang, 'ลบงาน', 'Delete task')}
              className="rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void onUpdateTask({
                id: task.id,
                status: task.status === 'done' ? 'in_progress' : 'done',
              });
            }}
            title={
              task.status === 'done'
                ? tr(lang, 'คลิกเพื่อยกเลิกสถานะเสร็จสิ้น', 'Mark incomplete')
                : tr(lang, 'คลิกเพื่อทำเครื่องหมายว่าเสร็จสิ้น', 'Mark complete')
            }
            className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition ${
              task.status === 'done'
                ? 'border-emerald-500 bg-emerald-500 text-white shadow-xs'
                : 'border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500'
            }`}
          >
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          </button>
          <h4
            onClick={() => openEditModal(task)}
            title={tr(lang, 'คลิกเพื่อดูรายละเอียดและแก้ไข', 'Click to open task details')}
            className={`flex-1 cursor-pointer text-xs font-bold leading-snug transition ${
              task.status === 'done'
                ? 'line-through text-slate-400 hover:text-slate-600'
                : 'text-[#1B223C] hover:text-[#4258E8]'
            }`}
          >
            {task.title}
          </h4>
        </div>
        {task.description && (
          <p className="mt-1 text-[11px] text-slate-500 leading-relaxed line-clamp-2">
            {task.description}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {task.phase && (
            <span className="rounded-md bg-[#EEF2FA] px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
              {phases.find((p) => p.id === task.phase)?.shortLabel ?? task.phase}
            </span>
          )}
          {task.owner && (
            <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
              <UserCheck className="h-2.5 w-2.5" />
              {task.owner}
            </span>
          )}
          {task.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-[#4258E8]"
            >
              #{tag}
            </span>
          ))}
          {commentCount > 0 && (
            <button
              type="button"
              onClick={() => openEditModal(task)}
              className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200"
            >
              <MessageSquare className="h-2.5 w-2.5" />
              {commentCount}
            </button>
          )}
        </div>

        {/* Sub-tasks Accordion on Card */}
        <div className="mt-2 rounded-xl border border-slate-100 bg-[#F9FAFF] px-2 py-1.5">
          <button
            type="button"
            onClick={() =>
              setExpandedCardSubtasks((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
            }
            className="flex w-full items-center justify-between gap-1.5 text-[10.5px] font-semibold text-[#5C6682] hover:text-[#4258E8]"
          >
            <span className="inline-flex items-center gap-1">
              {isSubExpanded ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <ListChecks className="h-3 w-3 text-[#4258E8]" />
              {subtasks.length > 0
                ? `${tr(lang, 'งานย่อย', 'Sub-tasks')} ${doneSubs}/${subtasks.length}`
                : tr(lang, '+ เพิ่มงานย่อย (Sub-task)', '+ Add Sub-task')}
            </span>
            {subtasks.length > 0 && (
              <span className="text-[10px] font-bold text-[#4258E8]">{subPct}%</span>
            )}
          </button>

          {subtasks.length > 0 && (
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#E6ECFA]">
              <div
                className="h-full rounded-full bg-[#4258E8] transition-all"
                style={{ width: `${subPct}%` }}
              />
            </div>
          )}

          {isSubExpanded && (
            <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-1.5">
              {subtasks.map((st) => (
                <div
                  key={st.id}
                  className="group flex items-start justify-between gap-1.5 text-[11px]"
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleCardSubtask(task, st.id)}
                    className="flex flex-1 min-w-0 items-start gap-1.5 text-left"
                  >
                    {st.isCompleted ? (
                      <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block leading-snug ${
                          st.isCompleted ? 'line-through text-slate-400' : 'text-slate-700'
                        }`}
                      >
                        {st.title}
                      </span>
                      {st.owner && (
                        <span className="inline-flex items-center gap-0.5 text-[9.5px] font-medium text-violet-600">
                          <UserCheck className="h-2.5 w-2.5" />
                          {st.owner}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCardSubtask(task, st.id)}
                    title={tr(lang, 'ลบงานย่อย', 'Remove sub-task')}
                    className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-300 hover:text-rose-500 transition"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              {/* Inline Quick Add Sub-task */}
              <div className="space-y-1 pt-1">
                <input
                  value={cardDraft.title}
                  onChange={(e) =>
                    setCardSubDrafts((prev) => ({
                      ...prev,
                      [task.id]: { ...cardDraft, title: e.target.value },
                    }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleQuickAddCardSubtask(task);
                    }
                  }}
                  placeholder={tr(lang, 'ชื่องานย่อย...', 'Sub-task title...')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-[#4258E8] focus:outline-none"
                />
                <div className="flex items-center gap-1">
                  <input
                    value={cardDraft.owner}
                    onChange={(e) =>
                      setCardSubDrafts((prev) => ({
                        ...prev,
                        [task.id]: { ...cardDraft, owner: e.target.value },
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleQuickAddCardSubtask(task);
                      }
                    }}
                    placeholder={tr(lang, 'Owner...', 'Owner...')}
                    className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] text-slate-700 focus:border-[#4258E8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!cardDraft.title.trim()}
                    onClick={() => void handleQuickAddCardSubtask(task)}
                    className="shrink-0 rounded-lg bg-[#4258E8] px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-[#3448D4] disabled:opacity-40"
                  >
                    + {tr(lang, 'เพิ่ม', 'Add')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Dates Box */}
        <div className="mt-2 space-y-1 rounded-xl bg-[#F8FAFF] px-2 py-1.5 border border-slate-100">
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className="inline-flex items-center gap-1 shrink-0 font-semibold text-slate-500">
              <Calendar className="h-3 w-3 text-[#4258E8]" />
              {tr(lang, 'เริ่ม', 'Start')}
            </span>
            <input
              type="date"
              aria-label={tr(lang, 'วันที่เริ่ม', 'Start Date')}
              title={tr(lang, 'วันที่เริ่ม (Start Date)', 'Start Date')}
              value={task.startDate || ''}
              onChange={(e) => void onUpdateTask({ id: task.id, startDate: e.target.value })}
              className="min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-[10.5px] text-slate-600 hover:border-slate-200 focus:border-[#4258E8] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span
              className={`inline-flex items-center gap-1 shrink-0 font-semibold ${
                isOverdue ? 'text-[#EC2873]' : isDueSoon ? 'text-amber-600' : 'text-slate-500'
              }`}
            >
              <Clock className="h-3 w-3" />
              {tr(lang, 'ส่ง', 'Due')}
            </span>
            <input
              type="date"
              aria-label={tr(lang, 'กำหนดส่ง', 'Due Date')}
              title={tr(lang, 'กำหนดส่ง (Due Date)', 'Due Date')}
              value={task.dueDate || ''}
              onChange={(e) => void onUpdateTask({ id: task.id, dueDate: e.target.value })}
              className={`min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-[10.5px] hover:border-slate-200 focus:border-[#4258E8] focus:bg-white focus:outline-none ${
                isOverdue ? 'font-semibold text-[#EC2873]' : 'text-slate-600'
              }`}
            />
          </div>
          {isDateRangeInvalid && (
            <div className="text-[10px] font-medium text-[#EC2873]">
              * {tr(lang, 'กำหนดส่งอยู่ก่อนวันที่เริ่ม', 'Due date is before start date')}
            </div>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
          <span
            className="truncate text-[10.5px] text-slate-400"
            title={
              task.owner || task.assignee
                ? `Owner: ${task.owner || '-'} | Assignee: ${task.assignee || '-'}`
                : undefined
            }
          >
            {task.assignee || task.owner || tr(lang, 'ยังไม่ระบุผู้รับผิดชอบ', 'Unassigned')}
          </span>
          <select
            value={task.status}
            onChange={(e) =>
              void onUpdateTask({ id: task.id, status: e.target.value as TaskStatus })
            }
            className="rounded-lg border border-slate-200 bg-[#F8FAFF] px-1.5 py-1 text-[10.5px] font-medium text-slate-700 focus:border-[#4258E8] focus:outline-none"
          >
            <option value="todo">{statusLabel('todo', lang)}</option>
            <option value="pending">{statusLabel('pending', lang)}</option>
            <option value="in_progress">{statusLabel('in_progress', lang)}</option>
            <option value="hold">{statusLabel('hold', lang)}</option>
            <option value="done">{statusLabel('done', lang)}</option>
          </select>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Team Members / Owners Autocomplete Datalist */}
      <datalist id="pm-team-owners">
        {ownerOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div>
          <p className="text-xs text-slate-500">
            {tr(
              lang,
              `จัดการงานทั้งหมด ${tasks.length} รายการ — ติ๊กเสร็จในคลิกเดียว ลากย้าย Section/คอลัมน์ และเปิดแถบรายละเอียดด้านขวา`,
              `Manage ${tasks.length} tasks — List, Board, Timeline, 1-click complete & slide-over details`
            )}
          </p>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#232B42] leading-tight">
            {tr(lang, 'จัดการงาน & มุมมองโปรเจ็ค', 'Tasks & Workspace')}
          </h1>
        </div>
      </div>

      {/* Toolbar + Multi-Filter Bar */}
      <div className="soft-card space-y-3 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-full bg-[#F4F6FD] p-1">
            {(
              [
                { id: 'table', label: tr(lang, 'รายการ (List)', 'List'), icon: Table2 },
                { id: 'kanban', label: tr(lang, 'บอร์ด (Board)', 'Board'), icon: Kanban },
                { id: 'gantt', label: tr(lang, 'ไทม์ไลน์ (Timeline)', 'Timeline'), icon: GanttChartSquare },
                { id: 'calendar', label: tr(lang, 'ปฏิทิน', 'Calendar'), icon: CalendarDays },
                { id: 'roadmap', label: tr(lang, 'Roadmap', 'Roadmap'), icon: ListTree },
                { id: 'owner', label: tr(lang, 'ทีม (Workload)', 'Workload'), icon: Users },
                { id: 'matrix', label: tr(lang, 'เมทริกซ์', 'Matrix'), icon: LayoutGrid },
              ] as Array<{
                id: TaskViewMode;
                label: string;
                icon: React.FC<{ className?: string }>;
              }>
            ).map((item) => {
              const Icon = item.icon;
              const active = viewMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleChangeViewMode(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'theme-btn-primary shadow-sm'
                      : 'text-slate-600 hover:bg-white hover:text-[#232240]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onExportExcel && (
              <button
                type="button"
                onClick={() => void onExportExcel()}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-600 hover:text-white transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {tr(lang, 'Export Excel', 'Export Excel')}
              </button>
            )}
            <button
              onClick={onOpenImportAnalyze}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5ECFA] bg-white px-3.5 py-2 text-xs font-medium text-[#232B42] hover:border-[#111C22] transition"
            >
              <FileUp className="h-3.5 w-3.5" />
              {tr(lang, 'นำเข้าเอกสาร', 'Import')}
            </button>
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm"
            >
              <Plus className="h-4 w-4" />
              {tr(lang, 'เพิ่มงานใหม่', 'New Task')}
            </button>
          </div>
        </div>

        {/* Multi-Filter Row (Phase + Owner + Status/Overdue + Priority) */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[#ECEFF4] pt-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-0.5">
            <Filter className="h-3.5 w-3.5" />
            {tr(lang, 'ตัวกรอง:', 'Filters:')}
          </span>

          <select
            value={phaseFilter}
            onChange={(e) => setPhaseFilter(e.target.value as ProjectPhase | 'all')}
            className="rounded-full border border-[#E5ECFA] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#232B42] focus:border-[#4F81FF] focus:bg-white focus:outline-none"
          >
            <option value="all">
              {tr(lang, `ทุกเฟส (${tasks.length})`, `All Phases (${tasks.length})`)}
            </option>
            {phases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.shortLabel}
              </option>
            ))}
          </select>

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="rounded-full border border-[#E5ECFA] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#232B42] focus:border-[#4F81FF] focus:bg-white focus:outline-none"
          >
            <option value="all">{tr(lang, 'ทุก Owner / ผู้รับผิดชอบ', 'All Owners')}</option>
            {ownerOptions.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
            <option value="__unassigned__">{tr(lang, 'ยังไม่ระบุผู้รับผิดชอบ', 'Unassigned')}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as TaskStatus | 'all' | 'overdue')
            }
            className="rounded-full border border-[#E5ECFA] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#232B42] focus:border-[#4F81FF] focus:bg-white focus:outline-none"
          >
            <option value="all">{tr(lang, 'ทุกสถานะ', 'All Statuses')}</option>
            <option value="overdue">{tr(lang, 'เลยกำหนด (Overdue)', 'Overdue')}</option>
            <option value="todo">{statusLabel('todo', lang)}</option>
            <option value="pending">{statusLabel('pending', lang)}</option>
            <option value="in_progress">{statusLabel('in_progress', lang)}</option>
            <option value="hold">{statusLabel('hold', lang)}</option>
            <option value="done">{statusLabel('done', lang)}</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'all')}
            className="rounded-full border border-[#E5ECFA] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#232B42] focus:border-[#4F81FF] focus:bg-white focus:outline-none"
          >
            <option value="all">{tr(lang, 'ทุกระดับความสำคัญ', 'All Priorities')}</option>
            <option value="critical">{priorityLabel('critical', lang)}</option>
            <option value="high">{priorityLabel('high', lang)}</option>
            <option value="medium">{priorityLabel('medium', lang)}</option>
            <option value="low">{priorityLabel('low', lang)}</option>
          </select>

          <button
            type="button"
            onClick={onOpenManagePhases}
            title={tr(lang, 'เพิ่มหรือลบเฟสที่กำหนดเอง', 'Add or remove custom phases')}
            className="inline-flex items-center gap-1 rounded-full border border-[#E5ECFA] bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-[#4F81FF] hover:text-[#4F81FF] transition"
          >
            <Layers className="h-3 w-3" />
            {tr(lang, 'จัดการเฟส', 'Phases')}
          </button>

          {onOpenManageCustomFields && (
            <button
              type="button"
              onClick={onOpenManageCustomFields}
              title={tr(lang, 'กำหนดคอลัมน์ข้อมูลเพิ่มเติม เช่น งบประมาณ แผนก', 'Configure custom fields')}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5ECFA] bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition"
            >
              <SlidersHorizontal className="h-3 w-3" />
              {tr(
                lang,
                `ฟิลด์กำหนดเอง${customFields.length ? ` (${customFields.length})` : ''}`,
                `Fields${customFields.length ? ` (${customFields.length})` : ''}`
              )}
            </button>
          )}

          {onOpenManageRules && (
            <button
              type="button"
              onClick={onOpenManageRules}
              title={tr(lang, 'ตั้งค่ากฎทำงานอัตโนมัติ (Rules)', 'Workflow Automation Rules')}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/70 px-3 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100 transition"
            >
              <Zap className="h-3 w-3" />
              {tr(lang, 'กฎอัตโนมัติ', 'Rules')}
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-[#F43F5E] hover:bg-rose-100 transition"
            >
              <X className="h-3 w-3" />
              {tr(lang, `ล้างตัวกรอง (${filteredTasks.length}/${tasks.length})`, `Reset (${filteredTasks.length}/${tasks.length})`)}
            </button>
          )}
        </div>
      </div>

      {/* Add Task Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="soft-card border-blue-200 p-4 space-y-3"
        >
          <div className="text-sm font-bold text-[#4258E8]">
            {tr(lang, 'สร้างงานใหม่ในโปรเจ็ค', 'Create New Task')}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              required
              placeholder={tr(
                lang,
                'ชื่องาน เช่น สรุปขอบเขตงานกับทีมและผู้เกี่ยวข้อง...',
                'Task title, e.g. Finalize project scope with stakeholders...'
              )}
              value={newTask.title}
              onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
              className="rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-sm text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1">
                <select
                  value={newTask.phase}
                  onChange={(e) => {
                    if (e.target.value === ADD_CUSTOM_PHASE_VALUE) {
                      setInlinePhaseTarget('new');
                      setInlinePhaseName('');
                      return;
                    }
                    setNewTask({ ...newTask, phase: e.target.value as ProjectPhase });
                  }}
                  className="w-full min-w-0 rounded-xl border border-slate-200 bg-[#F8FAFF] px-2.5 py-2 text-xs text-slate-700"
                >
                  <option value="">{tr(lang, '— ยังไม่ระบุเฟส —', '— No Phase —')}</option>
                  {phases.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortLabel}
                    </option>
                  ))}
                  <option value={ADD_CUSTOM_PHASE_VALUE}>
                    {tr(lang, '+ เพิ่มเฟสใหม่...', '+ Add custom phase...')}
                  </option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setInlinePhaseTarget((prev) => (prev === 'new' ? null : 'new'));
                    setInlinePhaseName('');
                  }}
                  title={tr(lang, 'เพิ่มเฟสใหม่', 'Add custom phase')}
                  className="shrink-0 rounded-xl border border-slate-200 bg-[#F8FAFF] p-2 text-slate-500 hover:border-[#4258E8] hover:bg-[#EEF2FF] hover:text-[#4258E8] transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <select
                value={newTask.priority}
                onChange={(e) =>
                  setNewTask({ ...newTask, priority: e.target.value as TaskPriority })
                }
                className="rounded-xl border border-slate-200 bg-[#F8FAFF] px-2.5 py-2 text-xs text-slate-700"
              >
                <option value="critical">{priorityLabel('critical', lang)}</option>
                <option value="high">{priorityLabel('high', lang)}</option>
                <option value="medium">{priorityLabel('medium', lang)}</option>
                <option value="low">{priorityLabel('low', lang)}</option>
              </select>
            </div>
          </div>

          {inlinePhaseTarget === 'new' && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-[#EEF2FF]/70 px-3 py-2">
              <span className="text-[11px] font-bold text-[#4258E8]">
                {tr(lang, 'เพิ่มเฟสใหม่:', 'New Phase:')}
              </span>
              <input
                autoFocus
                value={inlinePhaseName}
                onChange={(e) => setInlinePhaseName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreateInlinePhase();
                  } else if (e.key === 'Escape') {
                    setInlinePhaseTarget(null);
                  }
                }}
                placeholder={tr(
                  lang,
                  'พิมพ์ชื่อเฟส เช่น จัดซื้ออุปกรณ์, Training...',
                  'Phase name, e.g. Procurement, Training...'
                )}
                className="flex-1 min-w-[180px] rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-[#4258E8] focus:outline-none"
              />
              <button
                type="button"
                disabled={savingInlinePhase || !inlinePhaseName.trim()}
                onClick={() => void handleCreateInlinePhase()}
                className="rounded-lg bg-[#4258E8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#3448D4] disabled:opacity-40"
              >
                {savingInlinePhase
                  ? tr(lang, 'กำลังเพิ่ม...', 'Adding...')
                  : tr(lang, 'เพิ่มและเลือก', 'Add & Select')}
              </button>
              <button
                type="button"
                onClick={() => setInlinePhaseTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-50"
              >
                {tr(lang, 'ยกเลิก', 'Cancel')}
              </button>
            </div>
          )}

          <textarea
            rows={2}
            placeholder={tr(
              lang,
              'รายละเอียดงาน, ขั้นตอน หรือเงื่อนไขที่ต้องตรวจสอบ...',
              'Description, steps, or acceptance criteria...'
            )}
            value={newTask.description}
            onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-xs text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {tr(lang, 'เจ้าของงาน (Owner)', 'Owner')}
              </label>
              <input
                list="pm-team-owners"
                placeholder={tr(lang, 'เช่น ผู้จัดการโครงการ', 'e.g. Project Owner')}
                value={newTask.owner}
                onChange={(e) => setNewTask({ ...newTask, owner: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {tr(lang, 'ผู้รับผิดชอบ (Assignee)', 'Assignee')}
              </label>
              <input
                placeholder={tr(lang, 'เช่น ทีมออกแบบ / สมชาย', 'e.g. Alex / Design Team')}
                value={newTask.assignee}
                onChange={(e) => setNewTask({ ...newTask, assignee: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {tr(lang, 'วันที่เริ่ม (Start Date)', 'Start Date')}
              </label>
              <input
                type="date"
                value={newTask.startDate}
                onChange={(e) => setNewTask({ ...newTask, startDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {tr(lang, 'กำหนดส่ง (Due Date)', 'Due Date')}
              </label>
              <input
                type="date"
                value={newTask.dueDate}
                onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {tr(lang, 'แท็ก (คั่นด้วยจุลภาค)', 'Tags (comma separated)')}
              </label>
              <input
                placeholder={tr(lang, 'เช่น สำคัญ, ประชุม', 'e.g. Priority, Meeting')}
                value={newTask.tags}
                onChange={(e) => setNewTask({ ...newTask, tags: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Sub-tasks Builder in Add Form */}
          <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFF] p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1B223C]">
              <ListChecks className="h-3.5 w-3.5 text-[#4258E8]" />
              {tr(lang, `งานย่อย (Sub-tasks) — ${newTask.subtasks.length} รายการ`, `Sub-tasks (${newTask.subtasks.length})`)}
            </div>
            {newTask.subtasks.length > 0 && (
              <div className="space-y-1">
                {newTask.subtasks.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs border border-slate-100"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate font-medium text-slate-700">{st.title}</span>
                      {st.owner && (
                        <span className="shrink-0 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                          Owner: {st.owner}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNewTask((prev) => ({
                          ...prev,
                          subtasks: prev.subtasks.filter((x) => x.id !== st.id),
                        }))
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                value={newFormSubDraft.title}
                onChange={(e) =>
                  setNewFormSubDraft((prev) => ({ ...prev, title: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtaskToNewForm();
                  }
                }}
                placeholder={tr(lang, 'เพิ่มชื่องานย่อย (Sub-task)...', 'Add sub-task title...')}
                className="sm:col-span-7 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:outline-none"
              />
              <input
                value={newFormSubDraft.owner}
                onChange={(e) =>
                  setNewFormSubDraft((prev) => ({ ...prev, owner: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtaskToNewForm();
                  }
                }}
                placeholder={tr(lang, 'Owner งานย่อย (ไม่บังคับ)', 'Sub-task owner (optional)')}
                className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#4258E8] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newFormSubDraft.title.trim()}
                onClick={handleAddSubtaskToNewForm}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#EEF2FF] px-2.5 py-1.5 text-xs font-semibold text-[#4258E8] hover:bg-[#4258E8] hover:text-white disabled:opacity-40 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                {tr(lang, 'เพิ่มงานย่อย', 'Add')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              {newTask.startDate && newTask.dueDate && newTask.dueDate < newTask.startDate && (
                <span className="text-[11px] font-medium text-[#EC2873]">
                  * {tr(lang, 'กำหนดส่งอยู่ก่อนวันที่เริ่ม', 'Due date is before start date')}
                </span>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"
              >
                {tr(lang, 'ยกเลิก', 'Cancel')}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#4258E8] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3448D4]"
              >
                {tr(lang, 'บันทึกงาน', 'Save Task')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Content: 7 Views */}
      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {statusColumns.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            const Icon = col.icon;
            const isOver = dragOverStatus === col.id;
            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverStatus !== col.id) setDragOverStatus(col.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragOverStatus((prev) => (prev === col.id ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
                  setDragOverStatus(null);
                  setDraggingTaskId(null);
                  if (!taskId) return;
                  const dragged = tasks.find((t) => t.id === taskId);
                  if (dragged && dragged.status !== col.id) {
                    void onUpdateTask({ id: taskId, status: col.id });
                  }
                }}
                className={`flex min-h-[220px] flex-col rounded-2xl border p-2.5 backdrop-blur-xs transition ${
                  isOver
                    ? 'border-2 border-dashed border-[#4258E8] bg-[#E8EFFF]/90 shadow-inner'
                    : 'border-white/85 bg-[#F2F5FE]/70'
                }`}
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className={`flex items-center gap-1.5 text-xs font-bold ${col.dotColor}`}>
                    <Icon className="h-4 w-4" />
                    {col.label}
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600 shadow-xs">
                    {colTasks.length}
                  </span>
                </div>
                <div className="flex-1 space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div
                      className={`rounded-xl border border-dashed p-4 text-center text-xs transition ${
                        isOver
                          ? 'border-[#4258E8] bg-white/80 font-semibold text-[#4258E8]'
                          : 'border-slate-300 bg-white/50 text-slate-400'
                      }`}
                    >
                      {isOver
                        ? tr(lang, `วางที่นี่ → ${col.label}`, `Drop here → ${col.label}`)
                        : tr(lang, 'ลากการ์ดมาวางที่นี่ได้', 'Drag & drop tasks here')}
                    </div>
                  ) : (
                    <>
                      {colTasks.map(renderTaskCard)}
                      {isOver && (
                        <div className="rounded-xl border-2 border-dashed border-[#4258E8]/60 bg-white/70 p-2.5 text-center text-[11px] font-semibold text-[#4258E8]">
                          {tr(lang, `วางเพื่อย้ายไป "${col.label}"`, `Drop to move to "${col.label}"`)}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Quick Inline Add at bottom of Kanban column */}
                <div className="mt-2.5 pt-2 border-t border-slate-200/60">
                  {quickAddCol === col.id ? (
                    <div className="space-y-1.5">
                      <input
                        autoFocus
                        value={quickAddTitle}
                        onChange={(e) => setQuickAddTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleQuickAddColumnTask(col.id);
                          } else if (e.key === 'Escape') {
                            setQuickAddCol(null);
                            setQuickAddTitle('');
                          }
                        }}
                        placeholder={tr(lang, 'พิมพ์ชื่องานแล้วกด Enter...', 'Task title + Enter...')}
                        className="w-full rounded-xl border border-[#111C22]/30 bg-white px-2.5 py-1.5 text-xs text-[#232B42] focus:border-[#4F81FF] focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingQuickAdd || !quickAddTitle.trim()}
                          onClick={() => void handleQuickAddColumnTask(col.id)}
                          className="flex-1 rounded-full bg-[#4F81FF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#3B6DF0] disabled:opacity-40"
                        >
                          {savingQuickAdd
                            ? tr(lang, 'กำลังบันทึก...', 'Saving...')
                            : tr(lang, 'เพิ่มงาน', 'Add')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickAddCol(null);
                            setQuickAddTitle('');
                          }}
                          className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500 hover:text-[#232B42]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddCol(col.id);
                        setQuickAddTitle('');
                      }}
                      className="flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-[11.5px] font-medium text-slate-500 hover:bg-white hover:text-[#232B42] transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {tr(lang, 'เพิ่มงานด่วน', 'Quick add')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'table' ? (
        <TaskTableView
          lang={lang}
          phases={phases}
          customFields={customFields}
          tasks={filteredTasks}
          highlightedTaskId={highlightedTaskId}
          onEditTask={openEditModal}
          onOpenManagePhases={onOpenManagePhases}
          onUpdateTask={onUpdateTask}
          onDuplicateTask={onDuplicateTask}
          onDeleteTask={onDeleteTask}
          onCreateTaskInPhase={async (phase, title) => {
            await onCreateTask({
              projectId,
              title,
              phase,
              status:
                statusFilter !== 'all' && statusFilter !== 'overdue'
                  ? statusFilter
                  : 'todo',
              priority: priorityFilter !== 'all' ? priorityFilter : 'medium',
              owner:
                ownerFilter !== 'all' && ownerFilter !== '__unassigned__'
                  ? ownerFilter
                  : '',
            });
          }}
        />
      ) : viewMode === 'roadmap' ? (
        <div className="space-y-4">
          {phases.length === 0 && (
            <div className="soft-card flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h3 className="text-sm font-bold text-[#232240]">
                  {tr(lang, 'ยังไม่ได้กำหนดเฟสสำหรับโปรเจ็คนี้', 'No Custom Phases Defined Yet')}
                </h3>
                <p className="text-xs text-slate-400">
                  {tr(
                    lang,
                    'สร้างเฟสตามขั้นตอนการทำงานของคุณเพื่อจัดกลุ่มงานในมุมมอง Roadmap',
                    'Define your own phases to group and organize work on the Roadmap'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenManagePhases}
                className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                {tr(lang, 'กำหนดเฟสเอง', 'Define Phases')}
              </button>
            </div>
          )}
          {phases.filter((p) => phaseFilter === 'all' || p.id === phaseFilter).map((phase) => {
            const pTasks = filteredTasks.filter((t) => t.phase === phase.id);
            const doneCount = pTasks.filter((t) => t.status === 'done').length;
            const isOver = dragOverPhase === phase.id;
            return (
              <div
                key={phase.id}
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
                  const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
                  setDragOverPhase(null);
                  setDraggingTaskId(null);
                  if (!taskId) return;
                  const dragged = tasks.find((t) => t.id === taskId);
                  if (dragged && dragged.phase !== phase.id) {
                    void onUpdateTask({ id: taskId, phase: phase.id });
                  }
                }}
                className={`soft-card p-4 transition ${
                  isOver
                    ? 'border-2 border-dashed border-[#4258E8] bg-[#EEF4FF]/90 ring-2 ring-[#4258E8]/20'
                    : ''
                }`}
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#1B223C]">{phase.label}</h3>
                    <p className="text-xs text-slate-400">{phase.description}</p>
                  </div>
                  <span className="rounded-xl bg-[#EEF2FF] px-3 py-1 text-xs font-bold text-[#4258E8]">
                    {tr(lang, `เสร็จ ${doneCount}/${pTasks.length}`, `Done ${doneCount}/${pTasks.length}`)}
                  </span>
                </div>
                {pTasks.length === 0 ? (
                  <p className={`text-xs ${isOver ? 'font-semibold text-[#4258E8]' : 'text-slate-400'}`}>
                    {isOver
                      ? tr(lang, `วางที่นี่เพื่อย้ายเข้าเฟส "${phase.shortLabel}"`, `Drop to move to "${phase.shortLabel}"`)
                      : tr(lang, 'ยังไม่มีงานในเฟสนี้ — ลากการ์ดมาวางได้', 'No tasks yet — drag a card here')}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {pTasks.map(renderTaskCard)}
                  </div>
                )}
              </div>
            );
          })}
          {phaseFilter === 'all' &&
            (() => {
              const knownIds = new Set(phases.map((p) => p.id));
              const unassigned = filteredTasks.filter((t) => !t.phase || !knownIds.has(t.phase));
              if (unassigned.length === 0) return null;
              const doneCount = unassigned.filter((t) => t.status === 'done').length;
              return (
                <div className="soft-card p-4">
                  <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h3 className="text-sm font-bold text-[#1B223C]">
                        {tr(lang, 'ยังไม่ระบุเฟส (Unassigned)', 'Unassigned Phase')}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {tr(
                          lang,
                          'งานที่ยังไม่ได้กำหนดเฟส — สามารถลากไปวางบนเฟสที่สร้างเองได้',
                          'Tasks not yet assigned to a phase'
                        )}
                      </p>
                    </div>
                    <span className="rounded-xl bg-[#EEF2FF] px-3 py-1 text-xs font-bold text-[#4258E8]">
                      {tr(lang, `เสร็จ ${doneCount}/${unassigned.length}`, `Done ${doneCount}/${unassigned.length}`)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {unassigned.map(renderTaskCard)}
                  </div>
                </div>
              );
            })()}
        </div>
      ) : viewMode === 'gantt' ? (
        <GanttChart
          lang={lang}
          phases={phases.filter((p) => phaseFilter === 'all' || p.id === phaseFilter)}
          tasks={filteredTasks}
          highlightedTaskId={highlightedTaskId}
          onEditTask={openEditModal}
          onUpdateTask={onUpdateTask}
        />
      ) : viewMode === 'calendar' ? (
        <TaskCalendarView
          lang={lang}
          phases={phases}
          tasks={filteredTasks}
          onEditTask={openEditModal}
          onQuickAddForDate={handleQuickAddForDate}
        />
      ) : viewMode === 'owner' ? (
        <TaskWorkloadView
          lang={lang}
          phases={phases}
          tasks={filteredTasks}
          onEditTask={openEditModal}
          onUpdateTask={onUpdateTask}
        />
      ) : (
        <TaskPriorityMatrixView
          lang={lang}
          phases={phases}
          tasks={filteredTasks}
          onEditTask={openEditModal}
          onUpdateTask={onUpdateTask}
        />
      )}

      {/* Right-Side Slide-Over Task Detail Drawer */}
      {editingTask && (
        <>
          <div
            onClick={() => setEditingTask(null)}
            className="fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px] transition-opacity"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={tr(lang, 'รายละเอียดงาน', 'Task Details')}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[540px] flex-col border-l border-[#ECEAF6] bg-white shadow-2xl"
          >
            {/* Top Action Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-[#ECEAF6] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const nextStatus: TaskStatus =
                      editForm.status === 'done' ? 'in_progress' : 'done';
                    setEditForm((prev) => ({ ...prev, status: nextStatus }));
                    await onUpdateTask({
                      id: editingTask.id,
                      status: nextStatus,
                      actor: myName || 'Team',
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    editForm.status === 'done'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'border-[#E2DFEE] bg-white text-[#232240] hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-700'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      editForm.status === 'done'
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-300 text-slate-400'
                    }`}
                  >
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  {editForm.status === 'done'
                    ? tr(lang, 'เสร็จสิ้นแล้ว', 'Completed')
                    : tr(lang, 'ทำเครื่องหมายว่าเสร็จสิ้น', 'Mark complete')}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const nextMs = !editForm.isMilestone;
                    setEditForm((prev) => ({ ...prev, isMilestone: nextMs }));
                    await onUpdateTask({
                      id: editingTask.id,
                      isMilestone: nextMs,
                      actor: myName || 'Team',
                    });
                  }}
                  title={tr(lang, 'ตั้งเป็นจุดหมายสำคัญ (Milestone)', 'Toggle Milestone')}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    editForm.isMilestone
                      ? 'border-amber-400 bg-amber-50 text-amber-700'
                      : 'border-[#E2DFEE] bg-white text-slate-500 hover:border-amber-400 hover:text-amber-700'
                  }`}
                >
                  <Diamond
                    className={`h-3.5 w-3.5 ${
                      editForm.isMilestone ? 'fill-amber-400 text-amber-500' : ''
                    }`}
                  />
                  Milestone
                </button>
              </div>

              <div className="flex items-center gap-1">
                {onDuplicateTask && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onDuplicateTask(editingTask.id);
                      setEditingTask(null);
                    }}
                    title={tr(lang, 'คัดลอกงานนี้พร้อม Sub-tasks', 'Duplicate task')}
                    className="rounded-xl p-2 text-slate-400 hover:bg-[#F5F4FB] hover:text-[var(--theme-sidebar)] transition"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteTask(editingTask.id);
                    setEditingTask(null);
                  }}
                  title={tr(lang, 'ลบงานนี้', 'Delete task')}
                  className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  title={tr(lang, 'ปิดหน้าต่าง (Esc)', 'Close (Esc)')}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Detail Content */}
            <form
              id="task-detail-drawer-form"
              onSubmit={(e) => void handleSaveEdit(e)}
              className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs"
            >
              {/* Editable Large Title */}
              <div>
                <input
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  placeholder={tr(lang, 'ชื่องาน...', 'Task title...')}
                  className={`w-full rounded-xl border border-transparent bg-transparent px-2 py-1.5 text-lg font-bold leading-snug transition hover:border-slate-200 hover:bg-[#FAF9FF] focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none ${
                    editForm.status === 'done'
                      ? 'line-through text-slate-400'
                      : 'text-[#232240]'
                  }`}
                />
              </div>

              {/* 2-Column Property Grid */}
              <div className="divide-y divide-[#F3F1FA] rounded-2xl border border-[#ECEAF6] bg-[#FCFBFD] px-3.5">
                {/* Owner */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'เจ้าของงาน (Owner)', 'Owner')}
                  </label>
                  <div className="col-span-8">
                    <input
                      list="pm-team-owners"
                      value={editForm.owner}
                      onChange={(e) => setEditForm({ ...editForm, owner: e.target.value })}
                      placeholder={tr(lang, 'ระบุชื่อ Owner...', 'Assign owner...')}
                      className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs font-medium text-[#232240] hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* Assignee */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'ผู้รับผิดชอบ (Assignee)', 'Assignee')}
                  </label>
                  <div className="col-span-8">
                    <input
                      list="pm-team-owners"
                      value={editForm.assignee}
                      onChange={(e) => setEditForm({ ...editForm, assignee: e.target.value })}
                      placeholder={tr(lang, 'ระบุผู้ปฏิบัติงาน / ทีม...', 'Assign collaborator...')}
                      className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs font-medium text-[#232240] hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* Section / Phase */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'เฟส (Section)', 'Section / Phase')}
                  </label>
                  <div className="col-span-8 flex items-center gap-1.5">
                    <select
                      value={editForm.phase}
                      onChange={(e) => {
                        if (e.target.value === ADD_CUSTOM_PHASE_VALUE) {
                          setInlinePhaseTarget('edit');
                          setInlinePhaseName('');
                          return;
                        }
                        setEditForm({ ...editForm, phase: e.target.value as ProjectPhase });
                      }}
                      className="w-full min-w-0 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-[#232240] focus:border-[var(--theme-sidebar)] focus:outline-none"
                    >
                      <option value="">{tr(lang, '— ยังไม่ระบุเฟส —', '— No Phase —')}</option>
                      {phases.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.shortLabel}
                        </option>
                      ))}
                      {editForm.phase && !phases.some((p) => p.id === editForm.phase) && (
                        <option value={editForm.phase}>{editForm.phase}</option>
                      )}
                      <option value={ADD_CUSTOM_PHASE_VALUE}>
                        {tr(lang, '+ เพิ่มเฟสใหม่...', '+ Add custom phase...')}
                      </option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setInlinePhaseTarget((prev) => (prev === 'edit' ? null : 'edit'));
                        setInlinePhaseName('');
                      }}
                      title={tr(lang, 'เพิ่มเฟสใหม่', 'Add custom phase')}
                      className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {inlinePhaseTarget === 'edit' && (
                  <div className="flex flex-wrap items-center gap-2 py-2.5">
                    <input
                      autoFocus
                      value={inlinePhaseName}
                      onChange={(e) => setInlinePhaseName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateInlinePhase();
                        } else if (e.key === 'Escape') {
                          setInlinePhaseTarget(null);
                        }
                      }}
                      placeholder={tr(lang, 'พิมพ์ชื่อเฟสใหม่...', 'New section/phase name...')}
                      className="flex-1 min-w-[140px] rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingInlinePhase || !inlinePhaseName.trim()}
                      onClick={() => void handleCreateInlinePhase()}
                      className="theme-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                    >
                      {savingInlinePhase
                        ? tr(lang, 'กำลังเพิ่ม...', 'Adding...')
                        : tr(lang, 'เพิ่ม', 'Add')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlinePhaseTarget(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-50"
                    >
                      {tr(lang, 'ยกเลิก', 'Cancel')}
                    </button>
                  </div>
                )}

                {/* Status */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'สถานะ (Status)', 'Status')}
                  </label>
                  <div className="col-span-8">
                    <select
                      value={editForm.status}
                      onChange={(e) =>
                        setEditForm({ ...editForm, status: e.target.value as TaskStatus })
                      }
                      className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-[#232240] focus:border-[var(--theme-sidebar)] focus:outline-none"
                    >
                      <option value="todo">{statusLabel('todo', lang)}</option>
                      <option value="pending">{statusLabel('pending', lang)}</option>
                      <option value="in_progress">{statusLabel('in_progress', lang)}</option>
                      <option value="hold">{statusLabel('hold', lang)}</option>
                      <option value="done">{statusLabel('done', lang)}</option>
                    </select>
                  </div>
                </div>

                {/* Priority */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'ความสำคัญ', 'Priority')}
                  </label>
                  <div className="col-span-8">
                    <select
                      value={editForm.priority}
                      onChange={(e) =>
                        setEditForm({ ...editForm, priority: e.target.value as TaskPriority })
                      }
                      className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-[#232240] focus:border-[var(--theme-sidebar)] focus:outline-none"
                    >
                      <option value="critical">{priorityLabel('critical', lang)}</option>
                      <option value="high">{priorityLabel('high', lang)}</option>
                      <option value="medium">{priorityLabel('medium', lang)}</option>
                      <option value="low">{priorityLabel('low', lang)}</option>
                    </select>
                  </div>
                </div>

                {/* Schedule: Start Date -> Due Date */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'กำหนดเวลา', 'Schedule')}
                  </label>
                  <div className="col-span-8 grid grid-cols-2 gap-2">
                    <div>
                      <span className="mb-0.5 block text-[10px] text-slate-400">
                        {tr(lang, 'วันที่เริ่ม', 'Start')}
                      </span>
                      <input
                        type="date"
                        value={editForm.startDate}
                        onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                        className="w-full rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[11.5px] text-[#232240] focus:border-[var(--theme-sidebar)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <span className="mb-0.5 block text-[10px] text-slate-400">
                        {tr(lang, 'กำหนดส่ง', 'Due')}
                      </span>
                      <input
                        type="date"
                        value={editForm.dueDate}
                        onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })}
                        className="w-full rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[11.5px] text-[#232240] focus:border-[var(--theme-sidebar)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Tags */}
                <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                  <label className="col-span-4 text-[11.5px] font-medium text-slate-400">
                    {tr(lang, 'แท็ก (Tags)', 'Tags')}
                  </label>
                  <div className="col-span-8">
                    <input
                      value={editForm.tags}
                      onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })}
                      placeholder={tr(lang, 'เช่น สำคัญ, ส่งมอบ (คั่นด้วยจุลภาค)', 'e.g. Priority, Delivery')}
                      className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs text-[#232240] hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* Dependencies (Blocked by / Waiting on) */}
                <div className="grid grid-cols-12 items-start gap-2 py-2.5">
                  <label className="col-span-4 pt-1 text-[11.5px] font-medium text-slate-400 inline-flex items-center gap-1">
                    <Link2 className="h-3.5 w-3.5" />
                    {tr(lang, 'รองานอื่น', 'Dependencies')}
                  </label>
                  <div className="col-span-8 space-y-1.5">
                    {editForm.dependsOn.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {editForm.dependsOn.map((depId) => {
                          const dep = tasks.find((t) => t.id === depId);
                          if (!dep) return null;
                          const isDone = dep.status === 'done';
                          return (
                            <span
                              key={depId}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                                isDone
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-rose-200 bg-rose-50 text-rose-700'
                              }`}
                            >
                              {isDone ? (
                                <Check className="h-2.5 w-2.5" />
                              ) : (
                                <Lock className="h-2.5 w-2.5" />
                              )}
                              <span className="max-w-[160px] truncate">{dep.title}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditForm((prev) => ({
                                    ...prev,
                                    dependsOn: prev.dependsOn.filter((id) => id !== depId),
                                  }))
                                }
                                className="hover:text-rose-900"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val || editForm.dependsOn.includes(val)) return;
                        setEditForm((prev) => ({
                          ...prev,
                          dependsOn: [...prev.dependsOn, val],
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-[11.5px] text-slate-600 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    >
                      <option value="">
                        {tr(lang, '+ เลือกงานที่ต้องทำเสร็จก่อน...', '+ Add blocking task...')}
                      </option>
                      {tasks
                        .filter(
                          (t) => t.id !== editingTask.id && !editForm.dependsOn.includes(t.id)
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.status === 'done' ? '✓ ' : '○ '}
                            {t.title}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Project Custom Fields */}
                {customFields.map((cf) => (
                  <div key={cf.id} className="grid grid-cols-12 items-center gap-2 py-2.5">
                    <label className="col-span-4 text-[11.5px] font-medium text-slate-400 truncate">
                      {cf.name}
                      {cf.unit ? ` (${cf.unit})` : ''}
                    </label>
                    <div className="col-span-8">
                      {cf.type === 'select' ? (
                        <select
                          value={editForm.customFields[cf.id] ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              customFields: { ...prev.customFields, [cf.id]: e.target.value },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs text-[#232240] focus:border-[var(--theme-sidebar)] focus:outline-none"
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
                          value={editForm.customFields[cf.id] ?? ''}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              customFields: { ...prev.customFields, [cf.id]: e.target.value },
                            }))
                          }
                          placeholder={cf.type === 'number' ? '0' : '...'}
                          className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs text-[#232240] hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {editForm.startDate && editForm.dueDate && editForm.dueDate < editForm.startDate && (
                <p className="text-[11px] font-medium text-[#EC2873]">
                  * {tr(lang, 'กำหนดส่งอยู่ก่อนวันที่เริ่ม', 'Due date is before start date')}
                </p>
              )}

              {/* Description */}
              <div>
                <label className="mb-1.5 block text-[11.5px] font-semibold text-slate-500">
                  {tr(lang, 'รายละเอียดงาน (Description)', 'Description')}
                </label>
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  placeholder={tr(
                    lang,
                    'เพิ่มรายละเอียด ขั้นตอนการทำงาน หรือเงื่อนไขที่ต้องตรวจสอบ...',
                    'What is this task about? Add context, steps, or notes...'
                  )}
                  className="w-full rounded-2xl border border-[#ECEAF6] bg-[#FCFBFD] px-3.5 py-2.5 text-xs leading-relaxed text-[#232240] focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Sub-tasks Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-600">
                    <ListChecks className="h-4 w-4 text-[var(--theme-sidebar)]" />
                    {tr(lang, 'งานย่อย (Sub-tasks)', 'Subtasks')}
                  </span>
                  <span className="rounded-full bg-[#F5F4FB] px-2.5 py-0.5 text-[11px] font-bold text-[#232240]">
                    {editForm.subtasks.filter((s) => s.isCompleted).length}/{editForm.subtasks.length}
                  </span>
                </div>

                <div className="divide-y divide-[#F3F1FA] rounded-2xl border border-[#ECEAF6] bg-white">
                  {editForm.subtasks.map((st, idx) => (
                    <div
                      key={st.id}
                      className="flex items-center gap-2 px-3 py-2 hover:bg-[#FAF9FF] transition"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setEditForm((prev) => ({
                            ...prev,
                            subtasks: prev.subtasks.map((item, i) =>
                              i === idx ? { ...item, isCompleted: !item.isCompleted } : item
                            ),
                          }))
                        }
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition ${
                          st.isCompleted
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : 'border-slate-300 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </button>
                      <input
                        value={st.title}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            subtasks: prev.subtasks.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item
                            ),
                          }))
                        }
                        className={`flex-1 min-w-0 bg-transparent text-xs focus:outline-none ${
                          st.isCompleted ? 'line-through text-slate-400' : 'text-[#232240]'
                        }`}
                      />
                      <input
                        list="pm-team-owners"
                        value={st.owner}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            subtasks: prev.subtasks.map((item, i) =>
                              i === idx ? { ...item, owner: e.target.value } : item
                            ),
                          }))
                        }
                        placeholder="Owner"
                        className="w-24 shrink-0 rounded-lg border border-transparent bg-[#F8F7FC] px-2 py-1 text-[11px] text-violet-700 placeholder:text-slate-400 hover:border-slate-200 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditForm((prev) => ({
                            ...prev,
                            subtasks: prev.subtasks.filter((_, i) => i !== idx),
                          }))
                        }
                        className="shrink-0 rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}

                  {/* Quick-Add Subtask Row */}
                  <div className="flex items-center gap-2 px-3 py-2 bg-[#FCFBFD] rounded-b-2xl">
                    <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <input
                      value={editModalSubDraft.title}
                      onChange={(e) =>
                        setEditModalSubDraft((prev) => ({ ...prev, title: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSubtaskToEditModal();
                        }
                      }}
                      placeholder={tr(lang, 'เพิ่มงานย่อยใหม่แล้วกด Enter...', 'Add subtask + Enter...')}
                      className="flex-1 min-w-0 bg-transparent text-xs text-[#232240] placeholder:text-slate-400 focus:outline-none"
                    />
                    <input
                      list="pm-team-owners"
                      value={editModalSubDraft.owner}
                      onChange={(e) =>
                        setEditModalSubDraft((prev) => ({ ...prev, owner: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSubtaskToEditModal();
                        }
                      }}
                      placeholder="Owner"
                      className="w-24 shrink-0 rounded-lg border border-slate-200/70 bg-white px-2 py-1 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!editModalSubDraft.title.trim()}
                      onClick={handleAddSubtaskToEditModal}
                      className="theme-btn-primary shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
                    >
                      {tr(lang, 'เพิ่ม', 'Add')}
                    </button>
                  </div>
                </div>
              </div>

              {/* Comments & Activity Feed */}
              <div className="space-y-2.5 border-t border-[#ECEAF6] pt-4">
                <div className="flex items-center justify-between">
                  <div className="inline-flex rounded-full bg-[#F5F4FB] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDrawerFeedTab('comments')}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold transition ${
                        drawerFeedTab === 'comments'
                          ? 'bg-white text-[#232240] shadow-2xs'
                          : 'text-slate-500 hover:text-[#232240]'
                      }`}
                    >
                      <MessageSquare className="h-3 w-3" />
                      {tr(
                        lang,
                        `ความคิดเห็น (${liveEditingTask?.comments?.length ?? 0})`,
                        `Comments (${liveEditingTask?.comments?.length ?? 0})`
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerFeedTab('activity')}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold transition ${
                        drawerFeedTab === 'activity'
                          ? 'bg-white text-[#232240] shadow-2xs'
                          : 'text-slate-500 hover:text-[#232240]'
                      }`}
                    >
                      <Activity className="h-3 w-3" />
                      {tr(
                        lang,
                        `ประวัติ (${liveEditingTask?.activities?.length ?? 0})`,
                        `Activity (${liveEditingTask?.activities?.length ?? 0})`
                      )}
                    </button>
                  </div>
                </div>

                {drawerFeedTab === 'comments' ? (
                  <div className="space-y-2.5">
                    {(liveEditingTask?.comments ?? []).length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E6E2F5] bg-[#FCFBFD] p-3 text-center text-[11px] text-slate-400">
                        {tr(
                          lang,
                          'ยังไม่มีความคิดเห็น — พิมพ์อัปเดตหรือแท็ก @ชื่อ เพื่อแจ้งทีมได้เลย',
                          'No comments yet — post an update or @mention a teammate.'
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {(liveEditingTask?.comments ?? []).map((cmt) => (
                          <div
                            key={cmt.id}
                            className="rounded-xl border border-[#ECEAF6] bg-[#FAF9FF] p-2.5"
                          >
                            <div className="flex items-center justify-between text-[10.5px]">
                              <span className="font-bold text-[#232240]">{cmt.author}</span>
                              <span className="text-slate-400">
                                {new Date(cmt.createdAt).toLocaleString(
                                  lang === 'th' ? 'th-TH' : 'en-US'
                                )}
                              </span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700 leading-relaxed">
                              {cmt.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Quick @mention chips */}
                    {ownerOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-slate-400">@Mention:</span>
                        {ownerOptions.slice(0, 6).map((person) => (
                          <button
                            key={person}
                            type="button"
                            onClick={() =>
                              setCommentText((prev) =>
                                `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${person} `
                              )
                            }
                            className="rounded-full bg-[#F5F4FB] px-2 py-0.5 text-[10px] font-semibold text-[var(--theme-sidebar)] hover:bg-[var(--theme-panel)]"
                          >
                            @{person}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Post Comment Composer */}
                    <div className="rounded-2xl border border-[#E6E2F5] bg-white p-2.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          list="pm-team-owners"
                          value={commentAuthor}
                          onChange={(e) => setCommentAuthor(e.target.value)}
                          placeholder={tr(lang, 'ชื่อผู้คอมเมนต์...', 'Your name...')}
                          className="w-36 rounded-lg border border-slate-200 bg-[#FAF9FF] px-2 py-1 text-[11px] font-medium text-[#232240] focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                        />
                        <input
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handlePostComment();
                            }
                          }}
                          placeholder={tr(
                            lang,
                            'พิมพ์ความคิดเห็นหรือ @ชื่อ แล้วกด Enter...',
                            'Write a comment or @mention + Enter...'
                          )}
                          className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-[#FAF9FF] px-2.5 py-1 text-xs text-[#232240] focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={postingComment || !commentText.trim()}
                          onClick={() => void handlePostComment()}
                          className="theme-btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                        >
                          <Send className="h-3 w-3" />
                          {tr(lang, 'ส่ง', 'Post')}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {(liveEditingTask?.activities ?? []).length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E6E2F5] bg-[#FCFBFD] p-3 text-center text-[11px] text-slate-400">
                        {tr(lang, 'ยังไม่มีประวัติการเปลี่ยนแปลง', 'No activity recorded yet')}
                      </div>
                    ) : (
                      [...(liveEditingTask?.activities ?? [])].reverse().map((act) => (
                        <div
                          key={act.id}
                          className="flex items-start justify-between gap-2 rounded-xl bg-[#FAF9FF] px-3 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-[#232240]">{act.actor}</span>{' '}
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-[#ECEAF6]">
                              {act.action}
                            </span>{' '}
                            {act.detail && (
                              <span className="text-slate-600">{act.detail}</span>
                            )}
                          </div>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {new Date(act.createdAt).toLocaleString(
                              lang === 'th' ? 'th-TH' : 'en-US'
                            )}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </form>

            {/* Sticky Footer */}
            <div className="flex items-center justify-between border-t border-[#ECEAF6] bg-[#FAF9FD] px-5 py-3.5">
              <span className="text-[11px] text-slate-400">
                {tr(lang, 'กด Esc เพื่อปิดแถบรายละเอียด', 'Press Esc to close')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="rounded-full border border-[#E2DFEE] bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {tr(lang, 'ยกเลิก', 'Cancel')}
                </button>
                <button
                  type="submit"
                  form="task-detail-drawer-form"
                  className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold shadow-sm"
                >
                  <Save className="h-3.5 w-3.5" />
                  {tr(lang, 'บันทึกการแก้ไข', 'Save Changes')}
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </div>
  );
};
