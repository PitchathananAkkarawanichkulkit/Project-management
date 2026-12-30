import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  BookmarkPlus,
  Bot,
  Briefcase,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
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
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  ListTodo,
  Menu,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  loadSavedTheme,
  saveAndApplyTheme,
  THEME_PRESETS,
  type AppThemeConfig,
} from './theme';
import {
  computeNextStepRecommendations,
  computeProjectAlerts,
  computeProjectStats,
  daysUntilDate,
} from '@shared/advisor';
import { buildInboxNotifications, loadArchivedInboxIds } from '@shared/inbox';
import { buildProjectIcs, buildTaskNotificationText } from '@shared/integrations';
import {
  formatDependencyBlockedMessage,
  getUnresolvedDependencies,
} from '@shared/automation';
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
  AuthStatus,
  AutomationRule,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
  CrossProjectTask,
  CustomFieldDefinition,
  DocCategory,
  DocumentAnalysisPlan,
  DocumentItem,
  ImportedFilePayload,
  NextStepRecommendation,
  PhaseDefinition,
  ProjectDetailBundle,
  ProjectPhase,
  ProjectTemplate,
  ProjectWithStats,
  Task,
  TaskStatus,
  TeamMember,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
  WebhookPlatform,
} from '@shared/types';
import { OverviewTab, type DashboardFocus } from './components/OverviewTab';
import { ConfirmDialog } from './components/ConfirmDialog';

