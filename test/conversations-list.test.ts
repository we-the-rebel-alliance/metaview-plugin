/**
 * `conversations_list`: the `metaview.conversations.list` snapshot.
 *
 * The source answers the contract's `table` output newest first, checked against the contract's own schema, and each
 * answer is proved to carry no transcript, summary, email or phone number. The row bound and the source's `maxBytes`
 * both cut the list with `truncated: true`, and a call that names another source is refused before any read.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { SourceError } from "@we-the-rebel-alliance/plugin-contract/events"
import { findSource, maxBytesOf } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { checkOutput } from "@we-the-rebel-alliance/plugin-contract/outputs"
import { acceptAnswer } from "@we-the-rebel-alliance/plugin-contract/read"
import { manifest, packageName } from "../src/manifest.ts"
import { createProvider, LIST_SOURCE } from "../src/provider/client.ts"
import { fakeHost } from "./support/fake-metaview.ts"
import { callsOf, NOW, providerCall, run, runtimeFor, runtimeWith } from "./support/handlers.ts"

const source = findSource(manifest, "metaview.conversations.list")

async function codeOf(action: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await action()
    return undefined
  } catch (error) {
    if (error instanceof SourceError) return error.code
    throw error
  }
}

test("the snapshot answers the contract's table output, newest first", async () => {
  const answer = (await run(runtimeFor(), "conversations_list", {})) as Record<string, unknown>
  assert.equal(answer["account"], "work")
  assert.equal(answer["asOf"], new Date(NOW).toISOString())
  assert.equal(answer["trust"], "untrusted")
  const data = answer["data"] as Record<string, unknown>
  assert.deepEqual(
    (data["columns"] as { name: string; type: string }[]).map((column) => [column.name, column.type]),
    [
      ["id", "string"],
      ["start", "date-time"],
      ["candidate", "string"],
      ["interviewer", "string"],
      ["recorded", "boolean"],
      ["url", "string"],
    ],
  )
  const rows = data["rows"] as Record<string, unknown>[]
  // Newest first: 21 November, then 20, then 19, then 18.
  assert.deepEqual(
    rows.map((row) => row["id"]),
    ["9004", "9003", "9002", "9001"],
  )
  assert.equal(data["truncated"], false)
})

test("every row is metadata: a name, a time, a flag and a link, and never content", async () => {
  const answer = (await run(runtimeFor(), "conversations_list", {})) as { data: { rows: Record<string, unknown>[] } }
  const first = answer.data.rows.find((row) => row["id"] === "9001")
  assert.ok(first !== undefined)
  assert.deepEqual(Object.keys(first).sort(), ["candidate", "id", "interviewer", "recorded", "start", "url"])
  assert.equal(first["start"], "2026-11-18T10:15:00.000Z")
  assert.equal(first["recorded"], true)
  // The vendor's own link loses its query, which could carry a token.
  assert.equal(first["url"], "https://app.metaview.ai/conversations/9001")
  // No transcript, summary, email or phone number reaches a cell, whichever field a row holds.
  const text = JSON.stringify(answer.data)
  assert.doesNotMatch(text, /transcript|summary|@|\+\d{6,}/i)
})

test("a table name comes from a non-address label only, never from the provider value or an email", async () => {
  const row = {
    id: 8201,
    url: "https://app.metaview.ai/conversations/8201",
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: "synthetic.candidate@example.test" }],
      "default:interviewer": [{ value: "user-101", label: "synthetic.interviewer@example.test" }],
    },
  }
  const host = fakeHost({ answers: { search_conversations: { conversations: [row], total_count: 1, has_more: false } } })
  const answer = await run(runtimeFor(undefined, host), "conversations_list", {})
  const rows = (answer as { data: { rows: Record<string, unknown>[] } }).data.rows
  assert.equal(rows.length, 1)
  assert.equal(rows[0]?.["candidate"], null)
  assert.equal(rows[0]?.["interviewer"], null)
  assert.equal(JSON.stringify(answer).includes("@"), false)
})

test("the answer passes the contract's own check for the declared source", async () => {
  assert.ok(source !== undefined)
  const answer = await run(runtimeFor(), "conversations_list", {})
  const accepted = acceptAnswer(source, "work", answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  assert.equal(accepted.kind, "snapshot")
  const checked = checkOutput("table", (answer as { data: unknown }).data)
  assert.equal(checked.ok, true)
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= maxBytesOf(source))
})

test("the snapshot reads one search call, sorted newest first, and nothing else", async () => {
  const host = fakeHost()
  await run(runtimeFor(undefined, host), "conversations_list", {})
  assert.deepEqual(
    callsOf(host).map((call) => call.tool),
    ["get_user_context", "search_conversations"],
  )
  const search = callsOf(host).find((call) => call.tool === "search_conversations")
  assert.equal(search?.input["sort_ascending"], false)
  assert.equal(search?.input["only_show_recorded_conversations"], true)
  assert.equal(search?.input["sort_by"], "default:start_time")
  assert.equal(search?.input["limit"], 50)
  assert.equal(typeof search?.input["rationale"], "string")
  assert.deepEqual(search?.input["fields"], ["default:start_time", "default:candidate", "default:interviewer"], "the snapshot pins fixed metadata fields, never a transcript, summary or AI field")
})

test("an answer cut by the source's maxBytes lists fewer rows and says truncated", async () => {
  const small = createProvider(fakeHost(), { plugin: manifest.plugin.name, package: packageName, maxBytes: 900 })
  const answer = await small.list({ account: "work", now: NOW, call: providerCall() })
  assert.ok(answer.data.rows.length >= 1)
  assert.ok(answer.data.rows.length < 4)
  assert.equal(answer.data.truncated, true)
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= 900)
})

test("the table's own maxBytes cuts fifty long conversations, not the feed's larger limit", async () => {
  // Both limits are wired as production wires them: the feed's 256 KB and the table's own 64 KB.
  assert.ok(source !== undefined)
  const listLimit = maxBytesOf(source)
  assert.equal(listLimit, 65_536)
  const conversations = Array.from({ length: 50 }, (_, index) => ({
    id: 8000 + index,
    url: `https://app.metaview.ai/conversations/${8000 + index}`,
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: `2026-11-${String((index % 28) + 1).padStart(2, "0")}T10:15:00.000Z`, label: "2026-11-01" }],
      "default:candidate": [{ value: `candidate-${8000 + index}`, label: `Candidate ${"N".repeat(1_500)} ${index}` }],
      "default:interviewer": [{ value: `user-${index}`, label: `Interviewer ${"M".repeat(1_500)} ${index}` }],
    },
  }))
  const host = fakeHost({ answers: { search_conversations: { conversations, total_count: conversations.length, has_more: false } } })
  const provider = createProvider(host, { plugin: manifest.plugin.name, package: packageName, maxBytes: 262_144, listMaxBytes: listLimit })
  const answer = await provider.list({ account: "work", now: NOW, call: providerCall() })
  // The whole envelope, not only its data, is what a consumer accepts; fifty long rows are far over 64 KB.
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= listLimit, `the full envelope is ${Buffer.byteLength(JSON.stringify(answer))} bytes`)
  assert.ok(answer.data.rows.length >= 1)
  assert.ok(answer.data.rows.length < conversations.length)
  assert.equal(answer.data.truncated, true)
  const accepted = acceptAnswer(source, "work", answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  assert.equal(accepted.kind, "snapshot")
})

test("an empty list is an answer, as a snapshot of nothing", async () => {
  const empty = runtimeWith({ answers: { search_conversations: { conversations: [], total_count: 0, has_more: false } } })
  const answer = (await run(empty, "conversations_list", {})) as { data: { rows: unknown[]; truncated: boolean } }
  assert.deepEqual(answer.data.rows, [])
  assert.equal(answer.data.truncated, false)
})

test("an answer with no conversation list at all is UNAVAILABLE, not an empty table", async () => {
  const broken = runtimeWith({ answers: { search_conversations: { unrelated: true } } })
  assert.equal(await codeOf(() => run(broken, "conversations_list", {})), "UNAVAILABLE")
})

test("the source names one source, and another name or another account's alias is refused", async () => {
  const runtime = runtimeFor()
  const answer = (await run(runtime, "conversations_list", { source: LIST_SOURCE })) as Record<string, unknown>
  assert.equal(answer["account"], "work")
  assert.equal(await codeOf(() => run(runtime, "conversations_list", { source: "conversations" })), "SOURCE_UNKNOWN")
  assert.equal(await codeOf(() => run(runtime, "conversations_list", { source: 7 })), "INPUT_INVALID")
  const personal = (await run(runtime, "conversations_list", {}, "personal")) as { account: string; data: { rows: { id: string }[] } }
  assert.equal(personal.account, "personal")
  assert.deepEqual(
    personal.data.rows.map((row) => row.id),
    ["9102", "9101"],
  )
})

test("a cell over the table's bound is cut, so the table still passes the contract's own check", async () => {
  // A conversation whose candidate label is far longer than a table cell allows: the row is cut, never sent broken.
  const conversation = {
    id: 7001,
    url: "https://app.metaview.ai/conversations/7001",
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: "candidate-7001", label: "N".repeat(9000) }],
      "default:interviewer": [{ value: "user-101", label: "Interviewer" }],
    },
  }
  const long = runtimeWith({ answers: { search_conversations: { conversations: [conversation], total_count: 1, has_more: false } } })
  const answer = await run(long, "conversations_list", {})
  assert.ok(source !== undefined)
  const accepted = acceptAnswer(source, "work", answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  const rows = (answer as { data: { rows: Record<string, unknown>[] } }).data.rows
  assert.equal(rows.length, 1)
  const candidate = rows[0]?.["candidate"]
  assert.equal(typeof candidate, "string")
  assert.ok((candidate as string).length <= 4096, "the cell is within the table's bound")
})

test("the same call answers the same table, byte for byte", async () => {
  const once = () => run(runtimeFor(), "conversations_list", {})
  assert.deepEqual(await once(), await once())
})

test("phone labels, contact-like ids and contact-like link paths are withheld while numeric ids stay exact", async () => {
  const rows = [
    conversation({
      id: 8301,
      url: "https://app.metaview.ai/conversations/foo@example.test",
      candidate: "+1 (555) 010-0101",
      interviewer: "555-010-0102",
    }),
    conversation({ id: "+15550001003" }),
    conversation({ id: 15550001004, candidate: "5550100105", interviewer: "Synthetic Interviewer" }),
  ]
  const answer = await tableOf(rows)
  assert.deepEqual(
    answer.data.rows.map((row) => row["id"]),
    ["8301", "15550001004"],
  )
  assert.equal(answer.data.rows[0]?.["candidate"], null)
  assert.equal(answer.data.rows[0]?.["interviewer"], null)
  assert.equal(answer.data.rows[0]?.["url"], null)
  assert.equal(answer.data.rows[1]?.["candidate"], null)
  assert.equal(answer.data.rows[1]?.["interviewer"], "Synthetic Interviewer")
  const text = JSON.stringify(answer)
  for (const leaked of ["+1 (555) 010-0101", "555-010-0102", "foo@example.test", "+15550001003", "5550100105"]) {
    assert.equal(text.includes(leaked), false, `${leaked} leaked from the table`)
  }
})

// ---------------------------------------------------------------------------------------------------------------
// The row's own hardening: a secret is dropped before a cell is cut, a link is a URL, and a start is a real time
// ---------------------------------------------------------------------------------------------------------------

/** One conversation whose fields the test chooses, as `search_conversations` answers it. */
function conversation(input: {
  readonly id?: unknown
  readonly url?: unknown
  readonly start?: unknown
  readonly candidate?: string
  readonly interviewer?: string
}): Record<string, unknown> {
  return {
    id: input.id ?? 8100,
    url: input.url === null ? null : (input.url ?? "https://app.metaview.ai/conversations/8100"),
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: input.start ?? "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: "candidate-8100", label: input.candidate ?? "Candidate One" }],
      "default:interviewer": [{ value: "user-101", label: input.interviewer ?? "Interviewer One" }],
    },
  }
}

