/**
 * 📡 "กระดานเปลี่ยน" สด — ผู้ช่วย (Claude / ChatGPT) แก้กระดานจากแชต → แท็บ ERP ของผู้ใช้โหลดกระดานนั้นใหม่ทันที
 *   ส่ง = เซิร์ฟเวอร์ (lib/system-plan-server broadcastBoardChanged) ห้อง private screen:<user> ตัวเดียวกับ "เปิดหน้าบนจอ" (lib/screen-open)
 *   รับ = components/screen-open-listener (ทุกหน้า) → window event BOARD_CHANGED_DOM → components/flowchart-board (ถ้าเปิดกระดานนั้นอยู่)
 *   ไฟล์นี้ต้องเล็ก (ตัวฟังอยู่ในทุกหน้า) — ห้าม import ของหนัก
 */
export const BOARD_CHANGED_EVENT = "board";
export const BOARD_CHANGED_DOM = "erp:board-changed";
export type BoardChangedPayload = { entity_type: string; entity_id: string; rev: number; changed: string[]; by: string; at: number };
