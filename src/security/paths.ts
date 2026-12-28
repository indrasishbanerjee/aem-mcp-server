import { AEM_ERROR_CODES, AemError } from '../errors.js';

const FORBIDDEN_SEGMENTS = new Set(['.', '..']);
// Intentionally reject C0 controls and DEL in JCR paths.
// eslint-disable-next-line no-control-regex
const ILLEGAL = /[;?#\\%\u0000-\u001f\u007f]/;

export interface PathPolicy {
  allowedRoots: string[];
  maxDepth: number;
}

/**
 * Decode, reject traversal/selectors, and return a normalized absolute JCR path.
 */
export function canonicalizeJcrPath(raw: string): string {
  if (!raw || typeof raw !== 'string') {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'Path is required',
      statusCode: 400
    });
  }
  let decoded = raw.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'Path contains invalid encoding',
      statusCode: 400
    });
  }
  if (ILLEGAL.test(decoded) || decoded.includes('%')) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'Path contains illegal characters, selectors, or encoded separators',
      statusCode: 400,
      details: { path: raw }
    });
  }
  if (!decoded.startsWith('/')) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'Path must be an absolute JCR path',
      statusCode: 400
    });
  }
  const segments = decoded.split('/').filter(Boolean);
  for (const segment of segments) {
    if (FORBIDDEN_SEGMENTS.has(segment) || segment.includes('\\')) {
      throw new AemError({
        code: AEM_ERROR_CODES.INVALID_PATH,
        message: 'Path traversal is not allowed',
        statusCode: 400
      });
    }
  }
  return `/${segments.join('/')}`;
}

export function isPrefix(root: string, path: string): boolean {
  const normalizedRoot = root.endsWith('/') ? root.slice(0, -1) : root;
  return path === normalizedRoot || path.startsWith(`${normalizedRoot}/`);
}

export function assertAllowedPath(raw: string, policy: PathPolicy): string {
  const path = canonicalizeJcrPath(raw);
  const allowed = policy.allowedRoots.some(root => isPrefix(root, path));
  if (!allowed) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: `Path '${path}' is outside allowed roots`,
      statusCode: 400,
      details: { path, allowedRoots: policy.allowedRoots }
    });
  }
  return path;
}

/**
 * Author-relative HTTP request paths the AEM client may call.
 * JCR content roots are not enough: CSRF, QueryBuilder, WCM, and workflow
 * servlets live outside `/content`.
 */
const AEM_REQUEST_ROOTS = [
  '/content',
  '/conf',
  '/bin',
  '/libs/granite/csrf',
  '/var/workflow',
  '/etc/workflow'
];

/**
 * Reject absolute URLs, protocol-relative URLs, and traversal before Axios
 * combines the path with `baseURL`. Axios `baseURL` is not a security boundary:
 * an absolute or `//host` value can override it unless the client pins the path.
 */
export function assertAemRequestPath(raw: string): string {
  if (!raw || typeof raw !== 'string') {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'AEM request path is required',
      statusCode: 400
    });
  }
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ||
    trimmed.includes('\\') ||
    trimmed.includes('@') ||
    /\s/.test(trimmed)
  ) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'AEM request path must be an Author-relative path, not a URL',
      statusCode: 400,
      details: { path: raw }
    });
  }
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'AEM request path must start with a single /',
      statusCode: 400,
      details: { path: raw }
    });
  }
  let resolved: URL;
  try {
    resolved = new URL(trimmed, 'http://aem.invalid');
  } catch {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'AEM request path is not a valid URL path',
      statusCode: 400,
      details: { path: raw }
    });
  }
  if (resolved.origin !== 'http://aem.invalid' || resolved.username || resolved.password) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'AEM request path resolved off the configured Author host',
      statusCode: 400,
      details: { path: raw }
    });
  }
  const pathname = resolved.pathname;
  if (pathname.includes('..') || pathname.includes('\\')) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: 'Path traversal is not allowed',
      statusCode: 400,
      details: { path: raw }
    });
  }
  const allowed = AEM_REQUEST_ROOTS.some(root => matchesAuthorRoot(root, pathname));
  if (!allowed) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PATH,
      message: `AEM request path '${pathname}' is outside Author HTTP roots`,
      statusCode: 400,
      details: { path: pathname, allowedRoots: AEM_REQUEST_ROOTS }
    });
  }
  return `${pathname}${resolved.search}`;
}

/** `/content.2.json` is the Sling selector form of the `/content` root. */
function matchesAuthorRoot(root: string, pathname: string): boolean {
  if (isPrefix(root, pathname)) {
    return true;
  }
  if (pathname === `${root}.json`) {
    return true;
  }
  return new RegExp(`^${escapeRegExp(root)}\\.\\d+\\.json$`).test(pathname);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function pageNameFromTitle(title: string, fallback?: string): string {
  if (fallback && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(fallback)) {
    return fallback;
  }
  const name = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  if (!name) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: 'Unable to derive a valid page name from title',
      statusCode: 400
    });
  }
  return name;
}
