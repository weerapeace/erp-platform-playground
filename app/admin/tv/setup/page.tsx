"use client";
/**
 * /admin/tv/setup — วิธีตั้งกล่อง Mi Box (MDZ-22-AB) + การ์ดสั้นสำหรับพนักงาน (พิมพ์ได้)
 *   ฉบับเต็ม/แก้ไข = docs/tv-mi-box-setup.md (เนื้อหาเดียวกัน — แก้ที่หนึ่งต้องแก้อีกที่)
 */
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { Icon } from "@/components/icon";

const STEPS: { title: string; items: string[] }[] = [
  { title: "1. ล้างเครื่อง (ถ้ากล่องเคยใช้มาก่อน)", items: [
    "รีโมต: Settings (ฟันเฟือง) › Device Preferences › Reset › Factory data reset › Erase everything",
    "รอรีสตาร์ต ~5 นาที → เลือกภาษา → ต่อ Wi-Fi โรงงาน → ล็อกอินบัญชี Google ของบริษัท",
  ] },
  { title: "2. ติดตั้งแอป Fully Kiosk Browser", items: [
    "เปิด Google Play Store บนกล่อง → ค้น Fully Kiosk Browser → ติดตั้ง (ฟรี)",
    "หาไม่เจอ: บนมือถือเข้า play.google.com ด้วยบัญชีเดียวกับกล่อง → ติดตั้ง → เลือกอุปกรณ์ Mi Box",
  ] },
  { title: "3. ตั้งค่าแอป", items: [
    "Start URL = ลิงก์ทีวีจากแท็บ เครื่องทีวี (https://…/tv?k=…)",
    "Keep Screen On = เปิด · Launch on Boot = เปิด",
    "Auto Reload on Network Reconnect = เปิด · Reload on Error = เปิด",
    "Enable Back Button = ปิด · ซ่อน Address Bar / Status Bar",
    "Kiosk Mode = เปิด + ตั้ง Kiosk Exit PIN (จดเก็บไว้กับหัวหน้า อย่าเขียนลงแชต/ไฟล์) — ข้อนี้ต้องซื้อ Fully PLUS · ไม่ซื้อก็ข้ามได้ ทีวียังโชว์ปกติ แค่เก็บรีโมตไว้กับหัวหน้า",
  ] },
  { title: "4. ตั้งค่ากล่องและทีวี", items: [
    "Settings › Device Preferences › Screen saver = Never · Put device to sleep = Never",
    "ถ้ามีเมนู Home app → เลือก Fully Kiosk Browser",
    "เมนูทีวี: ปิด Eco/Auto power off · ตั้งให้เปิดที่ HDMI ล่าสุด",
    "ถอดปลั๊กกล่องแล้วเสียบใหม่ → ต้องเห็นจอทีวีโรงงานเองภายใน ~1 นาที",
  ] },
  { title: "5. เช็กว่าเชื่อม ERP แล้ว", items: [
    "หน้าตั้งค่าทีวี แท็บ เครื่องทีวี → ต้องขึ้น 'เปิดอยู่' และ 'เห็นล่าสุด เมื่อสักครู่'",
    "ตั้งห้อง Discord เหตุการณ์ที่ 9 'ทีวีโรงงานหลุด' ที่หน้า Discord › แจ้งเหตุการณ์",
  ] },
];

