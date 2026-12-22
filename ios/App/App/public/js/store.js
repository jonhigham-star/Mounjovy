// One interface, two back ends: Supabase when configured, the device's own storage otherwise.
export async function makeStore(cfg) {
  return cfg.SUPABASE_URL ? live(cfg) : demo();
}

// Check-ins saved on this device, per member, newest first.
const kept = {
  get(id) { try { return JSON.parse(localStorage.getItem("mounjovy-checkins-" + id) || "[]"); } catch (e) { return []; } },
  set(id, v) { try { localStorage.setItem("mounjovy-checkins-" + id, JSON.stringify(v.sort((a, b) => a.noted_at < b.noted_at ? 1 : -1))); } catch (e) {} }
};
// True when Supabase says the check-ins table has not been created yet.
const noTable = e => e.code === "PGRST205" || e.code === "42P01" || /checkins/.test(e.message || "") && /could not find|does not exist/i.test(e.message || "");

// Topics with their message count, the one with the newest message first.
const latestFirst = (threads, replies) => {
  const n = {}, last = {};
  for (const r of replies) { n[r.parent_id] = (n[r.parent_id] || 0) + 1; if (!(last[r.parent_id] > r.created_at)) last[r.parent_id] = r.created_at; }
  return threads.map(t => ({ ...t, replies: n[t.id] || 0, last_at: last[t.id] || t.created_at })).sort((a, b) => (a.last_at || "") < (b.last_at || "") ? 1 : (a.last_at || "") > (b.last_at || "") ? -1 : 0);
};

/* ---------- Live: Supabase + server functions ---------- */
async function live(cfg) {
  const { createClient } = await import("./vendor/supabase.js");
  const sb = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const session = async () => (await sb.auth.getSession()).data.session;
  const uid = async () => (await session())?.user.id;
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const api = async (path, body) => {
    const s = await session();
    const r = await fetch(`${cfg.API_BASE}/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s?.access_token || ""}` },
      body: JSON.stringify(body || {})
    });
    const j = await r.json().catch(() => ({}));
    // The sign-in has ended (for example, signed out on another device): clear it here and show the sign-in screen.
    // Supabase can refuse to sign out a session it no longer knows, so the saved sign-in is also removed directly.
    if (r.status === 401 && s) {
      await sb.auth.signOut({ scope: "local" }).catch(() => {});
      let cleared = true;
      try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { cleared = false; }
      if (cleared) location.reload();
      throw new Error("Please sign in again.");
    }
    if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
    return j;
  };
  return {
    demo: false,
    async signedIn() { return !!(await session()); },
    async signUp(email, password, username) {
      const d = ok(await sb.auth.signUp({ email, password, options: { data: { username } } }));
      // Supabase returns a user with no identities when the email is already registered, and sends nothing.
      if (!d.session && d.user && Array.isArray(d.user.identities) && !d.user.identities.length) throw new Error("That email already has an account. Sign in instead.");
      return { verify: !d.session };
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error && (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message || ""))) return { verify: true };
      if (error) throw new Error(error.message);
      return {};
    },
    async resendVerify(email) { ok(await sb.auth.resend({ type: "signup", email })); },
    async signOut() { await sb.auth.signOut({ scope: "local" }).catch(() => {}); try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} },
    async profile() {
      const p = ok(await sb.from("profiles").select("*").eq("id", await uid()).single());
      const { data: flags } = await sb.rpc("app_flags");
      return { ...p, paid: p.subscribed, subscribed: p.subscribed || !!(flags && flags.free_access), assistant: !!(flags && flags.assistant_enabled) };
    },
    async saveProfile(p) { ok(await sb.from("profiles").update(p).eq("id", await uid())); },
    async logs() { return ok(await sb.from("logs").select("*").order("taken_at", { ascending: false }).limit(110)); },
    async addLog(dose, site) { ok(await sb.from("logs").insert({ user_id: await uid(), dose, site })); },
    async deleteLog(log) { if (log) ok(await sb.from("logs").delete().eq("id", log.id)); },
    // Check-ins (weight and side effects). Until the "checkins" table has been added in Supabase
    // they are kept on the device; the first load after the table exists moves them across.
    async checkins() {
      const { data, error } = await sb.from("checkins").select("*").order("noted_at", { ascending: false }).limit(400);
      if (error) { if (!noTable(error)) throw new Error(error.message); return kept.get(await uid()); }
      const mine = await uid(), old = kept.get(mine);
      if (old.length) {
        const up = await sb.from("checkins").insert(old.map(c => ({ user_id: mine, noted_at: c.noted_at, weight_kg: c.weight_kg, effects: c.effects || [] })));
        if (!up.error) { kept.set(mine, []); return this.checkins(); }
      }
      return data;
    },
    async addCheckin(c) {
      const mine = await uid(), { error } = await sb.from("checkins").insert({ user_id: mine, ...c });
      if (!error) return;
      if (!noTable(error)) throw new Error(error.message);
      kept.set(mine, [{ id: "d" + Date.now(), ...c }, ...kept.get(mine)]);
    },
    async deleteCheckin(c) {
      if (!c) return;
      if (String(c.id).startsWith("d")) { const mine = await uid(); return kept.set(mine, kept.get(mine).filter(k => k.id !== c.id)); }
      ok(await sb.from("checkins").delete().eq("id", c.id));
    },
    async posts(topic) {
      const [threads, replies] = await Promise.all([
        sb.from("posts").select("id,user_id,username,drug,title,body,created_at").eq("topic", topic).eq("status", "ok").is("parent_id", null)
          .order("created_at", { ascending: false }).limit(100),
        sb.from("posts").select("parent_id,created_at").eq("topic", topic).eq("status", "ok").not("parent_id", "is", null).order("created_at", { ascending: false }).limit(2000)
      ]);
      return latestFirst(ok(threads), ok(replies));
    },
    async thread(id) {
      const post = ok(await sb.from("posts").select("id,user_id,username,drug,topic,title,body,created_at").eq("id", id).eq("status", "ok").maybeSingle());
      if (!post) return null;
      const replies = ok(await sb.from("posts").select("id,user_id,username,drug,body,created_at").eq("parent_id", id).eq("status", "ok")
        .order("created_at", { ascending: true }).limit(500));
      return { post, replies };
    },
    async topicCounts() {
      const rows = ok(await sb.from("posts").select("topic").eq("status", "ok").is("parent_id", null).limit(1000));
      return rows.reduce((c, r) => (c[r.topic] = (c[r.topic] || 0) + 1, c), {});
    },
    async addPost(body, topic, parentId, ai, title) { return api("moderate", { body, topic, title, parent_id: parentId ?? null, ai: ai === true }); },
    async flagged() {
      return ok(await sb.from("posts").select("*").in("status", ["hold", "flag"]).order("created_at", { ascending: false }));
    },
    async setPostStatus(id, status) { await api("admin", { action: "post", id, status }); },
    async reportPost(id) { await api("report", { post_id: id }); },
    async blocks() { return ok(await sb.from("blocks").select("blocked_id,blocked_username").order("created_at", { ascending: false })); },
    async block(id, name) { ok(await sb.from("blocks").upsert({ user_id: await uid(), blocked_id: id, blocked_username: name }, { ignoreDuplicates: true })); },
    async unblock(id) { ok(await sb.from("blocks").delete().eq("user_id", await uid()).eq("blocked_id", id)); },
    async deleteAccount() { await api("account", { action: "delete" }); await sb.auth.signOut({ scope: "local" }); },
    async aiConsent(what, agree) { await api("assistant", { action: "consent", what, agree }); },
    async saveAlerts(a) { await api("push", a); },
    async ask(question, history) { return (await api("assistant", { question, history })).answer; },
    async subscribe() { const { url } = await api("checkout", { origin: location.origin }); location.href = url; },
    async unsubscribe() { const { url } = await api("checkout", { origin: location.origin, portal: true }); location.href = url; },
    async videos() { return ok(await sb.from("guides").select("id,title,youtube").order("created_at")); },
    async admin(body) { return api("admin", body); }
  };
}

