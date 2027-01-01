/** ค่าตั้งค่าสถานีแพ็คที่จำในเครื่อง (อ่าน/เขียน) — แยกจากหน้าตั้งค่า settings.tsx เพื่อให้หน้าที่ใช้แค่ค่า ไม่ต้องโหลดหน้าตั้งค่า */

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
  screenFlash: boolean;   // ไฟเต็มจอเขียว/แดง (ข้อเสนอ 4 รอบมือถือ)
  vibrate: boolean;       // สั่นเครื่องตอนยิงถูก/ผิด (Android · แยกจากไฟเต็มจอ 2026-12-16 ข้อเสนอ 4)
  wakeLock: boolean;      // จอไม่ดับระหว่างอยู่หน้าสถานี (ข้อเสนอ 2 รอบมือถือ)
  keepDays: number;       // เก็บคลิปในเครื่องกี่วัน
  showPackaging: boolean; // โชว์บรรจุภัณฑ์ที่ต้องใส่ใต้สินค้า (รอบ 6 · สวิตช์ในหน้าเช็กของ)
  arrangeOnFinish: boolean; // แพ็คเสร็จ → กด "พร้อมส่ง" ให้ร้านอัตโนมัติ (หลังพ้นเวลาย้อนกลับ 10 วิ) + ปุ่มพิมพ์ใบปะหน้า (2026-11-30 · ค่าเริ่ม ปิด)
  clipStore: "browser" | "folder"; // ที่เก็บคลิป: ในเบราว์เซอร์อย่างเดียว / + สำเนาลงโฟลเดอร์ (2026-12-06)
};

export const DEFAULT_SETTINGS: StationSettingsValue = { station: "", deviceId: "", record: true, sound: true, soundVolume: 1, camScan: false, screenFlash: true, vibrate: true, wakeLock: true, keepDays: 14, showPackaging: true, arrangeOnFinish: false, clipStore: "browser" };

export function loadSettings(): StationSettingsValue {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(MP) : null;
    if (!raw) return DEFAULT_SETTINGS;
    const v = JSON.parse(raw) as Partial<StationSettingsValue>;
    return {
      station: typeof v.station === "string" ? v.station.slice(0, 40) : "",
      deviceId: typeof v.deviceId === "string" ? v.deviceId : "",
      record: v.record !== false, sound: v.sound !== false, camScan: v.camScan === true,
      screenFlash: v.screenFlash !== false, vibrate: v.vibrate !== false, wakeLock: v.wakeLock !== false, showPackaging: v.showPackaging !== false, arrangeOnFinish: v.arrangeOnFinish === true,
      soundVolume: Number.isFinite(Number(v.soundVolume)) ? Math.min(1, Math.max(0, Number(v.soundVolume))) : 1,
      keepDays: (KEEP_DAY_CHOICES as readonly number[]).includes(Number(v.keepDays)) ? Number(v.keepDays) : 14,
      clipStore: v.clipStore === "folder" ? "folder" : "browser",
    };
  } catch { return DEFAULT_SETTINGS; }
}

export function saveSettings(v: StationSettingsValue) {
  try { localStorage.setItem(MP, JSON.stringify(v)); } catch { /* โหมดส่วนตัว — ไม่เป็นไร */ }
}
