-- สเปก 7.2 — ช่องที่ขาดของหนี้ 3 ตาราง (เจ้าของอนุญาต 2026-12-08) · เพิ่มคอลัมน์อย่างเดียว ไม่แตะข้อมูลเดิม
alter table public.loan_contracts
  add column if not exists collateral text,
  add column if not exists guarantor text,
  add column if not exists prepayment_fee_note text,
  add column if not exists lender_contact text,
  add column if not exists disbursed_date date,
  add column if not exists extension_history text,
  add column if not exists vehicle_plate text;

alter table public.od_facilities
  add column if not exists interest_charge_day smallint check (interest_charge_day between 1 and 31),
  add column if not exists renewal_fee numeric,
  add column if not exists collateral text,
  add column if not exists guarantor text;

alter table public.debt_cards
  add column if not exists statement_day smallint check (statement_day between 1 and 31),
  add column if not exists annual_fee numeric,
  add column if not exists installment_plans text,
  add column if not exists cash_plus_contract_count integer,
  add column if not exists cash_plus_contract_amount numeric;

-- ลงทะเบียนในทะเบียน field กลาง → โผล่ในฟอร์มหมวด "กรอกทีหลังได้" (ปิดไว้ก่อน) · ไม่โชว์ในตารางจนกว่าจะเปิดเอง
with f(module_key, field_key, label, label_en, ui, dtype, ord, help) as (values
  ('loan-contracts','disbursed_date','วันรับเงิน','Disbursed date','date','date',1001,'วันที่เงินกู้เข้าบัญชีจริง'),
  ('loan-contracts','collateral','หลักประกัน','Collateral','textarea','text',1002,'เช่น โฉนดที่ดิน / ทะเบียนรถ / เงินฝาก'),
  ('loan-contracts','guarantor','ผู้ค้ำประกัน','Guarantor','text','text',1003,null),
  ('loan-contracts','prepayment_fee_note','ค่าปิดบัญชีก่อนกำหนด','Prepayment fee','text','text',1004,'เช่น 3% ของยอดคงเหลือ ภายใน 3 ปีแรก'),
  ('loan-contracts','lender_contact','เบอร์/ผู้ติดต่อ','Lender contact','text','text',1005,'ชื่อเจ้าหน้าที่ + เบอร์โทร'),
  ('loan-contracts','vehicle_plate','ทะเบียนรถ','Vehicle plate','text','text',1006,'สำหรับสินเชื่อรถ / จำนำทะเบียน'),
  ('loan-contracts','extension_history','ประวัติขอขยาย/พักชำระ','Extension history','textarea','text',1007,'จดวันที่ขอ · ผลที่ได้'),
  ('od-facilities','interest_charge_day','วันตัดดอก (วันที่ของเดือน)','Interest charge day','number','smallint',1001,'1-31'),
  ('od-facilities','renewal_fee','ค่าต่ออายุวงเงิน','Renewal fee','currency','numeric',1002,null),
  ('od-facilities','collateral','หลักประกัน','Collateral','textarea','text',1003,null),
  ('od-facilities','guarantor','ผู้ค้ำประกัน','Guarantor','text','text',1004,null),
  ('debt-cards','statement_day','วันตัดรอบ (วันที่ของเดือน)','Statement day','number','smallint',1001,'1-31'),
  ('debt-cards','annual_fee','ค่าธรรมเนียมรายปี','Annual fee','currency','numeric',1002,null),
  ('debt-cards','installment_plans','รายการผ่อน 0%','0% installment plans','textarea','text',1003,'1 บรรทัด/รายการ เช่น ทีวี 2,000×10 เหลือ 4 งวด'),
  ('debt-cards','cash_plus_contract_count','จำนวนสัญญา Cash Plus','Cash Plus contracts','number','integer',1004,null),
  ('debt-cards','cash_plus_contract_amount','ยอดสัญญา Cash Plus รวม','Cash Plus amount','currency','numeric',1005,null)
)
insert into public.erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
  is_visible, is_required, is_editable, is_filterable, is_sortable, show_in_form, form_column_span, display_order, help_text, is_active)
select m.id, f.field_key, f.field_key, f.label, f.label_en, f.ui, f.dtype, 'physical', 'กรอกทีหลังได้',
  false, false, true, false, false, true, case when f.ui = 'textarea' then 2 else 1 end, f.ord, f.help, true
from f join public.erp_modules m on m.module_key = f.module_key
where not exists (select 1 from public.erp_module_fields x where x.module_id = m.id and x.field_key = f.field_key);
