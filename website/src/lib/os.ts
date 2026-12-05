// Guesses the visitor's OS so the Download page can say "Windows only". No Node APIs: it runs in the browser.
// navigator.userAgentData is missing in Firefox and Safari, so the user agent string is the fallback.

export type Os = 'windows' | 'mac' | 'linux' | 'other';

export function detectOs(platform: string | undefined, userAgent: string): Os {
  const text = `${platform ?? ''} ${userAgent}`.toLowerCase();
  // Phones and tablets first: Android reports "Linux" and iPads report "Mac OS X", but neither can run Katha.
  if (/android|iphone|ipad|ipod/.test(text)) return 'other';
  // platform wins when it names an OS, otherwise the user agent decides.
  const p = (platform ?? '').toLowerCase();
  if (p.includes('win')) return 'windows';
  if (p.includes('mac')) return 'mac';
  if (p.includes('linux')) return 'linux';
  if (text.includes('windows')) return 'windows';
  if (text.includes('mac')) return 'mac';
  if (text.includes('linux') || text.includes('x11')) return 'linux';
  return 'other';
}
