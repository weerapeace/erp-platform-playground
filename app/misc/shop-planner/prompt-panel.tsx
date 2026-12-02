"use client";

/**
 * 🛋️ แอปจัดร้าน — แท็บ "ให้ AI ทำภาพ" (เจ้าของเลือก 2026-12-02: วางกระเป๋า = ทั้ง 2 แบบ · ในแอปตามขนาดจริง + prompt ให้ AI)
 *   เลือกชั้นที่จัดกระเป๋าแล้ว (หรือทั้งร้าน) → ได้ข้อความสั่ง AI ภาษาอังกฤษ (ขนาดชั้น + ตำแหน่ง/ขนาดกระเป๋าทุกใบ) + คำแปลไทย
 *   + รายการรูปสินค้าตามลำดับเลข # ให้โหลดไปแนบใน ChatGPT / Gemini · ข้อความสร้างจาก lib/shop-planner (shelfPrompt · roomPrompt)
 */
import { useEffect, useMemo, useState } from "react";
import { useFileRefUrls } from "@/components/file-ref";
import { planSvg } from "@/lib/shop-planner-print";
import { renderItemView } from "./plan-3d";
import { svgToPngBlob } from "./plan-export";
import { Icon } from "@/components/icon";
import { CopyButton } from "@/components/copy-button";
import { r2ImageUrl } from "@/lib/r2-image";
import { goodsSummary, PROMPT_ANGLES, roomPrompt, shelfPrompt, type PlanData, type PromptAngle } from "@/lib/shop-planner";

const inputCls = "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm focus:border-indigo-400 focus:outline-none";

