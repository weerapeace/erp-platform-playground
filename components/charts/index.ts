/**
 * กราฟกลาง (SVG/HTML ล้วน · ไม่ลง library · หน้าตาเดียวกับ SimpleBarChart เดิม) — คู่มือ docs/charts.md
 *   LineCompareChart  เส้นเทียบหลายช่วง (เดือนนี้ซ้อนเดือนก่อน)
 *   StackedBarChart   แท่งตั้งซ้อน (ยอดแยกช่องทางรายวัน/สัปดาห์)
 *   HBarChart         แท่งนอนจัดอันดับ + รูป (ขายดี 10 อันดับ)
 *   DonutChart        โดนัทสัดส่วน + ป้าย (สถานะออเดอร์)
 *   BarLineChart      แท่ง + เส้นเฉลี่ย (รายชั่วโมงเทียบค่าเฉลี่ย)
 *   แท่งชุดเดียวเฉย ๆ = SimpleBarChart (components/bar-chart)
 */
export { LineCompareChart, type LinePoint, type LineSeries } from "./line-compare-chart";
export { StackedBarChart, type StackCategory, type StackSeries } from "./stacked-bar-chart";
export { HBarChart, type HBarRow } from "./hbar-chart";
export { DonutChart, type DonutSlice } from "./donut-chart";
export { BarLineChart, type BarLineSeries } from "./bar-line-chart";
export { ChartLegend } from "./shared";
