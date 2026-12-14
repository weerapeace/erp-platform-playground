/** เลขหน้าที่จะโชว์ในแถบแบ่งหน้า (0-based) · null = "…" — หน้าแรก · หน้าปัจจุบัน ±1 · หน้าสุดท้าย (7 หน้าลงมาโชว์ครบ) · ใช้โดย Pager numbers */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i);
  const lo = Math.max(1, Math.min(page - 1, pages - 4));
  const hi = Math.min(pages - 2, Math.max(page + 1, 3));
  const out: (number | null)[] = [0];
  if (lo > 1) out.push(null);
  for (let i = lo; i <= hi; i++) out.push(i);
  if (hi < pages - 2) out.push(null);
  out.push(pages - 1);
  return out;
}
