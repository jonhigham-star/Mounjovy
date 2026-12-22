# Mounjovy

Companion app for people on weekly weight loss injection pens: injection tracker, pen guides, a paid forum checked by AI, and a paid AI assistant.

## What's in here

| Folder | What it is |
| --- | --- |
| `www/index.html` | The public website: what the app is, with App Store and Google Play buttons. |
| `www/app/` | The app itself. This is what goes inside the iPhone and Android builds. |
| `www/app/admin.html` | Owner back end: members, approvals, free access, posts to review. |
| `www/app/js/config.js` | Public settings: database address, price label, pharmacy partners. |
| `www/app/js/data.js` | Medicines, doses, guide steps and video IDs. |
| `netlify/functions/` | Server side: assistant, forum moderation, payments. |
| `netlify/lib/medicine-info.js` | Reads the UK public medicine pages the assistant answers from. |
| `www/app/js/progress.js` | Progress tracking: weight chart, units, side-effect and injection-site summaries, share picture. |
| `supabase/schema.sql` | Database tables and access rules. |
| `www/privacy.html`, `www/terms.html` | Draft privacy policy and terms. Need company details and legal review. |
| `docs/app-store-listing.md` | Draft text for the App Store listing. |
| `supabase/add-progress.sql` | One-off addition for a database created before progress tracking. |
| `capacitor.config.json` | Wrapper settings for the iPhone and Android builds. |

## Demo mode

With `SUPABASE_URL` empty in `www/app/js/config.js`, the app runs in demo mode: everything stays on the device, there are no real accounts or payments, and the assistant gives a placeholder answer. A "Demo mode" tag shows in the header.

## Going live

1. **Netlify** – add a new site from this repository. It reads `netlify.toml`, so no build settings are needed.
2. **Supabase** – create a project, open the SQL editor, paste in `supabase/schema.sql` and run it. Copy the project URL and anon key into `www/app/js/config.js`.
3. **Anthropic** – create an API key for the assistant and forum checks.
4. **Stripe** – create a subscription product priced at £9.99 a month and copy its price ID. Add a webhook pointing at `https://YOUR-SITE/api/stripe-webhook` for `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`.
5. **Netlify environment variables** – set these in the site settings. Never put them in this repository.

| Variable | From |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase project settings |
| `ANTHROPIC_API_KEY` | Anthropic console |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` | Stripe dashboard |
| `OWNER_EMAIL`, `RESEND_API_KEY` (optional) | Emails you when a post is held or flagged |

6. **Owner account** – sign up in the app, then run the last line of `schema.sql` with your username. You can then sign in at `https://YOUR-SITE/admin` to approve or suspend members, give free access, add guide videos, review held posts, and switch on approval for new sign-ups.
7. **Assistant** – run `supabase/add-assistant.sql`, add `ANTHROPIC_API_KEY` in Netlify, then use "Check it's ready" on the admin page before turning it on. `ASSISTANT_DAILY_LIMIT` changes the daily questions per member (20).

## Progress tracking

Members log weight and side effects as check-ins. If your Supabase database was set up before this was added, paste `supabase/add-progress.sql` into the SQL editor and run it once. Until then check-ins are kept on each member's phone only; the first time the app loads after the table exists, it moves them to the member's account.

The share picture shows the change in weight and the shape of the chart. It leaves out the member's weight, name and medicine on purpose.

## App Store and Google Play

Needs a Mac with Xcode (iPhone) or Android Studio, plus Apple and Google developer accounts.

```
npm install
npm run ios       # or: npm run android
```

Before submitting:

- Set `API_BASE` in `www/app/js/config.js` to the live site address.
- Replace `www/app/icon.svg` with proper PNG app icons.
- Add Apple and Google in-app purchase. Both stores require their own payment system for subscriptions sold inside the app; Stripe here covers the website only.
- Both stores review health and medical apps closely. Expect questions about the assistant and the forum.

## Before launch: get these checked

- **Name.** "Mounjovy" echoes two registered medicine brands. UK advertising guidance treats a product name that references a prescription-only medicine as advertising it, and there is trade mark risk.
- **Pharmacy links.** UK rules ban advertising prescription-only medicines to the public. `PARTNERS` in `config.js` is empty for that reason.
- **Assistant.** Software that gives personal medical advice can count as a medical device. The assistant is limited to general public information and hands urgent questions to a person, but this needs a regulatory opinion.
- **Health data.** Injection logs are health data under UK GDPR. A privacy policy and a data protection assessment are needed before real users sign up.
- **Videos.** Only add videos you own or have permission to show.

<!-- Rebuilt after server settings were added. -->

## Phone features

`www/app/js/phone.js` holds the pen-day reminders and the app lock. They appear only in the installed app. The native plugins are copied into `ios/plugins` so Xcode builds from this repository alone.

After changing anything in `www/app`, run `npx cap copy ios`. Don't run `npx cap sync ios`: it rewrites `ios/App/CapApp-SPM/Package.swift` to point at `node_modules`, which isn't in the repository.
