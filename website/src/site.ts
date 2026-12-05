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

// Links shown in "About the developer". To add another (LinkedIn, portfolio...), add an entry here and the page picks it up.
export const DEVELOPER_LINKS: { href: string; label: string }[] = [
  { href: 'https://github.com/jessyforg', label: 'GitHub' },
  { href: 'https://www.linkedin.com/in/jes-perez/', label: 'LinkedIn' },
  { href: 'https://jesperez.vercel.app', label: 'Portfolio' },
];
