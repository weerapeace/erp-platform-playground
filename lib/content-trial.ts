/**
 * โหมดทดลองของปฏิทินคอนเทนต์ (/tasks/content-calendar) — กติกากลาง · docs/content-trial.md
 *
 * เจ้าของเลือก 2026-12-28: ทับปฏิทินจริง + ชุดตัวอย่าง + จำ 7 วัน + เช็กลิสต์ฝึก 5 ขั้น + จำลองโพสต์ไม่ผ่าน · AI = แผนตัวอย่างจากระบบ
 *   ทุกคำขอของหน้าผ่านด่านเดียว (lib/api setApiInterceptor ← app/tasks/content-calendar/trial/gate) → มาที่ handleTrialRequest
 *   - อ่าน (GET)  → ส่งต่อของจริง แล้วเติมงานที่ลองเข้าไป · ของที่ลอง (id ขึ้นต้น trial-) ตอบจากในเครื่อง
 *   - เขียน       → ตอบผลจำลอง · ไม่รู้จัก = 409 "ยังลองปุ่มนี้ไม่ได้" (ค่าเริ่มต้น = กันไว้ ไม่มีทางหลุดไปบันทึกจริง)
 * ⚠️ ไฟล์นี้ห้าม import อะไรที่แตะ Supabase/เครือข่าย · อ่านของจริงผ่าน deps.get เท่านั้น (เทสต์ lib/__tests__/content-trial.test.ts)
 */
import { r2ImageUrl } from "@/lib/r2-image";
import { takenFromRows, type SlotKind, type SlotRow } from "@/lib/content-post-slot";
import { sanitizeStorySettings } from "@/lib/social-publish/story-overlay";
import { normalizeDraftSettings } from "@/lib/caption-draft";
import { captionOptionsFormat } from "@/lib/ai-caption-prompt";
import { isRealDate } from "@/lib/marketing/mass-plan";
import { PIECE_TYPE_RULES, RECIPE_RULES, askedPieces, cleanLinks, cleanPieceFreqs, normalizePieceTypes, normalizeRecipes, type MassRecipe, type PieceType } from "@/lib/marketing/mass-pieces";
import { applyDraftAction, listDrafts, type MassDraftFull } from "@/lib/marketing/mass-drafts";
import { cleanAsks, cleanFixed, cleanRefs, type IdeaProduct } from "@/lib/marketing/mass-ideas";
import { applyUiListAction } from "@/lib/ui-config-list";
import { applyOverrides, type PromoRole } from "@/lib/marketing/promo-picks";
import { sanitizeBlocks } from "@/lib/storefront-blocks";
import { SAMPLE_TAGS, sampleCaption, sampleDayIdeas, sampleIdeas, sampleMassRows, sampleSeeds } from "@/lib/content-trial-samples";
import { TRIAL_MAX_ITEMS, TRIAL_PREFIX, isTrialId, type TrialAttachment, type TrialItem, type TrialJob, type TrialState, type TrialStep, type TrialStorefront } from "@/lib/content-trial-core";
export * from "@/lib/content-trial-core";

const PIECES = "/api/content-calendar/piece-types", RECIPES = "/api/content-calendar/mass-recipes", PROMO = "/api/content-calendar/promo-picks", SHOPS = "/api/storefront-designs";
type Row = Record<string, unknown>;
export type TrialRequest = { method: string; path: string; query: URLSearchParams; body: Row };
export type TrialDeps = { now: number; en?: boolean; /** อ่านของจริง (GET เท่านั้น) · อ่านไม่ได้ = null */ get: (url: string) => Promise<Row | null> };
/** pass = ส่งต่อของจริง (url ใหม่ได้) · merge = แก้คำตอบของจริงก่อนส่งให้หน้าจอ */
export type TrialAnswer =
  | { pass: true; url?: string; merge?: (json: Row) => Row; status?: undefined; body?: undefined }
  | { pass?: false; status: number; body: Row; wrote?: boolean; url?: undefined; merge?: undefined };

const ok = (body: Row, wrote = false): TrialAnswer => ({ status: 200, body: { error: null, ...body }, wrote });
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === "string" && !!x);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const bkk = (ms: number) => new Date(ms + 7 * 3600000).toISOString();
export const trialToday = (now: number) => bkk(now).slice(0, 10);

export function handleTrialRequest(req: TrialRequest, st: TrialState, deps: TrialDeps): Promise<TrialAnswer> {
  return new Handler(st, deps).run(req);
}

/** งานในคิวที่ถึงเวลา → จำลองโพสต์ · all = กด "ถึงเวลาโพสต์" (ทุกงานในคิว) · คืนจำนวนที่เปลี่ยน */
export function runTrialQueue(st: TrialState, now: number, all = false): { posted: number; failed: number } {
  const out = { posted: 0, failed: 0 };
  for (const j of st.jobs) {
    if (j.status !== "queued" || (!all && Date.parse(j.run_at) > now)) continue;
    const it = st.items.find((x) => x.id === j.content_id);
    j.updated_at = new Date(now).toISOString(); j.attempts++;
    if (!it || it.deleted) { j.status = "cancelled"; continue; }
    const err = failOnce(st, it.id, j.platform);
    const key = j.format === "story" ? `${j.platform}_story` : j.platform;
    if (err) { j.status = "failed"; j.last_error = err; setPosted(it, key, "failed", now); out.failed++; }
    else { j.status = "posted"; j.last_error = null; j.posted_at = j.updated_at; j.result_url = trialPostUrl(it.id); setPosted(it, key, "posted", now); st.steps.post = true; out.posted++; }
  }
  return out;
}
/** ลิงก์ "เปิดโพสต์" ของโพสต์จำลอง = เปิดการ์ดเดิมในปฏิทิน (ไม่มีโพสต์จริงให้เปิด) */
export const trialPostUrl = (id: string) => `/tasks/content-calendar?content=${id}`;
export const TRIAL_FAIL_REASON = "(จำลอง) โพสต์ไม่ผ่าน: การเชื่อมต่อเพจหมดอายุ — ของจริงต้องเชื่อมเพจใหม่ก่อน ตอนฝึกกดลองใหม่ได้เลย";
function failOnce(st: TrialState, id: string, platform: string): string | null {
  const k = `${id}|${platform}`;
  if (!st.failMode || st.failedOnce.includes(k)) return null;
  st.failedOnce.push(k);
  return TRIAL_FAIL_REASON;
}
function setPosted(it: TrialItem, platform: string, status: string | null, now: number) {
  const ps = { ...((it.post_status ?? {}) as Record<string, string>) };
  if (status) ps[platform] = status; else delete ps[platform];
  it.post_status = ps;
  if (status === "posted") it.posted_links = { ...((it.posted_links ?? {}) as Row), [platform]: trialPostUrl(it.id) };
  autoStatus(it, now);
}
/** ติ๊กโพสต์ครบทุกแพลตฟอร์ม → เผยแพร่แล้ว (กติกาเดียวกับ run-patch ฝั่งเซิร์ฟเวอร์) */
function autoStatus(it: TrialItem, now: number) {
  const plats = strs(it.platforms), ps = (it.post_status ?? {}) as Record<string, string>;
  const done = plats.length > 0 && plats.every((p) => ps[p] === "posted" || ps[p] === "skip"), any = plats.some((p) => ps[p] === "posted");
  if (done && any && it.status !== "published" && it.status !== "cancelled") { it.status = "published"; it.published_at = new Date(now).toISOString(); }
  else if (!done && it.status === "published") it.status = "ready";
}

