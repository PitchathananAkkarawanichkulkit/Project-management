import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ClipboardList,
  FilePlus2,
  GitBranch,
  ListPlus,
  Loader2,
  Map,
  Paperclip,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DOC_CATEGORIES } from '@shared/templates';
import { localizeDocCategory, tr } from '@shared/i18n';
import type {
  AiActionType,
  AiMessage,
  AiResponseOutput,
  AppLanguage,
  AppSettings,
  DocCategory,
  DocumentItem,
} from '@shared/types';
import { MarkdownView } from './MarkdownView';

interface AiCopilotTabProps {
  lang: AppLanguage;
  projectId: string;
  projectName: string;
  messages: AiMessage[];
  documents: DocumentItem[];
  settings: AppSettings;
  pendingDocCategory?: DocCategory | null;
  onClearPendingDocCategory: () => void;
  onAskAi: (
    actionType: AiActionType,
    prompt: string,
    docCategory?: DocCategory,
    attachedDocIds?: string[]
  ) => Promise<AiResponseOutput>;
  onClearHistory: () => Promise<void>;
  onSaveAsDocument: (title: string, category: DocCategory, content: string) => Promise<void>;
  onAddSuggestedTasks: (
    tasks: NonNullable<AiResponseOutput['suggestedTasks']>
  ) => Promise<void>;
  onOpenSettings: () => void;
}

