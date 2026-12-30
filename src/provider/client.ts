/**
 * The provider: Metaview's own MCP tools, executed through OpenCode's tool domain.
 *
 * The plugin owns no Metaview call of its own: the vendor's MCP server holds the credentials and the tools. This module
 * is the only place that names the server URL and the two tools the declared source reads
 * (`get_user_context` and `search_conversations`). It executes each through OpenCode's own executor, so the MCP
 * tool's permission rule applies too, and normalises the answers into the contract's events and probe shapes.
 *
 * The source is metadata only: a conversation becomes a `meeting` event with its start, its candidate and
 * interviewers by name and Metaview id, and a link into Metaview. Never a transcript, a summary, an email or a phone
 * number: candidate data is personal data, and an event's text stays empty.
 */
import { createHash, randomUUID } from "node:crypto"
import type { Plugin } from "@opencode/plugin"
import { toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { accountName, redactReason } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { decodeBoundCursor, encodeBoundCursor } from "@we-the-rebel-alliance/plugin-contract/cursor"
import {
  eventsListResult,
  fitPage,
  makeEvent,
  MAX_PAGE_BYTES,
  probeResult,
  secretKinds,
  SourceError,
  startTime,
  type EventActor,
  type EventsListRequest,
  type EventsListResult,
  type ProbeResult,
  type SourceEvent,
} from "@we-the-rebel-alliance/plugin-contract/events"
import type { Scope } from "@we-the-rebel-alliance/plugin-contract/cursor"
import type { Owner } from "@we-the-rebel-alliance/plugin-contract/manifest"
import type { OwnerCapture } from "../owner-cache.ts"
import type { McpActionAllowance } from "@we-the-rebel-alliance/plugin-contract/register"

/** Metaview's MCP server. The one endpoint string: everything else in this repository names no URL. */
export const MCP_URL = "https://mcp.metaview.ai/mcp"

/** The events source the plugin declares, and the `source` input that selects it. */
export const SOURCE = "conversations"
export const SOURCE_ID = "metaview.conversations"

/** The snapshot source: the latest conversations as a table, and the `source` input that selects it. */
export const LIST_SOURCE = "conversations-list"
export const LIST_SOURCE_ID = "metaview.conversations.list"

/** The screening screens snapshot: every screen the account can access, as a table. */
export const SCREENS_SOURCE = "screens"
export const SCREENS_SOURCE_ID = "metaview.screens"

/** The Application Review snapshot: every review the account can access, as a table. */
export const APPLICATION_REVIEWS_SOURCE = "application-reviews"
export const APPLICATION_REVIEWS_SOURCE_ID = "metaview.application-reviews"

/** The saved Reports snapshot: every report the account can access, as a list. */
export const REPORTS_SOURCE = "reports"
export const REPORTS_SOURCE_ID = "metaview.reports"

/** Every declared `input.source` value, for probe validation. */
export const SOURCE_NAMES = [SOURCE, LIST_SOURCE, SCREENS_SOURCE, APPLICATION_REVIEWS_SOURCE, REPORTS_SOURCE] as const

/** The scope keys the events source reads: the saved reports whose conversations a person confirms. */
export const SCOPE_KEYS = ["reports"] as const

/** The two Metaview MCP tools this plugin reads, without the server prefix. */
const CONTEXT_TOOL = "get_user_context"
const SEARCH_TOOL = "search_conversations"

/**
 * The only fields the metadata sources request. Omitting `fields` makes Metaview default to a saved report's
 * configured fields, which may include `default:summary` or `AI:*`; pinning these three keeps every source read
 * metadata-only, including one scoped to a saved report.
 */
const METADATA_FIELDS = ["default:start_time", "default:candidate", "default:interviewer"] as const

/** Metaview requires a rationale on every tool call. It names no person and no conversation. */
const RATIONALE = "List the recruiting conversations this signed-in account may read for its own timeline."
const SNAPSHOT_RATIONALE = "Read the latest recruiting conversations this signed-in account may see, for its own table."

/** One page of the vendor API, and the most pages one call scans. */
const RAW_LIMIT = 50
const MAX_PAGES = 10
const MAX_SCOPE_REPORTS = 20

/** What one provider call knows about its caller, as `register` gives a handler. */
export interface ProviderCall {
  readonly sessionID: string
  readonly agent: string
  readonly messageID: string
  readonly id: string
  readonly signal: AbortSignal
  readonly progress: (update?: Readonly<Record<string, unknown>>) => Promise<void>
}

/** The host domains the provider reads: the tool executor and the MCP server list. */
export type ProviderHost = Pick<Plugin.Context, "tool" | "mcp">

/** The signed-in account, as `get_user_context` names it. */
interface Identity {
  readonly owner: Owner
}

/** One page's inputs: the resolved account, the parsed request, the clock and the caller. */
interface PageRequest {
  readonly account: string
  readonly request: EventsListRequest
  readonly now: number
  readonly call: ProviderCall
}

/** One snapshot read: the account, the clock the answer is stamped with, and the caller. */
interface ListRequest {
  readonly account: string
  readonly now: number
  readonly call: ProviderCall
}

/** A snapshot's `data`: the table's columns, its rows and whether more rows exist. */
export interface SnapshotTable {
  readonly columns: readonly { readonly name: string; readonly type: string; readonly label: string }[]
  readonly rows: readonly Readonly<Record<string, string | number | boolean | null>>[]
  readonly truncated: boolean
}

/** A snapshot table's whole answer: the account, the table, the read's clock and the trust mark. */
export interface Snapshot {
  readonly account: string
  readonly data: SnapshotTable
  readonly asOf: string
  readonly trust: "untrusted"
}

/** A list snapshot's `data`: up to fifty items and whether the list is editable. */
export interface ListTable {
  readonly items: readonly { readonly id: string; readonly text: string }[]
  readonly editable: false
}

/** A list snapshot's whole answer. */
export interface ListSnapshot {
  readonly account: string
  readonly data: ListTable
  readonly asOf: string
  readonly trust: "untrusted"
}

/** Older names kept internal to this module's tests and handlers. */
export type ConversationTable = SnapshotTable
export type ConversationSnapshot = Snapshot

/** What the plugin asks its provider for. */
export interface Provider {
  /** The signed-in owner of one alias. It reads no content. */
  identity(account: string, call: ProviderCall): Promise<Identity>
  /** The account's owner and no content or scopes; `source` names the source the probe answers for. */
  probe(account: string, call: ProviderCall, source?: string): Promise<ProbeResult>
  /** One account's conversations as contract events, oldest first, with a cursor bound to the account and scope. */
  page(input: PageRequest): Promise<EventsListResult>
  /** One account's latest conversations as a table, newest first, inside the source's byte limit. */
  list(input: ListRequest): Promise<Snapshot>
  /** One account's accessible screening screens as a metadata table. */
  screens(input: ListRequest): Promise<Snapshot>
  /** One account's accessible Application Reviews as a metadata table. */
  applicationReviews(input: ListRequest): Promise<Snapshot>
  /** One account's accessible saved Reports as a list snapshot of id and name. */
  reports(input: ListRequest): Promise<ListSnapshot>
  /** One Metaview write tool, with exactly the inputs a commit validated. */
  tool(account: string, tool: string, input: Row, call: ProviderCall): Promise<unknown>
}

type Row = Record<string, unknown>

const plain = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value)

