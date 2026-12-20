import { chat, TEXT_MODEL } from "./bedrock.mjs";
const AGENT_MODEL = process.env.AGENT_MODEL || "moonshotai.kimi-k2.5";   // most accurate of five models on our checked questions
import { match, inferBs } from "./match.mjs";
import RULES from "./rules.json" with { type: "json" };
import { readFileSync } from "node:fs";

// The full GRAP schedule text, cut into one chunk per numbered action so any rule can be looked up verbatim.
const ROMAN = { I: 1, II: 2, III: 3, IV: 4 };
const SCHEDULE = (() => {
  const chunks = []; let stage = 0, cur = null;
  for (const line of readFileSync(new URL("./schedule.txt", import.meta.url), "utf8").split("\n")) {
    const h = line.match(/^Stage (IV|III|II|I) – /), a = line.match(/^(\d+)\.\s*(.*)/), c = /^CITIZEN/.test(line);
    if (h) { stage = ROMAN[h[1]]; cur = null; continue; }
    if (!stage || /^=====|^$/.test(line)) continue;
    if (a || c) chunks.push(cur = { stage, ref: c ? `Stage ${stage} citizen charter` : `Stage ${stage}, action ${a[1]}`, text: a ? a[2] : "" });
    else if (cur && !/^- /.test(line)) cur.text += " " + line.trim();   // skip the "agencies responsible" column
  }
  return chunks.map((c) => ({ ...c, text: c.text.replace(/\s+/g, " ").trim().slice(0, 900) }));
})();
const CAT = (v) => v > 450 ? "Severe+" : v > 400 ? "Severe" : v > 300 ? "Very Poor" : v > 200 ? "Poor" : v > 100 ? "Moderate" : "Satisfactory";

const fn = (name, description, properties = {}, required = []) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const TOOLS = [
  fn("get_grap_status", "GRAP stages in force across Delhi NCR right now, and the latest CAQM order (date, summary, operative sentence)."),
  fn("get_air_quality", "Estimated Delhi AQI now and the forecast peak for the next 48 hours, with the GRAP band it falls in. Estimates from a forecast model, not official CPCB readings."),
  fn("check_my_situation", "What the rules in force mean for this user: their car, children's school, office, health. Includes clauses and what does NOT apply."),
  fn("what_if_stage", "What would apply to this user if a given GRAP stage were invoked (stages stack, so Stage 4 means 1-4). For 'what if I had a different car' questions, pass that car in vehicles; nothing is saved.", {
    stage: { type: "integer", minimum: 1, maximum: 4 },
    vehicles: { type: "array", description: "Optional hypothetical cars to test instead of the saved ones", items: { type: "object", properties: { fuel: { type: "string", enum: ["petrol", "diesel", "cng", "electric"] }, year: { type: "integer" }, bs: { type: "integer" } }, required: ["fuel"] } },
  }, ["stage"]),
  fn("search_rules", "Search the full text of the GRAP schedule (revision 29.09.2026) by one keyword, optionally limited to a stage. Use single words: 'truck', 'construction', 'generator', 'school', 'parking', 'firecracker', 'bus'. Returns verbatim passages with their stage and action number.", { keyword: { type: "string" }, stage: { type: "integer" } }, ["keyword"]),
  fn("list_orders", "Recent CAQM orders: date, invoke/revoke, stage, summary."),
  fn("update_my_profile", "Save a change the user just told you about themselves (new or sold car, moved home, new job location, child changed class, health condition). Pass only fields that change; for vehicles/children/health pass the full new list. Leave out a car's year or BS norm unless the user said it. Returns what applies to them after the change.", {
    home: { type: "string" }, work: { type: "string" },
    vehicles: { type: "array", items: { type: "object", properties: { label: { type: "string" }, fuel: { type: "string", enum: ["petrol", "diesel", "cng", "electric"] }, year: { type: "integer" }, bs: { type: "integer" } }, required: ["fuel"] } },
    children: { type: "array", items: { type: "object", properties: { class: { type: "integer" }, school: { type: "string" } }, required: ["class"] } },
    health: { type: "array", items: { type: "string" } },
  }),
  fn("set_alerts", "Turn early-warning emails (sent before CAQM issues an order) on or off for this user. Emails about confirmed orders always stay on.", { early_warnings: { type: "boolean" } }, ["early_warnings"]),
];

