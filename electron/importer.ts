import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import {
  discoverLiveGeminiModels,
  GEMINI_FALLBACK_MODELS,
  normalizeGeminiModel,
} from './ai';
import type {
  AppSettings,
  DocCategory,
  DocumentAnalysisPlan,
  ImportedFilePayload,
  PhaseDefinition,
  ProjectDetailBundle,
  ProjectPhase,
  SuggestedTaskItem,
  TaskPriority,
} from '../shared/types';

const VALID_PHASES = new Set<ProjectPhase>([
  'discovery',
  'architecture',
  'provisioning',
  'integration',
  'testing',
  'golive',
  'other',
]);

const VALID_PRIORITIES = new Set<TaskPriority>(['critical', 'high', 'medium', 'low']);

const VALID_DOC_CATEGORIES = new Set<DocCategory>([
  'brd',
  'plan',
  'spec',
  'review',
  'sop',
  'risk',
  'meeting',
  'other',
]);

const EXCEL_EXTENSIONS = new Set(['.xlsx', '.xls', '.xlsm', '.ods']);

function formatCellValue(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const yyyy = cell.getFullYear();
    const mm = String(cell.getMonth() + 1).padStart(2, '0');
    const dd = String(cell.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return String(cell)
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function formatRowsAsMarkdownTable(rows: string[][], maxRows = 200): string {
  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length === 0) return '';
  const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
  if (colCount === 0) return '';

  const normalizeRow = (r: string[]) => {
    const padded = Array.from({ length: colCount }, (_, i) => (r[i] ?? '').trim());
    return `| ${padded.join(' | ')} |`;
  };

  const header = nonEmptyRows[0];
  const sep = Array.from({ length: colCount }, () => '---');
  const dataRows = nonEmptyRows.slice(1, maxRows + 1);
  const mdLines = [
    normalizeRow(header),
    `| ${sep.join(' | ')} |`,
    ...dataRows.map(normalizeRow),
  ];
  if (nonEmptyRows.length - 1 > maxRows) {
    mdLines.push(`\n*...และอีก ${nonEmptyRows.length - 1 - maxRows} แถว*`);
  }
  return mdLines.join('\n');
}

function formatExcelAsMarkdown(buf: Buffer): { content: string; sheetCount: number } {
  const workbook = XLSX.read(buf, { type: 'buffer', cellDates: true });
  const sheetNames = workbook.SheetNames ?? [];
  const sections: string[] = [];

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });
    const strRows = rawRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => formatCellValue(cell)) : []
    );
    const tableMd = formatRowsAsMarkdownTable(strRows, 200);
    if (!tableMd) continue;
    sections.push(`## Sheet: ${sheetName}\n\n${tableMd}`);
  }

  return {
    content: sections.join('\n\n'),
    sheetCount: sheetNames.length,
  };
}

function normalizeDateString(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    let year = Number(iso[1]);
    if (year > 2400) year -= 543;
    const mm = String(Number(iso[2])).padStart(2, '0');
    const dd = String(Number(iso[3])).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year > 2400) year -= 543;
    const dd = String(Number(dmy[1])).padStart(2, '0');
    const mm = String(Number(dmy[2])).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }
  return '';
}

