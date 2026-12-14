/**
 * 🎞️ ไอคอนขยับกลาง (ของกลาง · pure · เจ้าของเลือก 2026-12-04)
 *   ค่าไอคอน = "a:<key>[~<ท่า>][#rrggbb]"  เช่น "a:bell" · "a:truck~slide" · "a:bell#d85a30"
 *     <key> = ไอคอนเส้นชุดกลาง (lib/erp-icons) · ไม่มีท่า = อัตโนมัติ:
 *       มีแอนิเมชันเต็ม (FULL_ANIMS — ชิ้นส่วนขยับจริง) → เล่นแบบเต็ม
 *       ไม่มี → ท่าตามความหมาย (autoMove: กระดิ่งส่าย · เฟืองหมุน · หัวใจเต้น · รถเลื่อน) · ไม่เข้าหมวดไหน = วาดเส้นเอง
 *     "a:lt-<name>" = ชุด Lottie ลิขสิทธิ์เปิด (หมวด "ขยับพิเศษ" · public/lottie/oss/<name>.json)
 *   วาดด้วย components/icon (Icon → AnimatedLineIcon) · ท่าทั้งหมด = CSS ใน components/icon/icon-anim.css
 *   เพิ่มแอนิเมชันเต็ม = เพิ่มใน FULL_ANIMS (บอกว่าเส้นที่เท่าไหร่ของไอคอนขยับท่าไหน + ของตกแต่ง) — เทสต์ lib/__tests__/icon-anim.test.ts
 */

/** ท่าขยับทั้งตัว (ระดับ 1) + วาดเส้นเอง (ระดับ 2) */
import type { IconMove } from "./icon-anim-value";
export { ICON_MOVES, isIconMove, parseAnimValue, animValue, type IconMove } from "./icon-anim-value";
export const ICON_MOVE_META: Record<IconMove, { th: string; en: string }> = {
  shake: { th: "ส่าย", en: "Shake" }, bounce: { th: "เด้ง", en: "Bounce" }, spin: { th: "หมุน", en: "Spin" }, beat: { th: "เต้น", en: "Beat" },
  float: { th: "ลอย", en: "Float" }, slide: { th: "เลื่อน", en: "Slide" }, pop: { th: "โผล่", en: "Pop" }, draw: { th: "วาดเส้น", en: "Draw" },
};

/** วิธีเล่น: ชี้แล้วขยับ (ค่าเริ่ม) · ขยับตลอด · ขยับครั้งเดียวตอนโผล่ */
export type IconPlay = "hover" | "loop" | "once" | "hoverloop";   // hoverloop = วนตลอดที่ชี้ค้าง หยุดเมื่อเอาเมาส์ออก

/** ชิ้นส่วน 1 เส้น: ท่า (คลาส CSS ia-<c>) + จุดหมุน "x y" ในกรอบ 24×24 (ไม่ใส่ = กลางชิ้น) */
export type AnimPart = { c: string; o?: string };
/** ของตกแต่งที่วาดเพิ่ม (เส้นเสียง · คลื่น · เส้นความเร็ว · ประกาย · ชีพจร · กล่องหล่น · จดหมาย · จุดพิมพ์ · ขีดใต้ · ปลายปากกาเซ็น+ขีดใต้) */
export type AnimDeco = "rings" | "waves" | "wavesR" | "speed" | "sparkle" | "pulse" | "dropbox" | "letter" | "dots" | "underline" | "flash" | "pen";
export type FullAnim = { parts: Record<number, AnimPart>; deco?: AnimDeco };

