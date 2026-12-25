import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  Briefcase,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderKanban,
  FolderPlus,
  Globe,
  HeartPulse,
  Layers,
  LayoutGrid,
  ListTodo,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Share2,
  Trash2,
} from 'lucide-react';
import { daysUntilDate } from '@shared/advisor';
import {
  createCustomPhaseDefinition,
  getAllPhases,
  PROJECT_CATEGORIES,
} from '@shared/templates';
import { localizePhase, tr } from '@shared/i18n';
import type {
  AiActionType,
  AiResponseOutput,
  AlertItem,
  AppLanguage,
  AppSettings,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
  DocCategory,
  DocumentAnalysisPlan,
  DocumentItem,
  ImportedFilePayload,
  NextStepRecommendation,
  PhaseDefinition,
  ProjectDetailBundle,
  ProjectPhase,
  ProjectWithStats,
  TaskStatus,
  TeamMember,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
} from '@shared/types';
import { OverviewTab, type DashboardFocus } from './components/OverviewTab';
import { TasksTab } from './components/TasksTab';
import { DocumentsTab } from './components/DocumentsTab';
import { GuidelinesTab } from './components/GuidelinesTab';
import { AiCopilotTab } from './components/AiCopilotTab';
import { PortfolioTab } from './components/PortfolioTab';
import { ImportAnalyzeModal } from './components/ImportAnalyzeModal';
import { ShareTeamModal } from './components/ShareTeamModal';
import {
  CreateProjectModal,
  EditProjectModal,
  ManagePhasesModal,
  SettingsModal,
} from './components/Modals';

type ActiveTab =
  | 'overview'
  | 'tasks'
  | 'documents'
  | 'guidelines'
  | 'ai'
  | 'portfolio';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'th',
  aiProvider: 'demo',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  openaiBaseUrl: 'https://api.openai.com/v1',
};

