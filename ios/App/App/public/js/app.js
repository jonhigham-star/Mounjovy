import { CONFIG } from "./config.js";
import { DRUGS, SITES, VIDEOS, MORE_GUIDES, TOPICS } from "./data.js";
import { makeStore } from "./store.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = d => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

let store, P = null, authMode = "signup", notice = "", pick = {}, chat = [], confirmDel = null;
let D = { logs: [], posts: [], flagged: [], videos: [], counts: {}, thread: null };
let topic = null, postId = null;

const hero = (drug, dose, last, site, pop) => {
  const since = last ? Math.floor((Date.now() - last) / 864e5) : 0, left = last ? Math.max(0, 7 - since) : null;
  const C = 213.6, off = C * (1 - (last ? Math.min(1, since / 7) : 0));
  return `<section class="hero${pop ? " pop" : ""}"><div class="row between"><span class="pill glass">${esc(drug)} · ${esc(dose)}</span><button data-go="setup" class="glassbtn">Change</button></div>
  <div class="hero-main"><div><p class="eyebrow">Next pen day</p><p class="hero-big">${last ? fmt(last + 7 * 864e5) : "Log your first dose"}</p><p class="hero-sub">${left === null ? "Tap below after your injection" : left === 0 ? "Due today" : left === 1 ? "Tomorrow" : "In " + left + " days"} · ${esc(site)}</p></div>
  <svg class="ring" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="34" class="ring-bg"/><circle cx="42" cy="42" r="34" class="ring-fg" style="stroke-dasharray:${C};stroke-dashoffset:${off}"/><text x="42" y="42" class="ring-n">${left === null ? "–" : left}</text><text x="42" y="56" class="ring-l">days</text></svg></div>
  <button class="herobtn" id="logBtn">Log today's injection</button></section>`;
};
let lastR = null, justLogged = false;

const SUGGESTED = ["I feel sick after my injection. Is that normal?", "I missed my dose. What do I do?", "How should I store my pen?"];

const note = () => notice ? `<div class="note err" role="alert">${esc(notice)}</div>` : "";
const paywall = what => `<div class="panel"><h2>${what} is for subscribers</h2>
  <p class="muted">Guides, tracking and safety information stay free. The forum and the Mounjovy AI assistant are paid.</p>
  ${CONFIG.PRICE_LABEL ? `<p class="big">${esc(CONFIG.PRICE_LABEL)}</p>` : ""}
  <button class="primary block" id="subBtn">Subscribe</button></div>`;

