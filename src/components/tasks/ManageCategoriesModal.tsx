import React, { useState } from 'react';
import { FolderPlus, Plus, Tag, Trash2, X } from 'lucide-react';
import { tr } from '@shared/i18n';
import type { AppLanguage, Task } from '@shared/types';

interface ManageCategoriesModalProps {
  lang: AppLanguage;
  categories: string[];
  tasks: Task[];
  onClose: () => void;
  onAddCategory: (name: string) => Promise<void>;
  onDeleteCategory: (name: string) => Promise<void>;
}

export const ManageCategoriesModal: React.FC<ManageCategoriesModalProps> = ({
  lang,
  categories,
  tasks,
  onClose,
  onAddCategory,
  onDeleteCategory,
}) => {
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const countTasksForCategory = (catName: string): number => {
    const lower = catName.trim().toLowerCase();
    return tasks.filter((t) =>
      (t.tags ?? []).some((tag) => tag.trim().toLowerCase() === lower)
    ).length;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || busy) return;
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setError(
        tr(lang, `มีหมวดหมู่ "${clean}" อยู่แล้ว`, `Category "${clean}" already exists`)
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAddCategory(clean);
      setNewName('');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async (catName: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDeleteCategory(catName);
      setConfirmDeleteName(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="max-h-[85vh] w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div
              style={{ backgroundColor: 'var(--theme-sidebar)' }}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
            >
              <Tag className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {tr(lang, 'จัดการหมวดหมู่งาน (Categories)', 'Manage Task Categories')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {tr(
                  lang,
                  'เพิ่มหรือลบหมวดหมู่ที่ใช้จัดกลุ่มในตาราง, บอร์ด Kanban และตัวกรอง',
                  'Add or remove categories used across List, Kanban, Filters, and Dashboard'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Add Form */}
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 space-y-2"
        >
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={tr(
                lang,
                'พิมพ์ชื่อหมวดหมู่ใหม่ เช่น เอกสาร/TOR, ทดสอบ UAT...',
                'New category name, e.g. Documentation, UAT...'
              )}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[var(--theme-accent)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="theme-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr(lang, 'เพิ่มหมวดหมู่', 'Add')}
            </button>
          </div>
          {error && <p className="text-[11px] font-medium text-rose-600">{error}</p>}
        </form>

        {/* Category List */}
        <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-2">
          {categories.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 py-8 text-center text-xs text-slate-400 space-y-1.5">
              <FolderPlus className="mx-auto h-6 w-6 text-slate-300" />
              <div>{tr(lang, 'ยังไม่มีหมวดหมู่ในโปรเจ็คนี้', 'No categories defined yet')}</div>
              <div className="text-[11px]">
                {tr(
                  lang,
                  'พิมพ์ชื่อด้านบนเพื่อสร้างหมวดหมู่แรกของคุณได้เลยครับ',
                  'Type a name above to create your first category.'
                )}
              </div>
            </div>
          ) : (
            categories.map((cat) => {
              const count = countTasksForCategory(cat);
              const isConfirming = confirmDeleteName === cat;
              return (
                <div
                  key={cat}
                  className={`rounded-lg border px-3 py-2.5 transition ${
                    isConfirming
                      ? 'border-rose-200 bg-rose-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Tag className="h-3.5 w-3.5 shrink-0 text-[var(--theme-accent)]" />
                      <span className="truncate text-xs font-semibold text-slate-900">{cat}</span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                        {count} {tr(lang, 'งาน', count === 1 ? 'task' : 'tasks')}
                      </span>
                    </div>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteName(null)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-50"
                        >
                          {tr(lang, 'ยกเลิก', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmDelete(cat)}
                          className="rounded-md bg-rose-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {tr(lang, 'ยืนยันลบ', 'Delete')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (count === 0) {
                            void handleConfirmDelete(cat);
                          } else {
                            setConfirmDeleteName(cat);
                          }
                        }}
                        title={tr(lang, `ลบหมวดหมู่ "${cat}"`, `Delete category "${cat}"`)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {isConfirming && (
                    <p className="mt-1.5 text-[11px] text-rose-700">
                      {tr(
                        lang,
                        `หมวดหมู่นี้ถูกใช้งานใน ${count} งาน — เมื่อลบ ระบบจะถอดหมวดหมู่นี้ออกจากงานเหล่านั้นอัตโนมัติ (ตัวงานไม่ถูกลบ)`,
                        `Used by ${count} task(s). Deleting will remove this category tag from those tasks (tasks remain intact).`
                      )}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-[11px] text-slate-500">
          <span>
            {tr(lang, `ทั้งหมด ${categories.length} หมวดหมู่`, `${categories.length} total`)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {tr(lang, 'ปิด', 'Done')}
          </button>
        </div>
      </div>
    </div>
  );
};
