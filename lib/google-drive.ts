/**
 * Google Drive (Shared Drive) — สร้างโฟลเดอร์ / อัปไฟล์ ผ่าน Service Account (JWT, ไม่ต้อง login)
 * env: GOOGLE_SA_CLIENT_EMAIL, GOOGLE_SA_PRIVATE_KEY (จากไฟล์ JSON service account)
 *      GOOGLE_DRIVE_ROOT_FOLDER_ID (โฟลเดอร์แม่ใน Shared Drive · มี default hardcode)
 * ⚠️ ต้องแชร์โฟลเดอร์แม่ใน Shared Drive ให้อีเมล service account (สิทธิ์ Content manager) ก่อน
 */
import crypto from "crypto";

// รับได้ทั้งชื่อเดิมและชื่อสำรอง (เผื่อตั้ง env คนละชื่อ)
const CLIENT_EMAIL = (process.env.GOOGLE_SA_CLIENT_EMAIL || process.env.GOOGLE_SA_EMAIL || "").trim();
const PRIVATE_KEY = (process.env.GOOGLE_SA_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
export const DRIVE_ROOT_FOLDER_ID = (process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || process.env.GOOGLE_SHARED_DRIVE_ID || "1Fv2HTcbcfXY_LfKF120pATNokF-N61a5").trim();

/** ตั้งค่าครบพร้อมใช้ไหม (มีอีเมล + กุญแจ) */
export function driveConfigured(): boolean { return !!CLIENT_EMAIL && !!PRIVATE_KEY; }

/** อีเมลบัญชีระบบ (service account) — ให้ผู้ใช้แชร์โฟลเดอร์ให้บัญชีนี้ (ไม่ใช่ความลับ) */
export function driveServiceEmail(): string { return CLIENT_EMAIL; }

let cachedToken: { token: string; exp: number } | null = null;

/** ขอ access token จาก service account (เซ็น JWT RS256) — แคช ~55 นาที */
async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.token;
  if (!driveConfigured()) throw new Error("ยังไม่ได้ตั้งค่า Google Drive (env GOOGLE_SA_CLIENT_EMAIL / GOOGLE_SA_PRIVATE_KEY)");
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(JSON.stringify({
    iss: CLIENT_EMAIL, scope: "https://www.googleapis.com/auth/drive",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  })).toString("base64url");
  const signingInput = `${header}.${claim}`;
  let signature: string;
  try { signature = crypto.sign("RSA-SHA256", Buffer.from(signingInput), PRIVATE_KEY).toString("base64url"); }
  catch (e) { throw new Error(`กุญแจ (private key) ไม่ถูกต้อง: ${(e as Error).message}`); }
  const jwt = `${signingInput}.${signature}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(`ขอ token Google ไม่สำเร็จ: ${j.error_description || j.error || res.status}`);
  cachedToken = { token: j.access_token as string, exp: Date.now() + Number(j.expires_in || 3600) * 1000 };
  return cachedToken.token;
}

/** สร้างโฟลเดอร์ใน Shared Drive → คืน { id, webViewLink } */
export async function driveCreateFolder(name: string, parentId = DRIVE_ROOT_FOLDER_ID): Promise<{ id: string; webViewLink: string }> {
  const token = await getAccessToken();
  const res = await fetch("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,webViewLink", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(`สร้างโฟลเดอร์ Drive ไม่สำเร็จ: ${j.error?.message || res.status} (เช็คว่าแชร์โฟลเดอร์แม่ให้ service account แล้ว)`);
  return { id: j.id as string, webViewLink: (j.webViewLink as string) || `https://drive.google.com/drive/folders/${j.id}` };
}

