import { z } from 'zod';
import type { AemConnector } from '../../aem/connector.js';
import { destructiveTool, pathField, readTool, writeTool } from './tools.js';
import type { CatalogTool } from './types.js';

/** Component tools write unstructured nodes under a page container via Sling POST. */
export function componentTools(aem: AemConnector): CatalogTool[] {
  return [
    writeTool(
      'createComponent',
      'Create component',
      'Create a component under the page container (default jcr:content/root).',
      {
        pagePath: pathField,
        componentType: z.string().min(1),
        resourceType: z.string().min(1).optional(),
        name: z.string().optional(),
        parentPath: pathField.optional(),
        properties: z.record(z.string(), z.unknown()).optional()
      },
      args =>
        aem.components.createComponent(
          args as {
            pagePath: string;
            componentType: string;
            resourceType?: string;
            name?: string;
            parentPath?: string;
            properties?: Record<string, unknown>;
          }
        )
    ),
    writeTool(
      'updateComponent',
      'Update component',
      'Update writable component properties via Sling POST. Optional ifMatch enforces last-modified concurrency.',
      {
        componentPath: pathField,
        properties: z.record(z.string(), z.unknown()),
        ifMatch: z.string().optional()
      },
      args =>
        aem.components.updateComponent(
          args as { componentPath: string; properties: Record<string, unknown>; ifMatch?: string }
        )
    ),
    destructiveTool(
      'deleteComponent',
      'Delete component',
      'Delete a component node via Sling POST :operation=delete. Requires confirmPath.',
      { componentPath: pathField },
      args => aem.components.deleteComponent(args as { componentPath: string })
    ),
    readTool(
      'scanPageComponents',
      'Scan components',
      'Discover sling:resourceType nodes under a page with bounded depth.',
      { pagePath: pathField },
      args => aem.components.scanPageComponents(String(args.pagePath))
    ),
    writeTool(
      'bulkUpdateComponents',
      'Bulk update components',
      'Update components sequentially. Reports per-item success; does not claim rollback.',
      {
        updates: z
          .array(
            z.object({
              componentPath: pathField,
              properties: z.record(z.string(), z.unknown())
            })
          )
          .min(1),
        continueOnError: z.boolean().optional()
      },
      args =>
        aem.components.bulkUpdateComponents(
          args as {
            updates: Array<{ componentPath: string; properties: Record<string, unknown> }>;
            continueOnError?: boolean;
          }
        )
    ),
    writeTool(
      'updateImagePath',
      'Update image path',
      'Set fileReference on an image component.',
      {
        componentPath: pathField,
        newImagePath: pathField
      },
      args => aem.components.updateImagePath(String(args.componentPath), String(args.newImagePath))
    )
  ];
}
