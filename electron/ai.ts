import {
  DOC_CATEGORIES,
  findPhaseInfo,
  getAllPhases,
  getDocumentTemplate,
  getPhaseShortLabel,
} from '../shared/templates';
import type {
  AiProvider,
  AiRequestInput,
  AppSettings,
  DocCategory,
  ProjectDetailBundle,
  ProjectPhase,
  SuggestedTaskItem,
  TaskPriority,
} from '../shared/types';

export interface AiExecutionResult {
  reply: string;
  providerUsed: AiProvider;
  modelUsed: string;
  suggestedDocTitle?: string;
  suggestedTasks?: SuggestedTaskItem[];
}

const BUILTIN_PHASES = new Set<ProjectPhase>([
  'discovery',
  'architecture',
  'provisioning',
  'integration',
  'testing',
  'golive',
  'other',
]);

const VALID_PRIORITIES = new Set<TaskPriority>(['critical', 'high', 'medium', 'low']);

export function extractSuggestedTasksFromReply(
  reply: string,
  allowedPhases?: Set<string>
): {
  cleanedReply: string;
  tasks: SuggestedTaskItem[];
} {
  const regex = /```json-tasks\s*([\s\S]*?)```/i;
  const match = reply.match(regex);
  if (!match) {
    return { cleanedReply: reply, tasks: [] };
  }

  const validPhases = allowedPhases ?? BUILTIN_PHASES;
  let tasks: SuggestedTaskItem[] = [];
  try {
    const parsed = JSON.parse(match[1].trim());
    if (Array.isArray(parsed)) {
      tasks = parsed
        .filter((item) => item && typeof item.title === 'string' && item.title.trim())
        .map((item) => ({
          title: String(item.title).trim(),
          description: String(item.description ?? '').trim(),
          phase: validPhases.has(item.phase) ? item.phase : 'integration',
          priority: VALID_PRIORITIES.has(item.priority) ? item.priority : 'high',
          owner: typeof item.owner === 'string' ? item.owner.trim() : '',
          assignee: typeof item.assignee === 'string' ? item.assignee.trim() : '',
          startDate: typeof item.startDate === 'string' ? item.startDate.trim() : '',
          dueDate: typeof item.dueDate === 'string' ? item.dueDate.trim() : '',
          tags: Array.isArray(item.tags) ? item.tags.map(String).slice(0, 4) : ['AI-Extracted'],
        }));
    }
  } catch {
    tasks = [];
  }

  const cleanedReply = reply.replace(regex, '').trim();
  return { cleanedReply, tasks };
}

function parseOfflineMeetingNotes(rawNotes: string, defaultPhase: ProjectPhase): SuggestedTaskItem[] {
  const lines = rawNotes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.)\[\]xX\s]+/, '').trim())
    .filter((l) => l.length >= 6);

  const items: SuggestedTaskItem[] = [];
  for (const line of lines.slice(0, 8)) {
    const lower = line.toLowerCase();
    let phase: ProjectPhase = defaultPhase;
    const tags: string[] = ['Meeting'];
    let priority: TaskPriority = 'medium';

    if (lower.includes('ขอบเขต') || lower.includes('requirement') || lower.includes('brief') || lower.includes('scope')) {
      phase = 'discovery';
      priority = 'high';
    } else if (lower.includes('วางแผน') || lower.includes('ออกแบบ') || lower.includes('design') || lower.includes('plan')) {
      phase = 'architecture';
      priority = 'high';
    } else if (lower.includes('จัดซื้อ') || lower.includes('เตรียม') || lower.includes('อนุมัติ') || lower.includes('งบ') || lower.includes('จอง')) {
      phase = 'provisioning';
      priority = 'high';
    } else if (lower.includes('ทำ') || lower.includes('พัฒนา') || lower.includes('สร้าง') || lower.includes('ดำเนินการ') || lower.includes('ประสานงาน')) {
      phase = 'integration';
      priority = 'high';
    } else if (lower.includes('ตรวจ') || lower.includes('ทดสอบ') || lower.includes('review') || lower.includes('qa') || lower.includes('uat')) {
      phase = 'testing';
      tags.push('Review');
    } else if (lower.includes('ส่งมอบ') || lower.includes('เปิดตัว') || lower.includes('ปิดงาน') || lower.includes('launch')) {
      phase = 'golive';
      tags.push('Launch');
    }

    if (lower.includes('ด่วน') || lower.includes('urgent') || lower.includes('critical') || lower.includes('block') || lower.includes('เร่ง')) {
      priority = 'critical';
    }

    const assigneeMatch = line.match(/(?:@|โดย|ผู้รับผิดชอบ[:\s]+)([^\s,]+)/);
    items.push({
      title: line.slice(0, 110),
      description: `สกัดจากบันทึกประชุม: ${line}`,
      phase,
      priority,
      assignee: assigneeMatch ? assigneeMatch[1] : '',
      tags,
    });
  }
  return items;
}

