/**
 * Synthetic verification of the packed plugin's public routes: a declined screening outreach update, an accepted
 * update whose response is lost and replayed, exact quote provenance over similar passages with distinct source ids,
 * and multi-conversation counts through the registered RPC read route across overlapping pages and a fresh restart.
 *
 * Every person, conversation, workspace and passage here is invented. The provider double counts each call, and the
 * write double counts each state transition so a refusal, an accepted write and a replay cannot be confused.
 */
import assert from "node:assert/strict"
import { generateKeyPairSync } from "node:crypto"
import { test } from "node:test"
import { act } from "@we-the-rebel-alliance/plugin-contract/act"
import { packageName } from "../src/manifest.ts"
import type { ProviderHost } from "../src/provider/client.ts"
import { fakeHost, type FakeCall } from "./support/fake-metaview.ts"
import { recordingBus, run, runtimeFor } from "./support/handlers.ts"
import { CONSUMER, doorFor, grantToken, installed } from "./support/register.ts"

const SCREEN_ID = "0f9d6b2a-3c4e-4f5a-8b6c-7d8e9f0a1b2c"

const OUTREACH = {
  screenId: SCREEN_ID,
  baseVersion: 2,
  subject: "Synthetic interview invitation",
  deadlineAfterDays: 5,
  deadlineDayKind: "business",
  rejectAtDeadline: false,
  includeOptOutLink: true,
}

interface SyntheticScreenState {
  readonly screenId: string
  version: number
  status: string
  subject: string
  bodyHtml: string
  cc: readonly string[]
  bcc: readonly string[]
  deadlineAfterDays: number | null
  deadlineDayKind: string | null
  rejectAtDeadline: boolean
  includeOptOutLink: boolean
}

function initialScreen(): SyntheticScreenState {
  return {
    screenId: SCREEN_ID,
    version: 2,
    status: "ACTIVE",
    subject: "Synthetic default subject",
    bodyHtml: "<p>Synthetic default invitation body</p>",
    cc: ["synthetic.cc@example.test"],
    bcc: [],
    deadlineAfterDays: null,
    deadlineDayKind: null,
    rejectAtDeadline: false,
    includeOptOutLink: true,
  }
}

const SIMILAR_PASSAGE = "I led the migration by writing the runbook first."
const OTHER_PASSAGE = "I led the migration by writing the checklist first."

interface SyntheticConversation {
  readonly id: number
  readonly start: string
  readonly candidate: { readonly value: string; readonly label: string }
  readonly interviewer: { readonly value: string; readonly label: string }
  readonly hasTranscript: boolean
  readonly transcript?: readonly { readonly speaker: string; readonly start: number; readonly end: number; readonly text: string }[]
  readonly summary?: string
  readonly notes?: string
}

const WORK_ROWS: readonly SyntheticConversation[] = [
  {
    id: 9801,
    start: "2026-11-18T10:15:00.000Z",
    candidate: { value: "candidate-9801", label: "Synthetic Candidate Alpha" },
    interviewer: { value: "user-9801", label: "Synthetic Interviewer One" },
    hasTranscript: true,
    transcript: [{ speaker: "Synthetic Candidate Alpha", start: 730, end: 745, text: SIMILAR_PASSAGE }],
    summary: `Synthetic summary: ${SIMILAR_PASSAGE}`,
    notes: "Synthetic AI notes that must stay out of every metadata route.",
  },
  {
    id: 9802,
    start: "2026-11-18T10:15:00.000Z",
    candidate: { value: "candidate-9802", label: "Synthetic Candidate Beta" },
    interviewer: { value: "user-9802", label: "Synthetic Interviewer Two" },
    hasTranscript: true,
    transcript: [{ speaker: "Synthetic Candidate Beta", start: 730, end: 745, text: SIMILAR_PASSAGE }],
    summary: `Synthetic summary with the same passage: ${SIMILAR_PASSAGE}`,
    notes: "Another synthetic AI note.",
  },
  {
    id: 9803,
    start: "2026-11-19T08:40:00.000Z",
    candidate: { value: "candidate-9803", label: "Synthetic Candidate Gamma" },
    interviewer: { value: "user-9803", label: "Synthetic Interviewer Three" },
    hasTranscript: true,
    transcript: [{ speaker: "Synthetic Candidate Gamma", start: 900, end: 912, text: OTHER_PASSAGE }],
    summary: `Synthetic summary: ${OTHER_PASSAGE}`,
  },
  {
    id: 9804,
    start: "2026-11-20T14:05:00.000Z",
    candidate: { value: "candidate-9804", label: "Synthetic Candidate Delta" },
    interviewer: { value: "user-9804", label: "Synthetic Interviewer Four" },
    hasTranscript: false,
  },
]

