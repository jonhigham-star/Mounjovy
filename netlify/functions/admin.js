// Owner-only back end. Every call checks the caller is an owner before doing anything.
const { env, json, preflight, getUser, getProfile, db } = require("../lib/common.js");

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
      const [members, posts, settings, mail, videos, recent] = await Promise.all([
        db("profiles?select=id,username,drug,dose,subscribed,approved,is_owner,created_at&order=created_at.desc&limit=500"),
        db("posts?status=in.(hold,flag)&select=id,username,drug,topic,parent_id,body,status,reason,created_at&order=created_at.desc&limit=200"),
        db("settings?id=eq.1&select=*"),
        emails(),
        db("videos?select=drug,dose,youtube"),
        db("posts?status=eq.ok&select=id,username,drug,topic,parent_id,body,created_at&order=created_at.desc&limit=50")
      ]);
      return json(200, {
        members: members.map(m => ({ ...m, email: mail[m.id] || "" })),
        posts,
        recent,
        videos,
        require_approval: !!settings[0]?.require_approval,
        free_access: settings[0]?.free_access !== false,
        assistant_enabled: !!settings[0]?.assistant_enabled
      });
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
      return json(200, { ok: true });
    }
    if (b.action === "video") {
      const where = `videos?drug=eq.${encodeURIComponent(b.drug)}&dose=eq.${encodeURIComponent(b.dose)}`;
      if (!b.drug || !b.dose) return json(400, { error: "Choose a medicine and dose." });
      if (!b.youtube) { await db(where, { method: "DELETE" }); return json(200, { ok: true }); }
      if (!/^[A-Za-z0-9_-]{11}$/.test(b.youtube)) return json(400, { error: "That doesn't look like a YouTube link." });
      await db("videos", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ drug: b.drug, dose: b.dose, youtube: b.youtube }) });
      return json(200, { ok: true });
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
