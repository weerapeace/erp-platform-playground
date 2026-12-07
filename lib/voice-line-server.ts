/**
 * ผู้ช่วยสั่งงานผ่าน LINE (server) — แชต 1:1 กับบอทบริษัท "ISG Trading" → สมองตัวเดียวกับปุ่มไมค์ → ตอบกลับในแชต
 * เจ้าของเลือก 2026-11-29: แบบ A + ข้อ 1 (ข้อความเสียง) · 2 (ลิงก์เปิดเบราว์เซอร์หลัก) · 3 (กำลังพิมพ์…) · คู่มือ docs/voice-assistant.md
 *
 * ใครใช้ได้ (เช็กสดทุกข้อความ):
 *   - คนไลน์ที่ผูกกับบัญชี ERP ที่ยังใช้งาน: บัญชีที่ผูกเองที่ /account/line (user_profiles.line_user_id) หรือพนักงานที่ผูกบัตร QR
 *     แล้ว HR ยืนยัน + มีบัญชี ERP (user_profiles.employee_id)
 *   - ศูนย์ AI ให้ใช้ "ผู้ช่วยเสียง" (ใครใช้ได้ · เปิดอยู่ · ไม่เกินงบ) + หน้าตั้งค่าเปิดช่องทาง LINE
 *   - สิทธิ์ = เท่าบัญชี ERP นั้นทุกอย่าง (rpc erp_permissions_of_user) · ลูกค้า/คนไม่รู้จัก/ถูกระงับ = ไม่เข้าผู้ช่วย (ทางเดิม)
 * ไม่บันทึกอะไรในแชต — งานที่บันทึก = ลิงก์ ?va=<โทเคน> เปิดฟอร์ม/ตัวช่วยเดิมพร้อมค่า (lib/voice-link-token) คนกดบันทึกใน ERP
 * ตอบด้วย reply token (ฟรี ไม่กินโควตา) · ไม่ push เอง · ทุกคำสั่งลง audit voice_command (channel line)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { openAiKey } from "@/lib/ai-caption";
import { appBaseUrl } from "@/lib/app-url";
import { postIntentLabel } from "@/lib/voice-post";
import { writeAudit } from "@/lib/audit";
import { addMemory } from "@/lib/assistant-memory-server";
import { NO_TEAM_PERMS } from "@/lib/assistant-memory";
import { aiAvailable } from "@/lib/paid-services-server";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { loadUserAccess, type CanFn } from "@/lib/menu-pages-server";
import { globalSearch } from "@/lib/global-search-server";
import { loadListingContext } from "@/lib/product-listing-context";
import { suggestTagsForNewItemFromDb } from "@/lib/tag-suggest-server";
import { loadTaskInbox } from "@/lib/task-inbox-server";
import { dueLabel, overdueDays, todayBkk } from "@/lib/task-inbox";
import { taskLiffLink } from "@/lib/line-task-view";
import { fetchLineAudio, lineReplyMessages, lineShowLoading } from "@/lib/line-intake";
import type { LineIdentity } from "@/lib/line-identity";
import { lineErpUser, type LineErpUser } from "@/lib/line-erp-user-server";
export { lineErpUser } from "@/lib/line-erp-user-server";
import { loadVoiceSettings, transcribeVoiceAudio, voiceAllowedForUser } from "@/lib/voice-assistant-server";
import { isVoiceGateError, runVoiceCommand } from "@/lib/voice-assistant-brain-server";
import { signVoiceLink, type VoiceLinkPayload } from "@/lib/voice-link-token";
import { matchShop, shopInfoFromContext, type ShopContextLike, type VoiceShopInfo } from "@/lib/voice-shop-info";
import {
  cleanChoices, cleanHistory, matchChoiceLocally, VOICE_COMMAND_INFO, VOICE_COMMANDS, VOICE_LIMITS, voiceLineCommandOn, voiceLineOf,
  type VoiceAction, type VoiceChoice, type VoiceReply, type VoiceSettings, type VoiceSkuDraft, type VoiceTurn,
} from "@/lib/voice-assistant";
import {
  cardMsg, erpUrl, heardLine, isHelpText, isResetText, isVoicePostback, listMsg, parseVoicePostback, quickReply, sessionExpired, shopStatusCard,
  textMsg, VOICE_PICK_SKIP, withVoiceToken, type LineButton, type LineMsg,
} from "@/lib/voice-line";

type Admin = ReturnType<typeof supabaseAdmin>;
type ParentAction = Extract<VoiceAction, "product_detail" | "list_all_shops" | "shop_status" | "copy_to_shop">;
type Pending =
  | { kind: "tag"; sku: VoiceSkuDraft; choices: VoiceChoice[] }
  | { kind: "parent"; action: ParentAction; target?: string; choices: VoiceChoice[] }
  | { kind: "remember"; text: string; choices: VoiceChoice[] };
type Session = { turns: VoiceTurn[]; pending: Pending | null };
type Out = { messages: LineMsg[]; say: string; pending: Pending | null };
export type VoiceLineUser = LineErpUser;
type Ctx = { admin: Admin; base: string; user: VoiceLineUser; can: CanFn; settings: VoiceSettings; dry: boolean; lineUserId: string | null };

const RECORD_SKIP = new Set(["page", "guide", "command"]);
const REMEMBER_YES: VoiceChoice = { id: "remember:yes", label: "ใช่ จำไว้" };
const ASSISTANT_PAGE = "/account/assistant";
const PARENT_ACTIONS: ParentAction[] = ["product_detail", "list_all_shops", "shop_status", "copy_to_shop"];
const SKU_PAGE = "/master/skus";
const PARENT_PAGE = "/master/parent-skus";
const PLATFORM_PAGE = "/master/platform-listing";
const FIELD_LABEL: Record<string, string> = { code: "รหัส", name_th: "ชื่อ", color: "สี", standard_price: "ราคาซื้อ", rmb_cost: "ราคาหยวน" };

const t = (v: unknown) => String(v ?? "").trim();
const say = (text: string, pending: Pending | null = null, quick?: LineMsg): Out => ({ messages: [textMsg(text, quick)], say: text, pending });

/* ─────────── ใครคนนี้ในระบบ ─────────── */


