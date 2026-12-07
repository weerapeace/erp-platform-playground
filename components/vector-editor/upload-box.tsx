"use client";
/**
 * VectorUploadBox — กล่องอัปไฟล์เข้า Vector Editor (ประกอบจากของกลาง DriveUploadBox: ลากวาง + แถบ % + อัปไฟล์ใหญ่ทีละชิ้น)
 *   ก่อนอัป: ตรวจชนิด/ขนาด/เนื้อไฟล์/ไฟล์ซ้ำ ใน Web Worker (lib/vector-editor/client prepareVectorFiles)
 *   อัปเสร็จทีละไฟล์ → ลงรายการ erp_vector_files (ต้นฉบับล็อกอ่านอย่างเดียวใน Drive)
 * target = งานใหม่ (ต้นฉบับ ผูกใบสั่งขาย/แบรนด์) หรือ เวอร์ชันใหม่ของงานเดิม
 * ใช้ที่: คลังไฟล์ (ป๊อปอัป) · กล่อง "ไฟล์ Vector" ในใบสั่งขาย · หน้าตัวแก้ไข (อัปเวอร์ชันใหม่)
 */
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { DriveUploadBox } from "@/components/drive-upload-box";
import { VECTOR_ACCEPT, VECTOR_ACCEPT_HINT, type VectorFileRow } from "@/lib/vector-editor/shared";
import { fileSha256, finishVectorUpload, prepareVectorFiles, startVectorUpload, type VectorUploadTarget } from "@/lib/vector-editor/client";

export function VectorUploadBox({ target, existing, onUploaded, canUpload = true, folderUrl, multiple = true, hint }: {
  target: VectorUploadTarget;
  /** ไฟล์ที่มีอยู่แล้ว (ตรวจไฟล์ซ้ำ) */
  existing?: VectorFileRow[];
  /** อัปเสร็จ 1 ไฟล์ — ได้แถวที่ลงรายการแล้ว */
  onUploaded?: (row: VectorFileRow) => void;
  canUpload?: boolean;
  folderUrl?: string | null;
  multiple?: boolean;
  hint?: string;
}) {
  const t = useT();
  const toast = useToast();
  return (
    <DriveUploadBox
      list={null}
      folderUrl={folderUrl}
      canUpload={canUpload}
      accept={VECTOR_ACCEPT}
      multiple={multiple}
      hint={hint ?? t(`หรือลากมาวาง · ${VECTOR_ACCEPT_HINT}`, "or drag here · SVG · PDF · AI · EPS · DXF · PNG · JPG · max 200 MB each · 20 files at a time")}
      prepareFiles={(files) => prepareVectorFiles(multiple ? files : files.slice(0, 1), {
        existing,
        onProblem: (msg, level) => (level === "error" ? toast.error(msg) : toast.warning(msg)),
      })}
      startUpload={(file) => startVectorUpload(file, target)}
      onFileUploaded={async ({ file, driveFileId }) => {
        const row = await finishVectorUpload(file, driveFileId, target, fileSha256(file));
        onUploaded?.(row);
      }}
    />
  );
}
