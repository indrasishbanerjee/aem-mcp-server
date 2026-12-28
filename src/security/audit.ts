import type { Logger } from '../logger.js';
import { generateRequestId, redact } from './redact.js';

export interface AuditEvent {
  timestamp: string;
  requestId: string;
  tool: string;
  risk: string;
  paths: string[];
  outcome: 'success' | 'error' | 'denied';
  durationMs: number;
  aemUser: string;
  code?: string;
}

const PATH_KEYS = [
  'pagePath',
  'assetPath',
  'componentPath',
  'parentPath',
  'path',
  'siteRoot',
  'payloadPath',
  'template',
  'templatePath',
  'sitePath',
  'basePath',
  'languageMasterPath',
  'newImagePath',
  'confirmPath'
];

/** Collect canonical-looking path arguments for the audit record. */
export function collectAuditPaths(args: Record<string, unknown>): string[] {
  const paths: string[] = [];
  for (const key of PATH_KEYS) {
    const value = args[key];
    if (typeof value === 'string' && value.startsWith('/')) {
      paths.push(value);
    }
  }
  if (Array.isArray(args.contentPaths)) {
    for (const value of args.contentPaths) {
      if (typeof value === 'string' && value.startsWith('/')) {
        paths.push(value);
      }
    }
  }
  return [...new Set(paths)];
}

export function emitAudit(
  logger: Logger | undefined,
  event: Omit<AuditEvent, 'timestamp' | 'requestId'> & {
    requestId?: string;
  }
): void {
  if (!logger) {
    return;
  }
  const record: AuditEvent = {
    timestamp: new Date().toISOString(),
    requestId: event.requestId ?? generateRequestId(),
    tool: event.tool,
    risk: event.risk,
    paths: event.paths,
    outcome: event.outcome,
    durationMs: event.durationMs,
    aemUser: event.aemUser,
    ...(event.code ? { code: event.code } : {})
  };
  logger.info('tool.audit', redact(record) as Record<string, unknown>);
}
