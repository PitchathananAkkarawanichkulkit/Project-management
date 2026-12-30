import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Database,
  Download,
  Edit2,
  FileUp,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createCustomPhaseDefinition, PROJECT_CATEGORIES } from '@shared/templates';
import { localizeCategory, tr } from '@shared/i18n';
import { discoverLiveGeminiModels, normalizeGeminiModel } from '../../electron/ai';
import type {
  AiProvider,
  AppLanguage,
  AppSettings,
  CreateProjectInput,
  DocumentAnalysisPlan,
  ImportedFilePayload,
  PhaseDefinition,
  Project,
  ProjectCategory,
  ProjectTemplate,
  UpdateProjectInput,
} from '@shared/types';

interface CreateProjectModalProps {
  lang: AppLanguage;
  savedTemplates?: ProjectTemplate[];
  onClose: () => void;
  onCreate: (
    input: CreateProjectInput,
    importedBootstrap?: {
      files: ImportedFilePayload[];
      plan: DocumentAnalysisPlan;
    }
  ) => Promise<void>;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  lang,
  savedTemplates = [],
  onClose,
  onCreate,
}) => {
  const [form, setForm] = useState<CreateProjectInput>({
    name: '',
    code: 'PRJ-001',
    category: 'general',
    description: '',
    clientName: '',
    targetGoLive: '',
    techStack: '',
    applyTemplate: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [importingDoc, setImportingDoc] = useState(false);
  const [initialPhasesText, setInitialPhasesText] = useState('');
  const [bootstrapData, setBootstrapData] = useState<{
    files: ImportedFilePayload[];
    plan: DocumentAnalysisPlan;
  } | null>(null);

  const handleImportForNewProject = async () => {
    setImportingDoc(true);
    try {
      const files = await window.voxpilot.docs.pickAndImportFiles();
      if (files.length === 0) return;
      const plan = await window.voxpilot.docs.analyzeAndPlan({
        projectId: null,
        docs: files.map((f) => ({ title: f.title, content: f.content })),
      });
      setBootstrapData({ files, plan });
      setForm((prev) => ({
        ...prev,
        name: prev.name || files[0].title,
        description: plan.projectProfilePatch.description || prev.description,
        clientName: plan.projectProfilePatch.clientName || prev.clientName,
        targetGoLive: plan.projectProfilePatch.targetGoLive || prev.targetGoLive,
        techStack: plan.projectProfilePatch.techStack || prev.techStack,
      }));
    } finally {
      setImportingDoc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSubmitting(true);
    try {
      const parsedPhases = initialPhasesText
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((name) => createCustomPhaseDefinition(name));
      await onCreate(
        {
          ...form,
          customPhases: parsedPhases,
        },
        bootstrapData ?? undefined
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-2xl border border-slate-100">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(lang, 'สร้างโปรเจ็คใหม่', 'Create New Project')}
            </h2>
            <p className="text-xs text-slate-400">
              {tr(
                lang,
                'เลือกประเภทโปรเจ็คเพื่อสร้างแผนงานตั้งต้น เอกสาร และเช็คลิสต์คุณภาพให้อัตโนมัติ',
                'Select a category to bootstrap starter tasks, templates, and quality checklists'
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
          {/* Quick Bootstrap from Project Document */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-[#F4F7FE] p-3.5">
            <div>
              <div className="font-bold text-[#2B4ACB]">
                มีไฟล์แผนงาน Excel / TOR / Brief อยู่แล้ว?
              </div>
              <div className="text-[11px] text-slate-500">
                นำเข้า Excel (.xlsx/.xls), PDF, Word (.docx), Markdown หรือ Text เพื่อให้ระบบวิเคราะห์ กรอกข้อมูล และแตกแผนงานให้อัตโนมัติ
              </div>
            </div>
            <button
              type="button"
              disabled={importingDoc}
              onClick={() => void handleImportForNewProject()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-accent)] px-3.5 py-2 font-semibold text-white hover:bg-[var(--theme-sidebar)] disabled:opacity-50"
            >
              {importingDoc ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" />
              )}
              {importingDoc ? 'กำลังวิเคราะห์...' : 'นำเข้าเอกสาร'}
            </button>
          </div>

          {bootstrapData && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
              วิเคราะห์เอกสาร {bootstrapData.files.map((f) => f.fileName).join(', ')} แล้ว — พร้อมเพิ่ม{' '}
              {bootstrapData.plan.suggestedTasks.length} งานทันทีเมื่อกดสร้างโปรเจ็ค!
            </div>
          )}

          {savedTemplates.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="font-bold text-[var(--theme-sidebar)]">
                {tr(lang, 'ใช้จากแม่แบบที่บันทึกไว้ (Saved Templates)', 'Start from a Saved Template')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, templateId: undefined }))}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    !form.templateId
                      ? 'theme-btn-primary'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {tr(lang, 'สร้างใหม่ทั้งหมด', 'Blank / Category')}
                </button>
                {savedTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        templateId: tpl.id,
                        category: tpl.category,
                        applyTemplate: false,
                      }))
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      form.templateId === tpl.id
                        ? 'theme-btn-primary'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-[var(--theme-sidebar)]'
                    }`}
                  >
                    {tpl.name} ({tpl.tasks.length} {tr(lang, 'งาน', 'tasks')})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">ชื่อโปรเจ็ค *</label>
              <input
                required
                placeholder="เช่น เปิดตัวสินค้าใหม่ Q3, ปรับปรุงระบบภายใน, จัดงานสัมมนาประจำปี"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">รหัสโปรเจ็ค</label>
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-slate-600">ประเภทโปรเจ็ค</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PROJECT_CATEGORIES.map((rawCat) => {
                const cat = localizeCategory(rawCat, lang);
                return (
                  <button
                    type="button"
                    key={cat.id}
                    onClick={() => setForm({ ...form, category: cat.id as ProjectCategory })}
                    className={`rounded-2xl border p-3 text-left transition ${
                      form.category === cat.id
                        ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]'
                        : 'border-slate-200 bg-[#F8FAFC] hover:border-blue-200'
                    }`}
                  >
                    <div className="font-bold text-slate-800">{cat.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{cat.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-600">รายละเอียดและเป้าหมายโปรเจ็ค</label>
            <textarea
              rows={2}
              placeholder="อธิบายขอบเขต เป้าหมายสำคัญ งบประมาณ หรือผลลัพธ์ที่คาดหวัง..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">ลูกค้า / หน่วยงาน / แผนก</label>
              <input
                value={form.clientName}
                onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                placeholder="ชื่อบริษัท ลูกค้า หรือทีมภายใน"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">เป้าหมายวันแล้วเสร็จ</label>
              <input
                type="date"
                value={form.targetGoLive}
                onChange={(e) => setForm({ ...form, targetGoLive: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(
                  lang,
                  'กำหนดเฟสของโปรเจ็คเอง (ไม่บังคับ — คั่นด้วยจุลภาค)',
                  'Custom Project Phases (optional — comma separated)'
                )}
              </label>
              <input
                value={initialPhasesText}
                onChange={(e) => setInitialPhasesText(e.target.value)}
                placeholder={tr(
                  lang,
                  'เช่น วิเคราะห์, ออกแบบ, พัฒนา, ทดสอบ, ส่งมอบ (หรือเว้นว่างเพื่อเพิ่มภายหลัง)',
                  'e.g. Analysis, Design, Build, QA, Launch (or leave blank to add later)'
                )}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800 focus:border-[var(--theme-accent)] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                เครื่องมือ / ทีมงาน / ทรัพยากรหลัก (ไม่บังคับ)
              </label>
              <input
                value={form.techStack}
                onChange={(e) => setForm({ ...form, techStack: e.target.value })}
                placeholder="เช่น งบประมาณ, ทีมที่เกี่ยวข้อง, เครื่องมือ หรือเทคโนโลยีที่ใช้"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-2xl border border-blue-200 bg-[var(--theme-panel)] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.applyTemplate}
              onChange={(e) => setForm({ ...form, applyTemplate: e.target.checked })}
              className="h-4 w-4 accent-[var(--theme-accent)]"
            />
            <div>
              <div className="font-bold text-[#2B4ACB]">
                สร้างงานตั้งต้น, เอกสาร และเช็คลิสต์คุณภาพให้อัตโนมัติ (แนะนำ)
              </div>
              <div className="text-[11px] text-slate-600">
                เตรียม Project Brief, แผนดำเนินงาน, เช็คลิสต์คุณภาพ และรายการงานมาตรฐานเริ่มต้นให้พร้อมใช้งานทันที
              </div>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-600 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-accent)] px-5 py-2 font-semibold text-white hover:bg-[var(--theme-sidebar)] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? 'กำลังสร้าง...' : 'สร้างโปรเจ็ค'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface EditProjectModalProps {
  lang: AppLanguage;
  project: Project;
  onClose: () => void;
  onSave: (input: UpdateProjectInput) => Promise<void>;
}

export const EditProjectModal: React.FC<EditProjectModalProps> = ({
  lang,
  project,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState({
    name: project.name,
    code: project.code,
    category: project.category,
    description: project.description,
    clientName: project.clientName,
    targetGoLive: project.targetGoLive,
    techStack: project.techStack,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({ id: project.id, ...form });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-2xl border border-slate-100">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {tr(lang, 'แก้ไขข้อมูลโปรเจ็ค', 'Edit Project Details')}
            </h2>
            <p className="text-xs text-slate-400">
              {tr(
                lang,
                'ข้อมูลเหล่านี้ถูกนำไปใช้ประกอบการสรุปสถานะและร่างเอกสารโดย AI Co-Pilot',
                'Used across reports, dashboards, and AI Co-Pilot context'
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">ชื่อโปรเจ็ค</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">รหัส</label>
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-600">ประเภทโปรเจ็ค</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as ProjectCategory })}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
            >
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-600">รายละเอียด</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">ลูกค้า / หน่วยงาน / แผนก</label>
              <input
                value={form.clientName}
                onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">เป้าหมายวันแล้วเสร็จ</label>
              <input
                type="date"
                value={form.targetGoLive}
                onChange={(e) => setForm({ ...form, targetGoLive: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                เครื่องมือ / ทีมงาน / ทรัพยากรหลัก
              </label>
              <input
                value={form.techStack}
                onChange={(e) => setForm({ ...form, techStack: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-600 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-accent)] px-4 py-2 font-semibold text-white hover:bg-[var(--theme-sidebar)]"
            >
              <Save className="h-3.5 w-3.5" />
              บันทึกการเปลี่ยนแปลง
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  lang: AppLanguage;
  settings: AppSettings;
  dbPath: string;
  dbEngine?: 'postgres' | 'sqlite' | 'browser';
  onClose: () => void;
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
  onDatabaseRestored: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  lang,
  settings,
  dbPath,
  dbEngine = 'sqlite',
  onClose,
  onSave,
  onDatabaseRestored,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [message, setMessage] = useState<string | null>(null);
  const [detectingModels, setDetectingModels] = useState(false);
  const [liveGeminiModels, setLiveGeminiModels] = useState<string[]>([]);

  const isGeminiKeyMasked = form.geminiApiKey.trim().startsWith('••••');
  const isOpenaiKeyMasked = form.openaiApiKey.trim().startsWith('••••');

  const handleDetectModels = async () => {
    if (!form.geminiApiKey.trim() || isGeminiKeyMasked || detectingModels) return;
    setDetectingModels(true);
    setMessage(null);
    try {
      const found = await discoverLiveGeminiModels(form.geminiApiKey);
      setLiveGeminiModels(found.slice(0, 8));
      if (found.length > 0) {
        setForm((prev) => ({ ...prev, geminiModel: found[0] }));
        setMessage(
          tr(
            lang,
            `พบ ${found.length} โมเดลที่ API Key นี้ใช้ได้ (เลือก ${found[0]} ให้แล้ว)`,
            `Found ${found.length} live models for this key (selected ${found[0]})`
          )
        );
      } else {
        setMessage(
          tr(
            lang,
            'ไม่พบรายชื่อโมเดล กรุณาตรวจสอบ API Key ของคุณอีกครั้ง',
            'No models found. Please verify your Gemini API Key.'
          )
        );
      }
    } finally {
      setDetectingModels(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedForm: AppSettings = {
      ...form,
      geminiApiKey: form.geminiApiKey.trim(),
      geminiModel: normalizeGeminiModel(form.geminiModel),
      openaiApiKey: form.openaiApiKey.trim(),
      openaiModel: form.openaiModel.trim() || 'gpt-4o-mini',
    };
    setForm(normalizedForm);
    await onSave(normalizedForm);
    setMessage(
      tr(
        lang,
        `บันทึกการตั้งค่า AI เรียบร้อยแล้ว (โมเดล: ${normalizedForm.geminiModel})`,
        `AI settings saved (model: ${normalizedForm.geminiModel})`
      )
    );
  };

  const dbEngineLabel =
    dbEngine === 'postgres'
      ? 'Supabase PostgreSQL (Cloud 24/7)'
      : dbEngine === 'browser'
      ? tr(lang, 'พื้นที่จัดเก็บบนเบราว์เซอร์ (Standalone)', 'Browser Standalone Storage')
      : tr(lang, 'ฐานข้อมูล SQLite (Desktop/Offline)', 'Local SQLite Database');

  const isJsonBackupEngine = dbEngine === 'postgres';

  const handleBackup = async () => {
    const res = await window.voxpilot.db.backup();
    if (res.saved) {
      setMessage(
        tr(
          lang,
          `สำรองข้อมูลเรียบร้อยแล้ว: ${res.filePath}`,
          `Database backup saved to: ${res.filePath}`
        )
      );
    }
  };

  const handleRestore = async () => {
    const res = await window.voxpilot.db.restore();
    if (res.restored) {
      await onDatabaseRestored();
      setMessage(tr(lang, 'กู้คืนฐานข้อมูลเรียบร้อยแล้ว', 'Database restored successfully'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-2xl border border-slate-200">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div
              style={{ backgroundColor: 'var(--theme-sidebar)' }}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
            >
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {tr(lang, 'ตั้งค่าภาษา, AI API & ฐานข้อมูล', 'Language, AI API & Database Settings')}
              </h2>
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  `ฐานข้อมูลที่เชื่อมต่ออยู่: ${dbEngineLabel}`,
                  `Active database engine: ${dbEngineLabel}`
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
          {/* Display Language Selector */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
              <Globe className="h-3.5 w-3.5 text-slate-700" />
              {tr(lang, 'ภาษาการแสดงผล (Display Language)', 'Display Language')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, language: 'th' })}
                className={`rounded-lg border p-2.5 text-left transition ${
                  form.language === 'th'
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="font-semibold text-slate-900">ภาษาไทย (TH)</div>
                <div className="text-[10.5px] text-slate-500">เมนูและป้ายกำกับภาษาไทย</div>
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, language: 'en' })}
                className={`rounded-lg border p-2.5 text-left transition ${
                  form.language === 'en'
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="font-semibold text-slate-900">English (EN)</div>
                <div className="text-[10.5px] text-slate-500">English interface labels</div>
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-slate-700">
              {tr(lang, 'ผู้ให้บริการ AI (AI Provider)', 'AI Provider')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'demo', label: 'Offline Advisor', desc: tr(lang, 'ใช้ได้ทันทีไม่ต้องใส่ Key', 'Ready without API key') },
                  { id: 'gemini', label: 'Google Gemini', desc: 'Gemini API Key' },
                  { id: 'openai', label: 'OpenAI / Compat', desc: 'OpenAI / Ollama / Router' },
                ] as Array<{ id: AiProvider; label: string; desc: string }>
              ).map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setForm({ ...form, aiProvider: opt.id })}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    form.aiProvider === opt.id
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="font-semibold text-slate-900">{opt.label}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {form.aiProvider === 'gemini' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4">
              <div>
                <label className="mb-1 block font-semibold text-slate-600">Google Gemini API Key</label>
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={form.geminiApiKey}
                  onChange={(e) => setForm({ ...form, geminiApiKey: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 focus:border-[var(--theme-accent)] focus:outline-none"
                />
                {isGeminiKeyMasked && (
                  <p className="mt-1 text-[10.5px] font-medium text-emerald-700">
                    {tr(
                      lang,
                      '✓ บันทึก Key ไว้แล้วอย่างปลอดภัยบนเซิร์ฟเวอร์ (เว้นไว้หากไม่ต้องการเปลี่ยน)',
                      '✓ Key is saved securely on server (leave as-is to keep current key)'
                    )}
                  </p>
                )}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="font-semibold text-slate-600">
                    {tr(lang, 'ชื่อโมเดล Gemini (แนะนำ: gemini-4-neon)', 'Gemini Model (Recommended: gemini-4-neon)')}
                  </label>
                  <button
                    type="button"
                    disabled={!form.geminiApiKey.trim() || isGeminiKeyMasked || detectingModels}
                    onClick={() => void handleDetectModels()}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600 hover:border-slate-400 disabled:opacity-40"
                  >
                    {detectingModels ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {tr(lang, 'ดึงโมเดลที่ใช้ได้จาก Key', 'Auto-detect from Key')}
                  </button>
                </div>
                <input
                  value={form.geminiModel}
                  onChange={(e) => setForm({ ...form, geminiModel: e.target.value })}
                  placeholder="gemini-4-neon"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(liveGeminiModels.length > 0
                    ? liveGeminiModels.map((id) => ({ id, label: id }))
                    : [
                        { id: 'gemini-4-neon', label: 'gemini-4-neon (Neon)' },
                        { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash' },
                        { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (เร็ว/ฟรี)' },
                        { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen' },
                      ]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setForm({ ...form, geminiModel: m.id })}
                      className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                        form.geminiModel.trim() === m.id
                          ? 'theme-btn-primary border-transparent'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {form.aiProvider === 'openai' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4">
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  OpenAI / Compatible API Key
                </label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={form.openaiApiKey}
                  onChange={(e) => setForm({ ...form, openaiApiKey: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 focus:border-[var(--theme-accent)] focus:outline-none"
                />
                {isOpenaiKeyMasked && (
                  <p className="mt-1 text-[10.5px] font-medium text-emerald-700">
                    {tr(
                      lang,
                      '✓ บันทึก Key ไว้แล้วอย่างปลอดภัยบนเซิร์ฟเวอร์ (เว้นไว้หากไม่ต้องการเปลี่ยน)',
                      '✓ Key is saved securely on server (leave as-is to keep current key)'
                    )}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">Model</label>
                  <input
                    value={form.openaiModel}
                    onChange={(e) => setForm({ ...form, openaiModel: e.target.value })}
                    placeholder="gpt-4o-mini"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">Base URL</label>
                  <input
                    value={form.openaiBaseUrl}
                    onChange={(e) => setForm({ ...form, openaiBaseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="theme-btn-primary rounded-lg px-5 py-2 font-semibold shadow-2xs"
            >
              {tr(lang, 'บันทึกการตั้งค่า', 'Save Settings')}
            </button>
          </div>
        </form>

        {/* Active Database Section */}
        <div className="mt-5 border-t border-slate-100 pt-4 text-xs">
          <div className="mb-2 flex items-center gap-2 font-semibold text-slate-800">
            <Database className="h-4 w-4 text-emerald-600" />
            {dbEngineLabel}
          </div>
          <div className="mb-3 break-all rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-600">
            {dbPath}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBackup()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              {isJsonBackupEngine
                ? tr(lang, 'สำรองข้อมูลทั้งหมด (.json)', 'Export Full Backup (.json)')
                : dbEngine === 'browser'
                ? tr(lang, 'สำรองข้อมูล (.json)', 'Export Backup (.json)')
                : tr(lang, 'สำรองไฟล์ .sqlite', 'Backup .sqlite')}
            </button>
            {!isJsonBackupEngine && (
              <button
                type="button"
                onClick={() => void handleRestore()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200 transition"
              >
                <Upload className="h-3.5 w-3.5 text-amber-600" />
                {dbEngine === 'browser'
                  ? tr(lang, 'กู้คืนจากไฟล์ .json', 'Restore from .json')
                  : tr(lang, 'กู้คืนจากไฟล์ .sqlite', 'Restore from .sqlite')}
              </button>
            )}
          </div>
          {isJsonBackupEngine && (
            <p className="mt-2 text-[11px] text-slate-500">
              {tr(
                lang,
                'ฐานข้อมูลรันอยู่บน Supabase Cloud ตลอด 24 ชม. พร้อมระบบสำรองข้อมูลอัตโนมัติ (สามารถดาวน์โหลด JSON Backup ด้านบนเก็บไว้เพิ่มเติมได้)',
                'Database runs 24/7 on Supabase Cloud. Download a JSON snapshot above anytime.'
              )}
            </p>
          )}
        </div>

        {message && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {message}
          </div>
        )}
      </div>
    </div>
  );
};

interface ManagePhasesModalProps {
  lang: AppLanguage;
  customPhases: PhaseDefinition[];
  onClose: () => void;
  onAddPhase: (name: string, description?: string, shortLabel?: string) => Promise<PhaseDefinition>;
  onUpdatePhases?: (nextPhases: PhaseDefinition[]) => Promise<void>;
  onDeletePhase: (phaseId: string) => Promise<void>;
}

export const ManagePhasesModal: React.FC<ManagePhasesModalProps> = ({
  lang,
  customPhases,
  onClose,
  onAddPhase,
  onUpdatePhases,
  onDeletePhase,
}) => {
  const [name, setName] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline edit state for existing phases
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editShort, setEditShort] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onAddPhase(name.trim(), description.trim(), shortLabel.trim() || undefined);
      setName('');
      setShortLabel('');
      setDescription('');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (ph: PhaseDefinition) => {
    setEditingId(ph.id);
    setEditLabel(ph.label);
    setEditShort(ph.shortLabel);
    setEditDesc(ph.description || '');
  };

  const saveEdit = async () => {
    if (!editingId || !editLabel.trim() || !onUpdatePhases) return;
    const next = customPhases.map((p) =>
      p.id === editingId
        ? {
            ...p,
            label: editLabel.trim(),
            shortLabel: editShort.trim() || editLabel.trim(),
            description: editDesc.trim(),
          }
        : p
    );
    await onUpdatePhases(next);
    setEditingId(null);
  };

  const movePhase = async (index: number, delta: -1 | 1) => {
    if (!onUpdatePhases) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= customPhases.length) return;
    const next = [...customPhases];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    await onUpdatePhases(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--theme-panel)] text-[var(--theme-sidebar)]">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {tr(lang, 'กำหนดเฟสโปรเจ็ค (Custom Phases)', 'Manage Project Phases')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'สร้าง แก้ไข จัดเรียงลำดับ หรือลบเฟสได้เองอย่างอิสระตามกระบวนการทำงานของคุณ',
                  'Create, rename, reorder, or remove your own phases freely for every view'
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Add New Phase Form */}
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="mb-5 space-y-3 rounded-2xl border border-slate-200 bg-[var(--theme-panel)]/70 p-4 text-xs"
        >
          <div className="font-bold text-[var(--theme-sidebar)]">
            {tr(lang, '+ เพิ่มเฟสใหม่', '+ Add New Phase')}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'ชื่อเฟส *', 'Phase Name *')}
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr(
                  lang,
                  'เช่น วิเคราะห์งาน, ออกแบบ, จัดซื้อ, ส่งมอบ',
                  'e.g. Research, Design, Build, Delivery'
                )}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'ชื่อย่อ (แสดงบนป้าย)', 'Short Label')}
              </label>
              <input
                value={shortLabel}
                onChange={(e) => setShortLabel(e.target.value)}
                placeholder={tr(lang, 'เช่น ออกแบบ', 'e.g. Design')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-600">
              {tr(lang, 'คำอธิบาย (ไม่บังคับ)', 'Description (optional)')}
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr(lang, 'อธิบายขอบเขตงานในเฟสนี้สั้นๆ...', 'Short description for this phase...')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-semibold disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving
                ? tr(lang, 'กำลังบันทึก...', 'Saving...')
                : tr(lang, 'เพิ่มเฟสนี้', 'Add Phase')}
            </button>
          </div>
        </form>

        {/* User-Defined Phases List (Editable, Reorderable, Deletable) */}
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900">
              {tr(lang, `เฟสของโปรเจ็คนี้ (${customPhases.length})`, `Project Phases (${customPhases.length})`)}
            </span>
            {customPhases.length > 0 && (
              <span className="text-[11px] text-slate-400">
                {tr(
                  lang,
                  'หากลบเฟส งานในเฟสนั้นจะย้ายเป็น "ยังไม่ระบุเฟส"',
                  'Deleted phase tasks become "Unassigned"'
                )}
              </span>
            )}
          </div>

          {customPhases.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-slate-400">
              {tr(
                lang,
                'ยังไม่ได้กำหนดเฟสสำหรับโปรเจ็คนี้ — สามารถเพิ่มเฟสแรกของคุณจากฟอร์มด้านบนได้เลย',
                'No phases defined yet — create your first custom phase above.'
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {customPhases.map((ph, idx) => {
                const isEditing = editingId === ph.id;
                return (
                  <div
                    key={ph.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <input
                            autoFocus
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            placeholder={tr(lang, 'ชื่อเฟส', 'Phase name')}
                            className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
                          />
                          <input
                            value={editShort}
                            onChange={(e) => setEditShort(e.target.value)}
                            placeholder={tr(lang, 'ชื่อย่อ', 'Short label')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
                          />
                        </div>
                        <input
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder={tr(lang, 'คำอธิบาย', 'Description')}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-50"
                          >
                            {tr(lang, 'ยกเลิก', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={!editLabel.trim()}
                            onClick={() => void saveEdit()}
                            className="theme-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                          >
                            <Check className="h-3 w-3" />
                            {tr(lang, 'บันทึก', 'Save')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-slate-500 border border-slate-200">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-bold text-slate-900">{ph.label}</span>
                              <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-[var(--theme-sidebar)] border border-slate-200">
                                {ph.shortLabel}
                              </span>
                            </div>
                            {ph.description && (
                              <div className="mt-0.5 truncate text-[11px] text-slate-500">
                                {ph.description}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {onUpdatePhases && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void movePhase(idx, -1)}
                                title={tr(lang, 'เลื่อนขึ้น', 'Move up')}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-900 disabled:opacity-25 transition"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === customPhases.length - 1}
                                onClick={() => void movePhase(idx, 1)}
                                title={tr(lang, 'เลื่อนลง', 'Move down')}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-900 disabled:opacity-25 transition"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(ph)}
                                title={tr(lang, 'แก้ไขชื่อเฟส', 'Edit phase')}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-[var(--theme-sidebar)] transition"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeletePhase(ph.id)}
                            title={tr(lang, 'ลบเฟสนี้', 'Delete phase')}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 transition"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-200 px-5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            {tr(lang, 'ปิด', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};
