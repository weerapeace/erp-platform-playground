"use client";

/**
 * WarehouseWhere — ของกลาง "ของอยู่ไหน" รวมทุกตึก/ชั้น (เจ้าของเลือก 2026-12-16 · ข้อ 1, 2, 3, 7)
 *
 *   พิมพ์รหัส/ชื่อ · ยิง/สแกนบาร์โค้ด (ScanInput) · ถ่าย/เลือกรูป (ค้นจากรูป · เสียเงินต่อครั้ง โชว์ราคา AiPriceTag)
 *   → การ์ดต่อสินค้า: รูป รหัส ชื่อ · "อยู่ใน N ที่ · รวม X · ในระบบ Y" + ป้ายขาด/เกิน
 *   → แถวละที่: ตึก·ชั้น · ชั้นวาง·ระดับ·ช่อง (หรือกองกล่อง) · กล่อง · จำนวน → กด = เปิดผัง 3D ไปที่นั้น (กรอบส้ม)
 *
 *   <WarehouseWherePanel />                 หน้าเต็ม /inventory/where
 *   <WarehouseWherePanel onOpen={(p) => …} />  ในผัง 3D (แถบซ้าย) — กดแถวแล้วเลื่อนผังในหน้าเดิม ไม่โหลดหน้าใหม่
 *   <WarehouseWhereModal open onClose initialQuery="SKU-001" />  ป๊อป (หน้านับ ฯลฯ)
 *   <SkuWhereList skuId={id} />              ย่อ ในป๊อปสินค้า (SKU / Parent)
 * ค้นสินค้า = /api/pickers/skus (ระบบค้นกลาง ตัวพิมพ์ตรงขึ้นก่อน) · ที่เก็บ = /api/inventory/where · กติกา lib/warehouse-where
 * ไม่มีเงิน/ต้นทุน — สิทธิ์ดูสต๊อก (stock.view)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ScanInput } from "@/components/scan-input";
import { usePhotoCapture } from "@/components/photo-capture";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { wherePlaceLines, whereSummary, type WhereBox, type WherePlace, type WhereSummary } from "@/lib/warehouse-where";
/** QR ป้ายกล่อง …/inventory/layout?box=CODE → รหัสกล่อง (ไม่ดึงไฟล์ผังทั้งก้อนมาแค่เพื่ออ่านลิงก์ · กติกาเดียวกับ parseBinScan) */
const boxQr = (q: string): { kind: "box"; code: string } | null => {
  const m = /\/inventory\/layout\?(?:[^#\s]*&)?box=([^&#\s]{1,40})/i.exec(q);
  if (!m) return null;
  let code = m[1]; try { code = decodeURIComponent(code); } catch { /* ลิงก์เพี้ยน = ใช้ตามที่เห็น */ }
  return { kind: "box", code: code.trim().toUpperCase() };
};

type Sku = { id: string; code: string; name: string; image_key: string | null; similarity?: number };
type WhereResp = { error: string | null; places?: WherePlace[]; stock?: Record<string, number>; anyPlaced?: boolean };
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 3 });
const PRICE_KEY = "ai.image_search";

/** โหลดที่เก็บของสินค้าหลายตัว */
async function loadWhere(ids: string[]): Promise<{ places: WherePlace[]; stock: Record<string, number>; anyPlaced: boolean }> {
  const res = await apiFetch(`/api/inventory/where?ids=${ids.join(",")}`, { cache: "no-store" });
  const j = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as WhereResp;
  if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
  return { places: j.places ?? [], stock: j.stock ?? {}, anyPlaced: !!j.anyPlaced };
}

/** ป้ายสรุป ขาด/เกิน/ตรง/ยังไม่วาง */
function StatusChip({ s }: { s: WhereSummary }) {
  const t = useT();
  const [cls, label] = s.status === "none" ? ["bg-slate-100 text-slate-600", t("ยังไม่วางในช่อง", "Not in any bin")]
    : s.status === "ok" ? ["bg-emerald-50 text-emerald-700", t("ตรงกับระบบ", "Matches system")]
    : s.status === "short" ? ["bg-amber-50 text-amber-800", t(`ในช่องขาด ${fmt(-(s.diff ?? 0))}`, `${fmt(-(s.diff ?? 0))} short in bins`)]
    : ["bg-sky-50 text-sky-800", t(`ในช่องเกิน ${fmt(s.diff ?? 0)}`, `${fmt(s.diff ?? 0)} over in bins`)];
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{label}</span>;
}