const PERSONAL_ROWS: readonly SyntheticConversation[] = [
  {
    id: 9811,
    start: "2026-11-17T19:05:00.000Z",
    candidate: { value: "candidate-9811", label: "Synthetic Candidate Unrelated" },
    interviewer: { value: "user-9811", label: "Synthetic Interviewer Personal" },
    hasTranscript: true,
    transcript: [{ speaker: "Synthetic Candidate Unrelated", start: 30, end: 42, text: SIMILAR_PASSAGE }],
    summary: `Unrelated account summary: ${SIMILAR_PASSAGE}`,
  },
  {
    id: 9812,
    start: "2026-11-22T11:30:00.000Z",
    candidate: { value: "candidate-9812", label: "Synthetic Candidate Personal" },
    interviewer: { value: "user-9812", label: "Synthetic Interviewer Personal Two" },
    hasTranscript: false,
  },
]

const ALL_ROWS = { work: WORK_ROWS, personal: PERSONAL_ROWS }

function providerRow(row: SyntheticConversation): Record<string, unknown> {
  return {
    id: row.id,
    url: row.hasTranscript ? `https://app.metaview.ai/conversations/${row.id}` : null,
    has_transcript: row.hasTranscript,
    ...(row.transcript === undefined ? {} : { transcript: row.transcript }),
    ...(row.summary === undefined ? {} : { summary: row.summary }),
    ...(row.notes === undefined ? {} : { notes: row.notes }),
    scorecard: { recommendation: "Synthetic scorecard that must never leave the provider double." },
    fields: {
      "default:start_time": [{ value: row.start, label: row.start.slice(0, 10) }],
      "default:candidate": [{ value: row.candidate.value, label: row.candidate.label }],
      "default:interviewer": [{ value: row.interviewer.value, label: row.interviewer.label }],
      "default:email": [{ value: "synthetic.candidate@example.test", label: "synthetic.candidate@example.test" }],
    },
  }
}

interface CountedHost {
  readonly host: ProviderHost
  readonly calls: FakeCall[]
  readonly search: (account: string, input: Record<string, unknown>) => unknown
  readonly state: {
    attempts: number
    rejected: number
    transitions: number
    outreach: Record<string, unknown>[]
    screens: { readonly work: SyntheticScreenState; readonly personal: SyntheticScreenState }
  }
}

