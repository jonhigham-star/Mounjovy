// Starts a Stripe subscription checkout (web), or opens the billing portal to manage it.
// Note: Apple and Google require their own in-app purchase for subscriptions sold inside
// store apps. This covers the website; the store builds need in-app purchase added.
const { env, json, preflight, getUser, getProfile } = require("../lib/common.js");

const stripe = async (path, params) => {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString()
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || "Stripe error");
  return j;
};

exports.handler = async event => {
  const pre = preflight(event); if (pre) return pre;
  try {
    const user = await getUser(event);
    if (!user) return json(401, { error: "Please sign in again." });
    const { portal } = JSON.parse(event.body || "{}");
    const site = env.SITE_URL || env.URL;
    if (!site) return json(500, { error: "Site address is not set." });

    if (portal) {
      const profile = await getProfile(user.id);
      if (!profile?.stripe_customer) return json(400, { error: "No subscription found on this account." });
      const s = await stripe("billing_portal/sessions", { customer: profile.stripe_customer, return_url: `${site}/#more` });
      return json(200, { url: s.url });
    }
    const s = await stripe("checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": env.STRIPE_PRICE_ID,
      "line_items[0][quantity]": "1",
      client_reference_id: user.id,
      customer_email: user.email,
      success_url: `${site}/#forum`,
      cancel_url: `${site}/#more`
    });
    return json(200, { url: s.url });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Could not open payment right now. Try again shortly." });
  }
};
