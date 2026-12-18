/**
 * 🎁 ชุดสินค้า (ชุดเสมือน / Gift set) — กติกากลาง (pure · เทสต์ lib/__tests__/sku-set.test.ts)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-03: "ชุดเสมือน" — ชุดไม่เก็บยอดเอง
 *   ยอดชุด = จำนวนชุดที่ประกอบได้จากชิ้นที่เหลือน้อยที่สุด (min(floor(ยอดชิ้น / จำนวนต่อชุด)))
 *   ขายชุด = ตัดสต๊อกชิ้นในชุด · คืนของ = คืนเข้าชิ้นในชุด
 * ข้อมูล = ตาราง sku_bundles (kind='set', set_sku_id = SKU ของชุด) + sku_bundle_items (sku_id, qty ต่อชุด)
 *
 * ใช้ร่วม (ห้ามเขียนสูตรเอง):
 *   setAvailable      ยอดชุด + ชิ้นคอขวด          → หน้าชุดสินค้า · หน้าสต็อกออนไลน์ (ส่งยอดขึ้นร้าน)
 *   explodeLines      แตกบรรทัดชุดเป็นชิ้น          → ตัวตัด/คืนคลังออนไลน์ · หน้าแพ็ก · รายงานขาย "แตกเป็นชิ้น"
 *   setUnitCost       ต้นทุนชุด = รวมต้นทุนชิ้น      → กำไรต่อออเดอร์ · หน้าชุด (ซ่อนตามสิทธิ์)
 *   parseShopSetCode / splitSetParts / planSetDrafts  อ่านสูตรจากรหัสบนร้าน เช่น LM-GS140(MGN369-01L,TTM061-04)
 * ฝั่ง server (โหลดสูตรจาก DB) = lib/sku-set-server
 */

export type SetItem = { sku_id: string; code: string; qty: number };
export type SetRecipe = { bundle_id: string; set_sku_id: string; set_code: string; name: string | null; items: SetItem[] };

const posInt = (n: unknown) => { const v = Math.floor(Number(n)); return Number.isFinite(v) && v > 0 ? v : 1; };

// ── ยอดชุด ──────────────────────────────────────────────────────────────
export type SetAvailability = {
  /** ประกอบได้กี่ชุด · null = ยังไม่มีข้อมูลสต๊อกของชิ้นไหนเลย (อย่าตีความเป็น 0) */
  sets: number | null;
  /** ชิ้นที่ทำให้ได้ชุดน้อยสุด (คอขวด) */
  bottleneck: string | null;
  perItem: { sku_id: string; stock: number | null; can: number | null }[];
};

/**
 * stockOf(sku_id) = ยอดชิ้น (null = ไม่มีข้อมูล) · ชิ้นที่ไม่มีข้อมูลแต่ชิ้นอื่นมี = นับเป็น 0 (ขายชุดไม่ได้จนกว่าจะนับ)
 * ยอดติดลบ = 0 ชุด
 */
export function setAvailable(items: readonly SetItem[], stockOf: (skuId: string) => number | null | undefined): SetAvailability {
  if (!items.length) return { sets: 0, bottleneck: null, perItem: [] };
  const perItem = items.map((it) => {
    const s = stockOf(it.sku_id);
    const stock = s == null ? null : Number(s);
    return { sku_id: it.sku_id, stock, can: stock == null ? null : Math.max(0, Math.floor(stock / posInt(it.qty))) };
  });
  if (perItem.every((p) => p.can == null)) return { sets: null, bottleneck: null, perItem };
  let best: { sku_id: string; can: number } | null = null;
  for (const p of perItem) { const c = p.can ?? 0; if (!best || c < best.can) best = { sku_id: p.sku_id, can: c }; }
  return { sets: best!.can, bottleneck: best!.sku_id, perItem };
}

// ── แตกชุดเป็นชิ้น ──────────────────────────────────────────────────────
export type ExplodedFrom = { set_sku_id: string; set_code: string; set_qty: number };

/**
 * บรรทัดที่ sku_id เป็นชุด → แทนด้วยชิ้นในชุด (จำนวน = จำนวนชุด × จำนวนต่อชุด) · บรรทัดอื่นคงเดิม
 * ชิ้นที่ได้มี from_set บอกว่ามาจากชุดไหน (หน้าแพ็กโชว์ป้าย "จากชุด") · ชุดซ้อนชุด = ไม่แตกต่อ (กันวนไม่จบ)
 */
export function explodeLines<T extends { sku_id: string | null; qty: number; code?: string | null }>(
  lines: readonly T[], recipes: ReadonlyMap<string, SetRecipe>,
): (T & { from_set?: ExplodedFrom })[] {
  const out: (T & { from_set?: ExplodedFrom })[] = [];
  for (const l of lines) {
    const r = l.sku_id ? recipes.get(l.sku_id) : undefined;
    if (!r || !r.items.length) { out.push(l); continue; }
    for (const it of r.items) {
      out.push({ ...l, sku_id: it.sku_id, code: it.code, qty: l.qty * posInt(it.qty), from_set: { set_sku_id: r.set_sku_id, set_code: r.set_code, set_qty: l.qty } });
    }
  }
  return out;
}

