import { z, type ZodRawShape } from 'zod';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { AppConfig } from '../../config.js';
import { AEM_ERROR_CODES, AemError, isAemError } from '../../errors.js';
import { IdempotencyStore } from '../../aem/idempotency.js';
import type { Logger } from '../../logger.js';
import { collectAuditPaths, emitAudit } from '../../security/audit.js';
import { assertConfirmPath, assertMutationAllowed } from '../../security/mutation-policy.js';
import type { CatalogTool } from './types.js';

export const pathField = z.string().min(1);
export const optionalLimit = z.number().int().positive().optional();

export function readTool(
  name: string,
  title: string,
  description: string,
  inputSchema: ZodRawShape,
  handler: CatalogTool['handler']
): CatalogTool {
  return {
    name,
    title,
    description,
    enabled: true,
    risk: 'read',
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema,
    handler
  };
}

export function writeTool(
  name: string,
  title: string,
  description: string,
  inputSchema: ZodRawShape,
  handler: CatalogTool['handler']
): CatalogTool {
  return {
    name,
    title,
    description,
    enabled: true,
    risk: 'write',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    },
    inputSchema: withIdempotency(inputSchema),
    handler
  };
}

export function destructiveTool(
  name: string,
  title: string,
  description: string,
  inputSchema: ZodRawShape,
  handler: CatalogTool['handler']
): CatalogTool {
  return {
    name,
    title,
    description,
    enabled: true,
    risk: 'destructive',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true
    },
    inputSchema: withConfirmPath(withIdempotency(inputSchema)),
    handler
  };
}

export function disabledTool(name: string, title: string, description: string): CatalogTool {
  return {
    name,
    title,
    description,
    enabled: false,
    risk: 'destructive',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true
    },
    inputSchema: {},
    handler: async () => {
      throw new AemError({
        code: AEM_ERROR_CODES.TOOL_DISABLED,
        message: description,
        statusCode: 403
      });
    }
  };
}

export async function runCatalogTool(
  tool: CatalogTool,
  args: Record<string, unknown>,
  options: {
    idempotency?: IdempotencyStore;
    logger?: Logger;
    config?: AppConfig;
    requestId?: string;
  } = {}
): Promise<CallToolResult> {
  const started = Date.now();
  const paths = collectAuditPaths(args);
  const aemUser = options.config?.aem.username ?? 'unknown';
  const audit = (outcome: 'success' | 'error' | 'denied', code?: string): void => {
    emitAudit(options.logger, {
      requestId: options.requestId,
      tool: tool.name,
      risk: tool.risk,
      paths,
      outcome,
      durationMs: Date.now() - started,
      aemUser,
      code
    });
  };

  if (!tool.enabled) {
    audit('denied', AEM_ERROR_CODES.TOOL_DISABLED);
    return errorResult(
      new AemError({
        code: AEM_ERROR_CODES.TOOL_DISABLED,
        message: `${tool.name} is disabled: ${tool.description}`,
        statusCode: 403
      })
    );
  }
  try {
    if (options.config) {
      assertMutationAllowed(tool, options.config);
    }
    assertConfirmPath(tool, args);
    const key =
      typeof args.idempotencyKey === 'string' ? `${tool.name}:${args.idempotencyKey}` : undefined;
    const result = options.idempotency
      ? await options.idempotency.remember(key, () => tool.handler(args))
      : await tool.handler(args);
    audit('success');
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      structuredContent: result as Record<string, unknown>
    };
  } catch (error) {
    const code = isAemError(error) ? error.code : AEM_ERROR_CODES.SYSTEM_ERROR;
    const denied = isAemError(error) && error.code === AEM_ERROR_CODES.POLICY_DENIED;
    audit(denied ? 'denied' : 'error', code);
    return errorResult(error);
  }
}

export function errorResult(error: unknown): CallToolResult {
  const mapped = isAemError(error)
    ? error
    : new AemError({
        code: AEM_ERROR_CODES.SYSTEM_ERROR,
        message: error instanceof Error ? error.message : 'Unknown error'
      });
  return {
    isError: true,
    content: [{ type: 'text', text: mapped.message }],
    structuredContent: mapped.toJSON()
  };
}

function withConfirmPath(inputSchema: ZodRawShape): ZodRawShape {
  return {
    ...inputSchema,
    confirmPath: z
      .string()
      .min(1)
      .describe('Must equal the target path. Required for destructive tools.')
  };
}

function withIdempotency(inputSchema: ZodRawShape): ZodRawShape {
  return {
    ...inputSchema,
    idempotencyKey: z
      .string()
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional()
  };
}
