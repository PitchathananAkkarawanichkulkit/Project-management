import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  computeNextStepRecommendations,
  computeProjectAlerts,
  computeProjectStats,
} from '../shared/advisor';
import {
  applyTaskUpdateWithRules,
  DEFAULT_AUTOMATION_RULES,
} from '../shared/automation';
import { getBlueprintForCategory, getDocumentTemplate } from '../shared/templates';
import type {
  AiActionType,
  AiMessage,
  AppSettings,
  ApprovalStatus,
  AutomationRule,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
  CrossProjectTask,
  CustomFieldDefinition,
  DocCategory,
  DocStatus,
  DocumentItem,
  GuidelineItem,
  PhaseDefinition,
  Project,
  ProjectCategory,
  ProjectDetailBundle,
  ProjectPhase,
  ProjectStatus,
  ProjectTemplate,
  ProjectWithStats,
  SubTask,
  Task,
  TaskActivity,
  TaskAttachment,
  TaskComment,
  TaskPriority,
  TaskStatus,
  TeamMember,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
  UserRole,
  WebhookPlatform,
} from '../shared/types';
import { VoxPilotDatabase } from '../electron/db';

export interface MssqlConfig {
  server: string;
  database: string;
  auth: 'windows' | 'sql';
  odbcDriver?: string;
  port?: number;
  user?: string;
  password?: string;
  encrypt?: boolean;
  trustServerCertificate?: boolean;
}

export interface StoredUserRecord {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

const DEFAULT_SETTINGS: AppSettings = {
  language: 'th',
  aiProvider: 'demo',
  geminiApiKey: '',
  geminiModel: 'gemini-4-neon',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  openaiBaseUrl: 'https://api.openai.com/v1',
};

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
}

function safeJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// Dynamic require wrapper so mssql/msnodesqlv8 stay external and never fail TypeScript without @types/mssql
type SqlPool = {
  request: () => SqlRequest;
  close: () => Promise<void>;
};

type SqlRequest = {
  input: (name: string, value: unknown) => SqlRequest;
  query: (sqlText: string) => Promise<{ recordset: Array<Record<string, unknown>> }>;
};

type SqlModule = {
  ConnectionPool: new (config: Record<string, unknown>) => SqlPool & {
    connect: () => Promise<SqlPool>;
  };
};

function loadSqlDriver(auth: 'windows' | 'sql'): SqlModule {
  if (auth === 'windows') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('mssql/msnodesqlv8') as SqlModule;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('mssql') as SqlModule;
}

function buildPoolConfig(cfg: MssqlConfig, databaseOverride?: string): Record<string, unknown> {
  const dbName = databaseOverride ?? cfg.database;
  if (cfg.auth === 'windows') {
    const driver = cfg.odbcDriver || 'ODBC Driver 18 for SQL Server';
    return {
      server: cfg.server,
      database: dbName,
      driver: 'msnodesqlv8',
      options: {
        trustedConnection: true,
        trustServerCertificate: true,
      },
      connectionString: `Driver={${driver}};Server=${cfg.server};Database=${dbName};Trusted_Connection=yes;TrustServerCertificate=yes;`,
    };
  }
  return {
    server: cfg.server,
    port: cfg.port ?? 1433,
    database: dbName,
    user: cfg.user ?? '',
    password: cfg.password ?? '',
    options: {
      encrypt: cfg.encrypt ?? false,
      trustServerCertificate: cfg.trustServerCertificate ?? true,
    },
  };
}

export class MssqlProjectDatabase {
  private pool: SqlPool | null = null;
  private config: MssqlConfig;

  constructor(config: MssqlConfig) {
    this.config = {
      ...config,
      server: (config.server || 'localhost').trim(),
      database: (config.database || 'ProjectManagementPM').replace(/[\[\];'"]/g, '').trim() || 'ProjectManagementPM',
      auth: config.auth === 'sql' ? 'sql' : 'windows',
    };
  }

  getPath(): string {
    return `MSSQL://${this.config.server}/${this.config.database} (${
      this.config.auth === 'windows' ? 'Windows Auth' : 'SQL Auth'
    })`;
  }

  private req(): SqlRequest {
    if (!this.pool) {
      throw new Error('Microsoft SQL Server pool is not initialized');
    }
    return this.pool.request();
  }

  private async queryAll<T = Record<string, unknown>>(
    sqlText: string,
    params?: Record<string, unknown>
  ): Promise<T[]> {
    const r = this.req();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        r.input(k, v === undefined ? null : v);
      }
    }
    const res = await r.query(sqlText);
    return (res.recordset ?? []) as T[];
  }

