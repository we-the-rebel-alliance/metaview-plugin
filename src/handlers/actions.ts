/**
 * The typed Metaview writes, each previewed and then committed (contract §8).
 *
 * Every pair has the same shape. The preview validates the input, writes nothing, and calls only `get_user_context` to
 * bind the stored plan to a one-way digest of the signed-in owner; it answers exactly the values the commit would send,
 * the account, whom it reaches and what changes, its structured cost, and the `planId` the commit takes. The commit
 * reads the stored plan, refuses one whose account, owner or values are not the ones this plugin produced, re-reads
 * `get_user_context` to confirm the signed-in owner has not changed, and runs the one Metaview MCP tool the pair
 * declares, answering `{ output, trust }` as §8 does.
 *
 * A paid write (notes, Reports message, sourcing search, or a screen plan change to sections or role context) has no
 * published USD price or credit count, no finite host spending ceiling and no provider-reported measured usage. Its
 * preview carries the contract's unknown-price cost shape in credits, and under `ask-changes` its commit prompts
 * freshly with that unknown price before dispatching the one vendor tool. Creating an AI field, saving a snippet,
 * resolving a job post suggestion and
 * changing only a screen's company context do not spend Metaview credits and stay available. Raw reads that can
 * evaluate AI fields or generate summaries on demand are called out with unknown cost; metadata-only source reads
 * stay free.
 *
 * The commit's account is the plan's own, resolved by the register from the plan it stored, so a plan made for one
 * alias can never be committed under another. Each commit method is mutating, so `ask-changes` prompts before the one
 * dispatch while `all` follows user rules, and the contract's plan journal accepts a plan once and replays a completed
 * answer without a second provider call. `submit_feedback` has no typed pair and is a mutating `send` raw tool.
 *
 * Idempotency keys are sent only where Metaview's own tool documents one: Reports messages carry a deterministic
 * `request_id` derived from their message and chat, and a job post resolve carries the caller's `request_id`. The
 * other five vendor tools document no such key; their single-use plan and the host's explicit commit ask are the
 * protection, and a failed or ambiguous dispatch is never retried automatically. Metaview validates nothing by
 * schema: its MCP tools take free-form objects and check them server side. Each handler therefore validates its own
 * input strictly, in the preview and again in the commit, and a free commit sends only the parameter names Metaview's
 * own tools document.
 */
import { createHash } from "node:crypto"
import { COMMIT_INPUT, type MethodCall, type MethodHandler, PLAN_MAX_BYTES, PLAN_OUTPUT, refusal, RegisterError } from "@we-the-rebel-alliance/plugin-contract/register"
import { APPLICATION_REVIEWS_SOURCE_ID, ownerDigest, SCREENS_SOURCE_ID, SOURCE_ID, type Provider } from "../provider/client.ts"

/** The capabilities a write may nudge: the conversations feed, the screens table and the Application Reviews table. */
const CONVERSATIONS = SOURCE_ID
const SCREENS = SCREENS_SOURCE_ID
const APPLICATION_REVIEWS = APPLICATION_REVIEWS_SOURCE_ID

/** The contract's own bounds, kept explicit: each is a check this file makes before a plan is stored. */
const MAX_CHANGES = 20
const MAX_CHANGE_CHARS = 500
const MAX_REACHES = 20
/** The most milliseconds one snippet may cover: five minutes. */
const MAX_CLIP_MS = 300_000
/** The largest conversation id Metaview's own schema takes for a snippet. */
const MAX_CONVERSATION_ID = 2_147_483_647

const plain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value.trim() : undefined)
const integer = (value: unknown): number | undefined => (typeof value === "number" && Number.isSafeInteger(value) ? value : undefined)

/** Refuse an input in the contract's one form. */
function invalid(what: string, next: string): never {
  throw new RegisterError(refusal("INPUT_INVALID", what, next))
}

/**
 * Re-run a commit's own checks on the values its plan carries. The caller supplied only a planId, so a plan whose
 * values no longer pass is `PLAN_INVALID`, never an input problem the caller could fix.
 */
function revalidated<T>(check: () => T): T {
  try {
    return check()
  } catch (error) {
    if (error instanceof RegisterError && error.refusal.code === "INPUT_INVALID") {
      throw new RegisterError(refusal("PLAN_INVALID", `the stored plan carries values this change refuses: ${error.refusal.what}`, "Plan the change again, then commit the new planId."))
    }
    throw error
  }
}

/** Refuse a plan this plugin did not make, or one whose account is not the commit's. */
function storedPlan(call: MethodCall, method: string): Record<string, unknown> {
  const plan = plain(call.plan) ? call.plan : {}
  const output = plain(plan["output"]) ? plan["output"] : {}
  if (plan["method"] !== method || text(output["account"]) !== call.account) {
    throw new RegisterError(refusal("PLAN_INVALID", `the stored plan is not the ${method} plan its preview answered`, "Plan the change again, then commit the new planId."))
  }
  return output
}

/**
 * One change sentence, clamped to the contract's 500-character bound. A person's own text can be longer than that
 * bound, so it is cut here rather than refused: the preview stays readable and the plan stays inside §8.
 */
function changeLine(line: string): string {
  const held = line.trim()
  return held.length <= MAX_CHANGE_CHARS ? held : `${held.slice(0, MAX_CHANGE_CHARS - 3)}...`
}

/** A free path's preview cost: no charge, no price units and no zero-dollar placeholder. */
function freeCost(note: string): Record<string, unknown> {
  return { class: "free", note }
}

/**
 * A paid path's preview cost: Metaview publishes no per-call price or credit count, so the preview carries the
 * contract's unknown-price shape in credits and never a zero-dollar placeholder.
 */
function unknownPaidCost(_method: string, _what: string): Record<string, unknown> {
  return { kind: "unknown", unit: "credits", note: "Metaview publishes no per-call price" }
}

/** The plan a preview answers, with its fields checked against the contract's own bounds before they are stored. */
function planAnswer(method: string, output: Record<string, unknown>, changes: readonly string[], reaches: readonly string[], cost: Record<string, unknown>): Record<string, unknown> {
  const lines = changes.map(changeLine)
  if (lines.length === 0 || lines.length > MAX_CHANGES) {
    throw new RegisterError(refusal("PLAN_INVALID", `the ${method} preview names ${lines.length} changes, and the contract allows 1 to ${MAX_CHANGES}`, "Report it to the plugin's maintainers."))
  }
  for (const line of lines) {
    if (line === "") throw new RegisterError(refusal("PLAN_INVALID", `the ${method} preview names an empty change`, "Report it to the plugin's maintainers."))
  }
  const answer: Record<string, unknown> = {
    method,
    output,
    ...(reaches.length === 0 ? {} : { reaches: reaches.slice(0, MAX_REACHES).map((id) => ({ id })) }),
    changes: lines,
    cost,
    trust: "untrusted" as const,
  }
  // The register stores the plan as JSON under one byte limit, and a person's text is multi-byte: a plan that would
  // not fit is refused here, as the input problem it is, rather than stored and refused at commit time.
  const size = Buffer.byteLength(JSON.stringify(answer))
  if (size >= PLAN_MAX_BYTES) {
    invalid(`the plan is ${size} bytes of JSON, at or over the contract's ${PLAN_MAX_BYTES}-byte limit`, "Shorten the text the plan carries, then plan the change again.")
  }
  return answer
}

/** Read the one-way digest of the account's current signed-in Metaview owner. */
async function ownerDigestOf(parts: ActionParts, call: MethodCall): Promise<string> {
  const identity = await parts.provider.identity(call.account, call)
  return ownerDigest(identity.owner.id)
}

/** Refuse a commit whose stored plan lacks an owner binding or whose alias now resolves to a different owner. */
async function verifyOwner(parts: ActionParts, call: MethodCall): Promise<void> {
  const plan = plain(call.plan) ? call.plan : {}
  const expected = text(plan["ownerDigest"])
  if (expected === undefined || !/^[0-9a-f]{16}$/.test(expected)) {
    throw new RegisterError(refusal("PLAN_INVALID", "the stored plan carries no signed-in owner binding", "Plan the change again, then commit the new planId."))
  }
  const current = await ownerDigestOf(parts, call)
  if (current !== expected) {
    throw new RegisterError(
      refusal("ACCOUNT_MISMATCH", `the ${call.account} account is signed in as a different Metaview owner than when the plan was previewed`, "Plan the change again under the current account, then commit the new planId."),
    )
  }
}

/** Build a plan answer and bind it privately to the signed-in owner's digest (stripped from public PLAN_OUTPUT). */
async function planFor(
  parts: ActionParts,
  call: MethodCall,
  method: string,
  output: Record<string, unknown>,
  changes: readonly string[],
  reaches: readonly string[],
  cost: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const answer = planAnswer(method, output, changes, reaches, cost)
  const bound = { ...answer, ownerDigest: await ownerDigestOf(parts, call) }
  const size = Buffer.byteLength(JSON.stringify(bound))
  if (size >= PLAN_MAX_BYTES) {
    invalid(`the plan is ${size} bytes of JSON, at or over the contract's ${PLAN_MAX_BYTES}-byte limit`, "Shorten the text the plan carries, then plan the change again.")
  }
  return bound
}

/** The one id a tool answer reports, when it names one. */
function idIn(answer: unknown, keys: readonly string[]): string | undefined {
  if (!plain(answer)) return undefined
  const levels = [answer, plain(answer["data"]) ? (answer["data"] as Record<string, unknown>) : {}]
  for (const level of levels) {
    for (const key of keys) {
      const found = text(level[key])
      if (found !== undefined) return found
    }
  }
  return undefined
}

/** What a write handler needs: the provider. The register owns the account and the plan. */
export interface ActionParts {
  readonly provider: Provider
}

/** A person's own text, cut so that a change stays inside its bound. */
function quote(value: string, room: number): string {
  return value.length <= room ? value : `${value.slice(0, Math.max(1, room - 1))}…`
}

// ---------------------------------------------------------------------------------------------------------------
// AI notes for one conversation
// ---------------------------------------------------------------------------------------------------------------

const NOTE_TEMPLATES = [
  "question_and_answer",
  "conversational",
  "recruiter_screen",
  "generic_debrief",
  "team_role_debrief",
  "technical_role_debrief",
  "intake_call",
  "candidate_pack",
  "custom_definition",
  "coding_interview",
  "system_design_interview",
  "role_alignment",
  "client_call",
  "screening_scorecard",
] as const