/** แอนิเมชันเต็ม (ระดับ 3) — ชิ้นส่วนของไอคอนขยับจริง · เลขคือลำดับเส้นใน lib/erp-icons (d[i]) */
export const FULL_ANIMS: Record<string, FullAnim> = {
  "bell": { parts: { 0: { c: "swing", o: "12 3" }, 1: { c: "knock", o: "12 17" } }, deco: "rings" },
  "microphone": { parts: { 0: { c: "talk", o: "12 7" } }, deco: "waves" },
  "truck": { parts: { 0: { c: "wheel" }, 1: { c: "wheel" }, 2: { c: "rumble" } }, deco: "speed" },
  "car": { parts: { 0: { c: "wheel" }, 1: { c: "wheel" }, 2: { c: "rumble" } }, deco: "speed" },
  "mail": { parts: { 1: { c: "flap", o: "12 7" } }, deco: "letter" },
  "circle-check": { parts: { 0: { c: "draw" }, 1: { c: "draw2" } } },
  "settings": { parts: { 0: { c: "turn" }, 1: { c: "turn" } } },
  "heart": { parts: { 0: { c: "beat", o: "12 13" } }, deco: "pulse" },
  "shopping-cart": { parts: { 0: { c: "wheel" }, 1: { c: "wheel" }, 2: { c: "jolt" }, 3: { c: "jolt" } }, deco: "dropbox" },
  "phone": { parts: { 0: { c: "buzz", o: "12 12" } }, deco: "wavesR" },
  "message-circle": { parts: { 0: { c: "pop", o: "12 12" } }, deco: "dots" },
  "send": { parts: { 0: { c: "fly" }, 1: { c: "fly" } }, deco: "speed" },
  "speakerphone": { parts: { 1: { c: "buzz", o: "12 12" }, 2: { c: "buzz", o: "12 12" } }, deco: "wavesR" },
  "alert-triangle": { parts: { 0: { c: "blink" }, 1: { c: "tilt", o: "12 20" }, 2: { c: "blink" } } },
  "clock": { parts: { 1: { c: "hand", o: "12 12" } } },
  "refresh": { parts: { 0: { c: "spinc", o: "12 12" }, 1: { c: "spinc", o: "12 12" } } },
  "lock": { parts: { 2: { c: "shackle" } } },
  "star": { parts: { 0: { c: "twirl", o: "12 12" } }, deco: "sparkle" },
  "flag": { parts: { 0: { c: "wave", o: "5 5" } } },
  "package": { parts: { 0: { c: "hop" }, 1: { c: "hop" }, 2: { c: "hop" }, 3: { c: "hop" }, 4: { c: "hop" } } },
  "box": { parts: { 0: { c: "hop" }, 1: { c: "hop" }, 2: { c: "hop" }, 3: { c: "hop" } } },
  "tag": { parts: { 0: { c: "swing", o: "7.5 7.5" }, 1: { c: "swing", o: "7.5 7.5" } } },
  "cash": { parts: { 1: { c: "slip" }, 2: { c: "slip" } } },
  "coin": { parts: { 0: { c: "flip", o: "12 12" }, 1: { c: "flip", o: "12 12" }, 2: { c: "flip", o: "12 12" } }, deco: "sparkle" },
  "credit-card": { parts: { 0: { c: "slip" }, 1: { c: "slip" }, 2: { c: "slip" }, 3: { c: "slip" } } },
  "wallet": { parts: { 1: { c: "slip" } } },
  "chart-line": { parts: { 1: { c: "draw" } } },
  "chart-bar": { parts: { 0: { c: "grow", o: "6 20" }, 1: { c: "grow3", o: "18 20" }, 2: { c: "grow2", o: "12 20" } } },
  "user": { parts: { 0: { c: "nod" } } },
  "users": { parts: { 0: { c: "nod" }, 2: { c: "nod2" }, 3: { c: "nod2" } } },
  "thumb-up": { parts: { 0: { c: "tilt", o: "6 20" } }, deco: "sparkle" },
  "mood-smile": { parts: { 1: { c: "wink" }, 2: { c: "wink" }, 3: { c: "draw" } } },
  "search": { parts: { 0: { c: "scan" }, 1: { c: "scan" } } },
  "cloud-upload": { parts: { 1: { c: "rise" }, 2: { c: "rise" } } },
  "download": { parts: { 1: { c: "sink" }, 2: { c: "sink" } } },
  "upload": { parts: { 1: { c: "rise" }, 2: { c: "rise" } } },
  "printer": { parts: { 2: { c: "feed" } } },
  "wifi": { parts: { 1: { c: "fade1" }, 2: { c: "fade2" }, 3: { c: "fade3" } } },
  "sun": { parts: { 0: { c: "beat", o: "12 12" }, 1: { c: "spinc", o: "12 12" } } },
  "cloud": { parts: { 0: { c: "drift" } } },
  "flame": { parts: { 0: { c: "flicker", o: "12 21" } } },
  "bolt": { parts: { 0: { c: "zap", o: "12 12" } }, deco: "flash" },
  "rocket": { parts: { 0: { c: "launch" }, 1: { c: "launch" }, 2: { c: "launch" } } },
  "plane": { parts: { 0: { c: "fly" } }, deco: "speed" },
  "map-pin": { parts: { 0: { c: "hop" }, 1: { c: "hop" } }, deco: "pulse" },
  "trash": { parts: { 0: { c: "lid", o: "4 7" }, 4: { c: "lid", o: "4 7" } } },
  "pencil": { parts: { 0: { c: "scribble" }, 1: { c: "scribble" } }, deco: "underline" },
  "scissors": { parts: { 2: { c: "snip", o: "12 12" }, 3: { c: "snipr", o: "12 12" } } },
  "camera": { parts: { 1: { c: "pop", o: "12 13" } }, deco: "flash" },
  "photo": { parts: { 0: { c: "blink" }, 2: { c: "rise" }, 3: { c: "rise" } } },
  "calendar": { parts: { 1: { c: "flipup", o: "16 5" }, 2: { c: "flipup", o: "8 5" }, 4: { c: "pop", o: "12 16" }, 5: { c: "pop", o: "12 16" } } },
  "eye": { parts: { 0: { c: "blinkeye", o: "12 12" }, 1: { c: "blinkeye", o: "12 12" } } },
  "gift": { parts: { 3: { c: "swing", o: "12 8" } }, deco: "sparkle" },
  "trophy": { parts: { 0: { c: "pop", o: "12 21" }, 1: { c: "pop", o: "12 21" }, 2: { c: "pop", o: "12 12" }, 3: { c: "pop", o: "12 12" }, 4: { c: "pop", o: "12 12" }, 5: { c: "pop", o: "12 12" } }, deco: "sparkle" },
  "bulb": { parts: { 0: { c: "blink" } }, deco: "flash" },
  // ── ชุดเพิ่ม 2026-12-11 (ไอคอนที่ใช้บ่อยในเมนู/งานผลิต/เอกสาร) ──
  "home": { parts: { 0: { c: "hop" }, 2: { c: "pop", o: "12 21" } } },
  "folder": { parts: { 0: { c: "hop" } } },
  "receipt": { parts: { 0: { c: "feed" } } },
  "barcode": { parts: { 0: { c: "beat", o: "12 12" }, 1: { c: "beat", o: "12 12" }, 2: { c: "beat", o: "12 12" }, 3: { c: "beat", o: "12 12" }, 4: { c: "blink" }, 5: { c: "blink" }, 6: { c: "blink" }, 7: { c: "blink" } } },
  "qrcode": { parts: { 0: { c: "pop" }, 2: { c: "pop" }, 4: { c: "pop" }, 1: { c: "blink" }, 3: { c: "blink" }, 5: { c: "blink" } } },
  "building-warehouse": { parts: { 1: { c: "hop" }, 2: { c: "hop" } } },
  "shirt": { parts: { 0: { c: "wave", o: "12 4" } } },
  "needle-thread": { parts: { 0: { c: "scribble" }, 1: { c: "scribble" }, 2: { c: "draw" }, 3: { c: "draw2" } } },
  "needle": { parts: { 0: { c: "scribble" }, 1: { c: "scribble" } } },
  "ruler": { parts: { 1: { c: "fade1" }, 2: { c: "fade2" }, 3: { c: "fade3" }, 4: { c: "fade1" }, 5: { c: "fade2" }, 6: { c: "fade3" } } },
  "ruler-measure": { parts: { 6: { c: "slip" }, 7: { c: "slip" }, 8: { c: "slip" }, 1: { c: "fade1" }, 2: { c: "fade2" }, 3: { c: "fade3" }, 4: { c: "fade1" }, 5: { c: "fade2" } } },
  "file-invoice": { parts: { 2: { c: "draw" }, 3: { c: "draw2" }, 4: { c: "draw2" } } },
  "file-text": { parts: { 2: { c: "draw" }, 3: { c: "draw2" }, 4: { c: "draw2" } } },
  "file-check": { parts: { 2: { c: "draw" } } },
  "clipboard-check": { parts: { 1: { c: "hop" }, 2: { c: "draw" } } },
  "clipboard-list": { parts: { 2: { c: "blink" }, 3: { c: "fade1" }, 4: { c: "blink" }, 5: { c: "fade2" } } },
  "list-check": { parts: { 0: { c: "draw" }, 1: { c: "draw2" }, 2: { c: "draw2" } } },
  "notes": { parts: { 1: { c: "draw" }, 2: { c: "draw2" }, 3: { c: "draw2" } } },
  "calendar-event": { parts: { 1: { c: "flipup", o: "16 5" }, 2: { c: "flipup", o: "8 5" }, 4: { c: "pop", o: "9 16" } } },
  "hanger": { parts: { 0: { c: "swing", o: "12 4" } } },
  "brush": { parts: { 1: { c: "scribble" }, 2: { c: "scribble" }, 3: { c: "scribble" } }, deco: "underline" },
  "palette": { parts: { 1: { c: "fade1" }, 2: { c: "fade2" }, 3: { c: "fade3" } } },
  "tool": { parts: { 0: { c: "tilt", o: "12 12" } } },
  "hammer": { parts: { 0: { c: "tilt", o: "4 20" }, 1: { c: "tilt", o: "4 20" } } },
  "building-factory": { parts: { 2: { c: "drift" } } },
  "building-store": { parts: { 1: { c: "wave", o: "12 3" }, 4: { c: "pop", o: "12 21" } } },
  "world": { parts: { 3: { c: "slip" }, 4: { c: "slip" } } },
  "filter": { parts: { 0: { c: "beat", o: "12 12" } } },
  "discount": { parts: { 0: { c: "draw" }, 1: { c: "pop" }, 2: { c: "pop" } } },
  "archive": { parts: { 0: { c: "lid", o: "3 6" }, 2: { c: "sink" } } },
  "inbox": { parts: { 1: { c: "hop" } } },
  "stack-2": { parts: { 2: { c: "fade1" }, 1: { c: "fade2" }, 0: { c: "fade3" } } },
  "scale": { parts: { 1: { c: "tilt", o: "12 5" }, 3: { c: "tilt", o: "12 5" }, 4: { c: "tilt", o: "12 5" } } },
  "award": { parts: { 1: { c: "wave", o: "15 15" }, 2: { c: "wave", o: "9 15" } }, deco: "sparkle" },
  "target": { parts: { 0: { c: "pop" }, 1: { c: "beat" } } },
  "forklift": { parts: { 0: { c: "wheel" }, 1: { c: "wheel" }, 6: { c: "flipup" }, 7: { c: "flipup" } } },
  "paperclip": { parts: { 0: { c: "swing", o: "15 7" } } },
  "bookmark": { parts: { 0: { c: "hop" } } },
  "key": { parts: { 0: { c: "tilt", o: "12 12" }, 1: { c: "tilt", o: "12 12" } } },
  // ── ชุดเพิ่ม 2026-12-14 (หน้าคำสั่งพิเศษ · เจ้าของเลือก): ลายเซ็น = ปากกาเซ็นแล้วขีดเส้นใต้ · การ์ดของขวัญ = การ์ดเด้ง + ริบบิ้นวาด + โบว์โผล่ + ประกาย ──
  "signature": { parts: { 0: { c: "sign" } }, deco: "pen" },
  "gift-card": { parts: { 0: { c: "hop" }, 1: { c: "draw2" }, 2: { c: "pop2", o: "10 12" } }, deco: "sparkle" },
};

