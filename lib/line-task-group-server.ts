/**
 * ถามงานในกลุ่มไลน์ (เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1, 2, 3) — docs/line-task-view.md หัวข้อ "ถามในกลุ่ม"
 *
 * คนในกลุ่มงาน Creative พิมพ์ "เหลืองานอะไรบ้าง" → บอทตอบการ์ดยอดรวมของทีม + ปุ่มเปิดหน้าเล็ก (LIFF /a?me=tasks&tab=team)
 *   - ข้อ 2: ตอบเฉพาะคำถามเรื่องงาน (isTaskGroupAsk) แชตอื่นในกลุ่มบอทเงียบ
 *   - ข้อ 3: เฉพาะกลุ่มงาน Creative ที่ตั้งไว้ (line_config.groups.creative) + บอทที่ดูแลกลุ่มนั้น (webhook เช็ก)
 *   - การ์ดในกลุ่มมีแค่ตัวเลข ไม่มีชื่องาน/ชื่อคน · กดลิงก์แล้วไลน์ยืนยันตัว → เห็นตามสิทธิ์ของคนที่กด (lib/line-task-view-server)
 *   - ตอบด้วย reply (ฟรี ไม่กินโควตา) · ข้อความที่ LINE ส่งซ้ำ (redelivery) ไม่ตอบซ้ำ · ถามพร้อมกันหลายคนตอบครั้งเดียว
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { lineReplyMessages } from "@/lib/line-intake";
import { isTaskGroupAsk, taskLiffLink, teamTaskCard } from "@/lib/line-task-view";
import { loadTeamTaskCounts } from "@/lib/line-task-view-server";

type Admin = ReturnType<typeof supabaseAdmin>;

export type TaskAskEvent = {
  type?: string;
  replyToken?: string;
  source?: { type?: string; groupId?: string; userId?: string };
  message?: { type?: string; text?: string };
  deliveryContext?: { isRedelivery?: boolean };
};

/** ข้อความถามงานในกลุ่มงาน Creative (ไม่ใช่กลุ่มอื่น · ไม่ใช่ข้อความส่งซ้ำ) — ตอบแค่ข้อความแรกของรอบ */
export function pickTaskGroupAsks(creativeGroupId: string | null | undefined, events: unknown[]): TaskAskEvent[] {
  if (!creativeGroupId) return [];
  return (events as TaskAskEvent[]).filter((e) =>
    e?.type === "message" && e.message?.type === "text" && !!e.replyToken &&
    e.source?.type === "group" && e.source.groupId === creativeGroupId &&
    !e.deliveryContext?.isRedelivery && isTaskGroupAsk(e.message.text),
  ).slice(0, 1);
}

export async function handleTaskGroupAsks(admin: Admin, botToken: string, events: TaskAskEvent[]): Promise<void> {
  if (!events.length || !botToken) return;
  const counts = await loadTeamTaskCounts(admin);
  const card = teamTaskCard(counts, taskLiffLink(null, "team"));
  for (const e of events) await lineReplyMessages(botToken, e.replyToken, [card]);
}
