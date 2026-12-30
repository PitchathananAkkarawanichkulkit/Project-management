import type {
  AppLanguage,
  AutomationRule,
  Task,
  TaskActivity,
  TaskStatus,
  UpdateTaskInput,
} from './types';

export interface UnresolvedDependency {
  id: string;
  title: string;
  status: TaskStatus;
}

export class DependencyBlockedError extends Error {
  statusCode = 409;
  code = 'DEPENDENCY_BLOCKED';
  unresolvedDependencies: UnresolvedDependency[];

  constructor(unresolved: UnresolvedDependency[], lang: AppLanguage = 'th') {
    super(formatDependencyBlockedMessage(unresolved, lang));
    this.name = 'DependencyBlockedError';
    this.unresolvedDependencies = unresolved;
  }
}

export function getUnresolvedDependencies(
  dependsOn: string[] | undefined,
  tasks: Array<Pick<Task, 'id' | 'title' | 'status'>>,
  selfId?: string
): UnresolvedDependency[] {
  if (!dependsOn || dependsOn.length === 0) return [];
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const unresolved: UnresolvedDependency[] = [];
  for (const rawId of dependsOn) {
    const depId = (rawId || '').trim();
    if (!depId || depId === selfId || seen.has(depId)) continue;
    seen.add(depId);
    const dep = taskMap.get(depId);
    if (dep && dep.status !== 'done') {
      unresolved.push({ id: dep.id, title: dep.title, status: dep.status });
    }
  }
  return unresolved;
}

export function formatDependencyBlockedMessage(
  unresolved: Array<{ title: string }>,
  lang: AppLanguage = 'th'
): string {
  const shown = unresolved
    .slice(0, 3)
    .map((d) => `"${d.title}"`)
    .join(', ');
  const remaining = unresolved.length - 3;
  if (lang === 'en') {
    const extra = remaining > 0 ? ` and ${remaining} more` : '';
    return `Cannot mark as Done: finish ${shown}${extra} first`;
  }
  const extra = remaining > 0 ? ` และอีก ${remaining} งาน` : '';
  return `ปิดงานไม่ได้: ต้องทำ ${shown}${extra} ให้เสร็จสิ้นก่อน`;
}

export const DEFAULT_AUTOMATION_RULES: AutomationRule[] = [
  {
    id: 'rule_subtasks_done_complete_parent',
    name: 'เมื่อ Sub-tasks เสร็จครบทุกข้อ → เปลี่ยนงานหลักเป็น "เสร็จสิ้น" อัตโนมัติ',
    enabled: true,
    trigger: 'all_subtasks_done',
    action: 'mark_task_done',
  },
  {
    id: 'rule_done_complete_subtasks',
    name: 'เมื่อติ๊กงานหลักเป็น "เสร็จสิ้น" → ติ๊ก Sub-tasks ทั้งหมดเสร็จตาม',
    enabled: false,
    trigger: 'task_marked_done',
    action: 'complete_all_subtasks',
  },
  {
    id: 'rule_hold_add_blocked_tag',
    name: 'เมื่อสถานะเปลี่ยนเป็น Hold → ติดแท็ก #Blocked อัตโนมัติ',
    enabled: true,
    trigger: 'status_changed_hold',
    action: 'add_tag_blocked',
  },
  {
    id: 'rule_overdue_set_high',
    name: 'เมื่อกำหนดส่งเลยวันแล้ว → ยกระดับความสำคัญเป็น High อัตโนมัติ',
    enabled: false,
    trigger: 'task_overdue',
    action: 'set_priority_high',
  },
];