/** ค้นหาโฟลเดอร์ตามชื่อ (ในโฟลเดอร์แม่ถ้าระบุ parentId) → คืน id หรือ null · ครอบทั้ง My Drive(ที่แชร์ให้ SA)/Shared Drive */
export async function driveFindFolder(name: string, parentId?: string): Promise<string | null> {
  const token = await getAccessToken();
  const esc = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const q = [`name = '${esc}'`, "mimeType = 'application/vnd.google-apps.folder'", "trashed = false", parentId ? `'${parentId}' in parents` : ""].filter(Boolean).join(" and ");
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name)&pageSize=5`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({}));
  const files = (j.files as { id: string }[] | undefined) ?? [];
  return files[0]?.id ?? null;
}

/** ไล่โฟลเดอร์ลูก (folders) ในโฟลเดอร์แม่ → [{id,name}] (รองรับ paging) */
export async function driveListChildFolders(parentId: string): Promise<{ id: string; name: string }[]> {
  const token = await getAccessToken();
  const q = [`'${parentId}' in parents`, "mimeType = 'application/vnd.google-apps.folder'", "trashed = false"].join(" and ");
  const out: { id: string; name: string }[] = [];
  let pageToken = "";
  do {
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,files(id,name)&pageSize=1000&orderBy=name${pageToken ? `&pageToken=${pageToken}` : ""}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const j = await res.json().catch(() => ({}));
    for (const f of (j.files ?? []) as { id: string; name: string }[]) out.push({ id: f.id, name: f.name });
    pageToken = (j.nextPageToken as string) ?? "";
  } while (pageToken);
  return out;
}

/** ไฟล์รูปในโฟลเดอร์ (image/*) → [{id,name,mimeType,width,height}] (px จาก imageMediaMetadata · สูงสุด 20) */
export async function driveListImages(parentId: string): Promise<{ id: string; name: string; mimeType: string; width?: number; height?: number }[]> {
  const token = await getAccessToken();
  const q = [`'${parentId}' in parents`, "mimeType contains 'image/'", "trashed = false"].join(" and ");
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,size,imageMediaMetadata(width,height))&pageSize=20&orderBy=name`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({}));
  return ((j.files ?? []) as { id: string; name: string; mimeType: string; imageMediaMetadata?: { width?: number; height?: number } }[])
    .map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, width: f.imageMediaMetadata?.width, height: f.imageMediaMetadata?.height }));
}

/** ไฟล์ทุกชนิดในโฟลเดอร์ (ไม่รวมโฟลเดอร์ย่อย) → ไว้โชว์ว่าในโฟลเดอร์มีไฟล์อะไรบ้าง + ลิงก์เปิดใน Drive */
export async function driveListFiles(parentId: string): Promise<{ id: string; name: string; mimeType: string; size?: number; webViewLink?: string; modifiedTime?: string; sha256?: string }[]> {
  const token = await getAccessToken();
  const q = [`'${parentId}' in parents`, "mimeType != 'application/vnd.google-apps.folder'", "trashed = false"].join(" and ");
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,size,webViewLink,modifiedTime,sha256Checksum)&pageSize=100&orderBy=name`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({}));
  // sha256 = รหัสเนื้อไฟล์ (ไว้เทียบว่าเป็นไฟล์เดียวกับในคลังไหม · ไฟล์ Google Docs ไม่มี)
  return ((j.files ?? []) as { id: string; name: string; mimeType: string; size?: string; webViewLink?: string; modifiedTime?: string; sha256Checksum?: string }[])
    .map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, size: f.size ? Number(f.size) : undefined, webViewLink: f.webViewLink, modifiedTime: f.modifiedTime, sha256: f.sha256Checksum }));
}

/** ย้ายไฟล์ไปโฟลเดอร์อื่น (เปลี่ยน parent เดิม→ใหม่) — คืน true ถ้าสำเร็จ · ใช้เก็บไฟล์เก่าเข้า Ver.x ตอนงานแก้ */
export async function driveMoveFile(fileId: string, addParentId: string, removeParentId: string): Promise<boolean> {
  const token = await getAccessToken();
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?addParents=${encodeURIComponent(addParentId)}&removeParents=${encodeURIComponent(removeParentId)}&supportsAllDrives=true&fields=id`;
  const res = await fetch(url, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
  return res.ok;
}