// เผยแพร่แล้วล็อกเนื้อหา (ชุดหลักของ run-patch)
const LOCKED = ["title", "brand_id", "campaign_id", "sku_id", "parent_sku_id", "products", "post_type", "platforms", "captions"];
const SKIP_FIELDS = new Set(["id", "content_no", "captions", "attachments", "deleted", "restore", "notify_assignees", "products", "assignee_ids", "album_asset_ids"]);

class Handler {
  constructor(private st: TrialState, private deps: TrialDeps) {}
  private t(th: string, en: string) { return this.deps.en ? en : th; }
  private no(th: string, en: string, status = 409): TrialAnswer { return { status, body: { data: null, error: this.t(th, en) } }; }
  private blocked() { return this.no("โหมดทดลองยังลองปุ่มนี้ไม่ได้ — ไม่มีอะไรถูกบันทึก", "This button can't be tried in trial mode — nothing was saved"); }
  private realOnly() { return this.no("โพสต์จริง ดูได้อย่างเดียวในโหมดทดลอง — ลองกับการ์ดที่มีป้าย \"ลอง\"", "Real posts are view-only in trial mode — use a card marked Trial"); }
  private missing() { return this.no("ไม่พบโพสต์ทดลองนี้แล้ว (อาจล้างไปแล้ว)", "This trial post is gone (it may have been cleared)", 404); }
  private id(kind: string) { return `${TRIAL_PREFIX}${kind}-${this.deps.now.toString(36)}-${++this.st.seq}`; }
  private iso() { return new Date(this.deps.now).toISOString(); }
  private item(id: string) { return this.st.items.find((x) => x.id === id && !x.deleted); }
  private live() { return this.st.items.filter((x) => !x.deleted); }

  async run(req: TrialRequest): Promise<TrialAnswer> {
    const { method, path, query: q, body } = req;
    if (method === "GET" || method === "HEAD") return this.read(path, q);
    if (path === "/api/creative-content" && method === "POST") return this.create(body);
    const m = /^\/api\/creative-content\/([^/]+)(?:\/([^/]+))?(\/.*)?$/.exec(path);
    if (m && m[1] === "bulk") return this.bulk(body);
    if (m && !m[3] && (isTrialId(m[1]) || /^[0-9a-f-]{36}$/i.test(m[1]))) return isTrialId(m[1]) ? this.writeItem(m[1], m[2] ?? "", method, q, body) : this.realOnly();
    const sf = /^\/api\/storefront-designs(?:\/([^/]+))?$/.exec(path);
    if (sf) return this.storefront(method, sf[1] ?? "", body);
    if (method === "POST" || method === "PUT" || method === "PATCH") {
      switch (path) {
        // อ่านอย่างเดียว ไม่เสียเงิน (เซิร์ฟเวอร์ไม่เขียนอะไร)
        case "/api/marketing/mass-plan-context": case "/api/assets/find-duplicates": case "/api/drive-video/resolve": return { pass: true };
        case "/api/marketing/content-plan/mass": return this.mass(body);
        case "/api/marketing/content-plan/mass-drafts": return this.drafts(method, body);
        case "/api/marketing/content-plan/recurring/occurrence": return this.occurrence(body);
        case PIECES: return method === "POST" ? this.pieceTypes(body) : this.blocked();
        case RECIPES: return method === "POST" ? this.recipes(body) : this.blocked();
        case PROMO: return method === "POST" ? this.promoRoles(body) : this.blocked();
        case "/api/ai/mass-plan": return this.aiPlan(body);
        case "/api/ai/mass-ideas": return this.dayIdeas(body);
        case "/api/ai/plan-ideas": return this.ideas(body);
        case "/api/ai/caption-options": return this.captionOptions(body);
        case "/api/ai/caption-draft": return this.captionDraft(body);
        case "/api/ai/desc-memory": return this.keepAsIs(`/api/ai/desc-memory?kind=${encodeURIComponent(str(body.kind))}${body.brand_id ? `&brand_id=${encodeURIComponent(str(body.brand_id))}` : ""}`);
        case "/api/marketing/photo-describe": return this.describe(body);
        case "/api/user-prefs": return ok({ success: true });
        case "/api/meta/publish": return this.publish(body);
        case "/api/social-publish/jobs": return this.queue(str(body.content_id), arr(body.items) as Row[]);
        case "/api/social-publish/story": return this.story(method, body);
      }
      const j = /^\/api\/social-publish\/jobs\/([^/]+)$/.exec(path);
      if (j) return this.patchJob(decodeURIComponent(j[1]), body);
    }
    return this.blocked();
  }

