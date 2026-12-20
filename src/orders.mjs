import { askJson, VISION_MODEL } from "./bedrock.mjs";
import { jpegs } from "./pdfimages.mjs";

const SYSTEM = `You read official CAQM (Commission for Air Quality Management) GRAP orders for Delhi NCR.
Pages may be scanned images with a broken text layer: read the page images, not the hidden text.
Rules:
- Stage changes are identified by the stage NUMBER in the operative paragraph. Ignore category words in the subject line ('Poor', 'Very Poor'): they are sometimes wrong.
- Orders usually invoke "all actions under Stage-X of the extant GRAP schedule" without listing them. Do not invent measures. Only report action points the order itself amends or adds.
- GRAP stages are cumulative. A revocation of Stage X keeps lower stages in force; report which stages the order says remain in force.
- An order that is not an invocation or revocation (e.g. precautionary measures) has action "other".
- Every quote must be copied verbatim from the order body.`;

const SCHEMA = {
  type: "object",
  properties: {
    order_no: { type: "string" },
    order_date: { type: "string", description: "YYYY-MM-DD" },
    action: { type: "string", enum: ["invoke", "revoke", "other"] },
    stage: { type: "integer", minimum: 1, maximum: 4, description: "Stage invoked or revoked" },
    stages_in_force_after: { type: "array", items: { type: "integer" }, description: "All stages in force after this order" },
    effective: { type: "string", description: "When it takes effect, e.g. 'immediate effect' or a date/time" },
    region: { type: "string" },
    schedule_date: { type: "string", description: "Date of the GRAP schedule the order refers to, YYYY-MM-DD" },
    aqi_readings: { type: "array", items: { type: "object", properties: { when: { type: "string" }, aqi: { type: "integer" } }, required: ["when", "aqi"] } },
    amended_actions: { type: "array", items: { type: "object", properties: { stage: { type: "integer" }, action_no: { type: "string" }, change: { type: "string" } }, required: ["change"] } },
    summary: { type: "string", description: "One plain sentence for citizens" },
    quote: { type: "string", description: "The operative sentence of the order, verbatim" },
  },
  required: ["action", "stage", "stages_in_force_after", "effective", "summary", "quote"],
};

export function extractOrder(pdfBytes) {
  const pages = jpegs(pdfBytes, 2);
  if (!pages.length) throw new Error("no page scans found in PDF");
  return askJson({
    model: VISION_MODEL,
    system: SYSTEM,
    name: "record_order",
    description: "Record the structured contents of a CAQM GRAP order",
    schema: SCHEMA,
    content: [
      ...pages.map((b) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${Buffer.from(b).toString("base64")}` } })),
      { type: "text", text: "These are the first pages of the order. Extract it." },
    ],
  });
}