const V = {
  welcome: () => `<h1>Your weekly pen, made simple.</h1>
    <p class="muted">Track your injections, watch how to use your pen, and get answers when you need them.</p>
    ${note()}
    <form class="panel" id="authForm">
      <label for="email">Email address</label><input id="email" type="email" required autocomplete="email" placeholder="you@example.com">
      <label for="password">Password</label><input id="password" type="password" required minlength="8" autocomplete="${authMode === "signup" ? "new-password" : "current-password"}" placeholder="At least 8 characters">
      ${authMode === "signup" ? `<label for="uname">Choose a username</label><input id="uname" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" placeholder="Letters, numbers and _ only">` : ""}
      <button class="primary block">${authMode === "signup" ? "Create account" : "Sign in"}</button>
      <button type="button" class="linkbtn" id="authToggle">${authMode === "signup" ? "I already have an account" : "Create a new account"}</button>
    </form>
    <p class="small muted">Mounjovy gives general information only. It does not replace your prescriber or pharmacist.</p>`,

  pending: () => `<h1>Thanks, ${esc(P.username)}. You're on the list.</h1>
    <div class="panel"><p>Your account is waiting for approval. You'll be able to use Mounjovy as soon as it's approved.</p>
    <div class="row"><button id="recheck" class="primary">Check again</button><button id="signOut">Sign out</button></div></div>`,

  setup: () => {
    const drug = pick.drug ?? P.drug, dose = pick.dose ?? P.dose;
    return `<h1>Which medicine are you on?</h1>${note()}
    <div class="panel"><div class="chips">${Object.keys(DRUGS).map(d => `<button class="chip" data-drug="${d}" aria-pressed="${drug === d}">${d}</button>`).join("")}</div>
    ${drug ? `<label>Your current dose</label><div class="chips">${DRUGS[drug].doses.map(d => `<button class="chip" data-dose="${d}" aria-pressed="${dose === d}">${d}</button>`).join("")}</div>
    <p class="small muted">Your prescriber sets your dose. This only tailors the guides you see.</p>` : ""}
    <button class="primary block" id="setupDone" ${drug && dose ? "" : "disabled"}>Continue</button></div>`;
  },

  home: () => {
    const last = D.logs[0], next = last ? new Date(new Date(last.taken_at).getTime() + 7 * 864e5) : null, site = SITES[D.logs.length % SITES.length];
    return `<h1>Hello, ${esc(P.username)}</h1>${note()}
    ${hero(P.drug, P.dose, last ? new Date(last.taken_at).getTime() : 0, site, justLogged)}
    <div class="panel"><h2>Your log</h2>${D.logs.length ? `<ul class="plain log">${D.logs.slice(0, 8).map(l => { const k = String(l.id ?? l.taken_at); return k === confirmDel
        ? `<li><span>Remove ${fmt(l.taken_at)}?</span><span class="row"><button class="small" data-del-yes="${esc(k)}">Yes, remove</button><button class="small" id="delNo">Keep</button></span></li>`
        : `<li><span>${fmt(l.taken_at)}</span><span>${esc(l.dose)}</span><span class="muted">${esc(l.site)}</span><button class="small" data-del="${esc(k)}" aria-label="Remove entry for ${fmt(l.taken_at)}">Remove</button></li>`; }).join("")}</ul>
      <p class="small muted">Logged one by mistake? Remove it and your next pen day goes back to what it was.</p>` : `<p class="muted">No injections logged yet. Your history will build up here.</p>`}</div>`;
  },

  guides: () => {
    const d = DRUGS[P.drug], vid = (D.videos.find(v => v.drug === P.drug && v.dose === P.dose) || {}).youtube || (VIDEOS[P.drug] || {})[P.dose];
    return `<h1>Using your ${esc(P.drug)} pen</h1>
    <p class="muted">${d.pen}. Showing guides for <strong>${esc(P.dose)}</strong>.</p>
    <div class="panel"><h2>Your injection, step by step</h2>
      ${vid ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}" title="How to inject ${esc(P.drug)} ${esc(P.dose)}" allowfullscreen loading="lazy"></iframe></div>` : `<div class="note info">Video for this dose is coming soon.</div>`}
      <ol class="steps">${d.steps.map(s => `<li>${s}</li>`).join("")}</ol>
      <p class="small">Outline only. Always follow the <a href="${d.leaflet}" target="_blank" rel="noopener">official patient leaflet</a> that came with your pen.</p></div>
    <div class="panel"><h2>More guides</h2><ul class="plain">${MORE_GUIDES.map(g => `<li><span>${g}</span><span class="pill hold">Soon</span></li>`).join("")}</ul></div>`;
  },

  forum: () => {
    if (!P.subscribed) return `<h1>Forum</h1>${note()}` + paywall("The forum");
    const who = p => `<div class="row between"><p class="small muted">${esc(p.username)}${p.created_at ? " · " + fmt(p.created_at) : ""}</p>${p.drug ? `<span class="pill">${esc(p.drug)}</span>` : ""}</div>`;
    // Level 3: one post with its replies.
    if (postId) {
      const th = D.thread, t = th && TOPICS.find(t => t.id === th.post.topic);
      if (!th) return `<div><button class="linkbtn" data-go="forum">‹ All topics</button><h1>Post not found</h1></div><p class="muted">This post may have been removed.</p>`;
      return `<div><button class="linkbtn" data-go="forum-${th.post.topic}">‹ ${t ? t.name : "Back"}</button></div>${note()}
        <div class="panel post-main">${who(th.post)}<p>${esc(th.post.body)}</p></div>
        <h2>${th.replies.length} ${th.replies.length === 1 ? "reply" : "replies"}</h2>
        ${th.replies.map(r => `<div class="panel reply">${who(r)}<p>${esc(r.body)}</p></div>`).join("") || `<p class="muted">No replies yet. Be the first.</p>`}
        <form class="panel" id="replyForm"><label for="replyText">Your reply</label><textarea id="replyText" rows="3" required maxlength="1000" placeholder="Share your experience, not medical advice"></textarea><button class="primary">Reply</button>
          <p class="small muted">Every reply is checked before it shows.</p></form>`;
    }
    const t = TOPICS.find(t => t.id === topic);
    // Level 1: the topics.
    if (!t) return `<h1>Forum</h1><p class="muted">Pick a topic to read and post.</p>${note()}
      ${TOPICS.map(t => `<button class="topic" data-go="forum-${t.id}"><span class="topic-ic" aria-hidden="true">${t.name[0]}</span><span class="topic-tx"><strong>${t.name}</strong><span class="small muted">${t.about}</span></span><span class="pill">${D.counts[t.id] || 0}</span></button>`).join("")}`;
    // Level 2: the posts in one topic.
    return `<div><button class="linkbtn" data-go="forum">‹ All topics</button><h1>${t.name}</h1><p class="muted">${t.about}</p></div>${note()}
      ${D.posts.map(p => `<button class="topic thread" data-go="post-${esc(p.id)}"><span class="topic-tx"><span class="small muted">${esc(p.username)}${p.created_at ? " · " + fmt(p.created_at) : ""}</span><span class="excerpt">${esc(p.body.length > 140 ? p.body.slice(0, 140) + "…" : p.body)}</span></span><span class="pill">${p.replies} ${p.replies === 1 ? "reply" : "replies"}</span></button>`).join("") || `<p class="muted">No posts in this topic yet. Start the first one below.</p>`}
      <form class="panel" id="postForm"><label for="postText">Start a new post in ${t.name}</label><textarea id="postText" rows="3" required maxlength="1000" placeholder="Share your experience, not medical advice"></textarea><button class="primary">Post</button>
        <p class="small muted">Every post is checked before it shows.</p></form>`;
  },

  assistant: () => !P.subscribed ? `<h1>Mounjovy AI assistant</h1>${note()}` + paywall("The assistant") : `<h1>Mounjovy AI assistant</h1>
    <div class="note warn">Not a pharmacist or doctor. General information from the patient leaflet only. In an emergency call 999.</div>${note()}
    <div class="panel">${chat.length ? chat.map(m => `<div class="msg ${m.role === "user" ? "me" : "ai"}">${esc(m.content).replace(/\n/g, "<br>")}</div>`).join("") : `<p class="muted">Ask a question about your pen or how you're feeling.</p>`}</div>
    <div class="chips">${SUGGESTED.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    <form class="panel" id="askForm"><label for="askText">Your question</label><textarea id="askText" rows="2" required maxlength="600"></textarea><button class="primary">Ask</button></form>`,

  more: () => `<h1>More</h1>${note()}
    <div class="panel"><h2>Stay safe: unlicensed products</h2>
      <div class="note crit">Retatrutide ("Reta") is not a licensed medicine in the UK. Anything sold under that name is illegal and unchecked.</div>
      <p class="small">The UK regulator, the MHRA, has seized fake and unlicensed weight loss pens made in illegal factories. You cannot know what is in them or how strong they are.</p>
      <ul class="plain"><li><span>Only use a pen prescribed for you and supplied by a registered pharmacy</span></li><li><span>Never buy from social media, beauty salons or a friend</span></li><li><span>Report side effects or a suspect product to the MHRA Yellow Card scheme</span></li></ul>
      <a href="https://yellowcard.mhra.gov.uk/" target="_blank" rel="noopener" class="small">MHRA Yellow Card scheme</a></div>
    ${CONFIG.PARTNERS.length ? `<div class="panel"><h2>Registered pharmacy partners</h2>${CONFIG.PARTNERS.map(p => `<p><a href="${esc(p.url)}" target="_blank" rel="noopener sponsored"><strong>${esc(p.name)}</strong></a><br><span class="small muted">${esc(p.text)}</span></p>`).join("")}<p class="small muted">Paid partnership.</p></div>` : ""}
    ${P.is_owner ? `<div class="panel"><div class="row between"><h2>Owner</h2><a href="admin.html">Open admin</a></div></div>
    <div class="panel"><div class="row between"><h2>Owner view: flagged posts</h2><span class="pill">${D.flagged.length} waiting</span></div>
      ${D.flagged.map(p => `<div class="note ${p.status === "flag" ? "crit" : "warn"}"><strong>${esc(p.reason || "Flagged")}</strong> · ${esc(p.username)}<br>${esc(p.body)}
        <div class="row" style="margin-top:8px"><button class="small" data-mod="ok" data-id="${esc(p.id)}">Approve</button><button class="small" data-mod="removed" data-id="${esc(p.id)}">Remove</button></div></div>`).join("") || `<p class="muted">Nothing waiting.</p>`}</div>` : ""}
    <div class="panel"><p class="small">Signed in as <strong>${esc(P.username)}</strong> · Subscription: <strong>${(P.paid ?? P.subscribed) ? "active" : "none"}</strong></p>
      <div class="row">${(P.paid ?? P.subscribed) ? `<button id="unsub">Manage subscription</button>` : ""}<button id="signOut">Sign out</button></div></div>`
};

async function render() {
  const h = (location.hash || "").slice(1);
  topic = h.startsWith("forum-") ? h.slice(6) : null;
  postId = h.startsWith("post-") ? h.slice(5) : null;
  let r = h.startsWith("forum") || postId ? "forum" : h;
  try {
    if (!(await store.signedIn())) { P = null; r = "welcome"; }
    else {
      P = await store.profile();
      if (P.approved === false) r = "pending";
      else if (!P.drug || !P.dose || r === "setup") r = "setup"; else if (!V[r] || r === "welcome" || r === "pending") r = "home";
      if (r === "home") D.logs = await store.logs();
      if (r === "guides") D.videos = await store.videos().catch(() => []);
      if (r === "forum" && P.subscribed) { if (postId) D.thread = await store.thread(postId); else if (topic) D.posts = await store.posts(topic); else D.counts = await store.topicCounts(); }
      if (r === "more" && P.is_owner) D.flagged = await store.flagged();
    }
  } catch (e) { notice = e.message; if (!P) r = "welcome"; }
  const key = r + (topic || "") + (postId || ""); $("view").classList.toggle("enter", key !== lastR); lastR = key;
  $("view").innerHTML = V[r]();
  justLogged = false;
  $("tabs").hidden = r === "welcome" || r === "setup" || r === "pending";
  document.querySelectorAll("nav button").forEach(b => b.dataset.go === r ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  notice = "";
}
const go = h => { if (location.hash.slice(1) === h) render(); else location.hash = h; };
const act = async fn => { try { await fn(); } catch (e) { notice = e.message; } await render(); };

async function ask(q) {
  chat.push({ role: "user", content: q });
  await render();
  try { chat.push({ role: "assistant", content: await store.ask(q, chat.slice(-9, -1)) }); }
  catch (e) { chat.pop(); notice = e.message; }
  await render();
  window.scrollTo(0, document.body.scrollHeight);
}

document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.go) return go(b.dataset.go);
  if (b.dataset.drug) { pick = { drug: b.dataset.drug, dose: null }; return render(); }
  if (b.dataset.dose) { pick.dose = b.dataset.dose; pick.drug = pick.drug ?? P.drug; return render(); }
  if (b.dataset.q) return ask(b.dataset.q);
  if (b.dataset.mod) return act(() => store.setPostStatus(isNaN(b.dataset.id) ? b.dataset.id : Number(b.dataset.id), b.dataset.mod));
  if (b.dataset.del) { confirmDel = b.dataset.del; return render(); }
  if (b.id === "delNo") { confirmDel = null; return render(); }
  if (b.dataset.delYes) return act(async () => { const k = b.dataset.delYes; confirmDel = null; await store.deleteLog(D.logs.find(l => String(l.id ?? l.taken_at) === k)); });
  if (b.id === "recheck") return render();
  if (b.id === "authToggle") { authMode = authMode === "signup" ? "signin" : "signup"; return render(); }
  if (b.id === "setupDone") return act(async () => { await store.saveProfile({ drug: pick.drug ?? P.drug, dose: pick.dose ?? P.dose }); pick = {}; location.hash = "home"; });
  if (b.id === "logBtn") return act(() => { justLogged = true; return store.addLog(P.dose, SITES[D.logs.length % SITES.length]); });
  if (b.id === "subBtn") return act(() => store.subscribe());
  if (b.id === "unsub") return act(() => store.unsubscribe());
  if (b.id === "signOut") return act(async () => { await store.signOut(); chat = []; location.hash = ""; });
});

document.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "authForm") {
    const email = $("email").value.trim(), pw = $("password").value;
    return act(() => authMode === "signup" ? store.signUp(email, pw, $("uname").value.trim()) : store.signIn(email, pw));
  }
  if (e.target.id === "postForm") {
    const t = $("postText").value.trim(); if (!t) return;
    return act(async () => { const r = await store.addPost(t, topic || "general"); if (r.status !== "ok") notice = "Thanks. Your post is being reviewed before it appears."; });
  }
  if (e.target.id === "replyForm") {
    const t = $("replyText").value.trim(); if (!t || !D.thread) return;
    return act(async () => { const r = await store.addPost(t, D.thread.post.topic, D.thread.post.id); if (r.status !== "ok") notice = "Thanks. Your reply is being reviewed before it appears."; });
  }
  if (e.target.id === "askForm") { const q = $("askText").value.trim(); if (q) ask(q); }
});

addEventListener("hashchange", render);
try { store = await makeStore(CONFIG); $("modeTag").hidden = !store.demo; await render(); }
catch (e) { $("view").innerHTML = `<div class="note err">Mounjovy could not start. Check your connection and reload.</div>`; }
