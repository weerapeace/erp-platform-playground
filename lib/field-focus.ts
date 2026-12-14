/**
 * 🎯 ไปที่ช่อง (ของกลาง · ฝั่งหน้าจอ) — เลื่อนไปช่องในฟอร์ม/ลิ้นชัก → ใส่เคอร์เซอร์ → กะพริบสั้น ๆ
 *   เจ้าของขอ 2026-12-14: กดข้อที่ขาดในแถบความพร้อมงาน แล้วพาไปช่องที่ต้องกรอกได้เลย
 *   ใช้คู่กับตัวสั่ง "ไปแท็บ" ของลิ้นชักกลาง (components/master-crud gotoTab / requestFormTab) — สลับแท็บก่อน แล้วค่อยหาช่อง
 *   ช่องในฟอร์มกลางมี data-field-key="<field_key>" (หน้าแก้ + หน้าดู) · แถวในตาราง (เช่น SKU ลูก) หาจากข้อความในแถว (rowText)
 *   ไม่มีช่องนั้นในหน้า (ซ่อน/ไม่มีสิทธิ์) = รอจนหมดเวลาแล้วเงียบ ไม่ error
 */

export type FieldFocusTarget = {
  /** key แท็บในลิ้นชัก (เช่น "platforms") */
  tab?: string;
  /** field_key ในทะเบียนฟิลด์ (เช่น "description") */
  field?: string;
  /** ข้อความที่อยู่ในแถวที่ต้องการ (เช่น รหัส SKU) — หาแถวในช่อง field */
  rowText?: string;
};

const ROW_SEL = "tr, [role=row], li, [data-row]";
const INPUT_SEL = "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable=true]";

/** หา element ของเป้าหมาย (ตัวล่าสุดในหน้า = ลิ้นชักที่อยู่บนสุด) */
export function findFieldTarget(root: ParentNode, t: FieldFocusTarget): HTMLElement | null {
  if (!t.field) return null;
  const all = root.querySelectorAll<HTMLElement>(`[data-field-key="${CSS.escape(t.field)}"]`);
  const box = all.length ? all[all.length - 1] : null;
  if (!box || !t.rowText) return box;
  const want = t.rowText.toUpperCase();
  const rows = [...box.querySelectorAll<HTMLElement>(ROW_SEL)].filter((r) => (r.textContent ?? "").toUpperCase().includes(want));
  // แถวที่เล็กสุด (ไม่ใช่ตารางทั้งก้อน) · ไม่เจอแถว = กะพริบทั้งช่อง
  return rows.sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0] ?? box;
}

/** กะพริบสีเหลือง 1.6 วิ (Web Animations — ไม่ต้องมี CSS กลาง) */
export function flashElement(el: HTMLElement): void {
  try {
    el.animate(
      [{ backgroundColor: "#fde68a", boxShadow: "0 0 0 3px #f59e0b" }, { backgroundColor: "#fde68a", boxShadow: "0 0 0 3px #f59e0b", offset: 0.5 }, { backgroundColor: "transparent", boxShadow: "0 0 0 0 transparent" }],
      { duration: 1600, easing: "ease-out" },
    );
  } catch { /* เบราว์เซอร์เก่า — ข้ามกะพริบ */ }
}

/** เลื่อนไป + ใส่เคอร์เซอร์ (ช่องเดี่ยว) + กะพริบ · คืน true = เจอ */
export function focusFieldNow(root: ParentNode, t: FieldFocusTarget): boolean {
  const el = findFieldTarget(root, t);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  if (!t.rowText) {
    const input = el.matches(INPUT_SEL) ? el : el.querySelector<HTMLElement>(INPUT_SEL);
    try { input?.focus({ preventScroll: true }); } catch { /* ข้าม */ }
  }
  flashElement(el);
  return true;
}

/** รอให้ช่องโผล่ (ลิ้นชักเพิ่งเปิด / แท็บเพิ่งสลับ / ตารางยังโหลด) แล้วค่อยไป · ยกเลิกได้ */
export function focusFieldWhenReady(t: FieldFocusTarget, opts: { root?: () => ParentNode | null; timeoutMs?: number } = {}): () => void {
  if (typeof window === "undefined" || !t.field) return () => {};
  const until = Date.now() + (opts.timeoutMs ?? 6000);
  let stop = false;
  const tick = () => {
    if (stop) return;
    const root = opts.root?.() ?? document;
    // ตารางแถว: รอให้แถวที่ต้องการขึ้นก่อน (ไม่งั้นได้แค่หัวตาราง) — ใกล้หมดเวลาค่อยยอมกะพริบทั้งช่อง
    const el = root ? findFieldTarget(root, t) : null;
    const rowReady = !t.rowText || (el && el.getAttribute("data-field-key") == null);
    if (el && (rowReady || Date.now() > until - 1500)) { focusFieldNow(root!, t); return; }
    if (Date.now() < until) window.setTimeout(tick, 150);
  };
  window.setTimeout(tick, 120);
  return () => { stop = true; };
}