function matchPhaseFromCell(raw: string, customPhases?: PhaseDefinition[]): ProjectPhase | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (customPhases) {
    for (const cp of customPhases) {
      if (
        s === cp.id.toLowerCase() ||
        s === cp.label.toLowerCase() ||
        s === cp.shortLabel.toLowerCase()
      ) {
        return cp.id;
      }
    }
  }
  if (
    s.includes('init') ||
    s.includes('discovery') ||
    s.includes('ริเริ่ม') ||
    s.includes('วิเคราะห์') ||
    s.includes('requirement') ||
    s.includes('brief')
  ) {
    return 'discovery';
  }
  if (s.includes('plan') || s.includes('arch') || s.includes('วางแผน') || s.includes('ออกแบบ') || s.includes('design')) {
    return 'architecture';
  }
  if (s.includes('prep') || s.includes('prov') || s.includes('เตรียม') || s.includes('จัดหา') || s.includes('จัดซื้อ')) {
    return 'provisioning';
  }
  if (
    s.includes('exec') ||
    s.includes('integ') ||
    s.includes('ดำเนินงาน') ||
    s.includes('พัฒนา') ||
    s.includes('ปฏิบัติ') ||
    s.includes('dev')
  ) {
    return 'integration';
  }
  if (s.includes('review') || s.includes('test') || s.includes('uat') || s.includes('qa') || s.includes('ตรวจ') || s.includes('ทดสอบ')) {
    return 'testing';
  }
  if (s.includes('launch') || s.includes('close') || s.includes('live') || s.includes('ปิด') || s.includes('ส่งมอบ')) {
    return 'golive';
  }
  if (s.includes('other') || s.includes('อื่นๆ') || s.includes('อื่น ๆ')) {
    return 'other';
  }
  return null;
}

function matchPriorityFromCell(raw: string): TaskPriority | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s.includes('crit') || s.includes('ด่วนมาก') || s.includes('วิกฤต') || s === 'p0' || s === 'p1') {
    return 'critical';
  }
  if (s.includes('high') || s.includes('สูง') || s.includes('ด่วน') || s === 'p2') {
    return 'high';
  }
  if (s.includes('med') || s.includes('กลาง') || s.includes('ปกติ') || s === 'p3') {
    return 'medium';
  }
  if (s.includes('low') || s.includes('ต่ำ') || s === 'p4') {
    return 'low';
  }
  return null;
}

function extractTasksFromMarkdownTables(
  markdown: string,
  customPhases?: PhaseDefinition[]
): SuggestedTaskItem[] {
  const lines = markdown.split(/\r?\n/);
  const extracted: SuggestedTaskItem[] = [];

  let i = 0;
  while (i < lines.length - 2) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (!headerLine.startsWith('|') || !/^\|[\s:-]+\|/.test(sepLine)) {
      i += 1;
      continue;
    }

    const splitCells = (line: string) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split(/(?<!\\)\|/)
        .map((c) => c.replace(/\\\|/g, '|').trim());

    const headers = splitCells(headerLine).map((h) => h.toLowerCase());
    const findCol = (keywords: string[]) =>
      headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));

    const strongTitleCol = findCol([
      'ชื่องาน',
      'task',
      'รายการงาน',
      'กิจกรรม',
      'activity',
      'action item',
      'deliverable',
    ]);
    const titleCol =
      strongTitleCol >= 0 ? strongTitleCol : findCol(['title', 'งาน', 'รายการ']);
    const descCol = findCol(['รายละเอียด', 'description', 'detail', 'หมายเหตุ', 'note']);
    const phaseCol = findCol(['เฟส', 'phase', 'stage', 'ขั้นตอน']);
    const priorityCol = findCol(['ความสำคัญ', 'priority', 'เร่งด่วน']);
    const ownerCol = findCol(['เจ้าของงาน', 'เจ้าของ', 'owner']);
    const assigneeCol = findCol(['ผู้รับผิดชอบ', 'assignee', 'รับผิดชอบ', 'pic']);
    const startCol = findCol(['วันที่เริ่ม', 'วันเริ่ม', 'start date', 'start_date', 'start', 'เริ่ม']);
    const dueCol = findCol([
      'กำหนดส่ง',
      'วันส่ง',
      'due date',
      'due_date',
      'deadline',
      'end date',
      'วันที่สิ้นสุด',
      'สิ้นสุด',
      'due',
    ]);
    const tagsCol = findCol(['แท็ก', 'tag', 'หมวด']);

    const strongTaskMetaCount = [phaseCol, priorityCol, ownerCol, assigneeCol, startCol, dueCol].filter(
      (idx) => idx >= 0
    ).length;

    i += 2;
    const tableRows: string[][] = [];
    while (i < lines.length && lines[i].trim().startsWith('|')) {
      tableRows.push(splitCells(lines[i].trim()));
      i += 1;
    }

    const isTaskTable =
      titleCol >= 0 &&
      (strongTaskMetaCount > 0 || (strongTitleCol >= 0 && (descCol >= 0 || tagsCol >= 0)));
    if (!isTaskTable) continue;

    for (const row of tableRows) {
      const title = (row[titleCol] ?? '').trim();
      if (!title || title.length < 2) continue;
      const description = descCol >= 0 ? (row[descCol] ?? '').trim() : '';
      const phase =
        (phaseCol >= 0 ? matchPhaseFromCell(row[phaseCol] ?? '', customPhases) : null) ??
        'discovery';
      const priority =
        (priorityCol >= 0 ? matchPriorityFromCell(row[priorityCol] ?? '') : null) ?? 'medium';
      const owner = ownerCol >= 0 ? (row[ownerCol] ?? '').trim() : '';
      const assignee = assigneeCol >= 0 ? (row[assigneeCol] ?? '').trim() : '';
      const startDate = startCol >= 0 ? normalizeDateString(row[startCol] ?? '') : '';
      const dueDate = dueCol >= 0 ? normalizeDateString(row[dueCol] ?? '') : '';
      const rawTags = tagsCol >= 0 ? (row[tagsCol] ?? '').trim() : '';
      const tags = rawTags
        ? rawTags
            .split(/[,;]+/)
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 4)
        : ['Excel'];

      extracted.push({
        title: title.slice(0, 140),
        description,
        phase,
        priority,
        owner,
        assignee,
        startDate,
        dueDate,
        tags,
      });
    }
  }

  return extracted;
}

