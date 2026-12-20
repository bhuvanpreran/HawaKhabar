import { readFileSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { S3Client, GetObjectCommand, HeadObjectCommand, PutObjectCommand, CopyObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SNSClient, PublishCommand, SubscribeCommand } from "@aws-sdk/client-sns";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { match, diff } from "./match.mjs";
import { parseProfile, normalise } from "./profile.mjs";
import { extractOrder } from "./orders.mjs";
import { writeMessage } from "./advice.mjs";
import { fetchAqi, band } from "./aqi.mjs";
import { runAgent, ist } from "./agent.mjs";
import { fetchCpcb } from "./cpcb.mjs";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const s3 = new S3Client({}), sns = new SNSClient({});
const { TABLE, BUCKET, TOPIC } = process.env;
const PAGE = readFileSync(new URL("./web/index.html", import.meta.url), "utf8");

const get = async (pk, sk) => (await db.send(new GetCommand({ TableName: TABLE, Key: { pk, sk } }))).Item;
const del = (pk, sk) => db.send(new DeleteCommand({ TableName: TABLE, Key: { pk, sk } }));
const put = (item) => db.send(new PutCommand({ TableName: TABLE, Item: item }));
const query = async (pk, prefix) => (await db.send(new QueryCommand(prefix
  ? { TableName: TABLE, KeyConditionExpression: "pk = :p AND begins_with(sk, :s)", ExpressionAttributeValues: { ":p": pk, ":s": prefix } }
  : { TableName: TABLE, KeyConditionExpression: "pk = :p", ExpressionAttributeValues: { ":p": pk } }))).Items;
const stateNow = async () => (await get("STATE", "CURRENT")) || { stages: [], updated: null };
const DATA = { state: stateNow, aqi: () => get("AQI", "LATEST"), orders: async () => (await query("ORDERS", "")).sort((a, b) => b.sk.localeCompare(a.sk)) };
const users = async () => (await db.send(new ScanCommand({ TableName: TABLE, FilterExpression: "sk = :p", ExpressionAttributeValues: { ":p": "PROFILE" } }))).Items;
// Each user holds a private key "<id>.<token>" (sent as the x-gw-key header); without it a profile can't be read or changed.
const authed = async (event) => {
  const [id, token] = String(event.headers?.["x-gw-key"] || "").split(".");
  if (!/^[a-f0-9]{32}$/.test(id || "") || !token) return null;
  const u = await get(`USER#${id}`, "PROFILE");
  return u?.token === token ? u : null;
};
const mail = (u, subject, body) => sns.send(new PublishCommand({ TopicArn: TOPIC, Subject: subject.slice(0, 99), Message: body, MessageAttributes: { user: { DataType: "String", StringValue: u.id } } }));
let govKey;                                                    // data.gov.in API key, kept in SSM Parameter Store
const dataGovKey = async () => (govKey ||= await new SSMClient({}).send(new GetParameterCommand({ Name: "/hawakhabar/datagov-key", WithDecryption: true })).then((r) => r.Parameter.Value, () => ""));
const param = (name) => new SSMClient({}).send(new GetParameterCommand({ Name: name, WithDecryption: true })).then((r) => r.Parameter.Value, () => "");
let adminKey;                                                  // admin passcode, kept in SSM; with none set, admin routes stay closed
const isAdmin = async (event) => {
  adminKey ||= await param("/hawakhabar/admin-key");
  const given = Buffer.from(String(event.headers?.["x-gw-admin"] || "")), want = Buffer.from(adminKey);
  return want.length > 0 && given.length === want.length && timingSafeEqual(given, want);
};
const json = (code, body) => ({ statusCode: code, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// ---------- HTTP API ----------
export async function api(event) {
  const route = `${event.requestContext.http.method} ${event.rawPath}`;
  const body = event.body ? JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body) : {};
  try {
    if (route === "GET /") return { statusCode: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: PAGE };

    if (route === "GET /state") {
      const [state, aqi, orders] = await Promise.all([stateNow(), get("AQI", "LATEST"), query("ORDERS", "")]);
      return json(200, { state, aqi, orders: orders.sort((a, b) => b.sk.localeCompare(a.sk)) });
    }

    if (route === "POST /profile/parse") {
      try { return json(200, { profile: await parseProfile(String(body.text || "").slice(0, 1000)), ai: true }); }
      catch (e) { return json(200, { profile: null, ai: false, error: "AI reading is unavailable right now; please use the form." }); }
    }

    if (route === "POST /profile") {
      const email = String(body.email || "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { error: "A valid email is needed for alerts." });
      const id = createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 32);   // same email, same person
      const old = await get(`USER#${id}`, "PROFILE");
      if (old && old.token !== String(event.headers?.["x-gw-key"] || "").split(".")[1]) return json(409, { error: "This email already has a profile. Use “Email me my link” to open it on this device." });
      const token = old?.token || randomBytes(16).toString("hex");
      const profile = normalise(body.profile || {});
      const { impacts, clear } = match(profile, (await stateNow()).stages);
      if (!old || old.email !== email) {
        try { await sns.send(new SubscribeCommand({ TopicArn: TOPIC, Protocol: "email", Endpoint: email, Attributes: { FilterPolicy: JSON.stringify({ user: [id] }) } })); }
        catch (e) { console.warn("subscribe failed:", e.message); }
      }
      await put({ pk: `USER#${id}`, sk: "PROFILE", id, token, email, profile, impacts, prefs: old?.prefs || { early_warnings: true }, created: old?.created || new Date().toISOString() });
      return json(200, { key: `${id}.${token}`, profile, impacts, clear, subscribed: !old });
    }

    if (route === "POST /recover") {                           // emails the personal link; same reply whether or not the email exists
      const email = String(body.email || "").trim().toLowerCase();
      const u = await get(`USER#${createHash("sha256").update(email).digest("hex").slice(0, 32)}`, "PROFILE");
      if (u?.token) await mail(u, "Your Hawa Khabar link", `Open Hawa Khabar on any device with your personal link:\n\nhttps://${event.requestContext.domainName}/#k=${u.id}.${u.token}\n\nKeep it private: it opens your profile.`);
      return json(200, { ok: true });
    }

    if (route === "POST /chat") {
      const user = await authed(event);
      const acts = user && {
        saveProfile: async (raw) => { user.profile = normalise(raw); user.impacts = match(user.profile, (await stateNow()).stages).impacts; await put(user); return user.profile; },
        setPrefs: async (prefs) => { user.prefs = { ...user.prefs, ...prefs }; await put(user); return user.prefs; },
      };
      const messages = (Array.isArray(body.messages) ? body.messages : []).filter((m) => m && m.content).slice(-10);
      if (!messages.length) return json(400, { error: "Ask something." });
      try { return json(200, await runAgent({ messages, profile: user?.profile, prefs: user?.prefs, data: { ...DATA, ...acts } })); }
      catch (e) { console.error(e); return json(200, { reply: "The assistant is unavailable right now. The cards on this page still show what applies to you.", steps: [] }); }
    }

    if (route === "GET /me") {
      const user = await authed(event);
      if (!user) return json(404, { error: "No profile yet." });
      const id = user.id;
      const { impacts, clear } = match(user.profile, (await stateNow()).stages);
      const notes = (await query(`USER#${id}`, "NOTE#")).sort((a, b) => b.sent.localeCompare(a.sent)).slice(0, 10);
      return json(200, { email: user.email, profile: user.profile, prefs: user.prefs, impacts, clear, notes });
    }

    if (route === "POST /upload-url") {
      if (!(await isAdmin(event))) return json(403, { error: "Wrong admin passcode." });
      const key = `orders/${Date.now()}-${String(body.name || "order.pdf").replace(/[^\w.-]/g, "_")}`;
      const meta = {};
      if ([1, 2, 3, 4].includes(+body.stage)) meta.stage = String(body.stage);
      if (["invoke", "revoke"].includes(body.action)) meta.action = body.action;
      if (/^\d{4}-\d{2}-\d{2}$/.test(body.date || "")) meta.date = body.date;
      const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: "application/pdf", Metadata: meta }), { expiresIn: 600 });
      return json(200, { url, key, headers: { "content-type": "application/pdf", ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [`x-amz-meta-${k}`, v])) } });
    }
    // Demo controls for the Admin tab: replay a real order, send a heads-up, or put everything back.
    if (route === "POST /admin/demo") {
      if (!(await isAdmin(event))) return json(403, { error: "Wrong admin passcode." });
      const a = body.action, SAMPLE = { "stage3-on": "samples/stage3-invoke.pdf", "stage3-lifted": "samples/stage3-revoke.pdf" };
      if (SAMPLE[a]) {
        for (const u of await users()) for (const n of await query(u.pk, "NOTE#")) if (n.sk.endsWith(`demo-${a}.pdf`)) await del(u.pk, n.sk);   // so a replay alerts again
        await s3.send(new CopyObjectCommand({ Bucket: BUCKET, CopySource: `${BUCKET}/${SAMPLE[a]}`, Key: `orders/demo-${a}.pdf`, ContentType: "application/pdf", MetadataDirective: "REPLACE" }));
        return json(200, { ok: "The real order PDF has been sent in. It is being read now; alerts go out in about 20 seconds." });
      }
      if (a === "heads-up") { const r = await aqiTick({ simulatePeak: 430, force: true }); return json(200, { ok: `Heads-up sent to ${r.warned} ${r.warned === 1 ? "person" : "people"} who would be affected by ${NAMES[r.risk?.band] || "a higher stage"}.` }); }
      if (a === "reset") {
        const all = await query("ORDERS", "");
        for (const o of all.filter((o) => /demo-/.test(o.sk))) await del("ORDERS", o.sk);
        const real = all.filter((o) => !/demo-/.test(o.sk) && o.stages_in_force_after).sort((x, y) => y.sk.localeCompare(x.sk))[0];
        const stages = real?.stages_in_force_after || [];
        await put({ pk: "STATE", sk: "CURRENT", stages, lastOrder: real?.sk, schedule: "2026-09-29", updated: new Date().toISOString() });
        for (const u of await users()) {
          for (const n of await query(u.pk, "NOTE#")) if (/demo-|RISK#/.test(n.sk)) await del(u.pk, n.sk);
          await put({ ...u, impacts: match(u.profile, stages).impacts });
        }
        await aqiTick({});
        return json(200, { ok: "Demo reset: back to the real stage, demo orders and demo alerts removed." });
      }
      return json(400, { error: "Unknown demo action." });
    }
    return json(404, { error: "not found" });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Something went wrong." });
  }
}

