import { marked } from 'marked';
import type { VoxPilotBridge } from '../electron/preload';
import { runAiAssistant } from '../electron/ai';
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
import { formatWebhookPayload } from '../shared/integrations';
import {
  getBlueprintForCategory,
  getDocumentTemplate,
  getPhaseLabel,
  getPhaseShortLabel,
} from '../shared/templates';
import type {
  AiMessage,
  AppSettings,
  CrossProjectTask,
  DocumentAnalysisPlan,
  DocumentItem,
  GuidelineItem,
  ImportedFilePayload,
  LiveSyncEvent,
  Project,
  ProjectDetailBundle,
  ProjectFileItem,
  ProjectPhase,
  ProjectTemplate,
  ProjectWithStats,
  SuggestedTaskItem,
  Task,
  TaskPriority,
} from '../shared/types';

const STORAGE_KEY = 'pm_standalone_store_v1';

interface StandaloneStore {
  projects: Project[];
  tasks: Task[];
  documents: DocumentItem[];
  guidelines: GuidelineItem[];
  aiMessages: AiMessage[];
  templates: ProjectTemplate[];
  settings: AppSettings;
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

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function loadStore(): StandaloneStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StandaloneStore>;
      return {
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        guidelines: Array.isArray(parsed.guidelines) ? parsed.guidelines : [],
        aiMessages: Array.isArray(parsed.aiMessages) ? parsed.aiMessages : [],
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    projects: [],
    tasks: [],
    documents: [],
    guidelines: [],
    aiMessages: [],
    templates: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

let channel: BroadcastChannel | null = null;
function getSyncChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel('pm_standalone_sync');
  }
  return channel;
}