function formatCsvAsMarkdown(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return raw;
  const rows = lines.map((line) =>
    line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''))
  );
  return formatRowsAsMarkdownTable(rows, 100);
}

export async function extractTextFromBuffer(
  fileName: string,
  bytes: Uint8Array,
  filePath = ''
): Promise<ImportedFilePayload> {
  const ext = path.extname(fileName).toLowerCase();
  const title = path.basename(fileName, ext).trim() || 'Imported Document';
  const buf = Buffer.from(bytes);
  let content = '';
  let pageCount: number | undefined;
  let sheetCount: number | undefined;

  if (EXCEL_EXTENSIONS.has(ext)) {
    const excelResult = formatExcelAsMarkdown(buf);
    content = excelResult.content;
    sheetCount = excelResult.sheetCount;
  } else if (ext === '.pdf') {
    const unpdf = await import('unpdf');
    const result = await unpdf.extractText(new Uint8Array(buf), { mergePages: true });
    content = Array.isArray(result.text) ? result.text.join('\n\n') : String(result.text ?? '');
    pageCount = result.totalPages;
  } else if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer: buf });
    content = String(result.value ?? '').trim();
  } else if (ext === '.json') {
    const raw = buf.toString('utf-8');
    try {
      const parsed = JSON.parse(raw);
      content = '```json\n' + JSON.stringify(parsed, null, 2) + '\n```';
    } catch {
      content = raw;
    }
  } else if (ext === '.csv') {
    content = formatCsvAsMarkdown(buf.toString('utf-8'));
  } else {
    content = buf.toString('utf-8');
  }

  return {
    title,
    fileName,
    extension: ext || '.txt',
    filePath,
    content: content.trim(),
    sizeBytes: buf.byteLength,
    pageCount,
    sheetCount,
  };
}

export async function extractTextFromFile(filePath: string): Promise<ImportedFilePayload> {
  const bytes = fs.readFileSync(filePath);
  return extractTextFromBuffer(path.basename(filePath), new Uint8Array(bytes), filePath);
}