const COMMIT_NOTES = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    conversationId: { type: "string", minLength: 1, title: "Conversation" },
    template: { type: "string", enum: [...NOTE_TEMPLATES], title: "Template" },
    templateDefinitionId: { type: "string", minLength: 1, title: "Custom template" },
    queued: { type: "boolean", title: "Queued" },
    status: { type: "string", title: "Metaview status" },
  },
  required: ["account", "conversationId", "queued"],
  additionalProperties: false,
} as const

const NOTES_INPUT = {
  type: "object",
  title: "AI notes for a conversation",
  description: "One conversation, and the notes template to write its notes with.",
  properties: {
    conversationId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Conversation",
      description: "The conversation to write notes for, by its Metaview id as a string. It must have a transcript.",
    },
    template: {
      type: "string",
      enum: [...NOTE_TEMPLATES],
      title: "Template",
      description: "The notes template to use. Omit it to let Metaview pick the best template for the conversation.",
    },
    templateDefinitionId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Custom template",
      description: "The custom notes template to use, from list_note_templates. Required when template is custom_definition, and refused with any other template.",
    },
  },
  required: ["conversationId"],
  additionalProperties: false,
} as const

interface NotesValues {
  readonly conversationId: string
  readonly template?: string
  readonly templateDefinitionId?: string
}

/** The values a notes plan and its commit both accept, validated the same way in both. */
function notesValues(input: Record<string, unknown>, next: string): NotesValues {
  const conversationId = text(input["conversationId"])
  if (conversationId === undefined || conversationId.length > 200) {
    invalid("the notes name no conversation id, or one over 200 characters", next)
  }
  const template = text(input["template"])
  const definition = text(input["templateDefinitionId"])
  if (template !== undefined && !(NOTE_TEMPLATES as readonly string[]).includes(template)) {
    invalid(`the notes name the template ${template}, which Metaview does not offer`, next)
  }
  if (definition !== undefined && definition.length > 200) invalid("the custom notes template id is over 200 characters", next)
  if (template === "custom_definition" && definition === undefined) invalid("the notes name the custom_definition template and no custom template", next)
  if (template !== "custom_definition" && definition !== undefined) {
    invalid("the notes name a custom template beside another template, and Metaview takes one or the other", next)
  }
  return { conversationId, ...(template === undefined ? {} : { template }), ...(definition === undefined ? {} : { templateDefinitionId: definition }) }
}

/** `plan_notes`: preview new AI notes for one conversation. */
export function createPlanNotesHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview writing new AI notes for one Metaview conversation, with a template or the one Metaview picks; nothing is written. " +
      "The preview shows the unknown-price credit cost; commit_notes asks freshly before it writes.",
    input: NOTES_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = notesValues(input, "Pass conversationId, and template or templateDefinitionId, as the action's schema describes.")
      return planFor(
        parts,
        call,
        "commit_notes",
        {
          account: call.account,
          conversationId: values.conversationId,
          ...(values.template === undefined ? {} : { template: values.template }),
          ...(values.templateDefinitionId === undefined ? {} : { templateDefinitionId: values.templateDefinitionId }),
          queued: true,
        },
        [
          `Write new AI notes for conversation ${values.conversationId}${values.template === undefined ? " with the template Metaview picks" : ` with the ${values.template} template`}.`,
          "The earlier notes stay as a version the workspace can revert to, and everyone who can see the conversation sees the new notes.",
        ],
        [],
        unknownPaidCost("commit_notes", "writes notes that spend the workspace's plan or credits, with no published USD price, credit count or finite bound"),
      )
    },
  }
}

/** `commit_notes`: write the notes plan_notes previewed, with `generate_notes`. */
export function createCommitNotesHandler(parts: ActionParts): MethodHandler {
  return {
    description: "Commit a plan_notes: write the AI notes it previewed with generate_notes, as the account's own Metaview user. It takes only the planId plan_notes answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_NOTES, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_notes")
      const values = revalidated(() => notesValues(output, "Plan the notes again, then commit the new planId."))
      await verifyOwner(parts, call)
      const answer = await parts.provider.tool(
        call.account,
        "generate_notes",
        {
          conversation_id: values.conversationId,
          ...(values.template === undefined ? {} : { template: values.template }),
          ...(values.templateDefinitionId === undefined ? {} : { template_definition_id: values.templateDefinitionId }),
          rationale: "Write new AI notes because the signed-in user asked for them.",
        },
        call,
      )
      const status = idIn(answer, ["status"])
      await call.bus.emit("changed", { capability: CONVERSATIONS, account: call.account, reason: "notes" })
      return {
        output: {
          account: call.account,
          conversationId: values.conversationId,
          ...(values.template === undefined ? {} : { template: values.template }),
          ...(values.templateDefinitionId === undefined ? {} : { templateDefinitionId: values.templateDefinitionId }),
          queued: true,
          ...(status === undefined ? {} : { status }),
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// A snippet of one conversation
// ---------------------------------------------------------------------------------------------------------------

const SHARE_SCOPES = ["anyone_in_org", "anyone_with_link"] as const

const COMMIT_SNIPPET = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    conversationId: { type: "integer", minimum: 1, maximum: MAX_CONVERSATION_ID, title: "Conversation" },
    startMs: { type: "integer", minimum: 0, title: "Start" },
    endMs: { type: "integer", minimum: 1, title: "End" },
    title: { type: "string", minLength: 1, title: "Title" },
    note: { type: "string", minLength: 1, title: "Note" },
    shareScope: { type: "string", enum: [...SHARE_SCOPES], title: "Share scope" },
    snippetId: { type: "string", minLength: 1, title: "Snippet" },
    shareUrl: { type: "string", minLength: 1, title: "Share link" },
    snippetsTabUrl: { type: "string", minLength: 1, title: "Snippets tab" },
    created: { type: "boolean", title: "Created" },
  },
  required: ["account", "conversationId", "startMs", "endMs", "shareScope", "created"],
  additionalProperties: false,
} as const

const SNIPPET_INPUT = {
  type: "object",
  title: "A snippet of one conversation",
  description: "One clip of one conversation and the word on who can open its share link.",
  properties: {
    conversationId: {
      type: "integer",
      minimum: 1,
      maximum: MAX_CONVERSATION_ID,
      title: "Conversation",
      description: "The conversation the clip comes from, by its Metaview id.",
    },
    startMs: { type: "integer", minimum: 0, title: "Start", description: "Where the clip starts, in milliseconds from the start of the conversation." },
    endMs: { type: "integer", minimum: 1, title: "End", description: "Where the clip ends, in milliseconds. The clip is at most five minutes." },
    title: { type: "string", minLength: 1, maxLength: 120, title: "Title", description: "A short title, at most seven words. Omit it and Metaview writes one, more slowly." },
    note: { type: "string", minLength: 1, maxLength: 500, title: "Note", description: "One sentence on what the moment reveals and why it matters." },
    shareScope: {
      type: "string",
      enum: [...SHARE_SCOPES],
      title: "Share scope",
      description: "Who can open the share link. anyone_in_org is the default and opens for signed-in workspace members; anyone_with_link is public and takes an explicit request.",
    },
  },
  required: ["conversationId", "startMs", "endMs"],
  additionalProperties: false,
} as const

interface SnippetValues {
  readonly conversationId: number
  readonly startMs: number
  readonly endMs: number
  readonly title?: string
  readonly note?: string
  readonly shareScope: string
}

/** The values a snippet plan and its commit both accept, validated the same way in both. */
function snippetValues(input: Record<string, unknown>, next: string): SnippetValues {
  const conversationId = integer(input["conversationId"])
  const startMs = integer(input["startMs"])
  const endMs = integer(input["endMs"])
  if (conversationId === undefined || conversationId < 1) invalid("the snippet names no conversation id, or one that is not a whole number", next)
  if (conversationId > MAX_CONVERSATION_ID) invalid(`the snippet names conversation ${conversationId}, over Metaview's largest of ${MAX_CONVERSATION_ID}`, next)
  if (startMs === undefined || startMs < 0) invalid("the snippet names no start, or one before the conversation", next)
  if (endMs === undefined || endMs <= startMs) invalid("the snippet's end is not after its start", next)
  if (endMs - startMs > MAX_CLIP_MS) invalid(`the snippet covers ${endMs - startMs} milliseconds, and Metaview takes at most ${MAX_CLIP_MS}`, next)
  const title = text(input["title"])
  const note = text(input["note"])
  if (title !== undefined && title.length > 120) invalid("the snippet's title is over 120 characters", next)
  if (note !== undefined && note.length > 500) invalid("the snippet's note is over 500 characters", next)
  const scope = text(input["shareScope"]) ?? "anyone_in_org"
  if (!(SHARE_SCOPES as readonly string[]).includes(scope)) invalid(`the snippet's share scope is ${scope}, which Metaview does not offer`, next)
  return {
    conversationId,
    startMs,
    endMs,
    ...(title === undefined ? {} : { title }),
    ...(note === undefined ? {} : { note }),
    shareScope: scope,
  }
}

/** `plan_snippet`: preview one clip of one conversation. */
export function createPlanSnippetHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview saving one clip of one Metaview conversation as a snippet, with its title, its note and who can open its share link; nothing is saved. " +
      "It answers the planId commit_snippet commits.",
    input: SNIPPET_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = snippetValues(input, "Pass conversationId, startMs and endMs, as the action's schema describes.")
      const from = (values.startMs / 1000).toFixed(1)
      const to = (values.endMs / 1000).toFixed(1)
      return planFor(
        parts,
        call,
        "commit_snippet",
        {
          account: call.account,
          conversationId: values.conversationId,
          startMs: values.startMs,
          endMs: values.endMs,
          ...(values.title === undefined ? {} : { title: values.title }),
          ...(values.note === undefined ? {} : { note: values.note }),
          shareScope: values.shareScope,
          created: true,
        },
        [
          `Save the clip from ${from} s to ${to} s of conversation ${values.conversationId} as a snippet${values.title === undefined ? "" : ` titled "${quote(values.title, 120)}"`}.`,
          values.shareScope === "anyone_with_link"
            ? "The share link opens for anyone who has it, with no sign-in, so the clip is public."
            : "The share link opens for signed-in members of the workspace only.",
        ],
        [],
        freeCost("Saving a snippet is free; Metaview's own limits apply, and its clip renders about a minute after the call."),
      )
    },
  }
}