/**
 * ทำสำเนาไฟล์ใน Drive ไปโฟลเดอร์อื่น (ฝั่ง Google ทั้งหมด — ไม่โหลดผ่านเซิร์ฟเวอร์ · ไฟล์ใหญ่ก็เร็ว) → { id, webViewLink, size }
 *   ไฟล์ต้นทางไม่ถูกแตะ · ทางลัด (shortcut) ต้องส่ง id ไฟล์จริงมา · ใช้ที่: Vector Editor "เปิดจากที่อื่น" (/api/vector-files/from-source)
 */
export async function driveCopyFile(fileId: string, name: string, parentId: string): Promise<{ id: string; webViewLink: string; size: number | null; mimeType: string }> {
  const fid = (fileId || "").trim(); if (!/^[a-zA-Z0-9_-]+$/.test(fid)) throw new Error("รหัสไฟล์ Drive ไม่ถูกต้อง");
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}/copy?supportsAllDrives=true&fields=id,webViewLink,size,mimeType`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, parents: [parentId] }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(`ทำสำเนาไฟล์ใน Drive ไม่สำเร็จ: ${j.error?.message || res.status}`);
  return { id: j.id as string, webViewLink: (j.webViewLink as string) || `https://drive.google.com/file/d/${j.id}/view`, size: j.size ? Number(j.size) : null, mimeType: String(j.mimeType || "") };
}

/** โหลดไฟล์จาก Drive → { bytes, mimeType, name } หรือ null */
export async function driveDownloadFile(fileId: string): Promise<{ bytes: Uint8Array; mimeType: string; name: string } | null> {
  const token = await getAccessToken();
  const meta = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=name,mimeType`, { headers: { Authorization: `Bearer ${token}` } });
  const m = await meta.json().catch(() => ({} as Record<string, unknown>));
  const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
  if (!dl.ok) return null;
  const bytes = new Uint8Array(await dl.arrayBuffer());
  return { bytes, mimeType: (m.mimeType as string) || "image/png", name: (m.name as string) || "preview" };
}

/** หาโฟลเดอร์ตามชื่อในโฟลเดอร์แม่ — ไม่มีก็สร้างให้ → คืน id */
export async function driveEnsureFolder(name: string, parentId: string): Promise<string> {
  const found = await driveFindFolder(name, parentId);
  if (found) return found;
  return (await driveCreateFolder(name, parentId)).id;
}

/**
 * โฟลเดอร์เก็บรูปปก: [01] Catalogs > 02_Contents > 02_cover (แคชผลไว้ในหน่วยความจำ) → คืน id หรือ null
 * "[01] Catalogs" = env GOOGLE_DRIVE_CATALOGS_FOLDER_ID (ถ้าตั้ง) ไม่งั้นค้นหาตามชื่อ (ต้องแชร์โฟลเดอร์นี้ให้ service account)
 */
let coverFolderCache: string | null = null;
export async function resolveCoverFolderId(overrideFolderId?: string | null): Promise<string | null> {
  const ov = (overrideFolderId || "").trim();
  if (ov) return ov;   // ผู้ใช้ตั้งโฟลเดอร์เองที่หน้าตั้งค่า → ใช้ตรง ๆ
  if (coverFolderCache) return coverFolderCache;
  if (!driveConfigured()) return null;
  try {
    let catalogsId = (process.env.GOOGLE_DRIVE_CATALOGS_FOLDER_ID || "").trim() || null;
    if (!catalogsId) catalogsId = await driveFindFolder("[01] Catalogs");
    if (!catalogsId) { console.error("[drive] ไม่พบโฟลเดอร์ '[01] Catalogs' — แชร์ให้ service account แล้วหรือยัง? (หรือตั้ง env GOOGLE_DRIVE_CATALOGS_FOLDER_ID)"); return null; }
    const contentsId = await driveEnsureFolder("02_Contents", catalogsId);
    const coverId = await driveEnsureFolder("02_cover", contentsId);
    coverFolderCache = coverId;
    return coverId;
  } catch (e) { console.error("[drive] resolveCoverFolderId failed:", e); return null; }
}

/** อ่านข้อมูลโฟลเดอร์ตาม id (ตรวจว่าเข้าถึงได้ + เป็นโฟลเดอร์) → คืน { id, name, webViewLink } หรือ null */
export async function driveGetFolder(id: string): Promise<{ id: string; name: string; webViewLink: string } | null> {
  const fid = (id || "").trim(); if (!fid) return null;
  const token = await getAccessToken();
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?supportsAllDrives=true&fields=id,name,webViewLink,mimeType,trashed`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({}));
  // โฟลเดอร์ที่ถูกลบ (trashed) = ถือว่าไม่มี → คืน null (ให้ผู้เรียกสร้างใหม่ / reject ลิงก์ที่ลบแล้ว)
  if (!res.ok || !j.id || j.mimeType !== "application/vnd.google-apps.folder" || j.trashed) return null;
  return { id: j.id as string, name: (j.name as string) ?? "", webViewLink: (j.webViewLink as string) || `https://drive.google.com/drive/folders/${j.id}` };
}

