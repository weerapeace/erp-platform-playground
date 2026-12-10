"use client";

/**
 * คลังฟอนต์แบบใหม่ (Vector Editor R-D · แบบ docs/vector-editor/design/RedesignFonts.dc.html) — PC + มือถือ
 *   ข้อความตัวอย่างพิมพ์เอง (ทุกแถวเปลี่ยนตาม) + ตัวอย่าง 5 แบบ · ขนาด · ภาษา · กรองประเภท 6 แบบ + ใช้กับงาน + ฟอนต์โปรด (ต่อคน)
 *   ฟอนต์ = ตระกูล หลายน้ำหนัก: กดแถว = กางทุกน้ำหนัก · แผงขวา (มือถือ = แผ่นเลื่อนขึ้น): ตัวอักษรทั้งชุด สิทธิ์ ใช้ในกี่ไฟล์ คนอัป
 *   ปุ่ม: ใช้ในไฟล์ที่เปิดอยู่ · ติดตั้งลงคอม · เพิ่มน้ำหนัก · แก้ข้อมูล · ย้ายไปถังขยะ (ย้อนกลับได้)
 *   ข้อมูลกลาง gift_card_fonts (ใช้ร่วม Creative Studio + การ์ดของขวัญ) · สิทธิ์ vector.view/studio.view ดู · vector.edit/studio.edit แก้
 *   "ใช้ในไฟล์ที่เปิดอยู่" = ส่งข้อความ BroadcastChannel "vector-editor" { type: "use-font", font: "upload:<id>", family, weight }
 *     หน้า Editor ที่เปิดอยู่ตอบ { type: "use-font-ack" } (ยังไม่มีคนตอบ = แจ้งให้เปิดไฟล์ก่อน)
 *   เปลือก = FontPageLayout (เมนูแอป "ฟอนต์" ของตัวเอง · แบบ A 2026-12-10): แท็บ คลังฟอนต์ · สร้างฟอนต์เอง · ถังขยะ (?tab=trash)
 *     ตัวกรอง ประเภท | ใช้กับงาน = แถวชิปเดียวใต้ช่องค้นหา · ตัวกรองที่เลือกโชว์เป็นชิป ✕ + ล้างทั้งหมด
 *     แผงข้อมูลขวาซ่อน/เปิดได้ (เริ่มปิด · กดการ์ดแล้วเปิด · จำต่อคน) — ปิดแล้วรายการกว้างเต็ม
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
import { FONT_GLYPH_SET, FONT_SAMPLES, FONT_TYPE_LIST, fontTypeLabel, groupFontFamilies, styleLabel, type FontFamily } from "@/lib/font-family";
import { useFontLibrary, type FontLibraryApi } from "./use-font-library";
import { askConfirm } from "@/components/modal/ask-dialog";
import { loadBrandFont, useBrandFontStatus } from "@/lib/brand-font-loader";
import { importTeamFonts } from "@/lib/font-library-client";
import { TEAM_FONT_SET, findGoogleFont, teamFontPicks } from "@/lib/brand-fonts-catalog";
import { FontUploadModal } from "./font-upload-modal";
import { FontEditModal } from "./font-edit-modal";
import { FontPageLayout, type FontTab } from "./font-page-layout";

const INK = "#1C1C1B", MUTED = "#6B6B66", LINE = "#E6E5E1";
const faceOf = (f: BrandFont) => `'${uploadFontFamily(f.id)}', 'Sarabun', sans-serif`;
const wl = (n: number) => `${n} น้ำหนัก`;
const pill = (on: boolean) => `h-[30px] shrink-0 whitespace-nowrap rounded-full px-3 text-[13px] ${on ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A] hover:bg-[#E6E5E1]"}`;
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

/** แผงข้อมูลขวา เปิด/ปิด — จำต่อคน (เครื่องนี้) */
function usePanelPref(userId: string | null | undefined): [boolean, (v: boolean) => void] {
  const key = `font-lib-panel:${userId ?? "anon"}`;
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(key) === "1"); } catch { /* ไม่มีที่เก็บ = เริ่มปิด */ } }, [key]);
  const set = useCallback((v: boolean) => { setOpen(v); try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* ignore */ } }, [key]);
  return [open, set];
}

