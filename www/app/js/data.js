// Medicines, doses and guide content. Edit this file to add doses, guides or videos.
export const DRUGS = {
  Mounjaro: {
    doses: ["2.5 mg", "5 mg", "7.5 mg", "10 mg", "12.5 mg", "15 mg"],
    pen: "KwikPen (four doses per pen, dial and click)",
    steps: [
      "Check the pen label, dose and expiry date",
      "Attach a new needle and prime the pen",
      "Turn the dose knob until it stops and shows the dose symbol",
      "Inject into stomach, thigh or upper arm and hold as the leaflet says",
      "Remove the needle and put it in a sharps bin"
    ],
    leaflet: "https://www.medicines.org.uk/emc/product/15481/pil"
  },
  Wegovy: {
    doses: ["0.25 mg", "0.5 mg", "1 mg", "1.7 mg", "2.4 mg"],
    pen: "FlexTouch (four doses per pen, dial and press)",
    steps: [
      "Check the pen label, dose and expiry date",
      "Attach a new needle and check the flow",
      "Turn the dose selector until the counter shows your dose",
      "Inject into stomach, thigh or upper arm and hold as the leaflet says",
      "Remove the needle and put it in a sharps bin"
    ],
    leaflet: "https://www.medicines.org.uk/emc"
  }
};

export const SITES = ["Stomach, left", "Stomach, right", "Thigh, left", "Thigh, right", "Upper arm, left", "Upper arm, right"];

// Videos per medicine and dose. Put a YouTube video ID in "youtube" (the part after
// "v=" in the address) only for videos you own or have permission to show.
// Empty means the app shows "Video coming soon" for that dose.
export const VIDEOS = {
  Mounjaro: { "2.5 mg": "", "5 mg": "", "7.5 mg": "", "10 mg": "", "12.5 mg": "", "15 mg": "" },
  Wegovy: { "0.25 mg": "", "0.5 mg": "", "1 mg": "", "1.7 mg": "", "2.4 mg": "" }
};

// Side effects members can tick in a check-in. These are the common ones named in the patient leaflets.
export const EFFECTS = ["Nausea", "Being sick", "Constipation", "Diarrhoea", "Heartburn", "Stomach ache", "Tiredness", "Headache", "Dizziness", "Sore injection site"];

// The slides shown before sign-in. "art" picks the drawing in app.js.
export const SLIDES = [
  { art: "ring", title: "Your GLP-1 pen tracker", text: "For people prescribed a weekly GLP-1 weight loss pen. Log each injection and always know when your next pen day is." },
  { art: "chart", title: "See your progress", text: "Track your weight, see where each dose change landed, rotate injection sites and note side effects." },
  { art: "play", title: "Watch how to use your pen", text: "Step-by-step video guides for every dose, from your first pen to your highest." },
  { art: "chat", title: "Forum and AI assistant", text: "Talk to others on the same journey in a moderated forum, and ask the Mounjovy AI assistant any time." }
];

export const MORE_GUIDES = ["Storing and travelling with your pen", "Moving up a dose", "Getting rid of needles safely"];

// Accepts a YouTube link or a bare video ID and returns the 11-character ID, or "".
export const ytId = s => {
  s = String(s || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
};

// Forum topics. Ids must match netlify/lib/topics.js.
export const TOPICS = [
  { id: "just-starting", name: "Just starting", about: "Your first weeks and what to expect" },
  { id: "injection-day", name: "Injection day", about: "Using the pen, injection sites and routines" },
  { id: "side-effects", name: "Side effects", about: "How you're feeling and what has helped you" },
  { id: "food-appetite", name: "Food and appetite", about: "Meals, protein, hydration and cravings" },
  { id: "moving-up", name: "Moving up a dose", about: "Experiences of changing dose with your prescriber" },
  { id: "exercise-energy", name: "Exercise and energy", about: "Staying active and keeping your strength" },
  { id: "wins", name: "Wins and progress", about: "Milestones, big and small" },
  { id: "plateaus", name: "Plateaus and motivation", about: "Slow weeks and keeping going" },
  { id: "travel-storage", name: "Travel and storage", about: "Holidays, flights and keeping your pen cold" },
  { id: "maintenance", name: "Maintenance and coming off", about: "Life at your goal and what comes next" },
  { id: "general", name: "General chat", about: "Everything else" }
];
