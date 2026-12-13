/**
 * Cloudflare Web Analytics: how many people open the app, and nothing more.
 *
 * Why not Google Analytics: GA stores a `_ga` cookie and sends the visitor's address to Google,
 * which under the ePrivacy rules needs a consent banner shown before the script may load at all.
 * Most people then decline, so GA would also report fewer visits than a counter that needs no
 * question. This beacon sets no cookie and writes nothing into the browser, so there is no
 * banner, and the promise made in the privacy notice stays true.
 *
 * `spa: true` has the beacon patch `history.pushState` and listen for `popstate`, which is how
 * it notices a route change. Vue Router goes through `pushState` in hash mode too, so the visits
 * are counted - but the route lives in the fragment, which Cloudflare is not documented to read,
 * so expect the per-page breakdown to collapse into a single row. Splitting it would mean moving
 * the router to history mode, and hash mode is a deliberate choice here (see `@/router`).
 *
 * The token comes from `VITE_CF_BEACON` (see `.env.production`); it is public either way, since
 * it ends up in the page. Unset, or outside a production build, nothing loads and nothing is sent.
 */
const TOKEN = import.meta.env.VITE_CF_BEACON ?? "";

export function startAnalytics(): void {
    if (TOKEN === "" || !import.meta.env.PROD) {
        return;
    }

    const script = document.createElement("script");
    // A module script is deferred by default, so it never holds up the first paint.
    script.type = "module";
    script.src = "https://static.cloudflareinsights.com/beacon.min.js";
    script.dataset.cfBeacon = JSON.stringify({ token: TOKEN, spa: true });
    document.head.append(script);
}
