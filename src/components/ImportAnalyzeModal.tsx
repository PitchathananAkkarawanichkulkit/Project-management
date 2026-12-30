import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  ApplyDocumentPlanResult,
  DocumentAnalysisPlan,
  DocumentItem,
  ImportedFilePayload,
} from '@shared/types';
import { MarkdownView } from './MarkdownView';

interface ImportAnalyzeModalProps {
  lang: AppLanguage;
  projectId: string;
  projectName: string;
  existingDocs: DocumentItem[];
  initialDocToAnalyze?: DocumentItem | null;
  onClose: () => void;
  onApplied: (result: ApplyDocumentPlanResult, savedCount: number) => Promise<void>;
}

export const ImportAnalyzeModal: React.FC<ImportAnalyzeModalProps> = ({
  lang,
  projectId,
  projectName,
  existingDocs,
  initialDocToAnalyze,
  onClose,
  onApplied,
}) => {
  const [importedFiles, setImportedFiles] = useState<ImportedFilePayload[]>([]);
  const [selectedExistingIds, setSelectedExistingIds] = useState<string[]>(
    initialDocToAnalyze ? [initialDocToAnalyze.id] : []
  );
  const [saveImportedToVault, setSaveImportedToVault] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [parsingFiles, setParsingFiles] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [plan, setPlan] = useState<DocumentAnalysisPlan | null>(null);
  const [applyProfile, setApplyProfile] = useState(true);
  const [applyTasks, setApplyTasks] = useState(true);
  const [selectedTaskIndexes, setSelectedTaskIndexes] = useState<number[]>([]);
  const [saveSummaryDoc, setSaveSummaryDoc] = useState(true);

  // If opened from a specific document's "วิเคราะห์เอกสารนี้" button, auto-run analysis
  useEffect(() => {
    if (initialDocToAnalyze) {
      void runAnalysis([
        { title: initialDocToAnalyze.title, content: initialDocToAnalyze.content },
      ]);
    }
  }, [initialDocToAnalyze?.id]);

  const handlePickFiles = async () => {
    setErrorMsg(null);
    setParsingFiles(true);
    try {
      const files = await window.voxpilot.docs.pickAndImportFiles();
      if (files.length > 0) {
        setImportedFiles((prev) => [...prev, ...files]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ได้');
    } finally {
      setParsingFiles(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    setErrorMsg(null);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length === 0) return;

    setParsingFiles(true);
    try {
      const parsedList: ImportedFilePayload[] = [];
      for (const file of dropped) {
        const arrayBuf = await file.arrayBuffer();
        const parsed = await window.voxpilot.docs.parseDroppedFile({
          fileName: file.name,
          bytes: Array.from(new Uint8Array(arrayBuf)),
        });
        parsedList.push(parsed);
      }
      setImportedFiles((prev) => [...prev, ...parsedList]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถแปลงไฟล์ที่ลากวางได้');
    } finally {
      setParsingFiles(false);
    }
  };

  const toggleExistingDoc = (id: string) => {
    setSelectedExistingIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runAnalysis = async (overrideDocs?: Array<{ title: string; content: string }>) => {
    const docsPayload =
      overrideDocs ??
      [
        ...importedFiles.map((f) => ({ title: f.title, content: f.content })),
        ...existingDocs
          .filter((d) => selectedExistingIds.includes(d.id))
          .map((d) => ({ title: d.title, content: d.content })),
      ];

    if (docsPayload.length === 0) {
      setErrorMsg('กรุณานำเข้าไฟล์อย่างน้อย 1 ไฟล์ หรือเลือกเอกสารที่มีอยู่ในโปรเจ็ค');
      return;
    }

    setErrorMsg(null);
    setAnalyzing(true);
    try {
      const result = await window.voxpilot.docs.analyzeAndPlan({
        projectId,
        docs: docsPayload,
      });
      setPlan(result);
      setSelectedTaskIndexes(result.suggestedTasks.map((_, i) => i));
      const hasProfileValues = Object.values(result.projectProfilePatch).some(Boolean);
      setApplyProfile(hasProfileValues);
      setApplyTasks(result.suggestedTasks.length > 0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์เอกสาร');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApply = async () => {
    if (!plan) return;
    setApplying(true);
    setErrorMsg(null);
    try {
      let savedCount = 0;
      if (saveImportedToVault && importedFiles.length > 0) {
        for (const f of importedFiles) {
          await window.voxpilot.docs.create({
            projectId,
            title: f.title,
            category: plan.detectedCategory,
            status: 'draft',
            content: f.content,
            tags: ['Imported', f.extension.replace('.', '').toUpperCase()],
          });
          savedCount += 1;
        }
      }

      const sourceTitle =
        importedFiles[0]?.title ||
        existingDocs.find((d) => selectedExistingIds.includes(d.id))?.title ||
        projectName;

      const applied = await window.voxpilot.docs.applyPlan({
        projectId,
        plan,
        applyProfile,
        applyTasks,
        selectedTaskIndexes,
        saveSummaryDoc,
        sourceDocTitle: sourceTitle,
      });

      await onApplied(applied, savedCount);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถนำแผนงานไปใช้ได้');
    } finally {
      setApplying(false);
    }
  };

  const toggleTaskIdx = (idx: number) => {
    setSelectedTaskIndexes((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-100 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-[#456CF7] to-[#3B5BDB] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/20">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {tr(
                  lang,
                  'นำเข้าเอกสารเพื่อวิเคราะห์ วางแผน และกระจายลงทุกส่วนของโปรเจ็ค',
                  'Import Files to Analyze & Generate Project Plan'
                )}
              </h2>
              <p className="text-xs text-blue-100">
                {tr(
                  lang,
                  'รองรับ Excel (.xlsx/.xls), PDF, Word (.docx), Markdown, Text, CSV, JSON — ใช้งานได้ทั้ง Profile, Kanban, เอกสาร และ AI',
                  'Supports Excel (.xlsx/.xls), PDF, Word (.docx), Markdown, Text, CSV, JSON'
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-blue-100 hover:bg-white/20 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {!plan ? (
            <>
              {/* Drag & Drop Upload Box */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => void handleDrop(e)}
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
                  isDragging
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]'
                    : 'border-slate-200 bg-[#F8FAFC] hover:border-blue-300'
                }`}
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--theme-panel)] text-[var(--theme-accent)]">
                  {parsingFiles ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <UploadCloud className="h-6 w-6" />
                  )}
                </div>
                <div className="text-sm font-bold text-slate-800">
                  ลากและวางไฟล์เอกสารที่นี่ (Excel แผนงาน/WBS, TOR, Brief, ใบเสนอราคา, บันทึกประชุม)
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  รองรับ .xlsx · .xls · .pdf · .docx · .md · .txt · .csv · .json (เลือกพร้อมกันได้หลายไฟล์)
                </p>
                <button
                  type="button"
                  disabled={parsingFiles}
                  onClick={() => void handlePickFiles()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--theme-sidebar)] disabled:opacity-50"
                >
                  <FileUp className="h-4 w-4" />
                  {tr(lang, 'เลือกไฟล์จากเครื่อง', 'Choose Files')}
                </button>
              </div>

              {/* Imported File List */}
              {importedFiles.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      ไฟล์ที่นำเข้าแล้ว ({importedFiles.length} ไฟล์)
                    </span>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveImportedToVault}
                        onChange={(e) => setSaveImportedToVault(e.target.checked)}
                        className="accent-[var(--theme-accent)]"
                      />
                      บันทึกไฟล์เหล่านี้เข้าคลังเอกสารโปรเจ็คด้วย
                    </label>
                  </div>
                  <div className="space-y-1.5">
                    {importedFiles.map((f, idx) => (
                      <div
                        key={`${f.fileName}-${idx}`}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#F8FAFC] px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="h-4 w-4 shrink-0 text-[var(--theme-accent)]" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-800">
                              {f.fileName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {f.content.length.toLocaleString()} ตัวอักษร
                              {f.pageCount ? ` · ${f.pageCount} หน้า` : ''}
                              {f.sheetCount ? ` · ${f.sheetCount} ชีต` : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            setImportedFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Or Pick Existing Project Documents */}
              {existingDocs.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div className="text-xs font-bold text-slate-700">
                    หรือเลือกเอกสารที่มีอยู่แล้วในโปรเจ็คเพื่อนำมาวิเคราะห์ร่วม ({selectedExistingIds.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {existingDocs.map((doc) => {
                      const active = selectedExistingIds.includes(doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => toggleExistingDoc(doc.id)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                              : 'border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-blue-300'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {doc.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Step 2: Review Extracted Plan & Choose Where to Apply */
            <div className="space-y-4">
              {/* Summary & Risks */}
              <div className="rounded-2xl border border-blue-100 bg-[#F4F7FE] p-4">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#3B5BDB]">
                    ผลการวิเคราะห์เอกสาร ({plan.providerUsed === 'demo' ? 'Smart Offline Analyzer' : plan.modelUsed})
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#3B5BDB]">
                    หมวด: {plan.detectedCategory} · เฟสแนะนำ: {plan.recommendedPhase}
                  </span>
                </div>
                <MarkdownView content={plan.summary} />
              </div>

              {plan.detectedRisks.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    ความเสี่ยงและจุดที่เอกสารยังไม่ครอบคลุม ({plan.detectedRisks.length} ข้อ)
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900">
                    {plan.detectedRisks.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Target 1: Project Profile */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyProfile}
                    onChange={(e) => setApplyProfile(e.target.checked)}
                    className="h-4 w-4 accent-[var(--theme-accent)]"
                  />
                  <span className="text-xs font-bold text-slate-800">
                    1. อัปเดตข้อมูลโปรเจ็ค (Project Profile)
                  </span>
                </label>
                <div className="grid grid-cols-1 gap-2 pl-6 text-[11px] text-slate-600 sm:grid-cols-3">
                  <div>ลูกค้า/หน่วยงาน: <strong className="text-slate-800">{plan.projectProfilePatch.clientName || '-'}</strong></div>
                  <div>เป้าหมายแล้วเสร็จ: <strong className="text-slate-800">{plan.projectProfilePatch.targetGoLive || '-'}</strong></div>
                  <div>เครื่องมือ/ทรัพยากร: <strong className="text-slate-800">{plan.projectProfilePatch.techStack || '-'}</strong></div>
                </div>
              </div>

              {/* Target 2: Kanban & Roadmap Tasks */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={applyTasks}
                      onChange={(e) => setApplyTasks(e.target.checked)}
                      className="h-4 w-4 accent-[var(--theme-accent)]"
                    />
                    <span className="text-xs font-bold text-slate-800">
                      2. สร้างแผนงานลงบอร์ด Kanban & Roadmap ({selectedTaskIndexes.length}/{plan.suggestedTasks.length} งาน)
                    </span>
                  </span>
                  <Layers className="h-4 w-4 text-[var(--theme-accent)]" />
                </label>

                {applyTasks && (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pl-6 pr-1">
                    {plan.suggestedTasks.map((t, idx) => (
                      <label
                        key={idx}
                        className="flex items-start gap-2 rounded-xl border border-slate-100 bg-[#F8FAFC] p-2.5 cursor-pointer hover:border-blue-200"
                      >
                        <input
                          type="checkbox"
                          checked={selectedTaskIndexes.includes(idx)}
                          onChange={() => toggleTaskIdx(idx)}
                          className="mt-0.5 accent-[var(--theme-accent)]"
                        />
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[var(--theme-panel)] px-1.5 py-0.5 text-[10px] font-bold text-[#3B5BDB]">
                              {t.phase}
                            </span>
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700">
                              {t.priority}
                            </span>
                            <span className="font-bold text-slate-800">{t.title}</span>
                          </div>
                          {t.description && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{t.description}</p>
                          )}
                          {(t.owner || t.assignee || t.startDate || t.dueDate) && (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                              {t.owner && <span className="font-semibold text-violet-700">Owner: {t.owner}</span>}
                              {t.assignee && <span>ผู้รับผิดชอบ: {t.assignee}</span>}
                              {t.startDate && <span>เริ่ม: {t.startDate}</span>}
                              {t.dueDate && <span>กำหนดส่ง: {t.dueDate}</span>}
                            </div>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Target 3: Save Analysis Summary Doc */}
              <label className="flex items-center gap-2 rounded-2xl border border-slate-200 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveSummaryDoc}
                  onChange={(e) => setSaveSummaryDoc(e.target.checked)}
                  className="h-4 w-4 accent-[var(--theme-accent)]"
                />
                <span className="text-xs font-bold text-slate-800">
                  3. บันทึกเอกสารสรุปผลการวิเคราะห์และความเสี่ยงลงคลังเอกสารโปรเจ็ค
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-[#F8FAFC] px-6 py-3.5">
          {plan ? (
            <button
              type="button"
              onClick={() => setPlan(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              ← กลับไปเลือกไฟล์เพิ่ม
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              {tr(
                lang,
                'เอกสารที่นำเข้าจะบันทึกเข้าฐานข้อมูลของโปรเจ็คโดยอัตโนมัติ',
                'Imported documents are saved directly to your project database'
              )}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {tr(lang, 'ยกเลิก', 'Cancel')}
            </button>

            {!plan ? (
              <button
                type="button"
                disabled={
                  analyzing || (importedFiles.length === 0 && selectedExistingIds.length === 0)
                }
                onClick={() => void runAnalysis()}
                className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold shadow-sm disabled:opacity-40"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {tr(lang, 'กำลังวิเคราะห์เอกสาร...', 'Analyzing...')}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {tr(lang, 'วิเคราะห์และสร้างแผนงาน', 'Analyze & Build Plan')}
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={applying}
                onClick={() => void handleApply()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600 disabled:opacity-50"
              >
                {applying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {tr(lang, 'กำลังบันทึก...', 'Applying...')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    {tr(lang, 'นำแผนงานไปใช้กับโปรเจ็คทันที', 'Apply Plan to Project')}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
