import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileImage,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderOpen,
  Link2,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  SplitSquareVertical,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { DOC_CATEGORIES, getDocumentTemplate } from '@shared/templates';
import { localizeDocCategory, tr } from '@shared/i18n';
import type {
  AppLanguage,
  CreateDocInput,
  DocCategory,
  DocStatus,
  DocumentItem,
  ProjectFileItem,
  UpdateDocInput,
} from '@shared/types';
import { MarkdownView } from './MarkdownView';
import { ConfirmDialog } from './ConfirmDialog';

interface DocumentsTabProps {
  lang: AppLanguage;
  projectId: string;
  projectName: string;
  documents: DocumentItem[];
  searchQuery?: string;
  currentUserName?: string;
  isReadOnly?: boolean;
  onCreateDoc: (input: CreateDocInput) => Promise<DocumentItem>;
  onUpdateDoc: (input: UpdateDocInput) => Promise<void>;
  onDeleteDoc: (docId: string) => Promise<void>;
  onAskAiDraftDoc: (category: DocCategory) => void;
  onOpenImportAnalyze: (doc?: DocumentItem) => void;
}

const STATUS_STYLE: Record<DocStatus, string> = {
  draft: 'bg-slate-100 text-slate-600 border-slate-200',
  review: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB safe limit for Vercel Serverless + Supabase

const VAULT_CATEGORIES = [
  { id: 'tor', th: 'TOR / สัญญา', en: 'TOR / Contract' },
  { id: 'plan', th: 'แผนงาน / รายงาน', en: 'Plans & Reports' },
  { id: 'spec', th: 'แบบออกแบบ / สเปก', en: 'Design & Specs' },
  { id: 'finance', th: 'ใบเสนอราคา / การเงิน', en: 'Quotes & Finance' },
  { id: 'handover', th: 'คู่มือ / ส่งมอบ', en: 'Manuals & Handover' },
  { id: 'other', th: 'เอกสารอื่นๆ', en: 'Other Files' },
] as const;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function canInlinePreview(file: ProjectFileItem): boolean {
  if (file.externalUrl) return true;
  const mt = (file.mimeType || '').toLowerCase();
  const name = (file.fileName || '').toLowerCase();
  return (
    mt.startsWith('image/') ||
    mt === 'application/pdf' ||
    mt.startsWith('text/') ||
    name.endsWith('.pdf') ||
    /\.(png|jpe?g|gif|webp|svg|txt|csv)$/i.test(name)
  );
}

function getFileVisualMeta(file: ProjectFileItem): {
  icon: React.FC<{ className?: string }>;
  badge: string;
  cls: string;
} {
  if (file.externalUrl) {
    return { icon: Link2, badge: 'LINK', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  const name = (file.fileName || '').toLowerCase();
  const mt = (file.mimeType || '').toLowerCase();
  if (name.endsWith('.pdf') || mt.includes('pdf')) {
    return { icon: FileText, badge: 'PDF', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  if (/\.(xlsx?|csv|ods)$/i.test(name) || mt.includes('spreadsheet') || mt.includes('excel')) {
    return {
      icon: FileSpreadsheet,
      badge: 'EXCEL',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (/\.(docx?|rtf)$/i.test(name) || mt.includes('word')) {
    return { icon: FileText, badge: 'WORD', cls: 'bg-sky-50 text-sky-700 border-sky-200' };
  }
  if (/\.(pptx?)$/i.test(name) || mt.includes('presentation')) {
    return { icon: FileText, badge: 'PPT', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (mt.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(name)) {
    return { icon: FileImage, badge: 'IMG', cls: 'bg-violet-50 text-violet-700 border-violet-200' };
  }
  if (/\.(zip|rar|7z|tar|gz)$/i.test(name) || mt.includes('zip')) {
    return {
      icon: FileArchive,
      badge: 'ZIP',
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }
  return { icon: File, badge: 'FILE', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
}

export const DocumentsTab: React.FC<DocumentsTabProps> = ({
  lang,
  projectId,
  projectName,
  documents,
  searchQuery = '',
  currentUserName = '',
  isReadOnly = false,
  onCreateDoc,
  onUpdateDoc,
  onDeleteDoc,
  onAskAiDraftDoc,
  onOpenImportAnalyze,
}) => {
  const [sectionTab, setSectionTab] = useState<'vault' | 'markdown'>('vault');

  // === 1. PROJECT FILE VAULT STATE ===
  const [vaultFiles, setVaultFiles] = useState<ProjectFileItem[]>([]);
  const [loadingVault, setLoadingVault] = useState(true);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultCatFilter, setVaultCatFilter] = useState<string>('all');
  const [uploadCategory, setUploadCategory] = useState<string>('tor');
  const [uploadNote, setUploadNote] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [vaultToast, setVaultToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [filePendingDelete, setFilePendingDelete] = useState<ProjectFileItem | null>(null);
  const [deletingFile, setDeletingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flashVault = (msg: string, kind: 'ok' | 'err' = 'ok') => {
    setVaultToast({ kind, msg });
    window.setTimeout(() => setVaultToast(null), 3500);
  };

  const loadVaultFiles = useCallback(async () => {
    if (!window.voxpilot.files) {
      setLoadingVault(false);
      return;
    }
    setLoadingVault(true);
    try {
      const list = await window.voxpilot.files.list(projectId);
      setVaultFiles(list);
    } catch {
      setVaultFiles([]);
    } finally {
      setLoadingVault(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadVaultFiles();
  }, [loadVaultFiles]);

  const handleUploadRealFiles = async (fileList: FileList | File[]) => {
    if (isReadOnly || !window.voxpilot.files) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadingFiles(true);
    let successCount = 0;
    const skipped: string[] = [];

    try {
      for (const file of files) {
        if (file.size > MAX_UPLOAD_BYTES) {
          skipped.push(`${file.name} (${formatBytes(file.size)})`);
          continue;
        }
        const contentBase64 = await readFileAsBase64(file);
        await window.voxpilot.files.upload({
          projectId,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          category: uploadCategory,
          note: uploadNote.trim(),
          uploadedBy: currentUserName.trim() || 'Team',
          contentBase64,
        });
        successCount += 1;
      }

      if (successCount > 0) {
        setUploadNote('');
        await loadVaultFiles();
        flashVault(
          tr(
            lang,
            `จัดเก็บไฟล์ลงกล่องเอกสารเรียบร้อยแล้ว (${successCount} ไฟล์)`,
            `Stored ${successCount} file(s) in Project Vault`
          )
        );
      }
      if (skipped.length > 0) {
        flashVault(
          tr(
            lang,
            `ไฟล์เกิน 3 MB (${skipped.join(', ')}) — กรุณาใช้ปุ่ม "เพิ่มลิงก์ไฟล์ขนาดใหญ่" แทนครับ`,
            `Skipped >3 MB file(s): ${skipped.join(', ')} — use "Add Cloud Link" instead`
          ),
          'err'
        );
      }
    } catch (err) {
      flashVault(
        err instanceof Error
          ? err.message
          : tr(lang, 'อัปโหลดไฟล์ไม่สำเร็จ', 'Failed to upload file'),
        'err'
      );
    } finally {
      setUploadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !window.voxpilot.files) return;
    const cleanUrl = linkUrl.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      flashVault(
        tr(lang, 'ลิงก์ต้องขึ้นต้นด้วย https:// หรือ http://', 'URL must start with https:// or http://'),
        'err'
      );
      return;
    }
    setUploadingFiles(true);
    try {
      await window.voxpilot.files.upload({
        projectId,
        fileName: linkTitle.trim() || cleanUrl.replace(/^https?:\/\//i, '').slice(0, 60),
        mimeType: 'text/uri-list',
        sizeBytes: 0,
        category: uploadCategory,
        note: uploadNote.trim(),
        uploadedBy: currentUserName.trim() || 'Team',
        externalUrl: cleanUrl,
      });
      setLinkTitle('');
      setLinkUrl('');
      setUploadNote('');
      setShowLinkForm(false);
      await loadVaultFiles();
      flashVault(tr(lang, 'บันทึกลิงก์เอกสารเรียบร้อยแล้ว', 'Cloud document link saved'));
    } catch (err) {
      flashVault(err instanceof Error ? err.message : 'Save failed', 'err');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleDownloadFile = async (file: ProjectFileItem) => {
    if (!window.voxpilot.files) return;
    setDownloadingId(file.id);
    try {
      await window.voxpilot.files.download(file.id, file.fileName, file.externalUrl || undefined);
    } catch (err) {
      flashVault(
        err instanceof Error
          ? err.message
          : tr(lang, 'ดาวน์โหลดไฟล์ไม่สำเร็จ', 'Download failed'),
        'err'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePreviewFile = async (file: ProjectFileItem) => {
    if (!window.voxpilot.files) return;
    await window.voxpilot.files.preview(file.id, file.externalUrl || undefined);
  };

  const handleDeleteVaultFile = (file: ProjectFileItem) => {
    if (isReadOnly || !window.voxpilot.files) return;
    setFilePendingDelete(file);
  };

  const confirmDeleteVaultFile = async () => {
    if (!filePendingDelete || !window.voxpilot.files) return;
    setDeletingFile(true);
    try {
      await window.voxpilot.files.delete(filePendingDelete.id);
      await loadVaultFiles();
      flashVault(
        tr(lang, `ลบไฟล์ "${filePendingDelete.fileName}" แล้ว`, `Deleted "${filePendingDelete.fileName}"`)
      );
      setFilePendingDelete(null);
    } catch (err) {
      flashVault(
        err instanceof Error ? err.message : tr(lang, 'ลบไฟล์ไม่สำเร็จ', 'Failed to delete file'),
        'err'
      );
    } finally {
      setDeletingFile(false);
    }
  };

  const filteredVaultFiles = useMemo(() => {
    const q = (vaultSearch || searchQuery).trim().toLowerCase();
    return vaultFiles.filter((f) => {
      if (vaultCatFilter !== 'all' && f.category !== vaultCatFilter) return false;
      if (!q) return true;
      return (
        f.fileName.toLowerCase().includes(q) ||
        f.note.toLowerCase().includes(q) ||
        f.uploadedBy.toLowerCase().includes(q)
      );
    });
  }, [vaultFiles, vaultSearch, searchQuery, vaultCatFilter]);

  const totalVaultBytes = useMemo(
    () => vaultFiles.reduce((sum, f) => sum + (f.sizeBytes || 0), 0),
    [vaultFiles]
  );

  // === 2. MARKDOWN DOCUMENTS STATE (Existing) ===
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
    showToast(tr(lang, 'บันทึกเอกสารเรียบร้อยแล้ว', 'Document saved'));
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
    showToast(
      tr(lang, `สร้างเอกสารจากเทมเพลต "${tpl.title}" แล้ว`, `Created from template "${tpl.title}"`)
    );
  };

  const handleExportMd = async () => {
    if (!selectedDoc) return;
    const res = await window.voxpilot.docs.exportMarkdown({
      title: draftTitle || selectedDoc.title,
      content: draftContent,
    });
    if (res.saved) {
      showToast(tr(lang, 'ส่งออกไฟล์ Markdown สำเร็จ', 'Exported Markdown file'));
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
      showToast(tr(lang, 'ส่งออกเอกสารเป็นไฟล์ PDF สำเร็จ', 'Exported PDF document'));
    }
  };

  const getVaultCatLabel = (catId: string) => {
    const found = VAULT_CATEGORIES.find((c) => c.id === catId);
    if (!found) return catId;
    return lang === 'en' ? found.en : found.th;
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Top Header + Mode Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {tr(
              lang,
              'ศูนย์จัดเก็บไฟล์เอกสารต้นฉบับ (PDF, Word, Excel, รูปภาพ, ZIP) พร้อมดาวน์โหลดได้ตลอด 24 ชม. และแก้ไขเอกสารสเปกโปรเจ็ค',
              'Central project file vault (upload & download real files 24/7) and Markdown specification editor'
            )}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 leading-tight">
            {tr(lang, 'กล่องเก็บเอกสาร & คลังไฟล์โปรเจ็ค', 'Project Document Vault & Specs')}
          </h1>
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-1 text-xs">
          <button
            type="button"
            onClick={() => setSectionTab('vault')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
              sectionTab === 'vault'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            <span>{tr(lang, 'กล่องเก็บไฟล์เอกสาร', 'File Vault')}</span>
            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
              {vaultFiles.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('markdown')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
              sectionTab === 'markdown'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{tr(lang, 'เอกสารสเปก / Markdown', 'Specs & Notes')}</span>
            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
              {documents.length}
            </span>
          </button>
        </div>
      </div>

      {/* ================================================================ */}
      {/* TAB 1: PROJECT FILE VAULT (UPLOAD / STORE / PREVIEW / DOWNLOAD)  */}
      {/* ================================================================ */}
      {sectionTab === 'vault' ? (
        <div className="space-y-4">
          {vaultToast && (
            <div
              className={`rounded-lg border px-4 py-2.5 text-xs font-semibold ${
                vaultToast.kind === 'err'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {vaultToast.msg}
            </div>
          )}

          {/* Upload Dropzone Box */}
          {!isReadOnly && (
            <div className="soft-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-slate-700" />
                  <span className="text-xs font-bold text-slate-900">
                    {tr(lang, 'อัปโหลดเอกสารเข้ากล่องเก็บไฟล์', 'Upload Files to Project Vault')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-slate-400 focus:bg-white focus:outline-none"
                  >
                    {VAULT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'en' ? c.en : c.th}
                      </option>
                    ))}
                  </select>
                  <input
                    value={uploadNote}
                    onChange={(e) => setUploadNote(e.target.value)}
                    placeholder={tr(lang, 'หมายเหตุสั้นๆ (ไม่บังคับ)...', 'Optional note...')}
                    className="w-48 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLinkForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Link2 className="h-3.5 w-3.5 text-slate-500" />
                    {tr(lang, 'เพิ่มลิงก์ไฟล์ขนาดใหญ่', 'Add Cloud Link')}
                  </button>
                </div>
              </div>

              {/* Hidden File Input */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => {
                  if (e.target.files) void handleUploadRealFiles(e.target.files);
                }}
                className="hidden"
              />

              {/* Drag & Drop Area */}
              <div
                onClick={() => !uploadingFiles && fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  if (e.dataTransfer.files?.length) {
                    void handleUploadRealFiles(e.dataTransfer.files);
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition ${
                  isDraggingOver
                    ? 'border-slate-900 bg-slate-100/80'
                    : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {uploadingFiles ? (
                  <Loader2 className="h-7 w-7 animate-spin text-slate-700" />
                ) : (
                  <UploadCloud className="h-7 w-7 text-slate-500" />
                )}
                <div className="mt-2 text-xs font-semibold text-slate-800">
                  {uploadingFiles
                    ? tr(lang, 'กำลังอัปโหลดและบันทึกไฟล์...', 'Uploading & saving files...')
                    : tr(
                        lang,
                        'ลากไฟล์เอกสารมาวางในกล่องนี้ หรือคลิกเพื่อเลือกไฟล์จากเครื่อง (เลือกหลายไฟล์พร้อมกันได้)',
                        'Drag & drop project files here, or click to browse (multi-file supported)'
                      )}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {tr(
                    lang,
                    'รองรับ PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), รูปภาพ, ZIP สูงสุด 3 MB/ไฟล์ · ดาวน์โหลดไฟล์ต้นฉบับกลับออกได้ทุกเครื่อง',
                    'Supports PDF, Word, Excel, PowerPoint, Images, ZIP up to 3 MB/file · Original files downloadable anytime'
                  )}
                </div>
              </div>

              {/* Optional Cloud Link Form (for files > 3 MB on Google Drive / SharePoint / OneDrive) */}
              {showLinkForm && (
                <form
                  onSubmit={(e) => void handleAddExternalLink(e)}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <input
                    required
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder={tr(lang, 'ชื่อเอกสาร เช่น สัญญาฉบับเต็ม (Google Drive)', 'Document title')}
                    className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                  <input
                    required
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://drive.google.com/... หรือ SharePoint / OneDrive"
                    className="min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={uploadingFiles}
                    className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {tr(lang, 'บันทึกลิงก์', 'Save Link')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLinkForm(false)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Filter Bar + Stored Files List */}
          <div className="soft-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    placeholder={tr(lang, 'ค้นหาชื่อไฟล์หรือหมายเหตุ...', 'Search files or notes...')}
                    className="w-56 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>
                <select
                  value={vaultCatFilter}
                  onChange={(e) => setVaultCatFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                >
                  <option value="all">
                    {tr(lang, `ทุกหมวดหมู่ (${vaultFiles.length})`, `All Categories (${vaultFiles.length})`)}
                  </option>
                  {VAULT_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'en' ? c.en : c.th}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                {tr(
                  lang,
                  `ทั้งหมด ${vaultFiles.length} ไฟล์ · พื้นที่รวม ${formatBytes(totalVaultBytes)}`,
                  `${vaultFiles.length} files · Total ${formatBytes(totalVaultBytes)}`
                )}
              </div>
            </div>

            {loadingVault ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                {tr(lang, 'กำลังโหลดรายการไฟล์...', 'Loading stored files...')}
              </div>
            ) : filteredVaultFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center px-4">
                <Archive className="h-9 w-9 text-slate-300" />
                <div className="text-sm font-semibold text-slate-700">
                  {tr(lang, 'ยังไม่มีไฟล์เอกสารในกล่องนี้', 'No files in this project vault yet')}
                </div>
                <p className="max-w-md text-xs text-slate-500">
                  {tr(
                    lang,
                    'ลากไฟล์เอกสารโปรเจ็ค (เช่น TOR, สัญญา, แผนงาน Excel, แบบนำเสนอ, รูปภาพ) มาวางด้านบนเพื่อเก็บไว้ให้ทีมดาวน์โหลดร่วมกันได้ทุกเมื่อ',
                    'Drop PDFs, Word docs, Excel plans, images, or cloud links above so your team can download them anytime.'
                  )}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredVaultFiles.map((file) => {
                  const visual = getFileVisualMeta(file);
                  const Icon = visual.icon;
                  const previewable = canInlinePreview(file);
                  return (
                    <div
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg border ${visual.cls}`}
                        >
                          <Icon className="h-4 w-4" />
                          <span className="mt-0.5 text-[8px] font-bold leading-none">
                            {visual.badge}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-xs font-semibold text-slate-900">
                              {file.fileName}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {getVaultCatLabel(file.category)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                            {!file.externalUrl && (
                              <span className="tabular-nums">{formatBytes(file.sizeBytes)}</span>
                            )}
                            {file.uploadedBy && <span>· {file.uploadedBy}</span>}
                            <span className="tabular-nums">
                              · {file.createdAt.slice(0, 16).replace('T', ' ')}
                            </span>
                            {file.note && (
                              <span className="truncate text-slate-600">· {file.note}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {previewable && (
                          <button
                            type="button"
                            onClick={() => void handlePreviewFile(file)}
                            title={tr(lang, 'เปิดดูตัวอย่าง', 'Preview')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                          >
                            {file.externalUrl ? (
                              <ExternalLink className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                            <span>{file.externalUrl ? tr(lang, 'เปิดลิงก์', 'Open') : tr(lang, 'ดูตัวอย่าง', 'Preview')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={downloadingId === file.id}
                          onClick={() => void handleDownloadFile(file)}
                          className="theme-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-2xs disabled:opacity-50"
                        >
                          {downloadingId === file.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {file.externalUrl
                              ? tr(lang, 'ไปที่ไฟล์', 'Open')
                              : tr(lang, 'ดาวน์โหลด', 'Download')}
                          </span>
                        </button>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteVaultFile(file)}
                            title={tr(lang, 'ลบไฟล์นี้', 'Delete file')}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ================================================================ */
        /* TAB 2: MARKDOWN SPECS & NOTES EDITOR                             */
        /* ================================================================ */
        <div className="flex h-[calc(100vh-215px)] min-h-[460px] gap-4">
          {/* Left Document List */}
          <aside className="soft-card flex w-72 shrink-0 flex-col p-3.5">
            <div className="space-y-2 pb-3 border-b border-slate-100">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={tr(lang, 'ค้นหาเอกสาร...', 'Search documents...')}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as DocCategory | 'all')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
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
                  className="theme-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {tr(lang, 'นำเข้า & วิเคราะห์', 'Import & Plan')}
                </button>
                <button
                  onClick={() => setShowTemplateMenu((v) => !v)}
                  title={tr(lang, 'สร้างเอกสารจากเทมเพลตมาตรฐาน', 'Create from template')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  {tr(lang, 'เทมเพลต', 'Templates')}
                </button>

                {showTemplateMenu && (
                  <div className="absolute left-0 top-10 z-30 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {tr(lang, 'เลือกเทมเพลตเอกสารโปรเจ็ค', 'Project Document Templates')}
                    </div>
                    {docCategories.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => void handleCreateFromTemplate(c.id)}
                        className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 transition"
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
                <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                  {tr(lang, 'ไม่พบเอกสารในหมวดนี้', 'No documents found')}
                </div>
              ) : (
                filteredDocs.map((doc) => {
                  const active = selectedDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      onClick={() => setSelectedId(doc.id)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        active
                          ? 'border-slate-900 bg-slate-50'
                          : 'border-slate-200/70 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`line-clamp-2 text-xs font-semibold ${
                            active ? 'text-slate-900' : 'text-slate-800'
                          }`}
                        >
                          {doc.title}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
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
                <div className="text-sm font-semibold text-slate-700">
                  {tr(lang, 'ยังไม่ได้เลือกเอกสาร', 'No document selected')}
                </div>
                <p className="max-w-sm text-xs text-slate-500">
                  {tr(
                    lang,
                    'เลือกเอกสารทางซ้าย หรือกดปุ่ม "เทมเพลต" / "นำเข้า & วิเคราะห์" เพื่อสร้างเอกสารโปรเจ็คได้ทันที',
                    'Select a document on the left, or use Templates / Import & Plan to create one.'
                  )}
                </p>
              </div>
            ) : (
              <>
                {/* Top Editor Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                    <input
                      value={draftTitle}
                      onChange={(e) => {
                        setDraftTitle(e.target.value);
                        setIsDirty(true);
                      }}
                      className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-bold text-slate-900 hover:border-slate-200 focus:border-slate-400 focus:bg-white focus:outline-none"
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
                        title={tr(lang, 'โหมดแก้ไข', 'Edit')}
                        className={`rounded-md px-2 py-1 text-xs ${
                          editorMode === 'edit' ? 'bg-slate-900 text-white' : 'text-slate-500'
                        }`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setEditorMode('split')}
                        title={tr(lang, 'แก้ไขพร้อมดูตัวอย่าง', 'Split')}
                        className={`rounded-md px-2 py-1 text-xs ${
                          editorMode === 'split' ? 'bg-slate-900 text-white' : 'text-slate-500'
                        }`}
                      >
                        <SplitSquareVertical className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setEditorMode('preview')}
                        title={tr(lang, 'ดูตัวอย่าง', 'Preview')}
                        className={`rounded-md px-2 py-1 text-xs ${
                          editorMode === 'preview' ? 'bg-slate-900 text-white' : 'text-slate-500'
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
                      title={tr(lang, 'ให้ระบบวิเคราะห์เอกสารนี้และวางแผน/แตกงานลงโปรเจ็ค', 'Analyze document into tasks')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      {tr(lang, 'วิเคราะห์', 'Analyze')}
                    </button>

                    <button
                      onClick={() => onAskAiDraftDoc(draftCategory)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {tr(lang, 'AI ร่าง', 'AI Draft')}
                    </button>

                    <button
                      onClick={() => void handleExportMd()}
                      title={tr(lang, 'ส่งออกเป็นไฟล์ .md', 'Export .md')}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      .MD
                    </button>

                    <button
                      onClick={() => void handleExportPdf()}
                      title={tr(lang, 'ส่งออกเป็นไฟล์ PDF', 'Export PDF')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" />
                      PDF
                    </button>

                    <button
                      onClick={() => void handleSave()}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        isDirty
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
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
                      title={tr(lang, 'ลบเอกสารนี้', 'Delete document')}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {toast && (
                  <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-medium text-emerald-800">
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
                      className={`h-full resize-none bg-slate-50/50 p-5 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none ${
                        editorMode === 'split' ? 'w-1/2 border-r border-slate-200' : 'w-full'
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
      )}

      {filePendingDelete && (
        <ConfirmDialog
          lang={lang}
          title={tr(lang, 'ยืนยันลบไฟล์เอกสาร', 'Delete Project File')}
          description={tr(
            lang,
            `คุณต้องการลบไฟล์ "${filePendingDelete.fileName}" ออกจากกล่องเก็บเอกสารโปรเจ็คหรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`,
            `Are you sure you want to delete "${filePendingDelete.fileName}" from the Project Vault? This cannot be undone.`
          )}
          confirmLabel={tr(lang, 'ลบไฟล์', 'Delete File')}
          busy={deletingFile}
          onConfirm={confirmDeleteVaultFile}
          onCancel={() => setFilePendingDelete(null)}
        />
      )}
    </div>
  );
};
