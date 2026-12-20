import { askJson } from "./bedrock.mjs";

const STAGE = ["", "Stage I", "Stage II", "Stage III", "Stage IV"], ROMAN = ["", "I", "II", "III", "IV"];
const nice = (d) => /^\d{4}-\d{2}-\d{2}/.test(d || "") ? new Date(d.slice(0, 10) + "T00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
const line = (i) => `• ${i.text} ${i.advice}${i.uncertain ? " (We couldn't tell your car's emission norm from its year; check it in the app.)" : ""}`;

// The alert in everyday words; facts come from the matched rules, never from a model. Used as-is when Bedrock is unavailable.
export function template({ order, added, lifted, stages }) {
  const top = Math.max(...stages, 0), on = order.action !== "revoke", date = nice(order.order_date);
  const real = added.filter((i) => i.notify !== false), tips = added.filter((i) => i.notify === false);
  const head = on
    ? `The government has switched on ${STAGE[order.stage]} of Delhi's pollution restrictions${/immediate/i.test(order.effective || "") ? ", starting now" : ""}.`
    : `The government has lifted ${STAGE[order.stage]} of Delhi's pollution restrictions. ${top ? STAGE[top] + " is still on." : "No stage is on now."}`;
  return {
    subject: `Hawa Khabar: ${STAGE[order.stage]} ${on ? "is on" : "has been lifted"}. Here's what changes for you`,
    body: [head,
      real.length && `\nWhat changes for you:\n${real.map(line).join("\n")}`,
      tips.length && `\nGood to know:\n${tips.map(line).join("\n")}`,
      lifted.length && `\nNo longer applies:\n${lifted.map((i) => `• ${i.liftedText || i.title + ": no longer applies."}`).join("\n")}`,
      added.length && `\nThe official wording, if you want to check:\n${added.map((i) => `• Stage ${ROMAN[i.stage]}, rule ${i.rule}: "${i.clause}"`).join("\n")}`,
      `\nFrom the government (CAQM) order${date ? " of " + date : ""}. This is guidance, not legal advice.`,
    ].filter(Boolean).join("\n"),
  };
}

// The model writes only the greeting line; everything factual stays as the template wrote it.
export async function writeMessage(ctx) {
  const base = template(ctx);
  try {
    const { intro } = await askJson({
      system: "You write a one- or two-sentence opening for a pollution-rule alert email to one Delhi NCR resident who is not an expert. Warm, plain, everyday words. When a stage starts, say it was 'switched on'. Use 'lifted' ONLY when a stage ends. Never say 'invoked', 'revoked', or 'raised/lifted to'. Use only facts in the draft and do not repeat its details; they follow below your opening. Start with 'Hi <name>,' if a name is given.",
      name: "email_opening", description: "Opening lines of the alert",
      schema: { type: "object", properties: { intro: { type: "string" } }, required: ["intro"] },
      content: `Name: ${ctx.name || "(unknown)"}\n\nDraft:\n${base.body}`,
    });
    return { subject: base.subject, body: `${intro}\n\n${base.body}` };
  } catch (e) {
    console.warn("bedrock unavailable, using template:", e.message);
    return base;
  }
}
