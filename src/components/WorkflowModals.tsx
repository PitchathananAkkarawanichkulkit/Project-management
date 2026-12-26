import React, { useState } from 'react';
import {
  BookmarkPlus,
  Keyboard,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { DEFAULT_AUTOMATION_RULES } from '@shared/automation';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  AutomationRule,
  CustomFieldDefinition,
  CustomFieldType,
  ProjectTemplate,
} from '@shared/types';

// ============================================================
// 1. MANAGE CUSTOM FIELDS MODAL
// ============================================================
interface ManageCustomFieldsModalProps {
  lang: AppLanguage;
  fields: CustomFieldDefinition[];
  onClose: () => void;
  onSave: (nextFields: CustomFieldDefinition[]) => Promise<void>;
}

export const ManageCustomFieldsModal: React.FC<ManageCustomFieldsModalProps> = ({
  lang,
  fields,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<CustomFieldType>('text');
  const [unit, setUnit] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [saving, setSaving] = useState(false);

  const addField = async (def: Omit<CustomFieldDefinition, 'id'>) => {
    setSaving(true);
    try {
      const id = `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      await onSave([...fields, { ...def, id }]);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    const options =
      type === 'select'
        ? optionsText
            .split(/[,;\n]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    await addField({
      name: name.trim(),
      type,
      unit: type === 'number' && unit.trim() ? unit.trim() : undefined,
      options,
    });
    setName('');
    setUnit('');
    setOptionsText('');
  };

  const presets: Array<{ label: string; def: Omit<CustomFieldDefinition, 'id'> }> = [
    { label: tr(lang, '+ งบประมาณ (บาท)', '+ Budget (THB)'), def: { name: 'งบประมาณ', type: 'number', unit: 'บาท' } },
    { label: tr(lang, '+ ความคืบหน้า (%)', '+ Progress (%)'), def: { name: 'ความคืบหน้า', type: 'number', unit: '%' } },
    {
      label: tr(lang, '+ แผนก / ทีม', '+ Department'),
      def: { name: 'แผนก', type: 'select', options: ['บริหาร', 'การตลาด', 'ออกแบบ', 'พัฒนา', 'ปฏิบัติการ'] },
    },
    { label: tr(lang, '+ ช่องทาง / ลิงก์อ้างอิง', '+ Channel / Link'), def: { name: 'ช่องทาง', type: 'text' } },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--theme-panel)] text-[var(--theme-sidebar)]">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#232240]">
                {tr(lang, 'ฟิลด์ข้อมูลกำหนดเอง (Custom Fields)', 'Custom Fields')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'เพิ่มคอลัมน์ข้อมูลเฉพาะโปรเจ็ค (ชนิดตัวเลขจะคำนวณผลรวมใต้แต่ละ Section ให้อัตโนมัติ)',
                  'Add project-specific columns (number fields auto-sum at the bottom of each section)'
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

        {/* 1-click presets */}
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400">
            {tr(lang, 'เพิ่มด่วน:', 'Quick presets:')}
          </span>
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={saving}
              onClick={() => void addField(p.def)}
              className="rounded-full border border-[#E6E2F5] bg-[#FAF9FF] px-2.5 py-1 text-[11px] font-semibold text-[var(--theme-sidebar)] hover:bg-[var(--theme-panel)] transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Add form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mb-5 space-y-3 rounded-2xl border border-[#E6E2F5] bg-[#FAF9FF] p-4 text-xs"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'ชื่อคอลัมน์ / ฟิลด์ *', 'Field Name *')}
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr(lang, 'เช่น งบประมาณ, ลูกค้า, ช่วงเวลา', 'e.g. Budget, Client, Channel')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'ชนิดข้อมูล', 'Field Type')}
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as CustomFieldType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="text">{tr(lang, 'ข้อความ (Text)', 'Text')}</option>
                <option value="number">{tr(lang, 'ตัวเลข (Number + Sum)', 'Number (Auto-Sum)')}</option>
                <option value="select">{tr(lang, 'ตัวเลือก (Dropdown)', 'Dropdown Select')}</option>
              </select>
            </div>
          </div>

          {type === 'number' && (
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'หน่วย (ไม่บังคับ)', 'Unit (optional)')}
              </label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={tr(lang, 'เช่น บาท, ชม., %', 'e.g. THB, hrs, %')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
              />
            </div>
          )}

          {type === 'select' && (
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'ตัวเลือกใน Dropdown (คั่นด้วยจุลภาค)', 'Dropdown Options (comma separated)')}
              </label>
              <input
                required
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder={tr(lang, 'เช่น สูงมาก, ปานกลาง, ต่ำ', 'e.g. Option A, Option B, Option C')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-semibold disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr(lang, 'เพิ่มฟิลด์นี้', 'Add Field')}
            </button>
          </div>
        </form>

        {/* Existing Fields */}
        <div className="space-y-2 text-xs">
          <div className="font-bold text-[#232240]">
            {tr(lang, `ฟิลด์ในโปรเจ็คนี้ (${fields.length})`, `Active Fields (${fields.length})`)}
          </div>
          {fields.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-slate-400">
              {tr(lang, 'ยังไม่มีฟิลด์กำหนดเอง', 'No custom fields yet')}
            </div>
          ) : (
            <div className="space-y-1.5">
              {fields.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#ECEAF6] bg-[#FAF9FF] px-3.5 py-2.5"
                >
                  <div>
                    <span className="font-bold text-[#232240]">{f.name}</span>
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 border border-[#ECEAF6]">
                      {f.type}
                      {f.unit ? ` · ${f.unit}` : ''}
                    </span>
                    {f.options && f.options.length > 0 && (
                      <div className="mt-0.5 text-[10.5px] text-slate-400">
                        {f.options.join(' · ')}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSave(fields.filter((x) => x.id !== f.id))}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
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

// ============================================================
// 2. WORKFLOW AUTOMATION RULES MODAL
// ============================================================
interface WorkflowRulesModalProps {
  lang: AppLanguage;
  rules: AutomationRule[];
  onClose: () => void;
  onSave: (nextRules: AutomationRule[]) => Promise<void>;
}

export const WorkflowRulesModal: React.FC<WorkflowRulesModalProps> = ({
  lang,
  rules,
  onClose,
  onSave,
}) => {
  const effectiveRules = rules.length > 0 ? rules : DEFAULT_AUTOMATION_RULES;

  const toggleRule = async (ruleId: string) => {
    const next = effectiveRules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r
    );
    await onSave(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#232240]">
                {tr(lang, 'กฎทำงานอัตโนมัติ (Workflow Rules)', 'Workflow Automation Rules')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'เปิด/ปิดกฎเพื่อให้ระบบอัปเดตงานอัตโนมัติเมื่อเกิดเงื่อนไขที่กำหนด',
                  'Enable rules to automatically update tasks when triggers happen'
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

        <div className="space-y-2.5">
          {effectiveRules.map((rule) => (
            <div
              key={rule.id}
              className={`flex items-center justify-between gap-3 rounded-2xl border p-4 transition ${
                rule.enabled
                  ? 'border-amber-200 bg-amber-50/40'
                  : 'border-[#ECEAF6] bg-[#FAF9FF]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#232240]">{rule.name}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                  <span className="rounded bg-white px-2 py-0.5 font-mono border border-[#ECEAF6]">
                    IF: {rule.trigger}
                  </span>
                  <span>→</span>
                  <span className="rounded bg-white px-2 py-0.5 font-mono border border-[#ECEAF6]">
                    THEN: {rule.action}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleRule(rule.id)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  rule.enabled ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-all ${
                    rule.enabled ? 'left-5.5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="theme-btn-primary rounded-full px-5 py-2 text-xs font-semibold"
          >
            {tr(lang, 'เสร็จสิ้น', 'Done')}
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 3. SAVE PROJECT AS TEMPLATE MODAL
// ============================================================
interface SaveTemplateModalProps {
  lang: AppLanguage;
  projectName: string;
  savedTemplates: ProjectTemplate[];
  onClose: () => void;
  onSaveTemplate: (name: string, description: string) => Promise<void>;
  onDeleteTemplate: (templateId: string) => Promise<void>;
}

export const SaveTemplateModal: React.FC<SaveTemplateModalProps> = ({
  lang,
  projectName,
  savedTemplates,
  onClose,
  onSaveTemplate,
  onDeleteTemplate,
}) => {
  const [name, setName] = useState(`${projectName} Template`);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSaveTemplate(name.trim(), description.trim());
      setName('');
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
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--theme-panel)] text-[var(--theme-sidebar)]">
              <BookmarkPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#232240]">
                {tr(lang, 'แม่แบบโปรเจ็ค (Project Templates)', 'Project Templates')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'บันทึกเฟส งานทั้งหมด Sub-tasks ฟิลด์กำหนดเอง และกฎอัตโนมัติไว้ใช้ซ้ำในโปรเจ็คหน้า',
                  'Save phases, tasks, sub-tasks, custom fields, and rules for reuse'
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

        <form
          onSubmit={(e) => void handleSave(e)}
          className="mb-5 space-y-3 rounded-2xl border border-[#E6E2F5] bg-[#FAF9FF] p-4 text-xs"
        >
          <div className="font-bold text-[var(--theme-sidebar)]">
            {tr(lang, 'บันทึกโปรเจ็คปัจจุบันเป็นแม่แบบ', 'Save Current Project as Template')}
          </div>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr(lang, 'ชื่อแม่แบบ เช่น แผนเปิดตัวสินค้ามาตรฐาน', 'Template name...')}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr(lang, 'คำอธิบายสั้นๆ (ไม่บังคับ)', 'Short description (optional)')}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-semibold disabled:opacity-40"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {saving
                ? tr(lang, 'กำลังบันทึก...', 'Saving...')
                : tr(lang, 'บันทึกเป็นแม่แบบ', 'Save Template')}
            </button>
          </div>
        </form>

        <div className="space-y-2 text-xs">
          <div className="font-bold text-[#232240]">
            {tr(
              lang,
              `แม่แบบที่บันทึกไว้ (${savedTemplates.length})`,
              `Saved Templates (${savedTemplates.length})`
            )}
          </div>
          {savedTemplates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-slate-400">
              {tr(lang, 'ยังไม่มีแม่แบบที่บันทึกไว้', 'No saved templates yet')}
            </div>
          ) : (
            <div className="space-y-1.5">
              {savedTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#ECEAF6] bg-[#FAF9FF] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#232240] truncate">{tpl.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {tpl.customPhases.length} {tr(lang, 'เฟส', 'phases')} · {tpl.tasks.length}{' '}
                      {tr(lang, 'งาน', 'tasks')} · {tpl.customFields.length}{' '}
                      {tr(lang, 'ฟิลด์', 'fields')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteTemplate(tpl.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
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

// ============================================================
// 4. KEYBOARD SHORTCUTS HELP MODAL
// ============================================================
export const ShortcutsHelpModal: React.FC<{
  lang: AppLanguage;
  onClose: () => void;
}> = ({ lang, onClose }) => {
  const rows = [
    { key: '/', desc: tr(lang, 'โฟกัสช่องค้นหาทันที', 'Focus global search') },
    { key: 'N', desc: tr(lang, 'เปิดฟอร์มสร้างงานใหม่ (New Task)', 'Create new task') },
    { key: 'M', desc: tr(lang, 'ไปที่หน้า งานของฉัน (My Tasks)', 'Open My Tasks') },
    { key: 'I', desc: tr(lang, 'ไปที่กล่องแจ้งเตือน (Inbox)', 'Open Inbox') },
    { key: 'D', desc: tr(lang, 'ไปที่หน้าภาพรวม (Dashboard)', 'Open Dashboard') },
    { key: 'T', desc: tr(lang, 'ไปที่หน้าจัดการงาน (Tasks)', 'Open Tasks Workspace') },
    { key: '?', desc: tr(lang, 'เปิด/ปิดหน้าต่างคีย์ลัดนี้', 'Toggle shortcuts help') },
    { key: 'Esc', desc: tr(lang, 'ปิดแถบรายละเอียดหรือหน้าต่างที่เปิดอยู่', 'Close drawer or modal') },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-[var(--theme-sidebar)]" />
            <h2 className="text-base font-bold text-[#232240]">
              {tr(lang, 'คีย์ลัดคีย์บอร์ด (Keyboard Shortcuts)', 'Keyboard Shortcuts')}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-[#F2F0FA] text-xs">
          {rows.map((r) => (
            <div key={r.key} className="flex items-center justify-between py-2.5">
              <span className="text-slate-600">{r.desc}</span>
              <kbd className="rounded-lg border border-[#E2DFEE] bg-[#FAF9FF] px-2.5 py-1 font-mono text-[11px] font-bold text-[#232240]">
                {r.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
