globalThis.SocialLite ??= { policies: {} };
globalThis.SocialLite.policies ??= {};

globalThis.SocialLite.policies.facebook = {
  fallback: '/messages/',
  signIn: '/login/',
  itemParams: ['fbid', 'id', 'story_fbid', 'v'],
  classify(url) {
    if (url.hostname === 'accountscenter.facebook.com') return { allowed: true, route: 'auth' };
    if (['l.facebook.com', 'lm.facebook.com'].includes(url.hostname)) return { allowed: true, route: 'external' };
    const path = url.pathname;
    if (path === '/') return { allowed: false, route: 'entry' };
    if (/^(?:\/(?:messages|messenger_media)(?:\/[^?#]*)?)$/.test(path)) return { allowed: true, route: 'direct' };
    if (/^(?:\/(?:calls?|videochat|videocall|messenger_call|groupcall)(?:\/[^?#]*)?)$/.test(path)) return { allowed: true, route: 'call' };
    if (/^\/(?:v[0-9]+\.[0-9]+\/)?dialog\/oauth(?:\/[^?#]*)?$/.test(path)) return { allowed: true, route: 'auth' };
    if (/^(?:\/(?:login|checkpoint|recover|two_factor|two_step_verification|auth_platform|consent|privacy\/consent|cookie\/consent)(?:\/[^?#]*)?|\/(?:login|confirmemail|logout)\.php)$/.test(path)) return { allowed: true, route: 'auth' };
    if (/^(?:\/reel\/[^\/?#]+\/?)$/.test(path)) return { allowed: false, route: 'shared', shareable: true, lockScroll: true };
    if (/^(?:\/stories\/[^\/?#]+(?:\/[^\/?#]+)?\/?)$/.test(path)) return { allowed: false, route: 'shared', shareable: true, lockScroll: true };
    if (/^(?:\/share\/[^/?#]+(?:\/[^?#]*)?|\/groups\/[^\/?#]+\/(?:posts|permalink)\/[^\/?#]+\/?|\/[^\/?#]+\/(?:videos\/[^\/?#]+(?:\/[^\/?#]+)?|posts\/[^\/?#]+)\/?|\/(?:permalink\.php|story\.php|photo|photo\.php)\/?)$/.test(path)) return { allowed: false, route: 'shared', shareable: true, lockScroll: false };
    if (/^\/watch(?:\/live)?\/?$/.test(path) && url.searchParams.getAll('v').some(value => value.length > 0)) return { allowed: false, route: 'shared', shareable: true, lockScroll: false };
    return { allowed: false, route: 'blocked' };
  }
};
