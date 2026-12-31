# Product behavior

SocialLite is a local, unpacked Manifest V3 extension used in **Brave**. It removes the distracting parts of three sites and keeps the useful part. No other platforms.

| Site | Purpose left | Keep | Block |
|---|---|---|---|
| Facebook | Messaging only | Messenger at `facebook.com/messages`, calls, sign-in and security checks | Feed, posts, Stories, Reels, Marketplace, Watch, groups, profiles, recommendations |
| Instagram | Messaging only | `instagram.com/direct`, calls, sign-in and security checks | Feed, posts, Stories, Reels, Explore, recommendations, profile content |
| YouTube | Intentional viewing | Search, regular videos, subscriptions, playlists, history, channel pages, comments | Shorts everywhere, home recommendations, related videos, end screens, autoplay |

messenger.com closed in April 2026 and redirects to `facebook.com/messages`, so Messenger has to be preserved inside facebook.com.

## Behavior
1. Opening a blocked address lands on the useful page (`/messages/`, `/direct/inbox/`) without showing blocked content first.
2. In-app clicks to blocked areas do nothing, and the current page stays put.
3. Blocked content loaded later (infinite scroll, lazy panels) never becomes visible.
4. Each site has its own on/off switch in the popup, on by default, and it survives a browser restart.
5. Turning a site off restores it fully after a reload. The popup offers the reload; it never reloads by itself, because that could lose a half-written message.
6. Sign-in, two-factor, checkpoint and consent pages always work.
7. No data leaves the browser. Message content is never read.

## Specific rules
- **Shared content.** A Reel, Story, video or post received in a private chat keeps its message and can be opened and watched on its own. What is blocked is carrying on from there: scrolling, next or previous, suggestions, profiles, or any other item.
- **Personal media.** Photos, files and videos sent directly in a conversation are never hidden or blocked, including their full-screen viewer.
- **YouTube home** is a minimal page with a search box and links to Subscriptions, Playlists and Watch Later. No recommendations, Shorts, trending, autoplay or algorithmic feeds.
- The extension stays light: no backend, paid API or external service.
- YouTube comments and channel pages are allowed, except their Shorts.

## Not in scope
Mobile apps, other sites, schedules, time limits, statistics, accounts and sync.
