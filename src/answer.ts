/**
 * Deterministic local formatter for cited transcript excerpts from Metaview's actual `search_conversations` fields.
 *
 * This is a pure, read-only library entry. It performs no network call, stores nothing and never reads
 * `default:summary` or any other field as transcript text. It quotes a line only when the returned
 * `default:transcript` entry contains an exact speaker label, time range and text, and it emits an explicit unavailable
 * answer for missing, ambiguous, contradictory, credential-shaped or unsafe display evidence.
 */
import { secretKinds } from "@we-the-rebel-alliance/plugin-contract/events"
export interface TranscriptAnswerRequest {
  /** One account's raw `search_conversations` answer object, never an array or a merged multi-account answer. */
  readonly response: unknown
  /** Optional exact provider conversation id used only for selection; it is never printed in the answer text. */
  readonly conversationId?: string | number
  /** Exact speaker label from the transcript line, including its role label when the line has one. */
  readonly speaker?: string
  /** Exact `M:SS-M:SS` time range from the transcript line. */
  readonly range?: string
  /** Exact transcript text after the range; no fuzzy matching, inference or summary text is accepted. */
  readonly quote?: string
}

export interface CitedTranscriptExcerpt {
  readonly speaker: string
  readonly range: string
  readonly quote: string
  readonly link: string
}

export type UnavailableReason = "input" | "missing" | "ambiguous" | "unsafe-link" | "unsafe-evidence"

export type TranscriptAnswer =
  | { readonly status: "available"; readonly text: string; readonly excerpts: readonly CitedTranscriptExcerpt[] }
  | {
      readonly status: "unavailable"
      readonly text: string
      readonly reason: UnavailableReason
    }

type Row = Record<string, unknown>

const plain = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value)
const UNAVAILABLE = "Transcript evidence unavailable:"

const MAX_LINK_CHARS = 2048

function unavailable(reason: UnavailableReason, detail: string): TranscriptAnswer {
  return { status: "unavailable", reason, text: `${UNAVAILABLE} ${detail}` }
}

function hasUnsafeDisplay(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true
    if (code === 0x061c) return true
    if (code >= 0x200b && code <= 0x200f) return true
    if (code >= 0x2028 && code <= 0x202e) return true
    if (code >= 0x2060 && code <= 0x206f) return true
    if (code === 0xfeff || (code >= 0xfff9 && code <= 0xfffb)) return true
  }
  return false
}

function hasSecret(...values: readonly string[]): boolean {
  return values.some((value) => secretKinds(value).length > 0)
}

/** A returned app link on Metaview's one app host, matching the same conversation id with query and fragment stripped. */
function safeLink(value: unknown, conversationId: string): string | undefined {
  if (typeof value !== "string") return undefined
  const raw = value.trim()
  if (raw === "" || raw.length > MAX_LINK_CHARS) return undefined
  try {
    const url = new URL(raw)
    if (url.protocol !== "https:" || url.hostname !== "app.metaview.ai" || url.username !== "" || url.password !== "" || url.port !== "") {
      return undefined
    }
    const match = /^\/conversations\/([A-Za-z0-9._-]+)\/?$/.exec(url.pathname)
    if (match === null || match[1] !== conversationId) return undefined
    return `https://app.metaview.ai/conversations/${match[1]}`
  } catch {
    return undefined
  }
}

interface ParsedLine {
  readonly row: Row
  readonly conversationKey: string
  readonly speaker: string
  readonly range: string
  readonly start: number
  readonly end: number
  readonly quote: string
}

interface ParsedRange {
  readonly range: string
  readonly start: number
  readonly end: number
}

function validRange(minutesStart: string, secondsStart: string, minutesEnd: string, secondsEnd: string): ParsedRange | undefined {
  const startSeconds = Number(secondsStart)
  const endSeconds = Number(secondsEnd)
  if (!Number.isSafeInteger(startSeconds) || !Number.isSafeInteger(endSeconds) || startSeconds > 59 || endSeconds > 59) return undefined
  const startMinutes = Number(minutesStart)
  const endMinutes = Number(minutesEnd)
  if (!Number.isSafeInteger(startMinutes) || !Number.isSafeInteger(endMinutes)) return undefined
  const start = startMinutes * 60 + startSeconds
  const end = endMinutes * 60 + endSeconds
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) return undefined
  return { range: `${minutesStart}:${secondsStart}-${minutesEnd}:${secondsEnd}`, start, end }
}

