/**
 * หน้าเงื่อนไขการใช้งาน — /terms (เปิดได้โดยไม่ต้อง login)
 *
 * TikTok (และบริการอื่นที่ลงทะเบียนแอป) บังคับให้มีลิงก์ Terms of Service + Privacy Policy (/privacy)
 * หน้าเต็มไม่ผูก PlaygroundShell เพื่อให้คนนอก (ผู้ตรวจแอปของ TikTok / Google) เปิดอ่านได้ · หน้าตาเหมือน /privacy
 */
import type { Metadata } from "next";
import { BRAND } from "@/components/brand";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `${BRAND.name} — เงื่อนไขการใช้งาน`,
};

const UPDATED = "6 December 2026 / 6 ธันวาคม 2569";

function Section({ title, th, en }: { title: string; th: React.ReactNode; en: React.ReactNode }) {
  return (
    <section className="py-5 border-t border-slate-200 first:border-t-0">
      <h2 className="text-base font-semibold text-slate-900 mb-2">{title}</h2>
      <div className="text-sm text-slate-700 leading-relaxed space-y-2">{th}</div>
      <div className="mt-3 text-sm text-slate-500 leading-relaxed space-y-2">{en}</div>
    </section>
  );
}

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <article className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white px-6 py-8 shadow-sm">
        <header className="mb-4">
          <div className="text-xs font-medium uppercase tracking-wide text-orange-600">{BRAND.name}</div>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">เงื่อนไขการใช้งาน · Terms of Service</h1>
          <p className="mt-1 text-xs text-slate-400">ปรับปรุงล่าสุด / Last updated: {UPDATED}</p>
        </header>

        <Section
          title="1. ผู้ใช้งาน · Who may use it"
          th={<p>{BRAND.name} เป็นระบบ ERP ภายในบริษัท ใช้ได้เฉพาะพนักงานที่ได้รับบัญชีจากผู้ดูแลระบบ ไม่เปิดให้บุคคลทั่วไปสมัคร</p>}
          en={<p>{BRAND.name} is an internal ERP system. Only staff with an account issued by the company administrator may use it. It is not offered to the public.</p>}
        />
        <Section
          title="2. การใช้งานที่ยอมรับได้ · Acceptable use"
          th={<p>ใช้เพื่องานของบริษัทเท่านั้น ห้ามแชร์บัญชี ห้ามนำข้อมูลออกไปใช้นอกงาน และต้องทำตามสิทธิ์ที่ได้รับ ทุกการกระทำสำคัญถูกบันทึกในประวัติการใช้งาน</p>}
          en={<p>Use it for company work only. Do not share accounts or take data outside work, and stay within the permissions you were given. Important actions are recorded in an audit log.</p>}
        />
        <Section
          title="3. การเชื่อมบริการภายนอก · Connected services"
          th={<>
            <p>ระบบเชื่อมบัญชีของบริษัทกับบริการภายนอก (เช่น Facebook, Instagram, TikTok, ร้านค้าออนไลน์, Google) ได้เมื่อผู้มีสิทธิ์กดเชื่อมเอง และใช้ข้อมูลตามที่อธิบายใน <a className="text-orange-700 underline" href="/privacy">นโยบายความเป็นส่วนตัว</a></p>
            <p>สำหรับ TikTok ระบบ <b>ส่งได้แค่ร่างโพสต์</b> — เจ้าของบัญชีต้องกดโพสต์เองในแอป TikTok และต้องทำตามเงื่อนไขของ TikTok</p>
            <p>เลิกเชื่อมได้ทุกเมื่อในระบบหรือในบริการนั้น ๆ</p>
          </>}
          en={<>
            <p>Authorised staff may connect company accounts on outside services (e.g. Facebook, Instagram, TikTok, online shops, Google). Data is used as described in the <a className="text-orange-700 underline" href="/privacy">Privacy Policy</a>.</p>
            <p>For TikTok, the app <b>only sends drafts</b> — the account owner posts from the TikTok app and must follow TikTok&apos;s terms.</p>
            <p>Connections can be removed at any time in the app or in that service.</p>
          </>}
        />
        <Section
          title="4. เนื้อหา · Content"
          th={<p>เนื้อหาที่สร้างหรือส่งผ่านระบบเป็นของบริษัท ผู้ใช้ต้องมีสิทธิ์ในรูป วิดีโอ เพลง และข้อความที่นำมาใช้</p>}
          en={<p>Content created or sent through the app belongs to the company. Users must have the rights to any images, videos, music and text they use.</p>}
        />
        <Section
          title="5. ความรับผิดชอบ · Liability"
          th={<p>ระบบให้บริการตามสภาพที่เป็นอยู่สำหรับใช้ภายใน บริษัทอาจปรับปรุง หยุด หรือเปลี่ยนฟีเจอร์ได้ และอาจปรับเงื่อนไขนี้โดยแจ้งในหน้านี้</p>}
          en={<p>The app is provided as-is for internal use. The company may change, pause or remove features and may update these terms by publishing them on this page.</p>}
        />
        <Section
          title="6. ติดต่อ · Contact"
          th={<p>ติดต่อผู้ดูแลระบบของบริษัท</p>}
          en={<p>Contact the company&apos;s system administrator.</p>}
        />
      </article>
    </main>
  );
}
