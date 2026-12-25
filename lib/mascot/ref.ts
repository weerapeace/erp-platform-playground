/** รหัสชุดที่ขึ้นเว็บ: pack:<id>:<รุ่น>:<กว้าง>x<สูง>x<เผื่อข้าง>x<เผื่อบน> — บอกขนาดในตัว เว็บร้านจองที่ให้ภาพได้ก่อนโหลด */
export const MASCOT_REF = /^pack:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(\d{1,10}):(\d{2,4})x(\d{2,4})x(\d{2,4})x(\d{2,4})$/;
export const isMascotRef = (v: unknown): v is string => typeof v === "string" && MASCOT_REF.test(v);
