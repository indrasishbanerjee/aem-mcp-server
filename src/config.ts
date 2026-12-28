import { z } from 'zod';
import { AEM_ERROR_CODES, AemError } from './errors.js';

const logLevelSchema = z.enum(['error', 'warn', 'info', 'debug', 'trace']);

function csv(value: string | undefined, fallback: string[]): string[] {
  if (!value || !value.trim()) {
    return fallback;
  }
  return value
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function envInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function envFlag(env: NodeJS.ProcessEnv, name: string, fallback: boolean): boolean {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  return raw === 'true' || raw === '1';
}

/** Author base URL must be http(s) with a hostname and no embedded credentials. */
export function assertAemHost(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: 'AEM_HOST must be an http or https URL',
      statusCode: 500
    });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: 'AEM_HOST must use http or https',
      statusCode: 500
    });
  }
  if (!parsed.hostname) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: 'AEM_HOST must include a hostname',
      statusCode: 500
    });
  }
  if (parsed.username || parsed.password) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message:
        'AEM_HOST must not include credentials; use AEM_SERVICE_USER and AEM_SERVICE_PASSWORD',
      statusCode: 500
    });
  }
  return raw.replace(/\/+$/, '');
}

export const configSchema = z.object({
  nodeEnv: z.enum(['development', 'staging', 'production', 'test']),
  aem: z.object({
    host: z.string().url(),
    username: z.string().min(1),
    password: z.string().min(1),
    sitesRoot: z.string(),
    assetsRoot: z.string(),
    templatesRoot: z.string(),
    xfRoot: z.string(),
    defaultAgent: z.string(),
    defaultContainer: z.string(),
    defaultPageResourceType: z.string(),
    allowedComponentTypes: z.array(z.string()).min(1),
    componentResourceTypes: z.record(z.string(), z.string()),
    maxLimit: z.number().int().positive(),
    defaultLimit: z.number().int().positive(),
    timeoutMs: z.number().int().positive(),
    maxDepth: z.number().int().positive(),
    maxUploadBytes: z.number().int().positive(),
    maxConcurrentWrites: z.number().int().positive(),
    allowWrites: z.boolean(),
    allowReplication: z.boolean(),
    allowDestructive: z.boolean(),
    allowedQueryTypes: z.array(z.string()).min(1)
  }),
  http: z.object({
    enabled: z.boolean(),
    host: z.string(),
    port: z.number().int().positive(),
    corsOrigins: z.array(z.string()),
    allowedHosts: z.array(z.string()),
    rateLimitWindowMs: z.number().int().positive(),
    rateLimitMax: z.number().int().positive(),
    username: z.string().optional(),
    password: z.string().optional(),
    apiKey: z.string().optional()
  }),
  logging: z.object({
    level: logLevelSchema,
    enableConsole: z.boolean(),
    enableFile: z.boolean(),
    logDirectory: z.string()
  })
});

export type AppConfig = z.infer<typeof configSchema>;

const DEFAULT_COMPONENT_RESOURCE_TYPES: Record<string, string> = {
  text: 'core/wcm/components/text/v2/text',
  image: 'core/wcm/components/image/v3/image',
  teaser: 'core/wcm/components/teaser/v2/teaser',
  button: 'core/wcm/components/button/v2/button',
  list: 'core/wcm/components/list/v2/list',
  title: 'core/wcm/components/title/v3/title',
  separator: 'core/wcm/components/separator/v1/separator'
};

function parseComponentResourceTypes(
  raw: string | undefined,
  allowed: string[]
): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const type of allowed) {
    mapped[type] =
      DEFAULT_COMPONENT_RESOURCE_TYPES[type] ?? `core/wcm/components/${type}/v1/${type}`;
  }
  if (!raw?.trim()) {
    return mapped;
  }
  for (const pair of raw.split(',')) {
    const separator = pair.indexOf(':');
    if (separator <= 0) {
      continue;
    }
    const type = pair.slice(0, separator).trim();
    const resourceType = pair.slice(separator + 1).trim();
    if (type && resourceType) {
      mapped[type] = resourceType;
    }
  }
  return mapped;
}