function buildProjectContextText(bundle: ProjectDetailBundle, attachedDocIds?: string[]): string {
  const { project, tasks, documents, guidelines, recommendations } = bundle;
  const phaseObj = findPhaseInfo(project.phase, project.customPhases);

  const openTasks = tasks
    .filter((t) => t.status !== 'done')
    .slice(0, 14)
    .map((t) => {
      const subs = t.subtasks ?? [];
      const subText =
        subs.length > 0
          ? ` | sub:${subs.filter((s) => s.isCompleted).length}/${subs.length}`
          : '';
      return `- [${t.status.toUpperCase()} | ${t.priority} | ${getPhaseShortLabel(t.phase, project.customPhases)}${
        t.startDate ? ` | start:${t.startDate}` : ''
      }${t.dueDate ? ` | due:${t.dueDate}` : ''}${t.owner ? ` | owner:${t.owner}` : ''}${
        t.assignee ? ` | @${t.assignee}` : ''
      }${subText}] ${t.title}`;
    })
    .join('\n');

  const docList = documents
    .map((d) => `- [${d.category} | ${d.status} | v${d.version}] ${d.title}`)
    .join('\n');

  const attachedDocs = (attachedDocIds ?? [])
    .map((id) => documents.find((d) => d.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  let attachedContentBlock = '';
  if (attachedDocs.length > 0) {
    let remainingBudget = 12000;
    const chunks: string[] = [];
    for (const doc of attachedDocs) {
      if (remainingBudget <= 0) break;
      const snippet = doc.content.slice(0, remainingBudget);
      remainingBudget -= snippet.length;
      chunks.push(`### เอกสารแนบ: ${doc.title} (${doc.category}, ${doc.status})\n${snippet}`);
    }
    attachedContentBlock = `\n\n=== เนื้อหาเอกสารที่ผู้ใช้แนบให้อ่านเชิงลึก (${attachedDocs.length} ฉบับ) ===\n${chunks.join('\n\n')}`;
  }

  const pendingGuidelines = guidelines
    .filter((g) => !g.isCompleted)
    .slice(0, 8)
    .map((g) => `- [${getPhaseShortLabel(g.phase, project.customPhases)} | ${g.priority}] ${g.title}`)
    .join('\n');

  const recList = recommendations
    .map((r, i) => `${i + 1}. [${r.urgency.toUpperCase()}] ${r.title} — ${r.reason}`)
    .join('\n');

  return `ข้อมูลโปรเจ็คปัจจุบัน:
- ชื่อโปรเจ็ค: ${project.name} (${project.code})
- ประเภท: ${project.category}
- ลูกค้า / หน่วยงาน: ${project.clientName || 'ยังไม่ระบุ'}
- เฟสปัจจุบัน: ${phaseObj?.label ?? project.phase}
- ความคืบหน้า: ${project.stats.progressPercent}% | Health Score: ${project.stats.healthScore}/100 | Overdue: ${project.stats.overdueTasks} | Hold: ${project.stats.holdTasks} | Pending: ${project.stats.pendingTasks}
- เป้าหมายวันแล้วเสร็จ: ${project.targetGoLive || 'ยังไม่ระบุ'}
- เครื่องมือ / ทรัพยากรหลัก: ${project.techStack || 'ยังไม่ระบุ'}
- รายละเอียด: ${project.description || 'ยังไม่ระบุ'}

งานที่ยังไม่เสร็จ (${tasks.filter((t) => t.status !== 'done').length} รายการ):
${openTasks || '- ไม่มีงานค้าง'}

รายชื่อเอกสารทั้งหมด (${documents.length} ฉบับ):
${docList || '- ยังไม่มีเอกสาร'}

เช็คลิสต์คุณภาพที่ยังไม่เสร็จ:
${pendingGuidelines || '- ครบถ้วนแล้ว'}

คำแนะนำอัตโนมัติ:
${recList || '- ไม่มีประเด็นเร่งด่วน'}${attachedContentBlock}`;
}

function buildSystemPrompt(): string {
  return `คุณคือ "Project Management AI Co-Pilot" ผู้เชี่ยวชาญด้านการบริหารจัดการโครงการ (Senior Project Manager & Operations Strategist)
เชี่ยวชาญการวางแผนและบริหารโปรเจ็คทุกประเภท (ธุรกิจ, การตลาด, พัฒนาสินค้า/บริการ, ซอฟต์แวร์/IT, ปฏิบัติการ, อีเวนต์ และโครงการทั่วไป):
- การกำหนดขอบเขตงาน (Scope), ตัวชี้วัด (KPI), การแบ่งงานย่อย (WBS) และการจัดลำดับความสำคัญ
- การบริหารไทม์ไลน์ (Start Date / Due Date), ทรัพยากร, งบประมาณ และการจัดการงานที่ติดขัด (Blockers)
- การวิเคราะห์ความเสี่ยง (Risk Audit), การสรุปรายงานประชุมเป็น Action Items และการร่างเอกสารโปรเจ็คมาตรฐาน

แนวทางการตอบ:
- ตอบเป็นภาษาไทยที่ชัดเจน กระชับ ปฏิบัติได้จริง
- จัดโครงสร้างด้วย Markdown (หัวข้อ, ตาราง, รายการ) และใช้ \`\`\`mermaid (flowchart TD หรือ flowchart LR) ได้เมื่อต้องอธิบายขั้นตอนการทำงาน
- เมื่อมีเอกสารแนบ ให้อ้างอิงข้อมูลจริงจากเนื้อหาเอกสารโดยตรง`;
}

function buildUserPrompt(input: AiRequestInput, bundle: ProjectDetailBundle): string {
  const ctx = buildProjectContextText(bundle, input.attachedDocIds);
  const availablePhases = getAllPhases(bundle.project.customPhases)
    .map((p) => p.id)
    .join(', ');

  switch (input.actionType) {
    case 'next-steps':
      return `${ctx}\n\nคำสั่ง: วิเคราะห์สถานะโปรเจ็ค งานที่ค้าง และเอกสารแนบ แล้วแนะนำ "ขั้นตอนถัดไปที่ควรทำทันที 3–5 ข้อ" เรียงตามลำดับความสำคัญ พร้อมเหตุผล แนวทางปฏิบัติ และผลลัพธ์ที่คาดหวัง
${input.prompt ? `\nบริบทเพิ่มเติมจากผู้ใช้: ${input.prompt}` : ''}`;

    case 'draft-doc': {
      const catInfo = DOC_CATEGORIES.find((c) => c.id === input.docCategory);
      return `${ctx}\n\nคำสั่ง: ร่างเอกสารโปรเจ็คประเภท "${catInfo?.label ?? input.docCategory ?? 'เอกสารโปรเจ็ค'}" ให้สมบูรณ์โดยใช้ข้อมูลจริงจากโปรเจ็คและเอกสารแนบ ใช้รูปแบบ Markdown พร้อมตารางและ \`\`\`mermaid diagram หากเหมาะสม
${input.prompt ? `\nข้อกำหนดเพิ่มเติมจากผู้ใช้: ${input.prompt}` : ''}`;
    }

    case 'roadmap':
      return `${ctx}\n\nคำสั่ง: วางแนวทางและแผนงาน (Actionable Roadmap) สำหรับเฟสปัจจุบันและเฟสถัดไปของโปรเจ็คนี้ พร้อมระบุ Task สำคัญที่ไม่ซ้ำกับงานที่มีอยู่แล้ว
ในตอนท้ายของคำตอบ ให้แนบบล็อก JSON รายการงานแนะนำในรูปแบบนี้เป๊ะๆ เพื่อให้ระบบนำเข้า Kanban ได้ทันที:
\`\`\`json-tasks
[
  {"title":"ชื่องาน","description":"รายละเอียด","phase":"integration","priority":"high","startDate":"","dueDate":"","tags":["Roadmap"]}
]
\`\`\`
(ค่า phase ที่ใช้ได้: ${availablePhases} | priority: critical, high, medium, low)
${input.prompt ? `\nความต้องการเพิ่มเติมจากผู้ใช้: ${input.prompt}` : ''}`;

    case 'meeting-to-tasks':
      return `${ctx}\n\nคำสั่ง: อ่านบันทึกการประชุมด้านล่าง แล้วสรุป:
1) ประเด็นสำคัญและการตัดสินใจ (Key Decisions)
2) ความเสี่ยงหรือข้อควรระวัง (Risks / Dependencies)
3) แตกเป็น Action Items ที่ชัดเจน พร้อมแนบบล็อก JSON ในตอนท้ายเป๊ะๆ แบบนี้:
\`\`\`json-tasks
[
  {"title":"ชื่องาน","description":"รายละเอียด","phase":"integration","priority":"high","assignee":"ชื่อผู้รับผิดชอบ","startDate":"","dueDate":"","tags":["Meeting"]}
]
\`\`\`

บันทึกการประชุม:
${input.prompt || '(ไม่ได้ระบุบันทึกการประชุม)'}`;

    case 'diagram':
      return `${ctx}\n\nคำสั่ง: ออกแบบและวาดแผนภาพผังการทำงาน (Project Workflow & Milestones) สำหรับโปรเจ็คนี้ โดยใช้โค้ด \`\`\`mermaid (เช่น flowchart TD หรือ flowchart LR) พร้อมคำอธิบายจุดสำคัญแต่ละขั้นตอน
${input.prompt ? `\nรายละเอียดเพิ่มเติมจากผู้ใช้: ${input.prompt}` : ''}`;

    case 'risk-audit':
      return `${ctx}\n\nคำสั่ง: ทำ Risk & Gap Audit เชิงลึกจากข้อมูลโปรเจ็ค งานที่ค้าง/ติดขัด เอกสาร และเช็คลิสต์ สรุปเป็นตารางความเสี่ยง (ระดับ | ประเด็น | ผลกระทบ | แนวทางแก้ไขทันที)`;

    default:
      return `${ctx}\n\nคำถามจากผู้ใช้:\n${input.prompt}`;
  }
}

function buildFallbackSuggestedTasks(bundle: ProjectDetailBundle): SuggestedTaskItem[] {
  const existingTitles = new Set(bundle.tasks.map((t) => t.title.toLowerCase()));
  const candidates: SuggestedTaskItem[] = [
    {
      title: 'ทบทวนขอบเขตงานและยืนยันรายการส่งมอบกับผู้เกี่ยวข้องหลัก',
      description: 'สรุปรายการส่งมอบสำคัญ KPI และข้อจำกัดของโปรเจ็คให้ทุกฝ่ายเข้าใจตรงกัน',
      phase: 'discovery',
      priority: 'high',
      tags: ['Scope', 'Alignment'],
    },
    {
      title: 'กำหนดวันที่เริ่ม กำหนดส่ง และผู้รับผิดชอบของทุกงานหลัก',
      description: 'อัปเดตตารางเวลาบนบอร์ด Kanban เพื่อให้ติดตามเดดไลน์และคอขวดได้แม่นยำ',
      phase: 'architecture',
      priority: 'high',
      tags: ['Timeline', 'Planning'],
    },
    {
      title: 'ประชุมติดตามสถานะและปลดล็อกประเด็นติดขัด (Weekly Sync)',
      description: 'ตรวจสอบงานที่อยู่ในสถานะ Hold / Pending งานเลยกำหนด และจัดสรรทรัพยากรเพิ่มเติมหากจำเป็น',
      phase: 'integration',
      priority: 'critical',
      tags: ['Sync', 'Execution'],
    },
    {
      title: 'ตรวจสอบคุณภาพผลงานก่อนส่งมอบและเตรียมเอกสารปิดโปรเจ็ค',
      description: 'ตรวจเช็คผลงานตามเกณฑ์รับมอบ รวบรวมเอกสารและคู่มือสำหรับการส่งต่อ',
      phase: 'testing',
      priority: 'high',
      tags: ['Review', 'Handover'],
    },
  ];
  return candidates.filter((c) => !existingTitles.has(c.title.toLowerCase())).slice(0, 4);
}

function runOfflineSmartAdvisor(
  input: AiRequestInput,
  bundle: ProjectDetailBundle
): AiExecutionResult {
  const { project, tasks, documents, guidelines, recommendations } = bundle;
  const allPhases = getAllPhases(project.customPhases);
  const phaseObj = findPhaseInfo(project.phase, project.customPhases);
  const attachedDocs = (input.attachedDocIds ?? [])
    .map((id) => documents.find((d) => d.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  const attachedBanner =
    attachedDocs.length > 0
      ? `> **เอกสารแนบที่นำมาวิเคราะห์:** ${attachedDocs.map((d) => `\`${d.title}\``).join(', ')}\n\n`
      : '';

  if (input.actionType === 'meeting-to-tasks') {
    const raw = input.prompt.trim();
    const extracted = raw
      ? parseOfflineMeetingNotes(raw, project.phase)
      : buildFallbackSuggestedTasks(bundle);

    const listMd = extracted
      .map(
        (t, idx) =>
          `${idx + 1}. **[${t.priority.toUpperCase()} | ${getPhaseShortLabel(t.phase, project.customPhases)}]** ${t.title}${
            t.assignee ? ` *(ผู้รับผิดชอบ: ${t.assignee})*` : ''
          }`
      )
      .join('\n');

    return {
      reply: `${attachedBanner}# สรุปบันทึกประชุมและแตก Action Items
**โปรเจ็ค:** ${project.name}

### รายการงานที่สกัดได้ (${extracted.length} รายการ)
${listMd || '- ไม่พบรายการงาน กรุณาวางบันทึกประชุมเป็นบรรทัดหรือหัวข้อย่อย'}

> กดปุ่ม **"เพิ่ม Task แนะนำลงโปรเจ็ค"** ด้านบนเพื่อนำเข้า Kanban Board ได้ทันทีครับ`,
      providerUsed: 'demo',
      modelUsed: 'pm-smart-advisor-v2',
      suggestedTasks: extracted,
    };
  }

  if (input.actionType === 'diagram') {
    const activePhases = allPhases.filter(
      (p) => p.id !== 'other' || tasks.some((t) => t.phase === 'other')
    );
    const flowNodes = activePhases.map((p, idx) => {
      const pTasks = tasks.filter((t) => t.phase === p.id);
      const done = pTasks.filter((t) => t.status === 'done').length;
      const cleanLabel = p.shortLabel.replace(/"/g, "'");
      return `  P${idx}["${cleanLabel} (${done}/${pTasks.length})"]`;
    });
    const flowEdges = activePhases
      .slice(0, -1)
      .map((_, idx) => `  P${idx} --> P${idx + 1}`);

    const reply = `${attachedBanner}# แผนภาพขั้นตอนการทำงาน (Project Workflow) — ${project.name}

## ผังความคืบหน้าตามเฟส
\`\`\`mermaid
flowchart LR
${flowNodes.join('\n')}
${flowEdges.join('\n')}
\`\`\`

## สรุปสถานะปัจจุบัน
- **เฟสปัจจุบัน:** ${phaseObj?.label ?? project.phase}
- **งานเสร็จสิ้น:** ${project.stats.doneTasks} / ${project.stats.totalTasks} งาน (${project.stats.progressPercent}%)
- **เป้าหมายวันแล้วเสร็จ:** ${project.targetGoLive || 'ยังไม่ระบุ'}

> คุณสามารถกดปุ่ม **"บันทึกเป็นเอกสารโปรเจ็ค"** เพื่อเก็บแผนภาพนี้เข้าคลังเอกสารได้ทันทีครับ`;

    return {
      reply,
      providerUsed: 'demo',
      modelUsed: 'pm-smart-advisor-v2',
      suggestedDocTitle: `Project Workflow Diagram — ${project.name}`,
    };
  }

  if (input.actionType === 'draft-doc') {
    const docCat: DocCategory = input.docCategory ?? 'plan';
    const tpl = getDocumentTemplate(docCat, project.name);
    const headerNote = `${attachedBanner}> **สร้างโดย Project Management Smart Advisor (Offline Mode)**  \n> โปรเจ็ค: \`${project.name}\` | เฟสปัจจุบัน: \`${phaseObj?.shortLabel ?? project.phase}\` | เป้าหมาย: \`${project.targetGoLive || 'TBD'}\`\n\n`;

    return {
      reply: headerNote + tpl.content,
      providerUsed: 'demo',
      modelUsed: 'pm-smart-advisor-v2',
      suggestedDocTitle: tpl.title,
    };
  }

  if (input.actionType === 'risk-audit') {
    const onHold = tasks.filter((t) => t.status === 'hold');
    const pending = tasks.filter((t) => t.status === 'pending');
    const unassigned = tasks.filter((t) => t.status !== 'done' && !t.assignee.trim());
    const undated = tasks.filter((t) => t.status !== 'done' && !t.dueDate.trim());
    const pendingCriticalGuides = guidelines.filter(
      (g) => !g.isCompleted && g.priority === 'critical'
    );

    const reply = `${attachedBanner}# รายงานตรวจความเสี่ยงและจุดอ่อนโปรเจ็ค (Risk & Gap Audit)
**โปรเจ็ค:** ${project.name} | **เฟส:** ${phaseObj?.shortLabel ?? project.phase} | **Health:** ${project.stats.healthScore}/100

| ระดับ | ประเด็นความเสี่ยง | สถานะจริงจากระบบ | แนวทางแก้ไขทันที |
| :---: | :--- | :--- | :--- |
| ${onHold.length > 0 || project.stats.overdueTasks > 0 ? '🔴 สูงมาก' : '🟢 ปกติ'} | **งาน Hold / เลยกำหนด** | Hold **${onHold.length}** / Pending **${pending.length}** / เลยกำหนด **${project.stats.overdueTasks}** งาน | ติดตามประเด็นและปรับลำดับความสำคัญในหน้า Kanban |
| ${unassigned.length > 0 ? '🟠 ปานกลาง' : '🟢 ปกติ'} | **งานที่ยังไม่ระบุผู้รับผิดชอบ** | ค้างอยู่ **${unassigned.length}** งาน | มอบหมายผู้รับผิดชอบให้ชัดเจนเพื่อลดงานตกหล่น |
| ${undated.length > 0 ? '🟠 ปานกลาง' : '🟢 ปกติ'} | **งานที่ยังไม่กำหนดวันส่ง** | ไม่มีกำหนดส่ง **${undated.length}** งาน | ระบุวันที่เริ่มและกำหนดส่งให้ครบเพื่อคุมไทม์ไลน์ |
| ${pendingCriticalGuides.length > 0 ? '🟠 สูง' : '🟢 ปกติ'} | **เช็คลิสต์คุณภาพสำคัญ** | ค้าง **${pendingCriticalGuides.length}** ข้อ / เอกสาร **${documents.length}** ฉบับ | ตรวจเช็ครายการสำคัญและอัปเดตเอกสารก่อนเปลี่ยนเฟส |`;

    return {
      reply,
      providerUsed: 'demo',
      modelUsed: 'pm-smart-advisor-v2',
    };
  }

  if (input.actionType === 'roadmap') {
    const suggestedTasks = buildFallbackSuggestedTasks(bundle);
    const reply = `${attachedBanner}# แผนแนวทางการดำเนินงาน (Actionable Roadmap)
**โปรเจ็ค:** ${project.name} | **เฟสปัจจุบัน:** ${phaseObj?.label ?? project.phase}

### ระยะที่ 1: จัดระเบียบขอบเขตและแผนงาน
- ยืนยันเอกสาร **Project Brief & Scope** และแผนงานหลักให้ผู้เกี่ยวข้องทุกฝ่ายเห็นตรงกัน
- กำหนด **วันที่เริ่ม**, **กำหนดส่ง** และ **ผู้รับผิดชอบ** ของทุกงานบนบอร์ดให้ชัดเจน

### ระยะที่ 2: เร่งปิดงานสำคัญและปลดล็อกคอขวด
- โฟกัสงานที่มีความสำคัญระดับ Critical/High ในเฟสปัจจุบัน (เป้าหมายแล้วเสร็จ: ${project.targetGoLive || 'TBD'})
- ติดตามความคืบหน้าอย่างสม่ำเสมอและเคลียร์งานที่อยู่ในสถานะ Hold / Pending ให้เดินหน้าต่อได้ทันที

### ระยะที่ 3: ตรวจสอบคุณภาพและส่งมอบ
- ตรวจรับงานครบตามเกณฑ์ในเช็คลิสต์และจัดทำเอกสารส่งมอบก่อนปิดโปรเจ็ค`;

    return {
      reply,
      providerUsed: 'demo',
      modelUsed: 'pm-smart-advisor-v2',
      suggestedTasks,
    };
  }

  if (input.actionType === 'next-steps') {
    const recMarkdown =
      recommendations.length > 0
        ? recommendations
            .map(
              (r, i) =>
                `### ${i + 1}. ${r.title} (${r.urgency.toUpperCase()})\n- **เหตุผล:** ${r.reason}\n- **เฟส:** \`${getPhaseShortLabel(r.phase, project.customPhases)}\` · **ดำเนินการ:** ${r.actionLabel}`
            )
            .join('\n\n')
        : 'โปรเจ็คมีความคืบหน้าดีมาก! ไม่พบรายการค้างเร่งด่วนในขณะนี้';

    return {
      reply: `${attachedBanner}# แนะนำขั้นตอนถัดไปสำหรับ ${project.name}
**สถานะ:** เฟส **${phaseObj?.shortLabel ?? project.phase}** | คืบหน้า **${project.stats.progressPercent}%** | Health **${project.stats.healthScore}/100**

${recMarkdown}`,
      providerUsed: 'demo',
      modelUsed: 'pm-smart-advisor-v2',
    };
  }

  // General chat in offline advisor mode
  let focusedAdvice = '';
  if (attachedDocs.length > 0) {
    focusedAdvice = `### วิเคราะห์จากเอกสารแนบ (${attachedDocs.map((d) => d.title).join(', ')})
- ตรวจพบเนื้อหาเอกสารทั้งหมด **${attachedDocs.reduce((acc, d) => acc + d.content.length, 0).toLocaleString()} ตัวอักษร**
- คำแนะนำเบื้องต้น: ตรวจสอบความสอดคล้องของขอบเขตงานในเอกสารกับรายการงานบนบอร์ด (ปัจจุบันเสร็จ ${project.stats.doneTasks}/${project.stats.totalTasks} งาน) และยืนยันกำหนดส่งให้สอดคล้องกับเป้าหมาย ${project.targetGoLive || 'ของโปรเจ็ค'}
- *หากต้องการให้ AI อ่านวิเคราะห์เชิงลึกระดับบรรทัดและเทียบเอกสารหลายฉบับ แนะนำใส่ Gemini หรือ OpenAI API Key ในหน้าตั้งค่าครับ*`;
  } else {
    const topRec = recommendations[0];
    focusedAdvice = `### สรุปคำแนะนำสำหรับ ${project.name}
- **เฟสปัจจุบัน:** ${phaseObj?.label ?? project.phase} (${project.stats.progressPercent}%)
- **งานสำคัญอันดับ 1:** ${topRec ? `${topRec.title} — ${topRec.reason}` : 'ปิดงานที่ค้างและอัปเดตเอกสาร'}
- คุณสามารถแนบเอกสารเข้าบริบท, วางบันทึกประชุมเพื่อแตก Task หรือกดปุ่ม **วาดแผนภาพ Workflow** ด้านบนได้ทันทีครับ`;
  }

  return {
    reply: `${attachedBanner}${focusedAdvice}`,
    providerUsed: 'demo',
    modelUsed: 'pm-smart-advisor-v2',
  };
}

export const GEMINI_FALLBACK_MODELS = [
  'gemini-4-neon',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
] as const;

export function normalizeGeminiModel(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^models\//i, '')
    .replace(/\s+/g, '-')
    .toLowerCase();

  if (
    !cleaned ||
    cleaned === 'neon' ||
    cleaned === 'gemini' ||
    cleaned === 'gemini-neon' ||
    cleaned === 'gemini-4-neon'
  ) {
    return 'gemini-4-neon';
  }
  if (
    cleaned === 'flash' ||
    cleaned === 'gemini-flash' ||
    cleaned === 'gemini-2.0-flash' ||
    cleaned === 'gemini-2.0-flash-lite' ||
    cleaned === 'gemini-1.5-flash' ||
    cleaned === 'gemini-1.5-flash-latest'
  ) {
    return 'gemini-3.5-flash-lite';
  }
  if (cleaned === 'pro' || cleaned === 'gemini-pro' || cleaned === 'gemini-1.5-pro') {
    return 'gemini-4-neon';
  }
  return cleaned;
}

export async function discoverLiveGeminiModels(apiKey: string): Promise<string[]> {
  const key = apiKey.trim();
  if (!key) return [];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const names = (data.models ?? [])
      .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => String(m.name ?? '').replace(/^models\//i, '').trim())
      .filter(
        (id) =>
          id.startsWith('gemini-') &&
          !/(embedding|imagen|veo|tts|audio|live|robotics|computer-use|vision|aqa)/i.test(id)
      );

    const score = (id: string) => {
      if (id === 'gemini-4-neon') return 0;
      if (id.includes('neon')) return 1;
      if (id.includes('3.8-flash')) return 2;
      if (id.includes('3.5-flash-lite')) return 3;
      if (id.includes('3.5-flash')) return 4;
      if (id.includes('hydrogen')) return 5;
      if (id.includes('flash')) return 6;
      if (id.includes('pro')) return 7;
      return 10;
    };
    return Array.from(new Set(names)).sort((a, b) => score(a) - score(b));
  } catch {
    return [];
  }
}

async function tryGeminiModel(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<{ ok: true; text: string; model: string } | { ok: false; status: number; errText: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.35 },
    }),
  });

  if (res.ok) {
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';
    if (!text) return { ok: false, status: 500, errText: 'Gemini API returned an empty response' };
    return { ok: true, text, model };
  }

  const errText = await res.text();
  return { ok: false, status: res.status, errText };
}