const SPEAKER_LABEL = /^\p{L}[\p{L}\p{M}\p{N}'’. -]* \((?:[A-Za-z](?:[A-Za-z .-]*[A-Za-z])?)\)$/u

function parseLine(rawLine: string): { readonly speaker: string; readonly range: string; readonly start: number; readonly end: number; readonly quote: string } | undefined {
  if (hasUnsafeDisplay(rawLine)) return undefined
  // The first " @" is the speaker boundary; any later " @range:" inside the quote stays part of the whole quote.
  const boundary = rawLine.indexOf(" @")
  if (boundary <= 0) return undefined
  const speaker = rawLine.slice(0, boundary)
  if (!SPEAKER_LABEL.test(speaker)) return undefined
  const rest = rawLine.slice(boundary + 2)
  const match = /^(\d+):(\d{2})-(\d+):(\d{2}): ([\s\S]+)$/.exec(rest)
  if (match === null) return undefined
  const parsedRange = validRange(match[1] ?? "", match[2] ?? "", match[3] ?? "", match[4] ?? "")
  const quote = match[5] ?? ""
  if (parsedRange === undefined || quote.trim() === "") return undefined
  return { speaker, range: parsedRange.range, start: parsedRange.start, end: parsedRange.end, quote }
}

function parseLines(row: Row, conversationKey: string): { readonly lines: ParsedLine[]; readonly malformed: boolean; readonly secret: boolean } {
  const fields = plain(row["fields"]) ? row["fields"] : undefined
  if (fields === undefined) return { lines: [], malformed: false, secret: false }
  const entries = fields["default:transcript"]
  if (!Array.isArray(entries)) return { lines: [], malformed: false, secret: false }
  const lines: ParsedLine[] = []
  let malformed = false
  let secret = false
  for (const entry of entries) {
    if (!plain(entry) || typeof entry["value"] !== "string") {
      malformed = true
      continue
    }
    for (const rawLine of entry["value"].split(/\r?\n/)) {
      if (rawLine === "") continue
      if (hasSecret(rawLine)) {
        secret = true
        continue
      }
      const parsed = parseLine(rawLine)
      if (parsed === undefined) {
        malformed = true
        continue
      }
      lines.push({ row, conversationKey, ...parsed })
    }
  }
  return { lines, malformed, secret }
}

interface IdentifiedRow {
  readonly row: Row
  readonly conversationKey: string
}

function identifyRows(conversations: readonly unknown[]): { readonly rows: IdentifiedRow[] } | { readonly problem: string; readonly reason: UnavailableReason } {
  const rows: IdentifiedRow[] = []
  const seen = new Set<string>()
  for (const raw of conversations) {
    if (!plain(raw)) return { problem: "the answer contains a conversation row that is not an object.", reason: "ambiguous" }
    const id = raw["id"]
    const conversationKey = typeof id === "string" || (typeof id === "number" && Number.isFinite(id)) ? String(id) : ""
    if (conversationKey === "" || conversationKey.trim() === "") {
      return { problem: "a conversation row has no identifiable id.", reason: "ambiguous" }
    }
    if (hasSecret(conversationKey)) {
      return { problem: "a conversation row id holds credential-shaped text and is refused.", reason: "unsafe-evidence" }
    }
    if (seen.has(conversationKey)) return { problem: "the answer contains duplicate conversation rows; refusing to choose between them.", reason: "ambiguous" }
    seen.add(conversationKey)
    rows.push({ row: raw, conversationKey })
  }
  return { rows }
}

function selector(value: unknown): string | undefined | false {
  if (value === undefined) return undefined
  if (typeof value !== "string" || value === "") return false
  return value
}

function renderExcerpt(excerpt: CitedTranscriptExcerpt): string {
  return `${excerpt.speaker} @${excerpt.range}: "${excerpt.quote}"\n${excerpt.link}`
}

/**
 * Render a deterministic cited transcript answer from one raw `search_conversations` response.
 * Only exact lines in each conversation's `default:transcript` field are eligible.
 */
export function renderTranscriptAnswer(request: TranscriptAnswerRequest): TranscriptAnswer {
  if (!plain(request) || !plain(request.response) || !Array.isArray(request.response["conversations"])) {
    return unavailable("input", "pass one Metaview search_conversations answer object and an exact transcript selection.")
  }
  const conversationId =
    request.conversationId === undefined
      ? undefined
      : typeof request.conversationId === "string" || typeof request.conversationId === "number"
        ? String(request.conversationId)
        : false
  if (conversationId === false || conversationId === "") {
    return unavailable("input", "pass a conversation as a non-empty string or number, or omit it.")
  }
  const speaker = selector(request.speaker)
  const range = selector(request.range)
  const quote = selector(request.quote)
  if (speaker === false || range === false || quote === false) {
    return unavailable("input", "pass exact non-empty strings for speaker, time range and quote, or omit them.")
  }
  if (conversationId === undefined && speaker === undefined && range === undefined && quote === undefined) {
    return unavailable("input", "pass an exact quote, speaker, time range or conversation to select transcript evidence.")
  }

  const identified = identifyRows(request.response["conversations"])
  if ("problem" in identified) return unavailable(identified.reason, identified.problem)
  let candidates = identified.rows
  if (conversationId !== undefined) {
    candidates = identified.rows.filter((row) => row.conversationKey === conversationId)
    if (candidates.length === 0) return unavailable("missing", "no conversation in this answer matches the requested selection.")
  }

  const availableRows = candidates.filter((row) => row.row["has_transcript"] === true)
  const parsed: ParsedLine[] = []
  for (const row of availableRows) {
    const result = parseLines(row.row, row.conversationKey)
    if (result.secret) return unavailable("unsafe-evidence", "the transcript evidence contains credential-shaped text and is refused.")
    if (result.malformed) return unavailable("missing", "the transcript evidence is malformed or unsupported.")
    parsed.push(...result.lines)
  }
  if (parsed.length === 0) {
    return unavailable(
      "missing",
      conversationId === undefined
        ? "no captured transcript is available in this answer."
        : "no captured transcript is available for the selected conversation.",
    )
  }
  for (const line of parsed) {
    if (hasSecret(line.speaker, line.quote)) {
      return unavailable("unsafe-evidence", "the transcript evidence contains credential-shaped text and is refused.")
    }
  }
  const seenQuotes = new Map<string, string>()
  for (const line of parsed) {
    const key = `${line.conversationKey}\u0000${line.speaker}\u0000${line.start}-${line.end}`
    const previous = seenQuotes.get(key)
    if (previous !== undefined && previous !== line.quote) {
      return unavailable("ambiguous", "conflicting transcript quotes appear at the same speaker and time range.")
    }
    seenQuotes.set(key, line.quote)
  }

  const matches = parsed.filter(
    (line) =>
      (conversationId === undefined || line.conversationKey === conversationId) &&
      (speaker === undefined || line.speaker === speaker) &&
      (range === undefined || line.range === range) &&
      (quote === undefined || line.quote === quote),
  )
  if (matches.length === 0) {
    return unavailable("missing", "no transcript line matches the exact requested evidence.")
  }
  if (matches.length > 1) {
    const distinctConversations = new Set(matches.map((line) => line.conversationKey))
    // A conversation-only selection may render its transcript lines; any quote, speaker or range selection that
    // matches more than one line is ambiguous and is refused instead of choosing one.
    if (!(conversationId !== undefined && speaker === undefined && range === undefined && quote === undefined) || distinctConversations.size > 1) {
      return unavailable("ambiguous", "multiple transcript lines match; provide a speaker, time range or conversation to disambiguate.")
    }
  }

  const excerpts: CitedTranscriptExcerpt[] = []
  for (const line of matches) {
    const link = safeLink(line.row["url"], line.conversationKey)
    if (link === undefined) return unavailable("unsafe-link", "the returned link is not a safe Metaview app link.")
    if (hasSecret(link)) return unavailable("unsafe-evidence", "the transcript evidence contains credential-shaped text and is refused.")
    excerpts.push({ speaker: line.speaker, range: line.range, quote: line.quote, link })
  }
  return { status: "available", text: excerpts.map(renderExcerpt).join("\n\n"), excerpts }
}
