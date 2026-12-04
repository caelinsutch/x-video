# x-video

A Cloudflare Worker that turns an X (Twitter) post link into a downloadable MP4.

Paste a link, preview the video, and download it at the original quality (1080p when X has it)
or a smaller size. Works for videos and GIFs, including the video in a quoted post.

## Use it

- **Paste a link** on the home page.
- **Swap the domain**: change `x.com` in any post URL to the Worker's host, e.g.
  `https://x.com/americagov/status/2128607038489903192` →
  `https://<worker-host>/americagov/status/2128607038489903192`.
- **Bookmarklet**: drag "Get X video" from the page footer to your bookmarks bar and click it on
  any post.

## Run and deploy

```bash
bun install
bun run dev      # http://localhost:8787
bun run deploy   # wrangler deploy → https://x-video.<subdomain>.workers.dev
```

## How it works

- `GET /api/resolve?url=…` reads the post from X's public embed endpoint
  (`cdn.syndication.twimg.com/tweet-result`, the one the embed widget uses, no API key) and returns
  the MP4 variants sorted by bitrate. That endpoint only allows CORS from `platform.twitter.com`,
  which is why this needs a Worker rather than a static page.
- `GET /download?src=…&name=…` streams the file from `video.twimg.com` with a
  `Content-Disposition: attachment` header so the browser saves it. It only proxies
  `video.twimg.com`, so it can't be used as an open proxy.
- X rejects requests without a `User-Agent`, and Workers don't send one by default, so the Worker
  sets one.

Only public posts work. Protected, deleted, and age-restricted posts return an error.
