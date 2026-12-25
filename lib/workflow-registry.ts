/**
 * 🗺️ ทะเบียน workflow กลาง — "เส้นทางงานแต่ละเรื่อง กติกาอยู่ไฟล์ไหน แตะตารางไหน"
 *
 * เจ้าของสั่ง 2026-11-02: ก่อนแก้ workflow ต้องเช็กก่อนว่ามีระบบไหนใช้อยู่บ้าง
 *   → ก่อนแก้ ให้รัน  npm run where-used -- <key หรือชื่อไฟล์>  (scripts/where-used.mjs อ่านไฟล์นี้)
 *     แล้วแนบรายการ "หน้าไหนกระทบ" เป็นภาษาคนในแผนให้เจ้าของดูก่อน
 *
 * ไฟล์นี้เก็บแค่ "ของที่คนต้องบอก" (กติกาอยู่ไหน · ตารางไหน · ยังไม่เป็นของกลางตรงไหน)
 * ส่วน "ใครใช้บ้าง" ห้ามจดมือ — สคริปต์ไล่หาจากโค้ดจริงทุกครั้ง จะได้ไม่ตกหล่น/ไม่ล้าสมัย
 *
 * คู่กับทะเบียนกติกาธุรกิจภาษาคน (หน้า /master/logic · ตาราง erp_logic_registry) ผ่าน logicIds
 * เพิ่ม workflow ใหม่ / ย้ายกติกาไปไฟล์ใหม่ → แก้ที่ไฟล์นี้ที่เดียว (เทสต์เช็กว่าไฟล์ที่อ้างมีอยู่จริง)
 * ⚠️ ไฟล์นี้ต้อง pure (ไม่ import อะไร) — สคริปต์ Node อ่านตรง และหน้าเว็บใช้ได้
 */

export type WorkflowDef = {
  /** รหัสสั้น ใช้กับคำสั่ง where-used */
  key: string;
  /** ชื่อภาษาคน */
  label: string;
  /** เส้นทางสถานะแบบย่อ */
  flow: string;
  /** ไฟล์กติกากลาง (ของกลาง) — แก้กติกาที่นี่ */
  ruleFiles: string[];
  /** ประตูเปลี่ยนสถานะ (API ที่บันทึกสถานะจริง) */
  gates: string[];
  /** ตารางในฐานข้อมูลของ workflow นี้ */
  tables: string[];
  /** คอลัมน์/คำที่ถ้าไฟล์อื่นอ่านเอง = อาจคิดกติกาเอง (regex) */
  signals: string[];
  /** workflow อื่นที่ใช้ผลของ workflow นี้ → แก้ตัวนี้ ตัวนั้นกระทบด้วย */
  feeds?: string[];
  /** รหัสกติกาธุรกิจใน /master/logic */
  logicIds?: string[];
  /** จุดที่ยังไม่เป็นของกลาง (ภาษาคน) — งานค้างที่ควรเก็บ */
  gaps?: string[];
};