/* ─────────── ความจำบทสนทนา (10 นาที) ─────────── */

async function loadSession(admin: Admin, lineUserId: string): Promise<Session> {
  const { data } = await admin.from("voice_line_sessions").select("turns, pending, updated_at").eq("line_user_id", lineUserId).maybeSingle();
  const r = data as { turns?: unknown; pending?: Pending | null; updated_at?: string } | null;
  if (!r || sessionExpired(r.updated_at)) return { turns: [], pending: null };
  const p = r.pending;
  const pending = p && (p.kind === "tag" || p.kind === "parent" || p.kind === "remember") && Array.isArray(p.choices) ? { ...p, choices: cleanChoices(p.choices) } as Pending : null;
  return { turns: cleanHistory(r.turns), pending };
}
async function saveSession(admin: Admin, lineUserId: string, userId: string, s: Session): Promise<void> {
  await admin.from("voice_line_sessions").upsert({
    line_user_id: lineUserId, user_id: userId, turns: s.turns.slice(-VOICE_LIMITS.historyTurns), pending: s.pending, updated_at: new Date().toISOString(),
  }, { onConflict: "line_user_id" });
}

/* ─────────── งานต่อหลัง AI ตอบ (ฝั่งเซิร์ฟเวอร์ · กฎเดียวกับปุ่มไมค์) ─────────── */

const link = (ctx: Ctx, href: string) => erpUrl(ctx.base, href);
const tokenLink = (ctx: Ctx, href: string, payload: VoiceLinkPayload) => link(ctx, withVoiceToken(href, signVoiceLink(ctx.user.userId, payload)));

async function openRecord(ctx: Ctx, query: string, said: string): Promise<Out> {
  const hits = (await globalSearch(query, ctx.can, null)).filter((h) => !RECORD_SKIP.has(h.entity_type) && h.link_url).slice(0, 6);
  if (!hits.length) return say(`ไม่เจอ "${query}" ลองพิมพ์เลขเอกสารหรือชื่อให้ชัดขึ้นครับ`);
  if (hits.length === 1) {
    const h = hits[0];
    return { messages: [cardMsg({ title: h.label, sub: h.sublabel, buttons: [{ label: "เปิดใน ERP", uri: link(ctx, h.link_url), primary: true }] })], say: said || `เจอ ${h.label}`, pending: null };
  }
  const text = `เจอ ${hits.length} รายการ แตะรายการที่ต้องการครับ`;
  return { messages: [listMsg({ title: text, items: hits.map((h) => ({ label: h.label, sub: h.sublabel, uri: link(ctx, h.link_url) })) })], say: text, pending: null };
}

