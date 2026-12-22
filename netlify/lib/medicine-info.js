// What the assistant answers from: the current UK public medicine page for the member's medicine, plus the
// government's safety guide to this group of medicines. Both are released under the Open Government Licence v3.0,
// which allows commercial and adapted use. Because answers reword the text, the app shows the licence line
// "Contains public sector information licensed under the Open Government Licence v3.0." and must never say or
// suggest that the NHS or the government endorses it.
// Pages are read live and kept for 12 hours, so answers follow changes to the published advice.
const PAGES = {
  Mounjaro: { url: "https://www.nhs.uk/medicines/tirzepatide/", name: "tirzepatide" },
  Wegovy: { url: "https://www.nhs.uk/medicines/semaglutide/", name: "semaglutide" }
};
const GUIDE = "https://www.gov.uk/api/content/government/publications/glp-1-medicines-for-weight-loss-and-diabetes-what-you-need-to-know/glp-1-medicines-for-weight-loss-and-diabetes-what-you-need-to-know";
const KEEP = 12 * 3600e3, UA = { "User-Agent": "Mounjovy/1.0 (+https://mounjovy.com)" };
const cache = {};

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ndash: "–", mdash: "–", pound: "£" };
const toText = html => html
  .replace(/<(script|style|svg|nav|form)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<h([1-6])\b[^>]*>/gi, "\n\n## ").replace(/<li\b[^>]*>/gi, "\n- ")
  .replace(/<\/(p|h[1-6]|div|tr|ul|ol)>|<br\s*\/?>/gi, "\n").replace(/<\/t[dh]>/gi, " | ").replace(/<[^>]+>/g, "")
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
  .replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/^(##|-)\n+/gm, "$1 ").replace(/\n{3,}/g, "\n\n").trim();

// Sections about the tablet form are left out: these members use a weekly pen, and tablet advice differs.
const pensOnly = text => text.split(/\n(?=## )/).filter(s => !/^## .*tablet/i.test(s)).join("\n");

async function get(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`Information page ${r.status}`);
  return r;
}
function readPage(html, name) {
  const a = html.indexOf("<main"), b = html.indexOf("</main>");
  const text = a >= 0 && b > a ? pensOnly(toText(html.slice(a, b))) : "";
  // If the page has moved or changed shape, use nothing rather than something wrong.
  const ok = text.length > 3000 && [`side effects of ${name}`, `how to use ${name}`, "serious side effects"].every(k => text.toLowerCase().includes(k));
  if (!ok) throw new Error(`Information page for ${name} not recognised`);
  return text;
}
async function info(drug) {
  const p = PAGES[drug]; if (!p) return null;
  const hit = cache[drug]; if (hit && Date.now() - hit.at < KEEP) return hit;
  const [page, guide] = await Promise.allSettled([
    get(p.url).then(r => r.text()).then(h => readPage(h, p.name)),
    get(GUIDE).then(r => r.json()).then(j => toText(j.details?.body || ""))
  ]);
  if (page.status !== "fulfilled") { console.error(page.reason); return null; }
  const g = guide.status === "fulfilled" && guide.value.length > 2000 ? guide.value : "";
  const out = { at: Date.now(), name: p.name, page: page.value, guide: g };
  // A copy without the safety guide is used now but fetched again next time.
  if (g) cache[drug] = out;
  return out;
}
module.exports = { info, toText, readPage, PAGES };