// ── ต้นทุนชุด ───────────────────────────────────────────────────────────
/** ต้นทุนชุด = Σ ต้นทุนชิ้น × จำนวนต่อชุด · ชิ้นไหนไม่มีต้นทุน = ไม่รู้ต้นทุนชุด (null) + บอกว่าขาดตัวไหน */
export function setUnitCost(items: readonly SetItem[], costOf: (skuId: string) => number | null | undefined): { cost: number | null; missing: string[] } {
  let sum = 0; const missing: string[] = [];
  for (const it of items) {
    const c = costOf(it.sku_id);
    if (c == null || !(Number(c) > 0)) { missing.push(it.code || it.sku_id); continue; }
    sum += Number(c) * posInt(it.qty);
  }
  if (!items.length || missing.length) return { cost: null, missing };
  return { cost: Math.round(sum * 100) / 100, missing };
}

// ── อ่านสูตรจากรหัสบนร้าน ───────────────────────────────────────────────
/** "LM-GS140(MGN369-01L,TTM061-04)" → { base: "LM-GS140", inner: "MGN369-01L,TTM061-04" } · ไม่ใช่รูปแบบนี้ = null */
export function parseShopSetCode(code: string | null | undefined): { base: string; inner: string } | null {
  const m = /^\s*([^()]+?)\s*\(([^()]+)\)\s*$/.exec(code ?? "");
  if (!m) return null;
  const base = m[1].trim(), inner = m[2].trim();
  if (!base || !inner || !/[,+/]/.test(inner)) return null;
  return { base, inner };
}

/**
 * รหัสชุดแบบต่อกันด้วย "+" ไม่มีวงเล็บ เช่น SHB05-04+BSAC007-06 (เจ้าของเลือก 2026-12-18 · หน้าจับคู่สินค้า)
 *   รหัสชุด = รหัสบนร้านตามที่เห็น (ตัวพิมพ์ใหญ่ · ร้านต่างกันแค่ตัวพิมพ์ = ชุดเดียวกัน)
 *   ทุกชิ้นต้องหน้าตาเป็นรหัส (ขึ้นต้นตัวอักษร/ตัวเลข · มีตัวเลข · ใช้ได้แค่ - / . _ #) ไม่งั้น null — กันข้อความอย่าง "ฟรี+ของแถม"
 */
