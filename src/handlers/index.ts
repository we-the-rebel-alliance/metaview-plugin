/**
 * The handler table: one entry per method the manifest declares, by the method's name.
 *
 * A handler says what one method looks like and does the work; `register` adds the account selector, the doors, the
 * permission assertions and the answer checks. The provider is the only layer that talks to Metaview.
 */
import type { AccountProfile } from "@we-the-rebel-alliance/plugin-contract/accounts"
import type { HandlerTable } from "@we-the-rebel-alliance/plugin-contract/register"
import type { AccountListEntry } from "../accounts.ts"
import { accountsHandler } from "./accounts.ts"
import {
  createCommitAiFieldHandler,
  createCommitJobPostSuggestionHandler,
  createCommitNotesHandler,
  createCommitReportMessageHandler,
  createCommitScreenPlanHandler,
  createCommitSnippetHandler,
  createCommitSourcingHandler,
  createPlanAiFieldHandler,
  createPlanJobPostSuggestionHandler,
  createPlanNotesHandler,
  createPlanReportMessageHandler,
  createPlanScreenPlanHandler,
  createPlanSnippetHandler,
  createPlanSourcingHandler,
} from "./actions.ts"
import { conversationsListHandler } from "./conversations-list.ts"
import { eventsListHandler } from "./events-list.ts"
import { probeHandler } from "./probe.ts"
import { statusHandler } from "./status.ts"
import type { Provider } from "../provider/client.ts"

/** The plugin state the handlers may read, built once in `setup`. */
export interface HandlerRuntime {
  /** The plugin's id, as the manifest names it. */
  readonly plugin: string
  /** The package version, which `status` reports. */
  readonly version: string
  /** The OpenCode release the plugin runs on. */
  readonly hostVersion: string
  /** The accounts the options declare, in their order. */
  readonly accounts: readonly AccountProfile[]
  /** What registering the MCP servers or loading a skill could not do, for `status`. */
  readonly problems: readonly string[]
  readonly provider: Provider
  /** Optional non-secret connection details reader for `accounts_list`. */
  readonly accountDetails?: ((alias: string) => Promise<AccountListEntry>) | undefined
  /** The clock a page's `asOf` is stamped with; tests pass a fixed one. */
  readonly clock: () => number
}

/** Every method's handler. Pass-through MCP tools are the vendor server's and have no handler. */
export function handlersFor(runtime: HandlerRuntime): HandlerTable {
  const parts = { provider: runtime.provider }
  return {
    status: statusHandler(runtime),
    accounts_list: accountsHandler(runtime),
    probe: probeHandler(runtime),
    events_list: eventsListHandler(runtime),
    conversations_list: conversationsListHandler(runtime),
    plan_notes: createPlanNotesHandler(),
    commit_notes: createCommitNotesHandler(parts),
    plan_snippet: createPlanSnippetHandler(),
    commit_snippet: createCommitSnippetHandler(parts),
    plan_report_message: createPlanReportMessageHandler(),
    commit_report_message: createCommitReportMessageHandler(parts),
    plan_ai_field: createPlanAiFieldHandler(),
    commit_ai_field: createCommitAiFieldHandler(parts),
    plan_sourcing_search: createPlanSourcingHandler(),
    commit_sourcing_search: createCommitSourcingHandler(parts),
    plan_job_post_suggestion: createPlanJobPostSuggestionHandler(),
    commit_job_post_suggestion: createCommitJobPostSuggestionHandler(parts),
    plan_screen_plan: createPlanScreenPlanHandler(),
    commit_screen_plan: createCommitScreenPlanHandler(parts),
  }
}
