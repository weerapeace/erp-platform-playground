// ตัวดึงใบปะหน้าจริงของ Lazada (2026-11-30) — เรียกจาก app/api/shipping-labels (ทะเบียน adapters.ts) · ไม่เปลี่ยนสถานะออเดอร์
// ขั้นตอน: เลขกล่อง (เกิดตอนแพ็ก) → /order/package/document/get (PDF) → ดาวน์โหลด pdf_url (หรือ file base64) → base64 ให้หน้าพิมพ์
// ยังไม่มีเลขกล่อง = ยังไม่ได้แพ็ก/พร้อมส่ง → บอกให้กด "พร้อมส่ง" ก่อน
import type { SupabaseClient } from "@supabase/supabase-js";
import { lazErrorText, lazGetShippingLabel } from "@/lib/lazada";
import { labelFailureText, type LabelFetchResult } from "@/lib/shipping-label";
import type { LabelOrderRow } from "../shopee/shipping-label";
import { lazTokenOrReason } from "./shared";

const isPdf = (b: Uint8Array) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "");

export async function fetchLazadaLabels(admin: SupabaseClient, rows: LabelOrderRow[], userId: string | null): Promise<LabelFetchResult[]> {
  const fail = (r: LabelOrderRow, code: string, message?: string | null): LabelFetchResult => ({ id: r.id, order_no: r.order_no, ok: false, code, reason: labelFailureText(code, message) });
  const first = rows[0];
  if (!first?.brand_id || !first.platform_id) return rows.map((r) => fail(r, "no_shop", "ออเดอร์นี้ไม่ได้ผูกร้าน Lazada"));
  const tok = await lazTokenOrReason(admin, first.brand_id, first.platform_id, userId);
  if (!tok.ok) return rows.map((r) => fail(r, "token", tok.reason));
  const out: LabelFetchResult[] = [];
  for (let i = 0; i < rows.length; i += 3) {
    out.push(...await Promise.all(rows.slice(i, i + 3).map(async (r): Promise<LabelFetchResult> => {
      if (r.status === "cancelled") return fail(r, "cancelled");
      const pkg = (r.package_no ?? "").trim();
      if (!pkg) return fail(r, "no_tracking");
      try {
        const d = await lazGetShippingLabel(tok.gateway, tok.accessToken, pkg);
        if (d.error) return fail(r, "lazada", `Lazada: ${d.error}`);
        let bytes: Uint8Array | null = null;
        if (d.pdfUrl) {
          const res = await fetch(d.pdfUrl, { cache: "no-store" });
          const b = new Uint8Array(await res.arrayBuffer());
          if (res.ok && isPdf(b)) bytes = b;
        }
        if (!bytes && d.file) { const b = new Uint8Array(Buffer.from(d.file, "base64")); if (isPdf(b)) bytes = b; }
        if (!bytes) return fail(r, "download", "ไฟล์ใบปะหน้าจาก Lazada เปิดไม่ได้ — ลองใหม่ หรือพิมพ์ที่ Seller Center");
        return { id: r.id, order_no: r.order_no, ok: true, pdf: Buffer.from(bytes).toString("base64"), doc_type: "PDF" };
      } catch (e) {
        return fail(r, codeOf(e) || "error", lazErrorText(e));
      }
    })));
  }
  return out;
}
