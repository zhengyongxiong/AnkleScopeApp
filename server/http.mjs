export const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'bluetooth=(self), geolocation=(), microphone=(), camera=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; connect-src 'self'; worker-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'",
  'Cache-Control': 'no-store',
};
export const limitFor = (path) =>
  path === '/api/p/sessions' ? 3200000 : path === '/api/p/live' ? 24000 : 4096;
