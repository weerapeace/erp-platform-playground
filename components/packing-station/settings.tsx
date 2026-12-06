"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useMediaQuery } from "@/lib/use-media-query";
import { SectionBlock, SectionJumpNav, useSectionSpy, type JumpSection } from "@/components/section-jump-nav";
import { StepGuideModal, type GuideStep } from "@/components/page-guide/step-guide";
import { CLIP_LONG_WARN_MIN, CLIP_MIN_CHOICES, CLIP_MIN_RANGE, CAP_MIN_RANGE, clipMinLabel, estimateClipSize, type PackClipConfig } from "@/lib/packing-config";
import { SoundSettings } from "./sound-settings";
import type { usePackSoundBank } from "./sound-bank";
import { ScannerTest } from "./scanner-test";
import { UrgentAlertSettings } from "./urgent-settings";
import { storageInfo } from "./clip-store";
import { folderState, folderSupported, forgetFolder, pickFolder, regrantFolder, testFolder, type FolderState } from "./clip-folder";

/**
 * ⚙️ ตั้งค่าสถานีแพ็ค — จำในเครื่องนี้ (แต่ละโต๊ะตั้งต่างกันได้: ชื่อโต๊ะ / กล้อง / เปิดเสียง + ความดังรวม / ที่เก็บคลิป)
 *    ชุดเสียง (ไฟล์ + ความดังต่อเสียง) + ความยาวคลิป + เพดานเวลา ใช้ร่วมทุกโต๊ะ (หัวหน้าแก้)
 * 2026-12-06 (สเปก 6 ธ.ค. ข้อ 1.10 / 4): เมนูหัวข้อกดแล้วเลื่อนไป (ของกลาง SectionJumpNav) · ที่เก็บคลิป + ปุ่มวิธีตั้งค่า + ทดสอบ
 *   + โฟลเดอร์ในเครื่อง/ไดรฟ์ NAS (clip-folder · ข้อเสนอ 1) · ความยาวคลิปเป็นนาที ตั้งได้ (ค่ากลาง /api/packing/config) · เพดานเวลาต่อออเดอร์ (ข้อเสนอ 4)
 */
/** ที่จำค่าในเครื่อง (localStorage) */
const MP = "erp.packing.station.v1";
export const KEEP_DAY_CHOICES = [7, 14, 30, 60, 90] as const;

export type StationSettingsValue = {
  station: string;        // ชื่อโต๊ะ เช่น "โต๊ะ 1"
  deviceId: string;       // กล้องที่ใช้ ("" = อัตโนมัติ)
  record: boolean;        // อัดคลิป
  sound: boolean;         // เสียงตอบรับ
  soundVolume: number;    // ความดังรวมของเครื่องนี้ 0–1 (ชุดเสียงตั้งกลาง)
  camScan: boolean;       // อ่านบาร์โค้ดจากกล้อง (มือถือ)
  screenFlash: boolean;   // ไฟเต็มจอเขียว/แดง + สั่น (ข้อเสนอ 4 รอบมือถือ)
  wakeLock: boolean;      // จอไม่ดับระหว่างอยู่หน้าสถานี (ข้อเสนอ 2 รอบมือถือ)
  keepDays: number;       // เก็บคลิปในเครื่องกี่วัน
  showPackaging: boolean; // โชว์บรรจุภัณฑ์ที่ต้องใส่ใต้สินค้า (รอบ 6 · สวิตช์ในหน้าเช็กของ)
  arrangeOnFinish: boolean; // แพ็คเสร็จ → กด "พร้อมส่ง" ให้ร้านอัตโนมัติ (หลังพ้นเวลาย้อนกลับ 10 วิ) + ปุ่มพิมพ์ใบปะหน้า (2026-11-30 · ค่าเริ่ม ปิด)
  clipStore: "browser" | "folder"; // ที่เก็บคลิป: ในเบราว์เซอร์อย่างเดียว / + สำเนาลงโฟลเดอร์ (2026-12-06)
};

