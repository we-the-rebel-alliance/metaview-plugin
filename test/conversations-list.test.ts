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
})

test("an answer cut by the source's maxBytes lists fewer rows and says truncated", async () => {
  const small = createProvider(fakeHost(), { plugin: manifest.plugin.name, package: packageName, maxBytes: 900 })
  const answer = await small.list({ account: "work", now: NOW, call: providerCall() })
  assert.ok(answer.data.rows.length >= 1)
  assert.ok(answer.data.rows.length < 4)
  assert.equal(answer.data.truncated, true)
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= 900)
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