/**
 * Load and validate process environment into a typed AppConfig.
 * When HTTP is enabled, MCP_API_KEY or MCP_USERNAME/MCP_PASSWORD is required in every environment.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (
    env.NODE_ENV === 'production' || env.NODE_ENV === 'staging' || env.NODE_ENV === 'test'
      ? env.NODE_ENV
      : 'development'
  ) as AppConfig['nodeEnv'];
  const isProd = nodeEnv === 'production' || nodeEnv === 'staging';

  const aemHost = env.AEM_HOST;
  const aemUser = env.AEM_SERVICE_USER;
  const aemPassword = env.AEM_SERVICE_PASSWORD;
  if (!aemHost || !aemUser || !aemPassword) {
    throw new AemError({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS,
      message: 'AEM_HOST, AEM_SERVICE_USER, and AEM_SERVICE_PASSWORD are required',
      statusCode: 500
    });
  }
  const normalizedHost = assertAemHost(aemHost);
  if (isProd && (aemUser === 'admin' || aemPassword === 'admin')) {
    throw new AemError({
      code: AEM_ERROR_CODES.AUTHENTICATION_FAILED,
      message: 'Default admin/admin AEM credentials are not allowed outside local development',
      statusCode: 500
    });
  }

  const httpEnabled = env.HTTP_ENABLED === 'true';
  const mutationDefault = !isProd;
  const apiKey = env.MCP_API_KEY;
  const mcpUser = env.MCP_USERNAME;
  const mcpPassword = env.MCP_PASSWORD;
  if (httpEnabled && !apiKey && !(mcpUser && mcpPassword)) {
    throw new AemError({
      code: AEM_ERROR_CODES.AUTHENTICATION_FAILED,
      message: 'HTTP mode requires MCP_API_KEY or MCP_USERNAME/MCP_PASSWORD in every environment',
      statusCode: 500
    });
  }
  if (isProd && (mcpUser === 'admin' || mcpPassword === 'admin')) {
    throw new AemError({
      code: AEM_ERROR_CODES.AUTHENTICATION_FAILED,
      message: 'Default MCP admin/admin credentials are not allowed outside local development',
      statusCode: 500
    });
  }

  const allowedComponentTypes = csv(env.AEM_ALLOWED_COMPONENTS, [
    'text',
    'image',
    'teaser',
    'button',
    'list',
    'title',
    'separator'
  ]);

  const parsed = configSchema.parse({
    nodeEnv,
    aem: {
      host: normalizedHost,
      username: aemUser,
      password: aemPassword,
      sitesRoot: env.AEM_SITES_ROOT || '/content',
      assetsRoot: env.AEM_ASSETS_ROOT || '/content/dam',
      templatesRoot: env.AEM_TEMPLATES_ROOT || '/conf',
      xfRoot: env.AEM_XF_ROOT || '/content/experience-fragments',
      defaultAgent: env.AEM_DEFAULT_AGENT || 'publish',
      defaultContainer: env.AEM_DEFAULT_CONTAINER || 'root',
      defaultPageResourceType:
        env.AEM_DEFAULT_PAGE_RESOURCE_TYPE || 'core/wcm/components/page/v3/page',
      allowedComponentTypes,
      componentResourceTypes: parseComponentResourceTypes(
        env.AEM_COMPONENT_RESOURCE_TYPES,
        allowedComponentTypes
      ),
      maxLimit: envInt(env, 'AEM_QUERY_MAX_LIMIT', 100),
      defaultLimit: envInt(env, 'AEM_QUERY_DEFAULT_LIMIT', 20),
      timeoutMs: envInt(env, 'AEM_QUERY_TIMEOUT', 30000),
      maxDepth: envInt(env, 'AEM_MAX_DEPTH', 5),
      maxUploadBytes: envInt(env, 'AEM_MAX_UPLOAD_BYTES', 25 * 1024 * 1024),
      maxConcurrentWrites: envInt(env, 'AEM_MAX_CONCURRENT_WRITES', 4),
      allowWrites: envFlag(env, 'AEM_ALLOW_WRITES', mutationDefault),
      allowReplication: envFlag(env, 'AEM_ALLOW_REPLICATION', mutationDefault),
      allowDestructive: envFlag(env, 'AEM_ALLOW_DESTRUCTIVE', mutationDefault),
      allowedQueryTypes: csv(env.AEM_QUERY_TYPES, ['cq:Page', 'dam:Asset', 'cq:Template'])
    },
    http: {
      enabled: httpEnabled,
      host: env.HOST || '127.0.0.1',
      port: envInt(env, 'GATEWAY_PORT', 3001),
      corsOrigins: csv(env.CORS_ORIGINS, []),
      allowedHosts: csv(env.ALLOWED_HOSTS, ['127.0.0.1', 'localhost']),
      rateLimitWindowMs: envInt(env, 'RATE_LIMIT_WINDOW_MS', 900000),
      rateLimitMax: envInt(env, 'RATE_LIMIT_MAX_REQUESTS', 100),
      username: mcpUser,
      password: mcpPassword,
      apiKey
    },
    logging: {
      level: (env.LOG_LEVEL as AppConfig['logging']['level']) || (isProd ? 'warn' : 'info'),
      enableConsole: env.LOG_CONSOLE_ENABLED !== 'false',
      enableFile: env.LOG_FILE_ENABLED === 'true',
      logDirectory: env.LOG_DIRECTORY || './logs'
    }
  });

  return parsed;
}

export function pathPolicy(config: AppConfig): { allowedRoots: string[]; maxDepth: number } {
  return {
    allowedRoots: [
      config.aem.sitesRoot,
      config.aem.assetsRoot,
      config.aem.templatesRoot,
      config.aem.xfRoot
    ],
    maxDepth: config.aem.maxDepth
  };
}
