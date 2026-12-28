import { z } from 'zod';
import type { AemConnector } from '../../aem/connector.js';
import { optionalLimit, pathField, readTool } from './tools.js';
import type { CatalogTool } from './types.js';

/** Search and discovery tools stay read-only and path-clamped. */
export function searchTools(aem: AemConnector): CatalogTool[] {
  return [
    readTool(
      'searchContent',
      'Search content',
      'QueryBuilder search with an allowlisted predicate set, type allowlist, path clamp, and p.guessTotal.',
      {
        path: pathField.optional(),
        type: z.string().optional(),
        fulltext: z.string().optional(),
        limit: optionalLimit
      },
      args =>
        aem.search.searchContent({
          path: args.path,
          type: args.type,
          fulltext: args.fulltext,
          'p.limit': args.limit
        })
    ),
    readTool(
      'enhancedPageSearch',
      'Enhanced page search',
      'Fulltext then title then parent-locale QueryBuilder search.',
      {
        searchTerm: z.string().min(1),
        basePath: pathField,
        includeAlternateLocales: z.boolean().optional()
      },
      args =>
        aem.search.enhancedPageSearch(
          args as { searchTerm: string; basePath: string; includeAlternateLocales?: boolean }
        )
    ),
    readTool(
      'fetchSites',
      'Fetch sites',
      'List first-level sites under the configured sites root.',
      {},
      () => aem.discovery.fetchSites()
    ),
    readTool(
      'fetchLanguageMasters',
      'Fetch language masters',
      'List children under {sitesRoot}/{site}. Site must be a single slug.',
      { site: z.string().min(1) },
      args => aem.discovery.fetchLanguageMasters(String(args.site))
    ),
    readTool(
      'fetchAvailableLocales',
      'Fetch locales',
      'List children under a language master path.',
      {
        site: z.string().min(1),
        languageMasterPath: pathField
      },
      args =>
        aem.discovery.fetchAvailableLocales(String(args.site), String(args.languageMasterPath))
    ),
    readTool(
      'listChildren',
      'List children',
      'List direct child nodes under an allowed path.',
      { path: pathField },
      args => aem.discovery.listChildren(String(args.path))
    ),
    readTool(
      'getTemplates',
      'Get templates',
      'List editable templates under the configured templates root for a site path.',
      { sitePath: pathField.optional() },
      args => aem.discovery.getTemplates(args.sitePath as string | undefined)
    ),
    readTool(
      'getTemplateStructure',
      'Get template structure',
      'Read template structure/initial/policies with bounded depth.',
      { templatePath: pathField },
      args => aem.discovery.getTemplateStructure(String(args.templatePath))
    )
  ];
}
