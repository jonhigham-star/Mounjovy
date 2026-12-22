// Features that only exist in the installed phone app: pen-day reminders, forum and guide alerts, and the app lock.
// Reminders and the lock stay on the phone. Alerts come from the server, so it holds this phone's address while they are on.
const KEY = "mounjovy-phone", IDS = [701, 702, 703], GRACE = 60000;
const DEFAULTS = { remind: false, time: "09:00", eve: false, lock: false, asked: false, replies: false, videos: false, askedAlerts: false };

export const isPhone = () => { try { return !!window.Capacitor?.isNativePlatform?.(); } catch (e) { return false; } };
export const prefs = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { return { ...DEFAULTS }; } };
export const setPrefs = p => { const v = { ...prefs(), ...p }; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} return v; };

let mod;
const native = () => mod ||= import("./vendor/native.js");

/* ---------- Pen-day reminders ---------- */
// Which reminders to set, given the last logged injection. Wording never names the medicine, as it can show on a locked screen.
export function plan(lastMs, p, now = Date.now()) {
  if (!p.remind || !lastMs) return [];
  const [h, m] = /^\d\d:\d\d$/.test(p.time) ? p.time.split(":").map(Number) : [9, 0], d = new Date(lastMs);
  const at = n => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, m);
  return [
    p.eve && { id: 701, at: at(6), title: "Pen day is tomorrow", body: "A quick heads-up so you have everything ready." },
    { id: 702, at: at(7), title: "It's your pen day", body: "Open the app to log it and see which site is next." },
    { id: 703, at: at(8), title: "Have you logged your pen day?", body: "If you've had it, add it to your log. If you missed it, check your leaflet or ask your pharmacist." }
  ].filter(r => r && r.at > now);
}

let lastSet = null;
export async function syncReminders(lastMs) {
  if (!isPhone()) return;
  const list = plan(lastMs, prefs()), sig = JSON.stringify(list);
  if (sig === lastSet) return;
  const { LocalNotifications: N } = await native();
  await N.cancel({ notifications: IDS.map(id => ({ id })) });
  if (list.length) await N.schedule({ notifications: list.map(r => ({ id: r.id, title: r.title, body: r.body, schedule: { at: r.at, allowWhileIdle: true } })) });
  lastSet = sig;
}
export async function allowReminders() {
  const { LocalNotifications: N } = await native();
  let s = (await N.checkPermissions()).display;
  if (s !== "granted" && s !== "denied") s = (await N.requestPermissions()).display;
  return s === "granted";
}
export async function remindersAllowed() {
  const { LocalNotifications: N } = await native();
  return (await N.checkPermissions()).display === "granted";
}

