import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import {
  computeNextStepRecommendations,
  computeProjectAlerts,
  computeProjectStats,
} from '../shared/advisor';
import { getBlueprintForCategory, getDocumentTemplate } from '../shared/templates';
import type {
  AiActionType,
  AiMessage,
  AppSettings,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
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
  ProjectWithStats,
  SubTask,
  Task,
  TaskPriority,
  TaskStatus,
  TeamMember,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
} from '../shared/types';

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function parseSubTasks(raw: unknown): SubTask[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `sub_${idx}_${Date.now()}`,
        title: String(item.title).trim(),
        owner: typeof item.owner === 'string' ? item.owner.trim() : '',
        isCompleted: Boolean(item.isCompleted),
      }));
  } catch {
    return [];
  }
}

function parseCustomPhases(raw: unknown): PhaseDefinition[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string')
      .map((item) => ({
        id: String(item.id).trim(),
        label: String(item.label).trim(),
        shortLabel: String(item.shortLabel ?? item.label).trim(),
        description: String(item.description ?? '').trim(),
        isCustom: true,
      }))
      .filter((item) => item.id && item.label);
  } catch {
    return [];
  }
}

function parseTeamMembers(raw: unknown): TeamMember[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.name === 'string' && item.name.trim())
      .map((item, idx) => ({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `mem_${idx}_${Date.now()}`,
        name: String(item.name).trim(),
        role: typeof item.role === 'string' ? item.role.trim() : '',
        contact: typeof item.contact === 'string' ? item.contact.trim() : '',
        color:
          typeof item.color === 'string' && item.color.trim()
            ? item.color.trim()
            : '#4F81FF',
      }));
  } catch {
    return [];
  }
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

export class VoxPilotDatabase {
  private sql: SqlJsStatic | null = null;
  private db: Database | null = null;
  private dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  getPath(): string {
    return this.dbPath;
  }

  async init(): Promise<void> {
    const wasmPath = this.resolveWasmPath();
    this.sql = await initSqlJs({
      locateFile: () => wasmPath,
    });

    if (fs.existsSync(this.dbPath)) {
      const fileBytes = fs.readFileSync(this.dbPath);
      this.db = new this.sql.Database(fileBytes);
    } else {
      this.db = new this.sql.Database();
    }

    this.createSchema();
    this.persist();
  }

