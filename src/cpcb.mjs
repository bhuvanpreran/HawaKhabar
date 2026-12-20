// Live station readings from CPCB's real-time feed on data.gov.in (updated hourly, 24-hour averages per pollutant).
import { subIndex } from "./aqi.mjs";

// GRAP district -> city names the feed uses.
export const CITIES = { "Delhi": ["Delhi"], "Gautam Buddha Nagar": ["Noida", "Greater Noida"], "Gurugram": ["Gurugram"], "Ghaziabad": ["Ghaziabad"], "Faridabad": ["Faridabad"], "Sonipat": ["Sonipat"] };
const FEED = "https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";

// ponytail: station AQI from PM2.5 and PM10 only (they dominate Delhi's winter AQI); add the other six pollutants' breakpoints if summer ozone matters.
export function stationsFrom(records, district) {
  const by = {};
  for (const r of records) {
    const v = Number(r.avg_value);
    if (!Number.isFinite(v)) continue;                         // "NA" readings
    const s = (by[r.station] ??= { name: r.station.replace(/\s+-\s+[A-Z]+$/, ""), district, updated: r.last_update });
    if (r.pollutant_id === "PM2.5") s.pm25 = v;
    if (r.pollutant_id === "PM10") s.pm10 = v;
  }
  return Object.values(by).filter((s) => s.pm25 != null || s.pm10 != null)
    .map((s) => ({ ...s, aqi: Math.max(s.pm25 != null ? subIndex("pm2_5", s.pm25) : 0, s.pm10 != null ? subIndex("pm10", s.pm10) : 0) }));
}

export async function fetchCpcb(key, cities = CITIES) {
  const lists = await Promise.all(Object.entries(cities).flatMap(([d, names]) => names.map(async (c) => {
    const r = await fetch(`${FEED}?api-key=${key}&format=json&limit=1000&filters%5Bcity%5D=${encodeURIComponent(c)}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`data.gov.in ${r.status}`);
    return stationsFrom((await r.json()).records || [], d);
  })));
  const stations = lists.flat().sort((a, b) => b.aqi - a.aqi);
  const mean = (xs) => Math.round(xs.reduce((a, s) => a + s.aqi, 0) / xs.length);
  const byDistrict = {};
  for (const d of Object.keys(cities)) { const xs = stations.filter((s) => s.district === d); if (xs.length) byDistrict[d] = mean(xs); }
  if (byDistrict.Delhi == null) throw new Error("no Delhi stations in feed");
  return { delhi: byDistrict.Delhi, byDistrict, stations, updated: stations[0].updated, source: "CPCB stations via data.gov.in" };
}
