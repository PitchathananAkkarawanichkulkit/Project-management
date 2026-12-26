import { daysUntilDate } from './advisor';
import { getPhaseShortLabel } from './templates';
import type {
  ProjectDetailBundle,
  Task,
  WebhookPlatform,
} from './types';

function escapeIcsText(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDate(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

function addOneDayIcs(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function toIcsUtcStamp(date: Date = new Date()): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generates an RFC 5545 .ics calendar file compatible with Google Calendar,
 * Microsoft Outlook, and Apple Calendar.
 */
export function buildProjectIcs(bundle: ProjectDetailBundle): {
  ics: string;
  fileName: string;
  eventCount: number;
} {
  const { project, tasks } = bundle;
  const stamp = toIcsUtcStamp();
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Project Hub//PM Calendar Export//TH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${project.code} - ${project.name}`)}`,
  ];

  let eventCount = 0;

  if (project.targetGoLive && /^\d{4}-\d{2}-\d{2}/.test(project.targetGoLive)) {
    const startStr = toIcsDate(project.targetGoLive);
    const endStr = addOneDayIcs(project.targetGoLive);
    lines.push(
      'BEGIN:VEVENT',
      `UID:project-target-${project.id}@projecthub.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${startStr}`,
      `DTEND;VALUE=DATE:${endStr}`,
      `SUMMARY:${escapeIcsText(`🎯 [${project.code}] Target Go-Live: ${project.name}`)}`,
      `DESCRIPTION:${escapeIcsText(project.description || 'Project Target Delivery Date')}`,
      'END:VEVENT'
    );
    eventCount += 1;
  }

  for (const t of tasks) {
    const hasStart = Boolean(t.startDate && /^\d{4}-\d{2}-\d{2}/.test(t.startDate));
    const hasDue = Boolean(t.dueDate && /^\d{4}-\d{2}-\d{2}/.test(t.dueDate));
    if (!hasStart && !hasDue) continue;

    let startIso = hasStart ? t.startDate.slice(0, 10) : t.dueDate.slice(0, 10);
    let endIso = hasDue ? t.dueDate.slice(0, 10) : t.startDate.slice(0, 10);
    if (endIso < startIso) {
      const tmp = startIso;
      startIso = endIso;
      endIso = tmp;
    }

    const prefix = t.isMilestone ? '◆ ' : t.status === 'done' ? '✓ ' : '';
    const phaseName = t.phase ? getPhaseShortLabel(t.phase, project.customPhases) : '';
    const descParts = [
      t.description || '',
      `Status: ${t.status} | Priority: ${t.priority}`,
      phaseName ? `Phase: ${phaseName}` : '',
      t.owner ? `Owner: ${t.owner}` : '',
      t.assignee ? `Assignee: ${t.assignee}` : '',
    ].filter(Boolean);

    lines.push(
      'BEGIN:VEVENT',
      `UID:task-${t.id}@projecthub.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${toIcsDate(startIso)}`,
      `DTEND;VALUE=DATE:${addOneDayIcs(endIso)}`,
      `SUMMARY:${escapeIcsText(`${prefix}[${project.code}] ${t.title}`)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'END:VEVENT'
    );
    eventCount += 1;
  }

  lines.push('END:VCALENDAR');
  const safeCode = (project.code || 'project').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return {
    ics: `${lines.join('\r\n')}\r\n`,
    fileName: `${safeCode}-calendar-${new Date().toISOString().slice(0, 10)}.ics`,
    eventCount,
  };
}

export function buildProjectDigestText(bundle: ProjectDetailBundle): string {
  const { project, tasks } = bundle;
  const { stats } = project;
  const overdue = tasks.filter(
    (t) => t.status !== 'done' && (daysUntilDate(t.dueDate) ?? 0) < 0
  );
  const dueSoon = tasks.filter((t) => {
    if (t.status === 'done') return false;
    const d = daysUntilDate(t.dueDate);
    return d !== null && d >= 0 && d <= 3;
  });
  const onHold = tasks.filter((t) => t.status === 'hold');
  const pendingApprovals = tasks.filter((t) => t.approvalStatus === 'pending');

  const lines: string[] = [
    `📊 สรุปสถานะโปรเจ็ค: ${project.name} (${project.code})`,
    `ความคืบหน้า: ${stats.progressPercent}% (${stats.doneTasks}/${stats.totalTasks} งาน) · Health: ${stats.healthScore}/100`,
  ];
  if (project.targetGoLive) {
    lines.push(`เป้าหมายแล้วเสร็จ: ${project.targetGoLive}`);
  }
  if (overdue.length > 0) {
    lines.push('', `🔴 งานเลยกำหนด (${overdue.length}):`);
    overdue.slice(0, 5).forEach((t) => {
      lines.push(`- ${t.title} (ส่ง ${t.dueDate}${t.owner ? ` · ${t.owner}` : ''})`);
    });
  }
  if (dueSoon.length > 0) {
    lines.push('', `🟡 ใกล้ถึงกำหนดภายใน 3 วัน (${dueSoon.length}):`);
    dueSoon.slice(0, 5).forEach((t) => {
      lines.push(`- ${t.title} (ส่ง ${t.dueDate}${t.owner ? ` · ${t.owner}` : ''})`);
    });
  }
  if (onHold.length > 0) {
    lines.push('', `⏸ งานติด Hold (${onHold.length}):`);
    onHold.slice(0, 5).forEach((t) => {
      lines.push(`- ${t.title}${t.owner ? ` (${t.owner})` : ''}`);
    });
  }
  if (pendingApprovals.length > 0) {
    lines.push('', `✅ งานรออนุมัติ (${pendingApprovals.length}):`);
    pendingApprovals.slice(0, 5).forEach((t) => {
      lines.push(`- ${t.title}${t.owner ? ` (${t.owner})` : ''}`);
    });
  }
  return lines.join('\n');
}

export function buildTaskNotificationText(projectName: string, projectCode: string, task: Task): string {
  const lines = [
    `📌 [${projectCode}] ${projectName}`,
    `งาน: ${task.isMilestone ? '◆ ' : ''}${task.title}`,
    `สถานะ: ${task.status} · ความสำคัญ: ${task.priority}`,
  ];
  if (task.owner) lines.push(`Owner: ${task.owner}`);
  if (task.dueDate) lines.push(`กำหนดส่ง: ${task.dueDate}`);
  if (task.approvalStatus && task.approvalStatus !== 'none') {
    lines.push(`การอนุมัติ: ${task.approvalStatus}${task.approvalBy ? ` โดย ${task.approvalBy}` : ''}`);
  }
  if (task.description) lines.push(`รายละเอียด: ${task.description.slice(0, 180)}`);
  return lines.join('\n');
}

export function formatWebhookPayload(
  platform: WebhookPlatform,
  title: string,
  text: string
): Record<string, unknown> {
  switch (platform) {
    case 'teams':
      return {
        '@type': 'MessageCard',
        '@context': 'https://schema.org/extensions',
        themeColor: '4F81FF',
        summary: title,
        title,
        text: text.replace(/\n/g, '  \n'),
      };
    case 'discord':
      return {
        content: `**${title}**\n${text}`,
      };
    case 'slack':
      return {
        text: `*${title}*\n${text}`,
      };
    default:
      return {
        title,
        text,
        message: `${title}\n${text}`,
      };
  }
}

export function formatMinutesAsDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
