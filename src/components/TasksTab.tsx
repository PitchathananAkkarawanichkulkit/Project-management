import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BellRing,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Diamond,
  Download,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Filter,
  FolderOpen,
  FolderPlus,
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
  Paperclip,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Table2,
  Tag,
  Timer,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { getUnresolvedDependencies } from '@shared/automation';
import { formatMinutesAsDuration } from '@shared/integrations';
import { priorityLabel, statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  ApprovalStatus,
  CreateTaskInput,
  CustomFieldDefinition,
  PhaseDefinition,
  ProjectFileItem,
  ProjectPhase,
  SubTask,
  Task,
  TaskAttachment,
  TaskComment,
  TaskPriority,
  TaskStatus,
  TeamMember,
  UpdateTaskInput,
} from '@shared/types';
import { GanttChart } from './GanttChart';
import {
  APPROVAL_BADGE,
  loadSavedViewMode,
  makeSubTaskId,
  PRIORITY_BADGE,
  toggleTagInCsv,
  VIEW_MODE_STORAGE_KEY,
  type TaskViewMode,
} from './tasks/taskConstants';
import { TaskAddForm } from './tasks/TaskAddForm';
import { KanbanBoardView } from './tasks/KanbanBoardView';
import { TaskDetailDrawer } from './tasks/TaskDetailDrawer';
import { ManageCategoriesModal } from './tasks/ManageCategoriesModal';
import {
  TaskCalendarView,
  TaskPriorityMatrixView,
  TaskTableView,
  TaskWorkloadView,
} from './TaskExtraViews';

interface TasksTabProps {
  lang: AppLanguage;
  projectId: string;
  currentPhase: ProjectPhase;
  phases: PhaseDefinition[];
  customCategories?: string[];
  onSaveCustomCategories?: (next: string[]) => Promise<void>;
  onDeleteCategory?: (categoryName: string) => Promise<void>;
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
  onOpenIntegrations?: () => void;
  onNotifyTaskWebhook?: (task: Task) => Promise<void>;
  onExportIcs?: () => void;
  onOpenImportAnalyze: () => void;
  onExportExcel?: () => Promise<void> | void;
}

