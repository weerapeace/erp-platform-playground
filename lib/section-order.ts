/**
 * ลำดับหมวดที่คนจัดเอง (pure · ใช้กับ components/collapsible-sections)
 *   ตัดหมวดที่ไม่มีแล้ว · ตัดตัวซ้ำ · หมวดใหม่แทรกหลังหมวดที่มาก่อนมันในลำดับตั้งต้น (ไม่ไปต่อท้าย)
 */
export function mergeSectionOrder(saved: string[], ids: string[]): string[] {
  const out = saved.filter((id, i) => ids.includes(id) && saved.indexOf(id) === i);
  ids.forEach((id, i) => {
    if (out.includes(id)) return;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) { const p = out.indexOf(ids[k]); if (p >= 0) { at = p + 1; break; } }
    out.splice(at, 0, id);
  });
  return out;
}
