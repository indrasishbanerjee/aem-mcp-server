import { describe, expect, it } from '@jest/globals';
import { createCatalog, runCatalogTool } from '../mcp/catalog.js';
import { AEM_ERROR_CODES } from '../errors.js';
import { makeConfig, makeConnector, silentLogger } from './helpers.js';

describe('mutation gates and audit', () => {
  it('denies writes when AEM_ALLOW_WRITES is false', async () => {
    const { connector } = makeConnector();
    const catalog = createCatalog(connector);
    const tool = catalog.find(item => item.name === 'createPage');
    const result = await runCatalogTool(
      tool!,
      {
        parentPath: '/content/mysite/en',
        title: 'Blocked',
        template: '/conf/mysite/settings/wcm/templates/page'
      },
      {
        config: makeConfig({
          aem: { ...makeConfig().aem, allowWrites: false }
        }),
        logger: silentLogger()
      }
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ code: AEM_ERROR_CODES.POLICY_DENIED });
  });

  it('denies replication when AEM_ALLOW_REPLICATION is false', async () => {
    const { connector } = makeConnector();
    const catalog = createCatalog(connector);
    const tool = catalog.find(item => item.name === 'activatePage');
    const result = await runCatalogTool(
      tool!,
      { pagePath: '/content/mysite/en' },
      {
        config: makeConfig({
          aem: { ...makeConfig().aem, allowReplication: false }
        })
      }
    );
    expect(result.structuredContent).toMatchObject({ code: AEM_ERROR_CODES.POLICY_DENIED });
  });

  it('requires confirmPath on destructive tools', async () => {
    const { connector } = makeConnector();
    const catalog = createCatalog(connector);
    const tool = catalog.find(item => item.name === 'deletePage');
    const missing = await runCatalogTool(
      tool!,
      { pagePath: '/content/mysite/en' },
      { config: makeConfig() }
    );
    expect(missing.structuredContent).toMatchObject({ code: AEM_ERROR_CODES.POLICY_DENIED });

    const mismatch = await runCatalogTool(
      tool!,
      { pagePath: '/content/mysite/en', confirmPath: '/content/other' },
      { config: makeConfig() }
    );
    expect(mismatch.structuredContent).toMatchObject({ code: AEM_ERROR_CODES.POLICY_DENIED });
  });

  it('emits an audit event for a successful read', async () => {
    const { connector } = makeConnector();
    const catalog = createCatalog(connector);
    const tool = catalog.find(item => item.name === 'listPages');
    const events: Array<Record<string, unknown>> = [];
    const logger = silentLogger();
    logger.info = ((message: string, metadata?: Record<string, unknown>) => {
      events.push({ message, metadata });
    }) as typeof logger.info;
    await runCatalogTool(
      tool!,
      { siteRoot: '/content/mysite', limit: 5 },
      { config: makeConfig(), logger, requestId: 'req_test' }
    );
    expect(events.some(event => event.message === 'tool.audit')).toBe(true);
    const audit = events.find(event => event.message === 'tool.audit')?.metadata as Record<
      string,
      unknown
    >;
    expect(audit).toMatchObject({
      tool: 'listPages',
      outcome: 'success',
      requestId: 'req_test',
      aemUser: 'mcp-technical'
    });
  });
});
