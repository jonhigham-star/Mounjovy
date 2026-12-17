// A member reports a forum post. The report is recorded, and the post is hidden until the
// owner reviews it, unless the owner has already reviewed and approved that post.
const { json, preflight, getUser, getProfile, db, hasAccess } = require("../lib/common.js");

exports.handler = async event => {
  const pre = preflight(event); if (pre) return pre;
  try {
    const user = await getUser(event);
    if (!user) return json(401, { error: "Please sign in again." });
    const profile = await getProfile(user.id);
    if (!(await hasAccess(profile))) return json(402, { error: "The forum is for subscribers." });

    const id = Number(JSON.parse(event.body || "{}").post_id);
    if (!Number.isInteger(id)) return json(400, { error: "Choose a post to report." });
    const post = (await db(`posts?id=eq.${id}&select=id,user_id,status,reviewed`))[0];
    if (!post || post.status !== "ok") return json(200, { ok: true });
    if (post.user_id === user.id) return json(400, { error: "You can't report your own post." });

    await db("reports", {
      method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ post_id: id, reporter_id: user.id })
    }).catch(() => null);
    if (!post.reviewed) {
      await db(`posts?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ status: "hold", reason: "Reported by a member" }) });
    }
    return json(200, { ok: true, hidden: !post.reviewed });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Could not send the report right now. Try again shortly." });
  }
};
