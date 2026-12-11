"use client";
/**
 * ป๊อปอัปเลือกโมเดล 3D กลาง — ตัวเดียวใช้ทุกหน้าที่มี 3D (รอบ 2 · ข้อเสนอ 3)
 *   ค้นหา · ใช้ล่าสุด · หมวด · "อัปโหลดใหม่" (ใช้ป๊อปอัปอัปโหลดของคลัง) · "วางในฉาก" (ดับเบิลคลิกการ์ด = วางเลย)
 *   PC = ป๊อปอัปกลาง ERPModal · มือถือ = แผ่นเลื่อนขึ้นจากล่าง BottomSheet
 *   ใช้ที่: คลัง 3D (/inventory/layout) · แอปจัดร้าน (ช่องโมเดลของชิ้น) · สตูดิโอแอนิเมชัน 3D — คู่มือ docs/models3d-library.md
 *
 *   <ModelPicker open={open} onClose={() => setOpen(false)} onPick={(m) => place(m)} />
 *   m.model_ref = ไฟล์ .glb (เปิดด้วย signRefs) · m.w/d/h = ขนาดจริง ซม. · m.wind = ลมพัด (ต้นไม้/พืช)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import nextDynamic from "next/dynamic";
import { ERPModal, BottomSheet } from "@/components/modal";
import { Icon } from "@/components/icon";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { useMediaQuery } from "@/lib/use-media-query";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";
import { M3D_ACCEPT, M3D_CATEGORIES, M3D_UPLOAD, type M3dCategory, type Model3d } from "@/lib/models3d";
import { invalidateModels3d, loadModels3d, useSignedRefs } from "./shared";
import { ModelCard } from "./card";

const ModelUploadModal = nextDynamic(() => import("./upload-flow").then((m) => m.ModelUploadModal), { ssr: false });

export function ModelPicker({ open, onClose, onPick, title, defaultCategory = "", placeLabel }: {
  open: boolean; onClose: () => void; onPick: (m: Model3d) => void;
  title?: string; defaultCategory?: M3dCategory | ""; placeLabel?: string;
}) {
  const t = useT();
  const { can } = useAuth();
  const mobile = useMediaQuery("(max-width: 640px)");
  const [rows, setRows] = useState<Model3d[] | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<M3dCategory | "">(defaultCategory);
  const [sel, setSel] = useState<string | null>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { recent, remember } = useRecentPicks<{ id: string }>(RECENT_KEYS.models3d, open);

  useEffect(() => {
    if (!open) return;
    setSel(null); setErr(false);
    let alive = true;
    void loadModels3d().then((r) => { if (!alive) return; if (r) setRows(r); else { setErr(true); setRows([]); } });
    return () => { alive = false; };
  }, [open]);

  const s = q.trim().toLowerCase();
  const shown = useMemo(() => (rows ?? []).filter((r) => (!cat || r.category === cat) && (!s || `${r.name} ${r.name_en ?? ""} ${r.set_label ?? ""}`.toLowerCase().includes(s))), [rows, cat, s]);
  const recentRows = useMemo(() => (s || cat ? [] : recent.map((x) => rows?.find((r) => r.id === x.id)).filter((r): r is Model3d => !!r).slice(0, 6)), [recent, rows, s, cat]);
  const thumbs = useSignedRefs(open ? [...recentRows, ...shown.slice(0, 120)].map((r) => r.thumb_ref ?? "") : []);
  const picked = rows?.find((r) => r.id === sel) ?? null;

  const place = (m: Model3d | null) => { if (!m) return; remember({ id: m.id }); onPick(m); onClose(); };
  const card = (m: Model3d) => <ModelCard key={m.id} m={m} thumb={m.thumb_ref ? thumbs[m.thumb_ref] : null} active={sel === m.id} showUses={false} onClick={() => setSel(m.id)} onDoubleClick={() => place(m)} />;
  const grid = "grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5";

  const body = (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!mobile} placeholder={t("ค้นชื่อโมเดล", "Search models")} className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2 text-sm" />
        </div>
        {can(M3D_UPLOAD) && <button type="button" onClick={() => input.current?.click()} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-indigo-200 px-3 text-sm text-indigo-700 hover:bg-indigo-50"><Icon name="upload" />{t("อัปโหลดใหม่", "Upload new")}</button>}
        <input ref={input} type="file" multiple accept={M3D_ACCEPT} className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) setFiles(f); e.target.value = ""; }} />
      </div>
      <ScrollTabRow activeKey={cat || "all"} className="-mx-1 gap-1.5 px-1 pb-1">
        {[{ key: "" as const, th: "ทั้งหมด", en: "All", icon: "cube" }, ...M3D_CATEGORIES].map((c) => (
          <button key={c.key || "all"} type="button" data-tab-key={c.key || "all"} onClick={() => setCat(c.key)} aria-pressed={cat === c.key}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs ${cat === c.key ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Icon name={c.icon} />{t(c.th, c.en)}</button>
        ))}
      </ScrollTabRow>
      {recentRows.length > 0 && (<div><div className="mb-1 text-xs font-medium text-slate-500">{t("ใช้ล่าสุด", "Recently used")}</div><div className={grid}>{recentRows.map(card)}</div></div>)}
      {rows === null ? <div className={grid}>{Array.from({ length: 10 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-slate-100" />)}</div>
        : err ? <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{t("โหลดคลังโมเดลไม่ได้ (อาจยังไม่มีสิทธิ์ดูคลังโมเดล 3D)", "Could not load the model library (you may lack access)")}</div>
        : !shown.length ? <div className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">{rows.length ? t("ไม่พบโมเดลที่ตรงกับคำค้น/หมวดนี้", "No models match") : t("ยังไม่มีโมเดลในคลัง — กด \"อัปโหลดใหม่\"", "No models yet — press \"Upload new\"")}</div>
        : <div>{recentRows.length > 0 && <div className="mb-1 text-xs font-medium text-slate-500">{t("ทั้งหมด", "All")}</div>}<div className={grid}>{shown.map(card)}</div></div>}
    </div>
  );
  const footer = (
    <div className="flex w-full items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{picked ? `${t(picked.name, picked.name_en || picked.name)} · ${Number(picked.w)}×${Number(picked.d)}×${Number(picked.h)} ${t("ซม.", "cm")}` : t("เลือกโมเดล (ดับเบิลคลิก = วางเลย)", "Pick a model (double-click = place)")}</span>
      <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
      <button type="button" disabled={!picked} onClick={() => place(picked)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40"><Icon name="cube" />{placeLabel ?? t("วางในฉาก", "Place in scene")}</button>
    </div>
  );
  const head = title ?? t("เลือกโมเดล 3D จากคลัง", "Pick a 3D model");
  return (
    <>
      {mobile
        ? <BottomSheet open={open} onClose={onClose} title={head} footer={footer} backKey="model-picker">{body}</BottomSheet>
        : <ERPModal open={open} onClose={onClose} title={head} size="lg" footer={footer}>{body}</ERPModal>}
      {files && <ModelUploadModal files={files} onClose={() => setFiles(null)} onSaved={(saved) => {
        setFiles(null);
        invalidateModels3d();
        setRows((l) => [...saved, ...(l ?? [])]);
        if (saved[0]) { setSel(saved[0].id); setCat(""); setQ(""); }
      }} />}
    </>
  );
}