// ---------- New order PDF in S3 ----------
export async function onOrder(event) {
  for (const rec of event.Records) {
    const key = decodeURIComponent(rec.s3.object.key.replace(/\+/g, " "));
    const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    const pdf = await (await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))).Body.transformToByteArray();
    const state = await stateNow();

    let order, readBy = "bedrock";
    try { order = await extractOrder(pdf); }
    catch (e) {
      console.warn("order extraction failed:", e.message);
      const m = head.Metadata || {};
      if (!m.stage || !m.action) { await put({ pk: "ORDERS", sk: `${new Date().toISOString()}#${key}`, key, action: "unread", summary: "Could not read this order automatically; re-upload with the stage set by hand." }); continue; }
      readBy = "admin";
      const stage = +m.stage;
      order = { order_date: m.date || key.match(/\d{4}-\d{2}-\d{2}/)?.[0], action: m.action, stage, effective: "immediate effect", summary: `Stage ${stage} ${m.action === "revoke" ? "revoked" : "invoked"} (entered by admin).`, quote: "" };
    }
    if (!order.stages_in_force_after?.length) order.stages_in_force_after = order.action === "revoke" ? state.stages.filter((s) => s < order.stage) : [1, 2, 3, 4].filter((s) => s <= order.stage);
    const id = `${order.order_date || new Date().toISOString().slice(0, 10)}#${key.split("/").pop()}`;
    await put({ pk: "ORDERS", sk: id, key, readBy, ...order });
    if (order.action === "other") continue;

    const stages = order.stages_in_force_after;
    await put({ pk: "STATE", sk: "CURRENT", stages, lastOrder: id, schedule: order.schedule_date || "2026-09-29", updated: new Date().toISOString() });

    for (const u of await users()) {
      const { impacts } = match(u.profile, stages);
      const { added, lifted } = diff(u.impacts, impacts);
      await put({ ...u, impacts });
      if (![...added, ...lifted].some((i) => i.notify !== false)) continue;   // no real restriction changed for this person: no email
      if (await get(u.pk, `NOTE#${id}`)) continue;              // already alerted for this order
      const msg = await writeMessage({ name: u.profile.name, order, added, lifted, stages });
      await mail(u, msg.subject, msg.body);
      await put({ pk: u.pk, sk: `NOTE#${id}`, order: id, added: added.map((i) => i.title), lifted: lifted.map((i) => i.title), subject: msg.subject, body: msg.body, sent: new Date().toISOString() });
    }
  }
}