export function parsePlusSetCode(code: string | null | undefined): { base: string; inner: string } | null {
  const c = (code ?? "").trim();
  if (!c.includes("+") || /[()\s,]/.test(c)) return null;
  const parts = c.split("+");
  if (parts.length < 2 || parts.some((x) => !/^[A-Za-z0-9][A-Za-z0-9\-/._#]*$/.test(x) || !/\d/.test(x) || !/[A-Za-z]/.test(x))) return null;
  return { base: c.toUpperCase(), inner: parts.join("+") };
}

/** รหัสชุดแบบไหนก็ได้ — base(ชิ้น,ชิ้น) · หรือถ้า opts.plus = ชิ้น+ชิ้น ด้วย */
export function parseAnySetCode(code: string | null | undefined, opts: { plus?: boolean } = {}): { base: string; inner: string } | null {
  return parseShopSetCode(code) ?? (opts.plus ? parsePlusSetCode(code) : null);
}

/**
 * แยกชิ้นในวงเล็บ — ร้านใช้ตัวคั่นปน ( , + / ) แต่ "/" ก็อยู่ในรหัสจริงด้วย (MGN236-01/1L · ไซซ์แหวน LJRG31-01/49)
 * วิธี: ตัดด้วย , และ + ก่อน → ก้อนที่ยังไม่ใช่รหัสที่มีจริง ลองตัดด้วย "/" แล้วต่อกลับให้ได้รหัสที่มีจริงยาวสุด
 * isKnown(code) = มี SKU รหัสนี้ในระบบไหม (เทียบตัวพิมพ์ใหญ่) · ชิ้นที่หาไม่เจอ = คืนรหัสตามที่เห็น (known=false) ให้คนเลือกเอง
 */
export function splitSetParts(inner: string, isKnown: (code: string) => boolean): { code: string; known: boolean }[] {
  const out: { code: string; known: boolean }[] = [];
  for (const chunk of inner.split(/[,+]/).map((s) => s.trim()).filter(Boolean)) {
    if (isKnown(chunk) || !chunk.includes("/")) { out.push({ code: chunk, known: isKnown(chunk) }); continue; }
    const bits = chunk.split("/").map((s) => s.trim()).filter(Boolean);
    let i = 0;
    while (i < bits.length) {
      let hit = -1;
      for (let j = bits.length; j > i; j--) { if (isKnown(bits.slice(i, j).join("/"))) { hit = j; break; } }
      if (hit > 0) { out.push({ code: bits.slice(i, hit).join("/"), known: true }); i = hit; continue; }
      // ไม่เจอ: ก้อนสั้น ๆ ตัวเลขล้วน (49/51) = ไซซ์ของชิ้นก่อนหน้า → ต่อท้ายชิ้นก่อน ไม่งั้นเป็นชิ้นใหม่ที่หาไม่เจอ
      if (/^\d{1,3}$/.test(bits[i]) && out.length) { const prev = out[out.length - 1]; prev.code = `${prev.code}/${bits[i]}`; prev.known = isKnown(prev.code); }
      else out.push({ code: bits[i], known: false });
      i++;
    }
  }
  // รวมชิ้นซ้ำ = จำนวนต่อชุดมากกว่า 1 จะทำตอนวางแผน (planSetDrafts)
  return out;
}

/** คำที่ต่างกันระหว่างรหัสในวงเล็บของชุดเดียวกัน (เช่น L / M / S หรือ 49 / 51) — ใช้ตั้งรหัสชุดต่อไซซ์ */
export function variantSuffixes(inners: readonly string[]): string[] {
  if (inners.length <= 1) return inners.map(() => "");
  let pre = inners[0].length, suf = inners[0].length;
  for (const s of inners) {
    let i = 0; while (i < pre && i < s.length && s[i] === inners[0][i]) i++; pre = i;
    let j = 0; while (j < suf && j < s.length && s[s.length - 1 - j] === inners[0][inners[0].length - 1 - j]) j++; suf = j;
  }
  const mids = inners.map((s) => s.slice(pre, Math.max(pre, s.length - suf)).replace(/[^A-Za-z0-9]/g, "").toUpperCase());
  const ok = mids.every((m) => m.length > 0 && m.length <= 6) && new Set(mids).size === mids.length;
  return ok ? mids : inners.map((_, i) => String(i + 1));
}

export type ShopSetCode = { code: string; shop?: string | null; brand_id?: string | null; sold?: number };
export type SetDraft = {
  /** รหัส SKU ของชุดที่จะใช้ (LM-GS140-L หรือ LM-GS140 ถ้ามีแบบเดียว) */
  set_code: string; base: string; suffix: string;
  parts: { code: string; known: boolean; qty: number }[];
  shop_codes: ShopSetCode[];
  sold: number;
};

/**
 * รหัสบนร้านที่มีสูตรในวงเล็บ → ร่างชุด (ข้อเสนอ 1+2 · เจ้าของเลือก 2026-12-03)
 * รหัสเดียวกันหลายร้าน = ชุดเดียว · base เดียวกันแต่สูตรต่าง (ไซซ์) = ชุดแยกต่อไซซ์ "base-ไซซ์" (กฎ "ไซซ์ต้องมี SKU ของตัวเอง")
 */
export function planSetDrafts(codes: readonly ShopSetCode[], isKnown: (code: string) => boolean, opts: { plus?: boolean } = {}): SetDraft[] {
  const byBase = new Map<string, Map<string, ShopSetCode[]>>();
  for (const c of codes) {
    const p = parseAnySetCode(c.code, opts); if (!p) continue;
    const inner = p.inner.replace(/\s+/g, "").toUpperCase();
    const m = byBase.get(p.base) ?? byBase.set(p.base, new Map()).get(p.base)!;
    (m.get(inner) ?? m.set(inner, []).get(inner)!).push(c);
  }
  const out: SetDraft[] = [];
  for (const [base, variants] of byBase) {
    const inners = [...variants.keys()].sort();
    const sufs = variantSuffixes(inners);
    inners.forEach((inner, i) => {
      const counts = new Map<string, { code: string; known: boolean; qty: number }>();
      for (const p of splitSetParts(inner, isKnown)) {
        const k = p.code.toUpperCase(); const cur = counts.get(k);
        if (cur) cur.qty++; else counts.set(k, { ...p, qty: 1 });
      }
      const shop_codes = variants.get(inner)!;
      out.push({ set_code: sufs[i] ? `${base}-${sufs[i]}` : base, base, suffix: sufs[i], parts: [...counts.values()], shop_codes, sold: shop_codes.reduce((a, c) => a + (c.sold ?? 0), 0) });
    });
  }
  return out.sort((a, b) => b.sold - a.sold || a.set_code.localeCompare(b.set_code));
}

/** ชื่อเริ่มต้นของชุด (แก้ได้ทีหลัง) — "Gift set MGN369-01L + TTM061-04" */
export const defaultSetName = (d: Pick<SetDraft, "parts">) => `Gift set ${d.parts.map((p) => (p.qty > 1 ? `${p.code}×${p.qty}` : p.code)).join(" + ")}`;
