/**
 * 💬 กติกาหน้า "จัดการ Discord" (/admin/discord) — ประวัติที่เกี่ยวกับ Discord เป็นภาษาคน
 * (ไฟล์ pure ห้ามใส่ "use client" — เทสต์ import ได้)
 * แหล่ง: audit_logs entity discord_link (ผูก/ยกเลิก) · discord_test (ส่งทดสอบ) · report_channels (สวิตช์ทั้งระบบ เฉพาะที่ Discord เปลี่ยน)
 *        · email_report (เฉพาะที่เปิด/ปิด Discord หรือย้ายห้อง) · discord_alert (แจ้งเมื่อมีเหตุการณ์ เช่น SAMPLE Image · [CH-c1925f])
 */

/** ชื่อในประวัติของหน้าแจ้งเหตุการณ์ (app/api/admin/discord/events) */
export const EVENT_RULES_NAME = "แจ้งเหตุการณ์ Discord";

export const DISCORD_HISTORY_ENTITY_TYPES = ["discord_link", "discord_test", "report_channels", "email_report", "discord_alert"];

export type DiscordHistoryRow = { id: string; action: string; entity_type: string; created_at: string; metadata: Record<string, unknown> | null };
export type DiscordHistoryItem = { id: string; at: string; text: string; actor: string | null; icon: string };

type Sum = { channels?: { discord?: boolean }; discord_channel?: string | null };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** แถวนี้เกี่ยวกับ Discord จริงไหม (สวิตช์/รายงานที่เปลี่ยนเรื่องอื่น = ไม่เอา) */
export function isDiscordHistoryRow(r: DiscordHistoryRow): boolean {
  const m = obj(r.metadata);
  if (r.entity_type === "discord_link" || r.entity_type === "discord_test") return true;
  if (r.entity_type === "discord_alert") { if (Array.isArray(m.changes) && m.name === EVENT_RULES_NAME) return m.changes.length > 0; const b = obj(m.before), a = obj(m.after); return !!b.enabled !== !!a.enabled || (b.channel ?? null) !== (a.channel ?? null); }
  if (r.entity_type === "report_channels") return obj(m.before).discord !== obj(m.after).discord;
  if (r.entity_type === "email_report" && r.action === "update") {
    const b = obj(m.before) as Sum, a = obj(m.after) as Sum;
    return (b.channels?.discord ?? false) !== (a.channels?.discord ?? false) || (b.discord_channel ?? null) !== (a.discord_channel ?? null);
  }
  return false;
}

export function describeDiscordHistory(r: DiscordHistoryRow): DiscordHistoryItem {
  const m = obj(r.metadata);
  const actor = str(m.actor);
  const base = { id: r.id, at: r.created_at, actor };
  if (r.entity_type === "discord_test") return { ...base, icon: "i:send", text: m.kind === "retry" ? "กดส่งใหม่ข้อความแจ้งเหตุการณ์ที่พลาด" : m.kind === "task_ready" ? `ส่งทดสอบเตือนงานพร้อมลงร้านเข้า #${str(m.channel_name) ?? "ห้อง"}` : m.kind === "sample" ? `ส่งทดสอบแจ้ง SAMPLE Image เข้า #${str(m.channel_name) ?? "ห้อง"}` : m.kind === "parent_photo" ? `ส่งทดสอบแจ้งรูป Parent SKU ในงานเข้า #${str(m.channel_name) ?? "ห้อง"}` : `ส่งข้อความทดสอบเข้า #${str(m.channel_name) ?? "ห้อง"}` };
  if (r.entity_type === "discord_alert") {
    if (m.name === EVENT_RULES_NAME && Array.isArray(m.changes)) {
      const a = obj(m.after);
      const parts = (m.changes as { field?: string }[]).map((c) => (c.field ? `${c.field}: ${String(a[c.field] ?? "-")}` : null)).filter(Boolean) as string[];
      return { ...base, icon: "i:bolt", text: `แก้แจ้งเหตุการณ์ — ${parts.slice(0, 3).join(" · ")}${parts.length > 3 ? ` +${parts.length - 3}` : ""}` };
    }
    const b = obj(m.before), a = obj(m.after), name = str(m.name) ?? "แจ้งเตือน";
    if (!!b.enabled !== !!a.enabled) return { ...base, icon: "i:bolt", text: a.enabled ? `เปิดแจ้ง ${name}${str(a.channel) ? ` → ${a.channel}` : ""}` : `ปิดแจ้ง ${name}` };
    return { ...base, icon: "i:bolt", text: `ย้ายห้องแจ้ง ${name}: ${str(b.channel) ?? "-"} → ${str(a.channel) ?? "-"}` };
  }
  if (r.entity_type === "discord_link") {
    const who = str(m.discord_username) ? `@${m.discord_username}` : "บัญชี Discord";
    if (r.action === "delete") return { ...base, icon: "i:x", text: m.by_admin ? `แอดมินยกเลิกการผูก ${who}` : `ยกเลิกการผูก ${who} (เจ้าของบัญชีทำเอง)` };
    return { ...base, icon: "i:link", text: m.undo ? `ย้อนการยกเลิก — ผูก ${who} คืน` : `ผูกบัญชี ${who}` };
  }
  if (r.entity_type === "report_channels") return { ...base, icon: "i:plug", text: obj(m.after).discord ? "เปิด Discord ทั้งระบบ" : "ปิด Discord ทั้งระบบ" };
  const b = obj(m.before) as Sum, a = obj(m.after) as Sum, name = str(m.name) ?? "รายงาน";
  const on = a.channels?.discord ?? false;
  if ((b.channels?.discord ?? false) !== on) return { ...base, icon: "i:file-text", text: on ? `เปิดส่ง Discord: ${name}${a.discord_channel ? ` → #${a.discord_channel}` : ""}` : `ปิดส่ง Discord: ${name}` };
  return { ...base, icon: "i:file-text", text: `ย้ายห้อง ${name}: #${b.discord_channel ?? "-"} → #${a.discord_channel ?? "-"}` };
}
