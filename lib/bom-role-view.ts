/**
 * 👷 มุมมองสูตรตามบทบาท — ข้อมูล BOM ชุดเดียว แสดง 2 แบบ (ของกลาง · pure · เทสต์ lib/__tests__/bom-role-view.test.ts)
 *   ช่างตัด: วัสดุ + รูป + ชิ้น/ขนาดตัด/จำนวนชิ้น/ห้ามหมุน + ปริมาณต่อ 1 ใบ (ไม่มีรหัส/ราคา)
 *   จัดซื้อ: รหัส + ชื่อ + หน่วย + ยอดรวมตามจำนวนที่จะผลิต (รวมรหัสเดียวกันเป็นแถวเดียว) + ราคา (เฉพาะคนมีสิทธิ์ products.cost.view — API ตัดให้)
 *
 * ยอดรวม = จำนวนต่อ 1 ใบในสูตร × จำนวนผลิต — สูตรเดียวกับตอนเปิดใบสั่งผลิต (app/api/mo/shared explodeBom: required = qty_per × qty)
 *   จำนวนในสูตรรวมค่าเผื่อเสียแล้ว (ตัวคำนวณ lib/bom-calc ใส่ให้ตอนทำสูตร) → ที่นี่ไม่บวกซ้ำ
 *   บรรทัดไซส์ (size_variant) ใช้จำนวนกลางของสูตร — ยอดตามไซส์ดูในใบสั่งผลิต
 * ข้อมูลจาก GET /api/bom/role-view · หน้า /master/bom/view · พิมพ์ใบตัด /print/bom-cut-sheet
 */

export type RoleViewLine = {
  id: string;
  sequence: number | null;
  component_sku: string | null;
  component_name: string | null;
  qty: number | null;
  uom: string | null;
  waste_percent: number | null;
  slot_code: string | null;
  piece_name: string | null;
  cut_width: number | null;
  cut_length: number | null;
  pieces: number | null;
  no_rotate: boolean;
  is_optional: boolean;
  material_type: string | null;
  image_key: string | null;
  /** ราคาซื้อต่อหน่วย — null เมื่อไม่มีสิทธิ์ดูต้นทุน หรือไม่มีราคา */
  unit_price: number | null;
};

export type CutRow = {
  key: string;
  material: string;
  material_type: string | null;
  image_key: string | null;
  piece: string | null;
  size: string | null;           // "32 × 24 ซม."
  pieces: number | null;
  no_rotate: boolean;
  qty: number | null;
  uom: string | null;
  optional: boolean;
};

export type BuyRow = {
  key: string;
  code: string | null;
  name: string;
  material_type: string | null;
  uom: string | null;
  per_unit: number;              // ต่อ 1 ใบ (รวมบรรทัดที่ใช้รหัสเดียวกัน)
  total: number;                 // × จำนวนผลิต
  unit_price: number | null;
  amount: number | null;         // total × unit_price
  lines: number;
};

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

/** ลำดับตามสูตร (sequence) แล้วตามชนิดวัตถุดิบ */
function ordered(lines: RoleViewLine[]): RoleViewLine[] {
  return [...lines].sort((a, b) => (a.sequence ?? 9999) - (b.sequence ?? 9999) || (a.material_type ?? "").localeCompare(b.material_type ?? ""));
}

export function cutterRows(lines: RoleViewLine[]): CutRow[] {
  return ordered(lines).map((l) => {
    const hasSize = (l.cut_width ?? 0) > 0 && (l.cut_length ?? 0) > 0;
    return {
      key: l.id,
      material: l.component_name || l.component_sku || "—",
      material_type: l.material_type,
      image_key: l.image_key,
      piece: l.piece_name || l.slot_code || null,
      size: hasSize ? `${fmt(l.cut_width!)} × ${fmt(l.cut_length!)} ซม.` : null,
      pieces: hasSize ? (l.pieces ?? 1) : null,
      no_rotate: l.no_rotate,
      qty: l.qty,
      uom: l.uom,
      optional: l.is_optional,
    };
  });
}

/** รวมตามรหัส + หน่วย (รหัสเดียวกันคนละหน่วย = คนละแถว ไม่บวกข้ามหน่วย) */
export function buyerRows(lines: RoleViewLine[], produceQty: number): BuyRow[] {
  const n = Number.isFinite(produceQty) && produceQty > 0 ? produceQty : 1;
  const map = new Map<string, BuyRow>();
  for (const l of ordered(lines)) {
    const per = Number(l.qty) || 0;
    const key = `${l.component_sku ?? l.component_name ?? l.id}|${(l.uom ?? "").trim()}`;
    const cur = map.get(key);
    if (cur) {
      cur.per_unit = r4(cur.per_unit + per);
      cur.lines += 1;
      if (cur.unit_price == null && l.unit_price != null) cur.unit_price = l.unit_price;
    } else {
      map.set(key, {
        key, code: l.component_sku, name: l.component_name || l.component_sku || "—", material_type: l.material_type,
        uom: l.uom, per_unit: r4(per), total: 0, unit_price: l.unit_price, amount: null, lines: 1,
      });
    }
  }
  return [...map.values()].map((b) => {
    const total = r4(b.per_unit * n);
    return { ...b, total, amount: b.unit_price != null ? r2(total * b.unit_price) : null };
  });
}

export function buyerTotal(rows: BuyRow[]): number | null {
  const priced = rows.filter((r) => r.amount != null);
  return priced.length ? r2(priced.reduce((s, r) => s + (r.amount ?? 0), 0)) : null;
}
