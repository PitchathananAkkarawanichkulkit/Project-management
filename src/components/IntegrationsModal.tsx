import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CalendarPlus,
  Check,
  Copy,
  Download,
  Loader2,
  Save,
  Send,
  X,
} from 'lucide-react';
import {
  buildProjectDigestText,
  buildProjectIcs,
} from '@shared/integrations';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  ProjectDetailBundle,
  WebhookPlatform,
} from '@shared/types';

export function downloadProjectIcsFile(bundle: ProjectDetailBundle): number {
  const { ics, fileName, eventCount } = buildProjectIcs(bundle);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return eventCount;
}

interface IntegrationsModalProps {
  lang: AppLanguage;
  bundle: ProjectDetailBundle;
  onClose: () => void;
  onSaveWebhook: (webhookUrl: string, platform: WebhookPlatform) => Promise<void>;
  onExportedIcs?: (eventCount: number) => void;
}

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({
  lang,
  bundle,
  onClose,
  onSaveWebhook,
  onExportedIcs,
}) => {
  const { project } = bundle;
  const [webhookUrl, setWebhookUrl] = useState(project.webhookUrl ?? '');
  const [platform, setPlatform] = useState<WebhookPlatform>(project.webhookPlatform ?? 'teams');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const digestText = useMemo(() => buildProjectDigestText(bundle), [bundle]);
  const icsPreview = useMemo(() => buildProjectIcs(bundle), [bundle]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveWebhook(webhookUrl.trim(), platform);
      setFeedback({
        kind: 'ok',
        text: tr(lang, 'บันทึกการตั้งค่า Webhook เรียบร้อยแล้ว', 'Webhook settings saved'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSendDigest = async () => {
    const cleanUrl = webhookUrl.trim();
    if (!cleanUrl) {
      setFeedback({
        kind: 'err',
        text: tr(lang, 'กรุณากรอก Webhook URL ก่อนส่งแจ้งเตือน', 'Please enter a Webhook URL first'),
      });
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      await onSaveWebhook(cleanUrl, platform);
      const res = await window.voxpilot.integrations.sendWebhook({
        webhookUrl: cleanUrl,
        platform,
        title: `${project.name} (${project.code}) — Project Digest`,
        text: digestText,
      });
      if (res.ok) {
        setFeedback({
          kind: 'ok',
          text: tr(
            lang,
            'ส่งสรุปสถานะเข้ากลุ่มแชททีมสำเร็จแล้ว!',
            'Project status digest sent to team chat!'
          ),
        });
      } else {
        setFeedback({
          kind: 'err',
          text: res.error || tr(lang, 'ส่งไม่สำเร็จ กรุณาตรวจสอบ Webhook URL', 'Failed to send webhook'),
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleCopyDigest = async () => {
    try {
      await navigator.clipboard.writeText(digestText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadIcs = () => {
    const count = downloadProjectIcsFile(bundle);
    onExportedIcs?.(count);
    setFeedback({
      kind: 'ok',
      text: tr(
        lang,
        `ดาวน์โหลดไฟล์ปฏิทิน .ics เรียบร้อยแล้ว (${count} กิจกรรม) — นำเข้า Google Calendar / Outlook ได้ทันที`,
        `Downloaded .ics calendar (${count} events) — ready to import into Google Calendar / Outlook`
      ),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--theme-panel)] text-[var(--theme-sidebar)]">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#232240]">
                {tr(
                  lang,
                  'การเชื่อมต่อ & แจ้งเตือนทีม (Chat Webhook & Calendar .ics)',
                  'Integrations & Team Notifications'
                )}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'ส่งสรุปงานเข้า MS Teams / Slack / Discord / LINE และส่งออกกำหนดส่งเข้าปฏิทิน Google / Outlook',
                  'Send digests to MS Teams / Slack / Discord / LINE and export schedules to Google Calendar / Outlook'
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

        {/* Section 1: Calendar .ics Export */}
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CalendarPlus className="mt-0.5 h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <div className="font-bold text-emerald-900">
                  {tr(lang, 'ส่งออกปฏิทินโปรเจ็ค (.ics)', 'Export Project Calendar (.ics)')}
                </div>
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  {tr(
                    lang,
                    `รวมกำหนดส่งงาน, ช่วงเวลา, Milestone และวันเป้าหมายแล้วเสร็จ (${icsPreview.eventCount} รายการ) รองรับ Google Calendar, Outlook และ Apple Calendar`,
                    `Includes task schedules, milestones, and target delivery date (${icsPreview.eventCount} events) for Google Calendar, Outlook & Apple Calendar`
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 shadow-xs transition"
            >
              <Download className="h-3.5 w-3.5" />
              {tr(lang, 'ดาวน์โหลด .ics', 'Download .ics')}
            </button>
          </div>
        </div>

        {/* Section 2: Team Chat Webhook */}
        <div className="space-y-3 rounded-2xl border border-[#ECEAF6] bg-[#FAF9FF] p-4 text-xs">
          <div className="font-bold text-[#232240]">
            {tr(
              lang,
              'แจ้งเตือนเข้ากลุ่มแชททีมอัตโนมัติ (Incoming Webhook)',
              'Team Chat Incoming Webhook'
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'แพลตฟอร์มแชท', 'Chat Platform')}
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as WebhookPlatform)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="teams">Microsoft Teams</option>
                <option value="slack">Slack</option>
                <option value="discord">Discord</option>
                <option value="generic">LINE / Custom JSON Webhook</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-600">
                Webhook URL
              </label>
              <input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/... หรือ Teams / Discord Webhook URL"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-sidebar)] focus:outline-none"
              />
            </div>
          </div>

          {/* Live Digest Preview */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-semibold text-slate-600">
                {tr(lang, 'ตัวอย่างข้อความสรุปที่จะส่งเข้าแชท:', 'Status Digest Preview:')}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyDigest()}
                className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 border border-slate-200 hover:border-[var(--theme-sidebar)]"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copied ? tr(lang, 'คัดลอกแล้ว!', 'Copied!') : tr(lang, 'คัดลอกข้อความ', 'Copy Digest')}
              </button>
            </div>
            <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#ECEAF6] bg-white p-3 font-sans text-[11px] leading-relaxed text-slate-700">
              {digestText}
            </pre>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[var(--theme-sidebar)]"
            >
              <Save className="h-3.5 w-3.5" />
              {tr(lang, 'บันทึก Webhook', 'Save URL')}
            </button>
            <button
              type="button"
              disabled={sending || !webhookUrl.trim()}
              onClick={() => void handleSendDigest()}
              className="theme-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {sending
                ? tr(lang, 'กำลังส่ง...', 'Sending...')
                : tr(lang, 'ส่งสรุปเข้าแชททีมทันที', 'Send Digest Now')}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              feedback.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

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
