import { PAGE } from "./page";

const SYNDICATION = "https://cdn.syndication.twimg.com/tweet-result";
const VIDEO_HOST = "video.twimg.com";
// X rejects requests without a User-Agent (Workers send none by default).
const UA = "Mozilla/5.0 (compatible; x-video/1.0)";

interface Variant {
  content_type: string;
  url: string;
  bitrate?: number;
}

interface Media {
  type: string;
  media_url_https?: string;
  video_info?: { variants: Variant[]; duration_millis?: number };
}

interface Tweet {
  __typename?: string;
  id_str?: string;
  text?: string;
  user?: { screen_name?: string; name?: string };
  mediaDetails?: Media[];
  quoted_tweet?: Tweet;
}

export interface Video {
  url: string;
  width: number;
  height: number;
  bitrate: number;
}

export interface Clip {
  kind: "video" | "gif";
  poster: string | null;
  durationMs: number | null;
  variants: Video[];
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Accepts x.com / twitter.com / fxtwitter / vxtwitter links, or a bare status ID. */
export function parseTweetId(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d{5,25}$/.test(trimmed)) return trimmed;
  let url: URL;
  try {
    url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|mobile)\./, "");
  if (!/^(x|twitter|fxtwitter|vxtwitter|fixupx|fixvx)\.com$/.test(host)) return null;
  return url.pathname.match(/\/status(?:es)?\/(\d{5,25})/)?.[1] ?? null;
}

/** The token the public embed widget sends; derived from the ID, not a secret. */
export function syndicationToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

function toClip(media: Media): Clip | null {
  if (media.type !== "video" && media.type !== "animated_gif") return null;
  const variants = (media.video_info?.variants ?? [])
    .filter((v) => v.content_type === "video/mp4")
    .map((v) => {
      const size = v.url.match(/\/(\d+)x(\d+)\//);
      return {
        url: v.url,
        width: size ? Number(size[1]) : 0,
        height: size ? Number(size[2]) : 0,
        bitrate: v.bitrate ?? 0,
      };
    })
    .sort((a, b) => b.bitrate - a.bitrate);
  if (variants.length === 0) return null;
  return {
    kind: media.type === "video" ? "video" : "gif",
    poster: media.media_url_https ?? null,
    durationMs: media.video_info?.duration_millis ?? null,
    variants,
  };
}

async function resolve(id: string) {
  const url = new URL(SYNDICATION);
  url.searchParams.set("id", id);
  url.searchParams.set("token", syndicationToken(id));
  url.searchParams.set("lang", "en");
  const res = await fetch(url, {
    headers: { "user-agent": UA },
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (res.status === 404) throw new HttpError(404, "That post doesn't exist or isn't public.");
  if (!res.ok) throw new HttpError(502, `X returned ${res.status} for post ${id}.`);

  const tweet: Tweet = await res.json();
  if (tweet.__typename === "TweetTombstone") {
    throw new HttpError(404, "That post is unavailable (deleted, protected, or age-restricted).");
  }
  const own = (tweet.mediaDetails ?? []).map(toClip).filter((c): c is Clip => c !== null);
  const quoted = (tweet.quoted_tweet?.mediaDetails ?? [])
    .map(toClip)
    .filter((c): c is Clip => c !== null);
  const clips = own.length > 0 ? own : quoted;
  if (clips.length === 0) throw new HttpError(404, "That post has no video or GIF.");

  return {
    id,
    author: tweet.user?.screen_name ?? null,
    name: tweet.user?.name ?? null,
    text: tweet.text ?? "",
    clips,
  };
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

async function download(params: URLSearchParams): Promise<Response> {
  const raw = params.get("src");
  if (!raw) throw new HttpError(400, "Missing src.");
  const src = new URL(raw);
  // Only proxy X's own video CDN, so this can't be used as an open proxy.
  if (src.protocol !== "https:" || src.hostname !== VIDEO_HOST) {
    throw new HttpError(400, `src must be an https://${VIDEO_HOST} URL.`);
  }
  const name = (params.get("name") ?? "x-video").replace(/[^\w.-]+/g, "_").slice(0, 80);
  const upstream = await fetch(src, { headers: { "user-agent": UA } });
  if (!upstream.ok || !upstream.body) {
    throw new HttpError(502, `X's video CDN returned ${upstream.status}.`);
  }
  const headers = new Headers({
    "content-type": "video/mp4",
    "content-disposition": `attachment; filename="${name}.mp4"`,
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("content-length", length);
  return new Response(upstream.body, { headers });
}

export default {
  async fetch(request): Promise<Response> {
    const url = new URL(request.url);
    try {
      switch (url.pathname) {
        case "/":
          return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
        case "/api/resolve": {
          const id = parseTweetId(url.searchParams.get("url") ?? "");
          if (!id) throw new HttpError(400, "Paste a link like https://x.com/user/status/123…");
          return json(await resolve(id));
        }
        case "/download":
          return await download(url.searchParams);
        default:
          // Swap the host of any post link for this Worker's: /user/status/123 opens the page.
          if (/\/status(?:es)?\/\d{5,25}/.test(url.pathname)) {
            return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
          }
          return new Response("Not found", { status: 404 });
      }
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("x-video: unhandled error", error);
      return json({ error: "Something went wrong. Try again." }, 500);
    }
  },
} satisfies ExportedHandler;
