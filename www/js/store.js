// One interface, two back ends: Supabase when configured, the device's own storage otherwise.
export async function makeStore(cfg) {
  return cfg.SUPABASE_URL ? live(cfg) : demo();
}

/* ---------- Live: Supabase + server functions ---------- */
async function live(cfg) {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm");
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
    if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
    return j;
  };
  return {
    demo: false,
    async signedIn() { return !!(await session()); },
    async signUp(email, password, username) {
      const d = ok(await sb.auth.signUp({ email, password, options: { data: { username } } }));
      if (!d.session) throw new Error("Check your email to confirm your account, then sign in.");
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async profile() { return ok(await sb.from("profiles").select("*").eq("id", await uid()).single()); },
    async saveProfile(p) { ok(await sb.from("profiles").update(p).eq("id", await uid())); },
    async logs() { return ok(await sb.from("logs").select("*").order("taken_at", { ascending: false }).limit(20)); },
    async addLog(dose, site) { ok(await sb.from("logs").insert({ user_id: await uid(), dose, site })); },
    async deleteLog(log) { if (log) ok(await sb.from("logs").delete().eq("id", log.id)); },
    async posts(drug) {
      return ok(await sb.from("posts").select("id,username,body,created_at").eq("drug", drug).eq("status", "ok")
        .order("created_at", { ascending: false }).limit(50));
    },
    async addPost(body) { return api("moderate", { body }); },
    async flagged() {
      return ok(await sb.from("posts").select("*").in("status", ["hold", "flag"]).order("created_at", { ascending: false }));
    },
    async setPostStatus(id, status) { ok(await sb.from("posts").update({ status }).eq("id", id)); },
    async ask(question, history) { return (await api("assistant", { question, history })).answer; },
    async subscribe() { const { url } = await api("checkout", { origin: location.origin }); location.href = url; },
    async unsubscribe() { const { url } = await api("checkout", { origin: location.origin, portal: true }); location.href = url; },
    async videos() { return ok(await sb.from("videos").select("drug,dose,youtube")); },
    async admin(body) { return api("admin", body); }
  };
}

/* ---------- Demo: stays on this device, no accounts, scripted answers ---------- */
function demo() {
  const KEY = "mounjovy-demo";
  let S = { user: null, drug: null, dose: null, subscribed: false, logs: [], posts: [
    { id: 1, username: "example_user_1", drug: "Mounjaro", body: "Week 3 and the nausea has eased a lot. Smaller meals helped me.", status: "ok" },
    { id: 2, username: "example_user_2", drug: "Wegovy", body: "Anyone else get a bit of redness where they inject?", status: "ok" },
    { id: 3, username: "example_user_3", drug: "Mounjaro", body: "Post offering to sell an unlicensed product.", status: "flag", reason: "Selling medicines" }
  ] };
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) S = s; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  return {
    demo: true,
    async signedIn() { return !!S.user; },
    async signUp(email, password, username) { S.user = username; save(); },
    async signIn(email) { S.user = S.user || email.split("@")[0]; save(); },
    async signOut() { S.user = null; save(); },
    async profile() { return { username: S.user, drug: S.drug, dose: S.dose, subscribed: S.subscribed, is_owner: true, approved: true }; },
    // Demo back end: you plus two example members, so the admin page has something to show.
    async admin(b) {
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
      if (b.action === "setting") S.require_approval = b.require_approval;
      if (b.action === "video") {
        S.videos = (S.videos || []).filter(v => !(v.drug === b.drug && v.dose === b.dose));
        if (b.youtube) S.videos.push({ drug: b.drug, dose: b.dose, youtube: b.youtube });
      }
      save();
      return {
        members: [{ id: "me", username: S.user, email: "", drug: S.drug, dose: S.dose, subscribed: S.subscribed, approved: true, is_owner: true, created_at: new Date().toISOString() }, ...S.members],
        posts: S.posts.filter(p => p.status === "hold" || p.status === "flag").map(p => ({ ...p, created_at: p.created_at || null })),
        videos: S.videos || [],
        require_approval: !!S.require_approval
      };
    },
    async videos() { return S.videos || []; },
    async saveProfile(p) { Object.assign(S, p); save(); },
    async logs() { return S.logs; },
    async addLog(dose, site) { S.logs.unshift({ taken_at: new Date().toISOString(), dose, site }); save(); },
    async deleteLog(log) { if (log) { S.logs = S.logs.filter(l => l.taken_at !== log.taken_at); save(); } },
    async posts(drug) { return S.posts.filter(p => p.status === "ok" && p.drug === drug); },
    async addPost(body) {
      const risky = /\b(sell|selling|buy|reta|retatrutide|double|dm me)\b/i.test(body);
      S.posts.unshift({ id: Date.now(), username: S.user, drug: S.drug, body, status: risky ? "hold" : "ok", reason: risky ? "Possible selling or dosing advice" : "" });
      save(); return { status: risky ? "hold" : "ok" };
    },
    async flagged() { return S.posts.filter(p => p.status === "hold" || p.status === "flag"); },
    async setPostStatus(id, status) { const p = S.posts.find(p => p.id === id); if (p) p.status = status; save(); },
    async ask() { return "This is demo mode, so there is no live assistant yet. Once the app is connected, answers come from the official patient leaflet, and anything worrying is passed to a pharmacist or doctor."; },
    async subscribe() { S.subscribed = true; save(); },
    async unsubscribe() { S.subscribed = false; save(); }
  };
}
