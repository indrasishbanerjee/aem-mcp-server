import { describe, expect, it } from '@jest/globals';
import { createCatalog, runCatalogTool } from '../mcp/catalog.js';
import { FakeAuthor, makeConfig, makeConnector } from './helpers.js';

function seed(author: FakeAuthor): void {
  author.resources.set('/content', {
    'jcr:primaryType': 'sling:Folder',
    mysite: {
      'jcr:primaryType': 'cq:Page',
      'jcr:content': { 'jcr:title': 'My Site' }
    }
  });
  author.resources.set('/content/mysite', {
    'jcr:primaryType': 'cq:Page',
    'jcr:content': { 'jcr:title': 'My Site' },
    en: {
      'jcr:primaryType': 'cq:Page',
      'jcr:content': { 'jcr:title': 'Home', 'jcr:language': 'en' }
    }
  });
  author.resources.set('/content/mysite/en', {
    'jcr:primaryType': 'cq:Page',
    'jcr:content': {
      'jcr:title': 'Home',
      text: 'Hello',
      root: {
        'sling:resourceType': 'core/wcm/components/container/v1/container',
        image: {
          'sling:resourceType': 'core/wcm/components/image/v3/image',
          fileReference: '/content/dam/mysite/logo.png',
          alt: 'Logo'
        }
      }
    }
  });
  author.resources.set('/conf/mysite/settings/wcm/templates', {
    page: {
      'jcr:primaryType': 'cq:Template',
      'jcr:content': { 'jcr:title': 'Page' }
    }
  });
  author.resources.set('/conf/global/settings/wcm/templates', {
    page: {
      'jcr:primaryType': 'cq:Template',
      'jcr:content': { 'jcr:title': 'Global Page' }
    }
  });
  author.resources.set('/conf/mysite/settings/wcm/templates/page', {
    'jcr:primaryType': 'cq:Template',
    'jcr:content': { 'jcr:title': 'Page' },
    structure: { 'jcr:primaryType': 'cq:Page' },
    initial: {},
    policies: {}
  });
  author.resources.set('/var/workflow/models', [
    { uri: '/var/workflow/models/request_for_activation' }
  ]);
  author.resources.set('/var/workflow/instances/server0/2026-01-01/request_for_activation_1', {
    state: 'RUNNING'
  });
}

async function run(name: string, args: Record<string, unknown> = {}) {
  const author = new FakeAuthor();
  seed(author);
  const { connector } = makeConnector(author);
  const tool = createCatalog(connector).find(item => item.name === name);
  if (!tool) {
    throw new Error(`missing tool ${name}`);
  }
  return runCatalogTool(tool, args, { config: makeConfig() });
}

