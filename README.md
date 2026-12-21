# Motion Playground development

Use Node 24 and run `npm start`. Open http://127.0.0.1:8000. The server renders the two Fundamentals lessons for everyone. An unlock creates a six-month browser session. The other chapters and the starter download require that session. A static file server cannot run this version.

## Learner activity

Open `/owner` with username `owner`. For local development, read the generated password from `.motion-data/owner-password` in this checkout. Set `OWNER_PASSWORD` to supply your own secret. The hosted report requires this variable.

The report groups registrations by the email supplied. The address is unverified. It records visits, estimated active time and starter download requests after unlocking. The browser samples focused, visible time and uses a one-minute reading idle window. Quiz answers, typed prompts and anonymous visits are excluded.

## Hosting

Run one service with Node 24 and the start command `npm start`. On Railway, attach a persistent volume. The app uses `RAILWAY_VOLUME_MOUNT_PATH` automatically or an explicit `DATA_DIR`. Set `OWNER_PASSWORD` in the service environment and serve via HTTPS. The SQLite database and session records live on that volume. Keep the volume when redeploying.

Run `npm test` for the access, activity, download and report integration checks. Tests use a temporary database.

To review the locked visitor flow locally, open `/dev/lock`. This clears this browser’s unlock cookie and returns to Fundamentals.

## PostHog

Set `POSTHOG_PROJECT_TOKEN` and `POSTHOG_HOST` from your PostHog project settings, either in a local `.env` file or in the hosting environment. `npm start` reads the local file. The official Node SDK sends named events through the backend. Without these values, lessons and local reporting continue to work.

Events include `lesson_viewed`, `locked_lesson_selected`, `lessons_unlocked`, `demo_played`, `demo_dragged`, `parameter_changed`, `prompt_copied`, `resource_downloaded`, and `lesson_active_time`. For time reports, sum `active_seconds` on `lesson_active_time` events. Retries of visit updates contribute only additional active time. Name and email are person properties. Event properties contain lesson and chapter identifiers, never typed prompt text.

Anonymous Fundamentals activity joins the learner profile on unlock. Profiles use an opaque stored ID. All events carry `app=motion_playground` and an `environment` value of `development` or `production`, so filter development activity out of launch reports.

The official browser SDK is served locally at `/posthog.js`. It records one pageview per lesson navigation, browser sessions, and masked session replays when recording is enabled in PostHog. The same session ID is attached to backend lesson events; the application cookie remains the authority for learner identity. Registration dialogs are blocked from replay, all input values and editable responses are masked, and replay console/network payload capture is disabled. The owner report does not load the browser SDK.

PostHog reports: [Learner activity](https://eu.posthog.com/project/402818/dashboard/1218257). The dashboard has separate tabs for local testing and production. Active time is an estimate for unlocked learners, not a completion measure. Enable recording in PostHog project settings before testing replay. Browser analytics follows the existing site consent behavior; no consent interface has been added.

## Embedding in Framer

Set `EMBED_ORIGINS` to the exact HTTPS origins of the published site and any specific Framer previews. Do not use paths, trailing slashes, or wildcard domains. Unconfigured installations deny framing; `/owner` always denies framing.

For reliable lesson-unlock cookies, attach a Railway custom subdomain under the same registrable domain as the published Framer site, then embed that HTTPS URL. Add the CNAME and verification TXT records supplied by Railway. Embedding the Railway address cross-site can block the existing SameSite=Lax session cookies; allowing frames alone does not fix that. Framer preview hosts may therefore display the public lessons but should not be treated as a test of same-site unlock persistence.

## Email validation

Set server-only `QUICKEMAILVERIFICATION_API_KEY` to enable mailbox checks during unlock. Submitted emails are shared with QuickEmailVerification; names are not. Keep the provider account on its free tier with auto-recharge disabled. The app reserves at most 100 API calls per UTC day in SQLite, across restarts and simultaneous requests. Other applications using the same provider key share the provider's credits.

Format, reserved/disposable domain and DNS MX checks run first. Positive mailbox results cache for 30 days; invalid results for one day and disposable results for seven days. Unknown/catch-all results allow access but are marked unverified. Missing credentials, daily-cap exhaustion, provider errors and DNS timeouts fall back without blocking the visitor. Definitely nonexistent domains are blocked. Temporary failures cache for ten minutes. Free and role-based mailboxes remain allowed. The private owner report shows verified/unverified status; existing learners remain unverified until a new unlock checks their address. Validation does not prove ownership.

Production visitor and session cookies use `SameSite=None; Secure; HttpOnly; Partitioned` so supported browsers retain the session inside the approved cross-site embed. Each top-level site has a separate cookie partition. Older browsers or explicit cookie blocking may still need the same-site custom subdomain, or a standalone tab. POST requests continue to require JSON and reject mismatched Origin headers.