/** `commit_snippet`: save the free snippet plan_snippet previewed, with `create_snippet`. */
export function createCommitSnippetHandler(parts: ActionParts): MethodHandler {
  return {
    description: "Commit a plan_snippet: save the clip it previewed with create_snippet, as the account's own Metaview user. It takes only the planId plan_snippet answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_SNIPPET, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_snippet")
      const values = revalidated(() => snippetValues(output, "Plan the snippet again, then commit the new planId."))
      await verifyOwner(parts, call)
      const answer = await parts.provider.tool(
        call.account,
        "create_snippet",
        {
          conversation_id: values.conversationId,
          start_ms: values.startMs,
          end_ms: values.endMs,
          ...(values.title === undefined ? {} : { title: values.title }),
          ...(values.note === undefined ? {} : { note: values.note }),
          share_scope: values.shareScope,
          rationale: "Save one clip as a snippet because the signed-in user asked for it.",
        },
        call,
      )
      const snippet = plain(answer) && plain(answer["snippet"]) ? (answer["snippet"] as Record<string, unknown>) : {}
      const snippetId = idIn(answer, ["snippet_id"]) ?? text(snippet["snippet_id"])
      const shareLink = plain(answer) && plain(answer["share_link"]) ? (answer["share_link"] as Record<string, unknown>) : {}
      const shareUrl = idIn(shareLink, ["url"])
      const tab = text(plain(answer) ? answer["snippets_tab_url"] : undefined)
      await call.bus.emit("changed", { capability: CONVERSATIONS, account: call.account, reason: "snippet" })
      return {
        output: {
          account: call.account,
          conversationId: values.conversationId,
          startMs: values.startMs,
          endMs: values.endMs,
          ...(values.title === undefined ? {} : { title: values.title }),
          ...(values.note === undefined ? {} : { note: values.note }),
          shareScope: values.shareScope,
          ...(snippetId === undefined ? {} : { snippetId }),
          ...(shareUrl === undefined ? {} : { shareUrl }),
          ...(tab === undefined ? {} : { snippetsTabUrl: tab }),
          created: true,
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// A message to the Reports agent
// ---------------------------------------------------------------------------------------------------------------

/** The most characters one Reports message takes, as the live tool documents it. */
const MAX_REPORT_MESSAGE_CHARS = 20_000

const COMMIT_REPORT_MESSAGE = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    message: { type: "string", minLength: 1, title: "Message" },
    chatId: { type: "string", minLength: 1, title: "Reports chat" },
    requestId: { type: "string", minLength: 1, title: "Request key" },
    chatUrl: { type: "string", minLength: 1, title: "Reports chat link" },
    sent: { type: "boolean", title: "Sent" },
  },
  required: ["account", "message", "requestId", "sent"],
  additionalProperties: false,
} as const

const REPORT_MESSAGE_INPUT = {
  type: "object",
  title: "A message to the Reports agent",
  description: "One instruction for Metaview's Reports agent: a new report, or a refinement of one report chat.",
  properties: {
    message: {
      type: "string",
      minLength: 1,
      maxLength: MAX_REPORT_MESSAGE_CHARS,
      title: "Message",
      description: "The report to build or the refinement to make: its filters, columns and grouping. The agent runs for minutes and saves tables, charts or pages in Metaview.",
    },
    chatId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Reports chat",
      description: "The existing Reports chat to refine, by the id search_reports or an earlier message answered. Omit it to start a new chat.",
    },
  },
  required: ["message"],
  additionalProperties: false,
} as const

interface ReportMessageValues {
  readonly message: string
  readonly chatId?: string
}

/** The values a Reports message plan and its commit both accept, validated the same way in both. */
function reportMessageValues(input: Record<string, unknown>, next: string): ReportMessageValues {
  const message = text(input["message"])
  if (message === undefined) invalid("the Reports message is empty", next)
  if (message.length > MAX_REPORT_MESSAGE_CHARS) invalid(`the Reports message is over ${MAX_REPORT_MESSAGE_CHARS} characters`, next)
  const chatId = text(input["chatId"])
  if (chatId !== undefined && chatId.length > 200) invalid("the Reports chat id is over 200 characters", next)
  return { message, ...(chatId === undefined ? {} : { chatId }) }
}

/**
 * The request key a Reports message carries. It is fixed by what the message says and the chat it goes to, so a
 * retried call delivers one message and never two, and a different message is a new one.
 */
function requestIdOf(values: ReportMessageValues): string {
  const digest = createHash("sha256").update(`${values.chatId ?? "new"}\u0000${values.message}`).digest("hex")
  return `metaview-${digest.slice(0, 32)}`
}

/** `plan_report_message`: preview one message to the Reports agent. */
export function createPlanReportMessageHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview one message to Metaview's Reports agent, which builds or refines saved tables, charts and pages; nothing is sent. " +
      "The preview shows the unknown-price credit cost; commit_report_message asks freshly before it sends.",
    input: REPORT_MESSAGE_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = reportMessageValues(input, "Pass message, and chatId to refine an existing chat, as the action's schema describes.")
      return planFor(
        parts,
        call,
        "commit_report_message",
        {
          account: call.account,
          message: values.message,
          ...(values.chatId === undefined ? {} : { chatId: values.chatId }),
          requestId: requestIdOf(values),
          sent: true,
        },
        [
          values.chatId === undefined
            ? `Start a Reports chat with the request "${quote(values.message, 240)}".`
            : `Send Reports chat ${values.chatId} the request "${quote(values.message, 240)}".`,
          "The agent runs for minutes and saves tables, charts and pages in Metaview, where every workspace member who can see reports reads them. It reaches no candidate by itself.",
        ],
        [],
        unknownPaidCost("commit_report_message", "sends a Reports message whose agent spends the workspace's plan or credits, with no published USD price, credit count or finite bound"),
      )
    },
  }
}

/** `commit_report_message`: send the Reports message plan_report_message previewed, with `send_reports_message`. */
export function createCommitReportMessageHandler(parts: ActionParts): MethodHandler {
  return {
    description: "Commit a plan_report_message: send the Reports message it previewed with send_reports_message, as the account's own Metaview user. It takes only the planId plan_report_message answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_REPORT_MESSAGE, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_report_message")
      const values = revalidated(() => reportMessageValues(output, "Plan the message again, then commit the new planId."))
      const requestId = requestIdOf(values)
      if (text(output["requestId"]) !== requestId) {
        throw new RegisterError(refusal("PLAN_INVALID", "the stored plan carries a request key that does not match its message", "Plan the message again, then commit the new planId."))
      }
      await verifyOwner(parts, call)
      const answer = await parts.provider.tool(
        call.account,
        "send_reports_message",
        {
          message: values.message,
          ...(values.chatId === undefined ? {} : { chat_id: values.chatId }),
          request_id: requestId,
          rationale: "Send one Reports message because the signed-in user asked for it.",
        },
        call,
      )
      const chatId = values.chatId ?? idIn(answer, ["chat_id"])
      const chatUrl = idIn(answer, ["url", "chat_url"])
      return {
        output: {
          account: call.account,
          message: values.message,
          ...(chatId === undefined ? {} : { chatId }),
          requestId,
          ...(chatUrl === undefined ? {} : { chatUrl }),
          sent: true,
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// An AI field
// ---------------------------------------------------------------------------------------------------------------

const VALUE_TYPES = ["single_line_text", "long_text", "list", "number", "currency", "date", "boolean"] as const

const COMMIT_AI_FIELD = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    name: { type: "string", minLength: 1, title: "Name" },
    prompt: { type: "string", minLength: 1, title: "Prompt" },
    valueType: { type: "string", enum: [...VALUE_TYPES], title: "Value type" },
    chatId: { type: "string", minLength: 1, title: "Reports chat" },
    fieldId: { type: "string", minLength: 1, title: "AI field" },
    created: { type: "boolean", title: "Created" },
  },
  required: ["account", "name", "prompt", "valueType", "created"],
  additionalProperties: false,
} as const

const AI_FIELD_INPUT = {
  type: "object",
  title: "An AI field",
  description: "One AI field, the instruction it runs on every conversation and the type of value it answers. Pass fieldId to update an existing field.",
  properties: {
    name: { type: "string", minLength: 1, maxLength: 200, title: "Name", description: "The field name a person reads, such as Candidate salary expectation." },
    prompt: {
      type: "string",
      minLength: 1,
      maxLength: 2000,
      title: "Prompt",
      description: "The instruction on what to extract from each transcript. Metaview assesses and improves it before it saves the field.",
    },
    valueType: {
      type: "string",
      enum: [...VALUE_TYPES],
      title: "Value type",
      description: "The type of value the field answers. Prefer boolean, number or single_line_text so the values can be filtered and grouped.",
    },
    chatId: { type: "string", minLength: 1, maxLength: 200, title: "Reports chat", description: "The Reports chat the field belongs to. Omit it and Metaview starts a report named after the field." },
    fieldId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "AI field",
      description: "Field ID of an existing AI field to update ('AI:<uuid>'); omit to create a new field. Updating clears existing results and triggers re-analysis on the next query.",
    },
  },
  required: ["name", "prompt", "valueType"],
  additionalProperties: false,
} as const

interface FieldValues {
  readonly name: string
  readonly prompt: string
  readonly valueType: string
  readonly chatId?: string
  readonly fieldId?: string
}

/** The values an AI field plan and its commit both accept, validated the same way in both. */
function fieldValues(input: Record<string, unknown>, next: string): FieldValues {
  const name = text(input["name"])
  const prompt = text(input["prompt"])
  const valueType = text(input["valueType"])
  if (name === undefined) invalid("the AI field has no name", next)
  if (name.length > 200) invalid("the AI field's name is over 200 characters", next)
  if (prompt === undefined) invalid("the AI field has no prompt", next)
  if (prompt.length > 2000) invalid("the AI field's prompt is over 2000 characters", next)
  if (valueType === undefined || !(VALUE_TYPES as readonly string[]).includes(valueType)) {
    invalid(`the AI field's value type is ${valueType === undefined ? "missing" : valueType}, which Metaview does not offer`, next)
  }
  const chatId = text(input["chatId"])
  if (chatId !== undefined && chatId.length > 200) invalid("the AI field's Reports chat id is over 200 characters", next)
  const fieldId = text(input["fieldId"])
  if (fieldId !== undefined && fieldId.length > 200) invalid("the AI field id is over 200 characters", next)
  return { name, prompt, valueType, ...(chatId === undefined ? {} : { chatId }), ...(fieldId === undefined ? {} : { fieldId }) }
}

