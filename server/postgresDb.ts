import crypto from 'node:crypto';
import { Pool } from 'pg';
import {
  computeNextStepRecommendations,
  computeProjectAlerts,
  computeProjectStats,
} from '../shared/advisor';
import {
  applyTaskUpdateWithRules,
  DEFAULT_AUTOMATION_RULES,
  DependencyBlockedError,
  getUnresolvedDependencies,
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
  ProjectFileItem,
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
  UploadProjectFileInput,
  UserRole,
  WebhookPlatform,
} from '../shared/types';
export interface StoredUserRecord {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

export interface PostgresConfig {
  connectionString: string;
  ssl?: boolean;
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

function maskConnectionString(raw: string): string {
  try {
    const u = new URL(raw);
    const db = u.pathname.replace(/^\//, '') || 'postgres';
    return `PostgreSQL://${u.hostname}/${db}`;
  } catch {
    return 'PostgreSQL (Supabase Cloud)';
  }
}

export class PostgresProjectDatabase {
  private pool: Pool | null = null;
  private initialized = false;
  private config: PostgresConfig;

  constructor(config: PostgresConfig) {
    this.config = config;
  }

  getPath(): string {
    return maskConnectionString(this.config.connectionString);
  }

  private getPool(): Pool {
    if (!this.pool) {
      const isLocal =
        this.config.connectionString.includes('localhost') ||
        this.config.connectionString.includes('127.0.0.1');
      const useSsl = this.config.ssl ?? !isLocal;
      this.pool = new Pool({
        connectionString: this.config.connectionString,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
        max: 5,
        idleTimeoutMillis: 20_000,
        connectionTimeoutMillis: 12_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
      });
    }
    return this.pool;
  }

  private async queryAll<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    const res = await this.getPool().query(sql, params);
    return (res.rows ?? []) as T[];
  }

  private async exec(sql: string, params: unknown[] = []): Promise<void> {
    await this.getPool().query(sql, params);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await this.ensureSchema();
    this.initialized = true;
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.initialized = false;
    }
  }