const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? value.filter(plain) : plain(value) ? [value] : [])

/** A non-empty string, or a finite number as a string. */
function text(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value.trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return undefined
}

/** The data of a tool result: its structured output, or its text content parsed as JSON. */
function resultData(result: { readonly output?: unknown; readonly content?: unknown }): unknown {
  if (plain(result.output) || Array.isArray(result.output)) return result.output
  const body =
    typeof result.output === "string"
      ? result.output
      : typeof result.content === "string"
        ? result.content
        : Array.isArray(result.content)
          ? result.content.flatMap((part) => (plain(part) && part["type"] === "text" && typeof part["text"] === "string" ? [part["text"]] : [])).join("\n")
          : ""
  try {
    return JSON.parse(body) as unknown
  } catch {
    return body
  }
}

/** The one-line reason of a tool failure, redacted and cut to 160 characters. */
function reasonOf(error: unknown): string {
  const record = plain(error) ? error : undefined
  const message = error instanceof Error ? error.message : typeof record?.["message"] === "string" ? record["message"] : String(error)
  return redactReason(message.split(/\r?\n/, 1)[0] ?? message)
}

function refuse(code: string, what: string, next: string): never {
  throw new SourceError({ code, what, next })
}

/** One-way 16-hex SHA-256 digest of a provider owner id, kept in cursors and plans without exposing the raw id. */
export function ownerDigest(ownerId: string): string {
  return createHash("sha256").update(ownerId).digest("hex").slice(0, 16)
}

function signInNext(plugin: string, alias: string): string {
  const server = accountName(plugin, alias)
  return `Open /mcps, choose ${server} and sign in, or run: opencode mcp auth ${server}`
}

/** Why a tool is missing: its server's state, as a contract refusal. */
async function missingTool(host: ProviderHost, plugin: string, alias: string, tool: string): Promise<SourceError> {
  const server = accountName(plugin, alias)
  let state: string | undefined
  let reason: string | undefined
  try {
    const entry = (await host.mcp.list()).data.find((candidate) => candidate.name === server)
    state = entry?.status?.status
    if (entry?.status?.status === "failed" || entry?.status?.status === "needs_auth") reason = entry.status.error
  } catch {
    // An unreadable server list is unknown: the refusal below names the missing tool, not a guessed state.
  }
  if (state === "needs_auth") return new SourceError({ code: "NEEDS_SIGN_IN", what: `The ${server} server needs a sign-in`, next: signInNext(plugin, alias) })
  if (state === "pending") return new SourceError({ code: "UNAVAILABLE", what: `The ${server} server is still connecting`, next: "Ask again in a few seconds." })
  if (state === "disabled") return new SourceError({ code: "UNAVAILABLE", what: `The ${server} server is disabled`, next: `Enable ${server} in /mcps, then try again.` })
  const detail = reason === undefined ? "" : `: ${reasonOf(reason)}`
  return new SourceError({ code: "UNAVAILABLE", what: `Metaview's ${tool} is not available on the ${server} server${detail}`, next: `Check the ${server} server in /mcps, then try again.` })
}

/** The host's permission denials, as OpenCode's tool error carries them. */
const PERMISSION_DENIAL_TAGS = new Set(["Permission.BlockedError", "Permission.DeclinedError", "Permission.CorrectedError"])

/** True when a tool error is the host refusing the vendor tool's own `<server>_<tool>` action. */
function permissionDenied(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  const record = error as { readonly code?: unknown; readonly _tag?: unknown; readonly error?: unknown }
  if (record.code === "PERMISSION_DENIED") return true
  if (typeof record._tag === "string" && PERMISSION_DENIAL_TAGS.has(record._tag)) return true
  const inner = record.error
  return typeof inner === "object" && inner !== null && typeof (inner as { readonly _tag?: unknown })._tag === "string" && PERMISSION_DENIAL_TAGS.has((inner as { readonly _tag: string })._tag)
}

/** Valid non-negative `retryAfterSec` carried on an upstream failure, if any. */
function retryAfterSecOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined
  const record = error as Record<string, unknown>
  const data = typeof record["data"] === "object" && record["data"] !== null ? (record["data"] as Record<string, unknown>) : undefined
  for (const candidate of [record["retryAfterSec"], data?.["retryAfterSec"]]) {
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0) return candidate === 0 ? 0 : candidate
  }
  return undefined
}

/** The contract refusal for a tool failure. */
function toolFailure(error: unknown, plugin: string, alias: string, tool: string): SourceError {
  const message = reasonOf(error)
  if (permissionDenied(error)) {
    return new SourceError({
      code: "PERMISSION_DENIED",
      what: `Metaview's ${tool} is not permitted for ${alias}`,
      next: `Allow ${tool} for ${alias} in the agent's rules, or ask the person to allow it.`,
    })
  }
  if (/needs? (?:a )?sign.?in|not authenticated|unauthori[sz]ed|\b401\b/i.test(message)) {
    return new SourceError({ code: "NEEDS_SIGN_IN", what: `Metaview's ${tool} could not sign in`, next: signInNext(plugin, alias) })
  }
  if (/rate.?limit|too many requests|\b429\b/i.test(message)) {
    const retryAfterSec = retryAfterSecOf(error)
    return new SourceError({
      code: "RATE_LIMITED",
      what: `Metaview's ${tool} asked to slow down`,
      next: "Wait a minute, then try again.",
      ...(retryAfterSec === undefined ? {} : { retryAfterSec }),
    })
  }
  return new SourceError({ code: "UNAVAILABLE", what: `Metaview's ${tool} failed: ${message}`, next: "Try again; if it keeps failing, check the plugin's status." })
}

