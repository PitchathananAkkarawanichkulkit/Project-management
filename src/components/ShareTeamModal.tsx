import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  MessageSquareShare,
  Radio,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  ProjectDetailBundle,
  ShareInfo,
  TeamMember,
} from '@shared/types';

const AVATAR_COLORS = [
  'var(--theme-accent)',
  '#34D399',
  '#FF8A5B',
  '#9B72F8',
  '#FBBF24',
  '#F472B6',
  '#2DD4BF',
];

interface ShareTeamModalProps {
  lang: AppLanguage;
  bundle: ProjectDetailBundle;
  activeTab: string;
  onlineCount: number;
  isReadOnly: boolean;
  onClose: () => void;
  onUpdateTeamMembers: (members: TeamMember[]) => Promise<void>;
}

export const ShareTeamModal: React.FC<ShareTeamModalProps> = ({
  lang,
  bundle,
  activeTab,
  onlineCount,
  isReadOnly,
  onClose,
  onUpdateTeamMembers,
}) => {
  const { project, tasks } = bundle;
  const [modalTab, setModalTab] = useState<'link' | 'members' | 'summary'>('link');
  const [shareInfo, setShareInfo] = useState<ShareInfo | null>(null);
  const [accessMode, setAccessMode] = useState<'edit' | 'readonly'>('edit');
  const [deepLinkCurrent, setDeepLinkCurrent] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Team member form
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState('');
  const [memberContact, setMemberContact] = useState('');
  const [savingMembers, setSavingMembers] = useState(false);

  useEffect(() => {
    void window.voxpilot.share
      .getInfo()
      .then((info) => setShareInfo(info))
      .catch(() =>
        setShareInfo({
          isWebMode: true,
          localUrl: window.location.origin,
          networkUrls: [],
          onlineCount,
        })
      );
  }, [onlineCount]);

  const buildUrl = (baseUrl: string) => {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (deepLinkCurrent) {
      params.set('project', project.id);
      if (activeTab && activeTab !== 'overview') params.set('tab', activeTab);
    }
    if (accessMode === 'readonly') {
      params.set('mode', 'readonly');
    }
    const qs = params.toString();
    return qs ? `${cleanBase}/?${qs}` : cleanBase;
  };

  const primaryLanBase = shareInfo?.networkUrls[0] || shareInfo?.localUrl || window.location.origin;
  const primaryShareUrl = buildUrl(primaryLanBase);
  const localShareUrl = buildUrl(shareInfo?.localUrl || window.location.origin);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  // Detect task owners not yet in team roster for 1-click import
  const suggestedOwners = useMemo(() => {
    const existingNames = new Set(
      (project.teamMembers ?? []).map((m) => m.name.trim().toLowerCase())
    );
    const found = new Map<string, string>();
    for (const t of tasks) {
      for (const candidate of [t.owner, t.assignee, ...(t.subtasks ?? []).map((s) => s.owner)]) {
        const clean = (candidate || '').trim();
        if (clean && !existingNames.has(clean.toLowerCase()) && !found.has(clean.toLowerCase())) {
          found.set(clean.toLowerCase(), clean);
        }
      }
    }
    return Array.from(found.values()).slice(0, 6);
  }, [project.teamMembers, tasks]);

  const handleAddMember = async (nameRaw?: string) => {
    const name = (nameRaw ?? memberName).trim();
    if (!name || savingMembers || isReadOnly) return;
    setSavingMembers(true);
    try {
      const current = project.teamMembers ?? [];
      const next: TeamMember[] = [
        ...current,
        {
          id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          name,
          role: nameRaw ? '' : memberRole.trim(),
          contact: nameRaw ? '' : memberContact.trim(),
          color: AVATAR_COLORS[current.length % AVATAR_COLORS.length],
        },
      ];
      await onUpdateTeamMembers(next);
      if (!nameRaw) {
        setMemberName('');
        setMemberRole('');
        setMemberContact('');
      }
    } finally {
      setSavingMembers(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (savingMembers || isReadOnly) return;
    setSavingMembers(true);
    try {
      const next = (project.teamMembers ?? []).filter((m) => m.id !== memberId);
      await onUpdateTeamMembers(next);
    } finally {
      setSavingMembers(false);
    }
  };

  // Pre-formatted chat summary for LINE / MS Teams / Slack
  const summaryText = useMemo(() => {
    const s = project.stats;
    const overdueTasks = tasks
      .filter((t) => t.status !== 'done' && (daysUntilDate(t.dueDate) ?? 0) < 0)
      .slice(0, 3);
    const holdTasks = tasks.filter((t) => t.status === 'hold').slice(0, 3);
    const lines = [
      `📊 ${tr(lang, 'อัปเดตสถานะโปรเจ็ค', 'Project Status Update')}: ${project.name} (${project.code})`,
      `• ${tr(lang, 'ความคืบหน้ารวม', 'Overall Progress')}: ${s.progressPercent}% (${s.doneTasks}/${s.totalTasks} ${tr(lang, 'งาน', 'tasks')})`,
      `• ${tr(lang, 'กำลังทำ', 'In Progress')}: ${s.inProgressTasks} | Pending: ${s.pendingTasks} | Hold: ${s.holdTasks} | ${tr(lang, 'เลยกำหนด', 'Overdue')}: ${s.overdueTasks}`,
      `• Health Score: ${s.healthScore}/100${project.targetGoLive ? ` | ${tr(lang, 'เป้าหมาย', 'Target')}: ${project.targetGoLive}` : ''}`,
    ];
    if (overdueTasks.length > 0) {
      lines.push('');
      lines.push(`⚠️ ${tr(lang, 'งานเลยกำหนด', 'Overdue Tasks')}:`);
      for (const t of overdueTasks) {
        lines.push(`  - ${t.title}${t.owner ? ` (${t.owner})` : ''} [${t.dueDate}]`);
      }
    }
    if (holdTasks.length > 0) {
      lines.push('');
      lines.push(`⏸️ ${tr(lang, 'งานสถานะ Hold', 'On Hold')}:`);
      for (const t of holdTasks) {
        lines.push(`  - ${t.title}${t.owner ? ` (${t.owner})` : ''}`);
      }
    }
    lines.push('');
    lines.push(`🔗 ${tr(lang, 'เปิดดูบอร์ดโปรเจ็ค', 'Open Project Board')}: ${primaryShareUrl}`);
    return lines.join('\n');
  }, [project, tasks, lang, primaryShareUrl]);

  const members = project.teamMembers ?? [];
  const isCloudHost =
    typeof window !== 'undefined' &&
    !/^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
      window.location.hostname
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: 'var(--theme-sidebar)' }}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white shadow-xs"
            >
              <Users className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {tr(lang, 'แชร์โปรเจ็คกับทีม', 'Share with Team')}
              </h2>
              <p className="text-xs text-slate-400">
                {project.name} ({project.code}) ·{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-[#18A57E]">
                  <Radio className="h-3 w-3" />
                  {tr(lang, `ซิงก์เรียลไทม์ (ออนไลน์ ${onlineCount} คน)`, `Live Sync (${onlineCount} online)`)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="panze-icon-btn h-9 w-9"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          {(
            [
              {
                id: 'link',
                label: isCloudHost
                  ? tr(lang, 'ลิงก์แชร์ออนไลน์ (Cloud)', 'Cloud Share Link')
                  : tr(lang, 'ลิงก์แชร์วง LAN / เว็บ', 'Share Link'),
                icon: Link2,
              },
              {
                id: 'members',
                label: tr(lang, `สมาชิกทีม (${members.length})`, `Team Members (${members.length})`),
                icon: Users,
              },
              {
                id: 'summary',
                label: tr(lang, 'สรุปส่ง LINE / Teams', 'Copy Summary'),
                icon: MessageSquareShare,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = modalTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setModalTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'theme-btn-primary shadow-2xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {modalTab === 'link' && (
            <>
              {/* Access Permission Toggle */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setAccessMode('edit')}
                  className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-left transition ${
                    accessMode === 'edit'
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <ShieldCheck
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      accessMode === 'edit' ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {tr(lang, 'แก้ไขร่วมกัน (Collaborate)', 'Collaborate (Can Edit)')}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {tr(
                        lang,
                        'ทีมสามารถลากการ์ด อัปเดตสถานะ เพิ่มงานย่อย และซิงก์ข้อมูลพร้อมกันอัตโนมัติ',
                        'Teammates can drag cards, update statuses, add tasks & sync automatically.'
                      )}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setAccessMode('readonly')}
                  className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-left transition ${
                    accessMode === 'readonly'
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <Eye
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      accessMode === 'readonly' ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {tr(lang, 'ดูอย่างเดียว (Read-Only)', 'View Only (Read-Only)')}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {tr(
                        lang,
                        'เหมาะส่งผู้บริหารหรือลูกค้า ดู Dashboard/Gantt/ปฏิทินได้แต่ไม่สามารถแก้ไขข้อมูล',
                        'Safe link for executives or clients — blocks edits on UI and API.'
                      )}
                    </p>
                  </div>
                </button>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={deepLinkCurrent}
                  onChange={(e) => setDeepLinkCurrent(e.target.checked)}
                  className="h-3.5 w-3.5 accent-slate-900"
                />
                {tr(
                  lang,
                  `ลิงก์ตรงเข้าโปรเจ็ค "${project.name}" และหน้านี้ทันที`,
                  `Deep-link directly to "${project.name}" and current tab`
                )}
              </label>

              {/* Primary Share Card (Cloud 24/7 or Office LAN) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    {isCloudHost ? (
                      <Globe className="h-4 w-4 text-slate-700" />
                    ) : (
                      <Wifi className="h-4 w-4 text-slate-700" />
                    )}
                    {isCloudHost
                      ? tr(lang, 'ลิงก์แชร์ออนไลน์สำหรับทีม (Cloud 24/7)', 'Online Team Share Link (Cloud 24/7)')
                      : tr(lang, 'ลิงก์แชร์สำหรับทีมในวง Wi-Fi / LAN เดียวกัน', 'Office Wi-Fi / LAN Team Link')}
                  </span>
                  <span className="rounded-md bg-white px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 border border-emerald-200">
                    {accessMode === 'readonly'
                      ? tr(lang, 'โหมดดูอย่างเดียว', 'Read-Only')
                      : tr(lang, 'แก้ไขร่วมกันได้', 'Editable')}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={primaryShareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[11.5px] text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void copyText(primaryShareUrl, 'lan')}
                    className="theme-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold shadow-2xs transition"
                  >
                    {copiedKey === 'lan' ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {tr(lang, 'คัดลอกแล้ว', 'Copied!')}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        {tr(lang, 'คัดลอกลิงก์', 'Copy Link')}
                      </>
                    )}
                  </button>
                  <a
                    href={primaryShareUrl}
                    target="_blank"
                    rel="noreferrer"
                    title={tr(lang, 'เปิดในแท็บใหม่เพื่อทดสอบ', 'Open in new tab')}
                    className="panze-icon-btn h-9 w-9 shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                {!isCloudHost && shareInfo && shareInfo.networkUrls.length > 1 && (
                  <div className="pt-1 text-[11px] text-slate-500">
                    <span className="font-semibold">{tr(lang, 'IP อื่นบนเครื่องนี้:', 'Other LAN URLs:')}</span>{' '}
                    {shareInfo.networkUrls.slice(1).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => void copyText(buildUrl(u), u)}
                        className="ml-1.5 rounded-md bg-white px-2 py-0.5 font-mono text-[10.5px] text-slate-700 border border-slate-200 hover:border-slate-400"
                      >
                        {copiedKey === u ? tr(lang, 'คัดลอกแล้ว!', 'Copied!') : u}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Local URL (only shown when running locally, not on Cloud) */}
              {!isCloudHost && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-semibold text-slate-400">
                      {tr(lang, 'ลิงก์บนเครื่องนี้ (Localhost)', 'Local Machine URL')}
                    </div>
                    <div className="truncate font-mono text-[11.5px] text-slate-900">
                      {localShareUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(localShareUrl, 'local')}
                    className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white transition"
                  >
                    {copiedKey === 'local' ? tr(lang, 'คัดลอกแล้ว', 'Copied') : tr(lang, 'คัดลอก', 'Copy')}
                  </button>
                </div>
              )}

              {/* Context-Aware Sharing Tips */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-[11px] text-slate-600 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Globe className="h-3.5 w-3.5 text-slate-600" />
                  {tr(lang, 'คำแนะนำสำหรับการแชร์กับทีม', 'Team Sharing Guide')}
                </div>
                {isCloudHost ? (
                  <>
                    <p>
                      •{' '}
                      {tr(
                        lang,
                        'ทุกคนในทีมสามารถเปิดลิงก์ออนไลน์ด้านบนจากคอมพิวเตอร์หรือมือถือได้ตลอด 24 ชม. ข้อมูลเชื่อมต่อฐานข้อมูลกลางร่วมกันอัตโนมัติ',
                        'Team members can open the link above from any desktop or mobile browser 24/7 with shared cloud database sync.'
                      )}
                    </p>
                    <p>
                      •{' '}
                      {tr(
                        lang,
                        'หากต้องการจำกัดสิทธิ์ผู้ใช้งาน (Admin / Member / Viewer) สามารถสร้างบัญชีทีมได้จากปุ่ม Supabase DB ที่แถบด้านบน',
                        'Manage granular Admin / Member / Viewer accounts via the Supabase DB button in the top header.'
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      •{' '}
                      {tr(
                        lang,
                        'ทีมในออฟฟิศ/Wi-Fi เดียวกันเปิดลิงก์ด้านบนได้ทันที ข้อมูลจะซิงก์ให้เห็นพร้อมกันทุกเครื่องอัตโนมัติ (หากเข้าไม่ได้ ให้กด Allow Node.js ใน Windows Firewall)',
                        'Anyone on the same Wi-Fi/LAN can open the link above with automatic live sync (allow Node.js in Windows Firewall if prompted).'
                      )}
                    </p>
                    <p>
                      •{' '}
                      {tr(
                        lang,
                        'ต้องการแชร์ออกนอกออฟฟิศ (อินเทอร์เน็ต): สามารถรัน ',
                        'To share outside your LAN over the internet, run '
                      )}
                      <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-800">
                        cloudflared tunnel --url http://localhost:3000
                      </code>{' '}
                      {tr(lang, 'หรือใช้งานผ่านลิงก์ Cloud บน Vercel ได้ตลอด 24 ชม.', 'or use your 24/7 Vercel cloud deployment.')}
                    </p>
                  </>
                )}
              </div>
            </>
          )}

          {modalTab === 'members' && (
            <>
              {/* Add Member Form */}
              {!isReadOnly && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAddMember();
                  }}
                  className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <UserPlus className="h-4 w-4 text-[var(--theme-accent)]" />
                    {tr(lang, 'เพิ่มสมาชิกเข้าทีมโปรเจ็คนี้', 'Add Team Member')}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      required
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      placeholder={tr(lang, 'ชื่อสมาชิก * เช่น สมชาย', 'Name * e.g. Alex')}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-accent)] focus:outline-none"
                    />
                    <input
                      value={memberRole}
                      onChange={(e) => setMemberRole(e.target.value)}
                      placeholder={tr(lang, 'บทบาท เช่น PM / Designer', 'Role e.g. PM / Dev')}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-accent)] focus:outline-none"
                    />
                    <input
                      value={memberContact}
                      onChange={(e) => setMemberContact(e.target.value)}
                      placeholder={tr(lang, 'อีเมล / LINE (ไม่บังคับ)', 'Email / Contact (optional)')}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--theme-accent)] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      {tr(
                        lang,
                        'ชื่อสมาชิกทีมจะขึ้นเป็นตัวเลือกอัตโนมัติตอนกำหนด Owner ในงาน',
                        'Team members appear as quick Owner suggestions on tasks'
                      )}
                    </span>
                    <button
                      type="submit"
                      disabled={savingMembers || !memberName.trim()}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--theme-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--theme-sidebar)] disabled:opacity-40"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      {tr(lang, 'เพิ่มเข้าทีม', 'Add Member')}
                    </button>
                  </div>
                </form>
              )}

              {/* Quick Suggestions from existing Task Owners */}
              {!isReadOnly && suggestedOwners.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">
                    {tr(lang, 'พบชื่อจาก Owner ในงาน:', 'Detected from tasks:')}
                  </span>
                  {suggestedOwners.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => void handleAddMember(name)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DCE6FF] bg-[#F5F8FF] px-2.5 py-1 text-[11px] font-semibold text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white transition"
                    >
                      + {name}
                    </button>
                  ))}
                </div>
              )}

              {/* Members Roster List */}
              {members.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#DCE6FF] bg-[#FAFBFF] p-8 text-center text-xs text-slate-400">
                  {tr(
                    lang,
                    'ยังไม่มีรายชื่อสมาชิกทีมในโปรเจ็คนี้ เพิ่มสมาชิกด้านบนเพื่อแสดงบนแถบหัวและใช้เลือก Owner ได้เร็วขึ้น',
                    'No team members added yet. Add teammates above to show avatars and speed up Owner assignment.'
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {members.map((m) => {
                    const key = m.name.trim().toLowerCase();
                    const ownedCount = tasks.filter(
                      (t) =>
                        t.owner.trim().toLowerCase() === key ||
                        t.assignee.trim().toLowerCase() === key
                    ).length;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs"
                            style={{ backgroundColor: m.color || 'var(--theme-accent)' }}
                          >
                            {m.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-bold text-slate-900">
                                {m.name}
                              </span>
                              {m.role && (
                                <span className="rounded-full bg-[var(--theme-panel)] px-2 py-0.5 text-[10px] font-semibold text-[var(--theme-accent)]">
                                  {m.role}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {ownedCount} {tr(lang, 'งานที่รับผิดชอบ', 'assigned tasks')}
                              {m.contact ? ` · ${m.contact}` : ''}
                            </div>
                          </div>
                        </div>

                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveMember(m.id)}
                            title={tr(lang, 'ลบออกจากทีม', 'Remove member')}
                            className="rounded-full p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {modalTab === 'summary' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  {tr(lang, 'ข้อความสรุปพร้อมส่งเข้า LINE / Teams / Slack', 'Ready-to-paste Status Summary')}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(summaryText, 'summary')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--theme-accent)] px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[var(--theme-sidebar)] transition"
                >
                  {copiedKey === 'summary' ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {tr(lang, 'คัดลอกสรุปแล้ว!', 'Summary Copied!')}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {tr(lang, 'คัดลอกส่งแชท', 'Copy Summary')}
                    </>
                  )}
                </button>
              </div>
              <pre className="whitespace-pre-wrap rounded-2xl border border-[#DCE6FF] bg-[#F8FAFC] p-4 font-sans text-xs leading-relaxed text-slate-900">
                {summaryText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