export const TasksTab: React.FC<TasksTabProps> = ({
  lang,
  projectId,
  currentPhase,
  phases,
  customCategories = [],
  onSaveCustomCategories,
  onDeleteCategory,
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
  onOpenIntegrations,
  onNotifyTaskWebhook,
  onExportIcs,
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
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all' | 'overdue'>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');

  // Kanban Board grouping (by Status, Priority, or Category/Tag)
  const [boardGroupBy, setBoardGroupBy] = useState<'status' | 'priority' | 'category'>('status');
  const [localCustomCategories, setLocalCustomCategories] = useState<string[]>([]);
  const persistedCategories = onSaveCustomCategories ? customCategories : localCustomCategories;
  const handlePersistAddCategory = async (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    if (persistedCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) return;
    const next = [clean, ...persistedCategories];
    if (onSaveCustomCategories) {
      await onSaveCustomCategories(next);
    } else {
      setLocalCustomCategories(next);
    }
  };
  const [showNewBoardCat, setShowNewBoardCat] = useState(false);
  const [newBoardCatName, setNewBoardCatName] = useState('');
  const [showManageCategoriesModal, setShowManageCategoriesModal] = useState(false);

  // Kanban quick inline add per column
  const [quickAddCol, setQuickAddCol] = useState<string | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState('');
  const [savingQuickAdd, setSavingQuickAdd] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [inlinePhaseTarget, setInlinePhaseTarget] = useState<'new' | 'edit' | null>(null);
  const [inlinePhaseName, setInlinePhaseName] = useState('');
  const [savingInlinePhase, setSavingInlinePhase] = useState(false);

  // Drag & Drop state (Kanban columns & Roadmap phase sections)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverBoardCol, setDragOverBoardCol] = useState<string | null>(null);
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

  // Approval Note, Attachments Draft & Live Timer Tick inside Detail Drawer
  const [approvalNoteDraft, setApprovalNoteDraft] = useState('');
  const [attachLinkName, setAttachLinkName] = useState('');
  const [attachLinkUrl, setAttachLinkUrl] = useState('');
  const [attachError, setAttachError] = useState<string | null>(null);
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [vaultPickerFiles, setVaultPickerFiles] = useState<ProjectFileItem[]>([]);
  const [loadingVaultPicker, setLoadingVaultPicker] = useState(false);
  const [timerNowMs, setTimerNowMs] = useState<number>(() => Date.now());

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
    estimatedHours: 0,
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
    { id: 'in_progress', label: statusLabel('in_progress', lang), dotColor: 'text-[var(--theme-accent)]', icon: Clock },
    { id: 'hold', label: statusLabel('hold', lang), dotColor: 'text-[#E11D48]', icon: PauseCircle },
    { id: 'done', label: statusLabel('done', lang), dotColor: 'text-emerald-500', icon: CheckCircle2 },
  ];

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setEditModalSubDraft({ title: '', owner: '' });
    setCommentText('');
    setCommentAuthor((prev) => prev || myName || '');
    setApprovalNoteDraft(task.approvalNote || '');
    setAttachLinkName('');
    setAttachLinkUrl('');
    setAttachError(null);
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
      estimatedHours: Number(task.estimatedHours ?? 0),
      subtasks: (task.subtasks ?? []).map((st) => ({ ...st })),
      tags: task.tags.join(', '),
    });
  };

  // Keep live editingTask synchronized with latest tasks array (e.g. comments/activities/timer/attachments)
  const liveEditingTask = useMemo(
    () => (editingTask ? tasks.find((t) => t.id === editingTask.id) ?? editingTask : null),
    [editingTask, tasks]
  );

  // Live 1-second timer tick when the active drawer task has a running timer
  useEffect(() => {
    if (!liveEditingTask?.timerStartedAt) return;
    setTimerNowMs(Date.now());
    const id = window.setInterval(() => setTimerNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [liveEditingTask?.timerStartedAt]);

  const handleToggleTimer = async (task: Task) => {
    const actor = myName || 'Team';
    if (task.timerStartedAt) {
      const startedMs = new Date(task.timerStartedAt).getTime();
      const elapsedMins = Number.isNaN(startedMs)
        ? 1
        : Math.max(1, Math.round((Date.now() - startedMs) / 60000));
      await onUpdateTask({
        id: task.id,
        loggedMinutes: (task.loggedMinutes ?? 0) + elapsedMins,
        timerStartedAt: '',
        actor,
      });
    } else {
      await onUpdateTask({
        id: task.id,
        timerStartedAt: new Date().toISOString(),
        actor,
      });
    }
  };

  const handleLogQuickMinutes = async (task: Task, deltaMinutes: number) => {
    const nextMins = Math.max(0, (task.loggedMinutes ?? 0) + deltaMinutes);
    await onUpdateTask({
      id: task.id,
      loggedMinutes: nextMins,
      actor: myName || 'Team',
    });
  };

  const handleSetApprovalDecision = async (task: Task, nextApproval: ApprovalStatus) => {
    const actor = myName || 'Team';
    await onUpdateTask({
      id: task.id,
      approvalStatus: nextApproval,
      approvalBy: nextApproval === 'none' ? '' : actor,
      approvalAt: nextApproval === 'none' ? '' : new Date().toISOString(),
      approvalNote: nextApproval === 'none' ? '' : approvalNoteDraft.trim(),
      actor,
    });
  };

  const handleAddAttachmentLink = async () => {
    if (!liveEditingTask) return;
    const rawUrl = attachLinkUrl.trim();
    if (!rawUrl) return;
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const name = attachLinkName.trim() || normalizedUrl.replace(/^https?:\/\//i, '').slice(0, 48);
    const nextAtt: TaskAttachment = {
      id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      kind: 'link',
      url: normalizedUrl,
      addedBy: myName || 'Team',
      createdAt: new Date().toISOString(),
    };
    setAttachLinkName('');
    setAttachLinkUrl('');
    setAttachError(null);
    await onUpdateTask({
      id: liveEditingTask.id,
      attachments: [...(liveEditingTask.attachments ?? []), nextAtt],
      actor: myName || 'Team',
    });
  };

  const handleUploadAttachmentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !liveEditingTask) return;
    const maxBytes = 1.5 * 1024 * 1024; // 1.5 MB safe cap for SQLite/localStorage
    if (file.size > maxBytes) {
      setAttachError(
        tr(
          lang,
          'ไฟล์ขนาดใหญ่เกิน 1.5 MB — แนะนำอัปโหลดขึ้น Google Drive/OneDrive แล้วแนบเป็นลิงก์แทนครับ',
          'File exceeds 1.5 MB — please upload to Google Drive/OneDrive and attach as a link instead.'
        )
      );
      return;
    }
    setAttachError(null);
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
    const nextAtt: TaskAttachment = {
      id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      kind: 'file',
      url: dataUrl,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      addedBy: myName || 'Team',
      createdAt: new Date().toISOString(),
    };
    await onUpdateTask({
      id: liveEditingTask.id,
      attachments: [...(liveEditingTask.attachments ?? []), nextAtt],
      actor: myName || 'Team',
    });
  };

  const handleRemoveAttachment = async (attId: string) => {
    if (!liveEditingTask) return;
    await onUpdateTask({
      id: liveEditingTask.id,
      attachments: (liveEditingTask.attachments ?? []).filter((a) => a.id !== attId),
      actor: myName || 'Team',
    });
  };

  const handleOpenVaultPicker = async () => {
    if (showVaultPicker) {
      setShowVaultPicker(false);
      return;
    }
    setShowVaultPicker(true);
    if (!window.voxpilot.files) return;
    setLoadingVaultPicker(true);
    try {
      const list = await window.voxpilot.files.list(projectId);
      setVaultPickerFiles(list);
    } catch {
      setVaultPickerFiles([]);
    } finally {
      setLoadingVaultPicker(false);
    }
  };

  const handleAttachFromVault = async (file: ProjectFileItem) => {
    if (!liveEditingTask) return;
    const url = file.externalUrl || `/api/files/${encodeURIComponent(file.id)}/download`;
    const already = (liveEditingTask.attachments ?? []).some((a) => a.url === url);
    if (already) {
      setShowVaultPicker(false);
      return;
    }
    const nextAtt: TaskAttachment = {
      id: `att_vault_${file.id}`,
      name: file.fileName,
      kind: 'link',
      url,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      addedBy: myName || file.uploadedBy || 'Team',
      createdAt: new Date().toISOString(),
    };
    setAttachError(null);
    await onUpdateTask({
      id: liveEditingTask.id,
      attachments: [...(liveEditingTask.attachments ?? []), nextAtt],
      actor: myName || 'Team',
    });
    setShowVaultPicker(false);
  };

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
    if (editForm.status === 'done') {
      const unresolved = getUnresolvedDependencies(
        editForm.dependsOn,
        tasks,
        editingTask.id
      );
      if (unresolved.length > 0) {
        await onUpdateTask({
          id: editingTask.id,
          status: 'done',
          dependsOn: editForm.dependsOn,
          actor: myName || 'Team',
        });
        return;
      }
    }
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
      estimatedHours: Math.max(0, Number(editForm.estimatedHours) || 0),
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

  const categoryOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of persistedCategories) {
      const clean = c.trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    }
    for (const t of tasks) {
      for (const rawTag of t.tags ?? []) {
        const clean = rawTag.trim();
        if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [tasks, persistedCategories]);

  const handlePersistDeleteCategory = async (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (onDeleteCategory) {
      await onDeleteCategory(clean);
    } else {
      const next = persistedCategories.filter((c) => c.toLowerCase() !== lower);
      if (onSaveCustomCategories) {
        await onSaveCustomCategories(next);
      } else {
        setLocalCustomCategories(next);
      }
      const affected = tasks.filter((t) =>
        (t.tags ?? []).some((tag) => tag.trim().toLowerCase() === lower)
      );
      for (const t of affected) {
        await onUpdateTask({
          id: t.id,
          tags: (t.tags ?? []).filter((tag) => tag.trim().toLowerCase() !== lower),
        });
      }
    }
    if (categoryFilter.toLowerCase() === lower) {
      setCategoryFilter('all');
    }
  };

  const suggestedCategories = useMemo(() => {
    if (categoryOptions.length > 0) return categoryOptions.slice(0, 10);
    return lang === 'en'
      ? ['Documentation', 'Development', 'Testing / UAT', 'Coordination', 'Delivery']
      : ['เอกสาร/TOR', 'พัฒนา/ติดตั้ง', 'ทดสอบ UAT', 'ประสานงาน', 'ส่งมอบงาน'];
  }, [categoryOptions, lang]);

  const hasActiveFilters =
    phaseFilter !== 'all' ||
    categoryFilter !== 'all' ||
    ownerFilter !== 'all' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all';

  const resetAllFilters = () => {
    setPhaseFilter('all');
    setCategoryFilter('all');
    setOwnerFilter('all');
    setStatusFilter('all');
    setPriorityFilter('all');
  };

  const handleQuickAddBoardTask = async (
    payloadBuilder: (title: string) => Partial<CreateTaskInput>
  ) => {
    const title = quickAddTitle.trim();
    if (!title || savingQuickAdd) return;
    setSavingQuickAdd(true);
    try {
      const extra = payloadBuilder(title);
      await onCreateTask({
        projectId,
        title,
        phase: extra.phase ?? (phaseFilter !== 'all' ? phaseFilter : currentPhase),
        status:
          extra.status ??
          (statusFilter !== 'all' && statusFilter !== 'overdue' ? statusFilter : 'todo'),
        priority: extra.priority ?? (priorityFilter !== 'all' ? priorityFilter : 'medium'),
        owner:
          extra.owner ??
          (ownerFilter !== 'all' && ownerFilter !== '__unassigned__' ? ownerFilter : ''),
        tags:
          extra.tags ??
          (categoryFilter !== 'all' && categoryFilter !== '__uncategorized__'
            ? [categoryFilter]
            : []),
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
      if (categoryFilter === '__uncategorized__') {
        if ((t.tags ?? []).some((tag) => tag.trim().length > 0)) return false;
      } else if (categoryFilter !== 'all') {
        const catLower = categoryFilter.toLowerCase();
        if (!(t.tags ?? []).some((tag) => tag.trim().toLowerCase() === catLower)) return false;
      }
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
    const attachmentCount = task.attachments?.length ?? 0;
    const approvalMeta =
      task.approvalStatus && task.approvalStatus !== 'none'
        ? APPROVAL_BADGE[task.approvalStatus]
        : null;
    const hasTimeInfo =
      (task.loggedMinutes ?? 0) > 0 ||
      (task.estimatedHours ?? 0) > 0 ||
      Boolean(task.timerStartedAt);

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
          setDragOverBoardCol(null);
          setDragOverPhase(null);
        }}
        className={`cursor-grab active:cursor-grabbing rounded-2xl border p-3 transition ${
          isDragging
            ? 'opacity-45 scale-[0.98] border-[var(--theme-accent)] bg-[var(--theme-panel)] ring-2 ring-[var(--theme-accent)]/40'
            : isHighlighted
            ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)] ring-2 ring-[var(--theme-accent)]/25'
            : isOverdue
            ? 'border-rose-200/80 bg-rose-50/50 shadow-sm hover:shadow-md'
            : 'border-slate-200/90 bg-white shadow-xs hover:border-[var(--theme-accent)]/40 hover:shadow-md'
        }`}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <span
              title={tr(lang, 'ลากเพื่อย้ายคอลัมน์', 'Drag to move column')}
              className="text-slate-300 hover:text-[var(--theme-accent)] -ml-0.5"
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
            {approvalMeta && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${approvalMeta.cls}`}
              >
                <ShieldCheck className="h-2.5 w-2.5" />
                {lang === 'en' ? approvalMeta.labelEn : approvalMeta.labelTh}
              </span>
            )}
            {unresolvedDeps.length > 0 && (
              <span
                title={`${tr(
                  lang,
                  'ปิดงานไม่ได้จนกว่างานต่อไปนี้จะเสร็จ: ',
                  'Blocked from Done until finished: '
                )}${unresolvedDeps.map((d) => d.title).join(', ')}`}
                className="inline-flex items-center gap-0.5 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600"
              >
                <Lock className="h-2.5 w-2.5" />
                {tr(lang, `รอ ${unresolvedDeps.length} งาน`, `Waiting ${unresolvedDeps.length}`)}
              </span>
            )}
            {isOverdue && (
              <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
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
                className="rounded-md p-1 text-slate-400 hover:bg-[var(--theme-panel)] hover:text-[var(--theme-accent)] transition"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={() => openEditModal(task)}
              title={tr(lang, 'แก้ไขงานนี้', 'Edit task')}
              className="rounded-md p-1 text-slate-400 hover:bg-[var(--theme-panel)] hover:text-[var(--theme-accent)] transition"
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
                : 'text-[#1B223C] hover:text-[var(--theme-accent)]'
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
              className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-[var(--theme-accent)]"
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
          {attachmentCount > 0 && (
            <button
              type="button"
              onClick={() => openEditModal(task)}
              className="inline-flex items-center gap-0.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-100"
            >
              <Paperclip className="h-2.5 w-2.5" />
              {attachmentCount}
            </button>
          )}
          {hasTimeInfo && (
            <button
              type="button"
              onClick={() => openEditModal(task)}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                task.timerStartedAt
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Timer className={`h-2.5 w-2.5 ${task.timerStartedAt ? 'animate-pulse text-emerald-500' : ''}`} />
              {formatMinutesAsDuration(task.loggedMinutes ?? 0)}
              {(task.estimatedHours ?? 0) > 0 ? ` / ${task.estimatedHours}h` : ''}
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
            className="flex w-full items-center justify-between gap-1.5 text-[10.5px] font-semibold text-[#5C6682] hover:text-[var(--theme-accent)]"
          >
            <span className="inline-flex items-center gap-1">
              {isSubExpanded ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <ListChecks className="h-3 w-3 text-[var(--theme-accent)]" />
              {subtasks.length > 0
                ? `${tr(lang, 'งานย่อย', 'Sub-tasks')} ${doneSubs}/${subtasks.length}`
                : tr(lang, '+ เพิ่มงานย่อย (Sub-task)', '+ Add Sub-task')}
            </span>
            {subtasks.length > 0 && (
              <span className="text-[10px] font-bold text-[var(--theme-accent)]">{subPct}%</span>
            )}
          </button>

          {subtasks.length > 0 && (
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#E6ECFA]">
              <div
                className="h-full rounded-full bg-[var(--theme-accent)] transition-all"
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
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-[var(--theme-accent)] focus:outline-none"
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
                    className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] text-slate-700 focus:border-[var(--theme-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!cardDraft.title.trim()}
                    onClick={() => void handleQuickAddCardSubtask(task)}
                    className="shrink-0 rounded-lg bg-[var(--theme-accent)] px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-[var(--theme-sidebar)] disabled:opacity-40"
                  >
                    + {tr(lang, 'เพิ่ม', 'Add')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Dates Box */}
        <div className="mt-2 space-y-1 rounded-xl bg-[#F8FAFC] px-2 py-1.5 border border-slate-100">
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className="inline-flex items-center gap-1 shrink-0 font-semibold text-slate-500">
              <Calendar className="h-3 w-3 text-[var(--theme-accent)]" />
              {tr(lang, 'เริ่ม', 'Start')}
            </span>
            <input
              type="date"
              aria-label={tr(lang, 'วันที่เริ่ม', 'Start Date')}
              title={tr(lang, 'วันที่เริ่ม (Start Date)', 'Start Date')}
              value={task.startDate || ''}
              onChange={(e) => void onUpdateTask({ id: task.id, startDate: e.target.value })}
              className="min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-[10.5px] text-slate-600 hover:border-slate-200 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span
              className={`inline-flex items-center gap-1 shrink-0 font-semibold ${
                isOverdue ? 'text-[#E11D48]' : isDueSoon ? 'text-amber-600' : 'text-slate-500'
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
              className={`min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-[10.5px] hover:border-slate-200 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none ${
                isOverdue ? 'font-semibold text-[#E11D48]' : 'text-slate-600'
              }`}
            />
          </div>
          {isDateRangeInvalid && (
            <div className="text-[10px] font-medium text-[#E11D48]">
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
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-1.5 py-1 text-[10.5px] font-medium text-slate-700 focus:border-[var(--theme-accent)] focus:outline-none"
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
          <h1 className="text-[28px] font-semibold tracking-tight text-slate-900 leading-tight">
            {tr(lang, 'จัดการงาน & มุมมองโปรเจ็ค', 'Tasks & Workspace')}
          </h1>
        </div>
      </div>

      {/* Toolbar + Multi-Filter Bar */}
      <div className="soft-card space-y-3 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1">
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
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'theme-btn-primary shadow-2xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onExportIcs && (
              <button
                type="button"
                onClick={onExportIcs}
                title={tr(lang, 'ส่งออกปฏิทิน .ics (Google Calendar / Outlook)', 'Export Calendar .ics')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-slate-500" />
                .ics
              </button>
            )}
            {onOpenIntegrations && (
              <button
                type="button"
                onClick={onOpenIntegrations}
                title={tr(lang, 'แจ้งเตือนเข้ากลุ่มแชททีม (Teams / Slack / LINE)', 'Team Chat Webhook & Integrations')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition"
              >
                <BellRing className="h-3.5 w-3.5 text-slate-500" />
                {tr(lang, 'แจ้งแชททีม', 'Notify Chat')}
              </button>
            )}
            {onExportExcel && (
              <button
                type="button"
                onClick={() => void onExportExcel()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {tr(lang, 'Export Excel', 'Export Excel')}
              </button>
            )}
            <button
              onClick={onOpenImportAnalyze}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-slate-300 hover:bg-slate-50 transition"
            >
              <FileUp className="h-3.5 w-3.5 text-slate-500" />
              {tr(lang, 'นำเข้าเอกสาร', 'Import')}
            </button>
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-2xs"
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
            className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-slate-900 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-slate-900 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
          >
            <option value="all">
              {tr(
                lang,
                `ทุกหมวดหมู่${categoryOptions.length ? ` (${categoryOptions.length})` : ''}`,
                `All Categories${categoryOptions.length ? ` (${categoryOptions.length})` : ''}`
              )}
            </option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                #{cat}
              </option>
            ))}
            <option value="__uncategorized__">
              {tr(lang, 'ยังไม่ระบุหมวดหมู่', 'Uncategorized')}
            </option>
          </select>

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-slate-900 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-slate-900 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-slate-900 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] transition"
          >
            <Layers className="h-3 w-3" />
            {tr(lang, 'จัดการเฟส', 'Phases')}
          </button>

          <button
            type="button"
            onClick={() => setShowManageCategoriesModal(true)}
            title={tr(lang, 'เพิ่มหรือลบหมวดหมู่งาน', 'Add or remove task categories')}
            className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] transition"
          >
            <Tag className="h-3 w-3" />
            {tr(
              lang,
              `จัดการหมวดหมู่${categoryOptions.length ? ` (${categoryOptions.length})` : ''}`,
              `Categories${categoryOptions.length ? ` (${categoryOptions.length})` : ''}`
            )}
          </button>

          {onOpenManageCustomFields && (
            <button
              type="button"
              onClick={onOpenManageCustomFields}
              title={tr(lang, 'กำหนดคอลัมน์ข้อมูลเพิ่มเติม เช่น งบประมาณ แผนก', 'Configure custom fields')}
              className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition"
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
        <TaskAddForm
          lang={lang}
          phases={phases}
          suggestedCategories={suggestedCategories}
          newTask={newTask}
          setNewTask={setNewTask}
          newFormSubDraft={newFormSubDraft}
          setNewFormSubDraft={setNewFormSubDraft}
          inlinePhaseTarget={inlinePhaseTarget}
          setInlinePhaseTarget={setInlinePhaseTarget}
          inlinePhaseName={inlinePhaseName}
          setInlinePhaseName={setInlinePhaseName}
          savingInlinePhase={savingInlinePhase}
          onCreateInlinePhase={handleCreateInlinePhase}
          onAddSubtaskToNewForm={handleAddSubtaskToNewForm}
          onSubmit={handleAdd}
          onCancel={() => setShowAddForm(false)}
        />
      )}

      {/* Main Content: 7 Views */}
      {viewMode === 'kanban' ? (
        <KanbanBoardView
          lang={lang}
          statusColumns={statusColumns}
          categoryOptions={categoryOptions}
          allTasks={tasks}
          filteredTasks={filteredTasks}
          draggingTaskId={draggingTaskId}
          setDraggingTaskId={setDraggingTaskId}
          renderTaskCard={renderTaskCard}
          onAddCategory={handlePersistAddCategory}
          onDeleteCategory={handlePersistDeleteCategory}
          onOpenManageCategories={() => setShowManageCategoriesModal(true)}
          onUpdateTask={onUpdateTask}
          onQuickAddBoardTask={handleQuickAddBoardTask}
          quickAddCol={quickAddCol}
          setQuickAddCol={setQuickAddCol}
          quickAddTitle={quickAddTitle}
          setQuickAddTitle={setQuickAddTitle}
          savingQuickAdd={savingQuickAdd}
        />
      ) : viewMode === 'table' ? (
        <TaskTableView
          lang={lang}
          phases={phases}
          customCategories={persistedCategories}
          onAddCustomCategory={handlePersistAddCategory}
          onDeleteCustomCategory={handlePersistDeleteCategory}
          onOpenManageCategories={() => setShowManageCategoriesModal(true)}
          customFields={customFields}
          tasks={filteredTasks}
          highlightedTaskId={highlightedTaskId}
          onEditTask={openEditModal}
          onOpenManagePhases={onOpenManagePhases}
          onUpdateTask={onUpdateTask}
          onDuplicateTask={onDuplicateTask}
          onDeleteTask={onDeleteTask}
          onQuickCreateTask={async (payload) => {
            await onCreateTask({
              projectId,
              title: payload.title,
              phase:
                payload.phase !== undefined
                  ? payload.phase
                  : phaseFilter !== 'all'
                  ? phaseFilter
                  : currentPhase,
              status:
                payload.status ??
                (statusFilter !== 'all' && statusFilter !== 'overdue'
                  ? statusFilter
                  : 'todo'),
              priority:
                payload.priority ?? (priorityFilter !== 'all' ? priorityFilter : 'medium'),
              owner:
                payload.owner !== undefined
                  ? payload.owner
                  : ownerFilter !== 'all' && ownerFilter !== '__unassigned__'
                  ? ownerFilter
                  : '',
              tags:
                payload.tags !== undefined
                  ? payload.tags
                  : categoryFilter !== 'all' && categoryFilter !== '__uncategorized__'
                  ? [categoryFilter]
                  : [],
            });
          }}
        />
      ) : viewMode === 'roadmap' ? (
        <div className="space-y-4">
          {phases.length === 0 && (
            <div className="soft-card flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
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
                    ? 'border-2 border-dashed border-[var(--theme-accent)] bg-[var(--theme-panel)]/90 ring-2 ring-[var(--theme-accent)]/20'
                    : ''
                }`}
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#1B223C]">{phase.label}</h3>
                    <p className="text-xs text-slate-400">{phase.description}</p>
                  </div>
                  <span className="rounded-xl bg-[var(--theme-panel)] px-3 py-1 text-xs font-bold text-[var(--theme-accent)]">
                    {tr(lang, `เสร็จ ${doneCount}/${pTasks.length}`, `Done ${doneCount}/${pTasks.length}`)}
                  </span>
                </div>
                {pTasks.length === 0 ? (
                  <p className={`text-xs ${isOver ? 'font-semibold text-[var(--theme-accent)]' : 'text-slate-400'}`}>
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
                    <span className="rounded-xl bg-[var(--theme-panel)] px-3 py-1 text-xs font-bold text-[var(--theme-accent)]">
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
      {showManageCategoriesModal && (
        <ManageCategoriesModal
          lang={lang}
          categories={categoryOptions}
          tasks={tasks}
          onClose={() => setShowManageCategoriesModal(false)}
          onAddCategory={handlePersistAddCategory}
          onDeleteCategory={handlePersistDeleteCategory}
        />
      )}

      {editingTask && (
        <TaskDetailDrawer
          lang={lang}
          editingTask={editingTask}
          liveEditingTask={liveEditingTask}
          editForm={editForm}
          setEditForm={setEditForm}
          phases={phases}
          customFields={customFields}
          tasks={tasks}
          teamMembers={teamMembers}
          ownerOptions={ownerOptions}
          suggestedCategories={suggestedCategories}
          myName={myName}
          inlinePhaseTarget={inlinePhaseTarget}
          setInlinePhaseTarget={setInlinePhaseTarget}
          inlinePhaseName={inlinePhaseName}
          setInlinePhaseName={setInlinePhaseName}
          savingInlinePhase={savingInlinePhase}
          onCreateInlinePhase={handleCreateInlinePhase}
          approvalNoteDraft={approvalNoteDraft}
          setApprovalNoteDraft={setApprovalNoteDraft}
          attachLinkName={attachLinkName}
          setAttachLinkName={setAttachLinkName}
          attachLinkUrl={attachLinkUrl}
          setAttachLinkUrl={setAttachLinkUrl}
          attachError={attachError}
          showVaultPicker={showVaultPicker}
          setShowVaultPicker={setShowVaultPicker}
          vaultPickerFiles={vaultPickerFiles}
          loadingVaultPicker={loadingVaultPicker}
          timerNowMs={timerNowMs}
          editModalSubDraft={editModalSubDraft}
          setEditModalSubDraft={setEditModalSubDraft}
          drawerFeedTab={drawerFeedTab}
          setDrawerFeedTab={setDrawerFeedTab}
          commentText={commentText}
          setCommentText={setCommentText}
          commentAuthor={commentAuthor}
          setCommentAuthor={setCommentAuthor}
          postingComment={postingComment}
          onClose={() => setEditingTask(null)}
          onSaveEdit={handleSaveEdit}
          onUpdateTask={onUpdateTask}
          onSetApprovalDecision={handleSetApprovalDecision}
          onDuplicateTask={onDuplicateTask}
          onDeleteTask={onDeleteTask}
          onNotifyTaskWebhook={onNotifyTaskWebhook}
          onToggleTimer={handleToggleTimer}
          onLogQuickMinutes={handleLogQuickMinutes}
          onUploadAttachmentFile={handleUploadAttachmentFile}
          onAddAttachmentLink={handleAddAttachmentLink}
          onRemoveAttachment={handleRemoveAttachment}
          onOpenVaultPicker={handleOpenVaultPicker}
          onAttachFromVault={handleAttachFromVault}
          onAddSubtaskToEditModal={handleAddSubtaskToEditModal}
          onPostComment={handlePostComment}
        />
      )}
    </div>
  );
};
