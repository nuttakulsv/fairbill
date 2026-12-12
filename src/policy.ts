export const privacy = 'The application processes requests in memory. It does not write submitted data or IP addresses to an application database or application logs. Your IP address is used for short-lived rate limiting. Cloudflare may process network and request metadata, including URLs, under its own privacy and security policies. Avoid sensitive information in URLs.';

export function cachePolicy(path: string, method: string, legacy = false) {
  if (method !== 'GET' && method !== 'HEAD') return 'no-store';
  if (path === '/v1/health' || legacy) return 'no-store';
  if (path === '/v1/locales' || path === '/v1/currencies') return 'public, max-age=3600, stale-while-revalidate=86400';
  if (['/', '/openapi.json', '/llms.txt'].includes(path)) return 'public, max-age=300, stale-while-revalidate=3600';
  return 'private, no-store';
}

export async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export async function documentPolicy(html: string) {
  const sources = { script: [] as string[], style: [] as string[] };
  for (const [, tag, content] of html.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    sources[tag as keyof typeof sources].push("'sha256-" + await digest(content) + "'");
  }
  return [
    "default-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
    "connect-src 'self'", 'img-src data:', 'script-src ' + sources.script.join(' '),
    'style-src ' + sources.style.join(' '),
  ].join('; ');
}