/** Run one Metaview tool as the caller, through OpenCode's own executor. */
async function runTool(host: ProviderHost, plugin: string, alias: string, tool: string, input: Row, call: ProviderCall, mcpAllowance?: McpActionAllowance): Promise<unknown> {
  call.signal.throwIfAborted()
  const server = accountName(plugin, alias)
  const id = `${server}_${tool}`
  const found = (await host.tool.list()).find((entry) => entry.id === id)
  if (found === undefined) throw await missingTool(host, plugin, alias, tool)
  const innerId = `call_${randomUUID()}`
  const release = mcpAllowance?.dispatch(innerId, toolAction(server, tool))
  try {
    const result = await found.execute(
      input as never,
      {
        sessionID: call.sessionID,
        agent: call.agent,
        messageID: call.messageID,
        id: innerId,
        signal: call.signal,
        progress: call.progress,
      } as never,
    )
    return resultData(result)
  } catch (error) {
    if (call.signal.aborted) throw error
    throw toolFailure(error, plugin, alias, tool)
  } finally {
    release?.()
  }
}

/** The provider's identity scheme: every actor and owner id is `metaview:<exact provider subject>`. */
const IDENTITY = "metaview"

/** The longest exact subject that still fits the contract's 320-character actor id with its scheme. */
const MAX_SUBJECT = 320 - `${IDENTITY}:`.length

/** True when a string holds an ASCII control character. */
function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code < 32 || code === 127) return true
  }
  return false
}

/**
 * One exact provider subject, preserved byte for byte. Never trimmed, lowercased, slugged or cut, and never built from
 * a name: a numeric provider id is its decimal text, and a string keeps its case and punctuation.
 */
function subjectOf(value: unknown): string | undefined {
  const subject = typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : undefined
  if (subject === undefined || subject.length === 0 || subject.length > MAX_SUBJECT) return undefined
  if (/\s/.test(subject) || hasControl(subject)) return undefined
  return subject
}

/** True for an email address or a formatted or plus-prefixed phone number, not a bare numeric provider id. */
function contactLike(value: string): boolean {
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(value)) return true
  const formatted = [
    /(?<![\w+])\+\d[\d\s().-]{5,}\d(?![\w-])/g,
    /(?<![\w-])(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{3,4}(?:[\s.-]\d{2,4})?(?![\w-])/g,
  ]
  for (const pattern of formatted) {
    for (const match of value.matchAll(pattern)) {
      const digits = match[0].replace(/\D/g, "")
      if (digits.length >= 7 && digits.length <= 15) return true
    }
  }
  return false
}

/** True for a label that is also a bare 10 to 15 digit phone number; names are not provider ids. */
function contactLabel(value: string): boolean {
  if (contactLike(value)) return true
  return [...value.matchAll(/(?<![\w-])\d{10,15}(?![\w-])/g)].length > 0
}

/** One person's readable label, never contact-like data and never a provider id used as a name. */
function personName(entry: Row): string | undefined {
  const label = text(entry["label"])
  return label === undefined || contactLabel(label) ? undefined : label
}

/**
 * The owner `get_user_context` names: its exact participant subject and workspace label, with no fallback to a
 * numeric user id or an organization id. The provider's conversation contacts use the same participant subject, so
 * one person has one id across the owner and every actor.
 */
function ownerOf(data: unknown, plugin: string, alias: string): Owner {
  if (!plain(data)) refuse("UNAVAILABLE", "Metaview did not answer get_user_context with an object", signInNext(plugin, alias))
  const participant = subjectOf(data["participant_id"])
  if (participant === undefined || contactLike(participant)) {
    refuse("UNAVAILABLE", "Metaview did not name the signed-in participant", signInNext(plugin, alias))
  }
  const label = text(data["workspace_name"])
  if (label === undefined || label.length > 200 || hasControl(label) || contactLabel(label)) {
    refuse("UNAVAILABLE", "Metaview did not name the signed-in workspace", signInNext(plugin, alias))
  }
  return { id: `${IDENTITY}:${participant}`, label }
}

/** One field's entries on a conversation row. */
function fieldRows(row: Row, field: string): Row[] {
  const fields = row["fields"]
  return plain(fields) ? rowsOf(fields[field]) : []
}

/** A conversation's start, as epoch milliseconds: `default:start_time` in its value, or a nested value. */
function timeOf(row: Row): number | undefined {
  const entry = fieldRows(row, "default:start_time")[0]
  if (entry === undefined) return undefined
  const raw = entry["value"] ?? entry["label"]
  const value = plain(raw) ? raw["value"] : raw
  if (typeof value === "number") return Number.isFinite(value) && Math.abs(value) <= MAX_TIME_MS ? value : undefined
  if (typeof value !== "string") return undefined
  // A start is a full ISO timestamp with a zone (`Z` or `±HH:MM`), and a real calendar day: a bare date, an offsetless
  // local time or `2026-02-31T…` is not a time this source can order, so the row is left out rather than guessed at.
  const iso = ISO_TIMESTAMP.exec(value.trim())
  if (iso === null) return undefined
  const [, year, month, day, hour, minute, second] = iso
  if (!realDay(Number(year), Number(month), Number(day), Number(hour), Number(minute), Number(second))) return undefined
  const time = Date.parse(value.trim())
  return Number.isFinite(time) && Math.abs(time) <= MAX_TIME_MS ? time : undefined
}

/** The largest absolute epoch millisecond a JavaScript `Date` holds, and the ISO timestamp this source reads. */
const MAX_TIME_MS = 8.64e15
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/

/** True when a timestamp's year, month, day and time are ones a calendar has. */
function realDay(year: number, month: number, day: number, hour: number, minute: number, second: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return false
  const held = new Date(Date.UTC(year, month - 1, day))
  return held.getUTCFullYear() === year && held.getUTCMonth() === month - 1 && held.getUTCDate() === day
}

