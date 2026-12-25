import type {
  DocCategory,
  PhaseDefinition,
  ProjectCategory,
  ProjectPhase,
  TaskPriority,
} from './types';

export const PHASES: PhaseDefinition[] = [
  {
    id: 'discovery',
    label: '1. ริเริ่มและเก็บความต้องการ (Initiation)',
    shortLabel: 'ริเริ่ม',
    description: 'กำหนดเป้าหมาย ขอบเขตงาน ผู้เกี่ยวข้อง (Stakeholders) งบประมาณ และตัวชี้วัดความสำเร็จ',
  },
  {
    id: 'architecture',
    label: '2. วางแผนและออกแบบ (Planning)',
    shortLabel: 'วางแผน',
    description: 'วางแผนดำเนินงาน แบ่งงาน (WBS) กำหนดไทม์ไลน์ ทรัพยากร และประเมินความเสี่ยง',
  },
  {
    id: 'provisioning',
    label: '3. เตรียมความพร้อม (Preparation)',
    shortLabel: 'เตรียมงาน',
    description: 'จัดหาทรัพยากร อุปกรณ์ ทีมงาน อนุมัติเอกสาร และเตรียมสภาพแวดล้อมก่อนลงมือจริง',
  },
  {
    id: 'integration',
    label: '4. ดำเนินงานหลัก (Execution)',
    shortLabel: 'ดำเนินงาน',
    description: 'ลงมือปฏิบัติงานหลักตามแผน ประสานงานทีม ติดตามความคืบหน้า และแก้ไขปัญหาหน้างาน',
  },
  {
    id: 'testing',
    label: '5. ตรวจสอบและส่งมอบ (Review & QA)',
    shortLabel: 'ตรวจสอบ',
    description: 'ตรวจสอบคุณภาพผลงาน ทดสอบให้ครบตามเกณฑ์รับมอบ และปรับแก้ตามข้อเสนอแนะ',
  },
  {
    id: 'golive',
    label: '6. ปิดโปรเจ็คและติดตามผล (Launch & Close)',
    shortLabel: 'ปิดงาน',
    description: 'ส่งมอบผลงานจริง สรุปผลโครงการ ส่งต่อคู่มือ และทบทวนบทเรียนหลังปิดงาน',
  },
  {
    id: 'other',
    label: '7. อื่นๆ (Other)',
    shortLabel: 'อื่นๆ',
    description: 'งานทั่วไป ประสานงาน ธุรการ หรือขั้นตอนเพิ่มเติมที่อยู่นอกเหนือเฟสหลัก',
  },
];

export function getAllPhases(customPhases?: PhaseDefinition[]): PhaseDefinition[] {
  if (!customPhases || customPhases.length === 0) return PHASES;
  const builtInIds = new Set(PHASES.map((p) => p.id));
  const extras = customPhases
    .filter((p) => p && p.id && !builtInIds.has(p.id))
    .map((p) => ({ ...p, isCustom: true }));
  return [...PHASES, ...extras];
}

export function findPhaseInfo(
  phaseId: ProjectPhase,
  customPhases?: PhaseDefinition[]
): PhaseDefinition | undefined {
  return getAllPhases(customPhases).find((p) => p.id === phaseId);
}

export function getPhaseLabel(
  phaseId: ProjectPhase,
  customPhases?: PhaseDefinition[]
): string {
  return findPhaseInfo(phaseId, customPhases)?.label ?? phaseId;
}

export function getPhaseShortLabel(
  phaseId: ProjectPhase,
  customPhases?: PhaseDefinition[]
): string {
  return findPhaseInfo(phaseId, customPhases)?.shortLabel ?? phaseId;
}

export function createCustomPhaseDefinition(
  name: string,
  description = '',
  shortLabel?: string
): PhaseDefinition {
  const cleanName = name.trim();
  const cleanShort = (shortLabel ?? '').trim() || cleanName;
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const rand = Math.random().toString(36).slice(2, 7);
  const id = `custom_${slug ? `${slug}_` : ''}${rand}`;
  return {
    id,
    label: cleanName,
    shortLabel: cleanShort,
    description: description.trim() || 'เฟสที่ผู้ใช้กำหนดเอง',
    isCustom: true,
  };
}