const FIXES: [string, string][] = [
  ["จอขาว / ขึ้น 'เปิดจอทีวีไม่สำเร็จ'", "อัปเดต Android System WebView ใน Play Store แล้วถอดปลั๊กกล่องเสียบใหม่ · ถ้ายังขึ้น ถ่ายรูปจอ (มีเลข Chrome + สาเหตุ) ส่งผู้ดูแล"],
  ["จอขึ้น 'ลิงก์ทีวีนี้ถูกยกเลิกแล้ว'", "หน้าตั้งค่าทีวี › คืนสิทธิ์ หรือ ออกลิงก์ใหม่ แล้วใส่ Start URL ใหม่"],
  ["แถบส้ม 'ข้อมูลไม่อัปเดต' ค้าง", "เช็ก Wi-Fi กล่อง · ระบบลองใหม่เองทุก 20 วินาที"],
  ["ไม่มีเสียง", "กดรีโมตปุ่มใดก็ได้ 1 ครั้งหลังเปิดเครื่อง · เช็กเสียงทีวี และค่าตั้ง 'เสียงข่าวดี'"],
  ["ตัวหนังสือเล็ก / ล้น", "หน้าจัดจอ › ขยายกล่องหรือลดจำนวนแถว (ระบบเตือนสีส้มให้)"],
  ["ลิงก์หลุดไปให้คนนอก", "ออกลิงก์ใหม่ (ลิงก์เดิมใช้ไม่ได้ทันที) — ลิงก์ดูได้อย่างเดียว ไม่เห็นราคา/ต้นทุน/เงินเดือน"],
];

export default function TvSetupPage() {
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-3xl space-y-4 px-3 py-4 sm:px-6 sm:py-6 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-end justify-between gap-2 print:hidden">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon value="i:device-tv" /> วิธีตั้งกล่อง Mi Box</h1>
            <p className="mt-0.5 text-sm text-slate-500">รุ่น MDZ-22-AB (Android TV) · เสียบปลั๊กแล้วเปิดจอทีวีโรงงานเอง ไม่ดับ ออกจากหน้าไม่ได้</p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/tv" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><Icon value="i:arrow-left" size={16} className="mr-1" />ตั้งค่าทีวี</Link>
            <button type="button" onClick={() => window.print()} className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-white">พิมพ์</button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 print:hidden">
          ของที่ต้องมี: กล่อง Mi Box + รีโมต · Wi-Fi โรงงาน · บัญชี Google ของบริษัท 1 บัญชี · ลิงก์ทีวี (สร้างที่หน้าตั้งค่าทีวี › สร้างลิงก์ทีวี — โชว์ครั้งเดียว)
        </div>

        <div className="space-y-3 print:hidden">
          {STEPS.map((s) => (
            <div key={s.title} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2 font-semibold text-slate-800">{s.title}</div>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{s.items.map((it) => <li key={it}>{it}</li>)}</ul>
            </div>
          ))}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-2 font-semibold text-slate-800">แก้ปัญหา</div>
            <div className="divide-y divide-slate-100 text-sm">
              {FIXES.map(([a, b]) => <div key={a} className="grid gap-1 py-2 sm:grid-cols-[220px_1fr]"><span className="font-medium text-slate-700">{a}</span><span className="text-slate-600">{b}</span></div>)}
            </div>
          </div>
        </div>

        {/* การ์ดพนักงาน — พิมพ์ออกมาแค่ส่วนนี้ */}
        <div className="rounded-2xl border-4 border-slate-800 bg-white p-6 print:border-2">
          <div className="mb-3 flex items-center gap-2 text-2xl font-bold text-slate-900"><Icon value="i:device-tv" size={28} />จอทีวีโรงงาน — ใช้รีโมตแบบนี้</div>
          <ul className="space-y-2 text-lg text-slate-800">
            <li><b>◀ ▶</b> = ดูแผนกก่อนหน้า / ถัดไป</li>
            <li><b>OK</b> = หยุดดูจอนี้ (กดอีกครั้ง = เล่นต่อ · ลืมกด ระบบเล่นต่อเองใน 10 นาที)</li>
            <li>ปุ่มอื่นไม่ต้องกด — จอไม่เปลี่ยน</li>
            <li><span className="rounded bg-red-600 px-2 text-white">กล่องแดง / แถบแดง</span> = มีงานเลยกำหนด แจ้งหัวหน้า</li>
            <li><span className="rounded bg-amber-500 px-2 text-slate-900">แถบส้ม &quot;ข้อมูลไม่อัปเดต&quot;</span> = เน็ตหลุด รอสักครู่ เกิน 10 นาทีแจ้งหัวหน้า</li>
            <li>จอดำมีนาฬิกา = โหมดกลางคืน (ปกติ)</li>
          </ul>
        </div>
      </div>
    </PlaygroundShell>
  );
}