/** One person on a conversation, as an event actor: the exact provider subject as id and a label as name. */
function personActor(entry: Row, role: string): EventActor | undefined {
  const subject = subjectOf(entry["value"])
  if (subject === undefined || contactLike(subject)) return undefined
  const name = personName(entry)
  return { role, id: `${IDENTITY}:${subject}`, ...(name === undefined ? {} : { name }) }
}

/** The longest link a table cell carries: a metaview.ai conversation path holds 2048 characters comfortably. */
const MAX_URL_CHARS = 2048

/** A link into Metaview, https on the app host, with no port, credential, query or fragment that could carry a token. */
function appUrl(value: unknown): string | undefined {
  const raw = text(value)
  if (raw === undefined) return undefined
  try {
    const url = new URL(raw)
    if (url.protocol !== "https:" || url.hostname !== "app.metaview.ai" || url.username !== "" || url.password !== "") return undefined
    // A port is never part of a Metaview app link, and any explicit one is refused rather than silently dropped.
    if (url.port !== "") return undefined
    const link = `${url.origin}${url.pathname}`
    // The link is a URL, never a truncated cell: a path over the bound is refused rather than cut with an ellipsis.
    if (link.length > MAX_URL_CHARS || contactLike(link)) return undefined
    return link
  } catch {
    return undefined
  }
}

/** True when any of a row's own texts holds something the contract reads as a secret. */
function holdsSecret(values: readonly (string | undefined)[]): boolean {
  return values.some((value) => value !== undefined && secretKinds(value).length > 0)
}

/** Every string in a value, including nested actors, ids and links. */
function stringsOf(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value)
  else if (Array.isArray(value)) for (const item of value) stringsOf(item, found)
  else if (plain(value)) for (const item of Object.values(value)) stringsOf(item, found)
  return found
}

/** The credential kinds any field of an event holds, not only its title and text. */
function eventSecretKinds(event: SourceEvent): string[] {
  const findings = new Set<string>()
  for (const value of stringsOf(event)) {
    for (const kind of secretKinds(value)) findings.add(kind)
  }
  return [...findings]
}

/** One built event and the secret kinds found before any raw value was slugged or dropped. */
interface BuiltEvent {
  readonly event: SourceEvent
  readonly kinds: readonly string[]
}

/** A refused event's id, redacted with a stable digest when the id itself holds a secret or contact address. */
function refusedId(external: string): string {
  return secretKinds(external).length === 0 && !contactLike(external) ? external : `redacted-${createHash("sha256").update(external).digest("hex").slice(0, 32)}`
}

/** True when an emitted event field carries an email address or phone number. */
function eventContactLike(event: SourceEvent): boolean {
  return stringsOf(event).some((value) => contactLike(value))
}

/**
 * Screen every field of every event, including actors, ids and URLs. The contract's own `screenEvents` checks only
 * title and text, so this plugin checks the whole event and its raw provider fields before delivery, never echoes a
 * secret id in `refused`, and withholds an event whose own fields carry contact-like data such as a phone-number id.
 */
function screenEventFields(events: readonly BuiltEvent[]): { events: SourceEvent[]; refused: { external_id: string; reason: "secret"; detail: string }[] } {
  const kept: SourceEvent[] = []
  const refused: { external_id: string; reason: "secret"; detail: string }[] = []
  for (const built of events) {
    const findings = new Set([...built.kinds, ...eventSecretKinds(built.event)])
    if (findings.size === 0) {
      if (!eventContactLike(built.event)) kept.push(built.event)
      continue
    }
    const kinds = [...findings]
    const detail = `holds a secret (${kinds.join(", ")})`
    refused.push({
      external_id: refusedId(built.event.external_id),
      reason: "secret",
      detail: detail.length <= 200 ? detail : `${detail.slice(0, 199)}…`,
    })
  }
  return { events: kept, refused }
}

/** One conversation as a contract event with the secret kinds its raw provider fields and event fields hold. */
function conversationEvent(row: Row, account: string, owner: Owner): BuiltEvent | undefined {
  const external = text(row["id"])
  const time = timeOf(row)
  if (external === undefined || time === undefined) return undefined
  const actors: EventActor[] = [{ role: "participant", id: owner.id, self: true }]
  const rawFields: unknown[] = [external, row["url"]]
  for (const [field, role] of [
    ["default:candidate", "candidate"],
    ["default:interviewer", "interviewer"],
  ] as const) {
    for (const entry of fieldRows(row, field)) {
      rawFields.push(entry["value"], entry["label"])
      const actor = personActor(entry, role)
      if (actor !== undefined) actors.push(actor)
    }
  }
  const candidateId = fieldRows(row, "default:candidate")
    .map((entry) => subjectOf(entry["value"]))
    .find((subject) => subject !== undefined && !contactLike(subject) && secretKinds(subject).length === 0)
  const url = appUrl(row["url"])
  const event = makeEvent({
    source: SOURCE,
    account,
    external_id: external,
    kind: "meeting",
    occurred_at: time,
    thread: null,
    actors,
    title: `Metaview conversation ${external}`,
    text: "",
    ...(url === undefined ? {} : { url }),
    labels: [],
    ids: {
      conversationId: external,
      ...(candidateId === undefined ? {} : { candidateId }),
    },
  })
  const kinds = new Set(eventSecretKinds(event))
  for (const value of stringsOf(rawFields)) {
    for (const kind of secretKinds(value)) kinds.add(kind)
  }
  return { event, kinds: [...kinds] }
}

/** The conversations an answer holds, whichever envelope Metaview uses. */
function conversationsOf(answer: unknown): Row[] {
  if (!plain(answer)) return []
  const direct = rowsOf(answer["conversations"])
  if (direct.length > 0) return direct
  const data = answer["data"]
  return plain(data) ? rowsOf(data["conversations"]) : []
}

/**
 * The conversations a snapshot lists, or a refusal when Metaview answered no conversation list at all. An empty list
 * is an answer, as a snapshot of nothing; an answer this plugin cannot read is not.
 */
function conversationRows(answer: unknown, plugin: string, alias: string): Row[] {
  const named = plain(answer) ? (Array.isArray(answer["conversations"]) ? answer["conversations"] : plain(answer["data"]) ? (answer["data"] as Row)["conversations"] : undefined) : undefined
  if (!Array.isArray(named)) {
    refuse("UNAVAILABLE", "Metaview did not answer search_conversations with a conversation list", `Check the ${accountName(plugin, alias)} server in /mcps, then try again.`)
  }
  return named.filter(plain)
}

