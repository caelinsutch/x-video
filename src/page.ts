export const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>X video downloader</title>
<style>
  :root { color-scheme: light dark; --fg: #111; --muted: #666; --bg: #fafafa; --card: #fff; --line: #e4e4e4; --accent: #111; --accent-fg: #fff; }
  @media (prefers-color-scheme: dark) { :root { --fg: #f2f2f2; --muted: #9a9a9a; --bg: #0b0b0b; --card: #161616; --line: #2a2a2a; --accent: #f2f2f2; --accent-fg: #111; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--fg); -webkit-font-smoothing: antialiased; }
  main { max-width: 640px; margin: 0 auto; padding: clamp(32px, 8vw, 72px) 20px; }
  h1 { font-size: clamp(26px, 5vw, 34px); line-height: 1.15; letter-spacing: -0.02em; margin: 0 0 8px; text-wrap: balance; }
  p.lede { color: var(--muted); margin: 0 0 28px; text-wrap: pretty; }
  form { display: flex; gap: 8px; }
  input { flex: 1; min-width: 0; font: inherit; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--fg); }
  input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
  button, .btn { font: inherit; font-weight: 600; padding: 12px 18px; border: 0; border-radius: 10px; background: var(--accent); color: var(--accent-fg); cursor: pointer; text-decoration: none; white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; }
  button:disabled { opacity: .5; cursor: wait; }
  .btn.secondary { background: transparent; color: var(--fg); border: 1px solid var(--line); font-weight: 500; padding: 8px 12px; font-size: 14px; }
  #status { color: var(--muted); margin: 16px 0 0; min-height: 1.5em; }
  #status.error { color: #d33; }
  .clip { margin-top: 20px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  .clip video { display: block; width: 100%; max-height: 60vh; background: #000; }
  .clip .body { padding: 16px; display: grid; gap: 12px; }
  .meta { color: var(--muted); font-size: 14px; overflow-wrap: anywhere; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; }
  footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; text-wrap: pretty; }
  footer p { margin: 0; line-height: 2; }
  footer strong { color: var(--fg); }
  footer code { font: 13px ui-monospace, SFMono-Regular, monospace; background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 2px 6px; overflow-wrap: anywhere; }
  footer .btn.secondary { padding: 2px 10px; font-size: 13px; line-height: 1.6; cursor: grab; }
  @media (max-width: 480px) { form { flex-direction: column; } .row .btn:first-child { flex-basis: 100%; } .row .btn.secondary { flex: 1; } }
</style>
</head>
<body>
<main>
  <h1>Download a video from X</h1>
  <p class="lede">Paste a post link to get the original MP4, ready for LinkedIn or anywhere else.</p>
  <form id="form">
    <input id="url" name="url" type="text" inputmode="url" autocomplete="off" placeholder="https://x.com/user/status/…" required autofocus>
    <button id="go" type="submit">Get video</button>
  </form>
  <p id="status" role="status" aria-live="polite"></p>
  <div id="results"></div>
  <footer>
    <p><strong>Shortcuts.</strong> Change <code>x.com</code> to <code id="host"></code> in any post link, or drag <a id="bookmarklet" class="btn secondary" href="#">Get X video</a> to your bookmarks bar and click it while you're viewing a post.</p>
  </footer>
</main>
<script>
  const form = document.getElementById("form");
  const input = document.getElementById("url");
  const go = document.getElementById("go");
  const status = document.getElementById("status");
  const results = document.getElementById("results");

  const label = (v) => v.height ? v.height + "p" : Math.round(v.bitrate / 1000) + " kbps";
  const dl = (v, name) => "/download?" + new URLSearchParams({ src: v.url, name });
  const fmt = (ms) => ms == null ? "" : Math.floor(ms / 60000) + ":" + String(Math.round(ms / 1000) % 60).padStart(2, "0");

  function el(tag, props, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  async function lookup(value) {
    go.disabled = true;
    status.className = "";
    status.textContent = "Looking up the post…";
    results.replaceChildren();
    try {
      const res = await fetch("/api/resolve?" + new URLSearchParams({ url: value }));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lookup failed.");
      status.textContent = "";
      history.replaceState(null, "", "/?url=" + encodeURIComponent(value));
      data.clips.forEach((clip, i) => {
        const best = clip.variants[0];
        const name = [data.author, data.id, data.clips.length > 1 ? i + 1 : null].filter(Boolean).join("-");
        const video = el("video", { src: best.url, controls: true, playsInline: true, preload: "metadata", poster: clip.poster || "" });
        if (clip.kind === "gif") Object.assign(video, { loop: true, muted: true, autoplay: true });
        const others = clip.variants.slice(1).map((v) => el("a", { className: "btn secondary", href: dl(v, name + "-" + label(v)), textContent: label(v) }));
        const meta = [data.author && "@" + data.author, label(best), fmt(clip.durationMs)].filter(Boolean).join(" · ");
        results.append(el("section", { className: "clip" }, video,
          el("div", { className: "body" },
            el("div", { className: "meta", textContent: meta }),
            el("div", { className: "row" },
              el("a", { className: "btn", href: dl(best, name), textContent: "Download " + label(best) }),
              ...others))));
      });
    } catch (err) {
      status.className = "error";
      status.textContent = err.message;
    } finally {
      go.disabled = false;
    }
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); lookup(input.value); });
  document.getElementById("host").textContent = location.host;
  const bookmarklet = document.getElementById("bookmarklet");
  bookmarklet.href = "javascript:location.href=" + JSON.stringify(location.origin + "/?url=") + "+encodeURIComponent(location.href)";
  bookmarklet.addEventListener("click", (e) => { e.preventDefault(); status.className = ""; status.textContent = "Drag that button to your bookmarks bar, then click it on any X post."; });

  const fromPath = location.pathname !== "/" ? "https://x.com" + location.pathname.replace(/^\\/(https?:\\/+)?(www\\.)?(x|twitter)\\.com/, "") : null;
  const initial = new URLSearchParams(location.search).get("url") || fromPath;
  if (initial) { input.value = initial; lookup(initial); }
</script>
</body>
</html>`;