async function callGemini(
  settings: AppSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; model: string }> {
  const apiKey = settings.geminiApiKey.trim();
  const primary = normalizeGeminiModel(settings.geminiModel);
  const tried = new Set<string>();
  const initialCandidates = Array.from(new Set([primary, ...GEMINI_FALLBACK_MODELS]));

  let lastError = 'Gemini API request failed';

  const runList = async (list: string[]) => {
    for (const model of list) {
      if (tried.has(model)) continue;
      tried.add(model);
      const attempt = await tryGeminiModel(apiKey, model, systemPrompt, userPrompt);
      if (attempt.ok) return { text: attempt.text, model: attempt.model };

      lastError = `Gemini API error (${attempt.status}) [${model}]: ${attempt.errText.slice(0, 300)}`;
      // Stop immediately only if the API key itself is invalid/unauthorized
      if (
        attempt.status === 401 ||
        /API_KEY_INVALID|API key not valid/i.test(attempt.errText)
      ) {
        throw new Error(lastError);
      }
      // On 404 (deprecated/unavailable model) or 403/429 (tier/quota on specific model), try next fallback!
      if (attempt.status !== 404 && attempt.status !== 403 && attempt.status !== 429) {
        throw new Error(lastError);
      }
    }
    return null;
  };

  const firstPass = await runList(initialCandidates);
  if (firstPass) return firstPass;

  // Dynamic auto-discovery: fetch the exact live models enabled for this API key!
  const discovered = await discoverLiveGeminiModels(apiKey);
  if (discovered.length > 0) {
    const secondPass = await runList(discovered.slice(0, 6));
    if (secondPass) return secondPass;
  }

  throw new Error(lastError);
}

