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

export const MORE_GUIDES = ["Storing and travelling with your pen", "Moving up a dose", "Getting rid of needles safely"];
