import { describe, expect, it } from "vitest";
import { codeDistance, looksSpoken, nearestCodes, spokenToCode } from "@/lib/voice-code";

describe("ฟังรหัสจากเสียง", () => {
  it("คำอ่านไทยล้วน / ผสม / อังกฤษ", () => {
    expect(spokenToCode("ทีทีเอ็มศูนย์ศูนย์สี่")).toBe("TTM004");
    expect(spokenToCode("ที ที เอ็ม 004")).toBe("TTM004");
    expect(spokenToCode("T T M zero zero four")).toBe("TTM004");
    expect(spokenToCode("เคซีพีบีศูนย์หนึ่งแปด")).toBe("KCPB018");
    expect(spokenToCode("แอลวาย 22")).toBe("LY22");
    expect(spokenToCode("ซีที ขีด ๒๐๒๖๑๑ ขีด ศูนย์ศูนย์ศูนย์แปด")).toBe("CT-202611-0008");
    expect(spokenToCode("ดีเอส 2026 0012")).toBe("DS20260012");
  });
  it("ไม่ใช่รหัส → null", () => {
    expect(spokenToCode("กระเป๋าสตางค์")).toBeNull();
    expect(spokenToCode("leather wallet")).toBeNull();
    expect(spokenToCode("phone")).toBeNull();
    expect(looksSpoken("TTM004")).toBe(false);
    expect(looksSpoken("ทีทีเอ็ม")).toBe(true);
  });
  it("รหัสใกล้เคียง", () => {
    expect(codeDistance("TTM04", "TTM004")).toBe(1);
    expect(nearestCodes("TDM002", ["TTM002", "TTM004", "LY22", "TDM502"])).toEqual(["TDM502", "TTM002", "TTM004"].filter((c) => codeDistance("TDM002", c) <= 2).sort((a, b) => codeDistance("TDM002", a) - codeDistance("TDM002", b) || a.localeCompare(b)));
    expect(nearestCodes("TTM04", ["TTM004", "TTM014", "XYZ"])).toEqual(["TTM004", "TTM014"]);
  });
});

import { docCodeFromSpeech } from "@/lib/voice-code";
describe("รหัสเอกสารจากเสียง", () => {
  it("ใส่ขีดให้ CT / DS", () => {
    expect(docCodeFromSpeech("ซีที 202611 0008")).toBe("CT-202611-0008");
    expect(docCodeFromSpeech("ct2026110008")).toBe("CT-202611-0008");
    expect(docCodeFromSpeech("ดีเอส 2026 012")).toBe("DS-2026-0012");
    expect(docCodeFromSpeech("DS-2026-0089")).toBe("DS-2026-0089");
  });
});
