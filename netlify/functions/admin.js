// Owner-only back end. Every call checks the caller is an owner before doing anything.
const { env, json, preflight, getUser, getProfile, db, claude } = require("../lib/common.js");
const { pushReady, send, notifyReply, notifyVideo } = require("../lib/push.js");

const patch = (path, body) => db(path, { method: "PATCH", body: JSON.stringify(body) });

async function emails() {
  try {
    const r = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users?per_page=1000`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
    });
    if (!r.ok) return {};
    const j = await r.json();
    return Object.fromEntries((j.users || []).map(u => [u.id, u.email]));
  } catch (e) { return {}; }
}

exports.handler = async event => {
  const pre = preflight(event); if (pre) return pre;
  try {
    const user = await getUser(event);
    if (!user) return json(401, { error: "Please sign in again." });
    const me = await getProfile(user.id);
    if (!me?.is_owner) return json(403, { error: "This account is not an owner account." });

    const b = JSON.parse(event.body || "{}");
    if (b.action === "overview") {
      const [members, posts, settings, mail, videos, recent, phones] = await Promise.all([
        db("profiles?select=id,username,drug,dose,subscribed,approved,is_owner,created_at&order=created_at.desc&limit=500"),
        db("posts?status=in.(hold,flag)&select=id,username,drug,topic,parent_id,title,body,status,reason,created_at&order=created_at.desc&limit=200"),
        db("settings?id=eq.1&select=*"),
        emails(),
        db("guides?select=id,title,youtube&order=created_at.asc"),
        db("posts?status=eq.ok&select=id,username,drug,topic,parent_id,title,body,created_at&order=created_at.desc&limit=50"),
        db("push_devices?select=replies,videos&limit=5000").catch(() => [])
      ]);
      return json(200, {
        members: members.map(m => ({ ...m, email: mail[m.id] || "" })),
        posts,
        recent,
        videos,
        push: { ready: pushReady(), replies: phones.filter(p => p.replies).length, videos: phones.filter(p => p.videos).length },
        require_approval: !!settings[0]?.require_approval,
        free_access: settings[0]?.free_access !== false,
        assistant_enabled: !!settings[0]?.assistant_enabled
      });
    }
    // Is the assistant ready? Checks the AI key with one tiny question, and that each medicine's information loads.
    if (b.action === "check_ai") {
      const { info, PAGES } = require("../lib/medicine-info.js");
      const [key, ...pages] = await Promise.all([
        !env.ANTHROPIC_API_KEY ? "No key added yet" : claude("Reply with the word ready.", [{ role: "user", content: "Ready?" }], 1000).then(() => "Working").catch(e => /40[13]/.test(e.message) ? "The key was refused" : /400|429/.test(e.message) ? "The key works but the account may have no credit" : "Not answering: " + e.message),
        ...Object.keys(PAGES).map(async d => { const i = await info(d); return { drug: d, ok: !!i, guide: !!i?.guide, size: i ? i.page.length + i.guide.length : 0 }; })
      ]);
      return json(200, { key, pages });
    }
    if (b.action === "member") {
      const body = {};
      if (typeof b.approved === "boolean") body.approved = b.approved;
      if (typeof b.subscribed === "boolean") body.subscribed = b.subscribed;
      if (!b.id || !Object.keys(body).length) return json(400, { error: "Nothing to change." });
      if (b.id === user.id && body.approved === false) return json(400, { error: "You can't suspend your own account." });
      await patch(`profiles?id=eq.${encodeURIComponent(b.id)}`, body);
      return json(200, { ok: true });
    }
    if (b.action === "post") {
      if (!["ok", "removed"].includes(b.status)) return json(400, { error: "Unknown status." });
      // Approving marks the post as reviewed, so a later report records but does not hide it again.
      const where = `posts?id=eq.${encodeURIComponent(b.id)}`;
      if (b.status === "ok") await patch(where, { status: "ok", reviewed: true }).catch(() => patch(where, { status: "ok" }));
      else await patch(where, { status: b.status });
      if (b.status === "ok") await notifyReply(b.id);
      return json(200, { ok: true });
    }
    if (b.action === "video") {
      if (b.remove) {
        if (!b.id) return json(400, { error: "Choose a video to remove." });
        await db(`guides?id=eq.${encodeURIComponent(b.id)}`, { method: "DELETE" });
        return json(200, { ok: true });
      }
      const title = String(b.title || "").trim().slice(0, 120);
      if (!title) return json(400, { error: "Give the video a title." });
      if (!/^[A-Za-z0-9_-]{11}$/.test(b.youtube || "")) return json(400, { error: "That doesn't look like a YouTube link." });
      await db("guides", { method: "POST", body: JSON.stringify({ title, youtube: b.youtube }) });
      return json(200, { ok: true, told: b.tell === true ? await notifyVideo() : null });
    }
    // Sends one notification to the owner's own phones, to prove the set-up works.
    if (b.action === "push_test") {
      if (!pushReady()) return json(400, { error: "Apple's notification key hasn't been added yet." });
      const mine = await db(`push_devices?user_id=eq.${user.id}&select=token,sandbox`);
      if (!mine.length) return json(400, { error: "Turn notifications on in the app on your own phone first, under More." });
      return json(200, await send(mine, { title: "Notifications are working", body: "This is a test from your Mounjovy admin page.", go: "home" }));
    }
    if (b.action === "setting") {
      const body = {};
      if (typeof b.require_approval === "boolean") body.require_approval = b.require_approval;
      if (typeof b.free_access === "boolean") body.free_access = b.free_access;
      if (typeof b.assistant_enabled === "boolean") body.assistant_enabled = b.assistant_enabled;
      if (!Object.keys(body).length) return json(400, { error: "Nothing to change." });
      await patch("settings?id=eq.1", body);
      return json(200, { ok: true });
    }
    return json(400, { error: "Unknown action." });
  } catch (e) {
    console.error(e);
    return json(500, { error: "The admin service is unavailable right now. Try again shortly." });
  }
};