export function App() {
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<ProjectDetailBundle | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (
        tab === 'overview' ||
        tab === 'tasks' ||
        tab === 'documents' ||
        tab === 'guidelines' ||
        tab === 'ai' ||
        tab === 'portfolio'
      ) {
        return tab;
      }
    } catch {
      // ignore
    }
    return 'overview';
  });
  const isReadOnly = (() => {
    try {
      return new URLSearchParams(window.location.search).get('mode') === 'readonly';
    } catch {
      return false;
    }
  })();
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [showShareModal, setShowShareModal] = useState(false);
  const [dashboardFocus, setDashboardFocus] = useState<DashboardFocus>('all');
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('pm_sidebar_expanded') === 'true';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('pm_sidebar_expanded', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [globalSearch, setGlobalSearch] = useState('');
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [openAddTaskOnTab, setOpenAddTaskOnTab] = useState(false);
  const [pendingAiDocCategory, setPendingAiDocCategory] = useState<DocCategory | null>(null);
  const [showAlertsPopover, setShowAlertsPopover] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [globalToast, setGlobalToast] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [dbPath, setDbPath] = useState<string>('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showManagePhasesModal, setShowManagePhasesModal] = useState(false);
  const [docToAnalyze, setDocToAnalyze] = useState<DocumentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const flashToast = (msg: string) => {
    setGlobalToast(msg);
    setTimeout(() => setGlobalToast(null), 3000);
  };

  const loadAll = useCallback(async (preferredProjectId?: string | null) => {
    setLoadError(null);
    try {
      const [list, loadedSettings, dbInfo] = await Promise.all([
        window.voxpilot.projects.list(),
        window.voxpilot.settings.get(),
        window.voxpilot.db.getInfo(),
      ]);
      setProjects(list);
      setSettings(loadedSettings);
      setDbPath(dbInfo.dbPath);

      const targetId =
        preferredProjectId && list.some((p) => p.id === preferredProjectId)
          ? preferredProjectId
          : list[0]?.id ?? null;

      setSelectedProjectId(targetId);
      if (targetId) {
        const detail = await window.voxpilot.projects.getBundle(targetId);
        setBundle(detail);
      } else {
        setBundle(null);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshCurrent = useCallback(
    async (projectId?: string) => {
      const targetId = projectId ?? selectedProjectId;
      const list = await window.voxpilot.projects.list();
      setProjects(list);
      if (targetId) {
        const detail = await window.voxpilot.projects.getBundle(targetId);
        setBundle(detail);
      } else {
        setBundle(null);
      }
    },
    [selectedProjectId]
  );

  useEffect(() => {
    let preferredId: string | null = null;
    try {
      preferredId = new URLSearchParams(window.location.search).get('project');
    } catch {
      preferredId = null;
    }
    void loadAll(preferredId);
  }, [loadAll]);

  // Real-Time Team Live Sync & Presence over SSE
  const refreshRef = useRef(refreshCurrent);
  refreshRef.current = refreshCurrent;

  useEffect(() => {
    if (!window.voxpilot.share?.subscribeEvents) return;
    let debounceTimer: number | null = null;
    const unsubscribe = window.voxpilot.share.subscribeEvents((ev) => {
      if (ev.type === 'presence' && typeof ev.onlineCount === 'number') {
        setOnlineCount(Math.max(1, ev.onlineCount));
      } else if (ev.type === 'sync') {
        if (debounceTimer !== null) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          void refreshRef.current();
        }, 160);
      }
    });
    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, []);

  const handleSelectProject = async (id: string, switchToOverview = false) => {
    setSelectedProjectId(id);
    setHighlightedTaskId(null);
    const detail = await window.voxpilot.projects.getBundle(id);
    setBundle(detail);
    if (switchToOverview) setActiveTab('overview');
  };

  const handleCreateProject = async (
    input: CreateProjectInput,
    importedBootstrap?: {
      files: ImportedFilePayload[];
      plan: DocumentAnalysisPlan;
    }
  ) => {
    if (guardReadOnly()) return;
    const created = await window.voxpilot.projects.create(input);
    if (importedBootstrap) {
      for (const f of importedBootstrap.files) {
        await window.voxpilot.docs.create({
          projectId: created.project.id,
          title: f.title,
          category: importedBootstrap.plan.detectedCategory,
          status: 'draft',
          content: f.content,
          tags: ['Imported', f.extension.replace('.', '').toUpperCase()],
        });
      }
      await window.voxpilot.docs.applyPlan({
        projectId: created.project.id,
        plan: importedBootstrap.plan,
        applyProfile: false,
        applyTasks: true,
        selectedTaskIndexes: importedBootstrap.plan.suggestedTasks.map((_, i) => i),
        saveSummaryDoc: true,
        sourceDocTitle: importedBootstrap.files[0]?.title,
      });
      flashToast(
        `สร้างโปรเจ็คจากเอกสารสำเร็จ! เพิ่ม ${importedBootstrap.plan.suggestedTasks.length} งานและเอกสารวิเคราะห์แล้ว`
      );
    }
    await loadAll(created.project.id);
    setActiveTab('overview');
  };

  const openImportAnalyze = (doc?: DocumentItem) => {
    setDocToAnalyze(doc ?? null);
    setShowImportModal(true);
  };

  const guardReadOnly = (): boolean => {
    if (!isReadOnly) return false;
    flashToast(
      tr(
        lang,
        'โหมดดูอย่างเดียว (Read-Only) ไม่สามารถแก้ไขข้อมูลได้',
        'Read-Only shared link: editing is disabled'
      )
    );
    return true;
  };

  const handleUpdateProject = async (input: UpdateProjectInput) => {
    if (guardReadOnly()) return;
    await window.voxpilot.projects.update(input);
    await refreshCurrent(input.id);
  };

  const handleUpdateTeamMembers = async (members: TeamMember[]) => {
    if (!bundle || guardReadOnly()) return;
    await window.voxpilot.projects.update({
      id: bundle.project.id,
      teamMembers: members,
    });
    await refreshCurrent(bundle.project.id);
  };

  const handleAddCustomPhase = async (
    name: string,
    description?: string,
    shortLabel?: string
  ): Promise<PhaseDefinition> => {
    if (!bundle) throw new Error('No active project');
    const created = createCustomPhaseDefinition(name, description, shortLabel);
    const nextCustomPhases = [...bundle.project.customPhases, created];
    await handleUpdateProject({
      id: bundle.project.id,
      customPhases: nextCustomPhases,
    });
    flashToast(`เพิ่มเฟส "${created.shortLabel}" เรียบร้อยแล้ว`);
    return created;
  };

  const handleDeleteCustomPhase = async (phaseId: string) => {
    if (!bundle) return;
    const target = bundle.project.customPhases.find((p) => p.id === phaseId);
    const nextCustomPhases = bundle.project.customPhases.filter((p) => p.id !== phaseId);
    await handleUpdateProject({
      id: bundle.project.id,
      customPhases: nextCustomPhases,
    });
    if (target) {
      flashToast(`ลบเฟส "${target.shortLabel}" แล้ว (งานในเฟสถูกย้ายไปที่ "อื่นๆ")`);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (guardReadOnly()) return;
    const confirmed = window.confirm(
      'ยืนยันลบโปรเจ็คนี้พร้อมงานและเอกสารทั้งหมดใน SQLite หรือไม่?'
    );
    if (!confirmed) return;
    setShowProfileMenu(false);
    await window.voxpilot.projects.delete(projectId);
    await loadAll(null);
  };

  const handleExportProjectReport = async (projectId: string, format: 'pdf' | 'html') => {
    setShowProfileMenu(false);
    const res = await window.voxpilot.projects.exportReport({ projectId, format });
    if (res.saved) {
      flashToast(`ส่งออกรายงานโปรเจ็ค (${format.toUpperCase()}) สำเร็จ!`);
    }
  };

  const handleExportProjectExcel = async (projectId: string) => {
    setShowProfileMenu(false);
    const res = await window.voxpilot.projects.exportExcel(projectId);
    if (res.saved) {
      flashToast(
        tr(
          lang,
          'ส่งออกแผนงานเป็น Excel (.xlsx) สำเร็จ!',
          'Exported project tasks to Excel (.xlsx)!'
        )
      );
    }
  };

  const handleCreateTask = async (input: CreateTaskInput) => {
    if (guardReadOnly()) return;
    await window.voxpilot.tasks.create(input);
    await refreshCurrent();
  };

  const handleUpdateTask = async (input: UpdateTaskInput) => {
    if (guardReadOnly()) return;
    await window.voxpilot.tasks.update(input);
    await refreshCurrent();
  };

  const handleDeleteTask = async (taskId: string) => {
    if (guardReadOnly()) return;
    await window.voxpilot.tasks.delete(taskId);
    await refreshCurrent();
  };

  const handleCreateDoc = async (input: CreateDocInput) => {
    const created = await window.voxpilot.docs.create(input);
    await refreshCurrent();
    return created;
  };

  const handleUpdateDoc = async (input: UpdateDocInput) => {
    if (guardReadOnly()) return;
    await window.voxpilot.docs.update(input);
    await refreshCurrent();
  };

  const handleDeleteDoc = async (docId: string) => {
    if (guardReadOnly()) return;
    await window.voxpilot.docs.delete(docId);
    await refreshCurrent();
  };

  const handleToggleGuideline = async (id: string, isCompleted: boolean) => {
    if (guardReadOnly()) return;
    await window.voxpilot.guidelines.toggle(id, isCompleted);
    await refreshCurrent();
  };

  const handleAskAi = async (
    actionType: AiActionType,
    prompt: string,
    docCategory?: DocCategory,
    attachedDocIds?: string[]
  ): Promise<AiResponseOutput> => {
    if (!selectedProjectId) throw new Error('No active project');
    const output = await window.voxpilot.ai.ask({
      projectId: selectedProjectId,
      actionType,
      prompt,
      docCategory,
      attachedDocIds,
    });
    await refreshCurrent();
    return output;
  };

  const handleClearAi = async () => {
    if (!selectedProjectId || guardReadOnly()) return;
    await window.voxpilot.ai.clear(selectedProjectId);
    await refreshCurrent();
  };

  const handleExecuteRecommendation = async (rec: NextStepRecommendation) => {
    if (!bundle) return;
    switch (rec.suggestedActionType) {
      case 'open-task':
        setHighlightedTaskId(rec.suggestedPayload?.taskId ?? null);
        setActiveTab('tasks');
        break;
      case 'open-guidelines':
        setActiveTab('guidelines');
        break;
      case 'draft-doc':
        setPendingAiDocCategory(rec.suggestedPayload?.docCategory ?? 'plan');
        setActiveTab('ai');
        break;
      case 'create-task':
        await handleCreateTask({
          projectId: bundle.project.id,
          title: rec.suggestedPayload?.taskTitle ?? rec.title,
          description: rec.suggestedPayload?.taskDescription ?? rec.reason,
          phase: rec.suggestedPayload?.taskPhase ?? bundle.project.phase,
          priority: rec.suggestedPayload?.taskPriority ?? 'high',
          tags: ['Recommended'],
        });
        setActiveTab('tasks');
        break;
      case 'advance-phase':
        if (rec.suggestedPayload?.nextPhase) {
          await handleUpdateProject({
            id: bundle.project.id,
            phase: rec.suggestedPayload.nextPhase,
          });
        }
        break;
    }
  };

  const handleAlertClick = (alert: AlertItem) => {
    setShowAlertsPopover(false);
    if (alert.taskId) setHighlightedTaskId(alert.taskId);
    setActiveTab(alert.targetTab);
  };

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    if (guardReadOnly()) return;
    const updated = await window.voxpilot.settings.save(partial);
    setSettings(updated);
  };

  const lang: AppLanguage = settings.language === 'en' ? 'en' : 'th';

  const openTaskCount = bundle
    ? bundle.tasks.filter((t) => t.status !== 'done').length
    : 0;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: tr(lang, 'ภาพรวม (Dashboard)', 'Dashboard'), icon: LayoutGrid },
    {
      id: 'tasks',
      label: tr(lang, 'งาน & มุมมอง 7 แบบ', 'Tasks & Views'),
      icon: ListTodo,
      badge: openTaskCount > 0 ? openTaskCount : undefined,
    },
    { id: 'documents', label: tr(lang, 'เอกสารโปรเจ็ค', 'Documents'), icon: FileText },
    { id: 'guidelines', label: tr(lang, 'เช็คลิสต์คุณภาพ', 'Checklist'), icon: CheckSquare },
    {
      id: 'ai',
      label: tr(lang, 'ผู้ช่วย AI Co-Pilot', 'AI Co-Pilot'),
      icon: Bot,
      badge: bundle && bundle.recommendations.length > 0 ? bundle.recommendations.length : undefined,
    },
    { id: 'portfolio', label: tr(lang, 'ทุกโปรเจ็ค (Portfolio)', 'Portfolio'), icon: FolderKanban },
  ];

  const projectPhases = (
    bundle ? getAllPhases(bundle.project.customPhases) : getAllPhases()
  ).map((p) => localizePhase(p, lang));
  const currentCat = bundle
    ? PROJECT_CATEGORIES.find((c) => c.id === bundle.project.category)
    : null;
  const alerts = bundle?.alerts ?? [];
  const criticalAlertCount = alerts.filter((a) => a.severity === 'critical').length;
  const daysToTarget = bundle ? daysUntilDate(bundle.project.targetGoLive) : null;
  const attentionCount = bundle
    ? bundle.tasks.filter(
        (t) =>
          t.status !== 'done' &&
          (t.status === 'hold' || (daysUntilDate(t.dueDate) ?? 0) < 0)
      ).length
    : 0;
  const dueSoonCount = bundle
    ? bundle.tasks.filter((t) => {
        if (t.status === 'done') return false;
        const d = daysUntilDate(t.dueDate);
        return d !== null && d >= 0 && d <= 7;
      }).length
    : 0;

  return (
    <div className="ambient-canvas flex h-screen w-screen flex-col overflow-hidden text-[#232B42]">
      {isReadOnly && (
        <div className="flex shrink-0 items-center justify-center gap-2 bg-gradient-to-r from-[#5B8BFF] to-[#8B6CF6] px-4 py-1.5 text-[11.5px] font-semibold text-white">
          <Eye className="h-3.5 w-3.5" />
          <span>
            {tr(
              lang,
              'โหมดดูอย่างเดียว (Read-Only Shared View) · ข้อมูลอัปเดตแบบเรียลไทม์อัตโนมัติ',
              'Read-Only Shared View · Updates automatically in real time'
            )}
          </span>
        </div>
      )}
      {/* === TOP HEADER BAR (PM Command Header) === */}
      <header className="relative z-30 flex h-[72px] shrink-0 items-center justify-between gap-3 px-5">
        {/* Left: Project Selector Pill + Target Countdown & Health Chip */}
        <div className="flex items-center gap-2.5 min-w-0">
          {bundle ? (
            <>
              <div className="flex items-center gap-1.5 rounded-full border border-[#E5ECFA] bg-white px-2.5 py-1.5 shadow-[0_2px_10px_rgba(79,129,255,0.06)]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5B8BFF] via-[#8B6CF6] to-[#FF8A5B] text-[10px] font-bold text-white shadow-xs">
                  {bundle.project.code.slice(0, 2)}
                </span>
                <div className="relative min-w-0 max-w-[175px]">
                  <select
                    value={bundle.project.id}
                    onChange={(e) => void handleSelectProject(e.target.value)}
                    title={bundle.project.name}
                    className="w-full appearance-none bg-transparent pr-5 text-xs font-semibold text-[#232B42] focus:outline-none cursor-pointer truncate"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  title={tr(lang, 'สร้างโปรเจ็คใหม่', 'New Project')}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EEF3FF] text-[#4F81FF] hover:bg-[#4F81FF] hover:text-white transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Project Countdown & Health Score Pill */}
              <div className="hidden 2xl:flex items-center gap-2 rounded-full border border-[#E5ECFA] bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock
                    className={`h-3.5 w-3.5 ${
                      daysToTarget !== null && daysToTarget < 0
                        ? 'text-[#FF6B6B]'
                        : daysToTarget !== null && daysToTarget <= 7
                        ? 'text-[#F5B731]'
                        : 'text-[#4F81FF]'
                    }`}
                  />
                  {daysToTarget !== null ? (
                    daysToTarget >= 0 ? (
                      <span>
                        {tr(lang, `เหลือ ${daysToTarget} วัน`, `${daysToTarget}d left`)}
                      </span>
                    ) : (
                      <span className="font-bold text-[#FF6B6B]">
                        {tr(lang, `เลยเป้า ${Math.abs(daysToTarget)} วัน`, `Overdue ${Math.abs(daysToTarget)}d`)}
                      </span>
                    )
                  ) : (
                    <span className="text-slate-400">{tr(lang, 'ยังไม่ตั้งวันเป้าหมาย', 'No target date')}</span>
                  )}
                </span>
                <span className="text-slate-200">|</span>
                <span className="inline-flex items-center gap-1">
                  <HeartPulse
                    className={`h-3.5 w-3.5 ${
                      bundle.project.stats.healthScore >= 80
                        ? 'text-[#22C59B]'
                        : bundle.project.stats.healthScore >= 60
                        ? 'text-[#F5B731]'
                        : 'text-[#FF6B6B]'
                    }`}
                  />
                  <strong className="text-[#232B42]">{bundle.project.stats.healthScore}</strong>/100
                </span>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5B8BFF] to-[#4674F5] px-4 py-2 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(79,129,255,0.28)] hover:brightness-105 transition"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              {tr(lang, 'สร้างโปรเจ็คใหม่', 'New Project')}
            </button>
          )}
        </div>

        {/* Center: PM Focus Filter Pills (All Overview / Due in 7d / Overdue & Hold / Reports) */}
        <div className="hidden lg:flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: tr(lang, 'ภาพรวมทั้งหมด', 'All Overview'), count: undefined },
              { id: 'due_soon', label: tr(lang, 'ใกล้ครบกำหนด (7 วัน)', 'Due in 7d'), count: dueSoonCount },
              { id: 'attention', label: tr(lang, 'เลยกำหนด / Hold', 'Overdue / Hold'), count: attentionCount },
            ] as Array<{ id: DashboardFocus; label: string; count?: number }>
          ).map((item) => {
            const active = activeTab === 'overview' && dashboardFocus === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setDashboardFocus(item.id);
                  if (activeTab !== 'overview') setActiveTab('overview');
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-gradient-to-r from-[#5B8BFF] to-[#4674F5] text-white shadow-[0_4px_14px_rgba(79,129,255,0.28)]'
                    : 'border border-[#E5ECFA] bg-white text-[#5B6785] hover:border-[#4F81FF] hover:text-[#4F81FF]'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && item.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active
                        ? 'bg-white/25 text-white'
                        : item.id === 'attention'
                        ? 'bg-[#FFF1F1] text-[#FF6B6B]'
                        : 'bg-[#FFF8E6] text-[#D99B00]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
          {bundle && (
            <>
              <button
                type="button"
                onClick={() => void handleExportProjectExcel(bundle.project.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#CBEFE2] bg-[#ECFCF5] px-3.5 py-2 text-xs font-semibold text-[#18A57E] hover:bg-[#22C59B] hover:text-white transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => void handleExportProjectReport(bundle.project.id, 'pdf')}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5ECFA] bg-white px-3.5 py-2 text-xs font-medium text-[#5B6785] hover:border-[#4F81FF] hover:text-[#4F81FF] transition"
              >
                <Download className="h-3.5 w-3.5" />
                {tr(lang, 'รายงาน PDF', 'PDF Report')}
              </button>
            </>
          )}
        </div>

        {/* Right: Circular Utility Icons + Language Pill + Profile Menu */}
        <div className="flex items-center gap-2">
          {/* Compact Search on non-overview tabs */}
          {activeTab !== 'overview' && (
            <div className="hidden md:flex items-center rounded-full border border-[#E5ECFA] bg-white px-3.5 py-1.5 w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={tr(lang, 'ค้นหางาน, เอกสาร...', 'Search tasks, docs...')}
                className="w-full bg-transparent pl-2 text-xs text-[#232B42] placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          )}

          {/* TH / EN Pill */}
          <div
            title={tr(lang, 'เปลี่ยนภาษา (ไทย / English)', 'Switch Language (TH / EN)')}
            className="hidden sm:inline-flex items-center rounded-full border border-[#E5ECFA] bg-white p-0.5 text-[11px] font-bold"
          >
            <Globe className="ml-1.5 mr-1 h-3.5 w-3.5 text-[#8C98B8]" />
            <button
              type="button"
              onClick={() => void handleSaveSettings({ language: 'th' })}
              className={`rounded-full px-2 py-0.5 transition ${
                lang === 'th'
                  ? 'bg-[#4F81FF] text-white'
                  : 'text-slate-500 hover:text-[#4F81FF]'
              }`}
            >
              TH
            </button>
            <button
              type="button"
              onClick={() => void handleSaveSettings({ language: 'en' })}
              className={`rounded-full px-2 py-0.5 transition ${
                lang === 'en'
                  ? 'bg-[#4F81FF] text-white'
                  : 'text-slate-500 hover:text-[#4F81FF]'
              }`}
            >
              EN
            </button>
          </div>

          {/* Share with Team Button + Stacked Team Avatars */}
          {bundle && (
            <div className="flex items-center gap-1.5">
              {(bundle.project.teamMembers ?? []).length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  title={tr(lang, 'สมาชิกทีมในโปรเจ็คนี้', 'Project Team Members')}
                  className="hidden xl:flex items-center -space-x-2 mr-0.5"
                >
                  {(bundle.project.teamMembers ?? []).slice(0, 3).map((m) => (
                    <span
                      key={m.id}
                      style={{ backgroundColor: m.color || '#4F81FF' }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-white shadow-xs"
                    >
                      {m.name.slice(0, 2).toUpperCase()}
                    </span>
                  ))}
                  {(bundle.project.teamMembers ?? []).length > 3 && (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EEF3FF] text-[10px] font-bold text-[#4F81FF] ring-2 ring-white">
                      +{(bundle.project.teamMembers ?? []).length - 3}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                title={tr(lang, 'แชร์โปรเจ็คกับทีม & ซิงก์เรียลไทม์', 'Share with Team & Live Sync')}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5B8BFF] to-[#4674F5] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(79,129,255,0.28)] hover:brightness-105 transition"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{tr(lang, 'แชร์กับทีม', 'Share')}</span>
                {onlineCount > 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/25 px-1.5 py-0.2 text-[10px] font-bold">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                    {onlineCount}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Import Files Circle Icon */}
          {bundle && (
            <button
              type="button"
              onClick={() => openImportAnalyze()}
              title={tr(lang, 'นำเข้าเอกสาร Excel/PDF/Word', 'Import Documents')}
              className="panze-icon-btn h-9 w-9"
            >
              <FileUp className="h-4 w-4" />
            </button>
          )}

          {/* Alerts Bell Circle Icon */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowAlertsPopover((v) => !v);
                setShowProfileMenu(false);
              }}
              title={tr(lang, 'การแจ้งเตือนเดดไลน์และงานติดขัด', 'Alerts & Deadlines')}
              className="panze-icon-btn relative h-9 w-9"
            >
              <Bell className="h-4 w-4" />
              {alerts.length > 0 && (
                <span
                  className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white ${
                    criticalAlertCount > 0 ? 'bg-[#F43F5E]' : 'bg-amber-400'
                  }`}
                />
              )}
            </button>

            {showAlertsPopover && (
              <div className="absolute right-0 top-11 z-50 w-96 rounded-3xl border border-[#E5E9F0] bg-white p-4 shadow-2xl">
                <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold text-[#111C22]">
                    {tr(
                      lang,
                      `การแจ้งเตือนเดดไลน์ & ความเสี่ยง (${alerts.length})`,
                      `Alerts & Deadlines (${alerts.length})`
                    )}
                  </span>
                  <button
                    onClick={() => setShowAlertsPopover(false)}
                    className="text-[11px] text-slate-400 hover:text-[#111C22]"
                  >
                    {tr(lang, 'ปิด', 'Close')}
                  </button>
                </div>

                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {alerts.length === 0 ? (
                    <div className="rounded-2xl bg-emerald-50 p-3 text-center text-xs font-medium text-emerald-700">
                      {tr(lang, 'ไม่พบงานเลยกำหนด หรืองานสถานะ Hold', 'No overdue or on-hold tasks')}
                    </div>
                  ) : (
                    alerts.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => handleAlertClick(a)}
                        className={`flex w-full items-start gap-2.5 rounded-2xl border p-2.5 text-left transition ${
                          a.severity === 'critical'
                            ? 'border-rose-200 bg-rose-50/70 hover:bg-rose-50'
                            : 'border-amber-200 bg-amber-50/60 hover:bg-amber-50'
                        }`}
                      >
                        <AlertTriangle
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            a.severity === 'critical' ? 'text-[#F43F5E]' : 'text-amber-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#111C22]">{a.title}</div>
                          <div className="mt-0.5 text-[11px] text-slate-600">{a.detail}</div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Settings Circle Icon */}
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title={tr(lang, 'ตั้งค่า & ฐานข้อมูล', 'Settings & Database')}
            className="panze-icon-btn h-9 w-9"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Project Profile Chip (Matches John Smith / Project manager) */}
          {bundle && (
            <div className="relative ml-1">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((v) => !v);
                  setShowAlertsPopover(false);
                }}
                className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 hover:bg-white transition"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#5B8BFF] to-[#8B6CF6] text-xs font-bold text-white shadow-xs">
                  {bundle.project.code.slice(0, 3)}
                </div>
                <div className="hidden xl:block text-left leading-tight">
                  <div className="max-w-[130px] truncate text-xs font-bold text-[#232B42]">
                    {bundle.project.name}
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    {currentCat?.badge ?? 'Project'} · {bundle.project.code}
                  </div>
                </div>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 top-12 z-50 w-64 rounded-3xl border border-[#E5E9F0] bg-white p-2.5 shadow-2xl text-xs">
                  <div className="border-b border-slate-100 px-2.5 py-2 mb-1">
                    <div className="font-bold text-[#111C22] truncate">{bundle.project.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {currentCat?.badge ?? bundle.project.category} · {tr(lang, 'เป้าหมาย', 'Target')}{' '}
                      {bundle.project.targetGoLive || 'TBD'}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowEditModal(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-slate-700 hover:bg-[#F3F5F8] hover:text-[#111C22] transition"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    {tr(lang, 'แก้ไขข้อมูลโปรเจ็ค', 'Edit Project Details')}
                  </button>
                  <button
                    onClick={() => void handleExportProjectExcel(bundle.project.id)}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-emerald-700 hover:bg-emerald-50 transition"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {tr(lang, 'ส่งออกแผนงานเป็น Excel (.xlsx)', 'Export Tasks to Excel (.xlsx)')}
                  </button>
                  <button
                    onClick={() => void handleExportProjectReport(bundle.project.id, 'pdf')}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-slate-700 hover:bg-[#F3F5F8] hover:text-[#111C22] transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {tr(lang, 'ส่งออกรายงานสถานะ (PDF)', 'Export Status Report (PDF)')}
                  </button>
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowManagePhasesModal(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-slate-700 hover:bg-[#F3F5F8] hover:text-[#111C22] transition"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    {tr(lang, 'จัดการเฟสโปรเจ็ค', 'Manage Phases')}
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={() => void handleDeleteProject(bundle.project.id)}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 hover:bg-rose-50 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {tr(lang, 'ลบโปรเจ็คนี้', 'Delete Project')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* === BODY: COLLAPSIBLE SIDEBAR RAIL + MAIN WORKSPACE === */}
      <div className="flex flex-1 min-h-0 overflow-hidden px-4 pb-4 gap-4">
        {/* Left Collapsible Sidebar (Icon Rail ↔ Full Labeled Pill Nav) */}
        <aside
          className={`flex shrink-0 flex-col justify-between py-1 transition-all duration-200 ${
            sidebarExpanded ? 'w-[212px]' : 'w-[58px] items-center'
          }`}
        >
          <div className={`flex flex-col gap-2 ${sidebarExpanded ? 'w-full' : 'items-center'}`}>
            {/* Expand / Collapse Toggle */}
            <div className={`flex ${sidebarExpanded ? 'justify-between items-center px-1.5 mb-1' : 'justify-center mb-1'}`}>
              {sidebarExpanded && (
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  {tr(lang, 'เมนูหลัก', 'Navigation')}
                </span>
              )}
              <button
                type="button"
                onClick={toggleSidebar}
                title={
                  sidebarExpanded
                    ? tr(lang, 'ย่อแถบเมนู (ไอคอนอย่างเดียว)', 'Collapse sidebar')
                    : tr(lang, 'กางแถบเมนู (แสดงชื่อเมนู)', 'Expand sidebar')
                }
                className="panze-icon-btn h-9 w-9"
              >
                {sidebarExpanded ? (
                  <PanelLeftClose className="h-4 w-4" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4" />
                )}
              </button>
            </div>

            <nav className={`flex flex-col gap-2 ${sidebarExpanded ? 'w-full' : 'items-center'}`}>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                if (sidebarExpanded) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-medium transition ${
                        active
                          ? 'border border-[#D5E1FF] bg-gradient-to-r from-[#EBF0FF] to-[#F3EEFF] font-semibold text-[#4674F5] shadow-[0_2px_10px_rgba(79,129,255,0.10)]'
                          : 'border border-[#E9EEFA] bg-white text-[#5B6785] hover:border-[#4F81FF]/45 hover:text-[#4F81FF]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                            active
                              ? 'bg-[#4F81FF] text-white'
                              : item.id === 'tasks'
                              ? 'bg-[#FFF2EE] text-[#F97352]'
                              : 'bg-[#EEF3FF] text-[#4F81FF]'
                          }`}
                        >
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    title={item.label}
                    className={`group relative flex h-11 w-11 items-center justify-center rounded-full transition ${
                      active
                        ? 'bg-gradient-to-br from-[#5B8BFF] to-[#4674F5] text-white shadow-[0_6px_16px_rgba(79,129,255,0.32)]'
                        : 'border border-[#E5ECFA] bg-white text-[#5B6785] shadow-[0_2px_6px_rgba(79,129,255,0.05)] hover:border-[#4F81FF] hover:text-[#4F81FF]'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" />
                    {item.badge !== undefined && (
                      <span
                        className={`absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold text-white ring-2 ring-[#F4F6FD] ${
                          item.id === 'tasks' ? 'bg-[#FF8A5B]' : 'bg-[#8B6CF6]'
                        }`}
                      >
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {bundle && (
                <>
                  <div className={`my-1 h-px bg-[#E2E7EE] ${sidebarExpanded ? 'w-full' : 'w-7'}`} />
                  {sidebarExpanded ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowManagePhasesModal(true)}
                        className="flex w-full items-center gap-2.5 rounded-2xl border border-[#E7EBF1] bg-white px-3.5 py-2.5 text-xs font-medium text-[#4B5563] hover:border-[#111C22] hover:text-[#111C22] transition"
                      >
                        <Layers className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tr(lang, 'จัดการเฟสโปรเจ็ค', 'Manage Phases')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openImportAnalyze()}
                        className="flex w-full items-center gap-2.5 rounded-2xl border border-[#E7EBF1] bg-white px-3.5 py-2.5 text-xs font-medium text-[#4B5563] hover:border-[#111C22] hover:text-[#111C22] transition"
                      >
                        <FileUp className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tr(lang, 'นำเข้าเอกสาร', 'Import Files')}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowManagePhasesModal(true)}
                        title={tr(lang, 'จัดการเฟสโปรเจ็ค', 'Manage Phases')}
                        className="panze-icon-btn h-11 w-11"
                      >
                        <Layers className="h-[18px] w-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openImportAnalyze()}
                        title={tr(lang, 'นำเข้าเอกสาร Excel / PDF / Word', 'Import Files')}
                        className="panze-icon-btn h-11 w-11"
                      >
                        <FileUp className="h-[18px] w-[18px]" />
                      </button>
                    </>
                  )}
                </>
              )}
            </nav>
          </div>

          {sidebarExpanded ? (
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="flex w-full items-center gap-2.5 rounded-2xl border border-[#E7EBF1] bg-white px-3.5 py-2.5 text-xs font-medium text-[#4B5563] hover:border-[#111C22] hover:text-[#111C22] transition"
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span className="truncate">{tr(lang, 'ตั้งค่า & ฐานข้อมูล', 'Settings & DB')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              title={tr(lang, 'ตั้งค่า & ฐานข้อมูล', 'Settings & DB')}
              className="panze-icon-btn h-11 w-11"
            >
              <Settings className="h-[18px] w-[18px]" />
            </button>
          )}
        </aside>

        {/* Main Scrollable Workspace */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto pr-2">
          {globalToast && (
            <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
              {globalToast}
            </div>
          )}

          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              {tr(lang, 'กำลังโหลดฐานข้อมูล SQLite...', 'Loading SQLite database...')}
            </div>
          ) : loadError ? (
            <div className="soft-card flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertTriangle className="h-10 w-10 text-[#FF6B6B]" />
              <h2 className="text-base font-bold text-[#232B42]">
                {tr(lang, 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ฐานข้อมูลได้', 'Unable to connect to server')}
              </h2>
              <p className="max-w-md text-xs text-slate-500">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void loadAll(selectedProjectId);
                }}
                className="rounded-full bg-[#4F81FF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#3B6DF0] transition"
              >
                {tr(lang, 'ลองเชื่อมต่อใหม่', 'Retry Connection')}
              </button>
            </div>
          ) : activeTab === 'portfolio' ? (
            <PortfolioTab
              lang={lang}
              projects={projects}
              activeProjectId={selectedProjectId}
              onSelectProject={(id) => handleSelectProject(id, true)}
              onCreateNew={() => setShowCreateModal(true)}
              onExportReport={handleExportProjectReport}
            />
          ) : !bundle ? (
            <div className="soft-card flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#5B8BFF] via-[#8B6CF6] to-[#FF8A5B] text-white shadow-md">
                <Briefcase className="h-8 w-8" />
              </div>
              <h1 className="text-xl font-bold text-[#232B42]">
                {tr(lang, 'เริ่มต้นสร้างโปรเจ็คแรกของคุณ', 'Create Your First Project')}
              </h1>
              <p className="max-w-md text-sm text-slate-500">
                {tr(
                  lang,
                  'จัดการได้ทุกโปรเจ็คในที่เดียว ทั้ง Dashboard, 7 มุมมองงาน (Kanban, ตาราง, Gantt, ปฏิทิน, Owner, เมทริกซ์), เอกสาร, นำเข้าไฟล์ Excel/PDF/Word และผู้ช่วย AI',
                  'Manage any project in one place with Dashboard, 7 Task Views, Documents, Excel/PDF/Word import, and AI Co-Pilot.'
                )}
              </p>
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#5B8BFF] to-[#4674F5] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(79,129,255,0.3)] hover:brightness-105 transition"
              >
                <FolderPlus className="h-4 w-4" />
                {tr(lang, 'สร้างโปรเจ็คใหม่', 'Create New Project')}
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  lang={lang}
                  bundle={bundle}
                  phases={projectPhases}
                  focusMode={dashboardFocus}
                  searchQuery={globalSearch}
                  onSearchChange={setGlobalSearch}
                  onSearchSubmit={() => {
                    if (globalSearch.trim()) setActiveTab('tasks');
                  }}
                  onExecuteRecommendation={handleExecuteRecommendation}
                  onChangePhase={async (phase: ProjectPhase) =>
                    handleUpdateProject({ id: bundle.project.id, phase })
                  }
                  onToggleTaskDone={async (taskId: string, nextStatus: TaskStatus) =>
                    handleUpdateTask({ id: taskId, status: nextStatus })
                  }
                  onOpenTaskById={(taskId: string) => {
                    setHighlightedTaskId(taskId);
                    setActiveTab('tasks');
                  }}
                  onOpenTasks={() => setActiveTab('tasks')}
                  onOpenCalendar={() => {
                    try {
                      window.localStorage.setItem('pm_tasks_view_mode', 'calendar');
                    } catch {
                      // ignore
                    }
                    setActiveTab('tasks');
                  }}
                  onOpenAiTab={() => setActiveTab('ai')}
                  onOpenAddTask={() => {
                    setOpenAddTaskOnTab(true);
                    setActiveTab('tasks');
                  }}
                  onOpenImportAnalyze={() => openImportAnalyze()}
                  onOpenManagePhases={() => setShowManagePhasesModal(true)}
                  onExportPdf={() => handleExportProjectReport(bundle.project.id, 'pdf')}
                />
              )}

              {activeTab === 'tasks' && (
                <TasksTab
                  lang={lang}
                  projectId={bundle.project.id}
                  currentPhase={bundle.project.phase}
                  phases={projectPhases}
                  tasks={bundle.tasks}
                  teamMembers={bundle.project.teamMembers ?? []}
                  searchQuery={globalSearch}
                  highlightedTaskId={highlightedTaskId}
                  openAddInitially={openAddTaskOnTab}
                  onConsumedOpenAdd={() => setOpenAddTaskOnTab(false)}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onAddCustomPhase={handleAddCustomPhase}
                  onOpenManagePhases={() => setShowManagePhasesModal(true)}
                  onOpenImportAnalyze={() => openImportAnalyze()}
                  onExportExcel={() => handleExportProjectExcel(bundle.project.id)}
                />
              )}

              {activeTab === 'documents' && (
                <DocumentsTab
                  lang={lang}
                  projectId={bundle.project.id}
                  projectName={bundle.project.name}
                  documents={bundle.documents}
                  searchQuery={globalSearch}
                  onCreateDoc={handleCreateDoc}
                  onUpdateDoc={handleUpdateDoc}
                  onDeleteDoc={handleDeleteDoc}
                  onAskAiDraftDoc={(cat) => {
                    setPendingAiDocCategory(cat);
                    setActiveTab('ai');
                  }}
                  onOpenImportAnalyze={(doc) => openImportAnalyze(doc)}
                />
              )}

              {activeTab === 'guidelines' && (
                <GuidelinesTab
                  lang={lang}
                  phases={projectPhases}
                  guidelines={bundle.guidelines}
                  onToggleGuideline={handleToggleGuideline}
                />
              )}

              {activeTab === 'ai' && (
                <AiCopilotTab
                  lang={lang}
                  projectId={bundle.project.id}
                  projectName={bundle.project.name}
                  messages={bundle.aiMessages}
                  documents={bundle.documents}
                  settings={settings}
                  pendingDocCategory={pendingAiDocCategory}
                  onClearPendingDocCategory={() => setPendingAiDocCategory(null)}
                  onAskAi={handleAskAi}
                  onClearHistory={handleClearAi}
                  onSaveAsDocument={async (title, category, content) => {
                    await handleCreateDoc({
                      projectId: bundle.project.id,
                      title,
                      category,
                      status: 'draft',
                      content,
                      tags: ['AI-Draft'],
                    });
                  }}
                  onAddSuggestedTasks={async (suggested) => {
                    for (const t of suggested) {
                      await window.voxpilot.tasks.create({
                        projectId: bundle.project.id,
                        title: t.title,
                        description: t.description,
                        phase: t.phase,
                        priority: t.priority,
                        owner: t.owner,
                        assignee: t.assignee,
                        startDate: t.startDate,
                        dueDate: t.dueDate,
                        subtasks: t.subtasks,
                        tags: t.tags,
                      });
                    }
                    await refreshCurrent();
                  }}
                  onOpenSettings={() => setShowSettingsModal(true)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {showImportModal && bundle && (
        <ImportAnalyzeModal
          lang={lang}
          projectId={bundle.project.id}
          projectName={bundle.project.name}
          existingDocs={bundle.documents}
          initialDocToAnalyze={docToAnalyze}
          onClose={() => {
            setShowImportModal(false);
            setDocToAnalyze(null);
          }}
          onApplied={async (res, savedCount) => {
            await refreshCurrent();
            const parts: string[] = [];
            if (savedCount > 0) parts.push(tr(lang, `เก็บเอกสาร ${savedCount} ไฟล์`, `Saved ${savedCount} files`));
            if (res.tasksCreated > 0) parts.push(tr(lang, `เพิ่ม ${res.tasksCreated} งาน`, `Added ${res.tasksCreated} tasks`));
            if (res.updatedProfile) parts.push(tr(lang, 'อัปเดตข้อมูลโปรเจ็ค', 'Updated project profile'));
            flashToast(
              tr(
                lang,
                `นำแผนงานจากเอกสารไปใช้เรียบร้อย: ${parts.join(' · ') || 'บันทึกแล้ว'}`,
                `Plan applied: ${parts.join(' · ') || 'Saved'}`
              )
            );
          }}
        />
      )}

      {showCreateModal && (
        <CreateProjectModal
          lang={lang}
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateProject}
        />
      )}

      {showEditModal && bundle && (
        <EditProjectModal
          lang={lang}
          project={bundle.project}
          onClose={() => setShowEditModal(false)}
          onSave={handleUpdateProject}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          lang={lang}
          settings={settings}
          dbPath={dbPath}
          onClose={() => setShowSettingsModal(false)}
          onSave={handleSaveSettings}
          onDatabaseRestored={async () => {
            await loadAll(null);
          }}
        />
      )}

      {showManagePhasesModal && bundle && (
        <ManagePhasesModal
          lang={lang}
          customPhases={bundle.project.customPhases}
          onClose={() => setShowManagePhasesModal(false)}
          onAddPhase={handleAddCustomPhase}
          onDeletePhase={handleDeleteCustomPhase}
        />
      )}

      {showShareModal && bundle && (
        <ShareTeamModal
          lang={lang}
          bundle={bundle}
          activeTab={activeTab}
          onlineCount={onlineCount}
          isReadOnly={isReadOnly}
          onClose={() => setShowShareModal(false)}
          onUpdateTeamMembers={handleUpdateTeamMembers}
        />
      )}
    </div>
  );
}

export default App;