// ค้นสินค้าแม่ = ของกลาง lib/parent-sku-search-server (ใช้ร่วมกับประตู Claude/Codex)
async function searchParents(ctx: Ctx, query: string): Promise<VoiceChoice[]> {
  const rows = await searchParentSkus(ctx.admin, query, 6);
  return rows.map((r) => ({ id: String(r.id), label: [r.code, r.name_th || r.name_en].filter(Boolean).join(" · ").slice(0, 80) }));
}

async function findParents(ctx: Ctx, query: string, action: ParentAction, target?: string): Promise<Out> {
  if (!ctx.can("products.view")) return say("บัญชีนี้ยังไม่มีสิทธิ์ดูสินค้า ขอสิทธิ์จากผู้ดูแลก่อนครับ");
  const list = await searchParents(ctx, query);
  if (!list.length) return say(`ไม่เจอสินค้า "${query}" ลองพิมพ์รหัสหรือชื่อให้ชัดขึ้นครับ`);
  if (list.length === 1) return onParent(ctx, list[0], action, target);
  return say(`เจอ ${list.length} ตัว เลือกตัวที่ต้องการครับ`, { kind: "parent", action, target, choices: list }, quickReply(list, "ยกเลิก"));
}

async function onParent(ctx: Ctx, p: VoiceChoice, action: ParentAction, target?: string): Promise<Out> {
  if (action === "product_detail") {
    const text = `เปิด ${p.label} ที่ตัวช่วยเขียนรายละเอียดได้เลยครับ`;
    return { messages: [cardMsg({ title: `ทำรายละเอียด ${p.label}`, note: "เปิดหน้าสินค้าแม่ + ตัวช่วยแทรกขั้นจุดเด่น (AI ดูรูป) · คนกดบันทึกเอง",
      buttons: [{ label: "เปิดตัวช่วยเขียนรายละเอียด", uri: link(ctx, `${PARENT_PAGE}?open=${encodeURIComponent(p.id)}&insert=ai`), primary: true }] })], say: text, pending: null };
  }
  if (!ctx.can("products.platforms.view")) return say("บัญชีนี้ยังไม่มีสิทธิ์ดูการลงสินค้าบนแพลตฟอร์ม ขอสิทธิ์จากผู้ดูแลก่อนครับ");
  const lc = await loadListingContext(ctx.admin, p.id);
  const info: VoiceShopInfo = shopInfoFromContext(p.id, lc as unknown as ShopContextLike, { code: p.label.split(" · ")[0] ?? "", name: p.label.split(" · ")[1] ?? null });
  const who = info.parent.code || p.label;
  const names = (l: { name: string }[]) => l.map((x) => x.name).join(", ");
  const shopsLink = (codes: string[], source?: Extract<VoiceLinkPayload, { k: "shops" }>["source"]) =>
    tokenLink(ctx, PLATFORM_PAGE, { k: "shops", parent: info.parent, codes, ...(source ? { source } : {}) });
  const tabLink = link(ctx, `${PARENT_PAGE}?open=${encodeURIComponent(p.id)}`);

  if (action === "shop_status") {
    const text = info.listed.length
      ? `${who} ลงแล้ว ${info.listed.length} ร้าน${info.notListed.length ? ` ยังไม่ลง ${names(info.notListed)}` : " ครบทุกร้านที่เชื่อมแล้ว"} ครับ`
      : `${who} ยังไม่ได้ลงร้านไหนเลยครับ`;
    const buttons: LineButton[] = info.addable.length
      ? [{ label: "ลงร้านที่เหลือ (เปิด ERP)", uri: shopsLink(info.addable.map((x) => x.code)), primary: true }, { label: "เปิดแท็บแพลตฟอร์ม", uri: tabLink }]
      : [{ label: "เปิดแท็บแพลตฟอร์ม", uri: tabLink }];
    return { messages: [shopStatusCard(info, buttons)], say: text, pending: null };
  }
  if (action === "list_all_shops") {
    if (!info.addable.length) return say(info.notListed.length ? `ร้านที่ยังไม่ลง (${names(info.notListed)}) ยังลงผ่านระบบไม่ได้ ต้องลงที่หลังร้านครับ` : `${who} ลงครบทุกร้านที่เชื่อมแล้วครับ`);
    const text = `เตรียมลง ${who} ที่ ${names(info.addable)} แตะปุ่มเพื่อเปิดตัวช่วยลงสินค้า แล้วตรวจและกดลงเองครับ`;
    return { messages: [cardMsg({ title: `ลงสินค้า ${who}`, sub: info.parent.name, rows: info.addable.map((x) => [x.name, "จะติ๊กไว้ให้"] as [string, string]),
      buttons: [{ label: "เปิดตัวช่วยลงสินค้า", uri: shopsLink(info.addable.map((x) => x.code)), primary: true }] })], say: text, pending: null };
  }
  // copy_to_shop: ต้นแบบ = ร้านแรกที่ลงแล้วและมีรายการบนร้าน
  const src = info.listed.find((x) => x.listingId);
  if (!src?.listingId) return say(`${who} ยังไม่มีร้านไหนที่ใช้เป็นต้นแบบได้ ลองสั่ง "ลงสินค้าทุกร้าน" แทนครับ`);
  const dest = target ? matchShop(target, info.addable) : null;
  if (target && !dest) return say(`ร้าน "${target}" ยังไม่เชื่อม หรือ ${who} ลงไว้แล้ว / ระบบยังลงให้ไม่ได้ครับ`);
  const codes = dest ? [dest.code] : info.addable.map((x) => x.code);
  if (!codes.length) return say(`${who} ลงครบทุกร้านที่ระบบลงให้ได้แล้วครับ`);
  const destName = dest ? dest.name : names(info.addable);
  const text = `ใช้รายการบน ${src.name} เป็นต้นแบบ ลงไป ${destName} — แตะปุ่มเพื่อตรวจและกดลงเองครับ`;
  return { messages: [cardMsg({ title: `ก๊อป ${who} ไปร้านอื่น`, rows: [["ต้นแบบ", src.name], ["ปลายทาง", destName]],
    buttons: [{ label: "เปิดตัวช่วยลงสินค้า", uri: shopsLink(codes, { listing_id: src.listingId, platform_code: src.code, platform_name: src.name }), primary: true }] })], say: text, pending: null };
}

