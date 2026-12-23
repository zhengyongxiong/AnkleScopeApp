import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
export const key = () => randomBytes(32).toString('base64url');
export const hash = (str) => createHash('sha256').update(String(str)).digest('hex');
export function compare(a, b) {
  return timingSafeEqual(Buffer.from(hash(a), 'hex'), Buffer.from(hash(b), 'hex'));
}
export const invitation = () => Array.from({ length: 8 }, () => randomInt(0, 10)).join('');
export const getCookie = (req, name) =>
  req.headers.cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + '='))
    ?.slice(name.length + 1) || '';
export function setCookie(res, name, value, age, secure) {
  res.setHeader(
    'Set-Cookie',
    name +
      '=' +
      value +
      '; HttpOnly; Path=/api/; SameSite=Strict; Max-Age=' +
      age +
      (secure ? '; Secure' : ''),
  );
}
