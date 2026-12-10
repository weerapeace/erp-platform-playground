"use client";
/**
 * OpenWithButtons — ปุ่ม "เปิดใน …" ของกลาง ตามทะเบียน lib/open-with (ผูกกับชนิดไฟล์)
 *
 * ใช้:  <OpenWithButtons file={{ name, size }} source={{ type: "drive", driveFileId }} />
 *       <OpenWithButtons file={{ name: f.file_name, size: f.size_bytes }} source={{ type: "url", url: f.url, key: `record-file:${f.id}` }} origin={{ label: "ไฟล์แนบ PO-001" }} />
 *   ไฟล์ชนิดที่ไม่มีแอปเปิดได้ / ไม่มีสิทธิ์ = ไม่วาดอะไรเลย · ใหญ่เกิน = ปุ่มจาง + บอกเหตุผล
 *   origin ไม่ส่ง = หน้าปัจจุบัน (path + query) + ชื่อแท็บ
 *   variant: "link" = ลิงก์ตัวเล็ก (แถวรายการไฟล์ · ค่าเริ่ม) · "button" = ปุ่มขอบ h-9 (แถบล่างป๊อปรายละเอียด)
 * กดแล้ว: ป๊อปแถบคืบหน้า (UploadProgress) → ทำสำเนาเข้าคลัง Vector เป็นต้นฉบับ (ล็อก) → ไปหน้า Editor
 *   เคยเปิดแล้ว = ไปงานเดิมทันที · ไฟล์ต้นทางไม่ถูกแตะ · ตัวทำงานจริงโหลดตอนกด (หน้าที่มีปุ่มไม่หนักขึ้น)
 * ใช้ที่: DriveFolderFiles (→ DriveUploadBox · ไฟล์ Drive สินค้า · ใบงานออกแบบ) · RecordFilesField · ป๊อปรายละเอียดคลังรูป (→ ไฟล์ลูกค้าจาก LINE)
 * doc: docs/open-with.md
 */
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { withVectorFrom } from "@/lib/vector-editor/back-target";
import { useAuthOptional } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { UploadProgress } from "@/components/upload-progress";
import { openWithActionsFor, type OpenWithApp, type OpenWithOrigin, type OpenWithSource } from "@/lib/open-with";

type FileInfo = { name: string; size?: number | null };

/** ต้นทางเริ่มต้น = หน้าปัจจุบัน */
function currentOrigin(): OpenWithOrigin {
  if (typeof window === "undefined") return {};
  const title = (document.title || "").replace(/\s*[|·–-]\s*ERP.*$/i, "").trim();
  return { href: window.location.pathname + window.location.search, label: title || window.location.pathname };
}

type Run = { app: OpenWithApp; step: string; pct: number | null; error?: string; warning?: string; doneId?: string };

export function OpenWithButtons({ file, source, origin, variant = "link", className = "" }: {
  file: FileInfo;
  /** ที่อยู่ไฟล์ต้นทาง · null = ยังไม่รู้ (เช่น กำลังเก็บ) → ไม่วาด */
  source: OpenWithSource | null;
  origin?: OpenWithOrigin;
  /** link = ข้อความเล็ก "Vector" · button = ปุ่มเต็ม · icon = ไอคอนเล็กอย่างเดียว + ชื่อตอนชี้ (รายการแบบแน่น · ข้อเสนอ O1) */
  variant?: "link" | "button" | "icon";
  className?: string;
}) {
  const t = useT();
  const auth = useAuthOptional();
  const router = useRouter();
  const [run, setRun] = useState<Run | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // สิทธิ์เป็นข้อความจากทะเบียน (lib/open-with) · can() รับชนิด Permission — แปลงชนิดตรงนี้ที่เดียว
  const can = auth?.can as ((perm: string) => boolean) | undefined;
  const actions = useMemo(() => (source ? openWithActionsFor(file.name, { size: file.size, can: can ?? (() => false) }) : []), [file.name, file.size, source, can]);
  if (!actions.length || !source) return null;

  const start = async (app: OpenWithApp) => {
    const ac = new AbortController(); abortRef.current = ac;
    setRun({ app, step: t("เริ่มเปิดไฟล์", "Starting"), pct: null });
    try {
      // app เดียวตอนนี้ = vector (เพิ่มแอปใหม่ → เพิ่มตัวเปิดตรงนี้ตาม app.key)
      const { openSourceInVector } = await import("@/lib/vector-editor/open-from");
      const r = await openSourceInVector(source, file, origin ?? currentOrigin(), (p) => setRun((cur) => cur && { ...cur, step: p.step, pct: p.pct }), ac.signal);
      if (ac.signal.aborted) return;
      if (r.warning) { setRun((cur) => cur && { ...cur, warning: r.warning, doneId: r.id, pct: 100, step: t("เก็บเข้าคลังแล้ว", "Saved to library") }); return; }
      setRun(null);
      router.push(withVectorFrom(`/design/vector/${r.id}`));
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setRun((cur) => cur && { ...cur, error: (e as Error).message || t("เปิดไม่สำเร็จ", "Could not open") });
    }
  };
  const cancel = () => { abortRef.current?.abort(); setRun(null); };

  const cls = variant === "button"
    ? "h-9 px-3 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
    : variant === "icon"
    ? "inline-flex h-6 w-6 items-center justify-center rounded text-[13px] text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed"
    : "inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed";

  return (
    <>
      {actions.map(({ app, disabledReason }) => (
        <button key={app.key} type="button" disabled={!!disabledReason || !!run}
          onClick={(e) => { e.stopPropagation(); void start(app); }}
          title={disabledReason ?? t(`${app.label} (ทำสำเนาเข้าคลัง ไฟล์ต้นทางไม่ถูกแก้)`, `${app.labelEn} (copies into the library — source file untouched)`)}
          aria-label={t(app.label, app.labelEn)}
          className={`shrink-0 ${cls} ${className}`}>
          <Icon value={app.icon} />
          {variant === "icon" ? null : variant === "button" ? t(app.label, app.labelEn) : t("Vector", "Vector")}
        </button>
      ))}
      {run && (
        <ERPModal open size="sm" title={t(run.app.label, run.app.labelEn)} onClose={cancel} closeOnBackdrop={false}
          footer={
            <div className="flex justify-end gap-2 w-full">
              {run.doneId && (
                <button type="button" onClick={() => { const id = run.doneId!; setRun(null); router.push(withVectorFrom(`/design/vector/${id}`)); }}
                  className="h-9 px-3 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">{t("เปิดเลย", "Open now")}</button>
              )}
              <button type="button" onClick={cancel} className="h-9 px-3 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">
                {run.error || run.doneId ? t("ปิด", "Close") : t("ยกเลิก", "Cancel")}
              </button>
            </div>
          }>
          <div className="space-y-3 text-sm">
            <p className="text-slate-600 break-all">{file.name}</p>
            {run.error ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{run.error}</p>
            ) : (
              <UploadProgress name={file.name} size={file.size ?? undefined} pct={run.pct} label={run.step} />
            )}
            {run.warning && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">{run.warning}</p>}
            {!run.error && !run.doneId && (
              <p className="text-[11px] text-slate-400">{t("ทำสำเนาเข้าคลัง Vector เป็น \"ต้นฉบับ\" (ล็อกห้ามแก้) — ไฟล์ที่ต้นทางไม่ถูกแตะ · เปิดซ้ำจากที่เดิมจะได้งานเดิม", "Copies into the Vector library as a locked original — the source file is untouched. Opening it again reuses the same file.")}</p>
            )}
          </div>
        </ERPModal>
      )}
    </>
  );
}