/** The table a `search_conversations` answer carrying these rows makes. */
async function tableOf(rows: readonly Record<string, unknown>[]) {
  const host = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  return (await run(runtimeFor(undefined, host), "conversations_list", {})) as { data: { rows: Record<string, unknown>[]; truncated: boolean } }
}

test("a row holding a secret in an id, a name or a link path is dropped before any cell is cut", async () => {
  // Each text holds something the contract reads as a credential; none may reach a cell, even truncated. The sample
  // is assembled from parts, so no committed line is itself a credential assignment.
  const secret = ["api", "key"].join("_") + "=" + ["abcd", "1234", "efgh", "5678"].join("")
  for (const row of [
    conversation({ candidate: `Candidate ${secret}` }),
    conversation({ interviewer: `Interviewer ${secret}` }),
    conversation({ url: `https://app.metaview.ai/conversations/8100/${secret}` }),
    conversation({ id: `8100-${secret}` }),
  ]) {
    const answer = await tableOf([row])
    assert.deepEqual(answer.data.rows, [], `a row holding ${JSON.stringify(row["url"])} is dropped`)
    assert.equal(answer.data.truncated, false, "a dropped row is not a truncation")
  }
  // A clean row beside a secret one still answers.
  const mixed = await tableOf([conversation({ candidate: `Candidate ${secret}` }), conversation({ id: 8101 })])
  assert.deepEqual(
    mixed.data.rows.map((row) => row["id"]),
    ["8101"],
  )
  // A token in a query is dropped with the query, so the row's link is the clean app link and the row is kept.
  const query = await tableOf([conversation({ url: `https://app.metaview.ai/conversations/8100?access_token=${"a".repeat(32)}` })])
  assert.deepEqual(
    query.data.rows.map((row) => row["url"]),
    ["https://app.metaview.ai/conversations/8100"],
  )
})

