"use client";
/**
 * คลังโมเดล 3D กลาง — หน้าคลัง (รอบ 1 · 2026-12-11 · เจ้าของเลือกข้อเสนอ 1-7)
 *   อยู่ในคลังไฟล์กลาง /master/assets → "โมเดล 3D" · ลากวางไฟล์ (หลายไฟล์ได้) · แถบหมวด · การ์ดรูปตัวอย่าง + "ใช้ X ที่" · ถังขยะ
 *   การ์ดใช้รูปนิ่งเท่านั้น (ไม่โหลดโมเดลตอนเปิดหน้า) · ข้อมูลจาก /api/models3d · กติกา lib/models3d.ts · คู่มือ docs/models3d-library.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import nextDynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { EmptyState } from "@/components/state-views";
import { M3D_CATEGORIES, M3D_UPLOAD, M3D_VIEW, type M3dCategory, type Model3d } from "@/lib/models3d";
import { m3dCall, useSignedRefs } from "./shared";

const ModelUploadModal = nextDynamic(() => import("./upload-flow").then((m) => m.ModelUploadModal), { ssr: false });
const ModelDetailModal = nextDynamic(() => import("./detail-modal").then((m) => m.ModelDetailModal), { ssr: false });

export function ModelLibraryView() {
  const t = useT();
  const { can, permsReady } = useAuth();
  const canView = can(M3D_VIEW), canUp = can(M3D_UPLOAD);
  const [rows, setRows] = useState<Model3d[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [canPrice, setCanPrice] = useState(false);
  const [trash, setTrash] = useState(false);
  const [cat, setCat] = useState<M3dCategory | "">("");
  const [q, setQ] = useState("");
  const [files, setFiles] = useState<File[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setErr(null);
    const r = await m3dCall<Model3d[]>(`/api/models3d${trash ? "?trash=1" : ""}`);
    if (r.error) { setErr(r.error); setRows([]); return; }
    setRows(r.data ?? []);
    setCanPrice((r.data ?? []).some((m) => m.price !== undefined));
  }, [trash]);
  useEffect(() => { if (permsReady && canView) { setRows(null); void load(); } }, [permsReady, canView, load]);

  const counts = useMemo(() => { const m = new Map<string, number>(); for (const r of rows ?? []) m.set(r.category, (m.get(r.category) ?? 0) + 1); return m; }, [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (!cat || r.category === cat) && (!s || `${r.name} ${r.name_en ?? ""} ${r.set_label ?? ""} ${r.source_file ?? ""}`.toLowerCase().includes(s)));
  }, [rows, cat, q]);
  const thumbs = useSignedRefs(shown.slice(0, 200).map((r) => r.thumb_ref ?? ""));
  const open = rows?.find((r) => r.id === openId) ?? null;

  const takeFiles = (list: FileList | File[] | null | undefined) => {
    const fs = [...(list ?? [])];
    if (fs.length) setFiles(fs);
    if (input.current) input.current.value = "";
  };

  if (permsReady && !canView) return <EmptyState icon={<Icon name="lock" />} title={t("คุณไม่มีสิทธิ์ดูคลังโมเดล 3D", "You don't have access to the 3D model library")} hint={t("ขอสิทธิ์ \"ดูคลังโมเดล 3D\" จากผู้ดูแล", "Ask an admin for \"View 3D model library\"")} />;

  return (
    <div className="relative min-h-[360px]"
      onDragOver={(e) => { if (canUp && !trash && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { if (!canUp || trash) return; e.preventDefault(); setDrag(false); takeFiles(e.dataTransfer.files); }}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อโมเดล / ชุด / ไฟล์", "Search model / set / file")} className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2 text-sm" />
        </div>
        <button type="button" onClick={() => { setTrash((v) => !v); setOpenId(null); }} aria-pressed={trash} className={`inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-sm ${trash ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Icon name="trash" />{trash ? t("ออกจากถังขยะ", "Leave trash") : t("ถังขยะ", "Trash")}</button>
        {canUp && !trash && <button type="button" onClick={() => input.current?.click()} className="inline-flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700"><Icon name="upload" />{t("อัปโหลดโมเดล", "Upload models")}</button>}
        <input ref={input} type="file" multiple accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => takeFiles(e.target.files)} />
      </div>

      <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {[{ key: "" as const, th: "ทั้งหมด", en: "All", icon: "cube" }, ...M3D_CATEGORIES].map((c) => {
          const n = c.key ? counts.get(c.key) ?? 0 : rows?.length ?? 0;
          return (
            <button key={c.key || "all"} type="button" onClick={() => setCat(c.key)} aria-pressed={cat === c.key}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] ${cat === c.key ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              <Icon name={c.icon} />{t(c.th, c.en)}<span className="text-xs text-slate-400">{n}</span>
            </button>
          );
        })}
      </div>

      {canUp && !trash && (
        <button type="button" onClick={() => input.current?.click()} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-3 py-4 text-sm text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/40">
          <Icon name="upload" />{t("ลากไฟล์ .glb มาวางที่นี่ (หลายไฟล์ได้) — ไฟล์ชุดหลายชิ้นแยกเป็นทีละโมเดลให้ + ย่อรูปพื้นผิวเหลือ 1k", "Drop .glb files here (many at once) — multi-piece files are split into separate models, textures shrunk to 1k")}
        </button>
      )}

      {err ? <EmptyState icon={<Icon name="alert-triangle" />} tone="danger" title={t("โหลดคลังโมเดลไม่ได้", "Could not load the library")} hint={err} action={{ label: t("ลองใหม่", "Retry"), onClick: () => void load() }} />
        : rows === null ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <div key={i} className="h-48 animate-pulse rounded-xl bg-slate-100" />)}</div>
        : !shown.length ? <EmptyState icon={<Icon name="cube" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : rows.length ? t("ไม่พบโมเดลที่ตรงกับคำค้น/หมวดนี้", "No models match") : t("ยังไม่มีโมเดลในคลัง", "No models yet")}
            hint={!trash && !rows.length && canUp ? t("กด \"อัปโหลดโมเดล\" หรือลากไฟล์ .glb มาวาง", "Press \"Upload models\" or drop .glb files") : undefined}
            onClearFilters={q || cat ? () => { setQ(""); setCat(""); } : undefined} />
        : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {shown.map((m) => {
              const c = M3D_CATEGORIES.find((x) => x.key === m.category);
              const n = m.uses?.length ?? 0;
              return (
                <button key={m.id} type="button" onClick={() => setOpenId(m.id)} className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left hover:border-indigo-300 hover:shadow-sm">
                  <div className="relative grid aspect-square place-items-center bg-gradient-to-b from-slate-50 to-slate-100">
                    {m.thumb_ref && thumbs[m.thumb_ref] ? <img src={thumbs[m.thumb_ref]!} alt="" loading="lazy" className="h-full w-full object-contain p-1" /> : <span className="text-3xl text-slate-300"><Icon name="cube" /></span>}
                    <span className={`absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${n ? "bg-emerald-100 text-emerald-700" : "bg-white/80 text-slate-500"}`}>{t(`ใช้ ${n} ที่`, `Used ${n}`)}</span>
                  </div>
                  <div className="p-2">
                    <div className="truncate text-sm font-medium">{t(m.name, m.name_en || m.name)}</div>
                    <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">{c && <Icon name={c.icon} />}{c ? t(c.th, c.en) : ""} · {Number(m.w)}×{Number(m.d)}×{Number(m.h)} {t("ซม.", "cm")}</div>
                    {m.set_label && <div className="truncate text-[11px] text-slate-400">{t("ชุด", "Set")}: {m.set_label}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        )}

      {drag && <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-50/80 text-base font-medium text-indigo-700"><span className="inline-flex items-center gap-2"><Icon name="upload" />{t("วางไฟล์โมเดลที่นี่", "Drop model files here")}</span></div>}
      {files && <ModelUploadModal files={files} onClose={() => setFiles(null)} onSaved={(saved) => { setFiles(null); setRows((l) => [...saved, ...(l ?? [])]); }} />}
      {open && <ModelDetailModal model={open} canPrice={canPrice} onClose={() => setOpenId(null)}
        onChanged={(m, o) => {
          if (o?.removed) { setRows((l) => (l ?? []).filter((r) => r.id !== openId)); setOpenId(null); return; }
          if (o?.restored && m) { setRows((l) => trash ? (l ?? []).filter((r) => r.id !== m.id) : [m, ...(l ?? []).filter((r) => r.id !== m.id)]); if (trash) setOpenId(null); return; }
          if (m) setRows((l) => (l ?? []).map((r) => (r.id === m.id ? m : r)));
        }} />}
    </div>
  );
}