/** `plan_ai_field`: preview creating or updating one AI field. */
export function createPlanAiFieldHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview creating one AI field in Metaview, or updating an existing one with fieldId, with the instruction it runs on every conversation and the type of value it answers; nothing changes. " +
      "It answers the planId commit_ai_field commits.",
    input: AI_FIELD_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = fieldValues(input, "Pass name, prompt and valueType (and fieldId to update an existing field), as the action's schema describes.")
      const updating = values.fieldId !== undefined
      return planFor(
        parts,
        call,
        "commit_ai_field",
        {
          account: call.account,
          name: values.name,
          prompt: values.prompt,
          valueType: values.valueType,
          ...(values.chatId === undefined ? {} : { chatId: values.chatId }),
          ...(values.fieldId === undefined ? {} : { fieldId: values.fieldId }),
          created: !updating,
        },
        updating
          ? [
              `Update the existing AI field ${values.fieldId} ("${quote(values.name, 120)}") to type ${values.valueType}; its existing answers are cleared and re-analysed on the next query.`,
              `It answers: "${quote(values.prompt, 240)}". Metaview may improve the instruction before it saves the field, so the stored prompt can differ.`,
              "Every workspace member who can see the field sees the updated field, and its values are worked out on every conversation as the field is read.",
            ]
          : [
              `Create the AI field "${quote(values.name, 120)}" of type ${values.valueType} over ${values.chatId === undefined ? "a new report named after the field" : `report ${values.chatId}`}.`,
              `It answers: "${quote(values.prompt, 240)}". Metaview may improve the instruction before it saves the field, so the stored prompt can differ.`,
              "Every workspace member who can see the report sees the new field, and its values are worked out on every conversation as the field is read.",
            ],
        [],
        freeCost(
          updating
            ? "Updating an AI field is free; reading its values over many conversations can spend the workspace's plan or credits, and that read has no published price, finite bound or measured usage here."
            : "Creating an AI field is free; reading its values over many conversations can spend the workspace's plan or credits, and that read has no published price, finite bound or measured usage here.",
        ),
      )
    },
  }
}

/** `commit_ai_field`: create or update the free field plan_ai_field previewed, with `create_ai_field`. */
export function createCommitAiFieldHandler(parts: ActionParts): MethodHandler {
  return {
    description: "Commit a plan_ai_field: create or update the field it previewed with create_ai_field, as the account's own Metaview user. It takes only the planId plan_ai_field answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_AI_FIELD, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_ai_field")
      const values = revalidated(() => fieldValues(output, "Plan the AI field again, then commit the new planId."))
      await verifyOwner(parts, call)
      const answer = await parts.provider.tool(
        call.account,
        "create_ai_field",
        {
          name: values.name,
          prompt: values.prompt,
          value_type: values.valueType,
          ...(values.chatId === undefined ? {} : { chat_id: values.chatId }),
          ...(values.fieldId === undefined ? {} : { field_id: values.fieldId }),
          rationale: values.fieldId === undefined ? "Create one AI field because the signed-in user asked for it." : "Update one AI field because the signed-in user asked for it.",
        },
        call,
      )
      const fieldId = values.fieldId ?? idIn(answer, ["field_id", "id"])
      const chatId = idIn(answer, ["chat_id"])
      return {
        output: {
          account: call.account,
          name: values.name,
          prompt: values.prompt,
          valueType: values.valueType,
          ...(values.chatId !== undefined ? { chatId: values.chatId } : chatId === undefined ? {} : { chatId }),
          ...(fieldId === undefined ? {} : { fieldId }),
          created: values.fieldId === undefined,
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// A sourcing search
// ---------------------------------------------------------------------------------------------------------------

const SEARCH_TYPES = ["agent", "research"] as const

const COMMIT_SOURCING = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    message: { type: "string", minLength: 1, title: "Brief" },
    searchId: { type: "string", minLength: 1, title: "Search" },
    type: { type: "string", enum: [...SEARCH_TYPES], title: "Search type" },
    connectionIds: { type: "array", maxItems: 100, items: { type: "string", minLength: 1, maxLength: 200 }, title: "Connectors" },
    sent: { type: "boolean", title: "Sent" },
  },
  required: ["account", "message", "sent"],
  additionalProperties: false,
} as const

const SOURCING_INPUT = {
  type: "object",
  title: "A sourcing search brief",
  description: "One message to the sourcing agent: a new brief, or a refinement of one search.",
  properties: {
    message: {
      type: "string",
      minLength: 1,
      maxLength: 10000,
      title: "Brief",
      description: "The role and its key constraints, or a refinement of an existing search. Keep it short: the agent writes the profile itself.",
    },
    searchId: { type: "string", minLength: 1, maxLength: 200, title: "Search", description: "The existing search to refine. Omit it to start a new search, at most one per role." },
    type: {
      type: "string",
      enum: [...SEARCH_TYPES],
      title: "Search type",
      description: "agent for a candidate search, research for market or talent research. It applies only to a new search and cannot change afterwards.",
    },
    connectionIds: {
      type: "array",
      maxItems: 100,
      items: { type: "string", minLength: 1, maxLength: 200 },
      title: "Connectors",
      description: "Full selection of connector UUIDs from list_connectors for this search. Omit to preserve selection (new searches start empty); [] disables all connectors. Selection applies to the whole search, including future turns.",
    },
  },
  required: ["message"],
  additionalProperties: false,
} as const

interface SourcingValues {
  readonly message: string
  readonly searchId?: string
  readonly type?: string
  readonly connectionIds?: readonly string[]
}

/** The values a sourcing plan and its commit both accept, validated the same way in both. */
function sourcingValues(input: Record<string, unknown>, next: string): SourcingValues {
  const message = text(input["message"])
  if (message === undefined) invalid("the sourcing brief is empty", next)
  if (message.length > 10_000) invalid("the sourcing brief is over 10000 characters", next)
  const searchId = text(input["searchId"])
  if (searchId !== undefined && searchId.length > 200) invalid("the search id is over 200 characters", next)
  const type = text(input["type"])
  if (type !== undefined && !(SEARCH_TYPES as readonly string[]).includes(type)) invalid(`the search type is ${type}, which Metaview does not offer`, next)
  if (type !== undefined && searchId !== undefined) invalid("a search type applies only to a new search, and this one refines an existing search", next)
  let connectionIds: string[] | undefined
  if (input["connectionIds"] !== undefined) {
    const raw = input["connectionIds"]
    if (!Array.isArray(raw) || raw.length > 100) invalid("connectionIds must be a list of at most 100 connector ids", next)
    connectionIds = []
    for (const entry of raw) {
      const id = text(entry)
      if (id === undefined || id.length > 200) invalid("each connector id in connectionIds must be a non-empty string of at most 200 characters", next)
      connectionIds.push(id)
    }
  }
  return {
    message,
    ...(searchId === undefined ? {} : { searchId }),
    ...(type === undefined ? {} : { type }),
    ...(connectionIds === undefined ? {} : { connectionIds }),
  }
}

/** `plan_sourcing_search`: preview one sourcing message. */
export function createPlanSourcingHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview one message to Metaview's sourcing agent: a new search brief, or a refinement of one existing search; nothing is sent. " +
      "The preview shows the unknown-price credit cost; commit_sourcing_search asks freshly before it sends.",
    input: SOURCING_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = sourcingValues(input, "Pass message, and searchId, type or connectionIds when they apply, as the action's schema describes.")
      const where = values.searchId === undefined ? `Start a new ${values.type ?? "agent"} search` : `Refine sourcing search ${values.searchId}`
      const changes = [
        `${where} with the brief "${quote(values.message, 300)}".`,
        ...(values.connectionIds === undefined
          ? []
          : [
              values.connectionIds.length === 0
                ? "Disable all connected data sources for this search, including future turns."
                : `Set connected data sources for this search (including future turns) to: ${values.connectionIds.join(", ")}.`,
            ]),
        "The sourcing agent runs for minutes and its candidates appear in the workspace the signed-in user can see. It reaches no candidate by itself.",
      ]
      return planFor(
        parts,
        call,
        "commit_sourcing_search",
        {
          account: call.account,
          message: values.message,
          ...(values.searchId === undefined ? {} : { searchId: values.searchId }),
          ...(values.type === undefined ? {} : { type: values.type }),
          ...(values.connectionIds === undefined ? {} : { connectionIds: values.connectionIds }),
          sent: true,
        },
        changes,
        [],
        unknownPaidCost("commit_sourcing_search", "starts a sourcing agent that spends the workspace's plan or credits, with no published USD price, credit count or finite bound"),
      )
    },
  }
}