function PlaceRow({ p, onOpen }: { p: WherePlace; onOpen?: (p: WherePlace) => void }) {
  const t = useT();
  const l = wherePlaceLines(t, p);
  const body = (
    <>
      <Icon name="map-pin" className="mt-0.5 shrink-0 text-orange-500" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-slate-800">{l.spot}{l.box && <span className="text-slate-500"> · {l.box}</span>}</span>
        <span className="block truncate text-[11px] text-slate-500">{l.where}{p.bin_code ? ` · ${p.bin_code}` : ""}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-slate-800">{fmt(p.qty)}</span>
      <Icon name="chevron-right" className="shrink-0 text-slate-300" />
    </>
  );
  const cls = "flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-orange-50/60";
  return onOpen
    ? <button type="button" className={cls} onClick={() => onOpen(p)} title={t("เปิดผัง 3D ไปที่นี่", "Open the 3D layout here")}>{body}</button>
    : <Link href={p.href} className={cls} title={t("เปิดผัง 3D ไปที่นี่", "Open the 3D layout here")}>{body}</Link>;
}

function SkuCard({ sku, places, system, onOpen }: { sku: Sku; places: WherePlace[]; system: number | null; onOpen?: (p: WherePlace) => void }) {
  const t = useT();
  const s = whereSummary(places, system);
  const img = r2ImageUrl(sku.image_key, 160);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start gap-3 p-3">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50">
          {img ? <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center text-slate-300"><Icon name="photo" /></div>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <b className="text-sm text-slate-900">{sku.code}</b>
            {sku.similarity != null && <span className="text-[11px] text-slate-400">{t(`เหมือน ${sku.similarity}%`, `${sku.similarity}% match`)}</span>}
            <StatusChip s={s} />
          </div>
          <div className="truncate text-sm text-slate-600">{sku.name}</div>
          <div className="mt-0.5 text-xs text-slate-500">
            {t(`อยู่ใน ${s.places} ที่ · รวม ${fmt(s.placed)} · ในระบบ ${s.system == null ? "–" : fmt(s.system)}`, `In ${s.places} place(s) · ${fmt(s.placed)} placed · ${s.system == null ? "–" : fmt(s.system)} in system`)}
          </div>
        </div>
      </div>
      {places.length > 0 && <div className="divide-y divide-slate-100 border-t border-slate-100">{places.map((p) => <PlaceRow key={`${p.bin_code}|${p.box_code}`} p={p} onOpen={onOpen} />)}</div>}
    </div>
  );
}

/** ยังไม่มีของผูกช่องเลยทั้งระบบ → บอกให้นับรอบแรก */
function NothingPlaced() {
  const t = useT();
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <Icon name="info-circle" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{t("ยังไม่มีของผูกช่อง", "No goods are linked to bins yet")}</div>
        <div className="text-xs">{t("นับรอบแรกเพื่อวางของลงช่อง แล้วหน้านี้จะบอกได้ว่าของอยู่ไหน", "Run a first count to place goods into bins, then this page can tell where things are")}</div>
      </div>
      <Link href="/inventory/count" className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700">{t("เปิดรอบนับ", "Open a count")}</Link>
    </div>
  );
}

