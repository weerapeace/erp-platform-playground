"use client";

/**
 * 🎨 Creative Studio — คลังฟอนต์ (รอบ 5 ย้ายมาจาก type-board · รอบ 8 ต่อยอด)
 *   ทะเบียนฟอนต์แบรนด์ (gift_card_fonts ใช้ร่วมการ์ดของขวัญ) + สิทธิ์ + ชื่อ Photoshop
 *   รอบ 8: อัปโหลดทีละเยอะ (หลายไฟล์ / ทั้งโฟลเดอร์ · ข้ามตัวซ้ำ · แถบความคืบหน้า) · คลัง Google Fonts ไทยฟรี (ติ๊กเพิ่มทีเดียว)
 *          ดาวน์โหลดลงคอม ทีละตัว / ทั้งหมด .zip + วิธีติดตั้ง · 2 ภาษา (useT)
 *   compact = การ์ดย่อในแท็บตัวหนังสือ · full = หน้า /tasks/studio/fonts
 *   ลบ = ถังขยะ (ย้อนได้) · แก้ชื่อ/สิทธิ์ ย้อนได้ · ทุกอย่าง audit ที่ API
 *   ใช้ร่วม Vector Editor (/design/vector/fonts): หมวด สลัก/ปัก/พิมพ์ (กรอง + ติดหมวดตอนแก้ · อัปตอนกรองหมวดไหน = ติดหมวดนั้นให้)
 *   ป้าย "ฟอนต์ไทยเก่า วรรณยุกต์อาจลอย" = ฟอนต์ไทยไม่มีตาราง GPOS (ตรวจตอนอัป — lib/font-tables)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { BottomSheet, ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useFileDrop } from "@/components/file-drop";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { buildZip } from "@/lib/zip";
import { downloadBlob } from "@/lib/image-clipboard";
import { fontStack } from "@/lib/gift-card-design";
import { FONT_LICENSES, FONT_USES, licenseInfo, type BrandFont, type FontUse } from "@/lib/creative-studio-type";
import {
  FONT_GROUP_LABEL, GOOGLE_PICK_MAX, GOOGLE_THAI_FONTS, defaultWeights, googleFontName, type FontGroup, type GooglePick,
} from "@/lib/brand-fonts-catalog";
import { studioWrite } from "./use-studio";
import { useBrandFonts } from "./use-type";
import { tr } from "@/lib/lang";

const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const card = "rounded-xl border border-slate-200 bg-white p-3";
const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

async function sendForm(path: string, form: FormData) {
  const res = await apiFetch(path, { method: "POST", body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ กรุณาลองใหม่", "Could not upload. Please try again"));
  return j;
}
async function fontBytes(id: string): Promise<Uint8Array> {
  const res = await apiFetch(`/api/order-gift-cards/fonts/${id}`);
  if (!res.ok) throw new Error(tr("โหลดไฟล์ฟอนต์ไม่สำเร็จ", "Could not load the font file"));
  return new Uint8Array(await res.arrayBuffer());
}
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60) || "font";

/** ป้ายฟอนต์ไทยเก่า (ไม่มี GPOS) — ใช้ในคลังฟอนต์ + Vector Editor */
export function ThaiOldFontChip({ font }: { font: Pick<BrandFont, "thai_no_gpos"> }) {
  const t = useT();
  if (!font.thai_no_gpos) return null;
  return <span title={t("ฟอนต์ไทยรุ่นเก่า ไม่มีข้อมูลจัดตำแหน่งวรรณยุกต์ (GPOS) — สระบน/วรรณยุกต์อาจลอยหรือทับกัน", "Old Thai font without GPOS — tone marks may float or overlap")}><ToneChip tone="warning">{t("ฟอนต์ไทยเก่า วรรณยุกต์อาจลอย", "Old Thai font: marks may float")}</ToneChip></span>;
}

