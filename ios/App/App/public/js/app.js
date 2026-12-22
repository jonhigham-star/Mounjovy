import { CONFIG } from "./config.js";
import { DRUGS, SITES, TOPICS, EFFECTS, SLIDES } from "./data.js";
import { makeStore } from "./store.js";
import * as phone from "./phone.js";
import { UNITS, getUnit, setUnit, wt, signed, toKg, stats, rotation, effectsByDose, chart, card, CW } from "./progress.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = d => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const fmtS = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const localDate = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

let store, P = null, authMode = "signup", notice = "", pick = {}, chat = [], confirmDel = null;
let D = { logs: [], checkins: [], posts: [], flagged: [], videos: [], counts: {}, thread: null, blocks: [] };
// Forum pages visited, for Back and Forward. "at" is the one on show; "spots" remembers how far down each page was.
let trail = [], at = -1, spots = {}, page = "";
let topic = null, postId = null, confirmDelAcc = false, verify = null, sent = false;
const SITE = CONFIG.API_BASE || "";
const TM = "Mounjaro® is a registered trade mark of Eli Lilly and Company. Wegovy® is a registered trade mark of Novo Nordisk A/S. Mounjovy is independent and is not affiliated with, endorsed by or sponsored by either company.";
const legal = `<a href="${SITE}/terms.html" target="_blank" rel="noopener">Terms</a> and <a href="${SITE}/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>`;
let phoneInfo = null;
let intro = true, slideTimer = null, logging = false, siteSel = null, chartPts = [], chartI = -1, shareUrl = "";

// Drawings for the slides shown before sign-in.
const ART = {
  ring: `<svg viewBox="0 0 200 150" aria-hidden="true"><circle cx="100" cy="75" r="52" class="a-dim" stroke-width="12"/><circle cx="100" cy="75" r="52" class="a-glow a-draw" stroke-width="12" pathLength="100" stroke-dasharray="100" stroke-dashoffset="43" transform="rotate(-90 100 75)"/><text x="100" y="80" class="a-num">3</text><text x="100" y="100" class="a-lab">DAYS</text></svg>`,
  chart: `<svg viewBox="0 0 200 150" aria-hidden="true"><path class="a-dim" stroke-width="2" stroke-dasharray="5 5" d="M70 18v112M132 18v112"/><text x="70" y="12" class="a-lab">5 MG</text><text x="132" y="12" class="a-lab">7.5 MG</text><path class="a-glow a-draw" stroke-width="5" pathLength="100" stroke-dasharray="100" d="M14 34C40 38 50 58 70 62s40 26 62 34 34 18 54 22"/><circle cx="186" cy="118" r="8" class="a-fill"/></svg>`,
  play: `<svg viewBox="0 0 200 150" aria-hidden="true"><rect x="26" y="16" width="148" height="92" rx="20" class="a-dim" stroke-width="4"/><path class="a-fill" d="M88 42v40l34-20z"/><path class="a-dim" stroke-width="6" d="M34 132h132"/><path class="a-glow a-draw" stroke-width="6" pathLength="100" stroke-dasharray="100" d="M34 132h132" style="stroke-dashoffset:55"/></svg>`,
  chat: `<svg viewBox="0 0 200 150" aria-hidden="true"><path class="a-dim" stroke-width="4" d="M24 24h92a14 14 0 0 1 14 14v30a14 14 0 0 1-14 14H62l-22 18V82H24a14 14 0 0 1-14-14V38a14 14 0 0 1 14-14z" transform="translate(4 0)"/><path class="a-glow" stroke-width="4" d="M92 70h80a14 14 0 0 1 14 14v26a14 14 0 0 1-14 14h-12v16l-20-16H92a14 14 0 0 1-14-14V84a14 14 0 0 1 14-14z"/><path class="a-fill" d="M132 82l4.5 11.5L148 98l-11.500 4.5L132 114l-4.5-11.5L116 98l11.500-4.500z"/></svg>`
};

const sitePick = rot => `<div class="sitepick"><p class="eyebrow">Where did you inject?</p>
  <div class="sites">${rot.sites.map(s => `<button class="site" data-site="${esc(s.name)}" aria-pressed="${s.name === siteSel}"><strong>${esc(s.name)}</strong><small>${s.name === rot.next ? "Next in rotation" : s.last ? "Last used " + fmtS(s.last) : "Not used yet"}</small></button>`).join("")}</div>
  <div class="row nowrap"><button class="herobtn" id="logConfirm">Save injection</button><button class="glassbtn" id="logCancel">Cancel</button></div></div>`;
const pct = n => (n < 0 ? "−" : n > 0 ? "+" : "") + Math.abs(n).toFixed(1) + "%";
const tiles = st => `<div class="tiles"><div><p class="tile-n">${signed(st.change)}</p><p class="small muted">since ${fmtS(st.first.t)}</p></div>
  <div><p class="tile-n">${pct(st.pct)}</p><p class="small muted">of start weight</p></div>
  <div><p class="tile-n">${st.perWeek == null ? "–" : signed(st.perWeek)}</p><p class="small muted">a week, on average</p></div></div>`;

const hero = (drug, dose, last, rot, pop) => {
  const since = last ? Math.floor((Date.now() - last) / 864e5) : 0, left = last ? Math.max(0, 7 - since) : null;
  const C = 213.6, off = C * (1 - (last ? Math.min(1, since / 7) : 0));
  return `<section class="hero${pop ? " pop" : ""}"><div class="row between"><span class="pill glass">${esc(drug)} · ${esc(dose)}</span><button data-go="setup" class="glassbtn">Change</button></div>
  <div class="hero-main"><div><p class="eyebrow">Next pen day</p><p class="hero-big">${last ? fmt(last + 7 * 864e5) : "Log your first dose"}</p><p class="hero-sub">${left === null ? "Tap below after your injection" : left === 0 ? "Due today" : left === 1 ? "Tomorrow" : "In " + left + " days"} · ${esc(rot.next)}</p></div>
  <svg class="ring" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="34" class="ring-bg"/><circle cx="42" cy="42" r="34" class="ring-fg" style="stroke-dasharray:${C};stroke-dashoffset:${off}"/><text x="42" y="42" class="ring-n">${left === null ? "–" : left}</text><text x="42" y="56" class="ring-l">days</text></svg></div>
  ${logging ? sitePick(rot) : `<button class="herobtn" id="logBtn">Log today's injection</button>`}</section>`;
};
let lastR = null, justLogged = false;

