/**
 * ✂️ ตัวแยกชิ้นจากไฟล์ออกแบบ — ฝั่งเซิร์ฟเวอร์ (ของกลาง · รอบ 5 เจ้าของเลือก 2026-12-06 โครง A + ข้อ 1-4)
 *
 * 1) resolveDesignSource — ไฟล์ในคลังใบนี้ "ไฟล์ออกแบบตัวจริงอยู่ไหน" (ให้ตัวแยกชิ้นดึงมาเองไม่ต้องโหลด-อัปใหม่)
 *      ไฟล์เองเป็น .ai/.eps/.pdf/.svg/.psd ในคลัง (R2) → r2
 *      ลิงก์ต้นฉบับ (master_url) เป็นไฟล์ Google Drive → drive · เป็นโฟลเดอร์ Drive → หาไฟล์ออกแบบในโฟลเดอร์ (ชื่อใกล้ชื่องานก่อน)
 *      path NAS (Z:\ \\nas) → none (เว็บเข้าไม่ถึง ให้ผู้ใช้เลือกไฟล์จากเครื่อง)
 * 2) driveReadChunk — อ่านไฟล์ Drive ทีละท่อน (Vercel ส่งกลับได้ไม่เกิน ~4.5MB ต่อครั้ง)
 * 3) pushPieceToDrive — อัป PNG ชิ้นขึ้น Drive บริษัท: [แบรนด์] › ชิ้นจากไฟล์ออกแบบ › [ชื่อไฟล์ต้นทาง] (โครง A)
 *      ชื่อซ้ำในโฟลเดอร์ = เติม _v2, _v3 (ไม่ทับเงียบ) · พัง = assets.piece_drive.status 'failed' ลองใหม่ได้ (PNG ยังอยู่ในคลัง)
 * 4) startOriginalUpload — ไฟล์ต้นฉบับที่ลากจากเครื่องขึ้น Drive (กฎ artwork_source = Drive) โฟลเดอร์เดียวกับชิ้น
 *      เนื้อไฟล์ (sha256) ตรงกับไฟล์ที่มีในโฟลเดอร์แล้ว = ใช้ไฟล์เดิม ไม่อัปซ้ำ · ชื่อซ้ำแต่เนื้อต่าง = _v2 · อัปจริงผ่าน lib/drive-chunk-upload
 *      ต้นฉบับพัง = piece_drive.kind "original" (เซิร์ฟเวอร์ลองใหม่เองไม่ได้ — ไฟล์อยู่ในเครื่องผู้ใช้ · components/vector-splitter/original-stash)
 * doc: docs/vector-splitter.md (รอบ 5)
 */
import { supabaseAdmin } from "./supabase-admin";
import { r2GetObject } from "./r2";
import {
  DRIVE_ROOT_FOLDER_ID, driveAccessToken, driveCreateResumableSession, driveEnsureFolder, driveFileMeta, driveListFiles, driveUploadFile,
  parseDriveFileId, parseDriveFolderId,
} from "./google-drive";

type Admin = ReturnType<typeof supabaseAdmin>;

export const SPLIT_EXTS = ["ai", "eps", "pdf", "svg", "psd"] as const;
export const SPLIT_DRIVE_SUBFOLDER = "ชิ้นจากไฟล์ออกแบบ";
/** ท่อนละ 4MB (ต่ำกว่าลิมิตคำตอบของ Vercel ~4.5MB) */
export const SPLIT_CHUNK_BYTES = 4 * 1024 * 1024;
/** ลองอัปใหม่สูงสุดกี่ครั้งแบบอัตโนมัติ (กดลองใหม่เองได้ไม่จำกัด) */
export const PIECE_DRIVE_MAX_AUTO_TRIES = 5;

export type PieceDrive = {
  status: "ok" | "pending" | "failed";
  file_id?: string | null; url?: string | null; name?: string | null;
  folder_id?: string | null; folder_url?: string | null; folder_name?: string | null;
  error?: string | null; tries?: number; at?: string;
  /** original = ไฟล์ต้นฉบับ (.ai ฯลฯ) ของการ์ดต้นทาง — ลองใหม่ได้จากเครื่องที่ลากไฟล์เท่านั้น · ไม่มี = ชิ้น PNG */
  kind?: "piece" | "original"; size?: number | null; reused?: boolean;
};

export type DesignSource =
  | { kind: "r2"; name: string; size: number | null; ext: string }
  | { kind: "drive"; file_id: string; name: string; size: number | null; ext: string }
  | { kind: "none"; reason: string; path: string | null };

const extOfName = (n: string) => (n.split(".").length > 1 ? n.split(".").pop()!.toLowerCase() : "");
const isSplitExt = (e: string) => (SPLIT_EXTS as readonly string[]).includes(e);
const norm = (s: string) => s.toLowerCase().replace(/\.[^.]+$/, "").replace(/[\s_\-.]+/g, "");

