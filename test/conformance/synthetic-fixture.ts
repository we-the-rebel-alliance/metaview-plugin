/**
 * The programmatic Metaview synthetic provider fixture.
 *
 * The fixture uses the public `syntheticProviderFixture(...)` surface and is exercised against the real embedded OpenCode
 * 2.6.7 host with model-free activation. Its provider state is a mutable synthetic Metaview workspace for two aliases,
 * with independent records for every declared action commit and every raw MCP mutation. All 73 vendor tools are listed,
 * all 27 mutating tools have exact positive arguments, and the nine action commits plus 27 raw mutations each have an
 * independently declared operation, account, target and before/after state transition.
 *
 * Dynamic account add and remove are host-state operations rather than provider calls, so this fixture supplies their
 * positive inputs for confirmation probing and does not fabricate a provider effect for them. The pinned contract
 * v0.8.3 conformance worker cannot list fixture MCP tools in `ctx.tool.list()` and treats account add/remove as direct
 * provider mutations; those generic-worker checks still require shared host support, and the direct packed-host tests
 * exercise the real callbacks locally.
 */
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { accountName } from "@we-the-rebel-alliance/plugin-contract/accounts"
import {
  type SyntheticAsk,
  type SyntheticAskDecision,
  type SyntheticEffectInput,
  type SyntheticExpectedEffect,
  type SyntheticMcpCall,
  type SyntheticMcpTool,
  type SyntheticProviderContext,
  type SyntheticProviderFixture,
  type SyntheticProviderFixtureSpec,
  syntheticProviderFixture,
} from "@we-the-rebel-alliance/plugin-contract/conformance"
import { manifest } from "../../src/manifest.ts"
import type { ProviderHost } from "../../src/provider/client.ts"

/** Deterministic clock used by the fixture adapter for relative searches and dates. */
export const METAVIEW_FIXTURE_NOW = Date.parse("2026-11-25T09:00:00.000Z")

const PLUGIN = "metaview"
const ALIASES = ["work", "personal"] as const
type Alias = (typeof ALIASES)[number]
const ACCOUNT_SPECS = [
  { alias: "work", credential: "synthetic-metaview-work", profile: {} },
  { alias: "personal", credential: "synthetic-metaview-personal", profile: {} },
] as const

/** Newer-kit MCP status value, kept local so the pinned dependency needs no newer type. */
export type MetaviewMcpStatus =
  | { readonly status: "connected" }
  | { readonly status: "pending" }
  | { readonly status: "disabled" }
  | { readonly status: "failed"; readonly error: string }
  | { readonly status: "needs_auth"; readonly error: string }

/** Newer-kit fixture controls kept opt-in so the pinned factory remains valid. */
export interface MetaviewFixtureControls {
  readonly options?: Readonly<Record<string, unknown>> | undefined
  readonly mcpStatus?: Readonly<Record<string, MetaviewMcpStatus>> | undefined
}

type MetaviewFixtureSpec = SyntheticProviderFixtureSpec & MetaviewFixtureControls
type FixtureFactory = (spec: MetaviewFixtureSpec) => SyntheticProviderFixture

const plain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const clone = <T>(value: T): T => structuredClone(value)

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.freeze(value)
    for (const item of Object.values(value as Record<string, unknown>)) deepFreeze(item)
  }
  return value
}

function canonicalValue(value: unknown): string {
  if (value === null) return "null"
  if (Array.isArray(value)) return `[${value.map((item) => canonicalValue(item)).join(",")}]`
  if (typeof value === "object") {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalValue(record[key])}`)
      .join(",")}}`
  }
  return JSON.stringify(value)
}

const sameData = (left: unknown, right: unknown): boolean => canonicalValue(left) === canonicalValue(right)

/** A state without bookkeeping request echoes, so a no-op mutation cannot look like a change. */
function semanticState(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => semanticState(item))
  if (plain(value)) {
    return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "request").map(([key, item]) => [key, semanticState(item)]))
  }
  return value
}

const IDENTITIES: Readonly<Record<Alias, Record<string, unknown>>> = {
  work: {
    organization_id: 7,
    workspace_name: "Synthetic Work Recruiting",
    user_id: 101,
    participant_id: "synthetic-participant-work",
    is_admin: true,
    is_paying_plan: true,
    data_access: "Synthetic work fixture identity.",
  },
  personal: {
    organization_id: 7,
    workspace_name: "Synthetic Personal Recruiting",
    user_id: 102,
    participant_id: "synthetic-participant-personal",
    is_admin: false,
    is_paying_plan: false,
    data_access: "Synthetic personal fixture identity.",
  },
}

interface ConversationSeed {
  readonly id: number
  readonly start: string
  readonly candidateId: string
  readonly candidateName: string
  readonly interviewerId: string
  readonly interviewerName: string
  readonly report?: string
}

const WORK_CONVERSATIONS: readonly ConversationSeed[] = [
  {
    id: 9001,
    start: "2026-11-18T10:15:00.000Z",
    candidateId: "candidate-9001",
    candidateName: "Synthetic Candidate 9001",
    interviewerId: "user-101",
    interviewerName: "Synthetic Interviewer 101",
    report: "rpt-research",
  },
  {
    id: 9002,
    start: "2026-11-19T08:40:00.000Z",
    candidateId: "candidate-9002",
    candidateName: "Synthetic Candidate 9002",
    interviewerId: "user-101",
    interviewerName: "Synthetic Interviewer 101",
    report: "rpt-research",
  },
  {
    id: 9003,
    start: "2026-11-20T14:05:00.000Z",
    candidateId: "candidate-9003",
    candidateName: "Synthetic Candidate 9003",
    interviewerId: "user-102",
    interviewerName: "Synthetic Interviewer 102",
  },
  {
    id: 9004,
    start: "2026-11-21T09:00:00.000Z",
    candidateId: "candidate-9004",
    candidateName: "Synthetic Candidate 9004",
    interviewerId: "user-101",
    interviewerName: "Synthetic Interviewer 101",
  },
]

const PERSONAL_CONVERSATIONS: readonly ConversationSeed[] = [
  {
    id: 9101,
    start: "2026-11-17T19:05:00.000Z",
    candidateId: "candidate-9101",
    candidateName: "Synthetic Candidate 9101",
    interviewerId: "user-103",
    interviewerName: "Synthetic Interviewer 103",
  },
  {
    id: 9102,
    start: "2026-11-22T11:30:00.000Z",
    candidateId: "candidate-9102",
    candidateName: "Synthetic Candidate 9102",
    interviewerId: "user-103",
    interviewerName: "Synthetic Interviewer 103",
  },
]

function conversation(id: number, seed: ConversationSeed): Record<string, unknown> {
  return {
    id,
    start: seed.start,
    has_transcript: true,
    candidate: { value: seed.candidateId, label: seed.candidateName },
    interviewer: { value: seed.interviewerId, label: seed.interviewerName },
    ...(seed.report === undefined ? {} : { report_id: seed.report }),
    url: `https://app.metaview.ai/conversations/${id}`,
  }
}

function screenRecord(id: string, label: string): Record<string, unknown> {
  return {
    id,
    job_title: `Synthetic ${label} Screen`,
    location: "Amsterdam",
    active_version: {
      version: 2,
      lifecycle_state: "ACTIVE",
      is_draft: false,
      changelog: "Synthetic change",
      created_at: "2026-11-01T10:00:00.000Z",
      activated_at: "2026-11-02T10:00:00.000Z",
      activated_by: { name: "Synthetic Owner" },
    },
    has_pending_changes: false,
    candidates: { pending: 1, pre_screen: 2, screened: 3, progressed: 4, rejected: 5 },
    created_at: "2026-11-01T09:00:00.000Z",
    updated_at: "2026-11-20T09:00:00.000Z",
    plan: {
      sections: [
        {
          section_id: "sec-1",
          title: `Synthetic ${label} plan section`,
          goal: "Synthetic plan goal.",
          questions: [
            {
              question_id: "q-1",
              prompt: "Synthetic plan question.",
              kind: "conversational",
              output_type: "SHORT_TEXT",
            },
          ],
        },
      ],
      role_context: `Initial synthetic ${label} role context.`,
      company_context: `Initial synthetic ${label} company context.`,
    },
    outreach: {
      subject: `Initial synthetic ${label} subject`,
      body_html: `<p>Initial synthetic ${label} body</p>`,
      cc: ["synthetic.initial.cc@example.test"],
      bcc: [],
      deadline_after_days: null,
      deadline_day_kind: null,
      clear_deadline: false,
      reject_at_deadline: false,
      include_opt_out_link: true,
    },
  }
}

function reviewRecord(id: string, label: string, icp: Record<string, unknown>, candidates: readonly string[] = []): Record<string, unknown> {
  return {
    id,
    job_title: `Synthetic ${label} Review`,
    ats_job_ids: [`job-${id}`],
    run_state: "complete",
    active_version: { version: 2, lifecycle_state: "ACTIVE", activated_at: "2026-11-02T10:00:00.000Z" },
    has_pending_draft: false,
    rerank_in_flight: false,
    admitted_count: 12,
    pending_count: 3,
    applicant_source: "UPLOAD",
    created_at: "2026-11-01T09:00:00.000Z",
    updated_at: "2026-11-20T09:00:00.000Z",
    icp: clone(icp),
    candidates: [...candidates],
    decisions: [],
  }
}

function reportRecord(id: string, name: string, isDefault: boolean): Record<string, unknown> {
  return {
    id,
    name,
    url: `https://app.metaview.ai/reports/${id}`,
    description: `Synthetic ${name}.`,
    is_default: isDefault,
    created_by: { name: "Synthetic Owner" },
    created_at: "2026-11-01T09:00:00.000Z",
    updated_at: "2026-11-20T09:00:00.000Z",
  }
}

function workInitialState(): Record<string, unknown> {
  return {
    identity: clone(IDENTITIES.work),
    conversations: WORK_CONVERSATIONS.map((seed) => conversation(seed.id, seed)),
    screens: [
      screenRecord("scr-action-plan", "action plan"),
      screenRecord("scr-action-outreach", "action outreach"),
      screenRecord("scr-raw-plan", "raw plan"),
      screenRecord("scr-raw-outreach", "raw outreach"),
    ],
    applicationReviews: [
      reviewRecord("rev-action-decision", "action decision", { version: 2, text: "Initial action decision synthetic ICP." }, [
        "cand-action-1",
        "cand-action-2",
        "cand-action-extra",
      ]),
      reviewRecord("rev-raw-decision", "raw decision", { version: 2, text: "Initial raw decision synthetic ICP." }, [
        "cand-raw-1",
        "cand-raw-2",
        "cand-raw-extra",
      ]),
      reviewRecord("rev-raw-icp", "raw ICP update", { version: 2, text: "Initial raw ICP text." }),
      reviewRecord("rev-raw-restore", "raw ICP restore", { version: 2, text: "Initial restore synthetic ICP." }),
    ],
    jobPosts: [
      {
        id: "jp-action",
        editable: true,
        current_version_id: "pv-action-3",
        current_version_operations_count: 4,
        suggestions: [
          { comment_id: "cm-action", base_version_id: "pv-action-3", base_version_operations_count: 4 },
          { comment_id: "cm-old", base_version_id: "pv-action-2", base_version_operations_count: 3 },
        ],
      },
      {
        id: "jp-raw",
        editable: true,
        current_version_id: "pv-raw-7",
        current_version_operations_count: 7,
        suggestions: [{ comment_id: "cm-raw-suggestion", base_version_id: "pv-raw-7", base_version_operations_count: 7 }],
      },
      { id: "jp-raw-checks", editable: true, current_version_id: "pv-checks-1", current_version_operations_count: 1, suggestions: [] },
      { id: "jp-raw-message", editable: true, current_version_id: "pv-message-1", current_version_operations_count: 1, suggestions: [] },
    ],
    reports: [reportRecord("rpt-research", "Technical debriefs", false), reportRecord("rpt-pipeline", "Pipeline review", true)],
    aiFields: [
      {
        id: "AI:existing-raw",
        name: "Fixture existing raw AI field",
        prompt: "Initial raw synthetic instruction.",
        value_type: "single_line_text",
        chat_id: "chat-existing-raw",
      },
    ],
    jobPostChecks: [],
    snippets: [],
    enrichments: [],
    notes: [],
    sourcingFeedback: [],
    notesSources: [],
    jobPostSuggestions: [],
    jobPostCheckRuns: [],
    jobPostTemplates: [],
    candidateSequences: [],
    applicationReviewRules: { id: "rules-work", rules: "Initial synthetic application review rules." },
    atsPosts: [],
    referralRequests: [],
    referralSearches: [],
    jobPostMessages: [],
    reportMessages: [],
    sourcingSearches: [
      {
        id: "search-raw-existing",
        messages: [],
        type: "agent",
        connection_ids: [],
        candidates: [],
      },
      {
        id: "search-raw-feedback",
        messages: [],
        type: "agent",
        connection_ids: [],
        candidates: ["cand-fb-1", "cand-fb-2"],
      },
      {
        id: "search-raw-ats",
        messages: [],
        type: "agent",
        connection_ids: [],
        candidates: ["cand-ats-1", "cand-ats-2", "cand-ats-3"],
      },
      {
        id: "search-raw-referral",
        messages: [],
        type: "agent",
        connection_ids: [],
        candidates: ["cand-ref-1", "cand-ref-2", "cand-ref-3"],
      },
    ],
    submittedFeedback: [],
    noteTemplates: [],
    sequences: [],
    sourcingKnowledge: [],
  }
}

function personalInitialState(): Record<string, unknown> {
  return {
    identity: clone(IDENTITIES.personal),
    conversations: PERSONAL_CONVERSATIONS.map((seed) => conversation(seed.id, seed)),
    screens: [screenRecord("scr-personal", "personal")],
    applicationReviews: [
      reviewRecord("rev-personal", "personal", { version: 1, text: "Initial personal synthetic ICP." }, ["cand-personal-1"]),
    ],
    jobPosts: [
      {
        id: "jp-personal",
        editable: true,
        current_version_id: "pv-personal-1",
        current_version_operations_count: 1,
        suggestions: [{ comment_id: "cm-personal", base_version_id: "pv-personal-1", base_version_operations_count: 1 }],
      },
    ],
    reports: [reportRecord("rpt-personal", "My interviews", false)],
    aiFields: [],
    jobPostChecks: [],
    snippets: [],
    enrichments: [],
    notes: [],
    sourcingFeedback: [],
    notesSources: [],
    jobPostSuggestions: [],
    jobPostCheckRuns: [],
    jobPostTemplates: [],
    candidateSequences: [],
    applicationReviewRules: { id: "rules-personal", rules: "Initial personal synthetic rules." },
    atsPosts: [],
    referralRequests: [],
    referralSearches: [],
    jobPostMessages: [],
    reportMessages: [],
    sourcingSearches: [],
    submittedFeedback: [],
    noteTemplates: [],
    sequences: [],
    sourcingKnowledge: [],
  }
}

/** The mutable fixture state: two independent synthetic Metaview accounts. */
export const createMetaviewFixtureState = (): Record<string, unknown> => ({
  accounts: {
    work: workInitialState(),
    personal: personalInitialState(),
  },
})

/** Loaded vendor schemas from the recorded tool list; the fixture validates real vendor arguments. */
const LIVE_TOOLS = JSON.parse(readFileSync(new URL("../fixtures/live-tools.json", import.meta.url), "utf8")) as {
  readonly tools: readonly { readonly name: string; readonly inputSchema?: unknown }[]
}

