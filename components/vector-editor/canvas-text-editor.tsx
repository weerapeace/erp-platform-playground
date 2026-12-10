"use client";
/**
 * พิมพ์ข้อความตรงบนผ้าใบ (แบบ Illustrator · 2026-12-10 — แทนหน้าต่างพิมพ์ข้อความ)
 *   คลิกด้วยเครื่องมือ T = ข้อความจุด พิมพ์ได้ทันที · ลาก = กล่องข้อความ (ตัดบรรทัดตามความกว้างตอนจบ)
 *   Esc / คลิกนอกกล่อง = จบการพิมพ์ (บันทึกเป็น 1 ก้าวย้อน) · Enter = ขึ้นบรรทัดใหม่
 *   ฟอนต์/ขนาด/ระยะ แก้ที่หมวด "ตัวอักษร" แผงขวาระหว่างพิมพ์ได้ (กล่องนี้เปลี่ยนหน้าตาตาม)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useEffect, useRef } from "react";
import type { Box } from "@/lib/vector-editor/geometry";
import type { View } from "@/lib/vector-editor/scene";
import type { TextSpec } from "./use-style-actions";

export type TextEditState = {
  /** null = ข้อความใหม่ */
  vid: string | null;
  /** ข้อความจุดใหม่: จุดเริ่มบรรทัดแรก (baseline) พิกัดเอกสาร */
  at: { x: number; y: number };
  /** กล่องข้อความใหม่ (ลากสร้าง) หรือกรอบข้อความเดิม — พิกัดเอกสาร */
  box: Box | null;
  /** true = กล่องข้อความ (ตัดบรรทัด) */
  area: boolean;
  spec: TextSpec;
  /** ค่าตอนเริ่ม (ไว้เช็กว่าแก้อะไรไหม) */
  start: string;
};

type Props = {
  edit: TextEditState;
  view: View;
  /** มม. ต่อหน่วยเอกสาร */
  mmPerUnit: number;
  famCss: (family: string) => string;
  onText: (text: string) => void;
  onDone: () => void;
};

export function CanvasTextEditor({ edit, view, mmPerUnit, famCss, onText, onDone }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ref.current; if (!t) return; t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, [edit.vid, edit.at.x, edit.at.y]);
  const { spec } = edit;
  const px = Math.max(4, (spec.sizeMm / mmPerUnit) * view.s);
  const lh = spec.leading / 100;
  const sx = (x: number) => x * view.s + view.tx, sy = (y: number) => y * view.s + view.ty;
  let left: number, top: number, width: number | undefined, shift = "0";
  if (edit.box) {
    left = sx(edit.box[0]); top = sy(edit.box[1]);
    width = Math.max(40, (edit.box[2] - edit.box[0]) * view.s);
  } else {
    left = sx(edit.at.x); top = sy(edit.at.y) - px * (0.5 + lh / 2);
    shift = spec.anchor === "middle" ? "-50%" : spec.anchor === "end" ? "-100%" : "0";
  }
  return (
    <textarea
      ref={ref}
      value={spec.text}
      onChange={(e) => onText(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); onDone(); }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      spellCheck={false}
      aria-label="พิมพ์ข้อความ (Esc = เสร็จ)"
      placeholder="พิมพ์ข้อความ"
      rows={1}
      className="absolute z-20 resize-none overflow-hidden whitespace-pre rounded-[2px] border border-dashed border-[#2B55C8] bg-white/90 p-0 outline-none placeholder:text-[#A8A7A1]"
      style={{
        left, top, width, minWidth: width ?? px * 2, transform: `translateX(${shift})`,
        fontFamily: famCss(spec.family), fontSize: px, lineHeight: lh, letterSpacing: `${spec.tracking / 1000}em`,
        fontWeight: spec.bold ? 700 : 400, fontStyle: spec.italic ? "italic" : "normal", textDecoration: spec.underline ? "underline" : "none",
        color: spec.fill, textAlign: spec.anchor === "middle" ? "center" : spec.anchor === "end" ? "right" : "left",
        whiteSpace: edit.area ? "pre-wrap" : "pre", fieldSizing: "content", minHeight: px * lh,
      } as React.CSSProperties}
    />
  );
}
