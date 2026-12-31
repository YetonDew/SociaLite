# SocialLite live check (Chrome or Brave)

Use a temporary test conversation or a trusted contact, and allow about 20 minutes. Do not use or record private message text. Keep the extension enabled unless a step says to turn it off. In each table, “expected” is the result to verify.

## Before starting (about 2 minutes)

1. Install or load the unpacked extension in `chrome://extensions` or `brave://extensions`, with no errors. Open its popup and confirm Facebook, Instagram and YouTube are **on** by default.
2. Visit the normal sign-in page for each site in a new tab. Confirm the sign-in form, two-factor prompt, checkpoint/security check and consent prompt (if shown) can be used normally. Do not enter credentials anywhere except the real site. Leave the Facebook and Instagram sign-out/sign-in checks for the end.
3. If a site was already open, reload it after installing or changing a switch. The popup should offer a reload, but should not reload the tab by itself.

## Facebook (about 5 minutes)

| Action | Expected result |
|---|---|
| Open `facebook.com/messages` and send/receive a normal message. | Messenger works; message text is not lost or visibly altered. |
| From Messenger, place and answer an audio/video call. | The call controls and call work normally. |
| In a private chat, open one received Reel, Story and post. | Each opens and plays/loads as a single shared item; the message remains available. |
| On each shared item, try scrolling, next/previous, suggestions, a profile link and another item. | The current shared item cannot turn into a feed or browse to another item; blocked destinations return to messages. |
| In the chat, open a directly sent photo, file and video; open the photo/video full-screen viewer. | Personal media and its full-screen viewer remain visible and usable. |
| Visit the home page, a profile, a group, Marketplace, Watch and a Reels/Stories/posts address (typed or clicked). | The blocked address is covered or redirected to `facebook.com/messages/` without showing blocked content first. |
| From Messenger, click links to blocked Facebook areas, including a modified, middle or new-tab click if available. | The click does nothing or stays in the useful chat flow; no blocked view flashes. |
| Scroll Messenger and wait for panels or more content to load. | Feed, recommendations, Stories, Reels and other blocked content never appears later. |
| Turn Facebook **off** in the popup. | The popup offers a reload and does not reload automatically. After accepting the reload, Facebook is fully restored, including feed and other areas. |
| Turn Facebook **on** again and reload. Close and reopen the browser, then check the popup. | Facebook protection is active again and the switch survives the browser restart. |
| **Last: sign out, then sign in again** using the real Facebook controls; complete any two-factor, checkpoint or consent step. | Sign-out and sign-in still work, security checks are usable, and a signed-out user is not locked out. |

## Instagram (about 5 minutes)

| Action | Expected result |
|---|---|
| Open `instagram.com/direct` and send/receive a normal direct message. | Direct messaging works; message text is not lost or visibly altered. |
| From Direct, place and answer an audio/video call. | The call controls and call work normally. |
| In a private chat, open one received Reel, Story and post. | Each opens and plays/loads as a single shared item; the message remains available. |
| On each shared item, try scrolling, next/previous, suggestions, a profile link and another item. | The current shared item cannot turn into a feed or browse to another item; blocked destinations return to Direct. |
| In the chat, open a directly sent photo, file and video; open the photo/video full-screen viewer. | Personal media and its full-screen viewer remain visible and usable. |
| Visit the feed, Explore, a profile, Stories, Reels and a post address (typed or clicked). | The blocked address is covered or redirected to `instagram.com/direct/inbox/` without showing blocked content first. |
| From Direct, click links to blocked Instagram areas, including a modified, middle or new-tab click if available. | The click does nothing or stays in the useful chat flow; no blocked view flashes. |
| Scroll Direct and wait for panels or more content to load. | Feed, recommendations, Stories, Reels, Explore and profile content never appears later. |
| Turn Instagram **off** in the popup. | The popup offers a reload and does not reload automatically. After accepting the reload, Instagram is fully restored, including feed and other areas. |
| Turn Instagram **on** again and reload. Close and reopen the browser, then check the popup. | Instagram protection is active again and the switch survives the browser restart. |
| **Last: sign out, then sign in again** using the real Instagram controls; complete any two-factor, checkpoint or consent step. | Sign-out and sign-in still work, security checks are usable, and a signed-out user is not locked out. |

## YouTube (about 5 minutes)

| Action | Expected result |
|---|---|
| Open `youtube.com`. | Home is minimal: a search box and links to Subscriptions, Playlists and Watch Later; no recommendations, Shorts, trending or algorithmic feed. |
| Search for a regular video and play it. | Search and regular video playback work. |
| Open a channel page and its comments. | Channel pages and comments work; Shorts on the channel do not. |
| Open Subscriptions, Playlists, Watch Later and History. | Each allowed destination works. |
| Open a Shorts URL, click a Shorts link, and try a Shorts link from a channel or comment. | Shorts are blocked everywhere and no Shorts viewer is shown first. |
| Watch a regular video to its end. | Related videos and end-screen links are not shown, autoplay does not start another video, and play/pause/volume still work. |
| Open a regular video from a direct link or bookmark, then use browser back/forward. | Regular videos remain available; blocked Shorts or blocked navigation lands on the minimal home rather than showing blocked content. |
| Turn YouTube **off** in the popup, accept the offered reload, then visit home and a Shorts URL. | The popup does not reload automatically; after reload YouTube is fully restored. |
| Turn YouTube **on** again and reload. Close and reopen the browser, then check the popup. | YouTube protection is active again and the switch survives the browser restart. |

## Report a problem

Before reporting, note the site (Facebook, Instagram or YouTube), the address with personal parts removed (for example, replace usernames, IDs, message links and query values with `<redacted>`), the action you took, and what happened versus what you expected. Include whether the site switch was on and whether you had reloaded after changing it. Never send screenshots containing private messages, contact names, personal photos, files, cookies, tokens or other account information. A short description is safer than a screenshot.

