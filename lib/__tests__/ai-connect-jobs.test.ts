import { describe, expect, it } from "vitest";
import type { JobOverride } from "@/lib/ai-connect-jobs";
import { JOB_FIELDS, buildJobPlan, cleanFieldStates, matchJob, normalizeJobInput, resolveJobFields, countStates } from "@/lib/ai-connect-jobs";

describe("งานที่ Claude ทำได้", () => {
  it("ช่องครบทุกตัว: ข้อความ 6 + สเปก/ตัวเลือก + สี SKU 2 · ไม่ตั้ง = ไม่แตะ", () => {
    expect(JOB_FIELDS.filter((f) => f.group === "text")).toHaveLength(6);
    expect(JOB_FIELDS.filter((f) => f.group === "sku").map((f) => f.key)).toEqual(["sku_color_th", "sku_color"]);
    expect(JOB_FIELDS.find((f) => f.key === "parcel_size_id")?.group).toBe("option");
    expect(JOB_FIELDS.find((f) => f.key === "handle_drop_cm")?.group).toBe("spec");
    const all = cleanFieldStates({ name_th: "write", bogus: "write", weight_g: "x" }, true);
    expect(all.name_th).toBe("write");
    expect(all.weight_g).toBe("skip");
    expect("bogus" in all).toBe(false);
    expect(Object.keys(all)).toHaveLength(JOB_FIELDS.length);
  });

  it("normalize: ต้องมีชื่อ · คำสั่งลัดไม่ซ้ำ · overwrite ผิด = empty", () => {
    expect(normalizeJobInput({ name: "  " }).ok).toBe(false);
    const r = normalizeJobInput({ name: "ทำรายละเอียด", shortcuts: ["ทำ", "ทำ", ""], overwrite: "x", overrides: [{ kind: "brand", target_id: "b1", fields: { name_th: "skip", zz: "ask" } }, { kind: "brand", target_id: "b1" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.job.shortcuts).toEqual(["ทำ"]);
    expect(r.job.overwrite).toBe("empty");
    expect(r.job.overrides).toHaveLength(1);
    expect(r.job.overrides[0].fields).toEqual({ name_th: "skip" });
  });

  it("ตั้งต่างตามแบรนด์ แล้วกฎประเภทสินค้าชนะแบรนด์", () => {
    const job: { fields: Record<string, "write" | "ask" | "skip">; overrides: JobOverride[] } = {
      fields: { name_th: "write", strap_drop_cm: "skip" },
      overrides: [
        { id: "r", kind: "rule", target_id: "bag", target_name: "กระเป๋า", fields: { strap_drop_cm: "ask" } },
        { id: "b", kind: "brand", target_id: "B1", target_name: "Louis", fields: { strap_drop_cm: "write", name_th: "ask" } },
      ],
    };
    const r = resolveJobFields(job, { brandId: "B1", ruleIds: ["bag"] });
    expect(r.fields.strap_drop_cm).toBe("ask");
    expect(r.fields.name_th).toBe("ask");
    expect(r.applied).toEqual(["แบรนด์ Louis", "ประเภทสินค้า กระเป๋า"]);
    expect(resolveJobFields(job, { brandId: null, ruleIds: [] }).fields.strap_drop_cm).toBe("skip");
  });

  it("แผนช่อง: เติมเฉพาะช่องว่าง / ถามก่อนทับ / เขียนทับได้", () => {
    const fields = cleanFieldStates({ name_th: "write", description: "write", weight_g: "ask" }, true);
    const has = { name_th: true, description: false, weight_g: false };
    const get = (ow: "empty" | "ask" | "all", k: string) => buildJobPlan(fields, ow, has).find((x) => x.key === k)!;
    expect(get("empty", "name_th")).toMatchObject({ action: "skip", checked: false });
    expect(get("ask", "name_th")).toMatchObject({ action: "ask", checked: false });
    expect(get("all", "name_th")).toMatchObject({ action: "do", checked: true });
    expect(get("empty", "description")).toMatchObject({ action: "do", checked: true });
    expect(get("empty", "weight_g")).toMatchObject({ action: "ask", checked: true });
    expect(get("empty", "warranty")).toMatchObject({ action: "skip", checked: false });
    expect(countStates(fields).write).toBe(2);
  });

  it("หางานจากคำสั่งลัด (คำยาวกว่าชนะ · ไม่สนตัวพิมพ์)", () => {
    const jobs = [
      { name: "ทำรายละเอียดสินค้า", shortcuts: ["ทำรายละเอียด"] },
      { name: "แปลเป็นอังกฤษ", shortcuts: ["แปลอังกฤษ", "Translate"] },
    ];
    expect(matchJob(jobs, "ทำรายละเอียด")?.name).toBe("ทำรายละเอียดสินค้า");
    expect(matchJob(jobs, "translate")?.name).toBe("แปลเป็นอังกฤษ");
    expect(matchJob(jobs, "ลบสินค้า")).toBeNull();
  });
});
