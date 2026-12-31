# SocialLite

A lightweight browser extension that turns Facebook and Instagram into messaging apps and YouTube into a place you visit on purpose.

> **Status: release candidate.** Automated tests pass against local fixtures in Chromium and Brave. It has not yet been verified on the live sites, so expect gaps. [docs/LIVE_CHECK.md](docs/LIVE_CHECK.md) is a 20-minute checklist for trying it with your own accounts.

## Why

Messages and videos you chose to watch are useful. The feeds wrapped around them are built to keep you scrolling. SocialLite keeps the first and removes the second, without accounts, servers or tracking.

## What it does

| Site | Keeps | Blocks |
|---|---|---|
| Facebook | Messenger, calls, sign-in | Feed, Stories, Reels, Marketplace, Watch, groups, profiles |
| Instagram | Direct messages, calls, sign-in | Feed, Stories, Reels, Explore, profiles |
| YouTube | Search, videos, subscriptions, playlists, channels | Shorts, home recommendations, related videos, end screens, autoplay |

- **Shared items:** a post, Reel or Story someone sends you opens on its own. You cannot scroll on from it.
- **Personal media:** photos, files and videos sent in a chat are never blocked.
- **YouTube home:** a search box and links to Subscriptions, Playlists and Watch Later.

[docs/PRODUCT.md](docs/PRODUCT.md) has the full rules.

## Install in Chrome or Brave

1. Download or clone this repository.
2. Open `chrome://extensions` (Chrome) or `brave://extensions` (Brave).
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and select the `extension` folder.
5. Reload any Facebook, Instagram or YouTube tabs that were already open.

There is nothing to build. To update, pull the latest version and press the reload icon on the extension's card.

## Settings

The popup has one switch per site. All three are on by default. After you change one, reload that site's tabs; SocialLite never reloads them for you, so a half-written message is not lost.

## How it works

Three overlapping layers: network rules redirect blocked addresses, a small script stops in-app navigation to them, and CSS hides blocked content on allowed pages. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Privacy

- SocialLite sends nothing anywhere. It has no server, analytics or external requests.
- It never reads message text, contact names, cookies or passwords.
- It stores your three switches locally. A tab can also keep the address of a shared item, without tracking values or tokens, and a short-lived sign-in marker in session storage.
- It can run only on facebook.com, instagram.com and youtube.com. Its permissions are `storage`, `scripting` and `declarativeNetRequestWithHostAccess`.
- [docs/SECURITY.md](docs/SECURITY.md) explains each permission and everything the extension reads.

## Known limitations

- These sites change often. A redesign can expose something that was hidden, or hide something you need.
- It works in desktop Chromium browsers, not in the mobile apps.
- It adds friction, not a lock: you can switch it off at any time.

## Development

Requires Node.js 22 or later.

```sh
npm install
npm test                                              # unit tests
node tools/check-manifest.mjs extension/manifest.json # permission check
npx playwright install chromium                       # once, for browser tests
npm run e2e                                           # browser tests
```

Browser tests load the extension in a temporary profile and serve local pages under the real hostnames, so they never contact the live sites. To run them in another Chromium browser, set `SOCIALLITE_BROWSER` to its executable.

The extension has no runtime dependencies. Playwright is used only for tests.

```
extension/            the extension; load this folder
  background/         settings and rule management
  content/guard.js    navigation guard
  platforms/<site>/   address policy, network rules and CSS per site
  popup/              the switches
tests/                unit tests and synthetic fixtures
tools/                manifest permission check
```

## License

SocialLite is released under the [MIT License](LICENSE). Third-party acknowledgements are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
