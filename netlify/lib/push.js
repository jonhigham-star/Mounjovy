// Notifications to members' iPhones, sent through Apple. Needs APNS_KEY (the contents of the .p8 file) and APNS_KEY_ID.
// Without them nothing is sent and everything else carries on. Wording never includes a medicine, a name or any post
// text, because it can show on a locked screen.
const http2 = require("http2"), crypto = require("crypto");
const { env, db, getProfile, hasAccess } = require("./common.js");

const LIVE = "api.push.apple.com", SANDBOX = "api.sandbox.push.apple.com";
const pushReady = () => !!(env.APNS_KEY && env.APNS_KEY_ID);

// The key may arrive with its line breaks lost or written as \n, so rebuild it from its contents.
const pem = raw => {
  const b = String(raw).replace(/\\n/g, "").replace(/-----[^-]+-----/g, "").replace(/[^A-Za-z0-9+/=]/g, "");
  return `-----BEGIN PRIVATE KEY-----\n${b.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
};
let pass = null;
function bearer() {
  const now = Math.floor(Date.now() / 1000);
  if (pass && now - pass.at < 2400) return pass.jwt;
  const enc = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${enc({ alg: "ES256", kid: env.APNS_KEY_ID.trim() })}.${enc({ iss: (env.APNS_TEAM_ID || "9STNYM9543").trim(), iat: now })}`;
  const sig = crypto.sign("sha256", Buffer.from(head), { key: pem(env.APNS_KEY), dsaEncoding: "ieee-p1363" }).toString("base64url");
  pass = { at: now, jwt: `${head}.${sig}` };
  return pass.jwt;
}

const open = host => new Promise((resolve, reject) => {
  const s = http2.connect(`https://${host}`), t = setTimeout(() => { s.destroy(); reject(new Error("Apple didn't answer")); }, 4000);
  s.once("connect", () => { clearTimeout(t); resolve(s); });
  s.on("error", e => { clearTimeout(t); reject(e); });
});
const one = (session, token, note) => new Promise(resolve => {
  const headers = {
    ":method": "POST", ":path": `/3/device/${token}`, authorization: `bearer ${bearer()}`,
    "apns-topic": env.APNS_TOPIC || "com.mounjovy.app", "apns-push-type": "alert", "apns-priority": "10",
    "apns-expiration": String(Math.floor(Date.now() / 1000) + 2 * 86400)
  };
  if (note.group) headers["apns-collapse-id"] = note.group;
  let r, code = 0, body = "";
  try { r = session.request(headers); } catch (e) { return resolve({ code: 0, reason: e.message }); }
  r.setTimeout(5000, () => r.close());
  r.on("response", h => { code = h[":status"]; });
  r.on("data", d => { body += d; });
  r.on("error", () => {});
  r.on("close", () => { let reason = ""; try { reason = JSON.parse(body).reason; } catch (e) {} resolve({ code, reason }); });
  r.end(JSON.stringify({ aps: { alert: { title: note.title, body: note.body }, sound: "default" }, go: note.go }));
});

// Copies of the app run from Xcode use Apple's test service; App Store and TestFlight copies use the live one.
// The phone can't say which, so a refused address is tried on the other service once and the answer remembered.
async function send(devices, note) {
  const out = { sent: 0, removed: 0, failed: 0, reason: "" };
  if (!pushReady() || !devices.length) return out;
  const sessions = {}, get = host => sessions[host] ||= open(host), end = Date.now() + 7000;
  const drop = token => db(`push_devices?token=eq.${token}`, { method: "DELETE" }).catch(() => {});
  const deliver = async d => {
    try {
      let sandbox = d.sandbox, r = await one(await get(sandbox ? SANDBOX : LIVE), d.token, note);
      if (r.code === 400 && r.reason === "BadDeviceToken") {
        sandbox = !sandbox; r = await one(await get(sandbox ? SANDBOX : LIVE), d.token, note);
        if (r.code === 200) await db(`push_devices?token=eq.${d.token}`, { method: "PATCH", body: JSON.stringify({ sandbox }) }).catch(() => {});
      }
      if (r.code === 200) out.sent++;
      else if (r.code === 410 || r.reason === "BadDeviceToken") { out.removed++; await drop(d.token); }
      else { out.failed++; out.reason ||= r.reason || `no answer (${r.code})`; }
    } catch (e) { out.failed++; out.reason ||= e.message; }
  };
  const queue = [...devices];
  await Promise.all(Array.from({ length: Math.min(50, queue.length) }, async () => { while (queue.length && Date.now() < end) await deliver(queue.shift()); }));
  if (queue.length) { out.failed += queue.length; out.reason ||= "ran out of time"; }
  for (const s of Object.values(sessions)) s.then(x => x.close()).catch(() => {});
  if (out.failed) console.error("Notifications not sent:", out.failed, out.reason);
  return out;
}

// Tell the member who started the thread that someone has replied. Never throws: a failed notification must not lose a post.
async function notifyReply(id) {
  try {
    if (!pushReady()) return;
    const reply = (await db(`posts?id=eq.${encodeURIComponent(id)}&status=eq.ok&parent_id=not.is.null&notified=is.false`, { method: "PATCH", body: JSON.stringify({ notified: true }) }))[0];
    if (!reply) return;
    const post = (await db(`posts?id=eq.${reply.parent_id}&status=eq.ok&select=id,user_id`))[0];
    if (!post || post.user_id === reply.user_id) return;
    const [devices, blocked, member] = await Promise.all([
      db(`push_devices?user_id=eq.${post.user_id}&replies=is.true&select=token,sandbox`),
      db(`blocks?user_id=eq.${post.user_id}&blocked_id=eq.${reply.user_id}&select=blocked_id`),
      getProfile(post.user_id)
    ]);
    if (!devices.length || blocked.length || !(await hasAccess(member))) return;
    await send(devices, { title: "New message in your topic", body: "Someone has replied in a topic you started. Tap to read it.", go: `post-${post.id}`, group: `post-${post.id}` });
  } catch (e) { console.error(e); }
}
// Tell every approved member who asked to know about new guide videos.
async function notifyVideo() {
  try {
    if (!pushReady()) return { sent: 0, off: true };
    const devices = [];
    for (let from = 0; ; from += 1000) {
      const rows = await db(`push_devices?videos=is.true&select=token,sandbox,profiles!inner(approved)&profiles.approved=is.true&order=token&limit=1000&offset=${from}`);
      devices.push(...rows); if (rows.length < 1000) break;
    }
    return await send(devices, { title: "New guide video", body: "A new video has been added to Guides. Tap to watch it.", go: "guides", group: "guides" });
  } catch (e) { console.error(e); return { sent: 0, failed: 1, reason: e.message }; }
}
module.exports = { pushReady, send, notifyReply, notifyVideo };
