import assert from "node:assert/strict"
import { test } from "node:test"
import { acceptAnswer } from "@we-the-rebel-alliance/plugin-contract/read"
import { SourceError, type EventsListRequest } from "@we-the-rebel-alliance/plugin-contract/events"
import { findSource } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { manifest, packageName } from "../src/manifest.ts"
import { createProvider, SOURCE, type ProviderCall, type ProviderHost } from "../src/provider/client.ts"
import { fakeHost } from "./support/fake-metaview.ts"
import { callsOf, NOW, providerCall } from "./support/handlers.ts"

const provider = (host: ProviderHost = fakeHost()) => createProvider(host, { plugin: manifest.plugin.name, package: packageName })
const call: ProviderCall = providerCall()

const request = (overrides: Partial<EventsListRequest> = {}): EventsListRequest => ({ limit: 100, ...overrides })

/** The `SourceError` code a call refuses with, or undefined when it answers. */
async function refusalCode(action: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await action()
    return undefined
  } catch (error) {
    return error instanceof SourceError ? error.code : undefined
  }
}

const since = Date.parse("2026-11-01T00:00:00.000Z")

test("a page is metadata-only meetings, oldest first, marked untrusted", async () => {
  const page = await provider().page({ account: "work", request: request({ since }), now: NOW, call })
  assert.equal(page.source, SOURCE)
  assert.equal(page.account, "work")
  assert.equal(page.plugin, packageName)
  assert.equal(page.trust, "untrusted")
  assert.deepEqual(page.events.map((event) => event.external_id), ["9001", "9002", "9003", "9004"])
  assert.ok(page.events.every((event) => event.kind === "meeting" && event.text === ""))
  const first = page.events[0]
  assert.ok(first !== undefined)
  assert.equal(first.title, "Metaview conversation 9001")
  assert.equal(first.url, "https://app.metaview.ai/conversations/9001")
  assert.deepEqual(
    first.actors.map((actor) => [actor.role, actor.name ?? null]),
    [
      ["participant", null],
      ["candidate", "<redacted:personal>"],
      ["interviewer", "<redacted:personal>"],
    ],
  )
  const source = findSource(manifest, "metaview.conversations")
  assert.ok(source !== undefined)
  const accepted = acceptAnswer(source, "work", page)
  if (!accepted.ok) throw new Error(accepted.failure.message)
})

const METADATA_FIELDS = ["default:start_time", "default:candidate", "default:interviewer"]

test("source reads pin metadata-only fields, never summaries or AI field evaluations", async () => {
  const host = fakeHost()
  const page = await provider(host).page({ account: "work", request: request({ since }), now: NOW, call })
  const list = await provider(host).list({ account: "work", now: NOW, call })
  assert.ok(page.events.length > 0)
  assert.ok(list.data.rows.length > 0)
  const searches = callsOf(host).filter((call) => call.tool === "search_conversations")
  assert.equal(searches.length, 2)
  for (const call of searches) {
    assert.deepEqual(call.input["fields"], METADATA_FIELDS, "the source requests only fixed metadata fields")
    const rendered = JSON.stringify(call.input)
    assert.doesNotMatch(rendered, /default:summary|default:transcript|AI:/, "no content or AI field is requested")
  }
  assert.deepEqual([...new Set(callsOf(host).map((call) => call.tool))].sort(), ["get_user_context", "search_conversations"])
})