/** ท่าอัตโนมัติตามความหมาย (ไอคอนที่ไม่มีแอนิเมชันเต็ม) — คำแรกที่เจอในชื่อชนะ · ไม่เข้าหมวด = วาดเส้นเอง */
const AUTO_RULES: [RegExp, IconMove][] = [
  [/bell|alarm|alert|speaker|phone|ring|vibrat|siren/, "shake"],
  [/settings|gear|refresh|reload|rotate|loader|sync|fan|sun|windmill|recycle|disc|compass|aperture/, "spin"],
  [/heart|mood|love|pulse|activity|emergency/, "beat"],
  [/truck|car|bike|motorbike|scooter|bus|train|send|arrow-right|arrow-narrow-right|chevron-right|moped|walk|run|ship/, "slide"],
  [/cloud|balloon|rocket|plane|feather|leaf|moon|flag|ghost|parachute|kite|snowflake|bubble/, "float"],
  [/check|plus|star|sparkle|confetti|award|medal|crown|gift|thumb|bolt|bulb|flame/, "pop"],
  [/package|box|download|upload|user|basket|cart|bag|archive|inbox|coin|cash|map-pin|home|building/, "bounce"],
];
export function autoMove(key: string): IconMove {
  for (const [re, m] of AUTO_RULES) if (re.test(key)) return m;
  return "draw";
}

/** จะเล่นแบบไหนจริง: "full" (แอนิเมชันเต็ม) หรือท่าขยับทั้งตัว/วาดเส้น */
export function effectiveMove(key: string, move: IconMove | null): "full" | IconMove {
  if (move) return move;
  return FULL_ANIMS[key] ? "full" : autoMove(key);
}
/** ไอคอนเส้น ("i:key") → ไอคอนขยับของตัวเดียวกัน (คงสีไว้) */
export function animFromLine(v: string): string | null {
  const m = String(v ?? "").match(/^i:([a-z0-9-]{1,40})(#[0-9a-f]{6})?$/i);
  return m ? `a:${m[1].toLowerCase()}${m[2] ? m[2].toLowerCase() : ""}` : null;
}
