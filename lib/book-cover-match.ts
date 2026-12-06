/**
 * ตัวจับคู่ "ข้อความ → เล่มในคลัง" (ฟรี) — ตัวจริงอยู่ในส่วนเสริม Chrome (extensions/book-cover-chrome/match.js)
 * ให้หน้า ERP กับส่วนเสริมใช้กฎเดียวกัน: ชื่อชุดต้องอยู่ในข้อความ + เลขเล่มต้องตรง ("เล่ม 7" ≠ 17 · เลขไทยได้)
 * ใช้ที่: ป๊อปเติมปกเอง (app/book-library/cover-fill-modal.tsx) · ส่วนเสริม popup.js
 * เทสต์: lib/__tests__/book-ext.test.ts
 */
export { aiText, bestBooks, explicitVol, fileText, htmlImg, matchFromTexts, titleAccepts } from "../extensions/book-cover-chrome/match.js";
