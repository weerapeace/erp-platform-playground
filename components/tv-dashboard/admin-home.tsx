"use client";
/**
 * หน้าแรกทีวีโรงงาน (/admin/tv ไม่มี ?tab) — ตามดีไซน์ "ดีไซน์ใหม่ หน้าแรกทีวีโรงงาน" (artifact 61452100…)
 *   หัวเรื่อง + ป้าย "ทีวีเปิดอยู่ X จาก Y เครื่อง" → การ์ดตัวอย่าง ประกาศขึ้นทีวี / ประกาศด่วน → เครื่องทีวี (การ์ดต่อเครื่อง)
 *   → ตั้งค่า (การ์ดลิงก์ไปหน้าย่อย ?tab=...) · หน้าย่อยมีหัว "‹ กลับหน้าแรก" (TvDetailHeader)
 *   ตัวเลข/ข้อมูลทั้งหมดมาจากของจริง (devices · settings · live) — หน้านี้ไม่บันทึกอะไรเอง ปุ่มเรียกฟังก์ชันจากหน้าแม่
 */
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { EmptyState } from "@/components/state-views";
import { announceSkin } from "@/components/tv-dashboard/overlays";
import { Ticker, TvLookProvider } from "@/components/tv-dashboard/screen";
import { TV_ANN_KEYFRAMES } from "@/lib/tv-theme-pal";
import { UrgentPreview } from "@/components/tv-dashboard/urgent-panel";
import { deptByKey } from "@/lib/dept-status";
import { tr } from "@/lib/lang";
import { isOlderVersion, isScreensaverAgent, screensaverVersionOf, type ScreensaverRelease, TV_ANIM_LABEL, TV_SETTING_GROUPS, cleanTvOverride, hasOverscan, overrideGroups, overscanLabel, type TvAnnounce, type TvAnnounceStyle, type TvLookFlags, type TvSettings, type TvUrgent, type TvUrgentAnim } from "@/lib/tv-dashboard";
import { themeLabel } from "@/lib/tv-themes";
import type { TvDevice } from "@/lib/tv-dashboard-server";

/** ชนิดเครื่องตอนเพิ่ม: tv = กล่อง Mi Box/ทีวี · pc = มินิพีซี Windows ที่ลงโปรแกรมสกรีนเซฟเวอร์ (ไม่เก็บลงฐานข้อมูล — ระบบรู้เองจาก user agent ตอนเครื่องต่อเข้ามา) */
export type TvDeviceKind = "tv" | "pc";
/** ชื่อหน้า/เมนู (เจ้าของสั่ง 2026-12-15 — ต้องตรงกับ label ใน erp_menu_items) */
export const tvPageTitle = () => tr("ทีวีโรงงาน & สกรีนเซฟเวอร์", "Factory TV & Screensaver");

/** หน้าย่อยที่การ์ด "ตั้งค่า" พาไป (ตรงกับ ?tab= ของหน้าแม่) */
export type TvHomeGroup = "playlist" | "look" | "announce" | "alerts" | "sound" | "options" | "preview";

/** หัวข้อ + คำอธิบายของหน้าย่อย (ข้อความตามดีไซน์) */
export const TV_DETAIL_TITLE: Record<string, [string, string]> = {
  playlist: ["รายการวน", "เลือกว่าจะวนจอแผนกไหน เรียงลำดับ ตั้งเวลาและแอนิเมชันแต่ละจอ"],
  look: ["หน้าตาจอและขอบจอ", "ปรับให้ทีวีสบายตา ไม่โดนขอบตัด · เปลี่ยนค่าแล้วดูผลที่ตัวอย่างได้เลย บันทึกแล้วทีวีจริงเปลี่ยนตามภายใน 1 นาที"],
  screen: ["หน้าตาจอและขอบจอ", "ปรับให้ทีวีสบายตา ไม่โดนขอบตัด · เปลี่ยนค่าแล้วดูผลที่ตัวอย่างได้เลย บันทึกแล้วทีวีจริงเปลี่ยนตามภายใน 1 นาที"],
  announce: ["ประกาศ", "ข้อความถึงคนในโรงงานผ่านทีวี · ไม่ผูกกับค่ากลาง/แต่ละเครื่อง"],
  urgent: ["ประกาศ", "ข้อความถึงคนในโรงงานผ่านทีวี · ไม่ผูกกับค่ากลาง/แต่ละเครื่อง"],
  alerts: ["จอเด้งและสรุปเช้า", "เด้งเต็มจอพร้อมรูปสินค้าเมื่อมีเหตุการณ์ และสรุปงานรวมทุกแผนกตอนเช้า"],
  sound: ["เสียง", "เสียงบนทีวีเมื่องานใหม่ งานเสร็จ หรือกล่องแดง · ไฟล์เสียงใช้ร่วมกันทุกเครื่อง"],
  options: ["กลางคืนและตัวเลือก", "ช่วงที่ไม่ต้องวนจอ และเวลาที่ทีวีรอก่อนทำอะไร"],
  preview: ["ดูตัวอย่างจอ", "ดูจอทีวีจำลองตามค่าที่บันทึกไว้ ของค่ากลางหรือแต่ละเครื่อง"],
};

