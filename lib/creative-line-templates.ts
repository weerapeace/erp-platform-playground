// ============================================================
// แม่แบบข้อความแจ้งเตือน LINE ของงาน Creative (ของกลาง — ไม่พึ่ง server dep ใช้ได้ทั้ง client/server)
// เก็บค่าที่ผู้ใช้ตั้งเองใน china_app_settings.line_config.templates[key]
// ============================================================

export type LineTemplateDef = { key: string; label: string; labelEn: string; defaultTpl: string; vars: string[] };

export const LINE_TEMPLATES: LineTemplateDef[] = [
  {
    key: "new_task",
    label: "งานใหม่ / มอบงาน",
    labelEn: "New task",
    defaultTpl: "🆕 งานใหม่ {task_no}\n• {title}\n👤 ผู้รับผิดชอบ: {assignees}\n🗓 กำหนดส่ง: {due}\n🔗 เปิดงาน: {link}",
    vars: ["task_no", "title", "assignees", "due", "link"],
  },
  {
    key: "subtask_submitted",
    label: "งานย่อยส่งมารอตรวจ",
    labelEn: "Subtask submitted for review",
    defaultTpl: "🟡 งานย่อยรอตรวจ/อนุมัติ\n• {subtask}\n📋 {task}\n👤 ส่งโดย: {submitter}\n🔗 เปิดงาน: {link}",
    vars: ["subtask", "task", "submitter", "link"],
  },
  {
    // กดปุ่ม "ส่งงาน" ในลิ้นชัก / ย้ายเข้ารอตรวจ (เจ้าของเลือก 2026-12-16 ข้อ ก1) · เปิด/ปิด/แก้ที่กล่อง "รอตรวจ" บนผัง Workflow
    key: "task_submitted",
    label: "ส่งงานรอตรวจ",
    labelEn: "Task submitted for review",
    defaultTpl: "📤 ส่งงานรอตรวจ {task_no}\n• {title}\n👤 ส่งโดย: {submitter}\n✅ รายละเอียด {readiness} · ร้าน {listing}\n🔗 เปิดงาน: {link}",
    vars: ["task_no", "title", "submitter", "readiness", "listing", "link"],
  },
];

/** แปลงค่าฟิลด์เป็นข้อความ (array→คั่นด้วย , · object/null→ว่าง) */
function coerce(v: unknown): string {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map((x) => coerce(x)).filter(Boolean).join(", ");
  if (typeof v === "object") return "";
  return String(v);
}

/** แทนที่ {var} ด้วยค่าจริงจาก vars (รับได้ทุกชนิด) · var ที่ไม่มีค่า = ตัดทิ้ง · เก็บกวาดบรรทัดว่างซ้อน */
export function renderLineTemplate(tpl: string, vars: Record<string, unknown>): string {
  return tpl
    .replace(/\{(\w+)\}/g, (_, k) => coerce(vars[k]))
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function defaultLineTemplate(key: string): string {
  return LINE_TEMPLATES.find((x) => x.key === key)?.defaultTpl ?? "";
}