/**
 * เหมือน driveGetFolder + บอกว่าบัญชีระบบ "สร้างของในโฟลเดอร์นี้ได้ไหม" (capabilities.canAddChildren)
 * ใช้ตรวจก่อนส่งไฟล์ — โฟลเดอร์ที่แชร์ให้แค่ดู = เห็นชื่อได้ แต่สร้างโฟลเดอร์ย่อยไม่ได้ (Insufficient permissions)
 */
export async function driveFolderAccess(id: string): Promise<{ id: string; name: string; webViewLink: string; canAddChildren: boolean } | null> {
  const fid = (id || "").trim(); if (!fid) return null;
  const token = await getAccessToken();
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?supportsAllDrives=true&fields=id,name,webViewLink,mimeType,trashed,capabilities(canAddChildren)`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id || j.mimeType !== "application/vnd.google-apps.folder" || j.trashed) return null;
  return { id: j.id as string, name: (j.name as string) ?? "", webViewLink: (j.webViewLink as string) || `https://drive.google.com/drive/folders/${j.id}`, canAddChildren: j.capabilities?.canAddChildren === true };
}

/** ดึง folder id จากลิงก์ Drive (…/folders/<id>) — ลิงก์ที่ไม่ใช่ folders = null */
export function parseDriveFolderId(url: string): string | null {
  const m = (url || "").match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

/** เปลี่ยนชื่อโฟลเดอร์ใน Drive (คืน true ถ้าสำเร็จ) */
export async function driveRenameFolder(id: string, name: string): Promise<boolean> {
  const fid = (id || "").trim(); const nm = (name || "").trim();
  if (!fid || !nm) return false;
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: nm }),
  });
  return res.ok;
}

/** ย้ายโฟลเดอร์ (พร้อมไฟล์ข้างใน) ไป "ถังขยะของ Drive" — กู้คืนได้ ไม่ลบถาวร (คืน true ถ้าสำเร็จ) */
export async function driveTrashFolder(id: string): Promise<boolean> {
  const fid = (id || "").trim(); if (!fid) return false;
  const token = await getAccessToken();
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?supportsAllDrives=true`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  return res.ok;
}

/** ทิ้งไฟล์ลงถังขยะตาม id (Drive ใช้ endpoint เดียวกับโฟลเดอร์) — ใช้ตอน "ทับ" ไฟล์ปกเดิม */
export async function driveTrashFile(id: string): Promise<boolean> { return driveTrashFolder(id); }

/**
 * ล็อกไฟล์ "อ่านอย่างเดียว" ด้วยตัวล็อกของ Drive เอง (contentRestrictions) — ใครเปิดใน Drive ก็แก้เนื้อไฟล์ไม่ได้
 * locked=false = ปลดล็อก (ปลดก่อนย้ายลงถังขยะ) · คืน true ถ้าสำเร็จ · ใช้กับไฟล์ต้นฉบับลูกค้า (Vector Editor)
 */
export async function driveSetReadOnly(id: string, locked: boolean, reason = "ต้นฉบับลูกค้า — ห้ามแก้"): Promise<boolean> {
  const fid = (id || "").trim(); if (!/^[a-zA-Z0-9_-]+$/.test(fid)) return false;
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?supportsAllDrives=true&fields=id`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ contentRestrictions: [locked ? { readOnly: true, reason } : { readOnly: false }] }),
  });
  return res.ok;
}

