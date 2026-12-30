import React from 'react';
import { ListChecks, Plus, Tag, X } from 'lucide-react';
import { priorityLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  PhaseDefinition,
  ProjectPhase,
  SubTask,
  TaskPriority,
} from '@shared/types';
import { ADD_CUSTOM_PHASE_VALUE, toggleTagInCsv } from './taskConstants';

export interface NewTaskDraft {
  title: string;
  description: string;
  phase: ProjectPhase;
  priority: TaskPriority;
  owner: string;
  assignee: string;
  startDate: string;
  dueDate: string;
  subtasks: SubTask[];
  tags: string;
}

interface TaskAddFormProps {
  lang: AppLanguage;
  phases: PhaseDefinition[];
  suggestedCategories: string[];
  newTask: NewTaskDraft;
  setNewTask: React.Dispatch<React.SetStateAction<NewTaskDraft>>;
  newFormSubDraft: { title: string; owner: string };
  setNewFormSubDraft: React.Dispatch<React.SetStateAction<{ title: string; owner: string }>>;
  inlinePhaseTarget: 'new' | 'edit' | null;
  setInlinePhaseTarget: React.Dispatch<React.SetStateAction<'new' | 'edit' | null>>;
  inlinePhaseName: string;
  setInlinePhaseName: React.Dispatch<React.SetStateAction<string>>;
  savingInlinePhase: boolean;
  onCreateInlinePhase: () => Promise<void>;
  onAddSubtaskToNewForm: () => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  onCancel: () => void;
}

export const TaskAddForm: React.FC<TaskAddFormProps> = ({
  lang,
  phases,
  suggestedCategories,
  newTask,
  setNewTask,
  newFormSubDraft,
  setNewFormSubDraft,
  inlinePhaseTarget,
  setInlinePhaseTarget,
  inlinePhaseName,
  setInlinePhaseName,
  savingInlinePhase,
  onCreateInlinePhase,
  onAddSubtaskToNewForm,
  onSubmit,
  onCancel,
}) => {
  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="soft-card border-blue-200 p-4 space-y-3"
    >
      <div className="text-sm font-bold text-[var(--theme-accent)]">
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
          className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-2 text-xs text-slate-700"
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
              className="shrink-0 rounded-xl border border-slate-200 bg-[#F8FAFC] p-2 text-slate-500 hover:border-[var(--theme-accent)] hover:bg-[var(--theme-panel)] hover:text-[var(--theme-accent)] transition"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <select
            value={newTask.priority}
            onChange={(e) =>
              setNewTask({ ...newTask, priority: e.target.value as TaskPriority })
            }
            className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="critical">{priorityLabel('critical', lang)}</option>
            <option value="high">{priorityLabel('high', lang)}</option>
            <option value="medium">{priorityLabel('medium', lang)}</option>
            <option value="low">{priorityLabel('low', lang)}</option>
          </select>
        </div>
      </div>

      {inlinePhaseTarget === 'new' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-[var(--theme-panel)]/70 px-3 py-2">
          <span className="text-[11px] font-bold text-[var(--theme-accent)]">
            {tr(lang, 'เพิ่มเฟสใหม่:', 'New Phase:')}
          </span>
          <input
            autoFocus
            value={inlinePhaseName}
            onChange={(e) => setInlinePhaseName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void onCreateInlinePhase();
              } else if (e.key === 'Escape') {
                setInlinePhaseTarget(null);
              }
            }}
            placeholder={tr(
              lang,
              'พิมพ์ชื่อเฟส เช่น จัดซื้ออุปกรณ์, Training...',
              'Phase name, e.g. Procurement, Training...'
            )}
            className="flex-1 min-w-[180px] rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:outline-none"
          />
          <button
            type="button"
            disabled={savingInlinePhase || !inlinePhaseName.trim()}
            onClick={() => void onCreateInlinePhase()}
            className="rounded-lg bg-[var(--theme-accent)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--theme-sidebar)] disabled:opacity-40"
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
        className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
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
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            {tr(lang, 'หมวดหมู่ / แท็ก (คั่นด้วยจุลภาค)', 'Category / Tags (comma separated)')}
          </label>
          <input
            placeholder={tr(lang, 'เช่น เอกสาร/TOR, ทดสอบ', 'e.g. Documentation, UAT')}
            value={newTask.tags}
            onChange={(e) => setNewTask({ ...newTask, tags: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* 1-Click Category Quick-Pick Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-400">
          <Tag className="h-3 w-3" />
          {tr(lang, 'เลือกหมวดหมู่ด่วน:', 'Quick category:')}
        </span>
        {suggestedCategories.map((cat) => {
          const selected = newTask.tags
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .includes(cat.toLowerCase());
          return (
            <button
              key={cat}
              type="button"
              onClick={() =>
                setNewTask((prev) => ({ ...prev, tags: toggleTagInCsv(prev.tags, cat) }))
              }
              className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition ${
                selected
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900'
              }`}
            >
              {selected ? '✓ ' : '+ '}
              {cat}
            </button>
          );
        })}
      </div>

      {/* Sub-tasks Builder in Add Form */}
      <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1B223C]">
          <ListChecks className="h-3.5 w-3.5 text-[var(--theme-accent)]" />
          {tr(
            lang,
            `งานย่อย (Sub-tasks) — ${newTask.subtasks.length} รายการ`,
            `Sub-tasks (${newTask.subtasks.length})`
          )}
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
                onAddSubtaskToNewForm();
              }
            }}
            placeholder={tr(lang, 'เพิ่มชื่องานย่อย (Sub-task)...', 'Add sub-task title...')}
            className="sm:col-span-7 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:outline-none"
          />
          <input
            value={newFormSubDraft.owner}
            onChange={(e) =>
              setNewFormSubDraft((prev) => ({ ...prev, owner: e.target.value }))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddSubtaskToNewForm();
              }
            }}
            placeholder={tr(lang, 'Owner งานย่อย (ไม่บังคับ)', 'Sub-task owner (optional)')}
            className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-accent)] focus:outline-none"
          />
          <button
            type="button"
            disabled={!newFormSubDraft.title.trim()}
            onClick={onAddSubtaskToNewForm}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--theme-panel)] px-2.5 py-1.5 text-xs font-semibold text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white disabled:opacity-40 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            {tr(lang, 'เพิ่มงานย่อย', 'Add')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div>
          {newTask.startDate && newTask.dueDate && newTask.dueDate < newTask.startDate && (
            <span className="text-[11px] font-medium text-[#E11D48]">
              * {tr(lang, 'กำหนดส่งอยู่ก่อนวันที่เริ่ม', 'Due date is before start date')}
            </span>
          )}
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"
          >
            {tr(lang, 'ยกเลิก', 'Cancel')}
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[var(--theme-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--theme-sidebar)]"
          >
            {tr(lang, 'บันทึกงาน', 'Save Task')}
          </button>
        </div>
      </div>
    </form>
  );
};
