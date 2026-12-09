"use client";

/**
 * 📚 Design Library — ขั้น 1 วาดกรอบครอบตัวกระเป๋า (หมวด D · เจ้าของเลือก 2026-12-09 แบบตัวอย่าง + ข้อ 1-4)
 * 3 ด้าน: หน้า (= pocket_bg.front) · หลัง (= pocket_bg.back) · ข้าง (= side_bg) — กรอบหน้า/หลังตัวเดียวกับ "วาดขนาดช่อง" (แก้ที่ไหนก็ตรงกัน)
 * หน้า: พิมพ์กว้างจริงช่องเดียว → สูงคิดจากสัดส่วนกรอบ · ข้าง: กรอบ → หนา (เทียบกับสูง) · หลัง: กรอบไว้ปักจุด/โลโก้ขนาดจริง
 * รูป: เลือกจากรูปที่มีในสูตร / อัปใหม่ (ลากวาง · Ctrl+V) · รูปหลัง/ข้างที่ยังไม่เป็น "มุม" → เพิ่มเป็นมุมเพิ่มให้เอง (ปักจุดได้เลย · ข้อ 3)
 * ทุกการแก้ผ่าน update() ของหน้าสูตร → Ctrl+Z ย้อนได้ · บันทึกด้วย SaveBar (audit ที่ save_recipe)
 * กรอบ = ของกลาง ImageAreaMarker
 * รอบ 2: ปุ่ม AI สร้างรูปแต่ละด้าน (ส่งรูปด้านหน้าเป็นต้นแบบ · API /api/design-library/ai-side · ศูนย์ AI "ai.design_library_side" ≈ 2 บาท/รูป)
 *   + โหมด prompt ฟรี (ของกลาง ai-prompt-mode: คัดลอก prompt + รูปหน้า → ChatGPT → วางรูปกลับ) · รูป AI ลงแท็บรูป GPT ด้วย (ลบได้ที่นั่น)
 */