test("the scope narrows the page to the confirmed report", async () => {
  const page = await provider().page({ account: "work", request: request({ since, scope: { reports: ["rpt-research"] } }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["9001", "9002"])
  assert.deepEqual(page.scope, { reports: ["rpt-research"] })
})

test("a report-scoped page pins explicit metadata fields so a report's configured summary or AI fields are not returned", async () => {
  const host = fakeHost()
  const page = await provider(host).page({ account: "work", request: request({ since, scope: { reports: ["rpt-research"] } }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["9001", "9002"])
  const searches = callsOf(host).filter((call) => call.tool === "search_conversations")
  assert.equal(searches.length, 1)
  assert.equal(searches[0]?.input["report_id"], "rpt-research")
  assert.deepEqual(searches[0]?.input["fields"], METADATA_FIELDS)
  assert.doesNotMatch(JSON.stringify(searches[0]?.input["fields"]), /default:summary|default:transcript|AI:/)
})

test("a cursor lists what follows it, and a later page can be empty", async () => {
  const first = await provider().page({ account: "work", request: request({ since, limit: 2 }), now: NOW, call })
  assert.deepEqual(first.events.map((event) => event.external_id), ["9001", "9002"])
  assert.equal(first.more, true)
  const second = await provider().page({ account: "work", request: request({ cursor: first.cursor, limit: 100 }), now: NOW, call })
  assert.deepEqual(second.events.map((event) => event.external_id), ["9003", "9004"])
  assert.equal(second.more, false)
  const third = await provider().page({ account: "work", request: request({ cursor: second.cursor, limit: 100 }), now: NOW, call })
  assert.deepEqual(third.events, [])
  assert.equal(third.more, false)
})

test("since then cursor-only paging lists each matching event exactly once", async () => {
  const reader = provider()
  const lower = Date.parse("2026-11-19T08:40:00.000Z")
  const seen: string[] = []
  let cursor: string | undefined
  for (let page = 0; page < 10; page++) {
    const answer = await reader.page({ account: "work", request: request({ ...(cursor === undefined ? { since: lower } : { cursor }), limit: 1 }), now: NOW, call })
    seen.push(...answer.events.map((event) => event.external_id))
    if (answer.events.length === 0) break
    cursor = answer.cursor
  }
  assert.deepEqual(seen, ["9002", "9003", "9004"])
  assert.equal(new Set(seen).size, seen.length)
})

test("two conversations at the same start are split across a page boundary, with no loss or repeat", async () => {
  const pair = provider(fakeHost({ sameTimestamp: true }))
  const same = Date.parse("2026-11-23T10:00:00.000Z")
  const first = await pair.page({ account: "work", request: request({ since: same, limit: 1 }), now: NOW, call })
  assert.deepEqual(first.events.map((event) => event.external_id), ["9201"])
  assert.equal(first.more, true)
  const second = await pair.page({ account: "work", request: request({ cursor: first.cursor, limit: 1 }), now: NOW, call })
  assert.deepEqual(second.events.map((event) => event.external_id), ["9202"])
  assert.equal(second.more, false)
})

test("same-start ids 999 and 1000 are both listed exactly once with limit 1", async () => {
  const tie = provider(fakeHost({ tieText: true }))
  const same = Date.parse("2026-11-23T10:00:00.000Z")
  const first = await tie.page({ account: "work", request: request({ since: same, limit: 1 }), now: NOW, call })
  const second = await tie.page({ account: "work", request: request({ cursor: first.cursor, limit: 1 }), now: NOW, call })
  const third = await tie.page({ account: "work", request: request({ cursor: second.cursor, limit: 1 }), now: NOW, call })
  const seen = [...first.events, ...second.events].map((event) => event.external_id)
  assert.deepEqual([...seen].sort(), ["1000", "999"])
  assert.equal(new Set(seen).size, 2)
  assert.deepEqual(third.events, [])
})

test("two reports are merged before the page is cut", async () => {
  const multi = provider(fakeHost({ multiReport: true }))
  const lower = Date.parse("2026-11-20T00:00:00.000Z")
  const first = await multi.page({ account: "work", request: request({ since: lower, scope: { reports: ["rpt-a", "rpt-b"] }, limit: 2 }), now: NOW, call })
  assert.deepEqual(first.events.map((event) => event.external_id), ["1", "2"])
  const second = await multi.page({ account: "work", request: request({ cursor: first.cursor, scope: { reports: ["rpt-a", "rpt-b"] }, limit: 2 }), now: NOW, call })
  assert.deepEqual(second.events.map((event) => event.external_id), ["3"])
  const third = await multi.page({ account: "work", request: request({ cursor: second.cursor, scope: { reports: ["rpt-a", "rpt-b"] }, limit: 2 }), now: NOW, call })
  assert.deepEqual(third.events, [])
})

test("a cursor another account holds is refused, not restarted", async () => {
  const first = await provider().page({ account: "work", request: request({ since }), now: NOW, call })
  assert.equal(await refusalCode(() => provider().page({ account: "personal", request: request({ cursor: first.cursor }), now: NOW, call })), "CURSOR_INVALID")
})

test("a cursor bound to another scope is refused", async () => {
  const first = await provider().page({ account: "work", request: request({ since, scope: { reports: ["rpt-research"] } }), now: NOW, call })
  assert.equal(await refusalCode(() => provider().page({ account: "work", request: request({ cursor: first.cursor, scope: { reports: ["rpt-other"] } }), now: NOW, call })), "CURSOR_INVALID")
})

test("a malformed cursor is refused", async () => {
  assert.equal(await refusalCode(() => provider().page({ account: "work", request: request({ cursor: "not-a-cursor" }), now: NOW, call })), "CURSOR_INVALID")
})

test("a cursor is bound to the owner digest, so a third-account swap under the same alias refuses it and a fresh read updates owner.id", async () => {
  const originalParticipant = "8d1f5c7e-0000-4000-8000-000000000101"
  const swappedParticipant = "8d1f5c7e-0000-4000-8000-000000000999"
  let current = {
    organization_id: 1,
    workspace_name: "Northwind Recruiting",
    user_id: 101,
    participant_id: originalParticipant,
  }
  const host = fakeHost({
    identities: {
      work: new Proxy(
        {},
        {
          get: (_target, key) => current[key as keyof typeof current],
          has: (_target, key) => key in current,
          ownKeys: () => Reflect.ownKeys(current),
          getOwnPropertyDescriptor: (_target, key) => Object.getOwnPropertyDescriptor(current, key),
        },
      ),
      personal: { organization_id: 1, workspace_name: "Northwind Recruiting (personal)", user_id: 102, participant_id: "8d1f5c7e-0000-4000-8000-000000000102" },
    },
  })
  const reader = provider(host)
  const first = await reader.page({ account: "work", request: request({ since, limit: 1 }), now: NOW, call })
  assert.equal(first.owner.id, `metaview:${originalParticipant}`)
  const decodedText = Buffer.from(first.cursor, "base64url").toString("utf8")
  assert.equal(decodedText.includes(originalParticipant), false, "cursor never carries the raw owner id")
  assert.equal(decodedText.includes("Northwind Recruiting"), false, "cursor never carries the owner label")
  const parsed = JSON.parse(decodedText) as { readonly owner?: unknown }
  assert.match(String(parsed.owner), /^[0-9a-f]{16}$/)

  current = {
    organization_id: 1,
    workspace_name: "Contoso Recruiting",
    user_id: 303,
    participant_id: swappedParticipant,
  }
  assert.equal(await refusalCode(() => reader.page({ account: "work", request: request({ cursor: first.cursor }), now: NOW, call })), "CURSOR_INVALID")
  const fresh = await reader.page({ account: "work", request: request({ since, limit: 1 }), now: NOW, call })
  assert.equal(fresh.owner.id, `metaview:${swappedParticipant}`)
})

test("provider error messages use options.plugin instead of a hardcoded plugin name", async () => {
  const host: ProviderHost = {
    tool: { list: async () => [] },
    mcp: { list: async () => ({ data: [{ name: "custom-mv-work", status: { status: "needs_auth", error: "Sign in." } }] }) },
  } as unknown as ProviderHost
  const custom = createProvider(host, { plugin: "custom-mv", package: packageName })
  try {
    await custom.probe("work", call)
    assert.fail("expected NEEDS_SIGN_IN")
  } catch (error) {
    assert.ok(error instanceof SourceError)
    assert.equal(error.code, "NEEDS_SIGN_IN")
    assert.match(error.what, /custom-mv-work/)
    assert.match(error.next, /custom-mv-work/)
  }
})

test("the personal account reads its own conversations and no other account's", async () => {
  const page = await provider().page({ account: "personal", request: request({ since }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["9101", "9102"])
  assert.ok(page.events.every((event) => event.account === "personal"))
})

test("an empty window still answers a cursor", async () => {
  const windowStart = Date.parse("2026-11-24T00:00:00.000Z")
  const page = await provider().page({ account: "work", request: request({ since: windowStart }), now: NOW, call })
  assert.deepEqual(page.events, [])
  assert.ok(page.cursor.length > 0)
  const decoded = JSON.parse(Buffer.from(page.cursor, "base64url").toString("utf8")) as { readonly after: { readonly time: string; readonly id: string } }
  assert.deepEqual(decoded.after, { time: new Date(windowStart).toISOString(), id: "" })
})

test("an empty initial page anchors at since so a late-indexed recent conversation is not skipped", async () => {
  const windowStart = Date.parse("2026-11-24T00:00:00.000Z")
  const emptyHost = fakeHost({ answers: { search_conversations: { conversations: [], total_count: 0, has_more: false } } })
  const first = await provider(emptyHost).page({ account: "work", request: request({ since: windowStart }), now: NOW, call })
  assert.deepEqual(first.events, [])
  const lateStart = "2026-11-25T08:59:30.000Z"
  const indexedHost = fakeHost({
    answers: {
      search_conversations: {
        conversations: [
          {
            id: 9501,
            url: "https://app.metaview.ai/conversations/9501",
            has_transcript: true,
            fields: {
              "default:start_time": [{ value: lateStart, label: "2026-11-25" }],
              "default:candidate": [{ value: "candidate-9501", label: "Synthetic Candidate" }],
              "default:interviewer": [{ value: "user-101", label: "Synthetic Interviewer" }],
            },
          },
        ],
        total_count: 1,
        has_more: false,
      },
    },
  })
  const next = await provider(indexedHost).page({ account: "work", request: request({ cursor: first.cursor }), now: NOW + 60_000, call })
  assert.deepEqual(next.events.map((event) => event.external_id), ["9501"])
})

test("an empty initial page with no explicit since anchors at the default 24-hour lookback", async () => {
  const emptyHost = fakeHost({ answers: { search_conversations: { conversations: [], total_count: 0, has_more: false } } })
  const page = await provider(emptyHost).page({ account: "work", request: request({}), now: NOW, call })
  assert.deepEqual(page.events, [])
  const decoded = JSON.parse(Buffer.from(page.cursor, "base64url").toString("utf8")) as { readonly after: { readonly time: string; readonly id: string } }
  assert.deepEqual(decoded.after, { time: new Date(NOW - 24 * 3_600_000).toISOString(), id: "" })
})

test("probe names the signed-in owner and reads no conversation", async () => {
  const answer = await provider().probe("personal", call)
  assert.deepEqual(answer, {
    source: SOURCE,
    account: "personal",
    owner: { id: "metaview:8d1f5c7e-0000-4000-8000-000000000102", label: "Northwind Recruiting (personal)" },
    trust: "untrusted",
  })
})

test("a server that needs a sign-in is NEEDS_SIGN_IN, and a failed tool is UNAVAILABLE", async () => {
  assert.equal(await refusalCode(() => provider(fakeHost({ serverState: "needs_auth" })).page({ account: "work", request: request({ since }), now: NOW, call })), "NEEDS_SIGN_IN")
  assert.equal(await refusalCode(() => provider(fakeHost({ failSearch: "HTTP 401 Unauthorized" })).page({ account: "work", request: request({ since }), now: NOW, call })), "NEEDS_SIGN_IN")
  assert.equal(await refusalCode(() => provider(fakeHost({ failSearch: "rate limit exceeded" })).page({ account: "work", request: request({ since }), now: NOW, call })), "RATE_LIMITED")
  assert.equal(await refusalCode(() => provider(fakeHost({ failSearch: "HTTP 429 Too Many Requests" })).page({ account: "work", request: request({ since }), now: NOW, call })), "RATE_LIMITED")
  assert.equal(await refusalCode(() => provider(fakeHost({ failSearch: "the upstream exploded" })).page({ account: "work", request: request({ since }), now: NOW, call })), "UNAVAILABLE")
})

test("RATE_LIMITED preserves retryAfterSec end-to-end", async () => {
  const base = fakeHost()
  const rateLimitedHost = {
    mcp: base.mcp,
    tool: {
      list: async () =>
        (await base.tool.list()).map((entry) =>
          entry.id === "metaview-work_search_conversations"
            ? {
                ...entry,
                execute: async () => {
                  throw Object.assign(new Error("HTTP 429 Too Many Requests"), { retryAfterSec: 17 })
                },
              }
            : entry,
        ),
    },
  } as unknown as Parameters<typeof createProvider>[0]
  await assert.rejects(
    () => provider(rateLimitedHost).page({ account: "work", request: request({ since }), now: NOW, call }),
    (error: unknown) => error instanceof SourceError && error.code === "RATE_LIMITED" && error.retryAfterSec === 17,
  )
})

test("a denied or declined vendor tool is PERMISSION_DENIED, not UNAVAILABLE", async () => {
  const denied = provider(fakeHost({ denyTool: "metaview-work_search_conversations" }))
  assert.equal(await refusalCode(() => denied.page({ account: "work", request: request({ since }), now: NOW, call })), "PERMISSION_DENIED")
  const asked = provider(fakeHost({ askTool: "metaview-work_search_conversations" }))
  assert.equal(await refusalCode(() => asked.page({ account: "work", request: request({ since }), now: NOW, call })), "PERMISSION_DENIED")
})

test("a missing tool names the server's state", async () => {
  assert.equal(await refusalCode(() => provider(fakeHost({ omit: ["metaview-work_search_conversations"] })).page({ account: "work", request: request({ since }), now: NOW, call })), "UNAVAILABLE")
  assert.equal(
    await refusalCode(() => provider(fakeHost({ omit: ["metaview-work_get_user_context"], serverState: "needs_auth" })).probe("work", call)),
    "NEEDS_SIGN_IN",
  )
})

test("a page over the source's maxBytes lists fewer events and says more", async () => {
  const small = createProvider(fakeHost(), { plugin: manifest.plugin.name, package: packageName, maxBytes: 400 })
  const page = await small.page({ account: "work", request: request({ since }), now: NOW, call })
  assert.ok(page.events.length >= 1)
  assert.ok(page.events.length < 4)
  assert.equal(page.more, true)
})

test("the same call answers the same page, hashes included", async () => {
  const once = () => provider().page({ account: "work", request: request({ since }), now: NOW, call })
  assert.deepEqual(await once(), await once())
})

test("actor and owner ids keep exact provider subjects, never collide or emit an email", async () => {
  const participant = "8d1f5c7e-0000-4000-8000-000000000101"
  const conversation = (id: number, start: string, candidate: { value: string; label?: string }, interviewer: { value: string; label?: string }) => ({
    id,
    url: `https://app.metaview.ai/conversations/${id}`,
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: start, label: start.slice(0, 10) }],
      "default:candidate": [{ value: candidate.value, ...(candidate.label === undefined ? {} : { label: candidate.label }) }],
      "default:interviewer": [{ value: interviewer.value, ...(interviewer.label === undefined ? {} : { label: interviewer.label }) }],
    },
  })
  const rows = [
    conversation(9201, "2026-11-18T10:15:00.000Z", { value: "candidate/A?b", label: "Synthetic First" }, { value: participant, label: "Synthetic Self" }),
    conversation(9202, "2026-11-19T10:15:00.000Z", { value: "candidate/A-b", label: "Synthetic Second" }, { value: "user-202", label: "synthetic.contact@example.test" }),
    conversation(9203, "2026-11-20T10:15:00.000Z", { value: "synthetic.candidate@example.test", label: "synthetic.candidate@example.test" }, { value: "user-203", label: "Synthetic Third" }),
  ]
  const host = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  const page = await provider(host).page({ account: "work", request: request({ since }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["9201", "9202", "9203"])
  const first = page.events[0]
  assert.ok(first !== undefined)
  const self = first.actors.find((actor) => actor.self === true)
  assert.equal(self?.id, `metaview:${participant}`)
  assert.equal(first.actors.find((actor) => actor.role === "interviewer")?.id, self?.id, "the self participant shares one exact subject")
  assert.equal(first.actors.find((actor) => actor.role === "candidate")?.id, "metaview:candidate/A?b", "punctuation is preserved exactly")
  assert.equal(first.actors.find((actor) => actor.role === "candidate")?.name, "Synthetic First")
  const second = page.events[1]
  assert.ok(second !== undefined)
  assert.equal(second.actors.find((actor) => actor.role === "candidate")?.id, "metaview:candidate/A-b", "the two subjects never collide")
  assert.notEqual(second.actors.find((actor) => actor.role === "candidate")?.id, first.actors.find((actor) => actor.role === "candidate")?.id)
  assert.equal(second.actors.find((actor) => actor.role === "interviewer")?.name, undefined, "an email label is never emitted as a name")
  const third = page.events[2]
  assert.ok(third !== undefined)
  assert.equal(first.kind, "meeting")
  assert.deepEqual(first.ids, { conversationId: "9201", candidateId: "candidate/A?b" })
  assert.deepEqual(second.ids, { conversationId: "9202", candidateId: "candidate/A-b" })
  assert.deepEqual(third.ids, { conversationId: "9203" }, "a contact-like candidate subject is never emitted in ids")
  for (const event of page.events) {
    assert.equal(event.kind, "meeting")
    assert.equal(event.ids?.["conversationId"], event.external_id)
  }
  assert.equal(third.actors.some((actor) => actor.role === "candidate"), false, "an email subject is never a fabricated actor")
  assert.equal(JSON.stringify(page.events).includes("@"), false, "no email address reaches the page")
})

test("the owner refuses a missing participant or workspace instead of fabricating an identity", async () => {
  const withoutParticipant = fakeHost({
    identities: {
      work: { organization_id: 1, workspace_name: "Northwind Recruiting", user_id: 101 },
      personal: { organization_id: 1, workspace_name: "Northwind Recruiting", user_id: 102 },
    },
  })
  assert.equal(await refusalCode(() => provider(withoutParticipant).probe("work", call)), "UNAVAILABLE")
  assert.equal(await refusalCode(() => provider(withoutParticipant).page({ account: "work", request: request({ since }), now: NOW, call })), "UNAVAILABLE")
  const withoutWorkspace = fakeHost({
    identities: {
      work: { organization_id: 1, user_id: 101, participant_id: "Ab:C-01" },
      personal: { organization_id: 1, workspace_name: "Northwind Recruiting", participant_id: "participant-2" },
    },
  })
  assert.equal(await refusalCode(() => provider(withoutWorkspace).probe("work", call)), "UNAVAILABLE")
  const exact = fakeHost({
    identities: {
      work: { organization_id: 1, workspace_name: "Northwind Recruiting", user_id: 101, participant_id: "Ab:C-01" },
      personal: { organization_id: 1, workspace_name: "Northwind Recruiting", participant_id: "participant-2" },
    },
  })
  const answer = await provider(exact).probe("work", call)
  assert.equal(answer.owner.id, "metaview:Ab:C-01")
  assert.equal(answer.owner.label, "Northwind Recruiting")
})

test("a refused sensitive id is one-way in the cursor and paging still resumes strictly after it", async () => {
  const secret = ["api", "key"].join("_") + "=" + ["abcd", "1234", "efgh", "5678"].join("")
  const row = (id: string | number) => ({
    id,
    url: `https://app.metaview.ai/conversations/${String(id).slice(0, 4)}`,
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: `candidate-${String(id).slice(0, 4)}`, label: "Synthetic Candidate" }],
      "default:interviewer": [{ value: "user-101", label: "Synthetic Interviewer" }],
    },
  })
  const rows = [row("9001"), row(`9002-${secret}`), row("9003")]
  const host = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  const first = await provider(host).page({ account: "work", request: request({ since, limit: 2 }), now: NOW, call })
  assert.deepEqual(first.events.map((event) => event.external_id), ["9001"])
  assert.equal(first.refused?.length, 1)
  assert.equal(JSON.stringify(first).includes(secret), false, "the answer never carries the secret")
  const decoded = Buffer.from(first.cursor, "base64url").toString("utf8")
  assert.equal(decoded.includes(secret), false, "the cursor never carries the secret")
  assert.equal(decoded.includes("9002"), false, "the cursor keeps only the digest, not the raw id")
  const state = JSON.parse(decoded) as { readonly after: Record<string, unknown> }
  assert.equal(typeof state.after["digest"], "string")
  assert.equal(state.after["id"], undefined)
  const second = await provider(host).page({ account: "work", request: request({ cursor: first.cursor, limit: 100 }), now: NOW, call })
  assert.deepEqual(second.events.map((event) => event.external_id), ["9003"])
  assert.equal(second.refused, undefined, "the refused row is not revisited")
})

test("phone labels and subjects are withheld while exact numeric and opaque provider ids stay ids", async () => {
  const conversation = (id: number | string, start: string, candidate: { value: string; label?: string }, interviewer: { value: string; label?: string }) => ({
    id,
    url: `https://app.metaview.ai/conversations/${String(id)}`,
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: start, label: start.slice(0, 10) }],
      "default:candidate": [{ value: candidate.value, ...(candidate.label === undefined ? {} : { label: candidate.label }) }],
      "default:interviewer": [{ value: interviewer.value, ...(interviewer.label === undefined ? {} : { label: interviewer.label }) }],
    },
  })
  const rows = [
    conversation(9301, "2026-11-18T10:15:00.000Z", { value: "candidate-9301", label: "+1 (555) 010-0101" }, { value: "user-101", label: "555-010-0102" }),
    conversation(9302, "2026-11-19T10:15:00.000Z", { value: "+15550001003", label: "Synthetic Candidate" }, { value: "555-010-0104", label: "Synthetic Interviewer" }),
    conversation("15550001005", "2026-11-20T10:15:00.000Z", { value: "15550001006", label: "Synthetic Numeric" }, { value: "user-203", label: "Synthetic Interviewer" }),
  ]
  const host = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  const page = await provider(host).page({ account: "work", request: request({ since }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["9301", "9302", "15550001005"])
  const first = page.events[0]
  assert.ok(first !== undefined)
  assert.equal(first.actors.find((actor) => actor.role === "candidate")?.name, undefined)
  assert.equal(first.actors.find((actor) => actor.role === "interviewer")?.name, undefined)
  const second = page.events[1]
  assert.ok(second !== undefined)
  assert.equal(second.actors.some((actor) => actor.role === "candidate" || actor.role === "interviewer"), false)
  const third = page.events[2]
  assert.ok(third !== undefined)
  assert.equal(third.title, "Metaview conversation 15550001005")
  assert.equal(third.actors.find((actor) => actor.role === "candidate")?.id, "metaview:15550001006")
  assert.equal(third.actors.find((actor) => actor.role === "candidate")?.name, "Synthetic Numeric")
  const text = JSON.stringify(page.events)
  for (const leaked of ["+1 (555) 010-0101", "555-010-0102", "+15550001003", "555-010-0104"]) {
    assert.equal(text.includes(leaked), false, `${leaked} leaked into an event`)
  }
})

test("the owner refuses a contact-like participant or workspace label and keeps a numeric subject exact", async () => {
  const personal = { organization_id: 1, workspace_name: "Northwind Recruiting", participant_id: "participant-2" }
  const phoneParticipant = fakeHost({
    identities: {
      work: { organization_id: 1, workspace_name: "Northwind Recruiting", participant_id: "+15550001001" },
      personal,
    },
  })
  assert.equal(await refusalCode(() => provider(phoneParticipant).probe("work", call)), "UNAVAILABLE")
  const phoneWorkspace = fakeHost({
    identities: {
      work: { organization_id: 1, workspace_name: "Call +1 (555) 010-0101", participant_id: "participant-3" },
      personal,
    },
  })
  assert.equal(await refusalCode(() => provider(phoneWorkspace).probe("work", call)), "UNAVAILABLE")
  const numeric = fakeHost({
    identities: {
      work: { organization_id: 1, workspace_name: "Northwind Recruiting", participant_id: 15550001001 },
      personal,
    },
  })
  assert.equal((await provider(numeric).probe("work", call)).owner.id, "metaview:15550001001")
})

test("contact-like conversation ids are withheld and refused ids hash contact-like values", async () => {
  const secret = ["api", "key"].join("_") + "=" + ["abcd", "1234", "efgh", "5678"].join("")
  const row = (id: string | number, candidateLabel = "Synthetic Candidate") => ({
    id,
    url: "https://app.metaview.ai/conversations/safe",
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: "candidate-clean", label: candidateLabel }],
      "default:interviewer": [{ value: "user-101", label: "Synthetic Interviewer" }],
    },
  })
  const rows = [
    row("9401"),
    row("synthetic.conv@example.test"),
    row("+15550001007"),
    row("synthetic.refused@example.test", `Candidate ${secret}`),
    row(15550001008),
  ]
  const host = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  const page = await provider(host).page({ account: "work", request: request({ since }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["15550001008", "9401"])
  assert.equal(page.refused?.length, 1)
  assert.equal(page.refused?.[0]?.reason, "secret")
  const decoded = Buffer.from(page.cursor, "base64url").toString("utf8")
  const text = `${JSON.stringify(page)}\n${decoded}`
  for (const leaked of ["synthetic.conv@example.test", "+15550001007", "synthetic.refused@example.test", secret]) {
    assert.equal(text.includes(leaked), false, `${leaked} leaked from the page or cursor`)
  }
  assert.equal(JSON.stringify(page.events).includes("@"), false)
})

