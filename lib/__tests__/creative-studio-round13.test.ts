import { describe, expect, it } from "vitest";
import {
  canSendAction, cleanFreepikResults, cleanSendItems, enrichTerm, freepikDownloadApi, freepikSearchApi, isFreepikFileUrl, isStalePlacing, layerName,
} from "@/lib/creative-studio-freepik";

describe("รอบ 13 — Freepik เข้า Photoshop ตรง", () => {
  it("enrichTerm เติมคำให้ได้ภาพเดี่ยว ไม่เติมซ้ำ", () => {
    expect(enrichTerm("star", "icon")).toBe("star sticker");
    expect(enrichTerm("star sticker", "icon")).toBe("star sticker");
    expect(enrichTerm("star icon", "icon")).toBe("star icon");
    expect(enrichTerm(" ribbon ", "png")).toBe("ribbon isolated single");
    expect(enrichTerm("single ribbon", "png")).toBe("single ribbon isolated");
    expect(enrichTerm("", "png")).toBe("");
  });

  it("ลิงก์ API ตามชนิด (PNG กรอง png พื้นใส)", () => {
    expect(freepikSearchApi("star", "icon")).toContain("/v1/icons?term=star%20sticker");
    expect(freepikSearchApi("star", "png")).toContain("filters[content_type][png]=1");
    expect(freepikDownloadApi("12", "icon")).toContain("/icons/12/download?format=png");
    expect(freepikDownloadApi("12", "png")).toBe("https://api.freepik.com/v1/resources/12/download");
  });

  it("isFreepikFileUrl ยอมแค่โดเมน Freepik/Flaticon แบบ https", () => {
    expect(isFreepikFileUrl("https://cdn-icons-png.flaticon.com/512/1/1.png")).toBe(true);
    expect(isFreepikFileUrl("https://img.freepik.com/x.png")).toBe(true);
    expect(isFreepikFileUrl("http://img.freepik.com/x.png")).toBe(false);
    expect(isFreepikFileUrl("https://freepik.com.evil.io/x.png")).toBe(false);
    expect(isFreepikFileUrl("nope")).toBe(false);
  });

  it("cleanFreepikResults อ่านผลไอคอน/PNG + สิทธิ์ใช้", () => {
    const icons = cleanFreepikResults({ data: [
      { id: 1, name: "Star", slug: "star", free_svg: true, author: { name: "A" }, thumbnails: [{ url: "https://cdn-icons-png.flaticon.com/1.png" }] },
      { id: 2, name: "Pro", free_svg: false, thumbnails: [{ url: "https://cdn-icons-png.flaticon.com/2.png" }] },
      { id: "x", name: "bad", thumbnails: [{ url: "https://a/b.png" }] },
      { id: 3, name: "no thumb" },
    ] }, "icon");
    expect(icons).toHaveLength(2);
    expect(icons[0]).toMatchObject({ id: "1", kind: "icon", license: "free", author: "A", page: "https://www.flaticon.com/free-icon/star_1" });
    expect(icons[1].license).toBe("premium");
    const png = cleanFreepikResults({ data: [
      { id: 9, title: "Ribbon", url: "https://www.freepik.com/x_9.htm", image: { source: { url: "https://img.freepik.com/9.png" } }, licenses: [{ type: "freemium" }] },
      { id: 10, title: "Gold", image: { source: { url: "https://img.freepik.com/10.png" } }, licenses: [{ type: "premium" }] },
    ] }, "png");
    expect(png.map((p) => p.license)).toEqual(["free", "premium"]);
    expect(png[0].page).toBe("https://www.freepik.com/x_9.htm");
    expect(cleanFreepikResults(null, "icon")).toEqual([]);
  });

  it("cleanSendItems กรองของที่ส่งมาจากหน้าเว็บ (ไม่ซ้ำ · ลิงก์รูปย่อต้องเป็น Freepik)", () => {
    const out = cleanSendItems([
      { id: "1", kind: "icon", title: "Star", thumb: "https://cdn-icons-png.flaticon.com/1.png", license: "free" },
      { id: "1", kind: "icon", title: "dup" },
      { id: "2", kind: "png", thumb: "https://evil.example/2.png", license: "weird" },
      { id: "abc", kind: "icon" },
      { id: "3", kind: "svg" },
    ]);
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ id: "2", thumb: "", license: "unknown" });
  });

  it("canSendAction / isStalePlacing — สถานะคิว", () => {
    expect(canSendAction("queued", "claim")).toEqual({ ok: true, to: "placing" });
    expect(canSendAction("placing", "claim").ok).toBe(false);
    expect(canSendAction("placing", "claim", { stale: true }).ok).toBe(true);
    expect(canSendAction("placing", "done")).toEqual({ ok: true, to: "done" });
    expect(canSendAction("done", "cancel").ok).toBe(false);
    expect(canSendAction("done", "requeue")).toEqual({ ok: true, to: "queued" });
    expect(canSendAction("queued", "requeue").ok).toBe(false);
    const now = Date.parse("2026-12-05T10:00:00Z");
    expect(isStalePlacing("placing", "2026-12-05T09:45:00Z", now)).toBe(true);
    expect(isStalePlacing("placing", "2026-12-05T09:55:00Z", now)).toBe(false);
    expect(layerName({ title: "Star", freepik_id: "1" })).toBe("Freepik · Star #1");
  });
});
