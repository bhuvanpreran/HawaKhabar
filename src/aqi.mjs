// India National AQI (CPCB) breakpoints, 24-hour averages in µg/m³.
const BP = {
  pm2_5: [[0, 30, 0, 50], [31, 60, 51, 100], [61, 90, 101, 200], [91, 120, 201, 300], [121, 250, 301, 400], [251, 500, 401, 500]],
  pm10: [[0, 50, 0, 50], [51, 100, 51, 100], [101, 250, 101, 200], [251, 350, 201, 300], [351, 430, 301, 400], [431, 1000, 401, 500]],
};
export function subIndex(p, c) {
  c = Math.round(c);
  const row = BP[p].find(([lo, hi]) => c <= hi) || BP[p].at(-1);
  const [lo, hi, ilo, ihi] = row;
  return Math.min(500, Math.round(ilo + ((ihi - ilo) / (hi - lo)) * (Math.max(c, lo) - lo)));
}
// GRAP stage band for an AQI value (schedule rev. 29.09.2026).
export const band = (aqi) => aqi > 450 ? 4 : aqi > 400 ? 3 : aqi > 300 ? 2 : aqi > 200 ? 1 : 0;

// ponytail: one Open-Meteo grid cell (~45 km) stands in for CPCB's ~40-station average; label as estimate.
export async function fetchAqi(now = Date.now()) {
  const url = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=28.61&longitude=77.21&hourly=pm10,pm2_5&past_days=1&forecast_days=3&timezone=UTC";
  const { hourly: h } = await (await fetch(url)).json();
  const aqi = h.time.map((t, i) => {
    if (i < 23) return null;
    const avg = (k) => h[k].slice(i - 23, i + 1).reduce((a, b) => a + (b ?? 0), 0) / 24;
    return { t: t + "Z", aqi: Math.max(subIndex("pm2_5", avg("pm2_5")), subIndex("pm10", avg("pm10"))) };
  }).filter((x) => x && h.pm2_5[h.time.indexOf(x.t.slice(0, -1))] != null);
  const idx = aqi.findIndex((x) => Date.parse(x.t) >= now);
  const cur = aqi[Math.max(0, idx - 1)];
  const next = aqi.slice(idx, idx + 48);
  const peak = next.reduce((a, b) => (b.aqi > a.aqi ? b : a), cur);
  return { now: cur.aqi, nowBand: band(cur.aqi), peak: peak.aqi, peakAt: peak.t, peakBand: band(peak.aqi), series: next.filter((_, i) => i % 3 === 0), fetched: new Date(now).toISOString(), source: "Open-Meteo (CAMS) estimate" };
}