describe('catalog handlers against FakeAuthor', () => {
  it('extracts nested fileReference values for getPageImages', async () => {
    const result = await run('getPageImages', { pagePath: '/content/mysite/en' });
    expect(result.isError).toBeUndefined();
    const payload = result.structuredContent as {
      data: { images: Array<{ fileReference: string }> };
    };
    expect(
      payload.data.images.some(image => image.fileReference === '/content/dam/mysite/logo.png')
    ).toBe(true);
  });

  it('runs read tools', async () => {
    const reads: Array<[string, Record<string, unknown>]> = [
      ['listPages', { siteRoot: '/content/mysite', limit: 5 }],
      ['getPageProperties', { pagePath: '/content/mysite/en' }],
      ['getPageContent', { pagePath: '/content/mysite/en', depth: 2 }],
      ['getAllTextContent', { pagePath: '/content/mysite/en' }],
      ['getPageTextContent', { pagePath: '/content/mysite/en' }],
      ['scanPageComponents', { pagePath: '/content/mysite/en' }],
      ['getAssetMetadata', { assetPath: '/content/dam/mysite/logo.png' }],
      ['searchContent', { path: '/content/mysite', type: 'cq:Page' }],
      ['enhancedPageSearch', { searchTerm: 'Home', basePath: '/content/mysite' }],
      ['fetchSites', {}],
      ['fetchLanguageMasters', { site: 'mysite' }],
      ['fetchAvailableLocales', { site: 'mysite', languageMasterPath: '/content/mysite' }],
      ['listChildren', { path: '/content/mysite' }],
      ['getTemplates', { sitePath: '/content/mysite' }],
      ['getTemplateStructure', { templatePath: '/conf/mysite/settings/wcm/templates/page' }],
      ['getWorkflowModels', {}],
      ['listActiveWorkflows', { limit: 5 }],
      ['getVersionHistory', { path: '/content/mysite/en' }],
      [
        'getStatus',
        { workflowId: '/var/workflow/instances/server0/2026-01-01/request_for_activation_1' }
      ]
    ];
    for (const [name, args] of reads) {
      const result = await run(name, args);
      expect(result.isError).toBeUndefined();
    }
  });

  it('runs write and destructive tools when flags and confirmPath are set', async () => {
    const writes: Array<[string, Record<string, unknown>]> = [
      [
        'createPage',
        {
          parentPath: '/content/mysite/en',
          title: 'About',
          template: '/conf/mysite/settings/wcm/templates/page'
        }
      ],
      ['activatePage', { pagePath: '/content/mysite/en' }],
      ['deactivatePage', { pagePath: '/content/mysite/en' }],
      ['unpublishContent', { contentPaths: ['/content/mysite/en'] }],
      [
        'createComponent',
        {
          pagePath: '/content/mysite/en',
          componentType: 'text',
          name: 'text1',
          properties: { text: 'Hi' }
        }
      ],
      [
        'updateComponent',
        {
          componentPath: '/content/mysite/en/jcr:content/root/text',
          properties: { text: 'Updated' }
        }
      ],
      [
        'bulkUpdateComponents',
        {
          updates: [
            {
              componentPath: '/content/mysite/en/jcr:content/root/text',
              properties: { text: 'Bulk' }
            }
          ]
        }
      ],
      [
        'updateImagePath',
        {
          componentPath: '/content/mysite/en/jcr:content/root/text',
          newImagePath: '/content/dam/mysite/logo.png'
        }
      ],
      [
        'uploadAsset',
        {
          parentPath: '/content/dam/mysite',
          fileName: 'logo.png',
          fileContent: Buffer.from('hi').toString('base64'),
          mimeType: 'image/png'
        }
      ],
      [
        'updateAsset',
        { assetPath: '/content/dam/mysite/logo.png', metadata: { 'dc:title': 'Logo' } }
      ],
      [
        'startWorkflow',
        {
          model: '/var/workflow/models/request_for_activation',
          payloadPath: '/content/mysite/en',
          comment: 'review'
        }
      ],
      [
        'cancelWorkflow',
        {
          workflowId: '/var/workflow/instances/server0/2026-01-01/request_for_activation_1',
          reason: 'done'
        }
      ],
      [
        'suspendWorkflow',
        { workflowId: '/var/workflow/instances/server0/2026-01-01/request_for_activation_1' }
      ],
      [
        'resumeWorkflow',
        { workflowId: '/var/workflow/instances/server0/2026-01-01/request_for_activation_1' }
      ],
      ['createVersion', { path: '/content/mysite/en', label: 'mcp', comment: 'checkpoint' }],
      ['deletePage', { pagePath: '/content/mysite/en', confirmPath: '/content/mysite/en' }],
      [
        'deleteComponent',
        {
          componentPath: '/content/mysite/en/jcr:content/root/text',
          confirmPath: '/content/mysite/en/jcr:content/root/text'
        }
      ],
      [
        'deleteAsset',
        { assetPath: '/content/dam/mysite/logo.png', confirmPath: '/content/dam/mysite/logo.png' }
      ],
      [
        'restoreVersion',
        { path: '/content/mysite/en', versionName: '1.0', confirmPath: '/content/mysite/en' }
      ]
    ];
    for (const [name, args] of writes) {
      const result = await run(name, args);
      expect(result.isError).toBeUndefined();
    }
  });
});
