// Wertungstabellen Sport-Abi NRW, Schüler. Quelle: RdErl. 03.07.2015 (Heft 4734/2), Tabellen S. 13 und 17, gültig bis Abitur 2029.
// Erster Wert = 15 Punkte, dann abwärts. Zwischen zwei Werten gilt der niedrigere Punktwert.
// 1500 m nur bis 7 Punkte: die Zeilen darunter sind im amtlichen PDF erkennbar verdruckt. 800 m und Diskus fehlen aus demselben Grund.
export const ABI = {
  run5k: { dir: -1, v: [1275, 1305, 1335, 1365, 1410, 1455, 1500, 1560, 1620, 1680, 1740, 1800, 1875, 1950, 2025] },
  run1500: { dir: -1, v: [297, 303, 309, 315, 321, 327, 335, 343, 351] },
  sprint: { dir: -1, v: [12.1, 12.3, 12.5, 12.7, 12.9, 13.1, 13.3, 13.5, 13.7, 14.0, 14.3, 14.6, 14.9, 15.2, 15.5] },
  long: { dir: 1, v: [5.70, 5.58, 5.44, 5.32, 5.17, 5.02, 4.86, 4.70, 4.54, 4.38, 4.21, 4.04, 3.85, 3.66, 3.47] },
  high: { dir: 1, v: [1.64, 1.62, 1.60, 1.58, 1.55, 1.52, 1.49, 1.46, 1.43, 1.39, 1.35, 1.31, 1.26, 1.21, 1.16] },
  shot: { dir: 1, v: [9.75, 9.50, 9.25, 9.00, 8.70, 8.40, 8.10, 7.80, 7.50, 7.15, 6.80, 6.45, 6.10, 5.70, 5.30] },
};
// Punkte 0–15, null wenn keine Tabelle oder unterhalb der gekürzten 1500-m-Tabelle.
export function abiPoints(id, x) {
  const t = ABI[id]; if (!t || x == null) return null;
  const i = t.v.findIndex(g => t.dir < 0 ? x <= g : x >= g);
  return i >= 0 ? 15 - i : t.v.length === 15 ? 0 : null;
}
export function abiNext(id, x) {
  const t = ABI[id], p = abiPoints(id, x); if (!t || p == null || p >= 15) return null;
  return { p: p + 1, v: t.v[15 - (p + 1)] };
}
