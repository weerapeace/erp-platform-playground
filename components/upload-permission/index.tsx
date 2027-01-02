"use client";

import { usePermission } from "@/components/auth";
import { tr } from "@/lib/lang";

export const FILE_UPLOAD_PERMISSION = "files.upload";

export function useFileUploadAccess(disabled?: boolean) {
  const canUpload = usePermission(FILE_UPLOAD_PERMISSION);
  const uploadDisabled = Boolean(disabled) || !canUpload;
  const uploadDeniedMessage = !disabled && !canUpload
    ? tr("ต้องมีสิทธิ์ files.upload เพื่ออัปโหลดไฟล์", "You need the files.upload permission to upload files")
    : null;

  return { canUpload, uploadDisabled, uploadDeniedMessage };
}
