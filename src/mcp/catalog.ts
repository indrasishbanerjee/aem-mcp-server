import type { AemConnector } from '../aem/connector.js';
import { assetTools } from './catalog/assets.js';
import { componentTools } from './catalog/components.js';
import { pageTools } from './catalog/pages.js';
import { searchTools } from './catalog/search.js';
import { disabledTool } from './catalog/tools.js';
import { workflowTools } from './catalog/workflow.js';
import type { CatalogTool } from './catalog/types.js';

export type { ToolRisk, CatalogTool } from './catalog/types.js';
export { runCatalogTool, errorResult } from './catalog/tools.js';

/**
 * Assemble the MCP tool catalog. Disabled tools stay quarantined so LLM clients
 * cannot rediscover unbounded JCR dumps, MSM rollout, or inbox completion.
 */
export function createCatalog(aem: AemConnector): CatalogTool[] {
  return [
    ...pageTools(aem),
    ...componentTools(aem),
    ...assetTools(aem),
    ...searchTools(aem),
    ...workflowTools(aem),
    disabledTool(
      'completeWorkflowStep',
      'Complete workflow step',
      'Disabled: AEM inbox completion requires work item IDs, not step names.'
    ),
    disabledTool(
      'replicateAndPublish',
      'MSM rollout',
      'Disabled: locale/MSM rollout is not a safe OOTB HTTP façade without site topology configuration.'
    ),
    disabledTool(
      'executeJCRQuery',
      'Execute JCR query',
      'Disabled: this was a misleading QueryBuilder wrapper, not JCR-SQL2. Use searchContent.'
    ),
    disabledTool(
      'getNodeContent',
      'Get node content',
      'Disabled: unbounded raw JCR dumps are not returned to LLM clients. Use getPageContent.'
    ),
    disabledTool(
      'undoChanges',
      'Undo changes',
      'Disabled: no verified compensating transaction exists.'
    ),
    disabledTool(
      'validateComponent',
      'Validate component',
      'Disabled: previous implementation only checked locale allowlists, not component dialogs.'
    ),
    disabledTool(
      'deleteVersion',
      'Delete version',
      'Disabled: version deletion is not exposed through a documented wcmcommand in this server.'
    ),
    disabledTool(
      'compareVersions',
      'Compare versions',
      'Disabled: no documented public compare servlet is used.'
    )
  ];
}
