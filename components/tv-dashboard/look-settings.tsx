"use client";
/**
 * หน้า "หน้าตาจอและขอบจอ" ของ /admin/tv (ดีไซน์ Patty 2026-12-08 · artifact 61452100 ส่วนหน้าตาจอ — ทำตามดีไซน์ทุกจุด)
 *   ลำดับ: ‹ กลับหน้าแรก · หัวเรื่อง · ตั้งค่าให้ (scope จากหน้าแม่) · ตัวอย่างจอทีวี (+ เส้นขอบที่เว้นไว้)
 *          · 1. ธีมจอ · ลายตกแต่งการ์ด · 2. แอนิเมชันหลัก · 3. ลูกเล่นบนจอ · 4. หัวจอกลาง · 5. ขอบจอ · กรอบเล็งบนทีวีจริง · แถบบันทึกติดล่าง
 *   ค่าทั้งหมดคือ TvSettings ชุดเดิม (look · head · overscan) — ค่ากลาง = ค่าเริ่มต้นเครื่องใหม่ · เครื่องที่ตั้งเอง = gate("look"/"screen") จากหน้าแม่
 *   ตัวอย่างจอวาดจากชุดสีเดียวกับทีวีจริง (palOf) แต่จัดวางตามดีไซน์ (หัวจอ · ประกาศ · แถบข่าว · การ์ด 4 ใบ · QR · เส้นสแกน)
 *   ของกลางที่ใช้: ToggleSwitch · SaveButton · RangeInput · TvCustomThemeEditor · TvCountdown · palOf
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ToggleSwitch } from "@/components/toggle-switch";
import { SaveButton } from "@/components/save-button";
import { RangeInput } from "@/components/range-input";
import { TvCustomThemeEditor } from "@/components/tv-dashboard/theme-editor";
import { TvCountdown } from "@/components/tv-dashboard/top-bar";
import { TvHeadClockControls } from "@/components/tv-dashboard/head-controls";
import { palOf } from "@/lib/tv-theme-pal";
import {
  TV_OVERSCAN_MAX, TV_OVERSCAN_SIDES,
  type TvAnimMode, type TvHead, type TvHeadToggle, type TvLook, type TvLookToggle, type TvOverscan, type TvSettingGroup, type TvSettings,
} from "@/lib/tv-dashboard";
import { TV_CD_STYLES, TV_DECOS, TV_THEMES, TV_THEME_KEYS, seedOf, themeFontFamily, type TvDeco, type TvThemeKey } from "@/lib/tv-themes";

/** ลูกเล่นบนจอ — ป้าย + คำอธิบายตามดีไซน์ (FX) */
const FX: [TvLookToggle, string, string][] = [
  ["seconds", "นาฬิกามีวินาที", "โคลอนกะพริบ"], ["countUp", "ตัวเลขวิ่งนับ", "วิ่งขึ้น/ลงเมื่อข้อมูลเปลี่ยน"], ["images", "รูปสินค้าในแถว", "ไม่มีรูป = ไอคอนกล่อง"],
  ["bigImages", "รูปสินค้าใหญ่ขึ้น", "เห็นชัดจากไกล แต่แถวลดลง"], ["scroll", "รายการเลื่อนเอง", "เมื่องานเกินกล่อง"], ["pulse", "กล่องแดงกะพริบ", "กะพริบขอบ"],
  ["bars", "แถบความคืบหน้า", "ใต้แถว"], ["ticker", "แถบข่าววิ่งบนหัวจอ", "งานเลยกำหนด"], ["scan", "เส้นสแกนวิ่ง", "กินเครื่องนิดหน่อย"],
  ["grid", "พื้นหลังตารางขยับ", "กินเครื่องนิดหน่อย"], ["qr", "QR บนจอ", "ไปหน้าสถานะ/เปิดงาน"],
];
/** แอนิเมชันหลัก 3 แบบ (ดีไซน์ modes) */
const MODES: [TvAnimMode, string, string][] = [
  ["full", "เต็ม", "ทุกลูกเล่นทำงาน สวยที่สุด"], ["lite", "ประหยัดเครื่อง", "ตัดเส้นสแกนกับพื้นหลังขยับ ใช้เมื่อกล่องกระตุก"], ["off", "ปิด (นิ่ง)", "ไม่มีอะไรขยับเลย เบาเครื่องที่สุด"],
];
/** ชิ้นบนหัวจอ (ดีไซน์ HD) */
const HD: [TvHeadToggle, string][] = [["logo", "โลโก้"], ["clock", "นาฬิกา"], ["date", "วันที่"], ["rotation", "รายชื่อจอในรอบ"], ["countdown", "นับถอยหลังเปลี่ยนจอ"], ["updated", "เวลาอัปเดตล่าสุด"]];

