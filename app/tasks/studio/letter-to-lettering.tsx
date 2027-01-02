"use client";

/** 🔤 พิมพ์คำจากชุดตัวอักษร A–Z → เก็บเป็นรูปในคลังคำเด่น (/tasks/studio/lettering) ผ่าน API เดิม · รอตรวจคำสะกดเหมือนรูปอื่นในคลังนั้น */
import { useT } from "@/components/i18n";
import { LINE_MAX, type Lettering } from "@/lib/studio-lettering";
import { WordModal } from "./letter-ui";
import { fitWidth, pngBlob } from "./lettering/lettering-render";
import { sendLettering } from "./lettering/use-letterings";

export function LetterSetToLettering({ onSaved, onClose }: { onSaved: (x: Lettering) => void | Promise<void>; onClose: () => void }) {
  const t = useT();
  return (
    <WordModal sets={[]} brandId={null} saveLabel={t("เก็บเข้าคลังคำเด่น", "Save to hero words")} onClose={onClose}
      onSave={async (spec, drawn) => {
        const [line1 = "", ...rest] = spec.text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean), line2 = rest.join(" ");
        if (line1.length > LINE_MAX || line2.length > LINE_MAX) throw new Error(t(`คลังคำเด่นเก็บได้ 2 บรรทัด บรรทัดละไม่เกิน ${LINE_MAX} ตัว กด Enter แบ่งบรรทัดหรือย่อคำ`, `Hero words hold 2 lines of up to ${LINE_MAX} characters. Press Enter to split, or shorten it`));
        const [x] = await sendLettering<Lettering[]>("/api/studio/letterings", "POST", await pngBlob(fitWidth(drawn.canvas, 1800)), { kind: "ai", line1, line2 });
        await onSaved(x);
      }} />
  );
}
