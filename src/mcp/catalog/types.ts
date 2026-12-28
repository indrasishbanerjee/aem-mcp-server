import type { ZodRawShape } from 'zod';

export type ToolRisk = 'read' | 'write' | 'destructive';

export interface CatalogTool {
  name: string;
  title: string;
  description: string;
  enabled: boolean;
  risk: ToolRisk;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  inputSchema: ZodRawShape;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}
