"use client";

/**
 * 🗂 ชุดไฟที่บันทึก ของสตูดิโอจำลอง (เจ้าของเลือก 2026-11-30 · ข้อ 1 + ก. แชร์ทีม + ข. ลิงก์)
 *   แท็บ ของฉัน · ทีม · ถังขยะ — เปิด / บันทึกทับ / เปลี่ยนชื่อ / ทำสำเนา / ลบ (ไปถังขยะ · กู้คืนได้) / ลบถาวร (ยืนยัน) / คัดลอกลิงก์
 *   เก็บในระบบ "มุมมองที่บันทึก" ของกลาง (/api/saved-views · table_id "studio:setups") — ไม่มีตารางแยก
 *     ถังขยะ = config._deleted_at (แก้ผ่าน PATCH · เจ้าของเท่านั้น) · ลบถาวร = DELETE
 *   ประวัติ: สร้าง/ลบถาวร จดโดย RPC · แก้ (ชื่อ/ค่า/ถังขยะ) จดโดย PATCH (changes: auditDiff)
 *   แชร์ทีมต้องมีสิทธิ์ saved_views.share · แก้/ลบได้เฉพาะเจ้าของ (หรือ admin.saved_views) — server ตรวจเอง
 *   ค้นทะเบียนของกลางแล้ว: เมนู "แบบ" ของหน้าพิมพ์ (components/print-presets) ใช้ระบบเดียวกันแต่ไม่มีถังขยะ/สำเนา/ลิงก์ → ทำแผงเฉพาะสตูดิโอบนระบบเดิม
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Popover } from "@/components/popover";
import { Icon } from "@/components/icon";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { cleanSetup } from "@/lib/studio-light";
import type { SavedView } from "@/app/api/saved-views/route";

export const SETUPS_TABLE = "studio:setups";
const ACTIVE_KEY = "erp.studioLab.activeSetup.v1";
type Row = Pick<SavedView, "id" | "label" | "config" | "owner_id" | "owner_name" | "visibility" | "description" | "updated_at">;
const deletedAt = (r: Row) => (typeof r.config?._deleted_at === "string" ? (r.config._deleted_at as string) : null);
/** ค่าชุดไฟเทียบกันได้ (ตัดค่าเสริม/ id ไฟ) — ไว้ดูว่าแก้แล้วยังไม่บันทึกไหม */
const studioSig = (v: unknown) => { const c = cleanSetup(v); return JSON.stringify({ ...c, items: c.items.map(({ id: _id, ...rest }) => rest) }); };
/** ชนิดของที่บันทึก — เมนูเดียวกันใช้ได้ทั้งชุดไฟ (สตูดิโอ) และแผนถ่ายหนัง (โหมดหนัง) · เก็บคนละ table_id ในระบบมุมมองที่บันทึกกลาง */
export type SetupKit = {
  table: string; link: string; th: string; en: string; ens: string; En: string; Ens: string;
  clean: (v: unknown) => unknown; sig: (v: unknown) => string; count: (cfg: Record<string, unknown>) => string; hintTh: string; hintEn: string;
};
export const STUDIO_KIT: SetupKit = {
  table: SETUPS_TABLE, link: "setup", th: "ชุดไฟ", en: "setup", ens: "setups", En: "Setup", Ens: "Setups",
  clean: cleanSetup, sig: studioSig,
  count: (c) => { const n = Array.isArray(c.items) ? (c.items as { kind?: string }[]).filter((i) => i?.kind === "light").length : 0; return `${n} ${tr("ไฟ", n === 1 ? "light" : "lights")}`; },
  hintTh: "จัดไฟให้พอใจแล้วกด", hintEn: "light the scene, then press",
};
const readActive = () => { try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; } };
const writeActive = (id: string | null) => { try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); } catch { /* ไม่จำก็ได้ */ } };