function detectCategory(text: string): DocCategory {
  const l = text.toLowerCase();
  if (l.includes('uat') || l.includes('test case') || l.includes('ตรวจรับ') || l.includes('acceptance') || l.includes('qa')) {
    return 'review';
  }
  if (l.includes('sop') || l.includes('runbook') || l.includes('คู่มือ') || l.includes('handover')) {
    return 'sop';
  }
  if (l.includes('risk') || l.includes('ความเสี่ยง') || l.includes('mitigation')) {
    return 'risk';
  }
  if (l.includes('meeting') || l.includes('minutes') || l.includes('บันทึกการประชุม') || l.includes('action item')) {
    return 'meeting';
  }
  if (l.includes('spec') || l.includes('ข้อกำหนด') || l.includes('สเปก')) {
    return 'spec';
  }
  if (l.includes('plan') || l.includes('milestone') || l.includes('timeline') || l.includes('แผนงาน') || l.includes('งบประมาณ')) {
    return 'plan';
  }
  if (l.includes('brd') || l.includes('tor') || l.includes('brief') || l.includes('scope') || l.includes('ขอบเขต') || l.includes('kpi')) {
    return 'brd';
  }
  return 'other';
}

export function analyzeDocumentsOffline(
  docs: Array<{ title: string; content: string }>,
  bundle: ProjectDetailBundle | null
): DocumentAnalysisPlan {
  const combined = docs.map((d) => `# ${d.title}\n${d.content}`).join('\n\n');
  const lower = combined.toLowerCase();
  const detectedCategory = detectCategory(combined);

  // 1. Extract Target Date, Client/Org Name, and Tools/Resources
  const dateMatch = combined.match(/\b(202[5-9]-\d{2}-\d{2})\b/);
  const clientMatch = combined.match(
    /(?:ลูกค้า|บริษัท|หน่วยงาน|แผนก|Client|Customer|Organization)\s*[:：]\s*([^\n\r,;]{2,60})/i
  );
  const toolsMatch = combined.match(
    /(?:เครื่องมือ|ทรัพยากร|เทคโนโลยี|Tools|Resources|Stack)\s*[:：]\s*([^\n\r]{2,80})/i
  );

  // 2. Extract Actionable Tasks from Structured Tables (Excel/CSV) + Bullet Lines
  const suggestedTasks: SuggestedTaskItem[] = [];
  const seenTitles = new Set<string>(
    (bundle?.tasks ?? []).map((t) => t.title.toLowerCase())
  );

  const tableTasks = extractTasksFromMarkdownTables(combined, bundle?.project.customPhases);
  const maxTasks = tableTasks.length > 0 ? 50 : 10;

  const pushTask = (task: SuggestedTaskItem) => {
    const key = task.title.toLowerCase();
    if (seenTitles.has(key) || suggestedTasks.length >= maxTasks) return;
    seenTitles.add(key);
    suggestedTasks.push(task);
  };

  for (const tt of tableTasks) {
    pushTask(tt);
  }

  // Extract explicit requirement / action lines from the imported doc
  const docLines = combined
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^([-*•]|\d+[.)]|-\s*\[ \])\s+/.test(l))
    .map((l) => l.replace(/^([-*•]|\d+[.)]|-\s*\[ \])\s+/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l.length >= 12 && l.length <= 140 && !l.startsWith('|'));

  for (const line of docLines.slice(0, 8)) {
    const ll = line.toLowerCase();
    let phase: ProjectPhase = 'discovery';
    let priority: TaskPriority = 'medium';
    const tags = ['Imported-Doc'];

    if (ll.includes('วางแผน') || ll.includes('ออกแบบ') || ll.includes('plan') || ll.includes('design')) {
      phase = 'architecture';
      priority = 'high';
    } else if (ll.includes('เตรียม') || ll.includes('จัดซื้อ') || ll.includes('อนุมัติ') || ll.includes('งบ') || ll.includes('จอง')) {
      phase = 'provisioning';
      priority = 'high';
      tags.push('Preparation');
    } else if (ll.includes('พัฒนา') || ll.includes('ดำเนินงาน') || ll.includes('สร้าง') || ll.includes('ผลิต') || ll.includes('ติดตั้ง')) {
      phase = 'integration';
      priority = 'high';
      tags.push('Execution');
    } else if (ll.includes('test') || ll.includes('uat') || ll.includes('review') || ll.includes('ตรวจ') || ll.includes('ทดสอบ')) {
      phase = 'testing';
      priority = 'high';
      tags.push('Review');
    } else if (ll.includes('ส่งมอบ') || ll.includes('เปิดตัว') || ll.includes('ปิดงาน') || ll.includes('launch') || ll.includes('handover')) {
      phase = 'golive';
      priority = 'high';
      tags.push('Launch');
    }

    if (ll.includes('ด่วน') || ll.includes('urgent') || ll.includes('critical') || ll.includes('สำคัญมาก')) {
      priority = 'critical';
    }

    pushTask({
      title: line.slice(0, 100),
      description: `สกัดจากเอกสารนำเข้า: ${docs.map((d) => d.title).join(', ')}`,
      phase,
      priority,
      tags,
    });
  }

  if (tableTasks.length === 0 && suggestedTasks.length < 3) {
    pushTask({
      title: `ทบทวนและยืนยันข้อกำหนดจากเอกสาร "${docs[0]?.title ?? 'Imported'}" ร่วมกับทีม`,
      description: 'ยืนยันขอบเขตงาน ตัวชี้วัดความสำเร็จ กำหนดเวลา และผู้รับผิดชอบก่อนเริ่มดำเนินการ',
      phase: 'discovery',
      priority: 'high',
      tags: ['Review', 'From-Doc'],
    });
  }

  // 3. Detect General PM Risks & Missing Pieces
  const detectedRisks: string[] = [];
  if (!dateMatch && !suggestedTasks.some((t) => Boolean(t.dueDate))) {
    detectedRisks.push('ไม่พบวันกำหนดส่งหรือเป้าหมายวันแล้วเสร็จที่ชัดเจนในเอกสาร ควรระบุไทม์ไลน์ให้ครบ');
  }
  if (!lower.includes('งบ') && !lower.includes('budget') && !lower.includes('ราคา') && !lower.includes('cost')) {
    detectedRisks.push('ยังไม่พบข้อมูลงบประมาณหรือค่าใช้จ่ายในเอกสาร ควรยืนยันกรอบงบก่อนลงมือ');
  }
  if (!lower.includes('ตรวจรับ') && !lower.includes('acceptance') && !lower.includes('kpi') && !lower.includes('เกณฑ์')) {
    detectedRisks.push('ยังไม่พบเกณฑ์ตรวจรับงานหรือตัวชี้วัดความสำเร็จ (KPI) ที่ชัดเจน');
  }
  if (detectedRisks.length === 0) {
    detectedRisks.push('ควรกำหนดผู้รับผิดชอบและทบทวนความเสี่ยงของงานหลักทุกสัปดาห์ก่อนถึงวันส่งมอบ');
  }

  const projectProfilePatch: DocumentAnalysisPlan['projectProfilePatch'] = {
    clientName: clientMatch ? clientMatch[1].trim() : undefined,
    targetGoLive: dateMatch ? dateMatch[1] : undefined,
    techStack: toolsMatch ? toolsMatch[1].trim() : undefined,
    description:
      docs[0]?.content
        ? `อ้างอิงจากเอกสาร "${docs.map((d) => d.title).join(', ')}" — ${docs[0].content
            .replace(/[#*`>|]/g, '')
            .replace(/\s+/g, ' ')
            .slice(0, 220)}`
        : undefined,
  };

  const recommendedPhase: ProjectPhase =
    detectedCategory === 'review'
      ? 'testing'
      : detectedCategory === 'sop'
      ? 'golive'
      : detectedCategory === 'plan' || detectedCategory === 'spec'
      ? 'architecture'
      : 'discovery';

  const summary = `วิเคราะห์เอกสารนำเข้าจำนวน **${docs.length} ฉบับ** (${docs.map((d) => d.title).join(', ')}) เรียบร้อยแล้ว
