// A member's phone switching notifications on, changing them or switching them off.
const { json, preflight, getUser, getProfile, db } = require("../lib/common.js");

exports.handler = async event => {
  const pre = preflight(event); if (pre) return pre;
  try {
    const user = await getUser(event);
    if (!user) return json(401, { error: "Please sign in again." });
    const b = JSON.parse(event.body || "{}"), token = String(b.token || "").toLowerCase();
    if (!/^[0-9a-f]{64,200}$/.test(token)) return json(400, { error: "Your phone didn't give us an address for notifications. Try again." });
    const replies = b.replies === true, videos = b.videos === true;
    if (!replies && !videos) {
      await db(`push_devices?token=eq.${token}&user_id=eq.${user.id}`, { method: "DELETE" });
      return json(200, { ok: true });
    }
    if (!(await getProfile(user.id))?.approved) return json(403, { error: "Your account is waiting for approval." });
    // A phone belongs to whoever is signed in on it now, so a new sign-in takes the row over.
    await db("push_devices?on_conflict=token", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ token, user_id: user.id, replies, videos, updated_at: new Date().toISOString() })
    });
    // Keep the ten phones used most recently.
    const old = await db(`push_devices?user_id=eq.${user.id}&select=token&order=updated_at.desc&offset=10`);
    if (old.length) await db(`push_devices?token=in.(${old.map(o => o.token).join(",")})`, { method: "DELETE" });
    return json(200, { ok: true });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Could not change your notifications right now. Try again shortly." });
  }
};
