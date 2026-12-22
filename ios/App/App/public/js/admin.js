import { CONFIG } from "./config.js";
import { makeStore } from "./store.js";
import { DRUGS, TOPICS, ytId } from "./data.js";
const tname = id => (TOPICS.find(t => t.id === id) || { name: "General chat" }).name;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const day = d => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
let ai = null, good = "";
let store, notice = "", O = null;

const note = () => (good ? `<div class="note info" role="status">${esc(good)}</div>` : "") + (notice ? `<div class="note err" role="alert">${esc(notice)}</div>` : "");

const login = () => `<h1>Owner sign-in</h1>${note()}
  <form class="panel" id="loginForm" style="max-width:420px">
    <label for="email">Email address</label><input id="email" type="email" required autocomplete="email">
    <label for="password">Password</label><input id="password" type="password" required autocomplete="current-password">
    <button class="primary block">Sign in</button>
  </form>
  <p class="small muted">Use the same email and password as your Mounjovy account. Only owner accounts can open this page.</p>`;

const dash = () => {
  const m = O.members, pending = m.filter(x => !x.approved);
  return `<div class="row between"><h1>Dashboard</h1><div class="row"><a href="index.html">Open the app</a><button id="signOut">Sign out</button></div></div>${note()}
  <div class="tiles">
    <div class="panel"><p class="small muted">Members</p><p class="big">${m.length}</p></div>
    <div class="panel"><p class="small muted">Subscribers</p><p class="big">${m.filter(x => x.subscribed).length}</p></div>
    <div class="panel"><p class="small muted">Waiting for approval</p><p class="big">${pending.length}</p></div>
    <div class="panel"><p class="small muted">Posts to review</p><p class="big">${O.posts.length}</p></div>
  </div>
  <div class="panel"><label class="switch" for="reqApproval"><input type="checkbox" id="reqApproval" ${O.require_approval ? "checked" : ""}> New members need my approval before they can use the app</label>
    <p class="small muted">Off: people can use the app as soon as they sign up. On: they wait until you approve them below. You can suspend anyone at any time either way.</p></div>
  <div class="panel"><label class="switch" for="freeAccess"><input type="checkbox" id="freeAccess" ${O.free_access ? "checked" : ""}> Launch period: forum and assistant free for every member</label>
    <p class="small muted">On: every approved member can use the forum and assistant without paying. Turn it off when you want the £9.99 subscription to apply.</p></div>
  <div class="panel"><label class="switch" for="asstOn"><input type="checkbox" id="asstOn" ${O.assistant_enabled ? "checked" : ""}> Show the AI assistant tab in the app</label>
    <p class="small muted">Check it is ready before you turn it on. While it is off, members don't see the assistant at all.</p>
    ${ai ? `<div class="note info"><strong>AI key:</strong> ${esc(ai.key)}${ai.pages.map(p => `<br><strong>${esc(p.drug)} information:</strong> ${p.ok ? "loaded" + (p.guide ? ", with the safety guide" : ", but the safety guide didn't load") : "not loading"}`).join("")}</div>` : ""}
    <div class="row"><button id="aiCheck">Check it's ready</button></div></div>
  <div class="panel"><h2>Posts to review</h2>
    ${O.posts.map(p => `<div class="note ${p.status === "flag" ? "crit" : "warn"}"><strong>${esc(p.reason || "Held")}</strong> · ${esc(p.username)} · ${esc(tname(p.topic))}${p.parent_id ? " · reply" : ""} · ${day(p.created_at)}<br>${p.title ? `<strong>${esc(p.title)}</strong><br>` : ""}${esc(p.body)}
      <div class="row" style="margin-top:8px"><button data-post="${esc(p.id)}" data-status="ok">Approve</button><button data-post="${esc(p.id)}" data-status="removed">Remove</button></div></div>`).join("") || `<p class="muted">Nothing waiting. Posts the AI check holds or flags appear here.</p>`}</div>
  <div class="panel"><h2>Live forum posts</h2><p class="small muted">The latest posts showing in the forum. Remove takes a post down straight away.</p>
    ${(O.recent || []).map(p => `<div class="note info"><strong>${esc(tname(p.topic))}${p.parent_id ? " · reply" : ""}</strong> · ${esc(p.username)} · ${day(p.created_at)}<br>${p.title ? `<strong>${esc(p.title)}</strong><br>` : ""}${esc(p.body)}
      <div class="row" style="margin-top:8px"><button data-post="${esc(p.id)}" data-status="removed">Remove</button></div></div>`).join("") || `<p class="muted">No posts yet.</p>`}</div>
  <div class="panel"><h2>Guide videos</h2>
    <p class="small muted">Every video here shows on the Guides tab for all members, in the order added. Only add videos you own or have permission to show.</p>
    ${(O.videos || []).map(v => `<div class="row between"><span><strong>${esc(v.title)}</strong> · <a href="https://youtu.be/${esc(v.youtube)}" target="_blank" rel="noopener">youtu.be/${esc(v.youtube)}</a></span><button data-video-del="${esc(v.id)}">Remove</button></div>`).join("") || `<p class="muted">No videos yet.</p>`}
    <label for="vTitle">Title</label><input id="vTitle" maxlength="120" placeholder="How to check the flow on a new pen">
    <label for="vLink">YouTube link</label><input id="vLink" placeholder="https://youtu.be/…">
    <label class="switch" for="vTell"><input type="checkbox" id="vTell" checked> Tell members with a phone notification</label>
    <div class="row" style="margin-top:8px"><button id="vAdd">Add video</button></div></div>
  <div class="panel"><h2>Phone notifications</h2>
    ${O.push?.ready ? `<p class="small muted">Members who switched them on hear about replies in topics they started, and new guide videos. Phones signed up: ${O.push.replies} for replies, ${O.push.videos} for videos.</p>
    <div class="row"><button id="pushTest">Send a test to my phone</button></div>` : `<div class="note warn">Not switched on yet. Apple's notification key still needs adding in Netlify.</div>`}</div>
  <div class="panel"><h2>Members</h2><div class="scroll"><table>
    <thead><tr><th>Username</th><th>Email</th><th>Medicine</th><th>Joined</th><th>Status</th><th>Subscription</th><th>Actions</th></tr></thead>
    <tbody>${m.map(x => `<tr><td>${esc(x.username)}${x.is_owner ? ` <span class="pill">Owner</span>` : ""}</td><td>${esc(x.email)}</td><td>${esc(x.drug || "")} ${esc(x.dose || "")}</td><td>${day(x.created_at)}</td>
      <td>${x.approved ? `<span class="pill">Approved</span>` : `<span class="pill hold">Waiting</span>`}</td>
      <td>${x.subscribed ? `<span class="pill">Active</span>` : `<span class="muted">None</span>`}</td>
      <td><div class="row">${x.is_owner ? "" : `<button data-member="${esc(x.id)}" data-approved="${!x.approved}">${x.approved ? "Suspend" : "Approve"}</button>`}
        <button data-member="${esc(x.id)}" data-subscribed="${!x.subscribed}">${x.subscribed ? "Remove access" : "Give free access"}</button></div></td></tr>`).join("")}</tbody>
  </table></div>
  <p class="small muted">"Give free access" unlocks the forum and assistant without payment. Paid subscriptions and refunds are managed in Stripe.</p></div>`;
};

async function render() {
  try {
    if (!(await store.signedIn())) { $("view").innerHTML = login(); notice = ""; return; }
    O = await store.admin({ action: "overview" });
    $("view").innerHTML = dash();
  } catch (e) {
    $("view").innerHTML = `<h1>Mounjovy admin</h1><div class="note err">${esc(e.message)}</div><div class="row"><button id="signOut">Sign out</button></div>`;
  }
  notice = good = "";
}
const act = async fn => { try { await fn(); } catch (e) { notice = e.message; } await render(); };

document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "signOut") return act(() => store.signOut());
  if (b.dataset.post) return act(() => store.admin({ action: "post", id: b.dataset.post, status: b.dataset.status }));
  if (b.dataset.videoDel) return act(() => store.admin({ action: "video", id: b.dataset.videoDel, remove: true }));
  if (b.id === "aiCheck") { b.disabled = true; b.textContent = "Checking…"; return act(async () => { ai = await store.admin({ action: "check_ai" }); }); }
  if (b.id === "pushTest") { b.disabled = true; return act(async () => { const t = await store.admin({ action: "push_test" }); if (!t.sent) throw new Error(`Apple didn't accept the test${t.reason ? ": " + t.reason : ""}.`); good = "Test sent. It should be on your phone now."; }); }
  if (b.id === "vAdd") {
    const title = $("vTitle").value.trim(), raw = $("vLink").value.trim(), id = ytId(raw);
    if (!title) { notice = "Give the video a title."; return render(); }
    if (!id) { notice = "That doesn't look like a YouTube link."; return render(); }
    const tell = $("vTell").checked; b.disabled = true;
    return act(async () => { const t = (await store.admin({ action: "video", title, youtube: id, tell })).told; good = "Video added." + (!t ? "" : t.off ? " No notification was sent, because Apple's key hasn't been added yet." : ` Notification sent to ${t.sent} ${t.sent === 1 ? "phone" : "phones"}.` + (t.failed ? ` ${t.failed} couldn't be reached: ${t.reason}.` : "")); });
  }
  if (b.dataset.member) {
    const p = { action: "member", id: b.dataset.member };
    if (b.dataset.approved) p.approved = b.dataset.approved === "true";
    if (b.dataset.subscribed) p.subscribed = b.dataset.subscribed === "true";
    return act(() => store.admin(p));
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "reqApproval") act(() => store.admin({ action: "setting", require_approval: e.target.checked }));
  if (e.target.id === "asstOn") act(() => store.admin({ action: "setting", assistant_enabled: e.target.checked }));
  if (e.target.id === "freeAccess") act(() => store.admin({ action: "setting", free_access: e.target.checked }));
});
document.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "loginForm") act(() => store.signIn($("email").value.trim(), $("password").value));
});

try { store = await makeStore(CONFIG); $("modeTag").hidden = !store.demo; await render(); }
catch (e) { $("view").innerHTML = `<div class="note err">The admin page could not start. Check your connection and reload.</div>`; }