function skuCard(ctx: Ctx, sku: VoiceSkuDraft, tag: VoiceChoice | null): Out {
  const rows = (Object.entries(sku) as [string, unknown][]).filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => [FIELD_LABEL[k] ?? k, k.includes("price") || k === "rmb_cost" ? `${Number(v).toLocaleString("th-TH")}` : String(v)] as [string, string]);
  if (tag) rows.splice(1, 0, ["ประเภท", tag.label]);
  const text = tag ? `เตรียม SKU ใหม่ (${tag.label}) ให้แล้ว แตะปุ่มเพื่อตรวจและบันทึกใน ERP ครับ` : "เตรียม SKU ใหม่ให้แล้ว แตะปุ่มเพื่อเลือกประเภทและบันทึกใน ERP ครับ";
  return { messages: [cardMsg({ title: "ร่าง SKU ใหม่ (ยังไม่บันทึก)", rows, note: "ระบบไม่บันทึกจากแชต — ตรวจในฟอร์มแล้วกดบันทึกเอง",
    buttons: [{ label: "เปิดฟอร์มเพื่อตรวจและบันทึก", uri: tokenLink(ctx, SKU_PAGE, { k: "sku", sku, tagId: tag?.id ?? null }), primary: true }] })], say: text, pending: null };
}

async function offerCategories(ctx: Ctx, sku: VoiceSkuDraft, said: string): Promise<Out> {
  try {
    const list = (await suggestTagsForNewItemFromDb(ctx.admin, { code: sku.code ?? "", name: sku.name_th ?? "" }))
      .slice(0, 5).map((s) => ({ id: String(s.tagId), label: String(s.name) }));
    if (list.length) return say(`${said ? `${said} ` : ""}ประเภทสินค้าอะไรครับ?`.trim(), { kind: "tag", sku, choices: list }, quickReply(list, "ไม่แน่ใจ (เลือกในฟอร์ม)"));
  } catch { /* เดาไม่ได้ = ให้เลือกในฟอร์ม */ }
  return skuCard(ctx, sku, null);
}

