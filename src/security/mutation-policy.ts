import type { AppConfig } from '../config.js';
import { AEM_ERROR_CODES, AemError } from '../errors.js';

interface MutationTool {
  name: string;
  enabled: boolean;
  risk: string;
}

const REPLICATION_TOOLS = new Set(['activatePage', 'deactivatePage', 'unpublishContent']);

const CONFIRM_PATH_KEYS = ['pagePath', 'componentPath', 'assetPath', 'path'] as const;

/**
 * Fail closed unless the operator enabled the matching mutation class.
 * Read tools are always allowed. Replication is separate from ordinary writes
 * because activate/deactivate change publish state.
 */
export function assertMutationAllowed(tool: MutationTool, config: AppConfig): void {
  if (!tool.enabled || tool.risk === 'read') {
    return;
  }
  if (REPLICATION_TOOLS.has(tool.name)) {
    if (!config.aem.allowReplication) {
      throw denied(`${tool.name} requires AEM_ALLOW_REPLICATION=true`);
    }
    return;
  }
  if (tool.risk === 'destructive') {
    if (!config.aem.allowDestructive) {
      throw denied(`${tool.name} requires AEM_ALLOW_DESTRUCTIVE=true`);
    }
    return;
  }
  if (!config.aem.allowWrites) {
    throw denied(`${tool.name} requires AEM_ALLOW_WRITES=true`);
  }
}

/**
 * Destructive tools require confirmPath to equal the target path so an IDE
 * or operator can show the exact node that will be deleted or restored.
 */
export function assertConfirmPath(tool: MutationTool, args: Record<string, unknown>): void {
  if (tool.risk !== 'destructive' || !tool.enabled) {
    return;
  }
  const target = CONFIRM_PATH_KEYS.map(key => args[key]).find(
    (value): value is string => typeof value === 'string' && value.length > 0
  );
  const confirmPath = args.confirmPath;
  if (!target || typeof confirmPath !== 'string' || confirmPath !== target) {
    throw new AemError({
      code: AEM_ERROR_CODES.POLICY_DENIED,
      message: `${tool.name} requires confirmPath to equal the target path`,
      statusCode: 403,
      details: { target, confirmPath }
    });
  }
}

function denied(message: string): AemError {
  return new AemError({
    code: AEM_ERROR_CODES.POLICY_DENIED,
    message,
    statusCode: 403
  });
}
