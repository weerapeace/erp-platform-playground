/**
 * ✂️ LINE แจ้งพนักงาน: ลูกค้าขอรหัสใหม่ (/lay/<slug>) — server only
 *   ตั้งกลุ่ม "ลูกค้าวางแบบบนผ้า" ที่ /admin/line → ส่งเข้ากลุ่ม (บอทตามที่เลือกให้กลุ่ม)
 *   ไม่ตั้ง → ส่งส่วนตัวให้คนที่ได้กระดิ่งและผูก LINE แล้ว ผ่านไลน์บริษัทก่อน ไม่ได้ค่อยใช้บอทหลัก (โควตาแยกกัน)
 *   ปิดได้ที่สวิตช์ lay_renew
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { MAIN_BOT, lineBot, linePush, linePushRaw, loadLineConfig, type LineConfig, type LineMessage } from "@/lib/line-send";
import { lineCard } from "@/lib/line-flex-msg";
import { lineEventEnabled } from "@/lib/line-registry";
import { boardLink } from "@/lib/board-notify";
import { resolveRecipients } from "@/lib/programs-server";

type Admin = ReturnType<typeof supabaseAdmin>;
const MAX_DM = 5;

/** บอทที่ลองส่งหาคน ตามลำดับ: ไลน์บริษัท → บอทหลัก (ไม่มีโทเคน/ซ้ำ = ข้าม) */
export function dmTokens(cfg: LineConfig): string[] {
  const company = typeof cfg.company_bot === "string" ? cfg.company_bot : "";
  return [...new Set([company, MAIN_BOT].map((k) => (k ? lineBot(cfg, k)?.token ?? "" : "")).filter(Boolean))];
}

export const renewMessage = (label: string, link: string): LineMessage => lineCard({
  title: "ลูกค้าขอรหัสใหม่", body: `${label}\nวางแบบบนผ้า — กดออกรหัสใหม่แล้วส่งให้ลูกค้า`, alt: `ลูกค้าขอรหัสใหม่ · ${label}`.slice(0, 300),
  color: "#b3202f", link, t: { open: "ออกรหัสใหม่", copy: "คัดลอก" },
});

/** คืนจำนวนที่ส่งถึง · LINE ล้มไม่กระทบคำขอ */
export async function pushRenewLine(admin: Admin, link: { id: string; label: string }, bellUserIds: string[]): Promise<number> {
  try {
    const cfg = await loadLineConfig(admin);
    if (!lineEventEnabled(cfg.disabled_events, "lay_renew")) return 0;
    const messages = [renewMessage(link.label, boardLink(`/master/fabric-lay?tab=customers&open=${link.id}`))];
    const group = cfg.groups?.lay_customer;
    if (group) return (await linePush(cfg, { to: group, slot: "lay_customer", messages })).ok ? 1 : 0;
    const to = [...new Set((await resolveRecipients(admin, bellUserIds, [])).map((p) => p.line).filter((x): x is string => !!x))].slice(0, MAX_DM);
    const sent = await Promise.all(to.map(async (uid) => {
      for (const token of dmTokens(cfg)) if ((await linePushRaw(token, uid, messages)).ok) return true;
      return false;
    }));
    return sent.filter(Boolean).length;
  } catch (e) { console.error("[fabric-lay] renew line", e instanceof Error ? e.message : e); return 0; }
}
