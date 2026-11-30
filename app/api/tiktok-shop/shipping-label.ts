// ตัวดึงใบปะหน้าจริงของ TikTok Shop (2026-11-30) — เรียกจาก app/api/shipping-labels (ทะเบียน adapters.ts) · ไม่เปลี่ยนสถานะออเดอร์
// ขั้นตอน: เลขกล่อง → Get Package Shipping Document (SHIPPING_LABEL · A6) → ดาวน์โหลด doc_url (PDF) ทันที (ลิงก์อายุสั้น) → base64
// พิมพ์ได้หลังนัดส่ง และก่อนขนส่งมารับเท่านั้น (เอกสาร TikTok 21042102) · เลขพัสดุที่ได้มาเติมลงออเดอร์ถ้ายังว่าง
import type { SupabaseClient } from "@supabase/supabase-js";
import { ttsErrorText, ttsGetShippingDocument } from "@/lib/tiktok-shop";
import { labelFailureText, type LabelFetchResult } from "@/lib/shipping-label";
import type { LabelOrderRow } from "../shopee/shipping-label";
import { ttsTokenOrReason } from "./shared";

const isPdf = (b: Uint8Array) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchTiktokLabels(admin: SupabaseClient, rows: LabelOrderRow[], userId: string | null): Promise<LabelFetchResult[]> {
  const fail = (r: LabelOrderRow, code: string, message?: string | null): LabelFetchResult => ({ id: r.id, order_no: r.order_no, ok: false, code, reason: labelFailureText(code, message) });
  const first = rows[0];
  if (!first?.brand_id || !first.platform_id) return rows.map((r) => fail(r, "no_shop", "ออเดอร์นี้ไม่ได้ผูกร้าน TikTok"));
  const tok = await ttsTokenOrReason(admin, first.brand_id, first.platform_id, userId);
  if (!tok.ok) return rows.map((r) => fail(r, "token", tok.reason));
  const cipher = tok.meta.shops?.[0]?.cipher;
  if (!cipher) return rows.map((r) => fail(r, "token", "ยังไม่รู้รหัสร้าน TikTok — กด ตรวจการเชื่อมต่อ ที่บัญชีแพลตฟอร์มก่อน"));

  const out: LabelFetchResult[] = [];
  for (let i = 0; i < rows.length; i += 3) {
    out.push(...await Promise.all(rows.slice(i, i + 3).map(async (r): Promise<LabelFetchResult> => {
      if (r.status === "cancelled") return fail(r, "cancelled");
      const pkg = (r.package_no ?? "").trim();
      if (!pkg) return fail(r, "no_package", "ไม่พบเลขกล่องของออเดอร์ — กดดึงออเดอร์ TikTok ใหม่");
      try {
        // เพิ่งนัดส่ง = ไฟล์อาจยังไม่เสร็จ (11034037) → ถามซ้ำ ≤ 3 ครั้ง
        let doc: { docUrl: string | null; tracking: string | null } = { docUrl: null, tracking: null };
        for (let k = 0; k < 4; k++) {
          try { doc = await ttsGetShippingDocument(tok.accessToken, cipher, pkg); if (doc.docUrl) break; }
          catch (e) { if (!/11034037|11034023/.test(codeOf(e)) || k === 3) throw e; }
          await sleep(1500);
        }
        if (!doc.docUrl) return fail(r, "not_ready");
        const res = await fetch(doc.docUrl, { cache: "no-store" });
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (!res.ok || !isPdf(bytes)) return fail(r, "download", `ไฟล์ใบปะหน้าจาก TikTok เปิดไม่ได้ (HTTP ${res.status}) — ลองใหม่`);
        if (doc.tracking && !r.tracking_no) await admin.from("platform_orders").update({ tracking_no: doc.tracking }).eq("id", r.id).is("tracking_no", null);
        return { id: r.id, order_no: r.order_no, ok: true, pdf: Buffer.from(bytes).toString("base64"), doc_type: "SHIPPING_LABEL" };
      } catch (e) {
        return fail(r, codeOf(e) || "error", ttsErrorText(e));
      }
    })));
  }
  return out;
}
