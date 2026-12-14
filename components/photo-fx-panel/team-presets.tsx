"use client";
/**
 * แถว "ชุดของทีม" ในแผงแต่งรูป (รอบ 5 ข้อ 12 · เจ้าของเลือก 2026-12-14 ข้อเสนอ 1-3)
 *   - ทุกคนที่ล็อกอิน: เห็น + กดใช้ได้
 *   - คนมีสิทธิ์ "แก้เทมเพลตงาน" (หัวหน้า/แอดมิน): บันทึกการแต่งตอนนี้เป็นชุดของทีม · แก้ชื่อ (ไทย/อังกฤษ) ·
 *     อัปเดตลุคเป็นการแต่งตอนนี้ · กดค้าง/ลากเรียงลำดับ (SortableList) · ลบ → ถังขยะ (แจ้งผลมีปุ่มย้อนกลับ) · กู้คืน/ลบถาวรในถังขยะ
 *   - ข้อมูล/กติกา = lib/photo-fx-team · API /api/photo-fx/team-presets (จดประวัติทุกคำสั่ง)
 */
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { askConfirm, mountDialog } from "@/components/modal/ask-dialog";
import { useDragReorder, moveItem } from "@/components/sortable-list";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { PhotoLook } from "@/lib/photo-fx";
import { TEAM_NAME_MAX, type TeamOp, type TeamPreset } from "@/lib/photo-fx-team";

type TeamState = { items: TeamPreset[]; trash: TeamPreset[]; canEdit: boolean; loaded: boolean };
const API = "/api/photo-fx/team-presets";

// ค่ากลางในหน้า — แผงหลายอันในหน้าเดียวใช้ชุดเดียวกัน โหลดครั้งเดียว
let cache: TeamState = { items: [], trash: [], canEdit: false, loaded: false };
let inflight: Promise<void> | null = null;
const subs = new Set<(s: TeamState) => void>();
const publish = (s: TeamState) => { cache = s; subs.forEach((f) => f(s)); };

async function load(force = false): Promise<void> {
  if (inflight) return inflight;
  if (cache.loaded && !force) return;
  inflight = (async () => {
    try {
      const res = await apiFetch(API);
      const j = await res.json().catch(() => null) as { items?: TeamPreset[]; trash?: TeamPreset[]; canEdit?: boolean } | null;
      if (res.ok && j) publish({ items: j.items ?? [], trash: j.trash ?? [], canEdit: !!j.canEdit, loaded: true });
      else publish({ ...cache, loaded: true });
    } catch { publish({ ...cache, loaded: true }); }
    finally { inflight = null; }
  })();
  return inflight;
}

/** สั่งงาน → คืนข้อความผิดพลาด (null = สำเร็จ) */
async function run(op: TeamOp): Promise<string | null> {
  try {
    const res = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(op) });
    const j = await res.json().catch(() => null) as { items?: TeamPreset[]; trash?: TeamPreset[]; canEdit?: boolean; error?: string | null } | null;
    if (!res.ok || !j) return j?.error || tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not save — please try again");
    publish({ items: j.items ?? [], trash: j.trash ?? [], canEdit: !!j.canEdit, loaded: true });
    return null;
  } catch { return tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Connection failed — please try again"); }
}

function useTeamPresets(): TeamState {
  const [s, setS] = useState<TeamState>(cache);
  useEffect(() => { subs.add(setS); void load(); return () => { subs.delete(setS); }; }, []);
  return s;
}

