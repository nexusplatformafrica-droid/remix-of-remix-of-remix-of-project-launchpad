// MovieBox movie relay — Netlify Edge Function (Deno runtime).
//
// WHY THIS FILE EXISTS
// MovieBox's movie file server answers "427 Forbidden" to every request coming
// from Cloudflare's network, so the MOVIE MAX site Worker cannot pull movie
// bytes itself and sends those requests here. Netlify Edge runs on Deno's
// network, which the file server accepts. Plain `fetch` only — no
// `cloudflare:sockets`, no Node APIs.
//
// DEPLOY (no build, no dependencies)
//   1. Open https://app.netlify.com/drop
//   2. Drag this folder (or its ZIP) onto the page.
//   3. Wait for "Site published" and copy the new https://…netlify.app URL.
//   4. Open that URL — the page must say "missing u". That proves the relay is live.
//   5. Paste the URL into MOVIE MAX admin → Settings → Movie relay → Save and test.
//
// WHAT THE SITE SENDS
//   GET {this site}/?u=<percent-encoded https url>  — movie bytes, subtitles, API JSON
//   POST {this site}/?u=<percent-encoded https url> — MovieBox BFF JSON calls
// Anything else is refused.

const ALLOWED =
  /(^|\.)(aoneroom\.com|mzfi\.me|movieboxhd\.net|moviebox\.ph|hakunaymatata\.com|inmoviebox\.com)$/;

// Request headers forwarded upstream (the ones MovieBox's servers check).
const PASS = [
  "authorization",
  "referer",
  "user-agent",
  "content-type",
  "accept",
  "accept-language",
  "x-client-info",
  "x-request-lang",
  "range",
  "if-range",
];

// Response headers handed back to the site Worker.
const EXPOSE = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "content-disposition",
  "x-user",
];

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
  "access-control-allow-headers": "Range, If-Range, Content-Type, Authorization, Referer, User-Agent",
  "access-control-expose-headers": EXPOSE.join(", "),
  "access-control-max-age": "86400",
};

function refuse(text: string, status: number): Response {
  return new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
}

export default async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  const raw = new URL(request.url).searchParams.get("u");
  if (!raw || raw.length > 2000) return refuse("missing u", 400);

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return refuse("missing u", 400);
  }
  if (target.protocol !== "https:" || !ALLOWED.test(target.hostname)) {
    return refuse("host not allowed", 403);
  }

  const headers = new Headers();
  for (const key of PASS) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }

  const isRead = request.method === "GET" || request.method === "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body: isRead ? undefined : await request.arrayBuffer(),
      redirect: "follow",
    });
  } catch (e) {
    // Upstream refused or dropped the connection — say so instead of crashing.
    const why = e && typeof e === "object" && "message" in e ? String((e as Error).message) : String(e);
    return refuse(`relay error: ${why}`, 502);
  }

  const out = new Headers();
  for (const key of EXPOSE) {
    const value = upstream.headers.get(key);
    if (value) out.set(key, value);
  }
  if (!out.has("content-type")) out.set("content-type", "application/json");
  for (const [key, value] of Object.entries(CORS)) out.set(key, value);

  // Bytes are streamed straight through so Range seeks and downloads work.
  return new Response(upstream.body, { status: upstream.status, headers: out });
};

export const config = { path: "/*" };
