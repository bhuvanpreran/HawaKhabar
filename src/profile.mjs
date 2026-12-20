import { askJson } from "./bedrock.mjs";
import { inferBs } from "./match.mjs";

const DISTRICTS = {
  "Delhi": /delhi|dwarka|rohini|saket|karol|lajpat|janakpuri|connaught|cp\b|vasant|okhla|pitampura|mayur/i,
  "Gautam Buddha Nagar": /noida|greater noida|gautam|gb nagar/i,
  "Gurugram": /gurugram|gurgaon|cyber city|manesar/i,
  "Ghaziabad": /ghaziabad|indirapuram|vaishali|kaushambi|raj nagar/i,
  "Faridabad": /faridabad/i,
  "Sonipat": /sonipat|sonepat/i,
};
// Map any place name to a GRAP district name, or keep it as given (other NCR areas).
export const district = (s) => !s ? null : Object.keys(DISTRICTS).find((d) => DISTRICTS[d].test(s)) || s;

const SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Their first name if given, else empty" },
    home: { type: "string", description: "Where they live, as said (e.g. 'Noida Sector 62')" },
    work: { type: "string", description: "Where they work, as said" },
    vehicles: { type: "array", items: { type: "object", properties: {
      label: { type: "string", description: "e.g. '2017 diesel Creta'" },
      fuel: { type: "string", enum: ["petrol", "diesel", "cng", "electric"] },
      year: { type: "integer" }, bs: { type: "integer", description: "Only if stated explicitly" },
    }, required: ["fuel"] } },
    children: { type: "array", items: { type: "object", properties: {
      class: { type: "integer", description: "School class; 0 for nursery/KG" }, school: { type: "string", description: "Where the school is" },
    }, required: ["class"] } },
    health: { type: "array", items: { type: "string" }, description: "People with conditions, e.g. 'your father (asthma)'" },
    questions: { type: "array", items: { type: "string" }, description: "Only what the rules need and is missing: where they live or work, a car's fuel or year, a child's class. Usually empty." },
  },
  required: ["name", "home", "work", "vehicles", "children", "health", "questions"],
};

// Normalise either a model result or form fields into the stored profile shape.
export function normalise(p) {
  return {
    name: p.name || "",
    home_district: district(p.home), work_district: district(p.work),
    home: p.home || "", work: p.work || "",
    vehicles: (p.vehicles || []).map((v) => {
      const bs = v.bs ?? (["petrol", "diesel"].includes(v.fuel) ? inferBs(v.year) : null);
      return { ...v, year: v.year ? +v.year : null, bs, bs_inferred: v.bs == null && bs != null };
    }),
    children: (p.children || []).map((c) => ({ class: +c.class, school_district: district(c.school || p.home) })),
    health: p.health || [],
    questions: (p.questions || []).filter((q) => !/\bname\b/i.test(q)),          // names are optional; never ask for them
  };
}

export async function parseProfile(text) {
  const out = await askJson({
    system: "You turn one sentence from a Delhi NCR resident into a structured profile for pollution-rule alerts. Always fill home and work with the places they name (empty string if not said). Never guess emission norms (BS) unless stated. Ask questions only for missing facts the rules need.",
    name: "save_profile", description: "Save the resident's profile", schema: SCHEMA,
    content: text,
  });
  return normalise(out);
}
