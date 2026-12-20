/**
 * 📦 เครื่องมือ "ของของฉัน" ของประตูผู้ช่วย (MCP /api/mcp) — เจ้าของเลือก 2026-12-20 · สั่งผ่านแชตได้ทุกอย่าง
 *   stuff_find    อ่าน: หาของ / ดูของในกล่อง / รายชื่อกล่อง+สถานะ (ลิงก์เปิดแอปตรงมุมมอง)
 *   stuff_item    เขียน: เพิ่ม · แก้ · ย้ายกล่อง · เปลี่ยนสถานะ · ลบ (ถังขยะ) · กู้คืน ของ
 *   stuff_box     เขียน: ดู · สร้าง · เปลี่ยนชื่อ · ลบ · กู้คืน กล่อง/ชั้น (ลบที่ยังมีของ = ต้องบอก move_to)
 *   stuff_history อ่าน: ประวัติของ 1 ชิ้น (ใครเพิ่ม/ย้าย/แก้ เมื่อไร จากแอปไหน) — เจ้าของเลือกรอบ 2
 *   stuff_find open_on_screen=true → เปิดแอปบนจอ ERP ที่เปิดค้างไว้ (lib/screen-open-server) — รอบ 2
 *   stuff_item move + qty < จำนวนที่มี = ย้ายบางส่วน (แยกรายการ · lib/stuff-server runStuffSplitMove) — รอบ 2
 *   stuff_status  เขียน: ดู · สร้าง · เปลี่ยนชื่อ/สี · ลบ · กู้คืน สถานะ (ลบที่ยังมีของใช้ = ต้องบอก move_to)
 *   ของส่วนตัว: เห็น/แก้ได้แค่ของคนที่เชื่อมต่อ · สิทธิ์ stuff.use · ไม่มีขั้นยืนยัน (ของส่วนตัว ย้อนได้ทุกครั้ง)
 *   ยกเว้นชื่อกล่อง/สถานะที่ยังไม่มี → ถามผู้ใช้ก่อน แล้วเรียกซ้ำด้วย create_missing=true
 *   ทุกการเขียน: audit ai_connect.stuff (ขั้นย้อนกลับใน metadata.undo + via) → undo_last "ย้อนเมื่อกี้"
 *   ตรรกะ = lib/stuff-server (ตัวเดียวกับหน้าเว็บ /misc/stuff)
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { viaLabel } from "@/lib/ai-connect-server";
import { writeAudit } from "@/lib/audit";
import {
  STUFF_COLORS, STUFF_PERM, STUFF_TABLE, countBy, matchByName, searchStuff, stuffLink, stuffName,
  type StuffBox, type StuffData, type StuffItem, type StuffKind, type StuffStatus,
} from "@/lib/stuff";
import { loadStuff, runStuffOp, runStuffSplitMove, undoStuffSteps, parseUndoSteps, type StuffOp, type StuffOpOk } from "@/lib/stuff-server";
import { sendScreenOpen } from "@/lib/screen-open-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const link = (p: string) => `${appBaseUrl()}${p}`;
const str = (v: unknown, n = 300) => (v == null ? "" : String(v)).trim().slice(0, n);

export const STUFF_UNDO_ACTION = "ai_connect.stuff";

export const STUFF_TOOLS = [
  {
    name: "stuff_find",
    title: "Find the user's personal items (My stuff)",
    description: "The user's own personal inventory in the ERP app 'My stuff' (ของของฉัน): gadgets, cables, chargers, tools — each with a name, photos, the box/shelf it is kept in, a status the user made up (e.g. ใช้อยู่ / เก็บไว้ / เสีย / ให้คนอื่นแล้ว) and a quantity. Private: only the connected user's own items. Use for 'สายไฟ PC อยู่ไหน', 'กล่อง A มีอะไรบ้าง', 'ของที่เสียมีอะไรบ้าง'. query = words to look for (any order; matches name, English name, note, box, status). box / status = only that box / status (name or id). Empty = every box and status with counts plus the newest items. Every item has erp_link; box_link opens the app at that box. open_on_screen=true also opens the app (at the box / the single item found) in the user's open ERP tab — use for 'เปิดหน้าของของฉัน', 'เปิดกล่อง A'. Read only.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to look for, e.g. 'สายไฟ', 'usb c charger'" },
        box: { type: "string", description: "Box/shelf name or id" },
        status: { type: "string", description: "Status name or id" },
        include_trash: { type: "boolean", description: "Also list items in the trash (to restore)" },
        open_on_screen: { type: "boolean", description: "true = also open the app (box / item / list) on the user's open ERP screen" },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Default 30" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "stuff_item",
    title: "Add, change, move, set status, delete or restore a personal item",
    description: "Change the user's personal items in 'My stuff'. op: add (name required; box, status, qty, note, name_en optional) · update (item + any of name, name_en, qty, note) · move (item + box; box='none' = no box; qty = move only that many — the rest stays, the moved part becomes its own entry in the new box) · set_status (item + status; status='none' = no status) · delete (item → trash, restorable) · restore (item from the trash). item = item name (or id from stuff_find); several matches → did_you_mean, ask the user. box / status = name or id. A box or status name that does not exist yet → the result asks to create it: ask the user, then call again with create_missing=true. Saved at once, no confirmation step (personal data; say what you did; the user can say ย้อนเมื่อกี้ = undo_last). Photos cannot pass through chat: after add, give the user erp_link (opens the item to snap/attach a photo on the phone) — offer send_to_me to send it to LINE. If the user sent a photo, describe what you see and use it to name the item (name + name_en), and put your guess in note.",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["add", "update", "move", "set_status", "delete", "restore"] },
        item: { type: "string", description: "Item name or id (all ops except add)" },
        name: { type: "string", description: "Thai/user-language name (add, update)" },
        name_en: { type: "string", description: "English name (optional)" },
        box: { type: "string", description: "Box/shelf name or id · 'none' = no box" },
        status: { type: "string", description: "Status name or id · 'none' = no status" },
        qty: { type: "integer", minimum: 0, maximum: 100000, description: "add/update: how many · move: how many to move (less than all = split)" },
        note: { type: "string" },
        create_missing: { type: "boolean", description: "true = create the box/status named that does not exist yet (only after the user agreed)" },
      },
      required: ["op"],
      additionalProperties: false,
    },
  },
  {
    name: "stuff_history",
    title: "History of one personal item",
    description: "Who added, moved, edited, split, deleted or restored one item in 'My stuff', when, and from which app (web or a chat assistant) — newest first. Use for 'สายไฟ PC เคยอยู่ไหนบ้าง', 'ใครย้ายที่ชาร์จ'. item = item name or id (trash included). Read only.",
    inputSchema: {
      type: "object",
      properties: {
        item: { type: "string", description: "Item name or id" },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 20" },
      },
      required: ["item"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "stuff_box",
    title: "List, create, rename, delete or restore boxes/shelves (My stuff)",
    description: "Boxes/shelves/drawers where the user keeps personal items. op: list · add (name, name_en?) · rename (box + name and/or name_en) · delete (box → trash; if items are still inside, the result says how many — ask where they go and call again with move_to = another box name/id or 'none') · restore (box from the trash). Saved at once; undo_last reverses it (moved items go back too).",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["list", "add", "rename", "delete", "restore"] },
        box: { type: "string", description: "Box name or id (rename, delete, restore)" },
        name: { type: "string" },
        name_en: { type: "string" },
        move_to: { type: "string", description: "delete only: where the items inside go — box name/id or 'none'" },
      },
      required: ["op"],
      additionalProperties: false,
    },
  },
  {
    name: "stuff_status",
    title: "List, create, rename, delete or restore item statuses (My stuff)",
    description: `Statuses the user invents for personal items (defaults ใช้อยู่ / เก็บไว้ / เสีย / ให้คนอื่นแล้ว; e.g. add รอซ่อม). op: list · add (name, name_en?, color?) · rename (status + name / name_en / color) · delete (status → trash; if items still use it, ask which status they get and call again with move_to = status name/id or 'none') · restore. Colours: ${STUFF_COLORS.join(", ")}. Saved at once; undo_last reverses it.`,
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["list", "add", "rename", "delete", "restore"] },
        status: { type: "string", description: "Status name or id (rename, delete, restore)" },
        name: { type: "string" },
        name_en: { type: "string" },
        color: { type: "string", enum: [...STUFF_COLORS] },
        move_to: { type: "string", description: "delete only: the status items get instead — name/id or 'none'" },
      },
      required: ["op"],
      additionalProperties: false,
    },
  },
] as const;

export type StuffToolName = (typeof STUFF_TOOLS)[number]["name"];
export const isStuffTool = (v: string): v is StuffToolName => STUFF_TOOLS.some((t) => t.name === v);

// ── ช่วยแปลงข้อมูลเป็นคำตอบ ──
type Maps = { box: Map<string, StuffBox>; status: Map<string, StuffStatus> };
const mapsOf = (d: StuffData): Maps => ({ box: new Map(d.boxes.map((b) => [b.id, b])), status: new Map(d.statuses.map((s) => [s.id, s])) });
function itemOut(ctx: AiConnectCtx, it: StuffItem, m: Maps) {
  const lang = ctx.lang === "th" ? "th" : "en";
  const b = it.box_id ? m.box.get(it.box_id) : undefined;
  const s = it.status_id ? m.status.get(it.status_id) : undefined;
  return {
    id: it.id, name: it.name, name_en: it.name_en, qty: it.qty, box: b ? stuffName(b, lang) : null, status: s ? stuffName(s, lang) : null,
    note: it.note, photos: it.photo_keys.length, in_trash: !it.is_active || undefined, erp_link: link(stuffLink({ item: it.id })),
  };
}
const boxOut = (b: StuffBox, n: number) => ({ id: b.id, name: b.name, name_en: b.name_en, items: n, box_link: link(stuffLink({ view: "box", box: b.id })) });
const statusOut = (s: StuffStatus, n: number) => ({ id: s.id, name: s.name, name_en: s.name_en, color: s.color, items: n });

/** หา 1 แถวจากชื่อ — ไม่เจอ / เจอหลายตัว คืนข้อความให้ AI ถามผู้ใช้ */
function pickOne<T extends { id: string; name: string; name_en?: string | null }>(ctx: AiConnectCtx, rows: readonly T[], q: string, what: string): { row: T } | { res: Result } {
  if (!q) return { res: err(`Give the ${what}.`) };
  const hits = matchByName(rows, q);
  if (hits.length === 1) return { row: hits[0] };
  if (!hits.length) return { res: json({ result: "not_found", say: T(ctx, `ไม่เจอ${what === "item" ? "ของ" : what === "box" ? "กล่อง" : "สถานะ"} "${q}" ครับ`, `No ${what} called "${q}".`), choices: rows.slice(0, 15).map((r) => r.name) }) };
  return { res: json({ result: "did_you_mean", say: T(ctx, `มีหลายอันที่ชื่อคล้าย "${q}" — หมายถึงอันไหนครับ`, `Several match "${q}" — which one?`), did_you_mean: hits.slice(0, 10).map((r) => ({ id: r.id, name: r.name, name_en: r.name_en ?? null })) }) };
}