async function callOpenAi(
  settings: AppSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; model: string }> {
  const model = settings.openaiModel.trim() || 'gpt-4o-mini';
  const baseUrl = (settings.openaiBaseUrl.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = `${baseUrl}/chat/completions`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.openaiApiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!text) throw new Error('OpenAI API returned an empty response');
  return { text, model };
}

export async function runAiAssistant(
  input: AiRequestInput,
  bundle: ProjectDetailBundle,
  settings: AppSettings
): Promise<AiExecutionResult> {
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(input, bundle);
  const allowedPhases = new Set<string>(
    getAllPhases(bundle.project.customPhases).map((p) => p.id)
  );

  const finalizeLlm = (
    rawText: string,
    providerUsed: AiProvider,
    modelUsed: string
  ): AiExecutionResult => {
    const { cleanedReply, tasks } = extractSuggestedTasksFromReply(rawText, allowedPhases);
    const shouldSuggestTasks =
      input.actionType === 'roadmap' || input.actionType === 'meeting-to-tasks';
    const suggestedTasks =
      tasks.length > 0
        ? tasks
        : shouldSuggestTasks
        ? buildFallbackSuggestedTasks(bundle)
        : undefined;

    const suggestedDocTitle =
      input.actionType === 'draft-doc'
        ? getDocumentTemplate(input.docCategory ?? 'plan', bundle.project.name).title
        : input.actionType === 'diagram'
        ? `Project Workflow Diagram — ${bundle.project.name}`
        : undefined;

    return {
      reply: cleanedReply,
      providerUsed,
      modelUsed,
      suggestedDocTitle,
      suggestedTasks,
    };
  };

  if (settings.aiProvider === 'gemini' && settings.geminiApiKey.trim()) {
    const { text, model } = await callGemini(settings, systemPrompt, userPrompt);
    return finalizeLlm(text, 'gemini', model);
  }

  if (settings.aiProvider === 'openai' && settings.openaiApiKey.trim()) {
    const { text, model } = await callOpenAi(settings, systemPrompt, userPrompt);
    return finalizeLlm(text, 'openai', model);
  }

  return runOfflineSmartAdvisor(input, bundle);
}