import { useMemo, useState, type ClipboardEvent as RClipboardEvent } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useFileDrop } from "@/components/file-drop";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { ImageAreaMarker } from "@/components/image-area-marker";
import { AiModeSwitch, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { useMediaQuery } from "@/lib/use-media-query";
import { DL_SIDE_KEY, DL_SIDE_THB, sidePrompt } from "@/lib/design-library-ai";
import { applyFrameSize, DEFAULT_FRAME, depthFromFrame, heightFromFrame, MAX_VIEWS, cleanFrame, type PanelBg, type Spec } from "@/lib/design-library";
import { fmtLen, LenInput, type LenUnit } from "./units";
import { api, img, loadSize, newId, type Render } from "./shared";
import type { ViewSource } from "./views";

type Side = "front" | "back" | "side";
const SIDES: { key: Side; label: string; view: string }[] = [
  { key: "front", label: "ด้านหน้า", view: "ด้านหน้า" },
  { key: "back", label: "ด้านหลัง", view: "ด้านหลัง" },
  { key: "side", label: "ด้านข้าง", view: "ด้านข้าง" },
];
const bgOf = (s: Spec, side: Side): PanelBg | null => (side === "side" ? s.side_bg : s.pocket_bg[side] ?? null);
/** ใส่รูป/กรอบของด้านหนึ่งลงสเปก แล้วคิดสูง/หนาใหม่ (เฉพาะช่องโหมดอัตโนมัติ) */
export function setSideBg(s: Spec, side: Side, bg: PanelBg | null): Spec {
  let next: Spec;
  if (side === "side") next = { ...s, side_bg: bg };
  else { const pb = { ...s.pocket_bg }; if (bg) pb[side] = bg; else delete pb[side]; next = { ...s, pocket_bg: pb }; }
  return applyFrameSize(next);
}

export function SizeFrameStep({ spec, unit, readOnly, sources, mainKey, update, recipeId, colorwayId, bagName, onRender }: {
  spec: Spec; unit: LenUnit; readOnly: boolean;
  recipeId: string; colorwayId: string | null;
  /** ประเภท · ชื่อแม่แบบ (ใส่ใน prompt) */
  bagName: string;
  /** รูปที่ AI สร้าง → เพิ่มในรายการรูป GPT ของหน้า */
  onRender: (r: Render) => void;
  /** รูปที่เลือกได้ (แม่แบบ · Vector · รูปอ้างอิง · มุม · รูป GPT) */
  sources: ViewSource[];
  /** รูปหลักของแม่แบบ (ไม่เพิ่มเป็นมุม) */
  mainKey: string | null;
  update: (fn: (s: Spec) => Spec) => void;
}) {
  const toast = useToast();
  const [side, setSide] = useState<Side>("front");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState<Side | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const ai = useAiPrompt(DL_SIDE_KEY);
  const phone = !useMediaQuery("(min-width: 640px)");
  const bg = bgOf(spec, side);
  const meta = SIDES.find((x) => x.key === side)!;

  const applyImage = async (o: { key: string; w: number | null; h: number | null }, forSide: Side = side) => {
    const side = forSide;
    const meta = SIDES.find((x) => x.key === side)!;
    const d = o.w && o.h ? { w: o.w, h: o.h } : await loadSize(img(o.key, 1400));
    if (!(d.w > 0 && d.h > 0)) { toast.error("เปิดรูปนี้ไม่ได้ ลองรูปอื่น"); return; }
    update((s) => {
      const cur = bgOf(s, side);
      let next = setSideBg(s, side, { key: o.key, w: d.w, h: d.h, frame: cur?.key === o.key ? cur.frame : DEFAULT_FRAME });
      // ข้อ 3: รูปหลัง/ข้างกลายเป็น "มุมเพิ่ม" ให้ปักจุดได้ (ถ้ายังไม่เป็นมุม · ไม่ใช่รูปหลัก · มุมยังไม่เต็ม)
      if (side !== "front" && o.key !== mainKey && !next.views.some((v) => v.image_key === o.key) && next.views.length < MAX_VIEWS)
        next = { ...next, views: [...next.views, { id: newId(), label: meta.view, image_key: o.key, w: d.w, h: d.h }] };
      return next;
    });
    setPicking(false);
    toast.info("ลากกรอบให้ตรงขอบตัวกระเป๋า (ไม่นับหู/สาย)");
  };
  const upload = async (files: File[], forSide: Side = side) => {
    const f = files.find((x) => x.type.startsWith("image/"));
    if (!f || readOnly) return;
    setBusy(true);
    try {
      const up = await uploadImagesWithDupCheck([f], { folder: "design-library/views", max: 2400, onError: (_, e) => toast.error(e.message) });
      const key = up?.keys[0];
      if (key) await applyImage({ key, w: null, h: null }, forSide);
    } catch { toast.error("อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setBusy(false); }
  };
  const drop = useFileDrop((files) => void upload(files), { accept: "image/", disabled: readOnly || busy, onReject: () => toast.error("วางได้เฉพาะไฟล์รูป") });
  const onPaste = (e: RClipboardEvent) => {
    if (readOnly) return;
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault(); void upload(files);
  };

  const hCalc = heightFromFrame(spec.size.w, spec.pocket_bg.front);
  const dCalc = depthFromFrame(spec.size.h, spec.side_bg);
  const b = (v: number) => (v > 0 ? fmtLen(v, unit) : "—");
  const hasSide = (k: Side) => !!bgOf(spec, k);

  // ── AI สร้างรูปด้านนี้ (ต้นแบบ = รูปด้านหน้า ถ้าไม่มี = รูปแม่แบบ) ──
  const refKey = spec.pocket_bg.front?.key ?? mainKey;
  const promptIn = { side, bag: bagName, w: spec.size.w, h: spec.size.h, d: spec.size.d, handles: spec.handle.count };
  const prompt = useMemo(() => sidePrompt(promptIn, ai.template), [side, bagName, spec.size.w, spec.size.h, spec.size.d, spec.handle.count, ai.template]);   // eslint-disable-line react-hooks/exhaustive-deps
  const runAi = async () => {
    if (!refKey || aiBusy) return;
    const forSide = side;
    setAiBusy(forSide);
    try {
      const r = await api<{ render: Render; image_key: string; w: number; h: number; cost_thb: number }>("/api/design-library/ai-side", {
        json: { recipe_id: recipeId, side: forSide, ref_key: refKey, colorway_id: colorwayId, size: { w: spec.size.w, h: spec.size.h, d: spec.size.d }, handles: spec.handle.count },
      });
      onRender(r.render);
      await applyImage({ key: r.image_key, w: r.w, h: r.h }, forSide);
      toast.success(`AI สร้างรูป${SIDES.find((x) => x.key === forSide)!.label}แล้ว · ประมาณ ${r.cost_thb} บาท — ลากกรอบให้ตรงแล้วกดบันทึกสูตร`);
    } catch (e) {
      toast.error((e as Error).message);
      void ai.reload();
    } finally { setAiBusy(null); }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3" {...drop.guard}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="text-[14px] font-medium text-slate-800 flex items-center gap-1.5"><Icon value="i:crop" />ขั้น 1 · วาดกรอบครอบตัวกระเป๋า</span>
        <span className="flex flex-wrap gap-1">
          {SIDES.map((x) => (
            <button key={x.key} type="button" onClick={() => { setSide(x.key); setPicking(false); }} aria-pressed={side === x.key}
              className={`h-7 px-2.5 text-[12px] rounded-full border inline-flex items-center gap-1 ${side === x.key ? "bg-indigo-50 border-indigo-300 text-indigo-700" : "border-slate-200 text-slate-600 bg-white hover:bg-slate-50"}`}>
              {x.label}{hasSide(x.key) && <Icon value="i:photo" className="text-[11px] opacity-70" />}
            </button>
          ))}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div {...drop.zone("frame")} onPaste={onPaste} tabIndex={readOnly ? -1 : 0}
          className={`rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${drop.over === "frame" ? "ring-2 ring-indigo-300" : ""}`}>
          {bg ? (
            <ImageAreaMarker src={img(bg.key, 1400)} value={bg.frame} disabled={readOnly}
              label={side === "front" ? `กว้าง ${b(spec.size.w)} × สูง ${b(spec.size.h)}` : side === "side" ? `หนา ${b(spec.size.d)} × สูง ${b(spec.size.h)}` : "ด้านหลัง"}
              onChange={(v) => { if (!v || readOnly) return; update((s) => { const cur = bgOf(s, side); return cur ? setSideBg(s, side, { ...cur, frame: cleanFrame(v) }) : s; }); }} />
          ) : (
            <label className={`h-56 rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-1.5 text-[12px] text-center ${readOnly ? "border-slate-200 text-slate-400" : "border-slate-300 text-slate-500 cursor-pointer hover:bg-slate-50"}`}>
              <Icon value={busy ? "i:hourglass" : "i:photo-plus"} className="text-[22px]" />
              {busy ? "กำลังอัป…" : <>ยังไม่มีรูป{meta.label}<span className="text-slate-400">{readOnly ? "" : "ลากรูปมาวาง · Ctrl+V · คลิกเลือกไฟล์ · หรือเลือกจากรูปที่มี →"}</span></>}
              {!readOnly && <input type="file" accept="image/*" className="hidden" onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />}
            </label>
          )}
        </div>

        <div className="space-y-2 text-[12.5px] text-slate-600">
          {side === "front" && (
            <>
              <p className="leading-relaxed">1) ลากกรอบให้ตรงขอบตัวกระเป๋า (ไม่นับหู/สาย) · ลากบนที่ว่าง = วาดใหม่ · ลากจุดมุมขวาล่าง = ปรับขนาด<br />2) พิมพ์ <b className="font-medium text-slate-800">กว้างจริง</b> ช่องเดียว แล้วระบบคิดสูงให้</p>
              <label className="block text-[12px] text-slate-500 max-w-[180px]">กว้างจริง
                <LenInput optional cm={spec.size.w} unit={unit} disabled={readOnly} onChange={(v) => update((s) => applyFrameSize({ ...s, size: { ...s.size, w: v } }))} className="mt-1" />
              </label>
              <p>สูงจากกรอบ = <b className="font-medium text-slate-800">{bg ? b(hCalc) : "ใส่รูปก่อน"}</b>{bg && !spec.size_auto.h && hCalc > 0 && <span className="text-amber-700"> · ตอนนี้ใช้ค่าที่พิมพ์เอง ({b(spec.size.h)})</span>}</p>
            </>
          )}
          {side === "side" && (
            <>
              <p className="leading-relaxed">ใส่รูปด้านข้าง แล้วลากกรอบให้ตรงขอบตัวกระเป๋า → ระบบคิด <b className="font-medium text-slate-800">หนา</b> จากสัดส่วนกรอบเทียบกับความสูง</p>
              <p>หนาจากกรอบ = <b className="font-medium text-slate-800">{!bg ? "ใส่รูปก่อน" : spec.size.h > 0 ? b(dCalc) : "ใส่ความสูงก่อน (จากด้านหน้า)"}</b>{bg && !spec.size_auto.d && dCalc > 0 && <span className="text-amber-700"> · ตอนนี้ใช้ค่าที่พิมพ์เอง ({b(spec.size.d)})</span>}</p>
            </>
          )}
          {side === "back" && <p className="leading-relaxed">ด้านหลังไม่เปลี่ยนขนาด — กรอบนี้ใช้วาดช่องด้านหลัง และวางโลโก้ขนาดจริงบนรูปหลัง</p>}

          {!readOnly && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button type="button" onClick={() => setPicking((p) => !p)} className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1"><Icon value="i:photo" />{bg ? "เปลี่ยนรูป" : "เลือกจากรูปที่มี"}</button>
              <label className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"><Icon value="i:upload" />อัปรูปใหม่
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
              </label>
              {bg && <button type="button" onClick={() => update((s) => setSideBg(s, side, null))} title="เอารูปออกจากขั้นนี้ (รูปยังอยู่ในสูตร · Ctrl+Z ย้อนได้)" className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"><Icon value="i:x" />เอารูปออก</button>}
            </div>
          )}
          {!readOnly && (
            <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12.5px] font-medium text-violet-800 inline-flex items-center gap-1"><Icon value="i:sparkles" />AI สร้างรูป{meta.label}</span>
                <span className="ml-auto"><AiModeSwitch ai={ai} apiLabel={`ให้ AI ทำ ≈ ฿${DL_SIDE_THB}`} /></span>
              </div>
              {!refKey ? <p className="text-[11.5px] text-slate-500">ใส่รูปด้านหน้าก่อน — AI ใช้รูปหน้าเป็นต้นแบบ</p>
                : ai.mode === "api" ? (
                  <>
                    <button type="button" onClick={() => void runAi()} disabled={!!aiBusy}
                      className="w-full h-8 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60 inline-flex items-center justify-center gap-1">
                      <Icon value={aiBusy === side ? "i:hourglass" : "i:sparkles"} />{aiBusy === side ? "กำลังสร้าง… (ราว 30–60 วิ)" : bg ? `สร้างรูป${meta.label}ใหม่` : `สร้างรูป${meta.label}`}
                    </button>
                    <p className="text-[11px] text-slate-500">ใช้รูปหน้าเป็นต้นแบบ · ประมาณ {DL_SIDE_THB} บาท/รูป · รูปเก่าไม่หาย (Ctrl+Z ย้อนได้ · รูป AI เก็บในแท็บรูป GPT)</p>
                  </>
                ) : aiOpen ? (
                  <AiPromptPanel ai={ai} prompt={prompt} images={[img(refKey, 1200)]} result="image" phone={phone} busy={busy}
                    onFiles={async (files) => { await upload(files, side); setAiOpen(false); }} />
                ) : (
                  <button type="button" onClick={() => setAiOpen(true)} className="w-full h-8 rounded-lg border border-violet-300 bg-white text-violet-700 hover:bg-violet-50 inline-flex items-center justify-center gap-1">
                    <Icon value="i:copy" />คัดลอก prompt + รูปหน้า ไปให้ ChatGPT (ฟรี)
                  </button>
                )}
            </div>
          )}
          {picking && !readOnly && (
            sources.length ? (
              <div className="grid grid-cols-4 gap-1.5">
                {sources.map((o, i) => (
                  <button key={`${o.key}-${i}`} type="button" onClick={() => void applyImage(o)} title={o.label}
                    className={`relative aspect-square rounded-md border overflow-hidden bg-slate-50 ${bg?.key === o.key ? "border-indigo-400 ring-2 ring-indigo-200" : "border-slate-200 hover:border-slate-400"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img(o.key, 300)} alt="" className="w-full h-full object-contain" loading="lazy" />
                    <span className="absolute bottom-0 inset-x-0 bg-white/85 text-[10px] text-slate-600 truncate px-1">{o.label}</span>
                  </button>
                ))}
              </div>
            ) : <p className="text-slate-400">ยังไม่มีรูปในสูตร — อัปรูปใหม่ได้เลย</p>
          )}
          {side !== "front" && !readOnly && <p className="text-[11px] text-slate-400">รูปที่ใส่ตรงนี้จะเพิ่มเป็น “มุม{meta.label}” ให้ปักจุดได้ด้วย</p>}
        </div>
      </div>
    </section>
  );
}
