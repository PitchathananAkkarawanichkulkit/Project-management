import { contextBridge, ipcRenderer } from 'electron';
import type {
  AiRequestInput,
  AiResponseOutput,
  ApplyDocumentPlanInput,
  ApplyDocumentPlanResult,
  AppSettings,
  ApprovalStatus,
  AuthStatus,
  AuthUser,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
  CrossProjectTask,
  DocumentAnalysisPlan,
  DocumentItem,
  GuidelineItem,
  ImportedFilePayload,
  LiveSyncEvent,
  ProjectDetailBundle,
  ProjectFileItem,
  ProjectTemplate,
  ProjectWithStats,
  ShareInfo,
  Task,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
  UploadProjectFileInput,
  UserRole,
  WebhookPlatform,
} from '../shared/types';

export interface VoxPilotBridge {
  projects: {
    list: () => Promise<ProjectWithStats[]>;
    getBundle: (projectId: string) => Promise<ProjectDetailBundle | null>;
    create: (input: CreateProjectInput) => Promise<ProjectDetailBundle>;
    update: (input: UpdateProjectInput) => Promise<ProjectWithStats | null>;
    delete: (projectId: string) => Promise<boolean>;
    exportReport: (payload: {
      projectId: string;
      format: 'pdf' | 'html';
    }) => Promise<{ saved: boolean; filePath?: string }>;
    exportExcel: (projectId: string) => Promise<{ saved: boolean; filePath?: string }>;
  };
  tasks: {
    listAll: () => Promise<CrossProjectTask[]>;
    create: (input: CreateTaskInput) => Promise<Task>;
    update: (input: UpdateTaskInput) => Promise<Task | null>;
    duplicate: (taskId: string) => Promise<Task | null>;
    delete: (taskId: string) => Promise<boolean>;
  };
  templates: {
    list: () => Promise<ProjectTemplate[]>;
    saveFromProject: (payload: {
      projectId: string;
      name: string;
      description?: string;
    }) => Promise<ProjectTemplate | null>;
    delete: (templateId: string) => Promise<boolean>;
  };
  docs: {
    create: (input: CreateDocInput) => Promise<DocumentItem>;
    update: (input: UpdateDocInput) => Promise<DocumentItem | null>;
    delete: (docId: string) => Promise<boolean>;
    importMarkdown: () => Promise<{ title: string; content: string; filePath: string } | null>;
    pickAndImportFiles: () => Promise<ImportedFilePayload[]>;
    parseDroppedFile: (payload: {
      fileName: string;
      bytes: number[];
    }) => Promise<ImportedFilePayload>;
    analyzeAndPlan: (payload: {
      projectId?: string | null;
      docs: Array<{ title: string; content: string }>;
    }) => Promise<DocumentAnalysisPlan>;
    applyPlan: (input: ApplyDocumentPlanInput) => Promise<ApplyDocumentPlanResult>;
    exportMarkdown: (payload: {
      title: string;
      content: string;
    }) => Promise<{ saved: boolean; filePath?: string }>;
    exportPdf: (payload: {
      title: string;
      content: string;
      projectName: string;
    }) => Promise<{ saved: boolean; filePath?: string }>;
  };
  files: {
    list: (projectId: string) => Promise<ProjectFileItem[]>;
    upload: (input: UploadProjectFileInput) => Promise<ProjectFileItem>;
    download: (
      fileId: string,
      fileName: string,
      externalUrl?: string
    ) => Promise<{ saved: boolean; filePath?: string }>;
    preview: (fileId: string, externalUrl?: string) => Promise<void>;
    delete: (fileId: string) => Promise<boolean>;
  };
  guidelines: {
    toggle: (id: string, isCompleted: boolean) => Promise<GuidelineItem | null>;
  };
  ai: {
    ask: (input: AiRequestInput) => Promise<AiResponseOutput>;
    clear: (projectId: string) => Promise<boolean>;
  };
  settings: {
    get: () => Promise<AppSettings>;
    save: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  };
  db: {
    getInfo: () => Promise<{ dbPath: string }>;
    backup: () => Promise<{ saved: boolean; filePath?: string }>;
    restore: () => Promise<{ restored: boolean; filePath?: string }>;
  };
  share: {
    getInfo: () => Promise<ShareInfo>;
    subscribeEvents?: (onEvent: (event: LiveSyncEvent) => void) => () => void;
  };
  integrations: {
    sendWebhook: (payload: {
      webhookUrl: string;
      platform: WebhookPlatform;
      title: string;
      text: string;
    }) => Promise<{ ok: boolean; status?: number; error?: string }>;
  };
  auth?: {
    getStatus: () => Promise<AuthStatus>;
    login: (payload: {
      username: string;
      password: string;
    }) => Promise<{ ok: boolean; user?: AuthUser; token?: string; error?: string }>;
    register: (payload: {
      username: string;
      displayName: string;
      password: string;
      role?: UserRole;
    }) => Promise<{ ok: boolean; user?: AuthUser; token?: string; error?: string }>;
    logout: () => Promise<void>;
    listUsers: () => Promise<AuthUser[]>;
    deleteUser: (userId: string) => Promise<boolean>;
  };
}