test("a digest cursor whose anchor is gone refuses CURSOR_INVALID instead of skipping same-start peers", async () => {
  const secret = ["api", "key"].join("_") + "=" + ["abcd", "1234", "efgh", "5678"].join("")
  const row = (id: string) => ({
    id,
    url: "https://app.metaview.ai/conversations/safe",
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: "candidate-clean", label: "Synthetic Candidate" }],
      "default:interviewer": [{ value: "user-101", label: "Synthetic Interviewer" }],
    },
  })
  const boundary = `9002-${secret}`
  const rows = [row("9001"), row(boundary), row("9003")]
  const firstHost = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  const first = await provider(firstHost).page({ account: "work", request: request({ since, limit: 2 }), now: NOW, call })
  assert.deepEqual(first.events.map((event) => event.external_id), ["9001"])
  assert.equal(first.refused?.length, 1)
  const decoded = JSON.parse(Buffer.from(first.cursor, "base64url").toString("utf8")) as { readonly after: Record<string, unknown> }
  assert.equal(typeof decoded.after["digest"], "string")
  const afterDeletion = fakeHost({ answers: { search_conversations: { conversations: [row("9001"), row("9003")], total_count: 2, has_more: false } } })
  assert.equal(
    await refusalCode(() => provider(afterDeletion).page({ account: "work", request: request({ cursor: first.cursor, limit: 100 }), now: NOW, call })),
    "CURSOR_INVALID",
  )
})

