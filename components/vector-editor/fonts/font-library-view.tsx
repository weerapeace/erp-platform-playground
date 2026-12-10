"use client";

/**
 * คลังฟอนต์แบบใหม่ (Vector Editor R-D · แบบ docs/vector-editor/design/RedesignFonts.dc.html) — PC + มือถือ
 *   ข้อความตัวอย่างพิมพ์เอง (ทุกแถวเปลี่ยนตาม) + ตัวอย่าง 5 แบบ · ขนาด · ภาษา · กรองประเภท 6 แบบ + ใช้กับงาน + ฟอนต์โปรด (ต่อคน)
 *   ฟอนต์ = ตระกูล หลายน้ำหนัก: กดแถว = กางทุกน้ำหนัก · แผงขวา (มือถือ = แผ่นเลื่อนขึ้น): ตัวอักษรทั้งชุด สิทธิ์ ใช้ในกี่ไฟล์ คนอัป
 *   ปุ่ม: ใช้ในไฟล์ที่เปิดอยู่ · ติดตั้งลงคอม · เพิ่มน้ำหนัก · แก้ข้อมูล · ย้ายไปถังขยะ (ย้อนกลับได้)
 *   ข้อมูลกลาง gift_card_fonts (ใช้ร่วม Creative Studio + การ์ดของขวัญ) · สิทธิ์ vector.view/studio.view ดู · vector.edit/studio.edit แก้
 *   "ใช้ในไฟล์ที่เปิดอยู่" = ส่งข้อความ BroadcastChannel "vector-editor" { type: "use-font", font: "upload:<id>", family, weight }
 *   เมนูซ้าย = VectorNav กลาง (ตัวกรองประเภท/ใช้กับงาน ใส่ในช่อง extra) · มือถือ = แท็บด้านบนของ VectorNav
 *     หน้า Editor ที่เปิดอยู่ตอบ { type: "use-font-ack" } (ยังไม่มีคนตอบ = แจ้งให้เปิดไฟล์ก่อน)
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { BottomSheet } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useCardFonts } from "@/components/card-designer/preview";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { buildZip } from "@/lib/zip";
import { downloadBlob } from "@/lib/image-clipboard";
import { uploadFontFamily } from "@/lib/gift-card-design";
import { FONT_USES, licenseInfo, type BrandFont, type FontType, type FontUse } from "@/lib/creative-studio-type";
import { FONT_GLYPH_SET, FONT_SAMPLES, FONT_TYPE_LIST, fontTypeLabel, styleLabel, type FontFamily } from "@/lib/font-family";
import { useFontLibrary, type FontLibraryApi } from "./use-font-library";
import { askConfirm } from "@/components/modal/ask-dialog";
import { loadBrandFont, useBrandFontStatus } from "@/lib/brand-font-loader";
import { importTeamFonts } from "@/lib/font-library-client";
import { TEAM_FONT_SET, findGoogleFont, teamFontPicks } from "@/lib/brand-fonts-catalog";
import { FontUploadModal } from "./font-upload-modal";
import { FontEditModal } from "./font-edit-modal";
import { VectorNav } from "@/components/vector-editor/vector-nav";

const INK = "#1C1C1B", MUTED = "#6B6B66", LINE = "#E6E5E1";
const faceOf = (f: BrandFont) => `'${uploadFontFamily(f.id)}', 'Sarabun', sans-serif`;
const wl = (n: number) => `${n} น้ำหนัก`;
const pill = (on: boolean) => `h-[30px] shrink-0 whitespace-nowrap rounded-full px-3 text-[13px] ${on ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A] hover:bg-[#E6E5E1]"}`;
const navBtn = (on: boolean) => `flex h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm ${on ? "bg-[#EEF2FD] text-[#1D3E9A]" : "text-[#3E3E3A] hover:bg-slate-50"}`;
const outBtn = "h-9 flex-1 rounded-lg border border-[#DCDBD6] bg-white text-[13px] hover:bg-slate-50 disabled:opacity-40";

type Cat = "all" | "fav" | FontUse;
type Lang = "all" | "th" | "en";

function Star({ on }: { on: boolean }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill={on ? "#F2C14E" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8z" /></svg>;
}
function LicBadge({ f }: { f: FontFamily }) {
  const ok = f.license === "commercial", no = f.license === "no_commercial";
  return <span className={`rounded-md px-2 py-0.5 text-[11px] ${ok ? "bg-[#E3F2E8] text-[#1E5A33]" : no ? "bg-[#FBE5E5] text-[#8A1F1F]" : "bg-[#F0EFEB] text-[#5E5E59]"}`}>{ok ? "ใช้เชิงพาณิชย์ได้" : no ? "ห้ามใช้ขาย" : "ยังไม่ระบุ"}</span>;
}
const OldChip = () => <span className="rounded-full bg-[#FBF0D9] px-2 py-px text-[11px] text-[#6E4300]">ฟอนต์ไทยเก่า วรรณยุกต์อาจลอย</span>;

export function FontLibraryView() {
  const { can: canPerm, permsReady } = useAuth();
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const wide = useMediaQuery("(min-width: 1200px)");
  const api = useFontLibrary();
  useCardFonts(useMemo(() => api.fonts.map((f) => ({ id: f.id, name: f.name, weight: f.weight, italic: f.italic })), [api.fonts]));
  const fontSt = useBrandFontStatus();
  /** ฟอนต์โหลดไม่ได้ = บอกตรง ๆ (ไม่ปล่อยให้แสดงฟอนต์สำรองเงียบ ๆ) · กดลองใหม่ได้ */
  const loadNote = (f: BrandFont) => {
    const st = fontSt(f.id);
    if (st === "error") return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-rose-700">
        <Icon name="alert-triangle" className="h-3.5 w-3.5" />โหลดฟอนต์ไม่ได้ — ตัวอย่างนี้เป็นฟอนต์สำรอง
        <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); void loadBrandFont(f.id, { weight: f.weight, italic: f.italic }); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); void loadBrandFont(f.id, { weight: f.weight, italic: f.italic }); } }}
          className="cursor-pointer underline">ลองใหม่</span>
      </span>
    );
    if (st === "loading" || st === undefined) return <span className="text-[12px] text-[#9A9993]">กำลังโหลดฟอนต์…</span>;
    return null;
  };

  const [text, setText] = useState("");
  const [preset, setPreset] = useState("lux");
  const [size, setSize] = useState(40);
  const [lang, setLang] = useState<Lang>("all");
  const [type, setType] = useState<"all" | FontType>("all");
  const [cat, setCat] = useState<Cat>("all");
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [upload, setUpload] = useState<{ addTo: FontFamily | null } | null>(null);
  const [teamJob, setTeamJob] = useState<{ done: number; total: number } | null>(null);   // นำเข้าชุดฟอนต์ทีม
  const [edit, setEdit] = useState<FontFamily | null>(null);

  const shown = text.trim() || (FONT_SAMPLES.find((p) => p.key === preset)?.text ?? FONT_SAMPLES[0].text);
  const fams = api.families;
  const inCat = (f: FontFamily, c: Cat) => c === "all" || (c === "fav" ? api.favorites.includes(f.key) : f.uses.includes(c));
  const list = fams.filter((f) => (type === "all" || f.font_type === type) && inCat(f, cat) && (lang === "all" || f.lang === lang || f.lang === "unknown"));
  const cur = fams.find((f) => f.key === sel) ?? list[0] ?? null;
  useEffect(() => { if (sel && !fams.some((f) => f.key === sel)) setSel(null); }, [fams, sel]);

  if (!permsReady) return <LoadingState />;
  if (!canPerm("vector.view") && !canPerm("studio.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูคลังฟอนต์" hint="ขอสิทธิ์ vector.view จากผู้ดูแลระบบ" />;
  const canEdit = api.can.edit;

  const pick = (f: FontFamily) => { setSel(f.key); setOpen((o) => (o === f.key ? null : f.key)); };
  const fav = (f: FontFamily) => api.toggleFavorite(f.name).catch((e) => toast.error((e as Error).message));

  const useInFile = (f: FontFamily) => {
    if (typeof BroadcastChannel === "undefined") { toast.error("เบราว์เซอร์นี้ส่งฟอนต์ข้ามหน้าไม่ได้"); return; }
    const ch = new BroadcastChannel("vector-editor");
    let acked = false;
    ch.onmessage = (e) => { if (e.data?.type === "use-font-ack") { acked = true; toast.success(`ใส่ฟอนต์ ${f.name} ในไฟล์ที่เปิดอยู่แล้ว`); ch.close(); } };
    ch.postMessage({ type: "use-font", font: `upload:${f.main.id}`, family: f.name, weight: f.main.weight, fonts: f.weights.map((w) => ({ font: `upload:${w.id}`, weight: w.weight, italic: w.italic })) });
    setTimeout(() => { if (!acked) { toast.info("ยังไม่มีไฟล์เปิดอยู่ใน Vector Editor — เปิดไฟล์ในแท็บอื่นก่อน แล้วกดอีกครั้ง"); ch.close(); } }, 800);
  };
  const install = async (f: FontFamily) => {
    try {
      const files = await Promise.all(f.weights.map(async (w) => {
        const res = await apiFetch(`/api/order-gift-cards/fonts/${w.id}`);
        if (!res.ok) throw new Error("โหลดไฟล์ฟอนต์ไม่สำเร็จ");
        return { name: `${w.name.replace(/[\\/:*?"<>|]+/g, "_")}.${w.format}`, data: new Uint8Array(await res.arrayBuffer()) };
      }));
      if (files.length === 1) downloadBlob(new Blob([files[0].data as Uint8Array<ArrayBuffer>]), files[0].name);
      else { const z = buildZip(files); downloadBlob(new Blob([z.buffer as ArrayBuffer], { type: "application/zip" }), `${f.name}.zip`); }
      toast.success(files.length === 1 ? "ดาวน์โหลดแล้ว — ดับเบิลคลิกไฟล์ แล้วกด Install" : `ดาวน์โหลด ${files.length} น้ำหนักแล้ว — แตกไฟล์ .zip เลือกทุกไฟล์ คลิกขวา > Install for all users`);
    } catch (e) { toast.error((e as Error).message); }
  };
  const trash = async (f: FontFamily) => {
    try {
      const ids = await api.trashFamily(f.name);
      setSheet(false);
      toast.undo(`ย้าย ${f.name} (${wl(ids.length)}) ไปถังขยะแล้ว — งานเก่าที่ใช้ยังแสดงได้`, async () => {
        try { await api.restore(ids); toast.success("กู้คืนแล้ว"); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };

  const typeOpts: [("all" | FontType), string][] = [["all", "ทุกประเภท"], ...FONT_TYPE_LIST.map((t) => [t.key, t.th] as [FontType, string])];
  const catOpts: [Cat, string][] = [["all", "ทั้งหมด"], ["fav", "ฟอนต์โปรด"], ...FONT_USES.map((u) => [u.key, u.th] as [FontUse, string])];
  const langOpts: [Lang, string][] = [["all", "ทั้งหมด"], ["th", "ไทย"], ["en", "อังกฤษ"]];
  const countType = (k: "all" | FontType) => fams.filter((f) => k === "all" || f.font_type === k).length;
  const countCat = (k: Cat) => fams.filter((f) => inCat(f, k)).length;

  const detail = cur && (
    <DetailPanel f={cur} used={api.usedIn(cur.weights.map((w) => w.id))} canEdit={canEdit}
      onUse={() => useInFile(cur)} onInstall={() => void install(cur)} onAddWeight={() => setUpload({ addTo: cur })}
      onEdit={() => setEdit(cur)} onTrash={() => void trash(cur)} />
  );

  // ── นำเข้าฟอนต์ที่ทีมใช้บ่อย (แอดมิน) ──
  const importTeam = async () => {
    const names = TEAM_FONT_SET.map((t) => findGoogleFont(t.dir)?.family).filter(Boolean).join(" · ");
    const ok = await askConfirm({
      title: "นำเข้าฟอนต์ที่ทีมใช้บ่อย",
      message: `ฟอนต์ฟรี (Google Fonts · OFL ใช้ขายได้) ${TEAM_FONT_SET.length} ตระกูล รวม ${teamFontPicks().length} ไฟล์ ทุกน้ำหนัก:
${names}

ตัวที่มีในคลังแล้วจะข้าม · ใช้เวลาประมาณ 1 นาที · นำเข้าแล้วกด "ย้อนกลับ" ได้`,
      confirmText: "นำเข้า",
    });
    if (!ok) return;
    setTeamJob({ done: 0, total: teamFontPicks().length });
    try {
      const r = await importTeamFonts((done, total) => setTeamJob({ done, total }));
      if (r.added.length) api.addFonts(r.added);
      const ids = r.added.map((f) => f.id);
      const msg = `นำเข้า ${r.added.length} ไฟล์${r.skipped.length ? ` · มีอยู่แล้ว ${r.skipped.length}` : ""}${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length} (ลองกดอีกครั้ง)` : ""}`;
      if (ids.length) toast.undo(msg, async () => { await api.trashIds(ids); toast.success("ย้ายฟอนต์ที่นำเข้าไปถังขยะแล้ว"); }, { ms: 15000 });
      else if (r.failed.length) toast.error(msg); else toast.success("มีฟอนต์ชุดนี้ครบในคลังแล้ว");
    } catch (e) { toast.error((e as Error).message); } finally { setTeamJob(null); }
  };
  const teamBtn = api.can.manage && (
    <button type="button" disabled={!!teamJob} onClick={() => void importTeam()} title="ฟอนต์ฟรีที่ทีมใช้บ่อย ทุกน้ำหนัก (แอดมิน)"
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm text-[#1C1C1B] hover:bg-slate-50 disabled:opacity-60`}>
      <Icon name={teamJob ? "refresh" : "download"} className={teamJob ? "animate-spin" : ""} />
      {teamJob ? `กำลังนำเข้า ${teamJob.done}/${teamJob.total}` : phone ? "ชุดทีม" : "นำเข้าฟอนต์ที่ทีมใช้บ่อย"}
    </button>
  );
  const rows = (
    <div className="flex flex-col gap-2">
      {api.loading && <LoadingState />}
      {api.error && <ErrorState title={api.error} onRetry={() => void api.reload()} />}
      {!api.loading && !api.error && !list.length && (
        <div className="rounded-xl border border-dashed border-[#DCDBD6] bg-white p-8 text-center text-sm text-[#6B6B66]">
          {fams.length ? "ไม่มีฟอนต์ตรงกับตัวกรองนี้ — ลองเลือก “ทุกประเภท” หรือ “ทั้งหมด”" : "ยังไม่มีฟอนต์ในคลัง — กด “อัปฟอนต์” เพื่อเพิ่มตัวแรก (อัปทั้งตระกูลเป็น .zip ได้)"}
          {!fams.length && api.can.manage && <div className="mt-3 flex justify-center">{teamBtn}</div>}
        </div>
      )}
      {list.map((f) => {
        const isSel = cur?.key === f.key, isOpen = open === f.key && f.weights.length > 1, isFav = api.favorites.includes(f.key);
        return (
          <div key={f.key} className={`rounded-xl bg-white ${phone ? "px-3 py-3" : "px-4 py-3.5"} ${isSel && !phone ? "border-2 border-[#2B55C8]" : "border border-[#E6E5E1]"}`}>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => pick(f)} aria-expanded={isOpen} className="min-w-0 flex-1 text-left" style={{ color: INK }}>
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-semibold">{f.name}</span>
                  <span className="rounded-full border border-[#DCDBD6] px-2 py-px text-[11px] text-[#4A4A46]">{wl(f.weights.length)} {f.weights.length > 1 ? (isOpen ? "▴" : "▾") : ""}</span>
                  <span className="rounded-full bg-[#EEF2FD] px-2 py-px text-[11px] text-[#1D3E9A]">{fontTypeLabel(f.font_type)}</span>
                  {!phone && f.uses.map((u) => <span key={u} className="rounded-full bg-[#F0EFEB] px-2 py-px text-[11px] text-[#4A4A46]">{FONT_USES.find((x) => x.key === u)?.th}</span>)}
                  {f.old && <OldChip />}
                </div>
                <div className="truncate whitespace-nowrap" style={{ fontFamily: faceOf(f.main), fontWeight: f.main.weight, fontStyle: f.main.italic ? "italic" : undefined, fontSize: phone ? Math.round(size * 0.75) : size, lineHeight: 1.4, opacity: fontSt(f.main.id) === "ok" ? 1 : 0.45 }}>{shown}</div>
                {loadNote(f.main)}
              </button>
              <div className="flex flex-none flex-col items-end gap-2">
                <button type="button" onClick={() => void fav(f)} aria-label="ฟอนต์โปรด" aria-pressed={isFav} className={`flex h-[34px] w-[34px] items-center justify-center rounded-lg hover:bg-slate-50 ${isFav ? "text-[#C98A00]" : "text-[#B4B3AD]"}`}><Star on={isFav} /></button>
                {phone
                  ? <button type="button" onClick={() => { setSel(f.key); setSheet(true); }} className="h-7 rounded-md border border-[#DCDBD6] px-2 text-[12px] text-[#3E3E3A]">ข้อมูล</button>
                  : <LicBadge f={f} />}
              </div>
            </div>
            {isOpen && (
              <div className="mt-3 flex flex-col border-t border-[#ECEBE7] pt-1.5">
                {f.weights.map((w) => (
                  <div key={w.id} className="flex items-center gap-3.5 border-b border-[#F3F2EF] py-1.5 last:border-0">
                    <span className={`flex-none text-xs text-[#6B6B66] ${phone ? "w-20" : "w-[118px]"}`}>{styleLabel(w.weight, w.italic)}<span className="text-[#A8A7A1]"> · {w.weight}</span></span>
                    <span className="min-w-0 flex-1 truncate whitespace-nowrap" style={{ fontFamily: faceOf(w), fontWeight: w.weight, fontStyle: w.italic ? "italic" : undefined, fontSize: Math.max(18, Math.round(size * (phone ? 0.5 : 0.6))), lineHeight: 1.35, opacity: fontSt(w.id) === "ok" ? 1 : 0.45 }}>{shown}</span>
                    {fontSt(w.id) === "error" && <span className="flex-none text-[11px] text-rose-700">โหลดไม่ได้</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const sampleBar = (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl border bg-white px-3 py-2.5`} style={{ borderColor: LINE }}>
      <label className="flex min-w-0 flex-[1_1_300px] items-center gap-2">
        <Icon name="edit" className="text-[#6B6B66]" />
        <input aria-label="ข้อความตัวอย่าง" value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ชื่อลูกค้าเพื่อลองดูทุกฟอนต์" className="h-9 min-w-0 flex-1 border-0 bg-transparent text-base outline-none" />
        {text && <button type="button" aria-label="ล้างข้อความ" onClick={() => setText("")} className="text-[#8A8984]"><Icon name="cancel" /></button>}
      </label>
      {!phone && <div className="h-[26px] w-px bg-[#E6E5E1]" />}
      <label className="flex items-center gap-2 text-[13px] text-[#6B6B66]">ขนาด<input type="range" min={20} max={72} step={2} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="ขนาดตัวอย่าง" className={phone ? "w-28" : "w-[110px]"} /><span className="w-[26px] text-[#1C1C1B]">{size}</span></label>
      {!phone && <div className="h-[26px] w-px bg-[#E6E5E1]" />}
      <div role="group" aria-label="ภาษา" className="flex gap-1">{langOpts.map(([k, l]) => <button key={k} type="button" onClick={() => setLang(k)} className={pill(lang === k)}>{l}</button>)}</div>
    </div>
  );
  const presetRow = (
    <div className={`flex items-center gap-1.5 ${phone ? "-mx-3 overflow-x-auto px-3 pb-0.5" : "flex-wrap"}`}>
      <span className="mr-0.5 shrink-0 text-xs text-[#6B6B66]">ข้อความตัวอย่าง</span>
      {FONT_SAMPLES.map((p) => <button key={p.key} type="button" onClick={() => { setPreset(p.key); setText(""); }} className={pill(!text.trim() && preset === p.key)}>{p.label}</button>)}
    </div>
  );
  const modals = (
    <>
      <FontUploadModal open={!!upload} onClose={() => setUpload(null)} api={api} addTo={upload?.addTo ?? null} defaultUses={cat !== "all" && cat !== "fav" ? [cat] : []} />
      <FontEditModal family={edit} onClose={() => setEdit(null)} api={api} onRenamed={(k) => setSel(k)} />
    </>
  );
  const uploadBtn = canEdit && <button type="button" onClick={() => setUpload({ addTo: null })} className="h-10 shrink-0 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white hover:bg-black">อัปฟอนต์</button>;

  // ─── มือถือ ───
  if (phone) {
    return (
      <div className="min-h-full bg-[#F4F4F2] pb-6" style={{ color: INK }}>
        <VectorNav active="fonts" counts={{ fonts: fams.length }} />
        <div className="sticky top-0 z-10 space-y-2.5 bg-[#F4F4F2] px-3 pb-2 pt-3">
          <div className="flex items-center gap-2">
            <h1 className="flex-1 text-xl font-semibold">คลังฟอนต์ <span className="text-sm font-normal text-[#6B6B66]">{fams.length}</span></h1>
            {teamBtn}
            {uploadBtn}
          </div>
          {sampleBar}
          {presetRow}
          <ChipScroll label="ใช้กับงาน">{catOpts.map(([k, l]) => <button key={k} type="button" onClick={() => setCat(k)} className={pill(cat === k)}>{l} <span className="opacity-60">{countCat(k)}</span></button>)}</ChipScroll>
          <ChipScroll label="ประเภท">{typeOpts.map(([k, l]) => <button key={k} type="button" onClick={() => setType(k)} className={pill(type === k)}>{l} <span className="opacity-60">{countType(k)}</span></button>)}</ChipScroll>
        </div>
        <div className="px-3">{rows}</div>
        <BottomSheet open={sheet && !!cur} onClose={() => setSheet(false)} title={cur?.name ?? ""} subtitle={cur ? `${wl(cur.weights.length)} · ${fontTypeLabel(cur.font_type)}` : ""}>
          {detail}
        </BottomSheet>
        {modals}
      </div>
    );
  }

  // ─── PC ───
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-[640px] overflow-hidden bg-[#F4F4F2] [&>nav]:overflow-y-auto" style={{ color: INK }}>
      <VectorNav active="fonts" counts={{ fonts: fams.length }} extra={<>
        <div className="px-2.5 pb-1.5 pt-3.5 text-xs" style={{ color: MUTED }}>ประเภทฟอนต์</div>
        {typeOpts.map(([k, l]) => <button key={k} type="button" onClick={() => setType(k)} className={navBtn(type === k)}><span className="flex-1">{l}</span><span className="text-xs text-[#8A8984]">{countType(k)}</span></button>)}
        <div className="px-2.5 pb-1.5 pt-3.5 text-xs" style={{ color: MUTED }}>ใช้กับงาน</div>
        {catOpts.map(([k, l]) => <button key={k} type="button" onClick={() => setCat(k)} className={navBtn(cat === k)}><span className="flex-1">{l}</span><span className="text-xs text-[#8A8984]">{countCat(k)}</span></button>)}
      </>} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-col gap-3 px-7 pb-3.5 pt-5">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1"><h1 className="m-0 text-2xl font-semibold">คลังฟอนต์</h1><div className="mt-0.5 text-[13px]" style={{ color: MUTED }}>ฟอนต์บริษัทสำหรับงานสลัก ปัก พิมพ์ · ใช้ร่วมกับ Creative Studio และการ์ดของขวัญ</div></div>
            <Link href="/design/vector/font-creator" className="inline-flex h-10 items-center rounded-lg border border-[#DCDBD6] bg-white px-3.5 text-sm text-[#1C1C1B] hover:bg-slate-50">สร้างฟอนต์เอง</Link>
            {teamBtn}
            {uploadBtn}
          </div>
          {sampleBar}
          {presetRow}
        </div>
        <div className="flex min-h-0 flex-1 gap-4 px-7 pb-5">
          <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain">{rows}</div>
          {wide && cur && (
            <aside className="flex w-[300px] flex-none flex-col overflow-y-auto overscroll-contain rounded-[14px] border bg-white" style={{ borderColor: LINE }}>
              <div className="border-b border-[#ECEBE7] p-[18px]">
                <div style={{ fontFamily: faceOf(cur.main), fontSize: 60, lineHeight: 1.1, opacity: fontSt(cur.main.id) === "ok" ? 1 : 0.45 }}>กข Aa</div>
                {loadNote(cur.main)}
                <div className="mt-2 text-lg font-semibold">{cur.name}</div>
                <div className="text-[13px]" style={{ color: MUTED }}>{wl(cur.weights.length)} · {cur.lang === "th" ? "ไทย + อังกฤษ" : cur.lang === "en" ? "อังกฤษ" : "ยังไม่ทราบภาษา"}</div>
              </div>
              {detail}
            </aside>
          )}
          {!wide && cur && (
            <BottomSheet open={sheet} onClose={() => setSheet(false)} title={cur.name}>{detail}</BottomSheet>
          )}
        </div>
        {!wide && cur && <div className="px-7 pb-3"><button type="button" onClick={() => setSheet(true)} className="h-9 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px]">ดูข้อมูล {cur.name}</button></div>}
      </main>
      {modals}
    </div>
  );
}

function ChipScroll({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label} className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5">{children}</div>;
}

function DetailPanel({ f, used, canEdit, onUse, onInstall, onAddWeight, onEdit, onTrash }: {
  f: FontFamily; used: number; canEdit: boolean; onUse: () => void; onInstall: () => void; onAddWeight: () => void; onEdit: () => void; onTrash: () => void;
}) {
  const lic = licenseInfo(f.license);
  return (
    <div className="flex flex-col gap-3.5 px-[18px] py-3.5 text-[13px]">
      <div>
        <div className="mb-1.5 text-xs font-semibold text-[#3E3E3A]">ตัวอักษรทั้งชุด</div>
        <div className="break-all text-[19px] leading-[1.6] text-[#3E3E3A]" style={{ fontFamily: faceOf(f.main) }}>{FONT_GLYPH_SET}</div>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
        <span style={{ color: MUTED }}>ประเภท</span><span>{fontTypeLabel(f.font_type)}</span>
        <span style={{ color: MUTED }}>ใช้กับงาน</span><span>{f.uses.length ? f.uses.map((u) => FONT_USES.find((x) => x.key === u)?.th).join(" · ") : "ยังไม่ติดหมวด"}</span>
        <span style={{ color: MUTED }}>สิทธิ์ใช้</span><span className="justify-self-start"><LicBadge f={f} /></span>
        {f.main.license_note && <><span style={{ color: MUTED }}>หมายเหตุ</span><span className="text-[#4A4A46]">{f.main.license_note}</span></>}
        <span style={{ color: MUTED }}>ใช้ในไฟล์</span><Link href="/design/vector" className="text-[#2B55C8] hover:text-[#1D3E9A]">{used} ไฟล์</Link>
        <span style={{ color: MUTED }}>อัปโดย</span><span>{f.by ?? "—"}</span>
      </div>
      {f.license === "no_commercial" && <div className="rounded-lg bg-[#FBE5E5] p-2.5 text-xs text-[#8A1F1F]">{lic.th} — ห้ามใช้กับงานที่ขายลูกค้า</div>}
      {f.old && <div className="rounded-lg bg-[#FFF8EA] p-2.5 text-xs text-[#5A3A00]">ฟอนต์ไทยรุ่นเก่า สระและวรรณยุกต์อาจลอยหรือซ้อนกัน แนะนำแปลงข้อความเป็นเส้นแล้วตรวจก่อนส่งผลิต</div>}
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onUse} className="h-[38px] rounded-lg bg-[#1C1C1B] text-[13px] font-medium text-white hover:bg-black">ใช้ฟอนต์นี้ในไฟล์ที่เปิดอยู่</button>
        <div className="flex gap-2"><button type="button" onClick={onInstall} className={outBtn}>ติดตั้งลงคอม</button><button type="button" disabled={!canEdit} onClick={onAddWeight} className={outBtn}>เพิ่มน้ำหนัก</button></div>
        <div className="flex gap-2"><button type="button" disabled={!canEdit} onClick={onEdit} className={outBtn}>แก้ข้อมูล</button><button type="button" disabled={!canEdit} onClick={onTrash} className="h-9 flex-1 rounded-lg text-[13px] text-[#A32626] hover:bg-[#FBE5E5] disabled:opacity-40">ย้ายไปถังขยะ</button></div>
      </div>
    </div>
  );
}

export type { FontLibraryApi };