/** `commit_sourcing_search`: send the sourcing brief plan_sourcing_search previewed, with `send_sourcing_message`. */
export function createCommitSourcingHandler(parts: ActionParts): MethodHandler {
  return {
    description: "Commit a plan_sourcing_search: send the sourcing brief it previewed with send_sourcing_message, as the account's own Metaview user. It takes only the planId plan_sourcing_search answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_SOURCING, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_sourcing_search")
      const values = revalidated(() => sourcingValues(output, "Plan the search again, then commit the new planId."))
      await verifyOwner(parts, call)
      const answer = await parts.provider.tool(
        call.account,
        "send_sourcing_message",
        {
          message: values.message,
          ...(values.searchId === undefined ? {} : { search_id: values.searchId }),
          ...(values.type === undefined ? {} : { type: values.type }),
          ...(values.connectionIds === undefined ? {} : { mcp_connection_ids: values.connectionIds }),
          rationale: "Send one sourcing brief because the signed-in user asked for it.",
        },
        call,
      )
      const searchId = values.searchId ?? idIn(answer, ["search_id"])
      return {
        output: {
          account: call.account,
          message: values.message,
          ...(searchId === undefined ? {} : { searchId }),
          ...(values.type === undefined ? {} : { type: values.type }),
          ...(values.connectionIds === undefined ? {} : { connectionIds: values.connectionIds }),
          sent: true,
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// A job post suggestion
// ---------------------------------------------------------------------------------------------------------------

const SUGGESTION_ACTIONS = ["accept", "reject"] as const

const COMMIT_JOB_POST = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    jobPostId: { type: "string", minLength: 1, title: "Job post" },
    commentId: { type: "string", minLength: 1, title: "Suggestion" },
    action: { type: "string", enum: [...SUGGESTION_ACTIONS], title: "Action" },
    baseVersionId: { type: "string", minLength: 1, title: "Base version" },
    baseVersionOperationsCount: { type: "integer", minimum: 0, title: "Base version operations" },
    requestId: { type: "string", minLength: 1, title: "Request key" },
    resolved: { type: "boolean", title: "Resolved" },
  },
  required: ["account", "jobPostId", "commentId", "action", "baseVersionId", "baseVersionOperationsCount", "requestId", "resolved"],
  additionalProperties: false,
} as const

const JOB_POST_INPUT = {
  type: "object",
  title: "A job post suggestion",
  description: "One suggestion on one job post, and the version it applies to.",
  properties: {
    jobPostId: { type: "string", minLength: 1, maxLength: 200, title: "Job post", description: "The editable job post, by the id list_job_posts gives." },
    commentId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Suggestion",
      description: "The suggestion's comment id, as get_job_post_thread names it. It is the comment, not its thread.",
    },
    action: { type: "string", enum: [...SUGGESTION_ACTIONS], title: "Action", description: "accept applies the suggestion to the post; reject dismisses it." },
    baseVersionId: { type: "string", minLength: 1, maxLength: 200, title: "Base version", description: "The version id get_job_post_thread returned with the thread." },
    baseVersionOperationsCount: {
      type: "integer",
      minimum: 0,
      title: "Base version operations",
      description: "The operation count returned with that same version id. Metaview refuses a resolve that does not match it.",
    },
    requestId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Request key",
      description: "A unique key for this action, reused unchanged on a retry, so Metaview never resolves one suggestion twice.",
    },
  },
  required: ["jobPostId", "commentId", "action", "baseVersionId", "baseVersionOperationsCount", "requestId"],
  additionalProperties: false,
} as const

interface JobPostValues {
  readonly jobPostId: string
  readonly commentId: string
  readonly action: string
  readonly baseVersionId: string
  readonly baseVersionOperationsCount: number
  readonly requestId: string
}

/** The values a job post plan and its commit both accept, validated the same way in both. */
function jobPostValues(input: Record<string, unknown>, next: string): JobPostValues {
  const jobPostId = text(input["jobPostId"])
  const commentId = text(input["commentId"])
  const action = text(input["action"])
  const baseVersionId = text(input["baseVersionId"])
  const baseVersionOperationsCount = integer(input["baseVersionOperationsCount"])
  const requestId = text(input["requestId"])
  if (jobPostId === undefined || jobPostId.length > 200) invalid("the suggestion names no job post, or one over 200 characters", next)
  if (commentId === undefined || commentId.length > 200) invalid("the suggestion names no comment, or one over 200 characters", next)
  if (action === undefined || !(SUGGESTION_ACTIONS as readonly string[]).includes(action)) invalid(`the suggestion's action is ${action ?? "missing"}, and Metaview takes accept or reject`, next)
  if (baseVersionId === undefined || baseVersionId.length > 200) invalid("the suggestion names no base version, or one over 200 characters", next)
  if (baseVersionOperationsCount === undefined || baseVersionOperationsCount < 0) {
    invalid("the suggestion names no base version operation count, or one that is not a whole number of zero or more", next)
  }
  if (requestId === undefined || requestId.length > 200) invalid("the suggestion names no request key, or one over 200 characters", next)
  return { jobPostId, commentId, action, baseVersionId, baseVersionOperationsCount, requestId }
}

/** `plan_job_post_suggestion`: preview accepting or rejecting one suggestion. */
export function createPlanJobPostSuggestionHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview accepting or rejecting one suggestion on one Metaview job post, against the version it was made on; nothing is resolved. " +
      "It answers the planId commit_job_post_suggestion commits.",
    input: JOB_POST_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = jobPostValues(input, "Pass jobPostId, commentId, action, baseVersionId, baseVersionOperationsCount and requestId, as the action's schema describes.")
      return planFor(
        parts,
        call,
        "commit_job_post_suggestion",
        { account: call.account, ...values, resolved: true },
        [
          `${values.action === "accept" ? "Accept" : "Reject"} suggestion ${values.commentId} on job post ${values.jobPostId}, against version ${values.baseVersionId}.`,
          values.action === "accept"
            ? "The shared post text changes for every member who can see it, and the thread's earlier suggestions are superseded."
            : "The suggestion is dismissed and the post text stays as it is.",
        ],
        [],
        freeCost("Resolving a suggestion is free; Metaview's own limits apply."),
      )
    },
  }
}

/** `commit_job_post_suggestion`: resolve the free suggestion plan_job_post_suggestion previewed, with `resolve_job_post_suggestion`. */
export function createCommitJobPostSuggestionHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Commit a plan_job_post_suggestion: accept or reject the suggestion it previewed with resolve_job_post_suggestion, as the account's own Metaview user. It takes only the planId plan_job_post_suggestion answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_JOB_POST, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_job_post_suggestion")
      const values = revalidated(() => jobPostValues(output, "Plan the suggestion again, then commit the new planId."))
      await verifyOwner(parts, call)
      await parts.provider.tool(
        call.account,
        "resolve_job_post_suggestion",
        {
          job_post_id: values.jobPostId,
          comment_id: values.commentId,
          action: values.action,
          base_version_id: values.baseVersionId,
          base_version_operations_count: values.baseVersionOperationsCount,
          request_id: values.requestId,
          rationale: "Resolve one job post suggestion because the signed-in user asked for it.",
        },
        call,
      )
      return { output: { account: call.account, ...values, resolved: true }, trust: "untrusted" as const }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// A screening interview plan
// ---------------------------------------------------------------------------------------------------------------

const QUESTION_KINDS = ["conversational", "multiple_choice", "slack_thread", "role_play"] as const
const OUTPUT_TYPES = ["FIT", "BOOLEAN", "NUMBER", "SHORT_TEXT", "DATE"] as const

const COMMIT_SCREEN_PLAN = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    screenId: { type: "string", minLength: 1, title: "Screen" },
    baseVersion: { type: ["integer", "null"], title: "Base version" },
    sections: { type: "array", items: { type: "object", additionalProperties: true }, title: "Sections" },
    roleContext: { type: "string", minLength: 1, title: "Role context" },
    companyContext: { type: "string", minLength: 1, title: "Company context" },
    updated: { type: "boolean", title: "Updated" },
  },
  required: ["account", "screenId", "baseVersion", "updated"],
  additionalProperties: false,
} as const

const SCREEN_PLAN_INPUT = {
  type: "object",
  title: "A screening interview plan",
  description: "The complete plan for one screen, or the context that grounds it, against the version the reader saw.",
  properties: {
    screenId: { type: "string", minLength: 1, maxLength: 200, title: "Screen", description: "The screen to update, by the id list_screens gives." },
    baseVersion: {
      type: ["integer", "null"],
      title: "Base version",
      description: "The active version from get_screen_details, or nothing when no candidate is invited yet. A stale version is refused.",
    },
    sections: {
      type: "array",
      maxItems: 100,
      items: {
        type: "object",
        properties: {
          section_id: { type: "string", minLength: 1, title: "Section id", description: "Keep the id of a section you carry over, and invent a new one for a new section." },
          title: { type: "string", minLength: 1, title: "Title", description: "The section heading a person reads." },
          goal: { type: "string", title: "Goal", description: "What this section has to settle." },
          questions: {
            type: "array",
            maxItems: 100,
            items: {
              type: "object",
              properties: {
                question_id: { type: "string", minLength: 1, title: "Question id", description: "Keep the id of a question you carry over, and invent a new one for a new question." },
                prompt: { type: "string", minLength: 1, title: "Question", description: "The question as the interviewer asks it." },
                kind: { type: "string", enum: [...QUESTION_KINDS], title: "Kind", description: "How the question is asked. options and multi_select apply only to multiple_choice." },
                output_type: { type: "string", enum: [...OUTPUT_TYPES], title: "Output type", description: "How the answer is scored. Omit it and the question keeps its current type." },
                options: { type: "array", maxItems: 20, items: { type: "string", minLength: 1 }, title: "Options", description: "The choices, for a multiple_choice question." },
                multi_select: { type: "boolean", title: "Several choices", description: "True lets the candidate pick more than one option. It applies only to multiple_choice." },
              },
              required: ["question_id", "prompt"],
              additionalProperties: true,
            },
            title: "Questions",
          },
        },
        required: ["section_id", "title"],
        additionalProperties: true,
      },
      title: "Sections",
      description: "The complete plan, section by section. It replaces the current plan wholesale, so a section you leave out is deleted.",
    },
    roleContext: {
      type: "string",
      minLength: 1,
      maxLength: 20000,
      title: "Role context",
      description: "The role context that grounds the interviewer and the scoring. Changing it re-scores undecided interviews.",
    },
    companyContext: {
      type: "string",
      minLength: 1,
      maxLength: 20000,
      title: "Company context",
      description: "The company context the interviewer reads. It never re-scores an interview.",
    },
  },
  required: ["screenId", "baseVersion"],
  additionalProperties: false,
} as const

interface ScreenPlanValues {
  readonly screenId: string
  readonly baseVersion: number | null
  readonly sections?: readonly Record<string, unknown>[]
  readonly roleContext?: string
  readonly companyContext?: string
}

/** One question's kind, refused unless Metaview offers it and it is a string at all. */
function kindOf(question: Record<string, unknown>, next: string): string | undefined {
  const held = question["kind"]
  if (held === undefined) return undefined
  if (typeof held !== "string" || !(QUESTION_KINDS as readonly string[]).includes(held)) {
    invalid(`a question's kind is ${typeof held === "string" ? held : typeof held}, which Metaview does not offer`, next)
  }
  return held
}

/** One question's output type, refused unless Metaview offers it and it is a string at all. */
function outputTypeOf(question: Record<string, unknown>, next: string): void {
  const held = question["output_type"]
  if (held === undefined) return
  if (typeof held !== "string" || !(OUTPUT_TYPES as readonly string[]).includes(held)) {
    invalid(`a question's output type is ${typeof held === "string" ? held : typeof held}, which Metaview does not offer`, next)
  }
}