function createNewCard(ctx: Ctx, page: { label: string; href: string }, values: Record<string, string>): Out {
  const rows = Object.entries(values).map(([k, v]) => [k, v] as [string, string]);
  const text = `เตรียมฟอร์ม "${page.label}" ให้แล้ว แตะปุ่มเพื่อตรวจและบันทึกใน ERP ครับ`;
  return { messages: [cardMsg({ title: `เพิ่มใหม่: ${page.label}`, rows, note: rows.length ? "ค่าจะถูกกรอกลงช่องที่ชื่อตรงกัน · ช่องที่จับไม่ได้กรอกเองในฟอร์ม" : null,
    buttons: [{ label: "เปิดฟอร์มที่กรอกไว้", uri: tokenLink(ctx, page.href.split("?")[0], { k: "new", href: page.href, values }), primary: true }] })], say: text, pending: null };
}

/** "เหลืองานอะไร" → การ์ดสรุป + รายการงานด่วน (แตะ = หน้าเล็กงานของฉัน · ล็อกอินด้วยไลน์) — ตัวโหลดเดียวกับแท็บ Task ในศูนย์แจ้งเตือน */
async function myTasks(ctx: Ctx, said: string): Promise<Out> {
  if (!ctx.can("tasks.view")) return say("บัญชีนี้ยังไม่มีสิทธิ์ดูงาน Task ขอสิทธิ์จากผู้ดูแลก่อนครับ");
  const r = await loadTaskInbox(ctx.admin, ctx.user.userId, ctx.can("tasks.approve"));
  if ("error" in r) return say("โหลดงานไม่สำเร็จ ลองใหม่อีกครั้งครับ");
  const today = todayBkk();
  const all = [...r.data.review, ...r.data.revision, ...r.data.assigned];
  const overdue = all.filter((x) => (overdueDays(x.due_date, today) ?? -1) > 0).length;
  if (!all.length) return { messages: [cardMsg({ title: "ไม่มีงานค้างครับ", sub: "ไม่มีงานรอคุณตรวจ ต้องแก้ หรือมอบให้คุณ", buttons: [{ label: "เปิดงานของฉัน", uri: taskLiffLink() }] })], say: "ไม่มีงานค้างครับ", pending: null };
  const head = `รอคุณตรวจ ${r.data.review.length} · ต้องแก้ ${r.data.revision.length} · มอบให้คุณ ${r.data.assigned.length} · เกินกำหนด ${overdue}`;
  const items = all.slice(0, 5).map((x) => ({
    label: `${x.task_no ? `${x.task_no} · ` : ""}${x.title}`,
    sub: [r.data.review.includes(x) ? "รอคุณตรวจ" : r.data.revision.includes(x) ? "ต้องแก้" : "มอบให้คุณ", dueLabel(x.due_date, today).text].join(" · "),
    uri: taskLiffLink(x.id),
  }));
  return { messages: [listMsg({ title: `งานของคุณ (${all.length}) — ${head}`, items, footer: { label: "เปิดงานทั้งหมด", uri: taskLiffLink(), primary: true }, alt: `งานของคุณ ${all.length} งาน` })], say: said || `มีงาน ${all.length} งาน ${head}`, pending: null };
}

