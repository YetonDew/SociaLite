# Security and privacy

This document records a source review of everything in `extension/` at version 1.0.0: what the extension can access, what it reads and stores, and what remains open. It was a reading of the code, not a test against the live sites or an audit of browser internals.

## Result

- Nothing reads message text, cookies or tokens. The guard does read addresses, which a site can fill with private values, but it stores and forwards only the part that identifies a shared item.
- Each of the three permissions and every host pattern is used, and none can be dropped without losing a feature.
- The extension makes no background network requests and loads no remote code. It does start page navigations, all of them on the three supported sites.
- The review found three medium and three low issues. All are fixed; see [Resolved findings](#resolved-findings).

## Permissions

| Permission | Why it is needed | Code that uses it |
|---|---|---|
| `storage` | Remember the three switches and which settings have been applied | `background/settings.js` (`readSettings`, `writeSettings`, `reconcileSettings`), `background/service-worker.js` (`storage.onChanged`), `popup/popup.js` |
| `scripting` | Register each site's scripts and CSS only while that site is on | `reconcileSettings` in `background/settings.js`: `getRegisteredContentScripts`, `registerContentScripts`, `updateContentScripts`, `unregisterContentScripts` |
| `declarativeNetRequestWithHostAccess` | Redirect blocked addresses before they load, limited to the hosts below | `updateEnabledRulesets` in `background/settings.js`; rules in `platforms/<site>/rules.json` |

| Host pattern | Why it is needed | Code that uses it |
|---|---|---|
| `*://*.facebook.com/*` | Redirect, guard and filter Facebook | `shared/platforms.js`, `platforms/facebook/` |
| `*://*.instagram.com/*` | Redirect, guard and filter Instagram | `shared/platforms.js`, `platforms/instagram/` |
| `*://youtube.com/*`, `*://www.youtube.com/*`, `*://m.youtube.com/*` | Redirect, guard and filter YouTube, and show the minimal home page | `shared/platforms.js`, `platforms/youtube/` |

The Facebook and Instagram patterns include subdomains because those sites use several (`www`, `m`, `web`, `accountscenter`). YouTube is limited to its main hosts, so YouTube Music and Studio are untouched. All patterns include `http` so that plain HTTP addresses are covered too.

The popup also calls `chrome.tabs.query` and `chrome.tabs.reload`. Neither needs the `tabs` permission. Without it, the browser reveals a tab's address and title only for the three sites above.

`tools/check-manifest.mjs` rejects any other permission or site, and any manifest field that is not on its list. There is no `tabs`, `cookies`, `webRequest`, `history` or `<all_urls>`.

### Network rules

All rules are static, apply only to `main_frame` and use only `allow` and `redirect`. Redirects go to a fixed address or to `/` on the same YouTube host. No rule changes headers, and the extension does not observe requests or responses.

## Data access

| Data | Accessed? | Detail |
|---|---|---|
| Message text on the page | No | Content scripts do not read the text of site elements. They only assign `textContent` on elements they create. The popup reads its own three status labels each time it renders, to avoid unnecessary updates. |
| Keys typed in a reply field | No | The scroll lock leaves before reading the key. See [Key presses](#key-presses). |
| Contact names | Not from page content | A name can appear in an address, or in the title of the active tab that the browser hands to the popup. The popup keeps only the tab's ID. |
| Cookies | No | No `document.cookie` and no `cookies` permission. |
| Password field values | No | `content/guard.js` checks that a password field exists. A unit test fails if its value is read. |
| Credentials or tokens in an address | Not looked for, never stored or forwarded | Reading an address includes whatever is in it. See [Addresses](#addresses). |
| YouTube search text | Only on submit | The minimal home page's own search box builds a YouTube results address from it. |

### Key presses

`onScroll` in `content/guard.js` handles `keydown` only while a shared Reel or Story is open. It returns without looking at the key when Ctrl, Meta or Alt is held, or when the target is an input, text area or editable element. Otherwise it compares the key with the scroll keys. It keeps nothing. A unit test fails if a key typed into a field is read.

### Addresses

The extension works by classifying addresses, so it does read them. An address can contain a conversation ID, a username, a password, a one-time code or a token.

- **Current page and navigation targets.** The guard keeps the current address in memory for the life of the page and reads each navigation target. It decides from the host, path and a few query parameters. `platforms/youtube/page.js` also reads the current address.
- **Clicked links.** The guard reads the `href` and `target` of a clicked link, including a link inside a message. It does not read the link's text or the message around it.
- **Shared items.** Opening one from a chat stores its address and a time under `sociallite-shared-grant` in `sessionStorage`. Only the origin, the path and the parameters that identify an item are kept (`itemParams` in the site's policy: `fbid`, `id`, `story_fbid` and `v` on Facebook, none on Instagram). Other parameters, the fragment and any credentials are dropped.
- **Shared items opened by the guard.** When a link targets a new tab or another subdomain, the guard opens that reduced address on the chat's origin. An ordinary click is left to the browser, which opens the link as the site wrote it.
- **Sign-in page.** When `/` redirects to the messages, the guard stores that page's origin and a time under `sociallite-entry-redirect`. If the site returns to `/`, the guard waits up to five seconds for a sign-in form, then opens the site's sign-in page, instead of redirecting again.
- **Referrers.** When the extension opens a page, or the user follows a link it added, the browser can send the current page's address in the `Referer` header, as in any navigation. This applies to the fallback pages, shared items, "Back to messages", and the YouTube search and quick links.
  - Under the browser's [default policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy#strict-origin-when-cross-origin), a page on the same origin can receive the path and query. Another origin receives at most the origin. A site can set a different policy.
  - For example, following "Subscriptions" from the minimal home page can send that page's path and query to YouTube, although the extension never copies them.
  - The header never includes the fragment, username or password. The extension does not set or restrict it.
- **Active tab.** The popup reads the active tab's address to check that the site is supported, and keeps only the tab's ID.

### Storage

| Location | Contents |
|---|---|
| `chrome.storage.local` | `settings` and `applied`: a version number and one on/off value per site |
| `sessionStorage` of the site's origin | The shared item entry, created only from a chat, and the sign-in entry, removed at the next page the guard runs on |

The guard looks for the shared item entry in more places than it creates it. On every enabled site, including YouTube, which has no shared items, it reads the key from the current page's `sessionStorage` when the page loads, when the current history entry changes and when the page returns from the back-forward cache. It also reads the key when a page navigates to a shareable address.

`sessionStorage` is separate for each origin and tab. Within it, an entry has two states:

- **Pending**, from the click until a shared item opens. For 15 seconds, the first shareable page that opens on that origin in that tab uses the entry, even if its address differs from the one clicked. This allows for redirects. After 15 seconds the entry no longer works, but the time limit does not delete it.
- **Bound**, once a page has used it. The entry now holds that page's address and `time: null`, so it does not expire. Reloading that address keeps it, even long after the 15 seconds.

The guard removes an entry only when a page loads, its address changes or it returns from the back-forward cache, and the entry does not permit the page then shown. A change to the fragment alone does not count as a new address. Running the guard again on the same origin is therefore not enough to end retention: a reload of the bound address keeps the entry.

The guard must also run in the same tab and on the origin that holds the entry. An entry written on `www.instagram.com` stays there if the tab moves to `m.instagram.com`, or if the site is turned off and the page reloaded. It then lasts until the guard removes it under the conditions above or the tab session ends.

Nothing uses `chrome.storage.sync`, so the extension does not sync settings between devices.

### Network

There is no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or remote resource in the extension. Its redirects, links and search do cause ordinary page loads, which can carry a [referrer](#addresses). These stay on the same three sites. On YouTube it also clicks the player's autoplay switch, and YouTube may save that choice as it would for a manual click.

The only log message is a fixed string with no page data.

## Injection and isolation

- **No code built from data.** There is no `eval`, `new Function`, `innerHTML`, `insertAdjacentHTML`, `document.write` or dynamic import. Elements are built with DOM methods and fixed labels.
- **Extension pages** use the default Manifest V3 content security policy and have no inline scripts.
- **Content scripts** run in the browser's isolated world and only in the top frame. Page scripts cannot reach their variables or `chrome` APIs. This does not cover what the scripts put in the page:
  - The shared item entry in `sessionStorage` can be read and changed by any script on the same origin in that tab.
  - The minimal YouTube home page uses an open shadow root, so YouTube's scripts can read its search box, even before the search is submitted.
  - The `data-sociallite-*` attributes and the "Back to messages" link are ordinary page content.
- **No message channel.** The extension listens for no messages or connections from pages, other extensions or its own scripts, and exposes no web-accessible files.
- **Navigation targets.** The guard's fallback paths are constants, resolved against the current address or the site's `www` host. A shared link moved to the chat's origin is classified again before opening. YouTube searches are encoded with `encodeURIComponent`, and that page's links and search are built from the current origin, so a `<base>` element cannot redirect them.
- **Shared items need a recent real click.** The guard checks `event.isTrusted`, so a scripted click does not count. A real click in a chat can create an entry for a shared item in two ways:
  - The click is on the shared link itself.
  - The site navigates by script to a shared item on the same origin within two seconds of a qualifying click. The navigation must be a `push` or `replace`, not a reload or a move through history. The site's own code chooses which item opens.

  A qualifying click is a real left or middle click in the chat on a shared link, on a link the guard allows, or on something that is not a link. A click on a blocked link that is not a shared item is canceled, and neither starts nor extends the two seconds.

  While an entry is pending, it can also admit a shared item other than the one clicked; see [Storage](#storage).
- **Settings are validated.** An invalid or missing value turns blocking on.
- **No runtime dependencies.** Playwright is used only for browser tests and is not in `extension/`.

## Limits

- A reply field inside a closed shadow root cannot be recognized, so the scroll lock would read keys typed there and could cancel J or K. The review does not know of one on these sites.
- SocialLite is not a security boundary against the sites. A site can detect it through its `data-sociallite-*` attributes, remove those attributes, or write the `sessionStorage` entry itself. That could weaken blocking, but it does not give the site access to extension settings or APIs.
- The browser grants host access more broadly than the code uses it. An update with different code could read pages on these hosts under the same permissions, so review changes before updating.
- Turning a site off takes effect in two steps. Once the change is applied, the network rules stop redirecting new page loads, including those in tabs already open. Scripts and CSS already in an open page keep working until it is reloaded or replaced by a new page, so a reload is needed to restore it fully.

## Resolved findings

| Severity | Finding | Correction |
|---|---|---|
| Medium | The scroll lock read each key before checking for a reply field. | The field is checked first. |
| Medium | Shared addresses were stored and forwarded whole, including tokens, fragments and credentials. | Only the parts that identify the item are kept. |
| Medium | A `<base>` element on another origin could redirect YouTube searches and quick links. | Addresses are built from the current origin. |
| Low | YouTube scripts ran on subdomains that the network rules do not cover. | Scripts and host permissions are limited to the covered hosts. |
| Low | The manifest check ignored some fields that widen exposure. | Fields that are not on a fixed list are rejected. |
| Low | The popup kept the whole tab object. | It keeps only the tab ID. |

Unit or browser tests cover all but the last.

## Repeating the review

```sh
node tools/check-manifest.mjs extension/manifest.json
npm test
grep -rnE 'chrome\.|fetch\(|XMLHttpRequest|WebSocket|sendBeacon' extension
grep -rnE 'cookie|Storage|\.value|textContent|innerText|innerHTML|eval\(' extension
grep -rnE 'event\.key|\.href|baseURI|location\.(assign|replace)' extension
```

Repeat it whenever a permission, host, storage key, network request, event listener, navigation target or page-reading selector changes.