/** One section of a plan, checked: an id, a title, and any question's own required fields. */
function sectionsOf(value: unknown, next: string): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return undefined
  const sections: Record<string, unknown>[] = []
  for (const entry of value) {
    if (!plain(entry)) return undefined
    if (text(entry["section_id"]) === undefined || text(entry["title"]) === undefined) return undefined
    const questions = entry["questions"]
    if (questions !== undefined) {
      if (!Array.isArray(questions) || questions.length > 100) return undefined
      for (const question of questions) {
        if (!plain(question) || text(question["question_id"]) === undefined || text(question["prompt"]) === undefined) return undefined
        const kind = kindOf(question, next)
        outputTypeOf(question, next)
        // Metaview takes options and multi_select on a multiple_choice question only, so naming either on any other
        // kind is refused, an empty list included: the plan must say what it means.
        const options = question["options"]
        if (options !== undefined) {
          const named = Array.isArray(options) ? options.map((option) => text(option)) : undefined
          if (named === undefined || named.some((option) => option === undefined) || named.length > 20) invalid("a question's options are not a list of up to twenty non-empty strings", next)
          if (named.length === 0) invalid("a question carries no options at all, and an empty list says nothing", next)
          if (kind !== "multiple_choice") invalid("a question carries options and does not name itself multiple_choice", next)
        }
        const multiSelect = question["multi_select"]
        if (multiSelect !== undefined) {
          if (typeof multiSelect !== "boolean") invalid("a question's multi_select is not true or false", next)
          if (kind !== "multiple_choice") invalid("a question carries multi_select and does not name itself multiple_choice", next)
        }
      }
    }
    sections.push(entry)
  }
  return sections
}

/** The values a screen plan and its commit both accept, validated the same way in both. */
function screenPlanValues(input: Record<string, unknown>, next: string): ScreenPlanValues {
  const screenId = text(input["screenId"])
  if (screenId === undefined || screenId.length > 200) invalid("the plan names no screen, or one over 200 characters", next)
  const held = input["baseVersion"]
  const baseVersion = held === null ? null : integer(held)
  if (baseVersion === undefined || (baseVersion !== null && baseVersion < 0)) {
    invalid("the plan names no base version, and Metaview takes the active version number or nothing", next)
  }
  const sections = input["sections"] === undefined ? undefined : sectionsOf(input["sections"], next)
  if (input["sections"] !== undefined && sections === undefined) invalid("the plan's sections are not a list of one to one hundred sections with an id and a title", next)
  const roleContext = text(input["roleContext"])
  const companyContext = text(input["companyContext"])
  if (roleContext !== undefined && roleContext.length > 20_000) invalid("the role context is over 20000 characters", next)
  if (companyContext !== undefined && companyContext.length > 20_000) invalid("the company context is over 20000 characters", next)
  if (sections === undefined && roleContext === undefined && companyContext === undefined) {
    invalid("the plan names no sections and no context, so it would change nothing", next)
  }
  return {
    screenId,
    baseVersion,
    ...(sections === undefined ? {} : { sections }),
    ...(roleContext === undefined ? {} : { roleContext }),
    ...(companyContext === undefined ? {} : { companyContext }),
  }
}

/** `plan_screen_plan`: preview one screen plan update. */
export function createPlanScreenPlanHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview replacing the interview plan of one Metaview screen, or its role and company context, against the active version the reader saw; nothing changes. " +
      "A companyContext-only change is free; a scoring change previews the unknown-price credit cost and commit_screen_plan asks freshly.",
    input: SCREEN_PLAN_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = screenPlanValues(input, "Pass screenId, baseVersion, and sections or a context, as the action's schema describes.")
      const questions = (values.sections ?? []).reduce((count, section) => count + (Array.isArray(section["questions"]) ? section["questions"].length : 0), 0)
      const changes: string[] = []
      if (values.sections !== undefined) {
        changes.push(`Replace the whole plan of screen ${values.screenId}: ${values.sections.length} sections and ${questions} questions; a section left out is deleted.`)
      }
      if (values.roleContext !== undefined) changes.push(`Replace the role context of screen ${values.screenId} with "${quote(values.roleContext, 200)}".`)
      if (values.companyContext !== undefined) changes.push(`Replace the company context of screen ${values.screenId} with "${quote(values.companyContext, 200)}".`)
      changes.push("The plan is live at once; candidates already invited see it, and changed questions, rubrics, section goals or titles, or a new role context re-score their undecided completed interviews (company context does not).")
      const paid = values.sections !== undefined || values.roleContext !== undefined
      return planFor(
        parts,
        call,
        "commit_screen_plan",
        {
          account: call.account,
          screenId: values.screenId,
          baseVersion: values.baseVersion,
          ...(values.sections === undefined ? {} : { sections: values.sections }),
          ...(values.roleContext === undefined ? {} : { roleContext: values.roleContext }),
          ...(values.companyContext === undefined ? {} : { companyContext: values.companyContext }),
          updated: true,
        },
        changes,
        [],
        paid
          ? unknownPaidCost("commit_screen_plan", "changes scoring content that can re-score undecided interviews and spend the workspace's plan or credits, with no published USD price, credit count or finite bound")
          // metaview.screen-plan declares the spend effect, so the contract's cost parser requires a numeric USD bound
          // (0 micros for the free companyContext-only path) rather than { class: "free" }.
          : { usd_micros: 0, kind: "bound" },
      )
    },
  }
}

/** `commit_screen_plan`: update the screen plan plan_screen_plan previewed, with `update_screen_plan`. */
export function createCommitScreenPlanHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Commit a plan_screen_plan: update the screen plan it previewed with update_screen_plan, as the account's own Metaview user. It takes only the planId plan_screen_plan answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_SCREEN_PLAN, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_screen_plan")
      const values = revalidated(() => screenPlanValues(output, "Plan the update again, then commit the new planId."))
      await verifyOwner(parts, call)
      await parts.provider.tool(
        call.account,
        "update_screen_plan",
        {
          screen_id: values.screenId,
          base_version: values.baseVersion,
          ...(values.sections === undefined ? {} : { sections: values.sections }),
          ...(values.roleContext === undefined ? {} : { role_context: values.roleContext }),
          ...(values.companyContext === undefined ? {} : { company_context: values.companyContext }),
          rationale: "Replace one screening plan because the signed-in user asked for it.",
        },
        call,
      )
      return {
        output: {
          account: call.account,
          screenId: values.screenId,
          baseVersion: values.baseVersion,
          ...(values.sections === undefined ? {} : { sections: values.sections }),
          ...(values.roleContext === undefined ? {} : { roleContext: values.roleContext }),
          ...(values.companyContext === undefined ? {} : { companyContext: values.companyContext }),
          updated: true,
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Candidate outreach for one screening screen
// ---------------------------------------------------------------------------------------------------------------

const DEADLINE_DAY_KINDS = ["calendar", "business"] as const
const MAX_OUTREACH_ADDRESSES = 10
const MAX_SUBJECT_CHARS = 500
const MAX_BODY_HTML_CHARS = 20_000

const COMMIT_SCREEN_OUTREACH = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    screenId: { type: "string", minLength: 1, title: "Screen" },
    baseVersion: { type: ["integer", "null"], title: "Base version" },
    subject: { type: "string", maxLength: MAX_SUBJECT_CHARS, title: "Invitation subject" },
    bodyHtml: { type: "string", maxLength: MAX_BODY_HTML_CHARS, title: "Invitation body" },
    cc: { type: "array", maxItems: MAX_OUTREACH_ADDRESSES, items: { type: "string", minLength: 1, maxLength: 500 }, title: "CC" },
    bcc: { type: "array", maxItems: MAX_OUTREACH_ADDRESSES, items: { type: "string", minLength: 1, maxLength: 500 }, title: "BCC" },
    deadlineAfterDays: { type: "number", exclusiveMinimum: 0, maximum: 90, title: "Deadline after days" },
    deadlineDayKind: { type: "string", enum: [...DEADLINE_DAY_KINDS], title: "Deadline day kind" },
    clearDeadline: { type: "boolean", title: "Clear deadline" },
    rejectAtDeadline: { type: "boolean", title: "Reject at deadline" },
    includeOptOutLink: { type: "boolean", title: "Include opt-out link" },
    updated: { type: "boolean", title: "Updated" },
    status: { type: "string", title: "Metaview status" },
  },
  required: ["account", "screenId", "baseVersion", "updated"],
  additionalProperties: false,
} as const

const SCREEN_OUTREACH_INPUT = {
  type: "object",
  title: "A screening outreach update",
  description: "A partial update to one screening screen's invitation email and schedule, against the version the reader saw.",
  properties: {
    screenId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Screen",
      description: "The screen to update, by the id list_screens gives.",
    },
    baseVersion: {
      type: ["integer", "null"],
      title: "Base version",
      description: "The active version from get_screen_details, or nothing when no candidate is invited yet. A stale version is refused.",
    },
    subject: {
      type: "string",
      maxLength: MAX_SUBJECT_CHARS,
      title: "Invitation subject",
      description: "Replacement invitation subject, plain text; template variables are allowed. Pass an empty string to revert to the default subject.",
    },
    bodyHtml: {
      type: "string",
      maxLength: MAX_BODY_HTML_CHARS,
      title: "Invitation body",
      description: "Replacement invitation body as HTML (p, ul, li, strong tags); template variables are allowed. Pass an empty string to revert to the default body.",
    },
    cc: {
      type: "array",
      maxItems: MAX_OUTREACH_ADDRESSES,
      items: { type: "string", minLength: 1, maxLength: 500 },
      title: "CC",
      description: "Replacement cc list for the invitation, up to ten addresses. It replaces the list wholesale; pass [] to clear.",
    },
    bcc: {
      type: "array",
      maxItems: MAX_OUTREACH_ADDRESSES,
      items: { type: "string", minLength: 1, maxLength: 500 },
      title: "BCC",
      description: "Replacement bcc list for the invitation, up to ten addresses. It replaces the list wholesale; pass [] to clear.",
    },
    deadlineAfterDays: {
      type: "number",
      exclusiveMinimum: 0,
      maximum: 90,
      title: "Deadline after days",
      description: "The candidate's completion deadline, days after admission, greater than 0 and at most 90. Cannot be combined with clearDeadline.",
    },
    deadlineDayKind: {
      type: "string",
      enum: [...DEADLINE_DAY_KINDS],
      title: "Deadline day kind",
      description: "How deadlineAfterDays are counted: calendar every day, or business weekdays only.",
    },
    clearDeadline: {
      type: "boolean",
      title: "Clear deadline",
      description: "True removes the completion deadline entirely: candidates can complete any time, no reminders are sent, and any saved rejectAtDeadline is turned off.",
    },
    rejectAtDeadline: {
      type: "boolean",
      title: "Reject at deadline",
      description: "True rejects undecided candidates automatically once their deadline passes, synced to the ATS; false makes the deadline purely candidate-facing urgency.",
    },
    includeOptOutLink: {
      type: "boolean",
      title: "Include opt-out link",
      description: "Whether outreach emails carry an opt-out link.",
    },
  },
  required: ["screenId", "baseVersion"],
  additionalProperties: false,
} as const