/** A provider double that counts every tool call and, optionally, overlaps raw search pages or loses a write response. */
function countedHost(options: {
  readonly rows?: Readonly<Record<string, readonly SyntheticConversation[]>>
  readonly overlap?: boolean
  readonly loseOutreachResponseAfterEffect?: boolean
} = {}): CountedHost {
  const base = fakeHost()
  const rows: Readonly<Record<string, readonly SyntheticConversation[]>> = options.rows ?? ALL_ROWS
  const calls: FakeCall[] = []
  const state = {
    attempts: 0,
    rejected: 0,
    transitions: 0,
    outreach: [] as Record<string, unknown>[],
    screens: {
      work: initialScreen(),
      personal: initialScreen(),
    },
  }

  const searchPage = (account: string, input: Record<string, unknown>): unknown => {
    const recordedOnly = input["only_show_recorded_conversations"] !== false
    const accountRows = (rows[account] ?? [])
      .filter((row) => !recordedOnly || row.hasTranscript)
      .map(providerRow)
    const limit = typeof input["limit"] === "number" ? input["limit"] : 20
    const offset = typeof input["offset"] === "number" ? input["offset"] : 0
    const ascending = input["sort_ascending"] === true
    const ordered = [...accountRows].sort((left, right) => {
      const leftTime = Date.parse(String((left["fields"] as Record<string, { value: string }[]>)["default:start_time"]?.[0]?.value ?? ""))
      const rightTime = Date.parse(String((right["fields"] as Record<string, { value: string }[]>)["default:start_time"]?.[0]?.value ?? ""))
      const time = leftTime - rightTime
      return (ascending ? time : -time) || Number(left["id"]) - Number(right["id"])
    })
    if (options.overlap === true && ascending) {
      // Raw pages overlap at a shared row: offsets 0, 2, 4 return [0,1], [1,2], [3]. The handler's total order
      // must count each distinct source id once even though the provider replay presented one row twice.
      const page = offset === 0 ? ordered.slice(0, 2) : offset === 2 ? ordered.slice(1, 3) : ordered.slice(3, 4)
      const more = offset === 0 || offset === 2
      return {
        field_definitions: [
          { field_id: "default:start_time", name: "Start time", type: "date" },
          { field_id: "default:candidate", name: "Candidate", type: "contact" },
          { field_id: "default:interviewer", name: "Interviewer", type: "contact" },
        ],
        conversations: page,
        total_count: ordered.length,
        has_more: more,
      }
    }
    const page = ordered.slice(offset, offset + limit)
    return {
      field_definitions: [
        { field_id: "default:start_time", name: "Start time", type: "date" },
        { field_id: "default:candidate", name: "Candidate", type: "contact" },
        { field_id: "default:interviewer", name: "Interviewer", type: "contact" },
      ],
      conversations: page,
      total_count: ordered.length,
      has_more: offset + page.length < ordered.length,
    }
  }

  const tools = base.tool.list().then((entries) =>
    entries.map((entry) => {
      const account = entry.id.startsWith("metaview-work_") ? "work" : "personal"
      const tool = entry.id.slice(entry.id.indexOf("_") + 1)
      if (tool === "search_conversations") {
        return {
          ...entry,
          execute: async (input: Record<string, unknown>) => {
            calls.push({ account, tool, input })
            return { output: searchPage(account, input) }
          },
        }
      }
      if (tool === "update_screen_outreach") {
        return {
          ...entry,
          execute: async (input: Record<string, unknown>) => {
            calls.push({ account, tool, input })
            state.attempts += 1
            const reject = (reason: string): never => {
              state.rejected += 1
              throw new Error(`synthetic provider rejected the outreach update: ${reason}`)
            }
            const screen = account === "work" ? state.screens.work : account === "personal" ? state.screens.personal : reject("unattributed account")
            if (screen.screenId !== String(input["screen_id"]) || input["screen_id"] !== SCREEN_ID) reject("unknown screen for this account")
            if (input["base_version"] !== screen.version) reject("base version is not the active version")
            if (input["subject"] !== OUTREACH.subject) reject("subject does not match the planned change")
            if (input["deadline_after_days"] !== OUTREACH.deadlineAfterDays) reject("deadline does not match the planned change")
            if (input["deadline_day_kind"] !== OUTREACH.deadlineDayKind) reject("deadline day kind does not match the planned change")
            if (input["reject_at_deadline"] !== OUTREACH.rejectAtDeadline) reject("rejectAtDeadline does not match the planned change")
            if (input["include_opt_out_link"] !== OUTREACH.includeOptOutLink) reject("includeOptOutLink does not match the planned change")
            if (input["rationale"] !== "Update one screening outreach because the signed-in user asked for it.") reject("rationale is not the update rationale")
            const expectedKeys = [
              "base_version",
              "deadline_after_days",
              "deadline_day_kind",
              "include_opt_out_link",
              "rationale",
              "reject_at_deadline",
              "screen_id",
              "subject",
            ]
            if (JSON.stringify(Object.keys(input).sort()) !== JSON.stringify(expectedKeys)) reject("unexpected payload shape")
            screen.version += 1
            screen.status = "ACTIVE"
            screen.subject = input["subject"] as string
            screen.deadlineAfterDays = input["deadline_after_days"] as number
            screen.deadlineDayKind = input["deadline_day_kind"] as string
            screen.rejectAtDeadline = input["reject_at_deadline"] as boolean
            screen.includeOptOutLink = input["include_opt_out_link"] as boolean
            state.transitions += 1
            state.outreach.push(input)
            if (options.loseOutreachResponseAfterEffect === true) {
              throw new Error("synthetic upstream connection reset after accepting the outreach update")
            }
            return { output: { screen_id: input["screen_id"], status: "updated", version: screen.version } }
          },
        }
      }
      return {
        ...entry,
        execute: async (input: Record<string, unknown>, call: unknown) => {
          calls.push({ account, tool, input })
          return (entry.execute as (value: Record<string, unknown>, context: unknown) => Promise<unknown>)(input, call)
        },
      }
    }),
  )

  const host = {
    tool: { list: async () => tools },
    mcp: base.mcp,
  } as unknown as ProviderHost
  return { host, calls, search: (account, input) => searchPage(account, input), state }
}

