// บอร์ดตามสถานะ: คอลัมน์ไหน "พับเป็นแถบแคบ" (ตรรกะล้วน — ใช้ใน Design Dashboard · เทสต์ lib/__tests__/board-auto-fold.test.ts)
// กติกา (เจ้าของเลือก 2026-12-10):
//   1) คอลัมน์ที่ผู้ใช้กดพับเอง (folded) = พับเสมอ
//   2) คอลัมน์ที่ไม่มีงาน = พับให้อัตโนมัติ — เว้นแต่ผู้ใช้กดกางไว้เอง (opened)
//   3) คอลัมน์ที่มีงาน และผู้ใช้ไม่ได้พับ = กาง (วางการ์ดลงคอลัมน์ว่างแล้ว = กางค้างเอง)

export type FoldColumn = { key: string; count: number };

/** คีย์คอลัมน์ที่พับ (ทั้งที่ผู้ใช้พับเอง + พับอัตโนมัติเพราะว่าง) */
export function effectiveFoldedCols(columns: FoldColumn[], folded: readonly string[], opened: readonly string[]): Set<string> {
  const f = new Set(folded);
  const o = new Set(opened);
  const out = new Set<string>();
  for (const c of columns) {
    if (f.has(c.key)) out.add(c.key);
    else if (c.count === 0 && !o.has(c.key)) out.add(c.key);
  }
  return out;
}

/** คีย์คอลัมน์ที่ "พับเพราะว่าง" (ไม่ได้พับเอง) — ใช้บอกผู้ใช้ว่าระบบพับให้ */
export function autoFoldedCols(columns: FoldColumn[], folded: readonly string[], opened: readonly string[]): Set<string> {
  const f = new Set(folded);
  const o = new Set(opened);
  return new Set(columns.filter((c) => c.count === 0 && !f.has(c.key) && !o.has(c.key)).map((c) => c.key));
}

/** กดปุ่มพับ/กางคอลัมน์ → ค่าที่ต้องจำใหม่ (folded = พับเอง · opened = กางเองทั้งที่ว่าง) */
export function toggleFold(column: FoldColumn, folded: readonly string[], opened: readonly string[]): { folded: string[]; opened: string[] } {
  const isFolded = effectiveFoldedCols([column], folded, opened).has(column.key);
  const k = column.key;
  if (isFolded) {
    // กาง: เลิกพับเอง · ถ้าคอลัมน์ว่าง ต้องจำว่า "กางเอง" ไม่งั้นระบบพับกลับทันที
    return { folded: folded.filter((x) => x !== k), opened: column.count === 0 ? [...opened.filter((x) => x !== k), k] : opened.filter((x) => x !== k) };
  }
  return { folded: [...folded.filter((x) => x !== k), k], opened: opened.filter((x) => x !== k) };
}
