import { describe, it, expect } from "vitest";
import { cleanMoveUndo } from "./design-sheet-image-move";

const A = "11111111-1111-1111-1111-111111111111", B = "22222222-2222-2222-2222-222222222222", C = "33333333-3333-3333-3333-333333333333";

describe("design-sheet-image-move · ตรวจข้อมูลย้อนกลับจากหน้าจอ", () => {
  it("token ถูกต้อง = ผ่าน", () => {
    expect(cleanMoveUndo({ attachment_id: A, from_type: "design_sheet", from_id: B, from_sort: 2, from_primary: true, to_type: "design_sheet_comment", to_id: C, created_comment_id: C }))
      .toEqual({ attachment_id: A, from_type: "design_sheet", from_id: B, from_sort: 2, from_primary: true, to_type: "design_sheet_comment", to_id: C, created_comment_id: C });
  });
  it("ชนิดแปลก / id ไม่ใช่ uuid = ไม่รับ", () => {
    expect(cleanMoveUndo({ attachment_id: A, from_type: "skus_v2", from_id: B, to_type: "design_sheet", to_id: C })).toBeNull();
    expect(cleanMoveUndo({ attachment_id: "x", from_type: "design_sheet", from_id: B, to_type: "design_sheet_comment", to_id: C })).toBeNull();
    expect(cleanMoveUndo(null)).toBeNull();
  });
});