export const DEFAULT_SETTINGS: StationSettingsValue = { station: "", deviceId: "", record: true, sound: true, soundVolume: 1, camScan: false, screenFlash: true, wakeLock: true, keepDays: 14, showPackaging: true, arrangeOnFinish: false, clipStore: "browser" };

export function loadSettings(): StationSettingsValue {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(MP) : null;
    if (!raw) return DEFAULT_SETTINGS;
    const v = JSON.parse(raw) as Partial<StationSettingsValue>;
    return {
      station: typeof v.station === "string" ? v.station.slice(0, 40) : "",
      deviceId: typeof v.deviceId === "string" ? v.deviceId : "",
      record: v.record !== false, sound: v.sound !== false, camScan: v.camScan === true,
      screenFlash: v.screenFlash !== false, wakeLock: v.wakeLock !== false, showPackaging: v.showPackaging !== false, arrangeOnFinish: v.arrangeOnFinish === true,
      soundVolume: Number.isFinite(Number(v.soundVolume)) ? Math.min(1, Math.max(0, Number(v.soundVolume))) : 1,
      keepDays: (KEEP_DAY_CHOICES as readonly number[]).includes(Number(v.keepDays)) ? Number(v.keepDays) : 14,
      clipStore: v.clipStore === "folder" ? "folder" : "browser",
    };
  } catch { return DEFAULT_SETTINGS; }
}

export function saveSettings(v: StationSettingsValue) {
  try { localStorage.setItem(MP, JSON.stringify(v)); } catch { /* โหมดส่วนตัว — ไม่เป็นไร */ }
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4" />
      <span><span className="block text-sm font-medium text-slate-800">{label}</span>{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
    </label>
  );
}

const SECTIONS: JumpSection[] = [
  { id: "pk-set-table", label: "โต๊ะและกล้อง", tone: "slate" },
  { id: "pk-set-clip", label: "อัดคลิป", tone: "rose" },
  { id: "pk-set-store", label: "ที่เก็บคลิป", tone: "blue" },
  { id: "pk-set-screen", label: "หน้าจอและเสียง", tone: "violet" },
  { id: "pk-set-scan", label: "เครื่องสแกน", tone: "teal" },
  { id: "pk-set-ship", label: "งานส่งด่วน / พร้อมส่ง", tone: "amber" },
  { id: "pk-set-finish", label: "วิธีจบออเดอร์", tone: "emerald" },
];

const gb = (b: number) => `${(b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1)} GB`;

const STORE_GUIDE: GuideStep[] = [
  { icon: "info", title: "เลือกว่าจะเก็บคลิปไว้ที่ไหน", body: <>“ในเบราว์เซอร์เครื่องนี้” ใช้ได้ทันที ไม่ต้องตั้งอะไร แต่ถ้าล้างประวัติเบราว์เซอร์คลิปจะหาย · “โฟลเดอร์ในเครื่อง / ไดรฟ์ NAS” จะเก็บสำเนาเป็นไฟล์ ปลอดภัยกว่า (ใช้ได้กับ Chrome หรือ Edge บนคอมพิวเตอร์)</> },
  { icon: "folder", title: "ต่อไดรฟ์ NAS ให้เห็นในเครื่องก่อน (ถ้าจะใช้ NAS)", body: <>ให้คนดูแลเครื่องต่อไดรฟ์ NAS ให้ขึ้นเป็นไดรฟ์ เช่น <b>Z:</b> ใน “This PC” แล้วสร้างโฟลเดอร์ไว้ เช่น <b>Z:\คลิปแพ็ค\โต๊ะ1</b> · ถ้าเก็บในเครื่องนี้เลย สร้างโฟลเดอร์ใน D: หรือ Documents ก็ได้</> },
  { icon: "folder", title: "กด “เลือกโฟลเดอร์” แล้วเลือกโฟลเดอร์นั้น", body: <>หน้าต่างเลือกโฟลเดอร์จะเด้งขึ้น → เลือกโฟลเดอร์ที่สร้างไว้ → กด “เลือกโฟลเดอร์” → เบราว์เซอร์ถามว่าให้แก้ไฟล์ได้ไหม ให้กด <b>“แก้ไขไฟล์” / “อนุญาต”</b></> },
  { icon: "check", title: "กด “ทดสอบ” ให้ขึ้นว่าผ่าน", body: <>ระบบจะลองเขียนไฟล์ทดลอง 1 ไฟล์แล้วลบทิ้ง · ไม่ผ่านจะบอกสาเหตุและวิธีแก้ · ปิดเปิดเบราว์เซอร์ใหม่แล้วขึ้น “ต้องอนุญาตอีกครั้ง” ให้กดปุ่ม “อนุญาตอีกครั้ง” 1 ที</> },
];