async function auditOp(ctx: AiConnectCtx, kind: StuffKind, op: string, r: StuffOpOk, summary: string) {
  await writeAudit(ctx.admin, {
    action: STUFF_UNDO_ACTION, entityType: STUFF_TABLE[kind], entityId: String(r.row.id), actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { ...r.meta, op, kind, summary, undo: r.undo, via: viaLabel(ctx.token.client) },
  });
}

/** ทำคำสั่ง + ลง audit + คำตอบ (ข้อความที่ AI พูดได้เลย) */
async function apply(ctx: AiConnectCtx, kind: StuffKind, opName: string, op: StuffOp, say: (row: Record<string, unknown>) => string, extra: Record<string, unknown> = {}): Promise<Result> {
  const r = await runStuffOp(ctx.admin, ctx.user.id, op);
  if (!r.ok) {
    if (r.code === "in_use") return json({ result: "in_use", items: r.in_use, say: r.error, next: "Ask the user where the items go, then call again with move_to (name/id or 'none')." });
    return err(r.error);
  }
  const text = say(r.row);
  await auditOp(ctx, kind, opName, r, text);
  return json({ result: "saved", say: text, ...extra, undo: "undo_last (ย้อนเมื่อกี้) reverses it." });
}

// ── รันเครื่องมือ ──
export async function runStuffTool(ctx: AiConnectCtx, name: StuffToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can(STUFF_PERM)) return err("This account can't use My stuff (permission stuff.use) — ask an admin to turn it on.");
  if (name !== "stuff_find" && ctx.mode === "read") return err("This connection is read-only.");
  const { data, error } = await loadStuff(ctx.admin, ctx.user.id);
  if (error || !data) return err("Couldn't load My stuff right now — try again.");
  const active: StuffData = { items: data.items.filter((i) => i.is_active), boxes: data.boxes.filter((b) => b.is_active), statuses: data.statuses.filter((s) => s.is_active) };
  const trashed: StuffData = { items: data.items.filter((i) => !i.is_active), boxes: data.boxes.filter((b) => !b.is_active), statuses: data.statuses.filter((s) => !s.is_active) };
  const m = mapsOf(data);
  const lang = ctx.lang === "th" ? "th" : "en";

  if (name === "stuff_find") {
    const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
    const perBox = countBy(active.items, "box_id");
    const perStatus = countBy(active.items, "status_id");
    let list = searchStuff(active, str(args.query), lang);
    if (args.include_trash === true) list = [...list, ...searchStuff(trashed, str(args.query), lang)];
    let boxNote: Record<string, unknown> | null = null;
    if (str(args.box)) {
      const p = str(args.box) === "none" ? null : pickOne(ctx, active.boxes, str(args.box), "box");
      if (p && "res" in p) return p.res;
      list = list.filter((i) => (p ? i.box_id === p.row.id : !i.box_id));
      if (p) boxNote = boxOut(p.row, perBox.get(p.row.id) ?? 0);
    }
    if (str(args.status)) {
      const p = str(args.status) === "none" ? null : pickOne(ctx, active.statuses, str(args.status), "status");
      if (p && "res" in p) return p.res;
      list = list.filter((i) => (p ? i.status_id === p.row.id : !i.status_id));
    }
    const filtered = !!(str(args.query) || str(args.box) || str(args.status));
    if (!filtered) list = [...active.items].sort((a, b) => b.created_at.localeCompare(a.created_at));
    let screen: Record<string, unknown> | undefined;
    if (args.open_on_screen === true) {
      const boxId = boxNote ? String(boxNote.id) : null;
      const one = filtered && !boxId && list.length === 1 ? list[0] : null;
      const path = boxId ? stuffLink({ view: "box", box: boxId }) : one ? stuffLink({ item: one.id }) : stuffLink();
      const label = boxId ? `ของของฉัน · ${String(boxNote?.name ?? "")}` : one ? `ของของฉัน · ${one.name}` : "ของของฉัน";
      const sent = await sendScreenOpen(ctx.user.id, path, label, viaLabel(ctx.token.client));
      screen = sent.ok ? { opened_on_screen: true, say_screen: T(ctx, "เปิดบนจอ ERP ให้แล้วครับ", "Opened on your ERP screen.") }
        : { opened_on_screen: false, open_link: link(path), say_screen: T(ctx, "เปิดบนจอไม่ได้ (ไม่มีหน้า ERP เปิดค้างไว้?) — แตะลิงก์แทนได้ครับ", "Couldn't open it on screen (no ERP tab open?) — use the link.") };
    }
    return json({
      ...(screen ?? {}),
      total: list.length, items: list.slice(0, limit).map((i) => itemOut(ctx, i, m)),
      ...(boxNote ? { box: boxNote } : {}),
      ...(!filtered ? { boxes: active.boxes.map((b) => boxOut(b, perBox.get(b.id) ?? 0)), statuses: active.statuses.map((s) => statusOut(s, perStatus.get(s.id) ?? 0)), items_without_box: active.items.filter((i) => !i.box_id).length } : {}),
      app_link: link(stuffLink()),
    });
  }

  if (name === "stuff_history") {
    const p = pickOne(ctx, data.items, str(args.item), "item");
    if ("res" in p) return p.res;
    const it = p.row;
    const limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
    const { data: logs, error: le } = await ctx.admin.from("audit_logs").select("action, metadata, created_at")
      .eq("entity_type", STUFF_TABLE.items).eq("entity_id", it.id).order("created_at", { ascending: false }).limit(limit);
    if (le) return err("Couldn't read the history right now — try again.");
    const boxName = (id: unknown) => (typeof id === "string" && m.box.get(id) ? stuffName(m.box.get(id)!, lang) : null);
    const events = (logs ?? []).map((l) => {
      const md = (l.metadata ?? {}) as Record<string, unknown>;
      const changes = Array.isArray(md.changes) ? (md.changes as { field: string; old: unknown; new: unknown }[]) : [];
      return {
        when: l.created_at, who: md.actor ?? null, via: md.via ?? null,
        what: String(md.summary ?? md.op ?? l.action),
        changes: changes.length ? changes.map((c) => c.field === "box_id" ? { field: "box", old: boxName(c.old), new: boxName(c.new) } : c) : undefined,
        split: md.split ?? (md.split_from ? { split_from: md.split_from, qty: md.qty } : undefined),
      };
    });
    return json({ item: itemOut(ctx, it, m), events, note: events.length ? undefined : T(ctx, "ยังไม่มีประวัติครับ", "No history yet.") });
  }

  if (name === "stuff_item") {
    const op = str(args.op);
    // กล่อง/สถานะจากชื่อ: "none" = ว่าง · ไม่มี = ถามก่อนสร้าง (create_missing)
    const resolveRef = async (kind: "boxes" | "statuses", raw: string): Promise<{ id: string | null; created?: string } | { res: Result }> => {
      if (raw === "none") return { id: null };
      const rows: (StuffBox | StuffStatus)[] = kind === "boxes" ? active.boxes : active.statuses;
      const hits = matchByName(rows, raw);
      const exact = hits.filter((h) => h.name.replace(/\s+/g, "").toLowerCase() === raw.replace(/\s+/g, "").toLowerCase() || h.id === raw);
      if (exact.length === 1 || hits.length === 1) return { id: (exact[0] ?? hits[0]).id };
      if (hits.length > 1) return { res: json({ result: "did_you_mean", say: T(ctx, `มี${kind === "boxes" ? "กล่อง" : "สถานะ"}ชื่อคล้าย "${raw}" หลายอัน — อันไหนครับ`, `Several ${kind} match "${raw}" — which one?`), did_you_mean: hits.slice(0, 10).map((h) => h.name) }) };
      if (args.create_missing !== true) {
        return { res: json({ result: "needs_create", say: T(ctx, `ยังไม่มี${kind === "boxes" ? "กล่อง" : "สถานะ"} "${raw}" — สร้างใหม่เลยไหมครับ`, `There's no ${kind === "boxes" ? "box" : "status"} "${raw}" yet — create it?`), existing: rows.map((r) => r.name), next: "Ask the user; if yes call again with create_missing=true." }) };
      }
      const c = await runStuffOp(ctx.admin, ctx.user.id, { op: "add", kind, body: { name: raw } });
      if (!c.ok) return { res: err(c.error) };
      await auditOp(ctx, kind, "add", c, T(ctx, `สร้าง${kind === "boxes" ? "กล่อง" : "สถานะ"} "${raw}"`, `Created ${kind === "boxes" ? "box" : "status"} "${raw}"`));
      return { id: String(c.row.id), created: raw };
    };

    if (op === "add") {
      const nm = str(args.name, 120);
      if (!nm) return err("Give the item name.");
      const body: Record<string, unknown> = { name: nm, name_en: str(args.name_en, 120) || null, note: str(args.note, 2000) || null };
      if (args.qty != null) body.qty = args.qty;
      const created: string[] = [];
      if (str(args.box)) { const r = await resolveRef("boxes", str(args.box)); if ("res" in r) return r.res; body.box_id = r.id; if (r.created) created.push(r.created); }
      if (str(args.status)) { const r = await resolveRef("statuses", str(args.status)); if ("res" in r) return r.res; body.status_id = r.id; if (r.created) created.push(r.created); }
      else if (active.statuses[0]) body.status_id = active.statuses[0].id;
      const r = await runStuffOp(ctx.admin, ctx.user.id, { op: "add", kind: "items", body });
      if (!r.ok) return err(r.error);
      const boxName = body.box_id ? stuffName(active.boxes.find((b) => b.id === body.box_id) ?? { name: str(args.box) }, lang) : null;
      const text = boxName ? T(ctx, `จด "${nm}" ไว้ใน${boxName}แล้วครับ`, `Saved "${nm}" in ${boxName}.`) : T(ctx, `จด "${nm}" แล้วครับ (ยังไม่ระบุกล่อง)`, `Saved "${nm}" (no box yet).`);
      await auditOp(ctx, "items", "add", r, text);
      return json({
        result: "saved", say: text, item_id: r.row.id, erp_link: link(stuffLink({ item: String(r.row.id) })), created: created.length ? created : undefined,
        photo: T(ctx, "แตะลิงก์เพื่อถ่าย/แนบรูปของชิ้นนี้ (เสนอส่งเข้าไลน์ด้วย send_to_me ได้)", "Open the link to snap/attach a photo (offer send_to_me to send it to LINE)."),
        undo: "undo_last (ย้อนเมื่อกี้) reverses it.",
      });
    }

    const pool = op === "restore" ? trashed.items : active.items;
    const p = pickOne(ctx, pool, str(args.item), "item");
    if ("res" in p) return p.res;
    const it = p.row;
    const nm = stuffName(it, lang);
    if (op === "delete") return apply(ctx, "items", op, { op: "delete", kind: "items", id: it.id }, () => T(ctx, `ย้าย "${nm}" ไปถังขยะแล้วครับ`, `Moved "${nm}" to the trash.`));
    if (op === "restore") return apply(ctx, "items", op, { op: "restore", kind: "items", id: it.id }, () => T(ctx, `กู้ "${nm}" คืนแล้วครับ`, `Restored "${nm}".`));
    if (op === "move") {
      if (!str(args.box)) return err("Give the box (or 'none').");
      const r = await resolveRef("boxes", str(args.box)); if ("res" in r) return r.res;
      const to = r.id ? stuffName(active.boxes.find((b) => b.id === r.id) ?? { name: str(args.box) }, lang) : T(ctx, "ไม่ระบุกล่อง", "no box");
      const want = args.qty == null ? null : Number(args.qty);
      if (want !== null && want < it.qty) {
        const sp = await runStuffSplitMove(ctx.admin, ctx.user.id, it.id, want, r.id);
        if (!sp.ok) return err(sp.error);
        const text = T(ctx, `ย้าย "${nm}" ${want} ชิ้นไป${to}แล้วครับ (เหลือที่เดิม ${it.qty - want})`, `Moved ${want} of "${nm}" to ${to} (${it.qty - want} left where it was).`);
        await auditOp(ctx, "items", "split_move", sp, text);
        return json({ result: "saved", say: text, new_item_id: sp.created?.id, erp_link: link(stuffLink({ item: String(sp.created?.id ?? it.id) })), undo: "undo_last (ย้อนเมื่อกี้) reverses it." });
      }
      return apply(ctx, "items", op, { op: "update", kind: "items", id: it.id, body: { box_id: r.id } }, () => T(ctx, `ย้าย "${nm}" ไป${to}แล้วครับ`, `Moved "${nm}" to ${to}.`), { erp_link: link(stuffLink({ item: it.id })) });
    }
    if (op === "set_status") {
      if (!str(args.status)) return err("Give the status (or 'none').");
      const r = await resolveRef("statuses", str(args.status)); if ("res" in r) return r.res;
      const to = r.id ? stuffName(active.statuses.find((s) => s.id === r.id) ?? { name: str(args.status) }, lang) : T(ctx, "ไม่มีสถานะ", "no status");
      return apply(ctx, "items", op, { op: "update", kind: "items", id: it.id, body: { status_id: r.id } }, () => T(ctx, `ตั้ง "${nm}" เป็น ${to} แล้วครับ`, `"${nm}" is now ${to}.`));
    }
    if (op === "update") {
      const body: Record<string, unknown> = {};
      if (args.name != null) body.name = str(args.name, 120);
      if (args.name_en != null) body.name_en = str(args.name_en, 120);
      if (args.qty != null) body.qty = args.qty;
      if (args.note != null) body.note = str(args.note, 2000);
      if (str(args.box)) { const r = await resolveRef("boxes", str(args.box)); if ("res" in r) return r.res; body.box_id = r.id; }
      if (str(args.status)) { const r = await resolveRef("statuses", str(args.status)); if ("res" in r) return r.res; body.status_id = r.id; }
      if (!Object.keys(body).length) return err("Nothing to change — give name, name_en, qty, note, box or status.");
      return apply(ctx, "items", op, { op: "update", kind: "items", id: it.id, body }, (row) => T(ctx, `แก้ "${String(row.name ?? nm)}" แล้วครับ`, `Updated "${String(row.name ?? nm)}".`), { erp_link: link(stuffLink({ item: it.id })) });
    }
    return err("Unknown op.");
  }

  // ── กล่อง / สถานะ (โครงเดียวกัน) ──
  const kind: "boxes" | "statuses" = name === "stuff_box" ? "boxes" : "statuses";
  const word = kind === "boxes" ? T(ctx, "กล่อง", "box") : T(ctx, "สถานะ", "status");
  const rows: (StuffBox | StuffStatus)[] = kind === "boxes" ? active.boxes : active.statuses;
  const trashRows: (StuffBox | StuffStatus)[] = kind === "boxes" ? trashed.boxes : trashed.statuses;
  const counts = countBy(active.items, kind === "boxes" ? "box_id" : "status_id");
  const op = str(args.op);
  const refArg = str(kind === "boxes" ? args.box : args.status);

  if (op === "list") {
    return json(kind === "boxes"
      ? { boxes: active.boxes.map((b) => boxOut(b, counts.get(b.id) ?? 0)), in_trash: trashed.boxes.map((b) => b.name), items_without_box: active.items.filter((i) => !i.box_id).length }
      : { statuses: active.statuses.map((s) => statusOut(s, counts.get(s.id) ?? 0)), in_trash: trashed.statuses.map((s) => s.name), colors: STUFF_COLORS });
  }
  if (op === "add") {
    const nm = str(args.name, 80);
    if (!nm) return err(`Give the ${kind === "boxes" ? "box" : "status"} name.`);
    if (matchByName(rows, nm).some((r) => r.name.replace(/\s+/g, "") === nm.replace(/\s+/g, ""))) return err(T(ctx, `มี${word} "${nm}" อยู่แล้ว`, `A ${word} "${nm}" already exists.`));
    const body: Record<string, unknown> = { name: nm, name_en: str(args.name_en, 80) || null };
    if (kind === "statuses" && str(args.color)) body.color = str(args.color);
    return apply(ctx, kind, op, { op: "add", kind, body }, () => T(ctx, `สร้าง${word} "${nm}" แล้วครับ`, `Created ${word} "${nm}".`));
  }
  const p = pickOne(ctx, op === "restore" ? trashRows : rows, refArg, kind === "boxes" ? "box" : "status");
  if ("res" in p) return p.res;
  const row = p.row;
  if (op === "rename") {
    const body: Record<string, unknown> = {};
    if (args.name != null && str(args.name)) body.name = str(args.name, 80);
    if (args.name_en != null) body.name_en = str(args.name_en, 80);
    if (kind === "statuses" && str(args.color)) body.color = str(args.color);
    if (!Object.keys(body).length) return err("Give the new name, name_en or color.");
    return apply(ctx, kind, op, { op: "update", kind, id: row.id, body }, (r) => T(ctx, `เปลี่ยน${word} "${row.name}" เป็น "${String(r.name)}" แล้วครับ`, `Renamed ${word} "${row.name}" to "${String(r.name)}".`));
  }
  if (op === "restore") return apply(ctx, kind, op, { op: "restore", kind, id: row.id }, () => T(ctx, `กู้${word} "${row.name}" คืนแล้วครับ`, `Restored ${word} "${row.name}".`));
  if (op === "delete") {
    let moveTo: string | null | undefined;
    const mt = str(args.move_to);
    if (mt) {
      if (mt === "none") moveTo = null;
      else {
        const q = pickOne(ctx, rows.filter((r) => r.id !== row.id), mt, kind === "boxes" ? "box" : "status");
        if ("res" in q) return q.res;
        moveTo = q.row.id;
      }
    }
    return apply(ctx, kind, op, { op: "delete", kind, id: row.id, ...(moveTo === undefined ? {} : { move_to: moveTo }) },
      () => T(ctx, `ย้าย${word} "${row.name}" ไปถังขยะแล้วครับ${counts.get(row.id) ? ` (ย้ายของ ${counts.get(row.id)} ชิ้นแล้ว)` : ""}`, `Moved ${word} "${row.name}" to the trash${counts.get(row.id) ? ` (${counts.get(row.id)} items moved)` : ""}.`));
  }
  return err("Unknown op.");
}

