// ============================================================
// ฉากจิตรกรรมไทยริมน้ำ (วาดเองทั้งหมดด้วย canvas ไม่ใช้ไฟล์รูป) — ใช้กับหน้าลิงก์ลูกค้า /portal/gallery
//   ผืนภาพ 1000×1700 · วาดครั้งเดียวเก็บไว้ 2 ชุด: ลายเส้น (ink) + ระบายสี · ส่วนที่ขยับอยู่ scene.ts
//   emblem = ลายบนป้ายตะกร้า: ช้าง good goods หรือตัวย่อแบรนด์ของลูกค้ารายอื่น
// ============================================================
export type Emblem = { kind: "elephant"; path: Path2D } | { kind: "initials"; initials: string };
type Palette = typeof DAY;
type Villager = { top?: string; sar?: string; dot?: string; f?: number; h1?: number[]; h2?: number[]; sit?: number; girl?: number; hat?: number };

const TAU = Math.PI * 2;
export const SKIN = "#fbe6cb",
  NAVY = "#12395b",
  YELLOW = "#f0b92c",
  CREAM = "#fdf6e6",
  ORANGE = "#e8842a",
  BROWN = "#7a4a2a";
const SK = SKIN,
  NV = NAVY,
  YL = YELLOW,
  CR = CREAM,
  OR = ORANGE,
  BR = BROWN;
const DAY = {
  sky: ["#f7e6c4", "#ecca92"],
  sun: "#f6bf3a",
  hill: ["#dcb47a", "#c99a62", "#b98552"],
  gd: ["#e3bd86", "#d9ac70", "#ecca98", "#cf9d62"],
  ln: "#7a4a2a",
  w: ["#1d4b72", "#17405f"],
  wl: "#8fb4c4",
  leaf: ["#2e6472", "#1f4f66", "#5b8576"],
  vein: "#a9c9b4",
  gold: ["#e2a526", "#c98a1c"],
  wood: "#b07a45",
  wd2: "#8a5a33",
  roof: "#94603a",
  tile: "#12395b",
  td: "#8fb4c4",
  bank: ["#e6c18a", "#d5a668"],
};
// สุ่มแบบตั้งค่าเริ่มได้ → ภาพออกมาเหมือนเดิมทุกครั้ง
let sd = 1;
const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;

export const DAY_PALETTE = DAY;

