"use client";

// ============================================================
// ขั้น 3 "AI ร่าง" ของป๊อป ✨ ให้ AI ร่างรายละเอียดสินค้า (เจ้าของเลือก 2026-12-13 รอบ 6)
//   ฉบับที่ N + ย้อนฉบับก่อน · ความจำ AI (ชุดเดียวกับป๊อปจุดเด่น) · ช่อง "บอก AI"
//   ชื่อ (นับ x/100) · Introduction · Description เป็นบรรทัด (ติ๊กเก็บ · ชอบ · ไม่ชอบ · คิดใหม่ · ลบ · ลาก · เพิ่ม)
//   คิดใหม่เฉพาะส่วน = ไม่ส่งรูป (~฿0.3) · ไทย/อังกฤษ PC ข้างกัน (ภาษาผู้ใช้ก่อน) · มือถือสลับแท็บ
//   ตารางสี SKU ไทย↔อังกฤษ · ปุ่ม แก้ไข ↔ พรีวิว (หน้าร้าน / ก่อน-หลัง)
// ============================================================

import { useLayoutEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Spinner } from "@/components/spinner";
import { AiMemoryPanel, useAiMemory } from "@/components/ai-memory";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { DESC_MIN_LINES, NAME_MAX, PLATFORM_NAME_LIMITS, draftWarnings, type PartHow, type PartTarget, type SkuColorFix } from "@/lib/product-detail-draft";

export type DocLine = { id: string; th: string; en: string; keep: boolean; liked?: boolean; disliked?: boolean };
export type DraftDoc = { name_th: string; name_en: string; introduction: string; introduction_en: string; lines: DocLine[] };
export type ColorFix = SkuColorFix & { on: boolean };

let lineSeq = 0;
export const newLine = (th = "", en = ""): DocLine => ({ id: `l${Date.now().toString(36)}${(lineSeq++).toString(36)}`, th, en, keep: true });
/** บรรทัดที่ใช้ได้จริง (ไม่ว่าง · ไม่ได้กดไม่ชอบ) */
export const usableLines = (d: DraftDoc | null) => (d?.lines ?? []).filter((l) => l.th.trim() && !l.disliked);

function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} style={{ ...props.style, overflow: "hidden", resize: "none" }} />;
}

const tinyBtn = "h-6 px-2 text-[11px] rounded-full border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1";
const box = "w-full px-2 py-1.5 text-[13px] leading-relaxed text-slate-700 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300";

