import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  Save,
  Search,
  Sparkles,
  SplitSquareVertical,
  Trash2,
  Wand2,
} from 'lucide-react';
import { DOC_CATEGORIES, getDocumentTemplate } from '@shared/templates';
import { localizeDocCategory, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CreateDocInput,
  DocCategory,
  DocStatus,
  DocumentItem,
  UpdateDocInput,
} from '@shared/types';
import { MarkdownView } from './MarkdownView';

interface DocumentsTabProps {
  lang: AppLanguage;
  projectId: string;
  projectName: string;
  documents: DocumentItem[];
  searchQuery?: string;
  onCreateDoc: (input: CreateDocInput) => Promise<DocumentItem>;
  onUpdateDoc: (input: UpdateDocInput) => Promise<void>;
  onDeleteDoc: (docId: string) => Promise<void>;
  onAskAiDraftDoc: (category: DocCategory) => void;
  onOpenImportAnalyze: (doc?: DocumentItem) => void;
}

const STATUS_STYLE: Record<DocStatus, string> = {
  draft: 'bg-slate-100 text-slate-600 border-slate-200',
  review: 'bg-amber-50 text-amber-600 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-600 border-emerald-200',
};

export const DocumentsTab: React.FC<DocumentsTabProps> = ({
  lang,
  projectId,
  projectName,
  documents,
  searchQuery = '',
  onCreateDoc,
  onUpdateDoc,
  onDeleteDoc,
  onAskAiDraftDoc,
  onOpenImportAnalyze,
}) => {
  const docCategories = useMemo(
    () => DOC_CATEGORIES.map((c) => localizeDocCategory(c, lang)),
    [lang]
  );
  const [selectedId, setSelectedId] = useState<string | null>(documents[0]?.id ?? null);
  const [localSearch, setLocalSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DocCategory | 'all'>('all');
  const [editorMode, setEditorMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState<DocCategory>('other');
  const [draftStatus, setDraftStatus] = useState<DocStatus>('draft');
  const [draftContent, setDraftContent] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedId) ?? documents[0] ?? null,
    [documents, selectedId]
  );

  useEffect(() => {
    if (selectedDoc) {
      setSelectedId(selectedDoc.id);
      setDraftTitle(selectedDoc.title);
      setDraftCategory(selectedDoc.category);
      setDraftStatus(selectedDoc.status);
      setDraftContent(selectedDoc.content);
      setIsDirty(false);
    } else {
      setSelectedId(null);
      setDraftTitle('');
      setDraftContent('');
      setIsDirty(false);
    }
  }, [selectedDoc?.id]);

  const filteredDocs = useMemo(() => {
    const q = (localSearch || searchQuery).trim().toLowerCase();
    return documents.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [documents, localSearch, searchQuery, categoryFilter]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleSave = async () => {
    if (!selectedDoc) return;
    await onUpdateDoc({
      id: selectedDoc.id,
      title: draftTitle.trim() || selectedDoc.title,
      category: draftCategory,
      status: draftStatus,
      content: draftContent,
    });
    setIsDirty(false);
    showToast('บันทึกเอกสารลง SQLite เรียบร้อยแล้ว');
  };

  const handleCreateFromTemplate = async (category: DocCategory) => {
    const tpl = getDocumentTemplate(category, projectName);
    const created = await onCreateDoc({
      projectId,
      title: tpl.title,
      category,
      status: 'draft',
      content: tpl.content,
      tags: tpl.tags,
    });
    setSelectedId(created.id);
    setShowTemplateMenu(false);
    showToast(`สร้างเอกสารจากเทมเพลต "${tpl.title}" แล้ว`);
  };

  const handleImportMd = async () => {
    const imported = await window.voxpilot.docs.importMarkdown();
    if (!imported) return;
    const created = await onCreateDoc({
      projectId,
      title: imported.title,
      category: 'other',
      status: 'draft',
      content: imported.content,
      tags: ['Imported'],
    });
    setSelectedId(created.id);
    showToast(`นำเข้าไฟล์ "${imported.title}" สำเร็จ`);
  };

  const handleExportMd = async () => {
    if (!selectedDoc) return;
    const res = await window.voxpilot.docs.exportMarkdown({
      title: draftTitle || selectedDoc.title,
      content: draftContent,
    });
    if (res.saved) {
      showToast('ส่งออกไฟล์ Markdown สำเร็จ');
    }
  };

  const handleExportPdf = async () => {
    if (!selectedDoc) return;
    const res = await window.voxpilot.docs.exportPdf({
      title: draftTitle || selectedDoc.title,
      content: draftContent,
      projectName,
    });
    if (res.saved) {
      showToast('ส่งออกเอกสารเป็นไฟล์ PDF สำเร็จ');
    }
  };

  return (
    <div className="flex h-[calc(100vh-154px)] min-h-[480px] gap-4">
      {/* Left Document List */}
      <aside className="soft-card flex w-72 shrink-0 flex-col p-3.5">
        <div className="space-y-2 pb-3 border-b border-slate-100">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder={tr(lang, 'ค้นหาเอกสาร...', 'Search documents...')}
              className="w-full rounded-full border border-[#E5E9F0] bg-[#F8FAFC] py-1.5 pl-8 pr-3 text-xs text-[#111C22] focus:border-[#4F81FF] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as DocCategory | 'all')}
            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="all">
              {tr(lang, `ทุกหมวดเอกสาร (${documents.length})`, `All Categories (${documents.length})`)}
            </option>
            {docCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <div className="relative flex gap-2">
            <button
              onClick={() => onOpenImportAnalyze()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#4F81FF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3B6DF0] transition"
            >
              <FileUp className="h-3.5 w-3.5" />
              {tr(lang, 'นำเข้า & วิเคราะห์', 'Import & Plan')}
            </button>
            <button
              onClick={() => setShowTemplateMenu((v) => !v)}
              title={tr(lang, 'สร้างเอกสารจากเทมเพลตมาตรฐาน', 'Create from template')}
              className="inline-flex items-center justify-center gap-1 rounded-full border border-[#E5E9F0] bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-[#4F81FF] hover:text-[#4F81FF] transition"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              {tr(lang, 'เทมเพลต', 'Templates')}
            </button>

            {showTemplateMenu && (
              <div className="absolute left-0 top-10 z-30 w-72 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {tr(lang, 'เลือกเทมเพลตเอกสารโปรเจ็ค', 'Project Document Templates')}
                </div>
                {docCategories.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => void handleCreateFromTemplate(c.id)}
                    className="w-full rounded-xl px-2.5 py-2 text-left hover:bg-[#EEF2FF] transition"
                  >
                    <div className="text-xs font-semibold text-slate-800">{c.label}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-1">{c.description}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {filteredDocs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
              ไม่พบเอกสารในหมวดนี้
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const active = selectedDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  onClick={() => setSelectedId(doc.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-[#4361EE]/50 bg-[#EEF2FF]'
                      : 'border-slate-100 bg-[#F8FAFF]/60 hover:border-blue-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`line-clamp-2 text-xs font-bold ${
                        active ? 'text-[#2B4ACB]' : 'text-slate-800'
                      }`}
                    >
                      {doc.title}
                    </span>
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                        STATUS_STYLE[doc.status]
                      }`}
                    >
                      {doc.status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>
                      {DOC_CATEGORIES.find((c) => c.id === doc.category)?.label.split(' ')[0] ??
                        doc.category}
                    </span>
                    <span>v{doc.version}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Document Editor & Preview */}
      <section className="soft-card flex flex-1 flex-col overflow-hidden">
        {!selectedDoc ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <FileText className="h-10 w-10 text-slate-300" />
            <div className="text-sm font-semibold text-slate-600">ยังไม่ได้เลือกเอกสาร</div>
            <p className="max-w-sm text-xs text-slate-400">
              เลือกเอกสารทางซ้าย หรือกดปุ่ม &quot;เทมเพลต&quot; / &quot;นำเข้า &amp; วิเคราะห์&quot; เพื่อสร้างหรืออัปโหลดเอกสารโปรเจ็คได้ทันที
            </p>
          </div>
        ) : (
          <>
            {/* Top Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-[#F8FAFF] px-4 py-3">
              <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                <input
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    setIsDirty(true);
                  }}
                  className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-bold text-slate-800 hover:border-slate-200 focus:border-[#4361EE] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={draftCategory}
                  onChange={(e) => {
                    setDraftCategory(e.target.value as DocCategory);
                    setIsDirty(true);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  {DOC_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>

                <select
                  value={draftStatus}
                  onChange={(e) => {
                    setDraftStatus(e.target.value as DocStatus);
                    setIsDirty(true);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value="draft">Draft</option>
                  <option value="review">In Review</option>
                  <option value="approved">Approved</option>
                </select>

                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    onClick={() => setEditorMode('edit')}
                    title="โหมดแก้ไข"
                    className={`rounded-md px-2 py-1 text-xs ${
                      editorMode === 'edit' ? 'bg-[#4361EE] text-white' : 'text-slate-500'
                    }`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setEditorMode('split')}
                    title="แก้ไขพร้อมดูตัวอย่าง"
                    className={`rounded-md px-2 py-1 text-xs ${
                      editorMode === 'split' ? 'bg-[#4361EE] text-white' : 'text-slate-500'
                    }`}
                  >
                    <SplitSquareVertical className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setEditorMode('preview')}
                    title="ดูตัวอย่าง"
                    className={`rounded-md px-2 py-1 text-xs ${
                      editorMode === 'preview' ? 'bg-[#4361EE] text-white' : 'text-slate-500'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  onClick={() =>
                    onOpenImportAnalyze({
                      ...selectedDoc,
                      title: draftTitle || selectedDoc.title,
                      content: draftContent,
                    })
                  }
                  title="ให้ระบบวิเคราะห์เอกสารนี้และวางแผน/แตกงานลงโปรเจ็ค"
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {tr(lang, 'วิเคราะห์ & วางแผน', 'Analyze')}
                </button>

                <button
                  onClick={() => onAskAiDraftDoc(draftCategory)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#EEF3FF] px-3 py-1.5 text-xs font-semibold text-[#4F81FF] hover:bg-[#4F81FF] hover:text-white transition"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {tr(lang, 'AI ร่าง', 'AI Draft')}
                </button>

                <button
                  onClick={() => void handleExportMd()}
                  title="ส่งออกเป็นไฟล์ .md"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  .MD
                </button>

                <button
                  onClick={() => void handleExportPdf()}
                  title="ส่งออกเป็นไฟล์ PDF สำหรับลูกค้า"
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-[#EEF2FF] px-2.5 py-1.5 text-[11px] font-semibold text-[#3B5BDB] hover:bg-blue-100"
                >
                  <Download className="h-3 w-3" />
                  PDF
                </button>

                <button
                  onClick={() => void handleSave()}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    isDirty
                      ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Save className="h-3.5 w-3.5" />
                  {isDirty ? tr(lang, 'บันทึก*', 'Save*') : tr(lang, 'บันทึกแล้ว', 'Saved')}
                </button>

                <button
                  onClick={() => {
                    void onDeleteDoc(selectedDoc.id);
                    setSelectedId(null);
                  }}
                  title="ลบเอกสารนี้"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {toast && (
              <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-medium text-emerald-700">
                {toast}
              </div>
            )}

            {/* Editor / Preview Area */}
            <div className="flex flex-1 overflow-hidden">
              {(editorMode === 'edit' || editorMode === 'split') && (
                <textarea
                  value={draftContent}
                  onChange={(e) => {
                    setDraftContent(e.target.value);
                    setIsDirty(true);
                  }}
                  spellCheck={false}
                  className={`h-full resize-none bg-[#FAFBFD] p-5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none ${
                    editorMode === 'split' ? 'w-1/2 border-r border-slate-100' : 'w-full'
                  }`}
                />
              )}
              {(editorMode === 'preview' || editorMode === 'split') && (
                <div
                  className={`h-full overflow-y-auto bg-white p-6 ${
                    editorMode === 'split' ? 'w-1/2' : 'w-full'
                  }`}
                >
                  <MarkdownView content={draftContent} />
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
