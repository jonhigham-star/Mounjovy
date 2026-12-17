// Public settings. Safe to commit: the Supabase "anon" key is designed to be public.
// Leave SUPABASE_URL empty to run in demo mode (everything stays on the device).
export const CONFIG = {
  SUPABASE_URL: "https://aalslgmtdlcwjvzzjlnl.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_fieV6z74wsGEC7mNpO9Txw_6JAWc7MP",
  // Empty on the website. Inside the iPhone and Android apps it points at the live site.
  API_BASE: location.protocol === "capacitor:" ? "https://mounjovy.com" : "",
  // Shown on the subscribe screen, for example "£4.99 a month".
  PRICE_LABEL: "£9.99 a month",
  // Registered pharmacy partners. Keep empty until a regulatory adviser has approved
  // the wording: UK rules ban advertising prescription-only medicines to the public.
  // Each entry: { name: "Partner name", text: "Approved wording", url: "https://..." }
  PARTNERS: []
};
