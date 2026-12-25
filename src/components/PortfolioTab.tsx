import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FolderPlus,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { findPhaseInfo, PROJECT_CATEGORIES } from '@shared/templates';
import { daysUntilDate } from '@shared/advisor';
import { localizePhase, tr } from '@shared/i18n';
import type { AppLanguage, ProjectWithStats } from '@shared/types';

interface PortfolioTabProps {
  lang: AppLanguage;
  projects: ProjectWithStats[];
  activeProjectId: string | null;
  onSelectProject: (id: string) => Promise<void>;
  onCreateNew: () => void;
  onExportReport: (projectId: string, format: 'pdf' | 'html') => Promise<void>;
}

export const PortfolioTab: React.FC<PortfolioTabProps> = ({
  lang,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateNew,
  onExportReport,
}) => {
  const totalHold = projects.reduce((s, p) => s + p.stats.holdTasks, 0);
  const totalOverdue = projects.reduce((s, p) => s + p.stats.overdueTasks, 0);
  const avgHealth =
    projects.length === 0
      ? 0
      : Math.round(projects.reduce((s, p) => s + p.stats.healthScore, 0) / projects.length);

  const sortedProjects = [...projects].sort((a, b) => {
    const riskA = a.stats.holdTasks * 3 + a.stats.overdueTasks * 4 - a.stats.healthScore / 100;
    const riskB = b.stats.holdTasks * 3 + b.stats.overdueTasks * 4 - b.stats.healthScore / 100;
    return riskB - riskA;
  });

  return (
    <div className="space-y-5 pb-8">
      {/* Header */}
      <div className="soft-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4361EE]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#232B42]">
              {tr(lang, 'ภาพรวมทุกโปรเจ็ค (Multi-Project Portfolio)', 'Multi-Project Portfolio')}
            </h2>
            <p className="text-xs text-slate-400">
              {tr(
                lang,
                'เรียงลำดับตามความเสี่ยงและวันเป้าหมายแล้วเสร็จ พร้อมส่งออกรายงานสถานะโปรเจ็คเป็น PDF/HTML',
                'Prioritized by risk and target date, with one-click PDF/HTML executive status export'
              )}
            </p>
          </div>
        </div>
        <button
          onClick={onCreateNew}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#4F81FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B6DF0] transition"
        >
          <FolderPlus className="h-4 w-4" />
          {tr(lang, 'สร้างโปรเจ็คใหม่', 'New Project')}
        </button>
      </div>

      {/* Portfolio KPI Summary */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="soft-card p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            {tr(lang, 'โปรเจ็คทั้งหมด', 'Total Projects')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#232B42]">{projects.length}</div>
        </div>
        <div className="soft-card p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            {tr(lang, 'Health เฉลี่ย', 'Avg Health')}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-2xl font-extrabold text-[#4F81FF]">
            <ShieldCheck className="h-5 w-5 text-emerald-500" />
            {avgHealth}/100
          </div>
        </div>
        <div className="soft-card p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            {tr(lang, 'งาน Hold รวม', 'Total On Hold')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#EC2873]">{totalHold}</div>
        </div>
        <div className="soft-card p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            {tr(lang, 'งานเลยกำหนดรวม', 'Total Overdue')}
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-600">{totalOverdue}</div>
        </div>
      </div>

      {/* Project Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {sortedProjects.map((p) => {
          const isSelected = p.id === activeProjectId;
          const cat = PROJECT_CATEGORIES.find((c) => c.id === p.category);
          const rawPhase = findPhaseInfo(p.phase, p.customPhases);
          const phase = rawPhase ? localizePhase(rawPhase, lang) : undefined;
          const daysLeft = daysUntilDate(p.targetGoLive);

          return (
            <div
              key={p.id}
              className={`soft-card p-5 transition ${
                isSelected ? 'ring-2 ring-[#4361EE]/40 border-[#4361EE]/40' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 font-mono text-[11px] font-bold text-[#3B5BDB]">
                      {p.code}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {cat?.badge ?? p.category}
                    </span>
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#3B5BDB]">
                      {phase?.shortLabel ?? p.phase}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-800">{p.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {p.clientName || 'Internal'}{p.techStack ? ` · ${p.techStack}` : ''}
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-lg font-extrabold text-slate-800">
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
                    งานเสร็จ {p.stats.doneTasks}/{p.stats.totalTasks} · เอกสาร {p.stats.totalDocs} ฉบับ
                  </span>
                  <span className="font-bold text-[#3B5BDB]">{p.stats.progressPercent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2FA]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#4361EE] to-[#10B981]"
                    style={{ width: `${p.stats.progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Status Pills */}
              <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px]">
                {p.stats.holdTasks > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-0.5 font-semibold text-rose-600">
                    <AlertTriangle className="h-3 w-3" />
                    Hold {p.stats.holdTasks}
                  </span>
                )}
                {p.stats.pendingTasks > 0 && (
                  <span className="rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                    Pending {p.stats.pendingTasks}
                  </span>
                )}
                {p.stats.overdueTasks > 0 && (
                  <span className="rounded-lg bg-rose-50 px-2 py-0.5 font-semibold text-[#EC2873]">
                    {tr(lang, `เลยกำหนด ${p.stats.overdueTasks}`, `Overdue ${p.stats.overdueTasks}`)}
                  </span>
                )}
                {p.stats.holdTasks === 0 && p.stats.overdueTasks === 0 && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    {tr(lang, 'สถานะปกติ', 'On Track')}
                  </span>
                )}
                <span className="ml-auto text-slate-400">
                  เป้าหมาย: <strong className="text-slate-700">{p.targetGoLive || 'TBD'}</strong>
                  {daysLeft !== null && ` (${daysLeft >= 0 ? `อีก ${daysLeft} วัน` : `เลย ${Math.abs(daysLeft)} วัน`})`}
                </span>
              </div>

              {/* Actions */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void onExportReport(p.id, 'pdf')}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F8FAFF] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#3B5BDB]"
                  >
                    <Download className="h-3 w-3" />
                    PDF Report
                  </button>
                  <button
                    onClick={() => void onExportReport(p.id, 'html')}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F8FAFF] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#3B5BDB]"
                  >
                    HTML
                  </button>
                </div>

                <button
                  onClick={() => void onSelectProject(p.id)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#4F81FF] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3B6DF0] transition"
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
