/**
 * The handler table: one entry per method the manifest declares, by the method's name.
 *
 * A handler says what one method looks like and does the work; `register` adds the account selector, the doors, the
 * permission assertions and the answer checks. The provider is the only layer that talks to Metaview.
 */
import type { AccountProfile, AccountSignal, AccountStatus, DynamicAccountsManager } from "@we-the-rebel-alliance/plugin-contract/accounts"
import type { Owner } from "@we-the-rebel-alliance/plugin-contract/manifest"
import type { HandlerTable } from "@we-the-rebel-alliance/plugin-contract/register"
import type { AccountListEntry } from "../accounts.ts"
import { accountsAddHandler, accountsHandler, accountsRemoveHandler } from "./accounts.ts"
import {
  createCommitAiFieldHandler,
  createCommitApplicationReviewDecisionHandler,
  createCommitJobPostSuggestionHandler,
  createCommitNotesHandler,
  createCommitReportMessageHandler,
  createCommitScreenOutreachHandler,
  createCommitScreenPlanHandler,
  createCommitSnippetHandler,
  createCommitSourcingHandler,
  createPlanAiFieldHandler,
  createPlanApplicationReviewDecisionHandler,
  createPlanJobPostSuggestionHandler,
  createPlanNotesHandler,
  createPlanReportMessageHandler,
  createPlanScreenOutreachHandler,
  createPlanScreenPlanHandler,
  createPlanSnippetHandler,
  createPlanSourcingHandler,
} from "./actions.ts"
import { conversationsListHandler } from "./conversations-list.ts"
import { applicationReviewsListHandler, reportsListHandler, screensListHandler } from "./snapshots.ts"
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
  /** Live merged static and dynamic accounts reader, when dynamic accounts are wired. */
  readonly getAccounts?: (() => readonly AccountProfile[]) | undefined
  /** Runtime dynamic accounts manager backing `accounts_add` and `accounts_remove`. */
  readonly accountsManager?: Pick<DynamicAccountsManager, "add" | "remove" | "list"> | undefined
  /** Called whenever `status` refreshes account states (e.g. to gate quiet skills). */
  readonly onStatuses?: ((statuses: readonly AccountStatus[]) => void | Promise<void>) | undefined
  /** What registering the MCP servers or loading a skill could not do, for `status`. */
  readonly problems: readonly string[]
  readonly provider: Provider
  /** Optional non-secret connection details reader for `accounts_list`. */
  readonly accountDetails?: ((alias: string) => Promise<AccountListEntry>) | undefined
  /** Optional host MCP server state reader used when a fenced `status` session blocks `get_user_context`. */
  readonly serverState?: ((alias: string) => Promise<AccountSignal>) | undefined
  /** Optional credential-bound persisted owner fallback for `status` right after restart or in a fenced session. */
  readonly readPersistedOwner?: ((alias: string) => Promise<Owner | undefined>) | undefined
  /** The clock a page's `asOf` is stamped with; tests pass a fixed one. */
  readonly clock: () => number
}

/** Every method's handler. Pass-through MCP tools are the vendor server's and have no handler. */
export function handlersFor(runtime: HandlerRuntime): HandlerTable {
  const parts = { provider: runtime.provider }
  return {
    status: statusHandler(runtime),
    accounts_list: accountsHandler(runtime),
    accounts_add: accountsAddHandler(runtime),
    accounts_remove: accountsRemoveHandler(runtime),
    probe: probeHandler(runtime),
    events_list: eventsListHandler(runtime),
    conversations_list: conversationsListHandler(runtime),
    screens_list: screensListHandler(runtime),
    application_reviews_list: applicationReviewsListHandler(runtime),
    reports_list: reportsListHandler(runtime),
    plan_notes: createPlanNotesHandler(parts),
    commit_notes: createCommitNotesHandler(parts),
    plan_snippet: createPlanSnippetHandler(parts),
    commit_snippet: createCommitSnippetHandler(parts),
    plan_report_message: createPlanReportMessageHandler(parts),
    commit_report_message: createCommitReportMessageHandler(parts),
    plan_ai_field: createPlanAiFieldHandler(parts),
    commit_ai_field: createCommitAiFieldHandler(parts),
    plan_sourcing_search: createPlanSourcingHandler(parts),
    commit_sourcing_search: createCommitSourcingHandler(parts),
    plan_job_post_suggestion: createPlanJobPostSuggestionHandler(parts),
    commit_job_post_suggestion: createCommitJobPostSuggestionHandler(parts),
    plan_screen_plan: createPlanScreenPlanHandler(parts),
    commit_screen_plan: createCommitScreenPlanHandler(parts),
    plan_screen_outreach: createPlanScreenOutreachHandler(parts),
    commit_screen_outreach: createCommitScreenOutreachHandler(parts),
    plan_application_review_decision: createPlanApplicationReviewDecisionHandler(parts),
    commit_application_review_decision: createCommitApplicationReviewDecisionHandler(parts),
  }
}
