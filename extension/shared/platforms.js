export const platforms = ['facebook', 'instagram', 'youtube'].map((id) => ({
  id,
  matches: [`*://*.${id}.com/*`],
  rulesetId: id,
  js: [`platforms/${id}/policy.js`, ...(id === 'youtube' ? ['platforms/youtube/page.js'] : []), 'content/guard.js'],
  css: [`platforms/${id}/filter.css`]
}));
