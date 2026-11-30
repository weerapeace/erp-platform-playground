/**
 * 🪟 หน้าจอเล็กที่โชว์ในแชต Claude (MCP Apps · resources/list + resources/read ของประตู /api/mcp)
 *   ตอนนี้มี 1 ตัว: กล่องติ๊กช่องของ start_job (lib/mcp/job-checklist-view)
 *   domain = กล่องแยกของเราใน Claude: sha256(ลิงก์ประตู) 32 ตัวแรก + .claudemcpcontent.com (ตามคู่มือ claude.com/docs/connectors/building/mcp-apps)
 */
import { createHash } from "node:crypto";
import { JOB_CHECKLIST_HTML, JOB_CHECKLIST_URI, MCP_APP_MIME } from "@/lib/mcp/job-checklist-view";

const APPS = [
  { uri: JOB_CHECKLIST_URI, name: "job-checklist", title: "ERP job checklist", description: "Tick which fields Claude should fill for an ERP job (start_job).", html: JOB_CHECKLIST_HTML },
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
      _meta: { ui: { prefersBorder: true, domain: claudeSandboxDomain(origin), csp: { connectDomains: [], resourceDomains: [] } } },
    }],
  };
}
