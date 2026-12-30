import type { ApprovalStatus, TaskPriority } from '@shared/types';

export type TaskViewMode =
  | 'kanban'
  | 'table'
  | 'roadmap'
  | 'gantt'
  | 'calendar'
  | 'owner'
  | 'matrix';

export const VIEW_MODE_STORAGE_KEY = 'pm_tasks_view_mode';
export const ADD_CUSTOM_PHASE_VALUE = '__add_custom_phase__';

export function loadSavedViewMode(): TaskViewMode {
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

export function makeSubTaskId(): string {
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatElapsedClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function toggleTagInCsv(csv: string, tagName: string): string {
  const list = csv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const exists = list.some((t) => t.toLowerCase() === tagName.toLowerCase());
  if (exists) {
    return list.filter((t) => t.toLowerCase() !== tagName.toLowerCase()).join(', ');
  }
  return [tagName, ...list].join(', ');
}

export const APPROVAL_BADGE: Record<
  Exclude<ApprovalStatus, 'none'>,
  { labelTh: string; labelEn: string; cls: string }
> = {
  pending: {
    labelTh: 'รออนุมัติ',
    labelEn: 'Pending Approval',
    cls: 'border-amber-300 bg-amber-50 text-amber-700',
  },
  approved: {
    labelTh: 'อนุมัติแล้ว ✓',
    labelEn: 'Approved ✓',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  },
  changes_requested: {
    labelTh: 'ขอแก้ไข',
    labelEn: 'Changes Requested',
    cls: 'border-orange-300 bg-orange-50 text-orange-700',
  },
  rejected: {
    labelTh: 'ไม่อนุมัติ',
    labelEn: 'Rejected',
    cls: 'border-rose-300 bg-rose-50 text-rose-700',
  },
};

export const PRIORITY_BADGE: Record<TaskPriority, string> = {
  critical: 'bg-rose-50 text-rose-600 border-rose-200',
  high: 'bg-amber-50 text-amber-600 border-amber-200',
  medium: 'bg-blue-50 text-[var(--theme-accent)] border-blue-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};