  // ── อ่าน ──
  private async read(path: string, q: URLSearchParams): Promise<TrialAnswer> {
    runTrialQueue(this.st, this.deps.now);
    if (path === "/api/creative-content") return { pass: true, merge: (j) => (j.error || !Array.isArray(j.data) ? j : { ...j, data: [...this.list(q).map((x) => this.flat(x)), ...j.data], total: Number(j.total ?? j.data.length) + this.list(q).length }) };
    const m = /^\/api\/creative-content\/(trial-[^/]+)(?:\/([^/]+))?$/.exec(path);
    if (m) return this.readItem(m[1], m[2] ?? "", q);
    if (path === "/api/creative-content/day-slots") return this.daySlots(q);
    if (path === "/api/creative-content/caption-warnings") {
      const ids = (q.get("ids") ?? "").split(",").filter((x) => x && !isTrialId(x));
      return ids.length ? { pass: true, url: `${path}?ids=${ids.join(",")}` } : ok({ data: {} });
    }
    if (path === "/api/marketing/content-plan/mass-drafts") {
      const id = q.get("id");
      if (!id) return ok({ data: listDrafts(this.st.drafts) });
      const d = this.st.drafts.find((x) => x.id === id);
      return d ? ok({ data: JSON.parse(JSON.stringify(d)) as MassDraftFull }) : this.missing();
    }
    if (path === PIECES && this.st.pieceTypes) return ok({ data: this.st.pieceTypes });
    if (path === RECIPES && this.st.recipes) return ok({ data: this.st.recipes });
    if (path === PROMO) return { pass: true, merge: (j) => {
      const d = j.data as { rows?: Row[] } | null;
      return d && Array.isArray(d.rows) ? { ...j, data: { ...d, rows: d.rows.map((r) => (str(r.id) in this.st.promoRoles ? { ...r, override: this.st.promoRoles[str(r.id)], override_by: null } : r)) } } : j;
    } };
    if (path === SHOPS) return { pass: true, merge: (j) => (Array.isArray(j.data) ? { ...j, data: [...this.st.storefronts.filter((x) => !!x.deleted_at === (q.get("trash") === "1")).map(({ blocks, ...x }) => ({ ...x, block_count: blocks.length, block_kinds: blocks.map((b) => b.kind), preview_keys: blocks.flatMap((b) => b.images?.all?.slice(0, 1) ?? []).slice(0, 4) })), ...j.data] } : j) };
    if (path.startsWith(`${SHOPS}/${TRIAL_PREFIX}`)) { const x = this.st.storefronts.find((y) => `${SHOPS}/${y.id}` === path); return x ? ok({ data: JSON.parse(JSON.stringify(x)) as Row, history: [] }) : this.missing(); }
    if (path === "/api/marketing/content-plan/recurring") return { pass: true, merge: (j) => {
      const d = j.data as { occurrences?: Row[] } | null;
      return d && Array.isArray(d.occurrences) ? { ...j, data: { ...d, occurrences: d.occurrences.map((o) => { const c = this.occOf(str(o.key)); return c ? { ...o, status: "content_created", content_id: c } : o; }) } } : j;
    } };
    const cid = q.get("content_id") ?? "";
    if (path === "/api/social-publish/jobs") {
      if (isTrialId(cid)) return ok({ data: this.st.jobs.filter((j) => j.content_id === cid).map((j) => this.job(j)) });
      return cid ? { pass: true } : { pass: true, merge: (j) => (Array.isArray(j.data) ? { ...j, data: [...this.st.jobs.map((x) => this.job(x)), ...j.data] } : j) };
    }
    if (path === "/api/social-publish/story" && isTrialId(cid)) { const it = this.item(cid); return it ? ok({ data: this.storyData(it) }) : this.missing(); }
    // เชื่อมเพจครบทุกแบรนด์ในโหมดทดลอง (ให้ฝึกปุ่มโพสต์ได้ ไม่ถาม Meta)
    if (path === "/api/meta/status") {
      if (!q.get("brand_id")) return { pass: true, merge: (j) => ({ ...j, brands: Object.fromEntries(Object.keys((j.brands ?? {}) as Row).map((b) => [b, { facebook: true, instagram: true }])) }) };
      return ok({ configured: true, facebook: { connected: true, page_name: this.t("เพจจำลอง (โหมดทดลอง)", "Simulated page (trial)"), problem: null }, instagram: { connected: true } });
    }
    // AI: เปิดให้ลองทุกคน ราคา ฿0 · ไม่ถามราคาจริง
    if (path === "/api/ai-prompts") return { pass: true, merge: (j) => (j.data ? { ...j, data: { ...(j.data as Row), status: { available: true, reason: null } } } : j) };
    if (path === "/api/ai/price") {
      if (q.get("last")) return ok({ data: null });
      return ok({ data: Object.fromEntries((q.get("keys") ?? "").split(",").filter(Boolean).map((k) => [k, { key: k, on: true, access: true, remaining: null, limit: null, shared: false,
        cost: { model: this.t("ตัวอย่าง", "sample"), per_call_thb: 0, source: "estimate", credit: false, month_calls: 0, month_thb: 0 } }])) });
    }
    if (path === "/api/ai/caption-options") {
      const it = this.item(cid);
      if (isTrialId(cid) && !it) return this.missing();
      return ok({ data: { allowed: true, can_see_cost: false, configured: true, quota: { used: 0, limit: null, remaining: null, on: true },
        images: (it?.attachments ?? []).filter((a) => a.kind === "image" && a.r2_key).map((a) => ({ key: a.r2_key })) } });
    }
    if (path === "/api/ai/caption-draft" && isTrialId(cid)) {
      return this.item(cid) ? ok({ data: { allowed: true, settings: { brand: normalizeDraftSettings(null), post: null }, issue: null, est_thb: 0, quota: { remaining: null, limit: null } } }) : this.missing();
    }
    // GET ที่ฝั่งเซิร์ฟเวอร์มีผลข้างเคียง (สร้างงานประจำ) → ตัดคำสั่ง run ออก
    if (path === "/api/creative-recurring" && q.has("run")) { const x = new URLSearchParams(q); x.delete("run"); return { pass: true, url: `${path}${x.size ? `?${x}` : ""}` }; }
    if ([path, ...q.values()].some((v) => v.includes(TRIAL_PREFIX))) return this.missing();
    return { pass: true };
  }

  private list(q: URLSearchParams): TrialItem[] {
    if (q.get("templates") === "1") return [];
    const prop = q.get("proposals"), s = str(q.get("search")).toLowerCase();
    return this.live().filter((x) => {
      const isProp = x.plan_state === "proposal";
      if (prop === "only" ? !isProp : prop !== "1" && isProp) return false;
      for (const k of ["status", "campaign_id", "brand_id", "task_id"]) if (q.get(k) && x[k] !== q.get(k)) return false;
      if (q.get("platform") && !strs(x.platforms).includes(q.get("platform")!)) return false;
      if (q.get("unlinked") === "1" && x.task_id) return false;
      return !s || `${x.title} ${x.content_no}`.toLowerCase().includes(s);
    });
  }
  /** รูปเดียวกับ flattenContent + attachReadiness ฝั่งเซิร์ฟเวอร์ (ช่องที่ปฏิทิน/การ์ดโพสต์ใช้) */
  private flat(it: TrialItem, detail = false): Row {
    const { captions, attachments, deleted, ...rest } = it; void deleted;
    const imgs = attachments.filter((a) => a.kind === "image" && a.r2_key).map((a) => a.r2_key as string);
    const caps = captions.filter((c) => str(c.caption));
    return {
      campaign_id: null, campaign_label: null, brand_label: null, brand_color: null, brand_shop_channels: [], sku_id: null, sku_code: null, sku_name: null, sku_color: null, sku_price: null, sku_fake_price: null,
      parent_sku_id: null, parent_links: [], task_id: null, task_label: null, task_cover_url: null, approval_status: "none", published_url: null, product_links: [], products: [], assignees: [], ...rest,
      caption_platforms: caps.map((c) => c.platform), image_keys: imgs.slice(0, 6), image_count: imgs.length, file_count: attachments.length,
      cover_image_url: r2ImageUrl(imgs[0] ?? null, 480), ref_image_urls: strs(it.ref_image_keys).map((k) => r2ImageUrl(k, 480)),
      ...(detail ? { captions } : {}),
    };
  }
  private job(j: TrialJob): Row {
    const it = this.st.items.find((x) => x.id === j.content_id);
    return { ...j, content: it ? { title: it.title, content_no: it.content_no ?? null, brand_id: it.brand_id ?? null, scheduled_at: it.scheduled_at ?? null } : null };
  }
  private readItem(id: string, sub: string, q: URLSearchParams): TrialAnswer {
    const it = this.item(id);
    if (!it) return this.missing();
    if (!sub) return ok({ data: this.flat(it, true) });
    if (sub === "attachments") { const first = !this.st.steps.review; this.st.steps.review = true; return ok({ data: it.attachments }, first); }
    if (sub === "drive") return ok({ data: { ok: false, reason: this.t("โหมดทดลองไม่เก็บไฟล์ขึ้น Drive", "Trial mode doesn't save files to Drive") } });
    if (sub === "readiness") return ok({ data: this.readiness(it, strs((q.get("platforms") ?? "").split(","))) });
    return this.missing();
  }
  private readiness(it: TrialItem, only: string[]): Row {
    const platforms = strs(it.platforms).filter((p) => !only.length || only.includes(p));
    const items: Row[] = [{ key: "images", level: it.attachments.length ? "ok" : "warn", th: it.attachments.length ? "มีรูปแล้ว" : "ยังไม่มีรูปหรือวิดีโอ", en: it.attachments.length ? "Has media" : "No image or video yet" }];
    for (const p of platforms) {
      const nm = p.charAt(0).toUpperCase() + p.slice(1).replace(/_/g, " ");
      const has = it.captions.some((c) => c.platform === p && str(c.caption));
      items.push({ key: "caption", platform: p, level: has ? "ok" : "block", th: has ? `${nm}: มีแคปชั่นแล้ว` : `${nm}: ยังไม่มีแคปชั่น`, en: has ? `${nm}: caption ready` : `${nm}: no caption yet` });
    }
    const blocks = items.filter((x) => x.level === "block").length, warns = items.filter((x) => x.level === "warn").length;
    return { ok: !blocks, blocks, warns, items, platforms };
  }
  private daySlots(q: URLSearchParams): TrialAnswer {
    const day = q.get("day") ?? "", kind: SlotKind = q.get("kind") === "story" ? "story" : "post", ex = q.get("exclude");
    const x = new URLSearchParams(q); if (isTrialId(ex)) x.delete("exclude");
    const mine = takenFromRows(this.live().filter((r) => r.plan_state !== "proposal" && r.status !== "cancelled") as unknown as SlotRow[], day, kind, ex);
    return { pass: true, url: `/api/creative-content/day-slots?${x}`, merge: (j) => {
      const d = j.data as { taken?: unknown[] } | null;
      return d ? { ...j, data: { ...d, taken: [...arr(d.taken), ...mine] } } : j;
    } };
  }

