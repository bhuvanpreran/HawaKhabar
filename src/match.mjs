import RULES from "./rules.json" with { type: "json" };

const YEAR = new Date().getFullYear();
const vname = (v) => v.label || `${v.year || ""} ${v.fuel} car`.trim();
const list = (a) => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1);
const fill = (s, m) => s.replace(/\{(\w+)\}/g, (_, k) => m[k] ?? "");

// What the rules of the stages in force mean for one profile.
// Returns impacts (each with the clause it rests on) and notes on why something does NOT apply.
export function match(profile, stages, rules = RULES) {
  const impacts = [], clear = [];
  const places = [...new Set([profile.home_district, profile.work_district].filter(Boolean))];
  const vehicles = (profile.vehicles || []).filter((v) => !["electric", "cng"].includes(v.fuel));
  const add = (r, key, vars = {}) => impacts.push({
    key: `${r.id}:${key}`, rule: r.id, stage: r.stage, title: r.title,
    text: fill(r.impact, vars), liftedText: r.lifted ? fill(r.lifted, vars) : `${r.title}: no longer applies.`, advice: r.advice, clause: r.clause, uncertain: !!vars.uncertain, notify: r.notify !== false,
  });

  for (const r of rules.rules.filter((r) => stages.includes(r.stage))) {
    if (r.kind === "everyone") add(r, "all");
    if (r.kind === "work" && profile.work_district) add(r, "work");
    if (r.kind === "driver" && vehicles.length) add(r, "drive");
    if (r.kind === "anycar" && (profile.vehicles || []).length) add(r, "car");   // applies to EVs and CNG too

    if (r.kind === "overaged") vehicles.forEach((v, i) => {
      const limit = v.fuel === "diesel" ? 10 : 15;
      if (v.year && YEAR - v.year > limit) add(r, i, { vehicle: vname(v) });
    });

    if (r.kind === "vehicle") vehicles.forEach((v, i) => {
      const where = places.filter((d) => rules.hvd.includes(d));
      const max = r.fuels[v.fuel];
      if (!where.length || max === undefined) return;
      if (v.bs == null) return add(r, i, { vehicle: vname(v), districts: list(where), uncertain: true });
      if (v.bs <= max) add(r, i, { vehicle: vname(v), districts: list(where) });
      else clear.push(`${vname(v)} is BS-${["", "I", "II", "III", "IV", "V", "VI"][v.bs]} ${v.fuel}, so the Stage ${r.stage} car restriction (BS-III petrol / BS-IV diesel, clause ${r.id}) does not apply.`);
    });

    if (r.kind === "school") (profile.children || []).forEach((c, i) => {
      if (r.classes.includes(c.class) && rules.schoolDistricts.includes(c.school_district)) add(r, i, { class: c.class });
    });

    if (r.kind === "health") {
      const who = [...(profile.health || []), ...((profile.children || []).length ? ["your children"] : [])];
      if (who.length) add(r, "health", { who: list(who).replace(/^./, (c) => c.toUpperCase()) });
    }
  }
  return { impacts, clear };
}

// Which impacts are new and which were lifted since the last run.
export function diff(before = [], after = []) {
  const had = new Set(before.map((i) => i.key)), has = new Set(after.map((i) => i.key));
  return { added: after.filter((i) => !had.has(i.key)), lifted: before.filter((i) => !has.has(i.key)) };
}

// Infer Bharat Stage norm from registration year (NCR dates). 2020 is ambiguous: return null so the app asks.
export function inferBs(year) {
  if (!year) return null;
  if (year >= 2021) return 6;
  if (year === 2020) return null;
  if (year >= 2010) return 4;
  if (year >= 2005) return 3;
  return 2;
}