/** หัวหน้าย่อย: ‹ กลับหน้าแรก + ชื่อ + คำอธิบาย */
export function TvDetailHeader({ tab, onBack, backOnly = false }: { tab: string; onBack: () => void; backOnly?: boolean }) {
  const [title, hint] = TV_DETAIL_TITLE[tab] ?? [tvPageTitle(), ""];
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={onBack} className="self-start py-1 text-sm text-blue-700 hover:underline">‹ กลับหน้าแรก</button>
      {!backOnly && <h1 className="m-0 text-[26px] font-bold text-slate-900">{title}</h1>}
      {!backOnly && hint && <p className="m-0 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

type DevState = "on" | "quiet" | "off" | "never" | "revoked" | "inuse";
const CHIP: Record<DevState, [string, string, string]> = {
  on: ["เปิดอยู่", "On", "bg-green-100 text-green-800"],
  quiet: ["เงียบไปสักพัก", "Quiet for a while", "bg-amber-100 text-amber-800"],
  off: ["หลุด / ปิดอยู่", "Offline / off", "bg-red-100 text-red-800"],
  never: ["ยังไม่เคยเปิด", "Never opened", "bg-slate-100 text-slate-600"],
  revoked: ["ยกเลิกลิงก์แล้ว", "Link revoked", "bg-slate-200 text-slate-700"],
  inuse: ["มีคนใช้เครื่องอยู่", "Computer in use", "bg-sky-100 text-sky-800"],
};
/** สถานะเครื่องจากเวลาเห็นล่าสุด (เปิดอยู่ ≤3 นาที · เงียบ ≤ offlineMin · เกินนั้น = หลุด) */
export function tvDeviceState(d: TvDevice, offlineMin: number, now = Date.now()): DevState {
  if (d.revoked_at) return "revoked";
  if (!d.last_seen_at) return "never";
  const mins = (now - new Date(d.last_seen_at).getTime()) / 60_000;
  if (mins <= 3) return "on";
  // สกรีนเซฟเวอร์ Windows: ไม่ส่งสัญญาณตอนมีคนใช้เครื่อง = ปกติ ไม่ใช่หลุด
  if (isScreensaverAgent(d.last_agent)) return "inuse";
  return mins <= offlineMin ? "quiet" : "off";
}
/** บรรทัดสถานะใต้ชื่อ — ข้อความตามดีไซน์ ("กำลังแสดง: <แผนก>" ยังไม่มีข้อมูลจากทีวี → ดู docs/tv-home-open-questions.md) */
const NOW_TEXT: Record<DevState, [string, string]> = {
  on: ["", ""],
  quiet: ["ไม่เห็นสัญญาณสักพัก · ลองเช็กไฟ/เน็ต", "No signal for a while · check power/network"],
  off: ["ไม่เห็นสัญญาณนานแล้ว · ลองเช็กไฟ/เน็ต", "No signal for a long time · check power/network"],
  never: ["ยังไม่เคยเปิด · เอาลิงก์ไปใส่ในกล่อง", "Never opened · put the link into the box"],
  revoked: ["ยกเลิกลิงก์แล้ว", "Link revoked"],
  inuse: ["สกรีนเซฟเวอร์ · ขึ้นจอเองตอนเครื่องว่าง", "Screensaver · shows when the computer is idle"],
};

const ago = (s: string | null) => {
  if (!s) return "ยังไม่เคยเปิด";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60_000);
  if (m < 1) return "เมื่อสักครู่";
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 1440) return `${Math.round(m / 60)} ชม.ที่แล้ว`;
  return `${Math.round(m / 1440)} วันที่แล้ว`;
};
/** "Android 9 · MiBOX4" แบบย่อจาก user agent (อ่านไม่ออก = ตัด 60 ตัวแรก) */
export function shortAgent(ua: string | null): string {
  if (!ua) return "ยังไม่เคยเปิด";
  const scr = ua.match(/ERPScreensaver\/([\d.]+)/i);
  if (scr) return `Windows · ${tr("สกรีนเซฟเวอร์", "Screensaver")} v${scr[1]}`;
  const os = ua.match(/Android\s+[\d.]+/)?.[0]?.replace(/(\d+)\.\d+(\.\d+)?/, "$1");
  const model = ua.match(/;\s*([^;)]+?)\s+Build\//)?.[1]?.trim();
  if (os && model) return `${os} · ${model}`;
  if (os) return os;
  return ua.slice(0, 60);
}
/** "ถึง 15:00 น." (วันอื่น = ใส่วันที่) */
function untilText(a: TvAnnounce): string {
  if (!a.until) return "จนกว่าจะเอาลง";
  const d = new Date(a.until);
  const tz = { timeZone: "Asia/Bangkok" } as const;
  const sameDay = d.toLocaleDateString("th-TH", tz) === new Date().toLocaleDateString("th-TH", tz);
  const hm = d.toLocaleTimeString("th-TH", { ...tz, hour: "2-digit", minute: "2-digit" });
  return sameDay ? `ถึง ${hm} น.` : `ถึง ${d.toLocaleDateString("th-TH", { ...tz, day: "numeric", month: "short" })} ${hm} น.`;
}