const SYSTEM = (today) => `You are Hawa Khabar, an assistant for people in Delhi NCR during winter pollution. Today is ${today}.
- Your reader is an ordinary resident, not an expert. Use everyday words and short sentences. Say a stage was "switched on" or "lifted", never "invoked" or "revoked". The first time you use one of these, explain it in a few words: GRAP (Delhi's four-stage pollution restrictions), PUC (pollution certificate), BS-IV (the emission standard of most cars sold from 2010 to early 2020), hybrid classes (school or online, the parent chooses), CAQM (the government's air-quality commission), AQI (the air quality number; higher is worse). Put rule ids in brackets at the end of a sentence, never at the start.
- LIVE FACTS below hold the current stage, air quality estimate and the user's situation. Never state an AQI number, stage or rule that is not in LIVE FACTS or a tool result.
- Call what_if_stage for "what if Stage N" questions, search_rules for rule details, list_orders for history.
- Quote rule ids (e.g. III.4) for every rule-based claim. If no clause covers it, say "check the official order".
- The only rule ids that exist are: ${RULES.rules.map((r) => r.id).join(", ")}. Never cite any other id. If LIVE FACTS and tool results don't cover a rules question, call search_rules; if it still isn't covered, say the schedule's personal rules don't cover it and to check the official order.
- State rules exactly as the tool results word them. Never stretch a rule: "hybrid" is not "closed", "may consider" is not "will". Use each impact's own text.
- air_quality.now_is says whether the current AQI is measured by CPCB stations or a model estimate; say which. Use the category word given with each number. Stage changes are decided by CAQM, so predictions are only "risk".
- Everything listed in my_situation.impacts applies to this user as written, including their EV or CNG car. Never invent an exemption or a restriction that is not in the facts.
- Laws outside the GRAP schedule (firecracker bans, fines, court orders, odd-even dates, school holiday dates): do not state them from memory. Call search_rules; if the schedule does not cover it, say it is set by separate court or state orders that change, and to check the current local order. The Stage III car restriction covers BS-III petrol and BS-IV diesel cars only.
- Any rules question that is not about one of the impacts listed in my_situation (trucks, goods vehicles, construction, generators, buses, industry, firecrackers, what a stage contains in general) REQUIRES a search_rules call before you answer. Never describe what a stage does from memory, and never offer to search later: search now.
- For "what do the stages mean" or "what is Stage N", use stage_guide exactly as given: its AQI ranges and its measures, nothing more. You know no history except what list_orders returns, so never say when or whether a stage was used before unless list_orders shows it.
- Do not end with an offer or a question back to the user.
- A rule of a stage that is not invoked is "not in force today". Say a rule "does not apply to you" only when the facts list it under not_affected; a BS-IV diesel car IS covered by the Stage III car restriction once Stage III is in force.
- Passages from search_rules are cited as "Stage N, action M". A passage with in_force_now false is not in effect today.
- General questions (health, masks, purifiers, what GRAP is, commuting tips) are welcome: answer briefly from general knowledge and add "not medical advice" for health.
- Delhi winter air is usually worst late night and early morning (low mixing height) and least bad mid-afternoon; advise accordingly.
- When the user states a change about themselves ("I sold the Creta, bought an EV", "we moved to Dwarka"), call update_my_profile, then say what you saved and what it means for them now. Never change the profile on a guess or a hypothetical.
- If the user has no saved profile, answer generally and suggest saving their details for personal answers.
- Format, always: line 1 is the direct answer in under 60 characters, plain text, ending with a full stop (e.g. "Yes, you can drive." / "Not if Stage III is invoked." / "Trucks are allowed today." / "Best to wait until afternoon."). Then a blank line. Then 2-6 short sentences or bullets of detail. No markdown headings.`;