export function DraftEditor({
  brandId, current, docs, ver, setDocs, setVer, colorFixes, setColorFixes, partBody, onRedoAll, busyAll,
  shortReason, warranty, price, coverKey, skuColors, sizeText, photoCard,
}: {
  brandId: string | null;
  current: Record<string, unknown>;
  docs: DraftDoc[];
  ver: number;
  setDocs: (fn: (p: DraftDoc[]) => DraftDoc[]) => void;
  setVer: (n: number) => void;
  colorFixes: ColorFix[];
  setColorFixes: (fn: (p: ColorFix[]) => ColorFix[]) => void;
  /** ตัวคำขอพื้นฐานตอนคิดใหม่เฉพาะส่วน (parent_id · facts · template · style · override …) */
  partBody: () => Record<string, unknown>;
  onRedoAll: (hint: string) => void;
  busyAll: boolean;
  shortReason: string;
  warranty: string;
  price: { sale: string; fake: string };
  coverKey: string | null;
  /** สีของ SKU ทุกตัว (หลังแปล) ไว้โชว์ในพรีวิว */
  skuColors: { code: string; th: string; en: string; oldTh: string; oldEn: string }[];
  sizeText: string;
  /** การ์ด "AI ดูจากรูป" (ผู้เรียกทำให้ · state อยู่ข้างนอก) */
  photoCard: React.ReactNode;
}) {
  const t = useT();
  const toast = useToast();
  const { user } = useAuth();
  const uiEn = t("th", "en") === "en";
  const memo = useAiMemory("desc", brandId);
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [pvTab, setPvTab] = useState<"shop" | "diff">("shop");
  const [pvLang, setPvLang] = useState<"th" | "en">(uiEn ? "en" : "th");
  const [mLang, setMLang] = useState<"th" | "en">(uiEn ? "en" : "th");   // มือถือ: แท็บภาษา
  const [ruleFor, setRuleFor] = useState<"name" | "intro" | null>(null);
  const [ruleText, setRuleText] = useState("");
  const [drag, setDrag] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const doc = docs[ver] ?? null;
  if (!doc) return null;

  const setDoc = (fn: (d: DraftDoc) => DraftDoc) => setDocs((p) => p.map((d, i) => (i === ver ? fn(d) : d)));
  const pushDoc = (next: DraftDoc) => { setDocs((p) => [...p, next]); setVer(docs.length); };
  const setLine = (id: string, patch: Partial<DocLine>) => setDoc((d) => ({ ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));

  const live = usableLines(doc);
  const unkept = doc.lines.filter((l) => !l.keep || l.disliked);
  const shortBy = Math.max(0, DESC_MIN_LINES - live.length);
  const warns = draftWarnings({ name_th: doc.name_th, lines: doc.lines, warranty }, t);

  /** คิดใหม่เฉพาะส่วน — ไม่ส่งรูป (~฿0.3) */
  const part = async (target: PartTarget, how: PartHow, extra: { idx?: number[]; count?: number } = {}) => {
    const key = `${target}:${how}:${(extra.idx ?? []).join(",")}`;
    setBusy(key);
    try {
      const r = await apiFetch("/api/ai/product-detail", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...partBody(), hint: hint.trim() || undefined, part: { target, how, ...extra, doc: { ...doc, lines: doc.lines.map((l) => ({ th: l.th, en: l.en, keep: l.keep && !l.disliked })) } } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("AI ตอบไม่สำเร็จ", "AI call failed"));
      const d = j.data ?? {};
      const next: DraftDoc = { ...doc, lines: doc.lines.map((l) => ({ ...l })) };
      if (target === "name") { next.name_th = String(d.name_th ?? next.name_th); next.name_en = String(d.name_en ?? next.name_en); }
      else if (target === "intro") { next.introduction = String(d.introduction ?? next.introduction); next.introduction_en = String(d.introduction_en ?? next.introduction_en); }
      else {
        const got = ((d.lines ?? []) as { th: string; en: string }[]).filter((l) => l.th);
        if (how === "fill") next.lines = [...next.lines, ...got.map((l) => newLine(l.th, l.en))];
        else (extra.idx ?? []).forEach((i, k) => { if (got[k] && next.lines[i]) next.lines[i] = newLine(got[k].th, got[k].en); });
        if (!got.length) toast.info(t("AI ไม่ได้ส่งบรรทัดใหม่มา — ข้อมูลอาจไม่พอ", "AI sent no new lines — maybe not enough facts"));
        setReason(String(d.desc_short_reason ?? ""));
      }
      pushDoc(next);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("AI ตอบไม่สำเร็จ", "AI call failed")); }
    finally { setBusy(null); }
  };

  const translate = async (key: string, text: string, to: "th" | "en", put: (v: string) => void) => {
    if (!text.trim()) return;
    setSyncing(key);
    try {
      const j = await apiFetch("/api/ai/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ place: "product", text: text.slice(0, 4000), to }) }).then((r) => r.json());
      const out = String((j?.data?.translated ?? j?.translated) ?? "").trim();
      if (out) put(out);
    } catch { /* แปลไม่ได้ แก้เองได้ */ }
    finally { setSyncing(null); }
  };

  const likeLine = async (l: DocLine) => {
    if (l.liked) { if (await memo.call("remove", "liked", l.th, "brand")) setLine(l.id, { liked: false }); return; }
    if (await memo.call("add", "liked", l.th, "brand")) {
      setLine(l.id, { liked: true, disliked: false, keep: true });
      toast.undo(t("จำไว้ว่าชอบแล้ว", "Remembered as liked"), async () => { if (await memo.call("remove", "liked", l.th, "brand")) setLine(l.id, { liked: false }); });
    }
  };
  const dislikeLine = async (l: DocLine) => {
    if (l.disliked) { if (await memo.call("remove", "disliked", l.th, "brand")) setLine(l.id, { disliked: false, keep: true }); return; }
    if (await memo.call("add", "disliked", l.th, "brand")) {
      setLine(l.id, { disliked: true, liked: false, keep: false });
      toast.undo(t("ไม่ใช้บรรทัดนี้ + AI จะไม่เขียนแบบนี้อีก", "Line dropped — AI won't write this again"), async () => { if (await memo.call("remove", "disliked", l.th, "brand")) setLine(l.id, { disliked: false, keep: true }); });
    }
  };
  const delLine = (l: DocLine) => {
    const before = doc.lines;
    setDoc((d) => ({ ...d, lines: d.lines.filter((x) => x.id !== l.id) }));
    toast.undo(t("ลบบรรทัดแล้ว", "Line deleted"), () => setDoc((d) => ({ ...d, lines: before })));
  };
  const dropOn = (targetId: string) => {
    if (!drag || drag === targetId) return;
    setDoc((d) => {
      const from = d.lines.findIndex((x) => x.id === drag), to = d.lines.findIndex((x) => x.id === targetId);
      if (from < 0 || to < 0) return d;
      const lines = [...d.lines]; const [m] = lines.splice(from, 1); lines.splice(to, 0, m);
      return { ...d, lines };
    });
    setDrag(null);
  };
  const move = (id: string, dir: -1 | 1) => setDoc((d) => {
    const i = d.lines.findIndex((x) => x.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= d.lines.length) return d;
    const lines = [...d.lines]; [lines[i], lines[j]] = [lines[j], lines[i]];
    return { ...d, lines };
  });
  const saveRule = async () => {
    const txt = ruleText.trim();
    if (!txt) return;
    if (await memo.call("add", "rules", txt, "brand")) {
      toast.undo(t("จำเป็นกฎแล้ว — รอบหน้า AI จะทำตาม", "Saved as a rule — AI follows it next time"), () => void memo.call("remove", "rules", txt, "brand"));
      const target = ruleFor; setRuleFor(null); setRuleText("");
      if (target) void part(target, "redo");
    }
  };

  const langCols = (uiEn ? ["en", "th"] : ["th", "en"]) as ("th" | "en")[];
  const colCls = (lg: "th" | "en") => (lg === mLang ? "" : "hidden sm:block");
  const langTag = (lg: "th" | "en") => <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${lg === "th" ? "bg-slate-100 text-slate-500" : "bg-sky-50 text-sky-600"}`}>{lg === "th" ? t("ไทย", "Thai") : "EN"}</span>;
  const ruleBox = (target: "name" | "intro") => ruleFor === target && (
    <div className="flex gap-1.5 mt-1.5">
      <input value={ruleText} onChange={(e) => setRuleText(e.target.value)} autoFocus placeholder={t("ไม่ชอบตรงไหน? เช่น ไม่ต้องใส่คำว่า พรีเมียม", "What's wrong? e.g. don't use the word premium")}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveRule(); } }}
        className="flex-1 min-w-0 h-8 px-2 text-[12.5px] border border-rose-200 rounded-lg" />
      <button type="button" onClick={() => void saveRule()} disabled={!ruleText.trim()} className="h-8 px-2.5 text-[12px] font-medium rounded-lg bg-rose-600 text-white disabled:opacity-40">{t("จำเป็นกฎ + คิดใหม่", "Save rule + redo")}</button>
    </div>
  );

  // ── พรีวิว ──
  const pv = (th: string, en: string) => (pvLang === "en" ? en || th : th || en);
  const sale = Number(price.sale), fake = Number(price.fake);
  const preview = (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
          {([["shop", t("หน้าร้าน", "Shop page")], ["diff", t("ก่อน / หลัง", "Before / after")]] as const).map(([k, lb]) => (
            <button key={k} type="button" onClick={() => setPvTab(k)} className={`h-8 px-3 text-[12px] font-medium ${pvTab === k ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50"}`}>{lb}</button>
          ))}
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden ml-auto">
          {(["th", "en"] as const).map((lg) => <button key={lg} type="button" onClick={() => setPvLang(lg)} className={`h-8 px-3 text-[12px] font-semibold ${pvLang === lg ? "bg-violet-50 text-violet-700" : "text-slate-400"}`}>{lg.toUpperCase()}</button>)}
        </div>
      </div>
      {warns.length > 0 && <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[12px] text-amber-800">⚠️ {warns.join(" · ")}</div>}
      {pvTab === "shop" ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden sm:flex">
          <div className="sm:w-[42%] bg-slate-50 aspect-square shrink-0">
            {coverKey ? <img src={r2ImageUrl(coverKey, 400) ?? ""} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full grid place-items-center text-slate-300 text-sm">{t("ไม่มีรูป", "No image")}</div>}
          </div>
          <div className="flex-1 min-w-0 p-3 space-y-2">
            <p className="text-[14px] font-semibold text-slate-800 leading-snug">{pv(doc.name_th, doc.name_en)}</p>
            {sale > 0 && (
              <p className="flex items-baseline gap-2">
                <span className="text-[18px] font-bold text-rose-600">฿{sale.toLocaleString()}</span>
                {fake > sale && <><span className="text-[12px] text-slate-400 line-through">฿{fake.toLocaleString()}</span><span className="text-[11px] px-1.5 rounded bg-rose-50 text-rose-600">-{Math.round((1 - sale / fake) * 100)}%</span></>}
              </p>
            )}
            <p className="text-[12px] text-slate-600">{pvLang === "en" ? "Warranty" : "ประกัน"}: <b className="font-medium">{warranty || "—"}</b></p>
            {skuColors.length > 0 && <div className="flex flex-wrap gap-1">{skuColors.map((c) => <span key={c.code} className="text-[11px] px-2 py-0.5 rounded-full border border-slate-200 text-slate-600">{pv(c.th, c.en) || c.code}</span>)}</div>}
            {sizeText && <p className="text-[12px] text-slate-500">{pvLang === "en" ? "Size" : "ขนาด"}: {sizeText}</p>}
            <p className="text-[12.5px] text-slate-700 leading-relaxed whitespace-pre-wrap">{pv(doc.introduction, doc.introduction_en)}</p>
            <ul className="space-y-0.5">{live.map((l) => <li key={l.id} className="text-[12.5px] text-slate-700">- {pv(l.th, l.en)}</li>)}</ul>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white">
          {([
            [t("ชื่อสินค้า", "Product name"), String(current.name_th ?? ""), doc.name_th],
            ["Name En", String(current.name_en ?? ""), doc.name_en],
            ["Introduction", String(current.introduction ?? ""), doc.introduction],
            ["Introduction En", String(current.introduction_en ?? ""), doc.introduction_en],
            ["Description", String(current.description ?? ""), live.map((l) => `- ${l.th}`).join("\n")],
            ["English Description", String(current.english_description ?? ""), live.map((l) => `- ${l.en}`).join("\n")],
          ] as const).filter(([, , nw]) => nw.trim()).map(([lb, old, nw]) => (
            <div key={lb} className="px-3 py-2">
              <p className="text-[11.5px] font-semibold text-slate-600 mb-0.5">{lb} {old.trim() === nw.trim() && <span className="font-normal text-slate-400">· {t("เหมือนเดิม", "unchanged")}</span>}</p>
              {old.trim() && old.trim() !== nw.trim() && <p className="text-[11.5px] text-slate-400 line-through whitespace-pre-wrap break-words">{old}</p>}
              <p className="text-[12.5px] text-slate-800 whitespace-pre-wrap break-words">{nw}</p>
            </div>
          ))}
          {colorFixes.filter((c) => c.on).map((c) => (
            <div key={c.id} className="px-3 py-1.5 text-[12px] text-slate-600">{t("สี", "Colour")} {c.code}: {c.filled === "en" ? <>{c.th} → <b>{c.en}</b></> : <>{c.en} → <b>{c.th}</b></>}</div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* แถบบน: แก้ไข ↔ พรีวิว · ฉบับที่ · ย้อน */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
          {([["edit", t("✎ แก้ไข", "✎ Edit")], ["preview", t("👁 พรีวิว", "👁 Preview")]] as const).map(([k, lb]) => (
            <button key={k} type="button" onClick={() => setMode(k)} className={`h-8 px-3 text-[12px] font-medium ${mode === k ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{lb}</button>
          ))}
        </div>
        <span className="text-[12px] text-slate-500">{t(`ฉบับที่ ${ver + 1}/${docs.length}`, `Version ${ver + 1}/${docs.length}`)}</span>
        <button type="button" className={tinyBtn} disabled={ver === 0} onClick={() => setVer(ver - 1)}>↶ {t("ย้อนฉบับก่อน", "Previous version")}</button>
        {ver < docs.length - 1 && <button type="button" className={tinyBtn} onClick={() => setVer(ver + 1)}>{t("ฉบับถัดไป", "Next version")} ↷</button>}
      </div>

      {mode === "preview" ? preview : (
        <>
          {photoCard}

          <AiMemoryPanel mem={memo.mem} canManage={memo.canManage} userId={user?.id ?? null} onCall={memo.call}
            likedHint={t("ชอบ — AI ใส่เมื่อเหมาะกับสินค้า (ใช้ร่วมกับป๊อปจุดเด่น)", "Liked — used when it fits (shared with the highlights popup)")} />

          <div className="flex gap-1.5">
            <input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={400} placeholder={t("บอก AI เช่น เน้นใส่ไปทำงาน · ไม่ต้องพูดถึงของขวัญ", "Tell AI, e.g. focus on work use · skip the gift angle")}
              className="flex-1 min-w-0 h-9 px-2.5 text-[13px] border border-slate-200 rounded-lg" />
            <button type="button" onClick={() => onRedoAll(hint.trim())} disabled={busyAll}
              title={t("ดูรูปใหม่ทั้งหมด ~฿1 (รูปจำไว้ 5 นาที) · บรรทัดที่กดชอบจะถูกเก็บไว้", "Redo everything ~฿1 (photos cached 5 min) · liked lines are kept")}
              className="shrink-0 h-9 px-3 text-[12.5px] font-medium rounded-lg border border-fuchsia-200 text-fuchsia-700 bg-fuchsia-50 hover:bg-fuchsia-100 disabled:opacity-50 inline-flex items-center gap-1">
              {busyAll && <Spinner />}{t("คิดใหม่ทั้งหมด ~฿1", "Redo all ~฿1")}
            </button>
          </div>

          {/* มือถือ: แท็บภาษา */}
          <div className="sm:hidden inline-flex rounded-lg border border-slate-200 overflow-hidden">
            {(["th", "en"] as const).map((lg) => <button key={lg} type="button" onClick={() => setMLang(lg)} className={`h-8 px-4 text-[12px] font-semibold ${mLang === lg ? "bg-violet-50 text-violet-700" : "text-slate-400"}`}>{lg === "th" ? t("ไทย", "Thai") : "English"}</button>)}
          </div>

          {/* ชื่อสินค้า */}
          <section className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
              <span className="text-[12.5px] font-semibold text-slate-700">{t("ชื่อสินค้า", "Product name")}</span>
              <span className={`text-[11px] tabular-nums ${doc.name_th.length > NAME_MAX ? "text-rose-600 font-semibold" : "text-slate-400"}`}>{doc.name_th.length}/{NAME_MAX}</span>
              <span className="text-[10.5px] text-slate-400">{PLATFORM_NAME_LIMITS.map((p) => `${p.label} ${p.max}`).join(" · ")}</span>
              <span className="flex-1" />
              <button type="button" className={tinyBtn} disabled={!!busy} onClick={() => void part("name", "redo")}>{busy === "name:redo:" && <Spinner />}↻ {t("คิดใหม่", "Redo")}</button>
              <button type="button" className={tinyBtn} disabled={!!busy} onClick={() => void part("name", "shorter")}>{busy === "name:shorter:" && <Spinner />}{t("สั้นลง", "Shorter")}</button>
              <button type="button" className={`${tinyBtn} text-rose-600 border-rose-200`} onClick={() => { setRuleFor(ruleFor === "name" ? null : "name"); setRuleText(""); }}>👎 {t("ไม่ชอบ…", "Dislike…")}</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {langCols.map((lg) => (
                <div key={lg} className={colCls(lg)}>
                  <div className="flex items-center gap-1.5 mb-0.5">{langTag(lg)}
                    <button type="button" className="text-[10.5px] text-indigo-600 hover:underline disabled:opacity-40" disabled={syncing === `name-${lg}`}
                      onClick={() => void translate(`name-${lg}`, lg === "th" ? doc.name_th : doc.name_en, lg === "th" ? "en" : "th", (v) => setDoc((d) => (lg === "th" ? { ...d, name_en: v } : { ...d, name_th: v })))}>
                      {syncing === `name-${lg}` ? t("กำลังแปล…", "Translating…") : lg === "th" ? t("⇄ แปลไปอังกฤษ", "⇄ to English") : t("⇄ แปลไปไทย", "⇄ to Thai")}
                    </button>
                  </div>
                  <AutoTextarea value={lg === "th" ? doc.name_th : doc.name_en} onChange={(e) => setDoc((d) => (lg === "th" ? { ...d, name_th: e.target.value } : { ...d, name_en: e.target.value }))} className={box} />
                </div>
              ))}
            </div>
            {ruleBox("name")}
          </section>

          {/* Introduction */}
          <section className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
              <span className="text-[12.5px] font-semibold text-slate-700">Introduction</span>
              <span className="text-[10.5px] text-slate-400">{t("คิดใหม่ครั้งละ ~฿0.3 · ไม่ส่งรูป", "~฿0.3 per redo · text only")}</span>
              <span className="flex-1" />
              {(["redo", "longer", "shorter"] as const).map((h) => (
                <button key={h} type="button" className={tinyBtn} disabled={!!busy} onClick={() => void part("intro", h)}>
                  {busy === `intro:${h}:` && <Spinner />}{h === "redo" ? `↻ ${t("คิดใหม่", "Redo")}` : h === "longer" ? t("ยาวขึ้น", "Longer") : t("สั้นลง", "Shorter")}
                </button>
              ))}
              <button type="button" className={`${tinyBtn} text-rose-600 border-rose-200`} onClick={() => { setRuleFor(ruleFor === "intro" ? null : "intro"); setRuleText(""); }}>👎 {t("ไม่ชอบ…", "Dislike…")}</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {langCols.map((lg) => (
                <div key={lg} className={colCls(lg)}>
                  <div className="flex items-center gap-1.5 mb-0.5">{langTag(lg)}
                    <button type="button" className="text-[10.5px] text-indigo-600 hover:underline disabled:opacity-40" disabled={syncing === `intro-${lg}`}
                      onClick={() => void translate(`intro-${lg}`, lg === "th" ? doc.introduction : doc.introduction_en, lg === "th" ? "en" : "th", (v) => setDoc((d) => (lg === "th" ? { ...d, introduction_en: v } : { ...d, introduction: v })))}>
                      {syncing === `intro-${lg}` ? t("กำลังแปล…", "Translating…") : lg === "th" ? t("⇄ แปลไปอังกฤษ", "⇄ to English") : t("⇄ แปลไปไทย", "⇄ to Thai")}
                    </button>
                  </div>
                  <AutoTextarea value={lg === "th" ? doc.introduction : doc.introduction_en} onChange={(e) => setDoc((d) => (lg === "th" ? { ...d, introduction: e.target.value } : { ...d, introduction_en: e.target.value }))} className={box} />
                </div>
              ))}
            </div>
            {ruleBox("intro")}
          </section>

          {/* Description เป็นบรรทัด */}
          <section className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
              <span className="text-[12.5px] font-semibold text-slate-700">Description</span>
              <span className={`text-[11px] px-1.5 rounded-full ${shortBy ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{live.length}/{DESC_MIN_LINES}</span>
              <span className="flex-1" />
              {unkept.length > 0 && (
                <button type="button" className={tinyBtn} disabled={!!busy} onClick={() => void part("desc", "lines", { idx: doc.lines.map((l, i) => (!l.keep || l.disliked ? i : -1)).filter((i) => i >= 0) })}>
                  {busy?.startsWith("desc:lines:") && <Spinner />}↻ {t(`คิดใหม่ที่ไม่ได้ติ๊ก (${unkept.length}) ~฿0.3`, `Redo unticked (${unkept.length}) ~฿0.3`)}
                </button>
              )}
            </div>
            {shortBy > 0 && (
              <div className="mb-2 flex items-center gap-2 flex-wrap px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[12px] text-amber-800">
                <span className="flex-1 min-w-0">⚠️ {t(`ยังขาดอีก ${shortBy} ข้อ (ควรมีอย่างน้อย ${DESC_MIN_LINES})`, `${shortBy} more line(s) needed (aim for ${DESC_MIN_LINES})`)}{(reason || shortReason) && <span className="block text-[11px] text-amber-700">{t("AI บอกว่า:", "AI says:")} {reason || shortReason}</span>}</span>
                <button type="button" disabled={!!busy} onClick={() => void part("desc", "fill", { count: shortBy })} className="h-7 px-2.5 text-[12px] font-medium rounded-lg bg-amber-600 text-white disabled:opacity-50 inline-flex items-center gap-1">
                  {busy === "desc:fill:" && <Spinner />}{t(`ให้ AI เติมให้ครบ ${DESC_MIN_LINES}`, `Let AI fill to ${DESC_MIN_LINES}`)}
                </button>
              </div>
            )}
            <div className="space-y-1">
              {doc.lines.map((l, i) => (
                <div key={l.id} draggable onDragStart={() => setDrag(l.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(l.id)}
                  className={`rounded-lg border px-1.5 py-1 ${l.disliked ? "border-rose-200 bg-rose-50/40" : l.keep ? "border-slate-200" : "border-dashed border-slate-300 bg-slate-50"} ${drag === l.id ? "opacity-50" : ""}`}>
                  <div className="flex items-start gap-1.5">
                    <span className="hidden sm:block cursor-grab text-slate-300 pt-1.5 select-none" title={t("ลากเพื่อย้าย", "Drag to move")}>⋮⋮</span>
                    <input type="checkbox" checked={l.keep && !l.disliked} disabled={l.disliked} onChange={(e) => setLine(l.id, { keep: e.target.checked })} className="mt-2 h-4 w-4 accent-indigo-600 shrink-0" title={t("ติ๊ก = เก็บไว้", "Ticked = keep")} />
                    <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {langCols.map((lg) => (
                        <div key={lg} className={colCls(lg)}>
                          <AutoTextarea value={lg === "th" ? l.th : l.en} placeholder={lg === "th" ? t("ข้อความไทย", "Thai text") : t("English (ว่าง = กด ⇄)", "English (empty = press ⇄)")}
                            onChange={(e) => setLine(l.id, lg === "th" ? { th: e.target.value } : { en: e.target.value })}
                            className={`${box} ${l.disliked ? "line-through text-slate-400" : ""}`} />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap mt-1 sm:pl-10">
                    <button type="button" className={`${tinyBtn} ${l.liked ? "bg-emerald-50 border-emerald-300 text-emerald-700" : ""}`} onClick={() => void likeLine(l)} title={t("ชอบ — จำไว้", "Like — remember")}>👍</button>
                    <button type="button" className={`${tinyBtn} ${l.disliked ? "bg-rose-50 border-rose-300 text-rose-700" : ""}`} onClick={() => void dislikeLine(l)} title={t("ไม่ชอบ — ไม่ใช้ + จำไว้", "Dislike — drop + remember")}>👎</button>
                    <button type="button" className={tinyBtn} disabled={!!busy} onClick={() => void part("desc", "lines", { idx: [i] })}>{busy === `desc:lines:${i}` && <Spinner />}↻</button>
                    <button type="button" className={tinyBtn} disabled={syncing === l.id || (!l.th.trim() && !l.en.trim())}
                      onClick={() => void (l.th.trim() ? translate(l.id, l.th, "en", (v) => setLine(l.id, { en: v })) : translate(l.id, l.en, "th", (v) => setLine(l.id, { th: v })))}>
                      {syncing === l.id ? <Spinner /> : "⇄"}
                    </button>
                    <button type="button" className={`${tinyBtn} sm:hidden`} onClick={() => move(l.id, -1)} aria-label={t("ขึ้น", "Up")}>↑</button>
                    <button type="button" className={`${tinyBtn} sm:hidden`} onClick={() => move(l.id, 1)} aria-label={t("ลง", "Down")}>↓</button>
                    <button type="button" className={`${tinyBtn} text-rose-600`} onClick={() => delLine(l)} aria-label={t("ลบ", "Delete")}>✕</button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setDoc((d) => ({ ...d, lines: [...d.lines, newLine()] }))} className="mt-1.5 h-7 px-2.5 text-[12px] rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50">{t("＋ เพิ่มบรรทัด", "＋ Add line")}</button>
          </section>

          {/* สี SKU ไทย ↔ อังกฤษ */}
          {colorFixes.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-2.5">
              <p className="text-[12.5px] font-semibold text-slate-700">{t(`สี SKU — แปลให้ ${colorFixes.length} สี`, `SKU colours — ${colorFixes.length} translated`)}</p>
              <p className="text-[11.5px] text-slate-500 mb-1.5">{colorFixes.slice(0, 4).map((c) => (c.filled === "en" ? `${c.th} → ${c.en}` : `${c.en} → ${c.th}`)).join(" · ")}{colorFixes.length > 4 ? " …" : ""}</p>
              <div className="space-y-1">
                <div className="hidden sm:grid grid-cols-[24px_110px_1fr_1fr] gap-2 text-[11px] text-slate-400 px-1"><span /><span>{t("รหัส", "Code")}</span><span>{t("สีไทย", "Thai colour")}</span><span>{t("สีอังกฤษ", "English colour")}</span></div>
                {colorFixes.map((c) => (
                  <div key={c.id} className="grid grid-cols-[24px_1fr] sm:grid-cols-[24px_110px_1fr_1fr] gap-2 items-center">
                    <input type="checkbox" checked={c.on} onChange={(e) => setColorFixes((p) => p.map((x) => (x.id === c.id ? { ...x, on: e.target.checked } : x)))} className="h-4 w-4 accent-indigo-600" />
                    <span className="text-[12px] text-slate-600 truncate">{c.code}</span>
                    <input value={c.th} disabled={c.filled !== "th"} onChange={(e) => setColorFixes((p) => p.map((x) => (x.id === c.id ? { ...x, th: e.target.value } : x)))}
                      className={`col-start-2 sm:col-start-auto h-8 px-2 text-[12.5px] border rounded-lg ${c.filled === "th" ? "border-sky-300 bg-sky-50/40" : "border-slate-200 bg-slate-50 text-slate-500"}`} />
                    <input value={c.en} disabled={c.filled !== "en"} onChange={(e) => setColorFixes((p) => p.map((x) => (x.id === c.id ? { ...x, en: e.target.value } : x)))}
                      className={`col-start-2 sm:col-start-auto h-8 px-2 text-[12.5px] border rounded-lg ${c.filled === "en" ? "border-sky-300 bg-sky-50/40" : "border-slate-200 bg-slate-50 text-slate-500"}`} />
                  </div>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">{t("ช่องสีฟ้า = AI เติมให้ แก้ได้ · บันทึกลง SKU ตอนกด “ใส่ลงฟอร์ม” (ย้อนกลับได้) · SKU ที่มีครบสองภาษาไม่แตะ", "Blue = filled by AI, editable · saved to the SKUs on “Put into form” (undoable) · SKUs with both names are untouched")}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
