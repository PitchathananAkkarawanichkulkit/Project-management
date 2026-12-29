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
  '#4F81FF',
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
        <div className="flex items-center gap-1.5 border-b border-[#E9EEFA] bg-[#F8FAFF] px-6 py-2.5">
          {(
            [
              { id: 'link', label: tr(lang, 'ลิงก์แชร์วง LAN / เว็บ', 'Share Link'), icon: Link2 },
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#4F81FF] text-white shadow-xs'
                    : 'text-slate-500 hover:bg-white hover:text-slate-900'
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
                  className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-left transition ${
                    accessMode === 'edit'
                      ? 'border-[#4F81FF] bg-[#EEF3FF]'
                      : 'border-[#E9EEFA] bg-white hover:border-[#4F81FF]/40'
                  }`}
                >
                  <ShieldCheck
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      accessMode === 'edit' ? 'text-[#4F81FF]' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <div className="font-bold text-slate-900">
                      {tr(lang, 'แก้ไขร่วมกัน (Collaborate)', 'Collaborate (Can Edit)')}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {tr(
                        lang,
                        'ทีมสามารถลากการ์ด อัปเดตสถานะ เพิ่มงานย่อย และซิงก์ข้อมูลพร้อมกันแบบเรียลไทม์',
                        'Teammates can drag cards, update statuses, add tasks & sync live.'
                      )}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setAccessMode('readonly')}
                  className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-left transition ${
                    accessMode === 'readonly'
                      ? 'border-[#9B72F8] bg-[#F4F0FF]'
                      : 'border-[#E9EEFA] bg-white hover:border-[#9B72F8]/40'
                  }`}
                >
                  <Eye
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      accessMode === 'readonly' ? 'text-[#9B72F8]' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <div className="font-bold text-slate-900">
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
                  className="h-3.5 w-3.5 accent-[#4F81FF]"
                />
                {tr(
                  lang,
                  `ลิงก์ตรงเข้าโปรเจ็ค "${project.name}" และหน้านี้ทันที`,
                  `Deep-link directly to "${project.name}" and current tab`
                )}
              </label>

              {/* Primary LAN / Wi-Fi Share Card */}
              <div className="rounded-2xl border border-[#DCE6FF] bg-[#F5F8FF] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                    <Wifi className="h-4 w-4 text-[#4F81FF]" />
                    {tr(lang, 'ลิงก์แชร์สำหรับทีมในวง Wi-Fi / LAN เดียวกัน', 'Office Wi-Fi / LAN Team Link')}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#18A57E] border border-[#CBEFE2]">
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
                    className="flex-1 rounded-xl border border-[#DCE6FF] bg-white px-3 py-2 font-mono text-[11.5px] text-slate-900 focus:border-[#4F81FF] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void copyText(primaryShareUrl, 'lan')}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#4F81FF] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#3B6DF0] transition"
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

                {shareInfo && shareInfo.networkUrls.length > 1 && (
                  <div className="pt-1 text-[11px] text-slate-500">
                    <span className="font-semibold">{tr(lang, 'IP อื่นบนเครื่องนี้:', 'Other LAN URLs:')}</span>{' '}
                    {shareInfo.networkUrls.slice(1).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => void copyText(buildUrl(u), u)}
                        className="ml-1.5 rounded-full bg-white px-2 py-0.5 font-mono text-[10.5px] text-[#4F81FF] border border-[#E5ECFA] hover:border-[#4F81FF]"
                      >
                        {copiedKey === u ? tr(lang, 'คัดลอกแล้ว!', 'Copied!') : u}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Local URL */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9EEFA] bg-white px-4 py-2.5">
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
                  className="shrink-0 rounded-full border border-[#E5ECFA] bg-[#F8FAFF] px-3 py-1 text-[11px] font-semibold text-[#4F81FF] hover:bg-[#4F81FF] hover:text-white transition"
                >
                  {copiedKey === 'local' ? tr(lang, 'คัดลอกแล้ว', 'Copied') : tr(lang, 'คัดลอก', 'Copy')}
                </button>
              </div>

              {/* Helpful Tips for Firewall & Internet Sharing */}
              <div className="rounded-2xl border border-[#E9EEFA] bg-[#FAFBFF] p-3.5 text-[11px] text-slate-500 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <Globe className="h-3.5 w-3.5 text-[#4F81FF]" />
                  {tr(lang, 'คำแนะนำเพิ่มเติมสำหรับการแชร์กับทีม', 'Team Sharing Tips')}
                </div>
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
                  <code className="rounded bg-[#EEF3FF] px-1.5 py-0.5 text-[#3B6DF0]">
                    cloudflared tunnel --url http://localhost:3000
                  </code>{' '}
                  {tr(lang, 'หรือ deploy ด้วย Dockerfile ที่มีให้ในโปรเจ็คได้ทันที', 'or deploy using the included Dockerfile.')}
                </p>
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
                  className="rounded-2xl border border-[#E5ECFA] bg-[#F8FAFF] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <UserPlus className="h-4 w-4 text-[#4F81FF]" />
                    {tr(lang, 'เพิ่มสมาชิกเข้าทีมโปรเจ็คนี้', 'Add Team Member')}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      required
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      placeholder={tr(lang, 'ชื่อสมาชิก * เช่น สมชาย', 'Name * e.g. Alex')}
                      className="rounded-xl border border-[#E5ECFA] bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#4F81FF] focus:outline-none"
                    />
                    <input
                      value={memberRole}
                      onChange={(e) => setMemberRole(e.target.value)}
                      placeholder={tr(lang, 'บทบาท เช่น PM / Designer', 'Role e.g. PM / Dev')}
                      className="rounded-xl border border-[#E5ECFA] bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#4F81FF] focus:outline-none"
                    />
                    <input
                      value={memberContact}
                      onChange={(e) => setMemberContact(e.target.value)}
                      placeholder={tr(lang, 'อีเมล / LINE (ไม่บังคับ)', 'Email / Contact (optional)')}
                      className="rounded-xl border border-[#E5ECFA] bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#4F81FF] focus:outline-none"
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
                      className="inline-flex items-center gap-1 rounded-full bg-[#4F81FF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3B6DF0] disabled:opacity-40"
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
                      className="inline-flex items-center gap-1 rounded-full border border-[#DCE6FF] bg-[#F5F8FF] px-2.5 py-1 text-[11px] font-semibold text-[#4F81FF] hover:bg-[#4F81FF] hover:text-white transition"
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
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[#E9EEFA] bg-white p-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs"
                            style={{ backgroundColor: m.color || '#4F81FF' }}
                          >
                            {m.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-bold text-slate-900">
                                {m.name}
                              </span>
                              {m.role && (
                                <span className="rounded-full bg-[#EEF3FF] px-2 py-0.5 text-[10px] font-semibold text-[#4F81FF]">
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
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#4F81FF] px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#3B6DF0] transition"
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
              <pre className="whitespace-pre-wrap rounded-2xl border border-[#DCE6FF] bg-[#F7F9FE] p-4 font-sans text-xs leading-relaxed text-slate-900">
                {summaryText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