  // ── สร้าง / แก้ / ลบ ──
  private async labels(it: TrialItem, body: Row) {
    if (it.brand_id && !it.brand_label) {
      const b = (arr((await this.deps.get("/api/brands"))?.data) as Row[]).find((x) => x.id === it.brand_id);
      it.brand_label = b?.name ?? null; it.brand_color = b?.color ?? null;
    }
    const given = arr(body.products) as Row[];
    const products = given.length ? given : (body.parent_sku_id || body.sku_id) ? [{ parent_sku_id: body.parent_sku_id ?? null, sku_id: body.sku_id ?? null }] : null;
    if (!products && !("products" in body)) return;
    const out: Row[] = [];
    for (const [i, p] of (products ?? []).slice(0, 10).entries()) {
      const pid = str(p.parent_sku_id), sid = str(p.sku_id);
      const par = pid ? (arr((await this.deps.get(`/api/pickers/parent-skus?ids=${pid}`))?.data) as Row[])[0] : null;
      const kid = pid && sid ? (arr((await this.deps.get(`/api/pickers/skus?parent_sku_id=${pid}&limit=100`))?.data) as Row[]).find((x) => x.id === sid) : null;
      out.push({ parent_sku_id: pid || null, sku_id: sid || null, sku_ids: strs(p.sku_ids), sort_order: i, is_primary: i === 0,
        parent_code: par?.code ?? null, parent_name: par?.name ?? null, parent_image_url: r2ImageUrl(str(par?.image_key) || null, 480), parent_links: [],
        sku_code: kid?.code ?? null, sku_name: kid?.name ?? null, sku_color_th: kid?.color_th ?? null, sku_color_en: kid?.color_en ?? null, sku_price: kid?.list_price ?? null, sku_fake_price: kid?.fake_price ?? null });
    }
    const f = out[0] ?? {};
    Object.assign(it, { products: out, parent_sku_id: f.parent_sku_id ?? null, sku_id: f.sku_id ?? null, parent_sku_code: f.parent_code ?? null, parent_sku_name: f.parent_name ?? null, parent_sku_image_url: f.parent_image_url ?? null,
      sku_code: f.sku_code ?? null, sku_name: f.sku_name ?? null, sku_color: f.sku_color_th ?? f.sku_color_en ?? null, sku_color_th: f.sku_color_th ?? null, sku_color_en: f.sku_color_en ?? null, sku_price: f.sku_price ?? null, sku_fake_price: f.sku_fake_price ?? null });
  }
  private caps(v: unknown): Row[] {
    return (arr(v) as Row[]).filter((c) => c?.platform).map((c, i) => ({ id: this.id("cap"), platform: c.platform, caption: c.caption ?? null, hashtags: c.hashtags ?? null, caption_type: c.caption_type ?? "short", sort_order: i }));
  }
  private assign(it: TrialItem, body: Row) {
    for (const [k, v] of Object.entries(body)) if (!SKIP_FIELDS.has(k)) it[k] = v === "" ? null : v;
    if (Array.isArray(body.assignee_ids)) { it.assignee_ids = body.assignee_ids; it.assignee_id = body.assignee_ids[0] ?? null; }
    if (Array.isArray(body.captions)) it.captions = this.caps(body.captions);
  }
  private make(body: Row): TrialItem {
    const it: TrialItem = { id: this.id("post"), content_no: "", title: str(body.title), status: "draft", platforms: [], post_type: null, plan_state: null, scheduled_at: null, published_at: null, post_status: {}, platform_images: {}, platform_formats: {}, posted_links: {}, is_template: false, created_at: this.iso(), updated_at: this.iso(), captions: [], attachments: [] };
    this.assign(it, body);
    it.title = str(body.title);
    it.content_no = `${this.t("ลอง", "TRY")}-${String(this.st.items.length + 1).padStart(4, "0")}`;
    this.st.items.push(it);
    return it;
  }
  private full(n = 1) { return this.live().length + n > TRIAL_MAX_ITEMS ? this.no(`ลองได้ไม่เกิน ${TRIAL_MAX_ITEMS} โพสต์ — กด "ล้างที่ลอง" แล้วเริ่มใหม่`, `Up to ${TRIAL_MAX_ITEMS} trial posts — clear the trial first`) : null; }
  private async create(body: Row): Promise<TrialAnswer> {
    if (!str(body.title)) return this.no("กรุณาใส่ชื่อคอนเทนต์", "Please enter a title", 400);
    if (body.is_template) return this.blocked();
    const f = this.full(); if (f) return f;
    const it = this.make(body);
    await this.labels(it, body);
    let warning: string | null = null;
    if (body.album_id) { const n = await this.fromAlbum(it, str(body.album_id), strs(body.album_asset_ids)); if (n == null) warning = this.t("อ่านรูปจากอัลบั้มไม่ได้", "Couldn't read the album"); }
    this.st.steps.plan = true;
    return ok({ id: it.id, content_no: it.content_no, album_files: it.attachments.length, warning }, true);
  }
  private async writeItem(id: string, sub: string, method: string, q: URLSearchParams, body: Row): Promise<TrialAnswer> {
    if (!sub && method === "PATCH" && body.restore === true) { const x = this.st.items.find((i) => i.id === id); if (!x) return this.missing(); x.deleted = false; return ok({ data: this.flat(x, true) }, true); }
    const it = this.item(id);
    if (!it) return this.missing();
    if (!sub && method === "DELETE") { this.drop(it); return ok({ success: true }, true); }
    if (!sub && method === "PATCH") return this.patch(it, body);
    if (sub === "attachments" && method === "POST") {
      const url = str(body.url) || null, key = str(body.r2_key) || null;
      if (!url && !key) return this.no("ต้องมีลิงก์หรือไฟล์", "A link or file is required", 400);
      return ok({ data: this.attach(it, body, url, key) }, true);
    }
    if (sub === "attachments" && method === "DELETE") { const a = q.get("attachment_id"); it.attachments = it.attachments.filter((x) => x.id !== a); return ok({ success: true, drive_trashed: false, kept_in_album: false }, true); }
    if (sub === "album" && method === "POST") return this.album(it, body);
    return this.blocked();
  }
  private attach(it: TrialItem, b: Row, url: string | null, key: string | null): TrialAttachment {
    const a: TrialAttachment = { id: this.id("file"), kind: str(b.kind) || "image", label: str(b.label) || null, url, r2_key: key, file_name: str(b.file_name) || null, content_type: str(b.content_type) || null, size_bytes: Number(b.size_bytes) || null, created_at: this.iso(), drive_file_id: null };
    it.attachments.push(a);
    return a;
  }
  private drop(it: TrialItem) { it.deleted = true; for (const j of this.st.jobs) if (j.content_id === it.id && j.status === "queued") j.status = "cancelled"; }
  private async patch(it: TrialItem, body: Row): Promise<TrialAnswer> {
    if (it.status === "published" && !("status" in body && body.status !== "published") && LOCKED.some((k) => k in body)) return this.no("คอนเทนต์นี้เผยแพร่แล้ว — แก้เนื้อหาไม่ได้ ต้องเปลี่ยนสถานะก่อน", "This post is published — change its status before editing", 400);
    if ("title" in body && !str(body.title)) return this.no("กรุณาใส่ชื่อคอนเทนต์", "Please enter a title", 400);
    const text = (c: Row[]) => JSON.stringify(c.map((x) => [x.platform, str(x.caption), str(x.hashtags)]).sort());
    const was = { caps: text(it.captions), day: str(it.scheduled_at).slice(0, 10), brand: it.brand_id };
    this.assign(it, body);
    it.updated_at = this.iso();
    if (it.brand_id !== was.brand) { it.brand_label = null; it.brand_color = null; }
    await this.labels(it, body);
    if (body.post_status && !("status" in body)) autoStatus(it, this.deps.now);
    if (Object.values((body.post_status ?? {}) as Row).includes("posted")) this.st.steps.post = true;
    if (Array.isArray(body.captions) && text(it.captions) !== was.caps) this.st.steps.caption = true;
    const day = str(it.scheduled_at).slice(0, 10);
    if ("scheduled_at" in body && was.day && day && day !== was.day) this.st.steps.move = true;
    return ok({ data: this.flat(it, true), parent_links_synced: [] }, true);
  }
  private bulk(body: Row): TrialAnswer {
    const ids = strs(body.ids);
    if (body.action !== "delete" || !ids.length) return this.blocked();
    const mine = ids.map((i) => this.item(i)).filter((x): x is TrialItem => !!x);
    if (!mine.length) return this.realOnly();
    mine.forEach((x) => this.drop(x));
    return ok({ success: mine.length, failed: ids.length - mine.length }, true);
  }
  private async fromAlbum(it: TrialItem, albumId: string, only: string[]): Promise<{ ids: string[]; skipped: number } | null> {
    const d = (await this.deps.get(`/api/content-albums/${encodeURIComponent(albumId)}`))?.data as Row | undefined;
    if (!d) return null;
    it.album_id = albumId;
    const out = { ids: [] as string[], skipped: 0 };
    for (const f of arr(d.files) as Row[]) {
      if (only.length && !only.includes(str(f.id))) continue;
      if (!f.r2_key || it.attachments.some((a) => a.r2_key === f.r2_key)) { out.skipped++; continue; }
      out.ids.push(this.attach(it, { ...f, kind: f.asset_type === "video" ? "video" : "image" }, null, str(f.r2_key)).id);
    }
    return out;
  }
  private async album(it: TrialItem, body: Row): Promise<TrialAnswer> {
    if (body.op === "sync") return ok({ data: { added: false } });   // ไม่เก็บเข้าอัลบั้มจริง
    if (body.op === "link") { it.album_id = body.album_id; return ok({ data: { album_id: body.album_id } }, true); }
    if (body.op === "pick") { const r = await this.fromAlbum(it, str(body.album_id), strs(body.asset_ids)); return r ? ok({ data: { attachment_ids: r.ids, skipped: r.skipped } }, true) : this.missing(); }
    return this.blocked();
  }

