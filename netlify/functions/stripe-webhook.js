// Stripe tells us when a subscription starts or ends. This is the ONLY place that
// switches a profile's "subscribed" flag, so people cannot unlock it themselves.
const crypto = require("crypto");
const { env, db } = require("../lib/common.js");

function verify(raw, header) {
  const parts = Object.fromEntries(String(header || "").split(",").map(p => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const expected = crypto.createHmac("sha256", env.STRIPE_WEBHOOK_SECRET).update(`${parts.t}.${raw}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

exports.handler = async event => {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : event.body || "";
  const h = event.headers || {};
  if (!verify(raw, h["stripe-signature"] || h["Stripe-Signature"])) return { statusCode: 400, body: "Bad signature" };
  try {
    const evt = JSON.parse(raw), o = evt.data.object;
    const patch = (filter, body) => db(`profiles?${filter}`, { method: "PATCH", body: JSON.stringify(body) });
    if (evt.type === "checkout.session.completed" && o.client_reference_id) {
      await patch(`id=eq.${encodeURIComponent(o.client_reference_id)}`, { subscribed: true, stripe_customer: o.customer });
    } else if (evt.type === "customer.subscription.deleted") {
      await patch(`stripe_customer=eq.${encodeURIComponent(o.customer)}`, { subscribed: false });
    } else if (evt.type === "customer.subscription.updated") {
      await patch(`stripe_customer=eq.${encodeURIComponent(o.customer)}`, { subscribed: ["active", "trialing"].includes(o.status) });
    }
    return { statusCode: 200, body: "ok" };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, body: "error" };
  }
};