  private resolveWasmPath(): string {
    const candidates = [
      path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'),
      path.resolve(__dirname, '../node_modules/sql.js/dist/sql-wasm.wasm'),
      path.resolve(__dirname, '../../node_modules/sql.js/dist/sql-wasm.wasm'),
    ];
    if (process.resourcesPath) {
      candidates.unshift(
        path.join(process.resourcesPath, 'app.asar.unpacked/node_modules/sql.js/dist/sql-wasm.wasm'),
        path.join(process.resourcesPath, 'sql-wasm.wasm')
      );
    }
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return 'sql-wasm.wasm';
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new Error('Database not initialized');
    }
    return this.db;
  }

  private persist(): void {
    const db = this.requireDb();
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });
    const data = db.export();
    const tempPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tempPath, Buffer.from(data));
    fs.renameSync(tempPath, this.dbPath);
  }

  private queryAll<T extends Record<string, unknown>>(
    sql: string,
    params: Array<string | number | null> = []
  ): T[] {
    const db = this.requireDb();
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  private run(sql: string, params: Array<string | number | null> = []): void {
    const db = this.requireDb();
    db.run(sql, params);
  }

  private createSchema(): void {
    const db = this.requireDb();
    db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        category TEXT NOT NULL,
        phase TEXT NOT NULL,
        status TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        client_name TEXT NOT NULL DEFAULT '',
        target_go_live TEXT NOT NULL DEFAULT '',
        tech_stack TEXT NOT NULL DEFAULT '',
        sip_carrier TEXT NOT NULL DEFAULT '',
        ai_voice_provider TEXT NOT NULL DEFAULT '',
        sms_gateway TEXT NOT NULL DEFAULT '',
        custom_phases_json TEXT NOT NULL DEFAULT '[]',
        team_members_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        phase TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        owner TEXT NOT NULL DEFAULT '',
        assignee TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL DEFAULT '',
        due_date TEXT NOT NULL DEFAULT '',
        subtasks_json TEXT NOT NULL DEFAULT '[]',
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS guidelines (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        phase TEXT NOT NULL,
        group_name TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        why_it_matters TEXT NOT NULL,
        is_completed INTEGER NOT NULL DEFAULT 0,
        priority TEXT NOT NULL DEFAULT 'high',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        action_type TEXT NOT NULL DEFAULT 'chat',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    // Migrate existing databases that were created before start_date, owner, subtasks_json, or custom_phases_json were added
    const taskColumns = this.queryAll<{ name: string }>('PRAGMA table_info(tasks)');
    if (!taskColumns.some((col) => col.name === 'start_date')) {
      db.run("ALTER TABLE tasks ADD COLUMN start_date TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'owner')) {
      db.run("ALTER TABLE tasks ADD COLUMN owner TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'subtasks_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]'");
    }
    const projectColumns = this.queryAll<{ name: string }>('PRAGMA table_info(projects)');
    if (!projectColumns.some((col) => col.name === 'custom_phases_json')) {
      db.run("ALTER TABLE projects ADD COLUMN custom_phases_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!projectColumns.some((col) => col.name === 'team_members_json')) {
      db.run("ALTER TABLE projects ADD COLUMN team_members_json TEXT NOT NULL DEFAULT '[]'");
    }
    // Migrate legacy 'blocked' status to 'hold'
    db.run("UPDATE tasks SET status = 'hold' WHERE status = 'blocked'");
  }

  private mapProjectRow(row: Record<string, unknown>): Project {
    return {
      id: String(row.id),
      name: String(row.name),
      code: String(row.code),
      category: String(row.category) as ProjectCategory,
      phase: String(row.phase) as ProjectPhase,
      status: String(row.status) as ProjectStatus,
      description: String(row.description ?? ''),
      clientName: String(row.client_name ?? ''),
      targetGoLive: String(row.target_go_live ?? ''),
      techStack: String(row.tech_stack ?? ''),
      customPhases: parseCustomPhases(row.custom_phases_json),
      teamMembers: parseTeamMembers(row.team_members_json),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapTaskRow(row: Record<string, unknown>): Task {
    const rawStatus = String(row.status ?? 'todo');
    const normalizedStatus: TaskStatus =
      rawStatus === 'blocked' ? 'hold' : (rawStatus as TaskStatus);
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      title: String(row.title),
      description: String(row.description ?? ''),
      phase: String(row.phase) as ProjectPhase,
      status: normalizedStatus,
      priority: String(row.priority) as TaskPriority,
      owner: String(row.owner ?? ''),
      assignee: String(row.assignee ?? ''),
      startDate: String(row.start_date ?? ''),
      dueDate: String(row.due_date ?? ''),
      subtasks: parseSubTasks(row.subtasks_json),
      tags: parseJsonArray(row.tags_json),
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
      tags: parseJsonArray(row.tags_json),
      version: Number(row.version ?? 1),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapGuidelineRow(row: Record<string, unknown>): GuidelineItem {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      phase: String(row.phase) as ProjectPhase,
      groupName: String(row.group_name),
      title: String(row.title),
      description: String(row.description),
      whyItMatters: String(row.why_it_matters),
      isCompleted: Number(row.is_completed) === 1,
      priority: String(row.priority) as TaskPriority,
    };
  }

  private mapAiMessageRow(row: Record<string, unknown>): AiMessage {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      role: String(row.role) as 'user' | 'assistant',
      content: String(row.content),
      actionType: String(row.action_type ?? 'chat') as AiActionType,
      createdAt: String(row.created_at),
    };
  }

  listProjects(): ProjectWithStats[] {
    const rows = this.queryAll('SELECT * FROM projects ORDER BY updated_at DESC');
    return rows.map((row) => {
      const project = this.mapProjectRow(row);
      const tasks = this.listTasks(project.id);
      const docs = this.listDocuments(project.id);
      const guidelines = this.listGuidelines(project.id);
      return {
        ...project,
        stats: computeProjectStats(tasks, docs, guidelines),
      };
    });
  }

  getProject(projectId: string): Project | null {
    const rows = this.queryAll('SELECT * FROM projects WHERE id = ?', [projectId]);
    return rows.length > 0 ? this.mapProjectRow(rows[0]) : null;
  }

  getProjectBundle(projectId: string): ProjectDetailBundle | null {
    const project = this.getProject(projectId);
    if (!project) return null;
    const tasks = this.listTasks(projectId);
    const documents = this.listDocuments(projectId);
    const guidelines = this.listGuidelines(projectId);
    const aiMessages = this.listAiMessages(projectId);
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

  createProject(input: CreateProjectInput): ProjectDetailBundle {
    const id = makeId('prj');
    const now = nowIso();
    const initialPhases: PhaseDefinition[] = (input.customPhases ?? [])
      .filter((p) => p && p.id && p.label)
      .map((p) => ({ ...p, isCustom: true }));
    const initialPhaseId: ProjectPhase = initialPhases[0]?.id ?? '';
    this.run(
      `INSERT INTO projects (
        id, name, code, category, phase, status, description, client_name,
        target_go_live, tech_stack, sip_carrier, ai_voice_provider, sms_gateway,
        custom_phases_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, '', '', '', ?, ?, ?)`,
      [
        id,
        (input.name ?? '').trim(),
        ((input.code ?? '').trim() || 'PRJ-001').toUpperCase(),
        input.category || 'general',
        initialPhaseId,
        (input.description ?? '').trim(),
        (input.clientName ?? '').trim(),
        (input.targetGoLive ?? '').trim(),
        (input.techStack ?? '').trim(),
        JSON.stringify(initialPhases),
        now,
        now,
      ]
    );

    if (input.applyTemplate) {
      const blueprint = getBlueprintForCategory(input.category);
      for (const task of blueprint.tasks) {
        this.run(
          `INSERT INTO tasks (
            id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date, subtasks_json, tags_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'todo', ?, '', '', '', '', '[]', ?, ?, ?)`,
          [
            makeId('tsk'),
            id,
            task.title,
            task.description,
            initialPhaseId,
            task.priority,
            JSON.stringify(task.tags),
            now,
            now,
          ]
        );
      }

      for (const guide of blueprint.guidelines) {
        this.run(
          `INSERT INTO guidelines (
            id, project_id, phase, group_name, title, description, why_it_matters, is_completed, priority
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [
            makeId('gdl'),
            id,
            initialPhaseId,
            guide.groupName,
            guide.title,
            guide.description,
            guide.whyItMatters,
            guide.priority,
          ]
        );
      }

      for (const docCat of blueprint.initialDocCategories) {
        const tpl = getDocumentTemplate(docCat, input.name.trim());
        this.run(
          `INSERT INTO documents (
            id, project_id, title, category, status, content, tags_json, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'draft', ?, ?, 1, ?, ?)`,
          [
            makeId('doc'),
            id,
            tpl.title,
            docCat,
            tpl.content,
            JSON.stringify(tpl.tags),
            now,
            now,
          ]
        );
      }
    }

    this.persist();
    return this.getProjectBundle(id)!;
  }

  updateProject(input: UpdateProjectInput): ProjectWithStats | null {
    const existing = this.getProject(input.id);
    if (!existing) return null;
    const now = nowIso();
    const nextCustomPhases = input.customPhases ?? existing.customPhases;
    const nextTeamMembers = input.teamMembers ?? existing.teamMembers;

    // If any custom phase was deleted, safely move affected tasks to unassigned ('')
    // and move project.phase to the first remaining custom phase (or '')
    let nextProjectPhase = input.phase ?? existing.phase;
    if (input.customPhases !== undefined) {
      const nextIds = new Set(nextCustomPhases.map((p) => p.id));
      const removedIds = existing.customPhases
        .map((p) => p.id)
        .filter((pid) => !nextIds.has(pid));
      for (const removedId of removedIds) {
        this.run(
          "UPDATE tasks SET phase = '', updated_at = ? WHERE project_id = ? AND phase = ?",
          [now, input.id, removedId]
        );
        if (nextProjectPhase === removedId) {
          nextProjectPhase = nextCustomPhases[0]?.id ?? '';
        }
      }
      if (!nextProjectPhase && nextCustomPhases.length > 0 && input.phase === undefined) {
        nextProjectPhase = nextCustomPhases[0].id;
      }
    }

    this.run(
      `UPDATE projects SET
        name = ?, code = ?, category = ?, phase = ?, status = ?, description = ?,
        client_name = ?, target_go_live = ?, tech_stack = ?, custom_phases_json = ?, team_members_json = ?, updated_at = ?
      WHERE id = ?`,
      [
        input.name ?? existing.name,
        input.code ?? existing.code,
        input.category ?? existing.category,
        nextProjectPhase,
        input.status ?? existing.status,
        input.description ?? existing.description,
        input.clientName ?? existing.clientName,
        input.targetGoLive ?? existing.targetGoLive,
        input.techStack ?? existing.techStack,
        JSON.stringify(nextCustomPhases),
        JSON.stringify(nextTeamMembers),
        now,
        input.id,
      ]
    );
    this.persist();
    const updated = this.getProject(input.id)!;
    return {
      ...updated,
      stats: computeProjectStats(
        this.listTasks(input.id),
        this.listDocuments(input.id),
        this.listGuidelines(input.id)
      ),
    };
  }

  deleteProject(projectId: string): boolean {
    this.run('DELETE FROM projects WHERE id = ?', [projectId]);
    this.persist();
    return true;
  }

  listTasks(projectId: string): Task[] {
    const rows = this.queryAll(
      'SELECT * FROM tasks WHERE project_id = ? ORDER BY created_at ASC',
      [projectId]
    );
    return rows.map((r) => this.mapTaskRow(r));
  }

  createTask(input: CreateTaskInput): Task {
    const id = makeId('tsk');
    const now = nowIso();
    this.run(
      `INSERT INTO tasks (
        id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date, subtasks_json, tags_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.projectId,
        input.title.trim(),
        (input.description ?? '').trim(),
        input.phase,
        input.status ?? 'todo',
        input.priority ?? 'medium',
        (input.owner ?? '').trim(),
        (input.assignee ?? '').trim(),
        (input.startDate ?? '').trim(),
        (input.dueDate ?? '').trim(),
        JSON.stringify(input.subtasks ?? []),
        JSON.stringify(input.tags ?? []),
        now,
        now,
      ]
    );
    this.touchProject(input.projectId);
    this.persist();
    const rows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [id]);
    return this.mapTaskRow(rows[0]);
  }

  updateTask(input: UpdateTaskInput): Task | null {
    const rows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [input.id]);
    if (rows.length === 0) return null;
    const existing = this.mapTaskRow(rows[0]);
    const now = nowIso();
    this.run(
      `UPDATE tasks SET
        title = ?, description = ?, phase = ?, status = ?, priority = ?,
        owner = ?, assignee = ?, start_date = ?, due_date = ?, subtasks_json = ?, tags_json = ?, updated_at = ?
      WHERE id = ?`,
      [
        input.title ?? existing.title,
        input.description ?? existing.description,
        input.phase ?? existing.phase,
        input.status ?? existing.status,
        input.priority ?? existing.priority,
        input.owner ?? existing.owner,
        input.assignee ?? existing.assignee,
        input.startDate ?? existing.startDate,
        input.dueDate ?? existing.dueDate,
        JSON.stringify(input.subtasks ?? existing.subtasks),
        JSON.stringify(input.tags ?? existing.tags),
        now,
        input.id,
      ]
    );
    this.touchProject(existing.projectId);
    this.persist();
    const updatedRows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [input.id]);
    return this.mapTaskRow(updatedRows[0]);
  }

  deleteTask(taskId: string): boolean {
    const rows = this.queryAll('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    this.run('DELETE FROM tasks WHERE id = ?', [taskId]);
    if (rows.length > 0) this.touchProject(String(rows[0].project_id));
    this.persist();
    return true;
  }

  listDocuments(projectId: string): DocumentItem[] {
    const rows = this.queryAll(
      'SELECT * FROM documents WHERE project_id = ? ORDER BY updated_at DESC',
      [projectId]
    );
    return rows.map((r) => this.mapDocRow(r));
  }

  createDocument(input: CreateDocInput): DocumentItem {
    const id = makeId('doc');
    const now = nowIso();
    this.run(
      `INSERT INTO documents (
        id, project_id, title, category, status, content, tags_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        input.projectId,
        input.title.trim(),
        input.category,
        input.status ?? 'draft',
        input.content,
        JSON.stringify(input.tags ?? []),
        now,
        now,
      ]
    );
    this.touchProject(input.projectId);
    this.persist();
    const rows = this.queryAll('SELECT * FROM documents WHERE id = ?', [id]);
    return this.mapDocRow(rows[0]);
  }

  updateDocument(input: UpdateDocInput): DocumentItem | null {
    const rows = this.queryAll('SELECT * FROM documents WHERE id = ?', [input.id]);
    if (rows.length === 0) return null;
    const existing = this.mapDocRow(rows[0]);
    const now = nowIso();
    const nextVersion =
      input.content !== undefined && input.content !== existing.content
        ? existing.version + 1
        : existing.version;
    this.run(
      `UPDATE documents SET
        title = ?, category = ?, status = ?, content = ?, tags_json = ?, version = ?, updated_at = ?
      WHERE id = ?`,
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
    );
    this.touchProject(existing.projectId);
    this.persist();
    const updatedRows = this.queryAll('SELECT * FROM documents WHERE id = ?', [input.id]);
    return this.mapDocRow(updatedRows[0]);
  }

  deleteDocument(docId: string): boolean {
    const rows = this.queryAll('SELECT project_id FROM documents WHERE id = ?', [docId]);
    this.run('DELETE FROM documents WHERE id = ?', [docId]);
    if (rows.length > 0) this.touchProject(String(rows[0].project_id));
    this.persist();
    return true;
  }

  listGuidelines(projectId: string): GuidelineItem[] {
    const rows = this.queryAll(
      'SELECT * FROM guidelines WHERE project_id = ? ORDER BY rowid ASC',
      [projectId]
    );
    return rows.map((r) => this.mapGuidelineRow(r));
  }

  toggleGuideline(guidelineId: string, isCompleted: boolean): GuidelineItem | null {
    const rows = this.queryAll('SELECT * FROM guidelines WHERE id = ?', [guidelineId]);
    if (rows.length === 0) return null;
    const existing = this.mapGuidelineRow(rows[0]);
    this.run('UPDATE guidelines SET is_completed = ? WHERE id = ?', [
      isCompleted ? 1 : 0,
      guidelineId,
    ]);
    this.touchProject(existing.projectId);
    this.persist();
    return { ...existing, isCompleted };
  }

  listAiMessages(projectId: string): AiMessage[] {
    const rows = this.queryAll(
      'SELECT * FROM ai_messages WHERE project_id = ? ORDER BY created_at ASC',
      [projectId]
    );
    return rows.map((r) => this.mapAiMessageRow(r));
  }

  addAiMessage(
    projectId: string,
    role: 'user' | 'assistant',
    content: string,
    actionType: AiActionType
  ): AiMessage {
    const id = makeId('msg');
    const now = nowIso();
    this.run(
      `INSERT INTO ai_messages (id, project_id, role, content, action_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, projectId, role, content, actionType, now]
    );
    this.persist();
    return { id, projectId, role, content, actionType, createdAt: now };
  }

  clearAiMessages(projectId: string): boolean {
    this.run('DELETE FROM ai_messages WHERE project_id = ?', [projectId]);
    this.persist();
    return true;
  }

  getSettings(): AppSettings {
    const rows = this.queryAll<{ key: string; value: string }>('SELECT key, value FROM settings');
    const map = new Map<string, string>(rows.map((r) => [String(r.key), String(r.value)]));
    const rawLang = map.get('language');
    return {
      language: rawLang === 'en' ? 'en' : 'th',
      aiProvider: (map.get('aiProvider') as AppSettings['aiProvider']) || DEFAULT_SETTINGS.aiProvider,
      geminiApiKey: map.get('geminiApiKey') ?? DEFAULT_SETTINGS.geminiApiKey,
      geminiModel: map.get('geminiModel') || DEFAULT_SETTINGS.geminiModel,
      openaiApiKey: map.get('openaiApiKey') ?? DEFAULT_SETTINGS.openaiApiKey,
      openaiModel: map.get('openaiModel') || DEFAULT_SETTINGS.openaiModel,
      openaiBaseUrl: map.get('openaiBaseUrl') || DEFAULT_SETTINGS.openaiBaseUrl,
    };
  }

  saveSettings(partial: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = { ...this.getSettings(), ...partial };
    for (const [key, value] of Object.entries(merged)) {
      this.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, String(value ?? '')]
      );
    }
    this.persist();
    return merged;
  }

  exportBinary(): Uint8Array {
    return this.requireDb().export();
  }

  importBinary(bytes: Uint8Array): void {
    if (!this.sql) throw new Error('SQL.js not initialized');
    const nextDb = new this.sql.Database(bytes);
    // Validate tables exist
    nextDb.exec('SELECT count(*) FROM projects');
    this.db?.close();
    this.db = nextDb;
    this.createSchema();
    this.persist();
  }

  private touchProject(projectId: string): void {
    this.run('UPDATE projects SET updated_at = ? WHERE id = ?', [nowIso(), projectId]);
  }
}
