import { getAllPhases, getPhaseShortLabel } from './templates';
import type {
  AlertItem,
  DocCategory,
  DocumentItem,
  GuidelineItem,
  NextStepRecommendation,
  PhaseDefinition,
  Project,
  ProjectPhase,
  ProjectStats,
  Task,
} from './types';

export function getPhaseIndex(phase: ProjectPhase, customPhases?: PhaseDefinition[]): number {
  const list = getAllPhases(customPhases);
  return list.findIndex((p) => p.id === phase);
}

export function getNextPhase(
  phase: ProjectPhase,
  customPhases?: PhaseDefinition[]
): ProjectPhase | null {
  const list = getAllPhases(customPhases);
  const idx = list.findIndex((p) => p.id === phase);
  if (idx < 0 || idx >= list.length - 1) return null;
  return list[idx + 1].id;
}

export function daysUntilDate(isoDate: string, now: Date = new Date()): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const target = new Date(`${isoDate.slice(0, 10)}T23:59:59`);
  if (Number.isNaN(target.getTime())) return null;
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - todayStart.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function computeProjectStats(
  tasks: Task[],
  documents: DocumentItem[],
  guidelines: GuidelineItem[],
  now: Date = new Date()
): ProjectStats {
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const holdTasks = tasks.filter((t) => t.status === 'hold').length;
  const pendingTasks = tasks.filter((t) => t.status === 'pending').length;
  const inProgressTasks = tasks.filter((t) => t.status === 'in_progress').length;

  let overdueTasks = 0;
  let dueSoonTasks = 0;
  for (const t of tasks) {
    if (t.status === 'done' || !t.dueDate) continue;
    const days = daysUntilDate(t.dueDate, now);
    if (days === null) continue;
    if (days < 0) overdueTasks += 1;
    else if (days <= 3) dueSoonTasks += 1;
  }

  const totalDocs = documents.length;
  const approvedDocs = documents.filter((d) => d.status === 'approved').length;

  const totalGuidelines = guidelines.length;
  const completedGuidelines = guidelines.filter((g) => g.isCompleted).length;

  const totalWorkUnits = totalTasks + totalGuidelines;
  const completedUnits = doneTasks + completedGuidelines;
  const progressPercent =
    totalWorkUnits === 0 ? 0 : Math.round((completedUnits / totalWorkUnits) * 100);

  let healthScore = 100;
  healthScore -= holdTasks * 14;
  healthScore -= overdueTasks * 10;
  if (totalDocs === 0) healthScore -= 15;
  if (totalTasks > 0 && doneTasks === 0 && inProgressTasks === 0) healthScore -= 10;
  const criticalPendingGuidelines = guidelines.filter(
    (g) => !g.isCompleted && g.priority === 'critical'
  ).length;
  healthScore -= Math.min(20, criticalPendingGuidelines * 4);
  healthScore = Math.max(15, Math.min(100, healthScore));

  return {
    totalTasks,
    doneTasks,
    holdTasks,
    pendingTasks,
    inProgressTasks,
    overdueTasks,
    dueSoonTasks,
    totalDocs,
    approvedDocs,
    totalGuidelines,
    completedGuidelines,
    progressPercent,
    healthScore,
  };
}