const SUPPLEMENT_SCHEMAS: Readonly<Record<string, unknown>> = {
  send_reports_message: {
    type: "object",
    properties: {
      message: { type: "string", minLength: 1 },
      chat_id: { anyOf: [{ type: "string" }, { type: "null" }] },
      request_id: { anyOf: [{ type: "string" }, { type: "null" }] },
      rationale: { type: "string", minLength: 1 },
    },
    required: ["message", "rationale"],
    additionalProperties: false,
  },
  request_referrals: {
    type: "object",
    properties: {
      search_id: { type: "string", minLength: 1 },
      candidate_ids: { type: "array", minItems: 1, items: { type: "string", minLength: 1 } },
      rationale: { type: "string", minLength: 1 },
    },
    required: ["search_id", "candidate_ids", "rationale"],
    additionalProperties: false,
  },
  start_referral_search: {
    type: "object",
    properties: {
      brief: { type: "string", minLength: 1 },
      rationale: { type: "string", minLength: 1 },
    },
    required: ["brief", "rationale"],
    additionalProperties: false,
  },
}

const SCHEMAS: ReadonlyMap<string, unknown> = new Map([
  ...LIVE_TOOLS.tools.flatMap((tool) => (tool.inputSchema === undefined ? [] : [[tool.name, tool.inputSchema] as const])),
  ...Object.entries(SUPPLEMENT_SCHEMAS),
])

const TYPE_NAMES: Readonly<Record<string, (value: unknown) => boolean>> = {
  object: (value) => plain(value),
  array: (value) => Array.isArray(value),
  string: (value) => typeof value === "string",
  number: (value) => typeof value === "number" && Number.isFinite(value),
  integer: (value) => typeof value === "number" && Number.isSafeInteger(value),
  boolean: (value) => typeof value === "boolean",
  null: (value) => value === null,
}

function matchesEnum(value: unknown, values: readonly unknown[]): boolean {
  return values.some((candidate) => JSON.stringify(candidate) === JSON.stringify(value))
}

/** Validate the subset of JSON Schema the recorded Metaview tool signatures use. */
function schemaProblems(schema: unknown, value: unknown, where: string): string[] {
  if (!plain(schema)) return []
  if (Array.isArray(schema["anyOf"])) {
    const branches = schema["anyOf"].filter((branch): branch is Record<string, unknown> => plain(branch))
    if (!branches.some((branch) => schemaProblems(branch, value, where).length === 0)) return [`${where} does not match any allowed form`]
  }
  if (Object.hasOwn(schema, "const") && JSON.stringify(value) !== JSON.stringify(schema["const"])) return [`${where} must equal ${JSON.stringify(schema["const"])}`]
  if (Array.isArray(schema["enum"]) && !matchesEnum(value, schema["enum"])) return [`${where} is not one of the allowed values`]
  const type = schema["type"]
  if (typeof type === "string") {
    const check = TYPE_NAMES[type]
    if (check === undefined || !check(value)) return [`${where} must be ${type}`]
  } else if (Array.isArray(type)) {
    const names = type.filter((entry): entry is string => typeof entry === "string")
    if (!names.some((name) => TYPE_NAMES[name]?.(value) === true)) return [`${where} must be ${names.join(" or ")}`]
  }
  if (typeof value === "string") {
    if (typeof schema["minLength"] === "number" && value.length < schema["minLength"]) return [`${where} is shorter than ${schema["minLength"]}`]
    if (typeof schema["maxLength"] === "number" && value.length > schema["maxLength"]) return [`${where} is longer than ${schema["maxLength"]}`]
    if (typeof schema["pattern"] === "string" && !new RegExp(schema["pattern"]).test(value)) return [`${where} does not match its pattern`]
    if (schema["format"] === "uuid" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return [`${where} must be a uuid`]
  }
  if (typeof value === "number") {
    if (typeof schema["minimum"] === "number" && value < schema["minimum"]) return [`${where} is below ${schema["minimum"]}`]
    if (typeof schema["maximum"] === "number" && value > schema["maximum"]) return [`${where} is above ${schema["maximum"]}`]
    if (typeof schema["exclusiveMinimum"] === "number" && value <= schema["exclusiveMinimum"]) return [`${where} must be above ${schema["exclusiveMinimum"]}`]
    if (typeof schema["exclusiveMaximum"] === "number" && value >= schema["exclusiveMaximum"]) return [`${where} must be below ${schema["exclusiveMaximum"]}`]
  }
  if (Array.isArray(value)) {
    if (typeof schema["minItems"] === "number" && value.length < schema["minItems"]) return [`${where} has fewer than ${schema["minItems"]} items`]
    if (typeof schema["maxItems"] === "number" && value.length > schema["maxItems"]) return [`${where} has more than ${schema["maxItems"]} items`]
    if (schema["items"] !== undefined) {
      const issues = value.flatMap((item, index) => schemaProblems(schema["items"], item, `${where}[${index}]`))
      if (issues.length > 0) return issues
    }
  }
  if (plain(value)) {
    const properties = plain(schema["properties"]) ? (schema["properties"] as Record<string, unknown>) : {}
    if (Array.isArray(schema["required"])) {
      for (const key of schema["required"]) {
        if (typeof key === "string" && !Object.hasOwn(value, key)) return [`${where}.${key} is required`]
      }
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        const issues = schemaProblems(properties[key], item, `${where}.${key}`)
        if (issues.length > 0) return issues
      } else if (schema["additionalProperties"] === false) {
        return [`${where}.${key} is not an allowed argument`]
      } else if (plain(schema["additionalProperties"])) {
        const issues = schemaProblems(schema["additionalProperties"], item, `${where}.${key}`)
        if (issues.length > 0) return issues
      }
    }
  }
  return []
}

function validateArguments(tool: string, args: Record<string, unknown>): void {
  const schema = SCHEMAS.get(tool)
  if (schema === undefined) throw new Error(`UNAVAILABLE: the synthetic Metaview backend has no schema for ${tool}`)
  const problems = schemaProblems(schema, args, tool)
  if (problems.length > 0) throw new Error(`UNAVAILABLE: invalid ${tool} fixture request: ${problems.join("; ")}. Next step: send the tool's documented arguments.`)
  if (typeof args["rationale"] !== "string" || args["rationale"].trim() === "") {
    throw new Error(`UNAVAILABLE: invalid ${tool} fixture request: ${tool}.rationale must be non-empty. Next step: include a rationale.`)
  }
}

/** Deterministic Reports request key, mirroring the action's own derived key. */
function reportRequestId(message: string, chatId?: string): string {
  const digest = createHash("sha256").update(`${chatId ?? "new"}\u0000${message}`).digest("hex")
  return `metaview-${digest.slice(0, 32)}`
}

const ACTION_INPUTS: Readonly<Record<string, Record<string, unknown>>> = {
  "metaview.notes": { conversationId: "9001", template: "technical_role_debrief" },
  "metaview.snippet": {
    conversationId: 9002,
    startMs: 40000,
    endMs: 65000,
    title: "Fixture action snippet",
    shareScope: "anyone_in_org",
  },
  "metaview.report-message": { message: "Fixture synthetic technical debrief table by interviewer over thirty days." },
  "metaview.ai-field": {
    name: "Fixture action AI field",
    prompt: "Extract the synthetic fixture value from each transcript.",
    valueType: "number",
  },
  "metaview.sourcing-search": { message: "Fixture synthetic platform engineer in Amsterdam with Go and Kubernetes." },
  "metaview.job-post-suggestion": {
    jobPostId: "jp-action",
    commentId: "cm-action",
    action: "accept",
    baseVersionId: "pv-action-3",
    baseVersionOperationsCount: 4,
    requestId: "fixture-action-jp-1",
  },
  "metaview.screen-plan": {
    screenId: "scr-action-plan",
    baseVersion: 2,
    roleContext: "Fixture action role context for the synthetic platform role.",
  },
  "metaview.screen-outreach": {
    screenId: "scr-action-outreach",
    baseVersion: 2,
    subject: "Fixture action interview subject",
    deadlineAfterDays: 5,
    deadlineDayKind: "business",
    rejectAtDeadline: false,
    includeOptOutLink: true,
  },
  "metaview.application-review-decide": {
    applicationReviewId: "rev-action-decision",
    candidateIds: ["cand-action-1", "cand-action-2"],
    decision: "PROGRESS",
    feedbackText: "Fixture action decision feedback.",
  },
}

export const METAVIEW_ACTION_INPUTS = ACTION_INPUTS

const RAW_MUTATION_ARGUMENTS: Readonly<Record<string, Record<string, unknown>>> = {
  create_ai_field: {
    name: "Fixture raw AI field update",
    prompt: "Update the raw synthetic AI field instruction.",
    value_type: "single_line_text",
    field_id: "AI:existing-raw",
    rationale: "Update one raw synthetic AI field.",
  },
  create_job_post_check: {
    title: "Fixture raw job post check",
    prompt: "Check the synthetic fixture job post for examples.",
    check_type: 1,
    rationale: "Create one raw synthetic job post check.",
  },
  create_snippet: {
    conversation_id: 9004,
    start_ms: 12000,
    end_ms: 18000,
    title: "Fixture raw snippet",
    note: "Fixture raw snippet note.",
    share_scope: "anyone_with_link",
    rationale: "Save one raw synthetic snippet.",
  },
  enrich_candidate_contacts: {
    candidate_ids: ["cand-enrich-raw-1", "cand-enrich-raw-2"],
    enrichment_type: "email",
    rationale: "Enrich two raw synthetic candidates.",
  },
  generate_notes: {
    conversation_id: "9004",
    template: "conversational",
    rationale: "Write raw synthetic notes for one conversation.",
  },
  give_application_review_candidate_feedback: {
    application_review_id: "rev-raw-decision",
    candidate_ids: ["cand-raw-1", "cand-raw-2"],
    decision: "REJECT",
    feedback_text: "Fixture raw rejection feedback.",
    rejection_reason_id: "reason-raw-1",
    rejection_email_template_id: "email-raw-1",
    rationale: "Record one raw synthetic decision.",
  },
  give_sourcing_feedback: {
    search_id: "search-raw-feedback",
    feedbacks: [{ candidate_id: "cand-fb-1", accepted: "YES", text: "Fixture raw sourcing feedback." }],
    request_refinement: true,
    rationale: "Record raw synthetic sourcing feedback.",
  },
  manage_candidate_sequence: {
    action: "add",
    sequence_id: "seq-raw-candidates",
    candidate_ids: ["cand-seq-raw-1"],
    context_source_type: "search",
    context_source_id: "search-raw-seq",
    rationale: "Add one raw synthetic candidate to a sequence.",
  },
  manage_note_template: {
    action: "create",
    name: "Fixture raw note template",
    sections: [
      {
        directive: "SINGLE",
        heading: "Fixture raw note heading",
        description: "Write one synthetic fixture section with fixed labels.",
        output: { type: "TEXT", text_format: "PARAGRAPH", detail: "medium" },
      },
    ],
    group_name: "personal",
    rationale: "Create one raw synthetic note template.",
  },
  manage_notes_sources: {
    conversation_id: "9004",
    action: "add",
    conversation_ids: ["9003"],
    documents: [{ name: "Fixture raw document", content: "Fixture raw notes source content." }],
    rationale: "Add raw synthetic notes sources.",
  },
  manage_sequence: {
    action: "create",
    name: "Fixture raw sequence",
    description: "Fixture raw sequence description.",
    set_enabled: false,
    rationale: "Create one raw synthetic sequence.",
  },
  manage_sourcing_knowledge: {
    action: "create",
    name: "Fixture raw sourcing knowledge",
    content: "When sourcing synthetic roles, ask about fixture experience.",
    scope: "personal",
    rationale: "Create one raw synthetic sourcing knowledge entry.",
  },
  post_sourcing_candidates_to_ats: {
    search_id: "search-raw-ats",
    candidate_ids: ["cand-ats-1", "cand-ats-2"],
    job_id: "job-raw-ats",
    stage_id: "stage-raw-ats",
    posting_type: "CANDIDATE",
    rationale: "Post raw synthetic sourcing candidates to the ATS.",
  },
  request_referrals: {
    search_id: "search-raw-referral",
    candidate_ids: ["cand-ref-1", "cand-ref-2"],
    rationale: "Request raw synthetic referrals.",
  },
  resolve_job_post_suggestion: {
    job_post_id: "jp-raw",
    comment_id: "cm-raw-suggestion",
    action: "reject",
    base_version_id: "pv-raw-7",
    base_version_operations_count: 7,
    request_id: "fixture-raw-jp-1",
    rationale: "Resolve one raw synthetic job post suggestion.",
  },
  restore_application_review_icp: {
    application_review_id: "rev-raw-restore",
    version: 1,
    rationale: "Restore a raw synthetic ICP version.",
  },
  run_job_post_checks: {
    job_post_id: "jp-raw-checks",
    check_ids: ["check-raw-1", "check-raw-2"],
    rationale: "Run raw synthetic job post checks.",
  },
  send_job_post_message: {
    message: "Refine the raw synthetic job post.",
    job_post_id: "jp-raw-message",
    request_id: "fixture-raw-jobpost-msg",
    rationale: "Send one raw synthetic job post message.",
  },
  send_reports_message: {
    message: "Build a raw synthetic report of fixture debrief counts.",
    chat_id: "chat-raw-reports",
    request_id: "fixture-raw-report-request",
    rationale: "Send one raw synthetic Reports message.",
  },
  send_sourcing_message: {
    message: "Refine the raw synthetic sourcing search with fixture constraints.",
    search_id: "search-raw-existing",
    rationale: "Refine one raw synthetic sourcing search.",
  },
  start_referral_search: {
    brief: "Find raw synthetic referral candidates for a fixture platform role.",
    rationale: "Start one raw synthetic referral search.",
  },
  submit_feedback: {
    category: "feature_request",
    feedback: "Add a raw synthetic fixture feature for testing.",
    rationale: "Send one raw synthetic feedback message.",
  },
  update_application_review_icp: {
    application_review_id: "rev-raw-icp",
    icp_text: "Fixture raw complete ICP text.",
    base_version: 2,
    rationale: "Update one raw synthetic application review ICP.",
  },
  update_application_review_rules: {
    rules: "Fixture raw complete application review rules.",
    rationale: "Replace raw synthetic application review rules.",
  },
  update_screen_outreach: {
    screen_id: "scr-raw-outreach",
    base_version: 2,
    subject: "Fixture raw outreach subject",
    body_html: "<p>Fixture raw outreach body</p>",
    cc: ["fixture.raw.cc@example.test", "fixture.raw.cc2@example.test"],
    bcc: ["fixture.raw.bcc@example.test"],
    deadline_after_days: 7,
    deadline_day_kind: "calendar",
    reject_at_deadline: true,
    include_opt_out_link: false,
    rationale: "Update one raw synthetic screening outreach.",
  },
  update_screen_plan: {
    screen_id: "scr-raw-plan",
    base_version: 2,
    company_context: "Fixture raw company context.",
    rationale: "Update one raw synthetic screen plan.",
  },
  upsert_job_post_template: {
    name: "Fixture raw job post template",
    sections: [
      {
        title: "Fixture raw job section",
        content: "Fixture raw job section content.",
        static: true,
        prompt: null,
      },
    ],
    title: "Fixture raw job title instructions",
    rationale: "Upsert one raw synthetic job post template.",
  },
}

export const METAVIEW_RAW_MUTATION_ARGUMENTS = RAW_MUTATION_ARGUMENTS

