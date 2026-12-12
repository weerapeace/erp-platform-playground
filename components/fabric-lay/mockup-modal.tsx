"use client";
/**
 * ✂️ ป๊อป "ภาพจำลอง" ของกระดานวาง (พนักงาน + ลูกค้า · โหมดลูกค้ารอบ 4) — ผ้าที่วางจริงแปะบนรูปกระเป๋าทุกด้านที่ตั้งพื้นที่ผ้าไว้
 *   วาดใหม่ทุกครั้งที่เปิด/สลับใบ/เปลี่ยนสีหรือตำแหน่ง (sig) · โหลด JPEG ได้ · ฟรี ไม่ใช้ AI
 *   ตั้งพื้นที่ผ้าได้ที่หน้าแบบตัด → รูปกระเป๋า → ปุ่ม "ภาพจำลอง" (mockup-editor)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState, LoadingState } from "@/components/state-views";
import type { LayBag } from "@/lib/fabric-lay";
import { downloadBlob } from "./summary-image";

export type MockPage = { label: string; canvas: HTMLCanvasElement; missing: string[]; /** ชิ้นที่เห็นในด้านนี้ (piece id) */ ids?: string[] };

export function MockupModal({ open, bags, start, sigOf, build, customer, onClose }: {
  open: boolean; bags: LayBag[]; start: number;
  /** ค่าที่ทำให้ภาพเปลี่ยน (ตำแหน่งชิ้น/สี) */ sigOf: (b: LayBag) => string;
  build: (b: LayBag) => Promise<MockPage[]>;
  customer?: boolean; onClose: () => void;
}) {
  const t = useT();
  const [idx, setIdx] = useState(start);
  const [angle, setAngle] = useState<string | null>(null);   // null = ทุกด้าน · มีหลายมุม = กดสลับดูทีละมุม (ใหญ่)
  const [pages, setPages] = useState<{ sig: string; list: { label: string; url: string; missing: string[] }[] } | "err" | null>(null);
  const buildRef = useRef(build); buildRef.current = build;
  useEffect(() => { if (open) setIdx(Math.max(0, Math.min(start, bags.length - 1))); }, [open, start, bags.length]);
  const bag = bags[idx] ?? null;
  const sig = bag ? `${bag.key}|${sigOf(bag)}` : "";
  useEffect(() => {
    if (!open || !bag) return;
    let ok = true;
    setPages(null);
    const tm = setTimeout(() => {
      void buildRef.current(bag).then((ps) => { if (ok) setPages({ sig, list: ps.map((p) => ({ label: p.label, url: p.canvas.toDataURL("image/jpeg", 0.9), missing: p.missing })) }); }, () => ok && setPages("err"));
    }, 150);
    return () => { ok = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);

  const save = async (url: string, label: string) => {
    const blob = await (await fetch(url)).blob();
    downloadBlob(blob, `${bag?.label ?? "bag"}-${label}.jpg`.replace(/[\\/:*?"<>|\s]+/g, "-"));
  };

  return (
    <ERPModal open={open} onClose={onClose} size="xl" defaultExpanded={customer ? false : undefined} title={`${t("ภาพจำลอง", "Mockup")}${bag ? ` · ${bag.label}` : ""}`}
      description={t("ผ้าที่วางจริงแปะบนรูปกระเป๋า (ภาพคร่าว ๆ ไม่ใช้ AI) — ขยับชิ้นบนผ้าแล้วเปิดดูใหม่ได้", "Your placed fabric on the real bag photo (quick preview, no AI) — move pieces on the fabric and reopen to update")}>
      {bags.length > 1 && (
        <div className="mb-3 flex gap-1 overflow-x-auto">
          {bags.map((b, i) => (
            <button key={b.key} type="button" onClick={() => setIdx(i)} aria-pressed={i === idx}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs ${i === idx ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600"}`}>
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: b.color }} /> {b.label}
            </button>
          ))}
        </div>
      )}
      {pages === "err" ? <EmptyState title={t("วาดภาพจำลองไม่สำเร็จ", "Couldn't draw the mockup")} hint={t("ลองปิดแล้วเปิดใหม่", "Close and try again")} />
        : pages === null ? <LoadingState />
        : pages.list.length === 0 ? <EmptyState title={t("แบบกระเป๋านี้ยังไม่ได้ตั้งภาพจำลอง", "This bag style has no mockup yet")} hint={customer ? t("ทักพนักงานทาง LINE ให้ตั้งให้ · ระหว่างนี้ใช้ “ให้ AI” ได้", "Ask our staff on LINE · meanwhile use “AI helper”") : t("ตั้งได้ที่หน้าแบบตัด → รูปกระเป๋า → ปุ่ม “ภาพจำลอง”", "Set it up on the pattern page → bag photo → “Mockup” button")} />
        : <>
          {pages.list.length > 1 && (
            <div className="mb-2 flex gap-1 overflow-x-auto">
              {[null, ...pages.list.map((p) => p.label)].map((a) => (
                <button key={a ?? "all"} type="button" onClick={() => setAngle(a)} aria-pressed={angle === a}
                  className={`h-8 shrink-0 rounded-lg border px-3 text-xs ${angle === a ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{a ?? t("ทุกด้าน", "All sides")}</button>
              ))}
            </div>
          )}
          <div className={`grid gap-3 ${angle ? "" : "sm:grid-cols-2"}`}>
            {pages.list.filter((p) => !angle || p.label === angle).map((p) => (
              <figure key={p.label} className="rounded-xl border border-slate-200 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={p.label} className="w-full rounded-lg bg-slate-50 object-contain" />
                <figcaption className="mt-1.5 flex items-center gap-2 text-xs">
                  <span className="flex-1 font-medium text-slate-700">{p.label}</span>
                  <button type="button" onClick={() => void save(p.url, p.label)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-slate-600 hover:bg-slate-50"><Icon value="i:download" size={14} /> JPEG</button>
                </figcaption>
                {p.missing.length > 0 && <p className="mt-1 text-[11px] text-amber-700">{t(`ยังไม่ได้วางบนผ้า: ${p.missing.join(", ")}`, `Not placed yet: ${p.missing.join(", ")}`)}</p>}
              </figure>
            ))}
          </div>
        </>}
    </ERPModal>
  );
}