/** แถบประกาศขนาดการ์ด (ไม่ย่อจากจอ 1920) — สี/ฟอนต์/ตัววิ่ง/แอนิเมชันเข้า ตามธีมประกาศจริง (announceSkin เดียวกับทีวี) */
function HomeAnnounceBar({ text, style, look, at }: { text: string; style: TvAnnounceStyle; look: TvLookFlags; at: "top" | "bottom" }) {
  const k = announceSkin(text, look, style, at);
  return (
    <TvLookProvider look={look}>
      <div className="flex">
      <Ticker text={text} label="ประกาศ" icon="i:speakerphone" bg={k.colors.bg} height={52} fontSize={19}
        skin={{ fg: k.colors.fg, badgeBg: k.colors.badgeBg, badgeFg: k.colors.badgeFg, border: k.colors.border, font: k.colors.font, run: k.run, dur: k.dur, anim: k.anim }} />
      </div>
      <style>{`@keyframes tvMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}${TV_ANN_KEYFRAMES}`}</style>
    </TvLookProvider>
  );
}

const outBtn = "inline-flex h-9 items-center rounded-[9px] border border-slate-300 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";

export type TvAdminHomeProps = {
  settings: TvSettings;
  devices: TvDevice[];
  trash: TvDevice[];
  showTrash: boolean;
  onToggleTrash: () => void;
  /** kind "pc" = มินิพีซีที่ลงสกรีนเซฟเวอร์ → กล่องลิงก์บอกให้วางในโปรแกรม + ปุ่มโหลดตัวติดตั้ง */
  newLink: { url: string; kind?: TvDeviceKind } | null;
  /** ตัวติดตั้งสกรีนเซฟเวอร์รุ่นล่าสุด (null = อ่านไม่ได้ตอนนี้) */
  screensaver: ScreensaverRelease | null;
  onCopyLink: (url: string) => void;
  onCloseLink: () => void;
  announce: TvAnnounce | null;
  announceStyle: TvAnnounceStyle;
  announceLook: TvLookFlags;
  announceAt: "top" | "bottom";
  urgentNow: TvUrgent | null;
  urgentAnim: TvUrgentAnim | null;
  urgentLive: number;
  urgentScheduled: number;
  onOpen: (tab: TvHomeGroup | "urgent") => void;
  onAdd: (kind: TvDeviceKind) => void;
  onPreview: (d: TvDevice) => void;
  onSetup: (d: TvDevice) => void;
  onRename: (d: TvDevice) => void;
  onRevoke: (d: TvDevice) => void;
  onRestore: (d: TvDevice) => void;
  onRotate: (d: TvDevice) => void;
  onDelete: (d: TvDevice) => void;
  onUndelete: (d: TvDevice) => void;
};