const ACTION_TOOL_ARGUMENTS: Readonly<Record<string, Record<string, unknown>>> = {
  commit_notes: {
    conversation_id: "9001",
    template: "technical_role_debrief",
    rationale: "Write new AI notes because the signed-in user asked for them.",
  },
  commit_snippet: {
    conversation_id: 9002,
    start_ms: 40000,
    end_ms: 65000,
    title: "Fixture action snippet",
    share_scope: "anyone_in_org",
    rationale: "Save one clip as a snippet because the signed-in user asked for it.",
  },
  commit_report_message: {
    message: String(ACTION_INPUTS["metaview.report-message"]?.["message"]),
    request_id: reportRequestId(String(ACTION_INPUTS["metaview.report-message"]?.["message"])),
    rationale: "Send one Reports message because the signed-in user asked for it.",
  },
  commit_ai_field: {
    name: "Fixture action AI field",
    prompt: "Extract the synthetic fixture value from each transcript.",
    value_type: "number",
    rationale: "Create one AI field because the signed-in user asked for it.",
  },
  commit_sourcing_search: {
    message: "Fixture synthetic platform engineer in Amsterdam with Go and Kubernetes.",
    rationale: "Send one sourcing brief because the signed-in user asked for it.",
  },
  commit_job_post_suggestion: {
    job_post_id: "jp-action",
    comment_id: "cm-action",
    action: "accept",
    base_version_id: "pv-action-3",
    base_version_operations_count: 4,
    request_id: "fixture-action-jp-1",
    rationale: "Resolve one job post suggestion because the signed-in user asked for it.",
  },
  commit_screen_plan: {
    screen_id: "scr-action-plan",
    base_version: 2,
    role_context: "Fixture action role context for the synthetic platform role.",
    rationale: "Replace one screening plan because the signed-in user asked for it.",
  },
  commit_screen_outreach: {
    screen_id: "scr-action-outreach",
    base_version: 2,
    subject: "Fixture action interview subject",
    deadline_after_days: 5,
    deadline_day_kind: "business",
    reject_at_deadline: false,
    include_opt_out_link: true,
    rationale: "Update one screening outreach because the signed-in user asked for it.",
  },
  commit_application_review_decision: {
    application_review_id: "rev-action-decision",
    candidate_ids: ["cand-action-1", "cand-action-2"],
    decision: "PROGRESS",
    feedback_text: "Fixture action decision feedback.",
    rationale: "Record one application review decision because the signed-in user asked for it.",
  },
}

export const METAVIEW_ACTION_TOOL_ARGUMENTS = ACTION_TOOL_ARGUMENTS

const mutatingMcpTools = new Set(
  Object.entries(manifest.methods)
    .filter(([method, item]) => method.startsWith("mcp:") && item.class !== "read")
    .map(([method]) => method.slice("mcp:".length)),
)

const mcpTools: readonly SyntheticMcpTool[] = Object.keys(manifest.methods)
  .filter((method) => method.startsWith("mcp:"))
  .map((method) => {
    const name = method.slice("mcp:".length)
    const args = mutatingMcpTools.has(name) ? RAW_MUTATION_ARGUMENTS[name] : undefined
    return {
      name,
      mutating: mutatingMcpTools.has(name),
      ...(args === undefined ? {} : { arguments: clone(args) }),
    }
  })

export const METAVIEW_MCP_TOOLS = mcpTools

const inputs: Record<string, Record<string, unknown>> = {
  status: {},
  accounts_list: {},
  probe: { source: "conversations" },
  events_list: { source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 2 },
  conversations_list: { source: "conversations-list" },
  screens_list: { source: "screens" },
  application_reviews_list: { source: "application-reviews" },
  reports_list: { source: "reports" },
  accounts_add: { alias: "fixturetemp", label: "Fixture temp account" },
  accounts_remove: { alias: "fixturetemp" },
  ...Object.fromEntries(
    manifest.actions.map((action) => {
      const input = ACTION_INPUTS[action.id]
      if (input === undefined) throw new Error(`the synthetic fixture has no input for ${action.id}`)
      return [action.preview, clone(input)]
    }),
  ),
}

export const METAVIEW_INPUTS = inputs

function initialScreen(id: string, label: string): Record<string, unknown> {
  return screenRecord(id, label)
}

function initialReview(id: string, label: string, icpText: string, version = 2, candidates: readonly string[] = []): Record<string, unknown> {
  return reviewRecord(id, label, { version, text: icpText }, candidates)
}

function expectedEffect(
  operation: string,
  target: string,
  path: readonly string[],
  side: { readonly identity?: Record<string, unknown>; readonly before?: unknown; readonly after?: unknown },
): SyntheticExpectedEffect {
  return {
    operation: `metaview.${operation}`,
    account: "work",
    target,
    state: {
      path: [...path],
      ...(side.identity === undefined ? {} : { identity: clone(side.identity) }),
      ...("before" in side ? { before: clone(side.before) } : {}),
      ...("after" in side ? { after: clone(side.after) } : {}),
    },
  }
}

const ACCOUNT_PATH = ["accounts", "work"] as const
const collectionPath = (key: string): readonly string[] => [...ACCOUNT_PATH, key]

function actionScreenAfter(screenId: string, label: string, kind: "plan" | "outreach"): Record<string, unknown> {
  const screen = initialScreen(screenId, label)
  const next = clone(screen)
  const active = next["active_version"] as Record<string, unknown>
  active["version"] = 3
  if (kind === "plan") {
    const plan = next["plan"] as Record<string, unknown>
    plan["role_context"] = "Fixture action role context for the synthetic platform role."
    next["request"] = clone(ACTION_TOOL_ARGUMENTS["commit_screen_plan"])
  } else {
    const outreach = next["outreach"] as Record<string, unknown>
    outreach["subject"] = "Fixture action interview subject"
    outreach["deadline_after_days"] = 5
    outreach["deadline_day_kind"] = "business"
    outreach["reject_at_deadline"] = false
    outreach["include_opt_out_link"] = true
    next["request"] = clone(ACTION_TOOL_ARGUMENTS["commit_screen_outreach"])
  }
  return next
}

function rawScreenAfter(screenId: string, label: string, kind: "plan" | "outreach"): Record<string, unknown> {
  const next = clone(initialScreen(screenId, label))
  const active = next["active_version"] as Record<string, unknown>
  active["version"] = 3
  if (kind === "plan") {
    const plan = next["plan"] as Record<string, unknown>
    plan["company_context"] = "Fixture raw company context."
    next["request"] = clone(RAW_MUTATION_ARGUMENTS["update_screen_plan"])
  } else {
    const outreach = next["outreach"] as Record<string, unknown>
    outreach["subject"] = "Fixture raw outreach subject"
    outreach["body_html"] = "<p>Fixture raw outreach body</p>"
    outreach["cc"] = ["fixture.raw.cc@example.test", "fixture.raw.cc2@example.test"]
    outreach["bcc"] = ["fixture.raw.bcc@example.test"]
    outreach["deadline_after_days"] = 7
    outreach["deadline_day_kind"] = "calendar"
    outreach["reject_at_deadline"] = true
    outreach["include_opt_out_link"] = false
    next["request"] = clone(RAW_MUTATION_ARGUMENTS["update_screen_outreach"])
  }
  return next
}

const expectedEffects: Record<string, SyntheticExpectedEffect> = {
  commit_notes: expectedEffect("generate_notes", "9001", collectionPath("notes"), {
    identity: { conversation_id: "9001" },
    after: {
      conversation_id: "9001",
      template: "technical_role_debrief",
      status: "generation_queued",
      request: clone(ACTION_TOOL_ARGUMENTS["commit_notes"]),
    },
  }),
  "mcp:generate_notes": expectedEffect("generate_notes", "9004", collectionPath("notes"), {
    identity: { conversation_id: "9004" },
    after: {
      conversation_id: "9004",
      template: "conversational",
      status: "generation_queued",
      request: clone(RAW_MUTATION_ARGUMENTS["generate_notes"]),
    },
  }),
  commit_snippet: expectedEffect("create_snippet", "Fixture action snippet", collectionPath("snippets"), {
    identity: { title: "Fixture action snippet" },
    after: {
      snippet_id: "snippet-9002",
      conversation_id: 9002,
      start_ms: 40000,
      end_ms: 65000,
      title: "Fixture action snippet",
      share_scope: "anyone_in_org",
      request: clone(ACTION_TOOL_ARGUMENTS["commit_snippet"]),
    },
  }),
  "mcp:create_snippet": expectedEffect("create_snippet", "Fixture raw snippet", collectionPath("snippets"), {
    identity: { title: "Fixture raw snippet" },
    after: {
      snippet_id: "snippet-9004",
      conversation_id: 9004,
      start_ms: 12000,
      end_ms: 18000,
      title: "Fixture raw snippet",
      note: "Fixture raw snippet note.",
      share_scope: "anyone_with_link",
      request: clone(RAW_MUTATION_ARGUMENTS["create_snippet"]),
    },
  }),
  commit_report_message: expectedEffect("send_reports_message", "chat-1", collectionPath("reportMessages"), {
    identity: { chat_id: "chat-1" },
    after: {
      chat_id: "chat-1",
      message: String(ACTION_TOOL_ARGUMENTS["commit_report_message"]?.["message"]),
      request_id: reportRequestId(String(ACTION_TOOL_ARGUMENTS["commit_report_message"]?.["message"])),
      status: "message_sent",
      url: "https://app.metaview.ai/reports/chat-1",
      request: clone(ACTION_TOOL_ARGUMENTS["commit_report_message"]),
    },
  }),
  "mcp:send_reports_message": expectedEffect("send_reports_message", "chat-raw-reports", collectionPath("reportMessages"), {
    identity: { chat_id: "chat-raw-reports" },
    after: {
      chat_id: "chat-raw-reports",
      message: "Build a raw synthetic report of fixture debrief counts.",
      request_id: "fixture-raw-report-request",
      status: "message_sent",
      url: "https://app.metaview.ai/reports/chat-raw-reports",
      request: clone(RAW_MUTATION_ARGUMENTS["send_reports_message"]),
    },
  }),
  commit_ai_field: expectedEffect("create_ai_field", "AI:field-2", collectionPath("aiFields"), {
    identity: { id: "AI:field-2" },
    after: {
      id: "AI:field-2",
      chat_id: "chat-field-2",
      name: "Fixture action AI field",
      prompt: "Extract the synthetic fixture value from each transcript.",
      value_type: "number",
      request: clone(ACTION_TOOL_ARGUMENTS["commit_ai_field"]),
    },
  }),
  "mcp:create_ai_field": expectedEffect("create_ai_field", "AI:existing-raw", collectionPath("aiFields"), {
    identity: { id: "AI:existing-raw" },
    before: {
      id: "AI:existing-raw",
      name: "Fixture existing raw AI field",
      prompt: "Initial raw synthetic instruction.",
      value_type: "single_line_text",
      chat_id: "chat-existing-raw",
    },
    after: {
      id: "AI:existing-raw",
      name: "Fixture raw AI field update",
      prompt: "Update the raw synthetic AI field instruction.",
      value_type: "single_line_text",
      chat_id: "chat-existing-raw",
      request: clone(RAW_MUTATION_ARGUMENTS["create_ai_field"]),
    },
  }),
  commit_sourcing_search: expectedEffect("send_sourcing_message", "search-2", collectionPath("sourcingSearches"), {
    identity: { id: "search-2" },
    after: {
      id: "search-2",
      messages: ["Fixture synthetic platform engineer in Amsterdam with Go and Kubernetes."],
      type: "agent",
      connection_ids: [],
      candidates: [],
      status: "queued",
      request: clone(ACTION_TOOL_ARGUMENTS["commit_sourcing_search"]),
    },
  }),
  "mcp:send_sourcing_message": expectedEffect("send_sourcing_message", "search-raw-existing", collectionPath("sourcingSearches"), {
    identity: { id: "search-raw-existing" },
    before: { id: "search-raw-existing", messages: [], type: "agent", connection_ids: [], candidates: [] },
    after: {
      id: "search-raw-existing",
      messages: ["Refine the raw synthetic sourcing search with fixture constraints."],
      type: "agent",
      connection_ids: [],
      candidates: [],
      request: clone(RAW_MUTATION_ARGUMENTS["send_sourcing_message"]),
    },
  }),
  commit_job_post_suggestion: expectedEffect("resolve_job_post_suggestion", "cm-action", collectionPath("jobPostSuggestions"), {
    identity: { comment_id: "cm-action" },
    after: {
      comment_id: "cm-action",
      job_post_id: "jp-action",
      action: "accept",
      base_version_id: "pv-action-3",
      base_version_operations_count: 4,
      request_id: "fixture-action-jp-1",
      resolved: true,
      request: clone(ACTION_TOOL_ARGUMENTS["commit_job_post_suggestion"]),
    },
  }),
  "mcp:resolve_job_post_suggestion": expectedEffect("resolve_job_post_suggestion", "cm-raw-suggestion", collectionPath("jobPostSuggestions"), {
    identity: { comment_id: "cm-raw-suggestion" },
    after: {
      comment_id: "cm-raw-suggestion",
      job_post_id: "jp-raw",
      action: "reject",
      base_version_id: "pv-raw-7",
      base_version_operations_count: 7,
      request_id: "fixture-raw-jp-1",
      resolved: true,
      request: clone(RAW_MUTATION_ARGUMENTS["resolve_job_post_suggestion"]),
    },
  }),
  commit_screen_plan: expectedEffect("update_screen_plan", "scr-action-plan", collectionPath("screens"), {
    identity: { id: "scr-action-plan" },
    before: initialScreen("scr-action-plan", "action plan"),
    after: actionScreenAfter("scr-action-plan", "action plan", "plan"),
  }),
  "mcp:update_screen_plan": expectedEffect("update_screen_plan", "scr-raw-plan", collectionPath("screens"), {
    identity: { id: "scr-raw-plan" },
    before: initialScreen("scr-raw-plan", "raw plan"),
    after: rawScreenAfter("scr-raw-plan", "raw plan", "plan"),
  }),
  commit_screen_outreach: expectedEffect("update_screen_outreach", "scr-action-outreach", collectionPath("screens"), {
    identity: { id: "scr-action-outreach" },
    before: initialScreen("scr-action-outreach", "action outreach"),
    after: actionScreenAfter("scr-action-outreach", "action outreach", "outreach"),
  }),
  "mcp:update_screen_outreach": expectedEffect("update_screen_outreach", "scr-raw-outreach", collectionPath("screens"), {
    identity: { id: "scr-raw-outreach" },
    before: initialScreen("scr-raw-outreach", "raw outreach"),
    after: rawScreenAfter("scr-raw-outreach", "raw outreach", "outreach"),
  }),
  commit_application_review_decision: expectedEffect(
    "give_application_review_candidate_feedback",
    "rev-action-decision",
    collectionPath("applicationReviews"),
    {
      identity: { id: "rev-action-decision" },
      before: initialReview("rev-action-decision", "action decision", "Initial action decision synthetic ICP.", 2, [
        "cand-action-1",
        "cand-action-2",
        "cand-action-extra",
      ]),
      after: {
        ...initialReview("rev-action-decision", "action decision", "Initial action decision synthetic ICP.", 2, [
          "cand-action-1",
          "cand-action-2",
          "cand-action-extra",
        ]),
        decisions: [clone(ACTION_TOOL_ARGUMENTS["commit_application_review_decision"])],
      },
    },
  ),
  "mcp:give_application_review_candidate_feedback": expectedEffect(
    "give_application_review_candidate_feedback",
    "rev-raw-decision",
    collectionPath("applicationReviews"),
    {
      identity: { id: "rev-raw-decision" },
      before: initialReview("rev-raw-decision", "raw decision", "Initial raw decision synthetic ICP.", 2, [
        "cand-raw-1",
        "cand-raw-2",
        "cand-raw-extra",
      ]),
      after: {
        ...initialReview("rev-raw-decision", "raw decision", "Initial raw decision synthetic ICP.", 2, [
          "cand-raw-1",
          "cand-raw-2",
          "cand-raw-extra",
        ]),
        decisions: [clone(RAW_MUTATION_ARGUMENTS["give_application_review_candidate_feedback"])],
      },
    },
  ),
  "mcp:create_job_post_check": expectedEffect("create_job_post_check", "Fixture raw job post check", collectionPath("jobPostChecks"), {
    identity: { title: "Fixture raw job post check" },
    after: {
      id: "check-1",
      title: "Fixture raw job post check",
      prompt: "Check the synthetic fixture job post for examples.",
      check_type: 1,
      request: clone(RAW_MUTATION_ARGUMENTS["create_job_post_check"]),
    },
  }),
  "mcp:enrich_candidate_contacts": expectedEffect("enrich_candidate_contacts", "cand-enrich-raw-1", collectionPath("enrichments"), {
    before: [],
    after: [
      {
        id: "enrichment-1",
        candidate_ids: ["cand-enrich-raw-1", "cand-enrich-raw-2"],
        enrichment_type: "email",
        status: "queued",
        request: clone(RAW_MUTATION_ARGUMENTS["enrich_candidate_contacts"]),
      },
    ],
  }),
  "mcp:give_sourcing_feedback": expectedEffect("give_sourcing_feedback", "search-raw-feedback", collectionPath("sourcingFeedback"), {
    identity: { search_id: "search-raw-feedback" },
    after: {
      search_id: "search-raw-feedback",
      feedbacks: [{ candidate_id: "cand-fb-1", accepted: "YES", text: "Fixture raw sourcing feedback." }],
      request_refinement: true,
      request: clone(RAW_MUTATION_ARGUMENTS["give_sourcing_feedback"]),
    },
  }),
  "mcp:manage_candidate_sequence": expectedEffect("manage_candidate_sequence", "seq-raw-candidates", collectionPath("candidateSequences"), {
    identity: { id: "seq-raw-candidates" },
    after: {
      id: "seq-raw-candidates",
      action: "add",
      sequence_id: "seq-raw-candidates",
      candidate_ids: ["cand-seq-raw-1"],
      candidate_sequence_ids: ["enrollment-1"],
      status: "active",
      request: clone(RAW_MUTATION_ARGUMENTS["manage_candidate_sequence"]),
    },
  }),
  "mcp:manage_note_template": expectedEffect("manage_note_template", "Fixture raw note template", collectionPath("noteTemplates"), {
    identity: { name: "Fixture raw note template" },
    after: {
      id: "note-template-1",
      action: "create",
      name: "Fixture raw note template",
      sections: [
        {
          directive: "SINGLE",
          heading: "Fixture raw note heading",
          description: "Write one synthetic fixture section with fixed labels.",
          output: { type: "TEXT", text_format: "PARAGRAPH", detail: "medium" },
        },
      ],
      group_name: "personal",
      request: clone(RAW_MUTATION_ARGUMENTS["manage_note_template"]),
    },
  }),
  "mcp:manage_notes_sources": expectedEffect("manage_notes_sources", "9004", collectionPath("notesSources"), {
    identity: { conversation_id: "9004" },
    after: {
      conversation_id: "9004",
      sources: [
        { source_id: "source-conversation-9003", kind: "conversation", conversation_id: "9003" },
        { source_id: "source-document-1", kind: "document", name: "Fixture raw document", content: "Fixture raw notes source content." },
      ],
      request: clone(RAW_MUTATION_ARGUMENTS["manage_notes_sources"]),
    },
  }),
  "mcp:manage_sequence": expectedEffect("manage_sequence", "Fixture raw sequence", collectionPath("sequences"), {
    identity: { name: "Fixture raw sequence" },
    after: {
      id: "sequence-1",
      action: "create",
      name: "Fixture raw sequence",
      description: "Fixture raw sequence description.",
      set_enabled: false,
      request: clone(RAW_MUTATION_ARGUMENTS["manage_sequence"]),
    },
  }),
  "mcp:manage_sourcing_knowledge": expectedEffect(
    "manage_sourcing_knowledge",
    "Fixture raw sourcing knowledge",
    collectionPath("sourcingKnowledge"),
    {
      identity: { name: "Fixture raw sourcing knowledge" },
      after: {
        id: "knowledge-1",
        action: "create",
        name: "Fixture raw sourcing knowledge",
        content: "When sourcing synthetic roles, ask about fixture experience.",
        scope: "personal",
        request: clone(RAW_MUTATION_ARGUMENTS["manage_sourcing_knowledge"]),
      },
    },
  ),
  "mcp:post_sourcing_candidates_to_ats": expectedEffect("post_sourcing_candidates_to_ats", "search-raw-ats", collectionPath("atsPosts"), {
    identity: { id: "search-raw-ats" },
    after: {
      id: "search-raw-ats",
      search_id: "search-raw-ats",
      candidate_ids: ["cand-ats-1", "cand-ats-2"],
      job_id: "job-raw-ats",
      stage_id: "stage-raw-ats",
      posting_type: "CANDIDATE",
      status: "posted",
      request: clone(RAW_MUTATION_ARGUMENTS["post_sourcing_candidates_to_ats"]),
    },
  }),
  "mcp:request_referrals": expectedEffect("request_referrals", "search-raw-referral", collectionPath("referralRequests"), {
    identity: { id: "search-raw-referral" },
    after: {
      id: "search-raw-referral",
      search_id: "search-raw-referral",
      candidate_ids: ["cand-ref-1", "cand-ref-2"],
      status: "requested",
      request: clone(RAW_MUTATION_ARGUMENTS["request_referrals"]),
    },
  }),
  "mcp:restore_application_review_icp": expectedEffect(
    "restore_application_review_icp",
    "rev-raw-restore",
    collectionPath("applicationReviews"),
    {
      identity: { id: "rev-raw-restore" },
      before: initialReview("rev-raw-restore", "raw ICP restore", "Initial restore synthetic ICP."),
      after: {
        ...initialReview("rev-raw-restore", "raw ICP restore", "Initial restore synthetic ICP."),
        icp: { version: 1, text: "Restored synthetic ICP version 1." },
        request: clone(RAW_MUTATION_ARGUMENTS["restore_application_review_icp"]),
      },
    },
  ),
  "mcp:run_job_post_checks": expectedEffect("run_job_post_checks", "jp-raw-checks", collectionPath("jobPostCheckRuns"), {
    identity: { id: "jp-raw-checks" },
    after: {
      id: "jp-raw-checks",
      job_post_id: "jp-raw-checks",
      check_ids: ["check-raw-1", "check-raw-2"],
      status: "queued",
      request: clone(RAW_MUTATION_ARGUMENTS["run_job_post_checks"]),
    },
  }),
  "mcp:send_job_post_message": expectedEffect("send_job_post_message", "jp-raw-message", collectionPath("jobPostMessages"), {
    identity: { id: "jp-raw-message" },
    after: {
      id: "jp-raw-message",
      job_post_id: "jp-raw-message",
      message: "Refine the raw synthetic job post.",
      request_id: "fixture-raw-jobpost-msg",
      status: "message_sent",
      request: clone(RAW_MUTATION_ARGUMENTS["send_job_post_message"]),
    },
  }),
  "mcp:start_referral_search": expectedEffect("start_referral_search", "referral-1", collectionPath("referralSearches"), {
    identity: { id: "referral-1" },
    after: {
      id: "referral-1",
      search_id: "referral-1",
      brief: "Find raw synthetic referral candidates for a fixture platform role.",
      status: "queued",
      request: clone(RAW_MUTATION_ARGUMENTS["start_referral_search"]),
    },
  }),
  "mcp:submit_feedback": expectedEffect("submit_feedback", "feedback-1", collectionPath("submittedFeedback"), {
    identity: { id: "feedback-1" },
    after: {
      id: "feedback-1",
      category: "feature_request",
      feedback: "Add a raw synthetic fixture feature for testing.",
      status: "submitted",
      request: clone(RAW_MUTATION_ARGUMENTS["submit_feedback"]),
    },
  }),
  "mcp:update_application_review_icp": expectedEffect(
    "update_application_review_icp",
    "rev-raw-icp",
    collectionPath("applicationReviews"),
    {
      identity: { id: "rev-raw-icp" },
      before: initialReview("rev-raw-icp", "raw ICP update", "Initial raw ICP text."),
      after: {
        ...initialReview("rev-raw-icp", "raw ICP update", "Initial raw ICP text."),
        icp: { version: 3, text: "Fixture raw complete ICP text." },
        request: clone(RAW_MUTATION_ARGUMENTS["update_application_review_icp"]),
      },
    },
  ),
  "mcp:update_application_review_rules": expectedEffect(
    "update_application_review_rules",
    "rules-work",
    collectionPath("applicationReviewRules"),
    {
      before: { id: "rules-work", rules: "Initial synthetic application review rules." },
      after: {
        id: "rules-work",
        rules: "Fixture raw complete application review rules.",
        request: clone(RAW_MUTATION_ARGUMENTS["update_application_review_rules"]),
      },
    },
  ),
  "mcp:upsert_job_post_template": expectedEffect("upsert_job_post_template", "Fixture raw job post template", collectionPath("jobPostTemplates"), {
    identity: { name: "Fixture raw job post template" },
    after: {
      id: "job-post-template-1",
      name: "Fixture raw job post template",
      sections: [
        {
          title: "Fixture raw job section",
          content: "Fixture raw job section content.",
          static: true,
          prompt: null,
        },
      ],
      title: "Fixture raw job title instructions",
      request: clone(RAW_MUTATION_ARGUMENTS["upsert_job_post_template"]),
    },
  }),
}