export function computeProjectAlerts(
  project: Project,
  tasks: Task[],
  now: Date = new Date()
): AlertItem[] {
  const alerts: AlertItem[] = [];

  // 1. Overdue & Due Soon Tasks
  for (const t of tasks) {
    if (t.status === 'done' || !t.dueDate) continue;
    const days = daysUntilDate(t.dueDate, now);
    if (days === null) continue;
    if (days < 0) {
      alerts.push({
        id: `alert-overdue-${t.id}`,
        severity: 'critical',
        title: `งานเลยกำหนด ${Math.abs(days)} วัน: ${t.title}`,
        detail: `กำหนดส่ง ${t.dueDate} (${t.assignee || 'ยังไม่ระบุผู้รับผิดชอบ'})`,
        source: 'overdue',
        targetTab: 'tasks',
        taskId: t.id,
      });
    } else if (days <= 3) {
      alerts.push({
        id: `alert-duesoon-${t.id}`,
        severity: 'warning',
        title: `ใกล้ครบกำหนดใน ${days === 0 ? 'วันนี้' : `${days} วัน`}: ${t.title}`,
        detail: `กำหนดส่ง ${t.dueDate} — ควรเร่งปิดงานในเฟส ${getPhaseShortLabel(t.phase, project.customPhases)}`,
        source: 'due-soon',
        targetTab: 'tasks',
        taskId: t.id,
      });
    }
  }

  // 2. On-Hold Tasks
  for (const t of tasks.filter((x) => x.status === 'hold')) {
    alerts.push({
      id: `alert-hold-${t.id}`,
      severity: 'critical',
      title: `งานพักชั่วคราว (Hold): ${t.title}`,
      detail: t.description || 'ต้องติดตามประเด็นและพิจารณาเปิดดำเนินการต่อ',
      source: 'hold',
      targetTab: 'tasks',
      taskId: t.id,
    });
  }

  // 3. Project Target Completion Deadline Check
  const openTasksCount = tasks.filter((t) => t.status !== 'done').length;
  const daysToTarget = daysUntilDate(project.targetGoLive, now);
  if (daysToTarget !== null && openTasksCount > 0) {
    if (daysToTarget < 0) {
      alerts.push({
        id: 'alert-project-deadline-overdue',
        severity: 'critical',
        title: `โปรเจ็คเลยกำหนดเป้าหมายแล้ว ${Math.abs(daysToTarget)} วัน`,
        detail: `เป้าหมาย ${project.targetGoLive} — ยังเหลืองานค้างอีก ${openTasksCount} รายการ`,
        source: 'deadline',
        targetTab: 'tasks',
      });
    } else if (daysToTarget <= 7) {
      alerts.push({
        id: 'alert-project-deadline-soon',
        severity: 'warning',
        title: `ใกล้ถึงวันเป้าหมายโปรเจ็คในอีก ${daysToTarget === 0 ? 'วันนี้' : `${daysToTarget} วัน`}`,
        detail: `เป้าหมาย ${project.targetGoLive} — ยังเหลืองานค้าง ${openTasksCount} รายการ`,
        source: 'deadline',
        targetTab: 'tasks',
      });
    }
  }

  return alerts;
}

interface RequiredDocRule {
  category: DocCategory;
  minPhase: ProjectPhase;
  docTitle: string;
  reason: string;
}

const REQUIRED_DOC_RULES: RequiredDocRule[] = [
  {
    category: 'brd',
    minPhase: 'discovery',
    docTitle: 'Project Brief & Scope',
    reason: 'ยังไม่มีเอกสารขอบเขตงานและเป้าหมาย (Project Brief) เพื่อยืนยัน KPI และขอบเขตก่อนวางแผน',
  },
  {
    category: 'plan',
    minPhase: 'architecture',
    docTitle: 'Work Plan & Milestones',
    reason: 'ยังไม่มีเอกสารแผนดำเนินงานและไทม์ไลน์หลัก (Work Plan) สำหรับติดตามเป้าหมายแต่ละเฟส',
  },
  {
    category: 'review',
    minPhase: 'integration',
    docTitle: 'Review & Acceptance Checklist',
    reason: 'เข้าสู่ช่วงดำเนินงานแล้ว ควรเตรียมเกณฑ์ตรวจสอบและรับมอบงานไว้ล่วงหน้า',
  },
  {
    category: 'sop',
    minPhase: 'testing',
    docTitle: 'Handover & Operations Guide',
    reason: 'ก่อนปิดโปรเจ็คควรมีคู่มือปฏิบัติงานและแผนส่งมอบ เพื่อให้ทีมดูแลต่อได้ราบรื่น',
  },
];