/* ---------- Forum and guide alerts ---------- */
let refreshed = false;
// The address Apple gives this phone for notifications.
async function address() {
  const { PushNotifications: P } = await native();
  let subs = [], t;
  try {
    return await new Promise((resolve, reject) => {
      t = setTimeout(() => reject(new Error("no answer")), 20000);
      Promise.all([
        P.addListener("registration", r => resolve(r.value.toLowerCase())),
        P.addListener("registrationError", e => reject(new Error(e.error)))
      ]).then(s => { subs = s; return P.register(); }).catch(reject);
    });
  } finally { clearTimeout(t); subs.forEach(s => s.remove()); }
}
// "save" stores the choice on the server. The switch only moves once that has worked.
export async function setAlerts(change, save) {
  const p = { ...prefs(), ...change };
  if ((change.replies || change.videos) && !(await allowReminders())) {
    setPrefs({ askedAlerts: true });
    throw new Error("Notifications are switched off for Mounjovy. Turn them on in your phone's settings, under Notifications, then try again.");
  }
  let token;
  try { token = await address(); } catch (e) { console.error(e); throw new Error("Your phone couldn't change notifications just now. Check your connection and try again."); }
  await save({ token, replies: p.replies, videos: p.videos });
  refreshed = true;
  setPrefs({ replies: p.replies, videos: p.videos, askedAlerts: true });
}
// Phones change address now and then, so the server is told the current one each time the app is opened.
export async function refreshAlerts(save) {
  const p = prefs();
  if (refreshed || !isPhone() || !(p.replies || p.videos)) return;
  refreshed = true;
  try { if (await remindersAllowed()) await save({ token: await address(), replies: p.replies, videos: p.videos }); }
  catch (e) { refreshed = false; throw e; }
}
// Before signing out: take this phone off the list, without holding up the sign-out if there is no connection.
export async function dropAlerts(save) {
  const p = prefs();
  if (!isPhone() || !(p.replies || p.videos)) return;
  await Promise.race([address().then(token => save({ token, replies: false, videos: false })), new Promise(r => setTimeout(r, 5000))]).catch(() => {});
}
// Tapping a notification opens what it is about.
export async function onAlertTap(go) {
  if (!isPhone()) return;
  const { PushNotifications: P } = await native();
  await P.addListener("pushNotificationActionPerformed", e => { const to = String(e.notification?.data?.go || ""); if (/^(home|guides|post-\d+)$/.test(to)) go(to); });
}

/* ---------- App lock ---------- */
const NAMES = { 1: "Touch ID", 2: "Face ID", 3: "fingerprint", 4: "face unlock", 5: "iris unlock" };
export async function lockInfo() {
  const { BiometricAuth: B } = await native(), r = await B.checkBiometry();
  return { secure: r.deviceIsSecure || r.isAvailable, name: (r.isAvailable && NAMES[r.biometryType]) || "your passcode" };
}
const prove = async reason => { const { BiometricAuth: B } = await native(); await B.authenticate({ reason, cancelTitle: "Cancel", allowDeviceCredential: true, androidTitle: "Mounjovy" }); };

export async function turnOnLock() {
  const i = await lockInfo();
  if (!i.secure) throw new Error("Set a passcode on your phone first, then turn the app lock on.");
  try { await prove("Turn on the app lock"); } catch (e) { throw new Error("The app lock wasn't turned on. Try again when you're ready."); }
  setPrefs({ lock: true });
}
export async function turnOffLock() {
  try { await prove("Turn off the app lock"); } catch (e) { throw new Error("The app lock is still on."); }
  setPrefs({ lock: false });
}

let locked = false, busy = false, leftAt = 0;
const el = () => document.getElementById("lock");
function cover(on, msg = "") {
  const l = el(); if (!l) return;
  l.hidden = !on; document.getElementById("lockMsg").textContent = msg;
  for (const x of document.querySelectorAll(".app, nav")) x.inert = on;
}
export async function unlock() {
  if (busy) return;
  busy = true;
  try { await prove("Unlock Mounjovy"); locked = false; cover(false); }
  catch (e) { cover(true, e?.code === "passcodeNotSet" || e?.code === "noDeviceCredential" ? "Your phone has no passcode now. Set one in your phone's settings, or sign out below." : ""); }
  finally { busy = false; }
}
// Forget this phone's settings when someone signs out, so nothing carries over to the next person.
export async function forget() {
  if (!isPhone()) return;
  try { localStorage.removeItem(KEY); } catch (e) {}
  refreshed = false; locked = false; cover(false);
  await syncReminders(0).catch(() => {});
  await native().then(m => m.PushNotifications.unregister()).catch(() => {});
}
export function startLock() {
  if (!isPhone()) return;
  if (prefs().lock) { locked = true; cover(true); unlock(); }
  document.addEventListener("visibilitychange", () => {
    if (!prefs().lock || busy) return;
    if (document.hidden) { if (!locked) leftAt = Date.now(); cover(true); }
    else if (!locked && Date.now() - leftAt < GRACE) cover(false);
    else { locked = true; unlock(); }
  });
}
