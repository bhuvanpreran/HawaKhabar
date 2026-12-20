// Run: node test/match.test.mjs
import assert from "node:assert/strict";
import { match, diff, inferBs } from "../src/match.mjs";

const diesel = {
  home_district: "Gautam Buddha Nagar", work_district: "Gurugram",
  vehicles: [{ fuel: "diesel", year: 2017, bs: 4, label: "2017 diesel Creta" }],
  children: [{ class: 4, school_district: "Gautam Buddha Nagar" }],
  health: ["your father (asthma)"],
};
const petrol = { home_district: "Delhi", vehicles: [{ fuel: "petrol", year: 2022, bs: 6 }] };
const keys = (r) => r.impacts.map((i) => i.rule).sort();

// Stage III: diesel BS-IV car restricted, class 4 hybrid, WFH; petrol BS-VI only gets driver/charter items.
const s3 = match(diesel, [1, 2, 3]);
assert.deepEqual(keys(s3), ["I.9", "II.5", "II.charter", "III.4", "III.8", "III.9", "III.charter"]);
assert.ok(!match({ home_district: "Delhi", work_district: "Delhi", vehicles: [{ fuel: "petrol", bs: 6 }] }, [1, 2, 3]).impacts.some((i) => i.notify));
assert.match(s3.impacts.find((i) => i.rule === "III.4").text, /Gautam Buddha Nagar and Gurugram/);
const p3 = match(petrol, [1, 2, 3]);
assert.ok(!keys(p3).includes("III.4"));
assert.match(p3.clear[0], /BS-VI petrol, so the Stage 3 car restriction/);

// Stage IV adds the health charter; class 4 is not in IV.4 (VI-IX, XI).
const s4 = match(diesel, [1, 2, 3, 4]);
assert.ok(keys(s4).includes("IV.charter") && !s4.impacts.some((i) => i.key === "IV.4:0"));

// Revoking III: car restriction and school hybrid are lifted, Stage II items stay.
const d = diff(s3.impacts, match(diesel, [1, 2]).impacts);
assert.deepEqual(d.lifted.map((i) => i.rule).sort(), ["III.4", "III.8", "III.9", "III.charter"]);
assert.equal(d.added.length, 0);

// Unknown BS norm is flagged, not guessed; overaged diesel caught.
assert.ok(match({ home_district: "Delhi", vehicles: [{ fuel: "diesel", year: 2020, bs: null }] }, [3]).impacts[0].uncertain);
assert.equal(match({ home_district: "Delhi", vehicles: [{ fuel: "diesel", year: 2012, bs: 4 }] }, [1]).impacts.filter((i) => i.rule === "I.11").length, 1);
assert.deepEqual([inferBs(2017), inferBs(2020), inferBs(2022), inferBs(2008)], [4, null, 6, 3]);
console.log("match tests passed");

// Petrol BS-VI owner: Stage III brings only advisory items, none of which trigger an email.
assert.ok(match(petrol, [1, 2, 3]).impacts.every((i) => !i.notify));
assert.ok(match(diesel, [1, 2, 3]).impacts.find((i) => i.rule === "III.4").notify);
console.log("notify tests passed");

// Revocation email says the car can be driven again.
const lifted = diff(s3.impacts, match(diesel, [1, 2]).impacts).lifted;
assert.match(lifted.find((i) => i.rule === "III.4").liftedText, /2017 diesel Creta can be driven again in Gautam Buddha Nagar and Gurugram/);
console.log("lifted tests passed");

// EV owner: no PUC or BS restriction, but parking fees still apply.
const ev = match({ home_district: "Delhi", vehicles: [{ fuel: "electric" }] }, [1, 2, 3]).impacts.map((i) => i.rule);
assert.ok(ev.includes("II.5") && !ev.includes("I.9") && !ev.includes("III.4"));
console.log("ev tests passed");