/** undo_last ของ ai_connect.stuff — คืนค่าเดิมทุกแถวที่โดน (ของที่ย้ายตอนลบกล่องกลับที่เดิมด้วย) */
export async function undoStuffAction(ctx: AiConnectCtx, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const steps = parseUndoSteps(m.undo);
  if (!steps.length) return { ok: false, note: "nothing recorded to undo" };
  const r = await undoStuffSteps(ctx.admin, ctx.user.id, steps);
  return r.ok ? { ok: true, note: "my-stuff change reversed" } : { ok: false, note: "couldn't reverse it — fix it in the My stuff app" };
}

/** search_erp: แนบของส่วนตัวที่ตรงคำค้น + ชี้เครื่องมือ stuff_* (ไม่มีสิทธิ์/ไม่เกี่ยว = {}) */
export async function stuffSearchHint(ctx: AiConnectCtx, q: string, pageHit: boolean): Promise<Record<string, unknown>> {
  if (!ctx.can(STUFF_PERM)) return {};
  const aboutPage = pageHit || /misc\/stuff|ของ\s*(ของ\s*)?ฉัน|my\s*stuff|กล่องเก็บของ/i.test(q);
  const { data } = await loadStuff(ctx.admin, ctx.user.id, { activeOnly: true });
  const hits = data ? searchStuff(data, aboutPage ? "" : q, ctx.lang === "th" ? "th" : "en").slice(0, 5) : [];
  if (!aboutPage && !hits.length) return {};
  return { my_stuff: { matches: aboutPage ? undefined : hits.map((i) => ({ name: i.name, erp_link: link(stuffLink({ item: i.id })) })), use: "Personal items (ของของฉัน /misc/stuff): read with stuff_find (open_on_screen=true opens it), change with stuff_item / stuff_box / stuff_status, history with stuff_history." } };
}