- **หมวดเอกสารที่ตรวจพบ:** \`${detectedCategory}\` · **เฟสที่แนะนำ:** \`${recommendedPhase}\`
- **แผนงานที่สกัดได้:** งานแนะนำ **${suggestedTasks.length} รายการ** และประเด็นความเสี่ยงที่ควรระวัง **${detectedRisks.length} ข้อ**`;

  return {
    summary,
    detectedCategory,
    detectedRisks,
    recommendedPhase,
    projectProfilePatch,
    suggestedTasks,
    providerUsed: 'demo',
    modelUsed: 'pm-doc-analyzer-v1',
  };
}

function buildLlmAnalyzerPrompt(
  docs: Array<{ title: string; content: string }>,
  bundle: ProjectDetailBundle | null
): string {
  let budget = 16000;
  const docBlocks: string[] = [];
  for (const d of docs) {
    if (budget <= 0) break;
    const chunk = d.content.slice(0, budget);
    budget -= chunk.length;
    docBlocks.push(`=== DOCUMENT: ${d.title} ===\n${chunk}`);
  }

  return `คุณคือ Senior Project Manager ผู้เชี่ยวชาญการวิเคราะห์เอกสารและวางแผนงานสำหรับโปรเจ็คทุกประเภท
วิเคราะห์เอกสารที่ผู้ใช้นำเข้าด้านล่าง และสร้างแผนการดำเนินงานที่นำไปใช้ได้จริง
${bundle ? `โปรเจ็คปัจจุบัน: ${bundle.project.name} (${bundle.project.code}), เฟส: ${bundle.project.phase}` : ''}

${docBlocks.join('\n\n')}

ตอบกลับเป็น JSON Object เพียงอย่างเดียว (ไม่ต้องมีข้อความนอก JSON) ตามโครงสร้างนี้เป๊ะๆ:
{
  "summary": "สรุปสาระสำคัญจากเอกสารเป็นภาษาไทยกระชับ 3-5 บรรทัด",
  "detectedCategory": "brd | plan | spec | review | sop | risk | meeting | other",
  "recommendedPhase": "discovery | architecture | provisioning | integration | testing | golive | other",
  "detectedRisks": ["ความเสี่ยงที่พบในเอกสาร 1", "ความเสี่ยง 2"],
  "projectProfilePatch": {
    "description": "คำอธิบายโปรเจ็คสั้นๆ จากเอกสาร",
    "clientName": "ชื่อลูกค้าหรือหน่วยงานถ้ามี",
    "targetGoLive": "YYYY-MM-DD ถ้ามี ไม่งั้นว่าง",
    "techStack": "เครื่องมือ ทรัพยากร หรือเทคโนโลยีหลักที่พบ"
  },
  "suggestedTasks": [
    {
      "title": "ชื่องานที่ต้องทำ (ภาษาไทยชัดเจน)",
      "description": "รายละเอียดขั้นตอน/สเปกจากเอกสาร",
      "phase": "discovery | architecture | provisioning | integration | testing | golive | other",
      "priority": "critical | high | medium | low",
      "assignee": "บทบาทหรือชื่อผู้รับผิดชอบ",
      "startDate": "YYYY-MM-DD ถ้ามี ไม่งั้นว่าง",
      "dueDate": "YYYY-MM-DD ถ้ามี ไม่งั้นว่าง",
      "tags": ["Planning"]
    }
  ]
}`;
}

