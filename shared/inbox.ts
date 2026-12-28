import { daysUntilDate } from './advisor';
import { tr } from './i18n';
import type { AppLanguage, CrossProjectTask } from './types';

export interface InboxNotification {
  id: string;
  kind: 'overdue' | 'due_soon' | 'hold' | 'comment' | 'activity';
  title: string;
  body: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  taskId: string;
  timestamp: string;
  isMention?: boolean;
}

const ARCHIVE_KEY = 'pm_inbox_archived_ids_v1';

export function loadArchivedInboxIds(): string[] {
  try {
    const raw = window.localStorage.getItem(ARCHIVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // ignore
  }
  return [];
}

export function buildInboxNotifications(
  allTasks: CrossProjectTask[],
  myName: string,
  lang: AppLanguage
): InboxNotification[] {
  const items: InboxNotification[] = [];
  const who = myName.trim().toLowerCase();

  for (const t of allTasks) {
    if (t.status !== 'done') {
      const d = daysUntilDate(t.dueDate);
      if (d !== null && d < 0) {
        items.push({
          id: `overdue_${t.id}_${t.dueDate}`,
          kind: 'overdue',
          title: tr(
            lang,
            `เลยกำหนดส่ง ${Math.abs(d)} วัน: ${t.title}`,
            `Overdue by ${Math.abs(d)}d: ${t.title}`
          ),
          body: tr(
            lang,
            `กำหนดส่ง ${t.dueDate} · Owner: ${t.owner || '-'}`,
            `Due ${t.dueDate} · Owner: ${t.owner || '-'}`
          ),
          projectId: t.projectId,
          projectCode: t.projectCode,
          projectName: t.projectName,
          taskId: t.id,
          timestamp: t.updatedAt,
        });
      } else if (d !== null && d >= 0 && d <= 3) {
        items.push({
          id: `duesoon_${t.id}_${t.dueDate}`,
          kind: 'due_soon',
          title:
            d === 0
              ? tr(lang, `ครบกำหนดวันนี้: ${t.title}`, `Due today: ${t.title}`)
              : tr(lang, `ใกล้ถึงกำหนด (อีก ${d} วัน): ${t.title}`, `Due in ${d}d: ${t.title}`),
          body: tr(
            lang,
            `กำหนดส่ง ${t.dueDate} · Owner: ${t.owner || '-'}`,
            `Due ${t.dueDate} · Owner: ${t.owner || '-'}`
          ),
          projectId: t.projectId,
          projectCode: t.projectCode,
          projectName: t.projectName,
          taskId: t.id,
          timestamp: t.updatedAt,
        });
      }

      if (t.status === 'hold') {
        items.push({
          id: `hold_${t.id}_${t.updatedAt.slice(0, 10)}`,
          kind: 'hold',
          title: tr(lang, `งานสถานะ Hold: ${t.title}`, `Task On Hold: ${t.title}`),
          body: tr(
            lang,
            `ควรติดตามปลดล็อกจุดติดขัด · Owner: ${t.owner || '-'}`,
            `Follow up to unblock · Owner: ${t.owner || '-'}`
          ),
          projectId: t.projectId,
          projectCode: t.projectCode,
          projectName: t.projectName,
          taskId: t.id,
          timestamp: t.updatedAt,
        });
      }
    }

    for (const c of (t.comments ?? []).slice(-3)) {
      const isMention = Boolean(
        who &&
          (c.text.toLowerCase().includes(`@${who}`) ||
            (c.mentions ?? []).some((m) => m.toLowerCase() === who))
      );
      items.push({
        id: `cmt_${c.id}`,
        kind: 'comment',
        title: `${c.author} ${tr(lang, 'แสดงความคิดเห็นใน', 'commented on')} "${t.title}"`,
        body: c.text,
        projectId: t.projectId,
        projectCode: t.projectCode,
        projectName: t.projectName,
        taskId: t.id,
        timestamp: c.createdAt,
        isMention,
      });
    }

    for (const act of (t.activities ?? []).slice(-2)) {
      if (act.action === 'comment' || act.action === 'created') continue;
      items.push({
        id: `act_${act.id}`,
        kind: 'activity',
        title: `${act.actor} · ${t.title}`,
        body: `${act.action}${act.detail ? `: ${act.detail}` : ''}`,
        projectId: t.projectId,
        projectCode: t.projectCode,
        projectName: t.projectName,
        taskId: t.id,
        timestamp: act.createdAt,
      });
    }
  }

  return items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}