async function openAllowed(door: Awaited<ReturnType<typeof doorFor>>): Promise<{ sessionID: string; close(): Promise<void> }> {
  return door.host.openSession({ rules: [{ action: "*", resource: "*", effect: "allow" }], title: "synthetic verification" })
}

async function callRead<T>(
  door: Awaited<ReturnType<typeof doorFor>>,
  method: string,
  input: Readonly<Record<string, unknown>>,
): Promise<T> {
  const session = await openAllowed(door)
  try {
    return (await door.host.call({ package: packageName, method, sessionID: session.sessionID, input })) as T
  } finally {
    await session.close()
  }
}

async function refusalCode(action: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await action()
    return undefined
  } catch (error) {
    const record = error as { readonly data?: { readonly code?: string }; readonly code?: string }
    return record.data?.code ?? record.code
  }
}

const key = generateKeyPairSync("ed25519")
const publicKey = String(key.publicKey.export({ type: "spki", format: "pem" }))

test("a screen-outreach update declined at a real ask-changes prompt mutates nothing and emits no success signal", async () => {
  const counted = countedHost()
  const ask: { decline?: boolean; asks?: unknown[]; access?: "all" | "ask-changes" | "read-only" } = { asks: [], access: "ask-changes" }
  const door = await doorFor(runtimeFor(undefined, counted.host), publicKey, ask)
  const grant = { consumer: CONSUMER, action: "metaview.screen-outreach", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, {
      installed,
      action: "metaview.screen-outreach",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: OUTREACH,
    })
    assert.equal(preview.ok, true, preview.ok ? "" : preview.failure.message)
    if (!preview.ok || preview.phase !== "preview") return
    assert.deepEqual(
      counted.calls.map((call) => [call.account, call.tool]),
      [["work", "get_user_context"]],
      "the preview reads only the signed-in owner",
    )
    assert.equal(counted.state.transitions, 0, "the preview performs no outreach mutation")
    assert.equal(counted.state.attempts, 0, "the preview makes no provider write attempt")
    assert.equal(counted.state.screens.work?.version, 2)
    assert.equal(counted.state.screens.work?.subject, "Synthetic default subject")
    assert.deepEqual(door.events, [], "the preview emits no changed signal")
    assert.equal(preview.preview.output !== undefined, true)
    assert.ok((preview.preview.changes ?? []).some((line) => line.includes("live at once")))
    const asksBeforeCommit = (ask.asks ?? []).length

    ask.decline = true
    const declined = await act(door.host, {
      installed,
      action: "metaview.screen-outreach",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
    })
    assert.equal(declined.ok, false, "a declined outreach update is refused")
    if (!declined.ok) assert.equal(declined.failure.code, "PERMISSION_DENIED")
    const asked = (ask.asks ?? []) as { readonly action?: string; readonly metadata?: { readonly required?: unknown; readonly input?: Record<string, unknown> }; readonly save?: unknown }[]
    assert.equal(asked.length, asksBeforeCommit + 1, "ask-changes asks once for the commit")
    const confirmation = asked.at(-1)
    assert.equal(confirmation?.action, "metaview.commit_screen_outreach")
    assert.equal(confirmation?.metadata?.required, true, "the confirmation is a fresh required question")
    assert.equal(Object.hasOwn(confirmation as object, "save"), false, "no answer is saved for the ask")
    assert.equal(counted.state.attempts, 0, "a declined update makes zero provider write attempts")
    assert.equal(
      counted.calls.filter((call) => call.tool === "update_screen_outreach").length,
      0,
      "a declined update makes zero provider mutations and sends zero outreach",
    )
    assert.equal(counted.state.transitions, 0, "provider state does not move on a decline")
    assert.deepEqual(counted.state.screens.work, initialScreen(), "the work outreach state is unchanged")
    assert.deepEqual(counted.state.screens.personal, initialScreen(), "the personal outreach state is unchanged")
    assert.deepEqual(door.events, [], "a declined update emits no changed success signal")
  } finally {
    await door.dispose()
  }
})