  // ── ดราฟต์ · ประเภทชิ้นงาน · สูตร · รอบเทมเพลตประจำ (จำลองในเครื่อง กติกาเดียวกับของจริง) ──
  private drafts(method: string, body: Row): TrialAnswer {
    if (method !== "POST") return this.blocked();
    const r = applyDraftAction(this.st.drafts, body, { now: this.iso(), who: this.t("คุณ (โหมดทดลอง)", "You (trial)"), newId: () => this.id("draft") });
    return { status: r.status, body: r.body as Row, wrote: r.status === 200 };
  }
  // ── วิธีโปรโมท · ร่างหน้าร้าน ──
  private promoRoles(body: Row): TrialAnswer {
    const r = applyOverrides({}, body.items, null, this.iso());
    if ("error" in r) return { status: 400, body: { error: r.error } };
    for (const x of body.items as { id: string; role: PromoRole | null }[]) this.st.promoRoles[x.id] = x.role;
    return ok({ data: { count: r.ids.length } }, true);
  }
  private async storefront(method: string, id: string, body: Row): Promise<TrialAnswer> {
    const list = this.st.storefronts;
    if (!id) {
      if (method !== "POST") return this.blocked();
      let src: Row | null = null;
      if (!Array.isArray(body.blocks) && body.blank !== true) {
        const from = str(body.copy_from) || str((arr((await this.deps.get(`${SHOPS}${body.brand_id ? `?brand_id=${encodeURIComponent(str(body.brand_id))}` : ""}`))?.data)[0] as Row | undefined)?.id);
        src = from ? list.find((x) => x.id === from) ?? ((await this.deps.get(`${SHOPS}/${from}`))?.data as Row | undefined) ?? null : null;
      }
      const brandId = str(body.brand_id) || str(src?.brand_id) || null;
      const brand = brandId ? (arr((await this.deps.get("/api/brands"))?.data) as Row[]).find((b) => b.id === brandId) : null;
      const x: TrialStorefront = {
        id: this.id("sf"), name: str(body.name) || (src ? `${str(src.name)} (สำเนา)` : "หน้าร้านใหม่"), name_en: null, design_date: trialToday(this.deps.now), status: "draft",
        brand_id: brandId, brand_label: str(brand?.name) || null, brand_color: str(brand?.color) || null, campaign_id: null, campaign_label: null, campaign_start: null, campaign_end: null,
        blocks: sanitizeBlocks(body.blocks ?? src?.blocks) as TrialStorefront["blocks"], platforms_done: {}, note: null, cover_r2_key: null,
        created_by_name: this.t("คุณ (โหมดทดลอง)", "You (trial)"), created_at: this.iso(), updated_at: this.iso(), deleted_at: null,
      };
      list.unshift(x);
      return ok({ id: x.id }, true);
    }
    if (!isTrialId(id)) return this.no("หน้าร้านจริง ดูได้อย่างเดียวในโหมดทดลอง — ก๊อปเป็นเวอร์ชันใหม่แล้วลองกับอันนั้นได้", "Real storefronts are view-only in trial mode — copy one and try on the copy");
    const x = list.find((y) => y.id === id);
    if (!x) return this.missing();
    if (method === "DELETE") x.deleted_at = this.iso();
    else if (method !== "PATCH") return this.blocked();
    else if (body.restore === true) x.deleted_at = null;
    else {
      for (const k of ["name", "name_en", "design_date", "brand_id", "campaign_id", "platforms_done", "note", "cover_r2_key", "status"]) if (k in body) (x as Row)[k] = body[k];
      if ("blocks" in body) x.blocks = sanitizeBlocks(body.blocks) as TrialStorefront["blocks"];
      if (body.status === "live") for (const y of list) if (y !== x && y.status === "live" && y.brand_id === x.brand_id) y.status = "old";
    }
    x.updated_at = this.iso();
    return ok({ ok: true }, true);
  }
  private async pieceTypes(body: Row): Promise<TrialAnswer> {
    const before = this.st.pieceTypes ?? normalizePieceTypes(await this.realList(PIECES));
    const r = applyUiListAction(before, body, "piece", PIECE_TYPE_RULES, this.iso(), null);
    if (!r.ok) return { status: r.status, body: { error: r.error } };
    this.st.pieceTypes = r.next;
    return ok({ data: r.next }, true);
  }
  private async recipes(body: Row): Promise<TrialAnswer> {
    const before = this.st.recipes ?? normalizeRecipes(await this.realList(RECIPES));
    const r = applyUiListAction(before, body, "recipe", RECIPE_RULES, this.iso(), null);
    if (!r.ok) return { status: r.status, body: { error: r.error } };
    this.st.recipes = r.next;
    return ok({ data: r.next }, true);
  }
  private async realList(path: string): Promise<unknown> { const d = (await this.deps.get(path))?.data; return Array.isArray(d) ? { items: d } : null; }
  /** โพสต์ทดลองที่มาแทนรอบนี้ (ลบไปแล้ว = รอบกลับมาว่าง) */
  private occOf(key: string): string | null { const id = this.st.occ[key]; return id && this.item(id) ? id : null; }
  private occurrence(body: Row): TrialAnswer {
    const key = `${str(body.recurring_id)}|${str(body.campaign_date)}`, id = this.st.occ[key];
    if (body.action !== "reset" || !id) return this.blocked();
    const it = this.item(id); if (it) this.drop(it);
    delete this.st.occ[key];
    return ok({ data: { removed_task: null } }, true);
  }