const selCard = (on: boolean) => `flex flex-col gap-1.5 rounded-[14px] border-2 p-3.5 text-left ${on ? "border-blue-600 bg-blue-50" : "border-gray-200 bg-white hover:border-gray-300"}`;
const pill = (on: boolean, dim = false, h = "h-[38px] text-sm") =>
  `${h} rounded-full border px-3.5 ${on ? "border-blue-600 bg-blue-50 text-blue-800" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"} ${dim ? "opacity-[.45]" : ""}`;

function Sec({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-gray-200 bg-white">
      <div className="flex flex-col gap-0.5 border-b border-gray-100 px-[18px] py-3.5">
        <span className="text-base font-semibold text-gray-900">{title}</span>
        {hint && <span className="text-[13px] text-gray-500">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export type TvLookSettingsProps = {
  draft: TvSettings;
  setLook: (patch: Partial<TvLook>) => void;
  setHead: (head: TvHead) => void;
  setOverscan: (o: TvOverscan) => void;
  /** หน้าแม่ห่อ "ใช้ค่ากลาง / ตั้งเอง" ต่อหัวข้อ (โหมดเครื่อง) */
  gate: (g: TvSettingGroup, children: ReactNode) => ReactNode;
  /** แถบ "ตั้งค่าให้" (ค่ากลาง / รายเครื่อง) ของหน้าแม่ */
  scope?: ReactNode;
  /** ข้อความประกาศที่ขึ้นอยู่ตอนนี้ (null = ไม่มี) — โชว์ในตัวอย่าง */
  announceText: string | null;
  devices: { id: string; name: string }[];
  guideDevice: string;
  onGuideDevice: (id: string) => void;
  onGuide: (seconds: number) => void;
  dirty: boolean;
  onSave: () => Promise<boolean>;
  onReset: () => void;
  onBack?: () => void;
};

export function TvLookSettings(p: TvLookSettingsProps) {
  const { draft, setLook, setHead, setOverscan, gate } = p;
  const look = draft.look, head = draft.head, os = draft.overscan;
  const [guide, setGuide] = useState(true);
  const setH = (patch: Partial<TvHead>) => setHead({ ...head, ...patch });
  const cdOn = head.on && head.countdown;
  const themeKeys: TvThemeKey[] = [...TV_THEME_KEYS, "custom"];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        {p.onBack && <button type="button" onClick={p.onBack} className="self-start py-1 text-sm text-blue-700 hover:underline">‹ กลับหน้าแรก</button>}
        <h1 className="m-0 text-[26px] font-bold text-gray-900">หน้าตาจอและขอบจอ</h1>
        <p className="m-0 text-sm text-gray-500">ปรับให้ทีวีสบายตา ไม่โดนขอบตัด · เปลี่ยนค่าแล้วดูผลที่ตัวอย่างได้เลย บันทึกแล้วทีวีจริงเปลี่ยนตามภายใน 1 นาที</p>
      </div>
      {p.scope}

      <Sec title="ตัวอย่างจอทีวี" hint="ตัวอย่างย่อส่วน เปลี่ยนค่าด้านล่างแล้วดูผลที่นี่">
        <div className="flex flex-col gap-2.5 px-[18px] py-4">
          <TvLookScreen draft={draft} announceText={p.announceText} guide={guide} />
          <ToggleSwitch on={guide} onChange={setGuide} size="lg" tone="blue" className="self-start text-[13px] text-gray-700" label="โชว์เส้นขอบที่เว้นไว้ (เส้นเขียว)" />
        </div>
      </Sec>

      {gate("look", <>
        <Sec title="1. ธีมจอ" hint="เลือกได้ 10 แบบ · เปลี่ยนแล้วดูที่ตัวอย่างด้านบน">
          <div className="grid gap-3 px-[18px] py-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(200px,calc(50% - 6px)),1fr))" }}>
            {themeKeys.map((k) => {
              const s = seedOf(k, look.custom);
              const label = k === "custom" ? "ธีมแต่งเอง" : TV_THEMES[k].label;
              const hint = k === "custom" ? "ตั้งสี ฟอนต์ ลาย ภาพพื้นหลังเอง" : TV_THEMES[k].hint;
              return (
                <button key={k} type="button" onClick={() => setLook({ theme: k })} className={selCard(look.theme === k)} aria-pressed={look.theme === k}>
                  <span className="flex h-11 items-center px-2.5" style={{
                    borderRadius: Math.min(s.radius, 14), border: `${Math.max(1, Math.min(4, s.borderW))}px ${s.borderStyle} ${s.border}`,
                    background: s.bg2 ? `linear-gradient(160deg,${s.bg},${s.bg2})` : s.bg, fontFamily: themeFontFamily(s.font),
                  }}>
                    <span className="h-1.5 w-3/5 rounded-full" style={{ background: s.accent }} />
                  </span>
                  <span className="text-base font-semibold text-gray-900">{label}</span>
                  <span className="text-[13px] text-gray-500">{hint}</span>
                </button>
              );
            })}
          </div>
          {look.theme === "custom" && (
            <div className="border-t border-gray-100 px-[18px] py-4">
              <TvCustomThemeEditor value={look.custom} onChange={(custom) => setLook({ custom })} />
            </div>
          )}
        </Sec>

        <Sec title="ลายตกแต่งการ์ด" hint="อัตโนมัติ = เลือกลายที่เข้ากับธีมให้เอง">
          <div className="flex flex-wrap gap-2 px-[18px] py-4">
            {([["auto", "อัตโนมัติตามธีม"], ...TV_DECOS] as [TvDeco | "auto", string][]).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setLook({ deco: k })} className={pill(look.deco === k, false, "h-9 text-[13px]")} aria-pressed={look.deco === k}>{l}</button>
            ))}
          </div>
        </Sec>

        <Sec title="2. แอนิเมชันหลัก" hint="ตั้งแยกจอได้ที่หน้า รายการวน">
          <div className="grid gap-3 px-[18px] py-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
            {MODES.map(([m, l, sub]) => (
              <button key={m} type="button" onClick={() => setLook({ mode: m })} className={selCard(look.mode === m)} aria-pressed={look.mode === m}>
                <span className="text-base font-semibold text-gray-900">{l}</span>
                <span className="text-[13px] text-gray-500">{sub}</span>
              </button>
            ))}
          </div>
        </Sec>

        <Sec title="3. ลูกเล่นบนจอ" hint="เปิด/ปิดทีละอย่าง">
          <div className="grid gap-2.5 px-[18px] py-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(300px,100%),1fr))" }}>
            {FX.map(([k, l, hint]) => {
              const dim = k === "bigImages" && !look.images;
              const on = look[k] === true;
              return (
                <button key={k} type="button" role="switch" aria-checked={on} disabled={dim} onClick={() => setLook({ [k]: !on } as Partial<TvLook>)}
                  className={`flex w-full items-center gap-3 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-left hover:bg-gray-50 ${dim ? "opacity-[.45]" : ""}`}>
                  <span className="flex flex-1 flex-col gap-0.5"><span className="text-[15px] text-gray-900">{l}</span><span className="text-xs text-gray-500">{hint}</span></span>
                  <span className={`relative h-[26px] w-11 shrink-0 rounded-full ${on ? "bg-blue-600" : "bg-gray-300"}`} aria-hidden>
                    <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[21px]" : "left-[3px]"}`} />
                  </span>
                </button>
              );
            })}
          </div>
        </Sec>

        <Sec title="4. หัวจอกลาง" hint="แถบบนที่ค้างทุกจอ ไม่กระพริบตอนวนแผนก · ปิด = ใช้หัวจอเดิมของแต่ละจอ">
          <div className="flex flex-col gap-3.5 px-[18px] py-4">
            <ToggleSwitch on={head.on} onChange={(on) => setH({ on })} size="lg" tone="blue" className="gap-3 text-[15px] text-gray-900" label="ใช้หัวจอกลาง" />
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-gray-500">โชว์อะไรบนหัวจอ (แตะเปิด/ปิด)</span>
              <div className="flex flex-wrap gap-2">
                {HD.map(([k, l]) => <button key={k} type="button" disabled={!head.on} onClick={() => setH({ [k]: !head[k] } as Partial<TvHead>)} className={pill(head[k], !head.on)} aria-pressed={head[k]}>{head[k] ? "✓ " : ""}{l}</button>)}
              </div>
            </div>
            {head.clock && <TvHeadClockControls head={head} onChange={setHead} disabled={!head.on} />}
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-gray-500">นับถอยหลังเปลี่ยนจอ — แบบไหน</span>
              <div className="flex flex-wrap gap-2">
                {TV_CD_STYLES.map(([k, l, ex]) => <button key={k} type="button" disabled={!cdOn} onClick={() => setLook({ cdStyle: k })} className={pill(look.cdStyle === k, !cdOn)} aria-pressed={look.cdStyle === k}>{l} {ex}</button>)}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-gray-500">ประกาศจากหัวหน้าขึ้นที่</span>
              <div className="flex flex-wrap gap-2">
                {([["top", "บนหัวจอ (วิ่งแทนแถบงานเลยกำหนด)"], ["bottom", "แถบล่างจอ (แบบเดิม)"]] as const).map(([k, l]) => (
                  <button key={k} type="button" disabled={!head.on} onClick={() => setH({ announce: k })} className={pill(head.announce === k, !head.on)} aria-pressed={head.announce === k}>{l}</button>
                ))}
              </div>
            </div>
          </div>
        </Sec>
      </>)}

      {gate("screen", (
        <Sec title="5. ขอบจอ" hint="ทีวีบางรุ่นขยายภาพเกินกรอบ ทำให้หัวจอ/มุมโดนตัด → เว้นขอบเป็น % · เส้นเขียวในตัวอย่างคือขอบที่เว้นไว้">
          <div className="flex flex-col gap-3 px-[18px] py-4">
            <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
              {TV_OVERSCAN_SIDES.map(([k, l]) => (
                <div key={k} className="text-sm text-gray-700">
                  <RangeInput label={`ขอบ${l}`} value={os[k]} min={0} max={TV_OVERSCAN_MAX} step={0.5} unit="%" ariaLabel={`ขอบ${l}`} onChange={(v) => setOverscan({ ...os, [k]: v })} />
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setOverscan({ top: 0, right: 0, bottom: 0, left: 0 })} className="h-9 self-start rounded-[9px] border border-gray-300 bg-white px-3.5 text-[13px] hover:bg-gray-50">ตั้งเป็น 0 ทุกด้าน</button>
          </div>
        </Sec>
      ))}

      <Sec title="กรอบเล็งบนทีวีจริง" hint="โชว์เส้นเขียวบนทีวีเครื่องจริง เพื่อปรับระยะเว้นขอบให้พอดี">
        <div className="flex flex-col gap-3 px-[18px] py-4">
          <div className="flex flex-wrap items-center gap-2.5 text-sm text-gray-700">
            โชว์กรอบเล็งที่
            <select aria-label="เครื่องที่โชว์กรอบเล็ง" value={p.guideDevice} onChange={(e) => p.onGuideDevice(e.target.value)} className="h-[38px] rounded-[9px] border border-gray-300 bg-white px-2.5 text-sm">
              <option value="">ทีวีทุกเครื่อง</option>
              {p.devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button type="button" onClick={() => p.onGuide(60)} className="h-[38px] rounded-[9px] bg-blue-600 px-3.5 text-[13px] font-semibold text-white hover:bg-blue-700">โชว์กรอบเล็งบนทีวี 1 นาที</button>
            <button type="button" onClick={() => p.onGuide(0)} className="h-[38px] rounded-[9px] border border-gray-300 bg-white px-3.5 text-[13px] hover:bg-gray-50">ปิดกรอบเล็ง</button>
          </div>
          <div className="text-xs text-gray-500">ทีวีโชว์เส้นเขียว (ขอบที่ตั้งไว้) + มุมเล็ง 4 มุม + ไม้บรรทัด ใช้ปรับระยะเว้นขอบให้พอดีกับทีวีจริง</div>
        </div>
      </Sec>

      <div className="sticky bottom-3 z-10 flex items-center justify-end gap-2.5 py-2.5" style={{ background: "rgba(248,250,252,.94)" }}>
        <span className={`mr-auto text-sm ${p.dirty ? "text-amber-700" : "text-gray-500"}`}>{p.dirty ? "ยังไม่ได้บันทึก" : "บันทึกแล้ว"}</span>
        <button type="button" onClick={p.onReset} disabled={!p.dirty} className="h-11 rounded-[10px] border border-gray-300 bg-white px-5 text-[15px] text-gray-700 hover:bg-gray-50 disabled:opacity-60">รีเซ็ต</button>
        <SaveButton onSave={async () => { await p.onSave(); }} disabled={!p.dirty} label="บันทึก" noIcon
          className="!h-11 !rounded-[10px] !border-blue-600 !bg-blue-600 !px-[26px] !text-[15px] !font-semibold hover:!bg-blue-700" />
      </div>
    </div>
  );
}

/** ตัวอย่างจอทีวี (จัดวางตามดีไซน์ · วาดที่ 1920×1080 แล้วย่อพอดีกล่อง · สีจากชุดเดียวกับทีวีจริง) */
export function TvLookScreen({ draft, announceText, guide }: { draft: TvSettings; announceText: string | null; guide: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const look = draft.look, head = draft.head, os = draft.overscan;
  const P = palOf(look.theme, look.custom, look.deco);
  const motion = look.mode !== "off", full = look.mode === "full";
  const dk = P.skin.dark;
  const ac = P.bar;
  const lineC = P.cardBorder ?? P.row;
  const mono = P.mono ? "ui-monospace, SFMono-Regular, Menlo, monospace" : undefined;
  const imgSz = look.images ? (look.bigImages ? 44 : 28) : 0;
  const cards: [string, string, boolean][] = [["งานค้าง", "18", false], ["เลยกำหนด", "7", true], ["เสร็จวันนี้", "24", false], ["ส่งวันนี้", "12", false]];
  const annTop = head.on && head.announce === "top" && !!announceText;
  const annBottom = !!announceText && !annTop;
  const sub: CSSProperties = { color: P.headSub, fontSize: 22 };
  const acc: CSSProperties = { color: ac, fontWeight: 700 };
  const bar = (bg: string, fg: string, size: number): CSSProperties => ({ background: bg, color: fg, borderRadius: 12, padding: "10px 24px", fontSize: size, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", flex: "none" });
  const run = (sec: number): CSSProperties => ({ display: "inline-block", paddingLeft: "100%", animation: motion ? `tvLkRun ${sec}s linear infinite` : undefined });
  const S = w ? w / 1920 : 0;

  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-xl border border-slate-300" style={{ aspectRatio: "16 / 9" }} aria-label="ตัวอย่างจอทีวี">
      <style>{"@keyframes tvLkRun{from{transform:translateX(0)}to{transform:translateX(-100%)}}@keyframes tvLkScan{from{top:-3%}to{top:103%}}@keyframes tvLkBlink{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}50%{box-shadow:0 0 0 6px rgba(239,68,68,.55)}}@keyframes tvLkGrid{from{background-position:0 0}to{background-position:48px 48px}}"}</style>
      {S > 0 && (
        <div style={{ width: 1920, height: 1080, transform: `scale(${S})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0, color: P.text, fontFamily: P.skin.font, overflow: "hidden", ...P.skin.backdrop }}>
          {look.grid && <div style={{ position: "absolute", inset: 0, backgroundImage: `linear-gradient(${lineC} 2px,transparent 2px),linear-gradient(90deg,${lineC} 2px,transparent 2px)`, backgroundSize: "48px 48px", opacity: 0.6, animation: full ? "tvLkGrid 6s linear infinite" : undefined }} />}
          <div style={{ position: "absolute", top: `${os.top}%`, bottom: `${os.bottom}%`, left: `${os.left}%`, right: `${os.right}%`, display: "flex", flexDirection: "column", gap: 22, padding: 19, boxSizing: "border-box", outline: guide ? "4px dashed #22C55E" : undefined }}>
            {head.on ? (
              <div style={{ display: "flex", alignItems: "center", gap: 20, background: P.head, color: P.headText, border: `2px solid ${lineC}`, borderRadius: 16, padding: "12px 24px", fontSize: 24, flex: "none" }}>
                {head.logo && <span style={acc}>LOUIS MONTINI</span>}
                <span style={{ flex: 1, display: "flex", justifyContent: "center", gap: 16, alignItems: "baseline" }}>
                  {head.rotation && <><span style={acc}>ผลิต</span><span style={sub}>ออกแบบ</span><span style={sub}>QC</span></>}
                </span>
                {head.countdown && <span style={{ ...sub, display: "inline-flex", alignItems: "center" }}><TvCountdown n={12} total={30} style={look.cdStyle} pal={P} size={30} motion={motion} /></span>}
                {head.date && <span style={sub}>จ. 8 ธ.ค.</span>}
                {head.clock && <span style={{ fontWeight: 700, fontFamily: mono }}>{look.seconds ? "14:05:32" : "14:05"}</span>}
                {head.updated && <span style={sub}>อัปเดต 14:04</span>}
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 20, background: P.head, color: P.headText, border: `2px solid ${lineC}`, borderRadius: 16, padding: "12px 24px", fontSize: 24, flex: "none" }}>
                <span style={acc}>ผลิต</span><span style={sub}>หัวจอเดิมของแต่ละจอ</span>
              </div>
            )}
            {annTop && <div style={bar(ac, dk ? "#06121F" : "#ffffff", 24)}><span style={run(14)}>{announceText}</span></div>}
            {look.ticker && <div style={bar("#DC2626", "#ffffff", 22)}><span style={run(18)}>เลยกำหนด: KCPB018 เข็มขัดหนัง ×24 · LMW021 กระเป๋าสตางค์ ×10 · LMB105 กระเป๋าสะพาย ×6</span></div>}
            <div style={{ display: "flex", gap: 38, flex: 1, minHeight: 0 }}>
              {cards.map(([label, num, late]) => (
                <div key={label} style={{
                  flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8, padding: "16px 20px",
                  borderRadius: Math.min(P.skin.radius, 32),
                  ...(late
                    ? { background: dk ? "#2A1218" : "#FEF2F2", border: "2px solid #DC2626", animation: look.pulse && full ? "tvLkBlink 1.6s ease-in-out infinite" : undefined }
                    : { background: P.card, boxShadow: P.cardBorder ? `inset 0 0 0 2px ${P.cardBorder}` : undefined, ...P.skin.card }),
                }}>
                  <span style={{ fontSize: 22, color: late ? (dk ? "#FCA5A5" : "#DC2626") : P.cardTitle }}>{label}</span>
                  <span style={{ fontSize: 52, fontWeight: 700, lineHeight: 1, color: late ? "#EF4444" : P.text, fontFamily: mono }}>{num}</span>
                  {imgSz > 0 && <div style={{ display: "flex", gap: 6 }}>{[0, 1, 2].map((i) => <span key={i} style={{ width: imgSz, height: imgSz, borderRadius: 8, background: P.thumbBg }} />)}</div>}
                  {look.bars && <div style={{ height: 8, borderRadius: 99, background: P.row, overflow: "hidden" }}><div style={{ height: "100%", width: late ? "40%" : "70%", background: late ? "#EF4444" : P.bar }} /></div>}
                </div>
              ))}
            </div>
            {annBottom && <div style={bar(ac, dk ? "#06121F" : "#ffffff", 24)}><span style={run(14)}>{announceText}</span></div>}
          </div>
          {look.qr && <div style={{ position: "absolute", right: `${os.right + 1.5}%`, bottom: `${os.bottom + 2}%`, width: 68, height: 68, borderRadius: 8, background: "#fff", border: "6px solid #111", boxSizing: "border-box" }} />}
          {look.scan && motion && <div style={{ position: "absolute", left: 0, right: 0, height: 6, background: "linear-gradient(transparent,rgba(56,189,248,.5),transparent)", animation: "tvLkScan 3s linear infinite", pointerEvents: "none" }} />}
        </div>
      )}
    </div>
  );
}