/** ป๊อปตั้งชื่อ 2 ภาษาในป๊อปเดียว (root แยก → ใช้ tr) */
function askNames(title: string, initial: { name?: string; name_en?: string } = {}): Promise<{ name: string; name_en: string } | null> {
  return mountDialog<{ name: string; name_en: string } | null>((done) => <NamesDialog title={title} initial={initial} done={done} />);
}
function NamesDialog({ title, initial, done }: { title: string; initial: { name?: string; name_en?: string }; done: (v: { name: string; name_en: string } | null) => void }) {
  const [name, setName] = useState(initial.name ?? "");
  const [en, setEn] = useState(initial.name_en ?? "");
  const [err, setErr] = useState("");
  const submit = () => { if (!name.trim()) { setErr(tr("ตั้งชื่อภาษาไทยก่อน", "Enter the Thai name first")); return; } done({ name: name.trim(), name_en: en.trim() }); };
  const inp = "h-9 w-full rounded-md border border-slate-300 px-2 text-sm";
  return (
    <ConfirmDialog open onClose={() => done(null)} onConfirm={submit} title={title} confirmText={tr("บันทึก", "Save")}
      message={
        <div className="space-y-2 text-left">
          <label className="block text-xs text-slate-500">{tr("ชื่อ (ไทย)", "Name (Thai)")}
            <input autoFocus value={name} maxLength={TEAM_NAME_MAX} onChange={(e) => { setName(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} className={inp} />
          </label>
          <label className="block text-xs text-slate-500">{tr("ชื่ออังกฤษ (ว่างได้ = ใช้ชื่อไทย)", "English name (optional — uses the Thai name)")}
            <input value={en} maxLength={TEAM_NAME_MAX} onChange={(e) => setEn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} className={inp} />
          </label>
          {err && <p className="text-xs text-rose-600">{err}</p>}
        </div>
      } />
  );
}

export function TeamPresetTiles({ current, onApply, sample, tile }: {
  /** การแต่งตอนนี้ (ตัดยางลบแล้ว) — ใช้ตอน "บันทึกเป็นชุดของทีม" / "อัปเดตลุค" */
  current: PhotoLook | undefined;
  onApply: (look: PhotoLook) => void;
  sample: (look: PhotoLook, uid: string) => ReactNode;
  tile: (on: boolean) => string;
}) {
  const t = useT();
  const toast = useToast();
  const s = useTeamPresets();
  const [order, setOrder] = useState<TeamPreset[]>(s.items);
  const [trashOpen, setTrashOpen] = useState(false);
  useEffect(() => setOrder(s.items), [s.items]);
  const nameOf = (p: TeamPreset) => t(p.name, p.name_en || p.name);
  const fail = (e: string | null) => { if (e) toast.error(e); return !e; };

  const drag = useDragReorder((from, to) => {
    const next = moveItem(order, from, to);
    setOrder(next);
    void run({ op: "reorder", ids: next.map((p) => p.id) }).then((e) => { if (e) { toast.error(e); setOrder(cache.items); } });
  });

  const add = async () => {
    if (!current) { toast.info(t("แต่งชิ้นนี้ก่อน แล้วค่อยบันทึกเป็นชุดของทีม", "Add some effects first, then save them as a team preset")); return; }
    const n = await askNames(t("ตั้งชื่อชุดของทีม", "Name the team preset"));
    if (!n) return;
    if (fail(await run({ op: "add", name: n.name, name_en: n.name_en, look: current }))) toast.success(t("บันทึกชุดของทีมแล้ว — ทุกคนเห็นแล้ว", "Team preset saved — everyone can use it now"));
  };
  const rename = async (p: TeamPreset) => {
    const n = await askNames(t("แก้ชื่อชุดของทีม", "Rename team preset"), p);
    if (n) fail(await run({ op: "edit", id: p.id, name: n.name, name_en: n.name_en }));
  };
  const updateLook = async (p: TeamPreset) => {
    if (!current) { toast.info(t("ชิ้นนี้ยังไม่ได้แต่ง", "This piece has no effects yet")); return; }
    if (!(await askConfirm({ title: t(`เปลี่ยนลุคของ "${nameOf(p)}" เป็นการแต่งตอนนี้?`, `Replace "${nameOf(p)}" with the current effects?`), confirmText: t("เปลี่ยน", "Replace") }))) return;
    const before = p.look;
    if (fail(await run({ op: "edit", id: p.id, look: current })))
      toast.undo(t("อัปเดตลุคแล้ว", "Look updated"), () => void run({ op: "edit", id: p.id, look: before }).then(fail), { label: t("ย้อนกลับ", "Undo") });
  };
  const remove = async (p: TeamPreset) => {
    if (!(await askConfirm({ title: t(`ลบชุด "${nameOf(p)}"?`, `Delete "${nameOf(p)}"?`), message: t("ทุกคนจะไม่เห็นชุดนี้ · กู้คืนได้จากถังขยะ", "Nobody will see it any more · you can restore it from the trash"), variant: "danger", confirmText: t("ลบ", "Delete") }))) return;
    if (fail(await run({ op: "remove", id: p.id })))
      toast.undo(t("ย้ายไปถังขยะแล้ว", "Moved to trash"), () => void run({ op: "restore", id: p.id }).then(fail), { label: t("ย้อนกลับ", "Undo") });
  };
  const purge = async (p: TeamPreset) => {
    if (!(await askConfirm({ title: t(`ลบ "${nameOf(p)}" ถาวร?`, `Delete "${nameOf(p)}" forever?`), message: t("ลบแล้วกู้คืนไม่ได้", "This cannot be undone"), variant: "danger", confirmText: t("ลบถาวร", "Delete forever") }))) return;
    fail(await run({ op: "purge", id: p.id }));
  };

  if (!s.loaded || (!order.length && !s.canEdit)) return null;
  const mini = "rounded bg-white/90 p-0.5 text-slate-500 shadow-sm";
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1 text-[11px] text-slate-500">
        <Icon value="i:users" /><span className="font-medium text-slate-600">{t("ชุดของทีม", "Team presets")}</span>
        {s.canEdit && order.length > 1 && <span className="hidden text-slate-400 sm:inline">· {t("กดค้างแล้วลากเพื่อเรียง", "hold and drag to reorder")}</span>}
        {s.canEdit && s.trash.length > 0 && (
          <button type="button" onClick={() => setTrashOpen(true)} className="ml-auto inline-flex items-center gap-0.5 rounded px-1 text-slate-500 hover:text-violet-700" title={t("ถังขยะชุดของทีม", "Team preset trash")}>
            <Icon value="i:trash" /> {s.trash.length}
          </button>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {order.map((p, i) => (
          <div key={p.id} className={`${tile(false)} ${s.canEdit ? drag.rowCls(i) : ""}`} {...(s.canEdit ? { ...drag.rowProps(i), ...drag.holdProps(i) } : {})}>
            <button type="button" className="flex w-full flex-col items-center gap-0.5" onClick={() => onApply(p.look)} title={nameOf(p)}>
              {sample(p.look, `pfxteam_${p.id}`)}
              <span className="w-full truncate text-center"><Icon value="i:users" className="mr-0.5 inline text-sky-600" />{nameOf(p)}</span>
            </button>
            {s.canEdit && (
              <span className="absolute right-0.5 top-0.5 flex gap-0.5 opacity-0 transition group-hover:opacity-100 max-sm:opacity-100">
                <button type="button" onClick={() => void rename(p)} title={t("แก้ชื่อ", "Rename")} className={`${mini} hover:text-violet-700`}><Icon value="i:pencil" /></button>
                <button type="button" onClick={() => void updateLook(p)} title={t("ใช้การแต่งตอนนี้แทนลุคเดิม", "Replace with the current effects")} className={`${mini} hover:text-violet-700`}><Icon value="i:refresh" /></button>
                <button type="button" onClick={() => void remove(p)} title={t("ลบ (ไปถังขยะ)", "Delete (to trash)")} className={`${mini} hover:text-rose-600`}><Icon value="i:trash" /></button>
              </span>
            )}
          </div>
        ))}
        {s.canEdit && (
          <button type="button" className={`${tile(false)} justify-center border-dashed`} onClick={() => void add()} title={t("บันทึกการแต่งตอนนี้เป็นชุดของทีม — ทุกคนเห็น", "Save the current effects as a team preset — everyone sees it")}>
            <span className="flex h-[52px] w-[52px] items-center justify-center text-lg text-sky-600"><Icon value="i:users" /></span>
            <span>{t("+ ชุดของทีม", "+ Team preset")}</span>
          </button>
        )}
      </div>
      <ERPModal open={trashOpen} onClose={() => setTrashOpen(false)} title={t("ถังขยะชุดของทีม", "Team preset trash")} size="sm">
        {s.trash.length === 0
          ? <p className="py-6 text-center text-sm text-slate-500">{t("ถังขยะว่าง", "The trash is empty")}</p>
          : (
            <ul className="divide-y divide-slate-100">
              {s.trash.map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-2">
                  {sample(p.look, `pfxtrash_${p.id}`)}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-slate-800">{nameOf(p)}</div>
                    <div className="truncate text-[11px] text-slate-400">{t("ลบเมื่อ", "Deleted")} {p.deleted_at ? new Date(p.deleted_at).toLocaleString() : ""}{p.deleted_by ? ` · ${p.deleted_by}` : ""}</div>
                  </div>
                  <button type="button" onClick={() => void run({ op: "restore", id: p.id }).then(fail)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-violet-50"><Icon value="i:arrow-back-up" /> {t("กู้คืน", "Restore")}</button>
                  <button type="button" onClick={() => void purge(p)} className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"><Icon value="i:trash-x" /> {t("ลบถาวร", "Delete forever")}</button>
                </li>
              ))}
            </ul>
          )}
      </ERPModal>
    </div>
  );
}

/** ส่ง "ชุดของฉัน" ขึ้นเป็นชุดของทีม (ข้อเสนอ 1) — ปุ่มบนไทล์ชุดของฉัน · ไม่มีสิทธิ์ = ไม่โชว์ */
export function useSendToTeam(): ((m: { name: string; look: PhotoLook }) => Promise<void>) | null {
  const t = useT();
  const toast = useToast();
  const s = useTeamPresets();
  if (!s.canEdit) return null;
  return async (m) => {
    const n = await askNames(t("ส่งเป็นชุดของทีม", "Share as a team preset"), { name: m.name });
    if (!n) return;
    const e = await run({ op: "add", name: n.name, name_en: n.name_en, look: m.look });
    if (e) toast.error(e); else toast.success(t("ส่งเป็นชุดของทีมแล้ว — ทุกคนเห็นแล้ว", "Shared — everyone can use it now"));
  };
}
