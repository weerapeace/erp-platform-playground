"use client";
/**
 * 🧊 หน้าแบบตัด → กล่อง "โมเดล 3D" (รอบ 2 · 2026-12-12) — อัป .glb จาก CLO3D ครั้งเดียวต่อแบบ
 *   กล่องเล็ก (ใต้รูปกระเป๋า) = สถานะ + อัป/เปลี่ยน/ลบ (ลบ = ย้อนกลับได้ด้วยปุ่มย้อนของหน้า · ไฟล์ยังอยู่)
 *   ป๊อป = ภาพ 3D (ลายทดสอบลูกศร / สีตามชิ้น) + รายการชิ้นในโมเดล ↔ ชิ้นแบบตัด (เลือกเอง · หมุน 90° · พลิก) · คลิกชิ้นในภาพ = ไปที่แถวนั้น
 *   ไม่มีโมเดล = ดูทรงกล่องอัตโนมัติได้ (กระดานวางก็ใช้ทรงนี้)
 *   บันทึกพร้อมแบบตัด (defaults.model3d) · กติกา lib/fabric-lay-3d · ประกอบชิ้น bag3d-build
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { letterOf, type LayPiece } from "@/lib/fabric-lay";
import { MODEL3D_ACCEPT, type Lay3d, type Lay3dMesh } from "@/lib/fabric-lay-3d";
import { Bag3DView, type Bag3dPart } from "./bag-3d";
import { bagParts, importClo } from "./bag3d-build";
import { testTexture } from "./mockup";

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export function Model3dBox({ model, pieces, ro, upload, onChange, onError }: {
  model: Lay3d | null; pieces: LayPiece[]; ro: boolean;
  upload: (blob: Blob, name: string) => Promise<string>;
  onChange: (m: Lay3d | null, msg: string) => void; onError: (msg: string) => void;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const matched = model ? model.meshes.filter((m) => m.piece).length : 0;
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const m = await importClo(f, pieces, upload, t);
      const n = m.meshes.filter((x) => x.piece).length;
      onChange(m, t(`อัปโมเดล 3D แล้ว · จับคู่ชิ้นได้ ${n}/${m.meshes.length}`, `3D model added · matched ${n}/${m.meshes.length} pieces`));
      setOpen(true);
    } catch (e) { onError(e instanceof Error && e.message ? e.message : t("อ่านไฟล์ไม่ได้ — ต้องเป็น .glb จาก CLO3D", "Couldn't read the file — use a .glb exported from CLO3D")); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  return (
    <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
      <div className="flex items-center gap-2">
        <Icon value="i:cube#4f46e5" />
        <span className="flex-1 text-sm font-medium text-slate-800">{t("โมเดล 3D", "3D model")}</span>
        <button type="button" onClick={() => setOpen(true)} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{model ? t("เปิด · จับคู่ชิ้น", "Open · match") : t("ดูทรงอัตโนมัติ", "Preview auto shape")}</button>
      </div>
      {model
        ? <div className="mt-1.5 space-y-0.5 text-xs text-slate-600">
            <div className="truncate" title={model.src}>{model.src || "model.glb"} · {kb(model.bytes)}{model.srcBytes ? ` (${t("จาก", "from")} ${kb(model.srcBytes)})` : ""}</div>
            <div>{t(`จับคู่ชิ้น ${matched}/${model.meshes.length}`, `Matched ${matched}/${model.meshes.length}`)}{model.diff != null ? ` · ${t(`ขนาดต่างจากแบบตัด ${model.diff}%`, `size differs from pattern by ${model.diff}%`)}` : ""}</div>
            {model.diff != null && model.diff > 25 && <div className="text-amber-700">{t("ขนาดต่างกันมาก — เช็กว่าเป็นแบบเดียวกัน / หน่วยตอนส่งออก", "Big size difference — check it's the same pattern / export units")}</div>}
          </div>
        : <div className="mt-1.5 text-xs text-slate-500">{t("ยังไม่มี — ลูกค้าเห็นทรงกล่องอัตโนมัติ · ใน CLO3D: File → Export → GLB (แยกวัตถุตามชิ้นแบบตัด · ไม่ต้องใส่ตัวคน)", "None yet — customers see an auto box shape · In CLO3D: File → Export → GLB (one object per pattern piece · no avatar)")}</div>}
      {!ro && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"><Icon value="i:upload" /> {busy ? t("กำลังอ่านไฟล์…", "Reading…") : model ? t("เปลี่ยนไฟล์", "Replace file") : t("อัป GLB จาก CLO3D", "Upload GLB from CLO3D")}</button>
          {model && <button type="button" disabled={busy} onClick={() => onChange(null, t("เอาโมเดล 3D ออกแล้ว (กลับไปใช้ทรงอัตโนมัติ)", "3D model removed (auto shape again)"))} aria-label={t("เอาโมเดลออก", "Remove model")} title={t("เอาโมเดลออก (ย้อนกลับได้)", "Remove model (undo available)")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>}
          <input ref={fileRef} type="file" accept={MODEL3D_ACCEPT} className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        </div>
      )}
      <Model3dModal open={open} model={model} pieces={pieces} ro={ro} onClose={() => setOpen(false)} onChange={onChange} />
    </div>
  );
}

function Model3dModal({ open, model, pieces, ro, onClose, onChange }: {
  open: boolean; model: Lay3d | null; pieces: LayPiece[]; ro: boolean; onClose: () => void; onChange: (m: Lay3d | null, msg: string) => void;
}) {
  const t = useT();
  const [test, setTest] = useState(true);
  const [hot, setHot] = useState<string | null>(null);
  const [parts, setParts] = useState<Bag3dPart[] | null | "err">(null);
  const rows = useRef<Record<string, HTMLDivElement | null>>({});
  const letters = useMemo(() => new Map(pieces.map((p, i) => [p.id, letterOf(i)])), [pieces]);
  const texCache = useRef(new Map<string, HTMLCanvasElement>());
  const sig = JSON.stringify([model?.file, model?.meshes, test, hot]);
  useEffect(() => {
    if (!open) return;
    let ok = true;
    const look = (p: LayPiece) => {
      if (p.fill?.kind === "plain") return { color: p.fill.color };
      if (!test) return { color: "#c7d2fe" };
      const k = letters.get(p.id) ?? "";
      let c = texCache.current.get(k); if (!c) { c = testTexture(k); texCache.current.set(k, c); }
      return { tex: c };
    };
    void bagParts(model, pieces, look, "#a1a1aa", hot).then((r) => ok && setParts(r.parts), () => ok && setParts("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);
  const setMesh = (i: number, patch: Partial<Lay3dMesh>, msg: string) => {
    if (!model) return;
    const meshes = model.meshes.map((m, j) => {
      if (j !== i) return m;
      const n: Lay3dMesh = { ...m, ...patch };
      for (const k of Object.keys(patch) as (keyof Lay3dMesh)[]) if (patch[k] === undefined) delete n[k];
      return n;
    });
    onChange({ ...model, meshes }, msg);
  };
  const choose = (i: number, v: string) => {
    const p = pieces.find((x) => x.id === v);
    setMesh(i, v === "" ? { piece: undefined, pname: undefined, by: undefined } : v === "none" ? { piece: "none", pname: undefined, by: "user" } : { piece: v, pname: p?.name, by: "user" },
      t("เปลี่ยนชิ้นที่จับคู่แล้ว", "Piece match changed"));
  };
  const pickMesh = (key: string) => { setHot(key); rows.current[key]?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };

  return (
    <ERPModal open={open} onClose={onClose} title={t("โมเดล 3D ของแบบตัด", "Pattern 3D model")} size="xl" defaultExpanded={false}>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          {parts === "err" ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("โหลดโมเดลไม่ได้ กรุณาลองใหม่", "Couldn't load the model — please try again")}</div>
            : parts === null ? <LoadingState />
            : parts.length === 0 ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-500">{t("ยังสร้างทรงไม่ได้ — ต้องมีชิ้นตัวกระเป๋าอย่างน้อย 1 ชิ้น", "No shape yet — needs at least one body piece")}</div>
            : <Bag3DView parts={parts} height={360} onPick={model ? pickMesh : undefined} />}
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)} />
            {t("ลายทดสอบ (ลูกศรต้องชี้ขึ้น · ตัวอักษรอ่านได้ = ทิศถูก)", "Test pattern (arrow up · letter readable = correct direction)")}
          </label>
          {!model && <p className="mt-1 text-xs text-slate-500">{t("นี่คือทรงกล่องอัตโนมัติจากขนาดชิ้น (หน้า/หลัง/ข้าง/ก้น/หูหิ้ว) — อัป GLB จาก CLO3D เพื่อให้ได้ทรงจริง", "This is the auto box shape from piece sizes — upload a GLB from CLO3D for the real shape")}</p>}
        </div>
        {model && (
          <div className="max-h-[440px] overflow-y-auto rounded-xl border border-slate-200">
            <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">{t("ชิ้นในโมเดล ↔ ชิ้นแบบตัด", "Model piece ↔ pattern piece")} · {model.meshes.filter((m) => m.piece).length}/{model.meshes.length}</div>
            {model.meshes.map((m, i) => {
              const key = `m${i}`;
              const chip = m.piece === "none" ? { c: "bg-slate-100 text-slate-600", l: t("อะไหล่", "Hardware") }
                : !m.piece ? { c: "bg-amber-100 text-amber-800", l: t("ยังไม่เลือก", "Not set") }
                : m.by === "area" ? { c: "bg-amber-50 text-amber-700", l: t("เดาจากขนาด", "Guessed by size") }
                : m.by === "user" ? { c: "bg-indigo-50 text-indigo-700", l: t("เลือกเอง", "Set by you") }
                : { c: "bg-emerald-50 text-emerald-700", l: t("ตรงชื่อ", "Name match") };
              return (
                <div key={key} ref={(el) => { rows.current[key] = el; }} onClick={() => setHot(key)} className={`border-b border-slate-100 px-3 py-2 text-xs ${hot === key ? "bg-indigo-50" : !m.piece ? "bg-amber-50/50" : ""}`}>
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={m.name}>{m.name}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${chip.c}`}>{chip.l}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <select disabled={ro} value={m.piece ?? ""} onChange={(e) => choose(i, e.target.value)} className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-1 text-xs">
                      <option value="">{t("— ยังไม่เลือก —", "— not set —")}</option>
                      {pieces.map((p) => <option key={p.id} value={p.id}>{letters.get(p.id)} · {p.name}</option>)}
                      <option value="none">{t("ไม่ใช่ผ้า (อะไหล่ · สีอะไหล่)", "Not fabric (hardware colour)")}</option>
                    </select>
                    {!ro && m.piece && m.piece !== "none" && <>
                      <button type="button" onClick={() => setMesh(i, { rot: (((m.rot ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 || undefined }, t("หมุนผ้าบนชิ้น 90°", "Fabric turned 90°"))} title={t("หมุนผ้า 90°", "Turn fabric 90°")} aria-label={t("หมุนผ้า 90°", "Turn fabric 90°")} className="h-7 w-7 shrink-0 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"><Icon value="i:refresh" /></button>
                      <button type="button" onClick={() => setMesh(i, { flip: m.flip ? undefined : true }, t("พลิกผ้าบนชิ้น", "Fabric flipped"))} title={t("พลิกผ้า (กระจก)", "Mirror fabric")} aria-label={t("พลิกผ้า", "Mirror fabric")} className={`h-7 w-7 shrink-0 rounded-md border ${m.flip ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:arrows-exchange" /></button>
                    </>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