export function computeNextStepRecommendations(
  project: Project,
  tasks: Task[],
  documents: DocumentItem[],
  guidelines: GuidelineItem[],
  now: Date = new Date()
): NextStepRecommendation[] {
  const recs: NextStepRecommendation[] = [];
  const currentPhaseIdx = getPhaseIndex(project.phase);

  // 1. Overdue tasks first
  const overdue = tasks.filter(
    (t) => t.status !== 'done' && t.dueDate && (daysUntilDate(t.dueDate, now) ?? 1) < 0
  );
  for (const task of overdue.slice(0, 2)) {
    recs.push({
      id: `rec-overdue-${task.id}`,
      title: `เร่งปิดงานเลยกำหนด: ${task.title}`,
      reason: `เลยกำหนดส่ง (${task.dueDate}) แล้ว ควรดำเนินการทันทีเพื่อไม่ให้กระทบแผนหลัก`,
      urgency: 'critical',
      phase: task.phase,
      category: 'risk',
      actionLabel: 'เปิดดูงานนี้',
      suggestedActionType: 'open-task',
      suggestedPayload: { taskId: task.id },
    });
  }

  // 2. On-Hold tasks
  const onHold = tasks.filter((t) => t.status === 'hold');
  for (const task of onHold.slice(0, 2)) {
    recs.push({
      id: `rec-hold-${task.id}`,
      title: `ติดตามงานที่พักไว้ (Hold): ${task.title}`,
      reason: 'งานนี้อยู่ในสถานะ Hold ซึ่งอาจทำให้แผนดำเนินงานหรือวันส่งมอบล่าช้า',
      urgency: 'critical',
      phase: task.phase,
      category: 'risk',
      actionLabel: 'เปิดดูงานนี้',
      suggestedActionType: 'open-task',
      suggestedPayload: { taskId: task.id },
    });
  }

  // 3. Missing essential project documents
  const existingDocCategories = new Set(documents.map((d) => d.category));
  for (const rule of REQUIRED_DOC_RULES) {
    const ruleIdx = getPhaseIndex(rule.minPhase);
    if (currentPhaseIdx >= 0 && currentPhaseIdx >= ruleIdx && !existingDocCategories.has(rule.category)) {
      recs.push({
        id: `rec-doc-${rule.category}`,
        title: `จัดทำเอกสาร ${rule.docTitle}`,
        reason: rule.reason,
        urgency: currentPhaseIdx > ruleIdx ? 'critical' : 'high',
        phase: project.phase,
        category: 'document',
        actionLabel: 'ให้ AI ร่างเอกสารนี้',
        suggestedActionType: 'draft-doc',
        suggestedPayload: {
          docCategory: rule.category,
          docTitle: `${rule.docTitle} — ${project.name}`,
        },
      });
    }
  }

  // 4. Incomplete critical guidelines
  const criticalGuidelines = guidelines.filter(
    (g) =>
      !g.isCompleted &&
      g.priority === 'critical' &&
      currentPhaseIdx >= 0 &&
      getPhaseIndex(g.phase) >= 0 &&
      getPhaseIndex(g.phase) <= currentPhaseIdx
  );
  if (criticalGuidelines.length > 0) {
    const first = criticalGuidelines[0];
    recs.push({
      id: `rec-guide-${first.id}`,
      title: `ตรวจเช็ครายการสำคัญ: ${first.title}`,
      reason: `${first.whyItMatters} (ยังมีเช็คลิสต์สำคัญค้างอีก ${criticalGuidelines.length} รายการ)`,
      urgency: 'high',
      phase: first.phase,
      category: 'guideline',
      actionLabel: 'เปิดหน้าเช็คลิสต์',
      suggestedActionType: 'open-guidelines',
    });
  }

  // 5. Next highest-priority open task in current phase
  const priorityRank: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  const currentPhaseOpenTasks = tasks
    .filter(
      (t) =>
        t.phase === project.phase &&
        (t.status === 'todo' || t.status === 'pending' || t.status === 'in_progress')
    )
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  if (currentPhaseOpenTasks.length > 0) {
    const nextTask = currentPhaseOpenTasks[0];
    recs.push({
      id: `rec-task-${nextTask.id}`,
      title: `ลงมือทำขั้นตอนถัดไป: ${nextTask.title}`,
      reason:
        nextTask.status === 'in_progress'
          ? 'งานนี้กำลังดำเนินการอยู่ในเฟสปัจจุบัน ควรปิดให้เสร็จก่อนขยับไปเฟสถัดไป'
          : 'เป็นงานที่มีลำดับความสำคัญสูงสุดที่ยังไม่ได้เริ่มในเฟสปัจจุบัน',
      urgency: nextTask.priority === 'critical' ? 'critical' : 'medium',
      phase: nextTask.phase,
      category: 'task',
      actionLabel: 'ไปที่งานนี้',
      suggestedActionType: 'open-task',
      suggestedPayload: { taskId: nextTask.id },
    });
  }

  // 6. Phase advancement readiness gate
  const currentPhaseTasks = project.phase ? tasks.filter((t) => t.phase === project.phase) : [];
  const allCurrentPhaseTasksDone =
    currentPhaseTasks.length > 0 && currentPhaseTasks.every((t) => t.status === 'done');
  const nextPhase = getNextPhase(project.phase, project.customPhases);

  if (allCurrentPhaseTasksDone && criticalGuidelines.length === 0 && nextPhase) {
    const nextPhaseInfo = getAllPhases(project.customPhases).find((p) => p.id === nextPhase);
    recs.push({
      id: `rec-advance-${nextPhase}`,
      title: `พร้อมเข้าสู่เฟสถัดไป: ${nextPhaseInfo?.label ?? nextPhase}`,
      reason: 'งานหลักและเช็คลิสต์สำคัญของเฟสปัจจุบันเสร็จครบแล้ว สามารถขยับเฟสโปรเจ็คได้ทันที',
      urgency: 'high',
      phase: nextPhase,
      category: 'guideline',
      actionLabel: `ขยับไปเฟส ${nextPhaseInfo?.shortLabel ?? nextPhase}`,
      suggestedActionType: 'advance-phase',
      suggestedPayload: { nextPhase },
    });
  }

  return recs.slice(0, 6);
}
