# ดัชนีค้นหาคลังไฟล์กลาง (ช่องค้นหาเดียวค้นทุกแหล่ง)

> รอบ 4 ของการปรับคลังไฟล์ `/master/assets` · เจ้าของเลือกแบบ A (ดัชนีเล่มเดียว) + ข้อ 1-8 · 2026-12-06

## ใช้ทำอะไร
พิมพ์ในช่องค้นหาบนสุดของคลังครั้งเดียว ค้นได้ทุกแหล่งพร้อมกัน: รูปสินค้า (รหัส SKU / Parent / ชื่อ / สี · SKU ลูกเจอแม่) ·
Artwork · งานพิมพ์ · SAMPLE Images · Contents (อัลบั้ม + โพสต์ + แคปชั่น) · ชิ้นที่แยกจากไฟล์ออกแบบ · รูปที่อัปเอง ·
อัลบั้ม · path NAS / ลิงก์ Drive ที่ผูกไว้ · แท็ก

- ผลแยกกลุ่มพร้อมจำนวน + ป้ายบอกที่มา · กดชิปกลุ่ม = ดูเฉพาะกลุ่ม (กริดเดิมของคลัง เลือกหลายไฟล์/zip ได้)
- จับรหัสได้ทุกรูปแบบ: `PIX33` = `pix-33` = `pix 33` · รหัสตรงเป๊ะขึ้นบนสุด (ตัวจัดอันดับกลาง `lib/search-score`)
- คำแนะนำขณะพิมพ์ · ตัวกรอง ชนิด/แบรนด์/วันที่/ขนาด/แท็ก · เรียง ตรงสุด/ใหม่สุด/ใหญ่สุด
- กดผลแล้วไปถูกที่: ไฟล์ = การ์ดรายละเอียด · อัลบั้ม = เปิดอัลบั้ม · อัลบั้ม Contents = หน้า Contents · โพสต์ = ปฏิทินคอนเทนต์
- ช่องค้นหารวม ERP (ปุ่ม `/`) โชว์กลุ่ม "ไฟล์" จากดัชนีเดียวกัน · Claude ใช้เครื่องมือ `search_files(query, sources?)`
- ถังขยะยังค้นแบบเดิม (ดัชนีเก็บเฉพาะไฟล์ที่ใช้งานอยู่)

## ส่วนประกอบ
| ส่วน | ที่อยู่ |
|---|---|
| ตารางดัชนี + ตัวเติม + trigger + ฟังก์ชันค้น | `supabase/migrations/202701070300_asset_search_index.sql` |
| ทะเบียนกลุ่ม (ป้าย/ไอคอน/ลำดับ) | `lib/asset-search.ts` (`ASSET_SEARCH_KINDS`) |
| ตัวค้น (ของกลาง) | `lib/asset-search-server.ts` (`searchAssetIndex`, `rebuildAssetSearchIndex`) |
| API | `GET /api/assets/search` · `POST {action:"rebuild"}` (assets.manage · ลง audit) |
| หน้าจอ | `components/asset-library/unified-search.tsx` (เสียบใน `index.tsx`) |
| Claude | `search_files` ใน `lib/mcp/erp-voice-tools-server.ts` |

## ดัชนีอัปเดตยังไง
- ทุกครั้งที่ไฟล์/แท็ก/การผูกรูปกับสินค้า/อัลบั้ม/โพสต์/แคปชั่น เพิ่ม แก้ หรือลบ → trigger อัปเดตแถวนั้นทันที
- trigger พังต้องไม่ทำให้การบันทึกต้นทางล้ม (`asset_search_touch` กลืน error เป็น warning)
- สร้างใหม่ทั้งหมด: `select asset_search_refresh();` (~4 วินาที สำหรับ ~22,000 แถว) หรือ POST `/api/assets/search {"action":"rebuild"}`
- ⚠️ ชื่อ/สี SKU เปลี่ยนใน `skus_v2` / `parent_skus_v2` ไม่มี trigger (กันเขียนดัชนีถี่) → ข้อความรูปสินค้าตามทันเมื่อรูปนั้นถูกแตะหรือสร้างดัชนีใหม่

