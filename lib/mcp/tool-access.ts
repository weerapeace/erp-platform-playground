/**
 * 🚦 เครื่องมือ MCP แต่ละตัว = "อ่าน / ร่าง / เขียนจริง" — ใช้ตัดสินระดับต่อแอป AI (สเปกภาคผนวก 2 · เจ้าของเลือก 2026-12-07)
 *   (pure · เทสต์ได้ · ห้ามใส่ "use client")
 *
 *   read  = ไม่เปลี่ยนอะไร (annotations.readOnlyHint = true · หรือ op ที่เป็นแค่การดู)
 *   draft = บันทึกได้ แต่ต้องมีคนตรวจ/กดต่อใน ERP ก่อนมีผล หรือไม่แตะข้อมูลธุรกิจ (รายการ DRAFT_TOOLS ข้างล่าง)
 *   write = เปลี่ยนข้อมูลจริง/ส่งออกนอก ERP — ทุกเครื่องมือที่ไม่ได้ลงไว้ในรายการ = write (เครื่องมือใหม่ปลอดภัยไว้ก่อน)
 *
 *   แอประดับ "อ่าน + ร่าง" ใช้ได้ read + draft · "อ่านอย่างเดียว" ใช้ได้ read · "เต็ม" ทุกอย่าง (แล้วแต่ระดับ/สิทธิ์ของคน) · "ปิด" ไม่ได้เลย
 *   ตัดสินที่ runTool (lib/mcp/erp-tools-server) ก่อนเรียกเครื่องมือ — AI ข้ามไม่ได้
 *
 * เพิ่มเครื่องมือใหม่: ถ้าแค่อ่าน → ใส่ annotations.readOnlyHint: true · ถ้าเป็นร่างที่ต้องมีคนตรวจ → เพิ่มใน DRAFT_TOOLS พร้อมเหตุผล
 *   (ไม่ทำอะไร = นับเป็น write → แอปที่ถูกจำกัดใช้ไม่ได้ ซึ่งปลอดภัย) · เอกสาร docs/mcp-client-testing.md
 */
import type { AiConnectClientPolicy } from "@/lib/ai-connect";

export type ToolAccess = "read" | "draft" | "write";
type ToolLike = { name: string; annotations?: { readOnlyHint?: boolean } };

/** เครื่องมือที่ "บันทึกแต่ยังไม่มีผลจริง" — แอประดับอ่าน + ร่างใช้ได้ (เหตุผลภาษาคน แสดงในหน้าตั้งค่าได้) */
export const DRAFT_TOOLS: Record<string, string> = {
  save_product_text: "รายละเอียดสินค้า — แอปที่ถูกจำกัดบันทึกเป็นร่างให้หัวหน้าตรวจ",
  save_product_fields: "ช่องสินค้า/ราคา SKU — แอปที่ถูกจำกัดบันทึกเป็นร่างให้หัวหน้าตรวจ",
  create_product_draft: "สินค้าใหม่ — แอปที่ถูกจำกัดสร้างเป็นร่างรออนุมัติ",
  prepare_listing: "เตรียมร่างลงร้านใน ERP — ยังไม่ส่งขึ้นร้าน",
  edit_listing_draft: "แก้ร่างลงร้านใน ERP — ไม่ส่งขึ้นร้าน",
  save_quotation_draft: "ร่างใบเสนอราคา — คนส่งเองใน ERP",
  save_po_draft: "ร่างใบสั่งซื้อ — คนสั่งเองใน ERP",
  bom_draft: "ขอแก้สูตรผลิต — เข้าคิวรอผู้จัดการอนุมัติ ไม่แก้สูตรจริง",
  remember: "ความจำของผู้ช่วย — ยืนยันก่อน + ย้อนได้",
  forget: "ความจำของผู้ช่วย — ยืนยันก่อน + ย้อนได้",
  send_to_me: "ส่งลิงก์/ข้อความเข้าไลน์หรือกระดิ่งของตัวเอง",
  system_map_edit: "วาดผังวางแผนระบบ — กระดานวางแผน ไม่แตะข้อมูลธุรกิจ · ย้อนได้ทุกครั้ง (ทำเป็นงานจริง = system_map_make_task ยังเป็นเขียนจริง)",
  stuff_item: "ของของฉัน — ของส่วนตัวของผู้ใช้เอง ไม่แตะข้อมูลธุรกิจ · ย้อนได้ทุกครั้ง",
  stuff_box: "ของของฉัน — กล่อง/ชั้นของผู้ใช้เอง ไม่แตะข้อมูลธุรกิจ · ย้อนได้ทุกครั้ง",
  stuff_status: "ของของฉัน — สถานะที่ผู้ใช้ตั้งเอง ไม่แตะข้อมูลธุรกิจ · ย้อนได้ทุกครั้ง",
  undo_last: "ย้อนเมื่อกี้ — แอปที่ถูกจำกัดย้อนได้แค่งานร่าง/ความจำของตัวเอง (UNDO_ACTIONS_LIMITED)",
};