export const AiCopilotTab: React.FC<AiCopilotTabProps> = ({
  lang,
  projectName,
  messages,
  documents,
  settings,
  pendingDocCategory,
  onClearPendingDocCategory,
  onAskAi,
  onClearHistory,
  onSaveAsDocument,
  onAddSuggestedTasks,
  onOpenSettings,
}) => {
  const [prompt, setPrompt] = useState('');
  const [selectedDocCategory, setSelectedDocCategory] = useState<DocCategory>('plan');
  const [attachedDocIds, setAttachedDocIds] = useState<string[]>([]);
  const [showMeetingBox, setShowMeetingBox] = useState(false);
  const [meetingNotes, setMeetingNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastOutput, setLastOutput] = useState<AiResponseOutput | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    if (pendingDocCategory) {
      setSelectedDocCategory(pendingDocCategory);
      void runAction('draft-doc', '', pendingDocCategory);
      onClearPendingDocCategory();
    }
  }, [pendingDocCategory]);

  const toggleDocAttachment = (id: string) => {
    setAttachedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runAction = async (
    actionType: AiActionType,
    customPrompt = '',
    docCat?: DocCategory
  ) => {
    if (loading) return;
    setLoading(true);
    setActionBanner(null);
    try {
      const output = await onAskAi(
        actionType,
        customPrompt,
        docCat ?? selectedDocCategory,
        attachedDocIds
      );
      setLastOutput(output);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || loading) return;
    setPrompt('');
    await runAction('chat', text);
  };

  const handleExtractMeeting = async () => {
    if (!meetingNotes.trim() || loading) return;
    const notes = meetingNotes.trim();
    setMeetingNotes('');
    setShowMeetingBox(false);
    await runAction('meeting-to-tasks', notes);
  };

  const providerBadge =
    settings.aiProvider === 'gemini'
      ? `Gemini (${settings.geminiModel})`
      : settings.aiProvider === 'openai'
      ? `OpenAI (${settings.openaiModel})`
      : 'Offline Smart PM Advisor';

  return (
    <div className="flex h-[calc(100vh-154px)] min-h-[480px] flex-col gap-3">
      {/* Quick AI Power Actions Bar */}
      <div className="soft-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--theme-panel)] text-[#3B5BDB]">
              <Bot className="h-4 w-4" />
            </div>
            <span className="text-xs font-bold text-slate-800">
              Project Management AI Co-Pilot — {projectName}
            </span>
            <button
              onClick={onOpenSettings}
              className="rounded-full bg-[var(--theme-panel)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white transition"
            >
              {tr(lang, 'โหมด:', 'Mode:')} {providerBadge}
            </button>
          </div>
          <button
            onClick={() => void onClearHistory()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-500 hover:border-rose-200 hover:text-rose-500"
          >
            <Trash2 className="h-3 w-3" />
            {tr(lang, 'ล้างแชท', 'Clear Chat')}
          </button>
        </div>

        {/* 6 Power Buttons */}
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-6">
          <button
            disabled={loading}
            onClick={() => void runAction('next-steps')}
            className="flex items-center gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-left hover:border-[var(--theme-accent)] hover:bg-[var(--theme-panel)] disabled:opacity-50 transition"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--theme-accent)]" />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-slate-800">
                {tr(lang, 'ขั้นตอนถัดไป', 'Next Steps')}
              </div>
              <div className="truncate text-[10px] text-slate-500">
                {tr(lang, 'จัดลำดับงานด่วน', 'Prioritize work')}
              </div>
            </div>
          </button>

          <button
            disabled={loading}
            onClick={() => void runAction('roadmap')}
            className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-[#F6F5FF] p-2 text-left hover:border-indigo-400 hover:bg-indigo-50 disabled:opacity-50 transition"
          >
            <Map className="h-4 w-4 shrink-0 text-indigo-600" />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-slate-800">
                {tr(lang, 'วาง Roadmap', 'Build Roadmap')}
              </div>
              <div className="truncate text-[10px] text-slate-500">
                {tr(lang, 'แตกงานอัตโนมัติ', 'Generate tasks')}
              </div>
            </div>
          </button>

          <button
            disabled={loading}
            onClick={() => setShowMeetingBox((v) => !v)}
            className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
              showMeetingBox
                ? 'border-amber-400 bg-amber-50'
                : 'border-amber-100 bg-[#FFFBEB] hover:border-amber-300'
            }`}
          >
            <ClipboardList className="h-4 w-4 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-slate-800">
                {tr(lang, 'ประชุม → Task', 'Meeting → Tasks')}
              </div>
              <div className="truncate text-[10px] text-slate-500">
                {tr(lang, 'สกัด Action Items', 'Extract actions')}
              </div>
            </div>
          </button>

          <button
            disabled={loading}
            onClick={() => void runAction('diagram')}
            className="flex items-center gap-2 rounded-xl border border-cyan-100 bg-[#ECFEFF] p-2 text-left hover:border-cyan-400 disabled:opacity-50 transition"
          >
            <GitBranch className="h-4 w-4 shrink-0 text-cyan-700" />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-slate-800">
                {tr(lang, 'วาดแผนภาพ', 'Workflow Map')}
              </div>
              <div className="truncate text-[10px] text-slate-500">Workflow Diagram</div>
            </div>
          </button>

          <button
            disabled={loading}
            onClick={() => void runAction('risk-audit')}
            className="flex items-center gap-2 rounded-xl border border-rose-100 bg-[#FFF5F5] p-2 text-left hover:border-rose-300 hover:bg-rose-50 disabled:opacity-50 transition"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-500" />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-slate-800">
                {tr(lang, 'ตรวจความเสี่ยง', 'Risk Audit')}
              </div>
              <div className="truncate text-[10px] text-slate-500">Risk &amp; Gap Audit</div>
            </div>
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-emerald-100 bg-[#ECFDF5] p-1.5">
            <select
              value={selectedDocCategory}
              onChange={(e) => setSelectedDocCategory(e.target.value as DocCategory)}
              className="flex-1 min-w-0 rounded-lg border border-emerald-200 bg-white px-1.5 py-1 text-[10px] text-slate-700"
            >
              {DOC_CATEGORIES.map((c) => {
                const loc = localizeDocCategory(c, lang);
                return (
                  <option key={c.id} value={c.id}>
                    {loc.label}
                  </option>
                );
              })}
            </select>
            <button
              disabled={loading}
              onClick={() => void runAction('draft-doc', '', selectedDocCategory)}
              className="shrink-0 rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              {tr(lang, 'ร่าง', 'Draft')}
            </button>
          </div>
        </div>

        {/* Document Context Picker (Deep Context AI) */}
        {documents.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
              <Paperclip className="h-3.5 w-3.5 text-[var(--theme-accent)]" />
              แนบเอกสารให้ AI อ่านเนื้อหา ({attachedDocIds.length}):
            </span>
            {documents.map((doc) => {
              const selected = attachedDocIds.includes(doc.id);
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => toggleDocAttachment(doc.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    selected
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                      : 'border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-blue-300'
                  }`}
                >
                  {selected ? '✓ ' : '+ '}
                  {doc.title.slice(0, 32)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Meeting Notes → Tasks Drawer */}
      {showMeetingBox && (
        <div className="soft-card border-amber-200 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-800">
              วางบันทึกประชุม / แชทลูกค้า เพื่อสกัด Action Items ลง Kanban อัตโนมัติ
            </span>
            <button
              onClick={() => setShowMeetingBox(false)}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              ปิด
            </button>
          </div>
          <textarea
            rows={4}
            value={meetingNotes}
            onChange={(e) => setMeetingNotes(e.target.value)}
            placeholder={`ตัวอย่าง:\n- สรุปงบประมาณและขออนุมัติภายในวันศุกร์ ด่วน @PM\n- ออกแบบสไลด์นำเสนอและส่งให้ลูกค้าตรวจ @Design\n- นัดประชุมติดตามความคืบหน้ากับทีมทุกวันจันทร์`}
            className="w-full rounded-xl border border-amber-200 bg-[#FFFDF7] p-3 text-xs text-slate-800 focus:border-amber-400 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              disabled={loading || !meetingNotes.trim()}
              onClick={() => void handleExtractMeeting()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-40"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              สกัดเป็น Action Items ทันที
            </button>
          </div>
        </div>
      )}

      {/* One-Click Apply Bar */}
      {lastOutput &&
        (lastOutput.suggestedDocTitle ||
          (lastOutput.suggestedTasks && lastOutput.suggestedTasks.length > 0)) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
            <span className="text-xs font-semibold text-emerald-800">
              AI สร้างผลลัพธ์พร้อมนำไปใช้งานในโปรเจ็คได้ทันที:
            </span>
            <div className="flex flex-wrap gap-2">
              {lastOutput.suggestedDocTitle && (
                <button
                  onClick={async () => {
                    await onSaveAsDocument(
                      lastOutput.suggestedDocTitle!,
                      selectedDocCategory,
                      lastOutput.reply
                    );
                    setActionBanner(`บันทึกเอกสาร "${lastOutput.suggestedDocTitle}" ลงโปรเจ็คแล้ว!`);
                    setLastOutput(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  บันทึกเป็นเอกสารโปรเจ็ค
                </button>
              )}
              {lastOutput.suggestedTasks && lastOutput.suggestedTasks.length > 0 && (
                <button
                  onClick={async () => {
                    await onAddSuggestedTasks(lastOutput.suggestedTasks!);
                    setActionBanner(
                      `เพิ่มงานแนะนำจำนวน ${lastOutput.suggestedTasks!.length} รายการลงบอร์ดแล้ว!`
                    );
                    setLastOutput(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--theme-sidebar)]"
                >
                  <ListPlus className="h-3.5 w-3.5" />
                  เพิ่ม Task แนะนำ ({lastOutput.suggestedTasks.length} งาน)
                </button>
              )}
            </div>
          </div>
        )}

      {actionBanner && (
        <div className="rounded-xl border border-blue-200 bg-[var(--theme-panel)] px-4 py-2 text-xs font-medium text-[#3B5BDB]">
          {actionBanner}
        </div>
      )}

      {/* Conversation History */}
      <div className="soft-card flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
            <Bot className="mb-2 h-10 w-10 text-blue-200" />
            <p className="text-sm font-bold text-slate-700">เริ่มต้นคุยกับ AI Co-Pilot</p>
            <p className="mt-1 max-w-md text-xs">
              ติ๊กแนบเอกสารด้านบนให้ AI อ่านเนื้อหาจริง, กดปุ่ม &quot;ประชุม → Task&quot; หรือ &quot;วาดแผนภาพ&quot; ได้ทันทีครับ
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'bg-[var(--theme-accent)] text-white text-sm shadow-sm'
                    : 'bg-[#F8FAFC] border border-slate-100 text-slate-800'
                }`}
              >
                {msg.role === 'assistant' ? (
                  <MarkdownView content={msg.content} />
                ) : (
                  <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                )}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--theme-panel)] px-4 py-3 text-xs font-medium text-[#3B5BDB] w-fit">
            <Loader2 className="h-4 w-4 animate-spin" />
            กำลังวิเคราะห์บริบทโปรเจ็ค งานที่ค้าง และเอกสารแนบ...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Prompt Input */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="soft-card flex items-center gap-2 p-2"
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={tr(
            lang,
            'ถาม AI เช่น: สรุปความคืบหน้าและจุดเสี่ยงตอนนี้, วางแผนงานเฟสถัดไป, วิเคราะห์เอกสารที่แนบ...',
            'Ask AI: Summarize progress and risks, plan next phase tasks, or analyze attached docs...'
          )}
          className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          {tr(lang, 'ส่งคำถาม', 'Send')}
        </button>
      </form>
    </div>
  );
};
