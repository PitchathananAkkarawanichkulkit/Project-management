import React, { useState } from 'react';
import { Circle, FolderPlus, Layers, Plus, Tag, Trash2, X } from 'lucide-react';
import { priorityLabel, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CreateTaskInput,
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskInput,
} from '@shared/types';

export interface StatusColumnDef {
  id: TaskStatus;
  label: string;
  dotColor: string;
  icon: React.FC<{ className?: string }>;
}

interface KanbanBoardViewProps {
  lang: AppLanguage;
  statusColumns: StatusColumnDef[];
  categoryOptions: string[];
  allTasks: Task[];
  filteredTasks: Task[];
  draggingTaskId: string | null;
  setDraggingTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  renderTaskCard: (task: Task) => React.ReactNode;
  onAddCategory: (name: string) => Promise<void>;
  onDeleteCategory?: (name: string) => Promise<void>;
  onOpenManageCategories?: () => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onQuickAddBoardTask: (
    payloadBuilder: (title: string) => Partial<CreateTaskInput>
  ) => Promise<void>;
  quickAddCol: string | null;
  setQuickAddCol: React.Dispatch<React.SetStateAction<string | null>>;
  quickAddTitle: string;
  setQuickAddTitle: React.Dispatch<React.SetStateAction<string>>;
  savingQuickAdd: boolean;
}