function makeActId(): string {
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Computes human-readable activity log entries when a task is modified,
 * and applies enabled Workflow Automation Rules cleanly.
 */
export function applyTaskUpdateWithRules(
  existing: Task,
  patch: UpdateTaskInput,
  rules: AutomationRule[] = [],
  nowIsoStr: string = new Date().toISOString(),
  options?: { blockAutoComplete?: boolean }
): {
  next: Task;
  triggeredRuleNames: string[];
} {
  const actor = (patch.actor ?? '').trim() || 'Team';
  const nextActivities: TaskActivity[] = [...(patch.activities ?? existing.activities ?? [])];

  const log = (action: string, detail?: string) => {
    nextActivities.push({
      id: makeActId(),
      actor,
      action,
      detail,
      createdAt: nowIsoStr,
    });
  };

  if (patch.status !== undefined && patch.status !== existing.status) {
    log('status', `${existing.status} → ${patch.status}`);
  }
  if (patch.phase !== undefined && patch.phase !== existing.phase) {
    log('phase', `${existing.phase || 'Unassigned'} → ${patch.phase || 'Unassigned'}`);
  }
  if (patch.owner !== undefined && patch.owner !== existing.owner) {
    log('owner', `${existing.owner || '-'} → ${patch.owner || '-'}`);
  }
  if (patch.priority !== undefined && patch.priority !== existing.priority) {
    log('priority', `${existing.priority} → ${patch.priority}`);
  }
  if (patch.dueDate !== undefined && patch.dueDate !== existing.dueDate) {
    log('dueDate', `${existing.dueDate || '-'} → ${patch.dueDate || '-'}`);
  }
  if (patch.isMilestone !== undefined && patch.isMilestone !== Boolean(existing.isMilestone)) {
    log('milestone', patch.isMilestone ? 'Marked as Milestone' : 'Unmarked Milestone');
  }
  if (
    patch.approvalStatus !== undefined &&
    patch.approvalStatus !== (existing.approvalStatus ?? 'none')
  ) {
    const labelMap: Record<string, string> = {
      none: 'Removed Approval',
      pending: 'Requested Approval',
      approved: 'Approved ✓',
      changes_requested: 'Requested Changes',
      rejected: 'Rejected',
    };
    const notePart = patch.approvalNote ? ` — "${patch.approvalNote}"` : '';
    log('approval', `${labelMap[patch.approvalStatus] ?? patch.approvalStatus}${notePart}`);
  }
  if (
    patch.loggedMinutes !== undefined &&
    patch.loggedMinutes !== (existing.loggedMinutes ?? 0)
  ) {
    const delta = patch.loggedMinutes - (existing.loggedMinutes ?? 0);
    if (delta > 0) {
      log('time', `+${delta}m (total ${patch.loggedMinutes}m)`);
    }
  }
  if (
    patch.attachments !== undefined &&
    patch.attachments.length > (existing.attachments?.length ?? 0)
  ) {
    const newest = patch.attachments[patch.attachments.length - 1];
    log('attachment', `Added ${newest.name}`);
  }
  if (
    patch.comments !== undefined &&
    patch.comments.length > (existing.comments?.length ?? 0)
  ) {
    const latest = patch.comments[patch.comments.length - 1];
    log('comment', `${latest.author}: ${latest.text.slice(0, 80)}`);
  }

  let next: Task = {
    ...existing,
    title: patch.title !== undefined ? patch.title : existing.title,
    description: patch.description !== undefined ? patch.description : existing.description,
    phase: patch.phase !== undefined ? patch.phase : existing.phase,
    status: patch.status !== undefined ? patch.status : existing.status,
    priority: patch.priority !== undefined ? patch.priority : existing.priority,
    owner: patch.owner !== undefined ? patch.owner : existing.owner,
    assignee: patch.assignee !== undefined ? patch.assignee : existing.assignee,
    startDate: patch.startDate !== undefined ? patch.startDate : existing.startDate,
    dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
    subtasks: patch.subtasks !== undefined ? patch.subtasks : existing.subtasks,
    tags: patch.tags !== undefined ? [...patch.tags] : [...existing.tags],
    isMilestone:
      patch.isMilestone !== undefined ? patch.isMilestone : Boolean(existing.isMilestone),
    dependsOn:
      patch.dependsOn !== undefined ? [...patch.dependsOn] : [...(existing.dependsOn ?? [])],
    sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : (existing.sortOrder ?? 0),
    comments:
      patch.comments !== undefined ? [...patch.comments] : [...(existing.comments ?? [])],
    customFields:
      patch.customFields !== undefined
        ? { ...patch.customFields }
        : { ...(existing.customFields ?? {}) },
    approvalStatus:
      patch.approvalStatus !== undefined
        ? patch.approvalStatus
        : (existing.approvalStatus ?? 'none'),
    approvalBy:
      patch.approvalBy !== undefined ? patch.approvalBy : (existing.approvalBy ?? ''),
    approvalAt:
      patch.approvalAt !== undefined ? patch.approvalAt : (existing.approvalAt ?? ''),
    approvalNote:
      patch.approvalNote !== undefined ? patch.approvalNote : (existing.approvalNote ?? ''),
    attachments:
      patch.attachments !== undefined
        ? [...patch.attachments]
        : [...(existing.attachments ?? [])],
    estimatedHours:
      patch.estimatedHours !== undefined
        ? patch.estimatedHours
        : (existing.estimatedHours ?? 0),
    loggedMinutes:
      patch.loggedMinutes !== undefined
        ? patch.loggedMinutes
        : (existing.loggedMinutes ?? 0),
    timerStartedAt:
      patch.timerStartedAt !== undefined
        ? patch.timerStartedAt
        : (existing.timerStartedAt ?? ''),
    activities: nextActivities.slice(-40),
    updatedAt: nowIsoStr,
  };

  const triggeredRuleNames: string[] = [];
  const activeRules = (rules ?? []).filter((r) => r && r.enabled);
  const todayIso = nowIsoStr.slice(0, 10);

  for (const rule of activeRules) {
    // 1. All subtasks completed -> mark parent done (skip if blocked by unfinished dependencies)
    if (
      !options?.blockAutoComplete &&
      rule.trigger === 'all_subtasks_done' &&
      rule.action === 'mark_task_done' &&
      patch.subtasks !== undefined &&
      next.subtasks.length > 0 &&
      next.subtasks.every((s) => s.isCompleted) &&
      next.status !== 'done' &&
      patch.status === undefined
    ) {
      next = { ...next, status: 'done' };
      triggeredRuleNames.push(rule.name);
      log('rule', `Auto: ${rule.name}`);
    }

    // 2. Task marked done -> complete all subtasks
    if (
      rule.trigger === 'task_marked_done' &&
      rule.action === 'complete_all_subtasks' &&
      patch.status === 'done' &&
      existing.status !== 'done' &&
      next.subtasks.some((s) => !s.isCompleted)
    ) {
      next = {
        ...next,
        subtasks: next.subtasks.map((s) => ({ ...s, isCompleted: true })),
      };
      triggeredRuleNames.push(rule.name);
      log('rule', `Auto: ${rule.name}`);
    }

    // 3. Status changed to hold -> add #Blocked tag
    if (
      rule.trigger === 'status_changed_hold' &&
      rule.action === 'add_tag_blocked' &&
      patch.status === 'hold' &&
      existing.status !== 'hold' &&
      !next.tags.some((t) => t.toLowerCase() === 'blocked')
    ) {
      next = { ...next, tags: [...next.tags, 'Blocked'] };
      triggeredRuleNames.push(rule.name);
      log('rule', `Auto: ${rule.name}`);
    }

    // 4. Due date overdue -> escalate priority to high
    if (
      rule.trigger === 'task_overdue' &&
      rule.action === 'set_priority_high' &&
      next.status !== 'done' &&
      next.dueDate &&
      next.dueDate < todayIso &&
      (next.priority === 'low' || next.priority === 'medium')
    ) {
      next = { ...next, priority: 'high' };
      triggeredRuleNames.push(rule.name);
      log('rule', `Auto: ${rule.name}`);
    }
  }

  next.activities = nextActivities.slice(-40);
  return { next, triggeredRuleNames };
}
