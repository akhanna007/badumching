# WeekPilot

**Say it. It's done. Keep moving.**

A weekly planner with an AI assistant that acts for you: tell it what you need, by voice or text, and it adds, moves and ticks off items on your week. Goals, journals, boards and timelines sit around the week, and your progress shows as you go. It works with your own AI key (Gemini, or any OpenAI-compatible endpoint such as Azure AI Foundry), and your planner stays in your browser unless you turn on sync.

WeekPilot is a fork of [badumching](https://github.com/sdras/badumching) by Sarah Drasner, used under the Apache License 2.0 (see `LICENSE`). This fork adds the provider-agnostic agent loop, the Custom AI engine, the server proxy, the goals banner, the day progress bar and the Gemini setup guide, and renames the app.

## Daily check-in

A page type for a short evening reflection: **New page › Daily check-in**. The same questions every day on one page (what went well, what could have gone better, what to do tomorrow), saved as you type. A streak and four weeks of dots keep the habit visible, past check-ins are listed below, and each line under "What do I want to do tomorrow?" can be added as a to-do on tomorrow's card in one click. Questions are editable. The in-app guide (Settings › How this works) explains each part.

## Sync with Supabase (optional)

Out of the box everything lives in this browser's localStorage. To keep the planner the same across devices:

1. Create a Supabase project and run `supabase/schema.sql` in its SQL editor. It makes one `planners` table (one JSON document per user, row-level security on) and turns on Realtime for it. Then run `supabase/storage.sql`, which makes the `covers` bucket where uploaded cover images live (each user writes only inside their own folder; images are readable by link).
2. Enable the Email provider under Authentication → Providers (magic links are on by default).
3. Copy `.env.example` to `.env.local` and paste the project URL and publishable key from Project Settings → API Keys (an older project's anon key works too, as `VITE_SUPABASE_ANON_KEY`). Keep the secret key out of any `VITE_` variable. Restart `npm run dev`.
4. In the app, open **Sync** at the bottom of the sidebar and enter your email. The link it sends signs you in.
5. For the deployed site, add the same two `VITE_` values in Netlify (**Keys and secrets**, not marked secret, available to builds), then rebuild: `VITE_` values are baked in at build time, so they only take effect on the next deploy.

Notes from setting this up (December 2026):
- In Supabase **Authentication → URL Configuration**, set the Site URL to the deployed origin and add every origin to Redirect URLs (e.g. `https://weekpilotai.netlify.app/**` and `http://localhost:5173/**`).
- Supabase only allows editing email templates (to add the six-digit `{{ .Token }}` code) once a custom SMTP sender is set up. Without it, the sign-in link still works in any browser.
- The first sign-in on a new account sends a "Confirm your email address" email; that confirmation signs you in.
- Supabase's built-in email sends only a few messages per hour, and free projects pause after about a week without activity (unpause from the dashboard, nothing is lost).

Uploaded cover images show immediately on the device that picked them and are uploaded to the `covers` bucket on the next sync, so other devices get a link rather than the image data. Whatever was on the device that signs in first becomes the synced copy. After that the newest save wins, every edit uploads about a second after you stop typing, and other open devices pick it up live. API keys you paste into settings (Anthropic, Unsplash) never leave the device.

---

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
