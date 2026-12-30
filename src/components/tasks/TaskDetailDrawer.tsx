import React from 'react';
import {
  Activity,
  BellRing,
  Check,
  Copy,
  Diamond,
  Download,
  ExternalLink,
  FolderOpen,
  Link2,
  ListChecks,
  Lock,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Square,
  Tag,
  Timer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatDependencyBlockedMessage,
  getUnresolvedDependencies,
} from '@shared/automation';
import { formatMinutesAsDuration } from '@shared/integrations';
import { priorityLabel, statusLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  ApprovalStatus,
  CustomFieldDefinition,
  PhaseDefinition,
  ProjectFileItem,
  ProjectPhase,
  SubTask,
  Task,
  TaskPriority,
  TaskStatus,
  TeamMember,
  UpdateTaskInput,
} from '@shared/types';
import {
  ADD_CUSTOM_PHASE_VALUE,
  APPROVAL_BADGE,
  formatElapsedClock,
  toggleTagInCsv,
} from './taskConstants';

export interface EditTaskFormState {
  title: string;
  description: string;
  phase: ProjectPhase;
  status: TaskStatus;
  priority: TaskPriority;
  owner: string;
  assignee: string;
  startDate: string;
  dueDate: string;
  isMilestone: boolean;
  dependsOn: string[];
  customFields: Record<string, string>;
  estimatedHours: number;
  subtasks: SubTask[];
  tags: string;
}

interface TaskDetailDrawerProps {
  lang: AppLanguage;
  editingTask: Task;
  liveEditingTask: Task | null;
  editForm: EditTaskFormState;
  setEditForm: React.Dispatch<React.SetStateAction<EditTaskFormState>>;
  phases: PhaseDefinition[];
  customFields: CustomFieldDefinition[];
  tasks: Task[];
  teamMembers: TeamMember[];
  ownerOptions: string[];
  suggestedCategories: string[];
  myName: string;
  inlinePhaseTarget: 'new' | 'edit' | null;
  setInlinePhaseTarget: React.Dispatch<React.SetStateAction<'new' | 'edit' | null>>;
  inlinePhaseName: string;
  setInlinePhaseName: React.Dispatch<React.SetStateAction<string>>;
  savingInlinePhase: boolean;
  onCreateInlinePhase: () => Promise<void>;
  approvalNoteDraft: string;
  setApprovalNoteDraft: React.Dispatch<React.SetStateAction<string>>;
  attachLinkName: string;
  setAttachLinkName: React.Dispatch<React.SetStateAction<string>>;
  attachLinkUrl: string;
  setAttachLinkUrl: React.Dispatch<React.SetStateAction<string>>;
  attachError: string | null;
  showVaultPicker: boolean;
  setShowVaultPicker: React.Dispatch<React.SetStateAction<boolean>>;
  vaultPickerFiles: ProjectFileItem[];
  loadingVaultPicker: boolean;
  timerNowMs: number;
  editModalSubDraft: { title: string; owner: string };
  setEditModalSubDraft: React.Dispatch<React.SetStateAction<{ title: string; owner: string }>>;
  drawerFeedTab: 'comments' | 'activity';
  setDrawerFeedTab: React.Dispatch<React.SetStateAction<'comments' | 'activity'>>;
  commentText: string;
  setCommentText: React.Dispatch<React.SetStateAction<string>>;
  commentAuthor: string;
  setCommentAuthor: React.Dispatch<React.SetStateAction<string>>;
  postingComment: boolean;
  onClose: () => void;
  onSaveEdit: (e: React.FormEvent) => Promise<void>;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onSetApprovalDecision: (task: Task, decision: ApprovalStatus) => Promise<void>;
  onDuplicateTask?: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onNotifyTaskWebhook?: (task: Task) => Promise<void>;
  onToggleTimer: (task: Task) => Promise<void>;
  onLogQuickMinutes: (task: Task, deltaMinutes: number) => Promise<void>;
  onUploadAttachmentFile: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  onAddAttachmentLink: () => Promise<void>;
  onRemoveAttachment: (attId: string) => Promise<void>;
  onOpenVaultPicker: () => Promise<void>;
  onAttachFromVault: (file: ProjectFileItem) => Promise<void>;
  onAddSubtaskToEditModal: () => void;
  onPostComment: () => Promise<void>;
}

