"use client";
/**
 * ✂️ หน้าใส่รหัสของลูกค้า /lay/<slug> (+ รหัสหมดอายุ · ลิงก์ปิด · ไม่พบลิงก์) — เจ้าของเลือก 2026-12-22
 *   สุ่มทุกครั้งที่เปิด: แบบหน้า (row ราวผ้าพลิ้ว / curtain ม่านผ้าเต็มจอ) + ผ้าของร้าน (เซิร์ฟเวอร์สุ่มส่งมาใน info.gate)
 *   ใส่รหัสถูก → ผ้าม้วนเก็บ ~1 วิ แล้วเข้าอัลบั้ม · เครื่องช้า/ปิดภาพเคลื่อนไหว/ไม่มี WebGL2 → รูปนิ่ง
 *   ?look=row|curtain = เจาะแบบไว้ดูตัวอย่าง · แบบหน้า/ผ้าที่ซ่อนตั้งที่แท็บลิงก์ลูกค้า → "ตั้งค่าหน้าใส่รหัส"
 *   GatePreview = ตัวอย่างในหลังบ้าน (กด/ส่งรหัสไม่ได้ ไม่จำแบบ)
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { LangToggle, useT } from "@/components/i18n";
import { CODE_LEN, pickLook, type GateFabric, type GateLook, type GateSettings } from "@/lib/fabric-lay-customer";
import { getLang } from "@/lib/lang";
import { layErrorText } from "@/lib/fabric-lay-errors";
import { imgUrl } from "./shared";

const ClothStage = dynamic(() => import("./cloth-stage"), { ssr: false });
export type OutInfo = { state: "off" | "expired" | "login"; label: string; renew_requested: boolean; locked_until: string | null; gate?: GateFabric[]; gate_look?: GateSettings["look"] };
const NONE: GateFabric[] = [];
/** จำแบบครั้งก่อนในเครื่อง — ครั้งต่อไปได้อีกแบบเสมอ */
const LOOK_KEY = "lay_gate_look";
const lastLook = () => { try { return localStorage.getItem(LOOK_KEY); } catch { return null; } };
const MAIN_BTN = "h-[50px] w-full rounded-lg bg-[#b3202f] px-8 text-base font-semibold text-white hover:bg-[#931825] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b3202f] disabled:opacity-60";

/** ตัวอย่างหน้าใส่รหัสในหลังบ้าน — ใช้ค่าที่ยังไม่บันทึกได้ */
export const GatePreview = ({ fabrics, look }: { fabrics: GateFabric[]; look: GateLook }) => (
  <CustomerGate preview base="" missing={null} onIn={async () => {}} info={{ state: "login", label: "Goodgoods", renew_requested: false, locked_until: null, gate: fabrics, gate_look: look }} />
);

