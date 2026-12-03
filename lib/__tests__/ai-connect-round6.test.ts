import { describe, expect, it } from "vitest";
import { imageUrl } from "@/lib/mcp/erp-content-tools-server";
import { mcpAppResources, readMcpAppResource } from "@/lib/mcp/app-resources";
import { PHOTO_GALLERY_URI } from "@/lib/mcp/photo-gallery-view";
import { JOB_CHECKLIST_URI } from "@/lib/mcp/job-checklist-view";

describe("ประตู Claude รอบ 6 (รายงาน Patty)", () => {
  it("ลิงก์รูป: key ธรรมดา · ลิงก์ตัวเสิร์ฟรูปซ้อน · drive: = ไม่มีลิงก์", () => {
    const a = imageUrl("design_sheet/abc/1.jpg", 800)!;
    expect(a).toMatch(/\/api\/r2-image\?key=design_sheet%2Fabc%2F1\.jpg&w=800$/);
    expect(imageUrl("/api/r2-image?key=design_sheet%2Fabc%2F1.jpg", 800)).toBe(a);
    expect(imageUrl("drive:xyz")).toBeNull();
    expect(imageUrl("https://x.test/a.jpg")).toBe("https://x.test/a.jpg");
  });

  it("กล่องในแชต 2 ตัว · แกลเลอรีประกาศโดเมนรูป · กล่องติ๊กไม่โหลดอะไรจากนอก", () => {
    expect(mcpAppResources().map((r) => r.uri).sort()).toEqual([JOB_CHECKLIST_URI, PHOTO_GALLERY_URI].sort());
    const g = readMcpAppResource(PHOTO_GALLERY_URI, "https://erp.test")!;
    expect(g.contents[0].mimeType).toBe("text/html;profile=mcp-app");
    expect(g.contents[0]._meta.ui.csp.resourceDomains).toContain("https://erp.test");
    expect(g.contents[0]._meta.ui.csp.resourceDomains.length).toBeGreaterThanOrEqual(2);   // + โดเมนใหม่ isgtrading (33d8f0d01)
    const j = readMcpAppResource(JOB_CHECKLIST_URI, "https://erp.test")!;
    expect(j.contents[0]._meta.ui.csp.resourceDomains).toEqual([]);
    expect(readMcpAppResource("ui://erp/nope", "https://erp.test")).toBeNull();
  });
});