/** คำตอบจากสมอง → ข้อความ LINE */
async function followUp(ctx: Ctx, r: VoiceReply, pending: Pending | null): Promise<Out> {
  if ((r.action === "open_page" || r.action === "cross_check") && r.page) {
    return { messages: [cardMsg({ title: r.page.label, sub: r.say, buttons: [{ label: "เปิดหน้านี้", uri: link(ctx, r.page.href), primary: true }] })], say: r.say, pending: null };
  }
  if (r.action === "my_tasks") return myTasks(ctx, r.say);
  // สั่งโพสต์ FB/IG = ลิงก์เปิดป๊อปยืนยันในเว็บ (ติ๊กแพลตฟอร์ม/เวลาไว้) · ไม่โพสต์จากแชตเด็ดขาด — lib/voice-post
  if (r.action === "post_social" && r.posts?.length) {
    const intent = postIntentLabel({ platforms: r.platforms ?? [], at: r.when ?? null });
    if (r.posts.length === 1) {
      const p = r.posts[0];
      return { messages: [cardMsg({ title: `โพสต์: ${p.label}`, rows: [["ลงที่", intent], ["สถานะ", p.sub]], note: "ระบบไม่โพสต์จากแชต — แตะปุ่ม ตรวจรูป/แคปชั่น แล้วกดโพสต์หรือตั้งคิวเองในเว็บ",
        buttons: [{ label: "เปิดหน้ายืนยันโพสต์", uri: link(ctx, p.href), primary: true }] })], say: r.say, pending: null };
    }
    return { messages: [listMsg({ title: `เลือกคอนเทนต์ที่จะโพสต์ (${intent})`, items: r.posts.map((p) => ({ label: p.label, sub: p.sub, uri: link(ctx, p.href) })), alt: r.say })], say: r.say, pending: null };
  }
  if (r.action === "open_record" && r.query) return openRecord(ctx, r.query, r.say);
  if (r.action === "add_sku") return offerCategories(ctx, r.sku ?? {}, "");
  if (PARENT_ACTIONS.includes(r.action as ParentAction) && r.query) return findParents(ctx, r.query, r.action as ParentAction, r.target);
  if (r.action === "create_new" && r.page) return createNewCard(ctx, r.page, r.values ?? {});
  // จำไว้ = ถามยืนยันก่อน (ปุ่มด่วน) แล้วค่อยจด · ความจำกลาง lib/assistant-memory-server
  if (r.action === "remember" && r.query) return say(`จะจำว่า "${r.query}" ใช่ไหมครับ`, { kind: "remember", text: r.query, choices: [REMEMBER_YES] }, quickReply([REMEMBER_YES], "ยกเลิก"));
  if (r.action === "choose" && r.choiceId && pending) {
    const c = pending.choices.find((x) => x.id === r.choiceId);
    if (c) return pick(ctx, c, pending);
  }
  if (r.pageChoices?.length) {
    return { messages: [listMsg({ title: r.say || "เลือกหน้าที่ต้องการครับ", items: r.pageChoices.map((p) => ({ label: p.label, uri: link(ctx, p.href) })) })], say: r.say, pending: null };
  }
  return say(r.say || "ยังไม่เข้าใจคำสั่ง ลองพิมพ์ใหม่ หรือพิมพ์ \"ช่วย\" เพื่อดูตัวอย่างครับ", pending);
}

/** เลือกตัวเลือกที่ค้าง (แตะปุ่มด่วน / พิมพ์ชื่อ) · c = null = ข้าม/ยกเลิก */
async function pick(ctx: Ctx, c: VoiceChoice | null, pending: Pending): Promise<Out> {
  if (pending.kind === "tag") return skuCard(ctx, pending.sku, c);
  if (pending.kind === "remember") {
    if (!c) return say("ไม่จำแล้วครับ");
    if (ctx.dry) return say(`(ลอง) จะจำว่า "${pending.text}" — ของจริงจะบันทึกลงหน้า ผู้ช่วยของฉัน`);
    const r = await addMemory(ctx.admin, { id: ctx.user.userId, name: ctx.user.name || null }, { text: pending.text, source: "line", perms: NO_TEAM_PERMS, via: "LINE" });
    return say(r.ok ? `จำไว้แล้วครับ ดู/แก้ได้ที่ ${link(ctx, ASSISTANT_PAGE)}` : r.error);
  }
  if (!c) return say("ยกเลิกแล้วครับ");
  return onParent(ctx, c, pending.action, pending.target);
}

function helpText(settings: VoiceSettings): string {
  const ex = VOICE_COMMANDS.filter((k) => voiceLineCommandOn(settings, k))
    .map((k) => settings.commands[k].examples[0] ? `• ${settings.commands[k].examples[0]}` : `• ${VOICE_COMMAND_INFO[k].label}`).slice(0, 8);
  return ["พิมพ์หรือส่งข้อความเสียงสั่งงาน ERP ได้เลยครับ เช่น", ...ex, "", "พิมพ์ \"เริ่มใหม่\" เพื่อล้างบทสนทนา · ระบบไม่บันทึกจากแชต งานที่บันทึกจะส่งลิงก์ฟอร์มให้กดเอง"].join("\n");
}

async function auditLocal(ctx: Ctx, said: string, out: Out, extra: Record<string, unknown>) {
  if (ctx.dry) return;
  await writeAudit(ctx.admin, {
    action: "voice_command", entityType: "voice_assistant", actorId: ctx.user.userId, actorName: ctx.user.name || null,
    metadata: { said, action: "choose", reply: out.say, channel: "line", local: true, line_user_id: ctx.lineUserId, ...extra },
  }).catch(() => undefined);
}