export function CustomerGate({ base, info, missing, onIn, preview = false }: { base: string; info: OutInfo | null; missing: string | null; onIn: () => Promise<void>; preview?: boolean }) {
  const t = useT();
  const [look] = useState<GateLook>(() => pickLook((typeof window === "undefined" || preview ? null : new URLSearchParams(window.location.search).get("look")) ?? info?.gate_look, lastLook()));
  useEffect(() => { if (preview) return; try { localStorage.setItem(LOOK_KEY, look); } catch { /* ไม่มีที่เก็บ */ } }, [look, preview]);
  // ผ้าชุดแรกที่ได้มา ใช้ตลอดการเปิดครั้งนี้ (โหลดสถานะซ้ำไม่ทำให้ผ้าเปลี่ยนกลางคัน)
  const [fabrics] = useState<GateFabric[]>(() => info?.gate ?? NONE);
  const [still, setStill] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [leaving, setLeaving] = useState(false);
  const [nudge, setNudge] = useState(0);
  const toStill = useCallback(() => setStill(true), []);
  const tag = look === "curtain" && fabrics.length > 0;
  const plain = fabrics.length === 0;
  const done = async () => { setLeaving(true); if (!still && !plain) await new Promise((r) => setTimeout(r, 1100)); await onIn(); };

  const chip = tag ? "rounded-md bg-white px-3 py-1.5" : "";
  return (
    <main className={`relative isolate flex flex-col overflow-hidden bg-[#efeeea] text-[#2a2523] ${preview ? "h-full min-h-[560px]" : "min-h-[max(100svh,600px)] md:min-h-[max(100svh,560px)]"}`}>
      {!plain && (still ? <GateStill fabrics={fabrics} look={look} leaving={leaving} />
        : <ClothStage fabrics={fabrics} look={look} leaving={leaving} nudge={nudge} onUnsupported={toStill} />)}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-5 md:px-7">
        <span className={`text-sm font-medium ${chip}`}>{t("วางแบบกระเป๋าบนผ้า", "Bag layout on fabric")}</span>
        {!preview && <LangToggle reload={false} className="pointer-events-auto bg-white" />}
      </div>
      <div data-gate-form inert={preview} className={`absolute z-10 flex flex-col items-center text-center transition-opacity duration-300 ${leaving ? "pointer-events-none opacity-0" : ""} ${
        tag ? "left-1/2 top-1/2 w-[min(400px,calc(100%-40px))] -translate-x-1/2 -translate-y-1/2 rounded-md bg-white px-6 pb-5 pt-8 md:px-10"
          : plain ? "left-1/2 top-1/2 w-[min(400px,calc(100%-40px))] -translate-x-1/2 -translate-y-1/2"
          : "inset-x-0 top-[max(53%,calc(100%-400px))] mx-auto w-[min(520px,calc(100%-40px))] md:top-[max(67%,calc(100%-250px))] md:max-lg:top-[max(60%,calc(100%-400px))]"}`}>
        {tag && <span className="pointer-events-none absolute inset-2 rounded-sm border-[1.5px] border-dashed border-[#c3bbb4]" />}
        {missing || !info ? <Head title={missing ?? ""} />
          : info.state === "login" ? <CodeForm base={base} info={info} column={tag || plain} onType={() => setNudge((n) => n + 1)} onDone={done} />
          : info.state === "off" ? <Head title={t("ลิงก์นี้ถูกปิดแล้ว", "This link has been closed")}>{t("ติดต่อพนักงานทาง LINE เพื่อขอลิงก์ใหม่", "Contact our staff on LINE for a new link")}</Head>
          : <><Head title={t("รหัสหมดอายุแล้ว", "Your code has expired")}>{t("ขอรหัสใหม่ได้เลย ผ้าและแผนที่ทำไว้ยังอยู่ครบ", "Ask for a new code. Your fabrics and plans are kept.")}</Head><RenewButton base={base} requested={info.renew_requested} /></>}
      </div>
      <p role="status" className={`pointer-events-none absolute inset-0 grid place-items-center text-2xl font-semibold transition-opacity delay-300 duration-300 ${leaving ? "opacity-100" : "opacity-0"}`}>{leaving ? t("เข้าใช้งานแล้ว", "You're in") : ""}</p>
    </main>
  );
}

function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <>
    <h1 className="text-balance text-[26px] font-semibold leading-snug md:text-[30px]">{title}</h1>
    {children && <p className="mt-1 text-balance text-sm leading-relaxed text-[#6b635e]">{children}</p>}
  </>;
}

