# Architecture

## Three layers
| Layer | Mechanism | Covers |
|---|---|---|
| 1. Network | Static `declarativeNetRequest` ruleset per site, `main_frame` only | Typed URLs, bookmarks, links from other sites, reloads |
| 2. Navigation guard | `navigate` event of the Navigation API, in a `document_start` content script | In-app (SPA) navigation, back/forward |
| 3. Filter | CSS injected at `document_start`, keyed on `html[data-sociallite-route]` | Blocked elements on permitted pages, late-loaded content |

Layers overlap on purpose: if one misses, the next still blocks. No request-body inspection, page-world script or fetch patching.

## Layout and ownership
```
extension/
  manifest.json
  background/service-worker.js   lifecycle events only
  background/settings.js         read, write and apply settings
  shared/platforms.js            registry: id, matches, script and CSS lists, ruleset id
  content/guard.js               generic guard; knows no site
  platforms/<site>/policy.js     pure URL classification
  platforms/<site>/filter.css    hiding rules
  platforms/<site>/rules.json    network rules
  platforms/youtube/page.js      minimal home page and autoplay control
  popup/                         popup.html, popup.js, popup.css
tests/unit/  tests/e2e/  tests/fixtures/<site>/  tools/
```

## Contracts
**Policy.** A classic script (content scripts cannot be static ES modules) that registers one pure object and touches neither the DOM nor `chrome`:
```js
globalThis.SocialLite ??= { policies: {} };
globalThis.SocialLite.policies.instagram = {
  fallback: '/direct/inbox/',
  classify(url /* URL */) { return { allowed: true, route: 'direct' }; }
};
```
`node:test` imports the file for its side effect and calls `classify`.

**Guard.** Classifies `location` and sets `data-sociallite-route`. On `navigate` to a blocked URL it calls `preventDefault()` when `event.cancelable`; otherwise, and after any commit that lands on a blocked URL, it calls `location.replace(fallback)`. It never replaces to the current URL.

- **Cover.** On a blocked or undecided document the guard sets `data-sociallite-cover` before first paint, which hides the whole page until the fallback loads. This also covers pages a site's own service worker serves from cache, which network rules cannot redirect.
- **Blocked links.** A capturing `click`/`auxclick` listener cancels links whose destination is blocked, including new-tab, modified and middle clicks, before the site's handler runs. Cancelling `pushState` alone is not enough: the site may still draw the blocked view.
- **Views, not only routes.** Each `filter.css` also hides blocked viewers and dialogs on permitted pages.

**Policy result.** `classify(url)` returns `{ allowed: boolean, route: string }`, plus `shareable: true` and `lockScroll: boolean` on addresses of a single post, Reel, video or Story. Those are `allowed: false`. `lockScroll` is true for Reels and Stories, whose viewers move to the next item on scroll.

**Shared view.** The only way to open a shareable address is from a chat:
1. Network rules let shareable addresses load, because only the page can know where the click came from.
2. When the current route is a chat and the user (a trusted event) opens a shareable link, the guard stores a grant in `sessionStorage`: the item's address and the time. The address keeps only the path and the parameters named in the policy's `itemParams`; tracking values, tokens, fragments and credentials are dropped. If the link targets a new tab, the guard opens it in the same tab, so Back returns to the chat. If the site itself navigates to a shareable address within 2 seconds of a trusted click in a chat, that counts too.
3. A grant is used by the first shareable page that commits within 15 seconds, which allows for `/share/` redirects, and is then tied to that address. A reload of it still works.
4. A granted page gets `data-sociallite-view="shared"` and a small "Back to messages" link from the guard. With `lockScroll`, wheel, touch-move, arrow up/down, Page Up/Down, J and K are cancelled; play, pause and volume still work.
5. From a shared view, any navigation to a blocked address, including another shareable one, goes to the fallback.
6. Without a grant, a shareable address is covered and replaced with the fallback, like any blocked one.

`sessionStorage` holds only that address and time, plus a similar short-lived record of a redirect from `/` that prevents redirect loops while signed out. Site CSS hides suggestions, next/previous controls and comments' profile links under `html[data-sociallite-view="shared"]`.

**Settings.** `chrome.storage.local` holds `{ settings: { version: 1, enabled: { facebook, instagram, youtube } } }`. A missing or invalid value means enabled.

**Applying settings.** Enabled means the site's ruleset is on *and* its content scripts are registered with `chrome.scripting.registerContentScripts`. Disabled sites get no script at all, so no async settings read delays blocking. The worker reconciles on `onInstalled`, `onStartup` and settings changes. Reconciliations are serialized, re-read storage before finishing, and record the applied state in `chrome.storage.local` under `applied`.

**Popup.** Writes settings only, and the worker reacts to `storage.onChanged`. The popup shows "Applying" until `applied` matches, then offers a reload. Tabs already open at install are unprotected until reloaded, so the popup offers that too. It never reloads on its own.

## Policies
- **Facebook, Instagram: allowlist.** Network rules use higher-priority `allow` rules for permitted and shareable paths and one lower-priority redirect for the rest, because the rule regex engine has no negative lookahead. A sign-in path that is missing would lock the user out, so auth paths are tested explicitly.
- **`/` on Facebook and Instagram is mixed use:** feed when signed in, sign-in form when signed out. Network rules leave it alone. Its policy result is `{ allowed: false, route: 'entry' }`: the guard covers the page, shows it only if a password field appears, and otherwise goes to the fallback. This avoids a redirect loop. The guard checks that the field exists and never reads it.
- **YouTube: blocklist.** `/shorts/*` is redirected. Home stays reachable: its feed is hidden and `page.js` shows the minimal home in a shadow root. Hiding the end screen does not stop autoplay, so the module also switches YouTube's autoplay control off and tests that playback stops at the end. Playlists still advance.

## Permissions
`storage`, `scripting`, `declarativeNetRequestWithHostAccess`, and hosts for facebook.com, instagram.com (with subdomains) and youtube.com (bare, `www` and `m`). No `tabs`, `webRequest`, `cookies`, `history` or `<all_urls>`. `tools/check-manifest.mjs` enforces the list.

## Testing
Unit tests use `node:test`. Browser tests use synthetic fixtures served by a local HTTPS server under the real hostnames (`--host-resolver-rules`), in a temporary profile. Checks against signed-in accounts are manual. Fixtures never contain pages saved from a real account.
