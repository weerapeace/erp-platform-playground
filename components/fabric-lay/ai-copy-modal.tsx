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
import { useT } from "@/components/i18n";
import { imgUrl } from "./shared";

const CHATGPT_URL = "https://chatgpt.com/";

type Page = { label: string; url: string; png: Blob };

export function AiCopyModal({ open, bags, start, build, promptOf, colors, sigOf, onDownload, onClose, guide, gen }: {
  /** โหมดลูกค้า: เช็กลิสต์ทีละขั้นไป ChatGPT (ติ๊กให้เองเมื่อคัดลอกแล้ว) */ guide?: boolean;
  /** โหมดลูกค้า รอบ 3: สร้างรูปในเว็บ · left null = กำลังเช็ก · run คืน key รูปที่ได้ (null = ไม่สำเร็จ) */
  gen?: { left: number | null; reason: string | null; run: (b: LayBag, pngs: Blob[], prompt: string) => Promise<string | null> };
  open: boolean; bags: LayBag[]; start: number;
  /** ค่าที่ทำให้รูปเปลี่ยน (สี/อะไหล่/เพ้นท์) — เปลี่ยน = สร้างรูปใหม่ */ sigOf: (b: LayBag) => string;
  /** รูปให้ AI ของใบนี้ (1 รูปต่อ 1 ด้าน) */ build: (b: LayBag) => Promise<{ label: string; canvas: HTMLCanvasElement }[]>;
  promptOf: (b: LayBag) => { en: string; th: string };
  /** แถบสีที่ส่งให้ AI ของใบนี้ */ colors: (b: LayBag) => ReactNode;
  /** โหลด JPEG (ใบนี้ / ทุกใบ) แบบเดิม */ onDownload: (bags: LayBag[]) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const [done, setDone] = useState<Record<string, { imgs: number[]; prompt?: boolean; gpt?: boolean }>>({});   // เช็กลิสต์ต่อใบ
  const mark = (k: string, p: { img?: number; prompt?: boolean; gpt?: boolean }) => setDone((m) => { const c = m[k] ?? { imgs: [] }; return { ...m, [k]: { imgs: p.img === undefined || c.imgs.includes(p.img) ? c.imgs : [...c.imgs, p.img], prompt: c.prompt || p.prompt, gpt: c.gpt || p.gpt } }; });
  const [idx, setIdx] = useState(start);
  const [genBusy, setGenBusy] = useState(false);
  const [genImg, setGenImg] = useState<Record<string, string>>({});   // รูปล่าสุดที่สร้างในเว็บ ต่อใบ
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
    try { await copyBlobToClipboard(p.png); flash(`img${i}`); setNext(i + 1); if (bag) mark(bag.key, { img: i }); toast.success(t(`คัดลอกรูป ${p.label} แล้ว — ไปวางใน ChatGPT (Ctrl+V)`, `Copied ${p.label} — paste it in ChatGPT (Ctrl+V)`)); }
    catch { toast.error(t("คัดลอกรูปไม่ได้ — เบราว์เซอร์ไม่อนุญาต ลองกดโหลด JPEG แทน", "Can't copy the image here — download the JPEG instead")); }
  };
  const copyPrompt = async () => {
    if (!bag) return;
    const pr = promptOf(bag);
    try { await navigator.clipboard.writeText(`${pr.en}\n\n(ไทย) ${pr.th}`); flash("prompt"); mark(bag.key, { prompt: true }); toast.success(t("คัดลอกคำสั่งแล้ว — วางใน ChatGPT ต่อจากรูป", "Prompt copied — paste it in ChatGPT after the images")); }
    catch { toast.error(t("คัดลอกไม่ได้ — เบราว์เซอร์ไม่อนุญาต", "Copy blocked by the browser")); }
  };
  const list = Array.isArray(cur) ? cur : [];
  const pr = bag ? promptOf(bag) : null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm";

  return (
    <ERPModal open={open} onClose={onClose} size="lg" defaultExpanded={guide ? false : undefined} title={bag ? `${t("ให้ AI", "AI helper")} · ${bag.label}` : t("ให้ AI", "AI helper")}
      description={t("คัดลอกรูป → วางใน ChatGPT (Ctrl+V) → คัดลอกคำสั่ง → วาง → ส่ง · ได้รูปแล้ววางกลับในช่อง “รูปที่ GPT สร้าง”", "Copy images → paste in ChatGPT (Ctrl+V) → copy the prompt → paste → send · then bring the result back to “GPT images”")}>
      {!bag ? <p className="py-6 text-center text-sm text-slate-500">{t("ยังไม่มีกระเป๋าในแผน", "No bags in this plan yet")}</p> : (
        <div className="space-y-3 text-sm">
          {bags.length > 1 && (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} aria-label={t("ใบก่อนหน้า", "Previous bag")} className="h-8 w-8 rounded-lg border border-slate-200 disabled:opacity-40"><Icon name="chevron-left" /></button>
              <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
                {bags.map((b, i) => (
                  <button key={b.key} type="button" onClick={() => setIdx(i)} aria-pressed={i === idx}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs ${i === idx ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600"}`}>
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: b.color }} /> {b.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setIdx((i) => Math.min(bags.length - 1, i + 1))} disabled={idx === bags.length - 1} aria-label={t("ใบถัดไป", "Next bag")} className="h-8 w-8 rounded-lg border border-slate-200 disabled:opacity-40"><Icon name="chevron-right" /></button>
            </div>
          )}

          {gen && (() => {
            const ready = Array.isArray(cur) && cur.length > 0 && !!pr;
            const why = gen.reason === "daily" ? t("วันนี้ครบเพดานแล้ว ลองพรุ่งนี้", "Daily limit reached — try tomorrow")
              : gen.reason === "link" ? t("ใช้ครบโควตาแล้ว ทักพนักงานเพื่อขอเพิ่ม", "Quota used up — ask our staff for more")
              : gen.reason === "off" ? t("ตอนนี้ปิดอยู่ — ใช้ ChatGPT ตามขั้นตอนด้านล่าง", "Not available now — use ChatGPT below") : null;
            const run = async () => {
              if (!ready || !Array.isArray(cur) || !pr || genBusy) return;
              setGenBusy(true);
              try { const k = await gen.run(bag, cur.map((p) => p.png), pr.en); if (k) setGenImg((m) => ({ ...m, [bag.key]: k })); }
              finally { setGenBusy(false); }
            };
            const shown = genImg[bag.key];
            return (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Icon value="i:sparkles" size={18} className="text-indigo-600" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-indigo-900">{t("สร้างรูปกระเป๋าในเว็บเลย", "Create the bag image right here")}</div>
                    <div className="text-[11px] text-indigo-800/80">{gen.left === null ? t("กำลังเช็กโควตา…", "Checking quota…") : gen.left > 0 ? t(`เหลือ ${gen.left} รูป · ใช้เวลาประมาณ 1 นาที`, `${gen.left} left · takes about a minute`) : why}</div>
                  </div>
                  <button type="button" onClick={() => void run()} disabled={!ready || genBusy || !gen.left}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">
                    <Icon value={genBusy ? "i:loader-2" : "i:sparkles"} size={16} className={genBusy ? "animate-spin" : ""} /> {genBusy ? t("กำลังสร้าง…", "Creating…") : t("สร้างรูป", "Create image")}
                  </button>
                </div>
                {shown && (
                  <a href={imgUrl(shown) ?? "#"} target="_blank" rel="noreferrer" className="mt-2 block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imgUrl(shown, 600) ?? ""} alt={t("รูปที่ AI สร้าง", "AI image")} className="mx-auto max-h-64 rounded-lg bg-white object-contain" />
                  </a>
                )}
                {!!gen.left && <p className="mt-1 text-[11px] text-slate-500">{t("ไม่ถูกใจ? ปรับสี/ตำแหน่งแล้วสร้างใหม่ได้ · กดดาวที่รูปเพื่อเลือกรูปที่ชอบ", "Not right? Adjust colours or layout and create again · star the one you like")}</p>}
              </div>
            );
          })()}

          {guide && (() => {
            const d = done[bag.key] ?? { imgs: [] };
            const imgOk = list.length > 0 && d.imgs.length >= list.length;
            const steps: { ok: boolean; th: string; en: string; act?: React.ReactNode }[] = [
              { ok: !!d.gpt, th: "เปิด ChatGPT (แท็บใหม่) แล้วเริ่มแชตใหม่", en: "Open ChatGPT in a new tab and start a new chat",
                act: <a href={CHATGPT_URL} target="_blank" rel="noreferrer" onClick={() => mark(bag.key, { gpt: true })} className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-2 text-xs font-medium text-white hover:bg-emerald-700"><Icon value="i:external-link" size={14} /> {t("เปิด ChatGPT", "Open ChatGPT")}</a> },
              { ok: imgOk, th: `คัดลอกรูปทีละรูป แล้ววางในแชต (${d.imgs.length}/${list.length || "…"})`, en: `Copy each image and paste it into the chat (${d.imgs.length}/${list.length || "…"})` },
              { ok: !!d.prompt, th: "คัดลอกคำสั่ง แล้ววางต่อท้ายรูป → กดส่ง", en: "Copy the prompt, paste it after the images → send" },
              { ok: false, th: "ได้รูปแล้ว กดค้างที่รูป → บันทึกรูป แล้วอัปกลับในช่อง “รูปที่ GPT สร้าง” ของใบนี้", en: "When the image is ready, save it and upload it back to this bag's “GPT images”" },
            ];
            return (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2">
                <div className="mb-1 text-xs font-semibold text-emerald-800">{gen ? t("หรือใช้ ChatGPT ของคุณเอง (ไม่เสียโควตา) — ทำตามนี้ทีละข้อ", "Or use your own ChatGPT (no quota) — follow these steps") : t("ทำตามนี้ทีละข้อ", "Follow these steps")}</div>
                <ol className="space-y-1">
                  {steps.map((st, i) => (
                    <li key={i} className="flex items-center gap-2 text-xs">
                      <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${st.ok ? "bg-emerald-600 text-white" : "bg-white text-slate-500 ring-1 ring-slate-300"}`}>{st.ok ? <Icon value="i:check" size={12} /> : i + 1}</span>
                      <span className={`flex-1 ${st.ok ? "text-slate-400 line-through" : "text-slate-700"}`}>{t(st.th, st.en)}</span>
                      {st.act}
                    </li>
                  ))}
                </ol>
                <p className="mt-1.5 text-[11px] text-slate-500">{t("ChatGPT แจ้งว่าใช้ครบโควตา/สร้างรูปไม่ได้? รอสักพักแล้วลองใหม่ หรือทักพนักงานทาง LINE", "ChatGPT says you hit the limit? Wait a while and try again, or message our staff on LINE")}</p>
              </div>
            );
          })()}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="mb-1 text-xs font-medium text-slate-600">{t("สีที่ส่งให้ AI", "Colours sent to the AI")}</div>
            {colors(bag)}<p className="mt-1 text-[11px] text-slate-400">{t("ชิ้นที่ไม่อยู่ในรายการนี้ = ตัดจากผ้าลาย", "Pieces not listed here are cut from the patterned fabric")}</p>
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-slate-600">{t(`รูปให้ AI (${list.length || "…"} รูป · 1 รูปต่อ 1 ด้าน)`, `Images for the AI (${list.length || "…"} · one per side)`)}</div>
            {typeof cur === "string" ? <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{cur}</p>
              : cur === undefined ? <p className="py-6 text-center text-sm text-slate-500">{t("กำลังสร้างรูป…", "Creating images…")}</p> : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {list.map((p, i) => (
                  <div key={p.url} className={`rounded-lg border p-1.5 ${i === next ? "border-indigo-300" : "border-slate-200"}`}>
                    <a href={p.url} target="_blank" rel="noreferrer" title={t("ดูรูปใหญ่", "View large")}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.label} className="h-28 w-full rounded bg-white object-contain" />
                    </a>
                    <div className="mt-1 truncate text-center text-xs text-slate-600">{i + 1}. {p.label}</div>
                    {canImg && (
                      <button type="button" onClick={() => void copyImg(p, i)} className={`mt-1 w-full ${btn} justify-center ${copied === `img${i}` ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                        <Icon value={copied === `img${i}` ? "i:check" : "i:copy"} size={16} /> {copied === `img${i}` ? t("คัดลอกแล้ว", "Copied") : t("คัดลอกรูป", "Copy image")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!canImg && <p className="mt-1 text-xs text-amber-700">{t("เบราว์เซอร์นี้คัดลอกรูปไม่ได้ — กดโหลด JPEG แล้วแนบไฟล์แทน", "This browser can't copy images — download the JPEG and attach it instead")}</p>}
          </div>

          {pr && (
            <div>
              <div className="mb-1 text-xs font-medium text-slate-600">{t("คำสั่ง", "Prompt")}</div>
              <div className="max-h-24 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-700">{pr.en}</div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyPrompt()} className={`${btn} ${copied === "prompt" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"}`}>
              <Icon value={copied === "prompt" ? "i:check" : "i:clipboard-text"} size={16} /> {copied === "prompt" ? t("คัดลอกแล้ว", "Copied") : t("คัดลอกคำสั่ง", "Copy prompt")}
            </button>
            {canImg && list.length > 1 && next < list.length && (
              <button type="button" onClick={() => void copyImg(list[next], next)} className={`${btn} border-slate-300 bg-white hover:bg-slate-50`}><Icon value="i:copy" size={16} /> {t("คัดลอกรูปถัดไป", "Copy next image")} ({next + 1}/{list.length})</button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={() => onDownload([bag])} className={`${btn} border-slate-300 bg-white hover:bg-slate-50`}><Icon value="i:download" size={16} /> {t("โหลด JPEG ใบนี้", "Download this bag")}</button>
            {bags.length > 1 && <button type="button" onClick={() => onDownload(bags)} className={`${btn} border-slate-300 bg-white hover:bg-slate-50`}><Icon value="i:download" size={16} /> {t("โหลดทุกใบ", "Download all")}</button>}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