type SrcRow = { id: string; title: string | null; file_name: string; ext: string | null; size_bytes: number | null; master_url: string | null; master_path: string | null };

/** ไฟล์ออกแบบตัวจริงของรายการนี้อยู่ไหน */
export async function resolveDesignSource(a: SrcRow): Promise<DesignSource> {
  const ext = (a.ext || extOfName(a.file_name)).toLowerCase();
  if (isSplitExt(ext)) return { kind: "r2", name: a.file_name, size: a.size_bytes, ext };
  const url = (a.master_url ?? "").trim();
  if (/drive\.google\.com|docs\.google\.com/i.test(url)) {
    const folderId = parseDriveFolderId(url);
    if (folderId && /\/folders\//.test(url)) {
      const files = (await driveListFiles(folderId)).filter((f) => isSplitExt(extOfName(f.name)));
      if (!files.length) return { kind: "none", reason: "ในโฟลเดอร์ Drive ของรายการนี้ไม่มีไฟล์ .ai / .eps / .pdf / .svg / .psd", path: url };
      const want = norm(a.title || a.file_name);
      const pick = files.find((f) => norm(f.name) === want) ?? files.find((f) => norm(f.name).includes(want) || want.includes(norm(f.name))) ?? files[0];
      return { kind: "drive", file_id: pick.id, name: pick.name, size: pick.size ?? null, ext: extOfName(pick.name) };
    }
    const fileId = parseDriveFileId(url);
    if (fileId) {
      const m = await driveFileMeta(fileId);
      if (m && isSplitExt(extOfName(m.name))) return { kind: "drive", file_id: m.id, name: m.name, size: m.size ?? null, ext: extOfName(m.name) };
      return { kind: "none", reason: m ? `ไฟล์ใน Drive “${m.name}” ไม่ใช่ไฟล์ออกแบบที่แยกได้` : "เปิดไฟล์ใน Drive ไม่ได้ (ถูกลบหรือไม่ได้แชร์ให้ระบบ)", path: url };
    }
  }
  const path = (a.master_path ?? "").trim() || null;
  return {
    kind: "none",
    reason: path ? "ไฟล์ต้นฉบับอยู่ในเครื่อง/NAS ที่เว็บเข้าไม่ถึง — กด “ลากไฟล์จากเครื่อง” แล้วเลือกไฟล์ตาม path นี้" : "รายการนี้ไม่มีไฟล์ออกแบบ (.ai/.eps/.pdf/.svg/.psd) และไม่มีลิงก์ต้นฉบับ",
    path,
  };
}