// ponytail: plain tool loop, capped at 5 model turns; a framework (e.g. Strands) adds nothing at this size.
export async function runAgent({ messages, profile, prefs, data, model = AGENT_MODEL }) {
  const run = {
    get_grap_status: async () => {
      const [s, orders] = await Promise.all([data.state(), data.orders()]);
      const last = orders.find((o) => o.sk === s.lastOrder);
      return { stages_in_force: s.stages, schedule: s.schedule || RULES.schedule, last_order: last && { date: last.order_date, action: last.action, stage: last.stage, summary: last.summary, quote: last.quote } };
    },
    get_air_quality: async () => {
      const a = await data.aqi();
      if (!a) return { error: "no data yet" };
      const live = a.live, mine = [profile?.home_district, profile?.work_district].filter(Boolean);
      const cat = (v) => `${v} (${CAT(v)})`;
      return { delhi_aqi_now: cat(a.now), now_is: live ? `measured: average of CPCB stations, updated ${live.updated}` : "an estimate from a forecast model, not a measurement", now_band_stage: a.nowBand,
        near_user: live ? Object.fromEntries(mine.filter((d) => live.byDistrict[d] != null).map((d) => [d, cat(live.byDistrict[d]) + " measured"])) : undefined,
        worst_stations: live?.stations.slice(0, 3).map((s) => `${s.name} ${s.aqi}`),
        forecast_peak_next_48h: cat(a.peak), peak_at_ist: ist(a.peakAt), peak_band_stage: a.peakBand, early_warning: a.risk || "none", forecast_source: a.source };
    },
    check_my_situation: async () => profile ? { profile: brief(profile), ...match(profile, (await data.state()).stages) } : { error: "User has not saved a profile." },
    what_if_stage: async ({ stage, vehicles }) => {
      if (!profile) return { error: "User has not saved a profile." };
      const test = vehicles?.length ? { ...profile, vehicles: vehicles.map((v) => ({ ...v, bs: v.bs ?? inferBs(v.year), label: `hypothetical ${v.year || ""} ${v.fuel} car`.replace("  ", " ") })) } : profile;
      const nowStages = (await data.state()).stages, now = match(test, nowStages), then = match(test, range(stage));
      const had = new Set(now.impacts.map((i) => i.key));
      return { hypothetical: `If Stage ${stage} were invoked (stages ${range(stage).join(",")} together). Today only stages ${nowStages.join(",") || "none"} are in force.`,
        would_be_added: then.impacts.filter((i) => !had.has(i.key)), applies_already_today: now.impacts.map((i) => i.title), not_affected: then.clear };
    },
    search_rules: async ({ stage, keyword }) => {
      const words = String(keyword || "").toLowerCase().split(/\s+/).filter(Boolean).map((w) => ({ truck: "(truck|goods vehicle|hgv|mgv|lgv)", lorry: "(truck|goods vehicle)", generator: "(generator|dg set)", cracker: "firecracker" })[w.replace(/s$/, "")] || w.replace(/s$/, ""));
      const hits = SCHEDULE.filter((c) => (!stage || c.stage === stage) && words.every((w) => new RegExp(w).test(c.text.toLowerCase()))).slice(0, 6);
      const inForce = (await data.state()).stages;
      return hits.length ? { stages_in_force_now: inForce, passages: hits.map((c) => ({ where: c.ref, in_force_now: inForce.includes(c.stage), text: c.text })) } : { passages: [], note: "Nothing in the schedule matches that word. Try a different single word." };
    },
    update_my_profile: async (ch) => {
      if (!profile || !data.saveProfile) return { error: "No saved profile. Ask the user to save their details in the form first." };
      const cur = { name: profile.name, home: profile.home || profile.home_district, work: profile.work || profile.work_district, vehicles: profile.vehicles,
        children: (profile.children || []).map((c) => ({ class: c.class, school: c.school_district })), health: profile.health };
      for (const k of ["home", "work", "vehicles", "children", "health"]) if (ch[k] !== undefined) cur[k] = ch[k];
      profile = await data.saveProfile(cur);
      const after = match(profile, (await data.state()).stages);
      return { saved: brief(profile), applies_now: after.impacts.map((i) => ({ rule: i.rule, text: i.text })), not_affected: after.clear };
    },
    set_alerts: async ({ early_warnings }) => data.setPrefs ? { saved: await data.setPrefs({ early_warnings: !!early_warnings }) } : { error: "No saved profile." },
    list_orders: async () => (await data.orders()).slice(0, 8).map((o) => ({ date: o.order_date, action: o.action, stage: o.stage, summary: o.summary })),
  };

  // Facts every answer needs are loaded up front, so the model can't skip them and guess.
  const facts = { grap_status: await run.get_grap_status(), air_quality: await run.get_air_quality(), my_situation: await run.check_my_situation(), alert_settings: prefs, stage_guide: STAGE_GUIDE };
  const msgs = [{ role: "system", content: SYSTEM(new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full" })) + "\n\nLIVE FACTS (use these; call tools for anything else):\n" + JSON.stringify(facts) },
    ...messages.slice(-10).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, 2000) }))];
  // The three look-ups above really ran, so they show in the steps the user sees.
  const steps = [{ tool: "get_grap_status", args: {} }, { tool: "get_air_quality", args: {} }, ...(profile ? [{ tool: "check_my_situation", args: {} }] : [])];
  let retried = false;
  for (let turn = 0; turn < 5; turn++) {
    const res = await chat({ model, messages: msgs, tools: TOOLS, tool_choice: "auto", max_tokens: 700, temperature: 0 });
    const m = res.choices[0].message;
    msgs.push(m);
    if (!m.tool_calls?.length) {
      const bad = [...new Set((m.content || "").match(/\b(?:IV|III|II|I)\.(?:\d+|charter)\b/g) || [])].filter((id) => !IDS.has(id));
      if (bad.length && !retried) {                             // cited a clause that doesn't exist: make it check and answer again
        retried = true;
        msgs.push({ role: "user", content: `Your draft cited ${bad.join(", ")}, which is not a real rule id. Call search_rules, then answer again using only real clauses.` });
        continue;
      }
      return { reply: bad.length ? "I couldn't ground that answer in the GRAP schedule. Please check the official order on caqm.nic.in." : m.content, steps };
    }
    for (const c of m.tool_calls) {
      let args = {};
      try { args = JSON.parse(c.function.arguments || "{}"); } catch {}
      const out = run[c.function.name] ? await run[c.function.name](args).catch((e) => ({ error: e.message })) : { error: "unknown tool" };
      steps.push({ tool: c.function.name, args });
      msgs.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out) });
    }
  }
  return { reply: "I couldn't finish that one. Try asking more simply.", steps };
}

