# Tasks

- [ ] Repair developer poster delivery on independent deployments and show Google's detected-account sign-in button; verify image and chooser.

- [ ] Deploy `netlify-relay/` to Netlify and point the site at the new address (old relay site is paused: Netlify "Usage exceeded"); package verified by streaming a real movie file through it.

- [x] Switch Uganda customer mobile money to pawaPay, preserving existing Relworx payment status and admin services; verify routing and provider requests. Live pawaPay lists Uganda Airtel and MTN; a real charge needs a signed-in buyer and phone approval.
- [x] Find a free non-Railway host with a static outgoing IP for the Relworx service: Oracle Always Free compute with a reserved IP; capacity, idle reclamation and Relworx allowlisting still apply.

- [x] Keep login posters on one side and polish the separate sign-in side; verify desktop and phone.

- [x] Replace invented developer background artwork with authentic released-movie posters and verify desktop/phone rendering.

## Developer companies, trial and dashboards
- [ ] Verify a live paid registration and signed-in admin actions (needs a real signed-in buyer and payment).
- [x] Build a polished developer dashboard with a collapsible sidebar, usage, keys, subscription and documentation areas.
- [x] Add a shareable signed-in company registration form with representative, country, contact and company profile.
- [x] Charge the USD 2.34 processing fee through every supported payment method and activate exactly seven days of unlimited API use only after confirmed payment.
- [x] Protect every developer API and media response with a valid key; expired access must return a subscribe message and developer-page link.
- [x] Add admin company/developer management with activation, deactivation, plan changes and a shareable registration link.
- [x] Add dashboard user/team management, roles and access controls with a polished navigation experience.
- [x] Capture and show desktop and phone screenshots of the finished developer dashboard.
- [x] Add focused tests and verify registration, payment gating, key creation, expiry and admin controls end to end where credentials permit.

## Card payment repair
- [x] Move card order creation, preparation, confirmation and activation to the original database, excluding orders from membership lists.
- [x] Make the card payment window landscape with side-by-side fields where space allows.
- [ ] Verify live secure card fields and payment completion (blocked: no Firebase buyer session; standalone Whop probe still shows loading placeholders).

- [x] App download banner restyled to match the MOVIE MAX TV banner (blue + curved circle), 15s timeout kept.

- [x] Explain where to obtain a Firebase export, including any billing requirement.

- [ ] Recover movie records manually (blocked: Firebase returns 429; ZIP has no data export and original-site caches contain no uploaded movies).
- [x] Build Movie max 2.6.0 Windows installer; browser download verified with exact filename and matching bytes.

- [ ] Copy Firebase movies and episodes, then enable verified database cutover (blocked by Firebase read quota).
- [x] Configure editable database defaults and preserve Firebase login.
- [x] Add private desktop subscription/role fallback; unit tests pass and unsigned requests are rejected.
- [ ] Verify signed-in copy and desktop paid-access flow with real records (blocked by Firebase read quota and unavailable Firebase user session).
- [x] Upload installer to public R2, keep project asset copy, provide downloadable setup and update all Windows download buttons.
- [ ] Activate new account checks on the desktop's active website (blocked: luofilm.site still returns 404 for the new endpoint; updated website must be deployed there).

- [x] Create home-page-only dark floating App Download banner (`AppDownloadBanner`, 5s timeout, website only, opens `/app`)
- [x] Include all people from the 6 uploaded MTN banners cleanly (dark theme, zero blur, no MTN logos) in the home App Download banner
- [x] Highlight "Up to 4K HD" quality for desktop on the banner (and verify `/app` desktop copy matches)
- [x] Verify desktop & phone views of the home banner via Playwright screenshots, verify 5s auto-timeout and `/app` link, and commit
## Uganda Relworx / Railway
- [x] Route Uganda mobile money to Relworx and preserve other-country pawaPay.
- [x] Deliver single-file secure Railway backend covering all documented Relworx services with setup guide.
- [x] Connect dashboard live Relworx transactions, Uganda withdrawals, and product tools.
- [x] Restyle Whop checkout surround with site branding, preserving hosted card fields.
- [x] Test routing, amount limits and backend security; public payment page checked on desktop/mobile.
- [ ] Verify signed-in dashboard and Whop window (blocked: Firebase user session and live checkout session unavailable).
- [ ] Connect and verify real payments (blocked: deployed Railway URL and configured credentials required).

## Single Railway function and matching card checkout
- [x] Deliver only one copy-paste Railway function with configuration notes inside it.
- [x] Replace the full card embed with custom Whop hosted fields styled to match the floating plan.
- [x] Bun function starts and rejects anonymous payouts; card ownership/pricing tests pass; desktop/mobile sign-in gate checked.
- [ ] Verify live custom card fields and payment completion (blocked: Firebase buyer session and configured Whop account required).
- Move site database (movies, subscriptions) to Supabase; key stored server-side like payment keys. Key saved; movie copy waits for the Firebase daily limit to reset (admin Settings → copy tool).