/**
 * เปิดลิงก์แชร์ "ทุกคนที่มีลิงก์ดูได้" ให้ไฟล์/โฟลเดอร์ (เช่น ส่งงานให้ร้านพิมพ์) — เปิดซ้ำได้ (Drive ไม่สร้างสิทธิ์ซ้ำ)
 * Shared drive ที่ตั้งห้ามแชร์นอกองค์กร = ไม่สำเร็จ → คืน { ok:false, error } (ผู้เรียกแจ้งผู้ใช้ ไม่ทำให้งานหลักพัง)
 */
export async function driveShareAnyone(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const fid = (id || "").trim(); if (!fid) return { ok: false, error: "no id" };
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}/permissions?supportsAllDrives=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone", allowFileDiscovery: false }),
  });
  if (res.ok) return { ok: true };
  const j = await res.json().catch(() => ({}));
  return { ok: false, error: String(j.error?.message || res.status) };
}

/** อัปไฟล์ขึ้นโฟลเดอร์ (multipart) → คืน { id, webViewLink } · ใช้เฟสอัปไฟล์ */
export async function driveUploadFile(name: string, mimeType: string, data: ArrayBuffer | Uint8Array, parentId: string): Promise<{ id: string; webViewLink: string }> {
  const token = await getAccessToken();
  const boundary = "erpdrive" + crypto.randomBytes(8).toString("hex");
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const pre = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId] })}\r\n--${boundary}\r\nContent-Type: ${mimeType || "application/octet-stream"}\r\n\r\n`);
  const post = Buffer.from(`\r\n--${boundary}--`);
  const body = Buffer.concat([pre, Buffer.from(bytes), post]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(`อัปไฟล์ขึ้น Drive ไม่สำเร็จ: ${j.error?.message || res.status}`);
  return { id: j.id as string, webViewLink: (j.webViewLink as string) || `https://drive.google.com/file/d/${j.id}/view` };
}

/**
 * เริ่ม resumable upload session → คืน "upload URL" ให้เบราว์เซอร์ PUT ไฟล์ตรงเข้า Drive
 * (สำหรับไฟล์ใหญ่ — เลี่ยงลิมิตขนาด body ของเซิร์ฟเวอร์ Vercel)
 */