const SUGGESTED = ["I feel sick after my injection. What helps?", "I missed my injection. What do I do?", "What should I eat on this medicine?", "I'm constipated. What can I do?", "How should I store my pen?"];

const note = () => notice ? `<div class="note err" role="alert">${esc(notice)}</div>` : "";
const paywall = what => `<div class="panel"><h2>${what} is for subscribers</h2>
  <p class="muted">Guides, tracking and safety information stay free. The forum and the Mounjovy AI assistant are paid.</p>
  ${CONFIG.PRICE_LABEL ? `<p class="big">${esc(CONFIG.PRICE_LABEL)}</p>` : ""}
  <button class="primary block" id="subBtn">Subscribe</button></div>`;

// Asked once: may Anthropic's AI check this member's posts? If not, a person does it.
const aiTick = () => P.ai_forum_at ? "" : `<label class="check" for="aiPost"><input type="checkbox" id="aiPost"><span>Let Anthropic's AI check my posts, so they can appear straight away. It sees the text of the post, not my name. If I leave this unticked, a person checks them and it takes longer.</span></label>`;
const aiOk = () => !!$("aiPost")?.checked;
const phonePanel = () => { const p = phone.prefs(), i = phoneInfo; return `<div class="panel"><h2>Notifications and app lock</h2>
      <label class="check" for="setRemind"><input type="checkbox" id="setRemind" ${p.remind ? "checked" : ""}><span><strong>Pen-day reminders</strong><br>A notification on the day your next injection is due, and one the day after if you haven't logged it.</span></label>
      ${!i.allowed && (p.remind || p.replies || p.videos) ? `<div class="note warn">Notifications are switched off for Mounjovy. Turn them on in your phone's settings, under Notifications.</div>` : ""}
      ${p.remind ? `
      <label for="setTime">Remind me at</label><input type="time" id="setTime" value="${esc(p.time)}" required>
      <label class="check" for="setEve"><input type="checkbox" id="setEve" ${p.eve ? "checked" : ""}><span>Remind me the day before as well</span></label>
      ${i.due ? "" : `<p class="small muted">Log your first injection and your reminders start from there.</p>`}` : ""}
      <label class="check" for="setReplies"><input type="checkbox" id="setReplies" ${p.replies ? "checked" : ""}><span><strong>Forum replies</strong><br>A notification when someone replies in a topic you started.</span></label>
      <label class="check" for="setVideos"><input type="checkbox" id="setVideos" ${p.videos ? "checked" : ""}><span><strong>New guide videos</strong><br>A notification when a new video is added to Guides.</span></label>
      <label class="check" for="setLock"><input type="checkbox" id="setLock" ${p.lock ? "checked" : ""}><span><strong>App lock</strong><br>Ask for ${esc(i.lock)} when the app is opened, or after a minute away from it.</span></label>
      <p class="small muted">Reminders and the app lock stay on this phone. Notifications never name your medicine or show what anyone wrote.</p></div>`; };

// Offered once on the Forum and Guides tabs of the phone app.
const alertNudge = () => { const p = phone.prefs(); return phone.isPhone() && !p.replies && !p.videos && !p.askedAlerts ? `<div class="panel"><h2>Get told what's new</h2><p class="muted">Get a notification when someone replies in a topic you started, or when a new guide video is added.</p>
  <div class="row"><button class="primary" id="alertsOn">Turn on</button><button id="alertsNo">Not now</button></div></div>` : ""; };

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const seen = p => !D.blocks.some(b => b.blocked_id === p.user_id);
// Posts from before topics had titles use their first words.
const titleOf = p => p.title || (p.body.length > 60 ? p.body.slice(0, 59).trimEnd() + "…" : p.body);
let creating = false, draft = {};
const clock = d => { const x = new Date(d); return (x.toDateString() === new Date().toDateString() ? "" : fmtS(x) + ", ") + x.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
// The chat: the first message, then everyone's replies. Yours sit on the right.
const messages = () => [D.thread.post, ...D.thread.replies.filter(seen)].map(m => { const me = m.user_id === P.id; return `<div class="bubble${me ? " mine" : ""}"><p class="small who"><strong>${me ? "You" : esc(m.username)}</strong>${m.drug ? ` · ${esc(m.drug)}` : ""}${m.created_at ? " · " + clock(m.created_at) : ""}</p><p>${esc(m.body).replace(/\n/g, "<br>")}</p>${m.user_id && !me ? `<div class="row postacts"><button class="linkbtn" data-report="${esc(m.id)}">Report</button><button class="linkbtn" data-block="${esc(m.user_id)}" data-name="${esc(m.username)}">Block</button></div>` : ""}</div>`; }).join("");
// While a topic is open, new messages appear by themselves without disturbing anything being typed.
setInterval(async () => {
  const id = postId; if (!id || document.hidden || !D.thread || !$("msgs")) return;
  try {
    const th = await store.thread(id); if (!th || id !== postId || !$("msgs")) return;
    const key = x => [x.post, ...x.replies].map(m => m.id).join(); if (key(th) === key(D.thread)) return;
    const end = $("msgs").getBoundingClientRect().bottom, low = end <= innerHeight; D.thread = th; $("msgs").innerHTML = messages();
    if (low) scrollBy(0, $("msgs").getBoundingClientRect().bottom - end);
  } catch (e) {}
}, 12000);

const forumBar = up => `<div class="fbar"><button class="small" id="fBack" ${at > 0 ? "" : "disabled"}>‹ Back</button><button class="small" id="fNext" ${at < trail.length - 1 ? "" : "disabled"}>Forward ›</button>${up ? `<button class="small up" data-go="forum">All sections</button>` : ""}</div>`;
// Keeps the trail in step however someone moves: these buttons, a link, a swipe or a notification.
function follow(h) {
  if (h === trail[at]) return;
  if (at < 0) { // Arrived part-way in, so fill in the pages above for Back to use.
    const t = postId ? D.thread?.post.topic : null;
    trail = [...new Set(["forum", ...(t ? ["forum-" + t] : []), h])]; at = trail.length - 1;
  } else if (h === trail[at - 1]) at--;
  else if (h === trail[at + 1]) at++;
  else { trail = [...trail.slice(0, at + 1), h].slice(-50); at = trail.length - 1; delete spots[h]; }
}

const V = {
  welcome: () => intro ? `<div class="slides" id="slides" tabindex="0" aria-label="What Mounjovy does">${SLIDES.map(s => `<section class="slide hero"><div class="art">${ART[s.art]}</div><div><h2>${s.title}</h2><p>${s.text}</p></div></section>`).join("")}</div>
    <div class="dots" id="dots" aria-hidden="true">${SLIDES.map((s, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</div>
    ${note()}
    <button class="primary block" id="startBtn">Get started</button>
    <button class="linkbtn center" id="haveBtn">I already have an account</button>
    <p class="small muted center">Guides and tracking are free. The forum and AI assistant are for subscribers.<br>Mounjovy gives general information only. It does not replace your prescriber or pharmacist.</p>`
  : verify ? `<div><h1>Check your email</h1></div>
    ${note()}
    <div class="panel"><p>We've sent a verification link to <strong>${esc(verify)}</strong>.</p>
      <p class="muted">Open the email and tap the link to confirm your address, then come back here and sign in. It can take a minute to arrive. Check your junk folder too.</p>
      ${sent ? `<div class="note info">We've sent it again.</div>` : ""}
      <button class="primary block" id="verifyDone">I've confirmed, sign me in</button>
      <button class="linkbtn" id="verifyResend">Send the email again</button>
      <button class="linkbtn" id="verifyBack">Use a different email</button></div>`
  : `<div><button class="linkbtn" id="introBtn">‹ What is Mounjovy?</button><h1>${authMode === "signup" ? "Create your account" : "Welcome back"}</h1></div>
    <p class="muted">Your GLP-1 pen tracker: injections, progress, pen guides, a forum and an AI assistant.</p>
    ${note()}
    <form class="panel" id="authForm">
      <label for="email">Email address</label><input id="email" type="email" required autocomplete="email" placeholder="you@example.com">
      <label for="password">Password</label><input id="password" type="password" required minlength="8" autocomplete="${authMode === "signup" ? "new-password" : "current-password"}" placeholder="At least 8 characters">
      ${authMode === "signup" ? `<label for="uname">Choose a username</label><input id="uname" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" placeholder="Letters, numbers and _ only">
      <label class="check" for="agree"><input type="checkbox" id="agree" required><span>I'm 18 or over and I agree to the ${legal}, including Mounjovy storing the health information I enter.</span></label>` : ""}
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
    const last = D.logs[0], rot = rotation(D.logs, SITES), st = stats(D.checkins);
    return `<h1>Hello, ${esc(P.username)}</h1>${note()}
    ${hero(P.drug, P.dose, last ? new Date(last.taken_at).getTime() : 0, rot, justLogged)}
    ${phone.isPhone() && last && !phone.prefs().remind && !phone.prefs().asked ? `<div class="panel"><h2>Never miss a pen day</h2><p class="muted">Get a reminder on your phone when your next one is due.</p>
      <div class="row"><button class="primary" id="remindOn">Remind me</button><button id="remindNo">Not now</button></div></div>` : ""}
    <div class="panel"><div class="row between"><h2>Your progress</h2>${st.w.length ? `<button class="small" data-go="progress">Open</button>` : ""}</div>
      ${st.w.length > 1 ? tiles(st) : st.w.length ? `<p class="muted">Starting weight ${wt(st.first.kg)}. Add another check-in to start your chart.</p>` : `<p class="muted">Add your weight and how you're feeling. Your chart builds from there, with each dose change marked on it.</p>`}
      <button class="primary block" data-go="progress">${D.checkins.length ? "Add a check-in" : "Start tracking"}</button></div>
    <div class="panel"><h2>Your log</h2>${D.logs.length ? `<ul class="plain log">${D.logs.slice(0, 8).map(l => { const k = String(l.id ?? l.taken_at); return k === confirmDel
        ? `<li><span>Remove ${fmt(l.taken_at)}?</span><span class="row"><button class="small" data-del-yes="${esc(k)}">Yes, remove</button><button class="small" id="delNo">Keep</button></span></li>`
        : `<li><span>${fmt(l.taken_at)}</span><span>${esc(l.dose)}</span><span class="muted">${esc(l.site)}</span><button class="small" data-del="${esc(k)}" aria-label="Remove entry for ${fmt(l.taken_at)}">Remove</button></li>`; }).join("")}</ul>
      <p class="small muted">Logged one by mistake? Remove it and your next pen day goes back to what it was.</p>` : `<p class="muted">No injections logged yet. Your history will build up here.</p>`}</div>`;
  },

  progress: () => {
    const st = stats(D.checkins), u = getUnit(), rot = rotation(D.logs, SITES), fx = effectsByDose(D.checkins, D.logs, P.dose), today = localDate();
    const c = st.w.length ? chart(st.w, D.logs) : null; chartPts = c ? c.pts : []; chartI = -1;
    const doses = [...DRUGS[P.drug].doses.filter(d => fx[d]), ...Object.keys(fx).filter(d => !DRUGS[P.drug].doses.includes(d))];
    return `<div><button class="linkbtn" data-go="home">‹ Home</button><h1>Your progress</h1></div>${note()}
    ${shareUrl ? `<div class="panel"><h2>Your progress picture</h2><img class="shareimg" src="${shareUrl}" alt="Picture of your progress chart">
      <p class="small muted">Press and hold the picture to save or share it. It shows the change and the shape of your chart, not your weight, name or medicine.</p>
      <div class="row"><a class="btn" href="${shareUrl}" download="mounjovy-progress.png">Save picture</a><button id="shareClose">Close</button></div></div>` : ""}
    <div class="panel"><div class="row between"><h2>Weight</h2><div class="seg" role="group" aria-label="Units">${Object.keys(UNITS).map(k => `<button data-unit="${k}" aria-pressed="${k === u}">${UNITS[k]}</button>`).join("")}</div></div>
      ${st.w.length > 1 ? tiles(st) : ""}
      ${c ? `<div class="chart" id="chart">${c.svg}<div class="tip" id="tip" hidden></div></div>${D.logs.length ? `<p class="small muted">Dashed lines mark your first logged injection and each change of dose.</p>` : ""}` : `<p class="muted">No weights yet. Add your first one below and your chart starts here.</p>`}
      ${st.w.length > 1 ? `<button id="shareBtn">Share my progress</button>` : ""}</div>
    <form class="panel" id="checkForm"><h2>Add a check-in</h2>
      <label for="ckW">Weight <span class="muted">(optional)</span></label>
      ${u === "st" ? `<div class="row nowrap"><input id="ckW" inputmode="numeric" placeholder="st" aria-label="Stones"><input id="ckW2" inputmode="decimal" placeholder="lb" aria-label="Pounds"></div>` : `<input id="ckW" inputmode="decimal" placeholder="${u}">`}
      <label>Any side effects? <span class="muted">(optional)</span></label>
      <div class="chips">${EFFECTS.map(e => `<button type="button" class="chip sm" data-fx="${esc(e)}" aria-pressed="false">${esc(e)}</button>`).join("")}</div>
      <label for="ckD">Date</label><input id="ckD" type="date" value="${today}" max="${today}">
      <button class="primary block">Save check-in</button>
      <p class="small muted">If a side effect is severe or worrying, speak to your prescriber or pharmacist, or call 111. In an emergency call 999.</p></form>
    ${doses.length ? `<div class="panel"><h2>Side effects by dose</h2><ul class="plain">${doses.map(d => `<li><span class="nw"><strong>${esc(d)}</strong></span><span class="muted fxs">${Object.entries(fx[d]).sort((a, b) => b[1] - a[1]).map(([e, n]) => `${esc(e)} ×${n}`).join(" · ")}</span></li>`).join("")}</ul>
      <p class="small muted">How many check-ins mentioned each one while you were on that dose. Useful to show your prescriber.</p></div>` : ""}
    ${D.logs.length ? `<div class="panel"><h2>Injection sites</h2><div class="sitegrid">${rot.sites.map(s => `<div class="sitecard${s.name === rot.next ? " next" : ""}"><strong>${esc(s.name)}</strong><span class="small muted">${s.count ? s.count + (s.count === 1 ? " time" : " times") + " · last " + fmtS(s.last) : "Not used yet"}</span>${s.name === rot.next ? `<span class="pill">Next</span>` : ""}</div>`).join("")}</div></div>` : ""}
    ${D.checkins.length ? `<div class="panel"><h2>History</h2><ul class="plain log">${D.checkins.slice(0, 40).map(c => { const k = "c:" + c.id; return k === confirmDel
        ? `<li><span>Remove ${fmtS(c.noted_at)}?</span><span class="row"><button class="small" data-del-yes="${esc(k)}">Yes, remove</button><button class="small" id="delNo">Keep</button></span></li>`
        : `<li><span>${fmtS(c.noted_at)}</span><span>${c.weight_kg != null ? wt(+c.weight_kg) : ""}</span><span class="muted fxs">${esc((c.effects || []).join(", "))}</span><button class="small" data-del="${esc(k)}" aria-label="Remove check-in for ${fmtS(c.noted_at)}">Remove</button></li>`; }).join("")}</ul></div>` : ""}`;
  },

  guides: () => {
    const d = DRUGS[P.drug], vids = D.videos || [];
    return `<h1>Guides</h1>
    <p class="muted">Short videos to watch whenever you need them.</p>${note()}${alertNudge()}
    ${vids.length ? vids.map(v => `<div class="panel"><h2>${esc(v.title)}</h2>
      <div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.youtube)}" title="${esc(v.title)}" allowfullscreen loading="lazy"></iframe></div></div>`).join("")
      : `<div class="panel"><div class="note info">Guide videos are coming soon.</div></div>`}
    <div class="panel"><h2>Using your ${esc(P.drug)} pen, step by step</h2>
      <p class="small muted">${d.pen}.</p>
      <ol class="steps">${d.steps.map(s => `<li>${s}</li>`).join("")}</ol>
      <p class="small">Outline only. Always follow the <a href="${d.leaflet}" target="_blank" rel="noopener">official patient leaflet</a> that came with your pen.</p></div>`;
  },

  forum: () => {
    if (!P.subscribed) return `<h1>Forum</h1>${note()}` + paywall("The forum");
    // Level 3: one topic and the chat inside it.
    if (postId) {
      const th = D.thread, t = th && TOPICS.find(t => t.id === th.post.topic);
      if (!th || !seen(th.post)) return `${forumBar(true)}<h1>Topic not found</h1><p class="muted">This topic may have been removed.</p>`;
      const list = D.posts.filter(seen), i = list.findIndex(p => String(p.id) === String(th.post.id)), prev = list[i - 1], next = i < 0 ? null : list[i + 1];
      return `${forumBar(true)}<div>${t ? `<p class="small muted">In <button class="linkbtn" data-go="forum-${t.id}">${t.name}</button></p>` : ""}<h1 class="ttl">${esc(titleOf(th.post))}</h1></div>${note()}
        <div class="chat" id="msgs" role="log" aria-label="Messages">${messages()}</div>
        <form class="panel" id="replyForm"><label for="replyText">Your message</label><textarea id="replyText" rows="2" required maxlength="1000" placeholder="Share your experience, not medical advice">${esc(draft.reply || "")}</textarea>${aiTick()}<button class="primary">Send</button>
          <p class="small muted">Every message is checked before it shows.</p></form>
        ${prev || next ? `<div class="row between"><button data-go="post-${esc(prev?.id)}" ${prev ? "" : "disabled"}>‹ Previous topic</button><button data-go="post-${esc(next?.id)}" ${next ? "" : "disabled"}>Next topic ›</button></div>` : ""}`;
    }
    const t = TOPICS.find(t => t.id === topic);
    // Level 1: the sections.
    if (!t) return `${forumBar(false)}<h1>Forum</h1><p class="muted">Pick a section, then join a topic or create your own.</p>${note()}${alertNudge()}
      ${TOPICS.map(t => `<button class="topic" data-go="forum-${t.id}"><span class="topic-ic" aria-hidden="true">${t.name[0]}</span><span class="topic-tx"><strong>${t.name}</strong><span class="small muted">${t.about}</span></span><span class="pill">${plural(D.counts[t.id] || 0, "topic")}</span></button>`).join("")}`;
    // Level 2: the topics in one section.
    const rows = D.posts.filter(seen);
    return `${forumBar(true)}<div><h1>${t.name}</h1><p class="muted">${t.about}</p></div>${note()}${alertNudge()}
      ${creating ? `<form class="panel" id="postForm"><h2>Create a topic in ${t.name}</h2>
        <label for="postTitle">Topic title</label><input id="postTitle" required maxlength="80" placeholder="What do you want to talk about?" value="${esc(draft.title || "")}">
        <label for="postText">First message</label><textarea id="postText" rows="3" required maxlength="1000" placeholder="Share your experience, not medical advice">${esc(draft.body || "")}</textarea>${aiTick()}
        <div class="row"><button class="primary">Create topic</button><button type="button" id="topicCancel">Cancel</button></div>
        <p class="small muted">Every topic is checked before it shows.</p></form>` : `<button class="primary block" id="topicNew">Create a topic</button>`}
      ${rows.map(p => `<button class="topic thread" data-go="post-${esc(p.id)}"><span class="topic-tx"><strong class="ttl">${esc(titleOf(p))}</strong><span class="small muted">Started by ${esc(p.username)}${p.last_at ? " · last message " + fmtS(p.last_at) : ""}</span></span><span class="pill">${plural(p.replies + 1, "message")}</span></button>`).join("") || `<p class="muted">No topics here yet. Create the first one.</p>`}`;
  },

  assistant: () => !P.subscribed ? `<h1>Mounjovy AI assistant</h1>${note()}` + paywall("The assistant") : !P.ai_chat_at ? `<h1>Mounjovy AI assistant</h1>${note()}
    <div class="panel"><h2>Before you ask</h2>
      <p>The assistant is an AI, not a pharmacist or doctor. It gives general information about your medicine and can get things wrong.</p>
      <p>To answer you, Mounjovy sends these to <strong>Anthropic</strong>, the company whose AI writes the answers:</p>
      <ul class="plain"><li><span>Your question and your recent messages in this chat</span></li><li><span>Which medicine you're on</span></li></ul>
      <p class="muted">Your name, email, weight and injection log are not sent. Please leave names and personal details out of your questions. You can change your mind at any time.</p>
      <button class="primary block" id="aiYes">I agree, start asking</button><button data-go="home">Not now</button></div>` : `<h1>Mounjovy AI assistant</h1>
    <div class="note warn">Not a pharmacist or doctor. General information only, and it can be wrong. In an emergency call 999.</div>${note()}
    <div class="panel">${chat.length ? chat.map(m => `<div class="msg ${m.role === "user" ? "me" : "ai"}">${esc(m.content).replace(/\n/g, "<br>")}</div>`).join("") : `<p class="muted">Ask a question about your pen or how you're feeling.</p>`}</div>
    <div class="chips">${SUGGESTED.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    <form class="panel" id="askForm"><label for="askText">Your question</label><textarea id="askText" rows="2" required maxlength="600"></textarea><button class="primary">Ask</button></form>
    <p class="small muted">Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noopener">Open Government Licence v3.0</a>. Questions are answered by Anthropic's AI. <button class="linkbtn" id="aiNo">Stop sending my questions</button></p>`,

  more: () => `<h1>More</h1>${note()}
    ${phoneInfo ? phonePanel() : ""}
    <div class="panel"><h2>Stay safe: unlicensed products</h2>
      <div class="note crit">Retatrutide ("Reta") is not a licensed medicine in the UK. Anything sold under that name is illegal and unchecked.</div>
      <p class="small">The UK regulator, the MHRA, has seized fake and unlicensed weight loss pens made in illegal factories. You cannot know what is in them or how strong they are.</p>
      <ul class="plain"><li><span>Only use a pen prescribed for you and supplied by a registered pharmacy</span></li><li><span>Never buy from social media, beauty salons or a friend</span></li><li><span>Report side effects or a suspect product to the MHRA Yellow Card scheme</span></li></ul>
      <a href="https://yellowcard.mhra.gov.uk/" target="_blank" rel="noopener" class="small">MHRA Yellow Card scheme</a></div>
    ${CONFIG.PARTNERS.length ? `<div class="panel"><h2>Registered pharmacy partners</h2>${CONFIG.PARTNERS.map(p => `<p><a href="${esc(p.url)}" target="_blank" rel="noopener sponsored"><strong>${esc(p.name)}</strong></a><br><span class="small muted">${esc(p.text)}</span></p>`).join("")}<p class="small muted">Paid partnership.</p></div>` : ""}
    ${P.is_owner ? `<div class="panel"><div class="row between"><h2>Owner</h2><a href="admin.html">Open admin</a></div></div>
    <div class="panel"><div class="row between"><h2>Owner view: flagged posts</h2><span class="pill">${D.flagged.length} waiting</span></div>
      ${D.flagged.map(p => `<div class="note ${p.status === "flag" ? "crit" : "warn"}"><strong>${esc(p.reason || "Flagged")}</strong> · ${esc(p.username)}<br>${p.title ? `<strong>${esc(p.title)}</strong><br>` : ""}${esc(p.body)}
        <div class="row" style="margin-top:8px"><button class="small" data-mod="ok" data-id="${esc(p.id)}">Approve</button><button class="small" data-mod="removed" data-id="${esc(p.id)}">Remove</button></div></div>`).join("") || `<p class="muted">Nothing waiting.</p>`}</div>` : ""}
    <div class="panel"><p class="small">Signed in as <strong>${esc(P.username)}</strong> · Subscription: <strong>${(P.paid ?? P.subscribed) ? "active" : "none"}</strong></p>
      <div class="row">${(P.paid ?? P.subscribed) ? `<button id="unsub">Manage subscription</button>` : ""}<button id="signOut">Sign out</button></div></div>
    ${D.blocks.length ? `<div class="panel"><h2>Blocked members</h2><ul class="plain">${D.blocks.map(b => `<li><span>${esc(b.blocked_username)}</span><button class="small" data-unblock="${esc(b.blocked_id)}">Unblock</button></li>`).join("")}</ul></div>` : ""}
    <div class="panel"><h2>About</h2><p class="small">Mounjaro® is a registered trade mark of Eli Lilly and Company. Wegovy® is a registered trade mark of Novo Nordisk A/S. Mounjovy is independent and is not affiliated with, endorsed by or sponsored by either company.</p><p class="small">Run by Henderson Trading Limited (company number 13026922, registered in England and Wales), Unit 310b, College House, Howard Street, Barrow-in-Furness, LA14 1NB. Contact: jon.higham@hendersoninternational.co.uk</p></div>
    <div class="panel"><h2>Your data</h2><p class="small">Read the ${legal}.</p>
      ${P.ai_forum_at ? `<p class="small">Anthropic's AI checks your forum posts before they appear. <button class="linkbtn" id="aiForumOff">Have a person check them instead</button></p>` : ""}
      ${confirmDelAcc ? `<div class="note crit">This permanently deletes your account, injection log, check-ins and forum posts. It cannot be undone.</div>
        <div class="row"><button id="delAccYes">Yes, delete everything</button><button id="delAccNo" class="primary">Keep my account</button></div>`
        : `<button id="delAcc">Delete my account</button>`}</div>`
};

async function render(before) {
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
      if (r === "assistant" && P.assistant === false) r = "home";
      if (r === "forum" || r === "more") D.blocks = await store.blocks().catch(() => []);
      if (r === "home" || r === "progress") [D.logs, D.checkins] = await Promise.all([store.logs(), store.checkins()]);
      if (r === "home") phone.syncReminders(lastLog()).catch(() => {});
      if (P.approved !== false) phone.refreshAlerts(store.saveAlerts).catch(() => {});
      phoneInfo = null;
      if (r === "more" && phone.isPhone()) { D.logs = await store.logs(); phoneInfo = { allowed: await phone.remindersAllowed().catch(() => true), lock: (await phone.lockInfo().catch(() => ({ name: "your passcode" }))).name, due: !!lastLog() }; }
      if (r === "guides") D.videos = await store.videos().catch(() => []);
      if (r === "forum" && P.subscribed) { if (postId) {
        D.thread = await store.thread(postId); const tp = D.thread?.post.topic;
        // The rest of the topic, for Previous and Next post.
        if (tp && (D.postsIn !== tp || !D.posts.some(p => String(p.id) === postId))) { D.posts = await store.posts(tp).catch(() => []); D.postsIn = tp; }
      } else if (topic) { D.posts = await store.posts(topic); D.postsIn = topic; } else D.counts = await store.topicCounts(); }
      if (r === "more" && P.is_owner) D.flagged = await store.flagged();
    }
  } catch (e) { notice = navigator.onLine === false ? "You look offline. Check your connection and try again." : e.message; if (!P) r = "welcome"; }
  const key = r + (topic || "") + (postId || ""); $("view").classList.toggle("enter", key !== lastR); lastR = key;
  if (r !== "home") logging = false;
  const now = r === "forum" ? h : r, moved = now !== page; if (moved) { if (page) spots[page] = scrollY; page = now; creating = false; draft = {}; }
  if (r === "forum") follow(h);
  if (before) before();
  $("view").innerHTML = V[r]();
  if (moved) window.scrollTo(0, (r === "forum" && spots[h]) || 0);
  justLogged = false;
  clearInterval(slideTimer);
  if (r === "welcome" && intro && !matchMedia("(prefers-reduced-motion: reduce)").matches) slideTimer = setInterval(() => {
    const el = $("slides"); if (!el) return clearInterval(slideTimer);
    const step = el.clientWidth + 12, i = Math.round(el.scrollLeft / step);
    el.scrollTo({ left: (i + 1) % SLIDES.length * step, behavior: "smooth" });
  }, 4500);
  $("tabs").hidden = r === "welcome" || r === "setup" || r === "pending";
  const ab = document.querySelector('nav [data-go="assistant"]'); if (ab) ab.hidden = !!P && P.assistant === false;
  document.querySelectorAll("nav button").forEach(b => b.dataset.go === (r === "progress" ? "home" : r) ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  notice = "";
}
const lastLog = () => D.logs[0] ? new Date(D.logs[0].taken_at).getTime() : 0;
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
  if (b.id === "topicNew") { creating = true; return render().then(() => $("postTitle")?.focus()); }
  if (b.id === "topicCancel") { creating = false; draft = {}; return render(); }
  if (b.id === "fBack" && at > 0) return go(trail[at - 1]);
  if (b.id === "fNext" && at < trail.length - 1) return go(trail[at + 1]);
  if (b.dataset.go) return go(b.dataset.go);
  if (b.dataset.drug) { pick = { drug: b.dataset.drug, dose: null }; return render(); }
  if (b.dataset.dose) { pick.dose = b.dataset.dose; pick.drug = pick.drug ?? P.drug; return render(); }
  if (b.dataset.q) return ask(b.dataset.q);
  if (b.dataset.mod) return act(() => store.setPostStatus(isNaN(b.dataset.id) ? b.dataset.id : Number(b.dataset.id), b.dataset.mod));
  if (b.dataset.del) { confirmDel = b.dataset.del; return render(); }
  if (b.id === "delNo") { confirmDel = null; return render(); }
  if (b.dataset.delYes) return act(async () => {
    const k = b.dataset.delYes; confirmDel = null;
    if (k.startsWith("c:")) await store.deleteCheckin(D.checkins.find(c => "c:" + c.id === k));
    else await store.deleteLog(D.logs.find(l => String(l.id ?? l.taken_at) === k));
  });
  if (b.id === "startBtn" || b.id === "haveBtn") { intro = false; authMode = b.id === "startBtn" ? "signup" : "signin"; return render(); }
  if (b.id === "introBtn") { intro = true; return render(); }
  if (b.dataset.site) { siteSel = b.dataset.site; return render(); }
  if (b.id === "logCancel") { logging = false; return render(); }
  if (b.id === "logConfirm") return act(() => { justLogged = true; logging = false; return store.addLog(P.dose, siteSel); });
  if (b.dataset.fx) return b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
  if (b.dataset.unit) { setUnit(b.dataset.unit); return render(); }
  if (b.id === "shareBtn") return share();
  if (b.id === "shareClose") { URL.revokeObjectURL(shareUrl); shareUrl = ""; return render(); }
  if (b.id === "recheck") return render();
  if (b.id === "authToggle") { authMode = authMode === "signup" ? "signin" : "signup"; return render(); }
  if (b.id === "setupDone") return act(async () => { await store.saveProfile({ drug: pick.drug ?? P.drug, dose: pick.dose ?? P.dose }); pick = {}; location.hash = "home"; });
  if (b.id === "logBtn") { logging = true; siteSel = rotation(D.logs, SITES).next; return render(); }
  if (b.id === "subBtn") return act(() => store.subscribe());
  if (b.id === "unsub") return act(() => store.unsubscribe());
  if (b.dataset.report) return act(async () => { await store.reportPost(b.dataset.report); notice = "Thanks. That post has been reported and will be reviewed."; });
  if (b.dataset.block) return act(async () => { await store.block(b.dataset.block, b.dataset.name); notice = `You won't see posts from ${b.dataset.name} any more. You can undo this on the More tab.`; });
  if (b.dataset.unblock) return act(() => store.unblock(b.dataset.unblock));
  if (b.id === "verifyDone" || b.id === "verifyBack") { if (b.id === "verifyBack") authMode = "signup"; verify = null; sent = false; return render(); }
  if (b.id === "verifyResend") return act(async () => { await store.resendVerify(verify); sent = true; });
  if (b.id === "delAcc") { confirmDelAcc = true; return render(); }
  if (b.id === "delAccNo") { confirmDelAcc = false; return render(); }
  if (b.id === "delAccYes") return act(async () => { await phone.dropAlerts(store.saveAlerts); await store.deleteAccount(); await phone.forget(); confirmDelAcc = false; chat = []; trail = []; at = -1; spots = {}; location.hash = ""; notice = "Your account has been deleted."; });
  if (b.id === "signOut" || b.id === "lockOut") return act(async () => { await phone.dropAlerts(store.saveAlerts); await store.signOut(); await phone.forget(); chat = []; trail = []; at = -1; spots = {}; location.hash = ""; });
  if (b.id === "unlockBtn") return phone.unlock();
  if (b.id === "aiYes") return act(() => store.aiConsent("chat", true));
  if (b.id === "aiNo") return act(async () => { await store.aiConsent("chat", false); chat = []; });
  if (b.id === "aiForumOff") return act(() => store.aiConsent("forum", false));
  if (b.id === "remindOn") return act(() => remind(true));
  if (b.id === "alertsOn") return act(() => phone.setAlerts({ replies: true, videos: true }, store.saveAlerts));
  if (b.id === "alertsNo") { phone.setPrefs({ askedAlerts: true }); return render(); }
  if (b.id === "remindNo") { phone.setPrefs({ asked: true }); return render(); }
});

// Reminders and app lock switches (phone app only).
async function remind(on) {
  if (on && !(await phone.allowReminders())) { phone.setPrefs({ asked: true }); throw new Error("Notifications are switched off for Mounjovy. Turn them on in your phone's settings, under Notifications, then try again."); }
  phone.setPrefs({ remind: on, asked: true });
  await phone.syncReminders(lastLog());
}
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "setRemind") return act(() => remind(t.checked));
  if (t.id === "setReplies") return act(() => phone.setAlerts({ replies: t.checked }, store.saveAlerts));
  if (t.id === "setVideos") return act(() => phone.setAlerts({ videos: t.checked }, store.saveAlerts));
  if (t.id === "setEve") return act(() => { phone.setPrefs({ eve: t.checked }); return phone.syncReminders(lastLog()); });
  if (t.id === "setTime" && t.value) { phone.setPrefs({ time: t.value }); phone.syncReminders(lastLog()).catch(() => {}); }
  if (t.id === "setLock") return act(() => t.checked ? phone.turnOnLock() : phone.turnOffLock());
});

