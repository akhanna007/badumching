# WeekPilot

**Say it. It's done. Keep moving.**

A weekly planner with an AI assistant that acts for you. Tell it what you need, by voice or text, and it adds, moves and ticks off items on your week. A five-minute evening check-in turns today into tomorrow's plan.

**[Try it live](https://weekpilotai.netlify.app)** · free, no account needed · bring your own AI key

![The daily check-in: tomorrow's plan, added to the week in one click](docs/media/checkin-to-week.gif)

## What it does

- **An assistant that takes action.** "Move the dentist to Friday", "what's left this week?" It works through 46 planner tools, shows a receipt for every change, and every change can be undone.
- **Your choice of AI.** Gemini (free tier), Azure AI Foundry (e.g. gpt-4.1-mini), or any OpenAI-compatible endpoint. Keys stay in your browser and are never synced.
- **Daily check-in.** The same six questions each evening, a streak, and one click to put tomorrow's plan on the week.
- **A week that shows progress.** A goals banner, a progress bar on each day, and a tab title and icon that fill in as the week gets done.
- **Everywhere you are.** Optional sync with Supabase (row-level security, live updates), installable on your phone.

![The daily check-in page](docs/media/checkin.jpg)

## How it's built

```mermaid
flowchart LR
  U([You: type or speak]) --> APP[WeekPilot<br/>React 19 + Vite]
  APP -- voice --> GL[Gemini Live]
  APP -- typed chat --> LOOP[Agent loop<br/>src/ai]
  LOOP -- tool calls --> TOOLS[46 planner tools<br/>WebMCP]
  LOOP --> PICK{Provider}
  PICK --> GEM[Gemini]
  PICK --> AZ[Azure AI Foundry]
  PICK -. browser blocked by CORS .-> FN[Netlify function /api/ai<br/>allowlisted hosts only]
  APP <-- sync --> DB[(Supabase<br/>RLS + Realtime)]
```

- **Agent loop** (`src/ai/agentLoop.ts`): send the conversation and tools to the model, run the tools it asks for, send back the results, repeat until it answers. A step limit protects your credits. Tested with a fake model, so the tests need no network.
- **One provider interface** (`src/ai/provider.ts`): any OpenAI-compatible endpoint. Moving from Gemini to Azure needed no code changes, only settings.
- **Server function** (`netlify/functions/ai.ts`): forwards requests for providers that block browsers, only to an allowlist of AI hosts, so it can't be used as an open proxy.
- **Sync** (`src/sync.ts`, `supabase/`): one JSON document per user, row-level security in the database, merged field by field so two devices don't overwrite each other.

## What I learned building it

This started as a hands-on project for learning AI application development. Along the way:

- **React and state:** components, a zustand store with undo, tests with Vitest.
- **Tool calling and agent loops:** how a model "remembers" (it doesn't: you send the conversation each time) and how tool results flow back.
- **Azure AI Foundry:** deploying gpt-4.1-mini and using its OpenAI-compatible v1 endpoint.
- **Web security basics:** CORS, why keys must not be built into a public site, and avoiding open proxies.
- **Databases and auth:** Supabase magic-link sign-in, row-level security, realtime sync.
- **Shipping:** Netlify deploys on every merge, pull-request previews, and one PR per change.

## Run it yourself

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest
npm run build
```

Add an AI key in the app under **Voice & chat**. Everything else works without one. The in-app guide (**Settings › How this works**) covers the assistant, goals, prompts and the daily check-in.

### Sync with Supabase (optional)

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

## Credits and license

WeekPilot is a fork of [badumching](https://github.com/sdras/badumching) by Sarah Drasner, used under the Apache License 2.0 (see `LICENSE`). The planner, its tools and its design come from badumching. This fork adds the agent loop and provider choice (Gemini, Azure, Custom), the server function, the daily check-in, the goals banner, the day progress bar, the personal greeting and tab progress, readability fixes and the setup guides, and renames the app.