test("an accepted outreach update with a lost response replays without a second state transition", async () => {
  const counted = countedHost({ loseOutreachResponseAfterEffect: true })
  const door = await doorFor(runtimeFor(undefined, counted.host), publicKey)
  const grant = { consumer: CONSUMER, action: "metaview.screen-outreach", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, {
      installed,
      action: "metaview.screen-outreach",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: OUTREACH,
    })
    assert.equal(preview.ok, true, preview.ok ? "" : preview.failure.message)
    if (!preview.ok || preview.phase !== "preview") return
    const planId = preview.preview.planId
    const first = await act(door.host, {
      installed,
      action: "metaview.screen-outreach",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId,
      grantToken: grantToken(key.privateKey, "metaview.screen-outreach", "commit_screen_outreach", planId, "work", "jti_outreach_lost_1"),
    })
    assert.equal(first.ok, false, "a lost response is not reported as success")
    if (!first.ok) assert.equal(first.failure.code, "UNAVAILABLE")
    assert.equal(counted.state.attempts, 1, "the provider saw exactly one write attempt")
    assert.equal(counted.state.transitions, 1, "the provider accepted exactly one state transition")
    assert.equal(counted.state.rejected, 0, "the accepted payload passed account, version and field validation")
    assert.deepEqual(counted.state.screens.work, {
      ...initialScreen(),
      version: 3,
      subject: OUTREACH.subject,
      deadlineAfterDays: OUTREACH.deadlineAfterDays,
      deadlineDayKind: OUTREACH.deadlineDayKind,
      rejectAtDeadline: OUTREACH.rejectAtDeadline,
      includeOptOutLink: OUTREACH.includeOptOutLink,
    })
    assert.deepEqual(counted.state.screens.personal, initialScreen(), "the unrelated account is unchanged")
    assert.equal(counted.calls.filter((call) => call.tool === "update_screen_outreach").length, 1)
    assert.deepEqual(door.events, [], "an uncertain commit emits no changed success signal")

    const replay = await act(door.host, {
      installed,
      action: "metaview.screen-outreach",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId,
      grantToken: grantToken(key.privateKey, "metaview.screen-outreach", "commit_screen_outreach", planId, "work", "jti_outreach_lost_2"),
    })
    assert.equal(replay.ok, false, "the uncertain plan is not replayed as a second accepted operation")
    if (!replay.ok) assert.equal(replay.failure.code, "PLAN_USED")
    assert.equal(counted.state.attempts, 1, "replaying the plan makes no second provider attempt")
    assert.equal(counted.state.transitions, 1, "replaying the plan leaves exactly one state transition")
    assert.equal(counted.state.screens.work?.version, 3, "the resulting outreach state moves once")
    assert.equal(counted.calls.filter((call) => call.tool === "update_screen_outreach").length, 1)
    assert.deepEqual(door.events, [], "a replay of an uncertain commit emits no success signal")
  } finally {
    await door.dispose()
  }
})