/**
 * รันคำสั่ง 1 ครั้งแบบ LINE (ใช้ทั้งแชตจริงและ "ลองพิมพ์แบบ LINE" ในหน้าตั้งค่า — dry = ไม่จำบทสนทนา)
 * pickId = แตะปุ่มด่วน · text = พิมพ์/ถอดจากเสียง
 */
export async function runLineTurn(ctx: Ctx, session: Session, input: { text?: string; pickId?: string; heard?: boolean }): Promise<{ out: Out; session: Session; said: string }> {
  const remember = (said: string, out: Out): Session => ({
    turns: [...session.turns, { role: "user" as const, text: said.slice(0, VOICE_LIMITS.turnChars) }, { role: "assistant" as const, text: out.say.slice(0, VOICE_LIMITS.turnChars) }].slice(-VOICE_LIMITS.historyTurns),
    pending: out.pending,
  });

  if (input.pickId) {
    const p = session.pending;
    if (!p) return { out: say("ตัวเลือกนี้หมดอายุแล้ว (เกิน 10 นาที) ลองสั่งใหม่อีกครั้งครับ"), session, said: "" };
    const c = input.pickId === VOICE_PICK_SKIP ? null : p.choices.find((x) => x.id === input.pickId) ?? null;
    if (input.pickId !== VOICE_PICK_SKIP && !c) return { out: say("ตัวเลือกนี้หมดอายุแล้ว ลองสั่งใหม่อีกครั้งครับ"), session, said: "" };
    const out = await pick(ctx, c, p);
    const said = c?.label ?? "ข้าม";
    await auditLocal(ctx, said, out, { choice: c?.id ?? null });
    return { out, session: remember(said, out), said };
  }

  const text = (input.text ?? "").replace(/\s+/g, " ").trim().slice(0, VOICE_LIMITS.textChars);
  if (!text) return { out: say("ยังไม่ได้ยินคำสั่ง ลองพิมพ์หรือส่งเสียงใหม่ครับ"), session, said: "" };
  if (isResetText(text)) return { out: say("เริ่มใหม่แล้วครับ สั่งงานได้เลย"), session: { turns: [], pending: null }, said: text };
  if (isHelpText(text)) return { out: say(helpText(ctx.settings)), session, said: text };

  // มีตัวเลือกค้าง → จับคู่ในเครื่องก่อน (ไม่เสียค่า AI)
  if (session.pending?.choices.length) {
    const hit = matchChoiceLocally(text, session.pending.choices);
    if (hit) {
      const out = await pick(ctx, hit === "skip" ? null : hit, session.pending);
      await auditLocal(ctx, text, out, { choice: hit === "skip" ? null : hit.id });
      return { out, session: remember(text, out), said: text };
    }
  }
  const reply = await runVoiceCommand({
    userId: ctx.user.userId, actorName: ctx.user.name || null, can: ctx.can, settings: ctx.settings, channel: "line",
    text, history: session.turns, choices: session.pending?.choices ?? [], dry: ctx.dry,
    auditExtra: { line_user_id: ctx.lineUserId, ...(input.heard ? { heard: true } : {}) },
  });
  const out = await followUp(ctx, reply, session.pending);
  return { out, session: remember(text, out), said: text };
}

/** ค่าเริ่มของบริบท (หน้าตั้งค่า "ลองพิมพ์แบบ LINE" ใช้ด้วย) */
export function voiceLineCtx(admin: Admin, user: VoiceLineUser, can: CanFn, settings: VoiceSettings, opts: { dry: boolean; lineUserId: string | null }): Ctx {
  return { admin, base: appBaseUrl(), user, can, settings, dry: opts.dry, lineUserId: opts.lineUserId };
}

/* ─────────── ตัวรับจาก webhook บอทบริษัท ─────────── */

export type VoiceLineEvent = {
  type?: string; replyToken?: string;
  deliveryContext?: { isRedelivery?: boolean };
  source?: { type?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string; duration?: number };
  postback?: { data?: string };
};

/**
 * ข้อความ/การแตะจากคนที่ผูกบัญชี ERP → ผู้ช่วยตอบ · คืน true = ผู้ช่วยจัดการแล้ว (ผู้เรียกไม่ต้องตอบซ้ำ)
 * false = ไม่ใช่งานของผู้ช่วย (ไม่ได้ผูก / ปิดช่องทาง / ศูนย์ AI ไม่ให้ใช้ / ข้อความชนิดอื่น) → ผู้เรียกทำทางเดิม
 */
