"use client";
/**
 * ✂️ หน้าใส่รหัสของลูกค้า /lay/<slug> (+ รหัสหมดอายุ · ลิงก์ปิด · ไม่พบลิงก์) — เจ้าของเลือก 2026-12-22
 *   สุ่มทุกครั้งที่เปิด: แบบหน้า (row ราวผ้าพลิ้ว / curtain ม่านผ้าเต็มจอ) + ผ้าของร้าน (เซิร์ฟเวอร์สุ่มส่งมาใน info.gate)
 *   ใส่ครบแล้วตรวจให้เลย (ไม่มีปุ่มเข้าใช้งาน) · กดที่ว่าง/พิมพ์เมื่อไหร่ก็กลับมาที่ช่องรหัส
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
export type OutInfo = { state: "off" | "expired" | "login"; label: string; renew_requested: boolean; locked_until: string | null; code_len?: number | null; gate?: GateFabric[]; gate_look?: GateSettings["look"] };
const NONE: GateFabric[] = [];
/** จำแบบครั้งก่อนในเครื่อง — ครั้งต่อไปได้อีกแบบเสมอ */
const LOOK_KEY = "lay_gate_look";
const lastLook = () => { try { return localStorage.getItem(LOOK_KEY); } catch { return null; } };
const MAIN_BTN = "h-[50px] w-full rounded-lg bg-[#b3202f] px-8 text-base font-semibold text-white hover:bg-[#931825] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b3202f] disabled:opacity-60";

