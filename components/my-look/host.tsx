"use client";
/**
 * 🎨 ตัวเปิดแผง "หน้าตาของฉัน" — วางครั้งเดียวต่อหน้า (อยู่ใน ThemeApplier ของเชลล์/แอปเดี่ยว)
 *   ฟัง openMyLook(tab) จากเมนูบัญชี / ปุ่มในแอป → โหลดแผงตอนเปิดครั้งแรก (ไม่ถ่วงทุกหน้า)
 */
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { MY_LOOK_OPEN_EVENT, type MyLookTab } from "./store";

const MyLookPanel = dynamic(() => import("./panel").then((m) => m.MyLookPanel), { ssr: false });

export function MyLookHost({ appKey }: { appKey: string | null }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [tab, setTab] = useState<MyLookTab>("all");
  useEffect(() => {
    const on = (e: Event) => { setTab((e as CustomEvent<MyLookTab>).detail ?? "all"); setUsed(true); setOpen(true); };
    window.addEventListener(MY_LOOK_OPEN_EVENT, on);
    return () => window.removeEventListener(MY_LOOK_OPEN_EVENT, on);
  }, []);
  if (!used) return null;
  return <MyLookPanel open={open} onClose={() => setOpen(false)} tab={tab} onTab={setTab} appKey={appKey} />;
}