export const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
  lang,
  editingTask,
  liveEditingTask,
  editForm,
  setEditForm,
  phases,
  customFields,
  tasks,
  teamMembers,
  ownerOptions,
  suggestedCategories,
  myName,
  inlinePhaseTarget,
  setInlinePhaseTarget,
  inlinePhaseName,
  setInlinePhaseName,
  savingInlinePhase,
  onCreateInlinePhase,
  approvalNoteDraft,
  setApprovalNoteDraft,
  attachLinkName,
  setAttachLinkName,
  attachLinkUrl,
  setAttachLinkUrl,
  attachError,
  showVaultPicker,
  setShowVaultPicker,
  vaultPickerFiles,
  loadingVaultPicker,
  timerNowMs,
  editModalSubDraft,
  setEditModalSubDraft,
  drawerFeedTab,
  setDrawerFeedTab,
  commentText,
  setCommentText,
  commentAuthor,
  setCommentAuthor,
  postingComment,
  onClose,
  onSaveEdit,
  onUpdateTask,
  onSetApprovalDecision,
  onDuplicateTask,
  onDeleteTask,
  onNotifyTaskWebhook,
  onToggleTimer,
  onLogQuickMinutes,
  onUploadAttachmentFile,
  onAddAttachmentLink,
  onRemoveAttachment,
  onOpenVaultPicker,
  onAttachFromVault,
  onAddSubtaskToEditModal,
  onPostComment,
}) => {
  const setEditingTask = (_next: Task | null) => onClose();
  const handleSaveEdit = onSaveEdit;
  const handleSetApprovalDecision = onSetApprovalDecision;
  const handleCreateInlinePhase = onCreateInlinePhase;
  const handleToggleTimer = onToggleTimer;
  const handleLogQuickMinutes = onLogQuickMinutes;
  const handleUploadAttachmentFile = onUploadAttachmentFile;
  const handleAddAttachmentLink = onAddAttachmentLink;
  const handleRemoveAttachment = onRemoveAttachment;
  const handleOpenVaultPicker = onOpenVaultPicker;
  const handleAttachFromVault = onAttachFromVault;
  const handleAddSubtaskToEditModal = onAddSubtaskToEditModal;
  const handlePostComment = onPostComment;

  return (
        <>
          <div
            onClick={() => setEditingTask(null)}
            className="fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px] transition-opacity"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={tr(lang, 'รายละเอียดงาน', 'Task Details')}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[540px] flex-col border-l border-slate-200 bg-white shadow-2xl"
          >
            {/* Top Action Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const nextStatus: TaskStatus =
                      editForm.status === 'done' ? 'in_progress' : 'done';
                    if (nextStatus === 'done') {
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
                    setEditForm((prev) => ({ ...prev, status: nextStatus }));
                    await onUpdateTask({
                      id: editingTask.id,
                      status: nextStatus,
                      actor: myName || 'Team',
                    });
                  }}
                  title={
                    editForm.status !== 'done' &&
                    getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id).length > 0
                      ? formatDependencyBlockedMessage(
                          getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id),
                          lang
                        )
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    editForm.status === 'done'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id).length > 0
                      ? 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-50'
                      : 'border-[#E2E8F0] bg-white text-slate-900 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-700'
                  }`}
                >
                  {editForm.status !== 'done' &&
                  getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id).length > 0 ? (
                    <Lock className="h-3.5 w-3.5 text-rose-600" />
                  ) : (
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        editForm.status === 'done'
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : 'border-slate-300 text-slate-400'
                      }`}
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                  {editForm.status === 'done'
                    ? tr(lang, 'เสร็จสิ้นแล้ว', 'Completed')
                    : getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id).length > 0
                    ? tr(lang, 'รองานก่อนเสร็จ', 'Blocked by Dependency')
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
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    editForm.isMilestone
                      ? 'border-amber-400 bg-amber-50 text-amber-700'
                      : 'border-[#E2E8F0] bg-white text-slate-500 hover:border-amber-400 hover:text-amber-700'
                  }`}
                >
                  <Diamond
                    className={`h-3.5 w-3.5 ${
                      editForm.isMilestone ? 'fill-amber-400 text-amber-500' : ''
                    }`}
                  />
                  Milestone
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!liveEditingTask) return;
                    const isCurrentlyApproval =
                      liveEditingTask.approvalStatus && liveEditingTask.approvalStatus !== 'none';
                    void handleSetApprovalDecision(
                      liveEditingTask,
                      isCurrentlyApproval ? 'none' : 'pending'
                    );
                  }}
                  title={tr(lang, 'เปิด/ปิดโหมดขออนุมัติงาน (Approval)', 'Toggle Approval Task')}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    liveEditingTask?.approvalStatus && liveEditingTask.approvalStatus !== 'none'
                      ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                      : 'border-[#E2E8F0] bg-white text-slate-500 hover:border-indigo-400 hover:text-indigo-700'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {tr(lang, 'ขออนุมัติ', 'Approval')}
                </button>
              </div>

              <div className="flex items-center gap-0.5">
                {onNotifyTaskWebhook && liveEditingTask && (
                  <button
                    type="button"
                    onClick={() => void onNotifyTaskWebhook(liveEditingTask)}
                    title={tr(lang, 'ส่งแจ้งเตือนงานนี้เข้าแชททีม', 'Send task alert to team chat')}
                    className="rounded-xl p-2 text-slate-400 hover:bg-[#F5F4FB] hover:text-[var(--theme-sidebar)] transition"
                  >
                    <BellRing className="h-4 w-4" />
                  </button>
                )}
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
                  className={`w-full rounded-xl border border-transparent bg-transparent px-2 py-1.5 text-lg font-bold leading-snug transition hover:border-slate-200 hover:bg-slate-50 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none ${
                    editForm.status === 'done'
                      ? 'line-through text-slate-400'
                      : 'text-slate-900'
                  }`}
                />
              </div>

              {/* Approval Decision Workflow Card */}
              {liveEditingTask &&
                liveEditingTask.approvalStatus &&
                liveEditingTask.approvalStatus !== 'none' && (
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                        <ShieldCheck className="h-4 w-4 text-indigo-600" />
                        {tr(lang, 'ขั้นตอนการอนุมัติงาน (Approval)', 'Approval Decision')}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
                          APPROVAL_BADGE[liveEditingTask.approvalStatus].cls
                        }`}
                      >
                        {lang === 'en'
                          ? APPROVAL_BADGE[liveEditingTask.approvalStatus].labelEn
                          : APPROVAL_BADGE[liveEditingTask.approvalStatus].labelTh}
                      </span>
                    </div>

                    {liveEditingTask.approvalBy && (
                      <div className="text-[11px] text-slate-600">
                        {tr(lang, 'ดำเนินการโดย:', 'Reviewed by:')}{' '}
                        <strong>{liveEditingTask.approvalBy}</strong>
                        {liveEditingTask.approvalAt && (
                          <span className="ml-1.5 text-slate-400">
                            ({new Date(liveEditingTask.approvalAt).toLocaleString(
                              lang === 'th' ? 'th-TH' : 'en-US'
                            )})
                          </span>
                        )}
                      </div>
                    )}

                    <input
                      value={approvalNoteDraft}
                      onChange={(e) => setApprovalNoteDraft(e.target.value)}
                      placeholder={tr(
                        lang,
                        'หมายเหตุผู้อนุมัติ (ไม่บังคับ) เช่น ผ่านตามสเปก / แก้ไขหน้า 2...',
                        'Reviewer note (optional)...'
                      )}
                      className="w-full rounded-xl border border-indigo-200/80 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleSetApprovalDecision(liveEditingTask, 'approved')}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 transition"
                      >
                        <Check className="h-3 w-3" />
                        {tr(lang, 'อนุมัติ (Approve)', 'Approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleSetApprovalDecision(liveEditingTask, 'changes_requested')
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-600 transition"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {tr(lang, 'ขอแก้ไข', 'Request Changes')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSetApprovalDecision(liveEditingTask, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 transition"
                      >
                        <X className="h-3 w-3" />
                        {tr(lang, 'ไม่อนุมัติ', 'Reject')}
                      </button>
                    </div>
                  </div>
                )}

              {/* 2-Column Property Grid */}
              <div className="divide-y divide-[#F3F1FA] rounded-2xl border border-slate-200 bg-[#FCFBFD] px-3.5">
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
                      className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs font-medium text-slate-900 hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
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
                      className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs font-medium text-slate-900 hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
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
                      className="w-full min-w-0 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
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
                      onChange={(e) => {
                        const nextStatus = e.target.value as TaskStatus;
                        if (nextStatus === 'done') {
                          const unresolved = getUnresolvedDependencies(
                            editForm.dependsOn,
                            tasks,
                            editingTask.id
                          );
                          if (unresolved.length > 0) {
                            void onUpdateTask({
                              id: editingTask.id,
                              status: 'done',
                              dependsOn: editForm.dependsOn,
                              actor: myName || 'Team',
                            });
                            return;
                          }
                        }
                        setEditForm({ ...editForm, status: nextStatus });
                      }}
                      className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    >
                      <option value="todo">{statusLabel('todo', lang)}</option>
                      <option value="pending">{statusLabel('pending', lang)}</option>
                      <option value="in_progress">{statusLabel('in_progress', lang)}</option>
                      <option value="hold">{statusLabel('hold', lang)}</option>
                      <option value="done">
                        {statusLabel('done', lang)}
                        {getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id)
                          .length > 0
                          ? ` (${tr(lang, 'ล็อก - รองานก่อนเสร็จ', 'Locked')})`
                          : ''}
                      </option>
                    </select>
                    {getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id).length >
                      0 && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium text-rose-600">
                        <Lock className="h-3 w-3 shrink-0" />
                        {formatDependencyBlockedMessage(
                          getUnresolvedDependencies(editForm.dependsOn, tasks, editingTask.id),
                          lang
                        )}
                      </p>
                    )}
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
                      className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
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
                        className="w-full rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[11.5px] text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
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
                        className="w-full rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[11.5px] text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Category / Tags */}
                <div className="grid grid-cols-12 items-start gap-2 py-2.5">
                  <label className="col-span-4 pt-1.5 text-[11.5px] font-medium text-slate-400 inline-flex items-center gap-1">
                    <Tag className="h-3.5 w-3.5" />
                    {tr(lang, 'หมวดหมู่ / แท็ก', 'Category / Tags')}
                  </label>
                  <div className="col-span-8 space-y-1.5">
                    <input
                      value={editForm.tags}
                      onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })}
                      placeholder={tr(lang, 'เช่น เอกสาร/TOR, ส่งมอบ (คั่นด้วยจุลภาค)', 'e.g. Documentation, Delivery')}
                      className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1">
                      {suggestedCategories.slice(0, 6).map((cat) => {
                        const selected = editForm.tags
                          .split(',')
                          .map((s) => s.trim().toLowerCase())
                          .includes(cat.toLowerCase());
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() =>
                              setEditForm((prev) => ({
                                ...prev,
                                tags: toggleTagInCsv(prev.tags, cat),
                              }))
                            }
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                              selected
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400 hover:bg-white'
                            }`}
                          >
                            {selected ? '✓ ' : '+ '}
                            {cat}
                          </button>
                        );
                      })}
                    </div>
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

                {/* Time Tracking (Live Timer + Est. vs Logged) */}
                {liveEditingTask && (
                  <div className="grid grid-cols-12 items-start gap-2 py-2.5">
                    <label className="col-span-4 pt-1 text-[11.5px] font-medium text-slate-400 inline-flex items-center gap-1">
                      <Timer className="h-3.5 w-3.5" />
                      {tr(lang, 'จับเวลาทำงาน', 'Time Tracking')}
                    </label>
                    <div className="col-span-8 space-y-2">
                      {(() => {
                        const runningSecs = liveEditingTask.timerStartedAt
                          ? Math.max(
                              0,
                              Math.floor(
                                (timerNowMs - new Date(liveEditingTask.timerStartedAt).getTime()) /
                                  1000
                              )
                            )
                          : 0;
                        const loggedMins = liveEditingTask.loggedMinutes ?? 0;
                        const totalLoggedMins = loggedMins + Math.floor(runningSecs / 60);
                        const estMins = Math.round((Number(editForm.estimatedHours) || 0) * 60);
                        const pct = estMins > 0 ? Math.min(100, Math.round((totalLoggedMins / estMins) * 100)) : 0;
                        const isOverEst = estMins > 0 && totalLoggedMins > estMins;

                        return (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleToggleTimer(liveEditingTask)}
                                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                                  liveEditingTask.timerStartedAt
                                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                }`}
                              >
                                {liveEditingTask.timerStartedAt ? (
                                  <>
                                    <Square className="h-2.5 w-2.5 fill-white" />
                                    {tr(lang, 'หยุดและบันทึก', 'Stop')} ({formatElapsedClock(runningSecs)})
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-2.5 w-2.5 fill-white" />
                                    {tr(lang, 'เริ่มจับเวลา', 'Start Timer')}
                                  </>
                                )}
                              </button>
                              <span className="rounded-full bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-900">
                                {formatMinutesAsDuration(totalLoggedMins)}
                                {estMins > 0 ? ` / ${editForm.estimatedHours}h` : ''}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10.5px] text-slate-400">
                                {tr(lang, 'ประมาณการ (ชม.):', 'Est (hrs):')}
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={editForm.estimatedHours || ''}
                                onChange={(e) =>
                                  setEditForm((prev) => ({
                                    ...prev,
                                    estimatedHours: Math.max(0, Number(e.target.value) || 0),
                                  }))
                                }
                                placeholder="0"
                                className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() => void handleLogQuickMinutes(liveEditingTask, 15)}
                                className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-[var(--theme-sidebar)]"
                              >
                                +15m
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleLogQuickMinutes(liveEditingTask, 30)}
                                className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-[var(--theme-sidebar)]"
                              >
                                +30m
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleLogQuickMinutes(liveEditingTask, 60)}
                                className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-[var(--theme-sidebar)]"
                              >
                                +1h
                              </button>
                            </div>

                            {estMins > 0 && (
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    isOverEst ? 'bg-rose-500' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}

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
                          className="w-full rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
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
                          className="w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-xs text-slate-900 hover:border-slate-200 hover:bg-white focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {editForm.startDate && editForm.dueDate && editForm.dueDate < editForm.startDate && (
                <p className="text-[11px] font-medium text-[#E11D48]">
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
                  className="w-full rounded-2xl border border-slate-200 bg-[#FCFBFD] px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Attachments (Local Files/Images + External Links) */}
              {liveEditingTask && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-600">
                      <Paperclip className="h-3.5 w-3.5 text-[var(--theme-sidebar)]" />
                      {tr(
                        lang,
                        `ไฟล์แนบและลิงก์ (${liveEditingTask.attachments?.length ?? 0})`,
                        `Attachments (${liveEditingTask.attachments?.length ?? 0})`
                      )}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {window.voxpilot.files && (
                        <button
                          type="button"
                          onClick={() => void handleOpenVaultPicker()}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700 hover:border-slate-400 hover:bg-white transition"
                        >
                          <FolderOpen className="h-3 w-3 text-slate-500" />
                          {tr(lang, 'เลือกจากกล่องเอกสาร', 'From File Vault')}
                        </button>
                      )}
                      <label className="cursor-pointer inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-[11px] font-semibold text-slate-900 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition">
                        <Upload className="h-3 w-3" />
                        {tr(lang, 'อัปโหลดไฟล์/รูป', 'Upload File')}
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => void handleUploadAttachmentFile(e)}
                        />
                      </label>
                    </div>
                  </div>

                  {showVaultPicker && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                        <span>{tr(lang, 'เลือกไฟล์จากกล่องเอกสารโปรเจ็ค', 'Pick a file from Project Vault')}</span>
                        <button
                          type="button"
                          onClick={() => setShowVaultPicker(false)}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {loadingVaultPicker ? (
                        <div className="py-2 text-center text-[11px] text-slate-400">
                          {tr(lang, 'กำลังโหลดรายการไฟล์...', 'Loading vault files...')}
                        </div>
                      ) : vaultPickerFiles.length === 0 ? (
                        <div className="py-2 text-center text-[11px] text-slate-400">
                          {tr(
                            lang,
                            'ยังไม่มีไฟล์ในกล่องเอกสาร — ไปที่แท็บ "เอกสารโปรเจ็ค" เพื่ออัปโหลดก่อนได้ครับ',
                            'No files in Project Vault yet — upload in the Documents tab first.'
                          )}
                        </div>
                      ) : (
                        <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                          {vaultPickerFiles.map((vf) => (
                            <button
                              key={vf.id}
                              type="button"
                              onClick={() => void handleAttachFromVault(vf)}
                              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] hover:border-slate-400 transition"
                            >
                              <span className="truncate font-medium text-slate-800">{vf.fileName}</span>
                              <span className="shrink-0 text-[10px] text-slate-400">
                                {vf.externalUrl
                                  ? 'LINK'
                                  : `${Math.max(1, Math.round((vf.sizeBytes || 0) / 1024))} KB`}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {attachError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                      {attachError}
                    </div>
                  )}

                  {(liveEditingTask.attachments ?? []).length > 0 && (
                    <div className="space-y-1.5">
                      {(liveEditingTask.attachments ?? []).map((att) => {
                        const isImage =
                          att.kind === 'file' && (att.mimeType ?? '').startsWith('image/');
                        return (
                          <div
                            key={att.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {isImage ? (
                                <img
                                  src={att.url}
                                  alt={att.name}
                                  className="h-9 w-9 shrink-0 rounded-lg object-cover border border-slate-200"
                                />
                              ) : (
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-[var(--theme-sidebar)]">
                                  {att.kind === 'link' ? (
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  ) : (
                                    <Paperclip className="h-3.5 w-3.5" />
                                  )}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-900">
                                  {att.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {att.kind === 'link'
                                    ? att.url.slice(0, 48)
                                    : `${Math.max(1, Math.round((att.sizeBytes ?? 0) / 1024))} KB`}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {att.id.startsWith('att_vault_') && window.voxpilot.files ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const fileId = att.id.replace('att_vault_', '');
                                    const isExternal = /^https?:\/\//i.test(att.url);
                                    void window.voxpilot.files?.download(
                                      fileId,
                                      att.name,
                                      isExternal ? att.url : undefined
                                    );
                                  }}
                                  title={tr(lang, 'ดาวน์โหลดไฟล์จากกล่องเอกสาร', 'Download from Project Vault')}
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-[var(--theme-sidebar)]"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                              ) : (
                                <a
                                  href={att.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  download={att.kind === 'file' ? att.name : undefined}
                                  title={
                                    att.kind === 'file'
                                      ? tr(lang, 'ดาวน์โหลดไฟล์', 'Download file')
                                      : tr(lang, 'เปิดลิงก์', 'Open link')
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-[var(--theme-sidebar)]"
                                >
                                  {att.kind === 'file' ? (
                                    <Download className="h-3.5 w-3.5" />
                                  ) : (
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  )}
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleRemoveAttachment(att.id)}
                                className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add External Link Row */}
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FCFBFD] p-2">
                    <input
                      value={attachLinkName}
                      onChange={(e) => setAttachLinkName(e.target.value)}
                      placeholder={tr(lang, 'ชื่อลิงก์ (เช่น Figma / Drive)', 'Link title')}
                      className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    />
                    <input
                      value={attachLinkUrl}
                      onChange={(e) => setAttachLinkUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddAttachmentLink();
                        }
                      }}
                      placeholder="https://drive.google.com/..."
                      className="flex-1 min-w-[140px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-[var(--theme-sidebar)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!attachLinkUrl.trim()}
                      onClick={() => void handleAddAttachmentLink()}
                      className="theme-btn-primary rounded-full px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                    >
                      + {tr(lang, 'แนบลิงก์', 'Link')}
                    </button>
                  </div>
                </div>
              )}

              {/* Sub-tasks Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-600">
                    <ListChecks className="h-4 w-4 text-[var(--theme-sidebar)]" />
                    {tr(lang, 'งานย่อย (Sub-tasks)', 'Subtasks')}
                  </span>
                  <span className="rounded-full bg-[#F5F4FB] px-2.5 py-0.5 text-[11px] font-bold text-slate-900">
                    {editForm.subtasks.filter((s) => s.isCompleted).length}/{editForm.subtasks.length}
                  </span>
                </div>

                <div className="divide-y divide-[#F3F1FA] rounded-2xl border border-slate-200 bg-white">
                  {editForm.subtasks.map((st, idx) => (
                    <div
                      key={st.id}
                      className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 transition"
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
                          st.isCompleted ? 'line-through text-slate-400' : 'text-slate-900'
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
                      className="flex-1 min-w-0 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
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
              <div className="space-y-2.5 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <div className="inline-flex rounded-full bg-[#F5F4FB] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDrawerFeedTab('comments')}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold transition ${
                        drawerFeedTab === 'comments'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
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
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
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
                      <div className="rounded-xl border border-dashed border-slate-200 bg-[#FCFBFD] p-3 text-center text-[11px] text-slate-400">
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
                            className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                          >
                            <div className="flex items-center justify-between text-[10.5px]">
                              <span className="font-bold text-slate-900">{cmt.author}</span>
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
                    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          list="pm-team-owners"
                          value={commentAuthor}
                          onChange={(e) => setCommentAuthor(e.target.value)}
                          placeholder={tr(lang, 'ชื่อผู้คอมเมนต์...', 'Your name...')}
                          className="w-36 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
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
                          className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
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
                      <div className="rounded-xl border border-dashed border-slate-200 bg-[#FCFBFD] p-3 text-center text-[11px] text-slate-400">
                        {tr(lang, 'ยังไม่มีประวัติการเปลี่ยนแปลง', 'No activity recorded yet')}
                      </div>
                    ) : (
                      [...(liveEditingTask?.activities ?? [])].reverse().map((act) => (
                        <div
                          key={act.id}
                          className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900">{act.actor}</span>{' '}
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200">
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
            <div className="flex items-center justify-between border-t border-slate-200 bg-[#FAF9FD] px-5 py-3.5">
              <span className="text-[11px] text-slate-400">
                {tr(lang, 'กด Esc เพื่อปิดแถบรายละเอียด', 'Press Esc to close')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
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
  );
};
