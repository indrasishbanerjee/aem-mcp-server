import { describe, expect, it } from '@jest/globals';
import { AEM_ERROR_CODES } from '../errors.js';
import { FakeAuthor, makeConfig, makeConnector } from './helpers.js';
import { AemConnector } from '../aem/connector.js';
import { AemHttpClient } from '../aem/client.js';
import { silentLogger } from './helpers.js';

describe('AEM contract hardening', () => {
  it('rejects QueryBuilder types outside the allowlist', async () => {
    const { connector } = makeConnector();
    await expect(
      connector.search.searchContent({
        path: '/content/mysite',
        type: 'nt:unstructured'
      })
    ).rejects.toMatchObject({ code: AEM_ERROR_CODES.POLICY_DENIED });
  });

  it('maps QueryBuilder hits instead of returning raw property bags', async () => {
    const { connector } = makeConnector();
    const result = await connector.search.searchContent({ path: '/content/mysite' });
    expect(result.data.results[0]).toEqual(
      expect.objectContaining({
        path: '/content/mysite/en',
        title: 'Home'
      })
    );
    expect(result.data.results[0]).not.toHaveProperty('jcr:content');
  });

  it('rejects caller-supplied p.hits', async () => {
    const { connector } = makeConnector();
    await expect(
      connector.search.searchContent({
        path: '/content/mysite',
        'p.hits': 'full'
      })
    ).rejects.toThrow(/not allowed/);
  });

  it('rejects unsafe version names', async () => {
    const { connector } = makeConnector();
    await expect(
      connector.versions.restoreVersion('/content/mysite/en', '../1.0')
    ).rejects.toMatchObject({ code: AEM_ERROR_CODES.INVALID_PARAMETERS });
  });

  it('posts startComment when a workflow comment is provided', async () => {
    const { connector, author } = makeConnector();
    author.resources.set('/content/mysite/en', { 'jcr:primaryType': 'cq:Page' });
    await connector.workflows.startWorkflow({
      model: '/var/workflow/models/request_for_activation',
      payloadPath: '/content/mysite/en',
      comment: 'please review'
    });
    const post = author.calls.find(call => call.path === '/etc/workflow/instances');
    expect(String(post?.data)).toContain('startComment=please+review');
  });

  it('rejects site values that are not a single slug', async () => {
    const { connector } = makeConnector();
    await expect(connector.discovery.fetchLanguageMasters('../etc')).rejects.toMatchObject({
      code: AEM_ERROR_CODES.INVALID_PARAMETERS
    });
  });

  it('builds template paths from configured sites and templates roots', async () => {
    const author = new FakeAuthor();
    author.resources.set('/conf/settings/wcm/templates', {
      page: {
        'jcr:primaryType': 'cq:Template',
        'jcr:content': { 'jcr:title': 'Page' }
      }
    });
    const config = makeConfig({
      aem: {
        ...makeConfig().aem,
        sitesRoot: '/content/mysite',
        templatesRoot: '/conf'
      }
    });
    const client = new AemHttpClient(config, silentLogger(), author.asAxios());
    const connector = new AemConnector(config, silentLogger(), client);
    const result = await connector.discovery.getTemplates('/content/mysite');
    expect(result.data.source).toBe('/conf/settings/wcm/templates');
    const get = author.calls.find(
      call => call.method === 'GET' && String(call.path).includes('templates')
    );
    expect(get?.path).toBe('/conf/settings/wcm/templates.2.json');
  });
});
