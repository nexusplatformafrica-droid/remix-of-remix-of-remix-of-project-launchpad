# MOVIE MAX movie relay — Netlify

MovieBox's movie file server refuses every request from Cloudflare's network, so
movie bytes, subtitles and catalog calls go through this relay. Netlify Edge runs
on Deno's network, which the file server accepts.

## Deploy (about a minute, no build, no dependencies)

1. Open <https://app.netlify.com/drop>
2. Drag this folder — or `netlify-relay.zip` — onto the page.
3. Wait for **Site published** and copy the new address, e.g.
   `https://your-new-site.netlify.app`.
4. Open that address in a browser: it must say `missing u`. That proves the relay is live.
5. In MOVIE MAX: admin dashboard → **Settings → Movie relay**, paste the address,
   then **Save and test**. It streams a real movie file through the relay before saving.
   Or send the address to Lovable chat and it becomes the built-in default.

## If the new site also says "Usage exceeded"

Netlify pauses **every site in the team account** once the monthly free allowance
is used up, so a brand-new site under the same account stays paused until the next
billing cycle or a paid plan. In that case deploy from a different Netlify account
or team, or use another host on an accepted network (Deno Deploy works the same way).

## Files

- `netlify/edge-functions/relay.ts` — the relay itself.
- `netlify.toml` — tells Netlify there is no build step.
- `public/index.html` — placeholder so the source folder is never published as a site.
