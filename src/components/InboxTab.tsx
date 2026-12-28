import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Bell,
  CheckCheck,
  Clock,
  ExternalLink,
  MessageSquare,
  PauseCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  buildInboxNotifications,
  loadArchivedInboxIds,
  type InboxNotification,
} from '@shared/inbox';
import { tr } from '@shared/i18n';
import type { AppLanguage, CrossProjectTask } from '@shared/types';

export { buildInboxNotifications, loadArchivedInboxIds, type InboxNotification };

interface InboxTabProps {
  lang: AppLanguage;
  allTasks: CrossProjectTask[];
  myName: string;
  archivedIds: string[];
  onChangeArchivedIds: (next: string[]) => void;
  onOpenProjectTask: (projectId: string, taskId: string) => void;
}

export const InboxTab: React.FC<InboxTabProps> = ({
  lang,
  allTasks,
  myName,
  archivedIds,
  onChangeArchivedIds,
  onOpenProjectTask,
}) => {
  const [filter, setFilter] = useState<'unread' | 'comments' | 'alerts' | 'archived'>('unread');
  const archivedSet = useMemo(() => new Set(archivedIds), [archivedIds]);

  const allNotifications = useMemo(
    () => buildInboxNotifications(allTasks, myName, lang),
    [allTasks, myName, lang]
  );

  const visible = useMemo(() => {
    return allNotifications.filter((n) => {
      const isArch = archivedSet.has(n.id);
      if (filter === 'archived') return isArch;
      if (isArch) return false;
      if (filter === 'comments') return n.kind === 'comment';
      if (filter === 'alerts') return n.kind === 'overdue' || n.kind === 'due_soon' || n.kind === 'hold';
      return true;
    });
  }, [allNotifications, archivedSet, filter]);

  const unreadCount = allNotifications.filter((n) => !archivedSet.has(n.id)).length;

  const archiveOne = (id: string) => {
    if (archivedSet.has(id)) return;
    onChangeArchivedIds([...archivedIds, id]);
  };

  const restoreOne = (id: string) => {
    onChangeArchivedIds(archivedIds.filter((x) => x !== id));
  };

  const archiveAll = () => {
    const merged = Array.from(new Set([...archivedIds, ...allNotifications.map((n) => n.id)]));
    onChangeArchivedIds(merged);
  };

  const iconFor = (kind: InboxNotification['kind']) => {
    switch (kind) {
      case 'overdue':
        return <AlertCircle className="h-4 w-4 text-[#F8566D]" />;
      case 'due_soon':
        return <Clock className="h-4 w-4 text-amber-500" />;
      case 'hold':
        return <PauseCircle className="h-4 w-4 text-rose-500" />;
      case 'comment':
        return <MessageSquare className="h-4 w-4 text-[var(--theme-sidebar)]" />;
      default:
        return <Sparkles className="h-4 w-4 text-indigo-500" />;
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-400">
            {tr(
              lang,
              'กล่องรวมแจ้งเตือนเดดไลน์ คอมเมนต์ @Mentions และความเคลื่อนไหวจากทุกโปรเจ็ค',
              'Centralized feed of deadlines, comments, @mentions, and activity across all projects'
            )}
          </p>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#232240] leading-tight">
            {tr(lang, 'กล่องข้อความ & แจ้งเตือน (Inbox)', 'Inbox & Notifications')}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && filter !== 'archived' && (
            <button
              type="button"
              onClick={archiveAll}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ECEAF6] bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] transition"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {tr(lang, 'จัดเก็บทั้งหมด (Mark all read)', 'Archive all')}
            </button>
          )}
          {archivedIds.length > 0 && filter === 'archived' && (
            <button
              type="button"
              onClick={() => onChangeArchivedIds([])}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ECEAF6] bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:border-[var(--theme-sidebar)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {tr(lang, 'กู้คืนทั้งหมด', 'Restore all')}
            </button>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-full bg-white p-1.5 border border-[#ECEAF6] w-fit">
        {(
          [
            { id: 'unread', label: tr(lang, `ยังไม่อ่าน (${unreadCount})`, `Inbox (${unreadCount})`) },
            { id: 'comments', label: tr(lang, 'คอมเมนต์ & @Mentions', 'Comments & @Mentions') },
            { id: 'alerts', label: tr(lang, 'เดดไลน์ & Hold', 'Deadlines & Hold') },
            { id: 'archived', label: tr(lang, 'ที่จัดเก็บแล้ว', 'Archived') },
          ] as Array<{ id: typeof filter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === tab.id
                ? 'theme-btn-primary'
                : 'text-slate-500 hover:bg-[#FAF9FF] hover:text-[#232240]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Feed List */}
      <div className="soft-card divide-y divide-[#F2F0FA] overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="mx-auto mb-2.5 h-8 w-8 text-slate-300" />
            <div className="text-sm font-bold text-[#232240]">
              {tr(lang, 'ไม่มีรายการแจ้งเตือนค้างอยู่', 'All caught up!')}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {tr(
                lang,
                'เมื่อมีคอมเมนต์ใหม่ เดดไลน์ใกล้ถึง หรือสถานะงานอัปเดต จะแสดงที่นี่ทันที',
                'New comments, upcoming deadlines, and task updates will appear here.'
              )}
            </p>
          </div>
        ) : (
          visible.map((item) => (
            <div
              key={item.id}
              className={`group flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-[#FAF9FF] transition ${
                item.isMention ? 'bg-amber-50/40' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenProjectTask(item.projectId, item.taskId)}
                className="flex flex-1 min-w-0 items-start gap-3 text-left"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F5F4FB]">
                  {iconFor(item.kind)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--theme-panel)] px-2 py-0.5 text-[10px] font-bold text-[var(--theme-sidebar)]">
                      {item.projectCode || item.projectName}
                    </span>
                    {item.isMention && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        @Mention
                      </span>
                    )}
                    <span className="text-xs font-bold text-[#232240]">{item.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-2">{item.body}</p>
                  <div className="mt-1 text-[10.5px] text-slate-400">
                    {new Date(item.timestamp).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US')}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenProjectTask(item.projectId, item.taskId)}
                  title={tr(lang, 'เปิดงานนี้', 'Open task')}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-[var(--theme-sidebar)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                {filter === 'archived' ? (
                  <button
                    type="button"
                    onClick={() => restoreOne(item.id)}
                    title={tr(lang, 'นำกลับเข้ากล่องข้อความ', 'Restore to Inbox')}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-emerald-600"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => archiveOne(item.id)}
                    title={tr(lang, 'จัดเก็บ (Archive)', 'Archive')}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-[#232240]"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
