/**
 * Deterministic local formatter for cited transcript excerpts from Metaview's actual `search_conversations` fields.
 *
 * This is a pure, read-only library entry. It performs no network call, stores nothing and never reads
 * `default:summary` or any other field as transcript text. It quotes a line only when the returned
 * `default:transcript` entry contains an exact speaker label, time range and text, and it emits an explicit unavailable
 * answer for missing, ambiguous or unsafe evidence.
 */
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

export type TranscriptAnswer =
  | { readonly status: "available"; readonly text: string; readonly excerpts: readonly CitedTranscriptExcerpt[] }
  | {
      readonly status: "unavailable"
      readonly text: string
      readonly reason: "input" | "missing" | "ambiguous" | "unsafe-link"
    }

type Row = Record<string, unknown>

const plain = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value)
const UNAVAILABLE = "Transcript evidence unavailable:"

const MAX_LINK_CHARS = 2048

function unavailable(reason: "input" | "missing" | "ambiguous" | "unsafe-link", detail: string): TranscriptAnswer {
  return { status: "unavailable", reason, text: `${UNAVAILABLE} ${detail}` }
}

/** A returned app link on Metaview's one app host, with any query or fragment stripped and only a conversation path. */
function safeLink(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const raw = value.trim()
  if (raw === "" || raw.length > MAX_LINK_CHARS) return undefined
  try {
    const url = new URL(raw)
    if (url.protocol !== "https:" || url.hostname !== "app.metaview.ai" || url.username !== "" || url.password !== "" || url.port !== "") {
      return undefined
    }
    if (!/^\/conversations\/[A-Za-z0-9._-]+\/?$/.test(url.pathname)) return undefined
    return `https://app.metaview.ai${url.pathname.replace(/\/$/, "")}`
  } catch {
    return undefined
  }
}

interface ParsedLine {
  readonly row: Row
  readonly conversationKey: string
  readonly speaker: string
  readonly range: string
  readonly quote: string
}

const TRANSCRIPT_LINE = /^(.+) @(\d+:\d{2}-\d+:\d{2}): ([\s\S]+)$/

function parseLines(row: Row): ParsedLine[] {
  const fields = plain(row["fields"]) ? row["fields"] : undefined
  if (fields === undefined) return []
  const entries = fields["default:transcript"]
  if (!Array.isArray(entries)) return []
  const conversationKey = typeof row["id"] === "string" || typeof row["id"] === "number" ? String(row["id"]) : ""
  const lines: ParsedLine[] = []
  for (const entry of entries) {
    if (!plain(entry) || typeof entry["value"] !== "string") continue
    for (const rawLine of entry["value"].split(/\r?\n/)) {
      if (rawLine === "") continue
      const match = TRANSCRIPT_LINE.exec(rawLine)
      if (match === null) continue
      const speaker = match[1]
      const range = match[2]
      const quote = match[3]
      if (speaker === undefined || range === undefined || quote === undefined) continue
      lines.push({ row, conversationKey, speaker, range, quote })
    }
  }
  return lines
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

  const rows = request.response["conversations"].filter(plain)
  let candidates = rows
  if (conversationId !== undefined) {
    candidates = rows.filter((row) => (typeof row["id"] === "string" || typeof row["id"] === "number" ? String(row["id"]) : "") === conversationId)
    if (candidates.length === 0) return unavailable("missing", "no conversation in this answer matches the requested selection.")
    if (candidates.length > 1) return unavailable("ambiguous", "more than one conversation row matches the requested selection.")
  }

  const availableRows = candidates.filter((row) => row["has_transcript"] === true)
  const parsed: ParsedLine[] = []
  for (const row of availableRows) parsed.push(...parseLines(row))
  if (parsed.length === 0) {
    return unavailable(
      "missing",
      conversationId === undefined
        ? "no captured transcript is available in this answer."
        : "no captured transcript is available for the selected conversation.",
    )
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
    const link = safeLink(line.row["url"])
    if (link === undefined) return unavailable("unsafe-link", "the returned link is not a safe Metaview app link.")
    excerpts.push({ speaker: line.speaker, range: line.range, quote: line.quote, link })
  }
  return { status: "available", text: excerpts.map(renderExcerpt).join("\n\n"), excerpts }
}