export async function handleVoiceLineEvent(admin: Admin, botToken: string, e: VoiceLineEvent, id: LineIdentity): Promise<boolean> {
  const uid = e.source?.userId;
  if (!uid || e.source?.type !== "user") return false;
  const isPick = e.type === "postback" && isVoicePostback(e.postback?.data);
  const msgType = e.type === "message" ? e.message?.type : null;
  if (!isPick && msgType !== "text" && msgType !== "audio") return false;
  // LINE ส่งซ้ำ (เครือข่ายสะดุด) = ข้าม กันเสียค่า AI สองรอบ · คนที่ผูกบัญชีแล้วไม่ต้องให้ทางเดิมตอบคำใบ้ซ้ำ
  if (e.deliveryContext?.isRedelivery) return !!(await lineErpUser(admin, id).catch(() => null));

  const user = await lineErpUser(admin, id);
  if (!user) return false;
  const settings = await loadVoiceSettings();
  if (!voiceLineOf(settings).enabled || !openAiKey()) return false;
  const access = await loadUserAccess(user.userId);
  if (!access.active) return false;
  const [allowed, on] = await Promise.all([
    voiceAllowedForUser(user.userId, access.can("admin.paid_services")),
    aiAvailable("ai.voice_assistant", { userId: user.userId }),
  ]);
  if (!allowed || !on) return false;

  void lineShowLoading(botToken, uid, 30);   // ข้อ 3: จุด "กำลังพิมพ์…" (ฟรี)
  const ctx = voiceLineCtx(admin, user, access.can, settings, { dry: false, lineUserId: uid });
  const lead: LineMsg[] = [];
  try {
    let text = e.message?.text ?? "";
    let heard = false;
    if (msgType === "audio") {
      // ข้อ 1: ข้อความเสียง → ถอดด้วยตัวเดียวกับปุ่มไมค์ (ด่าน ai.voice_listen)
      if (!(await aiAvailable("ai.voice_listen", { userId: user.userId }))) {
        await lineReplyMessages(botToken, e.replyToken, [textMsg("ตอนนี้ยังรับข้อความเสียงไม่ได้ (ผู้ดูแลปิดตัวฟังเสียง) พิมพ์แทนได้เลยครับ")]);
        return true;
      }
      const audio = await fetchLineAudio(botToken, e.message?.id ?? "");
      if (!audio) { await lineReplyMessages(botToken, e.replyToken, [textMsg("เปิดข้อความเสียงไม่ได้ ลองส่งใหม่ หรือพิมพ์แทนครับ")]); return true; }
      const r = await transcribeVoiceAudio(new Blob([audio.bytes as BlobPart], { type: audio.type }), "line-voice.m4a", (Number(e.message?.duration) || 0) / 1000, { userId: user.userId });
      text = r.text.trim();
      if (!text) { await lineReplyMessages(botToken, e.replyToken, [textMsg("ไม่ได้ยินเสียงพูด ลองส่งใหม่อีกครั้งครับ")]); return true; }
      heard = true;
      lead.push(textMsg(heardLine(text)));
    }
    const session = await loadSession(admin, uid);
    const pickId = isPick ? parseVoicePostback(e.postback?.data) ?? undefined : undefined;
    const res = await runLineTurn(ctx, session, isPick ? { pickId } : { text, heard });
    await saveSession(admin, uid, user.userId, res.session).catch((err) => console.error("[voice-line] save session", err instanceof Error ? err.message : err));
    const ok = await lineReplyMessages(botToken, e.replyToken, [...lead, ...res.out.messages].slice(0, 5));
    if (!ok) console.error("[voice-line] ตอบกลับไม่สำเร็จ (โทเคนหมดอายุ/การ์ดผิดรูปแบบ)");
  } catch (err) {
    const msg = isVoiceGateError(err) ? (err as Error).message : "ผู้ช่วยตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้งครับ";
    if (!isVoiceGateError(err)) console.error("[voice-line]", err instanceof Error ? err.message : err);
    await lineReplyMessages(botToken, e.replyToken, [...lead, textMsg(msg)].slice(0, 5));
  }
  return true;
}