const api: VoxPilotBridge = {
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    getBundle: (projectId) => ipcRenderer.invoke('projects:getBundle', projectId),
    create: (input) => ipcRenderer.invoke('projects:create', input),
    update: (input) => ipcRenderer.invoke('projects:update', input),
    delete: (projectId) => ipcRenderer.invoke('projects:delete', projectId),
    exportReport: (payload) => ipcRenderer.invoke('projects:exportReport', payload),
    exportExcel: (projectId) => ipcRenderer.invoke('projects:exportExcel', projectId),
  },
  tasks: {
    listAll: () => ipcRenderer.invoke('tasks:listAll'),
    create: (input) => ipcRenderer.invoke('tasks:create', input),
    update: (input) => ipcRenderer.invoke('tasks:update', input),
    duplicate: (taskId) => ipcRenderer.invoke('tasks:duplicate', taskId),
    delete: (taskId) => ipcRenderer.invoke('tasks:delete', taskId),
  },
  templates: {
    list: () => ipcRenderer.invoke('templates:list'),
    saveFromProject: (payload) => ipcRenderer.invoke('templates:saveFromProject', payload),
    delete: (templateId) => ipcRenderer.invoke('templates:delete', templateId),
  },
  docs: {
    create: (input) => ipcRenderer.invoke('docs:create', input),
    update: (input) => ipcRenderer.invoke('docs:update', input),
    delete: (docId) => ipcRenderer.invoke('docs:delete', docId),
    importMarkdown: () => ipcRenderer.invoke('docs:importMarkdown'),
    pickAndImportFiles: () => ipcRenderer.invoke('docs:pickAndImportFiles'),
    parseDroppedFile: (payload) => ipcRenderer.invoke('docs:parseDroppedFile', payload),
    analyzeAndPlan: (payload) => ipcRenderer.invoke('docs:analyzeAndPlan', payload),
    applyPlan: (input) => ipcRenderer.invoke('docs:applyPlan', input),
    exportMarkdown: (payload) => ipcRenderer.invoke('docs:exportMarkdown', payload),
    exportPdf: (payload) => ipcRenderer.invoke('docs:exportPdf', payload),
  },
  files: {
    list: (projectId) => ipcRenderer.invoke('files:list', projectId),
    upload: (input) => ipcRenderer.invoke('files:upload', input),
    download: (fileId, fileName, externalUrl) =>
      ipcRenderer.invoke('files:download', { fileId, fileName, externalUrl }),
    preview: (fileId, externalUrl) =>
      ipcRenderer.invoke('files:preview', { fileId, externalUrl }),
    delete: (fileId) => ipcRenderer.invoke('files:delete', fileId),
  },
  guidelines: {
    toggle: (id, isCompleted) =>
      ipcRenderer.invoke('guidelines:toggle', { id, isCompleted }),
  },
  ai: {
    ask: (input) => ipcRenderer.invoke('ai:ask', input),
    clear: (projectId) => ipcRenderer.invoke('ai:clear', projectId),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (partial) => ipcRenderer.invoke('settings:save', partial),
  },
  db: {
    getInfo: () => ipcRenderer.invoke('db:getInfo'),
    backup: () => ipcRenderer.invoke('db:backup'),
    restore: () => ipcRenderer.invoke('db:restore'),
  },
  share: {
    getInfo: () => ipcRenderer.invoke('share:getInfo'),
  },
  integrations: {
    sendWebhook: (payload) => ipcRenderer.invoke('integrations:sendWebhook', payload),
  },
};

contextBridge.exposeInMainWorld('voxpilot', api);