export async function driveCreateResumableSession(name: string, mimeType: string, parentId: string): Promise<string> {
  const token = await getAccessToken();
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mimeType || "application/octet-stream" },
    body: JSON.stringify({ name, parents: [parentId] }),
  });
  if (!res.ok) throw new Error(`เริ่ม upload session ไม่สำเร็จ: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const loc = res.headers.get("location");
  if (!loc) throw new Error("ไม่ได้ upload URL จาก Drive");
  return loc;
}

/** ขอ access token ให้ route อื่นใช้ต่อ (เช่น stream ไฟล์ตรงจาก Drive โดยไม่โหลดเข้าเซิร์ฟเวอร์) */
export async function driveAccessToken(): Promise<string> { return getAccessToken(); }

/** ชิ้นละ 8MB (Google บังคับเป็นจำนวนเท่าของ 256KB ยกเว้นชิ้นสุดท้าย) */
const STREAM_CHUNK = 32 * 256 * 1024;

/**
 * ส่งไฟล์จาก "สายข้อมูล" (เช่น เนื้อไฟล์ที่ดึงจาก LINE) เข้า Drive ทีละชิ้น — ฝั่งเซิร์ฟเวอร์ ไม่ต้องเก็บทั้งไฟล์ไว้ในหน่วยความจำ
 *   total = ขนาดไฟล์ (ต้องรู้ล่วงหน้า) · deadline = เวลา (ms epoch) ที่ต้องเลิก — ส่งไม่จบ = โยน Error (Drive ทิ้งไฟล์ที่ค้างเอง)
 *   ใช้ที่: ไฟล์งานจากกลุ่มไลน์ส่งงานออกแบบ (lib/design-line-inbox-files)
 *   ⚠️ ห้าม cancel สายข้อมูลแล้วรอ (บน Vercel cancel อาจค้าง — memory r2_body_cancel_hang) → ยกเลิกแบบไม่รอเฉพาะตอนพลาด
 */
export async function driveUploadStream(
  name: string, mimeType: string, body: ReadableStream<Uint8Array>, total: number, parentId: string, deadline: number,
): Promise<{ id: string; webViewLink: string }> {
  if (!(total > 0)) throw new Error("ไม่รู้ขนาดไฟล์");
  const loc = await driveCreateResumableSession(name, mimeType, parentId);
  const reader = body.getReader();
  let buf = new Uint8Array(0);
  let sent = 0;
  let ended = false;
  const put = async (chunk: Uint8Array): Promise<{ id: string; webViewLink: string } | null> => {
    const res = await fetch(loc, {
      method: "PUT", headers: { "Content-Range": `bytes ${sent}-${sent + chunk.byteLength - 1}/${total}` }, body: chunk as BodyInit,
      signal: AbortSignal.timeout(Math.max(5000, deadline - Date.now())),
    });
    if (res.status === 308) { sent += chunk.byteLength; return null; }
    const j = (await res.json().catch(() => ({}))) as { id?: string; webViewLink?: string; error?: { message?: string } };
    if ((res.status === 200 || res.status === 201) && j.id) return { id: j.id, webViewLink: j.webViewLink || `https://drive.google.com/file/d/${j.id}/view` };
    throw new Error(`Drive ไม่รับชิ้นไฟล์ (${res.status}) ${j.error?.message ?? ""}`.trim());
  };
  try {
    while (true) {
      if (Date.now() > deadline) throw new Error("หมดเวลา — ไฟล์ใหญ่เกินที่ส่งต่อทันในครั้งเดียว");
      while (!ended && buf.byteLength < STREAM_CHUNK) {
        const r = await reader.read();
        if (r.done) { ended = true; break; }
        const next = new Uint8Array(buf.byteLength + r.value.byteLength);
        next.set(buf); next.set(r.value, buf.byteLength); buf = next;
      }
      if (sent + buf.byteLength > total) throw new Error("ไฟล์ใหญ่กว่าขนาดที่แจ้งไว้");
      if (ended || sent + buf.byteLength === total) {
        if (sent + buf.byteLength !== total) throw new Error(`ได้ไฟล์ไม่ครบ (${sent + buf.byteLength}/${total})`);
        const fin = await put(buf);
        if (!fin) throw new Error("Drive ยังไม่สร้างไฟล์");
        return fin;
      }
      const chunk = buf.slice(0, STREAM_CHUNK);
      buf = buf.slice(STREAM_CHUNK);
      await put(chunk);
    }
  } catch (e) {
    if (!ended) void reader.cancel().catch(() => {});
    throw e;
  }
}

/**
 * ไฟล์ยังอยู่ใน Drive ไหม (ตัวตรวจไฟล์หาย — อัลบั้ม Contents)
 * ok = อยู่ · missing = ไม่เจอ (ลบถาวร) หรืออยู่ในถังขยะ · error = ตอบไม่ได้ (เน็ต/สิทธิ์) → อย่าเพิ่งตัดสินว่าหาย
 */
export async function driveFileState(fileId: string): Promise<"ok" | "missing" | "error"> {
  try {
    const token = await getAccessToken();
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,trashed&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (r.status === 404) return "missing";
    if (!r.ok) return "error";
    const j = await r.json() as { trashed?: boolean };
    return j.trashed ? "missing" : "ok";
  } catch { return "error"; }
}