document.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "authForm") {
    const email = $("email").value.trim(), pw = $("password").value;
    return act(async () => {
      const r = await (authMode === "signup" ? store.signUp(email, pw, $("uname").value.trim()) : store.signIn(email, pw));
      if (r && r.verify) { verify = email; sent = false; authMode = "signin"; }
    });
  }
  if (e.target.id === "postForm") {
    draft = { title: $("postTitle").value.trim(), body: $("postText").value.trim() };
    if (!draft.title || !draft.body) { notice = "Add a title and a first message."; return render(); }
    e.target.querySelector(".primary").disabled = true;
    return act(async () => {
      const r = await store.addPost(draft.body, topic || "general", null, aiOk(), draft.title);
      creating = false; draft = {};
      if (r.status !== "ok") notice = "Thanks. Your topic is being reviewed before it appears.";
      else if (r.id) location.hash = "post-" + r.id;
    });
  }
  if (e.target.id === "replyForm") {
    const t = $("replyText").value.trim(); if (!t || !D.thread) return;
    draft = { reply: t }; e.target.querySelector(".primary").disabled = true; let ok = false;
    return act(async () => { const r = await store.addPost(t, D.thread.post.topic, D.thread.post.id, aiOk()); draft = {}; ok = r.status === "ok"; if (!ok) notice = "Thanks. Your message is being reviewed before it appears."; })
      .then(() => ok && $("msgs")?.lastElementChild.scrollIntoView({ block: "center" }));
  }
  if (e.target.id === "checkForm") {
    const num = id => { const el = $(id), v = el ? el.value.trim().replace(",", ".") : ""; return v === "" ? null : Number(v); };
    const a = num("ckW"), b2 = num("ckW2"), effects = [...document.querySelectorAll("[data-fx][aria-pressed=true]")].map(x => x.dataset.fx), d = $("ckD").value || localDate();
    const kg = a == null && b2 == null ? null : toKg(a || 0, b2 || 0);
    if (kg != null && !(kg >= 30 && kg <= 300)) { notice = "That weight doesn't look right. Check the number and the unit."; return render(); }
    if (d > localDate()) { notice = "The date can't be in the future."; return render(); }
    if (kg == null && !effects.length) { notice = "Add your weight or tick a side effect first."; return render(); }
    return act(() => store.addCheckin({ noted_at: d === localDate() ? new Date().toISOString() : new Date(d + "T12:00:00").toISOString(), weight_kg: kg, effects }));
  }
  if (e.target.id === "askForm") { const q = $("askText").value.trim(); if (q) ask(q); }
});