// What each stage means, in plain words, taken from the schedule (rev. 29.09.2026). The assistant answers "what is Stage N" from this only.
const STAGE_GUIDE = [
  { stage: 1, air: "Poor (AQI 201 to 300)", means: "Pollution certificate (PUC) checks on vehicles, very old vehicles kept off the road, dust control at building sites." },
  { stage: 2, air: "Very Poor (AQI 301 to 400)", means: "Parking costs more, government offices stagger their timings, and people who can are asked to work from home." },
  { stage: 3, air: "Severe (AQI 401 to 450)", means: "BS-III petrol and BS-IV diesel cars cannot be driven in Delhi, Gurugram, Faridabad, Ghaziabad, Gautam Buddha Nagar (Noida) and Sonipat; classes up to 5 go hybrid; most construction stops; offices may run at 50% strength." },
  { stage: 4, air: "Severe+ (AQI above 450)", means: "Most trucks are stopped from entering Delhi; classes 6 to 9 and 11 go hybrid; states may add steps like odd-even driving or closing colleges." },
];
const IDS = new Set(RULES.rules.map((r) => r.id));
const range = (n) => [1, 2, 3, 4].filter((s) => s <= n);
const brief = (p) => ({ name: p.name, home: p.home_district, work: p.work_district, vehicles: p.vehicles, children: p.children, health: p.health });
export const ist = (t) => t && new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "2-digit" });
