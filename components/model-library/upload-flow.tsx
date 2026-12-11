"use client";
/**
 * คลังโมเดล 3D กลาง — ป๊อปอัปอัปโหลด (รอบ 1 · ข้อเสนอ 1 + 2)
 *   อ่านไฟล์ในเครื่อง → แยกชิ้นอัตโนมัติ → ย่อรูปพื้นผิว ≤1k → รูปตัวอย่าง → ให้ดูก่อนบันทึก (ชื่อ ไทย/อังกฤษ · หมวด · เลือกชิ้น · รวมเป็นชุดเดียว)
 *   บันทึก = อัปไฟล์ผ่านตัวอัปกลาง lib/file-upload หมวด "models3d" แล้ว POST /api/models3d
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { SaveButton } from "@/components/save-button";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { uploadFileByRule } from "@/lib/file-upload";
import { M3D_CATEGORIES, M3D_MAX_MB, M3D_SOURCE_MAX_MB, M3D_STORAGE, M3D_TEX_MAX, fmtBytes, guessCategory, prettyName, sizeToCm, type M3dCategory, type Model3d } from "@/lib/models3d";
import { isModelFile, isSideFile, makeThumbnailer, pieceToGlb, readModelFile, type ModelFileInfo } from "@/lib/model3d-split";
import { m3dCall } from "./shared";
import { ModelViewer } from "./model-viewer";
import type { Three } from "@/lib/three-loader";

type Out = { bytes: Uint8Array; tris: number; thumb: Blob | null; thumbUrl: string | null };
type Row = { key: string; name: string; name_en: string; category: M3dCategory; include: boolean; cm: { w: number; d: number; h: number }; object: Three; out?: Out; err?: string };
type Entry = { id: string; file: File; status: "reading" | "ready" | "error"; error?: string; info?: ModelFileInfo; rows: Row[]; merge: boolean; merged?: Row; open: boolean };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9ก-๙]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "model";

export function ModelUploadModal({ files, onClose, onSaved }: { files: File[]; onClose: () => void; onSaved: (m: Model3d[]) => void }) {
  const t = useT();
  const toast = useToast();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [peek, setPeek] = useState<{ eid: string; key: string } | null>(null);
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const urls = useRef<string[]>([]);
  const thumbRef = useRef<ReturnType<typeof makeThumbnailer> | null>(null);
  const patch = (id: string, f: (e: Entry) => Entry) => setEntries((l) => l.map((e) => (e.id === id ? f(e) : e)));

  // อ่านไฟล์ทีละไฟล์ (ไม่อ่านพร้อมกัน กันเครื่องอืด)
  useEffect(() => {
    // ไฟล์ประกอบ (.bin .mtl รูป) ไม่ใช่โมเดล — ส่งให้ทุกไฟล์โมเดลใช้หาของที่อ้างถึง
    const side = files.filter((f) => !isModelFile(f) && isSideFile(f));
    const list: Entry[] = files.filter((f) => isModelFile(f) || !isSideFile(f)).map((file, i) => ({ id: `f${i}-${file.name}`, file, status: "reading", rows: [], merge: false, open: true }));
    setEntries(list);
    let alive = true;
    void (async () => {
      for (const e of list) {
        if (!alive) return;
        if (!isModelFile(e.file)) { patch(e.id, (x) => ({ ...x, status: "error", error: t("รับไฟล์ .glb / .gltf / .obj / .fbx", "Accepted: .glb / .gltf / .obj / .fbx") })); continue; }
        if (e.file.size > M3D_SOURCE_MAX_MB * 1024 * 1024) { patch(e.id, (x) => ({ ...x, status: "error", error: t(`ไฟล์ใหญ่เกิน ${M3D_SOURCE_MAX_MB} MB`, `File is over ${M3D_SOURCE_MAX_MB} MB`) })); continue; }
        try {
          const info = await readModelFile(e.file, side);
          thumbRef.current ??= makeThumbnailer(info.T);
          const rows: Row[] = [];
          for (const p of info.pieces) {
            const name = prettyName(p.rawName, e.file.name);
            const row: Row = { key: p.key, name, name_en: /[a-z]/i.test(name) && !/[ก-๙]/.test(name) ? name : "", category: guessCategory(`${p.rawName} ${e.file.name}`), include: true, cm: sizeToCm(p.size), object: p.object };
            try { row.out = await build(info.T, p.object, name); } catch { row.err = t("ชิ้นนี้อ่านไม่ได้", "This piece could not be read"); row.include = false; }
            rows.push(row);
          }
          if (!alive) return;
          patch(e.id, (x) => ({ ...x, status: "ready", info, rows }));
        } catch (err) { patch(e.id, (x) => ({ ...x, status: "error", error: err instanceof Error && /\.fbx/.test(err.message) ? t(err.message, "Could not read this .fbx (damaged, or older than FBX 7.0 — re-export from Blender/3ds Max)") : t("อ่านไฟล์นี้ไม่ได้ — ไฟล์อาจเสีย หรือไฟล์ประกอบ (.bin) ไม่ได้ลากมาด้วย", "Could not read this file — it may be damaged, or its .bin was not dropped with it") })); }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files]);
  useEffect(() => () => { for (const u of urls.current) URL.revokeObjectURL(u); thumbRef.current?.dispose(); }, []);

  async function build(T: Three, obj: Three, name: string): Promise<Out> {
    const g = await pieceToGlb(T, obj, name);
    const thumb = await thumbRef.current!.shot(obj).catch(() => null);
    const thumbUrl = thumb ? URL.createObjectURL(thumb) : null;
    if (thumbUrl) urls.current.push(thumbUrl);
    return { ...g, thumb, thumbUrl };
  }

  const toggleMerge = async (e: Entry) => {
    if (e.merge) { patch(e.id, (x) => ({ ...x, merge: false })); return; }
    if (!e.merged && e.info) {
      const name = prettyName(e.file.name, "model");
      const s = (() => { const T = e.info!.T, v = new T.Vector3(); new T.Box3().setFromObject(e.info!.root).getSize(v); return { x: v.x, y: v.y, z: v.z }; })();
      const merged: Row = { key: "all", name, name_en: /[ก-๙]/.test(name) ? "" : name, category: e.rows[0]?.category ?? guessCategory(name), include: true, cm: sizeToCm(s), object: e.info.root };
      try { merged.out = await build(e.info.T, e.info.root, name); } catch { merged.err = t("รวมไม่ได้", "Could not combine"); }
      patch(e.id, (x) => ({ ...x, merge: true, merged }));
    } else patch(e.id, (x) => ({ ...x, merge: true }));
  };

  const chosen = useMemo(() => entries.flatMap((e) => (e.status !== "ready" ? [] : e.merge ? (e.merged ? [{ e, r: e.merged }] : []) : e.rows.filter((r) => r.include && r.out).map((r) => ({ e, r })))), [entries]);
  const tooBig = chosen.filter(({ r }) => (r.out?.bytes.byteLength ?? 0) > M3D_MAX_MB * 1024 * 1024);
  const busy = entries.some((e) => e.status === "reading");

  const save = async () => {
    if (!chosen.length) { toast.error(t("ยังไม่ได้เลือกชิ้นที่จะบันทึก", "Pick at least one piece")); return; }
    if (tooBig.length) { toast.error(t(`มี ${tooBig.length} ชิ้นใหญ่เกิน ${M3D_MAX_MB} MB หลังย่อแล้ว — เอาติ๊กออกก่อน`, `${tooBig.length} piece(s) still over ${M3D_MAX_MB} MB — untick them`)); return; }
    const sets = new Map<string, string>();
    for (const e of entries) if (e.status === "ready" && !e.merge && e.rows.filter((r) => r.include).length > 1) sets.set(e.id, crypto.randomUUID());
    const rows: Record<string, unknown>[] = [];
    try {
      for (let i = 0; i < chosen.length; i++) {
        const { e, r } = chosen[i];
        const name = r.name.trim() || prettyName(e.file.name, "model");
        setUp({ name, size: r.out!.bytes.byteLength, pct: Math.round((i / chosen.length) * 100), label: t(`อัปโหลด ${i + 1}/${chosen.length}`, `Uploading ${i + 1}/${chosen.length}`) });
        const base = `${slug(r.name_en || name)}-${Date.now().toString(36)}`;
        const model_ref = await uploadFileByRule({ category: M3D_STORAGE, r2Folder: M3D_STORAGE, file: new File([r.out!.bytes as Uint8Array<ArrayBuffer>], `${base}.glb`, { type: "model/gltf-binary" }) });
        let thumb_ref: string | null = null;
        if (r.out!.thumb) {
          const ext = r.out!.thumb.type === "image/webp" ? "webp" : "png";
          thumb_ref = await uploadFileByRule({ category: M3D_STORAGE, r2Folder: M3D_STORAGE, file: new File([r.out!.thumb], `${base}.${ext}`, { type: r.out!.thumb.type }) }).catch(() => null);
        }
        rows.push({
          name, name_en: r.name_en.trim() || null, category: r.category, wind: r.category === "plant", model_ref, thumb_ref, model_name: base, ...r.cm,
          size_bytes: r.out!.bytes.byteLength, tris: r.out!.tris, source_file: e.file.name,
          ...(sets.has(e.id) ? { set_id: sets.get(e.id), set_label: prettyName(e.file.name, "set") } : {}),
        });
      }
      const saved: Model3d[] = [];
      for (let i = 0; i < rows.length; i += 60) {
        const res = await m3dCall<Model3d[]>("/api/models3d", "POST", { models: rows.slice(i, i + 60) });
        if (res.error || !res.data) throw new Error(res.error ?? "save");
        saved.push(...res.data);
      }
      toast.success(t(`บันทึก ${saved.length} โมเดลเข้าคลังแล้ว`, `Saved ${saved.length} model(s) to the library`));
      onSaved(saved);
    } catch (err) {
      toast.error(err instanceof Error && err.message !== "save" ? err.message : t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Save failed, please try again"));
    } finally { setUp(null); }
  };

  const peekRow = peek ? (() => { const e = entries.find((x) => x.id === peek.eid); return e ? (peek.key === "all" ? e.merged : e.rows.find((r) => r.key === peek.key)) : undefined; })() : undefined;

  return (
    <ERPModal open onClose={onClose} title={t("อัปโหลดโมเดล 3D", "Upload 3D models")} size="lg" hasUnsavedChanges={chosen.length > 0 && !up} closeOnBackdrop={false}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {up ? <UploadProgress {...up} className="mr-auto min-w-[220px] flex-1" /> : <span className="mr-auto text-xs text-slate-500">{busy ? t("กำลังอ่านไฟล์…", "Reading files…") : t(`เลือกไว้ ${chosen.length} โมเดล`, `${chosen.length} model(s) selected`)}</span>}
          <button type="button" onClick={onClose} disabled={!!up} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50 disabled:opacity-50">{t("ยกเลิก", "Cancel")}</button>
          <SaveButton onSave={save} disabled={busy || !chosen.length || !!up} label={t(`บันทึก ${chosen.length} โมเดล`, `Save ${chosen.length} model(s)`)} />
        </div>
      }>
      <div className="space-y-3">
        {peekRow && (
          <div className="rounded-xl border border-indigo-200 bg-white p-2">
            <div className="mb-1 flex items-center justify-between text-sm"><span className="font-medium">{peekRow.name}</span>
              <button type="button" onClick={() => setPeek(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={t("ปิด", "Close")}><Icon name="x" /></button></div>
            <ModelViewer object={peekRow.object} height={240} />
            <div className="mt-1 text-[11px] text-slate-500">{t("ลากเพื่อหมุน · ลูกกลิ้งเพื่อซูม", "Drag to rotate · scroll to zoom")}</div>
          </div>
        )}
        {entries.map((e) => <EntryCard key={e.id} e={e} onToggleOpen={() => patch(e.id, (x) => ({ ...x, open: !x.open }))} onMerge={() => void toggleMerge(e)}
          onRow={(key, p) => patch(e.id, (x) => key === "all" ? { ...x, merged: x.merged ? { ...x.merged, ...p } : x.merged } : { ...x, rows: x.rows.map((r) => (r.key === key ? { ...r, ...p } : r)) })}
          onPeek={(key) => setPeek({ eid: e.id, key })} />)}
      </div>
    </ERPModal>
  );
}

function EntryCard({ e, onToggleOpen, onMerge, onRow, onPeek }: { e: Entry; onToggleOpen: () => void; onMerge: () => void; onRow: (key: string, p: Partial<Row>) => void; onPeek: (key: string) => void }) {
  const t = useT();
  if (e.status === "reading") return <div className="rounded-xl border border-slate-200 p-3 text-sm text-slate-500"><Icon name="cube" /> {e.file.name} — {t("กำลังอ่าน แยกชิ้น และย่อรูปพื้นผิว…", "Reading, splitting and shrinking textures…")}</div>;
  if (e.status === "error") return <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><b>{e.file.name}</b> — {e.error}</div>;
  const rows = e.merge && e.merged ? [e.merged] : e.rows;
  const total = rows.filter((r) => r.include && r.out).reduce((s, r) => s + (r.out?.bytes.byteLength ?? 0), 0);
  const cats = new Map<M3dCategory, number>(); for (const r of e.rows) cats.set(r.category, (cats.get(r.category) ?? 0) + 1);
  const n = e.rows.length;
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-2 p-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{e.file.name} <span className="font-normal text-slate-400">· {fmtBytes(e.file.size)}</span></div>
          <div className="mt-0.5 text-xs leading-relaxed text-slate-600">
            {n > 1 && !e.merge ? t(`พบ ${n} ชิ้น → แยกเป็น ${n} โมเดล`, `Found ${n} pieces → ${n} models`) : e.merge ? t(`รวม ${n} ชิ้นเป็นชุดเดียว`, `${n} pieces combined into one`) : t("1 โมเดล", "1 model")}
            {e.info && e.info.bigTextures > 0 && <> · {t(`ย่อรูปพื้นผิว ${e.info.bigTextures} รูป ${e.info.maxTexture}→${M3D_TEX_MAX}`, `shrunk ${e.info.bigTextures} texture(s) ${e.info.maxTexture}→${M3D_TEX_MAX}`)}</>}
            {e.info && e.info.missing.length > 0 && <div className="text-amber-700">{t(`ไม่พบไฟล์ประกอบ: ${e.info.missing.slice(0, 4).join(", ")} — ลากมาพร้อมไฟล์โมเดล (ไม่งั้นบางส่วนจะไม่มีสี/ลาย)`, `Missing files: ${e.info.missing.slice(0, 4).join(", ")} — drop them together with the model (otherwise some colours/textures are lost)`)}</div>}
            {total > 0 && <> · {t(`เหลือ ${fmtBytes(total)}`, `now ${fmtBytes(total)}`)}</>}
            {!e.merge && <> · {t("หมวดที่เดา", "guessed")}: {[...cats].map(([k, c]) => { const d = M3D_CATEGORIES.find((x) => x.key === k)!; return `${t(d.th, d.en)} ${c}`; }).join(", ")}</>}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" onClick={onToggleOpen} aria-expanded={e.open} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs hover:bg-slate-50"><Icon name="eye" />{e.open ? t("ซ่อนรายการ", "Hide list") : t("ดูก่อนบันทึก", "Review first")}</button>
          {n > 1 && <button type="button" onClick={onMerge} aria-pressed={e.merge} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${e.merge ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 hover:bg-slate-50"}`}><Icon name="stack-2" />{t("รวมเป็นชุดเดียว", "Combine into one")}</button>}
        </div>
      </div>
      {e.open && (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {rows.map((r) => (
            <div key={r.key} className={`grid grid-cols-[auto_56px_1fr] items-center gap-2 p-2 sm:grid-cols-[auto_56px_1fr_1fr_150px_auto] ${r.include ? "" : "opacity-50"}`}>
              <input type="checkbox" checked={r.include} disabled={!r.out || e.merge} onChange={(ev) => onRow(r.key, { include: ev.target.checked })} aria-label={t("เลือกชิ้นนี้", "Include this piece")} className="h-4 w-4" />
              <button type="button" onClick={() => onPeek(r.key)} title={t("ดูแบบหมุนได้", "Rotate preview")} className="grid h-14 w-14 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                {r.out?.thumbUrl ? <img src={r.out.thumbUrl} alt="" className="h-full w-full object-contain" /> : <Icon name="cube" />}
              </button>
              <div className="min-w-0">
                <input value={r.name} onChange={(ev) => onRow(r.key, { name: ev.target.value })} maxLength={120} placeholder={t("ชื่อ (ไทย)", "Name (Thai)")} className="h-8 w-full rounded-md border border-slate-200 px-2 text-sm" />
                <div className="mt-0.5 truncate text-[11px] text-slate-500">{r.cm.w}×{r.cm.d}×{r.cm.h} {t("ซม.", "cm")} · {(r.out?.tris ?? 0).toLocaleString()} {t("หน้า", "tris")}{r.out ? ` · ${fmtBytes(r.out.bytes.byteLength)}` : ""}{r.err ? ` · ${r.err}` : ""}</div>
              </div>
              <input value={r.name_en} onChange={(ev) => onRow(r.key, { name_en: ev.target.value })} maxLength={120} placeholder={t("ชื่ออังกฤษ", "English name")} className="col-span-3 h-8 rounded-md border border-slate-200 px-2 text-sm sm:col-span-1" />
              <select value={r.category} onChange={(ev) => onRow(r.key, { category: ev.target.value as M3dCategory })} aria-label={t("หมวด", "Category")} className="col-span-3 h-8 rounded-md border border-slate-200 px-1.5 text-sm sm:col-span-1">
                {M3D_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{t(c.th, c.en)}</option>)}
              </select>
              <button type="button" onClick={() => onPeek(r.key)} className="hidden h-8 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50 sm:block">{t("หมุนดู", "Rotate")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