// ---------- Every 15 minutes: watch measured air and the forecast, warn people before CAQM acts ----------
// Demo switches (admin-only, via Lambda invoke): simulateNow / simulatePeak fake a reading; force skips the once-a-day guard.
const NAMES = ["No stage", "Stage I", "Stage II", "Stage III", "Stage IV"];
export async function aqiTick(event = {}) {
  const aqi = await fetchAqi();                                 // forecast (and a fallback "now" estimate)
  const key = await dataGovKey();
  if (key) try {
    const live = await fetchCpcb(key);                          // measured, per station
    Object.assign(aqi, { live, now: live.delhi, nowBand: band(live.delhi) });
  } catch (e) { console.warn("CPCB feed failed, using forecast estimate:", e.message); }
  if (event.simulatePeak) Object.assign(aqi, { peak: +event.simulatePeak, peakBand: band(+event.simulatePeak), peakAt: new Date(Date.now() + 12 * 3600e3).toISOString(), simulated: true });
  if (event.simulateNow) Object.assign(aqi, { now: +event.simulateNow, nowBand: band(+event.simulateNow), measured: true, simulated: true });

  const [prev, state] = await Promise.all([get("AQI", "LATEST"), stateNow()]);
  const top = Math.max(0, ...state.stages);
  const breach = !!(aqi.live || aqi.measured) && aqi.nowBand > top;   // measured AQI already sits in a higher stage band
  const toBand = Math.max(breach ? aqi.nowBand : 0, aqi.peakBand);
  aqi.risk = toBand > top ? { band: toBand, kind: breach && aqi.nowBand >= aqi.peakBand ? "measured" : "forecast" } : null;
  const tag = aqi.risk && `${new Date().toISOString().slice(0, 10)}#${aqi.risk.kind}#${toBand}`;
  aqi.alerted = aqi.risk ? prev?.alerted : null;                // reset once the risk passes
  let warned = 0;
  if (aqi.risk && (event.force || prev?.alerted !== tag)) {
    const stages = [1, 2, 3, 4].filter((s) => s <= toBand);
    for (const u of await users()) {
      if (u.prefs?.early_warnings === false) continue;         // they asked for confirmed orders only
      const now = new Set(match(u.profile, state.stages).impacts.map((i) => i.key));
      const would = match(u.profile, stages).impacts.filter((i) => i.notify && !now.has(i.key));
      if (!would.length || (!event.force && (await get(u.pk, `NOTE#RISK#${tag}`)))) continue;
      const near = aqi.live && [u.profile.home_district, u.profile.work_district].filter((d, i, a) => d && a.indexOf(d) === i && aqi.live.byDistrict[d] != null).map((d) => `${d} ${aqi.live.byDistrict[d]}`).join(", ");
      const why = aqi.risk.kind === "measured"
        ? `Delhi's air quality number is about ${aqi.now} right now. That is already bad enough for ${NAMES[toBand]}, but only ${NAMES[top]} is on. The rules say the next stage should be switched on straight away when this happens, so an order may come within hours.`
        : `Delhi's air is forecast to get much worse: around ${aqi.peak} by ${ist(aqi.peakAt)}. At that level the government usually switches on ${NAMES[toBand]}. It has acted early before: on 6 Nov 2026 it switched on Stage III when the reading was 382.`;
      const body = [`Hi ${u.profile.name || "there"}, a heads-up. Nothing has changed yet.`, "", why,
        near && `Near you right now: ${near}.`, "",
        `If ${NAMES[toBand]} is switched on:`,
        ...would.map((i) => `• ${i.text} ${i.advice} (rule ${i.rule})`), "",
        `We'll email you the moment an order comes out. Don't want these early heads-ups? Tell the assistant in the app "only confirmed orders".${aqi.simulated ? "\n\n(This heads-up used a simulated reading, for a demo.)" : ""}`].filter((x) => x !== undefined && x !== null && x !== false).join("\n");
      const subject = `Hawa Khabar heads-up: ${NAMES[toBand]} may be coming`;
      await mail(u, subject, body);
      await put({ pk: u.pk, sk: `NOTE#RISK#${tag}`, order: "early-warning", subject, body, added: would.map((i) => i.title), lifted: [], sent: new Date().toISOString() });
      warned++;
    }
    aqi.alerted = tag;
  }
  await put({ pk: "AQI", sk: "LATEST", ...aqi });
  return { now: aqi.now, source: aqi.live ? "cpcb" : "forecast", peak: aqi.peak, inForce: top, risk: aqi.risk, warned };
}