/** อ่านไฟล์ Drive ช่วง [start, start+len) → bytes + ขนาดทั้งไฟล์ */
export async function driveReadChunk(fileId: string, start: number, len = SPLIT_CHUNK_BYTES): Promise<{ bytes: Uint8Array; total: number | null }> {
  const token = await driveAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${token}`, Range: `bytes=${start}-${start + len - 1}` },
  });
  if (!res.ok && res.status !== 206) throw new Error(`ดึงไฟล์จาก Drive ไม่สำเร็จ (${res.status})`);
  const cr = res.headers.get("content-range");   // bytes 0-4194303/38123456
  const total = cr && /\/(\d+)$/.test(cr) ? Number(cr.match(/\/(\d+)$/)![1]) : null;
  return { bytes: new Uint8Array(await res.arrayBuffer()), total };
}

/** ชื่อไฟล์ที่ยังไม่มีในโฟลเดอร์ — มีแล้ว = เติม _v2, _v3 … (ไม่ทับของเดิม) */
export function nextFreeName(name: string, taken: string[]): string {
  const set = new Set(taken.map((x) => x.toLowerCase()));
  if (!set.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let v = 2; v < 1000; v++) { const n = `${base}_v${v}${ext}`; if (!set.has(n.toLowerCase())) return n; }
  return `${base}_${Date.now()}${ext}`;
}

/** ชื่อโฟลเดอร์จากชื่อไฟล์ต้นทาง (ตัดนามสกุล + อักขระที่ Drive/Windows ไม่ชอบ) */
export function splitFolderName(sourceName: string): string {
  return (sourceName || "ไม่ระบุไฟล์").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "ไม่ระบุไฟล์";
}

/** โฟลเดอร์ Drive ของชิ้น (โครง A): [โฟลเดอร์แบรนด์ หรือ ราก] › ชิ้นจากไฟล์ออกแบบ › [ชื่อไฟล์ต้นทาง] */
export async function resolveSplitDriveFolder(admin: Admin, brandId: string | null, folderName: string): Promise<string> {
  let base = DRIVE_ROOT_FOLDER_ID;
  if (brandId) {
    const { data } = await admin.from("erp_brand_drive_folders").select("folder_id").eq("brand_id", brandId).maybeSingle();
    if (data?.folder_id) base = String(data.folder_id);
  }
  const sub = await driveEnsureFolder(SPLIT_DRIVE_SUBFOLDER, base);
  return driveEnsureFolder(splitFolderName(folderName), sub);
}

/** อัป PNG ชิ้นหนึ่งขึ้น Drive → บันทึกผลลง assets.piece_drive (สำเร็จหรือพังก็บันทึก) */
export async function pushPieceToDrive(admin: Admin, assetId: string): Promise<PieceDrive> {
  const { data: a } = await admin.from("assets")
    .select("id, title, file_name, r2_key, content_type, width, height, brand_id, source_asset_id, piece_drive, status, master_url")
    .eq("id", assetId).maybeSingle();
  if (!a) throw new Error("ไม่พบชิ้นนี้ในคลัง");
  const prev = (a.piece_drive ?? {}) as PieceDrive;
  if (prev.status === "ok" && prev.file_id) return prev;   // อัปแล้ว ไม่อัปซ้ำ
  if (prev.kind === "original") return prev;                // ต้นฉบับ: ไบต์อยู่ในเครื่องผู้ใช้ เซิร์ฟเวอร์อัปแทนไม่ได้
  let folderName = prev.folder_name ?? null;
  if (!folderName && a.source_asset_id) {
    const { data: s } = await admin.from("assets").select("title, file_name").eq("id", a.source_asset_id).maybeSingle();
    folderName = (s?.file_name as string) || (s?.title as string) || null;
  }
  const tries = (prev.tries ?? 0) + 1;
  try {
    const folderId = await resolveSplitDriveFolder(admin, (a.brand_id as string) ?? null, folderName ?? String(a.title ?? "ไม่ระบุไฟล์"));
    const obj = await r2GetObject(String(a.r2_key));
    if (!obj) throw new Error("ไม่พบไฟล์ PNG ในคลัง");
    const bytes = new Uint8Array(await new Response(obj.body as ReadableStream).arrayBuffer());
    const w = a.width as number | null, h = a.height as number | null;
    const base = String(a.title || a.file_name || "piece").replace(/\.png$/i, "").replace(/[\\/:*?"<>|]+/g, "_");
    const wanted = `${base}${w && h && !/_\d+x\d+$/.test(base) ? `_${w}x${h}` : ""}.png`;
    const name = nextFreeName(wanted, (await driveListFiles(folderId)).map((f) => f.name));
    const up = await driveUploadFile(name, "image/png", bytes, folderId);
    const done: PieceDrive = {
      status: "ok", file_id: up.id, url: up.webViewLink, name, folder_id: folderId,
      folder_url: `https://drive.google.com/drive/folders/${folderId}`, folder_name: folderName, error: null, tries, at: new Date().toISOString(),
    };
    // ลิงก์ต้นฉบับของชิ้น = โฟลเดอร์ Drive ที่มี PNG (ยังว่างเท่านั้น · การ์ด Artwork ไม่ขึ้นเตือน "ไม่มีโฟลเดอร์")
    await admin.from("assets").update({ piece_drive: done, ...(a.master_url ? {} : { master_url: done.folder_url }) }).eq("id", assetId);
    return done;
  } catch (e) {
    const failed: PieceDrive = { ...prev, status: "failed", folder_name: folderName, error: e instanceof Error ? e.message : String(e), tries, at: new Date().toISOString() };
    await admin.from("assets").update({ piece_drive: failed }).eq("id", assetId);
    return failed;
  }
}

export const driveFileUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`;
export const driveFolderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

export type OriginalStart =
  | { reused: true; file_id: string; url: string; name: string; folder_id: string; folder_url: string }
  | { reused: false; upload_url: string; name: string; folder_id: string; folder_url: string };

/** เตรียมอัปไฟล์ต้นฉบับขึ้นโฟลเดอร์ของชิ้น (โครง A) — เนื้อไฟล์ตรงกับที่มีอยู่ = คืนไฟล์เดิม · ไม่ตรง = เปิด resumable session (ชื่อซ้ำเติม _vN) */
export async function startOriginalUpload(admin: Admin, o: { brandId: string | null; folderName: string; name: string; size: number; sha256?: string | null; mime?: string | null }): Promise<OriginalStart> {
  const folderId = await resolveSplitDriveFolder(admin, o.brandId, o.folderName);
  const files = await driveListFiles(folderId);
  const sha = (o.sha256 ?? "").toLowerCase();
  const same = sha ? files.find((f) => (f.sha256 ?? "").toLowerCase() === sha && (f.size == null || f.size === o.size)) : undefined;
  if (same) return { reused: true, file_id: same.id, url: same.webViewLink || driveFileUrl(same.id), name: same.name, folder_id: folderId, folder_url: driveFolderUrl(folderId) };
  const clean = (o.name || "original").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 180);
  const name = nextFreeName(clean, files.map((f) => f.name));
  const upload_url = await driveCreateResumableSession(name, o.mime || "application/octet-stream", folderId);
  return { reused: false, upload_url, name, folder_id: folderId, folder_url: driveFolderUrl(folderId) };
}