  // ── แผน Mass + AI ตัวอย่าง ──
  private async mass(body: Row): Promise<TrialAnswer> {
    const posts = arr(body.posts) as Row[], today = trialToday(this.deps.now);
    const f = this.full(posts.length); if (f) return f;
    const real = arr((await this.deps.get(`/api/creative-content?brand_id=${encodeURIComponent(str(body.brand_id))}`))?.data) as Row[];
    const key = (x: Row) => `${str(x.scheduled_at).slice(0, 10)}|${str(x.title).toLowerCase()}`;
    const have = new Set([...real, ...this.live().filter((x) => x.brand_id === body.brand_id)].map(key));
    const made: TrialItem[] = [], refs: Row[] = [], skipped: Row[] = [];
    for (const p of posts) {
      const date = str(p.date), title = str(p.title), caps = arr(p.captions) as Row[];
      const at = `${date}T${str(p.time) || "10:00"}`;
      const rec = p.recurring as { id?: unknown; date?: unknown } | undefined, rk = rec ? `${str(rec.id)}|${str(rec.date)}` : "";
      const why = !title ? "ไม่มีหัวข้อ" : !isRealDate(date) ? "วันที่ไม่ถูกต้อง" : date < today ? "วันที่ผ่านมาแล้ว" : !caps.length ? "ไม่มีแพลตฟอร์ม" : have.has(key({ scheduled_at: at, title })) ? "มีโพสต์หัวข้อนี้ในวันนี้แล้ว" : rk && this.occOf(rk) ? "รอบนี้มีคนลงโพสต์หรือสร้างงานไปแล้ว" : null;
      if (why) { skipped.push({ title, date, reason: why }); continue; }
      have.add(key({ scheduled_at: at, title }));
      const it = this.make({ title, brand_id: body.brand_id, scheduled_at: at, status: "draft", pillar_id: p.pillar_id ?? null, brief: p.brief ?? null, ref_image_keys: cleanRefs(p.ref_image_keys, p.ref_links).images, ref_links: cleanRefs(p.ref_image_keys, p.ref_links).links, platform_formats: p.platform_formats ?? {}, post_type: p.post_type ?? null, platforms: [...new Set(caps.map((c) => str(c.platform)))], captions: caps });
      await this.labels(it, { products: strs(p.parent_sku_ids).map((x) => ({ parent_sku_id: x, sku_id: null })) });
      if (rk) this.st.occ[rk] = it.id;
      made.push(it); if (p.ref) refs.push({ ref: p.ref, id: it.id });
    }
    if (made.length) this.st.steps.plan = true;
    return ok({ data: { created: made.length, ids: made.map((x) => x.id), refs, content_nos: made.map((x) => x.content_no), skipped, caption_error: null, product_error: null, product_links: made.reduce((n, x) => n + arr(x.products).length, 0) } }, true);
  }
  private async pickedProducts(body: Row): Promise<IdeaProduct[]> {
    const ids = strs(body.product_ids).slice(0, 30);
    const rows = ids.length ? arr((await this.deps.get(`/api/pickers/parent-skus?ids=${ids.join(",")}&limit=100`))?.data) as Row[] : [];
    return rows.map((x) => ({ id: str(x.id), code: str(x.code), name: str(x.name) })).filter((x) => x.code);
  }
  /** ไอเดียรายวันตัวอย่าง ฿0 · prompt_only / answer ไม่เสียเงินและไม่บันทึก = ใช้ของจริง */
  private async dayIdeas(body: Row): Promise<TrialAnswer> {
    if (body.prompt_only === true || typeof body.answer === "string") return { pass: true };
    const asks = cleanAsks(body.asks, str(body.start), str(body.end));
    if (!asks.length) return this.no("ยังไม่มีโพสต์ให้คิดไอเดีย — ตั้งจำนวนที่จะลงก่อน", "No posts to think about yet — set the counts first", 400);
    return ok({ ideas: sampleDayIdeas(asks, strs(body.taken), await this.pickedProducts(body)), missing: 0, calls: 0, model: "", warnings: [this.t("ไอเดียตัวอย่างจากระบบ ไม่ได้เรียก AI จริง (฿0)", "Sample ideas — no real AI call (฿0)")] });
  }
  private async aiPlan(body: Row): Promise<TrialAnswer> {
    const r = sampleMassRows(body, { productCodes: (await this.pickedProducts(body)).map((x) => x.code), fixed: cleanFixed(body.fixed, str(body.start), str(body.end), () => true), photos: strs(body.photo_keys).length, pieces: askedPieces(this.st.pieceTypes ?? normalizePieceTypes(await this.realList(PIECES)), cleanPieceFreqs(body.pieces)), links: cleanLinks(body.links) });
    if ("error" in r) return { status: 400, body: { error: r.error } };
    return ok({ rows: r.rows, posts: r.posts, model: this.t("ตัวอย่างจากระบบ ฿0", "System sample ฿0"), warnings: r.warnings });
  }
  private async ideas(body: Row): Promise<TrialAnswer> {
    const month = str(body.month);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return this.no("เดือนไม่ถูกต้อง", "Invalid month", 400);
    const list = sampleIdeas(month, trialToday(this.deps.now), Math.min(15, Math.max(3, Math.round(Number(body.count) || 8))));
    if (!list.length) return this.no("เดือนนี้ผ่านไปแล้ว — เลือกเดือนปัจจุบันหรือเดือนหน้า", "That month is over — pick this month or later", 400);
    const f = this.full(list.length); if (f) return f;
    const plats = arr(body.platforms).map((p) => (typeof p === "string" ? p : str((p as Row)?.code))).filter(Boolean);
    const ids: string[] = [];
    for (const x of list) {
      const it = this.make({ title: x.title, brand_id: body.brand_id ?? null, scheduled_at: `${x.date}T10:00`, plan_state: "proposal", plan_reason: x.reason, platforms: plats.slice(0, 2) });
      await this.labels(it, {}); ids.push(it.id);
    }
    return ok({ data: { created: ids.length, ids } }, true);
  }
  private async titleOf(id: string): Promise<string> {
    if (isTrialId(id)) return this.item(id)?.title ?? "";
    return str(((await this.deps.get(`/api/creative-content/${encodeURIComponent(id)}`))?.data as Row | undefined)?.title);
  }
  private async captionOptions(body: Row): Promise<TrialAnswer> {
    const id = str(body.content_id), it = this.item(id);
    if (body.prompt_only === true && !isTrialId(id)) return { pass: true };   // ขอ prompt ของโพสต์จริง = ฟรี ไม่บันทึก
    if (isTrialId(id) && !it) return this.missing();
    const title = await this.titleOf(id), platforms = strs(body.platforms), n = Number(body.variants) === 1 ? 1 : 3;
    if (body.prompt_only === true) {
      const prompt = [`เขียนแคปชั่นโซเชียลภาษาไทยของโพสต์ "${title}"`, it?.brand_label ? `แบรนด์: ${it.brand_label}` : "", it?.parent_sku_name ? `สินค้า: ${it.parent_sku_code ?? ""} ${it.parent_sku_name}` : "", str(it?.brief) ? `บรีฟ: ${str(it?.brief).replace(/<[^>]+>/g, " ")}` : "", str(body.extra) ? `คำสั่งเพิ่ม: ${str(body.extra)}` : "", captionOptionsFormat(platforms, n)].filter(Boolean).join("\n");
      return ok({ data: { prompt, image_keys: [], platforms, variants: n } });
    }
    const results = platforms.map((platform) => ({ platform, variants: Array.from({ length: n }, (_, v) => ({ paragraphs: sampleCaption(platform, title, v).split("\n"), hashtags: SAMPLE_TAGS })) }));
    return ok({ data: { results, images: 0, quota: { used: 0, limit: null, remaining: null, on: true }, warning: this.t("แคปชั่นตัวอย่างจากระบบ ไม่ได้เรียก AI จริง (฿0)", "Sample captions — no real AI call (฿0)") } });
  }
  private async captionDraft(body: Row): Promise<TrialAnswer> {
    const id = str(body.content_id), it = this.item(id), op = str(body.op) || "draft";
    if (isTrialId(id) && !it) return this.missing();
    if (op === "hashtags") return ok({ data: { hashtags: SAMPLE_TAGS } });
    if (op === "shorten") return ok({ data: { caption: str(body.text).slice(0, Math.max(1, Number(body.max) || 100)) } });
    if ((op === "restore" || body.apply === true) && !it) return this.realOnly();
    const upsert = (platform: string, caption: string, hashtags: string) => {
      const c = it!.captions.find((x) => x.platform === platform);
      if (c) Object.assign(c, { caption, hashtags }); else it!.captions.push(...this.caps([{ platform, caption, hashtags }]));
    };
    if (op === "restore") { const b = arr(body.before) as Row[]; b.forEach((x) => upsert(str(x.platform), str(x.caption), str(x.hashtags))); return ok({ data: { restored: b.length } }, true); }
    if (op !== "draft") return this.blocked();
    const s = normalizeDraftSettings(body.settings ?? null), title = await this.titleOf(id);
    const old = (p: string) => str(it?.captions.find((c) => c.platform === p)?.caption);
    const results = (strs(body.platforms).length ? strs(body.platforms) : strs(it?.platforms)).map((platform) => {
      const has = !!old(platform);
      return { platform, caption: has && s.existing === "skip" ? "" : sampleCaption(platform, title, has ? 1 : 0), hashtags: SAMPLE_TAGS, ...(has && s.existing === "skip" ? { skipped: "has_caption" } : {}), ...(has && s.existing === "alternative" ? { alternative: true } : {}) };
    });
    let before: Row[] | undefined;
    if (body.apply === true) {
      before = [];
      for (const r of results) if (!("skipped" in r) && !("alternative" in r)) { const c = it!.captions.find((x) => x.platform === r.platform); before.push({ platform: r.platform, caption: str(c?.caption), hashtags: str(c?.hashtags) }); upsert(r.platform, r.caption, r.hashtags.join(" ")); }
    }
    return ok({ data: { results, template: null, images: 0, before, est_thb: 0, quota: { remaining: null, limit: null } } }, body.apply === true);
  }
  private describe(body: Row): TrialAnswer {
    const keys = strs(body.keys);
    return ok({ data: { items: keys.map((key, i) => ({ key, description: this.t(`รูปที่ ${i + 1}: คำบรรยายตัวอย่าง (โหมดทดลอง)`, `Photo ${i + 1}: sample description (trial)`) })), read: keys.length, failed: [] } });
  }
  /** ปุ่มที่แค่ "จำ" ค่าเข้าระบบ → ตอบค่าปัจจุบันของจริงกลับไป ไม่บันทึก */
  private async keepAsIs(url: string): Promise<TrialAnswer> {
    const j = await this.deps.get(url);
    return j?.data ? ok(j) : this.blocked();
  }