// Code-Split Secondary Tabs & Heavy Modals for Fast Initial Load
const TasksTab = lazy(() =>
  import('./components/TasksTab').then((m) => ({ default: m.TasksTab }))
);
const MyTasksTab = lazy(() =>
  import('./components/MyTasksTab').then((m) => ({ default: m.MyTasksTab }))
);
const InboxTab = lazy(() =>
  import('./components/InboxTab').then((m) => ({ default: m.InboxTab }))
);
const DocumentsTab = lazy(() =>
  import('./components/DocumentsTab').then((m) => ({ default: m.DocumentsTab }))
);
const GuidelinesTab = lazy(() =>
  import('./components/GuidelinesTab').then((m) => ({ default: m.GuidelinesTab }))
);
const AiCopilotTab = lazy(() =>
  import('./components/AiCopilotTab').then((m) => ({ default: m.AiCopilotTab }))
);
const PortfolioTab = lazy(() =>
  import('./components/PortfolioTab').then((m) => ({ default: m.PortfolioTab }))
);
const ImportAnalyzeModal = lazy(() =>
  import('./components/ImportAnalyzeModal').then((m) => ({ default: m.ImportAnalyzeModal }))
);
const ShareTeamModal = lazy(() =>
  import('./components/ShareTeamModal').then((m) => ({ default: m.ShareTeamModal }))
);
const IntegrationsModal = lazy(() =>
  import('./components/IntegrationsModal').then((m) => ({ default: m.IntegrationsModal }))
);
const CreateProjectModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.CreateProjectModal }))
);
const EditProjectModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.EditProjectModal }))
);
const ManagePhasesModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.ManagePhasesModal }))
);
const SettingsModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.SettingsModal }))
);
const ManageCustomFieldsModal = lazy(() =>
  import('./components/WorkflowModals').then((m) => ({ default: m.ManageCustomFieldsModal }))
);
const WorkflowRulesModal = lazy(() =>
  import('./components/WorkflowModals').then((m) => ({ default: m.WorkflowRulesModal }))
);
const SaveTemplateModal = lazy(() =>
  import('./components/WorkflowModals').then((m) => ({ default: m.SaveTemplateModal }))
);
const ShortcutsHelpModal = lazy(() =>
  import('./components/WorkflowModals').then((m) => ({ default: m.ShortcutsHelpModal }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type ActiveTab =
  | 'overview'
  | 'mytasks'
  | 'inbox'
  | 'tasks'
  | 'documents'
  | 'guidelines'
  | 'ai'
  | 'portfolio';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'th',
  aiProvider: 'demo',
  geminiApiKey: '',
  geminiModel: 'gemini-4-neon',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  openaiBaseUrl: 'https://api.openai.com/v1',
};

export function App() {
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<ProjectDetailBundle | null>(null);
  const urlParams = (() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return {
        tab: sp.get('tab')?.trim() || '',
        project: sp.get('project')?.trim() || '',
        assignee: sp.get('assignee')?.trim() || '',
        mode: sp.get('mode')?.trim() || '',
      };
    } catch {
      return { tab: '', project: '', assignee: '', mode: '' };
    }
  })();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const tab = urlParams.tab;
    if (
      tab === 'overview' ||
      tab === 'mytasks' ||
      tab === 'inbox' ||
      tab === 'tasks' ||
      tab === 'documents' ||
      tab === 'guidelines' ||
      tab === 'ai' ||
      tab === 'portfolio'
    ) {
      return tab;
    }
    if (urlParams.assignee) return 'mytasks';
    return 'overview';
  });
  const urlReadOnly = urlParams.mode === 'readonly';
  const urlAssigneeRef = useRef<string>(urlParams.assignee);
  const [isSharedAssigneeView, setIsSharedAssigneeView] = useState<boolean>(
    Boolean(urlParams.assignee)
  );
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    user: null,
    hasUsers: false,
    dbEngine: 'sqlite',
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const isReadOnly = urlReadOnly || authStatus.user?.role === 'viewer';
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showThemePopover, setShowThemePopover] = useState(false);
  const [theme, setTheme] = useState<AppThemeConfig>(loadSavedTheme);
  const handleUpdateTheme = (next: AppThemeConfig) => {
    setTheme(next);
    saveAndApplyTheme(next);
  };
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
  const [globalToast, setGlobalToast] = useState<{
    msg: string;
    kind: 'ok' | 'err' | 'info';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [projectPendingDelete, setProjectPendingDelete] = useState<string | null>(null);
  const [deletingProject, setDeletingProject] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const savedLang = window.localStorage.getItem('pm_ui_language_v1');
      if (savedLang === 'en' || savedLang === 'th') {
        return { ...DEFAULT_SETTINGS, language: savedLang };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });
  const [dbPath, setDbPath] = useState<string>('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showManagePhasesModal, setShowManagePhasesModal] = useState(false);
  const [showCustomFieldsModal, setShowCustomFieldsModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showIntegrationsModal, setShowIntegrationsModal] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Capture PWA Install Prompt (Add to Home Screen / Install Desktop Web App)
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      flashToast(tr(lang, 'ติดตั้งแอป Project Hub สำเร็จแล้ว!', 'Project Hub app installed!'));
    }
  };
  const [allTasks, setAllTasks] = useState<CrossProjectTask[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<ProjectTemplate[]>([]);
  const [myName, setMyName] = useState<string>(() => {
    if (urlParams.assignee) return urlParams.assignee;
    try {
      return window.localStorage.getItem('pm_my_name') ?? '';
    } catch {
      return '';
    }
  });
  const handleChangeMyName = (name: string) => {
    setMyName(name);
    if (!urlAssigneeRef.current) {
      try {
        window.localStorage.setItem('pm_my_name', name);
      } catch {
        // ignore
      }
    }
  };
  const handleClearSharedAssigneeView = () => {
    urlAssigneeRef.current = '';
    setIsSharedAssigneeView(false);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('assignee')) {
        url.searchParams.delete('assignee');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // ignore
    }
  };
  const [archivedInboxIds, setArchivedInboxIds] = useState<string[]>(loadArchivedInboxIds);
  const handleChangeArchivedInboxIds = (next: string[]) => {
    setArchivedInboxIds(next);
    try {
      window.localStorage.setItem('pm_inbox_archived_ids_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
  };
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [docToAnalyze, setDocToAnalyze] = useState<DocumentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const flashToast = (msg: string, kind: 'ok' | 'err' | 'info' = 'ok') => {
    setGlobalToast({ msg, kind });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => setGlobalToast(null),
      kind === 'err' ? 5000 : 3200
    );
  };

  const reportError = (err: unknown, fallbackTh: string, fallbackEn: string) => {
    const detail = err instanceof Error ? err.message : '';
    const msg = detail ? `${tr(lang, fallbackTh, fallbackEn)}: ${detail}` : tr(lang, fallbackTh, fallbackEn);
    flashToast(msg, 'err');
  };

  const loadAll = useCallback(async (preferredProjectId?: string | null) => {
    setLoadError(null);
    try {
      const [dbInfo, auth] = await Promise.all([
        window.voxpilot.db.getInfo().catch(() => ({ dbPath: '', dbEngine: 'sqlite' as const })),
        window.voxpilot.auth
          ? window.voxpilot.auth.getStatus().catch(
              () => ({ user: null, hasUsers: false, dbEngine: 'sqlite' }) as AuthStatus
            )
          : Promise.resolve({ user: null, hasUsers: false, dbEngine: 'sqlite' } as AuthStatus),
      ]);
      setDbPath(dbInfo.dbPath);
      setAuthStatus(auth);
      if (auth.user?.displayName && !urlAssigneeRef.current) {
        setMyName(auth.user.displayName);
      }

      // If team auth is active and user is not signed in yet, show clean Login Gate
      if (auth.hasUsers && !auth.user) {
        setProjects([]);
        setBundle(null);
        setAllTasks([]);
        setSavedTemplates([]);
        return;
      }

      const [list, loadedSettings, crossTasks, tpls] = await Promise.all([
        window.voxpilot.projects.list(),
        window.voxpilot.settings.get(),
        window.voxpilot.tasks.listAll().catch(() => [] as CrossProjectTask[]),
        window.voxpilot.templates.list().catch(() => [] as ProjectTemplate[]),
      ]);
      setProjects(list);
      setSettings((prev) => {
        let localLang: AppLanguage | null = null;
        try {
          const saved = window.localStorage.getItem('pm_ui_language_v1');
          if (saved === 'th' || saved === 'en') localLang = saved;
        } catch {
          // ignore
        }
        return {
          ...prev,
          ...loadedSettings,
          language: localLang ?? loadedSettings.language,
        };
      });
      setAllTasks(crossTasks);
      setSavedTemplates(tpls);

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
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        setShowAuthModal(true);
        return;
      }
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshCurrent = useCallback(
    async (projectId?: string) => {
      const targetId = projectId ?? selectedProjectId;
      const [list, crossTasks, tpls] = await Promise.all([
        window.voxpilot.projects.list(),
        window.voxpilot.tasks.listAll().catch(() => [] as CrossProjectTask[]),
        window.voxpilot.templates.list().catch(() => [] as ProjectTemplate[]),
      ]);
      setProjects(list);
      setAllTasks(crossTasks);
      setSavedTemplates(tpls);
      if (targetId) {
        const detail = await window.voxpilot.projects.getBundle(targetId);
        setBundle(detail);
      } else {
        setBundle(null);
      }
    },
    [selectedProjectId]
  );

  // Global Keyboard Shortcuts (/, N, M, I, D, T, ?, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTyping =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        setShowShortcutsModal(false);
        setShowAlertsPopover(false);
        setShowProfileMenu(false);
        setShowThemePopover(false);
        return;
      }
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '?') {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setOpenAddTaskOnTab(true);
        setActiveTab('tasks');
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setActiveTab('mytasks');
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        setActiveTab('inbox');
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setActiveTab('overview');
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setActiveTab('tasks');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const patchBundleState = useCallback(
    (
      updater: (prev: ProjectDetailBundle) => { project: ProjectWithStats; tasks: Task[] } | null
    ) => {
      setBundle((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        if (!next) return prev;
        const stats = computeProjectStats(next.tasks, prev.documents, prev.guidelines);
        const projectWithStats: ProjectWithStats = { ...next.project, stats };
        const recommendations = computeNextStepRecommendations(
          projectWithStats,
          next.tasks,
          prev.documents,
          prev.guidelines
        );
        const alerts = computeProjectAlerts(projectWithStats, next.tasks);
        setProjects((list) =>
          list.map((p) => (p.id === projectWithStats.id ? projectWithStats : p))
        );
        return {
          ...prev,
          project: projectWithStats,
          tasks: next.tasks,
          recommendations,
          alerts,
        };
      });
    },
    []
  );

  const handleUpdateProject = async (input: UpdateProjectInput) => {
    if (guardReadOnly()) return;
    const prevBundle = bundle;
    if (bundle && bundle.project.id === input.id) {
      patchBundleState((prev) => {
        if (prev.project.id !== input.id) return null;
        return {
          project: {
            ...prev.project,
            ...input,
            customPhases: input.customPhases ?? prev.project.customPhases,
            customCategories: input.customCategories ?? prev.project.customCategories,
            customFields: input.customFields ?? prev.project.customFields,
            automationRules: input.automationRules ?? prev.project.automationRules,
            teamMembers: input.teamMembers ?? prev.project.teamMembers,
          },
          tasks: prev.tasks,
        };
      });
    }
    try {
      const updated = await window.voxpilot.projects.update(input);
      if (updated) {
        patchBundleState((prev) => {
          if (prev.project.id !== input.id) return null;
          return {
            project: { ...prev.project, ...updated, stats: prev.project.stats },
            tasks: prev.tasks,
          };
        });
      }
      if (!bundle || bundle.project.id !== input.id) {
        await refreshCurrent(input.id);
      }
    } catch (err) {
      if (prevBundle) setBundle(prevBundle);
      reportError(err, 'บันทึกข้อมูลโปรเจ็คไม่สำเร็จ', 'Failed to update project');
      throw err;
    }
  };

  const handleSaveCustomCategories = async (nextCategories: string[]) => {
    if (!bundle || guardReadOnly()) return;
    const prevBundle = bundle;
    patchBundleState((prev) => ({
      project: { ...prev.project, customCategories: nextCategories },
      tasks: prev.tasks,
    }));
    try {
      await window.voxpilot.projects.update({
        id: bundle.project.id,
        customCategories: nextCategories,
      });
      flashToast(tr(lang, 'บันทึกหมวดหมู่เรียบร้อยแล้ว', 'Categories saved'));
    } catch (err) {
      setBundle(prevBundle);
      reportError(err, 'บันทึกหมวดหมู่ไม่สำเร็จ', 'Failed to save categories');
    }
  };

  const handleDeleteCategory = async (categoryName: string) => {
    if (!bundle || guardReadOnly()) return;
    const clean = categoryName.trim();
    const lower = clean.toLowerCase();
    const prevBundle = bundle;
    const nextCategories = (bundle.project.customCategories ?? []).filter(
      (c) => c.trim().toLowerCase() !== lower
    );
    const affected = bundle.tasks.filter((t) =>
      (t.tags ?? []).some((tag) => tag.trim().toLowerCase() === lower)
    );
    // 0ms optimistic update
    patchBundleState((prev) => ({
      project: { ...prev.project, customCategories: nextCategories },
      tasks: prev.tasks.map((t) =>
        (t.tags ?? []).some((tag) => tag.trim().toLowerCase() === lower)
          ? { ...t, tags: (t.tags ?? []).filter((tag) => tag.trim().toLowerCase() !== lower) }
          : t
      ),
    }));
    try {
      await Promise.all([
        window.voxpilot.projects.update({
          id: bundle.project.id,
          customCategories: nextCategories,
        }),
        ...affected.map((task) =>
          window.voxpilot.tasks.update({
            id: task.id,
            tags: (task.tags ?? []).filter((tag) => tag.trim().toLowerCase() !== lower),
            actor: myName || 'Team',
          })
        ),
      ]);
      setAllTasks((prev) =>
        prev.map((t) =>
          affected.some((a) => a.id === t.id)
            ? { ...t, tags: (t.tags ?? []).filter((tag) => tag.trim().toLowerCase() !== lower) }
            : t
        )
      );
      flashToast(
        tr(
          lang,
          affected.length > 0
            ? `ลบหมวดหมู่ "${clean}" และถอดออกจาก ${affected.length} งานแล้ว`
            : `ลบหมวดหมู่ "${clean}" เรียบร้อยแล้ว`,
          affected.length > 0
            ? `Deleted "${clean}" and removed it from ${affected.length} task(s)`
            : `Deleted category "${clean}"`
        )
      );
    } catch (err) {
      setBundle(prevBundle);
      reportError(err, 'ลบหมวดหมู่ไม่สำเร็จ', 'Failed to delete category');
    }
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

  const handleSaveCustomPhases = async (nextPhases: PhaseDefinition[]) => {
    if (!bundle) return;
    await handleUpdateProject({
      id: bundle.project.id,
      customPhases: nextPhases,
    });
    flashToast(tr(lang, 'อัปเดตรายการเฟสเรียบร้อยแล้ว', 'Project phases updated'));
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
      flashToast(
        tr(
          lang,
          `ลบเฟส "${target.shortLabel}" แล้ว (งานในเฟสถูกย้ายเป็น "ยังไม่ระบุเฟส")`,
          `Deleted phase "${target.shortLabel}" (tasks moved to Unassigned)`
        )
      );
    }
  };

  const handleDeleteProject = (projectId: string) => {
    if (guardReadOnly()) return;
    setShowProfileMenu(false);
    setProjectPendingDelete(projectId);
  };

  const confirmDeleteProject = async () => {
    if (!projectPendingDelete) return;
    setDeletingProject(true);
    try {
      await window.voxpilot.projects.delete(projectPendingDelete);
      setProjectPendingDelete(null);
      await loadAll(null);
      flashToast(tr(lang, 'ลบโปรเจ็คเรียบร้อยแล้ว', 'Project deleted'));
    } catch (err) {
      reportError(err, 'ลบโปรเจ็คไม่สำเร็จ', 'Failed to delete project');
    } finally {
      setDeletingProject(false);
    }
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
    if ((input.status ?? 'todo') === 'done' && (input.dependsOn?.length ?? 0) > 0) {
      const taskPool = [
        ...(bundle?.tasks ?? []),
        ...allTasks.filter((t) => !bundle?.tasks.some((bt) => bt.id === t.id)),
      ];
      const unresolved = getUnresolvedDependencies(input.dependsOn, taskPool);
      if (unresolved.length > 0) {
        flashToast(formatDependencyBlockedMessage(unresolved, lang), 'err');
        return;
      }
    }
    try {
      const created = await window.voxpilot.tasks.create(input);
      if (bundle && bundle.project.id === created.projectId) {
        patchBundleState((prev) => {
          if (prev.project.id !== created.projectId) return null;
          if (prev.tasks.some((t) => t.id === created.id)) return null;
          return { project: prev.project, tasks: [...prev.tasks, created] };
        });
        setAllTasks((prev) =>
          prev.some((t) => t.id === created.id)
            ? prev
            : [
                ...prev,
                {
                  ...created,
                  projectName: bundle.project.name,
                  projectCode: bundle.project.code,
                  projectPhases: bundle.project.customPhases,
                },
              ]
        );
      } else {
        await refreshCurrent();
      }
    } catch (err) {
      reportError(err, 'สร้างงานไม่สำเร็จ', 'Failed to create task');
    }
  };

  const handleUpdateTask = async (input: UpdateTaskInput) => {
    if (guardReadOnly()) return;
    const taskPool = [
      ...(bundle?.tasks ?? []),
      ...allTasks.filter((t) => !bundle?.tasks.some((bt) => bt.id === t.id)),
    ];
    const existingTask = taskPool.find((t) => t.id === input.id);
    if (existingTask && input.status === 'done') {
      const candidateDeps =
        input.dependsOn !== undefined ? input.dependsOn : existingTask.dependsOn ?? [];
      const unresolved = getUnresolvedDependencies(
        candidateDeps,
        taskPool,
        existingTask.id
      );
      if (unresolved.length > 0) {
        flashToast(formatDependencyBlockedMessage(unresolved, lang), 'err');
        return;
      }
    }
    const prevBundle = bundle;
    const prevAllTasks = allTasks;
    // 0ms optimistic update (functional updater prevents race conditions during bulk saves)
    patchBundleState((prev) => {
      if (!prev.tasks.some((t) => t.id === input.id)) return null;
      return {
        project: prev.project,
        tasks: prev.tasks.map((t) =>
          t.id === input.id
            ? ({ ...t, ...input, updatedAt: new Date().toISOString() } as Task)
            : t
        ),
      };
    });
    setAllTasks((prev) =>
      prev.map((t) =>
        t.id === input.id
          ? ({ ...t, ...input, updatedAt: new Date().toISOString() } as CrossProjectTask)
          : t
      )
    );
    try {
      const updated = await window.voxpilot.tasks.update(input);
      if (updated) {
        patchBundleState((prev) => {
          if (prev.project.id !== updated.projectId) return null;
          return {
            project: prev.project,
            tasks: prev.tasks.map((t) => (t.id === updated.id ? updated : t)),
          };
        });
        setAllTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t))
        );
      }
    } catch (err) {
      if (prevBundle) setBundle(prevBundle);
      setAllTasks(prevAllTasks);
      reportError(err, 'บันทึกงานไม่สำเร็จ', 'Failed to update task');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (guardReadOnly()) return;
    const prevBundle = bundle;
    const prevAllTasks = allTasks;
    // 0ms optimistic removal
    patchBundleState((prev) => {
      if (!prev.tasks.some((t) => t.id === taskId)) return null;
      return {
        project: prev.project,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
      };
    });
    setAllTasks((prev) => prev.filter((t) => t.id !== taskId));
    try {
      await window.voxpilot.tasks.delete(taskId);
    } catch (err) {
      if (prevBundle) setBundle(prevBundle);
      setAllTasks(prevAllTasks);
      reportError(err, 'ลบงานไม่สำเร็จ', 'Failed to delete task');
    }
  };

  const handleDuplicateTask = async (taskId: string) => {
    if (guardReadOnly()) return;
    try {
      const copy = await window.voxpilot.tasks.duplicate(taskId);
      if (copy) {
        if (bundle && bundle.project.id === copy.projectId) {
          patchBundleState((prev) => {
            if (prev.project.id !== copy.projectId) return null;
            return { project: prev.project, tasks: [...prev.tasks, copy] };
          });
          setAllTasks((prev) => [
            ...prev,
            {
              ...copy,
              projectName: bundle.project.name,
              projectCode: bundle.project.code,
              projectPhases: bundle.project.customPhases,
            },
          ]);
        } else {
          await refreshCurrent();
        }
        flashToast(tr(lang, `คัดลอกงาน "${copy.title}" เรียบร้อยแล้ว`, `Duplicated "${copy.title}"`));
      }
    } catch (err) {
      reportError(err, 'คัดลอกงานไม่สำเร็จ', 'Failed to duplicate task');
    }
  };

  const handleSaveCustomFields = async (nextFields: CustomFieldDefinition[]) => {
    if (!bundle || guardReadOnly()) return;
    await handleUpdateProject({ id: bundle.project.id, customFields: nextFields });
    flashToast(tr(lang, 'อัปเดตฟิลด์กำหนดเองเรียบร้อยแล้ว', 'Custom fields updated'));
  };

  const handleSaveAutomationRules = async (nextRules: AutomationRule[]) => {
    if (!bundle || guardReadOnly()) return;
    await handleUpdateProject({ id: bundle.project.id, automationRules: nextRules });
    flashToast(tr(lang, 'บันทึกกฎทำงานอัตโนมัติเรียบร้อยแล้ว', 'Workflow rules saved'));
  };

  const handleSaveProjectTemplate = async (name: string, description: string) => {
    if (!bundle || guardReadOnly()) return;
    await window.voxpilot.templates.saveFromProject({
      projectId: bundle.project.id,
      name,
      description,
    });
    await refreshCurrent();
    flashToast(tr(lang, `บันทึกแม่แบบ "${name}" เรียบร้อยแล้ว`, `Saved template "${name}"`));
  };

  const handleDeleteProjectTemplate = async (templateId: string) => {
    if (guardReadOnly()) return;
    await window.voxpilot.templates.delete(templateId);
    await refreshCurrent();
    flashToast(tr(lang, 'ลบแม่แบบโปรเจ็คแล้ว', 'Template deleted'));
  };

  const handleSaveWebhook = async (webhookUrl: string, webhookPlatform: WebhookPlatform) => {
    if (!bundle || guardReadOnly()) return;
    await handleUpdateProject({
      id: bundle.project.id,
      webhookUrl,
      webhookPlatform,
    });
  };

  const handleExportProjectIcs = () => {
    if (!bundle) return;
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
    flashToast(
      tr(
        lang,
        `ส่งออกปฏิทิน .ics สำเร็จ (${eventCount} รายการ) — นำเข้า Google Calendar / Outlook ได้ทันที`,
        `Exported .ics calendar (${eventCount} events)`
      )
    );
  };

  const handleNotifyTaskWebhook = async (task: Task) => {
    if (!bundle) return;
    const url = (bundle.project.webhookUrl ?? '').trim();
    if (!url) {
      setShowIntegrationsModal(true);
      flashToast(
        tr(
          lang,
          'กรุณาตั้งค่า Webhook URL ของแชททีมก่อนส่งแจ้งเตือนครับ',
          'Configure a team chat Webhook URL first'
        )
      );
      return;
    }
    const res = await window.voxpilot.integrations.sendWebhook({
      webhookUrl: url,
      platform: bundle.project.webhookPlatform ?? 'teams',
      title: `[${bundle.project.code}] ${task.title}`,
      text: buildTaskNotificationText(bundle.project.name, bundle.project.code, task),
    });
    if (res.ok) {
      flashToast(tr(lang, 'ส่งแจ้งเตือนงานนี้เข้าแชททีมเรียบร้อยแล้ว!', 'Task alert sent to team chat!'));
    } else {
      flashToast(res.error || tr(lang, 'ส่งแจ้งเตือนไม่สำเร็จ', 'Failed to send notification'));
    }
  };

  const handleOpenProjectTask = async (projectId: string, taskId: string) => {
    if (selectedProjectId !== projectId) {
      await handleSelectProject(projectId, false);
    }
    setHighlightedTaskId(taskId);
    setActiveTab('tasks');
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
    const keys = Object.keys(partial);
    const isLanguageOnly = keys.length === 1 && keys[0] === 'language' && partial.language;

    // Persist language locally & apply optimistic UI state immediately (0ms latency)
    if (partial.language) {
      try {
        window.localStorage.setItem('pm_ui_language_v1', partial.language);
      } catch {
        // ignore
      }
    }

    if (isLanguageOnly) {
      setSettings((prev) => ({ ...prev, language: partial.language! }));
      if (!isReadOnly) {
        void window.voxpilot.settings.save({ language: partial.language }).catch(() => {
          // non-blocking background sync
        });
      }
      return;
    }

    if (guardReadOnly()) return;
    setSettings((prev) => ({ ...prev, ...partial }));
    const updated = await window.voxpilot.settings.save(partial);
    setSettings(updated);
  };

  const lang: AppLanguage = settings.language === 'en' ? 'en' : 'th';

  const openTaskCount = bundle
    ? bundle.tasks.filter((t) => t.status !== 'done').length
    : 0;

  const myOpenTasksCount = allTasks.filter((t) => {
    if (t.status === 'done') return false;
    if (!myName.trim()) return true;
    const w = myName.trim().toLowerCase();
    return (
      t.owner.trim().toLowerCase() === w ||
      t.assignee.trim().toLowerCase() === w ||
      (t.subtasks ?? []).some((st) => st.owner.trim().toLowerCase() === w)
    );
  }).length;

  const inboxUnreadCount = buildInboxNotifications(allTasks, myName, lang).filter(
    (n) => !archivedInboxIds.includes(n.id)
  ).length;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: tr(lang, 'ภาพรวม (Dashboard)', 'Dashboard'), icon: LayoutGrid },
    {
      id: 'mytasks',
      label: tr(lang, 'งานของฉัน (My Tasks)', 'My Tasks'),
      icon: CheckCircle2,
      badge: myOpenTasksCount > 0 ? myOpenTasksCount : undefined,
    },
    {
      id: 'inbox',
      label: tr(lang, 'กล่องแจ้งเตือน (Inbox)', 'Inbox'),
      icon: Inbox,
      badge: inboxUnreadCount > 0 ? inboxUnreadCount : undefined,
    },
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
    <div className="ambient-canvas flex h-[100dvh] w-screen overflow-hidden text-slate-900">
      {/* === LEFT EXECUTIVE SIDEBAR (Desktop & Tablet md+) === */}
      <aside
        style={{ backgroundColor: 'var(--theme-sidebar)' }}
        className={`relative z-30 hidden md:flex h-full shrink-0 flex-col justify-between border-r border-white/10 py-4 text-white transition-all duration-200 ${
          sidebarExpanded ? 'w-[228px]' : 'w-[72px]'
        }`}
      >
        <div>
          {/* Top Brand Mark + Expand/Collapse Button */}
          <div
            className={`mb-5 flex items-center border-b border-white/10 pb-4 ${
              sidebarExpanded ? 'justify-between px-4' : 'flex-col gap-2.5 px-2'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-2.5 text-left focus:outline-none"
              title="Project Management"
            >
              <span
                style={{ backgroundColor: 'var(--theme-accent)' }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tracking-tight text-white shadow-xs ring-1 ring-white/15"
              >
                PM
              </span>
              {sidebarExpanded && (
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold tracking-tight text-white leading-tight">
                    Project Hub
                  </div>
                  <div className="truncate text-[10px] font-medium text-slate-400">
                    Enterprise Suite
                  </div>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={toggleSidebar}
              title={
                sidebarExpanded
                  ? tr(lang, 'ย่อแถบเมนู (ไอคอนอย่างเดียว)', 'Collapse sidebar')
                  : tr(lang, 'กางแถบเมนู (แสดงชื่อเมนู)', 'Expand sidebar')
              }
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white transition"
            >
              {sidebarExpanded ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Primary Nav Items — Structured Executive Highlight */}
          <nav className="space-y-1 px-2.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`relative flex w-full items-center transition ${
                    sidebarExpanded
                      ? 'justify-between gap-2 py-2.5 pl-3 pr-2.5'
                      : 'justify-center py-2.5 px-2'
                  } ${
                    active
                      ? 'sidebar-active-item font-semibold'
                      : 'rounded-lg text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-[17px] w-[17px] shrink-0" />
                    {sidebarExpanded && <span className="truncate text-xs">{item.label}</span>}
                  </span>

                  {item.badge !== undefined && (
                    <span
                      style={
                        active
                          ? { backgroundColor: 'var(--theme-accent)', color: '#FFFFFF' }
                          : undefined
                      }
                      className={`${
                        sidebarExpanded
                          ? 'flex h-5 min-w-[20px] items-center justify-center rounded-md px-1.5 text-[10px] font-semibold tabular-nums'
                          : 'absolute right-1.5 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-md px-1 text-[9px] font-semibold tabular-nums'
                      } ${active ? '' : 'bg-white/15 text-slate-100'}`}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {bundle && (
              <div className="my-3 border-t border-white/10 pt-3 space-y-1">
                <button
                  type="button"
                  onClick={() => setShowManagePhasesModal(true)}
                  title={tr(lang, 'จัดการเฟสโปรเจ็ค', 'Manage Phases')}
                  className={`flex w-full items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition ${
                    sidebarExpanded ? 'gap-2.5 py-2 pl-3 pr-2.5 text-xs' : 'justify-center py-2.5 px-2'
                  }`}
                >
                  <Layers className="h-[17px] w-[17px] shrink-0" />
                  {sidebarExpanded && (
                    <span className="truncate">{tr(lang, 'จัดการเฟส', 'Phases')}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => openImportAnalyze()}
                  title={tr(lang, 'นำเข้าเอกสาร Excel/PDF/Word', 'Import Files')}
                  className={`flex w-full items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition ${
                    sidebarExpanded ? 'gap-2.5 py-2 pl-3 pr-2.5 text-xs' : 'justify-center py-2.5 px-2'
                  }`}
                >
                  <FileUp className="h-[17px] w-[17px] shrink-0" />
                  {sidebarExpanded && (
                    <span className="truncate">{tr(lang, 'นำเข้าเอกสาร', 'Import')}</span>
                  )}
                </button>
              </div>
            )}
          </nav>
        </div>

        {/* Bottom Settings Button on Executive Sidebar */}
        <div className="border-t border-white/10 px-2.5 pt-3">
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title={tr(lang, 'ตั้งค่า & ฐานข้อมูล', 'Settings & DB')}
            className={`flex w-full items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition ${
              sidebarExpanded ? 'gap-2.5 py-2 pl-3 pr-2.5 text-xs' : 'justify-center py-2.5 px-2'
            }`}
          >
            <Settings className="h-[17px] w-[17px] shrink-0" />
            {sidebarExpanded && (
              <span className="truncate">{tr(lang, 'ตั้งค่า & ฐานข้อมูล', 'Settings & DB')}</span>
            )}
          </button>
        </div>
      </aside>

      {/* === RIGHT MAIN COLUMN (Top Header + Main Workspace) === */}
      <div className="flex flex-1 min-w-0 flex-col bg-slate-50 overflow-hidden">
        {isReadOnly && (
          <div
            style={{ backgroundColor: 'var(--theme-sidebar)' }}
            className="flex shrink-0 items-center justify-center gap-2 px-4 py-1.5 text-[11.5px] font-medium text-white"
          >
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

        {/* === EXECUTIVE WHITE TOP HEADER BAR === */}
        <header className="relative z-30 flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 backdrop-blur-md px-3.5 md:px-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {/* Left: Mobile Menu + Unified Project Switcher + Inline Status Metrics */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowMobileDrawer(true)}
              aria-label="Open menu"
              style={{ backgroundColor: 'var(--theme-sidebar)' }}
              className="flex md:hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-2xs"
            >
              <Menu className="h-4 w-4" />
            </button>
            {bundle ? (
              <>
                <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-slate-50/70 pl-1.5 pr-1 hover:border-slate-300/90 hover:bg-white transition min-w-0">
                  <span
                    style={{ backgroundColor: 'var(--theme-sidebar)' }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold tracking-tight text-white shadow-2xs"
                  >
                    {bundle.project.code.slice(0, 2)}
                  </span>
                  <div className="relative min-w-0 max-w-[155px] sm:max-w-[200px] xl:max-w-[235px]">
                    <select
                      value={bundle.project.id}
                      onChange={(e) => void handleSelectProject(e.target.value)}
                      title={bundle.project.name}
                      className="w-full appearance-none bg-transparent pl-1 pr-5 text-[12.5px] font-semibold text-slate-900 focus:outline-none cursor-pointer truncate"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-0.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  </div>
                  <span className="h-4 w-px bg-slate-200/90 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    title={tr(lang, 'สร้างโปรเจ็คใหม่', 'New Project')}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Inline Project Countdown & Health Chips (Single-line, zero wrap) */}
                <div className="hidden 2xl:flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <span
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium tabular-nums whitespace-nowrap ${
                      daysToTarget !== null && daysToTarget < 0
                        ? 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/70'
                        : daysToTarget !== null && daysToTarget <= 7
                        ? 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200/70'
                        : 'bg-slate-100/80 text-slate-600'
                    }`}
                  >
                    <CalendarClock className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    {daysToTarget !== null ? (
                      daysToTarget >= 0 ? (
                        <span>
                          {tr(lang, `เหลือ ${daysToTarget} วัน`, `${daysToTarget}d left`)}
                        </span>
                      ) : (
                        <span className="font-semibold">
                          {tr(
                            lang,
                            `เลยเป้า ${Math.abs(daysToTarget)} วัน`,
                            `Overdue ${Math.abs(daysToTarget)}d`
                          )}
                        </span>
                      )
                    ) : (
                      <span className="text-slate-400">
                        {tr(lang, 'ยังไม่ตั้งเป้า', 'No target')}
                      </span>
                    )}
                  </span>

                  <span
                    title={tr(lang, 'คะแนนสุขภาพโปรเจ็ค (Project Health Score)', 'Project Health Score')}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-medium tabular-nums whitespace-nowrap ${
                      bundle.project.stats.healthScore >= 80
                        ? 'bg-emerald-50/90 text-emerald-700 ring-1 ring-inset ring-emerald-200/70'
                        : bundle.project.stats.healthScore >= 60
                        ? 'bg-amber-50/90 text-amber-700 ring-1 ring-inset ring-amber-200/70'
                        : 'bg-rose-50/90 text-rose-700 ring-1 ring-inset ring-rose-200/70'
                    }`}
                  >
                    <HeartPulse className="h-3.5 w-3.5 shrink-0" />
                    <strong className="font-semibold">{bundle.project.stats.healthScore}</strong>
                    <span className="opacity-65">/100</span>
                  </span>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="theme-btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold shadow-2xs whitespace-nowrap shrink-0"
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                {tr(lang, 'สร้างโปรเจ็คใหม่', 'New Project')}
              </button>
            )}
          </div>

          {/* Center: Sleek Command Search + Compact Single-Line Focus Segmented Control */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <div className="flex h-9 items-center rounded-lg border border-slate-200/90 bg-slate-50/70 px-2.5 w-44 xl:w-56 focus-within:border-slate-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-slate-900/5 transition">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && globalSearch.trim() && activeTab === 'overview') {
                    setActiveTab('tasks');
                  }
                }}
                placeholder={tr(lang, 'ค้นหางาน, Owner...', 'Search tasks...')}
                className="w-full min-w-0 bg-transparent pl-2 pr-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {globalSearch ? (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : (
                <kbd className="hidden xl:inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-1 font-mono text-[10px] font-medium text-slate-400">
                  /
                </kbd>
              )}
            </div>

            <div className="inline-flex h-9 items-center rounded-lg bg-slate-100/90 p-0.5 ring-1 ring-inset ring-slate-200/80 shrink-0 whitespace-nowrap">
              {(
                [
                  {
                    id: 'all',
                    label: tr(lang, 'ทั้งหมด', 'All'),
                    title: tr(lang, 'แสดงงานทั้งหมด', 'Show all tasks'),
                    count: undefined,
                  },
                  {
                    id: 'due_soon',
                    label: tr(lang, '7 วัน', '7d'),
                    title: tr(lang, 'งานใกล้ครบกำหนดใน 7 วัน', 'Tasks due within 7 days'),
                    count: dueSoonCount,
                  },
                  {
                    id: 'attention',
                    label: tr(lang, 'ค้าง/Hold', 'Hold'),
                    title: tr(lang, 'งานเลยกำหนดหรือสถานะ Hold', 'Overdue or on-hold tasks'),
                    count: attentionCount,
                  },
                ] as Array<{ id: DashboardFocus; label: string; title: string; count?: number }>
              ).map((item) => {
                const active = activeTab === 'overview' && dashboardFocus === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.title}
                    onClick={() => {
                      setDashboardFocus(item.id);
                      if (activeTab !== 'overview') setActiveTab('overview');
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] whitespace-nowrap transition ${
                      active
                        ? 'bg-white text-slate-900 font-semibold shadow-2xs ring-1 ring-slate-900/5'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.count !== undefined && item.count > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums ${
                          item.id === 'attention'
                            ? 'bg-rose-100/90 text-rose-700'
                            : 'bg-amber-100/90 text-amber-700'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Cleanly Grouped Cloud Status + Primary Share CTA + Borderless Utility Icons */}
          <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
            {authStatus.dbEngine === 'postgres' && (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                title={tr(
                  lang,
                  'Supabase Cloud (24/7) เชื่อมต่อแล้ว · คลิกเพื่อจัดการบัญชีทีม & สิทธิ์',
                  'Supabase Cloud (24/7) connected · Click to manage team accounts & roles'
                )}
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200/70 bg-emerald-50/50 px-2.5 text-[11.5px] font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 whitespace-nowrap shrink-0 transition"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-700/80" />
                <span className="hidden xl:inline max-w-[110px] truncate">
                  {authStatus.user ? authStatus.user.displayName : 'Supabase'}
                </span>
              </button>
            )}

            {installPrompt && (
              <button
                type="button"
                onClick={() => void handleInstallPwa()}
                title={tr(lang, 'ติดตั้งเป็นแอปบนเครื่อง / มือถือ (PWA)', 'Install as App (PWA)')}
                className="hidden sm:inline-flex h-9 w-9 xl:w-auto xl:px-2.5 items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 bg-white text-[11.5px] font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 whitespace-nowrap shrink-0 transition"
              >
                <Smartphone className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span className="hidden xl:inline">{tr(lang, 'ติดตั้งแอป', 'Install')}</span>
              </button>
            )}

            {/* Primary CTA: Share with Team */}
            {bundle && (
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                title={tr(lang, 'แชร์โปรเจ็คกับทีม & ซิงก์เรียลไทม์', 'Share with Team')}
                className="theme-btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold shadow-2xs whitespace-nowrap shrink-0"
              >
                <Share2 className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{tr(lang, 'แชร์ทีม', 'Share')}</span>
                {onlineCount > 1 && (
                  <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums">
                    {onlineCount}
                  </span>
                )}
              </button>
            )}

            <span className="hidden sm:block h-5 w-px bg-slate-200/80 mx-0.5 shrink-0" />

            {/* TH / EN Compact Segmented Switch */}
            <div
              title={tr(lang, 'เปลี่ยนภาษา (ไทย / English)', 'Switch Language (TH / EN)')}
              className="hidden sm:inline-flex h-9 items-center rounded-lg bg-slate-100/90 p-0.5 ring-1 ring-inset ring-slate-200/80 text-[11px] font-semibold shrink-0 whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => void handleSaveSettings({ language: 'th' })}
                className={`h-8 rounded-md px-2 transition ${
                  lang === 'th'
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-900/5'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                TH
              </button>
              <button
                type="button"
                onClick={() => void handleSaveSettings({ language: 'en' })}
                className={`h-8 rounded-md px-2 transition ${
                  lang === 'en'
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-900/5'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            {/* Utility Icon Cluster (Clean ghost-hover style — zero box clutter) */}
            <div className="flex items-center gap-0.5 shrink-0">
              {/* LIVE THEME COLOR CUSTOMIZER POPOVER */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowThemePopover((v) => !v);
                    setShowAlertsPopover(false);
                    setShowProfileMenu(false);
                  }}
                  title={tr(lang, 'ปรับสีธีม (Theme Customizer)', 'Customize Theme Colors')}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                    showThemePopover
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Palette className="h-[17px] w-[17px]" />
                </button>

              {showThemePopover && (
                <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-xl text-xs space-y-3.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <Palette className="h-4 w-4" style={{ color: 'var(--theme-sidebar)' }} />
                      {tr(lang, 'ปรับสีธีมองค์กร (Theme)', 'Corporate Theme')}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUpdateTheme({ ...THEME_PRESETS[0] })}
                      title={tr(lang, 'รีเซ็ตเป็นธีมมาตรฐาน', 'Reset to default')}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {tr(lang, 'รีเซ็ต', 'Reset')}
                    </button>
                  </div>

                  {/* 6 Curated Executive Presets */}
                  <div>
                    <div className="mb-2 text-[11px] font-semibold text-slate-500">
                      {tr(lang, 'ชุดสีมาตรฐานองค์กร', 'Executive Presets')}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {THEME_PRESETS.map((preset) => {
                        const isSelected = theme.presetId === preset.presetId;
                        return (
                          <button
                            key={preset.presetId}
                            type="button"
                            onClick={() => handleUpdateTheme({ ...preset })}
                            className={`flex items-center gap-2 rounded-lg border p-2 text-left transition ${
                              isSelected
                                ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            <span className="flex shrink-0 -space-x-1">
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-white"
                                style={{ backgroundColor: preset.sidebar }}
                              />
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-white"
                                style={{ backgroundColor: preset.hero }}
                              />
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-white"
                                style={{ backgroundColor: preset.accent }}
                              />
                            </span>
                            <span className="truncate text-[11px]">
                              {lang === 'en' ? preset.nameEn : preset.nameTh}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4 Custom Color Pickers */}
                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-2 text-[11px] font-semibold text-slate-500">
                      {tr(lang, 'กำหนดสีเอง (Custom Colors)', 'Custom Colors')}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { key: 'sidebar', label: tr(lang, 'แถบเมนูหลัก', 'Sidebar') },
                          { key: 'hero', label: tr(lang, 'แถบหัวโปรเจ็ค', 'Header Banner') },
                          { key: 'accent', label: tr(lang, 'สีเน้นหลัก', 'Primary Accent') },
                          { key: 'cyan', label: tr(lang, 'สีกราฟรอง', 'Chart Accent') },
                        ] as const
                      ).map((item) => (
                        <label
                          key={item.key}
                          className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 hover:border-slate-300"
                        >
                          <span className="text-[11px] font-medium text-slate-700">
                            {item.label}
                          </span>
                          <input
                            type="color"
                            value={theme[item.key]}
                            onChange={(e) => {
                              const val = e.target.value;
                              handleUpdateTheme({
                                ...theme,
                                presetId: 'custom',
                                [item.key]: val,
                                ...(item.key === 'hero' ? { heroTo: val } : {}),
                              });
                            }}
                            className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Alerts Bell Icon */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowAlertsPopover((v) => !v);
                  setShowProfileMenu(false);
                  setShowThemePopover(false);
                }}
                title={tr(lang, 'การแจ้งเตือนเดดไลน์และงานติดขัด', 'Alerts & Deadlines')}
                className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition ${
                  showAlertsPopover
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Bell className="h-[17px] w-[17px]" />
                {alerts.length > 0 && (
                  <span
                    className={`absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-white ${
                      criticalAlertCount > 0 ? 'bg-rose-600' : 'bg-amber-500'
                    }`}
                  />
                )}
              </button>

              {showAlertsPopover && (
                <div className="absolute right-0 top-10 z-50 w-96 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                  <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {tr(
                        lang,
                        `การแจ้งเตือนเดดไลน์ & ความเสี่ยง (${alerts.length})`,
                        `Alerts & Deadlines (${alerts.length})`
                      )}
                    </span>
                    <button
                      onClick={() => setShowAlertsPopover(false)}
                      className="text-[11px] text-slate-400 hover:text-slate-900"
                    >
                      {tr(lang, 'ปิด', 'Close')}
                    </button>
                  </div>

                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {alerts.length === 0 ? (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-center text-xs font-medium text-emerald-800">
                        {tr(lang, 'ไม่พบงานเลยกำหนด หรืองานสถานะ Hold', 'No overdue or on-hold tasks')}
                      </div>
                    ) : (
                      alerts.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => handleAlertClick(a)}
                          className={`flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                            a.severity === 'critical'
                              ? 'border-rose-200 bg-rose-50/60 hover:bg-rose-50'
                              : 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
                          }`}
                        >
                          <AlertTriangle
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              a.severity === 'critical' ? 'text-rose-600' : 'text-amber-600'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900">{a.title}</div>
                            <div className="mt-0.5 text-[11px] text-slate-600">{a.detail}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            </div>

            {/* Project Options Dropdown Menu */}
            {bundle && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu((v) => !v);
                    setShowAlertsPopover(false);
                    setShowThemePopover(false);
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                    showProfileMenu
                      ? 'border-slate-300 bg-slate-100 text-slate-900'
                      : 'border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                  title={tr(
                    lang,
                    `เมนูจัดการโปรเจ็ค · ${bundle.project.name}`,
                    `Project Actions · ${bundle.project.name}`
                  )}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {showProfileMenu && (
                  <div className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-xs">
                    <div className="border-b border-slate-100 px-2.5 py-2 mb-1">
                      <div className="font-semibold text-slate-900 truncate">{bundle.project.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {currentCat?.badge ?? bundle.project.category} ·{' '}
                        {tr(lang, 'เป้าหมาย', 'Target')} {bundle.project.targetGoLive || 'TBD'}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowEditModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <Edit2 className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'แก้ไขข้อมูลโปรเจ็ค', 'Edit Project Details')}
                    </button>
                    <button
                      onClick={() => void handleExportProjectExcel(bundle.project.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-emerald-700 hover:bg-emerald-50 transition"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      {tr(lang, 'ส่งออกแผนงานเป็น Excel (.xlsx)', 'Export Tasks to Excel (.xlsx)')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        handleExportProjectIcs();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'ส่งออกปฏิทิน (.ics — Google / Outlook)', 'Export Calendar (.ics)')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowIntegrationsModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <BellRing className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'แจ้งเตือนแชททีม (Webhook)', 'Team Chat Webhook')}
                    </button>
                    <button
                      onClick={() => void handleExportProjectReport(bundle.project.id, 'pdf')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'ส่งออกรายงานสถานะ (PDF)', 'Export Status Report (PDF)')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowManagePhasesModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <Layers className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'จัดการเฟสโปรเจ็ค', 'Manage Phases')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowCustomFieldsModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'ฟิลด์ข้อมูลกำหนดเอง', 'Custom Fields')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowRulesModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <Zap className="h-3.5 w-3.5 text-amber-600" />
                      {tr(lang, 'กฎทำงานอัตโนมัติ (Rules)', 'Workflow Rules')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowTemplatesModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'บันทึกเป็นแม่แบบ (Template)', 'Save as Template')}
                    </button>
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowShortcutsModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-700 hover:bg-slate-100 transition"
                    >
                      <Keyboard className="h-3.5 w-3.5 text-slate-500" />
                      {tr(lang, 'คีย์ลัดคีย์บอร์ด (?)', 'Keyboard Shortcuts (?)')}
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      onClick={() => void handleDeleteProject(bundle.project.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-rose-600 hover:bg-rose-50 transition"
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

        {/* Main Scrollable Workspace */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto px-3 py-4 pb-24 md:px-6 md:py-5 md:pb-6">
          {globalToast && (
            <div
              className={`fixed bottom-5 right-5 z-[65] flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-sm ${
                globalToast.kind === 'err'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : globalToast.kind === 'info'
                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {globalToast.kind === 'err' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${
                    globalToast.kind === 'info' ? 'text-blue-600' : 'text-emerald-600'
                  }`}
                />
              )}
              <span className="leading-snug">{globalToast.msg}</span>
              <button
                type="button"
                onClick={() => setGlobalToast(null)}
                className="ml-1 rounded p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center text-xs font-medium text-slate-400">
                {tr(lang, 'กำลังโหลดหน้าจอ...', 'Loading view...')}
              </div>
            }
          >
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              {tr(lang, 'กำลังโหลดฐานข้อมูล...', 'Loading database...')}
            </div>
          ) : authStatus.hasUsers && !authStatus.user ? (
            <div className="soft-card flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <div
                style={{ backgroundColor: 'var(--theme-sidebar)' }}
                className="flex h-12 w-12 items-center justify-center rounded-xl text-white shadow-sm"
              >
                <Shield className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900">
                  {tr(lang, 'กรุณาเข้าสู่ระบบเพื่อเข้าถึงข้อมูลทีม', 'Sign in to access your team workspace')}
                </h2>
                <p className="max-w-md text-xs text-slate-500">
                  {tr(
                    lang,
                    'ระบบเปิดใช้งานการยืนยันตัวตนแล้ว กรุณาลงชื่อเข้าใช้ด้วยบัญชีสมาชิกทีมของคุณเพื่อดูหรือแก้ไขโปรเจ็ค',
                    'Team authentication is enabled. Please sign in with your team account to view or edit projects.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="theme-btn-primary inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-xs font-semibold shadow-sm transition"
              >
                <Shield className="h-4 w-4" />
                {tr(lang, 'เข้าสู่ระบบ (Sign In)', 'Sign In')}
              </button>
            </div>
          ) : loadError ? (
            <div className="soft-card flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertTriangle className="h-10 w-10 text-rose-600" />
              <h2 className="text-base font-bold text-slate-900">
                {tr(lang, 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ฐานข้อมูลได้', 'Unable to connect to server')}
              </h2>
              <p className="max-w-md text-xs text-slate-500">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void loadAll(selectedProjectId);
                }}
                className="theme-btn-primary rounded-lg px-5 py-2 text-xs font-semibold transition"
              >
                {tr(lang, 'ลองเชื่อมต่อใหม่', 'Retry Connection')}
              </button>
            </div>
          ) : activeTab === 'mytasks' ? (
            <MyTasksTab
              lang={lang}
              allTasks={allTasks}
              projects={projects}
              myName={myName}
              isReadOnly={isReadOnly}
              initialProjectFilter={urlParams.tab === 'mytasks' || urlParams.assignee ? urlParams.project : ''}
              isSharedAssigneeView={isSharedAssigneeView}
              onChangeMyName={handleChangeMyName}
              onClearSharedAssigneeView={handleClearSharedAssigneeView}
              onUpdateTask={handleUpdateTask}
              onCreateTask={handleCreateTask}
              onOpenProjectTask={(pid, tid) => void handleOpenProjectTask(pid, tid)}
            />
          ) : activeTab === 'inbox' ? (
            <InboxTab
              lang={lang}
              allTasks={allTasks}
              myName={myName}
              archivedIds={archivedInboxIds}
              onChangeArchivedIds={handleChangeArchivedInboxIds}
              onOpenProjectTask={(pid, tid) => void handleOpenProjectTask(pid, tid)}
            />
          ) : activeTab === 'portfolio' ? (
            <PortfolioTab
              lang={lang}
              projects={projects}
              allTasks={allTasks}
              activeProjectId={selectedProjectId}
              onSelectProject={(id) => handleSelectProject(id, true)}
              onCreateNew={() => setShowCreateModal(true)}
              onExportReport={handleExportProjectReport}
            />
          ) : !bundle ? (
            <div className="soft-card flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <div
                style={{ backgroundColor: 'var(--theme-sidebar)' }}
                className="flex h-14 w-14 items-center justify-center rounded-xl text-white shadow-sm"
              >
                <Briefcase className="h-7 w-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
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
                className="theme-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold shadow-sm transition"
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
                  onOpenDocuments={() => setActiveTab('documents')}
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
                  onOpenShareModal={() => setShowShareModal(true)}
                  onlineCount={onlineCount}
                  onExportExcel={() => handleExportProjectExcel(bundle.project.id)}
                  onExportPdf={() => handleExportProjectReport(bundle.project.id, 'pdf')}
                />
              )}

              {activeTab === 'tasks' && (
                <TasksTab
                  lang={lang}
                  projectId={bundle.project.id}
                  currentPhase={bundle.project.phase}
                  phases={projectPhases}
                  customCategories={bundle.project.customCategories ?? []}
                  onSaveCustomCategories={handleSaveCustomCategories}
                  onDeleteCategory={handleDeleteCategory}
                  customFields={bundle.project.customFields ?? []}
                  tasks={bundle.tasks}
                  teamMembers={bundle.project.teamMembers ?? []}
                  myName={myName}
                  searchQuery={globalSearch}
                  highlightedTaskId={highlightedTaskId}
                  openAddInitially={openAddTaskOnTab}
                  onConsumedOpenAdd={() => setOpenAddTaskOnTab(false)}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onDuplicateTask={handleDuplicateTask}
                  onDeleteTask={handleDeleteTask}
                  onAddCustomPhase={handleAddCustomPhase}
                  onOpenManagePhases={() => setShowManagePhasesModal(true)}
                  onOpenManageCustomFields={() => setShowCustomFieldsModal(true)}
                  onOpenManageRules={() => setShowRulesModal(true)}
                  onOpenIntegrations={() => setShowIntegrationsModal(true)}
                  onNotifyTaskWebhook={handleNotifyTaskWebhook}
                  onExportIcs={handleExportProjectIcs}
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
                  currentUserName={authStatus.user?.displayName || myName}
                  isReadOnly={isReadOnly}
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
          </Suspense>
        </main>

        {/* === MOBILE BOTTOM NAVIGATION BAR (< md) === */}
        <nav
          aria-label="Mobile navigation"
          className="mobile-safe-bottom fixed inset-x-0 bottom-0 z-30 flex md:hidden items-center justify-around border-t border-slate-200 bg-white/95 px-2 pt-2 backdrop-blur-md shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
        >
          {(
            [
              { id: 'overview' as ActiveTab, label: tr(lang, 'ภาพรวม', 'Home'), icon: LayoutGrid },
              {
                id: 'mytasks' as ActiveTab,
                label: tr(lang, 'งานฉัน', 'My Tasks'),
                icon: CheckCircle2,
                badge: myOpenTasksCount,
              },
              {
                id: 'tasks' as ActiveTab,
                label: tr(lang, 'งาน', 'Tasks'),
                icon: ListTodo,
                badge: openTaskCount,
              },
              {
                id: 'inbox' as ActiveTab,
                label: tr(lang, 'แจ้งเตือน', 'Inbox'),
                icon: Inbox,
                badge: inboxUnreadCount,
              },
            ] as Array<{
              id: ActiveTab;
              label: string;
              icon: React.FC<{ className?: string }>;
              badge?: number;
            }>
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                style={active ? { color: 'var(--theme-sidebar)' } : undefined}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-semibold transition ${
                  active ? '' : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    style={{ backgroundColor: 'var(--theme-accent)' }}
                    className="absolute right-1.5 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold text-white"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowMobileDrawer(true)}
            className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-semibold text-slate-400"
          >
            <Menu className="h-5 w-5" />
            <span>{tr(lang, 'เพิ่มเติม', 'More')}</span>
          </button>
        </nav>
      </div>

      {/* === MOBILE SLIDE-OVER NAVIGATION DRAWER (< md) === */}
      {showMobileDrawer && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            onClick={() => setShowMobileDrawer(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          />
          <aside
            style={{ backgroundColor: 'var(--theme-sidebar)' }}
            className="relative z-10 flex h-full w-[264px] flex-col justify-between p-4 text-white shadow-2xl"
          >
            <div className="space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: 'var(--theme-accent)' }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white"
                  >
                    PM
                  </span>
                  <span className="text-sm font-semibold">Project Hub</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileDrawer(false)}
                  className="rounded-xl p-1.5 text-white/80 hover:bg-white/15"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setShowMobileDrawer(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                        active ? 'bg-white text-[var(--theme-sidebar)]' : 'text-white/85 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.badge !== undefined && (
                        <span className="rounded-md bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {bundle && (
                <div className="border-t border-white/15 pt-3 space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileDrawer(false);
                      setShowManagePhasesModal(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-white/85 hover:bg-white/10"
                  >
                    <Layers className="h-4 w-4" />
                    {tr(lang, 'จัดการเฟสโปรเจ็ค', 'Manage Phases')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileDrawer(false);
                      openImportAnalyze();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-white/85 hover:bg-white/10"
                  >
                    <FileUp className="h-4 w-4" />
                    {tr(lang, 'นำเข้าเอกสาร', 'Import Files')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileDrawer(false);
                      setShowIntegrationsModal(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-white/85 hover:bg-white/10"
                  >
                    <BellRing className="h-4 w-4" />
                    {tr(lang, 'แจ้งแชททีม & ปฏิทิน .ics', 'Chat & Calendar .ics')}
                  </button>
                </div>
              )}
            </div>

            <div className="border-t border-white/15 pt-3 space-y-1.5">
              {installPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileDrawer(false);
                    void handleInstallPwa();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-white"
                >
                  <Smartphone className="h-4 w-4" />
                  {tr(lang, 'ติดตั้งเป็นแอป (PWA)', 'Install App (PWA)')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowMobileDrawer(false);
                  setShowSettingsModal(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/10"
              >
                <Settings className="h-4 w-4" />
                {tr(lang, 'ตั้งค่า & ฐานข้อมูล', 'Settings & DB')}
              </button>
            </div>
          </aside>
        </div>
      )}

      <Suspense fallback={null}>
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
          savedTemplates={savedTemplates}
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
          dbEngine={authStatus.dbEngine}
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
          onUpdatePhases={handleSaveCustomPhases}
          onDeletePhase={handleDeleteCustomPhase}
        />
      )}

      {showShareModal && bundle && (
        <ShareTeamModal
          lang={lang}
          bundle={bundle}
          allTasks={allTasks}
          activeTab={activeTab}
          onlineCount={onlineCount}
          isReadOnly={isReadOnly}
          onClose={() => setShowShareModal(false)}
          onUpdateTeamMembers={handleUpdateTeamMembers}
        />
      )}

      {showCustomFieldsModal && bundle && (
        <ManageCustomFieldsModal
          lang={lang}
          fields={bundle.project.customFields ?? []}
          onClose={() => setShowCustomFieldsModal(false)}
          onSave={handleSaveCustomFields}
        />
      )}

      {showRulesModal && bundle && (
        <WorkflowRulesModal
          lang={lang}
          rules={bundle.project.automationRules ?? []}
          onClose={() => setShowRulesModal(false)}
          onSave={handleSaveAutomationRules}
        />
      )}

      {showTemplatesModal && bundle && (
        <SaveTemplateModal
          lang={lang}
          projectName={bundle.project.name}
          savedTemplates={savedTemplates}
          onClose={() => setShowTemplatesModal(false)}
          onSaveTemplate={handleSaveProjectTemplate}
          onDeleteTemplate={handleDeleteProjectTemplate}
        />
      )}

      {showShortcutsModal && (
        <ShortcutsHelpModal lang={lang} onClose={() => setShowShortcutsModal(false)} />
      )}

      {showIntegrationsModal && bundle && (
        <IntegrationsModal
          lang={lang}
          bundle={bundle}
          onClose={() => setShowIntegrationsModal(false)}
          onSaveWebhook={handleSaveWebhook}
          onExportedIcs={(count) =>
            flashToast(
              tr(
                lang,
                `ดาวน์โหลดปฏิทิน .ics สำเร็จ (${count} รายการ)`,
                `Downloaded .ics calendar (${count} events)`
              )
            )
          }
        />
      )}

      {showAuthModal && (
        <AuthModal
          lang={lang}
          authStatus={authStatus}
          dbPath={dbPath}
          onClose={() => setShowAuthModal(false)}
          onAuthChanged={(next) => {
            setAuthStatus(next);
            if (next.user?.displayName && !urlAssigneeRef.current) {
              handleChangeMyName(next.user.displayName);
            }
            setLoading(true);
            void loadAll(selectedProjectId);
          }}
        />
      )}
      {projectPendingDelete && (
        <ConfirmDialog
          lang={lang}
          title={tr(lang, 'ยืนยันลบโปรเจ็ค', 'Delete Project')}
          description={tr(
            lang,
            'คุณต้องการลบโปรเจ็คนี้พร้อมงาน เอกสาร และไฟล์แนบทั้งหมดในฐานข้อมูลหรือไม่? การลบนี้ไม่สามารถย้อนกลับได้',
            'Are you sure you want to delete this project along with all its tasks, documents, and files? This cannot be undone.'
          )}
          confirmLabel={tr(lang, 'ลบโปรเจ็ค', 'Delete Project')}
          busy={deletingProject}
          onConfirm={confirmDeleteProject}
          onCancel={() => setProjectPendingDelete(null)}
        />
      )}
      </Suspense>
    </div>
  );
}

export default App;
