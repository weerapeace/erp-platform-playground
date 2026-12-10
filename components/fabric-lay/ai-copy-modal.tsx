"use client";
/**
 * ✂️ ป๊อป "ให้ AI" ของแผนวาง (เจ้าของขอ 2026-12-10) — แทนการโหลด JPEG ทีละไฟล์ + ปุ่มคำสั่งแยก
 *   สีที่ส่งให้ AI (หนัง PU / วัตถุดิบ · สีพื้น · อะไหล่ — BagColorSummary) · รูปทีละด้าน + ปุ่ม "คัดลอกรูป" (lib/image-clipboard)
 *   ปุ่ม "คัดลอกคำสั่ง" · "คัดลอกรูปถัดไป" · เลื่อนดูใบ 1/2/… · ยังโหลด JPEG ทั้งหมดได้เหมือนเดิม
 * ใช้ที่: components/fabric-lay/plan-editor (ปุ่ม "JPEG ให้ AI ทุกใบ" แถบบน · ปุ่ม "ให้ AI" แถบ ChatGPT)
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { canCopyImage, copyBlobToClipboard } from "@/lib/image-clipboard";
import type { LayBag } from "@/lib/fabric-lay";

type Page = { label: string; url: string; png: Blob };

export function AiCopyModal({ open, bags, start, build, promptOf, colors, sigOf, onDownload, onClose }: {
  open: boolean; bags: LayBag[]; start: number;
  /** ค่าที่ทำให้รูปเปลี่ยน (สี/อะไหล่/เพ้นท์) — เปลี่ยน = สร้างรูปใหม่ */ sigOf: (b: LayBag) => string;
  /** รูปให้ AI ของใบนี้ (1 รูปต่อ 1 ด้าน) */ build: (b: LayBag) => Promise<{ label: string; canvas: HTMLCanvasElement }[]>;
  promptOf: (b: LayBag) => { en: string; th: string };
  /** แถบสีที่ส่งให้ AI ของใบนี้ */ colors: (b: LayBag) => ReactNode;
  /** โหลด JPEG (ใบนี้ / ทุกใบ) แบบเดิม */ onDownload: (bags: LayBag[]) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [idx, setIdx] = useState(start);
  const [pages, setPages] = useState<Record<string, Page[] | string>>({});   // string = ข้อความผิดพลาด
  const [copied, setCopied] = useState<string | null>(null);
  const [next, setNext] = useState(0);   // รูปถัดไปที่จะคัดลอก
  const urls = useRef<string[]>([]);
  const canImg = typeof window !== "undefined" && canCopyImage();

  useEffect(() => { if (open) { setIdx(Math.max(0, Math.min(start, bags.length - 1))); setNext(0); } }, [open, start, bags.length]);
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = []; }, []);
  // ปิดป๊อป = ล้างรูปที่สร้างไว้ (แผนเปลี่ยน รูปต้องสร้างใหม่)
  const started = useRef(new Set<string>());
  useEffect(() => { if (!open) { urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = []; started.current.clear(); setPages({}); } }, [open]);
  const buildRef = useRef(build); buildRef.current = build;   // หน้าแม่วาดใหม่บ่อย — ไม่ให้เริ่มสร้างรูปซ้ำ

  const bag = bags[idx] ?? null;
  const pk = bag ? `${bag.key}|${sigOf(bag)}` : null;   // แก้สี = คีย์ใหม่ = สร้างรูปใหม่
  const cur = pk ? pages[pk] : undefined;
  useEffect(() => {
    const b = bags.find((x) => pk?.startsWith(`${x.key}|`));
    if (!open || !b || !pk || started.current.has(pk)) return;
    const k = pk;
    const t = setTimeout(() => { started.current.add(k); void run(); }, pages[k] === undefined && started.current.size ? 400 : 0);
    const run = async () => {
      try {
        const ps = await buildRef.current(b);
        const out: Page[] = [];
        for (const p of ps) {
          const png = await new Promise<Blob>((res, rej) => p.canvas.toBlob((b) => (b ? res(b) : rej(new Error("สร้างรูปไม่สำเร็จ"))), "image/png"));
          const url = URL.createObjectURL(png); urls.current.push(url);
          out.push({ label: p.label, url, png });
        }
        if (started.current.has(k)) setPages((m) => ({ ...m, [k]: out }));
      } catch (e) { if (started.current.has(k)) setPages((m) => ({ ...m, [k]: e instanceof Error ? e.message : "สร้างรูปไม่สำเร็จ" })); }
    };
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pk]);
  useEffect(() => setNext(0), [idx]);

  const flash = (k: string) => { setCopied(k); setTimeout(() => setCopied((c) => (c === k ? null : c)), 1500); };
  const copyImg = async (p: Page, i: number) => {
    try { await copyBlobToClipboard(p.png); flash(`img${i}`); setNext(i + 1); toast.success(`คัดลอกรูป ${p.label} แล้ว — ไปวางใน ChatGPT (Ctrl+V)`); }
    catch { toast.error("คัดลอกรูปไม่ได้ — เบราว์เซอร์ไม่อนุญาต ลองกดโหลด JPEG แทน"); }
  };
  const copyPrompt = async () => {
    if (!bag) return;
    const pr = promptOf(bag);
    try { await navigator.clipboard.writeText(`${pr.en}\n\n(ไทย) ${pr.th}`); flash("prompt"); toast.success("คัดลอกคำสั่งแล้ว — วางใน ChatGPT ต่อจากรูป"); }
    catch { toast.error("คัดลอกไม่ได้ — เบราว์เซอร์ไม่อนุญาต"); }
  };
  const list = Array.isArray(cur) ? cur : [];
  const pr = bag ? promptOf(bag) : null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm";

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={bag ? `ให้ AI · ${bag.label}` : "ให้ AI"}
      description="คัดลอกรูป → วางใน ChatGPT (Ctrl+V) → คัดลอกคำสั่ง → วาง → ส่ง · ได้รูปแล้ววางกลับในช่อง “รูปที่ GPT สร้าง”">
      {!bag ? <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีกระเป๋าในแผน</p> : (
        <div className="space-y-3 text-sm">
          {bags.length > 1 && (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} aria-label="ใบก่อนหน้า" className="h-8 w-8 rounded-lg border border-slate-200 disabled:opacity-40"><Icon name="chevron-left" /></button>
              <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
                {bags.map((b, i) => (
                  <button key={b.key} type="button" onClick={() => setIdx(i)} aria-pressed={i === idx}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs ${i === idx ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600"}`}>
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: b.color }} /> {b.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setIdx((i) => Math.min(bags.length - 1, i + 1))} disabled={idx === bags.length - 1} aria-label="ใบถัดไป" className="h-8 w-8 rounded-lg border border-slate-200 disabled:opacity-40"><Icon name="chevron-right" /></button>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="mb-1 text-xs font-medium text-slate-600">สีที่ส่งให้ AI</div>
            {colors(bag)}<p className="mt-1 text-[11px] text-slate-400">ชิ้นที่ไม่อยู่ในรายการนี้ = ตัดจากผ้าลาย</p>
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-slate-600">รูปให้ AI ({list.length || "…"} รูป · 1 รูปต่อ 1 ด้าน)</div>
            {typeof cur === "string" ? <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{cur}</p>
              : cur === undefined ? <p className="py-6 text-center text-sm text-slate-500">กำลังสร้างรูป…</p> : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {list.map((p, i) => (
                  <div key={p.url} className={`rounded-lg border p-1.5 ${i === next ? "border-indigo-300" : "border-slate-200"}`}>
                    <a href={p.url} target="_blank" rel="noreferrer" title="ดูรูปใหญ่">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.label} className="h-28 w-full rounded bg-white object-contain" />
                    </a>
                    <div className="mt-1 truncate text-center text-xs text-slate-600">{i + 1}. {p.label}</div>
                    {canImg && (
                      <button type="button" onClick={() => void copyImg(p, i)} className={`mt-1 w-full ${btn} justify-center ${copied === `img${i}` ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                        <Icon value={copied === `img${i}` ? "i:check" : "i:copy"} size={16} /> {copied === `img${i}` ? "คัดลอกแล้ว" : "คัดลอกรูป"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!canImg && <p className="mt-1 text-xs text-amber-700">เบราว์เซอร์นี้คัดลอกรูปไม่ได้ — กดโหลด JPEG แล้วแนบไฟล์แทน</p>}
          </div>

          {pr && (
            <div>
              <div className="mb-1 text-xs font-medium text-slate-600">คำสั่ง</div>
              <div className="max-h-24 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-700">{pr.en}</div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyPrompt()} className={`${btn} ${copied === "prompt" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"}`}>
              <Icon value={copied === "prompt" ? "i:check" : "i:clipboard-text"} size={16} /> {copied === "prompt" ? "คัดลอกแล้ว" : "คัดลอกคำสั่ง"}
            </button>
            {canImg && list.length > 1 && next < list.length && (
              <button type="button" onClick={() => void copyImg(list[next], next)} className={`${btn} border-slate-300 bg-white hover:bg-slate-50`}><Icon value="i:copy" size={16} /> คัดลอกรูปถัดไป ({next + 1}/{list.length})</button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={() => onDownload([bag])} className={`${btn} border-slate-300 bg-white hover:bg-slate-50`}><Icon value="i:download" size={16} /> โหลด JPEG ใบนี้</button>
            {bags.length > 1 && <button type="button" onClick={() => onDownload(bags)} className={`${btn} border-slate-300 bg-white hover:bg-slate-50`}><Icon value="i:download" size={16} /> โหลดทุกใบ</button>}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