export function createKit(c: CanvasRenderingContext2D, p: Palette, ink: boolean, emblem: Emblem) {
  const line = ink ? "#8a5f3c" : p.ln,
    pap = "#f5e8cd";
  const K = {
    fs(col: string, lw = 1.1, sc?: string) {
      c.fillStyle = ink ? pap : col;
      c.fill();
      if (lw) {
        c.lineWidth = ink ? 0.9 : lw;
        c.strokeStyle = sc && !ink ? sc : line;
        c.stroke();
      }
    },
    st(col: string, lw = 1) {
      c.lineWidth = ink ? Math.min(lw, 0.8) : lw;
      c.strokeStyle = ink ? "rgba(138,95,60,.55)" : col;
      c.stroke();
    },
    poly(a: number[][], col: string, lw?: number, sc?: string) {
      c.beginPath();
      a.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
      c.closePath();
      K.fs(col, lw, sc);
    },
    el(x: number, y: number, a: number, b: number, col: string, lw?: number, sc?: string, r = 0) {
      c.beginPath();
      c.ellipse(x, y, a, b, r, 0, TAU);
      K.fs(col, lw, sc);
    },
    ln(a: number[][], col: string, lw?: number) {
      c.beginPath();
      a.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
      K.st(col, lw);
    },
    at(x: number, y: number, s: number, f: () => void, m = 1) {
      c.save();
      c.translate(x, y);
      c.scale(s * m, s);
      f();
      c.restore();
    },
    waves(y0: number, y1: number) {
      let r = 0;
      for (let y = y0; y < y1 + 14; y += 9.5, r++)
        for (let x = (r % 2) * 15 - 15; x < 1020; x += 30) {
          c.beginPath();
          c.arc(x, y, 17, Math.PI, TAU);
          c.closePath();
          c.fillStyle = ink ? pap : p.w[(r + ((x / 30) | 0)) % 5 ? 0 : 1];
          c.fill();
          for (const q of [16.5, 12, 7.5, 3]) {
            c.beginPath();
            c.arc(x, y, q, Math.PI, TAU);
            K.st(p.wl, q > 16 ? 1.3 : 0.8);
          }
        }
    },
    tree(x: number, y: number, s: number, gold: number, n = 13) {
      sd = ((x * 7 + y * 3) | 0) + 5;
      K.at(x, y, s, () => {
        c.lineCap = "round";
        for (const [a, b, w] of [
          [0, -120, 13],
          [-46, -96, 7],
          [44, -104, 7],
          [-20, -140, 6],
          [24, -138, 6],
        ]) {
          c.beginPath();
          c.moveTo(a * 0.05, 0);
          c.bezierCurveTo(-8, -34, a * 0.4, b * 0.5, a, b);
          c.lineWidth = ink ? 1 : w + 2;
          c.strokeStyle = line;
          c.stroke();
          if (!ink) {
            c.lineWidth = w;
            c.strokeStyle = BR;
            c.stroke();
          }
        }
        const L = gold ? p.gold : p.leaf;
        for (let i = 0; i < n; i++) {
          const a = i * 2.4,
            q = Math.sqrt(i / n) * 78,
            X = Math.cos(a) * q * 1.15,
            Y = -138 + Math.sin(a) * q * 0.72,
            R = 23 + rnd() * 8;
          c.beginPath();
          for (let k = 0; k < 11; k++) {
            const g = (k / 11) * TAU;
            c.moveTo(X + Math.cos(g) * R * 0.8 + R * 0.3, Y + Math.sin(g) * R * 0.8);
            c.arc(X + Math.cos(g) * R * 0.8, Y + Math.sin(g) * R * 0.8, R * 0.3, 0, TAU);
          }
          K.fs(L[1], 1);
          c.beginPath();
          c.arc(X, Y, R * 0.86, 0, TAU);
          c.fillStyle = ink ? pap : L[i % L.length];
          c.fill();
          for (let k = 0; k < 16; k++) {
            const g = (k / 16) * TAU,
              o = k % 2 ? 0.38 : 0.12;
            c.beginPath();
            c.moveTo(X + Math.cos(g) * R * o, Y + Math.sin(g) * R * o);
            c.lineTo(X + Math.cos(g) * R * 0.9, Y + Math.sin(g) * R * 0.9);
            K.st(p.vein, 0.8);
          }
          if (!ink && i % 3 == 0)
            for (let k = 0; k < 3; k++) {
              c.beginPath();
              c.arc(X + rnd() * 20 - 10, Y + rnd() * 20 - 10, 2.6, 0, TAU);
              c.fillStyle = gold ? CR : YL;
              c.fill();
            }
        }
      });
    },
    palm(x: number, y: number, s: number) {
      K.at(x, y, s, () => {
        K.poly(
          [
            [-5, 0],
            [-3, -120],
            [3, -120],
            [6, 0],
          ],
          BR,
          1,
        );
        for (let i = 1; i < 10; i++)
          K.ln(
            [
              [-5, -i * 12],
              [5, -i * 12],
            ],
            p.wood,
            1,
          );
        for (let i = 0; i < 11; i++) {
          const a = -Math.PI + (i / 10) * Math.PI * 1.0 + (i % 2) * 0.08,
            l = 62,
            ex = Math.cos(a) * l,
            ey = -120 + Math.sin(a) * l * 0.7 + 14;
          c.beginPath();
          c.moveTo(0, -120);
          c.quadraticCurveTo(ex * 0.5, -120 + Math.sin(a) * l * 0.95 - 8, ex, ey);
          c.quadraticCurveTo(ex * 0.45, -120 + Math.sin(a) * l * 0.55, 0, -120);
          K.fs(p.leaf[i % 3], 1);
          c.beginPath();
          c.moveTo(0, -120);
          c.quadraticCurveTo(ex * 0.48, -120 + Math.sin(a) * l * 0.75 - 4, ex, ey);
          K.st(p.vein, 0.8);
        }
      });
    },
    tuft(x: number, y: number, s = 1) {
      for (let i = -3; i < 4; i++) {
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + i * 2 * s, y - 9 * s, x + i * 5 * s, y - (13 - Math.abs(i) * 2) * s);
        K.st(p.leaf[1], 1.4);
      }
    },
    mari(x: number, y: number, r: number) {
      for (const [q, n, col] of [
        [1, 12, OR],
        [0.68, 9, YL],
        [0.36, 6, OR],
      ] as [number, number, string][]) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + q;
          K.el(x + Math.cos(a) * r * q * 0.7, y + Math.sin(a) * r * q * 0.7, r * 0.34, r * 0.2, col, 0.6, "#a8540f", a);
        }
      }
    },
    bag(x: number, y: number, s: number) {
      K.at(x, y, s, () => {
        c.lineCap = "round";
        for (const o of [-3, 3]) {
          c.beginPath();
          c.moveTo(-15, -42 + o);
          c.bezierCurveTo(-14, -78 + o, 14, -78 + o, 15, -42 + o);
          c.lineWidth = ink ? 1 : 5.4;
          c.strokeStyle = line;
          c.stroke();
          if (!ink) {
            c.lineWidth = 3.8;
            c.strokeStyle = YL;
            c.stroke();
          }
        }
        c.save();
        c.beginPath();
        c.moveTo(-30, -44);
        c.lineTo(30, -44);
        c.lineTo(24, 0);
        c.lineTo(-24, 0);
        c.closePath();
        K.fs(CR, 1.4);
        c.clip();
        const C = [NV, YL, CR, "#b07a45", NV, CR];
        for (let i = 0; i < 10; i++)
          for (let j = 0; j < 8; j++) {
            c.beginPath();
            c.rect(-30 + i * 6, -44 + j * 5.6, 6, 5.6);
            K.fs((i + j) % 2 ? C[i % 6] : C[(j * 2 + 1) % 6], 0.4);
          }
        c.restore();
        c.beginPath();
        c.rect(-31, -46, 62, 6);
        K.fs(YL, 1);
        c.beginPath();
        c.rect(-12, -31, 24, 16);
        K.fs(CR, 1.2, NV);
        if (!ink) {
          c.save();
          if (emblem.kind === "elephant") {
            c.translate(-9.5, -28);
            c.scale(0.034, 0.034);
            c.fillStyle = NV;
            c.fill(emblem.path, "evenodd");
          } else {
            c.fillStyle = NV;
            c.font = "600 11px sans-serif";
            c.textAlign = "center";
            c.textBaseline = "middle";
            c.fillText(emblem.initials, 0, -22.5);
          }
          c.restore();
        }
      });
    },
    basket(x: number, y: number, s: number, col: string) {
      K.at(x, y, s, () => {
        for (let i = -2; i < 3; i++) K.el(i * 4.4, -13 - (i % 2 ? 0 : 3), 4, 3.6, col, 0.7);
        c.beginPath();
        c.moveTo(-13, -12);
        c.lineTo(13, -12);
        c.lineTo(9, 0);
        c.lineTo(-9, 0);
        c.closePath();
        K.fs(p.wood, 1);
        for (let i = -2; i < 3; i++)
          K.ln(
            [
              [i * 5, -12],
              [i * 3.7, 0],
            ],
            BR,
            0.8,
          );
        K.ln(
          [
            [-11, -6],
            [11, -6],
          ],
          BR,
          0.8,
        );
      });
    },
    parasol(x: number, y: number, r: number, col: string) {
      K.el(x, y, r, r, col, 1.3);
      K.el(x, y, r * 0.74, r * 0.74, CR, 0.8);
      K.el(x, y, r * 0.56, r * 0.56, col, 0.8);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU;
        K.ln(
          [
            [x, y],
            [x + Math.cos(a) * r, y + Math.sin(a) * r],
          ],
          "rgba(60,30,10,.45)",
          0.7,
        );
        if (i % 2) K.el(x + Math.cos(a) * r * 0.65, y + Math.sin(a) * r * 0.65, r * 0.05, r * 0.05, YL, 0.3);
      }
      K.el(x, y, r * 0.13, r * 0.13, YL, 1);
    },
    man(x: number, y: number, s: number, o: Villager = {}) {
      const { top = CR, sar = NV, dot = YL, f = 1, h1 = [16, -34], h2 = [-14, -26], sit, girl = 1, hat } = o;
      K.at(
        x,
        y,
        s,
        () => {
          const arm = (X: number, h: number[], b: number) => {
            c.beginPath();
            c.moveTo(X, -45);
            c.quadraticCurveTo(X + (h[0] > X ? 5 : -5) + b, -31, h[0], h[1]);
            c.lineCap = "round";
            c.lineWidth = ink ? 1 : 6.2;
            c.strokeStyle = line;
            c.stroke();
            if (!ink) {
              c.lineWidth = 4.6;
              c.strokeStyle = SK;
              c.stroke();
            }
            K.el(h[0], h[1], 2.7, 2.3, SK, 0.8);
          };
          arm(-6, h2, -3);
          if (sit) {
            c.beginPath();
            c.moveTo(-9, -27);
            c.bezierCurveTo(-24, -20, -22, -2, -10, 0);
            c.lineTo(22, 0);
            c.bezierCurveTo(30, -3, 24, -12, 10, -14);
            c.lineTo(8, -27);
            c.closePath();
            K.fs(sar, 1.1);
            for (let i = 0; i < 9; i++) K.el(-12 + (i % 5) * 7, -5 - ((i / 5) | 0) * 9, 1.3, 1.3, dot, 0.2);
            K.el(25, -2, 5, 2.4, SK, 0.8);
          } else {
            for (const q of [-4, 5]) {
              K.el(q + 2, -1, 4.6, 2.1, SK, 0.8);
              c.beginPath();
              c.rect(q - 2, -9, 4.2, 8);
              K.fs(SK, 0.8);
            }
            c.beginPath();
            c.moveTo(-8, -29);
            c.quadraticCurveTo(-13, -18, -10.5, -6);
            c.lineTo(10.5, -6);
            c.quadraticCurveTo(12, -18, 8, -29);
            c.closePath();
            K.fs(sar, 1.1);
            c.beginPath();
            c.rect(-10.6, -10, 21.2, 3.6);
            K.fs(girl ? YL : CR, 0.7);
            for (let i = 0; i < 8; i++) K.el(-6 + (i % 3) * 6 + (((i / 3) | 0) % 2) * 3 - 1, -25 + ((i / 3) | 0) * 5.5, 1.25, 1.25, dot, 0.2);
          }
          c.beginPath();
          c.moveTo(-7, -49);
          c.quadraticCurveTo(-11, -38, -8, -28);
          c.lineTo(8, -28);
          c.quadraticCurveTo(10, -38, 7, -49);
          c.quadraticCurveTo(0, -53, -7, -49);
          K.fs(top, 1.1);
          if (girl)
            for (const [a, b] of [
              [-4, -42],
              [4, -40],
              [0, -34],
              [-5, -32],
            ])
              K.el(a, b, 1.3, 1.3, top == CR ? NV : CR, 0.2);
          else {
            c.beginPath();
            c.moveTo(-8, -46);
            c.lineTo(8, -30);
            c.lineTo(4, -28);
            c.lineTo(-9, -42);
            c.closePath();
            K.fs(YL, 0.7);
          }
          K.el(0, -51, 2.8, 4, SK, 0.8);
          K.el(1, -60, 7.4, 8.4, SK, 1.1);
          c.beginPath();
          c.moveTo(-7, -57);
          c.bezierCurveTo(-10, -72, 10, -73, 8.6, -62);
          c.quadraticCurveTo(2, -68, -2, -62);
          c.quadraticCurveTo(-3, -58, -7, -57);
          K.fs("#1b1a22", 0.6);
          if (girl) K.el(-3, -71, 4, 3.6, "#1b1a22", 0.6);
          if (girl) K.el(-6.5, -66, 1.9, 1.9, OR, 0.4);
          if (hat) {
            c.beginPath();
            c.moveTo(-15, -62);
            c.quadraticCurveTo(0, -84, 17, -62);
            c.quadraticCurveTo(0, -58, -15, -62);
            K.fs("#e2b56c", 1.1);
            for (let i = -2; i < 3; i++)
              K.ln(
                [
                  [0, -73],
                  [i * 6, -62],
                ],
                BR,
                0.6,
              );
          }
          if (!ink) {
            c.strokeStyle = "#2a1a18";
            c.lineWidth = 0.9;
            c.beginPath();
            c.arc(-0.6, -60.5, 1.8, 3.5, 5.9);
            c.moveTo(6.6, -60.6);
            c.arc(5, -60.5, 1.6, 3.5, 5.9);
            c.stroke();
            c.fillStyle = "#2a1a18";
            c.beginPath();
            c.arc(-0.4, -60.4, 0.9, 0, TAU);
            c.arc(5.1, -60.4, 0.9, 0, TAU);
            c.fill();
            c.strokeStyle = "#c0392b";
            c.lineWidth = 1.2;
            c.beginPath();
            c.arc(2.6, -56.6, 1.7, 0.3, 2.7);
            c.stroke();
          }
          arm(6, h1, 3);
        },
        f,
      );
    },
    house(x: number, y: number, s: number, m = 1) {
      K.at(
        x,
        y,
        s,
        () => {
          for (const q of [-128, -70, -10, 50, 112]) {
            c.beginPath();
            c.rect(q, -40, 9, 46);
            K.fs(BR, 1);
          }
          c.beginPath();
          c.rect(-120, -126, 236, 76);
          K.fs(p.wood, 1.2);
          for (let j = 0; j < 9; j++)
            for (let i = 0; i < 24; i++) {
              const X = -118 + i * 9.8 + (j % 2) * 4.9;
              if (X < 108 && X > -119)
                K.ln(
                  [
                    [X, -122 + j * 8.2],
                    [X + 6, -122 + j * 8.2],
                  ],
                  BR,
                  1.1,
                );
              if (i % 2 && X < 106)
                K.ln(
                  [
                    [X + 7.4, -125 + j * 8.2],
                    [X + 7.4, -119 + j * 8.2],
                  ],
                  "rgba(90,50,25,.6)",
                  0.8,
                );
            }
          for (const q of [-88, 64]) {
            c.beginPath();
            c.rect(q, -112, 34, 40);
            K.fs(BR, 1.4);
            c.beginPath();
            c.moveTo(q + 2, -110);
            c.quadraticCurveTo(q + 16, -96, q + 4, -74);
            c.lineTo(q + 2, -74);
            c.closePath();
            K.fs(CR, 0.8);
            c.beginPath();
            c.moveTo(q + 32, -110);
            c.quadraticCurveTo(q + 18, -96, q + 30, -74);
            c.lineTo(q + 32, -74);
            c.closePath();
            K.fs(CR, 0.8);
          }
          c.beginPath();
          c.rect(-24, -116, 40, 66);
          K.fs("#5a331d", 1.4);
          c.beginPath();
          c.moveTo(-24, -116);
          c.bezierCurveTo(0, -100, -16, -74, -20, -50);
          c.lineTo(-24, -50);
          c.closePath();
          K.fs(YL, 1);
          c.beginPath();
          c.rect(-150, -52, 304, 13);
          K.fs(p.wd2, 1.2);
          for (let i = 0; i < 30; i++)
            K.ln(
              [
                [-146 + i * 10, -52],
                [-146 + i * 10, -39],
              ],
              "rgba(60,30,12,.55)",
              0.8,
            );
          c.beginPath();
          c.moveTo(-146, -118);
          c.lineTo(-104, -190);
          c.lineTo(146, -190);
          c.lineTo(156, -118);
          c.closePath();
          K.fs(p.roof, 1.4);
          for (let j = 1; j < 8; j++) {
            K.ln(
              [
                [-146 + j * 5.2, -118 - j * 9],
                [156 - j * 1.2, -118 - j * 9],
              ],
              BR,
              1.2,
            );
          }
          for (let j = 0; j < 8; j++)
            for (let i = 0; i < 34; i++) {
              const X = -142 + j * 5 + i * 8.8 + (j % 2) * 4;
              if (X < 150)
                K.ln(
                  [
                    [X, -118 - j * 9],
                    [X, -126 - j * 9],
                  ],
                  "rgba(70,35,14,.5)",
                  0.7,
                );
            }
          for (const [X, w, h] of [
            [-74, 58, 96],
            [34, 52, 88],
          ]) {
            c.save();
            c.beginPath();
            c.moveTo(X - w, -122);
            c.quadraticCurveTo(X - w * 0.3, -150, X, -122 - h);
            c.quadraticCurveTo(X + w * 0.3, -150, X + w, -122);
            c.closePath();
            K.fs(p.tile, 1);
            c.clip();
            for (let j = 0; j < 12; j++)
              for (let i = 0; i < 14; i++) {
                const a = X - w + i * 9 + (j % 2) * 4.5,
                  b = -122 - h + j * 8.4;
                c.beginPath();
                c.arc(a, b, 4.5, 0, Math.PI);
                K.st(p.td, 0.9);
                if ((i + j) % 2) K.el(a, b, 1, 1, CR, 0.1);
              }
            c.restore();
            c.beginPath();
            c.moveTo(X - w * 0.42, -122);
            c.lineTo(X, -122 - h * 0.46);
            c.lineTo(X + w * 0.42, -122);
            c.closePath();
            K.fs(YL, 1.1);
            for (let i = -3; i < 4; i++)
              K.ln(
                [
                  [X, -122 - h * 0.44],
                  [X + i * 7, -122],
                ],
                "rgba(122,74,42,.8)",
                0.8,
              );
            for (const d of [-1, 1]) {
              c.beginPath();
              c.moveTo(X, -122 - h - 22);
              c.quadraticCurveTo(X + d * 4, -122 - h - 4, X + d * w * 0.34, -150);
              c.quadraticCurveTo(X + d * w * 0.7, -130, X + d * (w + 6), -124);
              c.quadraticCurveTo(X + d * (w + 15), -126, X + d * (w + 13), -138);
              c.quadraticCurveTo(X + d * (w + 22), -118, X + d * (w - 2), -115);
              c.quadraticCurveTo(X + d * w * 0.6, -122, X + d * w * 0.24, -146);
              c.quadraticCurveTo(X + d * 2, -170, X, -122 - h);
              c.closePath();
              K.fs("#d99a45", 1.2);
            }
          }
        },
        m,
      );
    },
    ladder(x: number, y: number, h: number) {
      K.ln(
        [
          [x, y],
          [x + 26, y - h],
        ],
        BR,
        4,
      );
      K.ln(
        [
          [x + 20, y + 2],
          [x + 46, y - h + 2],
        ],
        BR,
        4,
      );
      for (let i = 1; i < 6; i++)
        K.ln(
          [
            [x + i * 4.4, y - (h * i) / 6],
            [x + 20 + i * 4.4, y + 2 - (h * i) / 6],
          ],
          p.wood,
          3.4,
        );
    },
    rack(x: number, y: number, w: number, cl: string[][]) {
      K.ln(
        [
          [x, y],
          [x, y - 64],
        ],
        BR,
        3.4,
      );
      K.ln(
        [
          [x + w, y],
          [x + w, y - 64],
        ],
        BR,
        3.4,
      );
      K.ln(
        [
          [x - 6, y - 60],
          [x + w + 6, y - 60],
        ],
        p.wood,
        3.4,
      );
      const n = cl.length,
        cw = (w - 8) / n;
      cl.forEach((q, i) => {
        const X = x + 4 + i * cw;
        c.beginPath();
        c.moveTo(X, y - 61);
        c.lineTo(X + cw - 3, y - 61);
        c.lineTo(X + cw - 3, y - 18);
        c.quadraticCurveTo(X + cw * 0.5, y - 13, X, y - 18);
        c.closePath();
        K.fs(q[0], 1);
        for (let k = 0; k < 3; k++) {
          c.beginPath();
          c.rect(X, y - 52 + k * 12, cw - 3, 4);
          K.fs(q[1], 0);
        }
        for (let k = 0; k < cw - 3; k += 4)
          K.ln(
            [
              [X + k + 1, y - 17],
              [X + k + 1, y - 11],
            ],
            q[0] == CR ? NV : q[0],
            1.2,
          );
      });
    },
    boat(x: number, y: number, s: number, f: number, a: () => void) {
      K.at(
        x,
        y,
        s,
        () => {
          a();
          c.beginPath();
          c.moveTo(-104, -22);
          c.quadraticCurveTo(-60, -6, 0, -6);
          c.quadraticCurveTo(60, -6, 104, -22);
          c.lineTo(98, -12);
          c.quadraticCurveTo(62, 16, 0, 16);
          c.quadraticCurveTo(-62, 16, -98, -12);
          c.closePath();
          K.fs("#c98d4e", 1.4);
          for (const o of [0, 6]) {
            c.beginPath();
            c.moveTo(-90 + o * 2, -8 + o);
            c.quadraticCurveTo(0, 8 + o, 90 - o * 2, -8 + o);
            K.st(BR, 1);
          }
          for (const d of [-1, 1]) {
            c.beginPath();
            c.moveTo(d * 104, -22);
            c.lineTo(d * 112, -32);
            c.lineTo(d * 98, -14);
            c.closePath();
            K.fs(YL, 1);
          }
        },
        f,
      );
    },
    lotus(x: number, y: number, s: number) {
      K.at(x, y, s, () => {
        for (const a of [-1.15, 1.15, -0.75, 0.75, -0.35, 0.35, 0]) {
          c.save();
          c.rotate(a);
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(-8, -13, 0, -25);
          c.quadraticCurveTo(8, -13, 0, 0);
          K.fs(Math.abs(a) > 0.7 ? "#f3b98f" : CR, 0.9, OR);
          c.restore();
        }
      });
    },
    pad(x: number, y: number, r: number) {
      K.el(x, y, r, r * 0.5, p.leaf[2], 1);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        K.ln(
          [
            [x, y],
            [x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.46],
          ],
          p.vein,
          0.7,
        );
      }
    },
    fish(x: number, y: number, s: number, f: number) {
      K.at(
        x,
        y,
        s,
        () => {
          c.beginPath();
          c.moveTo(-14, 0);
          c.quadraticCurveTo(0, -10, 12, 0);
          c.quadraticCurveTo(0, 8, -14, 0);
          K.fs(OR, 1);
          c.beginPath();
          c.moveTo(-12, 0);
          c.lineTo(-23, -7);
          c.lineTo(-19, 0);
          c.lineTo(-23, 7);
          c.closePath();
          K.fs(YL, 1);
          for (let i = 0; i < 3; i++) {
            c.beginPath();
            c.arc(-6 + i * 5, 0, 3.4, -1.2, 1.2);
            K.st("#8a3d08", 0.7);
          }
          K.el(8, -1.5, 1.1, 1.1, "#222", 0);
        },
        f,
      );
    },
    duck(x: number, y: number, s: number, f: number) {
      K.at(
        x,
        y,
        s,
        () => {
          c.beginPath();
          c.moveTo(-16, -6);
          c.quadraticCurveTo(-8, 8, 8, 4);
          c.quadraticCurveTo(15, -2, 10, -13);
          c.quadraticCurveTo(16, -22, 8, -22);
          c.quadraticCurveTo(1, -20, 5, -10);
          c.quadraticCurveTo(-4, -12, -16, -6);
          K.fs(CR, 1);
          K.poly(
            [
              [13, -18],
              [20, -16],
              [13, -14],
            ],
            OR,
            0.6,
          );
          c.beginPath();
          c.moveTo(-10, -4);
          c.quadraticCurveTo(-1, -8, 5, -2);
          K.st(BR, 0.9);
          K.el(9, -18, 1, 1, "#222", 0);
        },
        f,
      );
    },
    jar(x: number, y: number, s: number, col: string) {
      K.at(x, y, s, () => {
        c.beginPath();
        c.moveTo(-8, -34);
        c.bezierCurveTo(-26, -28, -20, -4, -10, 0);
        c.lineTo(10, 0);
        c.bezierCurveTo(20, -4, 26, -28, 8, -34);
        c.closePath();
        K.fs(col, 1.1);
        K.el(0, -34, 10, 3, "#3b2012", 1);
        for (const y of [-24, -14]) {
          c.beginPath();
          c.ellipse(0, y, 17, 3, 0, 0.2, 2.9);
          K.st(YL, 1.3);
        }
      });
    },
    bird(x: number, y: number, s: number, f: number) {
      K.at(
        x,
        y,
        s,
        () => {
          c.beginPath();
          c.moveTo(-14, 3);
          c.quadraticCurveTo(-2, -7, 9, -3);
          c.lineTo(14, -2);
          c.lineTo(9, 1);
          c.quadraticCurveTo(0, 8, -14, 3);
          K.fs(YL, 0.9);
          c.beginPath();
          c.moveTo(-3, -3);
          c.quadraticCurveTo(-8, -18, -17, -19);
          c.quadraticCurveTo(-13, -6, 3, -2);
          c.closePath();
          K.fs(OR, 0.9);
        },
        f,
      );
    },
    cloud(x: number, y: number, s: number) {
      K.at(x, y, s, () => {
        for (const [a, b, r] of [
          [0, 0, 26],
          [96, 0, 22],
          [46, -12, 38],
        ])
          for (let q = r; q > 5; q -= 8) {
            c.beginPath();
            c.arc(a, b + (a == 46 ? 12 : 0), q, Math.PI, TAU);
            c.closePath();
            K.fs(q == r ? CR : ((q / 8) | 0) % 2 ? "#f3dcb0" : CR, 1);
          }
      });
    },
  };
  return K;
}