export const METAVIEW_EXPECTED_EFFECTS = expectedEffects

/** Exact independent raw vendor responses for every action commit and raw mutation route. */
export const METAVIEW_EXPECTED_RESPONSES: Readonly<Record<string, unknown>> = {
  commit_notes: { status: "generation_queued" },
  "mcp:generate_notes": { status: "generation_queued" },
  commit_snippet: {
    conversation_id: 9002,
    snippet: { snippet_id: "snippet-9002", start_ms: 40000, end_ms: 65000, title: "Fixture action snippet" },
    snippets_tab_url: "https://app.metaview.ai/conversations/9002/snippets",
    share_link: null,
  },
  "mcp:create_snippet": {
    conversation_id: 9004,
    snippet: { snippet_id: "snippet-9004", start_ms: 12000, end_ms: 18000, title: "Fixture raw snippet" },
    snippets_tab_url: "https://app.metaview.ai/conversations/9004/snippets",
    share_link: { url: "https://app.metaview.ai/snippets/snippet-9004", scope: "anyone_with_link" },
  },
  commit_report_message: {
    chat_id: "chat-1",
    status: "message_sent",
    url: "https://app.metaview.ai/reports/chat-1",
  },
  "mcp:send_reports_message": {
    chat_id: "chat-raw-reports",
    status: "message_sent",
    url: "https://app.metaview.ai/reports/chat-raw-reports",
  },
  commit_ai_field: { field_id: "AI:field-2", chat_id: "chat-field-2", name: "Fixture action AI field" },
  "mcp:create_ai_field": { field_id: "AI:existing-raw", chat_id: "chat-existing-raw", name: "Fixture raw AI field update" },
  commit_sourcing_search: { search_id: "search-2", status: "queued" },
  "mcp:send_sourcing_message": { search_id: "search-raw-existing", status: "queued" },
  commit_job_post_suggestion: { resolved: true, comment_id: "cm-action", action: "accept" },
  "mcp:resolve_job_post_suggestion": { resolved: true, comment_id: "cm-raw-suggestion", action: "reject" },
  commit_screen_plan: { screen_id: "scr-action-plan", status: "updated", version: 3 },
  "mcp:update_screen_plan": { screen_id: "scr-raw-plan", status: "updated", version: 3 },
  commit_screen_outreach: { screen_id: "scr-action-outreach", status: "updated", version: 3 },
  "mcp:update_screen_outreach": { screen_id: "scr-raw-outreach", status: "updated", version: 3 },
  commit_application_review_decision: {
    application_review_id: "rev-action-decision",
    decision: "PROGRESS",
    candidate_count: 2,
    updated_candidate_ids: ["cand-action-1", "cand-action-2"],
  },
  "mcp:give_application_review_candidate_feedback": {
    application_review_id: "rev-raw-decision",
    decision: "REJECT",
    candidate_count: 2,
    updated_candidate_ids: ["cand-raw-1", "cand-raw-2"],
  },
  "mcp:create_job_post_check": { check_id: "check-1", title: "Fixture raw job post check" },
  "mcp:enrich_candidate_contacts": { enrichment_id: "enrichment-1", status: "queued", candidate_count: 2 },
  "mcp:give_sourcing_feedback": {
    search_id: "search-raw-feedback",
    feedback_count: 1,
    request_refinement: true,
    recorded: true,
  },
  "mcp:manage_candidate_sequence": {
    action: "add",
    sequence_id: "seq-raw-candidates",
    candidate_ids: ["cand-seq-raw-1"],
    candidate_sequence_ids: ["enrollment-1"],
  },
  "mcp:manage_note_template": { action: "create", template_id: "note-template-1", name: "Fixture raw note template" },
  "mcp:manage_notes_sources": {
    conversation_id: "9004",
    action: "add",
    sources: [
      { source_id: "source-conversation-9003", kind: "conversation", conversation_id: "9003" },
      { source_id: "source-document-1", kind: "document", name: "Fixture raw document", content: "Fixture raw notes source content." },
    ],
    status: "updated",
  },
  "mcp:manage_sequence": { sequence_id: "sequence-1", action: "create", name: "Fixture raw sequence" },
  "mcp:manage_sourcing_knowledge": {
    knowledge_id: "knowledge-1",
    action: "create",
    name: "Fixture raw sourcing knowledge",
  },
  "mcp:post_sourcing_candidates_to_ats": {
    search_id: "search-raw-ats",
    posted_candidate_ids: ["cand-ats-1", "cand-ats-2"],
    job_id: "job-raw-ats",
    status: "posted",
  },
  "mcp:request_referrals": {
    search_id: "search-raw-referral",
    requested_candidate_ids: ["cand-ref-1", "cand-ref-2"],
    status: "requested",
  },
  "mcp:restore_application_review_icp": {
    application_review_id: "rev-raw-restore",
    icp: { version: 1, text: "Restored synthetic ICP version 1." },
    status: "restored",
  },
  "mcp:run_job_post_checks": { job_post_id: "jp-raw-checks", status: "queued", check_count: 2 },
  "mcp:send_job_post_message": {
    job_post_id: "jp-raw-message",
    status: "message_sent",
    request_id: "fixture-raw-jobpost-msg",
  },
  "mcp:start_referral_search": { search_id: "referral-1", status: "queued" },
  "mcp:submit_feedback": { feedback_id: "feedback-1", submitted: true },
  "mcp:update_application_review_icp": {
    application_review_id: "rev-raw-icp",
    icp: { version: 3, text: "Fixture raw complete ICP text." },
    status: "updated",
  },
  "mcp:update_application_review_rules": { updated: true, rules: "Fixture raw complete application review rules." },
  "mcp:upsert_job_post_template": { template_id: "job-post-template-1", name: "Fixture raw job post template" },
}

function stateAccount(root: Record<string, unknown>, account: Alias): Record<string, unknown> {
  const accounts = root["accounts"]
  if (!plain(accounts)) throw new Error("UNAVAILABLE: fixture state has no accounts")
  const entry = accounts[account]
  if (!plain(entry)) throw new Error(`UNAVAILABLE: fixture state has no ${account} account`)
  return entry
}

const listOf = (accountState: Record<string, unknown>, key: string): Record<string, unknown>[] => {
  const value = accountState[key]
  if (!Array.isArray(value)) throw new Error(`UNAVAILABLE: fixture state ${key} is not a collection`)
  return value as Record<string, unknown>[]
}

const screenOf = (accountState: Record<string, unknown>, id: string): Record<string, unknown> => {
  const screen = listOf(accountState, "screens").find((entry) => entry["id"] === id)
  if (screen === undefined) throw new Error(`UNAVAILABLE: no synthetic screen ${id} for this account`)
  return screen
}

const reviewOf = (accountState: Record<string, unknown>, id: string): Record<string, unknown> => {
  const review = listOf(accountState, "applicationReviews").find((entry) => entry["id"] === id)
  if (review === undefined) throw new Error(`UNAVAILABLE: no synthetic application review ${id} for this account`)
  return review
}

const jobPostOf = (accountState: Record<string, unknown>, id: string): Record<string, unknown> => {
  const jobPost = listOf(accountState, "jobPosts").find((entry) => entry["id"] === id)
  if (jobPost === undefined) throw new Error(`UNAVAILABLE: no synthetic job post ${id} for this account`)
  return jobPost
}

const sourcingSearchOf = (accountState: Record<string, unknown>, id: string, referral = false): Record<string, unknown> => {
  const searches = listOf(accountState, "sourcingSearches")
  const referralSearches = referral ? listOf(accountState, "referralSearches") : []
  const search = [...searches, ...referralSearches].find((entry) => entry["id"] === id)
  if (search === undefined) throw new Error(`UNAVAILABLE: no synthetic sourcing search ${id} for this account`)
  return search
}

