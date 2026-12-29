import { daysUntilDate } from './advisor';
import type {
  AppLanguage,
  CrossProjectTask,
  ProjectWithStats,
} from './types';

export interface ProjectExecutiveRow {
  id: string;
  code: string;
  name: string;
  clientName: string;
  status: string;
  targetGoLive: string;
  healthScore: number;
  progressPercent: number;
  totalTasks: number;
  doneTasks: number;
  overdueTasks: number;
  holdTasks: number;
  pendingApprovals: number;
  milestonesTotal: number;
  milestonesDone: number;
  estimatedHours: number;
  loggedHours: number;
  numericSums: Array<{ name: string; unit: string; total: number }>;
}

export interface TeamWorkloadRow {
  person: string;
  totalTasks: number;
  doneTasks: number;
  openTasks: number;
  overdueTasks: number;
  holdTasks: number;
  loggedHours: number;
  estimatedHours: number;
  projectCodes: string[];
  loadLevel: 'overloaded' | 'balanced' | 'light';
}

export interface CustomFieldPortfolioTotal {
  key: string;
  name: string;
  unit: string;
  total: number;
  byProject: Array<{ projectCode: string; projectName: string; value: number }>;
}

export interface ExecutivePortfolioSummary {
  generatedAt: string;
  totalProjects: number;
  activeProjects: number;
  completedProjects: number;
  avgHealthScore: number;
  totalTasks: number;
  doneTasks: number;
  overallProgressPct: number;
  totalOverdue: number;
  totalHold: number;
  totalPendingApprovals: number;
  totalMilestones: number;
  doneMilestones: number;
  totalEstimatedHours: number;
  totalLoggedHours: number;
  timeUtilizationPct: number;
  projectRows: ProjectExecutiveRow[];
  teamWorkload: TeamWorkloadRow[];
  customFieldTotals: CustomFieldPortfolioTotal[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeExecutivePortfolioSummary(
  projects: ProjectWithStats[],
  allTasks: CrossProjectTask[],
  now: Date = new Date()
): ExecutivePortfolioSummary {
  const tasksByProject = new Map<string, CrossProjectTask[]>();
  for (const t of allTasks) {
    const arr = tasksByProject.get(t.projectId) ?? [];
    arr.push(t);
    tasksByProject.set(t.projectId, arr);
  }

  const cfPortfolioMap = new Map<string, CustomFieldPortfolioTotal>();
  const projectRows: ProjectExecutiveRow[] = [];

  for (const p of projects) {
    const pTasks = tasksByProject.get(p.id) ?? [];
    const estHrs = round1(
      pTasks.reduce((sum, t) => sum + (Number(t.estimatedHours) || 0), 0)
    );
    const logHrs = round1(
      pTasks.reduce((sum, t) => sum + (Number(t.loggedMinutes) || 0), 0) / 60
    );
    const pendingApprovals = pTasks.filter((t) => t.approvalStatus === 'pending').length;
    const milestones = pTasks.filter((t) => Boolean(t.isMilestone));
    const milestonesDone = milestones.filter((t) => t.status === 'done').length;

    const numericSums: Array<{ name: string; unit: string; total: number }> = [];
    for (const cf of (p.customFields ?? []).filter((f) => f.type === 'number')) {
      const sum = pTasks.reduce((acc, t) => {
        const val = Number(t.customFields?.[cf.id] ?? '');
        return Number.isFinite(val) ? acc + val : acc;
      }, 0);
      const unit = (cf.unit ?? '').trim();
      numericSums.push({ name: cf.name, unit, total: sum });

      const key = `${cf.name.trim().toLowerCase()}::${unit.toLowerCase()}`;
      const existing = cfPortfolioMap.get(key) ?? {
        key,
        name: cf.name.trim(),
        unit,
        total: 0,
        byProject: [],
      };
      existing.total += sum;
      if (sum !== 0) {
        existing.byProject.push({ projectCode: p.code, projectName: p.name, value: sum });
      }
      cfPortfolioMap.set(key, existing);
    }

    projectRows.push({
      id: p.id,
      code: p.code,
      name: p.name,
      clientName: p.clientName || 'Internal',
      status: p.status,
      targetGoLive: p.targetGoLive || '',
      healthScore: p.stats.healthScore,
      progressPercent: p.stats.progressPercent,
      totalTasks: p.stats.totalTasks,
      doneTasks: p.stats.doneTasks,
      overdueTasks: p.stats.overdueTasks,
      holdTasks: p.stats.holdTasks,
      pendingApprovals,
      milestonesTotal: milestones.length,
      milestonesDone,
      estimatedHours: estHrs,
      loggedHours: logHrs,
      numericSums,
    });
  }

  // Team workload aggregation across ALL projects
  const peopleMap = new Map<
    string,
    {
      person: string;
      totalTasks: number;
      doneTasks: number;
      openTasks: number;
      overdueTasks: number;
      holdTasks: number;
      loggedMins: number;
      estimatedHours: number;
      projectSet: Set<string>;
    }
  >();

  for (const t of allTasks) {
    const rawPerson = (t.owner || t.assignee || '').trim() || 'Unassigned';
    const key = rawPerson.toLowerCase();
    const entry = peopleMap.get(key) ?? {
      person: rawPerson,
      totalTasks: 0,
      doneTasks: 0,
      openTasks: 0,
      overdueTasks: 0,
      holdTasks: 0,
      loggedMins: 0,
      estimatedHours: 0,
      projectSet: new Set<string>(),
    };
    entry.totalTasks += 1;
    if (t.status === 'done') {
      entry.doneTasks += 1;
    } else {
      entry.openTasks += 1;
      const d = daysUntilDate(t.dueDate, now);
      if (d !== null && d < 0) entry.overdueTasks += 1;
      if (t.status === 'hold') entry.holdTasks += 1;
    }
    entry.loggedMins += Number(t.loggedMinutes) || 0;
    entry.estimatedHours += Number(t.estimatedHours) || 0;
    if (t.projectCode) entry.projectSet.add(t.projectCode);
    peopleMap.set(key, entry);
  }

  const teamWorkload: TeamWorkloadRow[] = Array.from(peopleMap.values())
    .map((e) => {
      const loadLevel: TeamWorkloadRow['loadLevel'] =
        e.openTasks >= 8 || e.overdueTasks >= 2
          ? 'overloaded'
          : e.openTasks >= 4
          ? 'balanced'
          : 'light';
      return {
        person: e.person,
        totalTasks: e.totalTasks,
        doneTasks: e.doneTasks,
        openTasks: e.openTasks,
        overdueTasks: e.overdueTasks,
        holdTasks: e.holdTasks,
        loggedHours: round1(e.loggedMins / 60),
        estimatedHours: round1(e.estimatedHours),
        projectCodes: Array.from(e.projectSet),
        loadLevel,
      };
    })
    .sort((a, b) => b.openTasks - a.openTasks || b.overdueTasks - a.overdueTasks);

  const totalTasks = projects.reduce((s, p) => s + p.stats.totalTasks, 0);
  const doneTasks = projects.reduce((s, p) => s + p.stats.doneTasks, 0);
  const totalEstimatedHours = round1(
    projectRows.reduce((s, r) => s + r.estimatedHours, 0)
  );
  const totalLoggedHours = round1(
    projectRows.reduce((s, r) => s + r.loggedHours, 0)
  );

  return {
    generatedAt: now.toISOString(),
    totalProjects: projects.length,
    activeProjects: projects.filter((p) => p.status === 'active').length,
    completedProjects: projects.filter((p) => p.status === 'completed').length,
    avgHealthScore:
      projects.length === 0
        ? 0
        : Math.round(projects.reduce((s, p) => s + p.stats.healthScore, 0) / projects.length),
    totalTasks,
    doneTasks,
    overallProgressPct: totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100),
    totalOverdue: projects.reduce((s, p) => s + p.stats.overdueTasks, 0),
    totalHold: projects.reduce((s, p) => s + p.stats.holdTasks, 0),
    totalPendingApprovals: projectRows.reduce((s, r) => s + r.pendingApprovals, 0),
    totalMilestones: projectRows.reduce((s, r) => s + r.milestonesTotal, 0),
    doneMilestones: projectRows.reduce((s, r) => s + r.milestonesDone, 0),
    totalEstimatedHours,
    totalLoggedHours,
    timeUtilizationPct:
      totalEstimatedHours > 0
        ? Math.round((totalLoggedHours / totalEstimatedHours) * 100)
        : 0,
    projectRows,
    teamWorkload,
    customFieldTotals: Array.from(cfPortfolioMap.values()).sort((a, b) => b.total - a.total),
  };
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildExecutiveReportHtml(
  summary: ExecutivePortfolioSummary,
  lang: AppLanguage
): string {
  const title =
    lang === 'en'
      ? 'Executive Portfolio Summary Report'
      : 'รายงานสรุปภาพรวมผู้บริหารข้ามทุกโปรเจ็ค (Executive Portfolio Report)';
  const dateStr = new Date(summary.generatedAt).toLocaleString(
    lang === 'en' ? 'en-US' : 'th-TH'
  );

  const projectTrs = summary.projectRows
    .map(
      (r) => `<tr>
        <td><strong>${escapeHtml(r.code)}</strong></td>
        <td>${escapeHtml(r.name)}<br/><span style="color:#64748b;font-size:11px">${escapeHtml(r.clientName)}</span></td>
        <td>${r.healthScore}/100</td>
        <td>${r.progressPercent}% (${r.doneTasks}/${r.totalTasks})</td>
        <td style="color:${r.overdueTasks > 0 ? '#e11d48' : '#334155'}">${r.overdueTasks}</td>
        <td>${r.holdTasks}</td>
        <td>${r.pendingApprovals}</td>
        <td>${r.loggedHours}h / ${r.estimatedHours}h</td>
        <td>${escapeHtml(r.targetGoLive || 'TBD')}</td>
      </tr>`
    )
    .join('');

  const teamTrs = summary.teamWorkload
    .map(
      (w) => `<tr>
        <td><strong>${escapeHtml(w.person)}</strong></td>
        <td>${escapeHtml(w.projectCodes.join(', ') || '-')}</td>
        <td>${w.openTasks}</td>
        <td>${w.doneTasks}</td>
        <td style="color:${w.overdueTasks > 0 ? '#e11d48' : '#334155'}">${w.overdueTasks}</td>
        <td>${w.loggedHours}h / ${w.estimatedHours}h</td>
        <td>${w.loadLevel.toUpperCase()}</td>
      </tr>`
    )
    .join('');

  const cfHtml =
    summary.customFieldTotals.length === 0
      ? ''
      : `<h2>${lang === 'en' ? '3. Custom Fields Financial / Numeric Rollup' : '3. สรุปยอดรวมตัวเลขและงบประมาณ (Custom Fields)'}</h2>
         <table>
           <thead><tr><th>ฟิลด์</th><th>ยอดรวมทั้งหมด</th><th>รายละเอียดตามโปรเจ็ค</th></tr></thead>
           <tbody>
             ${summary.customFieldTotals
               .map(
                 (cf) => `<tr>
                   <td><strong>${escapeHtml(cf.name)}</strong></td>
                   <td><strong>${cf.total.toLocaleString()} ${escapeHtml(cf.unit)}</strong></td>
                   <td>${cf.byProject
                     .map((bp) => `${escapeHtml(bp.projectCode)}: ${bp.value.toLocaleString()}`)
                     .join(' · ') || '-'}</td>
                 </tr>`
               )
               .join('')}
           </tbody>
         </table>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: 'Segoe UI', 'Noto Sans Thai', sans-serif; color: #1e293b; margin: 28px; }
  h1 { margin: 0; color: #0f172a; font-size: 22px; letter-spacing: -0.01em; }
  .meta { color: #64748b; font-size: 12px; margin: 4px 0 20px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 22px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; background: #f8fafc; }
  .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .kpi-val { font-size: 20px; font-weight: 800; color: #0f172a; margin-top: 4px; }
  h2 { font-size: 15px; color: #1e3a5f; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; margin-top: 22px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
  th, td { border: 1px solid #e2e8f0; padding: 7px 9px; text-align: left; }
  th { background: #f1f5f9; font-weight: 700; color: #334155; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">Generated: ${escapeHtml(dateStr)} · Total Projects: ${summary.totalProjects}</div>
  <div class="kpi-grid">
    <div class="kpi"><div class="kpi-label">Progress</div><div class="kpi-val">${summary.overallProgressPct}%</div></div>
    <div class="kpi"><div class="kpi-label">Avg Health</div><div class="kpi-val">${summary.avgHealthScore}/100</div></div>
    <div class="kpi"><div class="kpi-label">Time Logged</div><div class="kpi-val">${summary.totalLoggedHours}h / ${summary.totalEstimatedHours}h</div></div>
    <div class="kpi"><div class="kpi-label">Overdue / Hold</div><div class="kpi-val">${summary.totalOverdue} / ${summary.totalHold}</div></div>
    <div class="kpi"><div class="kpi-label">Pending Approvals</div><div class="kpi-val">${summary.totalPendingApprovals}</div></div>
  </div>
  <h2>${lang === 'en' ? '1. Portfolio Projects Status' : '1. สถานะทุกโปรเจ็คในพอร์ตโฟลิโอ'}</h2>
  <table>
    <thead>
      <tr><th>Code</th><th>Project</th><th>Health</th><th>Progress</th><th>Overdue</th><th>Hold</th><th>Approvals</th><th>Time (Act/Est)</th><th>Target</th></tr>
    </thead>
    <tbody>${projectTrs}</tbody>
  </table>
  <h2>${lang === 'en' ? '2. Cross-Project Team Workload' : '2. ภาระงานและเวลาทำงานของทีมข้ามทุกโปรเจ็ค'}</h2>
  <table>
    <thead>
      <tr><th>Member</th><th>Projects</th><th>Open</th><th>Done</th><th>Overdue</th><th>Time (Act/Est)</th><th>Load</th></tr>
    </thead>
    <tbody>${teamTrs}</tbody>
  </table>
  ${cfHtml}
</body>
</html>`;
}