export function StudioSetupsMenu({ s, onLoad, openId, kit: K = STUDIO_KIT }: {
  s: unknown;
  /** ชนิดของที่บันทึก (ไม่ใส่ = ชุดไฟของสตูดิโอ) */
  kit?: SetupKit;
  /** เปิดชุดไฟ (ผู้เรียกใส่ลงประวัติ → Ctrl+Z ย้อนได้) */
  onLoad: (setup: never, label: string) => void;
  /** เปิดชุดนี้ทันทีเมื่อโหลดรายการเสร็จ (จากลิงก์ ?setup=) */
  openId?: string | null;
}) {
  const toast = useToast();
  const { user, can } = useAuth();
  const canShare = can("saved_views.share" as Parameters<typeof can>[0]);
  const isAdmin = can("admin.saved_views" as Parameters<typeof can>[0]);
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [tab, setTab] = useState<"mine" | "team" | "trash">("mine");
  const [activeId, setActiveId] = useState<string | null>(() => readActive());
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/saved-views?table_id=${encodeURIComponent(K.table)}`).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setRows((j.data ?? []) as Row[]); setState("ready");
    } catch { setState("error"); }
  }, [K.table]);
  useEffect(() => { void load(); }, [load]);

  const mine = (r: Row) => r.owner_id === user?.id;
  const canEdit = (r: Row) => mine(r) || isAdmin;
  const live = rows.filter((r) => !deletedAt(r));
  const lists = {
    mine: live.filter((r) => mine(r)),
    team: live.filter((r) => r.visibility !== "personal"),
    trash: rows.filter((r) => deletedAt(r) && canEdit(r)),
  };
  const active = live.find((r) => r.id === activeId) ?? null;
  const dirty = useMemo(() => !!active && K.sig(active.config) !== K.sig(s), [active, s, K]);

  const choose = (id: string | null) => { setActiveId(id); writeActive(id); };
  const open = (r: Row) => { choose(r.id); onLoad(K.clean(r.config) as never, r.label); };
  // เปิดจากลิงก์
  useEffect(() => {
    if (opened.current || !openId || state !== "ready") return;
    opened.current = true;
    const r = live.find((x) => x.id === openId);
    if (r) open(r); else toast.error(tr(`ไม่พบ${K.th}จากลิงก์ (อาจถูกลบ หรือไม่ได้แชร์ให้ทีม)`, `${K.En} from the link wasn't found (deleted or not shared)`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, state]);

  const call = async (url: string, init: RequestInit) => {
    const j = await apiFetch(url, { headers: { "Content-Type": "application/json" }, ...init }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
    return j;
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : tr("ทำไม่สำเร็จ", "Something went wrong")); } finally { setBusy(false); }
  };
  const cfg = (extra?: Record<string, unknown>) => ({ ...(K.clean(s) as Record<string, unknown>), ...extra });

  const create = (visibility: "personal" | "team", base?: Row) => run(async () => {
    const label = await askText({
      title: base ? tr(`ทำสำเนา${K.th}`, `Duplicate ${K.en}`) : visibility === "team" ? tr(`บันทึก${K.th}ใหม่ (ของทีม)`, `Save new ${K.en} (team)`) : tr(`บันทึก${K.th}ใหม่ (ของฉัน)`, `Save new ${K.en} (mine)`),
      initial: base ? tr(`${base.label} (สำเนา)`, `${base.label} (copy)`) : "", placeholder: tr("เช่น Rembrandt ร้านกระเป๋า", "e.g. Rembrandt for the bag shop"), required: true, confirmText: tr("บันทึก", "Save"),
    });
    if (!label) return;
    const config = base ? { ...base.config, _deleted_at: undefined } : cfg();
    const j = await call("/api/saved-views", { method: "POST", body: JSON.stringify({ table_id: K.table, label: label.slice(0, 80), config, visibility: "personal", description: base?.description ?? null, actor: user?.name }) });
    const row = j.data as Row | null;
    if (row?.id && visibility === "team") await call(`/api/saved-views?id=${row.id}`, { method: "PATCH", body: JSON.stringify({ visibility: "team" }) });
    await load();
    if (row?.id && !base) choose(row.id);
    setTab(visibility === "team" ? "team" : "mine");
    toast.success(tr(`บันทึก${K.th} "${label}" แล้ว`, `Saved ${K.en} "${label}"`));
  });
  const overwrite = (r: Row) => run(async () => {
    const before = r.config;
    await call(`/api/saved-views?id=${r.id}`, { method: "PATCH", body: JSON.stringify({ config: cfg() }) });
    await load();
    toast.undo(tr(`บันทึกทับ "${r.label}" แล้ว`, `Updated "${r.label}"`), async () => {
      try { await call(`/api/saved-views?id=${r.id}`, { method: "PATCH", body: JSON.stringify({ config: before }) }); await load(); }
      catch (e) { toast.error(e instanceof Error ? e.message : tr("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
    }, { ms: 10000, label: tr("ย้อนกลับ", "Undo") });
  });
  const rename = (r: Row) => run(async () => {
    const label = await askText({ title: tr(`เปลี่ยนชื่อ${K.th}`, `Rename ${K.en}`), initial: r.label, required: true, confirmText: tr("บันทึก", "Save") });
    if (!label || label === r.label) return;
    await call(`/api/saved-views?id=${r.id}`, { method: "PATCH", body: JSON.stringify({ label: label.slice(0, 80) }) });
    await load();
  });
  const share = (r: Row, team: boolean) => run(async () => {
    await call(`/api/saved-views?id=${r.id}`, { method: "PATCH", body: JSON.stringify({ visibility: team ? "team" : "personal" }) });
    await load();
    toast.success(team ? tr("แชร์ให้ทีมแล้ว", "Shared with the team") : tr("เลิกแชร์แล้ว (เห็นเฉพาะคุณ)", "Unshared (only you can see it)"));
  });
  const setTrash = async (r: Row, on: boolean) => {
    await call(`/api/saved-views?id=${r.id}`, { method: "PATCH", body: JSON.stringify({ config: { ...r.config, _deleted_at: on ? new Date().toISOString() : undefined } }) });
    await load();
  };
  const trash = (r: Row) => run(async () => {
    await setTrash(r, true);
    if (activeId === r.id) choose(null);
    toast.undo(tr(`ย้าย "${r.label}" ไปถังขยะแล้ว`, `Moved "${r.label}" to trash`), async () => {
      try { await setTrash({ ...r, config: { ...r.config, _deleted_at: "x" } }, false); } catch (e) { toast.error(e instanceof Error ? e.message : tr("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
    }, { label: tr("ย้อนกลับ", "Undo") });
  });
  const restore = (r: Row) => run(async () => { await setTrash(r, false); toast.success(tr(`กู้ "${r.label}" คืนแล้ว`, `Restored "${r.label}"`)); });
  const purge = (r: Row) => run(async () => {
    if (!(await askConfirm({ title: tr(`ลบ "${r.label}" ถาวร?`, `Delete "${r.label}" forever?`), message: tr("ลบแล้วกู้คืนไม่ได้", "This can't be undone"), variant: "danger", confirmText: tr("ลบถาวร", "Delete forever") }))) return;
    await call(`/api/saved-views?id=${r.id}&actor=${encodeURIComponent(user?.name ?? "")}`, { method: "DELETE" });
    await load();
  });
  const copyLink = async (r: Row) => {
    const url = `${location.origin}/misc/learn/studio?${K.link}=${r.id}`;
    try { await navigator.clipboard.writeText(url); toast.success(r.visibility === "personal" ? tr("คัดลอกลิงก์แล้ว — ชุดนี้ยังเป็นของฉัน คนอื่นเปิดไม่ได้จนกว่าจะแชร์ทีม", "Link copied — this setup is private; others can't open it until you share it") : tr("คัดลอกลิงก์แล้ว", "Link copied")); }
    catch { toast.error(tr("คัดลอกไม่ได้", "Couldn't copy")); }
  };

  const iconBtn = "rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30";
  const fmt = (iso: string) => { try { return new Date(iso).toLocaleDateString(tr("th-TH", "en-GB"), { day: "numeric", month: "short" }); } catch { return ""; } };

  return (
    <Popover align="left" panelClassName="w-[22rem] max-w-[calc(100vw-1.5rem)] py-1"
      trigger={(toggle, isOpen) => (
        <button type="button" onClick={toggle} disabled={busy}
          className={`inline-flex h-8 max-w-[18rem] items-center gap-1.5 rounded-lg border px-2.5 text-[12px] ${isOpen ? "border-slate-400 bg-slate-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <Icon name="folder" />
          <span className="truncate font-medium text-slate-800">{active ? active.label : tr(`${K.th}ของฉัน`, `My ${K.ens}`)}</span>
          {dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" title={tr("แก้แล้วยังไม่บันทึก", "Unsaved changes")} />}
          <Icon name="chevron-down" />
        </button>
      )}>
      {(close) => (
        <div className="max-h-[70vh] overflow-auto px-2">
          <div className="flex gap-1 py-1 text-[12px]" role="tablist">
            {([["mine", tr("ของฉัน", "Mine")], ["team", tr("ทีม", "Team")], ["trash", tr("ถังขยะ", "Trash")]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`rounded-md px-2 py-0.5 ${tab === k ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-100"}`}>{l}{k === "trash" && lists.trash.length ? ` (${lists.trash.length})` : ""}</button>
            ))}
          </div>
          {state === "loading" && <div className="space-y-1 py-2">{[0, 1].map((i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100" />)}</div>}
          {state === "error" && <div className="py-3 text-center text-[12px] text-rose-600">{tr(`โหลด${K.th}ไม่สำเร็จ`, `Couldn't load ${K.ens}`)} · <button type="button" className="underline" onClick={() => { setState("loading"); void load(); }}>{tr("ลองใหม่", "Retry")}</button></div>}
          {state === "ready" && lists[tab].length === 0 && (
            <div className="py-3 text-center text-[12px] text-slate-400">
              {tab === "trash" ? tr("ถังขยะว่าง", "Trash is empty") : tab === "team" ? tr(`ยังไม่มี${K.th}ที่แชร์ให้ทีม`, `No team ${K.ens} yet`) : tr(`ยังไม่มี${K.th} — ${K.hintTh} "บันทึกชุดนี้"`, `No ${K.ens} yet — ${K.hintEn} "Save this ${K.en}"`)}
            </div>
          )}
          {state === "ready" && lists[tab].map((r) => (
            <div key={r.id} className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-[12px] ${r.id === activeId ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
              {tab === "trash" ? (
                <span className="min-w-0 flex-1 truncate text-slate-500">{r.label}</span>
              ) : (
                <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => { close(); open(r); }}>
                  <Icon name={r.visibility === "personal" ? "bulb" : "users"} />
                  <span className="min-w-0">
                    <span className={`block truncate ${r.id === activeId ? "font-semibold text-indigo-700" : "text-slate-800"}`}>{r.label}</span>
                    <span className="block truncate text-[10px] text-slate-400">
                      {K.count(r.config ?? {})} · {fmt(r.updated_at)}{!mine(r) && r.owner_name ? ` · ${tr("โดย", "by")} ${r.owner_name}` : ""}{r.id === activeId ? ` · ${tr("ใช้อยู่", "in use")}` : ""}
                    </span>
                  </span>
                </button>
              )}
              {tab === "trash" ? (
                <>
                  <button type="button" className={iconBtn} title={tr("กู้คืน", "Restore")} aria-label={tr("กู้คืน", "Restore")} onClick={() => void restore(r)}><Icon name="arrow-back-up" /></button>
                  <button type="button" className={`${iconBtn} hover:text-rose-600`} title={tr("ลบถาวร", "Delete forever")} aria-label={tr("ลบถาวร", "Delete forever")} onClick={() => void purge(r)}><Icon name="trash" /></button>
                </>
              ) : (
                <>
                  {canEdit(r) && r.id === activeId && <button type="button" className={iconBtn} title={tr("บันทึกทับด้วยไฟตอนนี้", "Overwrite with the current lights")} aria-label={tr("บันทึกทับ", "Overwrite")} onClick={() => void overwrite(r)}><Icon name="save" /></button>}
                  {canEdit(r) && <button type="button" className={iconBtn} title={tr("เปลี่ยนชื่อ", "Rename")} aria-label={tr("เปลี่ยนชื่อ", "Rename")} onClick={() => void rename(r)}><Icon name="edit" /></button>}
                  <button type="button" className={iconBtn} title={tr("ทำสำเนา (เป็นของฉัน)", "Duplicate (as mine)")} aria-label={tr("ทำสำเนา", "Duplicate")} onClick={() => void create("personal", r)}><Icon name="copy" /></button>
                  <button type="button" className={iconBtn} title={tr("คัดลอกลิงก์", "Copy link")} aria-label={tr("คัดลอกลิงก์", "Copy link")} onClick={() => void copyLink(r)}><Icon name="link" /></button>
                  {canEdit(r) && canShare && <button type="button" className={iconBtn} title={r.visibility === "personal" ? tr("แชร์ให้ทีม", "Share with team") : tr("เลิกแชร์", "Unshare")} aria-label={tr("แชร์", "Share")} onClick={() => void share(r, r.visibility === "personal")}><Icon name={r.visibility === "personal" ? "users" : "lock"} /></button>}
                  {canEdit(r) && <button type="button" className={`${iconBtn} hover:text-rose-600`} title={tr("ลบ (ไปถังขยะ)", "Delete (to trash)")} aria-label={tr("ลบ", "Delete")} onClick={() => void trash(r)}><Icon name="delete" /></button>}
                </>
              )}
            </div>
          ))}
          <div className="my-1 border-t border-slate-100" />
          <div className="flex flex-wrap gap-1.5 py-1">
            <button type="button" disabled={busy} onClick={() => { close(); void create("personal"); }} className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-[12px] text-white hover:bg-indigo-700 disabled:opacity-50"><Icon name="add" /> {tr("บันทึกชุดนี้", `Save this ${K.en}`)}</button>
            {canShare && <button type="button" disabled={busy} onClick={() => { close(); void create("team"); }} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="users" /> {tr("บันทึกเป็นของทีม", "Save for the team")}</button>}
          </div>
          {active && dirty && <p className="pb-1.5 text-[11px] text-amber-700">{tr(`แก้ "${active.label}" แล้วยังไม่บันทึก — กดปุ่มบันทึกทับที่ชื่อชุด`, `"${active.label}" has unsaved changes — use the save icon on its row`)}</p>}
        </div>
      )}
    </Popover>
  );
}