/* ---------- Demo: stays on this device, no accounts, scripted answers ---------- */
function demo() {
  const KEY = "mounjovy-demo";
  let S = { user: null, drug: null, dose: null, subscribed: false, logs: [], checkins: [], posts: [
    { id: 1, user_id: "ex1", username: "example_user_1", drug: "Mounjaro", topic: "side-effects", body: "Week 3 and the nausea has eased a lot. Smaller meals helped me.", status: "ok" },
    { id: 2, user_id: "ex2", username: "example_user_2", drug: "Wegovy", topic: "injection-day", body: "Anyone else get a bit of redness where they inject?", status: "ok" },
    { id: 3, user_id: "ex3", username: "example_user_3", drug: "Mounjaro", topic: "general", body: "Post offering to sell an unlicensed product.", status: "flag", reason: "Selling medicines" }
  ] };
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) S = s; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  return {
    demo: true,
    async signedIn() { return !!S.user; },
    async signUp(email, password, username) { S.user = username; save(); return {}; },
    async resendVerify() {},
    async signIn(email) { S.user = S.user || email.split("@")[0]; save(); },
    async signOut() { S.user = null; save(); },
    async profile() { return { id: "me", username: S.user, drug: S.drug, dose: S.dose, subscribed: S.subscribed, is_owner: true, approved: true, assistant: S.assistant_enabled !== false, ai_chat_at: S.ai_chat || null, ai_forum_at: S.ai_forum || null }; },
    // Demo back end: you plus two example members, so the admin page has something to show.
    async admin(b) {
      if (b.action === "check_ai") return { key: "Demo mode", pages: [] };
      S.members = S.members || [
        { id: "ex1", username: "example_member_1", email: "example1@example.com", drug: "Wegovy", dose: "0.5 mg", subscribed: true, approved: true, created_at: "2026-12-10" },
        { id: "ex2", username: "example_member_2", email: "example2@example.com", drug: "Mounjaro", dose: "2.5 mg", subscribed: false, approved: false, created_at: "2026-12-15" }
      ];
      if (b.action === "member") {
        const m = S.members.find(m => m.id === b.id);
        if (m) { if ("approved" in b) m.approved = b.approved; if ("subscribed" in b) m.subscribed = b.subscribed; }
        else if (b.id === "me" && "subscribed" in b) S.subscribed = b.subscribed;
      }
      if (b.action === "post") { const p = S.posts.find(p => String(p.id) === String(b.id)); if (p) p.status = b.status; }
      if (b.action === "setting") { if ("require_approval" in b) S.require_approval = b.require_approval; if ("free_access" in b) S.free_access = b.free_access; if ("assistant_enabled" in b) S.assistant_enabled = b.assistant_enabled; }
      if (b.action === "video") {
        S.videos = (S.videos || []).filter(v => v.title);
        if (b.remove) S.videos = S.videos.filter(v => String(v.id) !== String(b.id));
        else if (b.title && b.youtube) S.videos.push({ id: "g" + Date.now(), title: b.title, youtube: b.youtube });
      }
      save();
      return {
        members: [{ id: "me", username: S.user, email: "", drug: S.drug, dose: S.dose, subscribed: S.subscribed, approved: true, is_owner: true, created_at: new Date().toISOString() }, ...S.members],
        posts: S.posts.filter(p => p.status === "hold" || p.status === "flag").map(p => ({ ...p, created_at: p.created_at || null })),
        recent: S.posts.filter(p => p.status === "ok").map(p => ({ ...p, topic: p.topic || "general" })),
        videos: (S.videos || []).filter(v => v.title),
        require_approval: !!S.require_approval,
        free_access: S.free_access !== false,
        assistant_enabled: S.assistant_enabled !== false
      };
    },
    async videos() { return (S.videos || []).filter(v => v.title); },
    async saveProfile(p) { Object.assign(S, p); save(); },
    async logs() { return S.logs; },
    async addLog(dose, site) { S.logs.unshift({ taken_at: new Date().toISOString(), dose, site }); save(); },
    async deleteLog(log) { if (log) { S.logs = S.logs.filter(l => l.taken_at !== log.taken_at); save(); } },
    async checkins() { return S.checkins || []; },
    async addCheckin(c) { S.checkins = [{ id: "d" + Date.now(), ...c }, ...(S.checkins || [])].sort((a, b) => a.noted_at < b.noted_at ? 1 : -1); save(); },
    async deleteCheckin(c) { if (c) { S.checkins = (S.checkins || []).filter(k => k.id !== c.id); save(); } },
    async posts(topic) {
      const okPosts = S.posts.filter(p => p.status === "ok");
      return latestFirst(okPosts.filter(p => !p.parent_id && (p.topic || "general") === topic), okPosts.filter(r => r.parent_id));
    },
    async thread(id) {
      const post = S.posts.find(p => String(p.id) === String(id) && p.status === "ok");
      return post ? { post: { ...post, topic: post.topic || "general" }, replies: S.posts.filter(r => r.parent_id === post.id && r.status === "ok").reverse() } : null;
    },
    async topicCounts() { return S.posts.filter(p => p.status === "ok" && !p.parent_id).reduce((c, p) => { const t = p.topic || "general"; c[t] = (c[t] || 0) + 1; return c; }, {}); },
    async addPost(body, topic, parentId, ai, title) {
      if (ai) S.ai_forum = new Date().toISOString();
      const risky = /\b(sell|selling|buy|reta|retatrutide|double|dm me)\b/i.test(body);
      const id = Date.now();
      S.posts.unshift({ id, title: parentId ? null : title, user_id: "me", username: S.user, drug: S.drug, topic, parent_id: parentId ?? null, body, created_at: new Date().toISOString(), status: risky ? "hold" : "ok", reason: risky ? "Possible selling or dosing advice" : "" });
      save(); return { status: risky ? "hold" : "ok", id };
    },
    async flagged() { return S.posts.filter(p => p.status === "hold" || p.status === "flag"); },
    async setPostStatus(id, status) { const p = S.posts.find(p => p.id === id); if (p) p.status = status; save(); },
    async reportPost(id) { const p = S.posts.find(p => String(p.id) === String(id)); if (p) { p.status = "hold"; p.reason = "Reported by a member"; } save(); },
    async blocks() { return S.blocks || []; },
    async block(id, name) { S.blocks = (S.blocks || []).filter(b => b.blocked_id !== id); S.blocks.unshift({ blocked_id: id, blocked_username: name }); save(); },
    async unblock(id) { S.blocks = (S.blocks || []).filter(b => b.blocked_id !== id); save(); },
    async deleteAccount() { const me = S.user; S.posts = S.posts.filter(p => p.username !== me); Object.assign(S, { user: null, drug: null, dose: null, subscribed: false, logs: [], blocks: [] }); save(); },
    async aiConsent(what, agree) { S["ai_" + what] = agree ? new Date().toISOString() : null; save(); },
    async saveAlerts() {},
    async ask() { return "This is demo mode, so there is no live assistant yet. Once the app is connected, answers come from UK public medicine information, and anything worrying is passed to a pharmacist or doctor."; },
    async subscribe() { S.subscribed = true; save(); },
    async unsubscribe() { S.subscribed = false; save(); }
  };
}
