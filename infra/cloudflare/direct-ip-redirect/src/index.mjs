export const DEFAULT_REDIRECT_CACHE_MAX_AGE_SECONDS = 86400;

export const resolveDirectOrigin = (env = {}) => {
  const raw = String(env.DIRECT_ORIGIN || '').trim();
  if (!raw) {
    throw new Error('Missing DIRECT_ORIGIN binding');
  }
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported DIRECT_ORIGIN protocol: ${url.protocol}`);
  }
  return url.origin;
};

export const resolveSafeRedirectCacheControl = (env = {}) => {
  const raw = env.REDIRECT_CACHE_MAX_AGE_SECONDS;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return `private, max-age=${DEFAULT_REDIRECT_CACHE_MAX_AGE_SECONDS}`;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid REDIRECT_CACHE_MAX_AGE_SECONDS: ${raw}`);
  }
  if (parsed === 0) {
    return 'no-store';
  }
  return `private, max-age=${parsed}`;
};

const buildDirectUrl = (requestUrl, directOrigin) => {
  const incoming = new URL(requestUrl);
  const target = new URL(directOrigin);
  target.pathname = incoming.pathname;
  target.search = incoming.search;
  return target.toString();
};

export const handleRedirect = (request, env = {}) => {
  const directOrigin = resolveDirectOrigin(env);
  const isSafeMethod = request.method === 'GET' || request.method === 'HEAD';
  return new Response(null, {
    status: isSafeMethod ? 302 : 307,
    headers: {
      Location: buildDirectUrl(request.url, directOrigin),
      'Cache-Control': isSafeMethod ? resolveSafeRedirectCacheControl(env) : 'no-store',
      'X-BoardGame-Route': 'direct-ip-redirect',
    },
  });
};

export default {
  fetch(request, env) {
    return handleRedirect(request, env);
  },
};