export function TvAdminHome(p: TvAdminHomeProps) {
  const { settings: st, devices } = p;
  const offlineMin = st.offlineMin;
  // สกรีนเซฟเวอร์ (มินิพีซี) แยกไปกล่องของตัวเอง — รู้จาก user agent ตอนเครื่องต่อเข้ามา (ยังไม่เคยต่อ = อยู่ในรายการทีวีก่อน)
  const pcs = devices.filter((d) => isScreensaverAgent(d.last_agent));
  const tvs = devices.filter((d) => !isScreensaverAgent(d.last_agent));
  const onCount = tvs.filter((d) => tvDeviceState(d, offlineMin) === "on").length;
  const [adding, setAdding] = useState(false);
  const ss = p.screensaver;
  const add = (k: TvDeviceKind) => { setAdding(false); p.onAdd(k); };
  const plOn = st.playlist.filter((x) => x.on).map((x) => deptByKey(x.dept)?.label ?? x.dept);
  const os = st.overscan;
  const groups: [TvHomeGroup, string, string, string][] = [
    ["playlist", "i:refresh", "จอที่วนบนทีวี", `วน ${plOn.length} จอ · ${plOn.slice(0, 3).join(" → ")}${plOn.length > 3 ? " …" : ""}`],
    ["look", "i:palette", "หน้าตาจอและขอบจอ", `${themeLabel(st.look.theme)} · แอนิเมชัน ${TV_ANIM_LABEL[st.look.mode]} · ${hasOverscan(os) ? `เว้นขอบ ${overscanLabel(os).replace("ทุกด้าน ", "")}` : "ไม่เว้นขอบ"}`],
    ["announce", "i:mail", "ประกาศ", `${p.announce ? "ประกาศขึ้นทีวี 1 รายการ" : "ไม่มีประกาศขึ้นทีวี"} · ประกาศด่วนขึ้นจอ ${p.urgentLive}`],
    ["alerts", "i:bell", "จอเด้งและสรุปเช้า", `จอเด้ง ${st.popup.on ? "เปิด" : "ปิด"} · สรุปเช้า ${st.morning.on ? `${st.morning.at} น.` : "ปิด"}`],
    ["sound", "i:volume", "เสียง", `เสียง ${st.sound.on ? `เปิด · ความดัง ${st.sound.volume}%` : "ปิด"} · เตือนกล่องแดง ${st.sound.alert ? "เปิด" : "ปิด"}`],
    ["options", "i:moon", "กลางคืนและตัวเลือก", `กลางคืน ${st.night.on ? `${st.night.from}–${st.night.to}` : "ปิด"} · แจ้ง Discord เมื่อเงียบเกิน ${offlineMin} นาที`],
    ["preview", "i:player-play", "ดูตัวอย่างจอ", "ดูจอทีวีจำลองของค่ากลางหรือแต่ละเครื่อง"],
  ];

  /** แถวเครื่อง 1 เครื่อง (ใช้ทั้งรายการทีวีและกล่องสกรีนเซฟเวอร์) */
  const row = (d: TvDevice) => {
    const s = tvDeviceState(d, offlineMin);
    const lit = s === "on";
    const own = overrideGroups(cleanTvOverride(d.settings_override));
    const now = tr(NOW_TEXT[s][0], NOW_TEXT[s][1]);
    return (
      <div key={d.id} className={`flex flex-wrap items-center gap-3.5 rounded-[14px] border border-slate-200 bg-white p-3.5 ${s === "revoked" ? "opacity-70" : ""}`}>
        {/* รูปย่อจอ (สัญลักษณ์ · เปิดอยู่ = จอมืดสีฟ้า · อื่น ๆ = เทา) */}
        <div aria-hidden className={`flex h-[76px] w-[118px] flex-none flex-col gap-[3px] rounded-lg p-1.5 ${lit ? "bg-[#0B1220]" : "bg-gray-400"}`}>
          <div className="flex gap-[3px]">{[0, 1, 2].map((i) => <span key={i} className={`h-3.5 flex-1 rounded-[3px] ${lit ? "bg-sky-400" : "bg-gray-300"}`} />)}</div>
          <div className="flex flex-1 gap-[3px]"><span className={`flex-[2] rounded-[3px] ${lit ? "bg-[#1F2A44]" : "bg-[#B6BCC6]"}`} /><span className={`flex-1 rounded-[3px] ${lit ? "bg-[#1E3A5F]" : "bg-[#B6BCC6]"}`} /></div>
        </div>
        <div className="flex min-w-[200px] flex-1 flex-col gap-[5px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-slate-900">{d.name}</span>
            <span className="text-xs text-gray-400">{tr("ลิงก์ลงท้าย", "Link ends")} …{d.token_hint}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CHIP[s][2]}`}>{tr(CHIP[s][0], CHIP[s][1])}</span>
            {ss && isOlderVersion(screensaverVersionOf(d.last_agent), ss.version) && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800" title={tr("ปกติโปรแกรมอัปเดตเองตอนเปิดเครื่อง · ถ้าค้างนาน ลองรีสตาร์ตเครื่องหรือลงตัวติดตั้งใหม่", "The app normally updates itself at startup · if it stays old, restart the PC or reinstall")}>{tr(`มีรุ่นใหม่ v${ss.version}`, `Update v${ss.version} available`)}</span>}
          </div>
          {now && <span className="text-[13px] text-gray-700">{now}</span>}
          <span className="text-xs text-gray-500">{tr("เห็นล่าสุด", "Last seen")} {ago(d.last_seen_at)} · {shortAgent(d.last_agent)}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {own.length
              ? own.map((g) => <span key={g} className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs text-violet-800">{tr("ตั้งเอง", "Custom")}: {TV_SETTING_GROUPS[g].label}</span>)
              : <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">{tr("ใช้ค่ากลางทั้งหมด", "Uses all defaults")}</span>}
            <button type="button" className="px-1 text-xs text-blue-700 underline" onClick={() => p.onSetup(d)}>{tr("ตั้งค่าเครื่องนี้", "Set up this device")}</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={outBtn} onClick={() => p.onPreview(d)}>{tr("ดูตัวอย่าง", "Preview")}</button>
          <button type="button" className={outBtn} onClick={() => p.onRename(d)}>{tr("เปลี่ยนชื่อ", "Rename")}</button>
          {d.revoked_at
            ? <button type="button" className="inline-flex h-9 items-center rounded-[9px] border border-blue-200 bg-blue-50 px-3 text-[13px] text-blue-700 hover:bg-blue-100" onClick={() => p.onRestore(d)}>{tr("คืนสิทธิ์", "Restore")}</button>
            : <button type="button" className={outBtn} onClick={() => p.onRevoke(d)}>{tr("ยกเลิกลิงก์", "Revoke link")}</button>}
          <button type="button" className={outBtn} onClick={() => p.onRotate(d)}>{tr("ออกลิงก์ใหม่", "New link")}</button>
          <button type="button" aria-label={tr(`ลบ ${d.name}`, `Delete ${d.name}`)} className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-red-200 bg-white text-red-700 hover:bg-red-50" onClick={() => p.onDelete(d)}><Icon value="i:trash" size={16} /></button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* หัวเรื่อง */}
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 flex items-center gap-2.5 text-[28px] font-bold text-slate-900"><Icon value="i:device-tv#2563eb" size={28} />{tvPageTitle()}</h1>
          <p className="m-0 text-sm text-slate-500">{tr("จอสถานะแผนกบนทีวีและมินิพีซี (ตัวเลขชุดเดียวกับหน้า /status) · ดูอย่างเดียว ไม่ต้องล็อกอิน", "Department status on TVs and mini PCs (same numbers as /status) · view only, no login")}</p>
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-green-100 px-3 py-0.5 text-[13px] font-semibold text-green-800">
            <span className="h-2 w-2 rounded-full bg-green-600" />{tr(`ทีวีเปิดอยู่ ${onCount} จาก ${tvs.length} เครื่อง`, `${onCount} of ${tvs.length} TVs on`)}{pcs.length > 0 && tr(` · สกรีนเซฟเวอร์ ${pcs.length} เครื่อง`, ` · ${pcs.length} screensaver PCs`)}
          </span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/admin/tv/setup" className="inline-flex h-[42px] items-center rounded-[10px] border border-slate-300 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">วิธีตั้งกล่อง Mi Box</Link>
          <Link href="/admin/tv/editor" className="inline-flex h-[42px] items-center rounded-[10px] bg-blue-600 px-[18px] text-sm font-semibold text-white hover:bg-blue-700">จัดจอ (ลากวาง)</Link>
        </div>
      </div>

      {/* ลิงก์ใหม่ (โชว์ครั้งเดียว) */}
      {p.newLink && (
        <div className="flex flex-col gap-2.5 rounded-[14px] border-2 border-emerald-400 bg-emerald-50 p-4">
          <div className="font-semibold text-emerald-950">{p.newLink.kind === "pc" ? tr("ลิงก์มินิพีซี (โชว์ครั้งเดียว — คัดลอกเก็บไว้ตอนนี้)", "Mini PC link (shown once — copy it now)") : tr("ลิงก์ทีวี (โชว์ครั้งเดียว — คัดลอกเก็บไว้ตอนนี้)", "TV link (shown once — copy it now)")}</div>
          <div className="break-all rounded-[10px] bg-white px-3 py-2.5 font-mono text-[13px]">{p.newLink.url}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${outBtn} h-[38px] px-3.5`} onClick={() => p.onCopyLink(p.newLink!.url)}>{tr("คัดลอกลิงก์", "Copy link")}</button>
            {p.newLink.kind === "pc" && ss && <a className={`${outBtn} h-[38px] gap-1.5 px-3.5`} href={ss.url} download><Icon value="i:download" size={15} />{tr(`โหลดตัวติดตั้ง v${ss.version}`, `Download installer v${ss.version}`)}</a>}
            <a className={`${outBtn} h-[38px] px-3.5`} href={p.newLink.url} target="_blank" rel="noreferrer">{tr("ลองเปิด", "Try it")}</a>
            <button type="button" className={`${outBtn} h-[38px] px-3.5`} onClick={p.onCloseLink}>{tr("ปิด", "Close")}</button>
          </div>
          <div className="text-xs text-emerald-800">{p.newLink.kind === "pc"
            ? tr("ติดตั้งโปรแกรมสกรีนเซฟเวอร์บนมินิพีซี แล้ววางลิงก์นี้ในช่องลิงก์ทีวีของโปรแกรม · ลิงก์เก่าจะใช้ไม่ได้ถ้าออกลิงก์ใหม่", "Install the screensaver on the mini PC, then paste this link into its TV link box · the old link stops working if you issue a new one")
            : tr("ใส่ลิงก์นี้เป็น “หน้าเริ่มต้น” ของแอปเบราว์เซอร์บนกล่อง Mi Box · ลิงก์เก่าจะใช้ไม่ได้ถ้าออกลิงก์ใหม่", "Set this link as the start page of the browser app on the Mi Box · the old link stops working if you issue a new one")}</div>
        </div>
      )}

      {/* การ์ดตัวอย่างประกาศ */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2 rounded-[14px] border border-slate-200 bg-white px-[18px] py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-slate-500">ประกาศขึ้นทีวี · ตัวอย่างบนจอ</span>
            <button type="button" className="text-[13px] text-blue-700 underline" onClick={() => p.onOpen("announce")}>แก้ประกาศ</button>
          </div>
          {p.announce ? <>
            <HomeAnnounceBar text={p.announce.text} style={p.announceStyle} look={p.announceLook} at={p.announceAt} />
            <span className="text-xs text-amber-700">{untilText(p.announce)}</span>
          </> : <div className="rounded-[10px] border border-dashed border-slate-300 p-4 text-center text-sm text-slate-400">ตอนนี้ไม่มีประกาศขึ้นทีวี</div>}
        </div>
        <div className="flex min-w-0 flex-col gap-2 rounded-[14px] border border-slate-200 bg-white px-[18px] py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-slate-500">ประกาศด่วน · ตัวอย่างบนจอ</span>
            <button type="button" className="text-[13px] text-blue-700 underline" onClick={() => p.onOpen("urgent")}>จัดการ</button>
          </div>
          {p.urgentNow && p.urgentAnim
            ? <UrgentPreview item={p.urgentNow} anim={p.urgentAnim} />
            : <div className="rounded-[10px] border border-dashed border-slate-300 px-4 py-7 text-center text-sm text-slate-400">ตอนนี้ไม่มีประกาศด่วนบนจอ</div>}
          <span className="text-xs text-slate-500">{p.urgentLive} ขึ้นจออยู่ · {p.urgentScheduled} ตั้งเวลาไว้</span>
        </div>
      </div>

      {/* เครื่องทีวี */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-lg font-semibold text-slate-900">{tr("เครื่องทีวี", "TVs")}</h2>
          <button type="button" aria-expanded={adding} onClick={() => setAdding((v) => !v)} className="h-[38px] rounded-[10px] border border-dashed border-blue-300 bg-[#F8FBFF] px-3.5 text-sm text-blue-700 hover:bg-blue-50">{tr("+ เพิ่มเครื่อง", "+ Add device")}</button>
        </div>
        {/* เลือกชนิดเครื่องก่อนสร้างลิงก์ (ข้อเสนอ 5 · เจ้าของเลือก 2026-12-15) */}
        {adding && (
          <div className="grid grid-cols-1 gap-2.5 rounded-[14px] border border-blue-200 bg-[#F8FBFF] p-3 sm:grid-cols-2">
            {([
              ["tv", "i:device-tv", tr("กล่อง Mi Box / ทีวี", "Mi Box / TV"), tr("เปิดลิงก์ในแอปเบราว์เซอร์บนกล่อง โชว์ตลอดเวลา", "Opens the link in a browser app on the box, always on")],
              ["pc", "i:device-desktop", tr("มินิพีซี Windows (สกรีนเซฟเวอร์)", "Windows mini PC (screensaver)"), tr("ลงโปรแกรมสกรีนเซฟเวอร์ ขึ้นจอเองตอนเครื่องว่าง", "Install the screensaver, shows when the PC is idle")],
            ] as [TvDeviceKind, string, string, string][]).map(([k, icon, title, hint]) => (
              <button key={k} type="button" onClick={() => add(k)} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-blue-400">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-blue-50 text-blue-700"><Icon value={`${icon}#1d4ed8`} size={20} /></span>
                <span className="flex min-w-0 flex-col gap-0.5"><span className="text-sm font-semibold text-slate-900">{title}</span><span className="text-xs text-slate-500">{hint}</span></span>
              </button>
            ))}
          </div>
        )}
        {!tvs.length ? (
          <EmptyState icon={<Icon value="i:device-tv" size={32} />} title={tr("ยังไม่มีทีวี", "No TVs yet")} hint={tr("สร้างลิงก์ 1 อันต่อทีวี 1 เครื่อง แล้วเอาไปเปิดบนกล่อง Mi Box", "Create one link per TV and open it on the Mi Box")} onCreate={() => add("tv")} createLabel={tr("สร้างลิงก์ทีวี", "Create TV link")} />
        ) : (
          <div className="flex flex-col gap-3">
            {tvs.map(row)}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          {p.trash.length > 0 && <button type="button" className={`${outBtn} h-[38px] px-3.5`} onClick={p.onToggleTrash}>ถังขยะ ({p.trash.length})</button>}
          <Link href="/admin/discord?tab=events" className={`${outBtn} ml-auto h-[38px] px-3.5`}>แจ้ง Discord เมื่อทีวีหลุด (เหตุการณ์ที่ 9)</Link>
        </div>
        {p.showTrash && p.trash.length > 0 && (
          <div className="flex flex-col rounded-xl border border-dashed border-slate-300 bg-slate-50">
            {p.trash.map((d) => (
              <div key={d.id} className="flex items-center gap-2.5 px-3.5 py-3 text-sm">
                <span className="flex-1 text-slate-600">{d.name} <span className="text-xs text-slate-400">ลบเมื่อ {ago(d.deleted_at)}</span></span>
                <button type="button" className={`${outBtn} h-[34px]`} onClick={() => p.onUndelete(d)}>กู้คืน</button>
              </div>
            ))}
          </div>
        )}
        <p className="m-0 text-xs text-gray-500">ทีวีส่งสัญญาณทุกครั้งที่ดึงข้อมูล (ทุก 1 นาที) · เงียบเกิน {offlineMin} นาทีนอกช่วงกลางคืน = ขึ้น “เงียบไปสักพัก” และแจ้ง Discord</p>
      </section>

      {/* สกรีนเซฟเวอร์ (มินิพีซี Windows) — โหลดตัวติดตั้ง · เครื่องที่ลงแล้ว · วิธีติดตั้ง (เจ้าของเลือก 2026-12-15 แบบ ก + ข้อเสนอ 1-5) */}
      <section className="flex flex-col gap-3 rounded-[14px] border border-blue-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon value="i:device-desktop#1d4ed8" size={22} /></span>
          <div className="flex min-w-[200px] flex-1 flex-col gap-0.5">
            <h2 className="m-0 text-lg font-semibold text-slate-900">{tr("สกรีนเซฟเวอร์ (มินิพีซี Windows)", "Screensaver (Windows mini PC)")}</h2>
            <span className="text-[13px] text-slate-500">{tr("เครื่องว่างเมื่อไหร่ ขึ้นจอทีวีโรงงานเอง · จอโชว์อะไร = ตั้งที่ จัดจอ / รายการวน เหมือนทีวี", "Shows the factory TV screen whenever the PC is idle · what it shows = set in the editor / playlist, same as TVs")}{ss && tr(` · รุ่นล่าสุด ${ss.version}`, ` · latest ${ss.version}`)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ss
              ? <a href={ss.url} download className="inline-flex h-[38px] items-center gap-1.5 rounded-[10px] bg-blue-600 px-3.5 text-sm font-semibold text-white hover:bg-blue-700"><Icon value="i:download#ffffff" size={16} />{tr("โหลดตัวติดตั้ง", "Download installer")}{ss.size ? ` (${Math.round(ss.size / 1_048_576)} MB)` : ""}</a>
              : <span className="inline-flex h-[38px] items-center rounded-[10px] bg-slate-100 px-3.5 text-[13px] text-slate-500">{tr("อ่านรุ่นล่าสุดไม่ได้ตอนนี้ ลองรีเฟรชอีกที", "Couldn't read the latest version, try refreshing")}</span>}
            <button type="button" className={`${outBtn} h-[38px] gap-1.5 px-3.5`} onClick={() => add("pc")}><Icon value="i:plus" size={15} />{tr("เพิ่มมินิพีซี", "Add mini PC")}</button>
          </div>
        </div>
        {pcs.length
          ? <div className="flex flex-col gap-3">{pcs.map(row)}</div>
          : <div className="rounded-[10px] border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-400">{tr("ยังไม่มีมินิพีซีต่อเข้ามา · เครื่องที่เพิ่มแล้วจะย้ายมาอยู่ที่นี่เองหลังโปรแกรมต่อครั้งแรก", "No mini PCs connected yet · added PCs move here after the app connects the first time")}</div>}
        <details className="rounded-[10px] bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
          <summary className="cursor-pointer font-semibold text-slate-900">{tr("วิธีติดตั้ง 3 ขั้น", "Install in 3 steps")}</summary>
          <ol className="m-0 mt-2 flex list-decimal flex-col gap-1.5 pl-5">
            <li>{tr("กด “เพิ่มมินิพีซี” ตั้งชื่อ แล้วกด “คัดลอกลิงก์” (ลิงก์โชว์ครั้งเดียว · ลืมคัดลอก = กด “ออกลิงก์ใหม่” ที่เครื่องนั้น)", "Click “Add mini PC”, name it, then “Copy link” (shown once · missed it = “New link” on that device)")}</li>
            <li>{tr("โหลดตัวติดตั้งแล้วเปิด · ถ้า Windows ขึ้นจอสีฟ้าเตือน กด “ข้อมูลเพิ่มเติม” › “เรียกใช้อยู่ดี” (โปรแกรมยังไม่ได้ซื้อใบรับรอง Windows เลยเตือน)", "Download and open the installer · if Windows shows a blue warning, click “More info” › “Run anyway” (the app isn't code-signed yet)")}</li>
            <li>{tr("วางลิงก์ในโปรแกรม › ตั้งเวลาว่างก่อนขึ้นจอ · หลังจากนั้นโปรแกรมอัปเดตตัวเองเมื่อมีรุ่นใหม่", "Paste the link into the app › set the idle time · after that the app updates itself")}</li>
          </ol>
          <p className="m-0 mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{tr("โหลดตัวติดตั้งจากปุ่มในหน้านี้เท่านั้น · ไฟล์ชื่อเดียวกันที่ได้จากที่อื่น อย่าเปิด", "Only download the installer from this page · don't open a same-named file from anywhere else")}</p>
        </details>
      </section>

      {/* ตั้งค่า */}
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-lg font-semibold text-slate-900">ตั้งค่า</h2>
        <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>
          {groups.map(([key, icon, title, sum]) => (
            <button key={key} type="button" onClick={() => p.onOpen(key)} className="flex items-center gap-3.5 rounded-[14px] border border-slate-200 bg-white p-4 text-left hover:border-blue-300">
              <span className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon value={`${icon}#1d4ed8`} size={22} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="text-base font-semibold text-slate-900">{title}</span>
                <span className="text-[13px] leading-normal text-slate-500">{sum}</span>
              </span>
              <span className="text-xl text-gray-400">›</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
