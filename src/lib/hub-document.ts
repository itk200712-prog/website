// User-supplied Hub is an inert source asset until served by the dedicated route.
// Bind its inline scripts to the existing per-request CSP; never enable unsafe-inline.
export function renderHubDocument(source: string, nonce: string): string {
  if (!/^[A-Za-z0-9+/=_-]{16,128}$/.test(nonce)) throw new Error('Missing or invalid Hub CSP nonce');
  return source.replace(/<script\b[^>]*>/gi, tag => tag.replace(/\snonce=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/>$/, ` nonce="${nonce}">`));
}
