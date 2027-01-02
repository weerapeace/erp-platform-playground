"use client";

/** 🔤 วาดตัวหนังสือในร่างสด ๆ ในเครื่อง + เก็บเป็นรูปจริงตอนส่ง — กติกาที่อยู่รูปเสมือน lib/studio-type-art.ts */
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { Lettering } from "@/lib/studio-lettering";
import { isTypeKey, putTypeUrl, typeKey, typeOf, typeUrl } from "@/lib/studio-type-art";
import { drawLettering, fitWidth, loadLetteringFonts, pngBlob } from "../lettering/lettering-render";
import { sendLettering } from "../lettering/use-letterings";
import type { Draft } from "./detail-parts";

const sizes = new Map<string, { width: number; height: number }>(), jobs = new Map<string, Promise<{ width: number; height: number }>>();
/** วาดไว้ใช้บนหน้าแก้ (เคยวาดแล้ว = ใช้รูปเดิม) · ฟอนต์โหลดไม่ครบ = error ไม่โชว์ฟอนต์ผิด */
export function drawType(key: string): Promise<{ width: number; height: number }> {
  const had = sizes.get(key); if (had && typeUrl(key)) return Promise.resolve(had);
  let p = jobs.get(key);
  if (!p) {
    p = (async () => {
      const d = typeOf(key), c = d && (await loadLetteringFonts(d)) ? drawLettering(d, 1200, 705) : null;
      if (!c) throw new Error(tr("โหลดฟอนต์หรือรูปไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่", "Couldn't load the fonts or picture. Check the connection and try again"));
      putTypeUrl(key, URL.createObjectURL(await pngBlob(c)));
      const z = { width: c.width, height: c.height }; sizes.set(key, z); return z;
    })();
    jobs.set(key, p); void p.then(() => jobs.delete(key), () => jobs.delete(key));
  }
  return p;
}
/** วาดทุกชุดที่ร่างใช้อยู่ (เปิดดราฟต์เก่า / ย้อนกลับ) · ค่าที่คืนเปลี่ยนเมื่อมีรูปใหม่ ใช้เป็น dep ให้ภาพวาดใหม่ */
export function useTypeArt(draft: Pick<Draft, "elements" | "lettering">): { version: number; failed: boolean; retry: () => void } {
  const keys = [...new Set([draft.lettering?.key ?? "", ...draft.elements.map((e) => e.key)].filter(isTypeKey))], sig = JSON.stringify(keys);
  const [version, bump] = useState(0), [failed, setFailed] = useState(false), [again, setAgain] = useState(0), list = useRef(keys); list.current = keys;
  useEffect(() => {
    let on = true; const need = list.current.filter((k) => !typeUrl(k));
    setFailed(false);
    if (need.length) void Promise.allSettled(need.map(drawType)).then((r) => { if (!on) return; setFailed(r.some((x) => x.status === "rejected")); bump((v) => v + 1); });
    return () => { on = false; };
  }, [sig, again]);
  return { version, failed, retry: () => setAgain((v) => v + 1) };
}

// ─── ตอนส่ง: คำในร่าง → ชุดตัวหนังสือจริง (มีชุดเดียวกันเก็บไว้แล้ว = ใช้ชุดนั้น) ───
const saved = new Map<string, Promise<Lettering>>();
function saveType(key: string): Promise<Lettering> {
  let p = saved.get(key);
  if (!p) {
    p = (async () => {
      const d = typeOf(key); if (!d) throw new Error(tr("อ่านตัวหนังสือชุดนี้ไม่ได้ ลบแล้ววางใหม่", "Couldn't read this lettering. Delete it and add it again"));
      const res = await apiFetch("/api/studio/letterings"), j = await res.json().catch(() => ({})) as { data?: Lettering[]; error?: string | null };
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดชุดตัวหนังสือไม่สำเร็จ ลองส่งใหม่", "Couldn't load the lettering sets. Please send again"));
      const had = j.data?.find((x) => x.kind === "typed" && typeKey(x) === key); if (had) return had;
      const c = (await loadLetteringFonts(d)) ? drawLettering(d) : null;
      if (!c) throw new Error(tr("โหลดฟอนต์ไม่สำเร็จ ลองส่งใหม่", "Couldn't load the fonts. Please send again"));
      return (await sendLettering<Lettering[]>("/api/studio/letterings", "POST", await pngBlob(fitWidth(c)), { kind: "typed", ...d, decor: d.decor ?? "" }))[0];
    })();
    saved.set(key, p); p.catch(() => saved.delete(key));
    // ชุดในคลังอาจถูกลบระหว่างที่เปิดหน้านี้ค้างไว้ → จำแค่ช่วงสั้น ๆ กันเก็บซ้ำตอนส่งหลายขนาด
    void p.then(() => setTimeout(() => saved.delete(key), 60_000), () => {});
  }
  return p;
}
/** ร่างที่ส่งได้: ที่อยู่รูปเสมือนทุกตัวกลายเป็นไฟล์จริง และยังจำคำไว้ให้แก้ต่อได้ */
export async function settleTypes(d: Draft): Promise<Draft> {
  const l = d.lettering, [lt, elements] = await Promise.all([
    l && isTypeKey(l.key) ? saveType(l.key) : null,
    Promise.all(d.elements.map(async (e) => { if (!isTypeKey(e.key)) return e; const x = await saveType(e.key); return { ...e, key: x.r2_key, type: e.key, ratio: x.width / Math.max(1, x.height) }; })),
  ]);
  return { ...d, elements, lettering: l && lt ? { ...l, id: lt.id, key: lt.r2_key, width: lt.width, height: lt.height, type: l.key } : l };
}