test("similar passages and a summary never become quote or verbatim text in the metadata routes", async () => {
  const counted = countedHost()
  const door = await doorFor(runtimeFor(undefined, counted.host), publicKey)
  try {
    const page = await callRead<{ events: { external_id: string; text: string; actors: { role: string; name?: string }[] }[] }>(
      door,
      "events_list",
      { account: "work", source: "conversations", since: "2026-11-01T00:00:00.000Z" },
    )
    const table = await callRead<{
      account: string
      data: { rows: Record<string, unknown>[] }
    }>(door, "conversations_list", { account: "work", source: "conversations-list" })
    assert.deepEqual(page.events.map((event) => event.external_id).sort(), ["9801", "9802", "9803"])
    assert.ok(page.events.every((event) => event.text === ""), "a summary is never presented as event verbatim text")
    assert.equal(table.data.rows.length, 3)
    assert.equal(table.data.rows.some((row) => row["id"] === "9804"), false, "the unrecorded conversation is excluded by the recorded-only default")
    assert.ok(table.data.rows.every((row) => row["recorded"] === true))
    const rendered = JSON.stringify({ page, table })
    for (const forbidden of [SIMILAR_PASSAGE, OTHER_PASSAGE, "Synthetic summary", "Synthetic AI notes", "Synthetic scorecard", "synthetic.candidate@example.test"]) {
      assert.equal(rendered.includes(forbidden), false, `${forbidden} leaked into a metadata route`)
    }
    assert.equal(rendered.includes('"transcript"'), false)
    assert.equal(rendered.includes('"summary"'), false)
  } finally {
    await door.dispose()
  }
})

test("the registered conversation feed returns recorded 3/1 alias totals across overlap, absence and restart, with accounts apart", async () => {
  const recordedWork = WORK_ROWS.filter((row) => row.hasTranscript).map((row) => String(row.id)).sort()
  const recordedPersonal = PERSONAL_ROWS.filter((row) => row.hasTranscript).map((row) => String(row.id)).sort()
  assert.deepEqual(recordedWork, ["9801", "9802", "9803"])
  assert.deepEqual(recordedPersonal, ["9811"])
  assert.equal(recordedWork.length, 3)
  assert.equal(recordedPersonal.length, 1)

  const first = countedHost({ overlap: true })
  const firstDoor = await doorFor(runtimeFor(undefined, first.host), publicKey)
  let workCursor: string
  let firstWorkIds: string[] = []
  try {
    const firstPage = await callRead<{ events: { external_id: string; account: string }[]; cursor: string; more: boolean }>(
      firstDoor,
      "events_list",
      { account: "work", source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 2 },
    )
    firstWorkIds = firstPage.events.map((event) => event.external_id)
    assert.deepEqual([...firstWorkIds].sort(), ["9801", "9802"])
    assert.equal(firstPage.more, true)
    assert.ok(firstPage.events.every((event) => event.account === "work"))
    assert.equal(firstWorkIds.includes("9804"), false, "the unrecorded work row is absent from the recorded-only feed")
    workCursor = firstPage.cursor
    const firstSearches = first.calls.filter((call) => call.account === "work" && call.tool === "search_conversations")
    assert.ok(firstSearches.length >= 2, "the overlapping raw search pages were each counted")
    assert.ok(firstSearches.every((call) => call.account === "work"))
    assert.ok(firstSearches.every((call) => call.input["only_show_recorded_conversations"] === true), "the feed requests recorded conversations only")
    assert.equal(first.calls.some((call) => call.account === "personal"), false, "the work read touches no personal provider tool")

    const personal = await callRead<{ events: { external_id: string; account: string }[]; cursor: string }>(
      firstDoor,
      "events_list",
      { account: "personal", source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 10 },
    )
    assert.deepEqual(personal.events.map((event) => event.external_id).sort(), ["9811"])
    assert.ok(personal.events.every((event) => event.account === "personal"))
    assert.equal(personal.events.some((event) => event.external_id === "9812"), false, "the unrecorded personal row is absent from the recorded-only feed")
    assert.equal(await refusalCode(() => callRead(firstDoor, "events_list", { account: "personal", source: "conversations", cursor: workCursor })), "CURSOR_INVALID")

    // Separate direct reads of the double prove the inclusive mode when recorded-only is explicitly false, and the
    // default stays recorded-only when the flag is omitted.
    const defaultWork = first.search("work", {}) as { readonly conversations: readonly { readonly id: number }[] }
    const defaultPersonal = first.search("personal", {}) as { readonly conversations: readonly { readonly id: number }[] }
    const inclusiveWork = first.search("work", { only_show_recorded_conversations: false }) as { readonly conversations: readonly { readonly id: number }[] }
    const inclusivePersonal = first.search("personal", { only_show_recorded_conversations: false }) as { readonly conversations: readonly { readonly id: number }[] }
    assert.deepEqual(defaultWork.conversations.map((row) => String(row.id)).sort(), ["9801", "9802", "9803"])
    assert.deepEqual(defaultPersonal.conversations.map((row) => String(row.id)).sort(), ["9811"])
    assert.deepEqual(inclusiveWork.conversations.map((row) => String(row.id)).sort(), ["9801", "9802", "9803", "9804"])
    assert.deepEqual(inclusivePersonal.conversations.map((row) => String(row.id)).sort(), ["9811", "9812"])
  } finally {
    await firstDoor.dispose()
  }

  const second = countedHost({ overlap: true })
  const secondDoor = await doorFor(runtimeFor(undefined, second.host), publicKey)
  try {
    const secondPage = await callRead<{ events: { external_id: string; account: string }[]; cursor: string; more: boolean }>(
      secondDoor,
      "events_list",
      { account: "work", source: "conversations", cursor: workCursor, limit: 10 },
    )
    assert.deepEqual(secondPage.events.map((event) => event.external_id).sort(), ["9803"])
    assert.equal(secondPage.more, false)
    assert.ok(secondPage.events.every((event) => event.account === "work"))
    assert.ok(second.calls.filter((call) => call.tool === "search_conversations").every((call) => call.account === "work"))
    assert.equal(second.calls.some((call) => call.account === "personal"), false)
    const allWorkIds = [...firstWorkIds, ...secondPage.events.map((event) => event.external_id)]
    assert.deepEqual([...allWorkIds].sort(), ["9801", "9802", "9803"])
    assert.equal(allWorkIds.length, recordedWork.length, "the work feed count is the recorded alias total of 3")
    assert.equal(new Set(allWorkIds).size, recordedWork.length, "every recorded work conversation is counted once")
    assert.equal(allWorkIds.includes("9804"), false, "the unrecorded work row stays absent after restart")
  } finally {
    await secondDoor.dispose()
  }
})

