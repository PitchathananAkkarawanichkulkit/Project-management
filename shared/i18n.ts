import type { AppLanguage, DocCategory, PhaseDefinition, ProjectCategory, TaskPriority, TaskStatus } from './types';

const PHASE_EN: Record<string, { label: string; shortLabel: string; description: string }> = {
  discovery: {
    label: '1. Initiation & Scope',
    shortLabel: 'Initiation',
    description: 'Define goals, scope, stakeholders, budget, and success metrics (KPIs).',
  },
  architecture: {
    label: '2. Planning & Design',
    shortLabel: 'Planning',
    description: 'Break down work (WBS), define timeline, resources, and assess key risks.',
  },
  provisioning: {
    label: '3. Preparation',
    shortLabel: 'Prep',
    description: 'Prepare tools, budget approvals, team readiness, and dependencies.',
  },
  integration: {
    label: '4. Execution',
    shortLabel: 'Execution',
    description: 'Deliver core work items, coordinate the team, and resolve blockers.',
  },
  testing: {
    label: '5. Review & QA',
    shortLabel: 'Review',
    description: 'Verify deliverables against acceptance criteria and refine quality.',
  },
  golive: {
    label: '6. Launch & Close',
    shortLabel: 'Launch',
    description: 'Deliver final outputs, hand over guides, and capture lessons learned.',
  },
  other: {
    label: '7. Other',
    shortLabel: 'Other',
    description: 'General tasks, coordination, administration, or ad-hoc items.',
  },
};

const CATEGORY_EN: Record<string, { label: string; description: string }> = {
  general: {
    label: 'General Project',
    description: 'Standard structure for any project from initiation and planning to delivery.',
  },
  business: {
    label: 'Business & Marketing',
    description: 'Business expansion, marketing campaigns, product launches, and KPI tracking.',
  },
  product: {
    label: 'Product & Service',
    description: 'User research, prototyping, pilot testing, and launching products or services.',
  },
  software: {
    label: 'Software & IT',
    description: 'Web/app development, internal systems, integrations, QA/UAT, and release.',
  },
  operations: {
    label: 'Operations & Procurement',
    description: 'Process improvement, vendor procurement, SOPs, and operational initiatives.',
  },
  event: {
    label: 'Event & Campaign',
    description: 'Event planning, venue & vendor coordination, schedules, and post-event wrap-up.',
  },
};

const DOC_CATEGORY_EN: Record<string, { label: string; description: string }> = {
  brd: {
    label: 'Project Brief / Scope',
    description: 'Objectives, KPIs, project scope, and key stakeholders.',
  },
  plan: {
    label: 'Work Plan & Budget',
    description: 'Master plan, milestones, timeline, resources, and budget.',
  },
  spec: {
    label: 'Specifications',
    description: 'Detailed requirements, technical specs, and delivery standards.',
  },
  review: {
    label: 'Review & QA Plan',
    description: 'Acceptance criteria, test checklists, and stakeholder sign-off.',
  },
  sop: {
    label: 'SOP & Handover Guide',
    description: 'Operating procedures, handover docs, and troubleshooting playbooks.',
  },
  risk: {
    label: 'Risk Register',
    description: 'Key risks, likelihood/impact, mitigation plans, and owners.',
  },
  meeting: {
    label: 'Meeting Notes',
    description: 'Agenda, key decisions, and follow-up action items.',
  },
  other: {
    label: 'General Document',
    description: 'Additional notes, reference files, or imported documents.',
  },
};

export function localizePhase(phase: PhaseDefinition, lang: AppLanguage): PhaseDefinition {
  if (lang !== 'en' || phase.isCustom) return phase;
  const en = PHASE_EN[phase.id];
  if (!en) return phase;
  return {
    ...phase,
    label: en.label,
    shortLabel: en.shortLabel,
    description: en.description,
  };
}

export function localizeCategory(
  cat: { id: ProjectCategory; label: string; badge: string; description: string },
  lang: AppLanguage
) {
  if (lang !== 'en') return cat;
  const en = CATEGORY_EN[cat.id];
  if (!en) return cat;
  return { ...cat, label: en.label, description: en.description };
}

export function localizeDocCategory(
  cat: { id: DocCategory; label: string; description: string },
  lang: AppLanguage
) {
  if (lang !== 'en') return cat;
  const en = DOC_CATEGORY_EN[cat.id];
  if (!en) return cat;
  return { ...cat, label: en.label, description: en.description };
}

export function statusLabel(status: TaskStatus, lang: AppLanguage): string {
  const map: Record<TaskStatus, { th: string; en: string }> = {
    todo: { th: 'ยังไม่เริ่ม', en: 'To Do' },
    pending: { th: 'Pending', en: 'Pending' },
    in_progress: { th: 'กำลังทำ', en: 'In Progress' },
    hold: { th: 'Hold', en: 'Hold' },
    done: { th: 'เสร็จสิ้น', en: 'Done' },
  };
  return (map[status] ?? map.todo)[lang];
}

export function priorityLabel(priority: TaskPriority, lang: AppLanguage): string {
  const map: Record<TaskPriority, { th: string; en: string }> = {
    critical: { th: 'Critical (ด่วนมาก)', en: 'Critical' },
    high: { th: 'High (สูง)', en: 'High' },
    medium: { th: 'Medium (กลาง)', en: 'Medium' },
    low: { th: 'Low (ต่ำ)', en: 'Low' },
  };
  return map[priority][lang];
}

export function tr(lang: AppLanguage, th: string, en: string): string {
  return lang === 'en' ? en : th;
}