interface ScreenOutreachValues {
  readonly screenId: string
  readonly baseVersion: number | null
  readonly subject?: string
  readonly bodyHtml?: string
  readonly cc?: readonly string[]
  readonly bcc?: readonly string[]
  readonly deadlineAfterDays?: number
  readonly deadlineDayKind?: string
  readonly clearDeadline?: boolean
  readonly rejectAtDeadline?: boolean
  readonly includeOptOutLink?: boolean
}

/** One address list: up to ten trimmed non-empty strings, never silently dropped. */
function addressesOf(value: unknown, field: string, next: string): string[] {
  if (!Array.isArray(value) || value.length > MAX_OUTREACH_ADDRESSES) {
    invalid(`the outreach ${field} list is not a list of up to ${MAX_OUTREACH_ADDRESSES} addresses`, next)
  }
  const addresses: string[] = []
  for (const entry of value) {
    if (typeof entry !== "string") invalid(`an outreach ${field} entry is not a string`, next)
    const trimmed = entry.trim()
    if (trimmed === "" || trimmed.length > 500) invalid(`an outreach ${field} entry is empty or over 500 characters`, next)
    addresses.push(trimmed)
  }
  return addresses
}

/** The values a screen outreach plan and its commit both accept, validated the same way in both. */
function screenOutreachValues(input: Record<string, unknown>, next: string): ScreenOutreachValues {
  const screenId = text(input["screenId"])
  if (screenId === undefined || screenId.length > 200) invalid("the outreach names no screen, or one over 200 characters", next)
  const held = input["baseVersion"]
  const baseVersion = held === null ? null : integer(held)
  if (baseVersion === undefined || (baseVersion !== null && baseVersion < 0)) {
    invalid("the outreach names no base version, and Metaview takes the active version number or nothing", next)
  }
  const subject = input["subject"]
  if (subject !== undefined && (typeof subject !== "string" || subject.length > MAX_SUBJECT_CHARS)) {
    invalid(`the invitation subject is not text of at most ${MAX_SUBJECT_CHARS} characters`, next)
  }
  const bodyHtml = input["bodyHtml"]
  if (bodyHtml !== undefined && (typeof bodyHtml !== "string" || bodyHtml.length > MAX_BODY_HTML_CHARS)) {
    invalid(`the invitation body is not HTML text of at most ${MAX_BODY_HTML_CHARS} characters`, next)
  }
  const cc = input["cc"] === undefined ? undefined : addressesOf(input["cc"], "cc", next)
  const bcc = input["bcc"] === undefined ? undefined : addressesOf(input["bcc"], "bcc", next)
  const deadlineAfterDays = input["deadlineAfterDays"]
  if (deadlineAfterDays !== undefined && (typeof deadlineAfterDays !== "number" || !Number.isFinite(deadlineAfterDays) || deadlineAfterDays <= 0 || deadlineAfterDays > 90)) {
    invalid("the completion deadline is not a number greater than 0 and at most 90 days", next)
  }
  const deadlineDayKind = input["deadlineDayKind"]
  if (deadlineDayKind !== undefined && (typeof deadlineDayKind !== "string" || !(DEADLINE_DAY_KINDS as readonly string[]).includes(deadlineDayKind))) {
    invalid("the deadline day kind is not calendar or business", next)
  }
  const clearDeadline = input["clearDeadline"]
  if (clearDeadline !== undefined && typeof clearDeadline !== "boolean") invalid("clearDeadline is not true or false", next)
  const rejectAtDeadline = input["rejectAtDeadline"]
  if (rejectAtDeadline !== undefined && typeof rejectAtDeadline !== "boolean") invalid("rejectAtDeadline is not true or false", next)
  const includeOptOutLink = input["includeOptOutLink"]
  if (includeOptOutLink !== undefined && typeof includeOptOutLink !== "boolean") invalid("includeOptOutLink is not true or false", next)
  if (clearDeadline === true && deadlineAfterDays !== undefined) {
    invalid("the outreach sets a completion deadline and clears it at once", next)
  }
  if (clearDeadline === true && rejectAtDeadline === true) {
    invalid("the outreach clears the deadline and asks Metaview to reject at that deadline", next)
  }
  const any =
    subject !== undefined ||
    bodyHtml !== undefined ||
    cc !== undefined ||
    bcc !== undefined ||
    deadlineAfterDays !== undefined ||
    deadlineDayKind !== undefined ||
    clearDeadline !== undefined ||
    rejectAtDeadline !== undefined ||
    includeOptOutLink !== undefined
  if (!any) invalid("the outreach names no field to change, so it would change nothing", next)
  return {
    screenId,
    baseVersion,
    ...(subject === undefined ? {} : { subject: subject as string }),
    ...(bodyHtml === undefined ? {} : { bodyHtml: bodyHtml as string }),
    ...(cc === undefined ? {} : { cc }),
    ...(bcc === undefined ? {} : { bcc }),
    ...(deadlineAfterDays === undefined ? {} : { deadlineAfterDays: deadlineAfterDays as number }),
    ...(deadlineDayKind === undefined ? {} : { deadlineDayKind: deadlineDayKind as string }),
    ...(clearDeadline === undefined ? {} : { clearDeadline: clearDeadline as boolean }),
    ...(rejectAtDeadline === undefined ? {} : { rejectAtDeadline: rejectAtDeadline as boolean }),
    ...(includeOptOutLink === undefined ? {} : { includeOptOutLink: includeOptOutLink as boolean }),
  }
}

/** `plan_screen_outreach`: preview a partial update to one screen's candidate outreach. */
export function createPlanScreenOutreachHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview updating the invitation email, cc, bcc, deadline and opt-out settings of one Metaview screen against the active version; nothing changes. " +
      "It answers the planId commit_screen_outreach commits.",
    input: SCREEN_OUTREACH_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = screenOutreachValues(input, "Pass screenId, baseVersion and at least one outreach field, as the action's schema describes.")
      const changes: string[] = []
      if (values.subject !== undefined) {
        changes.push(
          values.subject === ""
            ? `Revert the invitation subject of screen ${values.screenId} to Metaview's default subject.`
            : `Replace the invitation subject of screen ${values.screenId} with "${quote(values.subject, 200)}".`,
        )
      }
      if (values.bodyHtml !== undefined) {
        changes.push(
          values.bodyHtml === ""
            ? `Revert the invitation body of screen ${values.screenId} to Metaview's default body.`
            : `Replace the invitation body of screen ${values.screenId} (${values.bodyHtml.length} characters of HTML).`,
        )
      }
      if (values.cc !== undefined) {
        changes.push(values.cc.length === 0 ? `Clear the invitation cc list of screen ${values.screenId}.` : `Replace the invitation cc list of screen ${values.screenId} with ${values.cc.length} address${values.cc.length === 1 ? "" : "es"}.`)
      }
      if (values.bcc !== undefined) {
        changes.push(values.bcc.length === 0 ? `Clear the invitation bcc list of screen ${values.screenId}.` : `Replace the invitation bcc list of screen ${values.screenId} with ${values.bcc.length} address${values.bcc.length === 1 ? "" : "es"}.`)
      }
      if (values.deadlineAfterDays !== undefined) {
        changes.push(`Set the completion deadline of screen ${values.screenId} to ${values.deadlineAfterDays} ${values.deadlineDayKind ?? "calendar"} days after admission.`)
      } else if (values.deadlineDayKind !== undefined) {
        changes.push(`Set the deadline day count of screen ${values.screenId} to ${values.deadlineDayKind} days.`)
      }
      if (values.clearDeadline === true) {
        changes.push(`Remove the completion deadline of screen ${values.screenId}; candidates can complete any time, no reminders are sent, and any saved rejectAtDeadline is turned off.`)
      } else if (values.clearDeadline === false) {
        changes.push(`Set clearDeadline of screen ${values.screenId} to false.`)
      }
      if (values.rejectAtDeadline === true) {
        changes.push(`Set rejectAtDeadline of screen ${values.screenId} to true: undecided candidates are rejected automatically when their deadline passes and synced to the ATS.`)
      } else if (values.rejectAtDeadline === false) {
        changes.push(`Set rejectAtDeadline of screen ${values.screenId} to false: the deadline stays candidate-facing urgency only.`)
      }
      if (values.includeOptOutLink !== undefined) {
        changes.push(`Set includeOptOutLink of screen ${values.screenId} to ${values.includeOptOutLink}.`)
      }
      changes.push("The outreach change is live at once for every unsent invitation and reminder; deadlines candidates were already told stay; screening admission spends credits.")
      changes.push("Outreach changes never re-score or re-interview anyone.")
      return planFor(
        parts,
        call,
        "commit_screen_outreach",
        { account: call.account, ...values, updated: true },
        changes,
        [],
        freeCost("Updating a screening outreach is free; screening admission spends credits; Metaview's own limits apply."),
      )
    },
  }
}

/** `commit_screen_outreach`: update the outreach plan_screen_outreach previewed, with `update_screen_outreach`. */
export function createCommitScreenOutreachHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Commit a plan_screen_outreach: update the screen outreach it previewed with update_screen_outreach, as the account's own Metaview user. It takes only the planId plan_screen_outreach answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_SCREEN_OUTREACH, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_screen_outreach")
      const values = revalidated(() => screenOutreachValues(output, "Plan the outreach again, then commit the new planId."))
      await verifyOwner(parts, call)
      const answer = await parts.provider.tool(
        call.account,
        "update_screen_outreach",
        {
          screen_id: values.screenId,
          base_version: values.baseVersion,
          ...(values.subject === undefined ? {} : { subject: values.subject }),
          ...(values.bodyHtml === undefined ? {} : { body_html: values.bodyHtml }),
          ...(values.cc === undefined ? {} : { cc: values.cc }),
          ...(values.bcc === undefined ? {} : { bcc: values.bcc }),
          ...(values.deadlineAfterDays === undefined ? {} : { deadline_after_days: values.deadlineAfterDays }),
          ...(values.deadlineDayKind === undefined ? {} : { deadline_day_kind: values.deadlineDayKind }),
          ...(values.clearDeadline === undefined ? {} : { clear_deadline: values.clearDeadline }),
          ...(values.rejectAtDeadline === undefined ? {} : { reject_at_deadline: values.rejectAtDeadline }),
          ...(values.includeOptOutLink === undefined ? {} : { include_opt_out_link: values.includeOptOutLink }),
          rationale: "Update one screening outreach because the signed-in user asked for it.",
        },
        call,
      )
      const status = idIn(answer, ["status"])
      await call.bus.emit("changed", { capability: SCREENS, account: call.account, reason: "outreach" })
      return {
        output: {
          account: call.account,
          ...values,
          updated: true,
          ...(status === undefined ? {} : { status }),
        },
        trust: "untrusted" as const,
      }
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// One Application Review decision
// ---------------------------------------------------------------------------------------------------------------