export const KanbanBoardView: React.FC<KanbanBoardViewProps> = ({
  lang,
  statusColumns,
  categoryOptions,
  allTasks,
  filteredTasks,
  draggingTaskId,
  setDraggingTaskId,
  renderTaskCard,
  onAddCategory,
  onDeleteCategory,
  onOpenManageCategories,
  onUpdateTask,
  onQuickAddBoardTask,
  quickAddCol,
  setQuickAddCol,
  quickAddTitle,
  setQuickAddTitle,
  savingQuickAdd,
}) => {
  const [boardGroupBy, setBoardGroupBy] = useState<'status' | 'priority' | 'category'>('status');
  const [dragOverBoardCol, setDragOverBoardCol] = useState<string | null>(null);
  const [showNewBoardCat, setShowNewBoardCat] = useState(false);
  const [newBoardCatName, setNewBoardCatName] = useState('');

  interface BoardColDef {
    key: string;
    label: string;
    dotColor: string;
    icon: React.FC<{ className?: string }>;
    colTasks: Task[];
    onDropTask: (dragged: Task) => Promise<void>;
    quickAddPayload: (title: string) => Partial<CreateTaskInput>;
  }

  let columns: BoardColDef[] = [];
  if (boardGroupBy === 'status') {
    columns = statusColumns.map((col) => ({
      key: `status:${col.id}`,
      label: col.label,
      dotColor: col.dotColor,
      icon: col.icon,
      colTasks: filteredTasks.filter((t) => t.status === col.id),
      onDropTask: async (dragged) => {
        if (dragged.status !== col.id) {
          await onUpdateTask({ id: dragged.id, status: col.id });
        }
      },
      quickAddPayload: () => ({ status: col.id }),
    }));
  } else if (boardGroupBy === 'priority') {
    const prioCols: Array<{ id: TaskPriority; dotColor: string }> = [
      { id: 'critical', dotColor: 'text-rose-600' },
      { id: 'high', dotColor: 'text-amber-600' },
      { id: 'medium', dotColor: 'text-blue-600' },
      { id: 'low', dotColor: 'text-slate-500' },
    ];
    columns = prioCols.map((p) => ({
      key: `priority:${p.id}`,
      label: priorityLabel(p.id, lang),
      dotColor: p.dotColor,
      icon: Circle,
      colTasks: filteredTasks.filter((t) => t.priority === p.id),
      onDropTask: async (dragged) => {
        if (dragged.priority !== p.id) {
          await onUpdateTask({ id: dragged.id, priority: p.id });
        }
      },
      quickAddPayload: () => ({ priority: p.id }),
    }));
  } else {
    const catCols: BoardColDef[] = categoryOptions.map((cat) => {
      const catLower = cat.toLowerCase();
      return {
        key: `cat:${catLower}`,
        label: cat,
        dotColor: 'text-blue-700',
        icon: Tag,
        colTasks: filteredTasks.filter(
          (t) => (t.tags?.[0] ?? '').trim().toLowerCase() === catLower
        ),
        onDropTask: async (dragged) => {
          const currentPrimary = (dragged.tags?.[0] ?? '').trim().toLowerCase();
          if (currentPrimary === catLower) return;
          const rest = (dragged.tags ?? []).filter(
            (tag) => tag.trim().toLowerCase() !== catLower
          );
          await onUpdateTask({ id: dragged.id, tags: [cat, ...rest] });
        },
        quickAddPayload: () => ({ tags: [cat] }),
      };
    });
    catCols.push({
      key: 'cat:__uncategorized__',
      label: tr(lang, 'ยังไม่ระบุหมวดหมู่', 'Uncategorized'),
      dotColor: 'text-slate-500',
      icon: Tag,
      colTasks: filteredTasks.filter((t) => !(t.tags?.[0] ?? '').trim()),
      onDropTask: async (dragged) => {
        if ((dragged.tags ?? []).length > 0) {
          await onUpdateTask({ id: dragged.id, tags: [] });
        }
      },
      quickAddPayload: () => ({ tags: [] }),
    });
    columns = catCols;
  }

  const gridColsCls =
    boardGroupBy === 'status'
      ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
      : boardGroupBy === 'priority'
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

  return (
    <div className="space-y-3">
      {/* Kanban Column Grouping Switcher */}
      <div className="soft-card flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-0.5">
            <Layers className="h-3.5 w-3.5 text-slate-400" />
            {tr(lang, 'จัดคอลัมน์บอร์ดตาม:', 'Board columns by:')}
          </span>
          {(
            [
              { id: 'status', label: tr(lang, 'สถานะ (Status)', 'Status') },
              { id: 'category', label: tr(lang, 'หมวดหมู่ (Category)', 'Category') },
              { id: 'priority', label: tr(lang, 'ความสำคัญ (Priority)', 'Priority') },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setBoardGroupBy(opt.id);
                setQuickAddCol(null);
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                boardGroupBy === opt.id
                  ? 'theme-btn-primary shadow-2xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}

          {boardGroupBy === 'category' &&
            (showNewBoardCat ? (
              <div className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5">
                <input
                  autoFocus
                  value={newBoardCatName}
                  onChange={(e) => setNewBoardCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void onAddCategory(newBoardCatName);
                      setNewBoardCatName('');
                      setShowNewBoardCat(false);
                    } else if (e.key === 'Escape') {
                      setShowNewBoardCat(false);
                      setNewBoardCatName('');
                    }
                  }}
                  placeholder={tr(lang, 'ชื่อหมวดหมู่ใหม่...', 'New category...')}
                  className="w-32 bg-transparent text-[11px] text-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    void onAddCategory(newBoardCatName);
                    setNewBoardCatName('');
                    setShowNewBoardCat(false);
                  }}
                  className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                >
                  {tr(lang, 'เพิ่ม', 'Add')}
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowNewBoardCat(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-slate-500"
                >
                  <FolderPlus className="h-3 w-3" />
                  {tr(lang, 'เพิ่มหมวดหมู่', 'New Category')}
                </button>
                {onOpenManageCategories && (
                  <button
                    type="button"
                    onClick={onOpenManageCategories}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-400"
                  >
                    <Tag className="h-3 w-3" />
                    {tr(lang, 'จัดการ/ลบ', 'Manage')}
                  </button>
                )}
              </div>
            ))}
        </div>
        <span className="text-[11px] text-slate-400">
          {tr(
            lang,
            'ลากการ์ดข้ามคอลัมน์เพื่อย้ายกลุ่มได้ทันที',
            'Drag cards across columns to regroup'
          )}
        </span>
      </div>

      <div className={`grid gap-3 ${gridColsCls}`}>
        {columns.map((col) => {
          const Icon = col.icon;
          const isOver = dragOverBoardCol === col.key;
          return (
            <div
              key={col.key}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverBoardCol !== col.key) setDragOverBoardCol(col.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverBoardCol((prev) => (prev === col.key ? null : prev));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
                setDragOverBoardCol(null);
                setDraggingTaskId(null);
                if (!taskId) return;
                const dragged = allTasks.find((t) => t.id === taskId);
                if (dragged) {
                  void col.onDropTask(dragged);
                }
              }}
              className={`flex min-h-[220px] flex-col rounded-2xl border p-2.5 backdrop-blur-xs transition ${
                isOver
                  ? 'border-2 border-dashed border-[var(--theme-accent)] bg-[var(--theme-panel)]/90 shadow-inner'
                  : 'border-white/85 bg-[#F8FAFC]/70'
              }`}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <div className={`flex items-center gap-1.5 text-xs font-bold ${col.dotColor}`}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{col.label}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600 shadow-xs">
                    {col.colTasks.length}
                  </span>
                  {boardGroupBy === 'category' &&
                    col.key !== 'cat:__uncategorized__' &&
                    onDeleteCategory && (
                      <button
                        type="button"
                        onClick={() => void onDeleteCategory(col.label)}
                        title={tr(
                          lang,
                          `ลบหมวดหมู่ "${col.label}"`,
                          `Delete category "${col.label}"`
                        )}
                        className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                </div>
              </div>
              <div className="flex-1 space-y-2.5">
                {col.colTasks.length === 0 ? (
                  <div
                    className={`rounded-xl border border-dashed p-4 text-center text-xs transition ${
                      isOver
                        ? 'border-[var(--theme-accent)] bg-white/80 font-semibold text-[var(--theme-accent)]'
                        : 'border-slate-300 bg-white/50 text-slate-400'
                    }`}
                  >
                    {isOver
                      ? tr(lang, `วางที่นี่ → ${col.label}`, `Drop here → ${col.label}`)
                      : tr(lang, 'ลากการ์ดมาวางที่นี่ได้', 'Drag & drop tasks here')}
                  </div>
                ) : (
                  <>
                    {col.colTasks.map(renderTaskCard)}
                    {isOver && (
                      <div className="rounded-xl border-2 border-dashed border-[var(--theme-accent)]/60 bg-white/70 p-2.5 text-center text-[11px] font-semibold text-[var(--theme-accent)]">
                        {tr(
                          lang,
                          `วางเพื่อย้ายไป "${col.label}"`,
                          `Drop to move to "${col.label}"`
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Quick Inline Add at bottom of Kanban column */}
              <div className="mt-2.5 pt-2 border-t border-slate-200/60">
                {quickAddCol === col.key ? (
                  <div className="space-y-1.5">
                    <input
                      autoFocus
                      value={quickAddTitle}
                      onChange={(e) => setQuickAddTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void onQuickAddBoardTask(col.quickAddPayload);
                        } else if (e.key === 'Escape') {
                          setQuickAddCol(null);
                          setQuickAddTitle('');
                        }
                      }}
                      placeholder={tr(
                        lang,
                        'พิมพ์ชื่องานแล้วกด Enter...',
                        'Task title + Enter...'
                      )}
                      className="w-full rounded-xl border border-[#111C22]/30 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-accent)] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingQuickAdd || !quickAddTitle.trim()}
                        onClick={() => void onQuickAddBoardTask(col.quickAddPayload)}
                        className="flex-1 rounded-full bg-[var(--theme-accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--theme-sidebar)] disabled:opacity-40"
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
                        className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500 hover:text-slate-900"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAddCol(col.key);
                      setQuickAddTitle('');
                    }}
                    className="flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-[11.5px] font-medium text-slate-500 hover:bg-white hover:text-slate-900 transition"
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
    </div>
  );
};