test("every event field, including actors, ids and links, is screened for secrets without echoing them", async () => {
  const secret = ["api", "key"].join("_") + "=" + ["abcd", "1234", "efgh", "5678"].join("")
  const row = (
    id: number | string,
    candidate: { value: string; label: string },
    interviewer: { value: string; label: string },
    url = `https://app.metaview.ai/conversations/${id}`,
  ) => ({
    id,
    url,
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [candidate],
      "default:interviewer": [interviewer],
    },
  })
  const candidate = { value: "candidate-9001", label: "Synthetic Candidate One" }
  const interviewer = { value: "user-101", label: "Synthetic Interviewer One" }
  const rows = [
    row(9001, { ...candidate, label: `Candidate ${secret}` }, interviewer),
    row(9002, { ...candidate, value: `candidate-${secret}` }, interviewer),
    row(9003, candidate, { ...interviewer, label: `Interviewer ${secret}` }),
    row(9004, candidate, interviewer, `https://app.metaview.ai/conversations/9004/${secret}`),
    row(`9005-${secret}`, candidate, interviewer, "https://app.metaview.ai/conversations/9005"),
    row(9100, candidate, interviewer, "https://app.metaview.ai/conversations/9100"),
  ]
  const host = fakeHost({ answers: { search_conversations: { conversations: rows, total_count: rows.length, has_more: false } } })
  const page = await provider(host).page({ account: "work", request: request({ since }), now: NOW, call })
  assert.deepEqual(page.events.map((event) => event.external_id), ["9100"], "only the clean row survives")
  assert.equal(page.refused?.length, 5, "each secret-bearing row is refused")
  assert.ok(page.refused?.every((entry) => entry.reason === "secret"), "refusals carry reason secret")
  assert.ok(page.refused?.every((entry) => !entry.external_id.includes(secret)), "a refused id never echoes the secret")
  assert.equal(JSON.stringify(page).includes(secret), false, "no part of the answer carries the secret")
})