test("one accepted outreach update makes exactly one provider mutation and one changed signal", async () => {
  const counted = countedHost()
  const runtime = runtimeFor(undefined, counted.host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const planned = (await run(runtime, "plan_screen_outreach", OUTREACH, "work", { bus: recordingBus(events) })) as Record<string, unknown> & { planId: string }
  assert.equal(planned["method"], "commit_screen_outreach")
  assert.equal(counted.state.transitions, 0)
  assert.deepEqual(events, [])
  const committed = (await run(runtime, "commit_screen_outreach", { planId: planned.planId }, "work", { bus: recordingBus(events), plan: planned })) as {
    output: Record<string, unknown>
    trust: string
  }
  assert.equal(committed.output["updated"], true)
  assert.equal(counted.state.attempts, 1)
  assert.equal(counted.state.transitions, 1)
  assert.equal(counted.state.rejected, 0)
  assert.equal(counted.state.screens.work?.version, 3)
  assert.equal(counted.state.screens.work?.subject, OUTREACH.subject)
  assert.equal(counted.state.screens.work?.bodyHtml, initialScreen().bodyHtml, "an omitted bodyHtml is preserved")
  assert.deepEqual(counted.state.screens.work?.cc, initialScreen().cc, "an omitted cc list is preserved")
  assert.deepEqual(counted.state.screens.work?.bcc, initialScreen().bcc, "an omitted bcc list is preserved")
  assert.deepEqual(counted.state.screens.personal, initialScreen())
  assert.equal(counted.calls.filter((call) => call.tool === "update_screen_outreach").length, 1)
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.screens", account: "work", reason: "outreach" } }])
})