## เสียบแหล่งใหม่ (Supabase · ไฟล์ลูกค้า LINE · Drive ...)
1. เขียนฟังก์ชันตัวเติม คืนรูปร่าง `asset_search_doc`:
   ```sql
   create or replace function asset_search_docs_customer_files(p_ids text[]) returns setof asset_search_doc
   language sql stable as $$
     select 'customer_files', f.id::text, 'customer', 'asset',          -- src, ref_id, kind, ref_type
       f.file_name, concat_ws(' · ', c.name, f.channel),              -- title, subtitle
       concat_ws(' ', f.message_text, c.name, f.order_no),            -- body (ค้นได้)
       array[f.order_no], '{}'::text[],                               -- codes, tags
       f.preview_r2_key, '/master/assets?asset=' || f.asset_id,       -- thumb_key, link
       null::uuid, f.file_type, f.size_bytes,
       'customer_files.view',                                         -- perm_key = เห็นเฉพาะคนมีสิทธิ์
       f.created_at
     from customer_files f left join partners_v2 c on c.id = f.customer_id
     where f.deleted_at is null and (p_ids is null or f.id::text = any(p_ids))
   $$;
   ```
   - `ref_type`: `asset` (เปิดการ์ดในคลัง — ref_id ต้องเป็น assets.id) · `album` · `content_album` · `post` · `link` (ไปตาม `link` · ขึ้น `https://` = แท็บใหม่)
   - ถ้าไฟล์ของแหล่งนั้นเป็นแถวใน `assets` อยู่แล้ว (เช่น `source='customer'`) **ไม่ต้องเขียนตัวเติมใหม่** — ตัวเติม `assets` จับให้เอง โดย kind = ค่า `source` · แค่เพิ่ม kind ในข้อ 3 (และถ้าต้องจำกัดสิทธิ์ ให้แก้ `asset_search_docs_assets` ใส่ `perm_key` ตาม source)
2. ลงทะเบียน: `insert into asset_search_sources(src, doc_fn, label) values ('customer_files', 'asset_search_docs_customer_files', 'ไฟล์ลูกค้า');`
3. trigger ที่ตารางต้นทาง: `perform asset_search_touch('customer_files', array[coalesce(new.id, old.id)::text]);` (after insert/update/delete · for each row)
4. เติมครั้งแรก: `select asset_search_refresh('customer_files');`
5. `lib/asset-search.ts`: เพิ่ม/แก้แถว kind (ลบ `soon: true` ของ customer / supabase เมื่อมีข้อมูลจริง)

## สิทธิ์
- ต้องมี `assets.view` ถึงค้นได้ (API · ช่องค้นหารวม · Claude)
- แถวที่มี `perm_key` เห็นเฉพาะคนที่ `can(perm_key)` — ตัวค้นส่งรายการสิทธิ์ของผู้ใช้เข้า `asset_search_query`
- ตาราง/ฟังก์ชันเปิด RLS deny-all + revoke จาก anon/authenticated · เข้าผ่าน API ที่ตรวจสิทธิ์เท่านั้น

## ข้อจำกัด
- จัดอันดับละเอียดเฉพาะ 300 ผลแรกของกลุ่ม · หน้าลึกกว่านั้นเรียงหยาบ (รหัสตรง → ขึ้นต้น → ใหม่สุด)
- ไม่อ่านเนื้อในไฟล์ (PDF/AI) — ค้นจากชื่อ คำอธิบาย path แท็ก รหัส แคปชั่น
- ไฟล์ Supabase / ไฟล์ลูกค้า LINE ยังไม่มีในดัชนี (รอรอบ 3 / รอบ 6 เสียบตามหัวข้อข้างบน)
