"use client";
/**
 * ตัวเลือกโทนสีแบบหนัง (LUT) — ส่วนหนึ่งของ PhotoFxPanel (รอบ 6 · เจ้าของเลือก 2026-12-14 ข้อ 1-3)
 *   - ชุดในระบบ 36 ตัว แยก 6 ประเภท (lib/photo-lut BUILTIN_LUTS) + คลังของทีม (ไฟล์ .cube ที่อัปโหลด) + ความแรง
 *   - กดประเภทแล้วเห็นครบทุกโทนในประเภทนั้น · กดดาว = เก็บเข้า "ใช้บ่อย" ของคนนั้น ทุกหน้าใช้ดาวชุดเดียวกัน (เจ้าของเลือก 2027-01-02)
 *   - อัปโหลด .cube → แปลงในเบราว์เซอร์ (fitCube) → ตั้งชื่อ → เข้าคลังกลาง (ui_config photo_fx_luts · แก้ = products.edit · audit)
 *   - คลัง: แก้ชื่อ · ลบลงถังขยะ (ย้อนได้) · กู้คืนจากถังขยะ
 *   - ค่าที่ใส่บนชิ้นงานฝังสูตรของไฟล์ที่อัปโหลดไว้ด้วย → ลบจากคลังแล้วชิ้นงานเดิมยังวาดได้
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { RangeInput } from "@/components/range-input";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import {
  BUILTIN_LUTS, LUT_CATS, LUT_LIBRARY_KEY, cleanLutLibrary, fitCube, lutCatOf, lutsInCat, parseCube,
  type BuiltinLutKey, type FxLut, type LutCat, type LutLibItem,
} from "@/lib/photo-lut";

const MAX_FILE = 12 * 1024 * 1024;

async function loadLib(): Promise<LutLibItem[]> {
  const r = await apiFetch(`/api/ui-config?key=${LUT_LIBRARY_KEY}`);
  if (!r.ok) return [];
  const j = (await r.json().catch(() => ({}))) as { value?: unknown };
  return cleanLutLibrary(j.value);
}
/** อ่านล่าสุดก่อนเขียน (กันทับของคนอื่น) แล้วแก้ด้วย fn */
async function saveLib(fn: (items: LutLibItem[]) => LutLibItem[]): Promise<{ ok: boolean; items: LutLibItem[]; status: number }> {
  const next = fn(await loadLib());
  const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: LUT_LIBRARY_KEY, value: { items: next } }) });
  return { ok: r.ok, items: next, status: r.status };
}

type Tab = "fav" | LutCat | "team";
const parseFavs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[bu]:[\w-]{1,40}$/.test(x)).slice(0, 60) : null);