// Chart readout: the nearest entry under the finger, pointer or arrow keys.
function tipAt(i) {
  const p = chartPts[i], tip = $("tip"); if (!p || !tip) return;
  chartI = i;
  const cross = $("cCross"), dot = $("cDot");
  cross.setAttribute("x1", p.x); cross.setAttribute("x2", p.x); cross.removeAttribute("hidden");
  dot.setAttribute("cx", p.x); dot.setAttribute("cy", p.y); dot.removeAttribute("hidden");
  const v = document.createElement("strong"), s = document.createElement("span");
  v.textContent = wt(p.kg); s.textContent = fmt(p.t) + (p.dose ? " · " + p.dose : "");
  tip.replaceChildren(v, s); tip.hidden = false;
  tip.style.left = Math.min(74, Math.max(26, p.x / CW * 100)) + "%";
}
function tipOff() { for (const id of ["tip", "cCross", "cDot"]) { const el = $(id); if (el) id === "tip" ? el.hidden = true : el.setAttribute("hidden", ""); } chartI = -1; }
const tipMove = e => {
  const c = e.target.closest && e.target.closest("#chart"); if (!c || !chartPts.length) return;
  const r = c.querySelector("svg").getBoundingClientRect(), x = (e.clientX - r.left) / r.width * CW;
  tipAt(chartPts.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(chartPts[best].x - x) ? i : best, 0));
};
document.addEventListener("pointermove", tipMove);
document.addEventListener("pointerdown", e => { if (e.target.closest && e.target.closest("#slides")) clearInterval(slideTimer); tipMove(e); });
document.addEventListener("pointerout", e => { if (e.pointerType === "mouse" && e.target.closest && e.target.closest("#chart") && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest("#chart"))) tipOff(); });
document.addEventListener("keydown", e => {
  if (!(e.target.closest && e.target.closest("#chart")) || !chartPts.length) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); tipAt(Math.min(chartPts.length - 1, Math.max(0, chartI < 0 ? chartPts.length - 1 : chartI + (e.key === "ArrowLeft" ? -1 : 1)))); }
  if (e.key === "Escape") tipOff();
});
// Intro slides: keep the dots in step with the slide on show.
document.addEventListener("scroll", e => {
  if (e.target.id !== "slides") return;
  const i = Math.round(e.target.scrollLeft / (e.target.clientWidth + 12));
  [...$("dots").children].forEach((d, n) => d.classList.toggle("on", n === i));
}, true);

