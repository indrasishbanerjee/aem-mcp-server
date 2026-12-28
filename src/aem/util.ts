import type { AppConfig } from '../config.js';
import { pathPolicy } from '../config.js';
import { AEM_ERROR_CODES, AemError } from '../errors.js';
import { assertAllowedPath, pageNameFromTitle } from '../security/paths.js';
import type { AemHttpClient } from './client.js';

export interface SuccessEnvelope<T> {
  success: true;
  operation: string;
  timestamp: string;
  data: T;
}

export function ok<T>(operation: string, data: T): SuccessEnvelope<T> {
  return {
    success: true,
    operation,
    timestamp: new Date().toISOString(),
    data
  };
}

export function clampLimit(requested: number | undefined, config: AppConfig): number {
  const value = requested ?? config.aem.defaultLimit;
  return Math.min(Math.max(1, value), config.aem.maxLimit);
}

export function clampDepth(requested: number | undefined, config: AppConfig): number {
  const value = requested ?? 2;
  return Math.min(Math.max(0, value), config.aem.maxDepth);
}

export function requirePath(raw: string, config: AppConfig): string {
  return assertAllowedPath(raw, pathPolicy(config));
}

/** DAM tools may only touch the configured assets root, not site pages. */
export function requireDamPath(raw: string, config: AppConfig): string {
  return assertAllowedPath(raw, {
    allowedRoots: [config.aem.assetsRoot],
    maxDepth: config.aem.maxDepth
  });
}

const SITE_SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const VERSION_NAME = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** Site arguments are a single JCR node name, never a path. */
export function requireSiteSlug(site: string): string {
  if (!SITE_SLUG.test(site)) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: `Site '${site}' must be a single slug`,
      statusCode: 400
    });
  }
  return site;
}

/** AEM version labels such as 1.0. Reject path separators and empty tokens. */
export function requireVersionName(versionName: string): string {
  if (!VERSION_NAME.test(versionName) || versionName.includes('..')) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: `Version name '${versionName}' is not a JCR-safe token`,
      statusCode: 400
    });
  }
  return versionName;
}

export interface QueryHit {
  path: string;
  name?: string;
  title?: unknown;
  type?: unknown;
  excerpt?: unknown;
}

/** Map a QueryBuilder hit to a documented shape instead of a raw property bag. */
export function mapQueryHit(hit: unknown): QueryHit {
  const record = asRecord(hit);
  const content = asRecord(record['jcr:content']);
  const path = String(record['jcr:path'] ?? record.path ?? '');
  return {
    path,
    name: path.split('/').filter(Boolean).pop(),
    title: content['jcr:title'] ?? record['jcr:content/jcr:title'] ?? record.title,
    type: record['jcr:primaryType'] ?? record.type,
    excerpt: record.excerpt
  };
}

export function systemKey(key: string): boolean {
  return (
    key.startsWith('jcr:') ||
    key.startsWith('sling:') ||
    key.startsWith('cq:') ||
    key.startsWith('rep:') ||
    key.startsWith('oak:')
  );
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Sling JSON may be a URI array, `{uri}[]`, or a node map. */
export function slingCollection(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  const record = asRecord(value);
  const keyed = record['{uri}[]'] ?? record['{name}[]'];
  if (Array.isArray(keyed)) {
    return keyed;
  }
  return [];
}

export async function ensureExists(
  client: AemHttpClient,
  path: string,
  label: string
): Promise<Record<string, unknown>> {
  try {
    return asRecord(await client.getJson(path, 1));
  } catch (error) {
    if (error instanceof AemError && error.code === AEM_ERROR_CODES.RESOURCE_NOT_FOUND) {
      throw new AemError({
        code: AEM_ERROR_CODES.RESOURCE_NOT_FOUND,
        message: `${label} not found: ${path}`,
        statusCode: 404,
        details: { path }
      });
    }
    throw error;
  }
}

export { pageNameFromTitle };
