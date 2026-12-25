import * as XLSX from 'xlsx';
import { getPhaseLabel, getPhaseShortLabel } from '../shared/templates';
import type { ProjectDetailBundle } from '../shared/types';

export function buildProjectExcelBuffer(bundle: ProjectDetailBundle): {
  buffer: Buffer;
  fileName: string;
} {
  const { project, tasks, documents, guidelines } = bundle;
  const wb = XLSX.utils.book_new();

  // Sheet 1: Tasks
  const taskHeaders = [
    '#',
    'ชื่องาน (Task)',
    'เฟส (Phase)',
    'สถานะ (Status)',
    'ความสำคัญ (Priority)',
    'Owner',
    'ผู้รับผิดชอบ (Assignee)',
    'วันที่เริ่ม (Start Date)',
    'กำหนดส่ง (Due Date)',
    'งานย่อย (Sub-tasks)',
    'แท็ก (Tags)',
    'รายละเอียด (Description)',
  ];
  const taskRows = tasks.map((t, idx) => {
    const subs = t.subtasks ?? [];
    const subSummary =
      subs.length > 0 ? `${subs.filter((s) => s.isCompleted).length}/${subs.length}` : '-';
    return [
      idx + 1,
      t.title,
      getPhaseShortLabel(t.phase, project.customPhases),
      t.status,
      t.priority,
      t.owner || '',
      t.assignee || '',
      t.startDate || '',
      t.dueDate || '',
      subSummary,
      t.tags.join(', '),
      t.description || '',
    ];
  });
  const tasksSheet = XLSX.utils.aoa_to_sheet([taskHeaders, ...taskRows]);
  tasksSheet['!cols'] = [
    { wch: 5 },
    { wch: 36 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 20 },
    { wch: 44 },
  ];
  XLSX.utils.book_append_sheet(wb, tasksSheet, 'Tasks');

  // Sheet 2: Sub-tasks
  const subHeaders = [
    '#',
    'งานหลัก (Parent Task)',
    'เฟส (Phase)',
    'ชื่องานย่อย (Sub-task)',
    'Owner งานย่อย',
    'สถานะ (Status)',
  ];
  const subRows: Array<Array<string | number>> = [];
  let subIdx = 1;
  for (const t of tasks) {
    const phaseName = getPhaseShortLabel(t.phase, project.customPhases);
    for (const st of t.subtasks ?? []) {
      subRows.push([
        subIdx++,
        t.title,
        phaseName,
        st.title,
        st.owner || '',
        st.isCompleted ? 'Done' : 'Open',
      ]);
    }
  }
  const subsSheet = XLSX.utils.aoa_to_sheet([subHeaders, ...subRows]);
  subsSheet['!cols'] = [
    { wch: 5 },
    { wch: 34 },
    { wch: 16 },
    { wch: 34 },
    { wch: 18 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, subsSheet, 'Sub-tasks');

  // Sheet 3: Project Summary
  const summaryRows: Array<Array<string | number>> = [
    ['หัวข้อ (Metric)', 'ค่า (Value)'],
    ['ชื่อโปรเจ็ค (Project Name)', project.name],
    ['รหัสโปรเจ็ค (Code)', project.code],
    ['ลูกค้า / หน่วยงาน (Client / Org)', project.clientName || '-'],
    ['เฟสปัจจุบัน (Current Phase)', getPhaseLabel(project.phase, project.customPhases)],
    ['เป้าหมายแล้วเสร็จ (Target Date)', project.targetGoLive || 'TBD'],
    ['ความคืบหน้ารวม (Progress %)', `${project.stats.progressPercent}%`],
    ['คะแนนสุขภาพโปรเจ็ค (Health Score)', `${project.stats.healthScore}/100`],
    ['จำนวนงานทั้งหมด (Total Tasks)', project.stats.totalTasks],
    ['งานที่เสร็จสิ้น (Done)', project.stats.doneTasks],
    ['งานกำลังทำ (In Progress)', project.stats.inProgressTasks],
    ['งาน Pending', project.stats.pendingTasks],
    ['งาน Hold', project.stats.holdTasks],
    ['งานเลยกำหนด (Overdue)', project.stats.overdueTasks],
    ['เอกสารทั้งหมด / อนุมัติแล้ว (Docs)', `${documents.length} / ${project.stats.approvedDocs}`],
    [
      'เช็คลิสต์คุณภาพ (Checklist)',
      `${guidelines.filter((g) => g.isCompleted).length} / ${guidelines.length}`,
    ],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 36 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const raw = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const safeCode = project.code.replace(/[<>:"/\\|?*]+/g, '_');
  const fileName = `${safeCode}-Tasks-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return { buffer: Buffer.from(raw), fileName };
}