const DECISIONS = ["REJECT", "PROGRESS"] as const
const MAX_DECISION_CANDIDATES = 100
const MAX_FEEDBACK_CHARS = 4000

const COMMIT_APPLICATION_REVIEW_DECISION = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1, title: "Account" },
    applicationReviewId: { type: "string", minLength: 1, title: "Application review" },
    candidateIds: { type: "array", minItems: 1, maxItems: MAX_DECISION_CANDIDATES, items: { type: "string", minLength: 1 }, title: "Candidates" },
    decision: { type: "string", enum: [...DECISIONS], title: "Decision" },
    feedbackText: { type: "string", minLength: 1, maxLength: MAX_FEEDBACK_CHARS, title: "Feedback" },
    rejectionReasonId: { type: "string", minLength: 1, title: "Rejection reason" },
    rejectionEmailTemplateId: { type: "string", minLength: 1, title: "Rejection email template" },
    recorded: { type: "boolean", title: "Recorded" },
  },
  required: ["account", "applicationReviewId", "candidateIds", "decision", "recorded"],
  additionalProperties: false,
} as const

const APPLICATION_REVIEW_DECISION_INPUT = {
  type: "object",
  title: "One Application Review decision",
  description: "Record one user-stated REJECT or PROGRESS decision for explicit candidates in one Application Review.",
  properties: {
    applicationReviewId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Application review",
      description: "The review containing the candidates, by the id list_application_reviews gives.",
    },
    candidateIds: {
      type: "array",
      minItems: 1,
      maxItems: MAX_DECISION_CANDIDATES,
      items: { type: "string", minLength: 1, maxLength: 200 },
      title: "Candidates",
      description: "Candidate ids to record the decision for, from list_application_review_candidates. Pass each id explicitly; every candidate gets the same decision. Never derive a decision from a fit band or score.",
    },
    decision: {
      type: "string",
      enum: [...DECISIONS],
      title: "Decision",
      description: "REJECT or PROGRESS, exactly as the person stated it. Never infer it from a fit band, score or AI field.",
    },
    feedbackText: {
      type: "string",
      minLength: 1,
      maxLength: MAX_FEEDBACK_CHARS,
      title: "Feedback",
      description: "Optional free-text feedback recorded with the decision, visible to the hiring team and used to calibrate the review agent.",
    },
    rejectionReasonId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Rejection reason",
      description: "ATS rejection reason id, for REJECT only. Check list_application_review_rejection_options for whether the ATS requires it and the valid ids.",
    },
    rejectionEmailTemplateId: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      title: "Rejection email template",
      description: "ATS rejection email template id, for REJECT only. Check list_application_review_rejection_options for the valid ids.",
    },
  },
  required: ["applicationReviewId", "candidateIds", "decision"],
  additionalProperties: false,
} as const

interface ApplicationReviewDecisionValues {
  readonly applicationReviewId: string
  readonly candidateIds: readonly string[]
  readonly decision: string
  readonly feedbackText?: string
  readonly rejectionReasonId?: string
  readonly rejectionEmailTemplateId?: string
}

/** The values a decision plan and its commit both accept, validated the same way in both. */
function applicationReviewDecisionValues(input: Record<string, unknown>, next: string): ApplicationReviewDecisionValues {
  const applicationReviewId = text(input["applicationReviewId"])
  if (applicationReviewId === undefined || applicationReviewId.length > 200) {
    invalid("the decision names no application review, or one over 200 characters", next)
  }
  const rawIds = input["candidateIds"]
  if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_DECISION_CANDIDATES) {
    invalid(`the decision names no candidate ids, or more than ${MAX_DECISION_CANDIDATES}`, next)
  }
  const candidateIds: string[] = []
  for (const entry of rawIds) {
    const id = text(entry)
    if (id === undefined || id.length > 200) invalid("a candidate id is missing, not a string or over 200 characters", next)
    if (candidateIds.includes(id)) invalid(`the candidate id ${id} appears twice, and every candidate is decided once`, next)
    candidateIds.push(id)
  }
  const decision = text(input["decision"])
  if (decision === undefined || !(DECISIONS as readonly string[]).includes(decision)) {
    invalid(`the decision is ${decision ?? "missing"}, and Metaview takes REJECT or PROGRESS`, next)
  }
  const feedbackText = text(input["feedbackText"])
  if (feedbackText !== undefined && feedbackText.length > MAX_FEEDBACK_CHARS) {
    invalid(`the feedback is over ${MAX_FEEDBACK_CHARS} characters`, next)
  }
  if (input["feedbackText"] !== undefined && feedbackText === undefined) invalid("the feedback is empty, and omit it to send none", next)
  const rejectionReasonId = text(input["rejectionReasonId"])
  if (input["rejectionReasonId"] !== undefined && (rejectionReasonId === undefined || rejectionReasonId.length > 200)) {
    invalid("the rejection reason id is empty or over 200 characters", next)
  }
  const rejectionEmailTemplateId = text(input["rejectionEmailTemplateId"])
  if (input["rejectionEmailTemplateId"] !== undefined && (rejectionEmailTemplateId === undefined || rejectionEmailTemplateId.length > 200)) {
    invalid("the rejection email template id is empty or over 200 characters", next)
  }
  if (decision !== "REJECT" && (rejectionReasonId !== undefined || rejectionEmailTemplateId !== undefined)) {
    invalid("the decision names a rejection reason or email template, and Metaview ignores them on anything but REJECT", next)
  }
  return {
    applicationReviewId,
    candidateIds,
    decision,
    ...(feedbackText === undefined ? {} : { feedbackText }),
    ...(rejectionReasonId === undefined ? {} : { rejectionReasonId }),
    ...(rejectionEmailTemplateId === undefined ? {} : { rejectionEmailTemplateId }),
  }
}

/** `plan_application_review_decision`: preview one REJECT or PROGRESS decision for explicit candidates. */
export function createPlanApplicationReviewDecisionHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Preview recording one REJECT or PROGRESS decision for explicit candidates in one Metaview Application Review; nothing is recorded. " +
      "It answers the planId commit_application_review_decision commits.",
    input: APPLICATION_REVIEW_DECISION_INPUT,
    output: PLAN_OUTPUT,
    async run(input, call) {
      const values = applicationReviewDecisionValues(
        input,
        "Pass applicationReviewId, explicit candidateIds and decision REJECT or PROGRESS, as the action's schema describes.",
      )
      const changes: string[] = [
        `Record ${values.decision} for ${values.candidateIds.length} candidate${values.candidateIds.length === 1 ? "" : "s"} in Application Review ${values.applicationReviewId}${values.feedbackText === undefined ? "" : ` with feedback "${quote(values.feedbackText, 200)}"`}.`,
        values.decision === "REJECT"
          ? "This is a live decision, not a draft: it syncs to the connected ATS, can move the candidate's ATS stage and send a rejection email, and cannot be undone. Check list_application_review_rejection_options first for required ATS rejection fields and valid ids."
          : "This is a live decision, not a draft: it syncs to the connected ATS and can advance the candidate's ATS stage; review decisions that applicant_source is UPLOAD saves in Metaview only.",
      ]
      if (values.rejectionReasonId !== undefined) changes.push(`Use rejection reason ${values.rejectionReasonId}.`)
      if (values.rejectionEmailTemplateId !== undefined) changes.push(`Use rejection email template ${values.rejectionEmailTemplateId}.`)
      return planFor(
        parts,
        call,
        "commit_application_review_decision",
        { account: call.account, ...values, recorded: true },
        changes,
        [],
        freeCost("Recording an application review decision is free; ATS sync and rejection emails follow the connected ATS."),
      )
    },
  }
}

/** `commit_application_review_decision`: record the decision plan_application_review_decision previewed, with `give_application_review_candidate_feedback`. */
export function createCommitApplicationReviewDecisionHandler(parts: ActionParts): MethodHandler {
  return {
    description:
      "Commit a plan_application_review_decision: record the decision it previewed with give_application_review_candidate_feedback, as the account's own Metaview user. It takes only the planId plan_application_review_decision answered.",
    input: COMMIT_INPUT,
    output: {
      type: "object",
      properties: { output: COMMIT_APPLICATION_REVIEW_DECISION, trust: { type: "string", enum: ["untrusted"], title: "Trust" } },
      required: ["output", "trust"],
      additionalProperties: false,
    },
    async run(_input, call) {
      const output = storedPlan(call, "commit_application_review_decision")
      const values = revalidated(() => applicationReviewDecisionValues(output, "Plan the decision again, then commit the new planId."))
      await verifyOwner(parts, call)
      await parts.provider.tool(
        call.account,
        "give_application_review_candidate_feedback",
        {
          application_review_id: values.applicationReviewId,
          candidate_ids: [...values.candidateIds],
          decision: values.decision,
          ...(values.feedbackText === undefined ? {} : { feedback_text: values.feedbackText }),
          ...(values.rejectionReasonId === undefined ? {} : { rejection_reason_id: values.rejectionReasonId }),
          ...(values.rejectionEmailTemplateId === undefined ? {} : { rejection_email_template_id: values.rejectionEmailTemplateId }),
          rationale: "Record one application review decision because the signed-in user asked for it.",
        },
        call,
      )
      await call.bus.emit("changed", { capability: APPLICATION_REVIEWS, account: call.account, reason: "decision" })
      return {
        output: { account: call.account, ...values, recorded: true },
        trust: "untrusted" as const,
      }
    },
  }
}
