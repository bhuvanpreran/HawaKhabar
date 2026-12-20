// Run: node test/cpcb.test.mjs
import assert from "node:assert/strict";
import { stationsFrom } from "../src/cpcb.mjs";
const rec = (station, pollutant_id, avg_value) => ({ station, pollutant_id, avg_value, last_update: "20-12-2026 19:00:00" });
const s = stationsFrom([
  rec("Anand Vihar, Delhi - DPCC", "PM2.5", "250"), rec("Anand Vihar, Delhi - DPCC", "PM10", "430"), rec("Anand Vihar, Delhi - DPCC", "NO2", "80"),
  rec("ITO, Delhi - CPCB", "PM2.5", "NA"), rec("ITO, Delhi - CPCB", "PM10", "100"),
  rec("Lodhi Road, Delhi - IMD", "PM2.5", "NA"), rec("Lodhi Road, Delhi - IMD", "OZONE", "30"),
], "Delhi");
assert.deepEqual(s.map((x) => [x.name, x.aqi]), [["Anand Vihar, Delhi", 400], ["ITO, Delhi", 100]]);   // NA skipped; station with no PM dropped
console.log("cpcb tests passed");
