import React, { useState } from 'react';
import {
  Database,
  Download,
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
import { PHASES, PROJECT_CATEGORIES } from '@shared/templates';
import { localizeCategory, localizePhase, tr } from '@shared/i18n';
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
  UpdateProjectInput,
} from '@shared/types';

interface CreateProjectModalProps {
  lang: AppLanguage;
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
      await onCreate(form, bootstrapData ?? undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl border border-slate-100">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#232B42]">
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4361EE] px-3.5 py-2 font-semibold text-white hover:bg-[#3451D1] disabled:opacity-50"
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">ชื่อโปรเจ็ค *</label>
              <input
                required
                placeholder="เช่น เปิดตัวสินค้าใหม่ Q3, ปรับปรุงระบบภายใน, จัดงานสัมมนาประจำปี"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-sm text-slate-800 focus:border-[#4361EE] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">รหัสโปรเจ็ค</label>
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-sm text-slate-800 focus:border-[#4361EE] focus:bg-white focus:outline-none"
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
                        ? 'border-[#4F81FF] bg-[#EEF3FF]'
                        : 'border-slate-200 bg-[#F8FAFF] hover:border-blue-200'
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
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800 focus:border-[#4361EE] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">ลูกค้า / หน่วยงาน / แผนก</label>
              <input
                value={form.clientName}
                onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                placeholder="ชื่อบริษัท ลูกค้า หรือทีมภายใน"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">เป้าหมายวันแล้วเสร็จ</label>
              <input
                type="date"
                value={form.targetGoLive}
                onChange={(e) => setForm({ ...form, targetGoLive: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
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
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-2xl border border-blue-200 bg-[#EEF2FF] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.applyTemplate}
              onChange={(e) => setForm({ ...form, applyTemplate: e.target.checked })}
              className="h-4 w-4 accent-[#4361EE]"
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4361EE] px-5 py-2 font-semibold text-white hover:bg-[#3451D1] disabled:opacity-50"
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
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl border border-slate-100">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#232B42]">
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
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">รหัส</label>
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-600">ประเภทโปรเจ็ค</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as ProjectCategory })}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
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
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">ลูกค้า / หน่วยงาน / แผนก</label>
              <input
                value={form.clientName}
                onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">เป้าหมายวันแล้วเสร็จ</label>
              <input
                type="date"
                value={form.targetGoLive}
                onChange={(e) => setForm({ ...form, targetGoLive: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                เครื่องมือ / ทีมงาน / ทรัพยากรหลัก
              </label>
              <input
                value={form.techStack}
                onChange={(e) => setForm({ ...form, techStack: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 text-slate-800"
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4361EE] px-4 py-2 font-semibold text-white hover:bg-[#3451D1]"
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
  onClose: () => void;
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
  onDatabaseRestored: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  lang,
  settings,
  dbPath,
  onClose,
  onSave,
  onDatabaseRestored,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [message, setMessage] = useState<string | null>(null);
  const [detectingModels, setDetectingModels] = useState(false);
  const [liveGeminiModels, setLiveGeminiModels] = useState<string[]>([]);

  const handleDetectModels = async () => {
    if (!form.geminiApiKey.trim() || detectingModels) return;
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

  const handleBackup = async () => {
    const res = await window.voxpilot.db.backup();
    if (res.saved) {
      setMessage(`สำรองฐานข้อมูล SQLite ไปที่: ${res.filePath}`);
    }
  };

  const handleRestore = async () => {
    const res = await window.voxpilot.db.restore();
    if (res.restored) {
      await onDatabaseRestored();
      setMessage('กู้คืนฐานข้อมูล SQLite เรียบร้อยแล้ว');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl border border-slate-100">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#3B5BDB]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#232B42]">
                {tr(lang, 'ตั้งค่าภาษา, AI API & ฐานข้อมูล SQLite', 'Language, AI API & SQLite Settings')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'API Key และข้อมูลทั้งหมดถูกเก็บไว้ในเครื่องของคุณเท่านั้น (Local SQLite)',
                  'All settings, API keys, and project data are stored locally in SQLite'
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

        <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
          {/* Display Language Selector */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 font-bold text-slate-700">
              <Globe className="h-3.5 w-3.5 text-[#232B42]" />
              {tr(lang, 'ภาษาการแสดงผล (Display Language)', 'Display Language')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, language: 'th' })}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  form.language === 'th'
                    ? 'border-[#4F81FF] bg-[#EEF3FF]'
                    : 'border-slate-200 bg-[#F8FAFF] hover:border-blue-200'
                }`}
              >
                <div className="font-bold text-slate-800">ภาษาไทย (TH)</div>
                <div className="text-[10px] text-slate-500">เมนูและป้ายกำกับภาษาไทย</div>
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, language: 'en' })}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  form.language === 'en'
                    ? 'border-[#4F81FF] bg-[#EEF3FF]'
                    : 'border-slate-200 bg-[#F8FAFF] hover:border-blue-200'
                }`}
              >
                <div className="font-bold text-slate-800">English (EN)</div>
                <div className="text-[10px] text-slate-500">English interface labels</div>
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-bold text-slate-700">
              {tr(lang, 'ผู้ให้บริการ AI (AI Provider)', 'AI Provider')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'demo', label: 'Offline Advisor', desc: 'ใช้ได้ทันทีไม่ต้องใส่ Key' },
                  { id: 'gemini', label: 'Google Gemini', desc: 'Gemini API Key' },
                  { id: 'openai', label: 'OpenAI / Compat', desc: 'OpenAI / Ollama / Router' },
                ] as Array<{ id: AiProvider; label: string; desc: string }>
              ).map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setForm({ ...form, aiProvider: opt.id })}
                  className={`rounded-2xl border p-3 text-left transition ${
                    form.aiProvider === opt.id
                      ? 'border-[#4361EE] bg-[#EEF2FF]'
                      : 'border-slate-200 bg-[#F8FAFF] hover:border-blue-200'
                  }`}
                >
                  <div className="font-bold text-slate-800">{opt.label}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {form.aiProvider === 'gemini' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#F8FAFF] p-4">
              <div>
                <label className="mb-1 block font-semibold text-slate-600">Google Gemini API Key</label>
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={form.geminiApiKey}
                  onChange={(e) => setForm({ ...form, geminiApiKey: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 focus:border-[#4361EE] focus:outline-none"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="font-semibold text-slate-600">
                    {tr(lang, 'ชื่อโมเดล Gemini (แนะนำ: gemini-4-neon)', 'Gemini Model (Recommended: gemini-4-neon)')}
                  </label>
                  <button
                    type="button"
                    disabled={!form.geminiApiKey.trim() || detectingModels}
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
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#F8FAFF] p-4">
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  OpenAI / Compatible API Key
                </label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={form.openaiApiKey}
                  onChange={(e) => setForm({ ...form, openaiApiKey: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 focus:border-[#4361EE] focus:outline-none"
                />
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
              className="theme-btn-primary rounded-full px-5 py-2 font-semibold shadow-xs"
            >
              {tr(lang, 'บันทึกการตั้งค่า AI', 'Save AI Settings')}
            </button>
          </div>
        </form>

        {/* Local SQLite Section */}
        <div className="mt-5 border-t border-slate-100 pt-4 text-xs">
          <div className="mb-2 flex items-center gap-2 font-bold text-slate-700">
            <Database className="h-4 w-4 text-emerald-500" />
            ฐานข้อมูล SQLite ในเครื่อง
          </div>
          <div className="mb-3 break-all rounded-xl border border-slate-200 bg-[#F8FAFF] p-2.5 font-mono text-[11px] text-slate-500">
            {dbPath}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleBackup()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#3B5BDB]"
            >
              <Download className="h-3.5 w-3.5 text-[#4361EE]" />
              สำรองไฟล์ .sqlite
            </button>
            <button
              type="button"
              onClick={() => void handleRestore()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFF] px-3 py-2 font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-700"
            >
              <Upload className="h-3.5 w-3.5 text-amber-500" />
              กู้คืนจากไฟล์ .sqlite
            </button>
          </div>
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
  onDeletePhase: (phaseId: string) => Promise<void>;
}

export const ManagePhasesModal: React.FC<ManagePhasesModalProps> = ({
  lang,
  customPhases,
  onClose,
  onAddPhase,
  onDeletePhase,
}) => {
  const [name, setName] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#3B5BDB]">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#232B42]">
                {tr(lang, 'จัดการเฟสโปรเจ็ค (Phases)', 'Manage Project Phases')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'เพิ่มเฟสใหม่ตามกระบวนการทำงานของคุณ เพื่อใช้จัดหมวดหมู่ Task และ Gantt Chart',
                  'Create custom phases to organize tasks across Kanban, Roadmap, and Gantt Chart'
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

        {/* Add New Custom Phase Form */}
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="mb-5 space-y-3 rounded-2xl border border-blue-100 bg-[#F4F7FE] p-4 text-xs"
        >
          <div className="font-bold text-[#3B5BDB]">+ เพิ่มเฟสใหม่</div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">ชื่อเฟส *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น จัดซื้ออุปกรณ์, Training & Handover, Billing"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#4361EE] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">ชื่อย่อ (แสดงบนป้าย)</label>
              <input
                value={shortLabel}
                onChange={(e) => setShortLabel(e.target.value)}
                placeholder="เช่น Training"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#4361EE] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-600">คำอธิบาย (ไม่บังคับ)</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="อธิบายขอบเขตงานในเฟสนี้สั้นๆ..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#4361EE] focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4361EE] px-4 py-2 font-semibold text-white hover:bg-[#3451D1] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'กำลังบันทึก...' : 'เพิ่มเฟสนี้'}
            </button>
          </div>
        </form>

        {/* Custom Phases List */}
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-700">
              เฟสที่เพิ่มเอง ({customPhases.length})
            </span>
            {customPhases.length > 0 && (
              <span className="text-[11px] text-slate-400">
                หากลบเฟส งานในเฟสนั้นจะย้ายไปที่ &quot;อื่นๆ&quot;
              </span>
            )}
          </div>

          {customPhases.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8FAFF] p-3.5 text-center text-slate-400">
              ยังไม่มีเฟสที่เพิ่มเอง สามารถสร้างจากฟอร์มด้านบนได้เลย
            </div>
          ) : (
            <div className="space-y-1.5">
              {customPhases.map((ph) => (
                <div
                  key={ph.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFF] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-bold text-slate-800">{ph.label}</span>
                      <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#3B5BDB]">
                        {ph.shortLabel}
                      </span>
                    </div>
                    {ph.description && (
                      <div className="mt-0.5 truncate text-[11px] text-slate-500">
                        {ph.description}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeletePhase(ph.id)}
                    title="ลบเฟสนี้"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 transition"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Built-in Phases Reference */}
        <div className="mt-5 border-t border-slate-100 pt-4 text-xs">
          <div className="mb-2 font-bold text-slate-500">
            {tr(lang, `เฟสมาตรฐานของระบบ (${PHASES.length})`, `Built-in Phases (${PHASES.length})`)}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PHASES.map((rawPh) => {
              const ph = localizePhase(rawPh, lang);
              return (
                <span
                  key={ph.id}
                  title={ph.description}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                >
                  {ph.label}
                </span>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
};