function saveStore(store: StandaloneStore, reason = 'update'): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    getSyncChannel()?.postMessage({ type: 'sync', reason } satisfies LiveSyncEvent);
  } catch {
    // ignore quota errors
  }
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPrintableHtml(title: string, subtitle: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 18mm 16mm; }
    body { font-family: 'Segoe UI', 'Noto Sans Thai', sans-serif; color: #232B42; line-height: 1.6; font-size: 13px; margin: 0; padding: 24px; background: #fff; }
    .header { background: linear-gradient(135deg, #5B8BFF, #4674F5); color: #fff; padding: 20px 24px; border-radius: 16px; margin-bottom: 22px; }
    .header h1 { margin: 0; font-size: 20px; border: none; color: #fff; padding: 0; }
    .header p { margin: 6px 0 0; font-size: 12px; opacity: 0.92; color: #eef3ff; }
    h2 { font-size: 15px; color: #232B42; margin-top: 18px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
    th { background: #f2f5fe; color: #232B42; text-align: left; padding: 8px; border: 1px solid #d9e4ff; }
    td { padding: 7px 8px; border: 1px solid #e9eefa; vertical-align: top; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #e5ecfa; border-radius: 12px; padding: 12px; background: #f8faff; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 800; color: #232B42; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(subtitle)}</p>
  </div>
  ${bodyHtml}
</body>
</html>`;
}

export interface BrowserBridgeHelpers {
  sanitizeFileName: (raw: string, fallback?: string) => string;
  triggerDownload: (blob: Blob, fileName: string) => void;
  openPrintWindow: (html: string, fallbackFileName: string) => void;
  pickFilesFromBrowser: (accept: string, multiple: boolean) => Promise<File[]>;
}

async function parseFileClientSide(
  fileName: string,
  bytes: Uint8Array
): Promise<ImportedFilePayload> {
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '.txt';
  const title = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;

  if (ext === '.xlsx' || ext === '.xls' || ext === '.xlsm' || ext === '.ods') {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(bytes, { type: 'array', cellDates: false });
    const sections: string[] = [];
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      const nonEmpty = rows
        .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
        .filter((r) => r.some((cell) => cell.length > 0));
      if (nonEmpty.length === 0) continue;
      const colCount = Math.max(...nonEmpty.map((r) => r.length));
      const padRow = (r: string[]) =>
        Array.from({ length: colCount }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|'));
      const header = padRow(nonEmpty[0]);
      const sep = header.map(() => '---');
      const body = nonEmpty.slice(1).map((r) => `| ${padRow(r).join(' | ')} |`);
      sections.push(
        `## Sheet: ${sheetName}\n\n| ${header.join(' | ')} |\n| ${sep.join(' | ')} |\n${body.join('\n')}`
      );
    }
    const content = sections.join('\n\n') || '(Empty spreadsheet)';
    return {
      fileName,
      filePath: fileName,
      title,
      extension: ext,
      content,
      sizeBytes: bytes.byteLength,
      sheetCount: wb.SheetNames.length,
    };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  return {
    fileName,
    filePath: fileName,
    title,
    extension: ext,
    content: text,
    sizeBytes: bytes.byteLength,
  };
}

function buildOfflinePlanClientSide(
  docs: Array<{ title: string; content: string }>
): DocumentAnalysisPlan {
  const combined = docs.map((d) => d.content).join('\n\n');
  const suggestedTasks: SuggestedTaskItem[] = [];
  const lines = combined.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const clean = trimmed.replace(/^([-*•]|\d+\.)\s+/, '').trim();
      if (clean.length >= 6 && clean.length <= 160 && suggestedTasks.length < 15) {
        suggestedTasks.push({
          title: clean,
          description: 'Extracted from imported document',
          phase: 'integration',
          priority: 'medium',
          owner: '',
          assignee: '',
          startDate: '',
          dueDate: '',
          tags: ['Imported'],
        });
      }
    } else if (trimmed.startsWith('|') && !trimmed.includes('---')) {
      const cols = trimmed
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (
        cols.length >= 2 &&
        !/^(ชื่องาน|task|title|#|no\.?)$/i.test(cols[0]) &&
        suggestedTasks.length < 25
      ) {
        suggestedTasks.push({
          title: cols[0],
          description: cols[1] || '',
          phase: 'integration',
          priority: 'medium' as TaskPriority,
          owner: '',
          assignee: '',
          startDate: '',
          dueDate: '',
          tags: ['Excel'],
        });
      }
    }
  }

  return {
    summary: `วิเคราะห์เอกสาร ${docs.length} ฉบับ พบรายการงานที่เกี่ยวข้อง ${suggestedTasks.length} รายการ`,
    detectedCategory: 'plan',
    recommendedPhase: 'discovery',
    projectProfilePatch: {},
    suggestedTasks,
    detectedRisks: [
      'ตรวจสอบกำหนดส่งและผู้รับผิดชอบ (Owner) ของงานสำคัญทั้งหมดหลังนำเข้า',
    ],
    providerUsed: 'demo',
    modelUsed: 'browser-offline-analyzer',
  };
}

export function createBrowserLocalBridge(helpers: BrowserBridgeHelpers): VoxPilotBridge {
  const getBundle = (projectId: string): ProjectDetailBundle | null => {
    const store = loadStore();
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) return null;
    const tasks = store.tasks
      .filter((t) => t.projectId === projectId)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAt.localeCompare(b.createdAt));
    const documents = store.documents.filter((d) => d.projectId === projectId);
    const guidelines = store.guidelines.filter((g) => g.projectId === projectId);
    const aiMessages = store.aiMessages.filter((m) => m.projectId === projectId);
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
  };

  return {
    projects: {
      list: async (): Promise<ProjectWithStats[]> => {
        const store = loadStore();
        return [...store.projects]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((p) => {
            const tasks = store.tasks.filter((t) => t.projectId === p.id);
            const docs = store.documents.filter((d) => d.projectId === p.id);
            const guidelines = store.guidelines.filter((g) => g.projectId === p.id);
            return { ...p, stats: computeProjectStats(tasks, docs, guidelines) };
          });
      },
      getBundle: async (projectId) => getBundle(projectId),
      create: async (input) => {
        const store = loadStore();
        const id = makeId('prj');
        const now = nowIso();
        const savedTemplate = input.templateId
          ? store.templates.find((tpl) => tpl.id === input.templateId)
          : undefined;
        const initialPhases = (
          savedTemplate && (!input.customPhases || input.customPhases.length === 0)
            ? savedTemplate.customPhases
            : input.customPhases ?? []
        )
          .filter((p) => p && p.id && p.label)
          .map((p) => ({ ...p, isCustom: true }));
        const initialPhaseId: ProjectPhase = initialPhases[0]?.id ?? '';
        const project: Project = {
          id,
          name: (input.name ?? '').trim(),
          code: ((input.code ?? '').trim() || 'PRJ-001').toUpperCase(),
          category: input.category || savedTemplate?.category || 'general',
          phase: initialPhaseId,
          status: 'active',
          description: (input.description ?? '').trim(),
          clientName: (input.clientName ?? '').trim(),
          targetGoLive: (input.targetGoLive ?? '').trim(),
          techStack: (input.techStack ?? '').trim(),
          customPhases: initialPhases,
          customFields: input.customFields ?? savedTemplate?.customFields ?? [],
          automationRules:
            input.automationRules ??
            savedTemplate?.automationRules ??
            DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r })),
          teamMembers: [],
          createdAt: now,
          updatedAt: now,
        };
        store.projects.push(project);

        if (savedTemplate) {
          savedTemplate.tasks.forEach((t, idx) => {
            store.tasks.push({
              id: makeId('tsk'),
              projectId: id,
              title: t.title,
              description: t.description,
              phase: t.phase || initialPhaseId,
              status: 'todo',
              priority: t.priority,
              owner: '',
              assignee: '',
              startDate: '',
              dueDate: '',
              subtasks: (t.subtasks ?? []).map((st) => ({
                ...st,
                id: makeId('sub'),
                isCompleted: false,
              })),
              tags: [...(t.tags ?? [])],
              isMilestone: Boolean(t.isMilestone),
              dependsOn: [],
              sortOrder: idx,
              comments: [],
              activities: [],
              customFields: { ...(t.customFields ?? {}) },
              createdAt: now,
              updatedAt: now,
            });
          });
        } else if (input.applyTemplate) {
          const bp = getBlueprintForCategory(project.category);
          for (const t of bp.tasks) {
            store.tasks.push({
              id: makeId('tsk'),
              projectId: id,
              title: t.title,
              description: t.description,
              phase: initialPhaseId,
              status: 'todo',
              priority: t.priority,
              owner: '',
              assignee: '',
              startDate: '',
              dueDate: '',
              subtasks: [],
              tags: [...t.tags],
              createdAt: now,
              updatedAt: now,
            });
          }
          for (const cat of bp.initialDocCategories) {
            const tpl = getDocumentTemplate(cat, project.name);
            store.documents.push({
              id: makeId('doc'),
              projectId: id,
              title: tpl.title,
              category: cat,
              status: 'draft',
              content: tpl.content,
              tags: ['Template'],
              version: 1,
              createdAt: now,
              updatedAt: now,
            });
          }
          for (const g of bp.guidelines) {
            store.guidelines.push({
              id: makeId('gdl'),
              projectId: id,
              phase: initialPhaseId,
              groupName: g.groupName,
              title: g.title,
              description: g.description,
              whyItMatters: g.whyItMatters,
              isCompleted: false,
              priority: g.priority,
            });
          }
        }
        saveStore(store, 'projects:create');
        return getBundle(id)!;
      },
      update: async (input) => {
        const store = loadStore();
        const idx = store.projects.findIndex((p) => p.id === input.id);
        if (idx < 0) return null;
        const existing = store.projects[idx];
        const now = nowIso();
        const nextCustomPhases = input.customPhases ?? existing.customPhases;
        let nextPhase: ProjectPhase = input.phase ?? existing.phase;

        if (input.customPhases !== undefined) {
          const validIds = new Set(nextCustomPhases.map((p) => p.id));
          const removedIds = new Set(
            existing.customPhases.map((p) => p.id).filter((pid) => !validIds.has(pid))
          );
          for (const t of store.tasks) {
            if (t.projectId === input.id && removedIds.has(t.phase)) {
              t.phase = '';
              t.updatedAt = now;
            }
          }
          if (removedIds.has(nextPhase)) nextPhase = nextCustomPhases[0]?.id ?? '';
          if (!nextPhase && nextCustomPhases.length > 0 && input.phase === undefined) {
            nextPhase = nextCustomPhases[0].id;
          }
        }

        const updated: Project = {
          ...existing,
          name: input.name ?? existing.name,
          code: input.code ?? existing.code,
          category: input.category ?? existing.category,
          phase: nextPhase,
          status: input.status ?? existing.status,
          description: input.description ?? existing.description,
          clientName: input.clientName ?? existing.clientName,
          targetGoLive: input.targetGoLive ?? existing.targetGoLive,
          techStack: input.techStack ?? existing.techStack,
          customPhases: nextCustomPhases,
          customCategories: input.customCategories ?? existing.customCategories ?? [],
          customFields: input.customFields ?? existing.customFields ?? [],
          automationRules:
            input.automationRules ??
            existing.automationRules ??
            DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r })),
          webhookUrl:
            input.webhookUrl !== undefined ? input.webhookUrl.trim() : (existing.webhookUrl ?? ''),
          webhookPlatform: input.webhookPlatform ?? existing.webhookPlatform ?? 'teams',
          teamMembers: input.teamMembers ?? existing.teamMembers,
          updatedAt: now,
        };
        store.projects[idx] = updated;
        saveStore(store, 'projects:update');
        const bundle = getBundle(input.id);
        return bundle ? bundle.project : null;
      },
      delete: async (projectId) => {
        const store = loadStore();
        store.projects = store.projects.filter((p) => p.id !== projectId);
        store.tasks = store.tasks.filter((t) => t.projectId !== projectId);
        store.documents = store.documents.filter((d) => d.projectId !== projectId);
        store.guidelines = store.guidelines.filter((g) => g.projectId !== projectId);
        store.aiMessages = store.aiMessages.filter((m) => m.projectId !== projectId);
        saveStore(store, 'projects:delete');
        return true;
      },
      exportReport: async ({ projectId, format }) => {
        const bundle = getBundle(projectId);
        if (!bundle) return { saved: false };
        const { project, tasks, documents, guidelines } = bundle;
        const phaseLabel = getPhaseLabel(project.phase, project.customPhases);
        const taskRows = tasks
          .map(
            (t) =>
              `<tr><td>${escapeHtml(t.title)}</td><td>${escapeHtml(
                getPhaseShortLabel(t.phase, project.customPhases)
              )}</td><td>${escapeHtml(t.status)}</td><td>${escapeHtml(
                t.priority
              )}</td><td>${escapeHtml(t.owner || '-')}</td><td>${escapeHtml(
                t.startDate || '-'
              )}</td><td>${escapeHtml(t.dueDate || '-')}</td></tr>`
          )
          .join('');
        const bodyHtml = `
          <div class="kpi-grid">
            <div class="kpi"><div class="kpi-label">Progress</div><div class="kpi-val">${project.stats.progressPercent}%</div></div>
            <div class="kpi"><div class="kpi-label">Health Score</div><div class="kpi-val">${project.stats.healthScore}/100</div></div>
            <div class="kpi"><div class="kpi-label">Documents</div><div class="kpi-val">${documents.length}</div></div>
            <div class="kpi"><div class="kpi-label">Tasks Done</div><div class="kpi-val">${project.stats.doneTasks}/${project.stats.totalTasks}</div></div>
          </div>
          <h2>รายการงานทั้งหมด (${tasks.length})</h2>
          <table><thead><tr><th>ชื่องาน</th><th>เฟส</th><th>สถานะ</th><th>ความสำคัญ</th><th>Owner</th><th>เริ่ม</th><th>ส่ง</th></tr></thead><tbody>${taskRows}</tbody></table>
          <h2>เช็คลิสต์คุณภาพ</h2>
          <p>ผ่านแล้ว ${guidelines.filter((g) => g.isCompleted).length}/${guidelines.length} ข้อ</p>
        `;
        const html = buildPrintableHtml(
          `${project.name} (${project.code})`,
          `Project Status Report · Phase: ${phaseLabel}`,
          bodyHtml
        );
        const fileName = `${helpers.sanitizeFileName(project.code)}-Status-Report-${new Date()
          .toISOString()
          .slice(0, 10)}`;
        if (format === 'html') {
          helpers.triggerDownload(
            new Blob([html], { type: 'text/html;charset=utf-8' }),
            `${fileName}.html`
          );
          return { saved: true, filePath: `${fileName}.html` };
        }
        helpers.openPrintWindow(html, fileName);
        return { saved: true, filePath: `${fileName}.pdf` };
      },
      exportExcel: async (projectId) => {
        const bundle = getBundle(projectId);
        if (!bundle) return { saved: false };
        const XLSX = await import('xlsx');
        const { project, tasks } = bundle;
        const wb = XLSX.utils.book_new();
        const taskRows = [
          ['#', 'ชื่องาน', 'เฟส', 'สถานะ', 'ความสำคัญ', 'Owner', 'ผู้รับผิดชอบ', 'วันที่เริ่ม', 'กำหนดส่ง', 'Sub-tasks'],
          ...tasks.map((t, i) => [
            i + 1,
            t.title,
            getPhaseShortLabel(t.phase, project.customPhases),
            t.status,
            t.priority,
            t.owner || '',
            t.assignee || '',
            t.startDate || '',
            t.dueDate || '',
            t.subtasks.length > 0
              ? `${t.subtasks.filter((s) => s.isCompleted).length}/${t.subtasks.length}`
              : '-',
          ]),
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(taskRows), 'Tasks');
        const subRows: Array<Array<string | number>> = [
          ['#', 'งานหลัก', 'ชื่องานย่อย', 'Owner งานย่อย', 'สถานะ'],
        ];
        let sIdx = 1;
        for (const t of tasks) {
          for (const st of t.subtasks) {
            subRows.push([sIdx++, t.title, st.title, st.owner || '', st.isCompleted ? 'Done' : 'Open']);
          }
        }
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(subRows), 'Sub-tasks');
        const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
        const fileName = `${helpers.sanitizeFileName(project.code)}-Tasks-${new Date()
          .toISOString()
          .slice(0, 10)}.xlsx`;
        helpers.triggerDownload(
          new Blob([out], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
          fileName
        );
        return { saved: true, filePath: fileName };
      },
    },

    tasks: {
      listAll: async (): Promise<CrossProjectTask[]> => {
        const store = loadStore();
        const projectMap = new Map(store.projects.map((p) => [p.id, p]));
        return store.tasks
          .map((t) => {
            const prj = projectMap.get(t.projectId);
            return {
              ...t,
              projectName: prj?.name ?? 'Unknown Project',
              projectCode: prj?.code ?? '',
              projectPhases: prj?.customPhases ?? [],
            };
          })
          .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
      },
      create: async (input) => {
        const store = loadStore();
        if ((input.status ?? 'todo') === 'done' && (input.dependsOn?.length ?? 0) > 0) {
          const unresolved = getUnresolvedDependencies(input.dependsOn, store.tasks);
          if (unresolved.length > 0) {
            throw new DependencyBlockedError(unresolved);
          }
        }
        const now = nowIso();
        const prjTasksCount = store.tasks.filter((t) => t.projectId === input.projectId).length;
        const task: Task = {
          id: makeId('tsk'),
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
          subtasks: input.subtasks ?? [],
          tags: input.tags ?? [],
          isMilestone: Boolean(input.isMilestone),
          dependsOn: input.dependsOn ?? [],
          sortOrder: input.sortOrder ?? prjTasksCount,
          comments: [],
          activities: [
            {
              id: makeId('act'),
              actor: 'Team',
              action: 'created',
              detail: input.title.trim(),
              createdAt: now,
            },
          ],
          customFields: input.customFields ?? {},
          approvalStatus: input.approvalStatus ?? 'none',
          approvalBy: '',
          approvalAt: '',
          approvalNote: '',
          attachments: input.attachments ?? [],
          estimatedHours: Number(input.estimatedHours ?? 0),
          loggedMinutes: Math.max(0, Math.round(Number(input.loggedMinutes ?? 0))),
          timerStartedAt: '',
          createdAt: now,
          updatedAt: now,
        };
        store.tasks.push(task);
        const prj = store.projects.find((p) => p.id === input.projectId);
        if (prj) prj.updatedAt = now;
        saveStore(store, 'tasks:create');
        return task;
      },
      update: async (input) => {
        const store = loadStore();
        const idx = store.tasks.findIndex((t) => t.id === input.id);
        if (idx < 0) return null;
        const existing = store.tasks[idx];
        const prj = store.projects.find((p) => p.id === existing.projectId);
        const rules = prj?.automationRules ?? DEFAULT_AUTOMATION_RULES;
        const candidateDeps =
          input.dependsOn !== undefined ? input.dependsOn : existing.dependsOn ?? [];
        const unresolved = getUnresolvedDependencies(candidateDeps, store.tasks, existing.id);
        if (unresolved.length > 0 && input.status === 'done') {
          throw new DependencyBlockedError(unresolved);
        }
        const now = nowIso();
        const { next } = applyTaskUpdateWithRules(existing, input, rules, now, {
          blockAutoComplete: unresolved.length > 0 && input.status === undefined,
        });
        store.tasks[idx] = next;
        saveStore(store, 'tasks:update');
        return next;
      },
      duplicate: async (taskId) => {
        const store = loadStore();
        const src = store.tasks.find((t) => t.id === taskId);
        if (!src) return null;
        const now = nowIso();
        const copy: Task = {
          ...src,
          id: makeId('tsk'),
          title: `${src.title} (Copy)`,
          status: 'todo',
          subtasks: (src.subtasks ?? []).map((st) => ({
            ...st,
            id: makeId('sub'),
            isCompleted: false,
          })),
          comments: [],
          activities: [
            {
              id: makeId('act'),
              actor: 'Team',
              action: 'created',
              detail: `Duplicated from ${src.title}`,
              createdAt: now,
            },
          ],
          sortOrder: (src.sortOrder ?? 0) + 1,
          createdAt: now,
          updatedAt: now,
        };
        store.tasks.push(copy);
        saveStore(store, 'tasks:create');
        return copy;
      },
      delete: async (taskId) => {
        const store = loadStore();
        store.tasks = store.tasks.filter((t) => t.id !== taskId);
        saveStore(store, 'tasks:delete');
        return true;
      },
    },

    templates: {
      list: async () => loadStore().templates,
      saveFromProject: async ({ projectId, name, description }) => {
        const store = loadStore();
        const project = store.projects.find((p) => p.id === projectId);
        if (!project) return null;
        const tasks = store.tasks
      .filter((t) => t.projectId === projectId)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAt.localeCompare(b.createdAt));
        const tpl: ProjectTemplate = {
          id: makeId('tpl'),
          name: name.trim() || `${project.name} Template`,
          description: (description ?? '').trim() || project.description,
          category: project.category,
          customPhases: project.customPhases,
          customFields: project.customFields ?? [],
          automationRules: project.automationRules ?? DEFAULT_AUTOMATION_RULES,
          tasks: tasks.map((t) => ({
            title: t.title,
            description: t.description,
            phase: t.phase,
            priority: t.priority,
            isMilestone: Boolean(t.isMilestone),
            subtasks: (t.subtasks ?? []).map((st) => ({ ...st, isCompleted: false })),
            tags: [...t.tags],
            customFields: { ...(t.customFields ?? {}) },
          })),
          createdAt: nowIso(),
        };
        store.templates.unshift(tpl);
        saveStore(store, 'templates:save');
        return tpl;
      },
      delete: async (templateId) => {
        const store = loadStore();
        store.templates = store.templates.filter((t) => t.id !== templateId);
        saveStore(store, 'templates:delete');
        return true;
      },
    },

    docs: {
      create: async (input) => {
        const store = loadStore();
        const now = nowIso();
        const doc: DocumentItem = {
          id: makeId('doc'),
          projectId: input.projectId,
          title: input.title.trim(),
          category: input.category,
          status: input.status ?? 'draft',
          content: input.content ?? '',
          tags: input.tags ?? [],
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
        store.documents.push(doc);
        saveStore(store, 'docs:create');
        return doc;
      },
      update: async (input) => {
        const store = loadStore();
        const idx = store.documents.findIndex((d) => d.id === input.id);
        if (idx < 0) return null;
        const existing = store.documents[idx];
        const updated: DocumentItem = {
          ...existing,
          ...input,
          version:
            input.content !== undefined && input.content !== existing.content
              ? existing.version + 1
              : existing.version,
          updatedAt: nowIso(),
        };
        store.documents[idx] = updated;
        saveStore(store, 'docs:update');
        return updated;
      },
      delete: async (docId) => {
        const store = loadStore();
        store.documents = store.documents.filter((d) => d.id !== docId);
        saveStore(store, 'docs:delete');
        return true;
      },
      parseDroppedFile: async ({ fileName, bytes }) =>
        parseFileClientSide(fileName, new Uint8Array(bytes)),
      pickAndImportFiles: async () => {
        const files = await helpers.pickFilesFromBrowser(
          '.xlsx,.xls,.xlsm,.ods,.md,.markdown,.txt,.csv,.json,.log',
          true
        );
        const out: ImportedFilePayload[] = [];
        for (const f of files) {
          const buf = await f.arrayBuffer();
          out.push(await parseFileClientSide(f.name, new Uint8Array(buf)));
        }
        return out;
      },
      importMarkdown: async () => {
        const files = await helpers.pickFilesFromBrowser(
          '.md,.markdown,.txt,.xlsx,.xls,.csv,.json',
          false
        );
        if (files.length === 0) return null;
        const f = files[0];
        const buf = await f.arrayBuffer();
        const parsed = await parseFileClientSide(f.name, new Uint8Array(buf));
        return { title: parsed.title, content: parsed.content, filePath: parsed.filePath };
      },
      analyzeAndPlan: async ({ docs }) => buildOfflinePlanClientSide(docs),
      applyPlan: async (input) => {
        const store = loadStore();
        const now = nowIso();
        let updatedProfile = false;
        let tasksCreated = 0;
        let summaryDocCreated = false;
        const prj = store.projects.find((p) => p.id === input.projectId);
        if (!prj) return { updatedProfile, tasksCreated, summaryDocCreated };

        if (input.applyProfile) {
          const patch = input.plan.projectProfilePatch;
          prj.description = patch.description || prj.description;
          prj.clientName = patch.clientName || prj.clientName;
          prj.targetGoLive = patch.targetGoLive || prj.targetGoLive;
          prj.techStack = patch.techStack || prj.techStack;
          updatedProfile = true;
        }
        if (input.applyTasks) {
          const selected = new Set(input.selectedTaskIndexes);
          input.plan.suggestedTasks.forEach((t, i) => {
            if (!selected.has(i)) return;
            store.tasks.push({
              id: makeId('tsk'),
              projectId: input.projectId,
              title: t.title,
              description: t.description,
              phase: t.phase,
              status: 'todo',
              priority: t.priority,
              owner: t.owner || '',
              assignee: t.assignee || '',
              startDate: t.startDate || '',
              dueDate: t.dueDate || '',
              subtasks: t.subtasks ?? [],
              tags: t.tags ?? [],
              createdAt: now,
              updatedAt: now,
            });
            tasksCreated += 1;
          });
        }
        if (input.saveSummaryDoc) {
          store.documents.push({
            id: makeId('doc'),
            projectId: input.projectId,
            title: `Analysis — ${input.sourceDocTitle || prj.name}`,
            category: input.plan.detectedCategory,
            status: 'draft',
            content: `# สรุปวิเคราะห์เอกสาร\n\n${input.plan.summary}`,
            tags: ['Analysis'],
            version: 1,
            createdAt: now,
            updatedAt: now,
          });
          summaryDocCreated = true;
        }
        saveStore(store, 'docs:apply-plan');
        return { updatedProfile, tasksCreated, summaryDocCreated };
      },
      exportMarkdown: async ({ title, content }) => {
        const fileName = `${helpers.sanitizeFileName(title, 'document')}.md`;
        helpers.triggerDownload(
          new Blob([content || ''], { type: 'text/markdown;charset=utf-8' }),
          fileName
        );
        return { saved: true, filePath: fileName };
      },
      exportPdf: async ({ title, content, projectName }) => {
        const bodyHtml = marked.parse(content || '', { async: false }) as string;
        const html = buildPrintableHtml(title, `Project: ${projectName}`, bodyHtml);
        helpers.openPrintWindow(html, title);
        return { saved: true, filePath: `${helpers.sanitizeFileName(title, 'document')}.pdf` };
      },
    },

    guidelines: {
      toggle: async (id, isCompleted) => {
        const store = loadStore();
        const item = store.guidelines.find((g) => g.id === id);
        if (!item) return null;
        item.isCompleted = isCompleted;
        saveStore(store, 'guidelines:toggle');
        return item;
      },
    },

    ai: {
      ask: async (input) => {
        const bundle = getBundle(input.projectId);
        if (!bundle) throw new Error('Project not found');
        const store = loadStore();
        const userMsg: AiMessage = {
          id: makeId('aim'),
          projectId: input.projectId,
          role: 'user',
          content: input.prompt.trim() || input.actionType,
          actionType: input.actionType,
          createdAt: nowIso(),
        };
        store.aiMessages.push(userMsg);
        saveStore(store, 'ai:ask');

        try {
          const result = await runAiAssistant(input, bundle, store.settings);
          const nextStore = loadStore();
          const createdMessage: AiMessage = {
            id: makeId('aim'),
            projectId: input.projectId,
            role: 'assistant',
            content: result.reply,
            actionType: input.actionType,
            createdAt: nowIso(),
          };
          nextStore.aiMessages.push(createdMessage);
          saveStore(nextStore, 'ai:reply');
          return { ...result, createdMessage };
        } catch (err) {
          const nextStore = loadStore();
          const fallbackReply = `⚠️ ไม่สามารถเชื่อมต่อผู้ให้บริการ AI ได้: ${
            err instanceof Error ? err.message : String(err)
          }`;
          const createdMessage: AiMessage = {
            id: makeId('aim'),
            projectId: input.projectId,
            role: 'assistant',
            content: fallbackReply,
            actionType: input.actionType,
            createdAt: nowIso(),
          };
          nextStore.aiMessages.push(createdMessage);
          saveStore(nextStore, 'ai:fallback');
          return {
            reply: fallbackReply,
            providerUsed: store.settings.aiProvider,
            modelUsed: 'error-fallback',
            createdMessage,
          };
        }
      },
      clear: async (projectId) => {
        const store = loadStore();
        store.aiMessages = store.aiMessages.filter((m) => m.projectId !== projectId);
        saveStore(store, 'ai:clear');
        return true;
      },
    },

    settings: {
      get: async () => loadStore().settings,
      save: async (partial) => {
        const store = loadStore();
        store.settings = { ...store.settings, ...partial };
        saveStore(store, 'settings:save');
        return store.settings;
      },
    },

    db: {
      getInfo: async () => ({
        dbPath: 'Browser Storage (Cloud Static Mode / Vercel)',
      }),
      backup: async () => {
        const store = loadStore();
        const fileName = `project-management-backup-${new Date().toISOString().slice(0, 10)}.json`;
        helpers.triggerDownload(
          new Blob([JSON.stringify(store, null, 2)], { type: 'application/json;charset=utf-8' }),
          fileName
        );
        return { saved: true, filePath: fileName };
      },
      restore: async () => {
        const files = await helpers.pickFilesFromBrowser('.json', false);
        if (files.length === 0) return { restored: false };
        const text = await files[0].text();
        const parsed = JSON.parse(text) as Partial<StandaloneStore>;
        if (!Array.isArray(parsed.projects)) {
          throw new Error('Invalid JSON backup file');
        }
        saveStore(
          {
            projects: parsed.projects ?? [],
            tasks: parsed.tasks ?? [],
            documents: parsed.documents ?? [],
            guidelines: parsed.guidelines ?? [],
            aiMessages: parsed.aiMessages ?? [],
            templates: Array.isArray(parsed.templates) ? parsed.templates : [],
            settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          },
          'db:restore'
        );
        return { restored: true, filePath: files[0].name };
      },
    },

    share: {
      getInfo: async () => ({
        isWebMode: true,
        localUrl: window.location.origin,
        networkUrls: [window.location.origin],
        onlineCount: 1,
      }),
      subscribeEvents: (onEvent) => {
        const ch = getSyncChannel();
        if (!ch) return () => {};
        const listener = (e: MessageEvent<LiveSyncEvent>) => {
          if (e.data) onEvent(e.data);
        };
        ch.addEventListener('message', listener);
        return () => ch.removeEventListener('message', listener);
      },
    },

    integrations: {
      sendWebhook: async ({ webhookUrl, platform, title, text }) => {
        const url = (webhookUrl || '').trim();
        if (!/^https?:\/\//i.test(url)) {
          return { ok: false, error: 'Webhook URL ต้องขึ้นต้นด้วย https:// หรือ http://' };
        }
        try {
          const body = formatWebhookPayload(platform, title, text);
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (!res.ok) {
            return { ok: false, status: res.status, error: `HTTP ${res.status}` };
          }
          return { ok: true, status: res.status };
        } catch (err) {
          return {
            ok: false,
            error:
              'เบราว์เซอร์บล็อก CORS ของปลายทาง Webhook ในโหมด Static — แนะนำกด "คัดลอกข้อความสรุป" เพื่อวางในกลุ่มแชท หรือรันผ่าน Local/Node Server ครับ (' +
              (err instanceof Error ? err.message : String(err)) +
              ')',
          };
        }
      },
    },

    files: {
      list: async (projectId) => {
        try {
          const raw = window.localStorage.getItem(`pm_vault_files_${projectId}`);
          const arr = raw ? (JSON.parse(raw) as Array<ProjectFileItem & { contentBase64?: string }>) : [];
          return arr.map(({ contentBase64: _c, ...meta }) => meta);
        } catch {
          return [];
        }
      },
      upload: async (input) => {
        const key = `pm_vault_files_${input.projectId}`;
        const raw = window.localStorage.getItem(key);
        const arr = raw ? (JSON.parse(raw) as Array<ProjectFileItem & { contentBase64?: string }>) : [];
        const item: ProjectFileItem & { contentBase64?: string } = {
          id: makeId('fil'),
          projectId: input.projectId,
          fileName: input.fileName.trim(),
          mimeType: input.mimeType || 'application/octet-stream',
          sizeBytes: input.sizeBytes ?? 0,
          category: input.category || 'other',
          note: input.note || '',
          uploadedBy: input.uploadedBy || '',
          externalUrl: input.externalUrl || '',
          contentBase64: input.contentBase64 || '',
          createdAt: nowIso(),
        };
        arr.unshift(item);
        window.localStorage.setItem(key, JSON.stringify(arr));
        const { contentBase64: _c, ...meta } = item;
        return meta;
      },
      download: async (fileId, fileName, externalUrl) => {
        if (externalUrl) {
          window.open(externalUrl, '_blank', 'noopener,noreferrer');
          return { saved: true, filePath: externalUrl };
        }
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (!k || !k.startsWith('pm_vault_files_')) continue;
          const arr = JSON.parse(window.localStorage.getItem(k) || '[]') as Array<
            ProjectFileItem & { contentBase64?: string }
          >;
          const found = arr.find((f) => f.id === fileId);
          if (found?.contentBase64) {
            const bin = atob(found.contentBase64);
            const bytes = new Uint8Array(bin.length);
            for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
            helpers.triggerDownload(new Blob([bytes], { type: found.mimeType }), found.fileName || fileName);
            return { saved: true, filePath: found.fileName };
          }
        }
        return { saved: false };
      },
      preview: async (fileId, externalUrl) => {
        if (externalUrl) {
          window.open(externalUrl, '_blank', 'noopener,noreferrer');
          return;
        }
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (!k || !k.startsWith('pm_vault_files_')) continue;
          const arr = JSON.parse(window.localStorage.getItem(k) || '[]') as Array<
            ProjectFileItem & { contentBase64?: string }
          >;
          const found = arr.find((f) => f.id === fileId);
          if (found?.contentBase64) {
            const bin = atob(found.contentBase64);
            const bytes = new Uint8Array(bin.length);
            for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
            const url = URL.createObjectURL(new Blob([bytes], { type: found.mimeType }));
            window.open(url, '_blank', 'noopener,noreferrer');
            return;
          }
        }
      },
      delete: async (fileId) => {
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (!k || !k.startsWith('pm_vault_files_')) continue;
          const arr = JSON.parse(window.localStorage.getItem(k) || '[]') as ProjectFileItem[];
          const next = arr.filter((f) => f.id !== fileId);
          if (next.length !== arr.length) {
            window.localStorage.setItem(k, JSON.stringify(next));
            return true;
          }
        }
        return false;
      },
    },

    auth: {
      getStatus: async () => ({
        user: null,
        hasUsers: false,
        dbEngine: 'browser',
      }),
      login: async () => ({ ok: false, error: 'Team Auth requires Supabase PostgreSQL backend' }),
      register: async () => ({ ok: false, error: 'Team Auth requires Supabase PostgreSQL backend' }),
      logout: async () => {},
      listUsers: async () => [],
      deleteUser: async () => false,
    },
  };
}
