// Amazon Bedrock, OpenAI-compatible "mantle" endpoint (us-east-1).
// ponytail: this account has 0 token quota for Claude/Nova on the Converse API; mantle's open models are what it can run.
// Once the Claude quota is raised, askJson can call the Converse API with a Claude model instead; callers stay the same.
import sigv4 from "@smithy/signature-v4";
const { SignatureV4 } = sigv4;
import hashNode from "@smithy/hash-node";
const { Hash } = hashNode;
import credProvider from "@aws-sdk/credential-provider-node";
const { defaultProvider: fromNodeProviderChain } = credProvider;

const REGION = process.env.MANTLE_REGION || "us-east-1";
const HOST = `bedrock-mantle.${REGION}.api.aws`;
export const TEXT_MODEL = process.env.TEXT_MODEL || "mistral.mistral-large-3-675b-instruct";
export const VISION_MODEL = process.env.VISION_MODEL || "qwen.qwen3-vl-235b-a22b-instruct";
const signer = new SignatureV4({ service: "bedrock-mantle", region: REGION, credentials: fromNodeProviderChain(), sha256: Hash.bind(null, "sha256") });

export async function chat(body) {
  const json = JSON.stringify(body);
  const req = await signer.sign({ method: "POST", protocol: "https:", hostname: HOST, path: "/v1/chat/completions", headers: { host: HOST, "content-type": "application/json" }, body: json });
  const r = await fetch(`https://${HOST}/v1/chat/completions`, { method: "POST", headers: req.headers, body: json, signal: AbortSignal.timeout(120000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`bedrock ${r.status}: ${t.slice(0, 200)}`);
  return JSON.parse(t);
}

// Forces one tool call so the answer is JSON matching `schema`. `content` is OpenAI-style parts.
export async function askJson({ system, content, name, description, schema, model = TEXT_MODEL }) {
  const res = await chat({
    model, max_tokens: 3000, temperature: 0,
    messages: [{ role: "system", content: system }, { role: "user", content }],
    tools: [{ type: "function", function: { name, description, parameters: schema } }],
    tool_choice: { type: "function", function: { name } },
  });
  const call = res.choices?.[0]?.message?.tool_calls?.[0];
  if (call) return JSON.parse(call.function.arguments);
  const text = res.choices?.[0]?.message?.content || "";
  const m = text.match(/\{[\s\S]*\}/);           // some models answer in text despite tool_choice
  if (m) return JSON.parse(m[0]);
  throw new Error("model did not return JSON");
}