function parseJsonFromLlm(raw: string): Record<string, unknown> | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function analyzeDocumentsAndBuildPlan(
  docs: Array<{ title: string; content: string }>,
  bundle: ProjectDetailBundle | null,
  settings: AppSettings
): Promise<DocumentAnalysisPlan> {
  const offlineFallback = analyzeDocumentsOffline(docs, bundle);

  const useGemini = settings.aiProvider === 'gemini' && Boolean(settings.geminiApiKey.trim());
  const useOpenAi = settings.aiProvider === 'openai' && Boolean(settings.openaiApiKey.trim());

  if (!useGemini && !useOpenAi) {
    return offlineFallback;
  }

  const prompt = buildLlmAnalyzerPrompt(docs, bundle);
  let rawText = '';
  let modelUsed = '';

  try {
    if (useGemini) {
      const apiKey = settings.geminiApiKey.trim();
      const candidates = Array.from(
        new Set([normalizeGeminiModel(settings.geminiModel), ...GEMINI_FALLBACK_MODELS])
      );
      const tryList = async (models: string[]) => {
        for (const candidate of models) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            candidate
          )}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.2 },
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            modelUsed = candidate;
            rawText =
              data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
            return true;
          }
          if (res.status === 401) throw new Error(`Gemini error ${res.status}`);
        }
        return false;
      };
      const ok = await tryList(candidates);
      if (!ok) {
        const discovered = await discoverLiveGeminiModels(apiKey);
        if (discovered.length > 0) await tryList(discovered.slice(0, 4));
      }
      if (!rawText) throw new Error('Gemini analyzer fallback to offline');
    } else if (useOpenAi) {
      modelUsed = settings.openaiModel.trim() || 'gpt-4o-mini';
      const baseUrl = (settings.openaiBaseUrl.trim() || 'https://api.openai.com/v1').replace(
        /\/+$/,
        ''
      );
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.openaiApiKey.trim()}`,
        },
        body: JSON.stringify({
          model: modelUsed,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`OpenAI error ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = data.choices?.[0]?.message?.content ?? '';
    }
  } catch {
    return offlineFallback;
  }

  const parsed = parseJsonFromLlm(rawText);
  if (!parsed) {
    return offlineFallback;
  }

  const rawTasks = Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks : [];
  const suggestedTasks: SuggestedTaskItem[] = rawTasks
    .filter((t) => t && typeof (t as Record<string, unknown>).title === 'string')
    .map((t) => {
      const obj = t as Record<string, unknown>;
      const ph = String(obj.phase ?? 'discovery') as ProjectPhase;
      const pr = String(obj.priority ?? 'medium') as TaskPriority;
      return {
        title: String(obj.title).trim(),
        description: String(obj.description ?? '').trim(),
        phase: VALID_PHASES.has(ph) ? ph : 'discovery',
        priority: VALID_PRIORITIES.has(pr) ? pr : 'medium',
        owner: typeof obj.owner === 'string' ? obj.owner.trim() : '',
        assignee: typeof obj.assignee === 'string' ? obj.assignee.trim() : '',
        startDate: typeof obj.startDate === 'string' ? obj.startDate.trim() : '',
        dueDate: typeof obj.dueDate === 'string' ? obj.dueDate.trim() : '',
        tags: Array.isArray(obj.tags) ? obj.tags.map(String).slice(0, 4) : ['From-Doc'],
      };
    });

  const rawPatch = (parsed.projectProfilePatch ?? {}) as Record<string, unknown>;
  const cleanStr = (v: unknown) =>
    typeof v === 'string' && v.trim() ? v.trim() : undefined;

  const rawCat = String(parsed.detectedCategory ?? '') as DocCategory;
  const rawPhase = String(parsed.recommendedPhase ?? '') as ProjectPhase;

  return {
    summary: cleanStr(parsed.summary) ?? offlineFallback.summary,
    detectedCategory: VALID_DOC_CATEGORIES.has(rawCat)
      ? rawCat
      : offlineFallback.detectedCategory,
    recommendedPhase: VALID_PHASES.has(rawPhase)
      ? rawPhase
      : offlineFallback.recommendedPhase,
    detectedRisks:
      Array.isArray(parsed.detectedRisks) && parsed.detectedRisks.length > 0
        ? parsed.detectedRisks.map(String)
        : offlineFallback.detectedRisks,
    projectProfilePatch: {
      description: cleanStr(rawPatch.description) ?? offlineFallback.projectProfilePatch.description,
      clientName: cleanStr(rawPatch.clientName) ?? offlineFallback.projectProfilePatch.clientName,
      targetGoLive: cleanStr(rawPatch.targetGoLive) ?? offlineFallback.projectProfilePatch.targetGoLive,
      techStack: cleanStr(rawPatch.techStack) ?? offlineFallback.projectProfilePatch.techStack,
    },
    suggestedTasks: suggestedTasks.length > 0 ? suggestedTasks : offlineFallback.suggestedTasks,
    providerUsed: useGemini ? 'gemini' : 'openai',
    modelUsed,
  };
}