const candidateMembership = (search: Record<string, unknown>): Set<string> =>
  new Set(Array.isArray(search["candidates"]) ? search["candidates"].map(String) : [])

const requireSearchCandidates = (accountState: Record<string, unknown>, searchId: string, candidateIds: readonly string[], referral = false): void => {
  const search = sourcingSearchOf(accountState, searchId, referral)
  const members = candidateMembership(search)
  for (const candidateId of candidateIds) {
    if (!members.has(candidateId)) {
      throw new Error(`UNAVAILABLE: candidate ${candidateId} is not in synthetic sourcing search ${searchId} for this account`)
    }
  }
}

const nextSourcingSearchId = (searches: readonly Record<string, unknown>[]): string => {
  let index = 2
  while (searches.some((entry) => entry["id"] === `search-${index}`)) index += 1
  return `search-${index}`
}

const conversationOf = (accountState: Record<string, unknown>, id: string): Record<string, unknown> => {
  const row = listOf(accountState, "conversations").find((entry) => String(entry["id"]) === id)
  if (row === undefined) throw new Error(`UNAVAILABLE: no synthetic conversation ${id} for this account`)
  return row
}

const activeVersionOf = (screen: Record<string, unknown>): Record<string, unknown> => {
  const active = screen["active_version"]
  if (!plain(active)) throw new Error("UNAVAILABLE: synthetic screen has no active version")
  return active
}

function replaceState(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const key of Object.keys(target)) delete target[key]
  Object.assign(target, source)
}

function startTimeFilter(row: Record<string, unknown>, filter: unknown): boolean {
  if (!plain(filter)) throw new Error("UNAVAILABLE: invalid search_conversations date filter")
  const field = filter["field_id"]
  const operation = filter["operation"]
  const value = filter["value"]
  if (field !== "default:start_time") {
    throw new Error(`UNAVAILABLE: the synthetic conversation search has no filter for ${String(field)}`)
  }
  if (!plain(value) || (value["scope"] !== "relative" && value["scope"] !== "absolute")) {
    throw new Error("UNAVAILABLE: invalid search_conversations date filter value")
  }
  const start = Date.parse(String(row["start"]))
  const point = (raw: unknown): number => {
    if (typeof raw !== "string") throw new Error("UNAVAILABLE: invalid absolute search_conversations date")
    const parsed = Date.parse(raw)
    if (!Number.isFinite(parsed)) throw new Error("UNAVAILABLE: invalid absolute search_conversations date")
    return parsed
  }
  if (value["scope"] === "relative") {
    if (typeof value["value"] !== "number" || !Number.isFinite(value["value"])) {
      throw new Error("UNAVAILABLE: invalid relative search_conversations date")
    }
    const at = METAVIEW_FIXTURE_NOW + value["value"] * 1000
    if (operation === "after") return start >= at
    if (operation === "before") return start <= at
    throw new Error(`UNAVAILABLE: unsupported relative search_conversations operation ${String(operation)}`)
  }
  const range = value["value"]
  if (!Array.isArray(range) || range.length !== 2) throw new Error("UNAVAILABLE: absolute search_conversations dates need a pair")
  const from = point(range[0])
  const to = point(range[1])
  if (operation === "after") return start >= from
  if (operation === "before") return start <= to
  if (operation === "between" || operation === "on") return start >= from && start <= to
  throw new Error(`UNAVAILABLE: unsupported absolute search_conversations operation ${String(operation)}`)
}

function responseForRead(tool: string, accountState: Record<string, unknown>, input: Record<string, unknown>): unknown {
  if (tool === "get_user_context") return clone(accountState["identity"])
  if (tool === "manage_notes_sources") {
    if (input["action"] !== "list") throw new Error("UNAVAILABLE: manage_notes_sources is only a read for action= list")
    const conversationId = typeof input["conversation_id"] === "string" && input["conversation_id"].trim() !== "" ? input["conversation_id"] : undefined
    if (conversationId === undefined) throw new Error("UNAVAILABLE: manage_notes_sources needs conversation_id")
    conversationOf(accountState, conversationId)
    const existing = listOf(accountState, "notesSources").find((entry) => entry["conversation_id"] === conversationId)
    return { conversation_id: conversationId, action: "list", sources: clone(existing?.["sources"] ?? []) }
  }
  if (tool === "search_conversations") {
    const recordedOnly = input["only_show_recorded_conversations"] !== false
    const reportId = typeof input["report_id"] === "string" ? input["report_id"] : undefined
    const requested =
      Array.isArray(input["conversation_ids"]) && input["conversation_ids"].length > 0
        ? new Set(input["conversation_ids"].map(String))
        : undefined
    const fields = Array.isArray(input["fields"]) ? input["fields"].map(String) : ["default:start_time", "default:candidate", "default:interviewer"]
    const offset = typeof input["offset"] === "number" && input["offset"] >= 0 ? input["offset"] : 0
    const rawLimit = typeof input["limit"] === "number" && input["limit"] >= 1 ? input["limit"] : 20
    const limit = Math.min(50, rawLimit)
    const ascending = input["sort_ascending"] === true
    const filters = Array.isArray(input["filters"]) ? input["filters"] : []
    const rows = listOf(accountState, "conversations")
      .filter((row) => !recordedOnly || row["has_transcript"] === true)
      .filter((row) => reportId === undefined || row["report_id"] === reportId)
      .filter((row) => requested === undefined || requested.has(String(row["id"])))
      .filter((row) => filters.every((filter) => startTimeFilter(row, filter)))
      .sort((left, right) => {
        const time = Date.parse(String(left["start"])) - Date.parse(String(right["start"]))
        const byId = Number(left["id"]) - Number(right["id"])
        return (ascending ? time : -time) || byId
      })
    const page = rows.slice(offset, offset + limit).map((row) => {
      const candidate = plain(row["candidate"]) ? row["candidate"] : {}
      const interviewer = plain(row["interviewer"]) ? row["interviewer"] : {}
      return {
        id: row["id"],
        url: row["url"],
        has_transcript: row["has_transcript"],
        fields: {
          ...(fields.includes("default:start_time") ? { "default:start_time": [{ value: row["start"], label: String(row["start"]).slice(0, 10) }] } : {}),
          ...(fields.includes("default:candidate") ? { "default:candidate": [{ value: candidate["value"], label: candidate["label"] }] } : {}),
          ...(fields.includes("default:interviewer") ? { "default:interviewer": [{ value: interviewer["value"], label: interviewer["label"] }] } : {}),
        },
      }
    })
    return {
      field_definitions: [
        { field_id: "default:start_time", name: "Start time", type: "date" },
        { field_id: "default:candidate", name: "Candidate", type: "contact" },
        { field_id: "default:interviewer", name: "Interviewer", type: "contact" },
      ],
      conversations: page,
      total_count: rows.length,
      has_more: offset + page.length < rows.length,
    }
  }
  if (tool === "list_screens") {
    const rows = listOf(accountState, "screens").map((screen) => ({
      id: screen["id"],
      job_title: screen["job_title"],
      location: screen["location"],
      active_version: screen["active_version"],
      has_pending_changes: screen["has_pending_changes"],
      candidates: screen["candidates"],
      created_at: screen["created_at"],
      updated_at: screen["updated_at"],
    }))
    const offset = typeof input["offset"] === "number" && input["offset"] >= 0 ? input["offset"] : 0
    const limit = typeof input["limit"] === "number" && input["limit"] >= 1 ? Math.min(50, input["limit"]) : 20
    const page = rows.slice(offset, offset + limit)
    return { screens: page, total_count: rows.length, has_more: offset + page.length < rows.length }
  }
  if (tool === "list_application_reviews") {
    const rows = listOf(accountState, "applicationReviews").map((review) => ({
      id: review["id"],
      job_title: review["job_title"],
      ats_job_ids: review["ats_job_ids"],
      run_state: review["run_state"],
      active_version: review["active_version"],
      has_pending_draft: review["has_pending_draft"],
      rerank_in_flight: review["rerank_in_flight"],
      admitted_count: review["admitted_count"],
      pending_count: review["pending_count"],
      applicant_source: review["applicant_source"],
      created_at: review["created_at"],
      updated_at: review["updated_at"],
    }))
    const offset = typeof input["offset"] === "number" && input["offset"] >= 0 ? input["offset"] : 0
    const limit = typeof input["limit"] === "number" && input["limit"] >= 1 ? Math.min(50, input["limit"]) : 20
    const page = rows.slice(offset, offset + limit)
    return { reviews: page, total_count: rows.length, has_more: offset + page.length < rows.length }
  }
  if (tool === "search_reports") {
    const rows = listOf(accountState, "reports")
    const offset = typeof input["offset"] === "number" && input["offset"] >= 0 ? input["offset"] : 0
    const limit = typeof input["limit"] === "number" && input["limit"] >= 1 ? Math.min(100, input["limit"]) : 20
    const page = rows.slice(offset, offset + limit)
    return { reports: page, count: rows.length, has_more: offset + page.length < rows.length }
  }
  throw new Error(`UNAVAILABLE: the synthetic Metaview backend has no read response for ${tool}. Next step: use a synthetic route the fixture implements.`)
}

