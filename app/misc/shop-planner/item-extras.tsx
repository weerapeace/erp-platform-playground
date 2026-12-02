"use client";

/**
 * 🛋️ แอปจัดร้าน รอบ 4 (เจ้าของเลือก 2026-12-02) — แผงตั้งค่าเพิ่มเติม
 *   ModelExtras  = สีโมเดลที่อัป (ทาสีทั้งตัว / ย้อมทับ / สีเดิม) + "เก็บเข้าคลังของทีม"
 *   LightSettings = ความสว่าง · สีแสง · มุมลำแสง · เอียง (ดูผลที่ปุ่ม "ดูแสง" ในภาพ 3D)
 *   SignSettings  = ข้อความ · สีพื้น/ตัวอักษร · โลโก้ · ป้ายไฟ · ติดกับชิ้น (ย้าย/หมุนตาม)
 *   SurfacePanel  = สี/รูปลาย พื้นและผนัง (ผนังแยกทีละด้าน) · รูปอัปผ่านตัวอัปกลาง หมวด shop_textures
 *   ModelLibrary  = คลัง "โมเดลที่อัปเอง" ของทีม (API /api/shop-planner/models · แก้/ลบลงถังขยะ/กู้คืน)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useFileRefUrls } from "@/components/file-ref";
import { FileUploadError, uploadFileByRule, type FileUploadHandle } from "@/lib/file-upload";
import {
  KELVIN_OPTIONS, WALL_LABEL, lightCfg, signCfg,
  type LibModel, type PlanItem, type Surf, type Surfaces, type Wall,
} from "@/lib/shop-planner";
import { NumField } from "./panels";
import { renderItemView } from "./plan-3d";
import { measureGlb, signModelRef, SHOP_MODEL_CATEGORY } from "./model-upload";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { spCall } from "./use-shop-planner";

const SWATCHES = ["#ffffff", "#f3efe6", "#e7e0d3", "#d9c3a5", "#b08a5a", "#7a5534", "#2b2b2b", "#111111", "#cfd4d9", "#d7e3e8", "#e8d5d0", "#c9b8e8"];
const box = "space-y-1.5 rounded-lg border border-slate-200 p-2";
const title = "flex items-center gap-1.5 text-sm font-medium text-slate-700";
const chip = (on: boolean) => `rounded px-2 py-1 text-xs ${on ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`;
export const SHOP_TEXTURE_CATEGORY = "shop_textures";
export const LIB_CHANGED = "shop-planner-lib-changed";

function Swatches({ value, onPick, disabled }: { value?: string | null; onPick: (c: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {SWATCHES.map((c) => (
        <button key={c} type="button" disabled={disabled} onClick={() => onPick(c)} aria-label={`สี ${c}`}
          className={`h-6 w-6 rounded border ${value?.toLowerCase() === c ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: c }} />
      ))}
      <input type="color" disabled={disabled} value={value ?? "#ffffff"} onChange={(e) => onPick(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-slate-300 p-0" title="เลือกสีเอง" />
    </div>
  );
}

/** อัปรูป (ลายพื้น/ผนัง/โลโก้) ผ่านตัวอัปกลาง — แสดง UploadProgress ระหว่างอัป */
function useImageUpload() {
  const toast = useToast();
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const handle = useRef<FileUploadHandle | null>(null);
  const upload = async (file: File | undefined): Promise<string | null> => {
    if (!file) return null;
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) { toast.error("รับรูป .jpg .png .webp"); return null; }
    if (file.size > 10 * 1024 * 1024) { toast.error("รูปใหญ่เกิน 10 MB"); return null; }
    setUp({ name: file.name, size: file.size, pct: null });
    try {
      return await uploadFileByRule({ category: SHOP_TEXTURE_CATEGORY, file, r2Folder: "shop-textures", onProgress: (pct) => setUp((u) => (u ? { ...u, pct } : u)), onStart: (h) => { handle.current = h; } });
    } catch (e) {
      if (!(e instanceof FileUploadError && e.aborted)) toast.error(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ");
      return null;
    } finally { setUp(null); handle.current = null; }
  };
  const progress = up ? <UploadProgress {...up} onCancel={handle.current ? () => handle.current?.abort() : undefined} /> : null;
  return { upload, progress, busy: !!up };
}