// Share picture: the phone's own share sheet where it takes pictures, otherwise shown on the page to save.
async function share() {
  try {
    const blob = await card(stats(D.checkins), D.logs), file = new File([blob], "mounjovy-progress.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "My progress" }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    if (shareUrl) URL.revokeObjectURL(shareUrl);
    shareUrl = URL.createObjectURL(blob);
  } catch (e) { notice = "Couldn't make the picture. Try again."; }
  await render(); window.scrollTo(0, 0);
}

// Pull down from the top of any page to load it again. Anything half typed or ticked is put back afterwards.
const PULL = 60; let pull = null, refreshing = false;
function showPull(d, live) {
  const s = $("pull"), v = $("view"); s.classList.toggle("live", live); v.classList.toggle("pulling", live);
  v.style.transform = d ? `translateY(${d}px)` : ""; s.style.opacity = Math.min(1, d / PULL); s.style.setProperty("--turn", d / PULL * 270 + "deg");
}
async function refresh() {
  refreshing = true; showPull(PULL, false); $("pull").classList.add("spin"); $("pullMsg").textContent = "Refreshing";
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const typed = () => [...$("view").querySelectorAll("textarea,input:not([type=checkbox]):not([type=time])")].filter(x => x.id && x.value !== x.defaultValue).map(x => [x.id, x.value]);
  D.postsIn = null;
  let keep = [], tick = false, fx = [];
  const load = render(() => { keep = typed(); tick = aiOk(); fx = [...document.querySelectorAll("[data-fx][aria-pressed=true]")].map(x => x.dataset.fx); }).then(() => {
    keep.forEach(([id, v]) => { if ($(id)) $(id).value = v; });
    if (tick && $("aiPost")) $("aiPost").checked = true;
    document.querySelectorAll("[data-fx]").forEach(x => { if (fx.includes(x.dataset.fx)) x.setAttribute("aria-pressed", "true"); });
  });
  await Promise.race([Promise.all([load, wait(500)]), wait(15000)]);
  showPull(0, false); $("pull").classList.remove("spin"); $("pullMsg").textContent = "Up to date"; refreshing = false;
}
document.addEventListener("touchstart", e => {
  pull = null;
  if (refreshing || e.touches.length > 1 || scrollY > 0 || $("tabs").hidden || !$("lock").hidden || e.target.closest("nav,input,textarea,select")) return;
  pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0, on: false };
}, { passive: true });
document.addEventListener("touchmove", e => {
  if (!pull) return;
  const dx = e.touches[0].clientX - pull.x, dy = e.touches[0].clientY - pull.y;
  if (e.touches.length > 1 || (!pull.on && (dy < 0 || Math.abs(dx) > dy))) { if (pull.on) showPull(0, false); pull = null; return; }
  if (!pull.on && dy < 6) return;
  pull.on = true; if (e.cancelable) e.preventDefault();
  pull.d = Math.min(PULL * 1.5, Math.max(0, dy * .5)); showPull(pull.d, true);
}, { passive: false });
const letGo = e => { const p = pull; pull = null; if (!p || !p.on) return; if (e.type === "touchend" && p.d >= PULL) refresh(); else showPull(0, false); };
document.addEventListener("touchend", letGo); document.addEventListener("touchcancel", letGo);

history.scrollRestoration = "manual";
addEventListener("hashchange", () => render());
phone.startLock();
try { store = await makeStore(CONFIG); $("modeTag").hidden = !store.demo; await render(); phone.onAlertTap(go).catch(() => {}); }
catch (e) { $("view").innerHTML = `<div class="note err">Mounjovy could not start. Check your connection and reload.</div>`; }
