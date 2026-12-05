// Site-wide constants, so names and links are written once and every page stays consistent.
const repo = 'jessyforg/Project-Organizer';

export const SITE = {
  name: 'Katha',
  repo,
  repoUrl: `https://github.com/${repo}`,
  releasesUrl: `https://github.com/${repo}/releases`,
  issuesUrl: `https://github.com/${repo}/issues`,
};

// The navbar's Download button is separate because it is styled as the primary action.
export const NAV_LINKS: { href: string; label: string }[] = [
  { href: '/#features', label: 'Features' },
  { href: '/docs', label: 'Docs' },
  { href: '/changelog', label: 'Changelog' },
  { href: '/faq', label: 'FAQ' },
];
