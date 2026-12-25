# Project Management — AI Project & Telecom Architecture Desktop Studio

โปรแกรมเดสก์ท็อป (Electron + React + TypeScript + SQLite) สำหรับบริหารจัดการโปรเจ็ค, นำเข้าและวิเคราะห์เอกสาร, วางแนวทาง (Roadmap & Architecture Guidelines) และแนะนำขั้นตอนถัดไปโดยมี AI ช่วยเหลือ ออกแบบเฉพาะสำหรับงาน **AI Voice Agent Call, ระบบ VoIP/PBX, SIP Trunk และ SMS Gateway**

## ความสามารถหลัก
- **จัดการโปรเจ็คเฉพาะทาง Telecom & Voice AI**: รองรับเทมเพลต Omnichannel, AI Voice Agent, VoIP/PBX, SIP Trunk และ SMS Gateway พร้อมติดตามความคืบหน้าและ Health Score ทั้ง 6 เฟส (`Discovery → Architecture → Provisioning → Integration → QA/UAT → Go-Live`)
- **Smart Next-Step Advisor**: วิเคราะห์งานที่ติดขัด (Blocked), เอกสารสำคัญที่ยังขาด, Lead Time ของ Carrier/Sender ID และเช็คลิสต์สำคัญ เพื่อแนะนำขั้นตอนถัดไปพร้อมปุ่มดำเนินการในคลิกเดียว
- **จัดการเอกสารเทคนิค (Markdown Editor + Live Preview)**: มาพร้อมเทมเพลต BRD/SLA, SIP Trunk & Network Spec, AI Voice Prompt & Call Flow, SMS Sender ID & Compliance, UAT/Load Test Plan และ Operations Runbook รองรับ Import/Export ไฟล์ `.md`
- **ผู้ช่วย AI Co-Pilot**: รองรับ **Google Gemini API**, **OpenAI / OpenAI-Compatible API** (ใส่ API Key ในหน้าตั้งค่า) และโหมด **Offline Smart Telecom Advisor** ที่ใช้งานได้ทันทีโดยไม่ต้องใช้ API Key
- **ฐานข้อมูล Local SQLite**: เก็บข้อมูลทั้งหมดในเครื่องอัตโนมัติ พร้อมฟีเจอร์ Backup และ Restore ไฟล์ `.sqlite`

## วิธีรันใช้งาน
```powershell
# โหมดพัฒนา (Hot Reload + เปิดหน้าต่าง Desktop App)
npm run dev

# บิลด์และเปิดแอปเดสก์ท็อป
npm start

# รันการทดสอบระบบ
npm test

# สร้างไฟล์ติดตั้ง Windows (.exe / Portable)
npm run dist
```