export const PROJECT_CATEGORIES: Array<{
  id: ProjectCategory;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    id: 'general',
    label: 'โปรเจ็คทั่วไป (General Project)',
    badge: 'General',
    description: 'โครงสร้างมาตรฐานสำหรับโปรเจ็คทุกประเภท ตั้งแต่วางแผน ดำเนินงาน จนถึงส่งมอบ',
  },
  {
    id: 'business',
    label: 'ธุรกิจ การตลาด และการขาย (Business & Marketing)',
    badge: 'Business',
    description: 'แผนขยายธุรกิจ แคมเปญการตลาด เปิดตัวสินค้า จัดการลูกค้า และติดตามยอดตามเป้า KPI',
  },
  {
    id: 'product',
    label: 'พัฒนาสินค้า / บริการ (Product & Service)',
    badge: 'Product',
    description: 'วิจัยผู้ใช้ ออกแบบต้นแบบ ทดสอบตลาด ปรับปรุงคุณภาพ และเปิดตัวสินค้าหรือบริการใหม่',
  },
  {
    id: 'software',
    label: 'ซอฟต์แวร์ / ดิจิทัล / IT (Software & IT)',
    badge: 'Software / IT',
    description: 'พัฒนาเว็บ แอปพลิเคชัน ระบบภายใน เชื่อมต่อข้อมูล ทดสอบระบบ และขึ้นใช้งานจริง',
  },
  {
    id: 'operations',
    label: 'ปฏิบัติการ / จัดซื้อ / องค์กร (Operations)',
    badge: 'Operations',
    description: 'ปรับปรุงกระบวนการทำงาน จัดซื้อจัดจ้าง โครงการภายในองค์กร และส่งมอบงานฝ่ายปฏิบัติการ',
  },
  {
    id: 'event',
    label: 'อีเวนต์ / แคมเปญ / โครงการเฉพาะกิจ (Event & Campaign)',
    badge: 'Event',
    description: 'วางแผนจัดงาน ประสานงานสถานที่ ซัพพลายเออร์ ตารางเวลาหน้างาน และสรุปผลหลังจบงาน',
  },
];

export const DOC_CATEGORIES: Array<{
  id: DocCategory;
  label: string;
  description: string;
}> = [
  { id: 'brd', label: 'Project Brief / ขอบเขตงาน', description: 'วัตถุประสงค์ เป้าหมาย KPI ขอบเขตงาน และผู้เกี่ยวข้องหลัก' },
  { id: 'plan', label: 'แผนดำเนินงานและงบประมาณ', description: 'แผนงานหลัก ไทม์ไลน์ Milestones ทรัพยากร และงบประมาณ' },
  { id: 'spec', label: 'รายละเอียดข้อกำหนด (Spec)', description: 'รายละเอียดสเปกงาน ข้อกำหนดเทคนิค หรือเงื่อนไขการส่งมอบ' },
  { id: 'review', label: 'แผนตรวจสอบและรับมอบ (QA / UAT)', description: 'เกณฑ์ตรวจรับงาน รายการทดสอบ และผลการยืนยันจากผู้เกี่ยวข้อง' },
  { id: 'sop', label: 'คู่มือปฏิบัติงานและส่งมอบ (SOP)', description: 'ขั้นตอนการใช้งาน คู่มือดูแลต่อ และแผนรับมือเมื่อเกิดปัญหา' },
  { id: 'risk', label: 'แผนบริหารความเสี่ยง (Risk Register)', description: 'รายการความเสี่ยง ผลกระทบ แผนป้องกัน และผู้รับผิดชอบ' },
  { id: 'meeting', label: 'บันทึกการประชุม (Meeting Notes)', description: 'วาระการประชุม ข้อสรุป การตัดสินใจ และ Action Items' },
  { id: 'other', label: 'เอกสารทั่วไป', description: 'บันทึกเพิ่มเติม ข้อมูลอ้างอิง หรือไฟล์นำเข้าอื่นๆ' },
];

export interface TemplateTask {
  title: string;
  description: string;
  phase: ProjectPhase;
  priority: TaskPriority;
  tags: string[];
}

export interface TemplateGuideline {
  phase: ProjectPhase;
  groupName: string;
  title: string;
  description: string;
  whyItMatters: string;
  priority: TaskPriority;
}