/** ตัวอย่างหน้าใส่รหัสในหลังบ้าน — ใช้ค่าที่ยังไม่บันทึกได้ */
export const GatePreview = ({ fabrics, look }: { fabrics: GateFabric[]; look: GateLook }) => (
  <CustomerGate preview base="" missing={null} onIn={async () => {}} info={{ state: "login", label: "Goodgoods", renew_requested: false, locked_until: null, code_len: CODE_LEN, gate: fabrics, gate_look: look }} />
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
          : info.state === "login" ? <CodeForm base={base} info={info} live={!preview} onType={() => setNudge((n) => n + 1)} onDone={done} />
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

function CodeForm({ base, info, live, onType, onDone }: { base: string; info: OutInfo; live: boolean; onType: () => void; onDone: () => Promise<void> }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [len, setLen] = useState(info.code_len ?? null);
  const [focus, setFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [err, setErr] = useState(info.locked_until ? t("ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่", "Too many wrong tries. Wait a moment.") : "");
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);

  // กดที่ว่างตรงไหน/พิมพ์เมื่อไหร่ ก็กลับมาที่ช่องรหัสเสมอ · จอสัมผัส: แตะที่ว่างแล้วแป้นพิมพ์ขึ้น แต่กดปุ่มอื่นไม่เด้งแป้นพิมพ์
  useEffect(() => {
    if (!live) return;
    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const back = () => input.current?.focus({ preventScroll: true });
    const control = (e: Event) => (e.target instanceof Element ? e.target.closest("button,a,input,select,textarea,[role=dialog]") : null);
    const down = (e: MouseEvent) => { if (e.button === 0 && !control(e)) e.preventDefault(); };
    const click = (e: MouseEvent) => { const c = control(e); if (!c || (mouse && e.detail > 0 && c.tagName === "BUTTON")) back(); };
    const key = (e: KeyboardEvent) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && (/^[a-z0-9]$/i.test(e.key) || e.key === "Backspace") && !(e.target instanceof Element && e.target.closest("input,select,textarea,[role=dialog]"))) back(); };
    if (mouse) back();
    document.addEventListener("mousedown", down); document.addEventListener("click", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("click", click); document.removeEventListener("keydown", key); };
  }, [live]);

  // พนักงานออกรหัสใหม่ระหว่างเปิดหน้านี้ค้างไว้ ความยาวอาจเปลี่ยน → อ่านใหม่ตอนกลับมาที่หน้า/ใส่ผิด
  const readLen = useCallback(async () => {
    try { const j = await (await fetch(base, { credentials: "same-origin" })).json(); if (j.data?.state === "login") setLen(j.data.code_len ?? null); } catch { /* ใช้ค่าเดิม */ }
  }, [base]);
  useEffect(() => {
    if (!live) return;
    const on = () => void readLen();
    window.addEventListener("focus", on);
    return () => window.removeEventListener("focus", on);
  }, [live, readLen]);

  const submit = async (v: string) => {
    if (sending.current) return;
    if (v.length < (len ?? 4)) { setErr(t("ใส่รหัสให้ครบก่อน", "Enter the full code")); return; }
    sending.current = true; setBusy(true); setErr(""); setOffline(false);
    try {
      const r = await fetch(base, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: v }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && !j.error) { await onDone(); return; }
      setErr(j.error ? layErrorText(j.error, getLang()) : t("เข้าใช้งานไม่สำเร็จ", "Sign-in failed")); setCode(""); void readLen();
    } catch { setErr(t("เชื่อมต่อไม่ได้", "Can't connect")); setOffline(true); }
    sending.current = false; setBusy(false);
  };
  const send = useRef(submit);
  useEffect(() => { send.current = submit; });
  // ไม่รู้ความยาว (รหัสตั้งเองรุ่นเก่า) → หยุดพิมพ์ 1.5 วิ ค่อยตรวจ จะได้ไม่นับผิดกลางคัน
  useEffect(() => {
    if (len !== null || code.length < 4) return;
    const id = setTimeout(() => void send.current(code), 1500);
    return () => clearTimeout(id);
  }, [code, len]);

  const type = (raw: string) => {
    if (sending.current) return;
    const v = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, len ?? 12);
    if (v === code) return;
    setCode(v); setErr(""); setOffline(false); onType();
    if (len !== null && v.length === len) void submit(v);
  };
  const slots = len ?? Math.max(CODE_LEN, code.length), at = Math.min(code.length, slots - 1);
  return (
    <form className="flex w-full flex-col items-center" onSubmit={(e) => { e.preventDefault(); void submit(code); }}>
      <Head title={t("ใส่รหัสเข้าใช้งาน", "Enter your access code")}>
        <span className="block">{t(`สำหรับ ${info.label}`, `For ${info.label}`)}</span>
        <span className="block">{t("ใช้รหัสครั้งเดียว เครื่องนี้จะจำไว้จนรหัสหมดอายุ", "Works once. This device stays signed in until it expires.")}</span>
      </Head>
      <div className={`relative mt-4 flex w-full max-w-[340px] transition-opacity ${busy ? "opacity-50" : ""} ${slots > CODE_LEN ? "gap-1" : "gap-2.5"}`}>
        {Array.from({ length: slots }, (_, i) => (
          <span key={i} aria-hidden className={`grid h-[56px] min-w-0 flex-1 place-items-center rounded-t bg-[#2a2523]/[.06] font-semibold ${slots > 8 ? "text-lg" : "text-2xl"} ${
            focus && !busy && i === at ? "border-b-[3px] border-[#b3202f]" : "border-b-2 border-dashed border-[#2a2523]"}`}>
            {code[i] ?? (focus && !busy && i === at ? <span className="h-6 w-0.5 bg-[#b3202f] motion-safe:animate-pulse" /> : "")}
          </span>
        ))}
        <input ref={input} value={code} onChange={(e) => type(e.target.value)}
          onSelect={(e) => { const el = e.currentTarget, n = el.value.length; if (el.selectionStart === el.selectionEnd && el.selectionEnd !== n) el.setSelectionRange(n, n); }}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} inputMode="text" enterKeyHint="go" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
          aria-label={t("รหัสเข้าใช้งาน", "Access code")} aria-invalid={!!err} aria-describedby="gate-err" className="absolute inset-0 h-full w-full cursor-text border-0 bg-transparent text-base opacity-0" />
      </div>
      <p id="gate-err" role="alert" className="mt-3 min-h-[22px] text-balance text-sm font-medium text-[#b3202f]">
        {busy ? <span className="text-[#6b635e]">{t("กำลังตรวจรหัส…", "Checking your code…")}</span> : err}
        {offline && <button type="button" onClick={() => void submit(code)} className="ml-2 underline underline-offset-4">{t("ลองอีกครั้ง", "Try again")}</button>}
      </p>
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
