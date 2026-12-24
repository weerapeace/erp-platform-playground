"use client";
/**
 * ElephantWalk — ช้างโลโก้หลายตัวหลายสีเดินบนเส้นทอง (เฉพาะ Good Goods · แบบ A ทางเดียว + ข้อ 1, 3 · เจ้าของเลือก 2026-12-24)
 *   แตะ = เล่นท่าวนไป · คลิกขวา/กดค้าง (useContextMenu กลาง) = เลือกท่า เปลี่ยนสี เพิ่ม เอาออก · ปุ่ม "+ ช้าง" สำหรับคนที่ไม่รู้ว่ามีคลิกขวา
 *   ชุดเริ่มต้น = ที่ทีมตั้งในลิงก์ · ลูกค้าปรับแล้วจำในเครื่องตัวเอง · ทุกการเปลี่ยนย้อนกลับได้
 *   การเดินเป็น CSS ล้วน (--at จุดเริ่ม · --k ความช้า) · เครื่องที่ตั้งลดภาพเคลื่อนไหว = ยืนนิ่งเรียงกัน แตะแล้วแค่ทัก
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ELEPHANT_COLORS, ELEPHANT_MAX, nextElephantColor } from "@/lib/sample-gallery";
import { Elephant, burstFlowers, calm, sprayWater } from "./decor";

export type WalkingElephant = { id: number; color: string };
export const herdOf = (colors: readonly string[]): WalkingElephant[] => colors.map((color, i) => ({ id: i + 1, color }));

const TRICKS = [
  { key: "greet", icon: "message-circle", th: "ทักทาย", en: "Say hi" }, { key: "jump", icon: "chevron-up", th: "กระโดด", en: "Jump" }, { key: "spray", icon: "droplet", th: "พ่นน้ำ", en: "Spray water" },
  { key: "flowers", icon: "flower", th: "โปรยดอกไม้", en: "Scatter flowers" }, { key: "spin", icon: "refresh", th: "หมุนตัว", en: "Spin" }, { key: "run", icon: "run", th: "วิ่ง", en: "Run" },
] as const;
type Trick = (typeof TRICKS)[number]["key"];
const REST = "none", TILT = "rotate(13deg) translateY(-6px)";
const MOVES: Record<Exclude<Trick, "run">, string[]> = {
  greet: [REST, TILT, REST, TILT, REST], jump: [REST, "translateY(-24px)", REST, "translateY(-13px)", REST], spray: [REST, "rotate(10deg)", "rotate(10deg)", REST],
  flowers: [REST, "rotate(-7deg)", "rotate(7deg)", REST], spin: ["rotate(0deg)", "translateY(-16px) rotate(180deg)", "rotate(360deg)"],
};

export function ElephantWalk({ herd, custom, onChange }: {
  herd: readonly WalkingElephant[];
  /** ลูกค้าปรับจากชุดเริ่มต้นแล้ว */
  custom: boolean;
  /** null = กลับเป็นชุดเริ่มต้น */
  onChange: (herd: WalkingElephant[] | null) => void;
}) {
  const t = useT(), toast = useToast(), ctx = useContextMenu();
  const [hi, setHi] = useState<number | null>(null);
  const els = useRef(new Map<number, HTMLButtonElement>()), turn = useRef(0), timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => { const all = timers.current; return () => all.forEach(clearTimeout); }, []);
  const later = (fn: () => void, ms: number) => { const id = setTimeout(() => { timers.current.delete(id); fn(); }, ms); timers.current.add(id); };

  const play = (id: number, trick: Trick) => {
    const el = els.current.get(id), art = el?.querySelector(".cg-step"), flip = el?.querySelector(".cg-flip");
    if (!el || !art || !flip) return;
    if (trick === "greet" || calm()) { setHi(id); later(() => setHi((x) => (x === id ? null : x)), 1800); }
    if (calm()) return;
    if (trick === "run") {
      const walk = [...el.getAnimations(), ...flip.getAnimations()], pace = (n: number) => walk.forEach((a) => a.updatePlaybackRate(n));
      pace(7); later(() => pace(1), 1900);
      return;
    }
    el.dataset.hold = "";
    art.getAnimations().filter((a) => a.id === "trick").forEach((a) => a.cancel());
    const a = art.animate(MOVES[trick].map((transform) => ({ transform })), { duration: 1300, easing: "ease-in-out", id: "trick" });
    a.onfinish = () => { delete el.dataset.hold; };
    if (trick === "flowers") burstFlowers(el, 14);
    if (trick === "spray") sprayWater(el, new DOMMatrix(getComputedStyle(flip).transform).a < 0 ? 1 : -1);   // ภาพตั้งต้นหันซ้าย
  };

  // เพิ่งเปิดเข้าอัลบั้ม: ตัวแรกทัก ที่เหลือกระโดดรับ
  const welcome = useRef(() => { if (!calm()) later(() => herd.forEach((h, i) => play(h.id, i ? "jump" : "greet")), 700); });
  useEffect(() => { welcome.current(); }, []);

  const change = (next: WalkingElephant[] | null, said: string) => {
    const before = custom ? [...herd] : null;
    onChange(next);
    toast.undo(said, () => onChange(before), { label: t("ย้อนกลับ", "Undo") });
  };
  const full = herd.length >= ELEPHANT_MAX;
  const add = () => change([...herd, { id: Math.max(0, ...herd.map((h) => h.id)) + 1, color: nextElephantColor(herd.map((h) => h.color)) }], t("เพิ่มช้างแล้ว คลิกขวาหรือกดค้างที่ช้างเพื่อเปลี่ยนสี", "Elephant added. Right-click or hold it to change its colour."));
  const itemsFor = (h: WalkingElephant): ContextMenuItem[] => [
    ...TRICKS.map((x) => ({ key: x.key, icon: x.icon, label: t(x.th, x.en), onSelect: () => play(h.id, x.key) })),
    { type: "divider", key: "d" },
    { type: "submenu", key: "color", icon: "palette", label: t("เปลี่ยนสี", "Change colour"), width: 170, items: ELEPHANT_COLORS.map((c) => ({
      type: "radio" as const, key: c.color, checked: h.color === c.color, onSelect: () => change(herd.map((x) => (x.id === h.id ? { ...x, color: c.color } : x)), t("เปลี่ยนสีช้างแล้ว", "Colour changed")),
      label: <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded-full" style={{ background: c.color }} />{t(c.th, c.en)}</span> })) },
    { key: "add", icon: "plus", label: t("เพิ่มช้างอีกตัว", "Add another elephant"), disabled: full, title: full ? t(`มีได้ไม่เกิน ${ELEPHANT_MAX} ตัว`, `Up to ${ELEPHANT_MAX} elephants`) : undefined, onSelect: add },
    ...(custom ? [{ key: "reset", icon: "refresh", label: t("กลับเป็นชุดเริ่มต้น", "Back to the original herd"), onSelect: () => change(null, t("กลับเป็นชุดเริ่มต้นแล้ว", "Original herd restored")) }] : []),
    { key: "remove", icon: "trash", label: t("เอาช้างตัวนี้ออก", "Remove this elephant"), danger: true, onSelect: () => change(herd.filter((x) => x.id !== h.id), t("เอาช้างออกแล้ว", "Elephant removed")) },
  ];
  return (
    <div className="cg-walk">
      {herd.map((h) => (
        <button key={h.id} ref={(el) => { if (el) els.current.set(h.id, el); else els.current.delete(h.id); }} type="button" className="cg-walker" aria-haspopup="menu"
          style={{ color: h.color, "--at": (h.id * 0.37) % 1, "--k": 0.85 + ((h.id * 3) % 5) * 0.11 } as CSSProperties}
          aria-label={t("ช้าง กดเพื่อเล่นด้วย คลิกขวาหรือกดค้างเพื่อเปลี่ยน", "Elephant. Press to play, right-click or hold to change it.")}
          onClick={() => play(h.id, TRICKS[turn.current++ % TRICKS.length].key)} {...ctx.bind(() => itemsFor(h), { title: t("ช้าง", "Elephant"), width: 210 })}>
          <span className="cg-flip"><Elephant className="cg-step" /></span>
          {hi === h.id && <span className="cg-hi">{t("สวัสดี", "Hello")}</span>}
        </button>
      ))}
      <button type="button" className="cg-addele" disabled={full} onClick={add} title={full ? t(`มีได้ไม่เกิน ${ELEPHANT_MAX} ตัว`, `Up to ${ELEPHANT_MAX} elephants`) : undefined}><Icon value="i:plus" />{t("ช้าง", "Elephant")}</button>
      {/* แผ่นเมนูมือถือเป็น fixed ต้องอยู่นอก .cg-walk (container-type กักไว้ในแถวช้าง) */}
      {ctx.element && createPortal(ctx.element, document.body)}
    </div>
  );
}
