/**
 * ห้องแชทรวม — ตอบอัตโนมัติตามคีย์เวิร์ด (server เท่านั้น · เรียกจาก lib/chat/store ingestInbound หลังบันทึกข้อความลูกค้า)
 *   กติกา (ทดลอง/เปิดจริง · นอกเวลาทำการ · คำที่จับ · ห้องเดิมไม่ตอบรัว) = lib/chat/rules autoReplyDecision · ค่าตั้ง = หน้าตั้งค่าแชท
 *   ทดลอง  = บันทึกข้อความระบบในห้อง "บอทจะตอบ…" ไม่ส่งถึงลูกค้า
 *   เปิดจริง = ส่งผ่านตัวต่อช่องทางเดิม (LINE ลูกค้าเพิ่งทัก = ตอบฟรีด้วยโทเคนตอบกลับ) + บันทึกในห้อง (ผู้ส่ง "ตอบอัตโนมัติ")
 *   บอทตอบแล้ว ห้องยังนับว่า "รอคำตอบ" (ให้พนักงานดูต่อ) · ส่งแล้วดึงกลับไม่ได้ → ค่าเริ่ม = ปิด · เปิดจริงต้องตั้งเองในหน้าตั้งค่า
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { autoReplyDecision, renderQuickReply } from "./rules";
import { chatAdapter } from "./registry";
import { loadChatSettings } from "./settings";
import type { ConvServerRow } from "./store";
import type { ChatInbound } from "./types";

type Admin = ReturnType<typeof supabaseAdmin>;

export const AUTO_REPLY_SENDER = "ตอบอัตโนมัติ";

export async function runAutoReply(admin: Admin, conv: ConvServerRow, ev: ChatInbound): Promise<void> {
  const settings = await loadChatSettings(admin);
  const meta = (conv.meta ?? {}) as Record<string, unknown>;
  const d = autoReplyDecision(settings.auto_reply,
    { text: ev.text, sentAt: ev.sentAt, channel: ev.channel, brandId: conv.brand_id },
    typeof meta.auto_reply_at === "string" ? meta.auto_reply_at : null);
  if (!d.act) return;

  const text = renderQuickReply(d.rule.reply, { customer: conv.customer_name });
  const at = new Date().toISOString();
  if (d.trial) {
    await admin.from("chat_messages").insert({
      conversation_id: conv.id, direction: "out", sender_type: "system", send_status: "sent", send_via: "auto_trial",
      text: `ทดลองตอบอัตโนมัติ (ยังไม่ส่งถึงลูกค้า) · คำว่า "${d.rule.keywords.join(", ")}" → ${text}`.slice(0, 1500),
      sent_by_name: AUTO_REPLY_SENDER, sent_at: at,
    });
  } else {
    const adapter = chatAdapter(conv.channel);
    if (!adapter) return;
    const r = await adapter.send(admin, conv, { text }, { origin: "" });
    await admin.from("chat_messages").insert({
      conversation_id: conv.id, direction: "out", sender_type: "staff", text,
      external_message_id: r.externalId ?? null, sent_by_name: AUTO_REPLY_SENDER, sent_at: at,
      send_status: r.ok ? "sent" : "failed", send_error: r.ok ? null : r.error, send_via: r.ok ? `auto_${r.via ?? "api"}` : "auto",
    });
  }
  await admin.from("chat_conversations").update({ meta: { ...meta, auto_reply_at: at, auto_reply_rule: d.rule.id } }).eq("id", conv.id);
}