export function LutPicker({ value, onChange, thumb, columns = 4, noneLabel, noneOn }: {
  value: FxLut | null | undefined;
  onChange: (lut: FxLut | null, key?: string) => void;
  /** รูปตัวอย่างของ LUT (วาดด้วยสูตรเดียวกับการ์ด) */
  thumb: (lut: FxLut | null, uid: string) => ReactNode;
  columns?: 3 | 4;
  /** ชื่อช่อง "ไม่ใช้" */ noneLabel?: string;
  /** ช่อง "ไม่ใช้" ติดอยู่ไหม (ไม่ส่ง = ติดเมื่อไม่ได้เลือกโทน) */ noneOn?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [lib, setLib] = useState<LutLibItem[]>([]);
  const [trash, setTrash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [favs, setFavs] = useUserPref("photo_lut_favs", [] as string[], parseFavs);
  const [tab, setTab] = useState<Tab | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { let dead = false; void loadLib().then((x) => { if (!dead) setLib(x); }); return () => { dead = true; }; }, []);

  const live = lib.filter((x) => !x.deleted_at);
  const gone = lib.filter((x) => x.deleted_at);
  const amt = value?.amt ?? 80;
  const pick = (l: FxLut | null) => onChange(l);
  const name = (x: LutLibItem) => t(x.name, x.name_en || x.name);

  const persist = async (fn: (items: LutLibItem[]) => LutLibItem[], okMsg?: string): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await saveLib(fn);
      if (!r.ok) { toast.error(r.status === 403 ? t("ไม่มีสิทธิ์แก้คลังโทนสีของทีม", "You don't have permission to edit the team's looks") : t("บันทึกคลังไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not save the library — please try again")); return false; }
      setLib(r.items);
      if (okMsg) toast.success(okMsg);
      return true;
    } catch { toast.error(t("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Connection failed — please try again")); return false; } finally { setBusy(false); }
  };

  const upload = async (file: File) => {
    if (file.size > MAX_FILE) { toast.warning(t("ไฟล์ใหญ่เกิน 12 MB", "File is larger than 12 MB")); return; }
    let fitted: ReturnType<typeof fitCube>, title: string | undefined;
    try { const c = parseCube(await file.text()); title = c.title; fitted = fitCube(c); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("อ่านไฟล์ไม่ได้", "Could not read the file")); return; }
    const nm = await askText({ title: t("ตั้งชื่อโทนสีนี้", "Name this look"), required: true, rows: 1, initial: title ?? file.name.replace(/\.cube$/i, "") });
    if (!nm) return;
    const item: LutLibItem = { id: `l${Date.now().toString(36)}`, name: nm.trim().slice(0, 60), fit: fitted.fit, err: fitted.err };
    const ok = await persist((items) => [...items, item]);
    if (!ok) return;
    pick({ key: `u:${item.id}`, amt, fit: item.fit }); setTab("team");
    toast.success(fitted.err <= 4
      ? t(`เพิ่ม "${item.name}" แล้ว — สีตรงกับไฟล์มาก (คลาดเฉลี่ย ${fitted.err} จาก 255)`, `Added "${item.name}" — very close to the file (avg. off by ${fitted.err}/255)`)
      : t(`เพิ่ม "${item.name}" แล้ว — สีใกล้เคียงไฟล์ (คลาดเฉลี่ย ${fitted.err} จาก 255 · LUT นี้เปลี่ยนเฉพาะบางสี เลยไม่ตรงเป๊ะ)`, `Added "${item.name}" — close to the file (avg. off by ${fitted.err}/255; this LUT shifts specific colours, so it isn't exact)`));
  };
  const rename = async (x: LutLibItem) => {
    const th = await askText({ title: t("แก้ชื่อโทนสี (ไทย)", "Rename look (Thai)"), required: true, rows: 1, initial: x.name });
    if (!th) return;
    const en = await askText({ title: t("ชื่ออังกฤษ (เว้นว่างได้)", "English name (optional)"), rows: 1, initial: x.name_en ?? "" });
    await persist((items) => items.map((i) => (i.id === x.id ? { ...i, name: th.trim().slice(0, 60), ...(en && en.trim() ? { name_en: en.trim().slice(0, 60) } : { name_en: undefined }) } : i)), t("แก้ชื่อแล้ว", "Renamed"));
  };
  const remove = async (x: LutLibItem) => {
    if (!(await askConfirm({ title: t(`ย้าย "${x.name}" ลงถังขยะ?`, `Move "${x.name}" to trash?`), message: t("ชิ้นงานที่ใช้โทนนี้อยู่แล้วยังแสดงเหมือนเดิม", "Pieces already using this look keep their colours"), variant: "danger", confirmText: t("ลงถังขยะ", "Move to trash") }))) return;
    const ok = await persist((items) => items.map((i) => (i.id === x.id ? { ...i, deleted_at: new Date().toISOString() } : i)));
    if (ok) toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), () => void restore(x), { label: t("ย้อนกลับ", "Undo") });
  };
  const restore = async (x: LutLibItem) => {
    await persist((items) => items.map((i) => (i.id === x.id ? { ...i, deleted_at: undefined } : i)), t("กู้คืนแล้ว", "Restored"));
  };

  const tile = (on: boolean) => `group relative flex w-full flex-col items-center gap-0.5 rounded-lg border p-1 text-[11px] leading-tight ${on ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;
  // ปุ่มเล็กบนรูป: คอม = ชี้แล้วโผล่ · จอสัมผัสไม่มีการชี้ = โชว์ตลอด
  const mini = "rounded bg-white/90 p-0.5 text-slate-500 shadow-sm", peek = "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100";
  const stars = favs.filter((k) => (k.startsWith("b:") ? !!lutCatOf(k) : live.some((x) => `u:${x.id}` === k)));
  // ยังไม่ได้กดประเภท: เปิดที่โทนที่ใช้อยู่ → ใช้บ่อย → ประเภทแรก
  const now: Tab = tab && (tab !== "fav" || stars.length) ? tab : value ? lutCatOf(value.key) ?? "team" : stars.length ? "fav" : LUT_CATS[0].key;
  const star = (key: string) => { const on = favs.includes(key); return (
    <button type="button" aria-pressed={on} onClick={() => setFavs(on ? favs.filter((k) => k !== key) : [...favs, key])} title={on ? t("เอาออกจากใช้บ่อย", "Remove from favourites") : t("เก็บเข้าใช้บ่อย", "Add to favourites")} aria-label={on ? t("เอาออกจากใช้บ่อย", "Remove from favourites") : t("เก็บเข้าใช้บ่อย", "Add to favourites")}
      className={`absolute left-1 top-1 ${mini} ${on ? "text-amber-500" : `hover:text-amber-500 ${peek}`}`}><Icon value={on ? "i:star-filled" : "i:star"} /></button>); };
  // ขาวดำต้องเต็มแรง ไม่งั้นยังเห็นสีจาง ๆ · ออกจากขาวดำ = กลับมา 80
  const wasBw = !!value && lutCatOf(value.key) === "bw", amtFor = (k: BuiltinLutKey) => { const bw = BUILTIN_LUTS[k].cat === "bw"; return bw === wasBw ? amt : bw ? 100 : 80; };
  const builtin = (k: BuiltinLutKey) => { const l: FxLut = { key: `b:${k}`, amt: 100 }, nm = t(BUILTIN_LUTS[k].th, BUILTIN_LUTS[k].en); return (
    <div key={k} className={tile(value?.key === l.key)}>
      <button type="button" aria-pressed={value?.key === l.key} className="flex w-full flex-col items-center gap-0.5" onClick={() => pick({ key: l.key, amt: amtFor(k) })} title={nm}>{thumb(l, `pfxl_${k}`)}<span className="w-full truncate text-center">{nm}</span></button>
      {star(l.key)}
    </div>); };
  const team = (x: LutLibItem) => { const l: FxLut = { key: `u:${x.id}`, amt: 100, fit: x.fit }; return (
    <div key={x.id} className={tile(value?.key === l.key)}>
      <button type="button" aria-pressed={value?.key === l.key} className="flex w-full flex-col items-center gap-0.5" onClick={() => pick({ key: l.key, amt: wasBw ? 80 : amt, fit: x.fit })} title={name(x)}>
        {thumb(l, `pfxl_${x.id}`)}<span className="w-full truncate text-center"><Icon value="i:users" className="mr-0.5 inline text-violet-500" />{name(x)}</span>
      </button>
      {star(l.key)}
      <span className={`absolute right-1 top-1 flex gap-0.5 ${peek}`}>
        <button type="button" onClick={() => void rename(x)} title={t("แก้ชื่อ", "Rename")} aria-label={t("แก้ชื่อ", "Rename")} className={`${mini} hover:text-violet-700`}><Icon value="i:pencil" /></button>
        <button type="button" onClick={() => void remove(x)} title={t("ลงถังขยะ", "Move to trash")} aria-label={t("ลงถังขยะ", "Move to trash")} className={`${mini} hover:text-rose-600`}><Icon value="i:trash" /></button>
      </span>
    </div>); };
  const inTab = now === "team" ? live.map(team) : now === "fav" ? stars.map((k) => { const x = live.find((i) => `u:${i.id}` === k); return x ? team(x) : builtin(k.slice(2) as BuiltinLutKey); }) : lutsInCat(now).map(builtin);

  return (
    <div className="space-y-2">
      <Choice use="one" collapseAt={99} collapseAtMobile={99} value={now} onChange={(k) => setTab(k as Tab)} options={[
        ...(stars.length ? [{ key: "fav", label: "ใช้บ่อย", label_en: "Favourites", icon: "i:star" }] : []), ...LUT_CATS.map((c) => ({ key: c.key as string, label: c.th, label_en: c.en })), { key: "team", label: "ของเรา", label_en: "Ours" }]} />
      <div className={`grid gap-1.5 ${columns === 3 ? "grid-cols-3" : "grid-cols-4"}`}>
        <button type="button" aria-pressed={noneOn ?? !value} className={tile(noneOn ?? !value)} onClick={() => pick(null)} title={noneLabel ?? t("ไม่ใช้โทนสี", "No look")}>
          {thumb(null, "pfxl_none")}<span>{noneLabel ?? t("ไม่ใช้", "None")}</span>
        </button>
        {inTab}
        {now === "team" && <button type="button" disabled={busy} className={`${tile(false)} justify-center border-dashed`} onClick={() => fileRef.current?.click()} title={t("อัปโหลดไฟล์ .cube เข้าคลังของทีม", "Upload a .cube file to the team library")}>
          <span className="flex h-[52px] w-[52px] items-center justify-center text-lg text-violet-500"><Icon value="i:upload" /></span>
          <span>{t("อัปโหลด .cube", "Upload .cube")}</span>
        </button>}
      </div>
      <input ref={fileRef} type="file" accept=".cube" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      {value && <RangeInput label={t("ความแรง", "Strength")} unit="%" value={value.amt} defaultValue={80} min={0} max={100} step={5} onChange={(v) => onChange({ ...value, amt: v }, "fx-lut")} />}
      {now === "team" && gone.length > 0 && <div className="space-y-1">
        <button type="button" onClick={() => setTrash(!trash)} className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-violet-700">
          <Icon value="i:trash" /> {t(`ถังขยะ (${gone.length})`, `Trash (${gone.length})`)}</button>
        {trash && gone.map((x) => (
          <div key={x.id} className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]">
            <span className="min-w-0 flex-1 truncate text-slate-500">{name(x)}</span>
            <button type="button" disabled={busy} onClick={() => void restore(x)} className="text-violet-700 hover:underline">{t("กู้คืน", "Restore")}</button>
          </div>
        ))}
      </div>}
    </div>
  );
}