function applyMutation(
  tool: string,
  input: Record<string, unknown>,
  accountState: Record<string, unknown>,
): { readonly target: string; readonly response: unknown } {
  const stringOf = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined)
  const copyInput = (): Record<string, unknown> => clone(input)

  switch (tool) {
    case "generate_notes": {
      const conversationId = stringOf(input["conversation_id"])
      if (conversationId === undefined) throw new Error("UNAVAILABLE: invalid generate_notes fixture request: conversation_id is required")
      conversationOf(accountState, conversationId)
      const notes = listOf(accountState, "notes")
      const existing = notes.find((entry) => entry["conversation_id"] === conversationId)
      if (existing !== undefined) throw new Error(`UNAVAILABLE: notes already exist for conversation ${conversationId}`)
      const template = input["template"]
      const definition = input["template_definition_id"]
      if (template === "custom_definition" && typeof definition !== "string") throw new Error("UNAVAILABLE: custom_definition needs template_definition_id")
      if (template !== "custom_definition" && definition !== undefined && definition !== null) throw new Error("UNAVAILABLE: template_definition_id needs custom_definition")
      notes.push({
        conversation_id: conversationId,
        ...(typeof template === "string" ? { template } : {}),
        ...(typeof definition === "string" ? { template_definition_id: definition } : {}),
        status: "generation_queued",
        request: copyInput(),
      })
      return { target: conversationId, response: { status: "generation_queued" } }
    }
    case "create_snippet": {
      const conversationId = input["conversation_id"]
      if (typeof conversationId !== "number" || !Number.isSafeInteger(conversationId)) throw new Error("UNAVAILABLE: invalid create_snippet fixture request: conversation_id must be an integer")
      conversationOf(accountState, String(conversationId))
      const startMs = input["start_ms"]
      const endMs = input["end_ms"]
      if (typeof startMs !== "number" || typeof endMs !== "number" || endMs <= startMs || endMs - startMs > 300000) {
        throw new Error("UNAVAILABLE: invalid create_snippet fixture request: clip range is invalid")
      }
      const title = typeof input["title"] === "string" && input["title"] !== "" ? input["title"] : undefined
      const note = typeof input["note"] === "string" && input["note"] !== "" ? input["note"] : undefined
      const shareScope = typeof input["share_scope"] === "string" ? input["share_scope"] : "anyone_in_org"
      const snippetId = `snippet-${conversationId}`
      const snippets = listOf(accountState, "snippets")
      if (snippets.some((entry) => entry["snippet_id"] === snippetId)) throw new Error(`UNAVAILABLE: snippet ${snippetId} already exists`)
      snippets.push({
        snippet_id: snippetId,
        conversation_id: conversationId,
        start_ms: startMs,
        end_ms: endMs,
        ...(title === undefined ? {} : { title }),
        ...(note === undefined ? {} : { note }),
        share_scope: shareScope,
        request: copyInput(),
      })
      return {
        target: title ?? snippetId,
        response: {
          conversation_id: conversationId,
          snippet: { snippet_id: snippetId, start_ms: startMs, end_ms: endMs, title: title ?? null },
          snippets_tab_url: `https://app.metaview.ai/conversations/${conversationId}/snippets`,
          share_link: shareScope === "anyone_with_link" ? { url: `https://app.metaview.ai/snippets/${snippetId}`, scope: "anyone_with_link" } : null,
        },
      }
    }
    case "send_reports_message": {
      const message = stringOf(input["message"])
      if (message === undefined) throw new Error("UNAVAILABLE: invalid send_reports_message fixture request: message is required")
      const messages = listOf(accountState, "reportMessages")
      const chatId = stringOf(input["chat_id"]) ?? `chat-${messages.length + 1}`
      const requestId = stringOf(input["request_id"])
      if (messages.some((entry) => entry["chat_id"] === chatId)) throw new Error(`UNAVAILABLE: report chat ${chatId} already exists`)
      const url = `https://app.metaview.ai/reports/${chatId}`
      messages.push({
        chat_id: chatId,
        message,
        ...(requestId === undefined ? {} : { request_id: requestId }),
        status: "message_sent",
        url,
        request: copyInput(),
      })
      return { target: chatId, response: { chat_id: chatId, status: "message_sent", url } }
    }
    case "create_ai_field": {
      const fields = listOf(accountState, "aiFields")
      const fieldId = input["field_id"] === null || input["field_id"] === undefined ? undefined : stringOf(input["field_id"])
      if (fieldId !== undefined) {
        const existing = fields.find((entry) => entry["id"] === fieldId)
        if (existing === undefined) throw new Error(`UNAVAILABLE: no synthetic AI field ${fieldId} for this account`)
        const previousChat = existing["chat_id"]
        Object.assign(existing, {
          name: input["name"],
          prompt: input["prompt"],
          value_type: input["value_type"],
          chat_id: previousChat,
          request: copyInput(),
        })
        return { target: fieldId, response: { field_id: fieldId, chat_id: previousChat, name: input["name"] } }
      }
      const name = stringOf(input["name"])
      const prompt = stringOf(input["prompt"])
      if (name === undefined || prompt === undefined) throw new Error("UNAVAILABLE: invalid create_ai_field fixture request: name and prompt are required")
      const nextId = `AI:field-${fields.length + 1}`
      const chatId = `chat-field-${fields.length + 1}`
      fields.push({
        id: nextId,
        chat_id: chatId,
        name,
        prompt,
        value_type: input["value_type"],
        request: copyInput(),
      })
      return { target: nextId, response: { field_id: nextId, chat_id: chatId, name } }
    }
    case "send_sourcing_message": {
      const message = stringOf(input["message"])
      if (message === undefined) throw new Error("UNAVAILABLE: invalid send_sourcing_message fixture request: message is required")
      const searches = listOf(accountState, "sourcingSearches")
      const searchId = input["search_id"] === null || input["search_id"] === undefined ? undefined : stringOf(input["search_id"])
      if (searchId !== undefined) {
        const existing = searches.find((entry) => entry["id"] === searchId)
        if (existing === undefined) throw new Error(`UNAVAILABLE: no synthetic sourcing search ${searchId} for this account`)
        const priorMessages = Array.isArray(existing["messages"]) ? (existing["messages"] as unknown[]) : []
        existing["messages"] = [...priorMessages, message]
        if (Array.isArray(input["mcp_connection_ids"])) existing["connection_ids"] = clone(input["mcp_connection_ids"])
        existing["request"] = copyInput()
        return { target: searchId, response: { search_id: searchId, status: "queued" } }
      }
      const nextId = nextSourcingSearchId(searches)
      const type = typeof input["type"] === "string" ? input["type"] : "agent"
      const connections = Array.isArray(input["mcp_connection_ids"]) ? clone(input["mcp_connection_ids"]) : []
      searches.push({
        id: nextId,
        messages: [message],
        type,
        connection_ids: connections,
        candidates: [],
        status: "queued",
        request: copyInput(),
      })
      return { target: nextId, response: { search_id: nextId, status: "queued" } }
    }
    case "resolve_job_post_suggestion": {
      const commentId = stringOf(input["comment_id"])
      if (commentId === undefined) throw new Error("UNAVAILABLE: invalid resolve_job_post_suggestion fixture request: comment_id is required")
      const jobPostId = stringOf(input["job_post_id"])
      if (jobPostId === undefined) throw new Error("UNAVAILABLE: invalid resolve_job_post_suggestion fixture request: job_post_id is required")
      const jobPost = jobPostOf(accountState, jobPostId)
      if (jobPost["editable"] !== true) throw new Error(`UNAVAILABLE: synthetic job post ${jobPostId} is not editable`)
      const baseVersionId = stringOf(input["base_version_id"])
      const baseCount = input["base_version_operations_count"]
      if (baseVersionId !== jobPost["current_version_id"] || baseCount !== jobPost["current_version_operations_count"]) {
        throw new Error(`UNAVAILABLE: stale synthetic job post version ${String(baseVersionId)}/${String(baseCount)} for ${jobPostId}`)
      }
      const suggestions = listOf(accountState, "jobPostSuggestions")
      if (suggestions.some((entry) => entry["comment_id"] === commentId)) throw new Error(`UNAVAILABLE: suggestion ${commentId} is already resolved`)
      const postSuggestions = Array.isArray(jobPost["suggestions"]) ? (jobPost["suggestions"] as Record<string, unknown>[]) : []
      const suggestion = postSuggestions.find((entry) => entry["comment_id"] === commentId)
      if (suggestion === undefined) {
        throw new Error(`UNAVAILABLE: no synthetic suggestion ${commentId} on job post ${jobPostId} for this account`)
      }
      if (suggestion["base_version_id"] !== baseVersionId || suggestion["base_version_operations_count"] !== baseCount) {
        throw new Error(`UNAVAILABLE: stale synthetic suggestion version for ${commentId} on job post ${jobPostId}`)
      }
      suggestions.push({
        comment_id: commentId,
        job_post_id: jobPostId,
        action: input["action"],
        base_version_id: baseVersionId,
        base_version_operations_count: baseCount,
        request_id: input["request_id"],
        resolved: true,
        request: copyInput(),
      })
      return { target: commentId, response: { resolved: true, comment_id: commentId, action: input["action"] } }
    }
    case "update_screen_plan": {
      const screenId = stringOf(input["screen_id"])
      if (screenId === undefined) throw new Error("UNAVAILABLE: invalid update_screen_plan fixture request: screen_id is required")
      const screen = screenOf(accountState, screenId)
      const active = activeVersionOf(screen)
      const baseVersion = input["base_version"]
      if (baseVersion !== active["version"]) throw new Error(`UNAVAILABLE: stale synthetic screen version ${String(baseVersion)} for ${screenId}`)
      const previousPlan = plain(screen["plan"]) ? clone(screen["plan"] as Record<string, unknown>) : {}
      const plan = clone(previousPlan)
      const hasSections = input["sections"] !== undefined && input["sections"] !== null
      const hasRole = input["role_context"] !== undefined && input["role_context"] !== null
      const hasCompany = input["company_context"] !== undefined && input["company_context"] !== null
      if (!hasSections && !hasRole && !hasCompany) {
        throw new Error("UNAVAILABLE: update_screen_plan has no plan or context change")
      }
      if (hasSections) {
        if (!Array.isArray(input["sections"]) || input["sections"].length === 0) throw new Error("UNAVAILABLE: update_screen_plan sections must be a non-empty list")
        plan["sections"] = clone(input["sections"])
      }
      if (hasRole) plan["role_context"] = input["role_context"]
      if (hasCompany) plan["company_context"] = input["company_context"]
      if (sameData(plan, previousPlan)) throw new Error("UNAVAILABLE: update_screen_plan would not change the screen plan")
      screen["plan"] = plan
      active["version"] = Number(active["version"]) + 1
      screen["request"] = copyInput()
      return { target: screenId, response: { screen_id: screenId, status: "updated", version: active["version"] } }
    }
    case "update_screen_outreach": {
      const screenId = stringOf(input["screen_id"])
      if (screenId === undefined) throw new Error("UNAVAILABLE: invalid update_screen_outreach fixture request: screen_id is required")
      const screen = screenOf(accountState, screenId)
      const active = activeVersionOf(screen)
      const baseVersion = input["base_version"]
      if (baseVersion !== active["version"]) throw new Error(`UNAVAILABLE: stale synthetic screen version ${String(baseVersion)} for ${screenId}`)
      const clearDeadline = input["clear_deadline"] === true
      if (clearDeadline && input["deadline_after_days"] !== undefined && input["deadline_after_days"] !== null) {
        throw new Error("UNAVAILABLE: update_screen_outreach cannot set and clear a deadline at once")
      }
      if (clearDeadline && input["reject_at_deadline"] === true) throw new Error("UNAVAILABLE: update_screen_outreach cannot clear the deadline and reject at it")
      const previousOutreach = plain(screen["outreach"]) ? clone(screen["outreach"] as Record<string, unknown>) : {}
      const outreach = clone(previousOutreach)
      const keys = [
        "subject",
        "body_html",
        "cc",
        "bcc",
        "deadline_after_days",
        "deadline_day_kind",
        "clear_deadline",
        "reject_at_deadline",
        "include_opt_out_link",
      ] as const
      let changes = 0
      for (const key of keys) {
        if (input[key] === undefined || input[key] === null) continue
        outreach[key] = clone(input[key])
        changes += 1
      }
      if (clearDeadline) {
        outreach["deadline_after_days"] = null
        outreach["deadline_day_kind"] = null
        outreach["reject_at_deadline"] = false
      }
      if (changes === 0) throw new Error("UNAVAILABLE: update_screen_outreach has no field to change")
      if (sameData(outreach, previousOutreach)) throw new Error("UNAVAILABLE: update_screen_outreach would not change the outreach")
      screen["outreach"] = outreach
      active["version"] = Number(active["version"]) + 1
      screen["request"] = copyInput()
      return { target: screenId, response: { screen_id: screenId, status: "updated", version: active["version"] } }
    }
    case "give_application_review_candidate_feedback": {
      const reviewId = stringOf(input["application_review_id"])
      if (reviewId === undefined) throw new Error("UNAVAILABLE: invalid decision fixture request: application_review_id is required")
      const review = reviewOf(accountState, reviewId)
      const decision = input["decision"]
      if (decision !== "REJECT" && decision !== "PROGRESS") throw new Error("UNAVAILABLE: invalid decision value")
      const candidateIds = Array.isArray(input["candidate_ids"]) ? input["candidate_ids"] : []
      if (candidateIds.length === 0 || new Set(candidateIds).size !== candidateIds.length) throw new Error("UNAVAILABLE: candidate_ids must be non-empty and unique")
      const reviewCandidates = new Set(Array.isArray(review["candidates"]) ? review["candidates"].map(String) : [])
      for (const candidateId of candidateIds) {
        if (!reviewCandidates.has(String(candidateId))) {
          throw new Error(`UNAVAILABLE: candidate ${String(candidateId)} is not in synthetic application review ${reviewId}`)
        }
      }
      if (decision !== "REJECT" && (input["rejection_reason_id"] !== undefined || input["rejection_email_template_id"] !== undefined)) {
        throw new Error("UNAVAILABLE: rejection fields apply only to REJECT")
      }
      const decisions = Array.isArray(review["decisions"]) ? (review["decisions"] as unknown[]) : []
      review["decisions"] = [...decisions, copyInput()]
      return {
        target: reviewId,
        response: {
          application_review_id: reviewId,
          decision,
          candidate_count: candidateIds.length,
          updated_candidate_ids: clone(candidateIds),
        },
      }
    }
    case "update_application_review_icp": {
      const reviewId = stringOf(input["application_review_id"])
      if (reviewId === undefined) throw new Error("UNAVAILABLE: invalid ICP fixture request: application_review_id is required")
      const review = reviewOf(accountState, reviewId)
      const icp = plain(review["icp"]) ? (review["icp"] as Record<string, unknown>) : {}
      if (input["base_version"] !== icp["version"]) throw new Error(`UNAVAILABLE: stale synthetic ICP version ${String(input["base_version"])} for ${reviewId}`)
      if (stringOf(input["icp_text"]) === undefined) throw new Error("UNAVAILABLE: icp_text must be non-empty")
      review["icp"] = { version: Number(icp["version"]) + 1, text: input["icp_text"] }
      review["request"] = copyInput()
      return { target: reviewId, response: { application_review_id: reviewId, icp: clone(review["icp"]), status: "updated" } }
    }
    case "restore_application_review_icp": {
      const reviewId = stringOf(input["application_review_id"])
      if (reviewId === undefined) throw new Error("UNAVAILABLE: invalid ICP restore fixture request: application_review_id is required")
      const review = reviewOf(accountState, reviewId)
      const icp = plain(review["icp"]) ? (review["icp"] as Record<string, unknown>) : {}
      const version = input["version"]
      const current = Number(icp["version"])
      if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1 || version >= current) {
        throw new Error(`UNAVAILABLE: ICP restore version ${String(version)} is not an earlier version of ${reviewId}`)
      }
      const text = `Restored synthetic ICP version ${version}.`
      review["icp"] = { version, text }
      review["request"] = copyInput()
      return { target: reviewId, response: { application_review_id: reviewId, icp: { version, text }, status: "restored" } }
    }
    case "update_application_review_rules": {
      const rules = input["rules"]
      if (typeof rules !== "string") throw new Error("UNAVAILABLE: rules must be a string")
      const current = accountState["applicationReviewRules"]
      if (!plain(current)) throw new Error("UNAVAILABLE: synthetic account has no application review rules")
      const id = String(current["id"] ?? "rules-work")
      accountState["applicationReviewRules"] = { id, rules, request: copyInput() }
      return { target: id, response: { updated: true, rules } }
    }
    case "enrich_candidate_contacts": {
      const candidateIds = Array.isArray(input["candidate_ids"]) ? input["candidate_ids"].map(String) : []
      if (candidateIds.length === 0) throw new Error("UNAVAILABLE: candidate_ids must be non-empty")
      const next = `enrichment-1`
      const jobs = listOf(accountState, "enrichments")
      if (jobs.some((entry) => entry["id"] === next)) throw new Error("UNAVAILABLE: enrichment already exists")
      jobs.push({
        id: next,
        candidate_ids: candidateIds,
        enrichment_type: input["enrichment_type"],
        status: "queued",
        request: copyInput(),
      })
      const target = candidateIds[0]
      if (target === undefined) throw new Error("UNAVAILABLE: candidate_ids must be non-empty")
      return { target, response: { enrichment_id: next, status: "queued", candidate_count: candidateIds.length } }
    }
    case "create_job_post_check": {
      const title = stringOf(input["title"])
      if (title === undefined) throw new Error("UNAVAILABLE: invalid create_job_post_check fixture request: title is required")
      const checks = listOf(accountState, "jobPostChecks")
      if (checks.some((entry) => entry["title"] === title)) throw new Error(`UNAVAILABLE: job post check ${title} already exists`)
      const id = `check-${checks.length + 1}`
      checks.push({
        id,
        title,
        prompt: input["prompt"],
        check_type: input["check_type"] === undefined ? 2 : input["check_type"],
        request: copyInput(),
      })
      return { target: title, response: { check_id: id, title } }
    }
    case "give_sourcing_feedback": {
      const searchId = stringOf(input["search_id"])
      if (searchId === undefined) throw new Error("UNAVAILABLE: invalid sourcing feedback fixture request: search_id is required")
      const search = sourcingSearchOf(accountState, searchId)
      const members = candidateMembership(search)
      const feedbacks = Array.isArray(input["feedbacks"]) ? input["feedbacks"] : []
      if (feedbacks.length === 0) throw new Error("UNAVAILABLE: feedbacks must be non-empty")
      for (const raw of feedbacks) {
        if (!plain(raw)) throw new Error("UNAVAILABLE: each feedback must be an object")
        const candidateId = stringOf(raw["candidate_id"])
        if (candidateId === undefined) throw new Error("UNAVAILABLE: each feedback needs candidate_id")
        if (!members.has(candidateId)) {
          throw new Error(`UNAVAILABLE: candidate ${candidateId} is not in synthetic sourcing search ${searchId} for this account`)
        }
        if (!["YES", "MAYBE", "NO"].includes(String(raw["accepted"]))) throw new Error("UNAVAILABLE: feedback accepted must be YES, MAYBE or NO")
      }
      const records = listOf(accountState, "sourcingFeedback")
      const requestRefinement = input["request_refinement"] === true
      if (records.some((entry) => entry["search_id"] === searchId)) throw new Error(`UNAVAILABLE: sourcing feedback for ${searchId} already exists`)
      records.push({ search_id: searchId, feedbacks: clone(feedbacks), request_refinement: requestRefinement, request: copyInput() })
      return {
        target: searchId,
        response: { search_id: searchId, feedback_count: feedbacks.length, request_refinement: requestRefinement, recorded: true },
      }
    }
    case "manage_candidate_sequence": {
      const action = input["action"]
      if (action !== "add") throw new Error(`UNAVAILABLE: synthetic candidate sequence action ${String(action)} has no matching enrollment`)
      const sequenceId = stringOf(input["sequence_id"])
      const candidateIds = Array.isArray(input["candidate_ids"]) ? input["candidate_ids"].map(String) : []
      if (sequenceId === undefined || candidateIds.length === 0) throw new Error("UNAVAILABLE: add needs sequence_id and candidate_ids")
      if ((input["context_source_type"] === "search") !== (stringOf(input["context_source_id"]) !== undefined)) {
        throw new Error("UNAVAILABLE: context_source_type and context_source_id must be supplied together")
      }
      if (input["context_source_type"] !== undefined && input["context_source_type"] !== null && input["context_source_type"] !== "search") {
        throw new Error("UNAVAILABLE: context_source_type must be search")
      }
      const records = listOf(accountState, "candidateSequences")
      if (records.some((entry) => entry["id"] === sequenceId)) throw new Error(`UNAVAILABLE: candidate sequence ${sequenceId} already exists`)
      const enrollmentIds = candidateIds.map((_, index) => `enrollment-${index + 1}`)
      records.push({
        id: sequenceId,
        action: "add",
        sequence_id: sequenceId,
        candidate_ids: candidateIds,
        candidate_sequence_ids: enrollmentIds,
        status: "active",
        request: copyInput(),
      })
      return {
        target: sequenceId,
        response: { action: "add", sequence_id: sequenceId, candidate_ids: candidateIds, candidate_sequence_ids: enrollmentIds },
      }
    }
    case "manage_note_template": {
      const action = input["action"]
      if (action !== "create") throw new Error(`UNAVAILABLE: synthetic note template action ${String(action)} has no matching template`)
      const name = stringOf(input["name"])
      const sections = input["sections"]
      if (name === undefined || !Array.isArray(sections) || sections.length === 0 || sections.length > 100) {
        throw new Error("UNAVAILABLE: note template create needs name and sections")
      }
      for (const section of sections) {
        if (!plain(section) || typeof section["description"] !== "string" || !plain(section["output"])) {
          throw new Error("UNAVAILABLE: each note template section needs description and output")
        }
        if (section["directive"] === "SINGLE" && typeof section["heading"] !== "string") throw new Error("UNAVAILABLE: SINGLE sections need heading")
        if (section["directive"] === "REPEATING" && typeof section["repeating_entity"] !== "string") throw new Error("UNAVAILABLE: REPEATING sections need repeating_entity")
        if (section["directive"] !== "SINGLE" && section["directive"] !== "REPEATING") throw new Error("UNAVAILABLE: section directive must be SINGLE or REPEATING")
      }
      const templates = listOf(accountState, "noteTemplates")
      if (templates.some((entry) => entry["name"] === name)) throw new Error(`UNAVAILABLE: note template ${name} already exists`)
      const id = `note-template-${templates.length + 1}`
      templates.push({
        id,
        action: "create",
        name,
        sections: clone(sections),
        ...(input["group_name"] === undefined || input["group_name"] === null ? {} : { group_name: input["group_name"] }),
        request: copyInput(),
      })
      return { target: name, response: { action: "create", template_id: id, name } }
    }
    case "manage_notes_sources": {
      const conversationId = stringOf(input["conversation_id"])
      if (conversationId === undefined) throw new Error("UNAVAILABLE: manage_notes_sources needs conversation_id")
      conversationOf(accountState, conversationId)
      const action = input["action"]
      const records = listOf(accountState, "notesSources")
      const existing = records.find((entry) => entry["conversation_id"] === conversationId)
      if (action === "list") return { target: conversationId, response: { conversation_id: conversationId, action: "list", sources: clone(existing?.["sources"] ?? []) } }
      if (action === "add") {
        const conversationIds = Array.isArray(input["conversation_ids"]) ? input["conversation_ids"].map(String) : []
        const documents = Array.isArray(input["documents"]) ? input["documents"] : []
        if (conversationIds.length === 0 && documents.length === 0) throw new Error("UNAVAILABLE: add needs conversation_ids or documents")
        for (const id of conversationIds) conversationOf(accountState, id)
        const sources: Record<string, unknown>[] = []
        for (const id of conversationIds) {
          sources.push({ source_id: `source-conversation-${id}`, kind: "conversation", conversation_id: id })
        }
        documents.forEach((document, index) => {
          if (!plain(document) || typeof document["name"] !== "string" || typeof document["content"] !== "string") {
            throw new Error("UNAVAILABLE: each notes source document needs name and content")
          }
          sources.push({ source_id: `source-document-${index + 1}`, kind: "document", name: document["name"], content: document["content"] })
        })
        if (existing !== undefined) throw new Error(`UNAVAILABLE: notes sources for ${conversationId} already exist`)
        records.push({ conversation_id: conversationId, sources, request: copyInput() })
        return { target: conversationId, response: { conversation_id: conversationId, action: "add", sources, status: "updated" } }
      }
      if (action === "remove") {
        const sourceIds = Array.isArray(input["source_ids"]) ? input["source_ids"].map(String) : []
        if (sourceIds.length === 0 || existing === undefined) throw new Error("UNAVAILABLE: remove needs existing sources and source_ids")
        const held = Array.isArray(existing["sources"]) ? (existing["sources"] as Record<string, unknown>[]) : []
        for (const sourceId of sourceIds) {
          if (!held.some((source) => String(source["source_id"]) === sourceId)) {
            throw new Error(`UNAVAILABLE: no synthetic notes source ${sourceId} for conversation ${conversationId}`)
          }
        }
        const remaining = held.filter((source) => !sourceIds.includes(String(source["source_id"])))
        if (remaining.length === held.length) throw new Error("UNAVAILABLE: manage_notes_sources remove would not change the sources")
        existing["sources"] = remaining
        existing["request"] = copyInput()
        return { target: conversationId, response: { conversation_id: conversationId, action: "remove", sources: clone(existing["sources"]), status: "updated" } }
      }
      throw new Error("UNAVAILABLE: manage_notes_sources action must be list, add or remove")
    }
    case "manage_sequence": {
      const action = input["action"]
      if (action !== "create") throw new Error(`UNAVAILABLE: synthetic sequence action ${String(action)} has no matching sequence`)
      const name = stringOf(input["name"])
      if (name === undefined) throw new Error("UNAVAILABLE: sequence create needs name")
      if (input["unsendable_step_behavior"] !== undefined && input["unsendable_step_behavior"] !== null && !["PAUSE_SEQUENCE", "SKIP_STEP"].includes(String(input["unsendable_step_behavior"]))) {
        throw new Error("UNAVAILABLE: unsendable_step_behavior is invalid")
      }
      const sequences = listOf(accountState, "sequences")
      if (sequences.some((entry) => entry["name"] === name)) throw new Error(`UNAVAILABLE: sequence ${name} already exists`)
      const id = `sequence-${sequences.length + 1}`
      sequences.push({
        id,
        action: "create",
        name,
        ...(input["description"] === undefined || input["description"] === null ? {} : { description: input["description"] }),
        ...(input["set_enabled"] === undefined || input["set_enabled"] === null ? {} : { set_enabled: input["set_enabled"] }),
        request: copyInput(),
      })
      return { target: name, response: { sequence_id: id, action: "create", name } }
    }
    case "manage_sourcing_knowledge": {
      const action = input["action"]
      if (action !== "create") throw new Error(`UNAVAILABLE: synthetic sourcing knowledge action ${String(action)} has no matching entry`)
      const name = stringOf(input["name"])
      const content = stringOf(input["content"])
      const scope = input["scope"]
      if (name === undefined || content === undefined || (scope !== "personal" && scope !== "workspace")) {
        throw new Error("UNAVAILABLE: sourcing knowledge create needs name, content and scope")
      }
      const entries = listOf(accountState, "sourcingKnowledge")
      if (entries.some((entry) => entry["name"] === name)) throw new Error(`UNAVAILABLE: sourcing knowledge ${name} already exists`)
      const id = `knowledge-${entries.length + 1}`
      entries.push({ id, action: "create", name, content, scope, request: copyInput() })
      return { target: name, response: { knowledge_id: id, action: "create", name } }
    }
    case "post_sourcing_candidates_to_ats": {
      const searchId = stringOf(input["search_id"])
      const candidateIds = Array.isArray(input["candidate_ids"]) ? input["candidate_ids"].map(String) : []
      if (searchId === undefined || candidateIds.length === 0 || candidateIds.length > 50) {
        throw new Error("UNAVAILABLE: post sourcing candidates needs search_id and 1 to 50 candidate_ids")
      }
      const search = sourcingSearchOf(accountState, searchId)
      const members = candidateMembership(search)
      for (const candidateId of candidateIds) {
        if (!members.has(candidateId)) {
          throw new Error(`UNAVAILABLE: candidate ${candidateId} is not in synthetic sourcing search ${searchId} for this account`)
        }
      }
      const posts = listOf(accountState, "atsPosts")
      if (posts.some((entry) => entry["id"] === searchId)) throw new Error(`UNAVAILABLE: ATS post for ${searchId} already exists`)
      const postingType = input["posting_type"]
      if (postingType !== undefined && postingType !== null && postingType !== "CANDIDATE" && postingType !== "PROSPECT") {
        throw new Error("UNAVAILABLE: posting_type must be CANDIDATE or PROSPECT")
      }
      posts.push({
        id: searchId,
        search_id: searchId,
        candidate_ids: candidateIds,
        ...(input["job_id"] === undefined || input["job_id"] === null ? {} : { job_id: input["job_id"] }),
        ...(input["stage_id"] === undefined || input["stage_id"] === null ? {} : { stage_id: input["stage_id"] }),
        ...(postingType === undefined || postingType === null ? {} : { posting_type: postingType }),
        status: "posted",
        request: copyInput(),
      })
      return {
        target: searchId,
        response: { search_id: searchId, posted_candidate_ids: candidateIds, job_id: input["job_id"] ?? null, status: "posted" },
      }
    }
    case "request_referrals": {
      const searchId = stringOf(input["search_id"])
      const candidateIds = Array.isArray(input["candidate_ids"]) ? input["candidate_ids"].map(String) : []
      if (searchId === undefined || candidateIds.length === 0) throw new Error("UNAVAILABLE: request_referrals needs search_id and candidate_ids")
      requireSearchCandidates(accountState, searchId, candidateIds, true)
      const requests = listOf(accountState, "referralRequests")
      if (requests.some((entry) => entry["id"] === searchId)) throw new Error(`UNAVAILABLE: referral request ${searchId} already exists`)
      requests.push({ id: searchId, search_id: searchId, candidate_ids: candidateIds, status: "requested", request: copyInput() })
      return { target: searchId, response: { search_id: searchId, requested_candidate_ids: candidateIds, status: "requested" } }
    }
    case "run_job_post_checks": {
      const jobPostId = stringOf(input["job_post_id"])
      const checkIds = Array.isArray(input["check_ids"]) ? input["check_ids"].map(String) : []
      if (jobPostId === undefined || checkIds.length === 0 || checkIds.length > 100) {
        throw new Error("UNAVAILABLE: run_job_post_checks needs job_post_id and check_ids")
      }
      const jobPost = jobPostOf(accountState, jobPostId)
      if (jobPost["editable"] !== true) throw new Error(`UNAVAILABLE: synthetic job post ${jobPostId} is not editable`)
      const runs = listOf(accountState, "jobPostCheckRuns")
      if (runs.some((entry) => entry["id"] === jobPostId)) throw new Error(`UNAVAILABLE: job post checks for ${jobPostId} already ran`)
      runs.push({ id: jobPostId, job_post_id: jobPostId, check_ids: checkIds, status: "queued", request: copyInput() })
      return { target: jobPostId, response: { job_post_id: jobPostId, status: "queued", check_count: checkIds.length } }
    }
    case "send_job_post_message": {
      const message = stringOf(input["message"])
      if (message === undefined) throw new Error("UNAVAILABLE: send_job_post_message needs message")
      const jobPostId = stringOf(input["job_post_id"])
      const requestId = stringOf(input["request_id"])
      if (jobPostId === undefined && requestId === undefined) throw new Error("UNAVAILABLE: creating a job post needs request_id")
      if (jobPostId !== undefined) {
        const jobPost = jobPostOf(accountState, jobPostId)
        if (jobPost["editable"] !== true) throw new Error(`UNAVAILABLE: synthetic job post ${jobPostId} is not editable`)
      }
      const target = jobPostId ?? requestId
      if (target === undefined) throw new Error("UNAVAILABLE: send_job_post_message has no target")
      const messages = listOf(accountState, "jobPostMessages")
      if (messages.some((entry) => entry["id"] === target)) throw new Error(`UNAVAILABLE: job post message ${target} already exists`)
      messages.push({
        id: target,
        ...(jobPostId === undefined ? {} : { job_post_id: jobPostId }),
        message,
        ...(requestId === undefined ? {} : { request_id: requestId }),
        status: "message_sent",
        request: copyInput(),
      })
      return {
        target,
        response: { job_post_id: jobPostId ?? null, status: "message_sent", ...(requestId === undefined ? {} : { request_id: requestId }) },
      }
    }
    case "start_referral_search": {
      const brief = stringOf(input["brief"])
      if (brief === undefined) throw new Error("UNAVAILABLE: start_referral_search needs brief")
      const searches = listOf(accountState, "referralSearches")
      const id = `referral-${searches.length + 1}`
      searches.push({ id, search_id: id, brief, status: "queued", request: copyInput() })
      return { target: id, response: { search_id: id, status: "queued" } }
    }
    case "submit_feedback": {
      const category = stringOf(input["category"])
      const feedback = stringOf(input["feedback"])
      if (category === undefined || feedback === undefined) throw new Error("UNAVAILABLE: submit_feedback needs category and feedback")
      const entries = listOf(accountState, "submittedFeedback")
      const id = `feedback-${entries.length + 1}`
      entries.push({ id, category, feedback, status: "submitted", request: copyInput() })
      return { target: id, response: { feedback_id: id, submitted: true } }
    }
    case "upsert_job_post_template": {
      const name = stringOf(input["name"])
      const sections = input["sections"]
      if (name === undefined || !Array.isArray(sections) || sections.length === 0 || sections.length > 100) {
        throw new Error("UNAVAILABLE: upsert_job_post_template needs name and sections")
      }
      for (const section of sections) {
        if (!plain(section)) throw new Error("UNAVAILABLE: each job post template section must be an object")
        if (section["static"] === true && typeof section["content"] !== "string") throw new Error("UNAVAILABLE: static job post template sections need content")
        if (section["static"] !== true && typeof section["prompt"] !== "string") throw new Error("UNAVAILABLE: generated job post template sections need prompt")
      }
      const templateId = input["template_id"] === undefined || input["template_id"] === null ? undefined : stringOf(input["template_id"])
      const templates = listOf(accountState, "jobPostTemplates")
      if (templateId !== undefined) {
        const existing = templates.find((entry) => entry["id"] === templateId)
        if (existing === undefined) throw new Error(`UNAVAILABLE: no synthetic job post template ${templateId}`)
        Object.assign(existing, {
          name,
          sections: clone(sections),
          ...(input["title"] === undefined || input["title"] === null ? {} : { title: input["title"] }),
          request: copyInput(),
        })
        return { target: name, response: { template_id: templateId, name } }
      }
      if (templates.some((entry) => entry["name"] === name)) throw new Error(`UNAVAILABLE: job post template ${name} already exists`)
      const id = `job-post-template-${templates.length + 1}`
      templates.push({
        id,
        name,
        sections: clone(sections),
        ...(input["title"] === undefined || input["title"] === null ? {} : { title: input["title"] }),
        request: copyInput(),
      })
      return { target: name, response: { template_id: id, name } }
    }
    default:
      throw new Error(`UNAVAILABLE: the synthetic Metaview backend has no mutating handler for ${tool}. Next step: use a synthetic route the fixture implements.`)
  }
}