export function FontLibraryView() {
  const { can: canPerm, permsReady, user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const phone = useMediaQuery("(max-width: 767px)");
  const api = useFontLibrary();
  const [tab, setTabState] = useState<FontTab>(sp.get("tab") === "trash" ? "trash" : "library");
  const setTab = (t: FontTab) => { setTabState(t); router.replace(t === "trash" ? "/design/vector/fonts?tab=trash" : "/design/vector/fonts", { scroll: false }); };
  const [panelOpen, setPanelOpen] = usePanelPref(user?.id);
  const [query, setQuery] = useState("");
  // ถังขยะ (ตระกูลที่ย้ายลงถัง · กู้คืนได้)
  const [trashFonts, setTrashFonts] = useState<BrandFont[] | null>(null);
  const loadTrash = useCallback(async () => {
    try {
      const res = await apiFetch("/api/studio/fonts?trash=1");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "โหลดถังขยะไม่สำเร็จ");
      setTrashFonts(j.data ?? []);
    } catch { setTrashFonts([]); }
  }, []);
  useEffect(() => { void loadTrash(); }, [loadTrash, api.fonts.length]);
  const trashFams = useMemo(() => groupFontFamilies(trashFonts ?? []), [trashFonts]);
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
  const q = query.trim().toLowerCase();
  const list = fams.filter((f) => (type === "all" || f.font_type === type) && inCat(f, cat) && (lang === "all" || f.lang === lang || f.lang === "unknown") && (!q || f.name.toLowerCase().includes(q)));
  const cur = fams.find((f) => f.key === sel) ?? list[0] ?? null;
  useEffect(() => { if (sel && !fams.some((f) => f.key === sel)) setSel(null); }, [fams, sel]);

  if (!permsReady) return <LoadingState />;
  if (!canPerm("vector.view") && !canPerm("studio.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูคลังฟอนต์" hint="ขอสิทธิ์ vector.view จากผู้ดูแลระบบ" />;
  const canEdit = api.can.edit;

  // กดการ์ด = เลือก + กางน้ำหนัก + เปิดแผงข้อมูล (PC) · จำว่าเปิดแผงไว้
  const pick = (f: FontFamily) => { setSel(f.key); setOpen((o) => (o === f.key ? null : f.key)); if (!phone && !panelOpen) setPanelOpen(true); };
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
      void loadTrash();
      toast.undo(`ย้าย ${f.name} (${wl(ids.length)}) ไปถังขยะแล้ว — งานเก่าที่ใช้ยังแสดงได้`, async () => {
        try { await api.restore(ids); void loadTrash(); toast.success("กู้คืนแล้ว"); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restoreFamily = async (f: FontFamily) => {
    const ids = f.weights.map((w) => w.id);
    try {
      await api.restore(ids);
      setTrashFonts((l) => (l ?? []).filter((x) => !ids.includes(x.id)));
      toast.undo(`กู้คืน ${f.name} (${wl(ids.length)}) กลับเข้าคลังแล้ว`, async () => {
        try { for (const id of ids) await api.trashIds([id]); void loadTrash(); } catch (e) { toast.error((e as Error).message); }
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
      message: `ฟอนต์ฟรี (Google Fonts · OFL ใช้ขายได้) ${TEAM_FONT_SET.length} ตระกูล รวม ${teamFontPicks().length} ไฟล์:
${names}

ตัวที่มีในคลังแล้วจะข้าม · ใช้เวลาประมาณ 2–3 นาที · นำเข้าแล้วกด "ย้อนกลับ" ได้`,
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
    <button type="button" disabled={!!teamJob} onClick={() => void importTeam()} title="ฟอนต์ฟรีใช้ขายได้ที่ทีมใช้บ่อย (แอดมิน)"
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

  const searchBar = (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-white px-3 py-2`} style={{ borderColor: LINE }}>
      <label className="flex min-w-0 flex-[1_1_220px] items-center gap-2">
        <Icon name="search" className="text-[#6B6B66]" />
        <input aria-label="ค้นหาชื่อฟอนต์" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อฟอนต์" className="h-9 min-w-0 flex-1 border-0 bg-transparent text-[15px] outline-none" />
        {query && <button type="button" aria-label="ล้างคำค้น" onClick={() => setQuery("")} className="text-[#8A8984]"><Icon name="cancel" /></button>}
      </label>
      {!phone && <div className="h-[26px] w-px bg-[#E6E5E1]" />}
      <label className="flex min-w-0 flex-[1_1_260px] items-center gap-2">
        <Icon name="edit" className="text-[#6B6B66]" />
        <input aria-label="ข้อความตัวอย่าง" value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ชื่อลูกค้าเพื่อลองดูทุกฟอนต์" className="h-9 min-w-0 flex-1 border-0 bg-transparent text-[15px] outline-none" />
        {text && <button type="button" aria-label="ล้างข้อความ" onClick={() => setText("")} className="text-[#8A8984]"><Icon name="cancel" /></button>}
      </label>
      {!phone && <div className="h-[26px] w-px bg-[#E6E5E1]" />}
      <label className="flex items-center gap-2 text-[13px] text-[#6B6B66]">ขนาด<input type="range" min={20} max={72} step={2} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="ขนาดตัวอย่าง" className={phone ? "w-28" : "w-[100px]"} /><span className="w-[26px] text-[#1C1C1B]">{size}</span></label>
      <div role="group" aria-label="ภาษา" className="flex gap-1">{langOpts.map(([k, l]) => <button key={k} type="button" onClick={() => setLang(k)} className={pill(lang === k)}>{l}</button>)}</div>
    </div>
  );
  // แบบ A: ประเภท | ใช้กับงาน ในแถวเดียว (มือถือเลื่อนข้าง)
  const chipRow = (
    <div role="group" aria-label="ตัวกรอง" className={`flex items-center gap-1.5 ${phone ? "-mx-3 overflow-x-auto px-3 pb-0.5" : "flex-wrap"}`}>
      <span className="shrink-0 text-xs text-[#6B6B66]">ประเภท</span>
      {typeOpts.map(([k, l]) => <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={pill(type === k)}>{l} <span className="opacity-60">{countType(k)}</span></button>)}
      <span className="mx-1 h-5 w-px shrink-0 bg-[#DCDBD6]" aria-hidden="true" />
      <span className="shrink-0 text-xs text-[#6B6B66]">ใช้กับงาน</span>
      {catOpts.map(([k, l]) => <button key={k} type="button" aria-pressed={cat === k} onClick={() => setCat(k)} className={pill(cat === k)}>{l} <span className="opacity-60">{countCat(k)}</span></button>)}
    </div>
  );
  // ตัวกรองที่เลือกอยู่ → ชิป ✕ + ล้างทั้งหมด
  const active: { key: string; label: string; clear: () => void }[] = [
    ...(q ? [{ key: "q", label: `ชื่อ: ${query.trim()}`, clear: () => setQuery("") }] : []),
    ...(type !== "all" ? [{ key: "type", label: `ประเภท: ${typeOpts.find(([k]) => k === type)?.[1] ?? type}`, clear: () => setType("all") }] : []),
    ...(cat !== "all" ? [{ key: "cat", label: cat === "fav" ? "ฟอนต์โปรด" : `ใช้กับ: ${catOpts.find(([k]) => k === cat)?.[1] ?? cat}`, clear: () => setCat("all") }] : []),
    ...(lang !== "all" ? [{ key: "lang", label: `ภาษา: ${langOpts.find(([k]) => k === lang)?.[1]}`, clear: () => setLang("all") }] : []),
  ];
  const activeRow = active.length > 0 && (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
      <span className="text-[#6B6B66]">กรองอยู่ ({list.length} จาก {fams.length})</span>
      {active.map((a) => (
        <button key={a.key} type="button" onClick={a.clear} aria-label={`เอาตัวกรอง ${a.label} ออก`}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-[#C9D6F5] bg-[#EEF2FD] pl-2.5 pr-1.5 text-[#1D3E9A] hover:bg-[#E2E9FB]">
          {a.label}<Icon name="cancel" className="h-3.5 w-3.5" />
        </button>
      ))}
      <button type="button" onClick={() => { setQuery(""); setType("all"); setCat("all"); setLang("all"); }} className="h-7 px-1.5 text-[#2B55C8] underline-offset-2 hover:underline">ล้างทั้งหมด</button>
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
  const counts = { library: fams.length, trash: trashFams.length || null };
  const onTab = (k: FontTab) => { if (k === "creator") return false; setTab(k); return true; };

  // ─── ถังขยะ ───
  const trashView = (
    <div className={`flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain ${phone ? "px-3 pb-4 pt-3" : "px-7 pb-5 pt-4"}`}>
      <p className="m-0 text-[13px] text-[#6B6B66]">ฟอนต์ที่ย้ายลงถังขยะ — งานเก่าที่ใช้ยังแสดงได้ · กู้คืนกลับเข้าคลังได้ทุกเมื่อ (ไม่มีการลบถาวรจากหน้านี้)</p>
      {trashFonts === null && <LoadingState />}
      {trashFonts !== null && !trashFams.length && <div className="rounded-xl border border-dashed border-[#DCDBD6] bg-white p-8 text-center text-sm text-[#6B6B66]">ถังขยะว่าง</div>}
      {trashFams.map((f) => (
        <div key={f.key} className="flex items-center gap-3 rounded-xl border border-[#E6E5E1] bg-white px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold">{f.name} <span className="font-normal text-[#6B6B66]">· {wl(f.weights.length)} · {fontTypeLabel(f.font_type)}</span></div>
            <div className="truncate text-[22px]" style={{ fontFamily: faceOf(f.main) }}>{shown}</div>
          </div>
          {canEdit && <button type="button" onClick={() => void restoreFamily(f)} className="h-9 shrink-0 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] hover:bg-slate-50">กู้คืน</button>}
        </div>
      ))}
    </div>
  );

  const actions = tab === "library" ? <>{teamBtn}{uploadBtn}</> : null;

  // ─── มือถือ ───
  if (phone) {
    return (
      <FontPageLayout tab={tab} counts={counts} actions={actions} onTab={onTab}>
        {tab === "trash" ? trashView : (
          <>
            <div className="sticky top-0 z-10 space-y-2.5 bg-[#F4F4F2] px-3 pb-2 pt-2.5">
              {searchBar}
              {chipRow}
              {activeRow}
              {presetRow}
            </div>
            <div className="px-3 pb-4">{rows}</div>
            <BottomSheet open={sheet && !!cur} onClose={() => setSheet(false)} title={cur?.name ?? ""} subtitle={cur ? `${wl(cur.weights.length)} · ${fontTypeLabel(cur.font_type)}` : ""}>
              {detail}
            </BottomSheet>
          </>
        )}
        {modals}
      </FontPageLayout>
    );
  }

  // ─── PC ───
  const showPanel = panelOpen && !!cur;
  return (
    <FontPageLayout tab={tab} counts={counts} actions={actions} onTab={onTab}>
      {tab === "trash" ? trashView : (
        <>
          <div className="flex flex-none flex-col gap-2.5 px-7 pb-3 pt-3">
            {searchBar}
            {chipRow}
            {activeRow}
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">{presetRow}</div>
              <button type="button" onClick={() => setPanelOpen(!panelOpen)} aria-pressed={panelOpen}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-[13px] hover:bg-slate-50">
                <Icon value="i:layout-sidebar-right" size={16} />
                {panelOpen ? "ซ่อนแผงข้อมูล" : "แสดงแผงข้อมูล"}
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 gap-4 px-7 pb-5">
            <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain">{rows}</div>
            {showPanel && cur && (
              <aside className="flex w-[300px] flex-none flex-col overflow-y-auto overscroll-contain rounded-[14px] border bg-white" style={{ borderColor: LINE }}>
                <div className="relative border-b border-[#ECEBE7] p-[18px]">
                  <button type="button" aria-label="ซ่อนแผงข้อมูล" onClick={() => setPanelOpen(false)} className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-[#8A8984] hover:bg-slate-50"><Icon name="cancel" /></button>
                  <div style={{ fontFamily: faceOf(cur.main), fontSize: 60, lineHeight: 1.1, opacity: fontSt(cur.main.id) === "ok" ? 1 : 0.45 }}>กข Aa</div>
                  {loadNote(cur.main)}
                  <div className="mt-2 text-lg font-semibold">{cur.name}</div>
                  <div className="text-[13px]" style={{ color: MUTED }}>{wl(cur.weights.length)} · {cur.lang === "th" ? "ไทย + อังกฤษ" : cur.lang === "en" ? "อังกฤษ" : "ยังไม่ทราบภาษา"}</div>
                </div>
                {detail}
              </aside>
            )}
          </div>
        </>
      )}
      {modals}
    </FontPageLayout>
  );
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