export function paintMural(ink: boolean, R: number, emblem: Emblem): HTMLCanvasElement {
  const p = DAY;
  const cv = document.createElement("canvas");
  cv.width = 1000 * R;
  cv.height = 1700 * R;
  const c = cv.getContext("2d")!;
  c.scale(R, R);
  c.lineJoin = "round";
  const K = createKit(c, p, ink, emblem);
  const g = c.createLinearGradient(0, 0, 0, 430);
  g.addColorStop(0, p.sky[0]);
  g.addColorStop(1, p.sky[1]);
  c.fillStyle = ink ? "#f5e8cd" : g;
  c.fillRect(0, 0, 1000, 1700);
  K.el(700, 170, 74, 74, p.sun, 1.2);
  K.el(700, 170, 62, 62, p.sun, 1, "#fff3cf");
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    K.poly(
      [
        [700 + Math.cos(a - 0.07) * 80, 170 + Math.sin(a - 0.07) * 80],
        [700 + Math.cos(a) * (i % 2 ? 104 : 94), 170 + Math.sin(a) * (i % 2 ? 104 : 94)],
        [700 + Math.cos(a + 0.07) * 80, 170 + Math.sin(a + 0.07) * 80],
      ],
      YL,
      0.8,
    );
  }
  K.cloud(120, 120, 1.1);
  K.cloud(440, 90, 0.8);
  K.cloud(830, 110, 1);
  K.cloud(300, 215, 0.7);
  [
    [330, 46],
    [372, 40],
    [418, 34],
  ].forEach(([y, h], i) => {
    sd = i * 91 + 3;
    c.beginPath();
    c.moveTo(-10, 1200);
    c.lineTo(-10, y);
    for (let x = -10; x < 1010; x += 130) {
      c.quadraticCurveTo(x + 65, y - h * (1 + rnd() * 1.3), x + 130, y - rnd() * 12);
    }
    c.lineTo(1010, 1200);
    c.closePath();
    K.fs(p.hill[i], 1.3);
    for (let k = 1; k < 4; k++) {
      c.beginPath();
      for (let x = -10; x < 1010; x += 130) {
        c.moveTo(x + 26, y + k * 8);
        c.quadraticCurveTo(x + 65, y - h * 0.9 + k * 13, x + 104, y + k * 8);
      }
      K.st("rgba(122,74,42,.35)", 1);
    }
  });
  for (let i = 0; i < 24; i++) {
    const y = 430 + i * 32;
    sd = i * 37 + 9;
    c.beginPath();
    c.moveTo(-10, 1300);
    c.lineTo(-10, y);
    for (let x = -10; x < 1010; x += 85) c.quadraticCurveTo(x + 42, y - 9 + rnd() * 18, x + 85, y + rnd() * 10 - 5);
    c.lineTo(1010, 1300);
    c.closePath();
    K.fs(p.gd[i % 4], 0.9, "rgba(122,74,42,.55)");
  }
  sd = 44;
  for (let i = 0; i < 60; i++) K.tuft(rnd() * 1000, 450 + rnd() * 690, 0.7 + rnd() * 0.6);
  K.palm(80, 470, 1.15);
  K.palm(150, 480, 0.9);
  K.palm(480, 455, 0.9);
  K.tree(945, 500, 1.0, 0);
  K.tree(300, 520, 0.95, 1);
  K.bird(560, 250, 1, 1);
  K.bird(600, 285, 0.8, 1);
  K.bird(240, 300, 0.9, -1);
  K.tree(560, 640, 0.95, 0);
  K.house(790, 740, 1.0);
  K.ladder(620, 742, 46);
  K.man(735, 690, 0.95, { sit: 1, top: CR, h1: [20, -22], h2: [14, -16] });
  K.bag(772, 690, 0.62);
  K.man(815, 690, 0.95, { sit: 1, f: -1, top: YL, sar: "#7a4a2a", h1: [20, -22], h2: [14, -16] });
  K.man(900, 690, 0.95, { top: OR, h1: [14, -40], f: -1 });
  K.bird(716, 526, 0.7, 1);
  K.bird(850, 522, 0.7, -1);
  K.parasol(120, 640, 40, NV);
  K.parasol(188, 664, 32, YL);
  K.parasol(74, 690, 30, OR);
  K.man(232, 712, 1.05, { top: CR, sar: NV, f: -1, h1: [22, -40], h2: [16, -28] });
  K.man(150, 745, 1.05, { girl: 0, top: "#e9d3a8", sar: "#7a4a2a", dot: CR, f: -1, h1: [24, -30], h2: [18, -24], sit: 1 });
  K.ln(
    [
      [352, 690],
      [448, 684],
    ],
    BR,
    3,
  );
  K.basket(356, 720, 1.2, OR);
  K.basket(446, 716, 1.2, YL);
  K.ln(
    [
      [356, 690],
      [350, 706],
    ],
    BR,
    1,
  );
  K.ln(
    [
      [446, 685],
      [446, 700],
    ],
    BR,
    1,
  );
  K.man(400, 745, 1.1, { top: YL, sar: NV, h1: [20, -50], h2: [-16, -48] });
  K.man(500, 770, 1.05, { girl: 0, top: CR, sar: NV, h1: [18, -36] });
  K.bag(524, 740, 0.55);
  K.rack(470, 880, 150, [
    [NV, CR],
    [YL, NV],
    [CR, NV],
    [OR, CR],
  ]);
  K.man(650, 890, 1.1, { top: CR, sar: "#7a4a2a", f: -1, h1: [24, -46], h2: [20, -34] });
  K.tree(900, 960, 1.05, 1);
  K.tree(40, 900, 1.1, 0);
  K.house(230, 1010, 1.12, -1);
  K.man(160, 954, 1.0, { sit: 1, top: OR, sar: NV, h1: [20, -20], h2: [14, -14] });
  K.basket(196, 954, 1.1, CR);
  K.man(300, 954, 1.0, { top: CR, sar: NV, f: -1, h1: [18, -38] });
  K.man(345, 954, 0.98, { girl: 0, top: "#e9d3a8", sar: "#7a4a2a", dot: YL, f: -1, sit: 1, h1: [22, -24], h2: [16, -18] });
  K.el(740, 985, 54, 17, p.wood, 1.3);
  K.el(740, 983, 47, 13, "#5a331d", 1);
  sd = 5;
  for (let i = 0; i < 60; i++) {
    const a = rnd() * TAU,
      q = Math.sqrt(rnd());
    K.el(740 + Math.cos(a) * q * 42, 982 + Math.sin(a) * q * 10, 2.8, 2, "#3b2012", 0.4, "#a8713c", a);
  }
  K.man(672, 1000, 1.1, { sit: 1, top: CR, sar: NV, h1: [28, -14], h2: [22, -10] });
  K.man(812, 1000, 1.1, { sit: 1, girl: 0, top: YL, sar: "#7a4a2a", f: -1, hat: 1, h1: [28, -14], h2: [22, -10] });
  K.man(560, 1050, 1.15, { top: "#e9d3a8", sar: NV, h1: [17, -36] });
  K.bag(585, 1040, 0.72);
  K.man(505, 1062, 0.8, { girl: 0, top: YL, sar: NV, dot: CR, h1: [14, -56], h2: [-16, -56] });
  K.tuft(630, 1070, 1.4);
  K.tuft(880, 1050, 1.5);
  K.tree(400, 610, 0.5, 0, 8);
  K.tree(660, 560, 0.45, 1, 7);
  K.tree(20, 600, 0.6, 1, 9);
  K.tree(985, 900, 0.55, 0, 8);
  K.tree(430, 860, 0.5, 1, 8);
  K.tree(660, 1090, 0.42, 0, 7);
  K.tree(975, 1090, 0.6, 0, 9);
  K.tree(30, 1100, 0.55, 1, 8);
  K.man(300, 600, 0.9, { top: OR, sar: NV, h1: [15, -34] });
  K.basket(316, 570, 0.9, CR);
  K.man(335, 604, 0.7, { girl: 0, top: CR, sar: BR, h1: [14, -54], h2: [-15, -54] });
  K.man(700, 800, 1.05, { sit: 1, top: YL, sar: NV, h1: [24, -14], h2: [18, -10] });
  K.jar(748, 802, 1, "#2e6472");
  K.jar(782, 806, 0.8, "#b07a45");
  K.man(850, 815, 1.05, { top: CR, sar: NV, f: -1, h1: [17, -60], h2: [-14, -60] });
  K.basket(850, 744, 1.1, YL);
  K.man(905, 830, 1, { girl: 0, top: "#e9d3a8", sar: NV, f: -1, h1: [16, -34] });
  K.duck(530, 960, 0.9, 1);
  K.duck(560, 972, 0.9, 1);
  K.duck(498, 970, 0.75, 1);
  K.man(455, 985, 1, { top: YL, sar: BR, h1: [20, -30] });
  K.man(420, 1070, 1.05, { sit: 1, top: CR, sar: NV, h1: [20, -22], h2: [14, -16] });
  K.bag(458, 1072, 0.6);
  K.man(860, 1080, 1.05, { top: OR, sar: NV, h1: [15, -36], f: -1 });
  K.jar(905, 1082, 0.9, "#b07a45");
  K.man(120, 1088, 1.05, { girl: 0, top: CR, sar: NV, h1: [20, -48] });
  K.man(190, 1092, 1.05, { top: YL, sar: NV, f: -1, h1: [20, -44] });
  K.mari(156, 1040, 7);
  c.save();
  c.beginPath();
  c.moveTo(-10, 1100);
  for (let x = -10; x < 1010; x += 102) c.quadraticCurveTo(x + 51, 1100 + (((x / 102) | 0) % 2 ? 20 : -14), x + 102, 1104);
  c.lineTo(1010, 1600);
  c.lineTo(-10, 1600);
  c.closePath();
  K.fs(p.w[0], 2.4);
  c.clip();
  K.waves(1096, 1600);
  c.restore();
  for (const q of [300, 350, 402, 452]) {
    c.beginPath();
    c.rect(q, 1112, 8, 54);
    K.fs(BR, 1);
  }
  c.beginPath();
  c.moveTo(284, 1086);
  c.lineTo(456, 1086);
  c.lineTo(474, 1118);
  c.lineTo(280, 1118);
  c.closePath();
  K.fs(p.wood, 1.4);
  for (let i = 1; i < 10; i++)
    K.ln(
      [
        [284 + i * 17.2, 1086],
        [280 + i * 19.4, 1118],
      ],
      BR,
      0.9,
    );
  c.beginPath();
  c.rect(280, 1118, 194, 8);
  K.fs(p.wd2, 1);
  K.man(330, 1112, 1.05, { sit: 1, girl: 0, top: YL, sar: NV, hat: 1, h1: [22, -24], h2: [14, -16] });
  K.man(420, 1112, 1, { sit: 1, top: CR, sar: BR, f: -1, h1: [22, -20], h2: [14, -14] });
  K.basket(376, 1112, 1.2, OR);
  K.duck(560, 1160, 1, 1);
  K.duck(600, 1172, 1, 1);
  K.duck(525, 1178, 0.85, 1);
  K.duck(100, 1180, 1, 1);
  K.duck(140, 1196, 0.9, 1);
  [
    [70, 1500, 34],
    [128, 1522, 26],
    [30, 1532, 24],
    [950, 1500, 36],
    [900, 1526, 26],
    [985, 1536, 28],
    [470, 1540, 22],
    [930, 1180, 24],
    [976, 1196, 20],
  ].forEach((q) => K.pad(q[0], q[1], q[2]));
  K.lotus(92, 1496, 1.1);
  K.lotus(40, 1522, 0.8);
  K.lotus(930, 1498, 1.2);
  K.lotus(975, 1526, 0.9);
  K.lotus(950, 1178, 0.7);
  [
    [0, 1562, 26],
    [1, 1614, 18],
  ].forEach(([i, y, h]) => {
    sd = i * 9 + 4;
    c.beginPath();
    c.moveTo(-10, 1710);
    c.lineTo(-10, y);
    for (let x = -10; x < 1010; x += 113) c.quadraticCurveTo(x + 56, y - h * rnd(), x + 113, y + rnd() * 8);
    c.lineTo(1010, 1710);
    c.closePath();
    K.fs(p.bank[i], 1.6);
  });
  sd = 71;
  for (let i = 0; i < 26; i++) K.tuft(rnd() * 1000, 1585 + rnd() * 110, 1 + rnd() * 0.7);
  K.bag(955, 1640, 1.25);
  for (const [x, y, r] of [
    [452, 1676, 15],
    [482, 1688, 12],
    [900, 1682, 13],
    [930, 1692, 16],
    [60, 1660, 15],
    [90, 1680, 13],
    [660, 1690, 11],
    [985, 1684, 13],
  ]) {
    c.beginPath();
    c.moveTo(x, y + 20);
    c.lineTo(x, y);
    K.st(p.leaf[1], 2);
    K.mari(x, y, r);
  }
  if (!ink) {
    sd = 8;
    c.globalAlpha = 0.1;
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = i % 2 ? "#fff4d8" : "#4a2a12";
      c.fillRect(rnd() * 1000, rnd() * 1700, 1 + rnd() * 2.4, 1);
    }
    c.globalAlpha = 1;
  }
  return cv;
}