/** ข้อมูลย่อของไฟล์ (ชื่อ/ชนิด/ขนาด) — ใช้ตอนโชว์วิดีโอที่อยู่บน Drive */
export async function driveFileMeta(fileId: string): Promise<{ id: string; name: string; mimeType: string; size?: number } | null> {
  try {
    const token = await getAccessToken();
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,mimeType,size&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const j = await r.json();
    return { id: String(j.id), name: String(j.name ?? ""), mimeType: String(j.mimeType ?? ""), size: j.size ? Number(j.size) : undefined };
  } catch { return null; }
}

/** ขนาดรูปบน Drive (กว้าง×สูงหลังหมุน + ไบต์) โดยไม่ต้องโหลดไฟล์ — ใช้บอกความคมชัดในป๊อปโพสต์ · ไม่ใช่รูป/อ่านไม่ได้ = null */
export async function driveImageSize(fileId: string): Promise<{ width: number; height: number; bytes: number | null } | null> {
  try {
    const token = await getAccessToken();
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=size,imageMediaMetadata(width,height,rotation)&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const j = await r.json() as { size?: string; imageMediaMetadata?: { width?: number; height?: number; rotation?: number } };
    const m = j.imageMediaMetadata; if (!m?.width || !m?.height) return null;
    const swap = m.rotation === 1 || m.rotation === 3;   // หมุน 90°/270° = กว้าง/สูงสลับ
    return { width: swap ? m.height : m.width, height: swap ? m.width : m.height, bytes: j.size ? Number(j.size) : null };
  } catch { return null; }
}

/** ดึง fileId จากลิงก์ Google Drive ทุกรูปแบบที่เจอบ่อย */
export function parseDriveFileId(url: string): string | null {
  const s = (url ?? "").trim();
  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;                       // วาง id มาตรง ๆ
  const m1 = s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);                  // .../file/d/<id>/view
  if (m1) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);                      // ...uc?id=<id>
  if (m2) return m2[1];
  const m3 = s.match(/\/d\/([a-zA-Z0-9_-]+)/);                        // .../d/<id>/...
  return m3 ? m3[1] : null;
}

// ===== เดินดูโฟลเดอร์ + ทางลัด + ภาพตัวอย่าง (กล่องไฟล์แนบสินค้า / หน้าต่างเลือกไฟล์จากโฟลเดอร์กลาง) =====

export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
export const DRIVE_SHORTCUT_MIME = "application/vnd.google-apps.shortcut";

/** รายการในโฟลเดอร์ 1 ชั้น (ทั้งโฟลเดอร์ย่อยและไฟล์) — ทางลัดคืน target (ไฟล์จริง) ให้ด้วย */
export type DriveEntry = {
  id: string; name: string; mimeType: string; isFolder: boolean;
  size?: number; webViewLink?: string; modifiedTime?: string;
  /** Drive ทำภาพตัวอย่างให้ไหม (รูป · PDF · PSD · AI ที่เซฟแบบ PDF compatible) */
  hasThumbnail: boolean;
  /** ทางลัด = ชี้ไปไฟล์จริงตัวไหน */
  shortcutTargetId?: string; shortcutTargetMimeType?: string;
};

type RawEntry = {
  id: string; name: string; mimeType: string; size?: string; webViewLink?: string; modifiedTime?: string; hasThumbnail?: boolean;
  shortcutDetails?: { targetId?: string; targetMimeType?: string };
};
const ENTRY_FIELDS = "id,name,mimeType,size,webViewLink,modifiedTime,hasThumbnail,shortcutDetails(targetId,targetMimeType)";
const toEntry = (f: RawEntry): DriveEntry => ({
  id: f.id, name: f.name, mimeType: f.mimeType, isFolder: f.mimeType === DRIVE_FOLDER_MIME,
  size: f.size ? Number(f.size) : undefined, webViewLink: f.webViewLink, modifiedTime: f.modifiedTime,
  hasThumbnail: !!f.hasThumbnail,
  shortcutTargetId: f.shortcutDetails?.targetId, shortcutTargetMimeType: f.shortcutDetails?.targetMimeType,
});

