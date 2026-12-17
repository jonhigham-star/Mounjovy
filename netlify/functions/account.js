// A member deletes their own account. Removing the sign-in record also removes their
// profile, injection log, check-ins, forum posts and blocks (the database cascades).
const { env, json, preflight, getUser, getProfile } = require("../lib/common.js");

const stripe = (path, method = "GET") => fetch(`https://api.stripe.com/v1/${path}`, {
  method, headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` }
});

exports.handler = async event => {
  const pre = preflight(event); if (pre) return pre;
  try {
    const user = await getUser(event);
    if (!user) return json(401, { error: "Please sign in again." });
    if (JSON.parse(event.body || "{}").action !== "delete") return json(400, { error: "Unknown action." });
    const profile = await getProfile(user.id);
    if (profile?.is_owner) return json(400, { error: "The owner account can't be deleted from the app." });

    // Stop any paid subscription first, so nobody keeps being charged for a deleted account.
    if (profile?.stripe_customer && env.STRIPE_SECRET_KEY) {
      const r = await stripe(`subscriptions?customer=${encodeURIComponent(profile.stripe_customer)}&status=active`);
      const list = r.ok ? (await r.json()).data || [] : null;
      if (!list) return json(502, { error: "We couldn't cancel your subscription just now, so your account was not deleted. Try again shortly." });
      for (const s of list) {
        const c = await stripe(`subscriptions/${encodeURIComponent(s.id)}`, "DELETE");
        if (!c.ok) return json(502, { error: "We couldn't cancel your subscription just now, so your account was not deleted. Try again shortly." });
      }
    }

    const del = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
      method: "DELETE",
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
    });
    if (!del.ok) throw new Error(`Delete failed ${del.status}`);
    return json(200, { ok: true });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Could not delete the account right now. Try again shortly." });
  }
};