function CodeForm({ base, info, column, onType, onDone }: { base: string; info: OutInfo; column: boolean; onType: () => void; onDone: () => Promise<void> }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [focus, setFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(info.locked_until ? t("ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่", "Too many wrong tries. Wait a moment.") : "");
  const input = useRef<HTMLInputElement>(null);
  // จอที่มีเมาส์ = พร้อมพิมพ์เลย · จอสัมผัสไม่เด้งแป้นพิมพ์บังผ้า
  useEffect(() => { if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) input.current?.focus({ preventScroll: true }); }, []);
  const submit = async () => {
    if (busy) return;
    if (code.length < 4) { setErr(t("ใส่รหัสที่ได้จากพนักงาน", "Enter the code you received")); input.current?.focus(); return; }
    setBusy(true); setErr("");
    try {
      const r = await fetch(base, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && !j.error) { await onDone(); return; }
      setErr(j.error ? layErrorText(j.error, getLang()) : t("เข้าใช้งานไม่สำเร็จ", "Sign-in failed")); setCode(""); input.current?.focus();
    } catch { setErr(t("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect, please try again")); }
    setBusy(false);
  };
  const slots = Math.max(CODE_LEN, code.length), at = Math.min(code.length, slots - 1);
  return (
    <form className="flex w-full flex-col items-center" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Head title={t("ใส่รหัสเข้าใช้งาน", "Enter your access code")}>
        <span className="block">{t(`สำหรับ ${info.label}`, `For ${info.label}`)}</span>
        <span className="block">{t("ใช้รหัสครั้งเดียว เครื่องนี้จะจำไว้จนรหัสหมดอายุ", "Works once. This device stays signed in until it expires.")}</span>
      </Head>
      <div className={`mt-4 flex w-full flex-col items-center gap-4 ${column ? "" : "lg:flex-row lg:justify-center lg:gap-6"}`}>
        <div className={`relative flex w-full max-w-[300px] ${slots > CODE_LEN ? "gap-1" : "gap-2.5"}`}>
          {Array.from({ length: slots }, (_, i) => (
            <span key={i} aria-hidden className={`grid h-[52px] min-w-0 flex-1 place-items-center rounded-t bg-[#2a2523]/[.06] font-semibold ${slots > 8 ? "text-lg" : "text-2xl"} ${
              focus && i === at ? "border-b-[3px] border-[#b3202f]" : "border-b-2 border-dashed border-[#2a2523]"}`}>{code[i] ?? ""}</span>
          ))}
          <input ref={input} value={code} onChange={(e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12); setCode(v); if (err) setErr(""); onType(); }}
            onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} inputMode="text" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
            aria-label={t("รหัสเข้าใช้งาน", "Access code")} aria-invalid={!!err} aria-describedby="gate-err" className="absolute inset-0 h-full w-full cursor-text border-0 bg-transparent text-base opacity-0" />
        </div>
        <button type="submit" disabled={busy} className={`${MAIN_BTN} ${column ? "" : "max-w-[300px] lg:w-auto"}`}>{busy ? t("กำลังตรวจ…", "Checking…") : t("เข้าใช้งาน", "Continue")}</button>
      </div>
      <p id="gate-err" role="alert" className="mt-2 min-h-[22px] text-sm text-[#b3202f]">{err}</p>
      <RenewButton base={base} requested={info.renew_requested} quiet />
    </form>
  );
}

function RenewButton({ base, requested, quiet }: { base: string; requested: boolean; quiet?: boolean }) {
  const t = useT();
  const [sent, setSent] = useState(requested);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  const ask = async () => {
    setBusy(true); setBad(false);
    try { const r = await fetch(`${base}/renew`, { method: "POST", credentials: "same-origin" }); if (r.ok) setSent(true); else setBad(true); } catch { setBad(true); }
    setBusy(false);
  };
  if (sent) return <p className={`text-sm text-emerald-800 ${quiet ? "py-1.5" : "mt-5"}`}>{t("ส่งคำขอแล้ว พนักงานจะส่งรหัสใหม่ให้ทาง LINE", "Request sent. Staff will send a new code on LINE.")}</p>;
  return <>
    {quiet
      ? <button type="button" onClick={() => void ask()} disabled={busy} className="p-1.5 text-sm underline decoration-[#a49c96] underline-offset-4 hover:decoration-current disabled:opacity-50">{t("รหัสใช้ไม่ได้? ขอรหัสใหม่ทาง LINE", "Code not working? Ask for a new one on LINE")}</button>
      : <button type="button" onClick={() => void ask()} disabled={busy} className={`${MAIN_BTN} mt-5 max-w-[300px]`}>{t("ขอรหัสใหม่ทาง LINE", "Ask for a new code on LINE")}</button>}
    {bad && <p role="alert" className="mt-1 text-sm text-[#b3202f]">{t("ส่งคำขอไม่สำเร็จ ลองใหม่อีกครั้ง", "Request failed, please try again")}</p>}
  </>;
}

/** รูปนิ่งแทนผ้าพลิ้ว (เครื่องช้า · ปิดภาพเคลื่อนไหว · ไม่มี WebGL2) */
function GateStill({ fabrics, look, leaving }: { fabrics: GateFabric[]; look: GateLook; leaving: boolean }) {
  const fade = `transition-opacity duration-300 ${leaving ? "opacity-0" : ""}`;
  /* eslint-disable @next/next/no-img-element */
  if (look === "curtain") return <img src={imgUrl(fabrics[0].image_key, 1600) ?? ""} alt="" className={`absolute inset-0 h-full w-full object-cover ${fade}`} />;
  return (
    <div className={`absolute inset-x-0 top-[72px] flex h-[calc(53%-112px)] items-center justify-center gap-8 overflow-hidden md:h-[calc(67%-120px)] md:gap-14 ${fade}`} aria-hidden>
      {fabrics.slice(0, 5).map((f, i) => <img key={i} src={imgUrl(f.image_key, 900) ?? ""} alt="" className="max-h-full max-w-[85vw] shrink-0 object-contain md:max-w-[34vw]" />)}
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}