/** บางเครื่องมือมีหลาย op — op เหล่านี้เป็นแค่การดู */
export const READ_OPS: Record<string, readonly string[]> = {
  manage_product_images: ["list"],
  listed_stock: ["view"],
  bom_draft: ["view", "search"],
};

/** undo_last ของแอปที่ไม่ใช่ "เต็ม" ย้อนได้เฉพาะงานพวกนี้ (ร่าง · ความจำ) — ห้ามไปย้อนงานจริงที่แอปอื่นทำ (เช่นปิดขายสินค้าที่ Claude ส่ง) */
export const UNDO_ACTIONS_LIMITED: readonly string[] = [
  "ai_draft.create", "ai_connect.remember", "ai_connect.forget", "ai_connect.listing_prepare", "ai_connect.doc_create", "ai_connect.doc_edit",
  "ai_connect.system_map", "ai_connect.stuff",
];

/** เครื่องมือนี้ (กับ args นี้) เป็นการอ่าน / ร่าง / เขียนจริง */
export function toolAccess(def: ToolLike | null | undefined, args: Record<string, unknown> = {}): ToolAccess {
  if (!def) return "write";
  const op = typeof args.op === "string" ? args.op.trim() : "";
  if (op && READ_OPS[def.name]?.includes(op)) return "read";
  if (def.name in DRAFT_TOOLS) return "draft";
  if (def.annotations?.readOnlyHint === true) return "read";
  return "write";
}

/** แอประดับนี้ใช้งานแบบนี้ได้ไหม */
export function policyAllows(policy: AiConnectClientPolicy, access: ToolAccess): boolean {
  if (policy === "full") return true;
  if (policy === "off") return false;
  if (access === "read") return true;
  return policy === "draft" && access === "draft";
}

/** แอดมินปิดเครื่องมือนี้รายตัวไหม (settings.disabledTools · ห้ามปิด whoami — normalizeDisabledTools ตัดทิ้งให้แล้ว แต่กันซ้ำที่นี่ด้วย) */
export function isToolDisabled(name: string, disabled: readonly string[] | null | undefined): boolean {
  return !!disabled?.length && name !== "whoami" && disabled.includes(name);
}

/** รายการเครื่องมือที่ประกาศใน tools/list — ตัดตัวที่แอดมินปิดออก (ปิดไว้ = AI ไม่เห็น ไม่ต้องลองเรียก) */
export function visibleTools<T extends object>(tools: readonly T[], disabled: readonly string[] | null | undefined): T[] {
  if (!disabled?.length) return [...tools];
  return tools.filter((t) => !isToolDisabled(String((t as { name?: unknown }).name ?? ""), disabled));
}

/** รายชื่อเครื่องมือที่แอประดับนี้ใช้ไม่ได้ (op ที่อ่านได้ยังใช้ได้ — นับเครื่องมือเป็น "ใช้ได้บางส่วน") — ไว้โชว์ในหน้าตั้งค่า/whoami */
export function blockedTools(tools: readonly ToolLike[], policy: AiConnectClientPolicy): { name: string; partial: boolean }[] {
  if (policy === "full") return [];
  return tools
    .filter((t) => !policyAllows(policy, toolAccess(t)))
    .map((t) => ({ name: t.name, partial: !!READ_OPS[t.name]?.length && policy !== "off" }));
}