export function getDocumentTemplate(category: DocCategory, projectName: string): {
  title: string;
  content: string;
  tags: string[];
} {
  switch (category) {
    case 'brd':
      return {
        title: `Project Brief & Scope — ${projectName}`,
        tags: ['Brief', 'Scope', 'KPI'],
        content: `# Project Brief & Scope — ${projectName}

## 1. วัตถุประสงค์และเป้าหมายของโปรเจ็ค
- **เป้าหมายหลัก:** [ระบุผลลัพธ์ที่ต้องการให้เกิดขึ้นเมื่อจบโปรเจ็ค]
- **ผู้เกี่ยวข้องหลัก (Stakeholders):** [ระบุเจ้าของงาน / ลูกค้า / ทีมที่เกี่ยวข้อง]

## 2. ตัวชี้วัดความสำเร็จ (Success Metrics / KPIs)
| ตัวชี้วัด | ค่าปัจจุบัน | เป้าหมาย | วิธีวัดผล |
| :--- | :--- | :--- | :--- |
| เป้าหมายหลักที่ 1 | - | [ระบุเป้า] | [ระบุวิธีวัด] |
| เป้าหมายหลักที่ 2 | - | [ระบุเป้า] | [ระบุวิธีวัด] |
| กรอบเวลา / งบประมาณ | - | ส่งมอบตรงเวลาและอยู่ในงบ | ติดตามรายสัปดาห์ |

## 3. ขอบเขตงาน (In-Scope / Out-of-Scope)
- **รวมอยู่ในขอบเขต (In-Scope):**
  - [รายการส่งมอบหลัก 1]
  - [รายการส่งมอบหลัก 2]
- **ไม่รวมอยู่ในขอบเขต (Out-of-Scope):**
  - [ระบุสิ่งที่ยังไม่ทำในเฟสนี้เพื่อคุม Scope]

## 4. ข้อสมมติฐานและข้อจำกัด
- งบประมาณที่อนุมัติ: [ระบุ]
- วันกำหนดส่งมอบเป้าหมาย: [YYYY-MM-DD]
`,
      };
    case 'plan':
      return {
        title: `Work Plan & Milestones — ${projectName}`,
        tags: ['Plan', 'Timeline', 'Milestones'],
        content: `# แผนดำเนินงานและงบประมาณ — ${projectName}

## 1. ผังลำดับขั้นตอนการทำงาน (Project Workflow)
\`\`\`mermaid
flowchart LR
  A["1. ริเริ่มและเก็บความต้องการ"] --> B["2. วางแผนและออกแบบ"]
  B --> C["3. เตรียมความพร้อม"]
  C --> D["4. ดำเนินงานหลัก"]
  D --> E["5. ตรวจสอบและส่งมอบ"]
  E --> F["6. ปิดโปรเจ็คและติดตามผล"]
\`\`\`

## 2. เป้าหมายระยะสำคัญ (Key Milestones)
| เฟส | ผลลัพธ์ที่ส่งมอบ (Deliverable) | ผู้รับผิดชอบ | วันที่เริ่ม | กำหนดส่ง |
| :--- | :--- | :--- | :--- | :--- |
| ริเริ่ม | สรุป Project Brief & อนุมัติขอบเขต | PM | YYYY-MM-DD | YYYY-MM-DD |
| วางแผน | แผนงานและงบประมาณที่อนุมัติแล้ว | Team Lead | YYYY-MM-DD | YYYY-MM-DD |
| ดำเนินงาน | ผลงานหลักครบตามสเปก | ทีมปฏิบัติการ | YYYY-MM-DD | YYYY-MM-DD |
| ตรวจสอบ | ผ่านเกณฑ์ตรวจรับงาน | QA / ผู้เกี่ยวข้อง | YYYY-MM-DD | YYYY-MM-DD |

## 3. ทรัพยากรและงบประมาณ
- **ทีมงานหลัก:** [ระบุบทบาทและจำนวนคน]
- **งบประมาณโดยประมาณ:** [ระบุรายการและยอดรวม]
`,
      };
    case 'spec':
      return {
        title: `Detailed Specifications — ${projectName}`,
        tags: ['Spec', 'Requirements'],
        content: `# รายละเอียดข้อกำหนด (Specifications) — ${projectName}

## 1. ข้อกำหนดหลักของผลงาน
1. [ข้อกำหนดข้อที่ 1]
2. [ข้อกำหนดข้อที่ 2]
3. [ข้อกำหนดข้อที่ 3]

## 2. มาตรฐานคุณภาพและเงื่อนไขการส่งมอบ
- [มาตรฐานหรือเงื่อนไขที่ต้องผ่านก่อนส่งมอบ]
- [ข้อกำหนดด้านความปลอดภัย กฎหมาย หรือข้อบังคับที่เกี่ยวข้อง]

## 3. รายการพึ่งพาภายนอก (Dependencies)
| รายการ | ผู้รับผิดชอบ / หน่วยงาน | สถานะ | หมายเหตุ |
| :--- | :--- | :--- | :--- |
| ข้อมูล / ไฟล์ต้นทาง | [ระบุ] | รอดำเนินการ | - |
| การอนุมัติงบ / เอกสาร | [ระบุ] | รอดำเนินการ | - |
`,
      };
    case 'review':
      return {
        title: `Review & Acceptance Checklist — ${projectName}`,
        tags: ['Review', 'QA', 'Acceptance'],
        content: `# แผนตรวจสอบและรับมอบงาน — ${projectName}

## 1. เกณฑ์ผ่านการตรวจรับ (Acceptance Criteria)
- [ ] ผลงานครบถ้วนตามขอบเขตที่ตกลงไว้ใน Project Brief
- [ ] ผ่านการตรวจสอบคุณภาพและไม่มีประเด็นร้ายแรงค้างอยู่
- [ ] เอกสารประกอบและคู่มือส่งมอบครบถ้วน
- [ ] ผู้มีอำนาจลงนามยืนยันรับมอบงานเรียบร้อย

## 2. รายการตรวจสอบ (Checklist Items)
| รหัส | หัวข้อตรวจสอบ | ผลที่คาดหวัง | ผู้ตรวจ | สถานะ |
| :--- | :--- | :--- | :--- | :---: |
| CHK-01 | ตรวจความครบถ้วนของขอบเขตงาน | ตรงตามรายการใน Brief 100% | - | ⬜ |
| CHK-02 | ตรวจคุณภาพและความถูกต้อง | ไม่มีข้อผิดพลาดสำคัญ | - | ⬜ |
| CHK-03 | ตรวจเอกสารและการส่งมอบ | พร้อมใช้งานจริงและส่งต่อได้ | - | ⬜ |
`,
      };
    case 'sop':
      return {
        title: `Handover & Operations Guide — ${projectName}`,
        tags: ['SOP', 'Handover', 'Guide'],
        content: `# คู่มือปฏิบัติงานและส่งมอบ (SOP / Handover) — ${projectName}

## 1. ขั้นตอนการใช้งาน / ปฏิบัติงานประจำ
1. [ขั้นตอนที่ 1]
2. [ขั้นตอนที่ 2]
3. [ขั้นตอนที่ 3]

## 2. แนวทางรับมือปัญหาที่พบบ่อย
| ปัญหาที่อาจพบ | สาเหตุที่เป็นไปได้ | วิธีตรวจสอบและแก้ไข | ผู้ติดต่อหลัก |
| :--- | :--- | :--- | :--- |
| [ปัญหาที่ 1] | [สาเหตุ] | [ขั้นตอนแก้ไข] | [ชื่อ/ช่องทาง] |
| [ปัญหาที่ 2] | [สาเหตุ] | [ขั้นตอนแก้ไข] | [ชื่อ/ช่องทาง] |

## 3. รายชื่อผู้รับผิดชอบหลังส่งมอบ
- เจ้าของงานหลัก: [ระบุ]
- ผู้ดูแลสำรอง: [ระบุ]
`,
      };
    case 'risk':
      return {
        title: `Risk Register & Mitigation — ${projectName}`,
        tags: ['Risk', 'Mitigation'],
        content: `# ทะเบียนความเสี่ยงและแผนรับมือ (Risk Register) — ${projectName}

| ลำดับ | ความเสี่ยง | โอกาสเกิด | ผลกระทบ | แผนป้องกัน / แผนสำรอง | ผู้รับผิดชอบ |
| :---: | :--- | :---: | :---: | :--- | :--- |
| 1 | ขอบเขตงานเปลี่ยนระหว่างทาง (Scope Creep) | ปานกลาง | สูง | ล็อก Scope ใน Brief และใช้กระบวนการ Change Request | PM |
| 2 | งานหรือซัพพลายเออร์ล่าช้ากว่ากำหนด | ปานกลาง | สูง | เผื่อเวลา Buffer และติดตามสถานะรายสัปดาห์ | Team Lead |
| 3 | ขาดทรัพยากรหรือข้อมูลต้นทางไม่ครบ | ต่ำ | ปานกลาง | รวบรวมข้อมูลและยืนยันทรัพยากรตั้งแต่เฟสเตรียมงาน | PM |
`,
      };
    case 'meeting':
      return {
        title: `Meeting Notes — ${projectName}`,
        tags: ['Meeting', 'Notes'],
        content: `# บันทึกการประชุม — ${projectName}

- **วันที่:** ${new Date().toISOString().slice(0, 10)}
- **ผู้เข้าร่วม:** [ระบุรายชื่อผู้เข้าร่วมประชุม]

## วาระและประเด็นที่หารือ
1. 
2. 

## ข้อสรุปและการตัดสินใจ (Decisions)
- 

## Action Items
- [ ] [ผู้รับผิดชอบ] — รายละเอียดงาน (วันที่เริ่ม: YYYY-MM-DD | กำหนดส่ง: YYYY-MM-DD)
`,
      };
    default:
      return {
        title: `เอกสารโปรเจ็ค — ${projectName}`,
        tags: ['Notes'],
        content: `# ${projectName}\n\n## รายละเอียด\n- เพิ่มเนื้อหาเอกสารที่นี่...\n`,
      };
  }
}