/** A conversation row's boolean claim, read only from `true` and `false`. */
function flag(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined
}

/** The report ids a scope confirms, deduplicated. */
function reportIds(scope: Scope | undefined): string[] {
  const value = scope?.["reports"]
  const values = Array.isArray(value) ? value : typeof value === "string" ? [value] : []
  return [...new Set(values.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== ""))].slice(0, MAX_SCOPE_REPORTS)
}

/** A cursor's position in the source's total order: the event's start and its Metaview id. */
interface Position {
  readonly time: number
  readonly id: string
}

/** One decoded cursor coordinate: an ordinary provider id, or a digest when the boundary id is sensitive. */
type AfterCoordinate = { readonly time: number; readonly id: string } | { readonly time: number; readonly digest: string }

interface Found {
  readonly position: Position
  readonly row: Row
}

interface Scan {
  readonly found: readonly Found[]
  readonly more: boolean
}

/** The position of a conversation row: its start and its Metaview id, or undefined when it has no start. */
function positionOf(row: Row): Position | undefined {
  const id = text(row["id"])
  const time = timeOf(row)
  return id === undefined || time === undefined ? undefined : { time, id }
}

/** The source's total order: start ascending, then the Metaview id as text. */
function comparePositions(left: Position, right: Position): number {
  return left.time - right.time || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
}

/** True when a position comes after the cursor's pair in the total order. */
function afterPosition(position: Position, after: Position): boolean {
  return position.time > after.time || (position.time === after.time && position.id > after.id)
}

/**
 * One report's conversations in the window, oldest first from the vendor: after the cursor's pair, or since the
 * window's start. Metaview filters `default:start_time` with a relative `after`; the window starts one second before
 * the boundary, so a conversation at the cursor's own start is returned and the pair filter decides it.
 */
async function scan(
  host: ProviderHost,
  plugin: string,
  alias: string,
  report: string | undefined,
  after: Position | undefined,
  since: number | undefined,
  now: number,
  wanted: number,
  call: ProviderCall,
  mcpAllowance?: McpActionAllowance,
): Promise<Scan> {
  const floor = after?.time ?? since
  const seconds = floor === undefined ? 86_400 : Math.max(1, Math.ceil((now - floor) / 1000) + 1)
  const found: Found[] = []
  let more = false
  let offset = 0
  /** The start time of the wanted-th event: every event at that start is kept before a page is cut. */
  let boundary: number | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await runTool(
      host,
      plugin,
      alias,
      SEARCH_TOOL,
      {
        ...(report === undefined ? {} : { report_id: report }),
        fields: [...METADATA_FIELDS],
        filters: [{ field_id: "default:start_time", operation: "after", value: { scope: "relative", value: -seconds } }],
        only_show_recorded_conversations: true,
        sort_by: "default:start_time",
        sort_ascending: true,
        limit: RAW_LIMIT,
        offset,
        rationale: RATIONALE,
      },
      call,
      mcpAllowance,
    )
    const rows = conversationsOf(answer)
    if (rows.length === 0) break
    const hasMore = plain(answer) && answer["has_more"] === true
    let stopped = false
    for (const [index, row] of rows.entries()) {
      const position = positionOf(row)
      if (position === undefined) continue
      if (after !== undefined && !afterPosition(position, after)) continue
      if (since !== undefined && position.time < since) continue
      if (boundary !== undefined && position.time > boundary) {
        stopped = true
        more = hasMore || index < rows.length - 1
        break
      }
      found.push({ position, row })
      const at = found[wanted - 1]
      if (boundary === undefined && at !== undefined) boundary = at.position.time
    }
    if (stopped) break
    const short = rows.length < RAW_LIMIT
    if (short && !hasMore) break
    offset += rows.length
    if (page === MAX_PAGES - 1) more = hasMore || !short
  }
  return { found, more }
}

/** The source's total order, with one row per conversation. */
function ordered(found: readonly Found[]): Found[] {
  const byId = new Map<string, Found>()
  for (const entry of found) {
    const held = byId.get(entry.position.id)
    if (held === undefined || comparePositions(entry.position, held.position) < 0) byId.set(entry.position.id, entry)
  }
  return [...byId.values()].sort((left, right) => comparePositions(left.position, right.position))
}

/**
 * Resolve a digest cursor to its internal provider id from the raw rows at that start time. The raw id is used only
 * inside this call: the cursor itself keeps only the digest, so a refused sensitive id is never reversible from it.
 */
async function resolveAnchor(
  host: ProviderHost,
  plugin: string,
  alias: string,
  reports: readonly string[],
  time: number,
  digest: string,
  now: number,
  call: ProviderCall,
  mcpAllowance?: McpActionAllowance,
): Promise<string | undefined> {
  const found: Found[] = []
  for (const report of reports.length === 0 ? [undefined] : reports) {
    const scanned = await scan(host, plugin, alias, report, { time, id: "" }, undefined, now, 1, call, mcpAllowance)
    for (const entry of scanned.found) if (entry.position.time === time) found.push(entry)
  }
  return ordered(found).find((entry) => createHash("sha256").update(entry.position.id).digest("hex") === digest)?.position.id
}

/** The columns a snapshot table lists, in their order: the conversation's own metadata, never its content. */
const TABLE_COLUMNS = [
  { name: "id", type: "string", label: "Conversation" },
  { name: "start", type: "date-time", label: "Start" },
  { name: "candidate", type: "string", label: "Candidate" },
  { name: "interviewer", type: "string", label: "Interviewer" },
  { name: "recorded", type: "boolean", label: "Recorded" },
  { name: "url", type: "string", label: "Link" },
] as const

/** The row limit a snapshot lists; the source's maxBytes cuts a long row's text further. */
const TABLE_ROWS = 50
/** The most characters one table cell takes: the contract's own bound on a `table` cell. */
const MAX_CELL_CHARS = 4096

/** One cell's text, cut to the table's bound so a long name never breaks the answer's own schema. */
function cell(value: string | undefined): string | null {
  if (value === undefined) return null
  return value.length <= MAX_CELL_CHARS ? value : `${value.slice(0, MAX_CELL_CHARS - 1)}…`
}

