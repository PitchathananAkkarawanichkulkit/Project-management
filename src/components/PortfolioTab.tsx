import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Coins,
  Diamond,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  Printer,
  ShieldCheck,
  Timer,
  Users,
} from 'lucide-react';
import { findPhaseInfo, PROJECT_CATEGORIES } from '@shared/templates';
import { daysUntilDate } from '@shared/advisor';
import {
  buildExecutiveReportHtml,
  computeExecutivePortfolioSummary,
} from '@shared/executiveReport';
import { localizePhase, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CrossProjectTask,
  ProjectWithStats,
} from '@shared/types';

interface PortfolioTabProps {
  lang: AppLanguage;
  projects: ProjectWithStats[];
  allTasks?: CrossProjectTask[];
  activeProjectId: string | null;
  onSelectProject: (id: string) => Promise<void>;
  onCreateNew: () => void;
  onExportReport: (projectId: string, format: 'pdf' | 'html') => Promise<void>;
}

function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const PortfolioTab: React.FC<PortfolioTabProps> = ({
  lang,
  projects,
  allTasks = [],
  activeProjectId,
  onSelectProject,
  onCreateNew,
  onExportReport,
}) => {
  const [exportingExcel, setExportingExcel] = useState(false);

  const summary = useMemo(
    () => computeExecutivePortfolioSummary(projects, allTasks),
    [projects, allTasks]
  );

  const projectRowMap = useMemo(
    () => new Map(summary.projectRows.map((r) => [r.id, r])),
    [summary.projectRows]
  );

  const sortedProjects = useMemo(() => {
    return [...projects].sort((a, b) => {
      const riskA = a.stats.holdTasks * 3 + a.stats.overdueTasks * 4 - a.stats.healthScore / 100;
      const riskB = b.stats.holdTasks * 3 + b.stats.overdueTasks * 4 - b.stats.healthScore / 100;
      return riskB - riskA;
    });
  }, [projects]);

  const handleExportExecutivePdf = () => {
    const html = buildExecutiveReportHtml(summary, lang);
    const win = window.open('', '_blank', 'width=1024,height=840');
    if (!win) {
      triggerFileDownload(
        new Blob([html], { type: 'text/html;charset=utf-8' }),
        `Executive-Portfolio-Report-${new Date().toISOString().slice(0, 10)}.html`
      );
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      try {
        win.print();
      } catch {
        // ignore if user closed window
      }
    }, 350);
  };

  const handleExportExecutiveExcel = async () => {
    if (exportingExcel) return;
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const summarySheetRows: Array<Array<string | number>> = [
        ['Executive Portfolio Summary', ''],
        ['Generated At', new Date(summary.generatedAt).toLocaleString()],
        ['Total Projects', summary.totalProjects],
        ['Active Projects', summary.activeProjects],
        ['Overall Progress (%)', summary.overallProgressPct],
        ['Average Health Score', summary.avgHealthScore],
        ['Tasks Done / Total', `${summary.doneTasks}/${summary.totalTasks}`],
        ['Overdue Tasks', summary.totalOverdue],
        ['Hold Tasks', summary.totalHold],
        ['Pending Approvals', summary.totalPendingApprovals],
        ['Milestones Done / Total', `${summary.doneMilestones}/${summary.totalMilestones}`],
        ['Total Logged Hours', summary.totalLoggedHours],
        ['Total Estimated Hours', summary.totalEstimatedHours],
        ['Time Utilization (%)', summary.timeUtilizationPct],
      ];
      if (summary.customFieldTotals.length > 0) {
        summarySheetRows.push(['', ''], ['Custom Fields Rollup', 'Total']);
        for (const cf of summary.customFieldTotals) {
          summarySheetRows.push([
            cf.unit ? `${cf.name} (${cf.unit})` : cf.name,
            cf.total,
          ]);
        }
      }
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet(summarySheetRows),
        'Executive Summary'
      );

      const projectSheetRows: Array<Array<string | number>> = [
        [
          'Code',
          'Project Name',
          'Client/Org',
          'Status',
          'Health',
          'Progress (%)',
          'Done',
          'Total Tasks',
          'Overdue',
          'Hold',
          'Pending Approvals',
          'Logged Hours',
          'Estimated Hours',
          'Target Go-Live',
        ],
        ...summary.projectRows.map((r) => [
          r.code,
          r.name,
          r.clientName,
          r.status,
          r.healthScore,
          r.progressPercent,
          r.doneTasks,
          r.totalTasks,
          r.overdueTasks,
          r.holdTasks,
          r.pendingApprovals,
          r.loggedHours,
          r.estimatedHours,
          r.targetGoLive || 'TBD',
        ]),
      ];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet(projectSheetRows),
        'Projects'
      );

      const teamSheetRows: Array<Array<string | number>> = [
        [
          'Team Member',
          'Projects',
          'Open Tasks',
          'Done Tasks',
          'Overdue',
          'Hold',
          'Logged Hours',
          'Estimated Hours',
          'Workload Status',
        ],
        ...summary.teamWorkload.map((w) => [
          w.person,
          w.projectCodes.join(', '),
          w.openTasks,
          w.doneTasks,
          w.overdueTasks,
          w.holdTasks,
          w.loggedHours,
          w.estimatedHours,
          w.loadLevel.toUpperCase(),
        ]),
      ];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet(teamSheetRows),
        'Team Workload'
      );

      const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      triggerFileDownload(
        new Blob([out], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        `Executive-Portfolio-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Executive Header */}
      <div className="soft-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--theme-panel)] text-[var(--theme-sidebar)]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {tr(
                lang,
                'รายงานผู้บริหาร & พอร์ตโฟลิโอรวมทุกโปรเจ็ค (Executive Portfolio)',
                'Executive Portfolio Dashboard & Cross-Project Report'
              )}
            </h2>
            <p className="text-xs text-slate-400">
              {tr(
                lang,
                'สรุปความคืบหน้า สุขภาพโปรเจ็ค เวลาทำงานจริงเทียบประมาณการ งบประมาณ และภาระงานทีมข้ามทุกโปรเจ็ค',
                'Cross-project progress, health, time tracking, numeric rollups, and team workload'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={projects.length === 0 || exportingExcel}
            onClick={() => void handleExportExecutiveExcel()}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-600 hover:text-white disabled:opacity-40 transition"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exportingExcel
              ? tr(lang, 'กำลังสร้างไฟล์...', 'Exporting...')
              : tr(lang, 'Export Excel รวม', 'Executive Excel')}
          </button>
          <button
            type="button"
            disabled={projects.length === 0}
            onClick={handleExportExecutivePdf}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:border-[var(--theme-sidebar)] hover:text-[var(--theme-sidebar)] disabled:opacity-40 transition"
          >
            <Printer className="h-3.5 w-3.5" />
            {tr(lang, 'รายงานผู้บริหาร (PDF)', 'Executive PDF')}
          </button>
          <button
            onClick={onCreateNew}
            className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            <FolderPlus className="h-4 w-4" />
            {tr(lang, 'สร้างโปรเจ็คใหม่', 'New Project')}
          </button>
        </div>
      </div>

      {/* 6 Executive KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="soft-card p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">
            {tr(lang, 'โปรเจ็คทั้งหมด', 'Projects')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900">
            {summary.totalProjects}
          </div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">
            {tr(lang, `กำลังทำ ${summary.activeProjects}`, `${summary.activeProjects} active`)}
          </div>
        </div>

        <div className="soft-card p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">
            {tr(lang, 'ความคืบหน้ารวม', 'Overall Progress')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[var(--theme-sidebar)]">
            {summary.overallProgressPct}%
          </div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">
            {summary.doneTasks}/{summary.totalTasks} {tr(lang, 'งาน', 'tasks')}
          </div>
        </div>

        <div className="soft-card p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">
            {tr(lang, 'Health เฉลี่ย', 'Avg Health')}
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-2xl font-extrabold text-emerald-600">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            {summary.avgHealthScore}
          </div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">/100</div>
        </div>

        <div className="soft-card p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">
            {tr(lang, 'เวลาจริง / แผน', 'Time Logged')}
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-xl font-extrabold text-slate-900">
            <Timer className="h-4 w-4 shrink-0 text-[var(--theme-hero)]" />
            {summary.totalLoggedHours}h
          </div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">
            {summary.totalEstimatedHours > 0
              ? `${tr(lang, 'แผน', 'Est')} ${summary.totalEstimatedHours}h (${summary.timeUtilizationPct}%)`
              : tr(lang, 'ยังไม่ระบุแผนชม.', 'No est. hours')}
          </div>
        </div>

        <div className="soft-card p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">
            {tr(lang, 'เลยกำหนด / Hold', 'Overdue / Hold')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-rose-600">
            {summary.totalOverdue}
            <span className="text-sm font-bold text-slate-400"> / {summary.totalHold}</span>
          </div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">
            {tr(lang, 'ต้องเร่งติดตาม', 'Needs attention')}
          </div>
        </div>

        <div className="soft-card p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">
            {tr(lang, 'อนุมัติ & Milestone', 'Approvals & ◆')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-600">
            {summary.totalPendingApprovals}
          </div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">
            ◆ {summary.doneMilestones}/{summary.totalMilestones} {tr(lang, 'เสร็จแล้ว', 'done')}
          </div>
        </div>
      </div>

      {/* Cross-Project Numeric Custom Fields Rollup (e.g. Budget / Cost) */}
      {summary.customFieldTotals.length > 0 && (
        <div className="soft-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-[var(--theme-hero)]" />
            <h3 className="text-sm font-bold text-slate-900">
              {tr(
                lang,
                'สรุปยอดรวมงบประมาณและตัวเลขข้ามทุกโปรเจ็ค (Custom Fields Rollup)',
                'Cross-Project Financial & Numeric Rollup'
              )}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {summary.customFieldTotals.map((cf) => (
              <div
                key={cf.key}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="text-[11px] font-bold text-slate-500">{cf.name}</div>
                <div className="mt-1 text-2xl font-extrabold text-[var(--theme-sidebar)]">
                  {cf.total.toLocaleString()}
                  {cf.unit && (
                    <span className="ml-1 text-xs font-semibold text-slate-500">{cf.unit}</span>
                  )}
                </div>
                {cf.byProject.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {cf.byProject.map((bp) => (
                      <span
                        key={bp.projectCode}
                        className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                      >
                        {bp.projectCode}: {bp.value.toLocaleString()}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Executive Analytics Row: Project Comparison + Cross-Project Team Workload */}
      {projects.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Project Progress & Time Comparison */}
          <div className="soft-card p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--theme-sidebar)]" />
                <h3 className="text-sm font-bold text-slate-900">
                  {tr(lang, 'เปรียบเทียบความคืบหน้า & เวลาทุกโปรเจ็ค', 'Project Progress & Time Comparison')}
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                {projects.length} {tr(lang, 'โปรเจ็ค', 'projects')}
              </span>
            </div>
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {summary.projectRows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => void onSelectProject(row.id)}
                  className="block w-full text-left rounded-2xl border border-[#F0EEF8] bg-slate-50 p-3 hover:border-[var(--theme-sidebar)] transition"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-bold text-slate-900">
                      <span className="mr-1.5 font-mono text-[10.5px] text-[var(--theme-sidebar)]">
                        {row.code}
                      </span>
                      {row.name}
                    </span>
                    <span className="shrink-0 font-extrabold text-[var(--theme-sidebar)]">
                      {row.progressPercent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white">
                    <div
                      style={{
                        width: `${row.progressPercent}%`,
                        backgroundColor:
                          row.healthScore >= 80
                            ? '#10B981'
                            : row.healthScore >= 60
                            ? 'var(--theme-hero)'
                            : 'var(--theme-accent)',
                      }}
                      className="h-full rounded-full transition-all"
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500">
                    <span>
                      {tr(lang, 'งาน', 'Tasks')}: {row.doneTasks}/{row.totalTasks} · Health {row.healthScore}
                    </span>
                    <span>
                      ⏱ {row.loggedHours}h
                      {row.estimatedHours > 0 ? ` / ${row.estimatedHours}h` : ''}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Cross-Project Team Workload Matrix */}
          <div className="soft-card p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--theme-sidebar)]" />
                <h3 className="text-sm font-bold text-slate-900">
                  {tr(lang, 'ภาระงานทีมข้ามทุกโปรเจ็ค (Team Workload)', 'Cross-Project Team Workload')}
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                {summary.teamWorkload.length} {tr(lang, 'คน', 'members')}
              </span>
            </div>

            {summary.teamWorkload.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {tr(lang, 'ยังไม่มีข้อมูลงานสำหรับวิเคราะห์ภาระงานทีม', 'No tasks yet for workload analysis')}
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {summary.teamWorkload.map((w) => {
                  const badgeCls =
                    w.loadLevel === 'overloaded'
                      ? 'bg-rose-50 text-rose-600 border-rose-200'
                      : w.loadLevel === 'balanced'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                  const badgeText =
                    w.loadLevel === 'overloaded'
                      ? tr(lang, 'งานหนาแน่น', 'Overloaded')
                      : w.loadLevel === 'balanced'
                      ? tr(lang, 'กำลังดี', 'Balanced')
                      : tr(lang, 'ว่างรับเพิ่มได้', 'Available');
                  return (
                    <div
                      key={w.person}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[#F0EEF8] bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          style={{ backgroundColor: 'var(--theme-sidebar)' }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                        >
                          {w.person.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900">{w.person}</div>
                          <div className="truncate text-[10.5px] text-slate-400">
                            {w.projectCodes.join(', ') || '-'} · ⏱ {w.loggedHours}h
                            {w.estimatedHours > 0 ? `/${w.estimatedHours}h` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right text-[11px]">
                          <div className="font-bold text-slate-900">
                            {w.openTasks} {tr(lang, 'ค้าง', 'open')} · {w.doneTasks}{' '}
                            {tr(lang, 'เสร็จ', 'done')}
                          </div>
                          {w.overdueTasks > 0 && (
                            <div className="text-[10px] font-bold text-rose-600">
                              {tr(lang, `เลยกำหนด ${w.overdueTasks}`, `${w.overdueTasks} overdue`)}
                            </div>
                          )}
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}
                        >
                          {badgeText}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Individual Project Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {sortedProjects.map((p) => {
          const isSelected = p.id === activeProjectId;
          const cat = PROJECT_CATEGORIES.find((c) => c.id === p.category);
          const rawPhase = findPhaseInfo(p.phase, p.customPhases);
          const phase = rawPhase ? localizePhase(rawPhase, lang) : undefined;
          const daysLeft = daysUntilDate(p.targetGoLive);
          const row = projectRowMap.get(p.id);

          return (
            <div
              key={p.id}
              className={`soft-card p-5 transition ${
                isSelected ? 'ring-2 ring-[var(--theme-sidebar)]/40 border-[var(--theme-sidebar)]/40' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[var(--theme-panel)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--theme-sidebar)]">
                      {p.code}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {cat?.badge ?? p.category}
                    </span>
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#3B5BDB]">
                      {phase?.shortLabel ?? (p.phase || tr(lang, 'ยังไม่กำหนดเฟส', 'No Phase'))}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900">{p.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {p.clientName || 'Internal'}
                    {p.techStack ? ` · ${p.techStack}` : ''}
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-lg font-extrabold text-slate-900">
                    {p.stats.healthScore}
                    <span className="text-xs font-medium text-slate-400">/100</span>
                  </div>
                  <div className="text-[10px] font-semibold text-slate-400">HEALTH</div>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-medium text-slate-500">
                    {tr(
                      lang,
                      `งานเสร็จ ${p.stats.doneTasks}/${p.stats.totalTasks} · เอกสาร ${p.stats.totalDocs} ฉบับ`,
                      `Tasks ${p.stats.doneTasks}/${p.stats.totalTasks} · ${p.stats.totalDocs} docs`
                    )}
                  </span>
                  <span className="font-bold text-[var(--theme-sidebar)]">
                    {p.stats.progressPercent}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2FA]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--theme-accent)] to-[#10B981]"
                    style={{ width: `${p.stats.progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Status Pills + Time / Milestones / Approvals */}
              <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px]">
                {p.stats.holdTasks > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-0.5 font-semibold text-rose-600">
                    <AlertTriangle className="h-3 w-3" />
                    Hold {p.stats.holdTasks}
                  </span>
                )}
                {p.stats.overdueTasks > 0 && (
                  <span className="rounded-lg bg-rose-50 px-2 py-0.5 font-semibold text-[#E11D48]">
                    {tr(lang, `เลยกำหนด ${p.stats.overdueTasks}`, `Overdue ${p.stats.overdueTasks}`)}
                  </span>
                )}
                {row && row.pendingApprovals > 0 && (
                  <span className="rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                    {tr(lang, `รออนุมัติ ${row.pendingApprovals}`, `${row.pendingApprovals} approval`)}
                  </span>
                )}
                {row && row.milestonesTotal > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                    <Diamond className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                    {row.milestonesDone}/{row.milestonesTotal}
                  </span>
                )}
                {row && (row.loggedHours > 0 || row.estimatedHours > 0) && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
                    <Timer className="h-3 w-3" />
                    {row.loggedHours}h
                    {row.estimatedHours > 0 ? `/${row.estimatedHours}h` : ''}
                  </span>
                )}
                {p.stats.holdTasks === 0 && p.stats.overdueTasks === 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    {tr(lang, 'สถานะปกติ', 'On Track')}
                  </span>
                )}
                <span className="ml-auto text-slate-400">
                  {tr(lang, 'เป้าหมาย:', 'Target:')}{' '}
                  <strong className="text-slate-700">{p.targetGoLive || 'TBD'}</strong>
                  {daysLeft !== null &&
                    ` (${daysLeft >= 0 ? tr(lang, `อีก ${daysLeft} วัน`, `in ${daysLeft}d`) : tr(lang, `เลย ${Math.abs(daysLeft)} วัน`, `${Math.abs(daysLeft)}d late`)})`}
                </span>
              </div>

              {/* Actions */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void onExportReport(p.id, 'pdf')}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#3B5BDB]"
                  >
                    <Download className="h-3 w-3" />
                    PDF Report
                  </button>
                  <button
                    onClick={() => void onExportReport(p.id, 'html')}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#3B5BDB]"
                  >
                    HTML
                  </button>
                </div>

                <button
                  onClick={() => void onSelectProject(p.id)}
                  className="theme-btn-primary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  {tr(lang, 'เปิดจัดการโปรเจ็ค', 'Open Project')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
