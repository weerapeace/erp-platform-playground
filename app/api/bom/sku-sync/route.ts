/**
 * 🔗 สูตร BOM ตาม SKU — หน้ารวม /master/bom/sku-sync (เจ้าของเลือก 2026-12-03)
 *
 *  GET  → { orphans: รหัสในสูตรที่หาไม่เจอใน SKU (จัดกลุ่มตามรหัส + ตัวที่ระบบเดาจากชื่อ),
 *           drift:   สูตรที่มีบรรทัดค่าไม่ตรง SKU (หน้ากว้าง/ขนาดผืน/หน่วย/มาเป็น) }
 *         อ่านจาก view bom_lines_sku_status (กติกาเดียวกับ lib/bom-sku-drift)
 *  POST { action:"replace", old_code, sku_id } → เปลี่ยนรหัสเดิมเป็น SKU ที่เลือก ในทุกบรรทัดสูตรที่ใช้อยู่ (ชื่อตาม SKU)
 *       { action:"undo", items:[{id, code, name}] } → ย้อนกลับ (คืนรหัส/ชื่อเดิมทีละบรรทัด)
 *  ไม่แตะใบสั่งผลิต (mo_materials มีสำเนาของตัวเอง) · ทุกการแก้ลง audit (changes)
 *  สิทธิ์: ดู = products.view · แก้ = products.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor } from "@/lib/audit";

type StatusRow = { id: string; bom_code: string; component_sku: string; component_name: string | null; orphan: boolean; drift: boolean };

async function readStatus(admin: ReturnType<typeof supabaseAdmin>, col: "orphan" | "drift"): Promise<StatusRow[]> {
  const out: StatusRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("bom_lines_sku_status")
      .select("id, bom_code, component_sku, component_name, orphan, drift").eq(col, true).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as StatusRow[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [orphanRows, driftRows] = await Promise.all([readStatus(admin, "orphan"), readStatus(admin, "drift")]);

    // ── รหัสที่หายไป: จัดกลุ่มตามรหัส ──
    const byCode = new Map<string, { code: string; names: Map<string, number>; lines: number; boms: Set<string> }>();
    for (const r of orphanRows) {
      const g = byCode.get(r.component_sku) ?? { code: r.component_sku, names: new Map(), lines: 0, boms: new Set() };
      g.lines++; g.boms.add(r.bom_code);
      const nm = (r.component_name ?? "").trim(); if (nm) g.names.set(nm, (g.names.get(nm) ?? 0) + 1);
      byCode.set(r.component_sku, g);
    }
    // ตัวที่ระบบเดา = SKU ที่ชื่อ (ตัด " (Copy)") ตรงกับชื่อในสูตร
    const stripCopy = (s: string) => s.replace(/\s*\(copy\)\s*$/i, "").trim();
    const allNames = [...new Set([...byCode.values()].flatMap((g) => [...g.names.keys()].flatMap((n) => [n, stripCopy(n)])))].filter(Boolean);
    const guessByName = new Map<string, { id: string; code: string; name: string }>();
    for (let i = 0; i < allNames.length; i += 200) {
      const { data } = await admin.from("skus_v2").select("id, code, name_th").in("name_th", allNames.slice(i, i + 200)).neq("is_active", false);
      for (const s of (data ?? []) as { id: string; code: string; name_th: string }[]) if (!guessByName.has(s.name_th)) guessByName.set(s.name_th, { id: s.id, code: s.code, name: s.name_th });
    }
    const orphans = [...byCode.values()].map((g) => {
      const names = [...g.names.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
      const guess = names.map((n) => guessByName.get(n) ?? guessByName.get(stripCopy(n))).find(Boolean) ?? null;
      return { code: g.code, name: names[0] ?? "", lines: g.lines, boms: g.boms.size, bom_codes: [...g.boms].slice(0, 8), guess };
    }).sort((a, b) => b.lines - a.lines);

    // ── สูตรที่ค่าไม่ตรง SKU: จัดกลุ่มตามสูตร + หา id หัวสูตรไว้เปิด ──
    const byBom = new Map<string, { bom_code: string; lines: number; codes: Set<string> }>();
    for (const r of driftRows) {
      const g = byBom.get(r.bom_code) ?? { bom_code: r.bom_code, lines: 0, codes: new Set() };
      g.lines++; g.codes.add(r.component_sku); byBom.set(r.bom_code, g);
    }
    const bomCodes = [...byBom.keys()];
    const heads = new Map<string, { id: string; product_name: string | null; status: string | null }>();
    for (let i = 0; i < bomCodes.length; i += 200) {
      const { data } = await admin.from("bom_headers").select("id, bom_code, product_name, status").in("bom_code", bomCodes.slice(i, i + 200));
      for (const h of (data ?? []) as { id: string; bom_code: string; product_name: string | null; status: string | null }[]) heads.set(h.bom_code, h);
    }
    const drift = [...byBom.values()].map((g) => ({
      bom_code: g.bom_code, lines: g.lines, codes: [...g.codes].slice(0, 6),
      bom_id: heads.get(g.bom_code)?.id ?? null, product_name: heads.get(g.bom_code)?.product_name ?? null, status: heads.get(g.bom_code)?.status ?? null,
    })).sort((a, b) => b.lines - a.lines);

    return NextResponse.json({ orphans, drift, totals: { orphan_lines: orphanRows.length, orphan_codes: orphans.length, drift_lines: driftRows.length, drift_boms: drift.length } });
  } catch (e) {
    return NextResponse.json({ error: "โหลดข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง", detail: e instanceof Error ? e.message : String(e) }, { status: 503 });
  }
}

type UndoItem = { id: string; code: string; name: string | null };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const admin = supabaseAdmin();
  let body: { action?: string; old_code?: string; sku_id?: string; items?: UndoItem[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  if (body.action === "replace") {
    const oldCode = String(body.old_code ?? "").trim();
    if (!oldCode || !body.sku_id) return NextResponse.json({ error: "ต้องระบุรหัสเดิมและ SKU ใหม่" }, { status: 400 });
    const { data: sku } = await admin.from("skus_v2").select("id, code, name_th").eq("id", body.sku_id).maybeSingle();
    const s = sku as { id: string; code: string; name_th: string | null } | null;
    if (!s) return NextResponse.json({ error: "ไม่พบ SKU ที่เลือก" }, { status: 404 });
    if (s.code === oldCode) return NextResponse.json({ error: "เป็นรหัสเดียวกันอยู่แล้ว" }, { status: 400 });
    // กันแก้ผิด: ทำได้เฉพาะรหัสที่หาไม่เจอใน SKU จริง ๆ
    const { data: still } = await admin.from("skus_v2").select("id").eq("code", oldCode).limit(1);
    if ((still ?? []).length) return NextResponse.json({ error: `รหัส ${oldCode} ยังมีอยู่ใน SKU — เปลี่ยนที่หน้าแก้สูตรแทน` }, { status: 400 });

    const { data: rows, error } = await admin.from("bom_lines").select("id, bom_code, component_name").eq("component_sku", oldCode).not("is_active", "is", false);
    if (error) return NextResponse.json({ error: "อ่านบรรทัดสูตรไม่สำเร็จ" }, { status: 500 });
    const lines = (rows ?? []) as { id: string; bom_code: string; component_name: string | null }[];
    if (!lines.length) return NextResponse.json({ error: "ไม่มีบรรทัดสูตรที่ใช้รหัสนี้แล้ว" }, { status: 404 });
    const ids = lines.map((l) => l.id);
    const { error: uErr } = await admin.from("bom_lines").update({ component_sku: s.code, component_name: s.name_th, updated_at: new Date().toISOString() }).in("id", ids);
    if (uErr) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ยังไม่มีอะไรเปลี่ยน" }, { status: 500 });
    const boms = [...new Set(lines.map((l) => l.bom_code))];
    await writeAuditFor(request, admin, {
      action: "bom.orphan_replace", entityType: "bom_lines", entityId: s.id,
      metadata: { old_code: oldCode, new_code: s.code, lines: ids.length, boms: boms.slice(0, 50), changes: [{ field: "component_sku", label: "รหัสวัตถุดิบ", old: oldCode, new: s.code }] },
    });
    const undo: UndoItem[] = lines.map((l) => ({ id: l.id, code: oldCode, name: l.component_name }));
    return NextResponse.json({ ok: true, lines: ids.length, boms: boms.length, new_code: s.code, undo });
  }

  if (body.action === "undo") {
    const items = (Array.isArray(body.items) ? body.items : []).filter((x) => x && typeof x.id === "string" && typeof x.code === "string").slice(0, 2000);
    if (!items.length) return NextResponse.json({ error: "ไม่มีอะไรให้ย้อน" }, { status: 400 });
    // จัดกลุ่มตาม (รหัส, ชื่อ) → อัปเดตทีละกลุ่ม
    const groups = new Map<string, UndoItem[]>();
    for (const it of items) { const k = `${it.code}\u0000${it.name ?? ""}`; groups.set(k, [...(groups.get(k) ?? []), it]); }
    for (const g of groups.values()) {
      const { error } = await admin.from("bom_lines").update({ component_sku: g[0].code, component_name: g[0].name, updated_at: new Date().toISOString() }).in("id", g.map((x) => x.id));
      if (error) return NextResponse.json({ error: "ย้อนกลับไม่สำเร็จบางส่วน ลองใหม่อีกครั้ง" }, { status: 500 });
    }
    await writeAuditFor(request, admin, {
      action: "bom.orphan_replace_undo", entityType: "bom_lines", entityId: null,
      metadata: { lines: items.length, restored_code: items[0].code, changes: [{ field: "component_sku", label: "รหัสวัตถุดิบ", old: "(SKU ที่เลือก)", new: items[0].code }] },
    });
    return NextResponse.json({ ok: true, lines: items.length });
  }

  return NextResponse.json({ error: "action ไม่ถูกต้อง" }, { status: 400 });
}
