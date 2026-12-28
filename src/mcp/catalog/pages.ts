import { z } from 'zod';
import type { AemConnector } from '../../aem/connector.js';
import { AEM_ERROR_CODES, AemError } from '../../errors.js';
import { destructiveTool, optionalLimit, pathField, readTool, writeTool } from './tools.js';
import type { CatalogTool } from './types.js';

/** Page tools map to WCM commands, Sling JSON, and /bin/replicate.json. */
export function pageTools(aem: AemConnector): CatalogTool[] {
  return [
    readTool(
      'listPages',
      'List pages',
      'List cq:Page nodes under a site root using QueryBuilder with guessTotal.',
      {
        siteRoot: pathField.optional(),
        depth: z.number().int().min(0).max(5).optional(),
        limit: optionalLimit
      },
      args => aem.pages.listPages(args as { siteRoot?: string; depth?: number; limit?: number })
    ),
    readTool(
      'getPageProperties',
      'Get page properties',
      'Read selected jcr:content properties, including replication status fields.',
      { pagePath: pathField },
      args => aem.pages.getPageProperties(String(args.pagePath))
    ),
    readTool(
      'getPageContent',
      'Get page content',
      'Read a page tree with bounded depth. Does not use infinity selectors.',
      {
        pagePath: pathField,
        depth: z.number().int().min(0).max(5).optional()
      },
      args => aem.pages.getPageContent(String(args.pagePath), args.depth as number | undefined)
    ),
    readTool(
      'getAllTextContent',
      'Extract page text',
      'Extract title/text/description properties from a bounded page tree.',
      { pagePath: pathField },
      args => aem.pages.getAllTextContent(String(args.pagePath))
    ),
    readTool(
      'getPageTextContent',
      'Extract page text',
      'Alias of getAllTextContent.',
      { pagePath: pathField },
      args => aem.pages.getAllTextContent(String(args.pagePath))
    ),
    readTool(
      'getPageImages',
      'Extract page images',
      'Extract fileReference/src image properties from a bounded page tree.',
      { pagePath: pathField },
      args => aem.pages.getPageImages(String(args.pagePath))
    ),
    writeTool(
      'createPage',
      'Create page',
      'Create a page with /bin/wcmcommand createPage so the selected template is applied.',
      {
        parentPath: pathField,
        title: z.string().min(1),
        template: pathField,
        name: z.string().optional(),
        properties: z.record(z.string(), z.unknown()).optional()
      },
      args =>
        aem.pages.createPage(
          args as {
            parentPath: string;
            title: string;
            template: string;
            name?: string;
            properties?: Record<string, unknown>;
          }
        )
    ),
    destructiveTool(
      'deletePage',
      'Delete page',
      'Delete a page with /bin/wcmcommand deletePage. Requires confirmPath.',
      {
        pagePath: pathField,
        force: z.boolean().optional()
      },
      args => aem.pages.deletePage(args as { pagePath: string; force?: boolean })
    ),
    writeTool(
      'activatePage',
      'Activate page',
      'Replicate a single path with /bin/replicate.json. Tree activation is rejected.',
      {
        pagePath: pathField,
        activateTree: z.boolean().optional()
      },
      args => aem.pages.activatePage(args as { pagePath: string; activateTree?: boolean })
    ),
    writeTool(
      'deactivatePage',
      'Deactivate page',
      'Deactivate a single path with /bin/replicate.json.',
      {
        pagePath: pathField,
        deactivateTree: z.boolean().optional()
      },
      args => aem.pages.deactivatePage(args as { pagePath: string; deactivateTree?: boolean })
    ),
    writeTool(
      'unpublishContent',
      'Unpublish content',
      'Deactivate one or more paths individually.',
      {
        contentPaths: z.array(pathField).min(1),
        unpublishTree: z.boolean().optional()
      },
      async args => {
        if (args.unpublishTree) {
          throw new AemError({
            code: AEM_ERROR_CODES.INVALID_PARAMETERS,
            message: 'unpublishTree is not supported',
            statusCode: 400
          });
        }
        const results = [];
        for (const contentPath of args.contentPaths as string[]) {
          results.push(await aem.pages.deactivatePage({ pagePath: contentPath }));
        }
        return { results };
      }
    )
  ];
}