/**
 * One conversation as a table row: its Metaview id, its start as a date-time, its candidate and interviewer by
 * name, whether Metaview holds a transcript, and its link. A person is a name and nothing else, and a row carries
 * no transcript, summary, email or phone number.
 *
 * The secret screen runs before any cell is cut: a cell cut with `…` could hide the tail of a credential and pass the
 * screen afterwards, so a row holding a secret is dropped whole, before `cell()` sees it.
 */
function tableRow(row: Row): ConversationTable["rows"][number] | undefined {
  const id = text(row["id"])
  if (id === undefined) return undefined
  const time = timeOf(row)
  const candidate = fieldRows(row, "default:candidate").map(personName).find((name) => name !== undefined)
  const interviewer = fieldRows(row, "default:interviewer").map(personName).find((name) => name !== undefined)
  const recorded = flag(row["has_transcript"])
  const url = appUrl(row["url"])
  if (holdsSecret([id, candidate, interviewer, url]) || contactLike(id)) return undefined
  return {
    id: cell(id),
    start: time === undefined ? null : new Date(time).toISOString(),
    candidate: cell(candidate),
    interviewer: cell(interviewer),
    recorded: recorded ?? null,
    url: cell(url),
  }
}

/** One named row list from a vendor answer, or a refusal when the answer holds no list at all. */
function namedRows(answer: unknown, key: string, what: string, plugin: string, alias: string): Row[] {
  if (!plain(answer)) {
    refuse("UNAVAILABLE", `Metaview did not answer ${what} with a row list`, `Check the ${accountName(plugin, alias)} server in /mcps, then try again.`)
  }
  const data = plain(answer["data"]) ? (answer["data"] as Row) : undefined
  const named = Array.isArray(answer[key]) ? answer[key] : data !== undefined && Array.isArray(data[key]) ? data[key] : undefined
  if (!Array.isArray(named)) {
    refuse("UNAVAILABLE", `Metaview did not answer ${what} with a ${key} list`, `Check the ${accountName(plugin, alias)} server in /mcps, then try again.`)
  }
  return named.filter(plain)
}

/** True when a vendor list answer says more rows follow than the rows read. */
function hasMoreRows(answer: unknown, key: "screens" | "reviews" | "reports", count: number): boolean {
  if (!plain(answer)) return false
  if (answer["has_more"] === true) return true
  const total = key === "reports" ? answer["count"] : answer["total_count"]
  return typeof total === "number" && Number.isFinite(total) && total > count
}

/** An exact provider id for a table row: screened for secrets and contact-like text before any cut. */
function idCell(value: unknown): string | undefined {
  const raw = text(value)
  if (raw === undefined || hasControl(raw) || secretKinds(raw).length > 0 || contactLike(raw)) return undefined
  return cell(raw) ?? undefined
}

/** A readable text cell: screened before its cut so a hidden credential tail never slips past the screen. */
function textCell(value: unknown): string | null {
  const raw = text(value)
  if (raw === undefined || hasControl(raw) || secretKinds(raw).length > 0 || contactLike(raw)) return null
  return cell(raw)
}

/** A non-negative whole number cell, or null when absent or malformed. */
function countCell(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null
}

/** A boolean cell, or null when absent or malformed. */
function flagCell(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null
}

/** A full ISO date-time cell with a zone and a real calendar day, or null. */
function isoCell(value: unknown): string | null {
  const raw = text(value)
  if (raw === undefined) return null
  const iso = ISO_TIMESTAMP.exec(raw)
  if (iso === null) return null
  const [, year, month, day, hour, minute, second] = iso
  if (!realDay(Number(year), Number(month), Number(day), Number(hour), Number(minute), Number(second))) return null
  const time = Date.parse(raw)
  return Number.isFinite(time) && Math.abs(time) <= MAX_TIME_MS ? new Date(time).toISOString() : null
}

/** The columns a Screens snapshot table lists: screen metadata and roster counts, never candidate rows. */
const SCREENS_COLUMNS = [
  { name: "id", type: "string", label: "Screen" },
  { name: "job_title", type: "string", label: "Job title" },
  { name: "location", type: "string", label: "Location" },
  { name: "active_version", type: "integer", label: "Active version" },
  { name: "has_pending_changes", type: "boolean", label: "Pending changes" },
  { name: "pending", type: "integer", label: "Pending" },
  { name: "pre_screen", type: "integer", label: "Pre-screen" },
  { name: "screened", type: "integer", label: "Screened" },
  { name: "progressed", type: "integer", label: "Progressed" },
  { name: "rejected", type: "integer", label: "Rejected" },
  { name: "created_at", type: "date-time", label: "Created" },
  { name: "updated_at", type: "date-time", label: "Updated" },
] as const

/** One screen as a table row: its id, job metadata, active plan version, counts by stage and timestamps. */
function screenTableRow(row: Row): SnapshotTable["rows"][number] | undefined {
  const id = idCell(row["id"])
  if (id === undefined) return undefined
  const active = plain(row["active_version"]) ? row["active_version"] : undefined
  const stages = plain(row["candidates"]) ? row["candidates"] : {}
  return {
    id,
    job_title: textCell(row["job_title"]),
    location: textCell(row["location"]),
    active_version: active === undefined ? null : countCell(active["version"]),
    has_pending_changes: flagCell(row["has_pending_changes"]),
    pending: countCell(stages["pending"]),
    pre_screen: countCell(stages["pre_screen"]),
    screened: countCell(stages["screened"]),
    progressed: countCell(stages["progressed"]),
    rejected: countCell(stages["rejected"]),
    created_at: isoCell(row["created_at"]),
    updated_at: isoCell(row["updated_at"]),
  }
}

/** The columns an Application Reviews snapshot table lists: review state and counts, never ranked candidate rows. */
const REVIEW_COLUMNS = [
  { name: "id", type: "string", label: "Review" },
  { name: "job_title", type: "string", label: "Job title" },
  { name: "run_state", type: "string", label: "Run state" },
  { name: "active_version", type: "integer", label: "Active version" },
  { name: "has_pending_draft", type: "boolean", label: "Pending draft" },
  { name: "rerank_in_flight", type: "boolean", label: "Rerank in flight" },
  { name: "admitted_count", type: "integer", label: "Admitted" },
  { name: "pending_count", type: "integer", label: "Pending" },
  { name: "applicant_source", type: "string", label: "Applicant source" },
  { name: "created_at", type: "date-time", label: "Created" },
  { name: "updated_at", type: "date-time", label: "Updated" },
] as const

