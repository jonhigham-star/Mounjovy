// Shared helpers for the server functions. Secrets come from Netlify environment variables.
const env = process.env;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", ...CORS }, body: JSON.stringify(body) });
const preflight = event => event.httpMethod === "OPTIONS" ? { statusCode: 204, headers: CORS, body: "" } : null;

// Who is calling? Checks the sign-in token with Supabase.
async function getUser(event) {
  const h = event.headers || {};
  const token = (h.authorization || h.Authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` } });
  return r.ok ? r.json() : null;
}

// Database access with the service key (server only, bypasses row-level security).
async function db(path, opts = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json", Prefer: "return=representation", ...(opts.headers || {})
    }
  });
  if (!r.ok) throw new Error(`Database error ${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}
const getProfile = async id => (await db(`profiles?id=eq.${encodeURIComponent(id)}&select=*`))[0] || null;

// One call to the AI model. It thinks before it writes, and the thinking counts towards max_tokens, so the limit
// must leave plenty of room. A reply with no text is a failure, never an answer.
async function claude(system, messages, max_tokens = 4000, effort = "low") {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens, output_config: { effort }, system, messages })
  });
  if (!r.ok) throw new Error(`AI error ${r.status}`);
  const j = await r.json();
  const text = (j.content || []).filter(c => c.type === "text").map(c => c.text).join("").trim();
  if (!text) throw new Error(`AI sent no text (${j.stop_reason})`);
  return text;
}

// Paid members always have access; while the launch switch is on, every approved member does.
const getSettings = async () => (await db("settings?id=eq.1&select=*"))[0] || {};
const hasAccess = async profile => !!profile && profile.approved && (profile.subscribed || !!(await getSettings()).free_access);

module.exports = { env, json, preflight, getUser, db, getProfile, claude, getSettings, hasAccess };
