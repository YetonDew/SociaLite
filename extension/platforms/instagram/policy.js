globalThis.SocialLite ??= { policies: {} };
globalThis.SocialLite.policies ??= {};

globalThis.SocialLite.policies.instagram = {
  fallback: '/direct/inbox/',
  signIn: '/accounts/login/',
  classify(url) {
    if (url.hostname === 'accountscenter.instagram.com') return { allowed: true, route: 'auth' };
    if (url.hostname === 'l.instagram.com') return { allowed: true, route: 'external' };
    const path = url.pathname;
    if (path === '/') return { allowed: false, route: 'entry' };
    if (/^(?:\/direct(?:\/[^?#]*)?)$/.test(path)) return { allowed: true, route: 'direct' };
    if (/^(?:\/(?:calls?|videochat)(?:\/[^?#]*)?)$/.test(path)) return { allowed: true, route: 'call' };
    if (/^\/oauth\/authorize(?:\/[^?#]*)?$/.test(path)) return { allowed: true, route: 'auth' };
    if (/^(?:\/(?:accounts|challenge|two_factor|consent|auth_platform)(?:\/[^?#]*)?)$/.test(path)) return { allowed: true, route: 'auth' };
    if (/^(?:\/(?:reel|reels)\/[^\/?#]+\/?|\/[^\/?#]+\/reel\/[^\/?#]+\/?)$/.test(path)) return { allowed: false, route: 'shared', shareable: true, lockScroll: true };
    if (/^(?:\/stories\/[^\/?#]+\/[^\/?#]+\/?)$/.test(path)) return { allowed: false, route: 'shared', shareable: true, lockScroll: true };
    if (/^(?:\/p\/[^\/?#]+\/?|\/[^\/?#]+\/p\/[^\/?#]+\/?)$/.test(path)) return { allowed: false, route: 'shared', shareable: true, lockScroll: false };
    return { allowed: false, route: 'blocked' };
  }
};
