# Swich Remit — website + waitlist

The Swich Remit website, plus a working **Join the waitlist** page.
Sign-ups are saved to the **same Supabase `waitlist` table as the waitlist app**, so the counter and the team export cover both.

No build step and no packages: static HTML plus one Vercel function.

## What's in here

| Path | What |
|---|---|
| `index.html` | The website. Every sign-up button (Get started, Open your free account, Download the app, Log in, Start now) goes to `/waitlist` |
| `waitlist.html` | Waitlist page: live counter, email first, then the same form as the app (name, email, city, profile type, then Freelancer / Remote worker / Business fields), and a "You're on the list" screen with the person's place |
| `api/waitlist.js` | Vercel function. `GET` returns the count, `POST` checks every answer and saves the sign-up |
| `assets/waitlist-config.js` | Form options and rules (cities, banks, platforms, services, ranges), used by both the page and the function. Same lists as the app's `www/app.js`: if you change one, change both |
| `assets/` | Swich Remit Halo logo, icon, favicon, Apple touch icon |
| `supabase/website-waitlist.sql` | Database update so website sign-ups can be saved |
| `vercel.json` | Clean URLs (`/waitlist`) and security headers |

## 1. Supabase (already set up)

Use the **same Supabase project** as the waitlist app.

1. **SQL Editor** → run `supabase/website-waitlist.sql`. It's safe whether or not you've already run the app's `schema.sql`. It:
   - allows rows without a signed-in user (website sign-ups have none until email verification is added)
   - adds `source` (`app` or `web`) and `email_verified` (website rows start as `false`)
   - stops the same email joining twice, from either the app or the website
   - keeps the public counter at 1,825 + all sign-ups (app and website; also update the base in the app's send-confirmation Edge Function), and adds `source` and `email_verified` to the `waitlist_export` view
2. Done: the project **swich-remit** (organisation Swich Remit, region Mumbai) is set up and both scripts have been run.

The secret key stays on the server, in Vercel's settings. It never goes into the HTML, so the browser never sees it.

## 2. Deploy to Vercel

1. Push this folder to a GitHub repo (or run `npx vercel` in it).
2. In Vercel: **Add New → Project** → import the repo. Framework preset: **Other**. No build command, no output directory.
3. **Settings → Environment Variables** (Production and Preview):
   - `SUPABASE_URL` = `https://jndknpngwnfjixwsjmjy.supabase.co`
   - `SUPABASE_SECRET_KEY` = the project's secret key (`sb_secret_…`, under Project Settings → API Keys → Secret keys)
4. Deploy, then open `/waitlist` and submit a test entry. It shows up in Supabase → Table Editor → `waitlist` with `source = web`.
5. Add your domain under **Settings → Domains**.

Local testing: `npm i -g vercel`, copy `.env.example` to `.env.local` and fill it in, then `vercel dev`.

## How the form behaves

- Same fields, options and rules as the app. Business NTN must look like `1234567-8`. "Other" platform asks which one.
- The server checks every value against the allowed lists, so changed or invented values are rejected.
- An email that's already on the list (from the app or the website) gets "You're already on the list" and isn't counted twice.
- Spam protection: a hidden honeypot field and a limit of 5 sign-ups per 10 minutes per IP address (best effort). For heavier protection later, add Cloudflare Turnstile or Vercel's firewall.

## Adding email verification later

Website rows are saved with `email_verified = false`. When you add verification:
- send a code or link from the function after the insert (Supabase Auth OTP or Resend, like the app), and set `email_verified = true` once it's confirmed
- or reuse the app's `send-confirmation` Edge Function pattern to email a "you're on the list" confirmation

The success screen currently says "We'll email you as soon as early access opens". It doesn't promise a confirmation email, because none is sent yet.

## Still to do before launch

- The Terms, Privacy and Contact links in the footers are placeholders (`#terms`, `#privacy`, `#contact`).
