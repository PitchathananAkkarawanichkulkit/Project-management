import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import * as XLSX from 'xlsx';
import { VoxPilotDatabase } from '../electron/db';
import { extractSuggestedTasksFromReply, runAiAssistant } from '../electron/ai';
import { analyzeDocumentsOffline, extractTextFromBuffer } from '../electron/importer';
import { computeProjectAlerts } from '../shared/advisor';
import {
  createCustomPhaseDefinition,
  getAllPhases,
  getPhaseShortLabel,
  PHASES,
} from '../shared/templates';
import {
  buildProjectDigestText,
  buildProjectIcs,
  formatWebhookPayload,
} from '../shared/integrations';
import {
  buildExecutiveReportHtml,
  computeExecutivePortfolioSummary,
} from '../shared/executiveReport';
import { localizePhase, statusLabel } from '../shared/i18n';
import { startWebServer } from '../server/index';

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-studio-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'test.sqlite');
}

function createTestProject(db: VoxPilotDatabase) {
  return db.createProject({
    name: 'Product Launch Q3',
    code: 'PRJ-001',
    category: 'business',
    description: 'Plan and execute the Q3 product launch across all channels',
    clientName: 'Marketing Department',
    targetGoLive: '2027-03-01',
    techStack: 'Notion / Excel / Design Team',
    applyTemplate: true,
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('General Project Management SQLite database, Importer & AI Co-Pilot', () => {
  it('starts clean with zero mock-up projects and persists real projects across reloads', async () => {
    const dbPath = createTempDbPath();
    const db1 = new VoxPilotDatabase(dbPath);
    await db1.init();

    expect(db1.listProjects().length).toBe(0);

    const bundle = createTestProject(db1);
    expect(bundle.tasks.length).toBeGreaterThanOrEqual(6);
    expect(bundle.documents.length).toBeGreaterThanOrEqual(3);
    expect(bundle.guidelines.length).toBeGreaterThanOrEqual(6);

    db1.updateProject({
      id: bundle.project.id,
      clientName: 'Executive Team',
    });

    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    const reloadedBundle = db2.getProjectBundle(bundle.project.id)!;
    expect(reloadedBundle.project.name).toBe('Product Launch Q3');
    expect(reloadedBundle.project.clientName).toBe('Executive Team');
  });

  it('detects overdue tasks, hold tasks, pending counts, and project deadline alerts', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();
    const created = createTestProject(db);

    db.createTask({
      projectId: created.project.id,
      title: 'Finalize Launch Budget',
      phase: 'provisioning',
      priority: 'critical',
      status: 'hold',
      dueDate: '2020-01-01',
    });
    db.createTask({
      projectId: created.project.id,
      title: 'Wait for Vendor Quote',
      phase: 'provisioning',
      priority: 'medium',
      status: 'pending',
    });

    const bundle = db.getProjectBundle(created.project.id)!;
    const alerts = computeProjectAlerts(bundle.project, bundle.tasks);
    expect(alerts.some((a) => a.source === 'overdue')).toBe(true);
    expect(alerts.some((a) => a.source === 'hold')).toBe(true);
    expect(bundle.project.stats.holdTasks).toBe(1);
    expect(bundle.project.stats.pendingTasks).toBe(1);
  });

  it('supports Deep Document Context, Meeting-to-Tasks, Workflow Diagram, and JSON task parsing', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();
    const created = createTestProject(db);
    const bundle = db.getProjectBundle(created.project.id)!;
    const settings = db.getSettings();

    const meetingOut = await runAiAssistant(
      {
        projectId: created.project.id,
        actionType: 'meeting-to-tasks',
        prompt:
          '- สรุปงบประมาณแคมเปญและขออนุมัติ ด่วน @Finance\n- ออกแบบสไลด์นำเสนอและส่งตรวจกับทีมการตลาด',
        attachedDocIds: [bundle.documents[0].id],
      },
      bundle,
      settings
    );
    expect(meetingOut.suggestedTasks && meetingOut.suggestedTasks.length).toBe(2);
    expect(meetingOut.reply).toContain(bundle.documents[0].title);

    const diagramOut = await runAiAssistant(
      { projectId: created.project.id, actionType: 'diagram', prompt: '' },
      bundle,
      settings
    );
    expect(diagramOut.reply).toContain('```mermaid');
    expect(diagramOut.suggestedDocTitle).toContain('Diagram');

    const parsed = extractSuggestedTasksFromReply(
      'สรุปแผนงาน\n```json-tasks\n[{"title":"จัดเตรียมเอกสารนำเสนอ","description":"สรุปสไลด์สำหรับผู้บริหาร","phase":"architecture","priority":"critical","startDate":"2026-12-22","dueDate":"2026-12-26","tags":["Brief"]}]\n```'
    );
    expect(parsed.tasks.length).toBe(1);
    expect(parsed.tasks[0].title).toBe('จัดเตรียมเอกสารนำเสนอ');
    expect(parsed.tasks[0].startDate).toBe('2026-12-22');
    expect(parsed.tasks[0].dueDate).toBe('2026-12-26');
    expect(parsed.cleanedReply).toBe('สรุปแผนงาน');
  });

  it('imports CSV/MD buffers and analyzes general project briefs into Profile, Tasks & Risks', async () => {
    const csvBytes = new TextEncoder().encode('รายการ,งบประมาณ,หมายเหตุ\nสถานที่จัดงาน,50000,โรงแรมใจกลางเมือง');
    const csvDoc = await extractTextFromBuffer('budget_items.csv', csvBytes);
    expect(csvDoc.content).toContain('| รายการ | งบประมาณ | หมายเหตุ |');

    const briefText = `
ลูกค้า: บริษัท ตัวอย่าง จำกัด
เป้าหมาย: 2027-04-30
เครื่องมือ: Excel / Notion / ทีมออกแบบ
ขอบเขตโปรเจ็ค:
- รวบรวมความต้องการและสรุปขอบเขตงานกับผู้บริหาร
- จัดซื้ออุปกรณ์และจองสถานที่จัดงานให้เรียบร้อย
- ดำเนินงานผลิตสื่อและเตรียมเอกสารประกอบงาน
- ตรวจสอบความพร้อมและซักซ้อมคิวหน้างานก่อนวันจริง
`;
    const plan = analyzeDocumentsOffline([{ title: 'Project_Brief_2027', content: briefText }], null);
    expect(plan.projectProfilePatch.clientName).toContain('ตัวอย่าง');
    expect(plan.projectProfilePatch.targetGoLive).toBe('2027-04-30');
    expect(plan.projectProfilePatch.techStack).toContain('Notion');
    expect(plan.suggestedTasks.length).toBeGreaterThanOrEqual(4);
    expect(plan.detectedRisks.length).toBeGreaterThan(0);
  });

  it('persists task startDate and dueDate and migrates legacy databases without start_date/custom_phases_json', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();
    const created = createTestProject(db);

    const task = db.createTask({
      projectId: created.project.id,
      title: 'Prepare Kickoff Presentation',
      phase: 'discovery',
      priority: 'high',
      startDate: '2026-12-20',
      dueDate: '2026-12-28',
    });
    expect(task.startDate).toBe('2026-12-20');
    expect(task.dueDate).toBe('2026-12-28');

    const updated = db.updateTask({
      id: task.id,
      startDate: '2026-12-21',
    })!;
    expect(updated.startDate).toBe('2026-12-21');
    expect(updated.dueDate).toBe('2026-12-28');

    const dbReloaded = new VoxPilotDatabase(dbPath);
    await dbReloaded.init();
    const reloadedTask = dbReloaded.listTasks(created.project.id).find((t) => t.id === task.id)!;
    expect(reloadedTask.startDate).toBe('2026-12-21');
    expect(reloadedTask.dueDate).toBe('2026-12-28');

    // Simulate legacy SQLite DB missing start_date and custom_phases_json
    const legacyPath = createTempDbPath();
    const sql = await initSqlJs({
      locateFile: () => path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'),
    });
    const legacyRaw = new sql.Database();
    legacyRaw.run(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL, category TEXT NOT NULL,
        phase TEXT NOT NULL, status TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        client_name TEXT NOT NULL DEFAULT '', target_go_live TEXT NOT NULL DEFAULT '',
        tech_stack TEXT NOT NULL DEFAULT '', sip_carrier TEXT NOT NULL DEFAULT '',
        ai_voice_provider TEXT NOT NULL DEFAULT '', sms_gateway TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '', phase TEXT NOT NULL, status TEXT NOT NULL,
        priority TEXT NOT NULL, assignee TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      INSERT INTO projects (id, name, code, category, phase, status, created_at, updated_at)
        VALUES ('prj_legacy', 'Legacy Project', 'LEG-01', 'general', 'discovery', 'active', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT INTO tasks (id, project_id, title, phase, status, priority, due_date, created_at, updated_at)
        VALUES ('tsk_legacy', 'prj_legacy', 'Old Task', 'discovery', 'blocked', 'medium', '2026-06-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);
    fs.writeFileSync(legacyPath, Buffer.from(legacyRaw.export()));
    legacyRaw.close();

    const migratedDb = new VoxPilotDatabase(legacyPath);
    await migratedDb.init();
    const legacyTasks = migratedDb.listTasks('prj_legacy');
    expect(legacyTasks.length).toBe(1);
    expect(legacyTasks[0].status).toBe('hold');
    expect(legacyTasks[0].startDate).toBe('');
    expect(legacyTasks[0].dueDate).toBe('2026-06-01');

    const afterEdit = migratedDb.updateTask({ id: 'tsk_legacy', startDate: '2026-05-15' })!;
    expect(afterEdit.startDate).toBe('2026-05-15');
    expect(afterEdit.dueDate).toBe('2026-06-01');
  });

  it('has zero forced built-in phases and supports full user-defined custom phases with safe fallback on delete', async () => {
    expect(PHASES.length).toBe(0);

    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();
    const created = createTestProject(db);
    expect(created.project.customPhases.length).toBe(0);
    expect(created.project.phase).toBe('');

    const customPhase = createCustomPhaseDefinition('Training & Handover', 'อบรมทีมงาน', 'Training');
    db.updateProject({
      id: created.project.id,
      phase: customPhase.id,
      customPhases: [customPhase],
    });

    const unassignedTask = db.createTask({
      projectId: created.project.id,
      title: 'งานประสานงานเอกสารทั่วไป',
      phase: '',
      priority: 'low',
    });
    const customTask = db.createTask({
      projectId: created.project.id,
      title: 'อบรมทีมงานก่อนส่งมอบ',
      phase: customPhase.id,
      priority: 'high',
    });

    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    const bundle = db2.getProjectBundle(created.project.id)!;
    expect(bundle.project.phase).toBe(customPhase.id);
    expect(bundle.project.customPhases.length).toBe(1);
    expect(getAllPhases(bundle.project.customPhases).length).toBe(1);
    expect(getAllPhases(bundle.project.customPhases)[0].id).toBe(customPhase.id);
    expect(getPhaseShortLabel(customPhase.id, bundle.project.customPhases)).toBe('Training');
    expect(bundle.tasks.find((t) => t.id === unassignedTask.id)?.phase).toBe('');
    expect(bundle.tasks.find((t) => t.id === customTask.id)?.phase).toBe(customPhase.id);

    db2.updateProject({
      id: created.project.id,
      customPhases: [],
    });
    const afterDelete = db2.getProjectBundle(created.project.id)!;
    expect(afterDelete.project.customPhases.length).toBe(0);
    expect(afterDelete.project.phase).toBe('');
    expect(afterDelete.tasks.find((t) => t.id === customTask.id)?.phase).toBe('');
  });

  it('imports multi-sheet Excel (.xlsx) workbooks and extracts structured tasks with start/due dates', async () => {
    const wb = XLSX.utils.book_new();
    const taskRows = [
      ['ชื่องาน', 'รายละเอียด', 'เฟส', 'ความสำคัญ', 'ผู้รับผิดชอบ', 'วันที่เริ่ม', 'กำหนดส่ง', 'แท็ก'],
      ['จัดซื้ออุปกรณ์สำนักงาน', 'เปรียบเทียบใบเสนอราคา 3 เจ้า', 'เตรียมงาน', 'ด่วนมาก', 'Somchai', '2026-12-21', '2026-12-28', 'Budget, Ops'],
      ['อบรมทีมงานใช้งานระบบใหม่', 'จัดทำคู่มือประกอบการอบรม', 'อื่นๆ', 'สูง', 'Nida', '05/01/2570', '10/01/2570', 'Training'],
    ];
    const summaryRows = [
      ['รายการงบประมาณ', 'จำนวนเงิน', 'หมายเหตุ'],
      ['อุปกรณ์หลัก', 45000, 'รวมภาษีแล้ว'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(taskRows), 'Project Plan');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Budget');

    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const imported = await extractTextFromBuffer('project_plan.xlsx', new Uint8Array(xlsxBuf));

    expect(imported.extension).toBe('.xlsx');
    expect(imported.sheetCount).toBe(2);
    expect(imported.content).toContain('## Sheet: Project Plan');
    expect(imported.content).toContain('## Sheet: Budget');
    expect(imported.content).toContain('| ชื่องาน | รายละเอียด | เฟส |');

    const plan = analyzeDocumentsOffline([{ title: imported.title, content: imported.content }], null);
    expect(plan.suggestedTasks.length).toBe(2);
    expect(plan.suggestedTasks[0].title).toBe('จัดซื้ออุปกรณ์สำนักงาน');
    expect(plan.suggestedTasks[0].phase).toBe('provisioning');
    expect(plan.suggestedTasks[0].priority).toBe('critical');
    expect(plan.suggestedTasks[0].assignee).toBe('Somchai');
    expect(plan.suggestedTasks[0].startDate).toBe('2026-12-21');
    expect(plan.suggestedTasks[0].dueDate).toBe('2026-12-28');

    expect(plan.suggestedTasks[1].phase).toBe('other');
    expect(plan.suggestedTasks[1].priority).toBe('high');
    expect(plan.suggestedTasks[1].startDate).toBe('2027-01-05');
    expect(plan.suggestedTasks[1].dueDate).toBe('2027-01-10');
  });

  it('persists TH/EN language preference in SQLite and localizes built-in phases while preserving custom phases', async () => {
    const dbPath = createTempDbPath();
    const db1 = new VoxPilotDatabase(dbPath);
    await db1.init();

    expect(db1.getSettings().language).toBe('th');
    db1.saveSettings({ language: 'en' });

    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    expect(db2.getSettings().language).toBe('en');

    const custom = createCustomPhaseDefinition('Custom QA', 'desc', 'CQA');
    expect(localizePhase(custom, 'en').shortLabel).toBe('CQA');
    expect(statusLabel('in_progress', 'en')).toBe('In Progress');
    expect(statusLabel('in_progress', 'th')).toBe('กำลังทำ');
    expect(statusLabel('hold', 'en')).toBe('Hold');
    expect(statusLabel('pending', 'en')).toBe('Pending');
  });

  it('persists task owner and sub-tasks with per-subtask owners across reloads and legacy DB migration', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();
    const created = createTestProject(db);

    const task = db.createTask({
      projectId: created.project.id,
      title: 'Launch Marketing Website',
      phase: 'integration',
      priority: 'high',
      owner: 'Pimchanok',
      assignee: 'Web Team',
      subtasks: [
        { id: 'sub_1', title: 'Prepare hero copy', owner: 'Nida', isCompleted: true },
        { id: 'sub_2', title: 'QA mobile layout', owner: 'Somchai', isCompleted: false },
      ],
    });

    expect(task.owner).toBe('Pimchanok');
    expect(task.subtasks.length).toBe(2);
    expect(task.subtasks[0].owner).toBe('Nida');
    expect(task.subtasks[0].isCompleted).toBe(true);

    db.updateTask({
      id: task.id,
      owner: 'Anan',
      subtasks: [
        { id: 'sub_1', title: 'Prepare hero copy', owner: 'Nida', isCompleted: true },
        { id: 'sub_2', title: 'QA mobile layout', owner: 'Somchai', isCompleted: true },
      ],
    });

    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    const reloaded = db2.listTasks(created.project.id).find((t) => t.id === task.id)!;
    expect(reloaded.owner).toBe('Anan');
    expect(reloaded.subtasks.filter((s) => s.isCompleted).length).toBe(2);
    expect(reloaded.subtasks[1].owner).toBe('Somchai');
  });

  it('serves the full REST API over HTTP for Web App mode (projects, tasks, Excel parse, settings, backup)', async () => {
    const dbPath = createTempDbPath();
    const handle = await startWebServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      silent: true,
    });

    try {
      const base = `http://127.0.0.1:${handle.port}`;

      const healthRes = await fetch(`${base}/api/health`);
      expect(healthRes.status).toBe(200);
      const health = (await healthRes.json()) as { ok: boolean; dbPath: string };
      expect(health.ok).toBe(true);

      const createPrjRes = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Web App Launch',
          code: 'WEB-01',
          category: 'software',
          description: 'Full-stack web mode test',
        }),
      });
      expect(createPrjRes.status).toBe(201);
      const bundle = (await createPrjRes.json()) as { project: { id: string; code: string } };
      expect(bundle.project.code).toBe('WEB-01');

      const createTaskRes = await fetch(`${base}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: bundle.project.id,
          title: 'Deploy Web Server',
          phase: 'golive',
          priority: 'high',
          owner: 'Nida',
          assignee: 'DevOps',
          startDate: '2026-12-25',
          dueDate: '2026-12-30',
          subtasks: [{ id: 's1', title: 'Smoke test /api/health', owner: 'Somchai', isCompleted: true }],
        }),
      });
      expect(createTaskRes.status).toBe(201);
      const task = (await createTaskRes.json()) as { owner: string; subtasks: Array<{ owner: string }> };
      expect(task.owner).toBe('Nida');
      expect(task.subtasks[0].owner).toBe('Somchai');

      // Excel parse endpoint
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['ชื่องาน', 'Owner', 'กำหนดส่ง'],
          ['ทดสอบระบบผ่านเว็บ', 'Anan', '2026-12-31'],
        ]),
        'Plan'
      );
      const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      const parseRes = await fetch(`${base}/api/docs/parse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'web_plan.xlsx', bytes: Array.from(xlsxBuf) }),
      });
      expect(parseRes.status).toBe(200);
      const parsed = (await parseRes.json()) as { extension: string; content: string };
      expect(parsed.extension).toBe('.xlsx');
      expect(parsed.content).toContain('ทดสอบระบบผ่านเว็บ');

      // Settings persistence
      const putSettings = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: 'en' }),
      });
      expect(putSettings.status).toBe(200);
      const savedSettings = (await putSettings.json()) as { language: string };
      expect(savedSettings.language).toBe('en');

      // Report HTML endpoint
      const reportRes = await fetch(`${base}/api/projects/${bundle.project.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'html' }),
      });
      expect(reportRes.status).toBe(200);
      const report = (await reportRes.json()) as { html: string; fileName: string };
      expect(report.html).toContain('Web App Launch');
      expect(report.html).toContain('Deploy Web Server');

      // Excel (.xlsx) multi-sheet export endpoint
      const excelRes = await fetch(`${base}/api/projects/${bundle.project.id}/export-xlsx`);
      expect(excelRes.status).toBe(200);
      const excelBuf = Buffer.from(await excelRes.arrayBuffer());
      expect(excelBuf.byteLength).toBeGreaterThan(1000);
      const exportedWb = XLSX.read(excelBuf, { type: 'buffer' });
      expect(exportedWb.SheetNames).toEqual(['Tasks', 'Sub-tasks', 'Summary']);
      const tasksSheetText = XLSX.utils.sheet_to_csv(exportedWb.Sheets['Tasks']);
      expect(tasksSheetText).toContain('Deploy Web Server');
      expect(tasksSheetText).toContain('Nida');

      // Team Share info, team members persistence & Read-Only guard
      const shareInfoRes = await fetch(`${base}/api/share/info`);
      expect(shareInfoRes.status).toBe(200);
      const shareInfo = (await shareInfoRes.json()) as {
        isWebMode: boolean;
        localUrl: string;
        networkUrls: string[];
        onlineCount: number;
      };
      expect(shareInfo.isWebMode).toBe(true);
      expect(shareInfo.localUrl).toContain('http://localhost:');

      const patchTeamRes = await fetch(`${base}/api/projects/${bundle.project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamMembers: [
            { id: 'm1', name: 'Nida', role: 'PM', contact: 'nida@team.local', color: '#4F81FF' },
            { id: 'm2', name: 'Somchai', role: 'Dev', contact: '', color: '#34D399' },
          ],
        }),
      });
      expect(patchTeamRes.status).toBe(200);
      const updatedPrj = (await patchTeamRes.json()) as { teamMembers: Array<{ name: string }> };
      expect(updatedPrj.teamMembers.map((m) => m.name)).toEqual(['Nida', 'Somchai']);

      // Read-only shared link header must reject mutations with 403
      const blockedRes = await fetch(`${base}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-PM-ReadOnly': '1' },
        body: JSON.stringify({
          projectId: bundle.project.id,
          title: 'Unauthorized edit',
          phase: 'discovery',
        }),
      });
      expect(blockedRes.status).toBe(403);

      // Thai project code Excel export must NOT crash HTTP Content-Disposition header
      const thaiPrjRes = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'โครงการทดสอบส่งออก',
          code: 'โครงการ-01',
          category: 'general',
        }),
      });
      expect(thaiPrjRes.status).toBe(201);
      const thaiBundle = (await thaiPrjRes.json()) as { project: { id: string } };
      const thaiExcelRes = await fetch(`${base}/api/projects/${thaiBundle.project.id}/export-xlsx`);
      expect(thaiExcelRes.status).toBe(200);
      expect(thaiExcelRes.headers.get('content-disposition')).toContain("filename*=UTF-8''");

      // Invalid JSON body must return 400 instead of 500
      const badJsonRes = await fetch(`${base}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      expect(badJsonRes.status).toBe(400);

      // SQLite binary backup
      const backupRes = await fetch(`${base}/api/db/backup`);
      expect(backupRes.status).toBe(200);
      const backupBuf = await backupRes.arrayBuffer();
      expect(backupBuf.byteLength).toBeGreaterThan(1000);
    } finally {
      await handle.close();
    }
  });

  it('supports Milestones, Dependencies, Comments/Activity, Custom Fields, Automation Rules, Duplicate Task, Templates, and Cross-Project My Tasks', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();

    const p1Phase = createCustomPhaseDefinition('Design', 'งานออกแบบ', 'Design');
    const created = db.createProject({
      name: 'Product Launch 2027',
      code: 'PRD-27',
      category: 'product',
      description: 'Launch workflow',
      clientName: 'Internal',
      targetGoLive: '2027-03-01',
      techStack: 'Web',
      applyTemplate: false,
      customPhases: [p1Phase],
      customFields: [{ id: 'cf_budget', name: 'งบประมาณ', type: 'number', unit: 'บาท' }],
    });

    const t1 = db.createTask({
      projectId: created.project.id,
      title: 'Finalize Spec',
      phase: p1Phase.id,
      priority: 'high',
      owner: 'Nida',
      isMilestone: true,
      subtasks: [
        { id: 's1', title: 'Draft', owner: 'Nida', isCompleted: false },
        { id: 's2', title: 'Review', owner: 'Somchai', isCompleted: false },
      ],
      customFields: { cf_budget: '15000' },
    });

    const t2 = db.createTask({
      projectId: created.project.id,
      title: 'Build Prototype',
      phase: p1Phase.id,
      priority: 'medium',
      owner: 'Somchai',
      dependsOn: [t1.id],
      customFields: { cf_budget: '25000' },
    });

    // Workflow rule 1: completing all subtasks auto-marks parent task Done & logs activity
    const afterSubDone = db.updateTask({
      id: t1.id,
      subtasks: [
        { id: 's1', title: 'Draft', owner: 'Nida', isCompleted: true },
        { id: 's2', title: 'Review', owner: 'Somchai', isCompleted: true },
      ],
      actor: 'Nida',
    })!;
    expect(afterSubDone.status).toBe('done');
    expect(afterSubDone.isMilestone).toBe(true);
    expect((afterSubDone.activities ?? []).some((a) => a.action === 'rule')).toBe(true);

    // Workflow rule 3: moving task to Hold auto-adds #Blocked tag + comments persist
    const afterHold = db.updateTask({
      id: t2.id,
      status: 'hold',
      comments: [
        {
          id: 'c1',
          author: 'Somchai',
          text: '@Nida รอข้อมูลสเปกเพิ่มเติมครับ',
          mentions: ['Nida'],
          createdAt: new Date().toISOString(),
        },
      ],
      actor: 'Somchai',
    })!;
    expect(afterHold.tags).toContain('Blocked');
    expect(afterHold.comments?.length).toBe(1);
    expect(afterHold.dependsOn).toEqual([t1.id]);

    // Duplicate task clones subtasks reset to incomplete & preserves custom fields
    const dup = db.duplicateTask(t1.id)!;
    expect(dup.title).toBe('Finalize Spec (Copy)');
    expect(dup.status).toBe('todo');
    expect(dup.subtasks.every((s) => !s.isCompleted)).toBe(true);
    expect(dup.customFields?.cf_budget).toBe('15000');

    // Cross-project listAllTasks returns project metadata
    const allCross = db.listAllTasks();
    expect(allCross.length).toBe(3);
    expect(allCross[0].projectCode).toBe('PRD-27');

    // Save project as template & instantiate a new project from that template
    const tpl = db.saveProjectAsTemplate(created.project.id, 'Standard Launch Template')!;
    expect(tpl.customPhases.length).toBe(1);
    expect(tpl.customFields.length).toBe(1);
    expect(tpl.tasks.length).toBe(3);

    const clonedPrj = db.createProject({
      name: 'Product Launch Q2',
      code: 'PRD-Q2',
      category: 'product',
      description: '',
      clientName: '',
      targetGoLive: '',
      techStack: '',
      applyTemplate: false,
      templateId: tpl.id,
    });
    expect(clonedPrj.project.customPhases.length).toBe(1);
    expect(clonedPrj.project.customFields?.length).toBe(1);
    expect(clonedPrj.tasks.length).toBe(3);
    expect(clonedPrj.tasks.every((t) => t.status === 'todo')).toBe(true);

    // Verify full persistence after DB reload
    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    expect(db2.listTemplates().length).toBe(1);
    const reloaded = db2.getProjectBundle(created.project.id)!;
    expect(reloaded.tasks.find((t) => t.id === t2.id)?.comments?.[0]?.text).toContain('@Nida');
    expect(reloaded.tasks.find((t) => t.id === t1.id)?.customFields?.cf_budget).toBe('15000');
  });

  it('supports Approval workflow, Attachments, Time Tracking, Calendar .ics export, and Team Chat Webhook formatting', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();

    const created = createTestProject(db);
    db.updateProject({
      id: created.project.id,
      webhookUrl: 'https://hooks.slack.com/services/T000/B000/XXXX',
      webhookPlatform: 'slack',
    });

    const task = db.createTask({
      projectId: created.project.id,
      title: 'Approve Budget Proposal',
      phase: '',
      priority: 'high',
      owner: 'Nida',
      startDate: '2027-02-01',
      dueDate: '2027-02-05',
      isMilestone: true,
      approvalStatus: 'pending',
      estimatedHours: 4,
    });

    const updated = db.updateTask({
      id: task.id,
      approvalStatus: 'approved',
      approvalBy: 'Boss',
      approvalAt: '2027-02-02T09:00:00.000Z',
      approvalNote: 'ผ่านตามงบที่กำหนด',
      loggedMinutes: 150,
      attachments: [
        {
          id: 'att_1',
          name: 'Budget-2027.pdf',
          kind: 'link',
          url: 'https://drive.google.com/file/d/test',
          addedBy: 'Nida',
          createdAt: '2027-02-01T10:00:00.000Z',
        },
      ],
      actor: 'Boss',
    })!;

    expect(updated.approvalStatus).toBe('approved');
    expect(updated.approvalBy).toBe('Boss');
    expect(updated.loggedMinutes).toBe(150);
    expect(updated.attachments?.length).toBe(1);
    expect((updated.activities ?? []).some((a) => a.action === 'approval')).toBe(true);
    expect((updated.activities ?? []).some((a) => a.action === 'time')).toBe(true);
    expect((updated.activities ?? []).some((a) => a.action === 'attachment')).toBe(true);

    // Reload DB to verify persistence
    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    const bundle = db2.getProjectBundle(created.project.id)!;
    expect(bundle.project.webhookPlatform).toBe('slack');
    expect(bundle.project.webhookUrl).toContain('hooks.slack.com');
    const persisted = bundle.tasks.find((t) => t.id === task.id)!;
    expect(persisted.approvalStatus).toBe('approved');
    expect(persisted.estimatedHours).toBe(4);
    expect(persisted.loggedMinutes).toBe(150);
    expect(persisted.attachments?.[0]?.name).toBe('Budget-2027.pdf');

    // Verify RFC 5545 .ics calendar generation
    const icsOut = buildProjectIcs(bundle);
    expect(icsOut.eventCount).toBeGreaterThanOrEqual(2); // targetGoLive + task
    expect(icsOut.ics).toContain('BEGIN:VCALENDAR');
    expect(icsOut.ics).toContain('Approve Budget Proposal');
    expect(icsOut.ics).toContain('DTSTART;VALUE=DATE:20270201');
    expect(icsOut.fileName.endsWith('.ics')).toBe(true);

    // Verify digest & webhook payload formatting
    const digest = buildProjectDigestText(bundle);
    expect(digest).toContain(bundle.project.name);
    const teamsPayload = formatWebhookPayload('teams', 'Status Update', digest);
    expect(teamsPayload['@type']).toBe('MessageCard');
    const slackPayload = formatWebhookPayload('slack', 'Status Update', digest);
    expect(String(slackPayload.text)).toContain('Status Update');
  });

  it('computes cross-project Executive Portfolio Summary (time, budget rollup, team workload, and printable HTML)', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();

    const p1 = db.createProject({
      name: 'Alpha Expansion',
      code: 'ALP-01',
      category: 'business',
      description: '',
      clientName: 'Client A',
      targetGoLive: '2027-06-01',
      techStack: '',
      applyTemplate: false,
      customFields: [{ id: 'cf_b1', name: 'งบประมาณ', type: 'number', unit: 'บาท' }],
    });
    const p2 = db.createProject({
      name: 'Beta App',
      code: 'BET-02',
      category: 'software',
      description: '',
      clientName: 'Client B',
      targetGoLive: '2027-07-01',
      techStack: '',
      applyTemplate: false,
      customFields: [{ id: 'cf_b2', name: 'งบประมาณ', type: 'number', unit: 'บาท' }],
    });

    db.createTask({
      projectId: p1.project.id,
      title: 'Alpha Kickoff',
      phase: '',
      status: 'done',
      priority: 'high',
      owner: 'Nida',
      isMilestone: true,
      estimatedHours: 5,
      loggedMinutes: 240,
      customFields: { cf_b1: '50000' },
    });
    db.createTask({
      projectId: p2.project.id,
      title: 'Beta Approval',
      phase: '',
      status: 'in_progress',
      priority: 'critical',
      owner: 'Nida',
      approvalStatus: 'pending',
      estimatedHours: 10,
      loggedMinutes: 180,
      customFields: { cf_b2: '75000' },
    });

    const summary = computeExecutivePortfolioSummary(db.listProjects(), db.listAllTasks());
    expect(summary.totalProjects).toBe(2);
    expect(summary.totalTasks).toBe(2);
    expect(summary.doneTasks).toBe(1);
    expect(summary.overallProgressPct).toBe(50);
    expect(summary.totalEstimatedHours).toBe(15);
    expect(summary.totalLoggedHours).toBe(7);
    expect(summary.totalPendingApprovals).toBe(1);
    expect(summary.doneMilestones).toBe(1);
    expect(summary.customFieldTotals.length).toBe(1);
    expect(summary.customFieldTotals[0].total).toBe(125000);
    expect(summary.teamWorkload.length).toBe(1);
    expect(summary.teamWorkload[0].person).toBe('Nida');
    expect(summary.teamWorkload[0].projectCodes.sort()).toEqual(['ALP-01', 'BET-02']);

    const html = buildExecutiveReportHtml(summary, 'th');
    expect(html).toContain('Alpha Expansion');
    expect(html).toContain('125,000');
    expect(html).toContain('Nida');
  });

  it('hardens API security: masks API keys, validates createProject payloads, sets security headers, and enforces RBAC when users exist', async () => {
    const dbPath = createTempDbPath();
    const handle = await startWebServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      silent: true,
    });

    try {
      const base = `http://127.0.0.1:${handle.port}`;

      // 1. Security headers + partial createProject payload + blank name validation
      const blankRes = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '   ' }),
      });
      expect(blankRes.status).toBe(400);
      expect(blankRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(blankRes.headers.get('x-frame-options')).toBe('SAMEORIGIN');

      const partialRes = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Minimal Project' }),
      });
      expect(partialRes.status).toBe(201);
      const partialBundle = (await partialRes.json()) as { project: { name: string } };
      expect(partialBundle.project.name).toBe('Minimal Project');

      // 2. API key masking on GET and preservation when masked placeholder is sent back on PUT
      const saveKeyRes = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiProvider: 'gemini',
          geminiApiKey: 'AIzaSyTESTSECRETKEY1234',
        }),
      });
      expect(saveKeyRes.status).toBe(200);
      const savedMasked = (await saveKeyRes.json()) as { geminiApiKey: string };
      expect(savedMasked.geminiApiKey).toBe('••••••••1234');

      // Sending masked placeholder + language change must NOT wipe stored key
      const langRes = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: 'en',
          geminiApiKey: savedMasked.geminiApiKey,
        }),
      });
      expect(langRes.status).toBe(200);
      expect((await langRes.json()).geminiApiKey).toBe('••••••••1234');
      expect((await handle.db.getSettings()).geminiApiKey).toBe('AIzaSyTESTSECRETKEY1234');
    } finally {
      await handle.close();
    }

    // 3. RBAC enforcement when team users exist (PostgreSQL auth mode)
    const { createApiRequestHandler } = await import('../server/index');
    const httpMod = await import('node:http');
    const sqliteDb = new VoxPilotDatabase(createTempDbPath());
    await sqliteDb.init();
    const users: Array<{
      id: string;
      username: string;
      displayName: string;
      role: 'admin' | 'member' | 'viewer';
      passwordHash: string;
      createdAt: string;
    }> = [];
    const authMockDb = Object.create(sqliteDb) as VoxPilotDatabase & {
      hasUsers: () => Promise<boolean>;
      listUsers: () => Promise<typeof users>;
      findUserByUsername: (u: string) => Promise<(typeof users)[number] | null>;
      createUser: (input: {
        username: string;
        displayName: string;
        role: 'admin' | 'member' | 'viewer';
        passwordHash: string;
      }) => Promise<(typeof users)[number]>;
      deleteUser: (id: string) => Promise<boolean>;
      exportJsonBackupBuffer: () => Promise<Buffer>;
    };
    authMockDb.hasUsers = async () => users.length > 0;
    authMockDb.listUsers = async () => [...users];
    authMockDb.findUserByUsername = async (u) =>
      users.find((x) => x.username.toLowerCase() === u.trim().toLowerCase()) ?? null;
    authMockDb.createUser = async (input) => {
      const rec = {
        id: `usr_${users.length + 1}`,
        username: input.username,
        displayName: input.displayName,
        role: input.role,
        passwordHash: input.passwordHash,
        createdAt: new Date().toISOString(),
      };
      users.push(rec);
      return rec;
    };
    authMockDb.deleteUser = async (id) => {
      const idx = users.findIndex((u) => u.id === id);
      if (idx >= 0) users.splice(idx, 1);
      return idx >= 0;
    };
    authMockDb.exportJsonBackupBuffer = async () => Buffer.from('{}');

    const handler = createApiRequestHandler({
      db: authMockDb as never,
      dbEngine: 'postgres',
      isServerless: true,
    });
    const server = httpMod.createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;

    try {
      // First user automatically becomes admin
      const regAdmin = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'boss', displayName: 'Boss', password: 'secret' }),
      });
      expect(regAdmin.status).toBe(201);
      const { token: adminToken } = (await regAdmin.json()) as { token: string };
      expect(Boolean(adminToken)).toBe(true);

      // Unauthenticated requests are rejected with 401
      expect((await fetch(`${base}/api/projects`)).status).toBe(401);
      expect((await fetch(`${base}/api/db/backup`)).status).toBe(401);
      expect((await fetch(`${base}/api/auth/users`)).status).toBe(401);
      expect((await fetch(`${base}/api/health`)).status).toBe(200);

      // Admin registers a viewer user
      const regViewer = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          username: 'guest',
          displayName: 'Guest',
          password: 'secret',
          role: 'viewer',
        }),
      });
      expect(regViewer.status).toBe(201);

      const loginViewer = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'guest', password: 'secret' }),
      });
      const { token: viewerToken } = (await loginViewer.json()) as { token: string };

      // Viewer can read projects, CANNOT mutate, CANNOT export backup, CANNOT list users, CANNOT update AI settings
      expect(
        (await fetch(`${base}/api/projects`, { headers: { Authorization: `Bearer ${viewerToken}` } })).status
      ).toBe(200);
      expect(
        (
          await fetch(`${base}/api/projects`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${viewerToken}`,
            },
            body: JSON.stringify({ name: 'Blocked' }),
          })
        ).status
      ).toBe(403);
      expect(
        (await fetch(`${base}/api/db/backup`, { headers: { Authorization: `Bearer ${viewerToken}` } })).status
      ).toBe(403);
      expect(
        (await fetch(`${base}/api/auth/users`, { headers: { Authorization: `Bearer ${viewerToken}` } })).status
      ).toBe(403);

      // Admin has full access to backup and users
      expect(
        (await fetch(`${base}/api/db/backup`, { headers: { Authorization: `Bearer ${adminToken}` } })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/auth/users`, { headers: { Authorization: `Bearer ${adminToken}` } })).status
      ).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('persists customCategories per project and stores/downloads/deletes real files in Project File Vault', async () => {
    const dbPath = createTempDbPath();
    const db = new VoxPilotDatabase(dbPath);
    await db.init();
    const created = createTestProject(db);

    db.updateProject({
      id: created.project.id,
      customCategories: ['เอกสาร TOR', 'พัฒนา/ติดตั้ง', 'เอกสาร TOR'],
    });

    const content = Buffer.from('ไฟล์ทดสอบ Project Vault ภาษาไทย', 'utf-8').toString('base64');
    const file = db.createProjectFile({
      projectId: created.project.id,
      fileName: 'สเปกโครงการ.txt',
      mimeType: 'text/plain; charset=utf-8',
      sizeBytes: Buffer.byteLength('ไฟล์ทดสอบ Project Vault ภาษาไทย', 'utf-8'),
      category: 'tor',
      note: 'Test spec file',
      uploadedBy: 'Tester',
      contentBase64: content,
    });

    const db2 = new VoxPilotDatabase(dbPath);
    await db2.init();
    const reloaded = db2.getProject(created.project.id)!;
    expect(reloaded.customCategories).toEqual(['เอกสาร TOR', 'พัฒนา/ติดตั้ง']);

    const list = db2.listProjectFiles(created.project.id);
    expect(list.length).toBe(1);
    expect(list[0].fileName).toBe('สเปกโครงการ.txt');
    const full = db2.getProjectFileWithContent(file.id);
    expect(Buffer.from(full!.contentBase64, 'base64').toString('utf-8')).toBe(
      'ไฟล์ทดสอบ Project Vault ภาษาไทย'
    );
    expect(db2.deleteProjectFile(file.id)).toBe(true);
    expect(db2.listProjectFiles(created.project.id).length).toBe(0);
  });

  it('blocks completing a task (and auto-complete rules) until prerequisite Dependencies are done, returning HTTP 409', async () => {
    const dbPath = createTempDbPath();
    const handle = await startWebServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      silent: true,
    });

    try {
      const base = `http://127.0.0.1:${handle.port}`;
      const prjRes = await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Dependency Gate Test' }),
      });
      expect(prjRes.status).toBe(201);
      const prjBundle = (await prjRes.json()) as { project: { id: string } };
      const projectId = prjBundle.project.id;

      // Create prerequisite task (not done)
      const parentRes = await fetch(`${base}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, title: 'Design Database', phase: '', status: 'in_progress' }),
      });
      const parent = (await parentRes.json()) as { id: string; title: string };

      // Creating a task already marked done with unfinished dependency must fail with 409
      const badCreateRes = await fetch(`${base}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          title: 'Deploy Production',
          phase: '',
          status: 'done',
          dependsOn: [parent.id],
        }),
      });
      expect(badCreateRes.status).toBe(409);
      const badCreateJson = (await badCreateRes.json()) as { code?: string };
      expect(badCreateJson.code).toBe('DEPENDENCY_BLOCKED');

      // Create child task depending on parent
      const childRes = await fetch(`${base}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          title: 'Deploy Production',
          phase: '',
          status: 'todo',
          dependsOn: [parent.id],
          subtasks: [{ id: 's1', title: 'Checklist', owner: '', isCompleted: false }],
        }),
      });
      const child = (await childRes.json()) as { id: string };

      // Directly closing child via PATCH must fail with 409 and list prerequisite title
      const blockedRes = await fetch(`${base}/api/tasks/${child.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });
      expect(blockedRes.status).toBe(409);
      const blockedJson = (await blockedRes.json()) as {
        error: string;
        code?: string;
        unresolvedDependencies?: Array<{ id: string; title: string }>;
      };
      expect(blockedJson.code).toBe('DEPENDENCY_BLOCKED');
      expect(blockedJson.unresolvedDependencies?.[0]?.id).toBe(parent.id);
      expect(blockedJson.error).toContain('Design Database');

      // Completing all subtasks must save subtasks cleanly WITHOUT auto-closing blocked parent task
      const subDoneRes = await fetch(`${base}/api/tasks/${child.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subtasks: [{ id: 's1', title: 'Checklist', owner: '', isCompleted: true }],
        }),
      });
      expect(subDoneRes.status).toBe(200);
      const subDone = (await subDoneRes.json()) as {
        status: string;
        subtasks: Array<{ isCompleted: boolean }>;
      };
      expect(subDone.subtasks[0].isCompleted).toBe(true);
      expect(subDone.status).not.toBe('done');

      // Complete prerequisite task
      const finishParentRes = await fetch(`${base}/api/tasks/${parent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });
      expect(finishParentRes.status).toBe(200);

      // Now closing child must succeed
      const finishChildRes = await fetch(`${base}/api/tasks/${child.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });
      expect(finishChildRes.status).toBe(200);
      const finishedChild = (await finishChildRes.json()) as { status: string };
      expect(finishedChild.status).toBe('done');
    } finally {
      await handle.close();
    }
  });
});