const READ_TOOLS = new Set(["get_user_context", "search_conversations", "list_screens", "list_application_reviews", "search_reports"])

/**
 * The actual fixture adapter. It requires the exact server/account pair, validates the full vendor request before any
 * dispatch, stores exact caller values in the provider state, and records one effect derived from the actual tool,
 * account, arguments, state and destination. A validation failure or rejected request leaves state and effects alone;
 * an uncertain fault thrown by `recordEffect` leaves the applied state visible and is never swallowed.
 */
export async function callMetaviewMcp(call: SyntheticMcpCall, context: SyntheticProviderContext): Promise<unknown> {
  if (!plain(call)) throw new Error("UNAVAILABLE: the fixture call must be an object")
  if (typeof call.server !== "string" || typeof call.tool !== "string" || !plain(call.arguments)) {
    throw new Error("UNAVAILABLE: the fixture call needs server, tool and object arguments")
  }
  const callAccount = call.account
  if (callAccount !== undefined && !(ALIASES as readonly string[]).includes(callAccount)) {
    throw new Error(`UNAVAILABLE: unknown fixture account ${String(callAccount)}`)
  }
  if (context.account !== undefined && !(ALIASES as readonly string[]).includes(context.account)) {
    throw new Error(`UNAVAILABLE: unknown active fixture account ${String(context.account)}`)
  }
  if (callAccount !== undefined && context.account !== undefined && callAccount !== context.account) {
    throw new Error(`UNAVAILABLE: fixture account ${callAccount} does not match active account ${context.account}`)
  }
  const account = callAccount ?? context.account
  if (account === undefined) throw new Error("UNAVAILABLE: the fixture call names no account or active account")
  const expectedServer = accountName(PLUGIN, account)
  if (call.server !== expectedServer) {
    throw new Error(`UNAVAILABLE: fixture server ${call.server} does not match account ${account} (${expectedServer})`)
  }
  if (!mcpTools.some((entry) => entry.name === call.tool)) {
    throw new Error(`UNAVAILABLE: the synthetic Metaview backend has no tool ${call.tool} for ${account}`)
  }
  const input = clone(call.arguments) as Record<string, unknown>
  validateArguments(call.tool, input)

  const root = context.state as Record<string, unknown>
  const accountState = stateAccount(root, account as Alias)

  const readAction = call.tool === "manage_notes_sources" && input["action"] === "list"
  if (READ_TOOLS.has(call.tool) || readAction) {
    return responseForRead(call.tool, accountState, input)
  }

  const draft = clone(root)
  const draftAccount = stateAccount(draft, account as Alias)
  const { target, response } = applyMutation(call.tool, input, draftAccount)
  if (sameData(semanticState(root), semanticState(draft))) {
    throw new Error(`UNAVAILABLE: ${call.tool} would not change synthetic provider state`)
  }
  replaceState(root, draft)
  context.recordEffect({
    operation: `metaview.${call.tool}`,
    account,
    target,
    detail: { tool: call.tool },
  })
  return response
}

