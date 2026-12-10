/**
 * ใบงาน (Design Dashboard) ↔ อัลบั้ม SAMPLE Images แบบ "ผูกตรง" — ตรรกะล้วน (เทสต์ lib/__tests__/design-sheet-sample-sync.test.ts)
 * เจ้าของเลือก 2026-12-10 (ปุ่มเชื่อม SAMPLE แบบ B): ผูกได้หลายอัลบั้ม · รูปในอัลบั้มซิงค์เข้า "ไฟล์แนบ" ของใบงาน (ชี้ไฟล์เดิม ไม่ก๊อป)
 *   - ทำไมไม่ใช้ "ผูกผ่านสินค้า" (lib/design-sheet-album-links-server): ใบงานสถานะ "ออกแบบ" ยังไม่มีสินค้าเลย (เช็ก DB 2026-12-10: 0/37 ใบ)
 *   - ที่เก็บ: china_app_settings skey `ds_sample:<sheetId>` (1 ใบ = 1 แถว ไม่ชนกันตอนหลายคนกดพร้อมกัน · ไม่มีตาราง/คอลัมน์ใหม่)
 *   - สวิตช์ "ขยับสถานะอัตโนมัติ" รายแบรนด์: skey `ds_sample_auto_off` = { <brand_id>: true } (ไม่มีคีย์ = เปิด · ค่าเริ่มต้น)
 * ฝั่ง server: lib/design-sheet-sample-sync-server.ts · API /api/design-sheets/sample-links
 */

export const SAMPLE_LINK_PREFIX = "ds_sample:";
export const SAMPLE_AUTO_OFF_KEY = "ds_sample_auto_off";

/** สถานะที่ซิงค์รูปครั้งแรกแล้วย้ายให้ (ออกแบบ · กำลังทำตัวอย่าง/แก้ไขตาม Comment) → รอส่งลูกค้า — key จริงใน erp_workflow_states (เช็ก 2026-12-10) */
export const AUTO_MOVE_FROM: ReadonlySet<string> = new Set(["design", "revising"]);
export const AUTO_MOVE_TO = "quoted";
export const AUTO_MOVE_TO_LABEL = "รอส่งลูกค้า";

export type SyncedEntry = { id: string; at: string };
export type SampleLink = {
  album_ids: string[];
  /** รูปที่เคยซิงค์เข้าใบงานแล้ว (asset id + เวลา) — เอารูปออกจากใบงานเองแล้วไม่ซิงค์กลับมาอีก · ใช้นับป้าย "SAMPLE +n" */
  synced: SyncedEntry[];
  /** ซิงค์ที่มีรูปเข้าครั้งแรกเมื่อไหร่ (ครั้งเดียวเท่านั้นที่อาจขยับสถานะ) */
  first_synced_at: string | null;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** อ่านค่าจาก DB ให้ปลอดภัย (ค่าเสีย/ไม่มี = ว่าง) */
export function cleanSampleLink(raw: unknown): SampleLink {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const album_ids = [...new Set((Array.isArray(o.album_ids) ? o.album_ids : []).map(str).filter(Boolean))];
  const seen = new Set<string>();
  const synced: SyncedEntry[] = [];
  for (const e of Array.isArray(o.synced) ? o.synced : []) {
    const r = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
    const id = str(r.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    synced.push({ id, at: str(r.at) || new Date(0).toISOString() });
  }
  return { album_ids, synced, first_synced_at: str(o.first_synced_at) || null };
}

export type AlbumAsset = { id: string; r2_key: string };

/** รูปที่ต้องซิงค์เข้าใบงานรอบนี้: อยู่ในอัลบั้มที่ผูก · ยังไม่เคยซิงค์ · ยังไม่อยู่ในไฟล์แนบ (เทียบไฟล์จริง r2_key — ไม่ใช่ชื่อไฟล์) */
export function assetsToSync(albumAssets: readonly AlbumAsset[], link: Pick<SampleLink, "synced">, attachedKeys: Iterable<string>): AlbumAsset[] {
  const done = new Set(link.synced.map((s) => s.id));
  const attached = new Set(attachedKeys);
  const out: AlbumAsset[] = [];
  const seen = new Set<string>();
  for (const a of albumAssets) {
    if (!a.r2_key || done.has(a.id) || attached.has(a.r2_key) || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

/** รูปที่อยู่ในไฟล์แนบแล้วแต่ยังไม่ได้จด (เช่น ส่งจากหน้า SAMPLE เอง) → จดว่าซิงค์แล้ว ไม่นับเป็น "ใหม่" */
export function alreadyAttached(albumAssets: readonly AlbumAsset[], link: Pick<SampleLink, "synced">, attachedKeys: Iterable<string>): AlbumAsset[] {
  const done = new Set(link.synced.map((s) => s.id));
  const attached = new Set(attachedKeys);
  return albumAssets.filter((a) => !done.has(a.id) && attached.has(a.r2_key));
}

/** ซิงค์ครั้งนี้ควรย้ายสถานะไหม — ครั้งแรกที่มีรูปเข้า · สถานะออกแบบ/ทำตัวอย่าง · ไม่ใช่แบรนด์เรา · แบรนด์ไม่ได้ปิดสวิตช์ */
export function shouldAutoMove(o: { added: number; firstSyncedAt: string | null; status: string | null; ownBrand: boolean; brandAutoOff: boolean }): boolean {
  return o.added > 0 && !o.firstSyncedAt && !!o.status && AUTO_MOVE_FROM.has(o.status) && !o.ownBrand && !o.brandAutoOff;
}

/** ป้าย "SAMPLE +n" บนการ์ด: รูปที่ซิงค์เข้าหลังจากที่ผู้ใช้คนนี้เปิดดูใบงานครั้งล่าสุด (ไม่เคยเปิด = นับทั้งหมด) */
export function unseenCount(synced: readonly (SyncedEntry | string)[], seenAt: string | null | undefined): number {
  const epoch = new Date(0).toISOString();   // เวลา 0 = รูปที่อยู่ในใบงานก่อนผูก (แนบเอง) ไม่นับเป็นรูปใหม่
  return synced.map((s) => (typeof s === "string" ? s : s.at)).filter((at) => at > epoch && (!seenAt || at > seenAt)).length;
}

/** สวิตช์รายแบรนด์จาก DB → ชุด brand_id ที่ปิด */
export function cleanAutoOff(raw: unknown): Set<string> {
  const out = new Set<string>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === true && k) out.add(k);
  return out;
}
