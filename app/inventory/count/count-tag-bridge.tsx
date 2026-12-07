"use client";

/**
 * ตัวเชื่อมแท็กสินค้าเข้าแผง "บันทึกแล้ว" — แยกไฟล์ไว้ให้โหลดทีหลัง (dynamic) เพราะ count-tag-tools ดึงตัวเลือกกลาง (OptionPicker) มาด้วย
 *   ใช้ useCountLineTags + CountTagFilter ของ session ฟอร์มสินค้าใหม่ แล้วส่งแท็กต่อบรรทัดกลับขึ้นแผงผ่าน onLineTags
 */
import { useEffect, type MutableRefObject } from "react";
import type { CountLine, CountNewItem } from "@/app/api/inventory/count/route";
import { CountTagFilter, useCountLineTags } from "./count-tag-tools";

export default function CountTagBridge({ lines, newItems, value, onChange, onLineTags, reloadRef }: {
  lines: CountLine[]; newItems: CountNewItem[]; value: string[]; onChange: (ids: string[]) => void;
  onLineTags: (byLine: Record<string, string[]>) => void;
  reloadRef: MutableRefObject<(() => Promise<void>) | null>;
}) {
  const { byLine, reload } = useCountLineTags(lines, newItems);
  useEffect(() => { onLineTags(byLine); }, [byLine, onLineTags]);
  useEffect(() => { reloadRef.current = reload; return () => { reloadRef.current = null; }; }, [reload, reloadRef]);
  return <CountTagFilter value={value} onChange={onChange} className="max-w-sm" />;
}