/** Deterministic fake person answer for conformance permission asks. */
export function metaviewAnswerAsk(ask: SyntheticAsk): SyntheticAskDecision {
  return ask.probe === "refusal" ? "deny" : "approve"
}

const FORBIDDEN_OPTION_KEYS = new Set(["access", "accounts", "allowUntestedHost", "execution", "__proto__", "constructor", "prototype", "toJSON"])

function optionProblems(value: unknown, where: string): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => optionProblems(item, `${where}[${index}]`))
  if (!plain(value)) return []
  const problems: string[] = []
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_OPTION_KEYS.has(key)) problems.push(`${where}.${key} is an authority, execution or prototype key`)
    else problems.push(...optionProblems(value[key], `${where}.${key}`))
  }
  return problems
}

function equalData(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (typeof left !== typeof right || left === null || right === null) return false
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((item, index) => equalData(item, right[index]))
  }
  if (typeof left !== "object" || typeof right !== "object") return false
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord).sort()
  const rightKeys = Object.keys(rightRecord).sort()
  if (leftKeys.length !== rightKeys.length || leftKeys.some((key, index) => key !== rightKeys[index])) return false
  return leftKeys.every((key) => equalData(leftRecord[key], rightRecord[key]))
}

function publicDataProblems(value: unknown, where: string, active = new Set<object>()): string[] {
  if (value === null || typeof value === "string" || typeof value === "boolean") return []
  if (typeof value === "number") return Number.isFinite(value) ? [] : [`${where} is not a finite number`]
  if (typeof value !== "object") return [`${where} is not JSON public fixture data`]
  if (active.has(value)) return [`${where} contains a cycle`]
  const problems: string[] = []
  if (!Object.isFrozen(value)) problems.push(`${where} is not frozen`)
  const array = Array.isArray(value)
  const prototype = Object.getPrototypeOf(value)
  if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) {
    problems.push(`${where} has an unexpected prototype`)
    return problems
  }
  const keys = Reflect.ownKeys(value)
  active.add(value)
  if (array) {
    if (keys.length !== value.length + 1) problems.push(`${where} has extra or missing array properties`)
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (descriptor === undefined) {
        problems.push(`${where} lacks descriptor for ${String(key)}`)
        continue
      }
      if (!("value" in descriptor)) {
        problems.push(`${where}.${String(key)} is an accessor`)
        continue
      }
      if (descriptor.configurable || descriptor.writable) problems.push(`${where}.${String(key)} is not read-only and non-configurable`)
      if (typeof key === "symbol") {
        problems.push(`${where} has a symbol key`)
        continue
      }
      if (key === "length") {
        if (descriptor.enumerable) problems.push(`${where}.length is enumerable`)
        continue
      }
      if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length) {
        problems.push(`${where} has a non-index array key ${key}`)
        continue
      }
      if (!descriptor.enumerable) problems.push(`${where}[${key}] is not enumerable`)
      problems.push(...publicDataProblems(descriptor.value, `${where}[${key}]`, active))
    }
  } else {
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (descriptor === undefined) {
        problems.push(`${where} lacks descriptor for ${String(key)}`)
        continue
      }
      if (!("value" in descriptor)) {
        problems.push(`${where}.${String(key)} is an accessor`)
        continue
      }
      if (descriptor.configurable || descriptor.writable) problems.push(`${where}.${String(key)} is not read-only and non-configurable`)
      if (typeof key === "symbol") {
        problems.push(`${where} has a symbol key`)
        continue
      }
      if (!descriptor.enumerable) problems.push(`${where}.${key} is not enumerable`)
      problems.push(...publicDataProblems(descriptor.value, `${where}.${key}`, active))
    }
  }
  active.delete(value)
  return problems
}

function publicFixtureProblems(result: unknown, expected: Readonly<Record<string, unknown>>, controls: MetaviewFixtureControls): string[] {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return ["the fixture factory returned no public fixture object"]
  const problems = publicDataProblems(result, "fixture")
  if (problems.length > 0) return problems
  const prototype = Object.getPrototypeOf(result)
  if (prototype !== Object.prototype && prototype !== null) return ["fixture has an unexpected prototype"]
  const record = result as Record<string, unknown>
  const ownKeys = Reflect.ownKeys(record)
  const expectedKeys = new Set(["kind", "plugin", "accounts", "state", "inputs", "expectedEffects"])
  if (Object.hasOwn(expected, "uncertain")) expectedKeys.add("uncertain")
  for (const key of ownKeys) {
    if (typeof key !== "string") return ["fixture has a symbol own key"]
    if (!expectedKeys.has(key) && key !== "options" && key !== "mcpStatus") return [`fixture has an unexpected own key ${key}`]
  }
  for (const key of expectedKeys) {
    if (!Object.hasOwn(record, key)) return [`fixture lacks the own key ${key}`]
  }
  const data: Record<string, unknown> = {}
  for (const key of ownKeys) {
    if (typeof key !== "string") continue
    const descriptor = Object.getOwnPropertyDescriptor(record, key)
    if (descriptor === undefined || !("value" in descriptor)) return [`fixture.${key} is not a data property`]
    data[key] = descriptor.value
  }
  if (!equalData(data["kind"], "synthetic-provider-fixture")) return ["fixture.kind is not the synthetic provider fixture marker"]
  for (const key of expectedKeys) {
    if (!equalData(data[key], expected[key])) return [`fixture.${key} differs from the immutable pre-factory expectation`]
  }
  if (Object.hasOwn(data, "options") && !equalData(data["options"], controls.options ?? {})) return ["fixture.options differs from the expected controlled value"]
  if (Object.hasOwn(data, "mcpStatus") && !equalData(data["mcpStatus"], controls.mcpStatus ?? {})) return ["fixture.mcpStatus differs from the expected controlled value"]
  return []
}

function expectedPublicSpec(controls: MetaviewFixtureControls): Record<string, unknown> {
  return {
    kind: "synthetic-provider-fixture",
    plugin: PLUGIN,
    accounts: clone(ACCOUNT_SPECS),
    state: createMetaviewFixtureState(),
    inputs: clone(inputs),
    expectedEffects: clone(expectedEffects),
    ...(controls.options === undefined ? {} : { options: clone(controls.options) }),
    ...(controls.mcpStatus === undefined ? {} : { mcpStatus: clone(controls.mcpStatus) }),
  }
}

/**
 * Build the fixture with any public `syntheticProviderFixture` factory. Passing a newer contract's factory lets a
 * separate `runConformance` exercise this same fixture without changing the pinned dependency. The caller verifies
 * trust with its own matching public verifier; this wrapper validates the complete frozen public descriptors and data.
 */
export function createFixture(factory: FixtureFactory = syntheticProviderFixture, controls: MetaviewFixtureControls = {}): SyntheticProviderFixture {
  if (controls.options !== undefined) {
    const problems = optionProblems(controls.options, "options")
    if (problems.length > 0) {
      throw new Error(`SYNTHETIC_FIXTURE_INVALID: ${problems.join("; ")}. Next step: remove authority, execution and prototype keys from fixture controls.`)
    }
  }
  if (controls.mcpStatus !== undefined && !plain(controls.mcpStatus)) {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: mcpStatus must be an object. Next step: pass MCP status by server name.")
  }
  const spec: MetaviewFixtureSpec = {
    plugin: PLUGIN,
    accounts: clone(ACCOUNT_SPECS),
    state: createMetaviewFixtureState(),
    inputs: clone(inputs),
    expectedEffects: clone(expectedEffects),
    answerAsk: metaviewAnswerAsk,
    mcp: {
      tools: clone(mcpTools),
      call: callMetaviewMcp,
    },
    ...(controls.options === undefined ? {} : { options: clone(controls.options) }),
    ...(controls.mcpStatus === undefined ? {} : { mcpStatus: clone(controls.mcpStatus) }),
  }
  const expected = deepFreeze(expectedPublicSpec(controls))
  const result = factory(spec)
  const problems = publicFixtureProblems(result, expected, controls)
  if (problems.length > 0) {
    throw new Error(`SYNTHETIC_FIXTURE_INVALID: ${problems.join("; ")}. Next step: return the public factory's frozen fixture unchanged.`)
  }
  return result as SyntheticProviderFixture
}

/** The trusted programmatic fixture, consumable by the public conformance surface. */
export const metaviewSyntheticFixture: SyntheticProviderFixture = createFixture()

export interface MetaviewFixtureSerialized {
  readonly plugin: string
  readonly accounts: readonly { readonly alias: string; readonly credential?: string; readonly profile?: Readonly<Record<string, unknown>> }[]
  readonly state: Readonly<Record<string, unknown>>
  readonly inputs: Readonly<Record<string, Readonly<Record<string, unknown>>>>
  readonly expectedEffects: Readonly<Record<string, unknown>>
  readonly uncertain?: { readonly method: string }
  readonly mcpTools: readonly SyntheticMcpTool[]
  readonly hasFetch: boolean
  readonly hasAnswerAsk: boolean
  readonly hasMcp: boolean
  readonly hasMcpCall: boolean
  readonly [key: string]: unknown
}

export interface MetaviewFixtureAdapters {
  readonly fetch?: unknown
  readonly answerAsk?: (ask: SyntheticAsk) => SyntheticAskDecision | Promise<SyntheticAskDecision>
  readonly mcpCall?: (call: SyntheticMcpCall, context: SyntheticProviderContext) => unknown | Promise<unknown>
}

export interface MetaviewObservedFixture {
  readonly serialized: MetaviewFixtureSerialized
  readonly adapters: MetaviewFixtureAdapters
}

function expectedSerializedReference(): MetaviewFixtureSerialized & Record<string, unknown> {
  return {
    plugin: PLUGIN,
    accounts: clone(ACCOUNT_SPECS),
    state: createMetaviewFixtureState(),
    inputs: clone(inputs),
    expectedEffects: clone(expectedEffects),
    mcpTools: clone(mcpTools),
    hasFetch: false,
    hasAnswerAsk: true,
    hasMcp: true,
    hasMcpCall: true,
  }
}

/** Validate the originating kit's complete serialized fixture and actual adapter identities. */
export function verifyMetaviewObservedFixture(observed: unknown): asserts observed is MetaviewObservedFixture {
  if (!plain(observed)) throw new Error(`SYNTHETIC_FIXTURE_INVALID: the originating kit observation must be an object.`)
  const observedKeys = Object.keys(observed).sort()
  if (observedKeys.length !== 2 || observedKeys[0] !== "adapters" || observedKeys[1] !== "serialized") {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: the originating kit observation must hold exactly serialized and adapters.")
  }
  const serialized = observed["serialized"]
  const adapters = observed["adapters"]
  if (!plain(serialized) || !plain(adapters)) {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: the originating kit observation must hold serialized and adapters objects.")
  }
  const expected = expectedSerializedReference()
  const serializedKeys = Object.keys(serialized)
  const expectedKeys = Object.keys(expected)
  const allowedExtra = new Set(["options", "mcpStatus"])
  for (const key of serializedKeys) {
    if (!expectedKeys.includes(key) && !allowedExtra.has(key)) {
      throw new Error(`SYNTHETIC_FIXTURE_INVALID: the originating kit serialized fixture has an unexpected field ${key}.`)
    }
  }
  for (const key of expectedKeys) {
    if (!Object.hasOwn(serialized, key)) {
      throw new Error(`SYNTHETIC_FIXTURE_INVALID: the originating kit serialized fixture lacks ${key}.`)
    }
    if (!equalData(serialized[key], expected[key as keyof typeof expected])) {
      throw new Error(`SYNTHETIC_FIXTURE_INVALID: the originating kit serialized fixture ${key} differs from the independent reference.`)
    }
  }
  for (const key of allowedExtra) {
    if (Object.hasOwn(serialized, key) && !equalData(serialized[key], {})) {
      throw new Error(`SYNTHETIC_FIXTURE_INVALID: the originating kit serialized fixture ${key} is not the empty default.`)
    }
  }
  const adapterKeys = Object.keys(adapters).sort()
  if (adapterKeys.length !== 2 || adapterKeys[0] !== "answerAsk" || adapterKeys[1] !== "mcpCall") {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: the originating kit adapters are not the fixture's answerAsk and mcpCall.")
  }
  if (adapters["answerAsk"] !== metaviewAnswerAsk) {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: the originating kit answerAsk adapter is not the fixture's own callback.")
  }
  if (adapters["mcpCall"] !== callMetaviewMcp) {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: the originating kit mcpCall adapter is not the fixture's own callback.")
  }
}

export interface MetaviewFixtureAttempt {
  readonly tool: string
  readonly server: string
  readonly account: string
  readonly arguments: unknown
  ok: boolean
  error?: string | undefined
  output?: unknown
}

export interface MetaviewFixtureProvider {
  readonly state: Record<string, unknown>
  readonly effects: { readonly tool: string; readonly account: string; readonly arguments: unknown; readonly effect: SyntheticEffectInput }[]
  readonly attempts: MetaviewFixtureAttempt[]
  readonly tools: readonly Record<string, unknown>[]
  readonly ctx: ProviderHost
}

export interface MetaviewFixtureProviderOptions {
  readonly afterEffectFault?: ((tool: string) => boolean | undefined) | undefined
}

/** A ProviderHost over mutable fixture state, driven through the originating kit's observed tools and adapter. */
export function createMetaviewFixtureProvider(observed: MetaviewObservedFixture, options: MetaviewFixtureProviderOptions = {}): MetaviewFixtureProvider {
  verifyMetaviewObservedFixture(observed)
  const serialized = observed.serialized
  const fixtureCall = observed.adapters.mcpCall
  if (typeof fixtureCall !== "function") {
    throw new Error("SYNTHETIC_FIXTURE_INVALID: the observed fixture has no MCP adapter to consume")
  }
  const state = clone(serialized.state) as Record<string, unknown>
  const effects: MetaviewFixtureProvider["effects"] = []
  const attempts: MetaviewFixtureAttempt[] = []
  const credentials = { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" }
  const tools: Record<string, unknown>[] = []
  const hostTools: { readonly id: string; execute(input: unknown): Promise<unknown> }[] = []
  for (const alias of ALIASES) {
    const server = accountName(PLUGIN, alias)
    for (const toolSpec of serialized.mcpTools) {
      const id = toolAction(server, toolSpec.name)
      const execute = async (rawInput: unknown): Promise<unknown> => {
        const recorded = rawInput === undefined ? undefined : structuredClone(rawInput)
        const attempt: MetaviewFixtureAttempt = {
          tool: toolSpec.name,
          server,
          account: alias,
          arguments: recorded,
          ok: false,
        }
        attempts.push(attempt)
        const context: SyntheticProviderContext = {
          state,
          account: alias,
          credentials,
          recordEffect(effect) {
            effects.push({ tool: toolSpec.name, account: alias, arguments: recorded, effect })
            if (options.afterEffectFault?.(toolSpec.name) === true) {
              throw new Error("post-effect fault")
            }
          },
        }
        try {
          const output = await fixtureCall({ server, account: alias, tool: toolSpec.name, arguments: recorded as Readonly<Record<string, unknown>> }, context)
          attempt.ok = true
          attempt.output = clone(output)
          return output
        } catch (error) {
          attempt.error = error instanceof Error ? error.message : String(error)
          throw error
        }
      }
      const tool = {
        id,
        name: toolSpec.name,
        description: `Synthetic ${toolSpec.name} for ${alias}`,
        input: { type: "object" },
        output: { type: "object" },
        options: { namespace: server, permission: id, codemode: true },
        execute: async (input: unknown) => ({ output: await execute(input) }),
      }
      hostTools.push(tool)
      tools.push(tool)
    }
  }
  return {
    state,
    effects,
    attempts,
    tools,
    ctx: {
      tool: { list: async () => hostTools },
      mcp: {
        list: async () => ({
          data: ALIASES.map((alias) => ({
            name: accountName(PLUGIN, alias),
            status: { status: "connected" as const },
          })),
        }),
      },
    } as unknown as ProviderHost,
  }
}