export function getBlueprintForCategory(category: ProjectCategory): {
  tasks: TemplateTask[];
  guidelines: TemplateGuideline[];
  initialDocCategories: DocCategory[];
} {
  const sharedTasks: TemplateTask[] = [
    {
      title: 'สรุปเป้าหมาย ขอบเขตงาน (Scope) และตัวชี้วัดความสำเร็จ (KPI)',
      description: 'รวบรวมความต้องการจากผู้เกี่ยวข้องหลัก ยืนยันขอบเขต In-Scope / Out-of-Scope และเกณฑ์การรับมอบ',
      phase: 'discovery',
      priority: 'critical',
      tags: ['Scope', 'Brief'],
    },
    {
      title: 'วางแผนดำเนินงาน แบ่งงาน (WBS) และกำหนดไทม์ไลน์',
      description: 'แตกงานย่อย ระบุผู้รับผิดชอบ วันที่เริ่ม กำหนดส่ง และงบประมาณสำหรับทุกเฟส',
      phase: 'architecture',
      priority: 'high',
      tags: ['Planning', 'Timeline'],
    },
    {
      title: 'จัดเตรียมทรัพยากร เครื่องมือ และยืนยันความพร้อมของทีม',
      description: 'เตรียมข้อมูลต้นทาง สิทธิ์การเข้าถึง งบประมาณ และประสานงานผู้เกี่ยวข้องก่อนเริ่มลงมือจริง',
      phase: 'provisioning',
      priority: 'high',
      tags: ['Preparation', 'Resources'],
    },
    {
      title: 'ดำเนินงานหลักตามแผนและติดตามความคืบหน้าประจำสัปดาห์',
      description: 'ลงมือสร้างผลงานหลัก อัปเดตสถานะงานบนบอร์ด และปลดล็อกจุดติดขัดอย่างต่อเนื่อง',
      phase: 'integration',
      priority: 'critical',
      tags: ['Execution'],
    },
    {
      title: 'ตรวจสอบคุณภาพผลงานและยืนยันการรับมอบ (Review & Sign-off)',
      description: 'ตรวจสอบผลงานเทียบกับเกณฑ์ใน Project Brief เก็บข้อเสนอแนะและปรับแก้ให้เรียบร้อย',
      phase: 'testing',
      priority: 'high',
      tags: ['Review', 'QA'],
    },
    {
      title: 'ส่งมอบผลงานจริง สรุปผลโปรเจ็ค และส่งต่อคู่มือ (Handover)',
      description: 'ส่งมอบเอกสารและไฟล์ทั้งหมด สรุปผลลัพธ์เทียบ KPI และบันทึกบทเรียนหลังปิดงาน',
      phase: 'golive',
      priority: 'high',
      tags: ['Handover', 'Closeout'],
    },
  ];

  const categoryExtraTasks: Record<string, TemplateTask[]> = {
    business: [
      {
        title: 'วิเคราะห์กลุ่มเป้าหมาย คู่แข่ง และข้อเสนอคุณค่า (Value Proposition)',
        description: 'สรุปกลุ่มลูกค้าเป้าหมาย ช่องทางการสื่อสาร และงบประมาณที่คาดว่าจะใช้',
        phase: 'discovery',
        priority: 'high',
        tags: ['Market', 'Strategy'],
      },
      {
        title: 'จัดเตรียมสื่อ ช่องทางขาย และระบบวัดผลแคมเปญ',
        description: 'เตรียมเนื้อหา สื่อประชาสัมพันธ์ และช่องทางเก็บข้อมูลลูกค้าเพื่อวัด ROI',
        phase: 'integration',
        priority: 'high',
        tags: ['Campaign', 'KPI'],
      },
    ],
    product: [
      {
        title: 'ออกแบบต้นแบบ (Prototype) และรับฟังความเห็นจากผู้ใช้กลุ่มแรก',
        description: 'สร้างแบบจำลองหรือตัวอย่างสินค้า/บริการเพื่อทดสอบความต้องการก่อนผลิตจริง',
        phase: 'architecture',
        priority: 'high',
        tags: ['Prototype', 'Feedback'],
      },
      {
        title: 'ทดสอบคุณภาพสินค้า/บริการก่อนเปิดตัว (Pilot Test)',
        description: 'ทดลองใช้งานจริงกับกลุ่มตัวอย่าง เก็บข้อบกพร่องและปรับปรุงก่อนเปิดขายเต็มรูปแบบ',
        phase: 'testing',
        priority: 'critical',
        tags: ['Pilot', 'Quality'],
      },
    ],
    software: [
      {
        title: 'ออกแบบสถาปัตยกรรมระบบ โครงสร้างข้อมูล และหน้าจอใช้งาน (UX/UI)',
        description: 'กำหนดโครงสร้างระบบ API ฐานข้อมูล และ Wireframe/Mockup ให้ทีมเห็นตรงกัน',
        phase: 'architecture',
        priority: 'critical',
        tags: ['Design', 'Architecture'],
      },
      {
        title: 'ทดสอบระบบครบทุกเคส (QA / UAT) และเตรียมแผนขึ้นระบบจริง',
        description: 'ทดสอบฟังก์ชันหลัก ความปลอดภัย ประสิทธิภาพ และแผน Backup/Rollback ก่อนเปิดใช้งาน',
        phase: 'testing',
        priority: 'critical',
        tags: ['QA', 'UAT'],
      },
    ],
    operations: [
      {
        title: 'คัดเลือกและเปรียบเทียบผู้ขาย / ซัพพลายเออร์ และขออนุมัติงบ',
        description: 'เปรียบเทียบใบเสนอราคา เงื่อนไขการส่งมอบ SLA และระยะเวลาดำเนินการ',
        phase: 'provisioning',
        priority: 'critical',
        tags: ['Procurement', 'Budget'],
      },
      {
        title: 'จัดทำคู่มือขั้นตอนการทำงาน (SOP) และอบรมทีมที่เกี่ยวข้อง',
        description: 'เขียนขั้นตอนปฏิบัติงานมาตรฐานและถ่ายทอดให้ทีมปฏิบัติการนำไปใช้ต่อได้ทันที',
        phase: 'golive',
        priority: 'high',
        tags: ['SOP', 'Training'],
      },
    ],
    event: [
      {
        title: 'จองสถานที่ ยืนยันซัพพลายเออร์ และจัดทำตารางเวลาหน้างาน (Run-down)',
        description: 'ยืนยันคิวสถานที่ อุปกรณ์ อาหาร/เครื่องดื่ม วิทยากร และทีมงานประสานงานทุกจุด',
        phase: 'provisioning',
        priority: 'critical',
        tags: ['Venue', 'Logistics'],
      },
      {
        title: 'ซักซ้อมคิวหน้างาน (Rehearsal) และเตรียมแผนสำรองฉุกเฉิน',
        description: 'ตรวจเช็คระบบเสียง/ภาพ แผนรับมือสภาพอากาศหรือผู้เข้าร่วมเกินคาด และรายชื่อผู้ติดต่อด่วน',
        phase: 'testing',
        priority: 'high',
        tags: ['Rehearsal', 'Contingency'],
      },
    ],
  };

  const sharedGuidelines: TemplateGuideline[] = [
    {
      phase: 'discovery',
      groupName: 'Scope & Stakeholders',
      title: 'ยืนยันเป้าหมาย ขอบเขตงาน และผู้มีอำนาจตัดสินใจให้ชัดเจนเป็นลายลักษณ์อักษร',
      description: 'ตกลงขอบเขตสิ่งที่ทำและไม่ทำ รวมถึงเกณฑ์วัดความสำเร็จร่วมกับผู้เกี่ยวข้องหลักก่อนเริ่มงาน',
      whyItMatters: 'ช่วยป้องกันปัญหาขอบเขตงานบานปลาย (Scope Creep) และความเข้าใจไม่ตรงกันช่วงส่งมอบ',
      priority: 'critical',
    },
    {
      phase: 'architecture',
      groupName: 'Planning & Risk',
      title: 'กำหนดวันที่เริ่ม กำหนดส่ง ผู้รับผิดชอบ และระบุความเสี่ยงหลักพร้อมแผนสำรอง',
      description: 'ตรวจสอบว่าทุกงานสำคัญมีเจ้าของงานและกำหนดเวลาชัดเจน พร้อมประเมินคอขวดที่อาจทำให้ล่าช้า',
      whyItMatters: 'ทำให้ติดตามความคืบหน้าได้จริงและรับมือปัญหาได้ทันก่อนกระทบกำหนดส่งมอบหลัก',
      priority: 'critical',
    },
    {
      phase: 'provisioning',
      groupName: 'Readiness & Resources',
      title: 'ยืนยันความพร้อมของงบประมาณ ทีมงาน ข้อมูลต้นทาง และงานที่ต้องรอฝ่ายอื่น',
      description: 'เช็ครายการที่ต้องขออนุมัติหรือมีระยะเวลารอคอย (Lead Time) ให้เรียบร้อยก่อนเริ่มลงมือจริง',
      whyItMatters: 'ลดอาการงานสะดุดหรือติด Blocked ระหว่างดำเนินงานหลัก',
      priority: 'high',
    },
    {
      phase: 'integration',
      groupName: 'Execution & Communication',
      title: 'อัปเดตสถานะงานและสื่อสารความคืบหน้ากับทีม/ผู้เกี่ยวข้องอย่างสม่ำเสมอ',
      description: 'ทบทวนงานที่กำลังทำ งานติดขัด และเดดไลน์ใกล้ถึงเป็นประจำทุกสัปดาห์',
      whyItMatters: 'ช่วยให้เห็นปัญหาเร็วและปรับแผนได้อย่างทันท่วงที',
      priority: 'high',
    },
    {
      phase: 'testing',
      groupName: 'Quality & Acceptance',
      title: 'ตรวจรับผลงานครบทุกข้อตามเกณฑ์ที่ตกลงไว้และเก็บหลักฐานยืนยัน',
      description: 'ตรวจสอบรายละเอียดความถูกต้องของงานทั้งหมดและให้ผู้เกี่ยวข้องยืนยันก่อนปิดเฟส',
      whyItMatters: 'รับประกันคุณภาพผลงานและลดการแก้งานซ้ำหลังส่งมอบ',
      priority: 'critical',
    },
    {
      phase: 'golive',
      groupName: 'Handover & Closure',
      title: 'ส่งมอบเอกสาร คู่มือ และสรุปบทเรียนหลังปิดโปรเจ็ค (Retrospective)',
      description: 'รวบรวมไฟล์สำคัญ คู่มือใช้งานต่อ และสรุปสิ่งที่ทำได้ดีและสิ่งที่ควรปรับปรุงในโปรเจ็คหน้า',
      whyItMatters: 'ทำให้ทีมดูแลงานต่อได้ราบรื่นและยกระดับมาตรฐานการทำงานขององค์กร',
      priority: 'high',
    },
  ];

  const extra = categoryExtraTasks[category] ?? [];
  const initialDocCategories: DocCategory[] =
    category === 'operations'
      ? ['brd', 'plan', 'sop']
      : category === 'software' || category === 'product'
      ? ['brd', 'plan', 'spec', 'review']
      : ['brd', 'plan', 'meeting'];

  return {
    tasks: [...sharedTasks, ...extra],
    guidelines: sharedGuidelines,
    initialDocCategories,
  };
}