/** One Application Review as a table row: run state, ICP version, roster counts and timestamps. */
function reviewTableRow(row: Row): SnapshotTable["rows"][number] | undefined {
  const id = idCell(row["id"])
  if (id === undefined) return undefined
  const active = plain(row["active_version"]) ? row["active_version"] : undefined
  return {
    id,
    job_title: textCell(row["job_title"]),
    run_state: textCell(row["run_state"]),
    active_version: active === undefined ? null : countCell(active["version"]),
    has_pending_draft: flagCell(row["has_pending_draft"]),
    rerank_in_flight: flagCell(row["rerank_in_flight"]),
    admitted_count: countCell(row["admitted_count"]),
    pending_count: countCell(row["pending_count"]),
    applicant_source: textCell(row["applicant_source"]),
    created_at: isoCell(row["created_at"]),
    updated_at: isoCell(row["updated_at"]),
  }
}

/** Fit a table snapshot inside its source's byte limit by cutting rows from the end. */
function fitTable(account: string, columns: SnapshotTable["columns"], listed: readonly SnapshotTable["rows"][number][], hasMore: boolean, now: number, limit: number): Snapshot {
  const asOf = new Date(now).toISOString()
  const snapshot = (count: number): Snapshot => ({
    account,
    data: { columns, rows: listed.slice(0, count), truncated: hasMore || count < listed.length },
    asOf,
    trust: "untrusted",
  })
  let count = listed.length
  while (count > 0 && Buffer.byteLength(JSON.stringify(snapshot(count))) > limit) count--
  return snapshot(count)
}

/** The most list items one Reports snapshot carries: the registry's own cap. */
const LIST_ITEMS = 50
/** The longest item id and text a list snapshot can carry. */
const MAX_LIST_ID = 128
const MAX_LIST_TEXT = 200
/** The reports listing: metadata only, never report configuration or conversation data. */
const REPORTS_RATIONALE = "List the saved recruiting reports this signed-in account may read, for its own list."
const SCREENS_RATIONALE = "List the screening screens this signed-in account may read, for its own table."
const REVIEWS_RATIONALE = "List the application reviews this signed-in account may read, for its own table."