  private async exec(sqlText: string, params?: Record<string, unknown>): Promise<void> {
    const r = this.req();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        r.input(k, v === undefined ? null : v);
      }
    }
    await r.query(sqlText);
  }

  async init(migrateFromSqlitePath?: string): Promise<void> {
    const sqlMod = loadSqlDriver(this.config.auth);

    // 1. Connect to master first to ensure target database exists automatically
    const masterPool = await new sqlMod.ConnectionPool(
      buildPoolConfig(this.config, 'master')
    ).connect();
    try {
      const safeDb = this.config.database;
      await masterPool
        .request()
        .input('dbName', safeDb)
        .query(`IF DB_ID(@dbName) IS NULL CREATE DATABASE [${safeDb}];`);
    } finally {
      await masterPool.close();
    }

    // 2. Connect to target database
    this.pool = await new sqlMod.ConnectionPool(buildPoolConfig(this.config)).connect();

    // 3. Auto-create & migrate all tables cleanly
    await this.ensureSchema();

    // 4. Optional one-time migration from legacy local SQLite DB if MS SQL is empty
    if (migrateFromSqlitePath && fs.existsSync(migrateFromSqlitePath)) {
      const existingProjects = await this.queryAll<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM dbo.projects'
      );
      if ((existingProjects[0]?.cnt ?? 0) === 0) {
        await this.importFromSqliteFile(migrateFromSqlitePath);
      }
    }
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.close();
      this.pool = null;
    }
  }

  private async ensureSchema(): Promise<void> {
    await this.exec(`
      IF OBJECT_ID(N'dbo.projects', N'U') IS NULL
      CREATE TABLE dbo.projects (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        name NVARCHAR(400) NOT NULL,
        code NVARCHAR(64) NOT NULL,
        category NVARCHAR(64) NOT NULL DEFAULT N'general',
        phase NVARCHAR(128) NOT NULL DEFAULT N'',
        status NVARCHAR(32) NOT NULL DEFAULT N'active',
        description NVARCHAR(MAX) NOT NULL DEFAULT N'',
        client_name NVARCHAR(300) NOT NULL DEFAULT N'',
        target_go_live NVARCHAR(32) NOT NULL DEFAULT N'',
        tech_stack NVARCHAR(MAX) NOT NULL DEFAULT N'',
        custom_phases_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        custom_fields_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        automation_rules_json NVARCHAR(MAX) NOT NULL DEFAULT N'',
        webhook_url NVARCHAR(1000) NOT NULL DEFAULT N'',
        webhook_platform NVARCHAR(32) NOT NULL DEFAULT N'teams',
        team_members_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        created_at NVARCHAR(64) NOT NULL,
        updated_at NVARCHAR(64) NOT NULL
      );

      IF OBJECT_ID(N'dbo.tasks', N'U') IS NULL
      CREATE TABLE dbo.tasks (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        project_id NVARCHAR(64) NOT NULL,
        title NVARCHAR(500) NOT NULL,
        description NVARCHAR(MAX) NOT NULL DEFAULT N'',
        phase NVARCHAR(128) NOT NULL DEFAULT N'',
        status NVARCHAR(32) NOT NULL DEFAULT N'todo',
        priority NVARCHAR(32) NOT NULL DEFAULT N'medium',
        owner NVARCHAR(200) NOT NULL DEFAULT N'',
        assignee NVARCHAR(200) NOT NULL DEFAULT N'',
        start_date NVARCHAR(32) NOT NULL DEFAULT N'',
        due_date NVARCHAR(32) NOT NULL DEFAULT N'',
        subtasks_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        tags_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        is_milestone BIT NOT NULL DEFAULT 0,
        depends_on_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        sort_order INT NOT NULL DEFAULT 0,
        comments_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        activities_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        custom_fields_json NVARCHAR(MAX) NOT NULL DEFAULT N'{}',
        approval_status NVARCHAR(32) NOT NULL DEFAULT N'none',
        approval_by NVARCHAR(200) NOT NULL DEFAULT N'',
        approval_at NVARCHAR(64) NOT NULL DEFAULT N'',
        approval_note NVARCHAR(MAX) NOT NULL DEFAULT N'',
        attachments_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        estimated_hours FLOAT NOT NULL DEFAULT 0,
        logged_minutes INT NOT NULL DEFAULT 0,
        timer_started_at NVARCHAR(64) NOT NULL DEFAULT N'',
        created_at NVARCHAR(64) NOT NULL,
        updated_at NVARCHAR(64) NOT NULL,
        CONSTRAINT FK_tasks_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
      );

      IF OBJECT_ID(N'dbo.documents', N'U') IS NULL
      CREATE TABLE dbo.documents (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        project_id NVARCHAR(64) NOT NULL,
        title NVARCHAR(500) NOT NULL,
        category NVARCHAR(64) NOT NULL,
        status NVARCHAR(32) NOT NULL DEFAULT N'draft',
        content NVARCHAR(MAX) NOT NULL DEFAULT N'',
        tags_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
        version INT NOT NULL DEFAULT 1,
        created_at NVARCHAR(64) NOT NULL,
        updated_at NVARCHAR(64) NOT NULL,
        CONSTRAINT FK_documents_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
      );

      IF OBJECT_ID(N'dbo.guidelines', N'U') IS NULL
      CREATE TABLE dbo.guidelines (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        project_id NVARCHAR(64) NOT NULL,
        phase NVARCHAR(128) NOT NULL DEFAULT N'',
        group_name NVARCHAR(200) NOT NULL DEFAULT N'',
        title NVARCHAR(500) NOT NULL,
        description NVARCHAR(MAX) NOT NULL DEFAULT N'',
        why_it_matters NVARCHAR(MAX) NOT NULL DEFAULT N'',
        is_completed BIT NOT NULL DEFAULT 0,
        priority NVARCHAR(32) NOT NULL DEFAULT N'high',
        CONSTRAINT FK_guidelines_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
      );

      IF OBJECT_ID(N'dbo.ai_messages', N'U') IS NULL
      CREATE TABLE dbo.ai_messages (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        project_id NVARCHAR(64) NOT NULL,
        role NVARCHAR(32) NOT NULL,
        content NVARCHAR(MAX) NOT NULL,
        action_type NVARCHAR(64) NOT NULL DEFAULT N'chat',
        created_at NVARCHAR(64) NOT NULL,
        CONSTRAINT FK_ai_messages_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
      );

      IF OBJECT_ID(N'dbo.project_templates', N'U') IS NULL
      CREATE TABLE dbo.project_templates (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        name NVARCHAR(300) NOT NULL,
        description NVARCHAR(MAX) NOT NULL DEFAULT N'',
        category NVARCHAR(64) NOT NULL DEFAULT N'general',
        payload_json NVARCHAR(MAX) NOT NULL DEFAULT N'{}',
        created_at NVARCHAR(64) NOT NULL
      );

      IF OBJECT_ID(N'dbo.settings', N'U') IS NULL
      CREATE TABLE dbo.settings (
        [key] NVARCHAR(128) NOT NULL PRIMARY KEY,
        [value] NVARCHAR(MAX) NOT NULL DEFAULT N''
      );

      IF OBJECT_ID(N'dbo.users', N'U') IS NULL
      CREATE TABLE dbo.users (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        username NVARCHAR(128) NOT NULL UNIQUE,
        display_name NVARCHAR(200) NOT NULL,
        role NVARCHAR(32) NOT NULL DEFAULT N'member',
        password_hash NVARCHAR(512) NOT NULL,
        created_at NVARCHAR(64) NOT NULL
      );
    `);
  }

  private async importFromSqliteFile(sqlitePath: string): Promise<void> {
    try {
      const legacy = new VoxPilotDatabase(sqlitePath);
      await legacy.init();
      const projects = legacy.listProjects();
      if (projects.length === 0) return;

      for (const p of projects) {
        const bundle = legacy.getProjectBundle(p.id);
        if (!bundle) continue;
        const prj = bundle.project;
        await this.exec(
          `INSERT INTO dbo.projects (
            id, name, code, category, phase, status, description, client_name, target_go_live, tech_stack,
            custom_phases_json, custom_fields_json, automation_rules_json, webhook_url, webhook_platform,
            team_members_json, created_at, updated_at
          ) VALUES (
            @id, @name, @code, @category, @phase, @status, @description, @clientName, @targetGoLive, @techStack,
            @customPhases, @customFields, @automationRules, @webhookUrl, @webhookPlatform,
            @teamMembers, @createdAt, @updatedAt
          )`,
          {
            id: prj.id,
            name: prj.name,
            code: prj.code,
            category: prj.category,
            phase: prj.phase,
            status: prj.status,
            description: prj.description,
            clientName: prj.clientName,
            targetGoLive: prj.targetGoLive,
            techStack: prj.techStack,
            customPhases: JSON.stringify(prj.customPhases ?? []),
            customFields: JSON.stringify(prj.customFields ?? []),
            automationRules: JSON.stringify(prj.automationRules ?? DEFAULT_AUTOMATION_RULES),
            webhookUrl: prj.webhookUrl ?? '',
            webhookPlatform: prj.webhookPlatform ?? 'teams',
            teamMembers: JSON.stringify(prj.teamMembers ?? []),
            createdAt: prj.createdAt,
            updatedAt: prj.updatedAt,
          }
        );

        for (const t of bundle.tasks) {
          await this.exec(
            `INSERT INTO dbo.tasks (
              id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date,
              subtasks_json, tags_json, is_milestone, depends_on_json, sort_order, comments_json, activities_json,
              custom_fields_json, approval_status, approval_by, approval_at, approval_note, attachments_json,
              estimated_hours, logged_minutes, timer_started_at, created_at, updated_at
            ) VALUES (
              @id, @projectId, @title, @description, @phase, @status, @priority, @owner, @assignee, @startDate, @dueDate,
              @subtasks, @tags, @isMilestone, @dependsOn, @sortOrder, @comments, @activities,
              @customFields, @approvalStatus, @approvalBy, @approvalAt, @approvalNote, @attachments,
              @estimatedHours, @loggedMinutes, @timerStartedAt, @createdAt, @updatedAt
            )`,
            {
              id: t.id,
              projectId: t.projectId,
              title: t.title,
              description: t.description,
              phase: t.phase,
              status: t.status,
              priority: t.priority,
              owner: t.owner,
              assignee: t.assignee,
              startDate: t.startDate,
              dueDate: t.dueDate,
              subtasks: JSON.stringify(t.subtasks ?? []),
              tags: JSON.stringify(t.tags ?? []),
              isMilestone: t.isMilestone ? 1 : 0,
              dependsOn: JSON.stringify(t.dependsOn ?? []),
              sortOrder: t.sortOrder ?? 0,
              comments: JSON.stringify(t.comments ?? []),
              activities: JSON.stringify(t.activities ?? []),
              customFields: JSON.stringify(t.customFields ?? {}),
              approvalStatus: t.approvalStatus ?? 'none',
              approvalBy: t.approvalBy ?? '',
              approvalAt: t.approvalAt ?? '',
              approvalNote: t.approvalNote ?? '',
              attachments: JSON.stringify(t.attachments ?? []),
              estimatedHours: t.estimatedHours ?? 0,
              loggedMinutes: t.loggedMinutes ?? 0,
              timerStartedAt: t.timerStartedAt ?? '',
              createdAt: t.createdAt,
              updatedAt: t.updatedAt,
            }
          );
        }

        for (const d of bundle.documents) {
          await this.exec(
            `INSERT INTO dbo.documents (id, project_id, title, category, status, content, tags_json, version, created_at, updated_at)
             VALUES (@id, @projectId, @title, @category, @status, @content, @tags, @version, @createdAt, @updatedAt)`,
            {
              id: d.id,
              projectId: d.projectId,
              title: d.title,
              category: d.category,
              status: d.status,
              content: d.content,
              tags: JSON.stringify(d.tags ?? []),
              version: d.version,
              createdAt: d.createdAt,
              updatedAt: d.updatedAt,
            }
          );
        }

        for (const g of bundle.guidelines) {
          await this.exec(
            `INSERT INTO dbo.guidelines (id, project_id, phase, group_name, title, description, why_it_matters, is_completed, priority)
             VALUES (@id, @projectId, @phase, @groupName, @title, @description, @why, @isCompleted, @priority)`,
            {
              id: g.id,
              projectId: g.projectId,
              phase: g.phase,
              groupName: g.groupName,
              title: g.title,
              description: g.description,
              why: g.whyItMatters,
              isCompleted: g.isCompleted ? 1 : 0,
              priority: g.priority,
            }
          );
        }

        for (const m of bundle.aiMessages) {
          await this.exec(
            `INSERT INTO dbo.ai_messages (id, project_id, role, content, action_type, created_at)
             VALUES (@id, @projectId, @role, @content, @actionType, @createdAt)`,
            {
              id: m.id,
              projectId: m.projectId,
              role: m.role,
              content: m.content,
              actionType: m.actionType,
              createdAt: m.createdAt,
            }
          );
        }
      }

      for (const tpl of legacy.listTemplates()) {
        await this.exec(
          `INSERT INTO dbo.project_templates (id, name, description, category, payload_json, created_at)
           VALUES (@id, @name, @description, @category, @payload, @createdAt)`,
          {
            id: tpl.id,
            name: tpl.name,
            description: tpl.description,
            category: tpl.category,
            payload: JSON.stringify({
              customPhases: tpl.customPhases,
              customFields: tpl.customFields,
              automationRules: tpl.automationRules,
              tasks: tpl.tasks,
            }),
            createdAt: tpl.createdAt,
          }
        );
      }

      await this.saveSettings(legacy.getSettings());
      console.log(
        `[MSSQL] Migrated ${projects.length} existing project(s) from SQLite -> ${this.config.database}`
      );
    } catch (err) {
      console.warn('[MSSQL] SQLite auto-migration skipped:', err);
    }
  }

  private mapProjectRow(row: Record<string, unknown>): Project {
    const rawRules = String(row.automation_rules_json ?? '');
    return {
      id: String(row.id),
      name: String(row.name),
      code: String(row.code),
      category: String(row.category ?? 'general') as ProjectCategory,
      phase: String(row.phase ?? '') as ProjectPhase,
      status: String(row.status ?? 'active') as ProjectStatus,
      description: String(row.description ?? ''),
      clientName: String(row.client_name ?? ''),
      targetGoLive: String(row.target_go_live ?? ''),
      techStack: String(row.tech_stack ?? ''),
      customPhases: safeJson<PhaseDefinition[]>(row.custom_phases_json, []).map((p) => ({
        ...p,
        isCustom: true,
      })),
      customFields: safeJson<CustomFieldDefinition[]>(row.custom_fields_json, []),
      automationRules: rawRules.trim()
        ? safeJson<AutomationRule[]>(rawRules, DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r })))
        : DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r })),
      webhookUrl: String(row.webhook_url ?? ''),
      webhookPlatform: (String(row.webhook_platform ?? 'teams') || 'teams') as WebhookPlatform,
      teamMembers: safeJson<TeamMember[]>(row.team_members_json, []),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapTaskRow(row: Record<string, unknown>): Task {
    const rawStatus = String(row.status ?? 'todo');
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      title: String(row.title),
      description: String(row.description ?? ''),
      phase: String(row.phase ?? '') as ProjectPhase,
      status: (rawStatus === 'blocked' ? 'hold' : rawStatus) as TaskStatus,
      priority: String(row.priority ?? 'medium') as TaskPriority,
      owner: String(row.owner ?? ''),
      assignee: String(row.assignee ?? ''),
      startDate: String(row.start_date ?? ''),
      dueDate: String(row.due_date ?? ''),
      subtasks: safeJson<SubTask[]>(row.subtasks_json, []),
      tags: safeJson<string[]>(row.tags_json, []),
      isMilestone: Boolean(row.is_milestone),
      dependsOn: safeJson<string[]>(row.depends_on_json, []),
      sortOrder: Number(row.sort_order ?? 0),
      comments: safeJson<TaskComment[]>(row.comments_json, []),
      activities: safeJson<TaskActivity[]>(row.activities_json, []),
      customFields: safeJson<Record<string, string>>(row.custom_fields_json, {}),
      approvalStatus: (String(row.approval_status ?? 'none') || 'none') as ApprovalStatus,
      approvalBy: String(row.approval_by ?? ''),
      approvalAt: String(row.approval_at ?? ''),
      approvalNote: String(row.approval_note ?? ''),
      attachments: safeJson<TaskAttachment[]>(row.attachments_json, []),
      estimatedHours: Number(row.estimated_hours ?? 0),
      loggedMinutes: Number(row.logged_minutes ?? 0),
      timerStartedAt: String(row.timer_started_at ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapDocRow(row: Record<string, unknown>): DocumentItem {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      title: String(row.title),
      category: String(row.category) as DocCategory,
      status: String(row.status) as DocStatus,
      content: String(row.content ?? ''),
      tags: safeJson<string[]>(row.tags_json, []),
      version: Number(row.version ?? 1),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapGuidelineRow(row: Record<string, unknown>): GuidelineItem {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      phase: String(row.phase ?? '') as ProjectPhase,
      groupName: String(row.group_name ?? ''),
      title: String(row.title),
      description: String(row.description ?? ''),
      whyItMatters: String(row.why_it_matters ?? ''),
      isCompleted: Boolean(row.is_completed),
      priority: String(row.priority ?? 'high') as TaskPriority,
    };
  }

  private mapAiMessageRow(row: Record<string, unknown>): AiMessage {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      role: (String(row.role) === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: String(row.content ?? ''),
      actionType: String(row.action_type ?? 'chat') as AiActionType,
      createdAt: String(row.created_at),
    };
  }

  private async touchProject(projectId: string): Promise<void> {
    await this.exec('UPDATE dbo.projects SET updated_at = @now WHERE id = @id', {
      now: nowIso(),
      id: projectId,
    });
  }

  async listProjects(): Promise<ProjectWithStats[]> {
    const rows = await this.queryAll('SELECT * FROM dbo.projects ORDER BY updated_at DESC');
    const projects = rows.map((r) => this.mapProjectRow(r));
    const allTasks = (await this.queryAll('SELECT * FROM dbo.tasks')).map((r) =>
      this.mapTaskRow(r)
    );
    const allDocs = (await this.queryAll('SELECT * FROM dbo.documents')).map((r) =>
      this.mapDocRow(r)
    );
    const allGuides = (await this.queryAll('SELECT * FROM dbo.guidelines')).map((r) =>
      this.mapGuidelineRow(r)
    );

    return projects.map((project) => ({
      ...project,
      stats: computeProjectStats(
        allTasks.filter((t) => t.projectId === project.id),
        allDocs.filter((d) => d.projectId === project.id),
        allGuides.filter((g) => g.projectId === project.id)
      ),
    }));
  }

  async getProject(projectId: string): Promise<Project | null> {
    const rows = await this.queryAll('SELECT * FROM dbo.projects WHERE id = @id', {
      id: projectId,
    });
    return rows.length > 0 ? this.mapProjectRow(rows[0]) : null;
  }

  async getProjectBundle(projectId: string): Promise<ProjectDetailBundle | null> {
    const project = await this.getProject(projectId);
    if (!project) return null;
    const [tasks, documents, guidelines, aiMessages] = await Promise.all([
      this.listTasks(projectId),
      this.listDocuments(projectId),
      this.listGuidelines(projectId),
      this.listAiMessages(projectId),
    ]);
    const stats = computeProjectStats(tasks, documents, guidelines);
    const recommendations = computeNextStepRecommendations(
      project,
      tasks,
      documents,
      guidelines
    );
    const alerts = computeProjectAlerts(project, tasks);
    return {
      project: { ...project, stats },
      tasks,
      documents,
      guidelines,
      recommendations,
      alerts,
      aiMessages,
    };
  }

  async createProject(input: CreateProjectInput): Promise<ProjectDetailBundle> {
    const id = makeId('prj');
    const now = nowIso();
    const templates = input.templateId ? await this.listTemplates() : [];
    const savedTemplate = input.templateId
      ? templates.find((tpl) => tpl.id === input.templateId)
      : undefined;

    const initialPhases: PhaseDefinition[] = (
      savedTemplate && (!input.customPhases || input.customPhases.length === 0)
        ? savedTemplate.customPhases
        : input.customPhases ?? []
    )
      .filter((p) => p && p.id && p.label)
      .map((p) => ({ ...p, isCustom: true }));
    const initialFields = input.customFields ?? savedTemplate?.customFields ?? [];
    const initialRules =
      input.automationRules ??
      savedTemplate?.automationRules ??
      DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
    const initialPhaseId: ProjectPhase = initialPhases[0]?.id ?? '';

    await this.exec(
      `INSERT INTO dbo.projects (
        id, name, code, category, phase, status, description, client_name, target_go_live, tech_stack,
        custom_phases_json, custom_fields_json, automation_rules_json, webhook_url, webhook_platform,
        team_members_json, created_at, updated_at
      ) VALUES (
        @id, @name, @code, @category, @phase, N'active', @description, @clientName, @targetGoLive, @techStack,
        @customPhases, @customFields, @automationRules, N'', N'teams', N'[]', @now, @now
      )`,
      {
        id,
        name: (input.name ?? '').trim(),
        code: ((input.code ?? '').trim() || 'PRJ-001').toUpperCase(),
        category: input.category || savedTemplate?.category || 'general',
        phase: initialPhaseId,
        description: (input.description ?? '').trim(),
        clientName: (input.clientName ?? '').trim(),
        targetGoLive: (input.targetGoLive ?? '').trim(),
        techStack: (input.techStack ?? '').trim(),
        customPhases: JSON.stringify(initialPhases),
        customFields: JSON.stringify(initialFields),
        automationRules: JSON.stringify(initialRules),
        now,
      }
    );

    if (savedTemplate) {
      for (let idx = 0; idx < savedTemplate.tasks.length; idx++) {
        const t = savedTemplate.tasks[idx];
        await this.createTask({
          projectId: id,
          title: t.title,
          description: t.description,
          phase: t.phase || initialPhaseId,
          priority: t.priority,
          isMilestone: t.isMilestone,
          subtasks: (t.subtasks ?? []).map((st) => ({ ...st, isCompleted: false })),
          tags: t.tags ?? [],
          sortOrder: idx,
          customFields: t.customFields ?? {},
        });
      }
    } else if (input.applyTemplate) {
      const bp = getBlueprintForCategory(input.category);
      for (let idx = 0; idx < bp.tasks.length; idx++) {
        const t = bp.tasks[idx];
        await this.createTask({
          projectId: id,
          title: t.title,
          description: t.description,
          phase: initialPhaseId,
          priority: t.priority,
          tags: t.tags,
          sortOrder: idx,
        });
      }
      for (const g of bp.guidelines) {
        await this.exec(
          `INSERT INTO dbo.guidelines (id, project_id, phase, group_name, title, description, why_it_matters, is_completed, priority)
           VALUES (@id, @projectId, @phase, @groupName, @title, @description, @why, 0, @priority)`,
          {
            id: makeId('gdl'),
            projectId: id,
            phase: initialPhaseId,
            groupName: g.groupName,
            title: g.title,
            description: g.description,
            why: g.whyItMatters,
            priority: g.priority,
          }
        );
      }
      for (const docCat of bp.initialDocCategories) {
        const tpl = getDocumentTemplate(docCat, (input.name ?? '').trim());
        await this.createDocument({
          projectId: id,
          title: tpl.title,
          category: docCat,
          status: 'draft',
          content: tpl.content,
          tags: tpl.tags,
        });
      }
    }

    return (await this.getProjectBundle(id))!;
  }

  async updateProject(input: UpdateProjectInput): Promise<ProjectWithStats | null> {
    const existing = await this.getProject(input.id);
    if (!existing) return null;
    const now = nowIso();
    const nextCustomPhases = input.customPhases ?? existing.customPhases;
    const nextCustomFields = input.customFields ?? existing.customFields ?? [];
    const nextAutomationRules =
      input.automationRules ??
      existing.automationRules ??
      DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
    const nextTeamMembers = input.teamMembers ?? existing.teamMembers;

    let nextProjectPhase = input.phase ?? existing.phase;
    if (input.customPhases !== undefined) {
      const nextIds = new Set(nextCustomPhases.map((p) => p.id));
      const removedIds = existing.customPhases
        .map((p) => p.id)
        .filter((pid) => !nextIds.has(pid));
      for (const removedId of removedIds) {
        await this.exec(
          "UPDATE dbo.tasks SET phase = N'', updated_at = @now WHERE project_id = @pid AND phase = @removed",
          { now, pid: input.id, removed: removedId }
        );
        if (nextProjectPhase === removedId) {
          nextProjectPhase = nextCustomPhases[0]?.id ?? '';
        }
      }
      if (!nextProjectPhase && nextCustomPhases.length > 0 && input.phase === undefined) {
        nextProjectPhase = nextCustomPhases[0].id;
      }
    }

    await this.exec(
      `UPDATE dbo.projects SET
        name = @name, code = @code, category = @category, phase = @phase, status = @status,
        description = @description, client_name = @clientName, target_go_live = @targetGoLive,
        tech_stack = @techStack, custom_phases_json = @customPhases, custom_fields_json = @customFields,
        automation_rules_json = @automationRules, webhook_url = @webhookUrl,
        webhook_platform = @webhookPlatform, team_members_json = @teamMembers, updated_at = @now
      WHERE id = @id`,
      {
        id: input.id,
        name: input.name ?? existing.name,
        code: input.code ?? existing.code,
        category: input.category ?? existing.category,
        phase: nextProjectPhase,
        status: input.status ?? existing.status,
        description: input.description ?? existing.description,
        clientName: input.clientName ?? existing.clientName,
        targetGoLive: input.targetGoLive ?? existing.targetGoLive,
        techStack: input.techStack ?? existing.techStack,
        customPhases: JSON.stringify(nextCustomPhases),
        customFields: JSON.stringify(nextCustomFields),
        automationRules: JSON.stringify(nextAutomationRules),
        webhookUrl:
          input.webhookUrl !== undefined ? input.webhookUrl.trim() : (existing.webhookUrl ?? ''),
        webhookPlatform: input.webhookPlatform ?? existing.webhookPlatform ?? 'teams',
        teamMembers: JSON.stringify(nextTeamMembers),
        now,
      }
    );

    const updated = (await this.getProject(input.id))!;
    const [tasks, docs, guides] = await Promise.all([
      this.listTasks(input.id),
      this.listDocuments(input.id),
      this.listGuidelines(input.id),
    ]);
    return { ...updated, stats: computeProjectStats(tasks, docs, guides) };
  }

  async deleteProject(projectId: string): Promise<boolean> {
    await this.exec('DELETE FROM dbo.projects WHERE id = @id', { id: projectId });
    return true;
  }

  async listTasks(projectId: string): Promise<Task[]> {
    const rows = await this.queryAll(
      'SELECT * FROM dbo.tasks WHERE project_id = @pid ORDER BY sort_order ASC, created_at ASC',
      { pid: projectId }
    );
    return rows.map((r) => this.mapTaskRow(r));
  }

  async listAllTasks(): Promise<CrossProjectTask[]> {
    const [pRows, tRows] = await Promise.all([
      this.queryAll('SELECT * FROM dbo.projects'),
      this.queryAll(
        "SELECT * FROM dbo.tasks ORDER BY CASE WHEN due_date = N'' THEN 1 ELSE 0 END, due_date ASC, sort_order ASC, created_at ASC"
      ),
    ]);
    const projectMap = new Map(pRows.map((r) => this.mapProjectRow(r)).map((p) => [p.id, p]));
    return tRows.map((r) => this.mapTaskRow(r)).map((t) => {
      const prj = projectMap.get(t.projectId);
      return {
        ...t,
        projectName: prj?.name ?? 'Unknown Project',
        projectCode: prj?.code ?? '',
        projectPhases: prj?.customPhases ?? [],
      };
    });
  }

  async createTask(input: CreateTaskInput): Promise<Task> {
    const id = makeId('tsk');
    const now = nowIso();
    const cntRows = await this.queryAll<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM dbo.tasks WHERE project_id = @pid',
      { pid: input.projectId }
    );
    const existingCount = cntRows[0]?.cnt ?? 0;
    const initialActivities: TaskActivity[] = [
      {
        id: makeId('act'),
        actor: 'Team',
        action: 'created',
        detail: input.title.trim(),
        createdAt: now,
      },
    ];
    await this.exec(
      `INSERT INTO dbo.tasks (
        id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date,
        subtasks_json, tags_json, is_milestone, depends_on_json, sort_order, comments_json, activities_json,
        custom_fields_json, approval_status, approval_by, approval_at, approval_note, attachments_json,
        estimated_hours, logged_minutes, timer_started_at, created_at, updated_at
      ) VALUES (
        @id, @projectId, @title, @description, @phase, @status, @priority, @owner, @assignee, @startDate, @dueDate,
        @subtasks, @tags, @isMilestone, @dependsOn, @sortOrder, N'[]', @activities,
        @customFields, @approvalStatus, N'', N'', N'', @attachments,
        @estimatedHours, @loggedMinutes, N'', @now, @now
      )`,
      {
        id,
        projectId: input.projectId,
        title: input.title.trim(),
        description: (input.description ?? '').trim(),
        phase: input.phase,
        status: input.status ?? 'todo',
        priority: input.priority ?? 'medium',
        owner: (input.owner ?? '').trim(),
        assignee: (input.assignee ?? '').trim(),
        startDate: (input.startDate ?? '').trim(),
        dueDate: (input.dueDate ?? '').trim(),
        subtasks: JSON.stringify(input.subtasks ?? []),
        tags: JSON.stringify(input.tags ?? []),
        isMilestone: input.isMilestone ? 1 : 0,
        dependsOn: JSON.stringify(input.dependsOn ?? []),
        sortOrder: input.sortOrder ?? existingCount,
        activities: JSON.stringify(initialActivities),
        customFields: JSON.stringify(input.customFields ?? {}),
        approvalStatus: input.approvalStatus ?? 'none',
        attachments: JSON.stringify(input.attachments ?? []),
        estimatedHours: Number(input.estimatedHours ?? 0),
        loggedMinutes: Math.max(0, Math.round(Number(input.loggedMinutes ?? 0))),
        now,
      }
    );
    await this.touchProject(input.projectId);
    const rows = await this.queryAll('SELECT * FROM dbo.tasks WHERE id = @id', { id });
    return this.mapTaskRow(rows[0]);
  }

  async updateTask(input: UpdateTaskInput): Promise<Task | null> {
    const rows = await this.queryAll('SELECT * FROM dbo.tasks WHERE id = @id', { id: input.id });
    if (rows.length === 0) return null;
    const existing = this.mapTaskRow(rows[0]);
    const project = await this.getProject(existing.projectId);
    const now = nowIso();
    const { next } = applyTaskUpdateWithRules(
      existing,
      input,
      project?.automationRules ?? [],
      now
    );
    await this.exec(
      `UPDATE dbo.tasks SET
        title = @title, description = @description, phase = @phase, status = @status, priority = @priority,
        owner = @owner, assignee = @assignee, start_date = @startDate, due_date = @dueDate,
        subtasks_json = @subtasks, tags_json = @tags, is_milestone = @isMilestone,
        depends_on_json = @dependsOn, sort_order = @sortOrder, comments_json = @comments,
        activities_json = @activities, custom_fields_json = @customFields,
        approval_status = @approvalStatus, approval_by = @approvalBy, approval_at = @approvalAt,
        approval_note = @approvalNote, attachments_json = @attachments,
        estimated_hours = @estimatedHours, logged_minutes = @loggedMinutes,
        timer_started_at = @timerStartedAt, updated_at = @now
      WHERE id = @id`,
      {
        id: input.id,
        title: next.title,
        description: next.description,
        phase: next.phase,
        status: next.status,
        priority: next.priority,
        owner: next.owner,
        assignee: next.assignee,
        startDate: next.startDate,
        dueDate: next.dueDate,
        subtasks: JSON.stringify(next.subtasks),
        tags: JSON.stringify(next.tags),
        isMilestone: next.isMilestone ? 1 : 0,
        dependsOn: JSON.stringify(next.dependsOn ?? []),
        sortOrder: next.sortOrder ?? 0,
        comments: JSON.stringify(next.comments ?? []),
        activities: JSON.stringify(next.activities ?? []),
        customFields: JSON.stringify(next.customFields ?? {}),
        approvalStatus: next.approvalStatus ?? 'none',
        approvalBy: next.approvalBy ?? '',
        approvalAt: next.approvalAt ?? '',
        approvalNote: next.approvalNote ?? '',
        attachments: JSON.stringify(next.attachments ?? []),
        estimatedHours: Number(next.estimatedHours ?? 0),
        loggedMinutes: Math.max(0, Math.round(Number(next.loggedMinutes ?? 0))),
        timerStartedAt: next.timerStartedAt ?? '',
        now,
      }
    );
    await this.touchProject(existing.projectId);
    const updatedRows = await this.queryAll('SELECT * FROM dbo.tasks WHERE id = @id', {
      id: input.id,
    });
    return this.mapTaskRow(updatedRows[0]);
  }

  async duplicateTask(taskId: string): Promise<Task | null> {
    const rows = await this.queryAll('SELECT * FROM dbo.tasks WHERE id = @id', { id: taskId });
    if (rows.length === 0) return null;
    const src = this.mapTaskRow(rows[0]);
    return this.createTask({
      projectId: src.projectId,
      title: `${src.title} (Copy)`,
      description: src.description,
      phase: src.phase,
      status: 'todo',
      priority: src.priority,
      owner: src.owner,
      assignee: src.assignee,
      startDate: src.startDate,
      dueDate: src.dueDate,
      subtasks: (src.subtasks ?? []).map((st) => ({
        ...st,
        id: makeId('sub'),
        isCompleted: false,
      })),
      tags: [...src.tags],
      isMilestone: src.isMilestone,
      dependsOn: [...(src.dependsOn ?? [])],
      sortOrder: (src.sortOrder ?? 0) + 1,
      customFields: { ...(src.customFields ?? {}) },
      estimatedHours: src.estimatedHours,
    });
  }

  async deleteTask(taskId: string): Promise<boolean> {
    const rows = await this.queryAll<{ project_id: string }>(
      'SELECT project_id FROM dbo.tasks WHERE id = @id',
      { id: taskId }
    );
    await this.exec('DELETE FROM dbo.tasks WHERE id = @id', { id: taskId });
    if (rows.length > 0) await this.touchProject(rows[0].project_id);
    return true;
  }

  async listDocuments(projectId: string): Promise<DocumentItem[]> {
    const rows = await this.queryAll(
      'SELECT * FROM dbo.documents WHERE project_id = @pid ORDER BY updated_at DESC',
      { pid: projectId }
    );
    return rows.map((r) => this.mapDocRow(r));
  }

  async createDocument(input: CreateDocInput): Promise<DocumentItem> {
    const id = makeId('doc');
    const now = nowIso();
    await this.exec(
      `INSERT INTO dbo.documents (id, project_id, title, category, status, content, tags_json, version, created_at, updated_at)
       VALUES (@id, @projectId, @title, @category, @status, @content, @tags, 1, @now, @now)`,
      {
        id,
        projectId: input.projectId,
        title: input.title.trim(),
        category: input.category,
        status: input.status ?? 'draft',
        content: input.content,
        tags: JSON.stringify(input.tags ?? []),
        now,
      }
    );
    await this.touchProject(input.projectId);
    const rows = await this.queryAll('SELECT * FROM dbo.documents WHERE id = @id', { id });
    return this.mapDocRow(rows[0]);
  }

  async updateDocument(input: UpdateDocInput): Promise<DocumentItem | null> {
    const rows = await this.queryAll('SELECT * FROM dbo.documents WHERE id = @id', {
      id: input.id,
    });
    if (rows.length === 0) return null;
    const existing = this.mapDocRow(rows[0]);
    const now = nowIso();
    const nextVersion =
      input.content !== undefined && input.content !== existing.content
        ? existing.version + 1
        : existing.version;
    await this.exec(
      `UPDATE dbo.documents SET title = @title, category = @category, status = @status,
        content = @content, tags_json = @tags, version = @version, updated_at = @now
       WHERE id = @id`,
      {
        id: input.id,
        title: input.title ?? existing.title,
        category: input.category ?? existing.category,
        status: input.status ?? existing.status,
        content: input.content ?? existing.content,
        tags: JSON.stringify(input.tags ?? existing.tags),
        version: nextVersion,
        now,
      }
    );
    await this.touchProject(existing.projectId);
    const updatedRows = await this.queryAll('SELECT * FROM dbo.documents WHERE id = @id', {
      id: input.id,
    });
    return this.mapDocRow(updatedRows[0]);
  }

  async deleteDocument(docId: string): Promise<boolean> {
    const rows = await this.queryAll<{ project_id: string }>(
      'SELECT project_id FROM dbo.documents WHERE id = @id',
      { id: docId }
    );
    await this.exec('DELETE FROM dbo.documents WHERE id = @id', { id: docId });
    if (rows.length > 0) await this.touchProject(rows[0].project_id);
    return true;
  }

  async listGuidelines(projectId: string): Promise<GuidelineItem[]> {
    const rows = await this.queryAll('SELECT * FROM dbo.guidelines WHERE project_id = @pid', {
      pid: projectId,
    });
    return rows.map((r) => this.mapGuidelineRow(r));
  }

  async toggleGuideline(id: string, isCompleted: boolean): Promise<GuidelineItem | null> {
    const rows = await this.queryAll('SELECT * FROM dbo.guidelines WHERE id = @id', { id });
    if (rows.length === 0) return null;
    await this.exec('UPDATE dbo.guidelines SET is_completed = @done WHERE id = @id', {
      done: isCompleted ? 1 : 0,
      id,
    });
    const updated = await this.queryAll('SELECT * FROM dbo.guidelines WHERE id = @id', { id });
    return this.mapGuidelineRow(updated[0]);
  }

  async listAiMessages(projectId: string): Promise<AiMessage[]> {
    const rows = await this.queryAll(
      'SELECT * FROM dbo.ai_messages WHERE project_id = @pid ORDER BY created_at ASC',
      { pid: projectId }
    );
    return rows.map((r) => this.mapAiMessageRow(r));
  }

  async addAiMessage(
    projectId: string,
    role: 'user' | 'assistant',
    content: string,
    actionType: AiActionType = 'chat'
  ): Promise<AiMessage> {
    const id = makeId('msg');
    const now = nowIso();
    await this.exec(
      `INSERT INTO dbo.ai_messages (id, project_id, role, content, action_type, created_at)
       VALUES (@id, @projectId, @role, @content, @actionType, @now)`,
      { id, projectId, role, content, actionType, now }
    );
    const rows = await this.queryAll('SELECT * FROM dbo.ai_messages WHERE id = @id', { id });
    return this.mapAiMessageRow(rows[0]);
  }

  async clearAiMessages(projectId: string): Promise<boolean> {
    await this.exec('DELETE FROM dbo.ai_messages WHERE project_id = @pid', { pid: projectId });
    return true;
  }

  async listTemplates(): Promise<ProjectTemplate[]> {
    const rows = await this.queryAll(
      'SELECT * FROM dbo.project_templates ORDER BY created_at DESC'
    );
    return rows.map((r) => {
      const payload = safeJson<Partial<ProjectTemplate>>(r.payload_json, {});
      return {
        id: String(r.id),
        name: String(r.name),
        description: String(r.description ?? ''),
        category: String(r.category ?? 'general') as ProjectCategory,
        customPhases: Array.isArray(payload.customPhases) ? payload.customPhases : [],
        customFields: Array.isArray(payload.customFields) ? payload.customFields : [],
        automationRules: Array.isArray(payload.automationRules) ? payload.automationRules : [],
        tasks: Array.isArray(payload.tasks) ? payload.tasks : [],
        createdAt: String(r.created_at),
      };
    });
  }

  async saveProjectAsTemplate(
    projectId: string,
    name: string,
    description = ''
  ): Promise<ProjectTemplate | null> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return null;
    const id = makeId('tpl');
    const now = nowIso();
    const payload = {
      customPhases: bundle.project.customPhases,
      customFields: bundle.project.customFields ?? [],
      automationRules: bundle.project.automationRules ?? [],
      tasks: bundle.tasks.map((t) => ({
        title: t.title,
        description: t.description,
        phase: t.phase,
        priority: t.priority,
        isMilestone: Boolean(t.isMilestone),
        subtasks: (t.subtasks ?? []).map((st) => ({ ...st, isCompleted: false })),
        tags: [...t.tags],
        customFields: { ...(t.customFields ?? {}) },
      })),
    };
    await this.exec(
      `INSERT INTO dbo.project_templates (id, name, description, category, payload_json, created_at)
       VALUES (@id, @name, @description, @category, @payload, @now)`,
      {
        id,
        name: name.trim() || `${bundle.project.name} Template`,
        description: description.trim() || bundle.project.description,
        category: bundle.project.category,
        payload: JSON.stringify(payload),
        now,
      }
    );
    const list = await this.listTemplates();
    return list.find((t) => t.id === id) ?? null;
  }

  async deleteTemplate(templateId: string): Promise<boolean> {
    await this.exec('DELETE FROM dbo.project_templates WHERE id = @id', { id: templateId });
    return true;
  }

  async getSettings(): Promise<AppSettings> {
    const rows = await this.queryAll<{ key: string; value: string }>(
      'SELECT [key], [value] FROM dbo.settings'
    );
    const map: Record<string, string> = {};
    for (const r of rows) map[r.key] = r.value;
    return {
      language: map.language === 'en' ? 'en' : 'th',
      aiProvider: (map.aiProvider as AppSettings['aiProvider']) || DEFAULT_SETTINGS.aiProvider,
      geminiApiKey: map.geminiApiKey ?? '',
      geminiModel: map.geminiModel || DEFAULT_SETTINGS.geminiModel,
      openaiApiKey: map.openaiApiKey ?? '',
      openaiModel: map.openaiModel || DEFAULT_SETTINGS.openaiModel,
      openaiBaseUrl: map.openaiBaseUrl || DEFAULT_SETTINGS.openaiBaseUrl,
    };
  }

  async saveSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings();
    const merged: AppSettings = { ...current, ...partial };
    for (const [k, v] of Object.entries(merged)) {
      await this.exec(
        `IF EXISTS (SELECT 1 FROM dbo.settings WHERE [key] = @k)
           UPDATE dbo.settings SET [value] = @v WHERE [key] = @k
         ELSE
           INSERT INTO dbo.settings ([key], [value]) VALUES (@k, @v)`,
        { k, v: String(v ?? '') }
      );
    }
    return this.getSettings();
  }

  // === Team Users & Roles (Admin / Member / Viewer) ===
  async listUsers(): Promise<StoredUserRecord[]> {
    const rows = await this.queryAll('SELECT * FROM dbo.users ORDER BY created_at ASC');
    return rows.map((r) => ({
      id: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      role: (String(r.role ?? 'member') || 'member') as UserRole,
      passwordHash: String(r.password_hash),
      createdAt: String(r.created_at),
    }));
  }

  async findUserByUsername(username: string): Promise<StoredUserRecord | null> {
    const rows = await this.queryAll(
      'SELECT * FROM dbo.users WHERE LOWER(username) = LOWER(@u)',
      { u: username.trim() }
    );
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      role: (String(r.role ?? 'member') || 'member') as UserRole,
      passwordHash: String(r.password_hash),
      createdAt: String(r.created_at),
    };
  }

  async createUser(input: {
    username: string;
    displayName: string;
    role: UserRole;
    passwordHash: string;
  }): Promise<StoredUserRecord> {
    const id = makeId('usr');
    const now = nowIso();
    await this.exec(
      `INSERT INTO dbo.users (id, username, display_name, role, password_hash, created_at)
       VALUES (@id, @username, @displayName, @role, @passwordHash, @now)`,
      {
        id,
        username: input.username.trim(),
        displayName: input.displayName.trim() || input.username.trim(),
        role: input.role,
        passwordHash: input.passwordHash,
        now,
      }
    );
    const found = await this.findUserByUsername(input.username);
    return found!;
  }

  async deleteUser(userId: string): Promise<boolean> {
    await this.exec('DELETE FROM dbo.users WHERE id = @id', { id: userId });
    return true;
  }

  // JSON Export Backup for MS SQL mode
  async exportJsonBackupBuffer(): Promise<Buffer> {
    const projects = await this.listProjects();
    const bundles = [];
    for (const p of projects) {
      const b = await this.getProjectBundle(p.id);
      if (b) bundles.push(b);
    }
    const payload = {
      exportedAt: nowIso(),
      engine: 'mssql',
      database: this.config.database,
      settings: await this.getSettings(),
      templates: await this.listTemplates(),
      bundles,
    };
    return Buffer.from(JSON.stringify(payload, null, 2), 'utf-8');
  }
}
