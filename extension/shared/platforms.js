export const platforms = ['facebook', 'instagram', 'youtube'].map((id) => ({
  id,
  // The YouTube network rules cover these hosts only; YouTube Music and Studio stay untouched.
  matches: id === 'youtube' ? ['', 'www.', 'm.'].map(host => `*://${host}youtube.com/*`) : [`*://*.${id}.com/*`],
  rulesetId: id,
  js: [`platforms/${id}/policy.js`, ...(id === 'youtube' ? ['platforms/youtube/page.js'] : []), 'content/guard.js'],
  css: [`platforms/${id}/filter.css`]
}));