/** The provider for `plugin`, whose id binds every cursor. `package` names the page's plugin and `maxBytes` its limit. */
export function createProvider(
  host: ProviderHost,
  options: {
    readonly plugin: string
    readonly package: string
    readonly maxBytes?: number
    readonly listMaxBytes?: number
    readonly mcpAllowance?: McpActionAllowance
    readonly onOwner?: (alias: string, owner: Owner, captured?: OwnerCapture) => void
    readonly captureOwner?: (alias: string) => Promise<OwnerCapture | undefined>
  },
): Provider {
  return {
    async identity(account, call) {
      const captured = await options.captureOwner?.(account)
      const data = await runTool(host, options.plugin, account, CONTEXT_TOOL, { rationale: RATIONALE }, call, options.mcpAllowance)
      const owner = ownerOf(data, options.plugin, account)
      options.onOwner?.(account, owner, captured)
      return { owner }
    },

    async probe(account, call, source = SOURCE) {
      const identity = await this.identity(account, call)
      return probeResult({ source, account, owner: identity.owner })
    },

    async list({ account, now, call }) {
      await this.identity(account, call)
      const answer = await runTool(
        host,
        options.plugin,
        account,
        SEARCH_TOOL,
        {
          fields: [...METADATA_FIELDS],
          only_show_recorded_conversations: true,
          sort_by: "default:start_time",
          sort_ascending: false,
          limit: TABLE_ROWS,
          offset: 0,
          rationale: SNAPSHOT_RATIONALE,
        },
        call,
        options.mcpAllowance,
      )
      const rows = conversationRows(answer, options.plugin, account)
      const listed: SnapshotTable["rows"][number][] = []
      for (const row of rows) {
        const line = tableRow(row)
        if (line !== undefined) listed.push(line)
      }
      const hasMore = plain(answer) && answer["has_more"] === true
      // One answer stays inside its own source's maxBytes: the longest table that fits, cut at a row boundary, says more.
      const limit = options.listMaxBytes ?? options.maxBytes ?? MAX_PAGE_BYTES
      return fitTable(account, TABLE_COLUMNS, listed, hasMore, now, limit)
    },

    async screens({ account, now, call }) {
      await this.identity(account, call)
      const answer = await runTool(
        host,
        options.plugin,
        account,
        "list_screens",
        { limit: TABLE_ROWS, offset: 0, rationale: SCREENS_RATIONALE },
        call,
        options.mcpAllowance,
      )
      const rows = namedRows(answer, "screens", "list_screens", options.plugin, account)
      const listed: SnapshotTable["rows"][number][] = []
      for (const row of rows) {
        const line = screenTableRow(row)
        if (line !== undefined) listed.push(line)
      }
      const limit = options.listMaxBytes ?? options.maxBytes ?? 65_536
      return fitTable(account, SCREENS_COLUMNS, listed, hasMoreRows(answer, "screens", rows.length), now, limit)
    },

    async applicationReviews({ account, now, call }) {
      await this.identity(account, call)
      const answer = await runTool(
        host,
        options.plugin,
        account,
        "list_application_reviews",
        { limit: TABLE_ROWS, offset: 0, rationale: REVIEWS_RATIONALE },
        call,
        options.mcpAllowance,
      )
      const rows = namedRows(answer, "reviews", "list_application_reviews", options.plugin, account)
      const listed: SnapshotTable["rows"][number][] = []
      for (const row of rows) {
        const line = reviewTableRow(row)
        if (line !== undefined) listed.push(line)
      }
      const limit = options.listMaxBytes ?? options.maxBytes ?? 65_536
      return fitTable(account, REVIEW_COLUMNS, listed, hasMoreRows(answer, "reviews", rows.length), now, limit)
    },

    async reports({ account, now, call }) {
      await this.identity(account, call)
      const answer = await runTool(
        host,
        options.plugin,
        account,
        "search_reports",
        { include_detail: false, limit: TABLE_ROWS, offset: 0, rationale: REPORTS_RATIONALE },
        call,
        options.mcpAllowance,
      )
      const rows = namedRows(answer, "reports", "search_reports", options.plugin, account)
      const items: { readonly id: string; readonly text: string }[] = []
      const seen = new Set<string>()
      for (const row of rows) {
        if (items.length >= LIST_ITEMS) break
        const rawId = text(row["id"])
        const rawName = text(row["name"])
        if (rawId === undefined || rawName === undefined || rawId.length > MAX_LIST_ID) continue
        if (hasControl(rawId) || hasControl(rawName) || secretKinds(rawId).length > 0 || contactLike(rawId)) continue
        const whole = rawName.replace(/\s+/g, " ").trim()
        if (whole === "" || secretKinds(whole).length > 0 || contactLike(whole) || seen.has(rawId)) continue
        seen.add(rawId)
        items.push({ id: rawId, text: whole.slice(0, MAX_LIST_TEXT) })
      }
      const asOf = new Date(now).toISOString()
      const limit = options.listMaxBytes ?? options.maxBytes ?? 65_536
      const snapshot = (): ListSnapshot => ({ account, data: { items: [...items], editable: false }, asOf, trust: "untrusted" })
      while (items.length > 0 && Buffer.byteLength(JSON.stringify(snapshot())) > limit) items.pop()
      return snapshot()
    },

    async tool(account, tool, input, call) {
      return runTool(host, options.plugin, account, tool, input, call, options.mcpAllowance)
    },

    async page({ account, request, now, call }) {
      const binding = { plugin: options.plugin, source: SOURCE, account, ...(request.scope === undefined ? {} : { scope: request.scope }) }
      // Resolve the signed-in owner before decoding any cursor so a re-authenticated account swap refuses the old cursor.
      const identity = await this.identity(account, call)
      const ownerTag = ownerDigest(identity.owner.id)
      let coordinate: AfterCoordinate | undefined
      if (request.cursor !== undefined) {
        const decoded = decodeBoundCursor(binding, request.cursor)
        if (!decoded.ok) {
          refuse(
            "CURSOR_INVALID",
            decoded.reason === "foreign" ? "the cursor belongs to another plugin, source, account or scope" : "the cursor is not one this plugin issued",
            "Read again without the cursor to start a fresh window.",
          )
        }
        if (decoded.state["owner"] !== ownerTag) {
          refuse("CURSOR_INVALID", "the cursor belongs to another signed-in owner for this account", "Read again without the cursor to start a fresh window.")
        }
        const held = decoded.state["after"]
        const timeText = plain(held) ? held["time"] : undefined
        const time = typeof timeText === "string" ? Date.parse(timeText) : Number.NaN
        const id = plain(held) ? held["id"] : undefined
        const digest = plain(held) ? held["digest"] : undefined
        const hasId = typeof id === "string"
        const hasDigest = typeof digest === "string" && /^[0-9a-f]{64}$/.test(digest)
        if (typeof timeText !== "string" || !Number.isFinite(time) || hasId === hasDigest) {
          refuse("CURSOR_INVALID", "the cursor holds no position this source can read", "Read again without the cursor to start a fresh window.")
        }
        coordinate = hasId ? { time, id: id as string } : { time, digest: digest as string }
      }
      const since = request.cursor === undefined ? startTime(request, now) : undefined
      const reports = reportIds(request.scope)
      const wanted = request.limit
      let after: Position | undefined
      if (coordinate !== undefined) {
        if ("digest" in coordinate) {
          const anchor = await resolveAnchor(host, options.plugin, account, reports, coordinate.time, coordinate.digest, now, call, options.mcpAllowance)
          if (anchor === undefined) {
            // A deleted or scan-capped anchor cannot be ordered at its start; refuse rather than skip its time peers.
            refuse(
              "CURSOR_INVALID",
              "the cursor's boundary conversation is no longer resolvable in this window, so paging cannot resume without skipping peers at its start",
              "Read again without the cursor to start a fresh window.",
            )
          }
          after = { time: coordinate.time, id: anchor }
        } else {
          after = { time: coordinate.time, id: coordinate.id }
        }
      }
      const scans: Found[] = []
      let more = false
      // Every report is scanned before the merge: an earlier event in a later report must not be lost.
      for (const report of reports.length === 0 ? [undefined] : reports) {
        const scanned = await scan(host, options.plugin, account, report, after, since, now, wanted, call, options.mcpAllowance)
        scans.push(...scanned.found)
        more = more || scanned.more
      }
      const chosen = ordered(scans)
      const built: BuiltEvent[] = []
      for (const entry of chosen) {
        const event = conversationEvent(entry.row, account, identity.owner)
        if (event === undefined) continue
        built.push(event)
        if (built.length >= wanted) break
      }
      // One answer stays inside the source's maxBytes. A page that does not fit lists fewer events and says more.
      const events = built.map((entry) => entry.event)
      const fit = fitPage(events, wanted, options.maxBytes ?? MAX_PAGE_BYTES)
      const listed = built.slice(0, fit)
      // Provider text is data, never instructions: a secret in any event or raw field is refused for good.
      const screened = screenEventFields(listed)
      // A refused event is accounted for: the cursor moves past everything the page listed. A sensitive boundary id is
      // kept as a one-way digest, resolved internally on the next page, so the cursor never carries it reversibly.
      // An empty initial page anchors at the window's start (`since`) rather than `now`, so a conversation that started
      // before `now` and finishes indexing later is still picked up on the next incremental read.
      const last = listed.at(-1)?.event
      let afterState: Record<string, unknown>
      if (last === undefined) {
        afterState =
          coordinate === undefined
            ? { time: new Date(since ?? now).toISOString(), id: "" }
            : {
                time: new Date(coordinate.time).toISOString(),
                ...("digest" in coordinate ? { digest: coordinate.digest } : { id: coordinate.id }),
              }
      } else {
        const time = Date.parse(last.occurred_at)
        const id = last.external_id
        afterState =
          secretKinds(id).length > 0 || contactLike(id)
            ? { time: new Date(time).toISOString(), digest: createHash("sha256").update(id).digest("hex") }
            : { time: new Date(time).toISOString(), id }
      }
      const cursor = encodeBoundCursor(binding, { after: afterState, owner: ownerTag })
      return eventsListResult({ source: SOURCE, account, owner: identity.owner }, screened.events, cursor, more || fit < events.length || chosen.length > wanted, {
        ...(request.scope === undefined ? {} : { scope: request.scope }),
        ...(screened.refused.length === 0 ? {} : { refused: screened.refused }),
        plugin: options.package,
        asOf: new Date(now).toISOString(),
      })
    },
  }
}
