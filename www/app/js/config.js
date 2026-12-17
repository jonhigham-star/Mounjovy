// Public settings. Safe to commit: the Supabase "anon" key is designed to be public.
// Leave SUPABASE_URL empty to run in demo mode (everything stays on the device).
export const CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Leave empty on the website. In the App Store build, set to the site address,
  // for example "https://mounjovy.netlify.app".
  API_BASE: "",
  // Shown on the subscribe screen, for example "£4.99 a month".
  PRICE_LABEL: "£9.99 a month",
  // Registered pharmacy partners. Keep empty until a regulatory adviser has approved
  // the wording: UK rules ban advertising prescription-only medicines to the public.
  // Each entry: { name: "Partner name", text: "Approved wording", url: "https://..." }
  PARTNERS: []
};