export function FontRegistry({ api, phone, full = false, fullHref = "/tasks/studio/fonts" }: { api: ReturnType<typeof useBrandFonts>; phone: boolean; full?: boolean; fullHref?: string }) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(full || !phone);
  const [trash, setTrash] = useState(false);
  const trashApi = useBrandFonts(true);
  const [editing, setEditing] = useState<BrandFont | null>(null);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  const [q, setQ] = useState("");
  const [useFilter, setUseFilter] = useState<FontUse | "none" | "all">("all");
  const [zipping, setZipping] = useState(false);
  const cancelRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);

  // อัปโหลดทีละเยอะ: ทีละไฟล์ (ทางเข้า API ≤ 4.5 MB) · ข้ามไฟล์ที่ชื่อ+ขนาดตรงกับที่มีแล้ว
  const upload = async (raw: File[]) => {
    if (!api.can.edit || progress) return;
    const files = raw.filter((f) => FONT_EXT.test(f.name));
    if (!files.length) { toast.error(t("ไม่พบไฟล์ฟอนต์ (.ttf / .otf / .woff / .woff2)", "No font files found (.ttf / .otf / .woff / .woff2)")); return; }
    const have = new Set(api.fonts.map((f) => `${f.name.trim().toLowerCase()}|${f.size_bytes}`));
    cancelRef.current = false;
    let added = 0, skipped = 0; const failed: string[] = [];
    for (const [i, f] of files.entries()) {
      if (cancelRef.current) break;
      const name = f.name.replace(/\.[^.]+$/, "").slice(0, 60);
      if (have.has(`${name.trim().toLowerCase()}|${f.size}`)) { skipped++; continue; }
      setProgress({ name: f.name, size: f.size, pct: Math.round((i / files.length) * 100), count: { current: i + 1, total: files.length } });
      try {
        const fd = new FormData(); fd.append("file", f);
        if (useFilter !== "all" && useFilter !== "none") fd.append("uses", useFilter);
        const j = await sendForm("/api/studio/fonts", fd);
        api.upsert(j.data as BrandFont); have.add(`${name.trim().toLowerCase()}|${f.size}`); added++;
      } catch { failed.push(f.name); }
    }
    setProgress(null);
    const msg = t(`เพิ่มฟอนต์ ${added} ตัว`, `Added ${added} fonts`) + (skipped ? t(` · ข้ามที่มีแล้ว ${skipped}`, ` · skipped ${skipped} existing`) : "") + (failed.length ? t(` · ไม่สำเร็จ ${failed.length} (${failed.slice(0, 3).join(", ")})`, ` · failed ${failed.length} (${failed.slice(0, 3).join(", ")})`) : "");
    if (failed.length && !added) toast.error(msg); else toast.success(added ? `${msg} — ${t("ตั้งสิทธิ์การใช้ด้วย (ตอนนี้ = ยังไม่ระบุ)", "set the license too (now: not set)")}` : msg);
  };
  const drop = useFileDrop((files) => void upload(files), { accept: ["font/", "application/"], disabled: !!progress || !api.can.edit });

  const remove = async (f: BrandFont) => {
    try {
      await studioWrite(`/api/studio/fonts/${f.id}`, "DELETE");
      api.drop(f.id); void trashApi.reload();
      toast.undo(t(`ย้าย ${f.name} เข้าถังขยะแล้ว (งานเก่าที่ใช้ฟอนต์นี้ยังแสดงได้)`, `Moved ${f.name} to trash (old work using it still renders)`), async () => {
        try { const r = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${f.id}`, "PATCH", { restore: true }); api.upsert(r.data); void trashApi.reload(); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (f: BrandFont) => {
    try { const r = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${f.id}`, "PATCH", { restore: true }); api.upsert(r.data); trashApi.drop(f.id); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error((e as Error).message); }
  };
  const downloadOne = async (f: BrandFont) => {
    try { downloadBlob(new Blob([(await fontBytes(f.id)) as Uint8Array<ArrayBuffer>]), `${safeName(f.name)}.${f.format}`); }
    catch (e) { toast.error((e as Error).message); }
  };
  const downloadAll = async (list: BrandFont[]) => {
    if (!list.length || zipping) return;
    setZipping(true);
    try {
      const entries: { name: string; data: Uint8Array }[] = []; const used = new Set<string>();
      for (const [i, f] of list.entries()) {
        setProgress({ label: t("กำลังรวมไฟล์ .zip", "Building .zip"), name: f.name, pct: Math.round((i / list.length) * 100), count: { current: i + 1, total: list.length } });
        let n = `${safeName(f.name)}.${f.format}`; let k = 2; while (used.has(n)) n = `${safeName(f.name)} (${k++}).${f.format}`; used.add(n);
        try { entries.push({ name: n, data: await fontBytes(f.id) }); } catch { /* ข้ามตัวที่โหลดไม่ได้ */ }
      }
      const z = buildZip(entries);
      downloadBlob(new Blob([z.buffer as ArrayBuffer], { type: "application/zip" }), `fonts-${new Date().toISOString().slice(0, 10)}.zip`);
      toast.success(t(`ดาวน์โหลด ${entries.length} ตัวแล้ว — แตกไฟล์ แล้วคลิกขวา > Install for all users`, `Downloaded ${entries.length} fonts — unzip, then right-click > Install for all users`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setZipping(false); setProgress(null); }
  };

  const base = trash ? trashApi.fonts : api.fonts;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return base.filter((f) => (!s || f.name.toLowerCase().includes(s) || (f.ps_name ?? "").toLowerCase().includes(s))
      && (useFilter === "all" || (useFilter === "none" ? !f.uses.length : f.uses.includes(useFilter))));
  }, [base, q, useFilter]);

  return (
    <div className={full ? "space-y-3" : card}>
      {!full && (
        <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span className="text-[13px] font-medium text-slate-700">{t("ทะเบียนฟอนต์แบรนด์", "Brand font registry")}</span>
          <span className="text-[11px] text-slate-500">{api.fonts.length} {t("ตัว · ใช้ได้ทั้งแบบร่างและ Photoshop", "fonts · for drafts and Photoshop")}</span>
          <Icon name={open ? "chevron-up" : "chevron-down"} className="ml-auto text-slate-400" />
        </button>
      )}
      {open && (
        <div className={full ? "space-y-3" : "mt-2 space-y-2"} {...drop.guard}>
          <p className="text-[11px] text-slate-500">{t("ฟอนต์ Google Fonts = ใช้ขายได้ทุกตัว · ฟอนต์ที่อัปโหลดต้องตั้งสิทธิ์เอง · ฟอนต์ \"ห้ามใช้ขาย\" ระบบเตือนก่อนบันทึกรูป/ส่ง Photoshop", "Google Fonts are all commercial-OK · uploaded fonts need a license set · \"no commercial use\" fonts get a warning before export / Photoshop")}</p>
          {progress && <UploadProgress {...progress} onCancel={zipping ? undefined : () => { cancelRef.current = true; }} />}
          <div className="flex flex-wrap items-center gap-2">
            {api.can.edit && !trash && (
              <div {...drop.zone("fonts")} className={`flex flex-wrap gap-2 rounded-lg ${drop.over === "fonts" ? "ring-2 ring-violet-300" : ""}`}>
                <button type="button" className={btn} disabled={!!progress} onClick={() => fileRef.current?.click()}><Icon name="upload" /> {t("อัปโหลดฟอนต์ (หลายไฟล์ได้)", "Upload fonts (multiple)")}</button>
                {!phone && <button type="button" className={btn} disabled={!!progress} onClick={() => dirRef.current?.click()}><Icon name="folder" /> {t("ทั้งโฟลเดอร์", "Whole folder")}</button>}
                <input ref={fileRef} type="file" accept=".ttf,.otf,.woff,.woff2" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void upload(fs); }} />
                <input ref={dirRef} type="file" multiple hidden {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void upload(fs); }} />
              </div>
            )}
            {full && !trash && <button type="button" className={btn} disabled={zipping || !list.length} onClick={() => void downloadAll(list)}><Icon name="file-zip" /> {zipping ? t("กำลังรวมไฟล์…", "Zipping…") : t(`ดาวน์โหลด${q ? "ที่ค้นได้" : "ทั้งหมด"} .zip (${list.length})`, `Download ${q ? "matches" : "all"} .zip (${list.length})`)}</button>}
            {!full && <Link href={fullHref} className="text-[12px] text-violet-700 hover:underline"><Icon name="external-link" /> {t("คลังฟอนต์เต็ม + ดาวน์โหลด + Google Fonts", "Full font library + download + Google Fonts")}</Link>}
            <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-slate-800" onClick={() => setTrash((v) => !v)}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>
          </div>
          {full && <ERPInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อฟอนต์ / ชื่อ Photoshop", "Search font / Photoshop name")} />}
          {full && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("หมวดการใช้งาน", "Usage category")}>
              {([["all", t("ทั้งหมด", "All")], ...FONT_USES.map((u) => [u.key, t(u.th, u.en)]), ["none", t("ยังไม่ติดหมวด", "No category")]] as [FontUse | "none" | "all", string][]).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setUseFilter(k)} aria-pressed={useFilter === k}
                  className={`h-7 rounded-full border px-2.5 text-[12px] ${useFilter === k ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  {label} <span className="text-slate-400">{k === "all" ? base.length : base.filter((f) => (k === "none" ? !f.uses.length : f.uses.includes(k))).length}</span>
                </button>
              ))}
              {useFilter !== "all" && useFilter !== "none" && api.can.edit && !trash && <span className="text-[11px] text-slate-500">{t("ฟอนต์ที่อัปตอนนี้จะติดหมวดนี้ให้", "Fonts uploaded now get this category")}</span>}
            </div>
          )}
          {api.loading ? <LoadingState rows={2} /> : api.error ? <ErrorState title={t("โหลดฟอนต์ไม่ได้", "Couldn't load fonts")} hint={api.error} onRetry={() => void api.reload()} /> : (
            <ul className={full ? "grid grid-cols-1 gap-1.5 sm:grid-cols-2" : "max-h-[360px] space-y-1 overflow-auto"}>
              {!list.length && <li className="py-2 text-center text-[12px] text-slate-500">{trash ? t("ถังขยะว่าง", "Trash is empty") : q ? t("ไม่พบฟอนต์ที่ค้น", "No fonts match") : t("ยังไม่มีฟอนต์แบรนด์ — อัปโหลด หรือเพิ่มจาก Google Fonts", "No brand fonts yet — upload or add from Google Fonts")}</li>}
              {list.map((f) => {
                const lic = licenseInfo(f.license);
                return (
                  <li key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[16px] text-slate-800" style={{ fontFamily: fontStack(`upload:${f.id}`) }}>{f.name} <span className="text-[13px]">กขค Aa 123</span></div>
                      <div className="truncate text-[11px] text-slate-500">{f.format.toUpperCase()}{f.ps_name ? ` · Photoshop: ${f.ps_name}` : t(" · ยังไม่ตั้งชื่อ Photoshop", " · no Photoshop name")}{f.license_note ? ` · ${f.license_note}` : ""}</div>
                      {(f.uses.length > 0 || f.thai_no_gpos) && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {FONT_USES.filter((u) => f.uses.includes(u.key)).map((u) => <ToneChip key={u.key} tone="info">{t(u.th, u.en)}</ToneChip>)}
                          <ThaiOldFontChip font={f} />
                        </div>
                      )}
                    </div>
                    <ToneChip tone={lic.tone}>{t(lic.th, lic.en)}</ToneChip>
                    {!trash && <button type="button" className="rounded p-1 text-slate-500 hover:text-slate-800" title={t("ดาวน์โหลดลงคอม", "Download")} onClick={() => void downloadOne(f)}><Icon name="download" /></button>}
                    {api.can.edit && (trash
                      ? <button type="button" className="rounded p-1 text-slate-500 hover:text-emerald-600" title={t("กู้คืน", "Restore")} onClick={() => void restore(f)}><Icon name="arrow-back-up" /></button>
                      : <>
                        <button type="button" className="rounded p-1 text-slate-500 hover:text-slate-800" title={t("แก้ชื่อ/สิทธิ์", "Edit name / license")} onClick={() => setEditing(f)}><Icon name="pencil" /></button>
                        <button type="button" className="rounded p-1 text-slate-500 hover:text-rose-600" title={t("ลบ (เข้าถังขยะ)", "Delete (to trash)")} onClick={() => void remove(f)}><Icon name="trash" /></button>
                      </>)}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <FontEditModal font={editing} phone={phone} onClose={() => setEditing(null)} onSaved={(f) => api.upsert(f)} />
    </div>
  );
}

/** คลัง Google Fonts ไทยฟรี — ติ๊กน้ำหนักที่ต้องการ แล้วเพิ่มเข้าทะเบียนทีเดียว (ใช้ขายได้ · ตั้งชื่อ Photoshop ให้) */
export function GoogleFontPicker({ api }: { api: ReturnType<typeof useBrandFonts> }) {
  const t = useT();
  const toast = useToast();
  const [group, setGroup] = useState<FontGroup | "all">("all");
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState<UploadProgressState | null>(null);
  const have = useMemo(() => new Set(api.fonts.map((f) => f.name.trim().toLowerCase())), [api.fonts]);
  // ตัวอย่างหน้าตา: โหลด CSS ของ Google Fonts (น้ำหนักปกติ) ครั้งเดียวตอนเปิดคลัง
  useEffect(() => {
    const id = "studio-google-thai-fonts";
    if (document.getElementById(id)) return;
    const l = document.createElement("link"); l.id = id; l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?${GOOGLE_THAI_FONTS.map((f) => `family=${encodeURIComponent(f.family)}`).join("&")}&display=swap`;
    document.head.appendChild(l);
  }, []);
  const toggle = (dir: string, w: string) => setPicked((p) => { const cur = p[dir] ?? []; return { ...p, [dir]: cur.includes(w) ? cur.filter((x) => x !== w) : [...cur, w] }; });
  const picks: GooglePick[] = Object.entries(picked).flatMap(([dir, ws]) => ws.map((weight) => ({ dir, weight })))
    .filter((p) => { const f = GOOGLE_THAI_FONTS.find((x) => x.dir === p.dir)!; return !have.has(googleFontName(f, p.weight).toLowerCase()); });
  const add = async () => {
    if (!picks.length || busy) return;
    let added = 0, skipped = 0; const failed: string[] = [];
    try {
      for (let i = 0; i < picks.length; i += GOOGLE_PICK_MAX) {
        const chunk = picks.slice(i, i + GOOGLE_PICK_MAX);
        setBusy({ label: t("กำลังเพิ่มจาก Google Fonts", "Adding from Google Fonts"), name: t(`${picks.length} ไฟล์`, `${picks.length} files`), pct: Math.round((i / picks.length) * 100), count: { current: Math.min(i + chunk.length, picks.length), total: picks.length } });
        const j = await studioWrite<{ data: { added: BrandFont[]; skipped: string[]; failed: string[] } }>("/api/studio/fonts/google", "POST", { items: chunk });
        j.data.added.forEach((f) => api.upsert(f)); added += j.data.added.length; skipped += j.data.skipped.length; failed.push(...j.data.failed);
      }
      setPicked({});
      toast.success(t(`เพิ่ม ${added} ตัวแล้ว`, `Added ${added} fonts`) + (skipped ? t(` · มีอยู่แล้ว ${skipped}`, ` · ${skipped} already there`) : "") + (failed.length ? t(` · ไม่สำเร็จ ${failed.length}`, ` · ${failed.length} failed`) : ""));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const fonts = GOOGLE_THAI_FONTS.filter((f) => group === "all" || f.group === group);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {(["all", ...Object.keys(FONT_GROUP_LABEL)] as (FontGroup | "all")[]).map((g) => (
          <button key={g} type="button" onClick={() => setGroup(g)} className={`h-7 rounded-full border px-2.5 text-[12px] ${group === g ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            {g === "all" ? t("ทั้งหมด", "All") : t(FONT_GROUP_LABEL[g].th, FONT_GROUP_LABEL[g].en)}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-slate-500">{GOOGLE_THAI_FONTS.length} {t("ตระกูล · ฟรี ใช้ขายได้ (OFL)", "families · free, commercial OK (OFL)")}</span>
      </div>
      {busy && <UploadProgress {...busy} />}
      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {fonts.map((f) => (
          <li key={f.dir} className="rounded-lg border border-slate-200 px-2 py-1.5">
            <div className="flex items-baseline gap-2">
              <span className="truncate text-[17px] text-slate-800" style={{ fontFamily: `'${f.family}', sans-serif` }}>{f.family}{t(` · ${f.th}`, "")} กขค</span>
              {f.variable && <span className="text-[10px] text-slate-400">{t("ปรับน้ำหนักได้", "variable")}</span>}
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {f.weights.map((w) => {
                const owned = have.has(googleFontName(f, w).toLowerCase());
                const on = owned || (picked[f.dir] ?? []).includes(w);
                return (
                  <button key={w} type="button" disabled={owned || !api.can.edit} onClick={() => toggle(f.dir, w)} title={owned ? t("มีในทะเบียนแล้ว", "Already in registry") : undefined}
                    className={`h-6 rounded border px-1.5 text-[11px] ${owned ? "border-emerald-200 bg-emerald-50 text-emerald-700" : on ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    {owned && <Icon name="check" />} {w}
                  </button>
                );
              })}
              {api.can.edit && !f.weights.every((w) => have.has(googleFontName(f, w).toLowerCase())) && (
                <button type="button" className="h-6 px-1 text-[11px] text-violet-700 hover:underline" onClick={() => setPicked((p) => ({ ...p, [f.dir]: defaultWeights(f) }))}>{t("ปกติ+หนา", "Regular+Bold")}</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {api.can.edit && (
        <div className="sticky bottom-0 flex items-center gap-2 border-t border-slate-200 bg-white/95 py-2">
          <span className="text-[12px] text-slate-600">{t(`เลือกไว้ ${picks.length} ไฟล์`, `${picks.length} files selected`)}</span>
          {!!picks.length && <button type="button" className="text-[12px] text-slate-500 hover:underline" onClick={() => setPicked({})}>{t("ล้าง", "Clear")}</button>}
          <button type="button" className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[13px] text-white hover:bg-violet-700 disabled:opacity-40" disabled={!picks.length || !!busy} onClick={() => void add()}>
            <Icon name="plus" /> {t(`เพิ่มเข้าทะเบียน (${picks.length})`, `Add to registry (${picks.length})`)}
          </button>
        </div>
      )}
    </div>
  );
}

export function FontInstallGuide() {
  const t = useT();
  return (
    <ol className="list-decimal space-y-1 pl-5 text-[12px] text-slate-600">
      <li>{t("กดไอคอนดาวน์โหลดที่ฟอนต์ หรือ \"ดาวน์โหลดทั้งหมด .zip\"", "Click a font's download icon, or \"Download all .zip\"")}</li>
      <li>{t("ไฟล์ .zip: คลิกขวา > Extract All (แตกไฟล์)", ".zip: right-click > Extract All")}</li>
      <li>{t("เลือกไฟล์ฟอนต์ทั้งหมด > คลิกขวา > Install for all users (Photoshop จะเห็นทุกบัญชี)", "Select all font files > right-click > Install for all users (so Photoshop sees them)")}</li>
      <li>{t("ปิดแล้วเปิด Photoshop ใหม่ — แผง ISG Studio ใช้ชื่อ Photoshop ที่ตั้งในทะเบียน", "Restart Photoshop — the ISG Studio panel uses the Photoshop name set in the registry")}</li>
      <li className="text-rose-700">{t("ฟอนต์ป้ายแดง \"ห้ามใช้ขาย\" ห้ามใช้ในงานขาย/โฆษณา · ห้ามส่งไฟล์ฟอนต์ให้คนนอก", "Red \"no commercial use\" fonts must not be used in sales/ads · never send font files outside the company")}</li>
    </ol>
  );
}

function FontEditModal({ font, phone, onClose, onSaved }: { font: BrandFont | null; phone: boolean; onClose: () => void; onSaved: (f: BrandFont) => void }) {
  const t = useT();
  const toast = useToast();
  const [v, setV] = useState<{ name: string; license: string; license_note: string; ps_name: string; uses: FontUse[] }>({ name: "", license: "unknown", license_note: "", ps_name: "", uses: [] });
  const [saving, setSaving] = useState(false);
  const opened = useRef<string | null>(null);
  const initial = (f: BrandFont) => ({ name: f.name, license: f.license as string, license_note: f.license_note ?? "", ps_name: f.ps_name ?? "", uses: FONT_USES.map((u) => u.key).filter((k) => f.uses.includes(k)) });
  if (font && opened.current !== font.id) { opened.current = font.id; setV(initial(font)); }
  if (!font && opened.current) opened.current = null;
  const dirty = !!font && JSON.stringify(v) !== JSON.stringify(initial(font));
  const save = async () => {
    if (!font) return;
    if (!v.name.trim()) { toast.error(t("กรุณาใส่ชื่อฟอนต์", "Enter a font name")); return; }
    setSaving(true);
    try {
      const before = initial(font);
      const j = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${font.id}`, "PATCH", v);
      onSaved(j.data); onClose();
      toast.undo(t("บันทึกฟอนต์แล้ว", "Font saved"), async () => {
        try { const r = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${font.id}`, "PATCH", before); onSaved(r.data); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const body = (
    <div className="space-y-3">
      <ERPFormField label={t("ชื่อฟอนต์", "Font name")} required><ERPInput value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} /></ERPFormField>
      <ERPFormField label={t("สิทธิ์การใช้", "License")}>
        <ERPSelect value={v.license} onChange={(e) => setV({ ...v, license: e.target.value })} options={FONT_LICENSES.map((l) => ({ value: l.key, label: t(l.th, l.en) }))} />
      </ERPFormField>
      <ERPFormField label={t("โน้ตเรื่องสิทธิ์", "License note")} hint={t("เช่น ซื้อไลเซนส์ Desktop 2026 · ใช้ได้เฉพาะสื่อออนไลน์", "e.g. Desktop license bought 2026 · online media only")}>
        <ERPTextarea value={v.license_note} maxLength={500} rows={2} onChange={(e) => setV({ ...v, license_note: e.target.value })} />
      </ERPFormField>
      <ERPFormField label={t("หมวดการใช้งาน", "Usage category")} hint={t("ติดได้หลายหมวด · Vector Editor กรองฟอนต์ตามหมวดนี้", "Pick any · Vector Editor filters fonts by this")}>
        <div className="flex flex-wrap gap-1.5">
          {FONT_USES.map((u) => {
            const on = v.uses.includes(u.key);
            return (
              <button key={u.key} type="button" aria-pressed={on} onClick={() => setV({ ...v, uses: on ? v.uses.filter((x) => x !== u.key) : FONT_USES.map((x) => x.key).filter((k) => k === u.key || v.uses.includes(k)) })}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[13px] ${on ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
                <Icon name={on ? "square-check" : "square"} /> {t(u.th, u.en)}
              </button>
            );
          })}
        </div>
        {font && <div className="mt-1"><ThaiOldFontChip font={font} /></div>}
      </ERPFormField>
      <ERPFormField label={t("ชื่อฟอนต์ใน Photoshop (PostScript name)", "Photoshop font name (PostScript name)")} hint={t("ให้แผง ISG Studio ใช้ฟอนต์นี้ตอนสร้าง PSD · ว่าง = ใช้ Kanit แทน", "Used by the ISG Studio panel when building the PSD · empty = Kanit")}>
        <ERPInput value={v.ps_name} maxLength={63} placeholder="LouisSerif-BoldItalic" onChange={(e) => setV({ ...v, ps_name: e.target.value })} />
      </ERPFormField>
      <div className="flex justify-end"><SaveButton onSave={save} saving={saving} disabled={!dirty} /></div>
    </div>
  );
  return phone
    ? <BottomSheet open={!!font} onClose={onClose} title={t("แก้ฟอนต์แบรนด์", "Edit brand font")}>{body}</BottomSheet>
    : <ERPModal open={!!font} onClose={onClose} title={t("แก้ฟอนต์แบรนด์", "Edit brand font")} size="md" hasUnsavedChanges={dirty}>{body}</ERPModal>;
}