export function StationSettings({ value, onChange, devices, canDetect, mime, soundBank, clipCfg, canManage, onClipCfg, onOpenClips }: {
  value: StationSettingsValue; onChange: (v: StationSettingsValue) => void; devices: MediaDeviceInfo[]; canDetect: boolean; mime: string; soundBank: ReturnType<typeof usePackSoundBank>;
  /** ค่ากลาง (ความยาวคลิป/เพดานเวลา) · canManage = หัวหน้าแก้ได้ (ตรวจซ้ำที่ API) */
  clipCfg: PackClipConfig; canManage: boolean; onClipCfg: (next: PackClipConfig) => Promise<boolean>;
  /** ไปแท็บ "คลิปในเครื่องนี้" (ค้นคลิปด้วยเลขออเดอร์) */ onOpenClips: () => void;
}) {
  const set = (patch: Partial<StationSettingsValue>) => onChange({ ...value, ...patch });
  const [askArrange, setAskArrange] = useState(false);
  const isPhone = useMediaQuery("(max-width: 1023px)");
  const spy = useSectionSpy(SECTIONS.map((s) => s.id), 110, { rememberKey: "packing-settings" });
  const nav = <SectionJumpNav sections={SECTIONS} activeId={spy.activeId} onJump={spy.jump} variant={isPhone ? "chips" : "side"} />;

  return (
    <div className="grid gap-3 lg:grid-cols-[180px_minmax(0,48rem)]">
      {isPhone ? <div className="sticky top-0 z-20 -mx-1 bg-white px-1 py-1.5">{nav}</div> : <div><div className="sticky top-3">{nav}</div></div>}
      <div className="grid gap-3">
        <p className="text-sm text-slate-500">ค่าในหน้านี้จำในเครื่องนี้ — แต่ละโต๊ะตั้งต่างกันได้ (ยกเว้นชุดเสียง ความยาวคลิป และเพดานเวลา ใช้ร่วมทุกโต๊ะ)</p>

        <SectionBlock id="pk-set-table" tone="slate" title="โต๊ะและกล้อง" bodyClassName="grid gap-2 p-3">
          <label className="grid gap-1">
            <span className="text-sm font-medium text-slate-800">ชื่อโต๊ะ / สถานี</span>
            <input value={value.station} onChange={(e) => set({ station: e.target.value.slice(0, 40) })} placeholder="เช่น โต๊ะ 1" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <span className="text-xs text-slate-500">ฝังในคลิป + ใช้ดูว่าโต๊ะไหนแพ็ค</span>
          </label>
          <label className="grid gap-1">
            <span className="text-sm font-medium text-slate-800">กล้อง</span>
            <select value={value.deviceId} onChange={(e) => set({ deviceId: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">อัตโนมัติ (มือถือ = กล้องหลัง)</option>
              {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `กล้อง ${i + 1}`}</option>)}
            </select>
            <span className="text-xs text-slate-500">ชนิดไฟล์ที่เครื่องนี้อัดได้: {mime ? mime.split(";")[0] : "อัดวิดีโอไม่ได้ (ลอง Chrome รุ่นใหม่)"}</span>
          </label>
        </SectionBlock>

        <SectionBlock id="pk-set-clip" tone="rose" title="อัดคลิป" bodyClassName="grid gap-2 p-3">
          <Toggle label="อัดคลิปตอนแพ็ค" hint={`ไม่เกิน ${clipMinLabel(clipCfg.clipMin)} ต่อออเดอร์ (ครบเวลาหยุดอัด แพ็คต่อได้) · ตัวหนังสือ (เลขออเดอร์/คนแพ็ค/เวลา) ฝังในคลิป`} checked={value.record} onChange={(v) => set({ record: v })} />
          <ClipConfigEditor cfg={clipCfg} canManage={canManage} onSave={onClipCfg} />
        </SectionBlock>

        <SectionBlock id="pk-set-store" tone="blue" title="ที่เก็บคลิป" bodyClassName="grid gap-2 p-3">
          <ClipStoreSettings value={value} set={set} onOpenClips={onOpenClips} />
        </SectionBlock>

        <SectionBlock id="pk-set-screen" tone="violet" title="หน้าจอและเสียง" bodyClassName="grid gap-2 p-3">
          <Toggle label="ไฟเต็มจอ + สั่น" hint="ยิงถูก = ขอบจอเขียว · ผิด = แดง + สั่น · เตือน = เหลือง — เห็นจากไกล ๆ ไม่ต้องอ่าน (สั่นได้เฉพาะ Android)" checked={value.screenFlash} onChange={(v) => set({ screenFlash: v })} />
          <Toggle label="จอไม่ดับระหว่างแพ็ค" hint="เปิดหน้าสถานีแพ็คไว้ จอมือถือ/แท็บเล็ตจะไม่ล็อกเอง (กินแบตเพิ่มนิดหน่อย)" checked={value.wakeLock} onChange={(v) => set({ wakeLock: v })} />
          <SoundSettings bank={soundBank} enabled={value.sound} volume={value.soundVolume} onEnabled={(v) => set({ sound: v })} onVolume={(v) => set({ soundVolume: v })} />
        </SectionBlock>

        <SectionBlock id="pk-set-scan" tone="teal" title="เครื่องสแกน" bodyClassName="grid gap-2 p-3">
          <ScannerTest />
          <Toggle label="อ่านบาร์โค้ดจากกล้อง (มือถือ)" hint={canDetect ? "ใช้กล้องตัวที่อัดคลิปอ่านใบปะหน้า/สินค้า — เหมาะกับมือถือที่ไม่มีเครื่องยิง" : "เครื่องนี้อ่านบาร์โค้ดจากกล้องไม่ได้ (iPhone) — ใช้เครื่องยิงหรือพิมพ์"} checked={value.camScan && canDetect} onChange={(v) => set({ camScan: v })} />
        </SectionBlock>

        <SectionBlock id="pk-set-ship" tone="amber" title="งานส่งด่วน / พร้อมส่ง" bodyClassName="grid gap-2 p-3">
          <UrgentAlertSettings />
          <Toggle label="แพ็คเสร็จ → กด “พร้อมส่ง” ให้ร้านเลย" hint="เฉพาะออเดอร์ Shopee / TikTok / Lazada ที่รอนัดส่ง · รอ 10 วิ (ช่วงกดย้อนกลับได้) แล้วนัดส่งด้วยวิธีที่จำไว้ของร้าน (ตั้งจากศูนย์ออเดอร์ครั้งแรก · ไม่เคยตั้ง = นัดรับรอบที่ร้านแนะนำ) · ขึ้นปุ่มพิมพ์ใบปะหน้าให้ · นัดแล้วย้อนจากระบบไม่ได้" checked={value.arrangeOnFinish} onChange={(v) => (v ? setAskArrange(true) : set({ arrangeOnFinish: false }))} />
          <ConfirmDialog open={askArrange} onClose={() => setAskArrange(false)} onConfirm={() => { setAskArrange(false); set({ arrangeOnFinish: true }); }} variant="danger"
            title="เปิด “แพ็คเสร็จ → พร้อมส่ง” ในเครื่องนี้?" confirmText="เปิดใช้"
            message="ทุกออเดอร์ที่จบด้วย “แพ็คเสร็จ” ในเครื่องนี้ ระบบจะกดพร้อมส่งกับร้านให้หลัง 10 วิ — ร้านแจ้งขนส่งทันทีและย้อนจากระบบไม่ได้ (ยกเลิกได้ที่ Seller Centre เท่านั้น) · กด “ย้อนกลับ” ภายใน 10 วิ = ไม่นัดส่ง" />
        </SectionBlock>

        <SectionBlock id="pk-set-finish" tone="emerald" title="วิธีจบออเดอร์ให้เร็ว" bodyClassName="p-3 text-xs text-slate-600">
          <ul className="list-disc space-y-0.5 pl-4">
            <li>ยิงใบปะหน้าใบถัดไป = จบใบเดิมอัตโนมัติ</li>
            <li>การ์ดบาร์โค้ดคำสั่ง (ปุ่ม "พิมพ์การ์ดคำสั่ง" ด้านบน) — แพ็คเสร็จ / มีปัญหา / อัดใหม่ / ข้าม / การ์ดกล่อง</li>
            <li>แป้นเหยียบ USB: ตั้งให้ส่งปุ่ม <b>F9</b> หรือ <b>Space</b></li>
            <li>ปุ่มเขียวใหญ่ หรือกด Spacebar</li>
          </ul>
        </SectionBlock>
        <div className="h-[30vh]" aria-hidden />
      </div>
    </div>
  );
}

/** ความยาวคลิป (นาที) + เพดานเวลาต่อออเดอร์ — ค่ากลางทุกโต๊ะ · คนทั่วไปเห็นอย่างเดียว */
function ClipConfigEditor({ cfg, canManage, onSave }: { cfg: PackClipConfig; canManage: boolean; onSave: (next: PackClipConfig) => Promise<boolean> }) {
  const [draft, setDraft] = useState(cfg);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(cfg); }, [cfg]);
  const dirty = draft.clipMin !== cfg.clipMin || draft.capMin !== cfg.capMin;
  const est = estimateClipSize(draft.clipMin, 300);
  const save = async () => { setSaving(true); await onSave(draft); setSaving(false); };
  return (
    <div className="grid gap-2 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-800">ความยาวคลิปต่อออเดอร์</span>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">ค่ากลางทุกโต๊ะ · หัวหน้าแก้</span>
      </div>
      {canManage ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {CLIP_MIN_CHOICES.map((m) => (
            <button key={m} type="button" onClick={() => setDraft({ ...draft, clipMin: m })} className={`rounded-full border px-3 py-1 text-sm ${draft.clipMin === m ? "border-sky-400 bg-sky-50 font-medium text-sky-800" : "border-slate-200 text-slate-600"}`}>{m} นาที</button>
          ))}
          <label className="inline-flex items-center gap-1 text-sm text-slate-600">หรือ
            <input type="number" min={CLIP_MIN_RANGE.min} max={CLIP_MIN_RANGE.max} step={0.5} value={draft.clipMin} onChange={(e) => setDraft({ ...draft, clipMin: Number(e.target.value) || CLIP_MIN_RANGE.min })} className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm" /> นาที
          </label>
        </div>
      ) : <p className="text-lg font-semibold text-slate-900">{clipMinLabel(cfg.clipMin)}</p>}
      <p className="text-xs text-slate-500">ครบเวลา = หยุดอัดเอง แพ็คต่อได้ตามปกติ · จอสถานีมีตัวนับถอยหลัง · ประมาณ {est.perOrderMb} MB ต่อออเดอร์ (ถ้าวันละ 300 ออเดอร์ ≈ {est.perDayGb} GB ต่อวัน)</p>
      {draft.clipMin > CLIP_LONG_WARN_MIN && <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800"><Icon name="warning" /> ตั้งยาวเกิน {CLIP_LONG_WARN_MIN} นาที กินที่เก็บคลิปมาก — เช็กพื้นที่ในหัวข้อ “ที่เก็บคลิป” ก่อน</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
        <span className="text-sm text-slate-700">เพดานเวลาต่อออเดอร์ในสรุปการทำงาน</span>
        {canManage
          ? <label className="inline-flex items-center gap-1 text-sm"><input type="number" min={CAP_MIN_RANGE.min} max={CAP_MIN_RANGE.max} value={draft.capMin} onChange={(e) => setDraft({ ...draft, capMin: Number(e.target.value) || CAP_MIN_RANGE.min })} className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm" /> นาที</label>
          : <b className="text-sm">{cfg.capMin} นาที</b>}
        <span className="w-full text-xs text-slate-500">ใบไหนนานกว่านี้ ถือว่าเครื่องค้าง/พัก — นับแค่เพดาน และขึ้นในรายการ “ควรตรวจ”</span>
      </div>
      {canManage && dirty && (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setDraft(cfg)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">ยกเลิก</button>
          <button type="button" disabled={saving} onClick={() => void save()} className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm text-white disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึกทุกโต๊ะ"}</button>
        </div>
      )}
    </div>
  );
}