  private async ensureSchema(): Promise<void> {
    // Fast-path: read-only check skips DDL locks on warm/existing Supabase databases
    try {
      const check = await this.queryAll<{ has_files: string | null; has_cats: boolean }>(
        `SELECT
           to_regclass('public.project_files') AS has_files,
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'custom_categories_json'
           ) AS has_cats`
      );
      if (check[0]?.has_files) {
        if (!check[0].has_cats) {
          await this.exec(
            "ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS custom_categories_json TEXT NOT NULL DEFAULT '[]'"
          );
        }
        return;
      }
    } catch {
      // proceed to create tables if inspection fails
    }

    await this.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        category TEXT NOT NULL,
        phase TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        description TEXT NOT NULL DEFAULT '',
        client_name TEXT NOT NULL DEFAULT '',
        target_go_live TEXT NOT NULL DEFAULT '',
        tech_stack TEXT NOT NULL DEFAULT '',
        custom_phases_json TEXT NOT NULL DEFAULT '[]',
        custom_categories_json TEXT NOT NULL DEFAULT '[]',
        custom_fields_json TEXT NOT NULL DEFAULT '[]',
        automation_rules_json TEXT NOT NULL DEFAULT '[]',
        webhook_url TEXT NOT NULL DEFAULT '',
        webhook_platform TEXT NOT NULL DEFAULT 'teams',
        team_members_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        phase TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'todo',
        priority TEXT NOT NULL DEFAULT 'medium',
        owner TEXT NOT NULL DEFAULT '',
        assignee TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL DEFAULT '',
        due_date TEXT NOT NULL DEFAULT '',
        subtasks_json TEXT NOT NULL DEFAULT '[]',
        tags_json TEXT NOT NULL DEFAULT '[]',
        is_milestone INTEGER NOT NULL DEFAULT 0,
        depends_on_json TEXT NOT NULL DEFAULT '[]',
        comments_json TEXT NOT NULL DEFAULT '[]',
        activities_json TEXT NOT NULL DEFAULT '[]',
        custom_fields_json TEXT NOT NULL DEFAULT '{}',
        sort_order INTEGER NOT NULL DEFAULT 0,
        approval_status TEXT NOT NULL DEFAULT 'none',
        approval_by TEXT NOT NULL DEFAULT '',
        approval_at TEXT NOT NULL DEFAULT '',
        approval_note TEXT NOT NULL DEFAULT '',
        attachments_json TEXT NOT NULL DEFAULT '[]',
        estimated_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
        logged_minutes INTEGER NOT NULL DEFAULT 0,
        timer_started_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        content TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_documents_project_id ON documents(project_id);

      CREATE TABLE IF NOT EXISTS guidelines (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        phase TEXT NOT NULL,
        group_name TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        why_it_matters TEXT NOT NULL DEFAULT '',
        is_completed INTEGER NOT NULL DEFAULT 0,
        priority TEXT NOT NULL DEFAULT 'medium'
      );

      CREATE INDEX IF NOT EXISTS idx_guidelines_project_id ON guidelines(project_id);

      CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        action_type TEXT NOT NULL DEFAULT 'chat',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ai_messages_project_id ON ai_messages(project_id);

      CREATE TABLE IF NOT EXISTS project_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'general',
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_files (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        category TEXT NOT NULL DEFAULT 'other',
        note TEXT NOT NULL DEFAULT '',
        uploaded_by TEXT NOT NULL DEFAULT '',
        external_url TEXT NOT NULL DEFAULT '',
        content_base64 TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_project_files_project_id ON project_files(project_id);

      ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
      ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
      ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
      ALTER TABLE guidelines ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ai_messages ENABLE ROW LEVEL SECURITY;
      ALTER TABLE project_templates ENABLE ROW LEVEL SECURITY;
      ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
      ALTER TABLE users ENABLE ROW LEVEL SECURITY;
      ALTER TABLE project_files ENABLE ROW LEVEL SECURITY;
    `);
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
      customCategories: safeJson<string[]>(row.custom_categories_json, []),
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
    await this.exec('UPDATE projects SET updated_at = $1 WHERE id = $2', [nowIso(), projectId]);
  }

  async listProjects(): Promise<ProjectWithStats[]> {
    // Lightweight stats projection: skips large documents.content and task attachments/comments/activities
    const [projRows, taskRows, docRows, guideRows] = await Promise.all([
      this.queryAll('SELECT * FROM projects ORDER BY updated_at DESC'),
      this.queryAll(
        'SELECT id, project_id, phase, status, priority, due_date, start_date, tags_json, is_milestone, subtasks_json, estimated_hours, logged_minutes FROM tasks'
      ),
      this.queryAll('SELECT id, project_id, status FROM documents'),
      this.queryAll('SELECT id, project_id, is_completed FROM guidelines'),
    ]);
    const projects = projRows.map((r) => this.mapProjectRow(r));
    const allTasks = taskRows.map((r) => this.mapTaskRow(r));
    const allDocs = docRows.map((r) => this.mapDocRow(r));
    const allGuidelines = guideRows.map((r) => this.mapGuidelineRow(r));

    return projects.map((p) => {
      const pTasks = allTasks.filter((t) => t.projectId === p.id);
      const pDocs = allDocs.filter((d) => d.projectId === p.id);
      const pGuides = allGuidelines.filter((g) => g.projectId === p.id);
      return {
        ...p,
        stats: computeProjectStats(pTasks, pDocs, pGuides),
      };
    });
  }

  async getProjectBundle(projectId: string): Promise<ProjectDetailBundle | null> {
    const rows = await this.queryAll('SELECT * FROM projects WHERE id = $1', [projectId]);
    if (rows.length === 0) return null;
    const project = this.mapProjectRow(rows[0]);
    const [tasks, documents, guidelines, aiMessages] = await Promise.all([
      this.listTasks(projectId),
      this.listDocuments(projectId),
      this.listGuidelines(projectId),
      this.listAiMessages(projectId),
    ]);
    const stats = computeProjectStats(tasks, documents, guidelines);
    const projectWithStats: ProjectWithStats = { ...project, stats };
    const recommendations = computeNextStepRecommendations(project, tasks, documents, guidelines);
    const alerts = computeProjectAlerts(project, tasks);
    return {
      project: projectWithStats,
      tasks,
      documents,
      guidelines,
      recommendations,
      alerts,
      aiMessages,
    };
  }

  async createProject(input: CreateProjectInput): Promise<ProjectDetailBundle> {
    const cleanName = (input.name ?? '').trim();
    if (!cleanName) {
      const err = new Error('Project name is required') as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }
    const id = makeId('prj');
    const now = nowIso();
    const rawCode = (input.code ?? '').trim().toUpperCase();
    const cleanCode =
      rawCode ||
      cleanName
        .replace(/[^A-Za-z0-9ก-๙]/g, '')
        .slice(0, 6)
        .toUpperCase() ||
      'PRJ';
    const cleanCategory = (input.category || 'general') as ProjectCategory;
    const cleanDescription = (input.description ?? '').trim();
    const cleanClientName = (input.clientName ?? '').trim();
    const cleanTargetGoLive = (input.targetGoLive ?? '').trim();
    const cleanTechStack = (input.techStack ?? '').trim();

    let tpl: ProjectTemplate | undefined;
    if (input.templateId) {
      const templates = await this.listTemplates();
      tpl = templates.find((t) => t.id === input.templateId);
    }

    const initialPhases: PhaseDefinition[] =
      input.customPhases && input.customPhases.length > 0
        ? input.customPhases.map((p) => ({ ...p, isCustom: true }))
        : tpl?.customPhases
        ? tpl.customPhases.map((p) => ({ ...p, isCustom: true }))
        : [];
    const initialPhaseId = (initialPhases[0]?.id ?? '') as ProjectPhase;
    const initialFields = input.customFields ?? tpl?.customFields ?? [];
    const initialRules =
      input.automationRules ??
      tpl?.automationRules ??
      DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));

    const initialCategories = Array.from(
      new Set(
        (input.customCategories ?? [])
          .map((c) => String(c).trim())
          .filter(Boolean)
      )
    );

    await this.exec(
      `INSERT INTO projects (
         id, name, code, category, phase, status, description, client_name, target_go_live, tech_stack,
         custom_phases_json, custom_categories_json, custom_fields_json, automation_rules_json, webhook_url, webhook_platform,
         team_members_json, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,'active',$6,$7,$8,$9,$10,$11,$12,$13,'','teams','[]',$14,$14)`,
      [
        id,
        cleanName,
        cleanCode,
        cleanCategory,
        initialPhaseId,
        cleanDescription,
        cleanClientName,
        cleanTargetGoLive,
        cleanTechStack,
        JSON.stringify(initialPhases),
        JSON.stringify(initialCategories),
        JSON.stringify(initialFields),
        JSON.stringify(initialRules),
        now,
      ]
    );

    if (tpl && tpl.tasks.length > 0) {
      for (let i = 0; i < tpl.tasks.length; i++) {
        const t = tpl.tasks[i];
        await this.exec(
          `INSERT INTO tasks (
             id, project_id, title, description, phase, status, priority, owner, assignee,
             start_date, due_date, subtasks_json, tags_json, is_milestone, depends_on_json,
             sort_order, comments_json, activities_json, custom_fields_json,
             approval_status, approval_by, approval_at, approval_note, attachments_json,
             estimated_hours, logged_minutes, timer_started_at, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,'todo',$6,'','','','',$7,$8,$9,'[]',$10,'[]','[]',$11,'none','','','','[]',0,0,'',$12,$12)`,
          [
            makeId('tsk'),
            id,
            t.title,
            t.description,
            t.phase || initialPhaseId,
            t.priority,
            JSON.stringify((t.subtasks ?? []).map((st) => ({ ...st, isCompleted: false }))),
            JSON.stringify(t.tags ?? []),
            t.isMilestone ? 1 : 0,
            i,
            JSON.stringify(t.customFields ?? {}),
            now,
          ]
        );
      }
    } else if (input.applyTemplate) {
      const blueprint = getBlueprintForCategory(input.category);
      for (let i = 0; i < blueprint.tasks.length; i++) {
        const t = blueprint.tasks[i];
        await this.exec(
          `INSERT INTO tasks (
             id, project_id, title, description, phase, status, priority, owner, assignee,
             start_date, due_date, subtasks_json, tags_json, is_milestone, depends_on_json,
             sort_order, comments_json, activities_json, custom_fields_json,
             approval_status, approval_by, approval_at, approval_note, attachments_json,
             estimated_hours, logged_minutes, timer_started_at, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,'todo',$6,'','','','',$7,$8,0,'[]',$9,'[]','[]','{}','none','','','','[]',0,0,'',$10,$10)`,
          [
            makeId('tsk'),
            id,
            t.title,
            t.description,
            initialPhaseId,
            t.priority,
            '[]',
            JSON.stringify(t.tags),
            i,
            now,
          ]
        );
      }

      for (const docCat of blueprint.initialDocCategories) {
        const docTpl = getDocumentTemplate(docCat, input.name.trim());
        await this.exec(
          `INSERT INTO documents (id, project_id, title, category, status, content, tags_json, version, created_at, updated_at)
           VALUES ($1,$2,$3,$4,'draft',$5,$6,1,$7,$7)`,
          [
            makeId('doc'),
            id,
            docTpl.title,
            docCat,
            docTpl.content,
            JSON.stringify(['Template']),
            now,
          ]
        );
      }

      for (const g of blueprint.guidelines) {
        await this.exec(
          `INSERT INTO guidelines (id, project_id, phase, group_name, title, description, why_it_matters, is_completed, priority)
           VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8)`,
          [
            makeId('gdl'),
            id,
            initialPhaseId || g.phase,
            g.groupName,
            g.title,
            g.description,
            g.whyItMatters,
            g.priority,
          ]
        );
      }
    }

    const bundle = await this.getProjectBundle(id);
    if (!bundle) throw new Error('Failed to load created project');
    return bundle;
  }

  async updateProject(input: UpdateProjectInput): Promise<Project | null> {
    const rows = await this.queryAll('SELECT * FROM projects WHERE id = $1', [input.id]);
    if (rows.length === 0) return null;
    const existing = this.mapProjectRow(rows[0]);
    const now = nowIso();

    const nextPhases =
      input.customPhases !== undefined
        ? input.customPhases.map((p) => ({ ...p, isCustom: true }))
        : existing.customPhases;

    const nextCategories =
      input.customCategories !== undefined
        ? Array.from(
            new Set(input.customCategories.map((c) => String(c).trim()).filter(Boolean))
          )
        : existing.customCategories ?? [];

    const updated = await this.queryAll(
      `UPDATE projects SET
         name = $1, code = $2, category = $3, phase = $4, status = $5,
         description = $6, client_name = $7, target_go_live = $8, tech_stack = $9,
         custom_phases_json = $10, custom_categories_json = $11, custom_fields_json = $12, automation_rules_json = $13,
         webhook_url = $14, webhook_platform = $15, team_members_json = $16, updated_at = $17
       WHERE id = $18
       RETURNING *`,
      [
        input.name ?? existing.name,
        input.code ?? existing.code,
        input.category ?? existing.category,
        input.phase ?? existing.phase,
        input.status ?? existing.status,
        input.description ?? existing.description,
        input.clientName ?? existing.clientName,
        input.targetGoLive ?? existing.targetGoLive,
        input.techStack ?? existing.techStack,
        JSON.stringify(nextPhases),
        JSON.stringify(nextCategories),
        JSON.stringify(input.customFields ?? existing.customFields ?? []),
        JSON.stringify(input.automationRules ?? existing.automationRules ?? []),
        input.webhookUrl ?? existing.webhookUrl ?? '',
        input.webhookPlatform ?? existing.webhookPlatform ?? 'teams',
        JSON.stringify(input.teamMembers ?? existing.teamMembers ?? []),
        now,
        input.id,
      ]
    );
    return updated.length > 0 ? this.mapProjectRow(updated[0]) : null;
  }

  async deleteProject(projectId: string): Promise<boolean> {
    await this.exec('DELETE FROM projects WHERE id = $1', [projectId]);
    return true;
  }

  async listTasks(projectId: string): Promise<Task[]> {
    const rows = await this.queryAll(
      `SELECT * FROM tasks WHERE project_id = $1
       ORDER BY sort_order ASC,
       CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
       created_at ASC`,
      [projectId]
    );
    return rows.map((r) => this.mapTaskRow(r));
  }

  async listAllTasks(): Promise<CrossProjectTask[]> {
    const [pRows, tRows] = await Promise.all([
      this.queryAll('SELECT * FROM projects'),
      this.queryAll(
        `SELECT * FROM tasks
         ORDER BY
           CASE WHEN due_date = '' THEN 1 ELSE 0 END,
           due_date ASC,
           sort_order ASC,
           created_at ASC`
      ),
    ]);
    const projectMap = new Map(pRows.map((r) => this.mapProjectRow(r)).map((p) => [p.id, p]));
    return tRows
      .map((r) => this.mapTaskRow(r))
      .map((t) => {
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
    if ((input.status ?? 'todo') === 'done' && (input.dependsOn?.length ?? 0) > 0) {
      const depRows = await this.queryAll<{ id: string; title: string; status: string }>(
        'SELECT id, title, status FROM tasks WHERE id = ANY($1::text[])',
        [input.dependsOn]
      );
      const unresolved = getUnresolvedDependencies(
        input.dependsOn,
        depRows.map((d) => ({
          id: String(d.id),
          title: String(d.title),
          status: String(d.status) as Task['status'],
        }))
      );
      if (unresolved.length > 0) {
        throw new DependencyBlockedError(unresolved);
      }
    }
    const id = makeId('tsk');
    const now = nowIso();
    const owner = (input.owner ?? input.assignee ?? '').trim();
    const assignee = (input.assignee ?? input.owner ?? '').trim();
    const initActivity: TaskActivity[] = [
      {
        id: makeId('act'),
        actor: owner || 'System',
        action: 'created',
        detail: input.title.trim(),
        createdAt: now,
      },
    ];

    const [createdRows] = await Promise.all([
      this.queryAll(
        `INSERT INTO tasks (
           id, project_id, title, description, phase, status, priority, owner, assignee,
           start_date, due_date, subtasks_json, tags_json, is_milestone, depends_on_json,
           sort_order, comments_json, activities_json, custom_fields_json,
           approval_status, approval_by, approval_at, approval_note, attachments_json,
           estimated_hours, logged_minutes, timer_started_at, created_at, updated_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
           COALESCE($16::integer, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tasks WHERE project_id = $2)),
           '[]',$17,$18,$19,'','',$20,$21,$22,0,'',$23,$23
         )
         RETURNING *`,
        [
          id,
          input.projectId,
          input.title.trim(),
          (input.description ?? '').trim(),
          input.phase ?? '',
          input.status ?? 'todo',
          input.priority ?? 'medium',
          owner,
          assignee,
          (input.startDate ?? '').trim(),
          (input.dueDate ?? '').trim(),
          JSON.stringify(input.subtasks ?? []),
          JSON.stringify(input.tags ?? []),
          input.isMilestone ? 1 : 0,
          JSON.stringify(input.dependsOn ?? []),
          input.sortOrder !== undefined ? Number(input.sortOrder) : null,
          JSON.stringify(initActivity),
          JSON.stringify(input.customFields ?? {}),
          input.approvalStatus ?? 'none',
          '',
          JSON.stringify(input.attachments ?? []),
          Number(input.estimatedHours ?? 0),
          now,
        ]
      ),
      this.touchProject(input.projectId),
    ]);
    return this.mapTaskRow(createdRows[0]);
  }

  async updateTask(input: UpdateTaskInput): Promise<Task | null> {
    // Single JOIN round-trip instead of 2 sequential SELECTs
    const rows = await this.queryAll<Record<string, unknown> & { _proj_rules?: string }>(
      `SELECT t.*, p.automation_rules_json AS _proj_rules
       FROM tasks t
       LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.id = $1`,
      [input.id]
    );
    if (rows.length === 0) return null;
    const existing = this.mapTaskRow(rows[0]);
    const rawRules = String(rows[0]._proj_rules ?? '');
    const rules = rawRules.trim()
      ? safeJson<AutomationRule[]>(rawRules, DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r })))
      : DEFAULT_AUTOMATION_RULES;

    const candidateDeps = (
      input.dependsOn !== undefined ? input.dependsOn : existing.dependsOn ?? []
    ).filter((d) => d && d !== existing.id);
    const hasAutoCompleteRule =
      existing.status !== 'done' &&
      input.subtasks !== undefined &&
      input.status === undefined &&
      rules.some(
        (r) =>
          r.enabled &&
          r.trigger === 'all_subtasks_done' &&
          r.action === 'mark_task_done'
      );
    let blockAutoComplete = false;
    if (candidateDeps.length > 0 && (input.status === 'done' || hasAutoCompleteRule)) {
      const depRows = await this.queryAll<{ id: string; title: string; status: string }>(
        'SELECT id, title, status FROM tasks WHERE id = ANY($1::text[])',
        [candidateDeps]
      );
      const unresolved = getUnresolvedDependencies(
        candidateDeps,
        depRows.map((d) => ({
          id: String(d.id),
          title: String(d.title),
          status: String(d.status) as Task['status'],
        })),
        existing.id
      );
      if (unresolved.length > 0) {
        if (input.status === 'done') {
          throw new DependencyBlockedError(unresolved);
        }
        blockAutoComplete = true;
      }
    }

    const { next: merged } = applyTaskUpdateWithRules(existing, input, rules, undefined, {
      blockAutoComplete,
    });
    const now = nowIso();

    const [updatedRows] = await Promise.all([
      this.queryAll(
        `UPDATE tasks SET
           title = $1, description = $2, phase = $3, status = $4, priority = $5,
           owner = $6, assignee = $7, start_date = $8, due_date = $9,
           subtasks_json = $10, tags_json = $11, is_milestone = $12, depends_on_json = $13,
           sort_order = $14, comments_json = $15, activities_json = $16, custom_fields_json = $17,
           approval_status = $18, approval_by = $19, approval_at = $20, approval_note = $21,
           attachments_json = $22, estimated_hours = $23, logged_minutes = $24, timer_started_at = $25,
           updated_at = $26
         WHERE id = $27
         RETURNING *`,
        [
          merged.title,
          merged.description,
          merged.phase,
          merged.status,
          merged.priority,
          merged.owner,
          merged.assignee,
          merged.startDate,
          merged.dueDate,
          JSON.stringify(merged.subtasks ?? []),
          JSON.stringify(merged.tags ?? []),
          merged.isMilestone ? 1 : 0,
          JSON.stringify(merged.dependsOn ?? []),
          merged.sortOrder ?? 0,
          JSON.stringify(merged.comments ?? []),
          JSON.stringify(merged.activities ?? []),
          JSON.stringify(merged.customFields ?? {}),
          merged.approvalStatus ?? 'none',
          merged.approvalBy ?? '',
          merged.approvalAt ?? '',
          merged.approvalNote ?? '',
          JSON.stringify(merged.attachments ?? []),
          Number(merged.estimatedHours ?? 0),
          Number(merged.loggedMinutes ?? 0),
          merged.timerStartedAt ?? '',
          now,
          input.id,
        ]
      ),
      this.touchProject(existing.projectId),
    ]);
    return updatedRows.length > 0 ? this.mapTaskRow(updatedRows[0]) : null;
  }

  async duplicateTask(taskId: string): Promise<Task | null> {
    const rows = await this.queryAll('SELECT * FROM tasks WHERE id = $1', [taskId]);
    if (rows.length === 0) return null;
    const orig = this.mapTaskRow(rows[0]);
    return this.createTask({
      projectId: orig.projectId,
      title: `${orig.title} (Copy)`,
      description: orig.description,
      phase: orig.phase,
      status: 'todo',
      priority: orig.priority,
      owner: orig.owner,
      assignee: orig.assignee,
      startDate: orig.startDate,
      dueDate: orig.dueDate,
      subtasks: (orig.subtasks ?? []).map((st) => ({
        ...st,
        id: makeId('sub'),
        isCompleted: false,
      })),
      tags: [...orig.tags],
      isMilestone: orig.isMilestone,
      dependsOn: [],
      customFields: { ...(orig.customFields ?? {}) },
      attachments: [...(orig.attachments ?? [])],
      estimatedHours: orig.estimatedHours ?? 0,
    });
  }

  async deleteTask(taskId: string): Promise<boolean> {
    const rows = await this.queryAll<{ project_id: string }>(
      'DELETE FROM tasks WHERE id = $1 RETURNING project_id',
      [taskId]
    );
    if (rows.length > 0) {
      await this.touchProject(rows[0].project_id);
    }
    return rows.length > 0;
  }

  async listDocuments(projectId: string): Promise<DocumentItem[]> {
    const rows = await this.queryAll(
      'SELECT * FROM documents WHERE project_id = $1 ORDER BY updated_at DESC',
      [projectId]
    );
    return rows.map((r) => this.mapDocRow(r));
  }

  async createDocument(input: CreateDocInput): Promise<DocumentItem> {
    const id = makeId('doc');
    const now = nowIso();
    const [rows] = await Promise.all([
      this.queryAll(
        `INSERT INTO documents (id, project_id, title, category, status, content, tags_json, version, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,1,$8,$8)
         RETURNING *`,
        [
          id,
          input.projectId,
          input.title.trim(),
          input.category,
          input.status ?? 'draft',
          input.content,
          JSON.stringify(input.tags ?? []),
          now,
        ]
      ),
      this.touchProject(input.projectId),
    ]);
    return this.mapDocRow(rows[0]);
  }

  async updateDocument(input: UpdateDocInput): Promise<DocumentItem | null> {
    const rows = await this.queryAll('SELECT * FROM documents WHERE id = $1', [input.id]);
    if (rows.length === 0) return null;
    const existing = this.mapDocRow(rows[0]);
    const now = nowIso();
    const nextVersion =
      input.content !== undefined && input.content !== existing.content
        ? existing.version + 1
        : existing.version;
    const [updatedRows] = await Promise.all([
      this.queryAll(
        `UPDATE documents SET title = $1, category = $2, status = $3,
          content = $4, tags_json = $5, version = $6, updated_at = $7
         WHERE id = $8
         RETURNING *`,
        [
          input.title ?? existing.title,
          input.category ?? existing.category,
          input.status ?? existing.status,
          input.content ?? existing.content,
          JSON.stringify(input.tags ?? existing.tags),
          nextVersion,
          now,
          input.id,
        ]
      ),
      this.touchProject(existing.projectId),
    ]);
    return updatedRows.length > 0 ? this.mapDocRow(updatedRows[0]) : null;
  }

  async deleteDocument(docId: string): Promise<boolean> {
    const rows = await this.queryAll<{ project_id: string }>(
      'DELETE FROM documents WHERE id = $1 RETURNING project_id',
      [docId]
    );
    if (rows.length > 0) await this.touchProject(rows[0].project_id);
    return rows.length > 0;
  }

  async listGuidelines(projectId: string): Promise<GuidelineItem[]> {
    const rows = await this.queryAll('SELECT * FROM guidelines WHERE project_id = $1', [
      projectId,
    ]);
    return rows.map((r) => this.mapGuidelineRow(r));
  }

  async toggleGuideline(id: string, isCompleted: boolean): Promise<GuidelineItem | null> {
    const updated = await this.queryAll(
      'UPDATE guidelines SET is_completed = $1 WHERE id = $2 RETURNING *',
      [isCompleted ? 1 : 0, id]
    );
    return updated.length > 0 ? this.mapGuidelineRow(updated[0]) : null;
  }

  async listAiMessages(projectId: string): Promise<AiMessage[]> {
    const rows = await this.queryAll(
      'SELECT * FROM ai_messages WHERE project_id = $1 ORDER BY created_at ASC',
      [projectId]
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
      `INSERT INTO ai_messages (id, project_id, role, content, action_type, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, projectId, role, content, actionType, now]
    );
    const rows = await this.queryAll('SELECT * FROM ai_messages WHERE id = $1', [id]);
    return this.mapAiMessageRow(rows[0]);
  }

  async clearAiMessages(projectId: string): Promise<boolean> {
    await this.exec('DELETE FROM ai_messages WHERE project_id = $1', [projectId]);
    return true;
  }

  async listTemplates(): Promise<ProjectTemplate[]> {
    const rows = await this.queryAll(
      'SELECT * FROM project_templates ORDER BY created_at DESC'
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
      `INSERT INTO project_templates (id, name, description, category, payload_json, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        id,
        name.trim() || `${bundle.project.name} Template`,
        description.trim() || bundle.project.description,
        bundle.project.category,
        JSON.stringify(payload),
        now,
      ]
    );
    const list = await this.listTemplates();
    return list.find((t) => t.id === id) ?? null;
  }

  async deleteTemplate(templateId: string): Promise<boolean> {
    await this.exec('DELETE FROM project_templates WHERE id = $1', [templateId]);
    return true;
  }

  async getSettings(): Promise<AppSettings> {
    const rows = await this.queryAll<{ key: string; value: string }>(
      'SELECT key, value FROM settings'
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
    const entries = Object.entries(partial).filter(([, v]) => v !== undefined);
    if (entries.length > 0) {
      const valuesSql = entries.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
      const params: unknown[] = [];
      for (const [k, v] of entries) {
        params.push(k, String(v ?? ''));
      }
      await this.exec(
        `INSERT INTO settings (key, value) VALUES ${valuesSql}
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        params
      );
    }
    return this.getSettings();
  }

  // === Project File Vault (Upload / Store / Download Real Files) ===
  private mapProjectFileRow(row: Record<string, unknown>): ProjectFileItem {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      fileName: String(row.file_name),
      mimeType: String(row.mime_type || 'application/octet-stream'),
      sizeBytes: Number(row.size_bytes ?? 0),
      category: String(row.category || 'other'),
      note: String(row.note ?? ''),
      uploadedBy: String(row.uploaded_by ?? ''),
      externalUrl: String(row.external_url ?? ''),
      createdAt: String(row.created_at),
    };
  }

  async listProjectFiles(projectId: string): Promise<ProjectFileItem[]> {
    const rows = await this.queryAll(
      `SELECT id, project_id, file_name, mime_type, size_bytes, category, note, uploaded_by, external_url, created_at
       FROM project_files
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [projectId]
    );
    return rows.map((r) => this.mapProjectFileRow(r));
  }

  async createProjectFile(input: UploadProjectFileInput): Promise<ProjectFileItem> {
    const id = makeId('fil');
    const now = nowIso();
    const contentBase64 = (input.contentBase64 ?? '').trim();
    const sizeBytes =
      input.sizeBytes !== undefined
        ? Number(input.sizeBytes)
        : contentBase64
        ? Buffer.from(contentBase64, 'base64').length
        : 0;
    await this.exec(
      `INSERT INTO project_files (
         id, project_id, file_name, mime_type, size_bytes, category, note, uploaded_by, external_url, content_base64, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id,
        input.projectId,
        input.fileName.trim(),
        (input.mimeType || 'application/octet-stream').trim(),
        sizeBytes,
        (input.category || 'other').trim(),
        (input.note || '').trim(),
        (input.uploadedBy || '').trim(),
        (input.externalUrl || '').trim(),
        contentBase64,
        now,
      ]
    );
    await this.touchProject(input.projectId);
    const rows = await this.queryAll(
      `SELECT id, project_id, file_name, mime_type, size_bytes, category, note, uploaded_by, external_url, created_at
       FROM project_files WHERE id = $1`,
      [id]
    );
    return this.mapProjectFileRow(rows[0]);
  }

  async getProjectFileWithContent(
    fileId: string
  ): Promise<(ProjectFileItem & { contentBase64: string }) | null> {
    const rows = await this.queryAll('SELECT * FROM project_files WHERE id = $1', [fileId]);
    if (rows.length === 0) return null;
    return {
      ...this.mapProjectFileRow(rows[0]),
      contentBase64: String(rows[0].content_base64 ?? ''),
    };
  }

  async deleteProjectFile(fileId: string): Promise<boolean> {
    const rows = await this.queryAll<{ project_id: string }>(
      'SELECT project_id FROM project_files WHERE id = $1',
      [fileId]
    );
    await this.exec('DELETE FROM project_files WHERE id = $1', [fileId]);
    if (rows.length > 0) await this.touchProject(rows[0].project_id);
    return true;
  }

  // === Team Users & Roles (Admin / Member / Viewer) ===
  async hasUsers(): Promise<boolean> {
    const rows = await this.queryAll<{ has_users: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM users) AS has_users'
    );
    return Boolean(rows[0]?.has_users);
  }

  async listUsers(): Promise<StoredUserRecord[]> {
    const rows = await this.queryAll('SELECT * FROM users ORDER BY created_at ASC');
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
      'SELECT * FROM users WHERE LOWER(username) = LOWER($1)',
      [username.trim()]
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
      `INSERT INTO users (id, username, display_name, role, password_hash, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        id,
        input.username.trim(),
        input.displayName.trim() || input.username.trim(),
        input.role,
        input.passwordHash,
        now,
      ]
    );
    const found = await this.findUserByUsername(input.username);
    return found!;
  }

  async deleteUser(userId: string): Promise<boolean> {
    await this.exec('DELETE FROM users WHERE id = $1', [userId]);
    return true;
  }

  // JSON Export Backup for PostgreSQL / Supabase mode
  async exportJsonBackupBuffer(): Promise<Buffer> {
    const projects = await this.listProjects();
    const bundles = [];
    for (const p of projects) {
      const b = await this.getProjectBundle(p.id);
      if (b) bundles.push(b);
    }
    const rawSettings = await this.getSettings();
    const payload = {
      exportedAt: nowIso(),
      engine: 'postgres',
      database: this.getPath(),
      settings: {
        ...rawSettings,
        geminiApiKey: '',
        openaiApiKey: '',
      },
      templates: await this.listTemplates(),
      bundles,
    };
    return Buffer.from(JSON.stringify(payload, null, 2), 'utf-8');
  }
}