test("a link is a URL: an explicit port or an over-long path is refused, never cut with an ellipsis", async () => {
  const clean = await tableOf([conversation({})])
  assert.equal(clean.data.rows[0]?.["url"], "https://app.metaview.ai/conversations/8100")
  for (const url of [
    "https://app.metaview.ai:8443/conversations/8100",
    `https://app.metaview.ai/conversations/${"9".repeat(2_048)}`,
    `https://${["user", "pass"].join(":")}@app.metaview.ai/conversations/8100`,
    "http://app.metaview.ai/conversations/8100",
    "https://evil.example/conversations/8100",
  ]) {
    const answer = await tableOf([conversation({ url })])
    assert.equal(answer.data.rows[0]?.["url"], null, `${url} is not a Metaview app link`)
  }
  // A path at the bound exactly is kept; the link is never passed through `cell()`.
  const longest = `https://app.metaview.ai/${"9".repeat(2_048 - "https://app.metaview.ai/".length)}`
  const answer = await tableOf([conversation({ url: longest })])
  assert.equal(answer.data.rows[0]?.["url"], longest)
})

test("a start is a full ISO timestamp with a zone and a real calendar day, or the cell is null", async () => {
  const kept = await tableOf([conversation({ start: "2026-11-18T10:15:00.000Z" })])
  assert.equal(kept.data.rows[0]?.["start"], "2026-11-18T10:15:00.000Z")
  const offset = await tableOf([conversation({ start: "2026-11-18T10:15:00+01:00" })])
  assert.equal(offset.data.rows[0]?.["start"], "2026-11-18T09:15:00.000Z")
  // A bare date, an offsetless local time, an impossible day and an out-of-range date are not times this source reads:
  // the cell is null, and never a date the row's own text did not name.
  for (const start of ["2026-11-18", "2026-11-18T10:15:00", "2026-02-31T10:15:00.000Z", "2026-13-01T10:15:00.000Z", "2026-11-18T25:15:00.000Z"]) {
    const answer = await tableOf([conversation({ start })])
    assert.equal(answer.data.rows[0]?.["start"], null, `${start} is not a start this source reads`)
  }
  // A numeric start is read only inside a JavaScript Date's own range.
  const numeric = await tableOf([conversation({ start: Date.parse("2026-11-18T10:15:00.000Z") })])
  assert.equal(numeric.data.rows[0]?.["start"], "2026-11-18T10:15:00.000Z")
  for (const out of [8.64e15 + 1, -8.64e15 - 1, 1e300]) {
    const answer = await tableOf([conversation({ start: out })])
    assert.equal(answer.data.rows[0]?.["start"], null, `${out} is outside a JavaScript Date's range`)
  }
  // A feed page drops such a row instead: the source's total order needs a start.
  const host = fakeHost({ answers: { search_conversations: { conversations: [conversation({ start: "2026-11-18" })], total_count: 1, has_more: false } } })
  const page = (await run(runtimeFor(undefined, host), "events_list", { since: "2026-11-01T00:00:00.000Z" })) as { events: unknown[] }
  assert.deepEqual(page.events, [])
})