/** ทุกอย่างในโฟลเดอร์ 1 ชั้น (โฟลเดอร์ก่อน แล้วไฟล์ เรียงชื่อ) · search = กรองชื่อไฟล์ที่มีคำนี้ (ในโฟลเดอร์นี้เท่านั้น) · สูงสุด 300 */
export async function driveListEntries(parentId: string, search?: string): Promise<DriveEntry[]> {
  const token = await getAccessToken();
  const q = [`'${parentId.replace(/'/g, "")}' in parents`, "trashed = false"];
  const s = (search ?? "").trim().replace(/['\\]/g, "");
  if (s) q.push(`name contains '${s}'`);
  const out: DriveEntry[] = [];
  let pageToken = "";
  for (let i = 0; i < 3; i++) {
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q.join(" and "))}&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,files(${ENTRY_FIELDS})&pageSize=100&orderBy=folder,name${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`อ่านโฟลเดอร์ Drive ไม่สำเร็จ: ${j.error?.message || res.status}`);
    out.push(...((j.files ?? []) as RawEntry[]).map(toEntry));
    pageToken = j.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return out;
}

/** ข้อมูลไฟล์/โฟลเดอร์ 1 ตัว + parents (ไว้ไล่หาว่าอยู่ใต้โฟลเดอร์ไหน) · ไม่เจอ/อยู่ถังขยะ = null */
export async function driveGetEntry(id: string): Promise<(DriveEntry & { parents: string[] }) | null> {
  const fid = (id || "").trim(); if (!/^[a-zA-Z0-9_-]+$/.test(fid)) return null;
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?supportsAllDrives=true&fields=${ENTRY_FIELDS},parents,trashed`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => ({})) as RawEntry & { parents?: string[]; trashed?: boolean };
  if (!res.ok || !j.id || j.trashed) return null;
  return { ...toEntry(j), parents: j.parents ?? [] };
}

/** สร้างทางลัด (shortcut) ของไฟล์ targetId ไว้ในโฟลเดอร์ parentId — ไฟล์จริงอยู่ที่เดิม ไม่กินพื้นที่ */
export async function driveCreateShortcut(targetId: string, name: string, parentId: string): Promise<{ id: string }> {
  const token = await getAccessToken();
  const res = await fetch("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: DRIVE_SHORTCUT_MIME, parents: [parentId], shortcutDetails: { targetId } }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(`สร้างทางลัดใน Drive ไม่สำเร็จ: ${j.error?.message || res.status}`);
  return { id: j.id as string };
}

/** ภาพตัวอย่างที่ Drive ทำไว้ (ไม่ต้องโหลดไฟล์ทั้งก้อน — PSD 300MB ก็เร็ว) · width = ความกว้างที่ขอ · ไม่มีภาพ = null */
export async function driveThumbnail(fileId: string, width = 400): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const token = await getAccessToken();
  const meta = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=thumbnailLink,hasThumbnail,shortcutDetails(targetId)`, { headers: { Authorization: `Bearer ${token}` } });
  const m = await meta.json().catch(() => ({})) as { thumbnailLink?: string; shortcutDetails?: { targetId?: string } };
  if (!meta.ok) return null;
  if (!m.thumbnailLink && m.shortcutDetails?.targetId && m.shortcutDetails.targetId !== fileId) return driveThumbnail(m.shortcutDetails.targetId, width);
  if (!m.thumbnailLink) return null;
  const link = /=s\d+$/.test(m.thumbnailLink) ? m.thumbnailLink.replace(/=s\d+$/, `=s${width}`) : m.thumbnailLink;
  const img = await fetch(link, { headers: { Authorization: `Bearer ${token}` } });
  if (!img.ok) return null;
  return { bytes: new Uint8Array(await img.arrayBuffer()), contentType: img.headers.get("content-type") || "image/png" };
}