  // ── โพสต์ / คิว / สตอรี่ (จำลอง) ──
  private publish(body: Row): TrialAnswer {
    const it = this.item(str(body.content_id));
    if (!it) return isTrialId(body.content_id) ? this.missing() : this.realOnly();
    const platform = str(body.platform), at = Number(body.scheduled_time) || 0;
    if (at) { const r = this.queue(it.id, [{ platform, format: body.format ?? null, caption_text: body.caption_text ?? "", media: body.media ?? [], run_at: new Date(at * 1000).toISOString() }]); return r.pass || r.status !== 200 ? r : ok({ ok: true, url: trialPostUrl(it.id), scheduled: true }, true); }
    const err = failOnce(this.st, it.id, platform);
    if (err) { setPosted(it, platform, "failed", this.deps.now); return { status: 400, body: { error: err }, wrote: true }; }
    setPosted(it, platform, "posted", this.deps.now);
    this.st.steps.post = true;
    return ok({ ok: true, url: trialPostUrl(it.id), scheduled: false }, true);
  }
  private queue(id: string, items: Row[]): TrialAnswer {
    const it = this.item(id);
    if (!it) return isTrialId(id) ? this.missing() : this.realOnly();
    if (!items.length || items.some((x) => !str(x.platform) || !Number.isFinite(Date.parse(str(x.run_at))))) return this.no("ข้อมูลคิวไม่ครบ", "Queue data is incomplete", 400);
    const made = items.map((x): TrialJob => {
      for (const j of this.st.jobs) if (j.content_id === id && j.platform === x.platform && (j.format ?? "") === (str(x.format)) && (j.status === "queued" || j.status === "failed")) j.status = "cancelled";
      const j: TrialJob = { id: this.id("job"), content_id: id, platform: str(x.platform), format: str(x.format) || null, caption_text: str(x.caption_text), media: arr(x.media), run_at: new Date(str(x.run_at)).toISOString(), status: "queued", attempts: 0, result_url: null, last_error: null, posted_at: null, created_by_name: this.t("จำลอง (โหมดทดลอง)", "Simulated (trial)"), created_at: this.iso(), updated_at: this.iso() };
      this.st.jobs.push(j);
      setPosted(it, j.format === "story" ? `${j.platform}_story` : j.platform, "scheduled", this.deps.now);
      return j;
    });
    return ok({ data: made.map((j) => this.job(j)) }, true);
  }
  private patchJob(id: string, body: Row): TrialAnswer {
    const j = this.st.jobs.find((x) => x.id === id);
    if (!j) return isTrialId(id) ? this.missing() : this.realOnly();
    const it = this.item(j.content_id), key = j.format === "story" ? `${j.platform}_story` : j.platform;
    if (j.status === "posted") return this.no("งานนี้โพสต์ไปแล้ว", "Already posted", 400);
    if (body.action === "cancel") { j.status = "cancelled"; if (it) setPosted(it, key, null, this.deps.now); }
    else if (body.action === "caption") j.caption_text = str(body.caption_text);
    else if (body.action === "retry") {
      if (!it) return this.missing();
      const at = Date.parse(str(body.run_at));
      j.status = "queued"; j.last_error = null; j.run_at = new Date(Number.isFinite(at) ? at : this.deps.now).toISOString();
      setPosted(it, key, "scheduled", this.deps.now);
      runTrialQueue(this.st, this.deps.now);
    } else return this.blocked();
    j.updated_at = this.iso();
    return ok({ data: this.job(j) }, true);
  }
  private storyData(it: TrialItem): Row {
    const images = it.attachments.filter((a) => (a.kind === "image" || a.kind === "video") && a.r2_key).map((a) => ({ key: a.r2_key as string, type: a.kind }));
    const s = sanitizeStorySettings(it.story_settings);
    // รูปที่อัปตอนทดลองเก็บในเครื่อง (data:) — ตัวกรองคีย์ของจริงอาจตัดทิ้ง จึงยึดรูปที่แนบไว้
    const asked = strs((it.story_settings as Row | null)?.keys).filter((k) => images.some((x) => x.key === k));
    const keys = asked.length ? asked : images.slice(0, 1).map((x) => x.key);
    return { settings: { ...s, keys }, link_options: [], images, preview_urls: keys.map((k) => r2ImageUrl(k, 1080)) };
  }
  private story(method: string, body: Row): TrialAnswer {
    const it = this.item(str(body.content_id));
    if (!it) return isTrialId(body.content_id) ? this.missing() : this.realOnly();
    it.story_settings = body.settings ?? null;
    const d = this.storyData(it), settings = d.settings as { keys: string[]; text: string };
    if (method === "PUT") return ok({ data: { settings: d.settings, preview_urls: d.preview_urls } }, true);
    const platforms = strs(body.platforms);
    if (!settings.keys.length) return this.no("เลือกรูปหรือคลิปที่จะลง Story ก่อน", "Pick an image or clip first", 400);
    if (!platforms.length) return this.no("ติ๊กอย่างน้อย 1 แพลตฟอร์ม", "Tick at least 1 platform", 400);
    const later = !!str(body.run_at);
    const before = this.st.jobs.length;
    const r = this.queue(it.id, platforms.map((platform) => ({ platform, format: "story", caption_text: settings.text, media: settings.keys.map((key) => ({ key, type: "image" })), run_at: later ? body.run_at : this.iso() })));
    if (r.pass || r.status !== 200) return r;
    runTrialQueue(this.st, this.deps.now);
    return ok({ data: { jobs: this.st.jobs.slice(before).map((j) => this.job(j)), now: !later } }, true);
  }
}