export const WORKFLOWS: WorkflowDef[] = [
  {
    key: "mo-production",
    label: "การผลิต (ใบสั่งผลิต)",
    flow: "เปิดใบ → เตรียม/ตัด → จ่ายงาน → ช่างส่งงาน → QC → ปิดใบ / ยกเลิก",
    ruleFiles: ["lib/mo-status.ts", "lib/mo-workflow.ts", "lib/mo-skip.ts", "lib/mo-dispatch.ts", "lib/mo-issues.ts"],
    gates: ["app/api/mo/[id]/status/route.ts", "app/api/mo/work-orders/route.ts", "app/api/mo/work-orders/[id]/route.ts", "app/api/mo/submissions/route.ts", "app/api/mo/issues-board/route.ts"],
    tables: ["manufacturing_orders", "mo_work_orders"],
    signals: ["received_qty", "dispatch_date", "skipped_stages"],
    feeds: ["mo-materials", "piecework"],
    logicIds: ["LOG-WF-0001", "LOG-JOB-0001", "LOG-JOB-0004"],
    gaps: [
      "สถานะ MO ใน DB เป็น draft ทุกใบที่เปิดอยู่ — \"จ่ายงานแล้ว / จ่ายครบ / ส่งครบ\" ต้องถาม lib/mo-status moProgress (ใบเดียว) หรือ lib/mo-dispatch (หลายใบจาก DB) ห้ามดูจาก status",
      "สถานะใบจ่ายงานรายใบ (done / partial_return) ยังคิดสูตรเดียวกันอยู่ 3 ที่: /api/mo/submissions · /api/mo/work-orders/[id] · lib/mo-qty-reduce",
    ],
  },
  {
    key: "mo-materials",
    label: "วัตถุดิบของใบสั่งผลิต",
    flow: "ต้องซื้อ → ขอซื้อแล้ว → สั่งซื้อแล้ว (มี PO) → รับของแล้ว (บางส่วน) → ปิดงาน · ทางลัด: มีของแล้ว (กดเอง/สต๊อก) → ปิดงานเมื่อจ่ายงาน",
    ruleFiles: ["lib/mo-material-status.ts", "lib/mo-material-stage.ts", "lib/pr-line-code.ts", "lib/mo-group-materials.ts", "lib/mo-usage.ts"],
    gates: ["app/api/mo/material/route.ts", "app/api/mo/material-line/route.ts", "app/api/mo/material-allocations/route.ts", "app/api/mo/[id]/mark-ready/route.ts", "app/api/mo/[id]/usage/route.ts"],
    tables: ["mo_material_summary", "mo_material_allocations", "mo_material_usage"],
    signals: ["to_purchase_qty", "source_mo_nos"],
    logicIds: ["LOG-MFG-0002", "LOG-JOB-0005", "LOG-PR-0001"],
  },
  {
    key: "piecework",
    label: "จ่ายงานเหมา / ค่าแรงชิ้นงาน",
    flow: "จ่ายงานเหมา (แท็บจ่ายงาน ทีละใบ/ตามสี · หรือพนักงานสแกนเองที่จุดจ่ายงาน ใบงาน→บาร์โค้ดงาน→บัตร→จำนวน หรือ ป้าย QR ชุดพร้อมเบิก PWB-→แตะบัตร = เบิกเลย (หัวหน้าเบิกแทนลูกทีมได้ · ปัดตก = ชุดกลับมารอเบิก) → รอหัวหน้ายืนยัน · ราคาจาก BOM เท่านั้น ไม่มี = รอใส่ราคา) → รับคืนชิ้นงาน → มีราคาแล้ว → คิดค่าเหมา",
    ruleFiles: ["lib/piecework-dispatch.ts", "lib/piecework-scan.ts", "lib/piecework-bundle.ts", "lib/piecework-station-server.ts"],
    gates: ["app/api/mo/piecework/route.ts", "app/api/mo/piecework/batch/route.ts", "app/api/station/route.ts", "app/api/mo/piecework/bundles/route.ts", "app/api/mo/labor-summary/route.ts"],
    tables: ["mo_piecework", "bom_piecework_lines", "erp_dispatch_stations", "piecework_job_sets", "piecework_bundles", "employee_cards"],
    signals: ["done_qty", "status:awaiting_confirm", "needs_rate"],
    logicIds: ["LOG-LABOR-0001"],
  },
  {
    key: "work-log",
    label: "ใบจดผลงาน (วัดผลพนักงานผลิต)",
    flow: "พิมพ์ใบจดตามใบงาน → หัวหน้าจด → ถ่ายรูป → AI อ่าน → ตรวจ/แก้ → ยืนยัน = บันทึกผลงานรายบรรทัด",
    ruleFiles: ["lib/work-log-read.ts", "lib/work-log-sheet.ts"],
    gates: ["app/api/work-logs/[id]/route.ts"],
    tables: ["work_log_sheets", "work_log_entries"],
    signals: ["status", "line_key"],
    logicIds: [],
  },
  {
    key: "qc-warehouse",
    label: "โกดัง QC + สต็อกสินค้าสำเร็จ",
    flow: "ช่างส่งงาน → รับเข้า QC (ดี +คลังสินค้าสำเร็จ / เสีย +คลังของเสีย) → ส่งออกจากชั้น (ไม่แตะสต็อก) → ใบขายกดจัดส่งแล้ว = ตัดของออกจากคลัง · ย้อนส่งออก / ดึงกลับ / คืนงานให้ช่าง",
    ruleFiles: ["lib/qc-ship.ts"],
    gates: ["app/api/qc-warehouse/items/route.ts"],
    tables: ["qc_warehouse_items", "qc_shelves", "erp_playground_stock_movements"],
    signals: ["qc_pulled_qty"],
    feeds: ["mo-production"],
    gaps: [
      "สต็อกลงเฉพาะของที่รับเข้าหลังต่อกลับ 2026-11-02 (จดใน audit qc.stock_in ต่อแถว) — ของเก่าบนชั้นไม่แตะสต็อก",
      "ตัดสต็อกตอนขาย = ใบขายกดจัดส่งแล้วที่เดียว (เจ้าของเลือก 2026-11-02) — ใบขายเก่าที่ยืนยันก่อน 2 พ.ย. ยังจองของค้าง กดจัดส่งจะตัดคลังจนติดลบ (หน้าใบขายเตือนก่อนกด)",
    ],
  },
  {
    key: "purchasing",
    label: "จัดซื้อ (ขอซื้อ → สั่งซื้อ → รับของ)",
    flow: "ขอซื้อ → อนุมัติ / ไม่อนุมัติ → ออก PO = สั่งแล้ว (ใบร่างเก่ากด \"สั่งกับร้านแล้ว\") → รับของ (ครบ / บางส่วน / ปิดยอด) → ใบสำคัญรับ · จ่ายเงิน: ยังไม่จ่าย / ลงบิลรอโอน / ค้างจ่าย (เครดิต) / จ่ายแล้ว",
    ruleFiles: ["lib/po-status.ts", "lib/po-pay-state.ts", "lib/po-total.ts", "lib/po-line-price.ts", "lib/po-manual.ts", "lib/pr-cart.ts", "lib/purchase-voucher-server.ts", "lib/seller-bill.ts", "lib/seller-bill-match.ts", "lib/seller-bill-intake.ts", "lib/seller-bill-shop.ts", "lib/china-bill-voucher.ts", "components/receive-line-modal/index.tsx", "lib/pr-progress.ts", "lib/po-currency.ts", "lib/po-eta.ts", "lib/china-bill-voucher-plan.ts", "lib/voucher-revision.ts", "lib/voucher-writeback.ts", "lib/seller-bill-summary.ts", "lib/voucher-merge-plan.ts", "lib/delivery-bill-share.ts", "lib/voucher-ship-zero.ts"],
    gates: [
      "app/api/purchasing/pr-approve/route.ts", "app/api/purchasing/pr-delete/route.ts", "app/api/purchasing/create-po/route.ts",
      "app/api/purchasing/receive/route.ts", "app/api/purchasing/cancel-line/route.ts", "app/api/purchasing/po-edit/route.ts", "app/api/purchasing/po-edit/run.ts",
      "app/api/purchasing/po-currency/route.ts",
      "app/api/purchasing/vouchers/[id]/confirm/route.ts", "app/api/purchasing/vouchers/[id]/void/route.ts", "app/api/purchasing/vouchers/[id]/revise/route.ts",
      "app/api/purchasing/vouchers/merge/route.ts", "app/api/purchasing/vouchers/[id]/split/route.ts",
    ],
    tables: ["purchase_requests_v2", "purchase_orders_v2", "purchase_order_lines_v2", "goods_receipts_v2", "goods_receipt_lines_v2"],
    signals: ["line_closed"],
    feeds: ["mo-materials"],
    logicIds: ["LOG-PUR-0001", "LOG-REC-0001", "LOG-PR-0001"],
    gaps: [
      "สถานะใบขอซื้อยังไม่มีไฟล์กติกากลาง — pr-approve / create-po / lib/order-capture เปลี่ยนสถานะเอง (ส่วน \"ไปถึงไหนแล้ว\" ใช้ lib/pr-progress แล้ว แต่ยังใช้แค่ประวัติการขอซื้อ)",
      "สถานะใบสั่งซื้อ: ค่าคงที่อยู่ lib/po-status แล้ว แต่หน้ารับของ (receive) ยังตั้ง partial/received/confirmed เอง · แดชบอร์ด/รายงานรายเดือนยังเช็ก \"draft\" ตรง ๆ",
    ],
  },
  {
    key: "quotation",
    label: "ใบเสนอราคา",
    flow: "ร่าง → ส่งแล้ว → ตอบรับ → แปลงแล้ว (ดึงเข้าใบสั่งขาย หรือ แปลงเป็นใบขายตรง) · ปฏิเสธ / หมดอายุ / ยกเลิก · ยกเลิกใบสั่งขาย = กลับ \"ตอบรับแล้ว\"",
    ruleFiles: ["lib/quote-convert.ts", "lib/quote-pull.ts", "lib/design-sheet-quotations.ts", "lib/quote-status.ts", "lib/doc-print-lock.ts"],
    gates: ["app/api/quotations/[id]/transition/route.ts", "app/api/quotations/run.ts", "app/api/quotations/[id]/convert/route.ts", "app/api/so-orders/route.ts", "app/api/so-orders/[id]/route.ts", "app/api/design-sheets/[id]/quotations/route.ts"],
    tables: ["erp_playground_quotations", "erp_playground_quote_lines", "design_sheet_quotations"],
    signals: ["converted_so_id", "quote_id"],
    feeds: ["so-order", "sales-order"],
    gaps: [
      "สถานะปกติ (ส่ง/ตอบรับ/ปฏิเสธ/ยกเลิก) อยู่ในตาราง erp_workflow_transitions + RPC erp_playground_quote_transition (ฐานข้อมูล) — \"แปลงแล้ว\" ทั้ง 2 ทางไม่อยู่ในตารางนั้น (RPC erp_playground_quote_to_so · lib/quote-convert)",
    ],
  },
  {
    key: "sales-order",
    label: "ใบขาย (SO)",
    flow: "ร่าง → ยืนยัน → กำลังผลิต → พร้อมส่ง → ส่งแล้ว → สำเร็จ / ยกเลิก",
    ruleFiles: ["lib/so-status.ts"],
    gates: [],
    tables: ["erp_playground_sales_orders"],
    signals: [],
    logicIds: ["LOG-SALES-0001", "LOG-SALES-0006"],
    gaps: ["มีแค่ป้าย/สีสถานะเป็นของกลาง — ยังไม่มีกติกา \"เปลี่ยนจากสถานะไหนไปไหนได้\""],
  },
  {
    key: "so-order",
    label: "ใบสั่งขาย (ออเดอร์ลูกค้า) + ชุด",
    flow: "ลงออเดอร์ (จัดชุด) → เปิดใบสั่งผลิต (เข้าชุดเอง) → กำลังผลิต → ทำเสร็จ → ส่งแล้ว (ออกใบขายได้) / ยกเลิก",
    ruleFiles: ["lib/so-order-status.ts", "lib/doc-print-lock.ts", "lib/so-delivery-rounds.ts", "app/api/so-orders/open-mo.ts", "lib/so-order-stage.ts", "lib/mo-so-rule.ts", "app/api/mo/so-link.ts", "app/api/so-orders/ship-lines.ts", "app/api/so-orders/tidy/plan.ts", "lib/mo-so-match.ts"],
    gates: ["app/api/so-orders/route.ts", "app/api/so-orders/[id]/route.ts", "app/api/mo/route.ts", "app/api/so-orders/bill/route.ts", "app/api/so-orders/link-bill/route.ts", "app/api/so-orders/tidy/route.ts", "app/api/mo/so-match/route.ts"],
    tables: ["so_orders", "so_order_lines", "mo_groups", "so_delivery_rounds", "so_delivery_round_lines"],
    signals: ["mo_group_id", "mo_opened_at", "merged_into_id", "merged_from_order_id"],
    feeds: ["mo-production", "sales-order"],
  },
  {
    key: "portal-order",
    label: "ลูกค้าสั่งของผ่านพอร์ทัลไลน์",
    flow: "ลูกค้าเลือกเดือน + สินค้า → รอพนักงานยืนยัน (ลูกค้าแก้/ยกเลิก/ย้อนได้) → ยืนยัน = สร้างใบสั่งขาย (+ เปิดใบสั่งผลิต) / ไม่รับ (มีเหตุผล) · ย้อนเป็นรอยืนยันได้",
    ruleFiles: ["lib/customer-portal/order-rules.ts", "lib/customer-portal/order-staff.ts"],
    gates: ["lib/customer-portal/order-server.ts", "app/api/portal-orders/route.ts"],
    tables: ["portal_orders", "portal_order_lines", "customer_products"],
    signals: ["portal_order"],
    feeds: ["so-order"],
  },
  {
    key: "website-order",
    label: "ออเดอร์เว็บร้าน",
    flow: "รอดำเนินการ → กำลังเตรียม → ส่งแล้ว → สำเร็จ / ยกเลิก (+ สถานะจ่ายเงินแยก: ยังไม่จ่าย → จ่ายแล้ว → คืนเงิน)",
    ruleFiles: ["lib/website-order-status.ts"],
    gates: ["app/api/website/orders/route.ts"],
    tables: ["store_orders", "store_order_items"],
    signals: ["payment_status"],
    logicIds: ["LOG-MKT-0002", "LOG-MKT-0004"],
  },
  {
    key: "platform-order",
    label: "ออเดอร์จากแพลตฟอร์ม (ศูนย์ออเดอร์ออนไลน์ Shopee/Lazada/…)",
    flow: "ต้องจัดส่ง → ยืนยัน (ตัดสต๊อก) → แพ็กแล้ว → ส่งแล้ว / ยกเลิก (คืนสต๊อก) · ออเดอร์จากเมล = ยอดขายส่งแล้ว ดูอย่างเดียว · ออเดอร์ TikTok / Shopee (API) = สถานะตามร้าน ดูอย่างเดียว (tiktokToInternal / shopeeToInternal · Shopee ทับใบจากเมลเลขเดียวกัน — เจ้าของเลือก 2026-11-14) · 2026-11-20: Lazada (lazada_api · lazadaToInternal · ทับใบจากเมลเหมือน Shopee) · LINE SHOPPING (line_shopping_api) · ออเดอร์เว็บไซต์ (webshop · ส่งต่อจาก store_orders) = สถานะตามร้าน ดึงอัตโนมัติทุก 15 นาที · หน้าสถานะดึงออเดอร์ /master/platform-orders/pull-status · ใบกำกับภาษีออกผ่านใบขาย (ไม่ตัดสต๊อกซ้ำ) · จัดส่ง SHIPPOP (ช่องทางของเรา): จองแล้ว → แพ็กแล้ว · ขนส่งรับ/ส่งถึง → ส่งแล้ว · 2026-11-30 พร้อมส่ง (นัดส่งกับร้าน · Shopee ก่อน): รอนัดส่ง (READY_TO_SHIP) → ยืนยัน → นัดแล้ว (PROCESSED · แพ็กแล้ว) → พิมพ์ใบปะหน้าจริง · ย้อนจากระบบไม่ได้ · ไม่ตัดสต๊อก · ออเดอร์จากเมลห้าม (lib/ship-arrange)",
    ruleFiles: ["lib/platform-order-status.ts", "lib/order-shipping.ts", "lib/order-pull-health.ts", "lib/lazada-orders.ts", "lib/line-shopping-orders.ts", "lib/ship-arrange.ts"],
    gates: ["app/api/platform-orders/route.ts", "app/api/platform-orders/arrange/route.ts", "app/api/platform-orders/invoice/route.ts", "app/api/platform-orders/ship/route.ts", "app/api/lazada/sync-orders/route.ts", "app/api/lazada/orders-sync.ts", "app/api/line-shopping/orders-sync.ts", "lib/webshop-order-mirror.ts", "app/api/platform-orders/pull-runner.ts", "app/api/platform-orders/pull/route.ts", "app/api/tiktok-shop/sync-orders/route.ts", "app/api/cron/tiktok-orders/route.ts", "app/api/shopee/sync-orders/route.ts", "app/api/shopee/orders-sync.ts", "app/api/platform-orders/import/route.ts"],
    tables: ["platform_orders", "platform_order_items", "shipping_profiles"],
    signals: ["stock_deducted", "platform_status", "ship_by_at", "shipping"],
    feeds: ["sales-order"],
    gaps: [
      "LINE SHOPPING: ตัวแปลง (lib/line-shopping-orders) ยังไม่เคยเจอข้อมูลจริง — รอบแรกที่มีออเดอร์จด shape ใน audit ให้ตรวจ",
      "ระบบอ่านออเดอร์จากเมล (lib/platform-email/server.ts) ตั้งสถานะ new/cancelled เอง",
      "แผนที่การไหลของงาน (/master/flow-map) ยังไม่มีกล่องออเดอร์ออนไลน์",
    ],
  },
  {
    key: "creative-task",
    label: "งานครีเอทีฟ / งานย่อย + อนุมัติผลงาน",
    flow: "ตั้งค่าได้ในระบบ (ตาราง erp_creative_statuses + เส้นทาง · หน้า /tasks/settings?tab=status) · อนุมัติ / ตีกลับ / แก้ ต้องมีสิทธิ์ tasks.approve · เงื่อนไขก่อนเข้าสถานะ (ความพร้อมสินค้า/คอนเทนต์ · เตือนหรือห้าม · ui_config task_status_gates) เช็กฝั่งเว็บที่ applyTaskTransition · กฎอัตโนมัติ: ความพร้อมสินค้าครบ (ไม่นับลงร้าน) → รอคิว/กำลังทำ ย้ายไปรอตรวจเอง (ไปข้างหน้าอย่างเดียว · สวิตช์ ui_config task_auto_review · เช็กตอนบันทึก Parent/SKU + ทุกวัน 09:00) · ผังสถานะ + กฎแจ้งเตือน/อัตโนมัติของงาน = ป๊อป “ตั้งค่า Workflow” หน้า /tasks (ระบบกฎเดียวกับฝ่ายผลิต · กฎ “เปลี่ยนสถานะใบนี้” ผ่านด่าน updateCreativeTask ในนามคนตั้งกฎ ย้อนกลับได้)",
    ruleFiles: ["lib/creative-statuses-server.ts", "lib/creative-status-colors.ts", "lib/approval-token.ts", "lib/task-status-gates.ts", "app/tasks/task-actions.ts", "app/tasks/status-gate-check.tsx", "lib/task-auto-review.ts", "lib/task-auto-review-server.ts", "lib/task-progress-stage-server.ts", "lib/task-review-flow.ts", "lib/task-workflow.ts"],
    gates: [],
    tables: ["erp_creative_statuses", "erp_creative_status_transitions"],
    signals: [],
  },
  {
    key: "china-bill",
    label: "บิลจีน (แอปโอนเงินจีน) — สถานะ + ชั้นเรท",
    flow: "รอโอน → โอนแล้วบางส่วน → โอนครบแล้ว (ยอดที่จ่ายแล้ว = มากสุดของ ยอดตัดโอนจากหน้าโอนเข้าจีน (paid_rmb) กับ สลิปจ่ายร้าน · status โอนแล้ว = ครบ) · ยกเลิก · ชั้นเรท R1–R4 นับเป็นหยวน · ผูกใบสั่งซื้อ (china_bill_po_links): ผูก = PO ลงบิลแล้ว รอโอน → บิลโอนครบ + ปิดยอดใบ = PO จ่ายแล้ว (DB trigger china_pay_sync_po) · ยกเลิก/ลบบิล = PO กลับยังไม่จ่าย",
    ruleFiles: ["lib/china-pay.ts", "lib/china-bill-po.ts", "lib/china-bill-po-server.ts"],
    gates: ["app/api/china-pay/bill-pos/route.ts"],
    tables: ["china_bills", "daily_rates", "china_bill_po_links"],
    signals: [],
    gaps: ["หน้าโอนเข้าจีน (TransferPage ใน app/app/china-pay/page.tsx) ยังคิดยอดค้างต่อบิลเองจาก paid_rmb และเขียน status เอง — ยังไม่เรียก lib/china-pay", "Dashboard ของแอปนับบิลรอโอนจาก status ดิบผ่าน API (ผลตรงกับสูตรกลางตอนนี้ แต่ไม่ได้เรียกสูตรกลาง)"],
  },
  {
    key: "content-album",
    label: "อัลบั้ม Contents (คลังไฟล์ › Contents) — สถานะคิดจากโพสต์ที่ผูก",
    flow: "รอจัดการ → รอหา Caption → รอลง Social → ลงแล้ว (ไม่เก็บสถานะ คิดสดจากโพสต์ที่ album_id ชี้มา + แพลตฟอร์มที่ตั้งใจลง · ใช้ความพร้อมโพสต์ของปฏิทิน) · ปิดอัลบั้มเอง = ปิดแล้ว · ก่อนถ่าย = รายการที่อยากได้ (phase wish: รอหาคนถ่าย → นัดถ่ายแล้ว คิดจากคนถ่าย) → กด \"แปลงเป็นอัลบั้ม\" (phase album)",
    ruleFiles: ["lib/content-album-status.ts", "lib/content-readiness.ts"],
    gates: [],
    tables: ["content_albums", "erp_creative_content"],
    signals: [],
  },
  {
    key: "pattern-ticket",
    label: "ตั๋วงานช่าง Pattern",
    flow: "รอรับงาน → (รับงาน) กำลังทำ → ส่งงาน → รออนุมัติ → อนุมัติ = เสร็จแล้ว · รอรับงาน → ส่งงานเลย → รออนุมัติ · รออนุมัติ → ส่งกลับแก้ → (กำลังทำ / รออนุมัติ) · ถอนการส่ง → กำลังทำ · ผู้จัดการย้อนการอนุมัติ / เปิดงานใหม่ได้ · ยกเลิกได้ก่อนเสร็จ",
    ruleFiles: ["lib/pattern-tickets.ts"],
    gates: ["app/api/pattern-tickets/[id]/route.ts", "app/api/pattern-tickets/route.ts", "app/api/pattern-tickets/types/route.ts", "app/api/pattern-tickets/[id]/design-sheets/[sheetId]/route.ts", "app/api/pattern-tickets/[id]/parent-sku/route.ts"],
    tables: ["pattern_tickets", "pattern_ticket_types"],
    signals: ["pattern_tickets"],
    gaps: ["ยังไม่แจ้งเตือนช่างเมื่อมีตั๋วใหม่ (ส่งงาน/อนุมัติ/ส่งกลับแก้ แจ้งกระดิ่งแล้ว 2026-11-20)"],
  },
  {
    key: "order-instruction",
    label: "คำสั่งพิเศษออเดอร์ (ห่อ/การ์ด/สลักชื่อ) + รายการรอของ",
    flow: "ยังไม่ทำ → เสร็จ (ย้อนกลับได้) · ติ๊กครบที่หน้าแพ็ค = เสร็จเอง และแพ็คไม่ได้จนกว่าจะเสร็จ (lib/packing-special) · ผูกออเดอร์ในศูนย์ออเดอร์ด้วยเลขออเดอร์ (อ่านอย่างเดียว ไม่เปลี่ยนสถานะออเดอร์) · หน้าแพ็กของโชว์คำสั่งที่ยังไม่ทำตอนสแกน · รายการรอของ: ยังไม่แจ้ง → แจ้งลูกค้าแล้ว · is_trial = ข้อมูลทดลอง (ล้างลงถังขยะทีเดียว ย้อนได้) · ย้ายจากแอปเก่า order-instruction-manager (2026-11-24 ช่วงทดลอง ยังไม่ย้ายข้อมูลจริง)",
    ruleFiles: ["lib/order-ops.ts", "lib/order-ops-server.ts", "lib/packing-special.ts", "lib/packing-special-server.ts"],
    gates: ["app/api/order-ops/route.ts", "app/api/packing/route.ts"],
    tables: ["order_instructions", "order_waitlist", "order_ops_options"],
    signals: [],
    gaps: ["ยังไม่ได้ย้ายข้อมูลเก่า 1,576 ออเดอร์ + รอของ 37 (รอเจ้าของสั่งหลังทดลอง)", "แจ้งลูกค้าทาง LINE ยังรอไลน์บริษัทใช้งานจริง"],
  },
  {
    key: "order-swap",
    label: "เปลี่ยนสินค้าในออเดอร์ (สินค้าที่ส่งจริง)",
    flow: "ยังไม่ส่ง = คำสั่งพิเศษ \"เปลี่ยนสินค้า\" → หน้าแพ็คให้หยิบตัวใหม่ ตัดสต๊อกตัวใหม่แทนตัวเดิม · ส่งแล้ว = งานซ่อม/คืนที่มีสินค้าตัวใหม่ → ตัวเดิมตัดตามปกติ + ตัวใหม่ตัดอีก 1 ครั้งเมื่อส่งรอบใหม่ · ของคืนเข้าสต๊อกเฉพาะตอนกด รับเข้าสต๊อก · ข้อมูลขัดกัน = ไม่เดา ไม่ตัด รอคนแก้ · ส่งแล้วแก้การเปลี่ยนก่อนส่งไม่ได้ · แก้/ยกเลิก/ย้อนกลับได้จากการ์ดในออเดอร์ · ไม่แก้รายการที่ร้านส่งมา (ซิงก์ทับไม่ได้)",
    ruleFiles: ["lib/order-swap.ts", "lib/order-swap-server.ts", "lib/online-stock-ledger.ts"],
    gates: ["app/api/order-ops/swap/route.ts", "app/api/order-ops/route.ts"],
    tables: ["order_instructions", "after_sales_cases"],
    signals: [],
    gaps: ["ERP ยังไม่ตัดสต๊อกออนไลน์เอง (สวิตช์ online_stock_ledger ปิด) — ต้องแก้ใน ZORT/BigSeller เอง มีรายการติ๊กบนการ์ด"],
  },
  {
    key: "after-sales",
    label: "ซ่อม / คืนสินค้า (งานหลังขาย)",
    flow: "ซ่อม: รอของลูกค้าส่งกลับ → กำลังซ่อม / รอผลิตใหม่ → รอแพ็กส่งกลับ → ส่งคืนลูกค้าแล้ว (ต้องมีเลขพัสดุ หรือเลือก มารับเอง/แมสเซนเจอร์ · ย้อนได้ทีละขั้น · ยกเลิกได้ก่อนส่งคืน) · วิธีแก้ (ซ่อม/เปลี่ยนชิ้นใหม่/เปลี่ยนรุ่น/ไซส์/ส่งเพิ่ม/ผลิตใหม่) แยกจากสถานะ · ของคืน: รอของกลับ → รอตรวจของ → ตรวจแล้ว → ปิดงาน (ย้อนได้ · “ไม่มีของกลับ” = ยกเลิก) · หน้ารับคืน /order-ops/returns (2026-11-29): ออเดอร์ยกเลิกหลังได้เลขพัสดุ/สถานะบนร้านคืนสินค้า = รอของกลับ (คิดสด ไม่มีงานคืน = รอ) · ยกเลิกก่อนส่ง = นับอย่างเดียว · สแกนรับ + ติ๊ก ครบ/ขาด/เสียหาย รายชิ้น + รูป/คลิป · ส่งต่องานซ่อมได้ · ติ๊ก รับเข้าสต๊อก / ยกเลิกใน ZORT = จดเวลาอย่างเดียว ยังไม่ตัด/เพิ่มสต๊อกจริง (แบบ A เจ้าของเลือก) · เรื่องปัญหา kind problem (แท็บปัญหา 2026-11-30): เปิดเรื่อง → รอลูกค้าส่งกลับ → ได้ของกลับ → ส่งของใหม่แล้ว → ปิดเรื่อง (ข้ามขั้นได้ · ย้อนได้ · ยกเลิก) · ยิงกล่อง/เลขพัสดุที่ลูกค้าส่งกลับที่สถานีรับคืน = ได้ของกลับเอง · สินค้ามีปัญหาส่งต่องานซ่อมเดิมได้ · ไม่สร้างออเดอร์ใหม่ ไม่แตะสต็อก · เรื่องจากไลน์ (กลุ่ม problem_intake): ร่าง pending → เปิดเรื่อง converted / ไม่ใช่เรื่อง rejected (กู้ได้) / รวม merged · บอทตอบเป็นการ์ด (ข้อความตั้งได้ china_app_settings problem_line_bot) + ถามรหัสสินค้าเมื่อสินค้าชำรุด · สินค้ามีปัญหาที่ติ๊ก = จดเข้า ปัญหาของสินค้า (parent_sku_issues · case_ids) ลบ/ย้อนเรื่อง = ถอนเอง · ของเสียหน้าแพ็ค kind defect (สเปก 7 ธ.ค. · เลข DF-YYYYMM-0000): รอจัดการ → ตัดสินใจ ส่งซ่อม(ส่งซ่อมอยู่) / ส่งคืนโรงงาน / ขายลดราคา(ซ่อนได้) / ทิ้ง(ปิดทันที) → ปิดเคส (เปิดกลับได้ · ลบ = ถังขยะ) · ออเดอร์ที่มีของเสียค้าง จบแพ็คไม่ได้จนกว่าเลือก ส่งชิ้นใหม่แทน / แจ้งลูกค้า(เข้ารายการรอของ) · รหัส D01… = qc_defect_reasons.code (ชุดเดียวกับ QC) · จดอย่างเดียว ไม่แตะสต๊อก · ส่งของเพิ่ม (เดิม ส่งของตามไป · อยู่ในแท็บซ่อม 2026-12-25) kind followup (2026-12-16 · เลข FU-YYYYMM-0000): เปิด → รอแพ็ค (เข้าคิวหน้าแพ็คป้าย ส่งของเพิ่ม) → แพ็คแล้ว (จบแพ็คเอง · ย้อนแพ็ค = กลับรอแพ็ค) → ส่งแล้ว (ต้องมีเลขพัสดุ หรือมารับเอง/แมสเซนเจอร์) → ปิด (ย้อนได้ · ยกเลิก/กู้ได้) · ผูกออเดอร์เดิม ไม่สร้างออเดอร์ใหม่ · รอบแพ็คของงานส่งตาม (packing_sessions.followup_case_id) ไม่แตะเวลาแพ็คของออเดอร์เดิม · จบแพ็คปกติที่กด ข้าม (ของหมด) ของแถม = เปิดงานส่งตามเอง (โหมดทดลองไม่สร้าง) · ตัดสต๊อกเฉพาะของแถมตามสวิตช์เดิม",
    ruleFiles: ["lib/order-ops.ts", "lib/order-followup.ts", "lib/order-followup-server.ts", "lib/after-sales-tab.ts", "lib/order-ops-server.ts", "lib/order-returns.ts", "lib/order-returns-server.ts", "lib/order-problems.ts", "lib/order-problems-server.ts", "lib/order-problem-line.ts", "lib/order-problem-issues.ts", "lib/packing-defect.ts"],
    gates: ["app/api/order-ops/route.ts", "app/api/order-ops/returns/route.ts", "app/api/order-ops/problems/route.ts", "app/api/order-ops/problems/line-inbox/route.ts", "app/api/packing/defects/route.ts", "app/api/order-ops/followups/route.ts", "app/api/packing/route.ts"],
    tables: ["after_sales_cases", "packing_sessions", "order_ops_options", "order_problem_line_inbox", "parent_sku_issues", "qc_defect_reasons"],
    signals: [],
    gaps: ["ปุ่มรับของคืนเข้าสต๊อกยังไม่เขียนสต๊อกจริง (เฟส 3 · ระวังนับซ้ำกับ ZORT)", "ยังไม่ได้ย้ายข้อมูลเก่า ซ่อม 94 + คืน 473"],
  },
  {
    key: "status-labels",
    label: "ป้ายสถานะกลาง (ตาราง / การ์ดสรุป)",
    flow: "ชื่อ + สีป้ายสถานะที่ตารางกลางและการ์ดสรุปใช้ร่วมกัน (ตั้งทับรายโมดูลได้)",
    ruleFiles: ["lib/status-config.ts"],
    gates: [],
    tables: [],
    signals: [],
  },
  {
    key: "creative-studio",
    label: "โปรเจกต์ Creative Studio (แบนเนอร์)",
    flow: "ร่าง → กำลังทำ → รอตรวจ → อนุมัติ (หัวหน้า) → ส่งคอนเทนต์แล้ว · ตีกลับจากอนุมัติต้องเป็นหัวหน้า",
    ruleFiles: ["lib/creative-studio.ts"],
    gates: ["app/api/studio/[id]/route.ts"],
    tables: ["studio_projects"],
    signals: ["approved_by", "studio_projects"],
  },
];

/** หา workflow จาก key หรือชื่อไฟล์กติกา (เช่น "mo-dispatch" / "lib/mo-dispatch.ts") */
export function findWorkflows(q: string): WorkflowDef[] {
  const s = q.trim().toLowerCase().replace(/\\/g, "/");
  if (!s) return [];
  const byKey = WORKFLOWS.filter((w) => w.key === s);
  if (byKey.length) return byKey;
  return WORKFLOWS.filter((w) => w.ruleFiles.some((f) => {
    const name = f.toLowerCase();
    const base = name.split("/").pop()!.replace(/\.(ts|tsx)$/, "");
    return name === s || base === s || name.replace(/\.(ts|tsx)$/, "") === s || (base === "index" && name.includes(`/${s}/`));
  }));
}
