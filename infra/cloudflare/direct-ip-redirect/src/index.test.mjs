import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_REDIRECT_CACHE_MAX_AGE_SECONDS,
  handleRedirect,
  resolveDirectOrigin,
  resolveSafeRedirectCacheControl,
} from './index.mjs';

const createEnv = (overrides = {}) => ({
  DIRECT_ORIGIN: 'http://8.148.71.102',
  REDIRECT_CACHE_MAX_AGE_SECONDS: '86400',
  ...overrides,
});

test('GET 跳转到配置的直连源站并保留路径与查询串，且按配置缓存 1 天', () => {
  const response = handleRedirect(
    new Request('https://easyboardgame.top/play/dicethrone?join=true'),
    createEnv({ DIRECT_ORIGIN: 'http://203.0.113.10/' }),
  );

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'http://203.0.113.10/play/dicethrone?join=true');
  assert.equal(response.headers.get('Cache-Control'), 'private, max-age=86400');
  assert.equal(response.headers.get('X-BoardGame-Route'), 'direct-ip-redirect');
});

test('HEAD 与 GET 同样使用可缓存的 302，未传缓存秒数时默认 1 天', () => {
  const response = handleRedirect(
    new Request('https://easyboardgame.top/', { method: 'HEAD' }),
    { DIRECT_ORIGIN: 'http://8.148.71.102' },
  );

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Cache-Control'), `private, max-age=${DEFAULT_REDIRECT_CACHE_MAX_AGE_SECONDS}`);
});

test('REDIRECT_CACHE_MAX_AGE_SECONDS 为 0 时自动退回 no-store（方便切 IP 前紧急停缓存）', () => {
  const response = handleRedirect(
    new Request('https://easyboardgame.top/'),
    createEnv({ REDIRECT_CACHE_MAX_AGE_SECONDS: '0' }),
  );

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('非安全方法用 307 保留请求体，且始终禁止缓存', () => {
  const response = handleRedirect(
    new Request('https://api.easyboardgame.top/feedback', { method: 'POST', body: '{}' }),
    createEnv(),
  );

  assert.equal(response.status, 307);
  assert.equal(response.headers.get('Location'), 'http://8.148.71.102/feedback');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('缺少或非法配置时显式报错，不静默回退到写死 IP', () => {
  assert.throws(() => resolveDirectOrigin({}), /Missing DIRECT_ORIGIN/);
  assert.throws(() => resolveDirectOrigin({ DIRECT_ORIGIN: 'ftp://8.148.71.102' }), /Unsupported DIRECT_ORIGIN/);
  assert.throws(() => resolveSafeRedirectCacheControl({ REDIRECT_CACHE_MAX_AGE_SECONDS: '-1' }), /Invalid REDIRECT_CACHE_MAX_AGE_SECONDS/);
  assert.throws(() => resolveSafeRedirectCacheControl({ REDIRECT_CACHE_MAX_AGE_SECONDS: 'abc' }), /Invalid REDIRECT_CACHE_MAX_AGE_SECONDS/);
});