/** ที่เก็บคลิป: ในเบราว์เซอร์ / + สำเนาลงโฟลเดอร์ (NAS) · สถานะ + พื้นที่ · ทดสอบ · อายุเก็บ · ปุ่มวิธีตั้งค่า */
function ClipStoreSettings({ value, set, onOpenClips }: { value: StationSettingsValue; set: (p: Partial<StationSettingsValue>) => void; onOpenClips: () => void }) {
  const toast = useToast();
  const [guide, setGuide] = useState(false);
  const [space, setSpace] = useState<{ used: number; quota: number } | null>(null);
  const [folder, setFolder] = useState<FolderState>({ status: "none", name: null });
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [supported, setSupported] = useState(false);
  const pickRef = useRef<HTMLButtonElement>(null);
  const refresh = useCallback(async () => { setSpace(await storageInfo()); setFolder(await folderState()); }, []);
  useEffect(() => { setSupported(folderSupported()); void refresh(); }, [refresh]);

  const choose = async () => {
    try {
      const name = await pickFolder();
      if (name) { set({ clipStore: "folder" }); toast.success(`ตั้งที่เก็บเป็นโฟลเดอร์ “${name}” แล้ว — กดทดสอบได้เลย`); setTest(null); }
    } catch (e) { toast.error((e as Error).message || "เลือกโฟลเดอร์ไม่สำเร็จ"); }
    void refresh();
  };
  const runTest = async () => {
    setTesting(true);
    if (value.clipStore === "browser") {
      const s = await storageInfo();
      const free = s ? s.quota - s.used : 0;
      setTest(!s ? { ok: true, message: "เบราว์เซอร์นี้ไม่บอกพื้นที่ แต่เก็บคลิปได้ — แนะนำเก็บสำเนาลงโฟลเดอร์" }
        : free > 1024 ** 3 ? { ok: true, message: `ผ่าน — เบราว์เซอร์นี้เก็บคลิปได้ (เหลือ ${gb(free)})` }
        : { ok: false, message: "ที่เก็บในเบราว์เซอร์เหลือน้อยกว่า 1 GB — ลบคลิปเก่า/ลดจำนวนวัน หรือเปลี่ยนไปเก็บในโฟลเดอร์" });
    } else setTest(await testFolder());
    setTesting(false);
    void refresh();
  };
  const pct = space ? Math.round((space.used / space.quota) * 100) : 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">เลือกที่เก็บคลิปของโต๊ะนี้</p>
        <button type="button" onClick={() => setGuide(true)} className="inline-flex items-center gap-1 rounded-full border border-indigo-200 px-2.5 py-1 text-xs text-indigo-700 hover:bg-indigo-50"><Icon name="help" /> วิธีตั้งค่า</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => { set({ clipStore: "browser" }); setTest(null); }} className={`rounded-lg border px-3 py-2 text-left text-sm ${value.clipStore === "browser" ? "border-sky-400 bg-sky-50 text-sky-900" : "border-slate-200 text-slate-600"}`}>
          <b className="block font-medium">ในเบราว์เซอร์เครื่องนี้</b><span className="text-xs">ใช้ได้ทันที · ล้างประวัติเบราว์เซอร์ = คลิปหาย</span>
        </button>
        <button ref={pickRef} type="button" disabled={!supported} onClick={() => { if (folder.status === "none") void choose(); else { set({ clipStore: "folder" }); setTest(null); } }}
          className={`rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50 ${value.clipStore === "folder" ? "border-sky-400 bg-sky-50 text-sky-900" : "border-slate-200 text-slate-600"}`}>
          <b className="block font-medium">+ สำเนาลงโฟลเดอร์ / ไดรฟ์ NAS</b><span className="text-xs">{supported ? "เก็บเป็นไฟล์ ตั้งชื่อตามเลขออเดอร์" : "ใช้ได้กับ Chrome/Edge บนคอมพิวเตอร์เท่านั้น"}</span>
        </button>
      </div>

      <div className="grid gap-1.5 rounded-lg bg-slate-50 p-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500">ในเบราว์เซอร์:</span>
          {space ? <span>ใช้ไป {gb(space.used)} · เหลือ {gb(space.quota - space.used)}</span> : <span className="text-slate-400">ไม่ทราบพื้นที่</span>}
          {pct >= 80 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] text-red-700">ใกล้เต็ม ({pct}%) — ลดจำนวนวันเก็บ หรือเก็บลงโฟลเดอร์</span>}
        </div>
        {value.clipStore === "folder" && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">โฟลเดอร์:</span>
            {folder.status === "ok" && <><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800">เชื่อมต่อแล้ว</span><b className="font-medium">{folder.name}</b></>}
            {folder.status === "need-permission" && <><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">ต้องอนุญาตอีกครั้ง</span><b className="font-medium">{folder.name}</b>
              <button type="button" onClick={() => void regrantFolder().then(() => refresh())} className="rounded-lg border border-amber-300 px-2 py-0.5 text-xs text-amber-900">อนุญาตอีกครั้ง</button></>}
            {folder.status === "none" && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-600">ยังไม่ตั้งค่า</span>}
            <button type="button" onClick={() => void choose()} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs">{folder.status === "none" ? "เลือกโฟลเดอร์" : "เปลี่ยนโฟลเดอร์"}</button>
            {folder.status !== "none" && <button type="button" onClick={() => { void forgetFolder().then(() => { set({ clipStore: "browser" }); void refresh(); toast.success("เลิกเก็บสำเนาลงโฟลเดอร์แล้ว (ไฟล์เดิมในโฟลเดอร์ยังอยู่)"); }); }} className="text-xs text-slate-500 underline">เลิกใช้โฟลเดอร์</button>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={testing} onClick={() => void runTest()} className="rounded-lg bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-50">{testing ? "กำลังทดสอบ…" : "ทดสอบ"}</button>
          {test && <span className={`text-xs ${test.ok ? "text-emerald-700" : "text-red-700"}`}>{test.ok ? "✓ " : "✗ "}{test.message}</span>}
        </div>
      </div>

      <label className="grid gap-1">
        <span className="text-sm font-medium text-slate-800">เก็บคลิปกี่วัน</span>
        <select value={value.keepDays} onChange={(e) => set({ keepDays: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          {KEEP_DAY_CHOICES.map((d) => <option key={d} value={d}>{d} วัน</option>)}
        </select>
        <span className="text-xs text-slate-500">เกินกำหนดลบเองตอนเปิดหน้าแพ็ค (ทั้งในเบราว์เซอร์และไฟล์ในโฟลเดอร์ที่ระบบตั้งชื่อ) · คลิปที่มีเคลมให้กด “ดาวน์โหลด” เก็บไว้ก่อน</span>
      </label>
      <button type="button" onClick={onOpenClips} className="inline-flex w-fit items-center gap-1 text-xs text-sky-700 underline"><Icon name="search" /> ค้นคลิปด้วยเลขออเดอร์ / เลขพัสดุ (แท็บคลิปในเครื่องนี้)</button>

      <StepGuideModal open={guide} onClose={() => setGuide(false)} title="วิธีตั้งค่าที่เก็บคลิป" steps={STORE_GUIDE}
        onDone={() => { if (supported) { set({ clipStore: "folder" }); window.setTimeout(() => pickRef.current?.focus(), 50); } }} />
    </>
  );
}