/** ใส่ชุดตัวอย่าง 8 โพสต์ (ไม่นับเป็นการทำเช็กลิสต์) · คืน id ที่เพิ่ม (ไว้ย้อนกลับ) */
export function addTrialSamples(st: TrialState, now: number, brand: { id: string; name: string; color?: string | null } | null): string[] {
  const today = trialToday(now), iso = new Date(now).toISOString(), ids: string[] = [];
  for (const s of sampleSeeds(today)) {
    const id = `${TRIAL_PREFIX}post-${now.toString(36)}-${++st.seq}`;
    const it: TrialItem = {
      id, content_no: `ลอง-${String(st.items.length + 1).padStart(4, "0")}`, title: s.title, brief: s.brief, brand_id: brand?.id ?? null, brand_label: brand?.name ?? null, brand_color: brand?.color ?? null,
      status: s.status, platforms: s.platforms, post_type: null, plan_state: s.plan ? "plan" : null, scheduled_at: `${s.date}T${s.time}`, published_at: null, post_status: {}, platform_images: {}, platform_formats: {}, posted_links: {},
      is_template: false, created_at: iso, updated_at: iso, attachments: [],
      captions: s.caption ? s.platforms.map((platform, i) => ({ id: `${id}-c${i}`, platform, caption: sampleCaption(platform, s.title), hashtags: SAMPLE_TAGS.join(" "), caption_type: "short", sort_order: i })) : [],
    };
    st.items.push(it); ids.push(id);
    for (const p of s.platforms) {
      if (s.posted) setPosted(it, p, "posted", now);
      if (!s.queued && !s.failed) continue;
      setPosted(it, p, s.failed ? "failed" : "scheduled", now);
      if (s.failed) st.failedOnce.push(`${id}|${p}`);   // กดส่งใหม่แล้วต้องผ่าน
      st.jobs.push({ id: `${id}-j-${p}`, content_id: id, platform: p, format: null, caption_text: sampleCaption(p, s.title), media: [], run_at: new Date(`${s.date}T${s.time}:00+07:00`).toISOString(), status: s.failed ? "failed" : "queued", attempts: s.failed ? 1 : 0, result_url: null, last_error: s.failed ? TRIAL_FAIL_REASON : null, posted_at: null, created_by_name: "จำลอง (โหมดทดลอง)", created_at: iso, updated_at: iso });
    }
  }
  return ids;
}
export function removeTrialItems(st: TrialState, ids: string[]): void {
  const s = new Set(ids);
  st.items = st.items.filter((x) => !s.has(x.id)); st.jobs = st.jobs.filter((x) => !s.has(x.content_id));
}
