import React from 'react';
import { CheckSquare, ShieldAlert, Square } from 'lucide-react';
import { tr } from '@shared/i18n';
import type { AppLanguage, GuidelineItem, PhaseDefinition } from '@shared/types';

interface GuidelinesTabProps {
  lang: AppLanguage;
  phases?: PhaseDefinition[];
  guidelines: GuidelineItem[];
  onToggleGuideline: (id: string, isCompleted: boolean) => Promise<void>;
}

export const GuidelinesTab: React.FC<GuidelinesTabProps> = ({
  lang,
  phases = [],
  guidelines,
  onToggleGuideline,
}) => {
  const completedCount = guidelines.filter((g) => g.isCompleted).length;
  const pct =
    guidelines.length === 0 ? 0 : Math.round((completedCount / guidelines.length) * 100);

  return (
    <div className="space-y-5 pb-8">
      <div className="soft-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {tr(lang, 'เช็คลิสต์คุณภาพและความพร้อมโปรเจ็ค (Project Quality Checklist)', 'Project Quality Checklist')}
            </h2>
            <p className="text-xs text-slate-400">
              {tr(
                lang,
                'รายการตรวจสอบสำคัญในแต่ละเฟส เพื่อคุมขอบเขตงาน เวลา คุณภาพ และความพร้อมก่อนส่งมอบ',
                'Key phase checkpoints to control scope, timeline, quality, and delivery readiness'
              )}
            </p>
          </div>
          <div className="text-right">
            <div className="text-lg font-extrabold text-[var(--theme-accent)]">
              {completedCount}/{guidelines.length} {tr(lang, 'ข้อ', 'items')} ({pct}%)
            </div>
            <div className="text-[11px] text-slate-400">
              {tr(lang, 'ความพร้อมตามเช็คลิสต์', 'Checklist Readiness')}
            </div>
          </div>
        </div>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2FA]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--theme-accent)] to-[#10B981] transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {phases.map((phase) => {
        const items = guidelines.filter((g) => g.phase === phase.id);
        if (items.length === 0) return null;
        return (
          <section key={phase.id} className="soft-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">{phase.label}</h3>
                <p className="text-xs text-slate-400">{phase.description}</p>
              </div>
              <span className="rounded-xl bg-[var(--theme-panel)] px-3 py-1 text-xs font-bold text-[#3B5BDB]">
                {items.filter((i) => i.isCompleted).length}/{items.length}
              </span>
            </div>

            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => void onToggleGuideline(item.id, !item.isCompleted)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    item.isCompleted
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-slate-100 bg-[#F8FAFC] hover:border-blue-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      {item.isCompleted ? (
                        <CheckSquare className="h-5 w-5 text-emerald-500" />
                      ) : (
                        <Square className="h-5 w-5 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[var(--theme-panel)] px-2 py-0.5 text-[10px] font-bold text-[#3B5BDB]">
                          {item.groupName}
                        </span>
                        {item.priority === 'critical' && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600">
                            <ShieldAlert className="h-3 w-3" />
                            CRITICAL
                          </span>
                        )}
                        <h4
                          className={`text-sm font-bold ${
                            item.isCompleted ? 'text-slate-400 line-through' : 'text-slate-800'
                          }`}
                        >
                          {item.title}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-800">
                        <span className="font-bold text-amber-700">
                          {tr(lang, 'ทำไมจึงสำคัญ: ', 'Why it matters: ')}
                        </span>
                        {item.whyItMatters}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {/* Unassigned / General Guidelines (shown when custom phases don't cover these items) */}
      {(() => {
        const knownPhaseIds = new Set(phases.map((p) => p.id));
        const generalItems = guidelines.filter((g) => !g.phase || !knownPhaseIds.has(g.phase));
        if (generalItems.length === 0) return null;
        return (
          <section className="soft-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  {tr(lang, 'เช็คลิสต์คุณภาพทั่วไป (General Checklist)', 'General Quality Checklist')}
                </h3>
                <p className="text-xs text-slate-400">
                  {tr(
                    lang,
                    'รายการตรวจสอบสำคัญของโปรเจ็ค',
                    'Essential project quality checkpoints'
                  )}
                </p>
              </div>
              <span className="rounded-xl bg-[var(--theme-panel)] px-3 py-1 text-xs font-bold text-[#3B5BDB]">
                {generalItems.filter((i) => i.isCompleted).length}/{generalItems.length}
              </span>
            </div>

            <div className="space-y-3">
              {generalItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => void onToggleGuideline(item.id, !item.isCompleted)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    item.isCompleted
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-slate-100 bg-[#F8FAFC] hover:border-blue-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      {item.isCompleted ? (
                        <CheckSquare className="h-5 w-5 text-emerald-500" />
                      ) : (
                        <Square className="h-5 w-5 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[var(--theme-panel)] px-2 py-0.5 text-[10px] font-bold text-[#3B5BDB]">
                          {item.groupName}
                        </span>
                        {item.priority === 'critical' && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600">
                            <ShieldAlert className="h-3 w-3" />
                            CRITICAL
                          </span>
                        )}
                        <h4
                          className={`text-sm font-bold ${
                            item.isCompleted ? 'text-slate-400 line-through' : 'text-slate-800'
                          }`}
                        >
                          {item.title}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-800">
                        <span className="font-bold text-amber-700">
                          {tr(lang, 'ทำไมจึงสำคัญ: ', 'Why it matters: ')}
                        </span>
                        {item.whyItMatters}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}
    </div>
  );
};