export function WarehouseWherePanel({ initialQuery = "", onOpen, extra, autoFocus = true, className = "" }: {
  initialQuery?: string;
  /** กดแถว: ไม่ส่ง = ไปหน้าผัง 3D (ลิงก์ ?loc= / ?box=) · ส่ง = ผู้เรียกพาไปเอง (ในผัง 3D) */
  onOpen?: (p: WherePlace) => void;
  /** ผลค้นเพิ่มเหนือรายการของ (ผัง 3D: ชื่อพนักงาน) — รับคำที่ค้น */
  extra?: (query: string) => ReactNode;
  autoFocus?: boolean; className?: string;
}) {
  const t = useT();
  const cost = useAiCostNotice(PRICE_KEY);
  const [query, setQuery] = useState("");
  const [skus, setSkus] = useState<Sku[] | null>(null);
  const [box, setBox] = useState<WhereBox | null>(null);   // สแกน QR ป้ายกล่อง / พิมพ์รหัสกล่อง (ข้อ 9)
  const [places, setPlaces] = useState<WherePlace[]>([]);
  const [stock, setStock] = useState<Record<string, number>>({});
  const [anyPlaced, setAnyPlaced] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<null | "text" | "photo">(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"text" | "photo">("text");
  const last = useRef<() => void>(() => {});
  const seq = useRef(0);

  const show = useCallback(async (list: Sku[], my: number) => {
    const r = await loadWhere(list.map((x) => x.id));
    if (my !== seq.current) return;
    setSkus(list); setPlaces(r.places); setStock(r.stock); setAnyPlaced(r.anyPlaced);
  }, []);

  const search = useCallback(async (raw: string) => {
    const q = raw.trim();
    setQuery(q); setMode("text"); setError(null); setBox(null);
    last.current = () => void search(q);
    if (!q) { setSkus(null); return; }
    const my = ++seq.current;
    setBusy("text");
    // QR ป้ายกล่อง = ดูของในกล่องอย่างเดียว · คำสั้นไม่มีเว้นวรรค = ลองหากล่องรหัสนี้ไปพร้อมกับค้นสินค้า
    const scan = boxQr(q);
    const boxCode = scan?.kind === "box" ? scan.code : /^\S{2,40}$/.test(q) ? q : null;
    const boxReq = boxCode ? findBox(boxCode).catch(() => null) : Promise.resolve(null);
    try {
      if (scan?.kind === "box") {
        const bx = await boxReq;
        if (my !== seq.current) return;
        setQuery(scan.code); setBox(bx); setSkus([]); setPlaces([]);
        if (!bx) setError(t(`ไม่พบกล่อง ${scan.code} บนผังคลัง (อาจถูกลบแล้ว)`, `Box ${scan.code} isn't on the warehouse map (it may have been deleted)`));
        return;
      }
      const res = await apiFetch(`/api/pickers/skus?search=${encodeURIComponent(q)}&limit=12`, { cache: "no-store" });
      const j = (await res.json().catch(() => ({}))) as { data?: { id: string; code: string; name: string; image_key: string | null }[]; error?: string | null };
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      await show((j.data ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, image_key: x.image_key })), my);
      const bx = await boxReq;
      if (my === seq.current) setBox(bx);
    } catch (e) { if (my === seq.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (my === seq.current) setBusy(null); }
  }, [show, t]);

  const searchPhoto = useCallback(async (files: File[]) => {
    const f = files[0]; if (!f) return;
    setMode("photo"); setError(null); setQuery(""); setBox(null);
    last.current = () => void searchPhoto(files);
    const my = ++seq.current;
    setBusy("photo");
    try {
      const fd = new FormData(); fd.append("image", f);
      const res = await apiFetch("/api/inventory/where", { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { ready?: boolean; rows?: { id: string; code: string; name_th: string | null; image_key: string | null; similarity: number }[]; error?: string };
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      if (j.ready === false) throw new Error(t("ระบบค้นจากรูปยังไม่เปิด (ศูนย์ AI ที่เสียเงิน)", "Photo search is turned off (paid AI services)"));
      cost.notify(1, t("ค้นจากรูปแล้ว", "Photo searched"));
      await show((j.rows ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name_th ?? x.code, image_key: x.image_key, similarity: x.similarity })), my);
    } catch (e) { if (my === seq.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (my === seq.current) setBusy(null); }
  }, [show, cost, t]);

  // ถ่าย/เลือกรูป → ค้นจากรูป (ของกลาง PhotoCapture · ย่อรูปก่อนส่ง)
  const cap = usePhotoCapture({ onFiles: (fs) => void searchPhoto(fs), multiple: false, maxSide: 1024 });
  // เปิดมาพร้อมคำค้น (ลิงก์ ?q= / ปุ่ม "อยู่ที่ไหน")
  useEffect(() => { if (initialQuery.trim()) void search(initialQuery); }, [initialQuery, search]);
  // ยังไม่ค้น: เช็กว่ามีของผูกช่องบ้างหรือยัง (ป้าย "ยังไม่มีของผูกช่อง")
  useEffect(() => { if (anyPlaced == null) loadWhere([]).then((r) => setAnyPlaced(r.anyPlaced)).catch(() => {}); }, [anyPlaced]);

  const bySku = useMemo(() => {
    const m = new Map<string, WherePlace[]>();
    for (const p of places) m.set(p.sku_id, [...(m.get(p.sku_id) ?? []), p]);
    return m;
  }, [places]);
  // มีที่เก็บก่อน แล้วค่อยตัวที่ยังไม่วาง (คงลำดับค้นเดิมในกลุ่ม)
  const ordered = useMemo(() => (skus ?? []).map((s, i) => ({ s, i, has: (bySku.get(s.id)?.length ?? 0) > 0 })).sort((a, b) => Number(b.has) - Number(a.has) || a.i - b.i).map((x) => x.s), [skus, bySku]);

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="space-y-2">
        <ScanInput onScan={(c) => void search(c)} autoFocus={autoFocus} keepFocus={false} paused={busy === "photo"}
          placeholder={extra ? t("รหัส/ชื่อสินค้า บาร์โค้ด หรือชื่อพนักงาน", "Item code/name, barcode or person") : t("พิมพ์รหัส/ชื่อสินค้า หรือยิงบาร์โค้ด แล้วกด Enter", "Type a code/name or scan a barcode, then Enter")} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!!busy} onClick={cap.touch ? cap.openCamera : cap.openLibrary} className={photoBtn}>
            <Icon name="camera" /> {t("ค้นจากรูป", "Search by photo")}
          </button>
          {cap.touch && <button type="button" disabled={!!busy} onClick={cap.openLibrary} className={photoBtn}><Icon name="photo" /> {t("เลือกรูป", "Pick a photo")}</button>}
          {!cap.touch && cap.hasWebcam && <button type="button" disabled={!!busy} onClick={cap.openWebCamera} className={photoBtn}><Icon name="camera" /> {t("เว็บแคม", "Webcam")}</button>}
          <AiPriceTag k={PRICE_KEY} />
          <span className="text-[11px] text-slate-400">{t("ถ่ายหรือเลือกรูปสินค้า แล้วระบบหาตัวที่หน้าตาใกล้ที่สุด", "Take or pick a product photo to find the closest look-alikes")}</span>
        </div>
      </div>

      {mode === "text" && query && extra?.(query)}
      {anyPlaced === false && <NothingPlaced />}

      {busy ? <LoadingState label={busy === "photo" ? t("กำลังหาจากรูป…", "Searching by photo…") : t("กำลังค้น…", "Searching…")} rows={2} />
        : error ? <ErrorState title={t("ค้นไม่สำเร็จ", "Search failed")} hint={error} onRetry={() => last.current()} />
        : skus == null ? (
          <EmptyState icon={<Icon name="search" size={28} />} title={t("ของอยู่ไหน", "Where is it?")} hint={t("ค้นได้ทุกตึกทุกชั้น — ทั้งของที่วางตรงในช่องและของในกล่อง", "Searches every building and floor — goods placed in bins and inside boxes")} />
        ) : box && !skus.length ? (<BoxCard box={box} onOpen={onOpen} />
        ) : !skus.length ? (
          <EmptyState icon={<Icon name="search" size={28} />} title={mode === "photo" ? t("ไม่เจอสินค้าที่หน้าตาใกล้กัน", "No look-alike product found") : t(`ไม่พบสินค้า "${query}"`, `No product matches "${query}"`)}
            hint={mode === "photo" ? t("ลองถ่ายใหม่ให้เห็นสินค้าชัด ๆ หรือพิมพ์รหัสแทน", "Try a clearer photo, or type the code instead") : t("ลองพิมพ์รหัสให้ครบ หรือค้นด้วยชื่อ", "Try the full code, or search by name")} />
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">{mode === "photo" ? t("ผลค้นจากรูป", "Photo search results") : t(`ผลค้น "${query}" · ${skus.length} สินค้า`, `Results for "${query}" · ${skus.length} product(s)`)}</p>
            {box && <BoxCard box={box} onOpen={onOpen} />}
            {ordered.map((s) => <SkuCard key={s.id} sku={s} places={bySku.get(s.id) ?? []} system={stock[s.id] ?? null} onOpen={onOpen} />)}
            {skus.length >= 12 && mode === "text" && <p className="text-center text-xs text-slate-400">{t("แสดง 12 ตัวแรก — พิมพ์ให้เจาะจงขึ้นถ้ายังไม่เจอ", "Showing the first 12 — type more to narrow down")}</p>}
          </div>
        )}
      {cap.ui}
    </div>
  );
}

const photoBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";

export function WarehouseWhereModal({ open, onClose, initialQuery = "", onOpen, extra }: { open: boolean; onClose: () => void; initialQuery?: string; onOpen?: (p: WherePlace) => void; extra?: (query: string) => ReactNode }) {
  const t = useT();
  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={t("ของอยู่ไหน", "Where is it?")}>
      {open && <WarehouseWherePanel initialQuery={initialQuery} onOpen={onOpen} extra={extra} />}
    </ERPModal>
  );
}

/** ย่อ: ที่เก็บของสินค้า 1 ตัว (ป๊อป SKU) หรือทุก SKU ลูกของ Parent (ป๊อป Parent) — ไม่มีสิทธิ์ดูสต๊อก = ไม่โชว์ */
export function SkuWhereList({ skuId, parentId, query }: { skuId?: string | null; parentId?: string | null; query?: string }) {
  const t = useT();
  const { can, permsReady } = useAuth();
  const canView = can("stock.view");
  const qs = parentId ? `parent=${encodeURIComponent(parentId)}` : skuId ? `ids=${encodeURIComponent(skuId)}` : "";
  const [st, setSt] = useState<{ places: WherePlace[]; stock: Record<string, number>; anyPlaced: boolean; codes: Map<string, string> } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null); setSt(null);
    if (!qs || !canView) return;
    apiFetch(`/api/inventory/where?${qs}`, { cache: "no-store" }).then(async (res) => {
      const j = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as WhereResp & { skus?: { id: string; code: string }[] };
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      setSt({ places: j.places ?? [], stock: j.stock ?? {}, anyPlaced: !!j.anyPlaced, codes: new Map((j.skus ?? []).map((x) => [x.id, x.code])) });
    }).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [qs, canView]);
  useEffect(() => { load(); }, [load]);
  if (!permsReady) return <LoadingState rows={2} />;
  if (!canView) return <p className="text-xs text-slate-400">{t("ต้องมีสิทธิ์ดูสต๊อกจึงจะเห็นที่เก็บ", "You need stock view permission to see locations")}</p>;
  if (!qs) return <p className="text-xs text-slate-400">{t("บันทึกสินค้าก่อน แล้วค่อยดูที่เก็บ", "Save the product first to see where it is")}</p>;
  if (err) return <ErrorState title={t("โหลดที่เก็บไม่ได้", "Could not load locations")} hint={err} onRetry={load} />;
  if (!st) return <LoadingState rows={2} />;
  const sys = Object.values(st.stock).reduce((a, b) => a + b, 0);
  const s = whereSummary(st.places, sys);
  const full = `/inventory/where${query ? `?q=${encodeURIComponent(query)}` : ""}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600">{t(`อยู่ใน ${s.places} ที่ · รวม ${fmt(s.placed)} · ในระบบ ${fmt(sys)}`, `In ${s.places} place(s) · ${fmt(s.placed)} placed · ${fmt(sys)} in system`)}</span>
        <StatusChip s={s} />
        <Link href={full} className="ml-auto text-xs text-blue-600 hover:underline">{t("เปิดหน้าค้นของอยู่ไหน", "Open Where-is-it search")}</Link>
      </div>
      {!st.anyPlaced ? <NothingPlaced />
        : st.places.length ? (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {st.places.map((p) => (
              <div key={`${p.sku_id}|${p.bin_code}|${p.box_code}`}>
                {st.codes.size > 1 && <div className="px-3 pt-1.5 text-[11px] font-medium text-slate-500">{st.codes.get(p.sku_id) ?? ""}</div>}
                <PlaceRow p={p} />
              </div>
            ))}
          </div>
        )
        : <p className="text-xs text-slate-400">{t("ยังไม่ได้วางในช่องไหนของผังคลัง", "Not placed in any bin of the warehouse layout yet")}</p>}
    </div>
  );
}

/** หากล่องตามรหัส (ข้อ 9) · ไม่เจอ = null */
async function findBox(code: string): Promise<WhereBox | null> {
  const res = await apiFetch(`/api/inventory/where?box=${encodeURIComponent(code)}`, { cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { box?: WhereBox | null; error?: string | null };
  if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j.box ?? null;
}

/** การ์ดกล่อง: อยู่ไหน + ของในกล่อง · กด = เปิดผัง 3D ไปที่กล่อง */
function BoxCard({ box, onOpen }: { box: WhereBox; onOpen?: (p: WherePlace) => void }) {
  const t = useT();
  const where = box.holderKind === "stack"
    ? t(`กอง ${box.holder || "?"} · ชั้นที่ ${box.layer}`, `Stack ${box.holder || "?"} · layer ${box.layer}`)
    : box.stacked ? t(`ชั้นซ้อน ${box.holder} ระดับ ${box.level ?? "?"} ช่อง ${box.bin ?? "?"}`, `Stacked rack ${box.holder} level ${box.level ?? "?"} bin ${box.bin ?? "?"}`)
    : t(`ชั้นวาง ${box.holder || "?"} ระดับ ${box.level ?? "?"} ช่อง ${box.bin ?? "?"}`, `Rack ${box.holder || "?"} level ${box.level ?? "?"} bin ${box.bin ?? "?"}`);
  const place: WherePlace = { sku_id: "", qty: 0, building: box.building, floor: box.floor, holder: box.holder, level: box.level, bin: box.bin, bin_code: null, box_code: box.code, layer: box.layer, kind: box.holderKind === "stack" ? "box_in_stack" : "box_in_bin", href: box.href };
  const go = onOpen ? () => onOpen(place) : undefined;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="box" size={15} />{t(`กล่อง ${box.code}`, `Box ${box.code}`)}</div>
          <div className="text-xs text-slate-500">{t(`${box.building} ชั้น ${box.floor}`, `${box.building} floor ${box.floor}`)} · {where}</div>
        </div>
        {go ? <button type="button" onClick={go} className={openBtn}><Icon name="map-pin" size={13} />{t("ดูในผัง", "Show on map")}</button>
          : <a href={box.href} className={openBtn}><Icon name="map-pin" size={13} />{t("ดูในผัง", "Show on map")}</a>}
      </div>
      <div className="mt-2 space-y-1">
        {box.contents.length ? box.contents.map((l, i) => (
          <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1 text-sm">
            <span className="min-w-0 truncate"><span className="font-mono text-xs text-slate-500">{l.code}</span> {l.name}</span>
            <span className="shrink-0 font-medium">×{(Math.round(l.qty * 100) / 100).toLocaleString()}{l.unit ? ` ${l.unit}` : ""}</span>
          </div>
        )) : <div className="text-xs text-slate-500">{t("กล่องว่าง", "Empty box")}</div>}
        {box.note && <p className="rounded-lg bg-white p-2 text-xs text-slate-600">{box.note}</p>}
      </div>
      <p className="mt-1.5 text-[11px] text-slate-400">{t("ของในกล่องจดไว้ตอนจัดผัง — ยังไม่ใช่ยอดนับจริง", "Box contents are notes from the layout — not a real count")}</p>
    </div>
  );
}
const openBtn = "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50";