function ImagePickButton({ label, onFile, disabled }: { label: string; onFile: (f: File | undefined) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => ref.current?.click()} className="rounded-md border border-dashed border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:upload" /> {label}</button>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}

// ── สีโมเดล + เก็บเข้าคลัง ──────────────────────────────────────────────

export function ModelExtras({ it, readOnly, onPatch }: { it: PlanItem; readOnly?: boolean; onPatch: (p: Partial<PlanItem>) => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  if (!it.model) return null;
  const mc = it.modelColor;
  const saveToLib = async () => {
    if (saving || !it.model) return;
    setSaving(true);
    const r = await spCall<LibModel>("/api/shop-planner/models", "POST", {
      name: it.name, model_ref: it.model.ref, model_name: it.model.name, w: it.w, d: it.d, h: it.h, price: it.price, color: it.color,
      model_color: it.modelColor ?? null, levels: it.levels ?? null,
    });
    setSaving(false);
    if (r.error || !r.data) { toast.error(r.error ?? "เก็บเข้าคลังไม่ได้"); return; }
    window.dispatchEvent(new Event(LIB_CHANGED));
    toast.success(`เก็บ "${it.name}" เข้าคลังโมเดลของทีมแล้ว`);
  };
  return (
    <div className={box}>
      <div className={title}><Icon value="i:palette" /> สีโมเดล</div>
      <div className="flex rounded-md border border-slate-200 bg-white p-0.5">
        <button type="button" disabled={readOnly} onClick={() => onPatch({ modelColor: undefined })} className={chip(!mc)}>สีเดิมของไฟล์</button>
        <button type="button" disabled={readOnly} onClick={() => onPatch({ modelColor: { color: mc?.color ?? "#f3efe6", mode: "solid" } })} className={chip(mc?.mode === "solid")}>ทาสีทั้งตัว</button>
        <button type="button" disabled={readOnly} onClick={() => onPatch({ modelColor: { color: mc?.color ?? "#d9c3a5", mode: "tint" } })} className={chip(mc?.mode === "tint")}>ย้อมทับลายเดิม</button>
      </div>
      {mc && <Swatches value={mc.color} disabled={readOnly} onPick={(color) => onPatch({ modelColor: { ...mc, color } })} />}
      {!readOnly && <button type="button" onClick={() => void saveToLib()} disabled={saving} className="w-full rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"><Icon value="i:folder-plus" /> {saving ? "กำลังเก็บ…" : "เก็บเข้าคลังโมเดลของทีม"}</button>}
    </div>
  );
}

// ── ไฟ ──────────────────────────────────────────────────────────────

export function LightSettings({ it, readOnly, onPatch }: { it: PlanItem; readOnly?: boolean; onPatch: (p: Partial<PlanItem>) => void }) {
  const lc = lightCfg(it);
  if (!lc) return null;
  const set = (p: Partial<typeof lc>) => onPatch({ light: { ...it.light, ...p } });
  return (
    <div className={box}>
      <div className={title}><Icon value="i:bulb" /> ค่าไฟ <span className="text-[11px] font-normal text-slate-400">ดูผลที่ปุ่ม "ดูแสง" ในภาพ 3D</span></div>
      <label className="block text-[11px] text-slate-500">ความสว่าง {Math.round(lc.power * 100)}%
        <input type="range" min={10} max={300} step={10} disabled={readOnly} value={Math.round(lc.power * 100)} onChange={(e) => set({ power: Number(e.target.value) / 100 })} className="w-full" />
      </label>
      <label className="block text-[11px] text-slate-500">สีแสง
        <select disabled={readOnly} value={lc.kelvin} onChange={(e) => set({ kelvin: Number(e.target.value) })} className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
          {KELVIN_OPTIONS.map((o) => <option key={o.k} value={o.k}>{o.label}</option>)}
        </select>
      </label>
      {lc.kind !== "point" && (
        <div className="grid grid-cols-2 gap-1.5">
          <NumField label="มุมลำแสง" suffix="°" value={lc.beam} min={5} max={160} disabled={readOnly} onCommit={(v) => set({ beam: v })} />
          <NumField label="เอียงไปด้านหน้า" suffix="°" value={lc.tilt} min={0} max={85} disabled={readOnly} onCommit={(v) => set({ tilt: v })} />
        </div>
      )}
    </div>
  );
}

// ── ป้าย ─────────────────────────────────────────────────────────────

export function SignSettings({ it, items, readOnly, onPatch, onAttach }: {
  it: PlanItem; items: PlanItem[]; readOnly?: boolean; onPatch: (p: Partial<PlanItem>) => void; onAttach: (hostId: string | null) => void;
}) {
  const sc = signCfg(it);
  const { upload, progress, busy } = useImageUpload();
  const logoUrls = useFileRefUrls(sc?.logo ? [sc.logo] : []);
  if (!sc) return null;
  const set = (p: Partial<typeof sc>) => onPatch({ sign: { ...sc, ...p } });
  const hosts = items.filter((x) => x.id !== it.id && !x.sign && x.cat !== it.cat);
  const logoUrl = sc.logo ? logoUrls[sc.logo] : null;
  return (
    <div className={box}>
      <div className={title}><Icon value="i:tag" /> ป้าย</div>
      <input disabled={readOnly} value={sc.text} maxLength={60} onChange={(e) => set({ text: e.target.value })} placeholder="ข้อความบนป้าย เช่น NEW IN"
        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm focus:border-indigo-400 focus:outline-none" />
      <div className="text-[11px] text-slate-500">สีพื้นป้าย</div>
      <Swatches value={sc.bg} disabled={readOnly} onPick={(bg) => set({ bg })} />
      <div className="text-[11px] text-slate-500">สีตัวอักษร</div>
      <Swatches value={sc.fg} disabled={readOnly} onPick={(fg) => set({ fg })} />
      <div className="flex flex-wrap items-center gap-1.5">
        {logoUrl && <img src={logoUrl} alt="" className="h-8 w-8 rounded border border-slate-200 object-contain" />}
        {!readOnly && <ImagePickButton label={sc.logo ? "เปลี่ยนโลโก้" : "ใส่รูปโลโก้"} disabled={busy} onFile={async (f) => { const ref = await upload(f); if (ref) set({ logo: ref }); }} />}
        {!readOnly && sc.logo && <button type="button" onClick={() => set({ logo: undefined })} className="rounded border border-rose-200 px-1.5 py-0.5 text-xs text-rose-600 hover:bg-rose-50">เอาโลโก้ออก</button>}
        <label className="ml-auto flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" disabled={readOnly} checked={!!sc.glow} onChange={(e) => set({ glow: e.target.checked })} /> ป้ายไฟ</label>
      </div>
      {progress}
      <label className="block text-[11px] text-slate-500">ติดกับชิ้น (ย้าย/หมุนตามชิ้นนั้น)
        <select disabled={readOnly} value={sc.attachTo ?? ""} onChange={(e) => onAttach(e.target.value || null)} className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
          <option value="">ไม่ติด (วางอิสระ)</option>
          {hosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </label>
    </div>
  );
}

// ── พื้น / ผนัง ───────────────────────────────────────────────────────

function SurfaceRow({ label, s, readOnly, onChange }: { label: string; s?: Surf; readOnly?: boolean; onChange: (s: Surf | undefined) => void }) {
  const { upload, progress, busy } = useImageUpload();
  const urls = useFileRefUrls(s?.tex ? [s.tex] : []);
  const texUrl = s?.tex ? urls[s.tex] : null;
  return (
    <div className="space-y-1 border-t border-slate-100 pt-1.5 first:border-t-0 first:pt-0">
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">{label}
        {(s?.color || s?.tex) && !readOnly && <button type="button" onClick={() => onChange(undefined)} className="ml-auto text-[11px] font-normal text-slate-400 hover:text-rose-600">ใช้ค่าเดิม</button>}
      </div>
      {!s?.tex && <Swatches value={s?.color} disabled={readOnly} onPick={(color) => onChange({ ...s, color })} />}
      <div className="flex flex-wrap items-center gap-1.5">
        {texUrl && <img src={texUrl} alt="" className="h-8 w-8 rounded border border-slate-200 object-cover" />}
        {!readOnly && <ImagePickButton label={s?.tex ? "เปลี่ยนรูปลาย" : "รูปลาย"} disabled={busy} onFile={async (f) => { const ref = await upload(f); if (ref) onChange({ ...s, tex: ref, tile: s?.tile ?? 60 }); }} />}
        {s?.tex && <div className="w-28"><NumField label="ขนาดแผ่น" suffix="ซม." value={s.tile ?? 60} min={10} max={500} disabled={readOnly} onCommit={(tile) => onChange({ ...s, tile })} /></div>}
        {!readOnly && s?.tex && <button type="button" onClick={() => onChange({ ...s, tex: undefined, tile: undefined })} className="rounded border border-rose-200 px-1.5 py-0.5 text-xs text-rose-600 hover:bg-rose-50">เอารูปออก</button>}
      </div>
      {progress}
    </div>
  );
}

export function SurfacePanel({ surfaces, openWalls, readOnly, onChange }: { surfaces?: Surfaces; openWalls?: Wall[]; readOnly?: boolean; onChange: (s: Surfaces | undefined) => void }) {
  const [perWall, setPerWall] = useState(() => !!surfaces?.walls && Object.keys(surfaces.walls).length > 0);
  const tidy = (s: Surfaces) => {
    const out: Surfaces = {};
    if (s.floor) out.floor = s.floor;
    if (s.wall) out.wall = s.wall;
    if (s.walls && Object.keys(s.walls).length) out.walls = s.walls;
    onChange(Object.keys(out).length ? out : undefined);
  };
  const cur = surfaces ?? {};
  const setWall = (k: Wall, v: Surf | undefined) => { const ws = { ...cur.walls }; if (v) ws[k] = v; else delete ws[k]; tidy({ ...cur, walls: ws }); };
  const walls = (["n", "e", "s", "w"] as Wall[]).filter((w) => !openWalls?.includes(w));
  return (
    <div className={box}>
      <div className={title}><Icon value="i:paint" /> พื้น / ผนัง</div>
      <SurfaceRow label="พื้น" s={cur.floor} readOnly={readOnly} onChange={(floor) => tidy({ ...cur, floor })} />
      <SurfaceRow label={perWall ? "ผนัง (ด้านที่ไม่ได้ตั้งแยก)" : "ผนังทุกด้าน"} s={cur.wall} readOnly={readOnly} onChange={(wall) => tidy({ ...cur, wall })} />
      <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" disabled={readOnly} checked={perWall} onChange={(e) => { setPerWall(e.target.checked); if (!e.target.checked) tidy({ ...cur, walls: undefined }); }} /> แยกสีทีละด้าน</label>
      {perWall && walls.map((k) => <SurfaceRow key={k} label={WALL_LABEL[k]} s={cur.walls?.[k]} readOnly={readOnly} onChange={(v) => setWall(k, v)} />)}
    </div>
  );
}

// ── คลังโมเดลของทีม ──────────────────────────────────────────────────

const thumbCache = new Map<string, string | null>();
async function libThumb(m: LibModel): Promise<string | null> {
  const key = `${m.id}:${m.updated_at}`;
  if (thumbCache.has(key)) return thumbCache.get(key)!;
  const url = await signModelRef(m.model_ref);
  const img = url ? await renderItemView({ id: m.id, cat: "custom-model", name: m.name, w: Number(m.w), d: Number(m.d), h: Number(m.h), elev: 0, x: 0, y: 0, rot: 0, color: m.color ?? "#e7e5e4", price: 0, model: { ref: m.model_ref, name: m.name }, ...(m.model_color ? { modelColor: m.model_color } : {}) }, "front", url, 160).catch(() => null) : null;
  thumbCache.set(key, img);
  return img;
}

export function ModelLibrary({ readOnly, onAdd }: { readOnly?: boolean; onAdd: (m: LibModel) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<LibModel[] | null>(null);
  const [trash, setTrash] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const [edit, setEdit] = useState<LibModel | null>(null);
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const upHandle = useRef<FileUploadHandle | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // เพิ่มโมเดลเข้าคลังตรง ๆ (ปุ่ม หรือ ลากไฟล์ .glb มาวางที่กล่องนี้) — อัปผ่านตัวอัปกลางหมวด shop_models · วัดขนาดจากไฟล์
  const addFiles = async (files: File[]) => {
    const glbs = files.filter((f) => /.glb$/i.test(f.name));
    if (!glbs.length) { toast.error("รับเฉพาะไฟล์ .glb (ถ้าได้ .gltf / .obj / .fbx ให้แปลงเป็น .glb ก่อน)"); return; }
    let last: LibModel | null = null;
    for (const file of glbs.slice(0, 10)) {
      if (file.size > 50 * 1024 * 1024) { toast.error(`${file.name} ใหญ่เกิน 50 MB`); continue; }
      setUp({ name: file.name, size: file.size, pct: null });
      try {
        const ref = await uploadFileByRule({ category: SHOP_MODEL_CATEGORY, file, r2Folder: "shop-models", onProgress: (pct) => setUp((u) => (u ? { ...u, pct } : u)), onStart: (h) => { upHandle.current = h; } });
        setUp({ name: file.name, size: file.size, pct: 100, label: "กำลังวัดขนาดโมเดล…" });
        const url = await signModelRef(ref);
        const size = (url ? await measureGlb(url) : null) ?? { w: 100, d: 50, h: 100 };
        const name = file.name.replace(/.glb$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 120) || "โมเดล";
        const r = await spCall<LibModel>("/api/shop-planner/models", "POST", { name, model_ref: ref, model_name: file.name.replace(/.glb$/i, ""), ...size, price: 0 });
        if (r.error || !r.data) toast.error(r.error ?? "เก็บเข้าคลังไม่ได้"); else last = r.data;
      } catch (e) {
        if (!(e instanceof FileUploadError && e.aborted)) toast.error(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ");
      } finally { setUp(null); upHandle.current = null; }
    }
    if (trash) setTrash(false); else void load();
    const added = last;
    if (added) {
      if (readOnly) toast.success(`เพิ่ม "${added.name}" เข้าคลังแล้ว`);
      else toast.action(`เพิ่ม "${added.name}" เข้าคลังแล้ว (${Number(added.w)}×${Number(added.d)}×${Number(added.h)} ซม.) — แก้ชื่อ/ขนาดได้ที่ปุ่มดินสอ`, "วางลงผัง", () => onAdd(added));
    }
  };
  const drop = useFileDrop((files) => void addFiles(files), { disabled: !!up || readOnly, onBusy: () => toast.error("รออัปไฟล์ก่อนหน้าเสร็จก่อน") });
  const load = useCallback(async () => {
    const r = await spCall<LibModel[]>(`/api/shop-planner/models${trash ? "?trash=1" : ""}`);
    if (r.error) { setErr(r.error); return; }
    setErr(null); setRows(r.data ?? []);
  }, [trash]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const h = () => void load(); window.addEventListener(LIB_CHANGED, h); return () => window.removeEventListener(LIB_CHANGED, h); }, [load]);
  useEffect(() => {
    let alive = true;
    (async () => { for (const m of rows ?? []) { const t = await libThumb(m); if (!alive) return; setThumbs((p) => ({ ...p, [m.id]: t })); } })();
    return () => { alive = false; };
  }, [rows]);

  const remove = async (m: LibModel) => {
    const r = await spCall(`/api/shop-planner/models/${m.id}`, "DELETE");
    if (r.error) { toast.error(r.error); return; }
    void load();
    toast.undo(`ย้าย "${m.name}" ลงถังขยะแล้ว`, async () => { await spCall(`/api/shop-planner/models/${m.id}`, "PATCH", { restore: true }); void load(); });
  };
  const restore = async (m: LibModel) => {
    const r = await spCall(`/api/shop-planner/models/${m.id}`, "PATCH", { restore: true });
    if (r.error) { toast.error(r.error); return; }
    toast.success(`กู้ "${m.name}" คืนแล้ว`); void load();
  };

  return (
    <div {...drop.zone("lib")} className="relative space-y-1">
      <FileDropHint show={drop.over === "lib"} label="วางไฟล์ .glb เพื่อเพิ่มเข้าคลัง" />
      {!readOnly && !trash && (
        <>
          <button type="button" disabled={!!up} onClick={() => fileInput.current?.click()} className="w-full rounded-md border border-dashed border-indigo-300 bg-white px-2 py-1.5 text-xs text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"><Icon value="i:plus" /> เพิ่มโมเดล (.glb) — หรือลากไฟล์มาวางตรงนี้</button>
          <input ref={fileInput} type="file" multiple accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </>
      )}
      {up && <UploadProgress {...up} onCancel={upHandle.current ? () => upHandle.current?.abort() : undefined} />}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-slate-500">{trash ? "ถังขยะ" : "ใช้ร่วมกันทั้งทีม · กดรายการเพื่อวางลงผัง"}</span>
        <button type="button" onClick={() => setTrash((v) => !v)} className="ml-auto text-[11px] text-slate-500 hover:text-indigo-600"><Icon value={trash ? "i:arrow-left" : "i:trash"} /> {trash ? "กลับ" : "ถังขยะ"}</button>
      </div>
      {err && <div className="text-xs text-rose-600">{err}</div>}
      {!rows ? <div className="px-2 py-3 text-xs text-slate-400">กำลังโหลด…</div>
        : !rows.length ? <div className="px-2 py-3 text-center text-xs text-slate-400">{trash ? "ถังขยะว่าง" : "ยังไม่มีโมเดลในคลัง"}</div>
        : rows.map((m) => (
          <div key={m.id} className="group flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-indigo-50">
            <button type="button" disabled={readOnly || trash} onClick={() => onAdd(m)} className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default" title={trash ? m.name : `เพิ่ม ${m.name} ลงผัง`}>
              {thumbs[m.id] ? <img src={thumbs[m.id]!} alt="" className="h-10 w-10 flex-none rounded-md border border-slate-100 bg-slate-50 object-contain" />
                : <span className="flex h-10 w-10 flex-none items-center justify-center rounded-md border border-slate-100 bg-slate-50 text-slate-400"><Icon value="i:cube" /></span>}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{m.name}</span><span className="block text-[11px] text-slate-400">{Number(m.w)}×{Number(m.d)}×{Number(m.h)} ซม.{Number(m.price) ? ` · ~${Number(m.price).toLocaleString("th-TH")}฿` : ""}</span></span>
            </button>
            {!readOnly && !trash && <>
              <button type="button" onClick={() => setEdit(m)} className="text-slate-400 hover:text-indigo-600" aria-label={`แก้ ${m.name}`}><Icon value="i:pencil" /></button>
              <button type="button" onClick={() => void remove(m)} className="text-slate-400 hover:text-rose-600" aria-label={`ลบ ${m.name}`}><Icon value="i:trash" /></button>
            </>}
            {!readOnly && trash && <button type="button" onClick={() => void restore(m)} className="rounded border border-slate-200 px-1.5 py-0.5 text-xs hover:bg-white">กู้คืน</button>}
          </div>
        ))}
      {edit && <LibEditModal m={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
    </div>
  );
}

function LibEditModal({ m, onClose, onSaved }: { m: LibModel; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: m.name, w: Number(m.w), d: Number(m.d), h: Number(m.h), price: Number(m.price) });
  const [saving, setSaving] = useState(false);
  const dirty = f.name !== m.name || f.w !== Number(m.w) || f.d !== Number(m.d) || f.h !== Number(m.h) || f.price !== Number(m.price);
  const save = async () => {
    if (!f.name.trim()) { toast.error("ตั้งชื่อโมเดลก่อน"); return; }
    setSaving(true);
    const r = await spCall(`/api/shop-planner/models/${m.id}`, "PATCH", f);
    setSaving(false);
    if (r.error) { toast.error(r.error); return; }
    toast.success("บันทึกแล้ว — ชิ้นที่วางในผังไปแล้วไม่เปลี่ยนตาม"); onSaved();
  };
  return (
    <ERPModal open onClose={onClose} title="แก้โมเดลในคลัง" size="sm" hasUnsavedChanges={dirty}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">ยกเลิก</button>
        <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
      </div>}>
      <div className="space-y-2">
        <label className="block text-[11px] text-slate-500">ชื่อ
          <input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-0.5 h-8 w-full rounded-md border border-slate-200 px-2 text-sm" />
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          <NumField label="กว้าง" value={f.w} min={1} max={2000} onCommit={(w) => setF({ ...f, w })} />
          <NumField label="ลึก" value={f.d} min={1} max={2000} onCommit={(d) => setF({ ...f, d })} />
          <NumField label="สูง" value={f.h} min={1} max={2000} onCommit={(h) => setF({ ...f, h })} />
        </div>
        <NumField label="ราคาประมาณ/ชิ้น" suffix="฿" value={f.price} min={0} max={10_000_000} onCommit={(price) => setF({ ...f, price })} />
      </div>
    </ERPModal>
  );
}
