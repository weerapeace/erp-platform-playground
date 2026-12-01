/**
 * 🪟 หน้าจอเล็กที่โชว์ในแชต Claude (MCP Apps · resources/list + resources/read ของประตู /api/mcp)
 *   กล่องติ๊กช่องของ start_job (lib/mcp/job-checklist-view) · กล่องแกลเลอรีรูป (lib/mcp/photo-gallery-view)
 *   domain = กล่องแยกของเราใน Claude: sha256(ลิงก์ประตู) 32 ตัวแรก + .claudemcpcontent.com (ตามคู่มือ claude.com/docs/connectors/building/mcp-apps)
 */
import { createHash } from "node:crypto";
import { appBaseUrl } from "@/lib/app-url";
import { JOB_CHECKLIST_HTML, JOB_CHECKLIST_URI, MCP_APP_MIME } from "@/lib/mcp/job-checklist-view";
import { PHOTO_GALLERY_HTML, PHOTO_GALLERY_URI } from "@/lib/mcp/photo-gallery-view";

/** ตัวเสิร์ฟรูป (redirect ของ /api/r2-image — next.config) · กล่องแกลเลอรีต้องโหลดรูปจากทั้งสองโดเมน */
const IMG_WORKER = (process.env.IMG_WORKER_URL ?? "https://erp-img.weerapeace.workers.dev").trim().replace(/\/+$/, "");

const APPS = [
  { uri: JOB_CHECKLIST_URI, name: "job-checklist", title: "ERP job checklist", description: "Tick which fields Claude should fill for an ERP job (start_job).", html: JOB_CHECKLIST_HTML, images: false },
  { uri: PHOTO_GALLERY_URI, name: "photo-gallery", title: "ERP photo gallery", description: "Photos of a product / design sheet / Content album, grouped by kind, tap to enlarge.", html: PHOTO_GALLERY_HTML, images: true },
];

export function mcpAppResources() {
  return APPS.map(({ uri, name, title, description }) => ({ uri, name, title, description, mimeType: MCP_APP_MIME }));
}

export function claudeSandboxDomain(origin: string): string {
  return `${createHash("sha256").update(`${origin}/api/mcp`).digest("hex").slice(0, 32)}.claudemcpcontent.com`;
}

export function readMcpAppResource(uri: string, origin: string) {
  const app = APPS.find((a) => a.uri === uri);
  if (!app) return null;
  return {
    contents: [{
      uri: app.uri, mimeType: MCP_APP_MIME, text: app.html,
      // ลิงก์รูปในผลเครื่องมือใช้ appBaseUrl (โดเมนหลัก) ซึ่งอาจไม่ใช่โดเมนที่ Claude ต่อเข้ามา (เช่น ยังต่อที่อยู่เดิมบน Vercel) → อนุญาตทั้งคู่
      _meta: { ui: { prefersBorder: true, domain: claudeSandboxDomain(origin), csp: { connectDomains: [], resourceDomains: app.images ? [...new Set([origin, appBaseUrl(), IMG_WORKER])] : [] } } },
    }],
  };
}