export function PromptPanel({ data, onOpenGoods }: { data: PlanData; onOpenGoods: (id: string) => void }) {
  const shelves = data.items.filter((it) => it.goods?.length);
  const [target, setTarget] = useState<string>(() => shelves[0]?.id ?? "room");
  const [brand, setBrand] = useState("");
  const [style, setStyle] = useState("");
  const [angles, setAngles] = useState<PromptAngle[]>(["eye"]);
  const item = data.items.find((i) => i.id === target && i.goods?.length) ?? null;
  const toggleAngle = (a: PromptAngle) => setAngles((cur) => (cur.includes(a) ? (cur.length > 1 ? cur.filter((x) => x !== a) : cur) : PROMPT_ANGLES.map((x) => x.key).filter((k) => k === a || cur.includes(k))));
  // ภาพอ้างอิงแนบท้าย (เจ้าของขอ 2026-12-02 "ต้องแนบรูป 3D ของชั้นด้วย จะได้ออกมาเหมือน")
  //   ชั้น = ภาพ 3D ของชั้นจริง (โมเดลที่อัป/ทรงในคลัง) ตามมุม · ทั้งร้าน = ผังมองจากบน
  const viewOf = (a: PromptAngle): "front" | "back" | "left" | "right" | "34" => (a === "back" || a === "left" || a === "right" ? a : a === "front" || a === "eye" ? "front" : "34");
  const modelUrls = useFileRefUrls(item?.model ? [item.model.ref] : []);
  const modelUrl = item?.model ? modelUrls[item.model.ref] ?? null : null;
  const [fixImgs, setFixImgs] = useState<Record<string, string | null>>({});
  const viewsKey = JSON.stringify([item?.id, item?.w, item?.d, item?.h, item?.color, item?.levels, item?.modelColor, modelUrl, [...new Set(angles.map(viewOf))], item ? null : data]);
  useEffect(() => {
    let alive = true;
    setFixImgs({});
    (async () => {
      if (!item) {
        const blob = await svgToPngBlob(planSvg(data, { widthPx: 1600 })).catch(() => null);
        if (!blob || !alive) return;
        const url = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(blob); });
        if (alive) setFixImgs({ plan: url });
        return;
      }
      if (item.model && !modelUrl) return;
      const { goods: _g, ...bare } = item; void _g;
      for (const v of [...new Set(angles.map(viewOf))]) {
        const u = await renderItemView(bare, v, modelUrl, 900).catch(() => null);
        if (!alive) return;
        setFixImgs((p) => ({ ...p, [v]: u }));
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewsKey]);
  const FIX_EN = (a: PromptAngle) => item
    ? `The LAST attached image is a 3D render of this exact fixture${viewOf(a) === "34" ? " (three-quarter view)" : ` (${viewOf(a)} view)`} — copy its shape, structure, number of shelves, proportions and colour exactly; only make it photorealistic.`
    : "The LAST attached image is the floor plan seen from above (each grid square = 1 m) — keep this exact layout, sizes and positions.";
  const out = useMemo(() => {
    const per = angles.map((angle) => {
      const label = PROMPT_ANGLES.find((x) => x.key === angle)?.label ?? angle;
      if (item) { const r = shelfPrompt(item, { brand, style, angle }); return { angle, label, en: `${r.en}\n${FIX_EN(angle)}`, th: `${r.th}\nแนบภาพ 3D ของชั้น (มุมนี้) เป็นรูปสุดท้าย — ให้ AI ลอกทรง/จำนวนชั้น/สัดส่วน/สีตามภาพ` }; }
      return { angle, label, en: `${roomPrompt(data, { brand, style, angle })}\n${FIX_EN(angle)}`, th: `ภาพทั้งร้าน มุม${label} — ขนาดห้อง ประตู/หน้าต่าง และเฟอร์นิเจอร์ทุกชิ้นตามตำแหน่งจริงในผัง · แนบผังมองจากบนเป็นรูปสุดท้าย` };
    });
    const refs = item ? shelfPrompt(item, { brand, style }).refs : goodsSummary(data).slice(0, 10).map((g) => ({ code: g.code, name: g.name, img: g.img }));
    return { per, refs, all: per.map((p) => `=== ${p.label} ===\n${p.en}`).join("\n\n") };
  }, [item, data, brand, style, angles]);

  return (
    <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="space-y-2">
        <label className="block text-[11px] text-slate-500">ทำภาพของ
          <select className={`${inputCls} mt-0.5`} value={item ? item.id : "room"} onChange={(e) => setTarget(e.target.value)}>
            <option value="room">ทั้งร้าน (มุมกว้าง)</option>
            {shelves.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.goods!.length} ใบ</option>)}
          </select>
        </label>
        {!shelves.length && <div className="rounded-md bg-violet-50 px-2 py-1.5 text-[11px] leading-relaxed text-violet-800">ยังไม่มีชั้นที่จัดกระเป๋า — เลือกชั้นวาง/โต๊ะในผัง แล้วกด "จัดกระเป๋าบนชั้น" จะได้ prompt ที่บอกตำแหน่งกระเป๋าทุกใบ</div>}
        <label className="block text-[11px] text-slate-500">ชื่อแบรนด์ (ไม่ใส่ก็ได้)
          <input className={`${inputCls} mt-0.5`} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="เช่น LOUIS" maxLength={60} />
        </label>
        <label className="block text-[11px] text-slate-500">สไตล์ร้าน (ภาษาอังกฤษ)
          <input className={`${inputCls} mt-0.5`} value={style} onChange={(e) => setStyle(e.target.value)} placeholder="clean modern boutique, warm soft lighting" maxLength={160} />
        </label>
        {item && <button type="button" onClick={() => onOpenGoods(item.id)} className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50">แก้การจัดกระเป๋าชั้นนี้</button>}
        <ol className="list-decimal space-y-0.5 rounded-md bg-slate-50 py-2 pl-6 pr-2 text-[11px] leading-relaxed text-slate-600">
          <li>กดเปิดรูปสินค้าด้านล่างทีละรูป แล้วบันทึกลงเครื่อง (เรียงตามเลข #)</li>
          <li>เปิด ChatGPT (หรือ Gemini) แนบรูปตามลำดับ #1, #2, … แล้วแนบ{item ? "ภาพ 3D ของชั้น" : "ผังมองจากบน"}เป็นรูปสุดท้าย</li>
          <li>คัดลอกข้อความภาษาอังกฤษไปวาง แล้วส่ง</li>
          <li>ได้ภาพแล้วขนาดเพี้ยน ให้พิมพ์ต่อว่า &quot;keep the real sizes from my message&quot;</li>
        </ol>
      </div>

      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium">มุมกล้อง</span>
          {PROMPT_ANGLES.map((a) => (
            <button key={a.key} type="button" onClick={() => toggleAngle(a.key)} className={`rounded-md border px-2 py-0.5 text-xs ${angles.includes(a.key) ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{a.label}</button>
          ))}
          <button type="button" onClick={() => setAngles(PROMPT_ANGLES.map((a) => a.key))} className="rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs text-violet-700 hover:bg-violet-100">ทุกมุม</button>
          {out.per.length > 1 && <span className="ml-auto"><CopyButton value={out.all} label={`คัดลอกทั้ง ${out.per.length} มุม`} /></span>}
        </div>
        {out.per.map((p) => (
          <div key={p.angle} className="space-y-1 rounded-md border border-slate-200 p-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">มุม{p.label}</span>
              <span className="flex-1" />
              <CopyButton value={p.en} label="คัดลอก" />
            </div>
            <textarea readOnly value={p.en} rows={out.per.length > 1 ? 4 : 8} className="w-full resize-y rounded-md border border-slate-200 bg-slate-50 p-2 font-mono text-xs leading-relaxed" />
            <details className="text-xs text-slate-600">
              <summary className="cursor-pointer select-none">แปลไทย (อ่านเข้าใจว่าสั่งอะไร)</summary>
              <pre className="mt-1.5 whitespace-pre-wrap font-sans leading-relaxed">{p.th}</pre>
            </details>
          </div>
        ))}
        {out.per.length > 1 && <div className="rounded-md bg-violet-50 px-2 py-1.5 text-[11px] leading-relaxed text-violet-800">ทำทีละมุมในแชตเดียวกันของ ChatGPT (แนบรูปครั้งแรกครั้งเดียว) แล้วพิมพ์ต่อว่า &quot;same shop, same products, now this angle:&quot; ตามด้วยข้อความมุมถัดไป — ภาพจะเป็นร้านเดียวกันทุกมุม</div>}
        <div>
          <div className="mb-1 text-sm font-medium">{item ? "ภาพ 3D ของชั้น (แนบเป็นรูปสุดท้าย)" : "ผังมองจากบน (แนบเป็นรูปสุดท้าย)"}</div>
          <div className="flex flex-wrap gap-2">
            {(item ? [...new Set(angles.map(viewOf))] : ["plan"]).map((v) => {
              const src = fixImgs[v];
              const name = v === "plan" ? "ผังมองจากบน" : v === "34" ? "มุมเฉียง" : v === "front" ? "ด้านหน้า" : v === "back" ? "ด้านหลัง" : v === "left" ? "ด้านซ้าย" : "ด้านขวา";
              return (
                <div key={v} className="w-32 rounded-md border border-violet-200 bg-violet-50/40 p-1 text-center">
                  {src ? <img src={src} alt={name} className="h-24 w-full rounded bg-white object-contain" /> : <div className="flex h-24 items-center justify-center rounded bg-white text-[10px] text-slate-400">กำลังทำภาพ…</div>}
                  <div className="mt-0.5 truncate text-[11px]">{name}</div>
                  {src && <a href={src} download={`${item?.name ?? "ผังร้าน"}-${name}.png`} className="mt-0.5 flex items-center justify-center gap-0.5 text-[10px] text-indigo-600 hover:underline"><Icon value="i:download" /> ดาวน์โหลด</a>}
                </div>
              );
            })}
          </div>
        </div>
        {out.refs.length > 0 && (
          <div>
            <div className="mb-1 text-sm font-medium">รูปที่ต้องแนบ (ตามลำดับ)</div>
            <div className="flex flex-wrap gap-2">
              {out.refs.map((r, i) => {
                const full = r.img ? r2ImageUrl(r.img) : null;
                return (
                  <div key={`${r.code}-${i}`} className="w-24 rounded-md border border-slate-200 p-1 text-center">
                    <div className="relative">
                      {r.img ? <img src={r2ImageUrl(r.img, 160) ?? ""} alt={r.code} className="h-20 w-full rounded object-contain" /> : <div className="flex h-20 items-center justify-center rounded bg-slate-50 text-[10px] text-slate-400">ไม่มีรูป</div>}
                      <span className="absolute left-0.5 top-0.5 rounded bg-violet-600 px-1 text-[10px] font-medium text-white">#{i + 1}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px]" title={r.name}>{r.code || r.name}</div>
                    {full && <a href={full} target="_blank" rel="noreferrer" download={`${i + 1}-${r.code || "bag"}`} className="mt-0.5 flex items-center justify-center gap-0.5 text-[10px] text-indigo-600 hover:underline"><Icon value="i:download" /> รูปเต็ม</a>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
