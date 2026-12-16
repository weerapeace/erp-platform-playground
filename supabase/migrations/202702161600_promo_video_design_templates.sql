-- สตูดิโอวิดีโอโปรโมท — เทมเพลตตามบอร์ดออกแบบ (2026-12-16 · เจ้าของเลือกข้อ 1-7, 9)
--   ตัววาดอยู่ใน lib/promo-video/template-engines.ts · ใส่แถวหลังโค้ดขึ้นเว็บจริงแล้วเท่านั้น
--   unbox / slide เปลี่ยนแค่หน้าตา (ตัววาดเดิม key เดิม) → อัปเดตชื่อ/คำอธิบายให้ตรงบอร์ด
--   campaign = ปุ่มสร้างชุดหลายฉาก · camp_open / camp_item / camp_close = ฉากย่อยของชุด (ใช้เดี่ยวได้)

UPDATE public.erp_promo_video_templates SET
  description = 'กล่องของขวัญเปิด สินค้าโผล่ทีละชิ้นแบบสติกเกอร์ขอบขาว แล้วปิดด้วยข้อความ + ชื่อแบรนด์',
  description_en = 'A gift box opens, products pop one at a time as white-border stickers, then a closing line + brand',
  updated_at = now()
WHERE key = 'unbox';
UPDATE public.erp_promo_video_templates SET
  name = 'สไลด์เลื่อนไปเรื่อย ๆ', name_en = 'Conveyor slide',
  description = 'การ์ดรูปแนวตั้งเรียงยาว เลื่อนผ่านจอแบบสายพาน + แถบหัวข้อคอลเลกชัน',
  description_en = 'Tall photo cards in a long row scroll across like a conveyor belt + a collection title bar',
  updated_at = now()
WHERE key = 'slide';

INSERT INTO public.erp_promo_video_templates (key, engine, name, name_en, description, description_en, is_system, sort_order)
VALUES
  ('price',      'price',      'ราคาเด้ง / ลดราคา',     'Price drop',              'สินค้าลอยกลางจอ ราคาเดิมขีดฆ่า ป้ายราคาใหม่หล่นลงมาเด้ง', 'Product floats, old price struck through, the new price tag drops and bounces', true, 4),
  ('hero',       'hero',       'สินค้าลอย + ของตกแต่ง',  'Hero + decorations',      'สินค้าตัดพื้นอยู่กลาง ของตกแต่งป๊อปรอบ ๆ',               'A cut-out product in the middle with decorations popping around it',            true, 5),
  ('kb',         'kb',         'ซูมช้า + ข้อความลอย',    'Slow zoom + text',        'รูปเดียวเต็มจอซูมช้า จุดเด่น 3 บรรทัดขึ้นทีละบรรทัด',       'One full-screen photo zooms slowly while 3 highlight lines rise one by one',    true, 6),
  ('ba',         'ba',         'ก่อน-หลัง',              'Before / after',          'แถบปัดเปิดจากรูปก่อน (ชิ้นที่ 1) ไปรูปหลัง (ชิ้นที่ 2)',     'A wipe bar reveals the after photo (product 2) over the before photo (product 1)', true, 7),
  ('campaign',   'campaign',   'แคมเปญหลายฉาก',          'Multi-scene campaign',    'กดเดียวได้ชุดฉาก: เปิดเทศกาล → แกะกล่อง → ฉากละสินค้า → ปิดรวมสินค้า', 'One click builds a scene set: festival opening → unbox → one scene per product → closing', true, 8),
  ('camp_open',  'camp_open',  'ฉากเปิดเทศกาล',          'Festival opening',        'วันที่ในวงกลม ชื่อเทศกาล + หัวข้อ กล่องของขวัญหล่นลงมา',      'Date badge, festival name + headline, a gift box drops in',                     true, 9),
  ('camp_item',  'camp_item',  'ฉากสินค้า + ส่วนลด',     'Product + discount',      'ส่วนลด % ตัวโต สินค้าเอียง ชื่อสินค้า',                    'Big discount %, a tilted product and its name',                                 true, 10),
  ('camp_close', 'camp_close', 'ฉากปิดรวมสินค้า',        'Closing with all products', 'เลขเทศกาลตัวโต ชื่อแบรนด์ สินค้ารวมสูงสุด 6 ชิ้น',          'Big festival number, brand name and up to 6 products',                         true, 11)
ON CONFLICT (key) DO NOTHING;
