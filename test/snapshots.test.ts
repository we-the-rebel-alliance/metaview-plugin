/**
 * The metadata snapshots: `screens_list`, `application_reviews_list` and `reports_list`.
 *
 * Each is private metadata, checked against the contract's own snapshot consumer: screens and Application Reviews are
 * `table` outputs with counts and timestamps and no candidate rows; Reports is a `list` of ids and names. Every method
 * refuses a foreign source before any read, and secret or contact-like metadata is dropped or cleared.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { SourceError } from "@we-the-rebel-alliance/plugin-contract/events"
import { findSource, maxBytesOf } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { checkOutput } from "@we-the-rebel-alliance/plugin-contract/outputs"
import { acceptAnswer } from "@we-the-rebel-alliance/plugin-contract/read"
import { manifest, packageName } from "../src/manifest.ts"
import { createProvider } from "../src/provider/client.ts"
import { fakeHost } from "./support/fake-metaview.ts"
import { callsOf, NOW, providerCall, run, runtimeFor } from "./support/handlers.ts"

async function codeOf(action: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await action()
    return undefined
  } catch (error) {
    if (error instanceof SourceError) return error.code
    throw error
  }
}

test("screens_list answers the screens table with metadata and counts, never candidate rows", async () => {
  const host = fakeHost()
  const answer = (await run(runtimeFor(undefined, host), "screens_list", {})) as Record<string, unknown>
  assert.equal(answer["account"], "work")
  assert.equal(answer["asOf"], new Date(NOW).toISOString())
  assert.equal(answer["trust"], "untrusted")
  const data = answer["data"] as { columns: { name: string; type: string }[]; rows: Record<string, unknown>[]; truncated: boolean }
  assert.deepEqual(
    data.columns.map((column) => [column.name, column.type]),
    [
      ["id", "string"],
      ["job_title", "string"],
      ["location", "string"],
      ["active_version", "integer"],
      ["has_pending_changes", "boolean"],
      ["pending", "integer"],
      ["pre_screen", "integer"],
      ["screened", "integer"],
      ["progressed", "integer"],
      ["rejected", "integer"],
      ["created_at", "date-time"],
      ["updated_at", "date-time"],
    ],
  )
  assert.deepEqual(data.rows.map((row) => row["id"]), ["scr-1", "scr-2"])
  assert.equal(data.rows[0]?.["active_version"], 2)
  assert.equal(data.rows[0]?.["has_pending_changes"], false)
  assert.equal(data.rows[0]?.["screened"], 3)
  assert.equal(data.rows[1]?.["active_version"], null)
  assert.equal(data.rows[1]?.["has_pending_changes"], true)
  assert.equal(data.truncated, false)
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context", "list_screens"])
  assert.equal(callsOf(host)[1]?.input["limit"], 50)
  assert.equal(callsOf(host)[1]?.input["offset"], 0)
  assert.equal(typeof callsOf(host)[1]?.input["rationale"], "string")
  const source = findSource(manifest, "metaview.screens")
  assert.ok(source !== undefined)
  const accepted = acceptAnswer(source, "work", answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  assert.equal(accepted.kind, "snapshot")
  assert.equal(checkOutput("table", data).ok, true)
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= maxBytesOf(source))
})

test("application_reviews_list answers the reviews table with run state and counts, never ranked candidates", async () => {
  const host = fakeHost()
  const answer = (await run(runtimeFor(undefined, host), "application_reviews_list", {})) as Record<string, unknown>
  const data = answer["data"] as { columns: { name: string; type: string }[]; rows: Record<string, unknown>[]; truncated: boolean }
  assert.deepEqual(
    data.columns.map((column) => [column.name, column.type]),
    [
      ["id", "string"],
      ["job_title", "string"],
      ["run_state", "string"],
      ["active_version", "integer"],
      ["has_pending_draft", "boolean"],
      ["rerank_in_flight", "boolean"],
      ["admitted_count", "integer"],
      ["pending_count", "integer"],
      ["applicant_source", "string"],
      ["created_at", "date-time"],
      ["updated_at", "date-time"],
    ],
  )
  assert.deepEqual(data.rows.map((row) => row["id"]), ["rev-1", "rev-2"])
  assert.equal(data.rows[0]?.["active_version"], 2)
  assert.equal(data.rows[0]?.["run_state"], "complete")
  assert.equal(data.rows[1]?.["applicant_source"], "UPLOAD")
  assert.equal(data.rows[1]?.["rerank_in_flight"], true)
  assert.equal(data.truncated, false)
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context", "list_application_reviews"])
  assert.doesNotMatch(JSON.stringify(data.rows), /"fit"|"score"|"rank"|@|\+\d{6,}/i)
  const source = findSource(manifest, "metaview.application-reviews")
  assert.ok(source !== undefined)
  const accepted = acceptAnswer(source, "work", answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  assert.equal(accepted.kind, "snapshot")
})

test("reports_list answers the list output of report ids and names, without report configuration", async () => {
  const host = fakeHost()
  const answer = (await run(runtimeFor(undefined, host), "reports_list", {})) as Record<string, unknown>
  assert.equal(answer["account"], "work")
  assert.equal(answer["trust"], "untrusted")
  assert.deepEqual(answer["data"], {
    items: [
      { id: "rpt-research", text: "Technical debriefs" },
      { id: "rpt-pipeline", text: "Pipeline review" },
    ],
    editable: false,
  })
  const search = callsOf(host).find((call) => call.tool === "search_reports")
  assert.equal(search?.input["include_detail"], false)
  assert.equal(search?.input["limit"], 50)
  assert.equal(typeof search?.input["rationale"], "string")
  assert.doesNotMatch(JSON.stringify(answer), /Synthetic saved report|app\.metaview\.ai/)
  const source = findSource(manifest, "metaview.reports")
  assert.ok(source !== undefined)
  const accepted = acceptAnswer(source, "work", answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  assert.equal(accepted.kind, "snapshot")
  assert.equal(checkOutput("list", (answer as { data: unknown }).data).ok, true)
})

test("each snapshot reads only its own account and refuses another source or non-string input", async () => {
  const cases = [
    ["screens_list", "screens", "scr-9"],
    ["application_reviews_list", "application-reviews", "rev-9"],
    ["reports_list", "reports", "rpt-personal"],
  ] as const
  for (const [method, source, personalId] of cases) {
    const runtime = runtimeFor()
    const answer = (await run(runtime, method, { source }, "personal")) as { account: string; data: unknown }
    assert.equal(answer.account, "personal", method)
    assert.match(JSON.stringify(answer.data), new RegExp(personalId), method)
    assert.equal(await codeOf(() => run(runtime, method, { source: "conversations" }, "work")), "SOURCE_UNKNOWN", method)
    assert.equal(await codeOf(() => run(runtime, method, { source: 7 }, "work")), "INPUT_INVALID", method)
  }
})

test("snapshot tables drop contact-like ids and clear contact-like or secret cells before any cut", async () => {
  const secret = ["api", "key"].join("_") + "=" + ["abcd", "1234", "efgh", "5678"].join("")
  const screenRow = {
    id: 8201,
    job_title: "synthetic.title@example.test",
    location: "Amsterdam",
    active_version: { version: "2" },
    has_pending_changes: "yes",
    candidates: { pending: 1, pre_screen: "2", screened: 3 },
    created_at: "not-a-date",
    updated_at: "2026-02-31T10:00:00.000Z",
  }
  const reviewRow = {
    id: "rev-good",
    job_title: "Engineer",
    run_state: "complete",
    admitted_count: 2,
    updated_at: "2026-11-20T09:00:00.000Z",
  }
  const host = fakeHost({
    answers: {
      list_screens: { screens: [screenRow, { ...screenRow, id: "synthetic.email@example.test" }, { ...screenRow, id: "scr-ok", job_title: "Engineer", location: secret }] },
      list_application_reviews: { reviews: [reviewRow] },
      search_reports: {
        reports: [
          { id: "rpt-1", name: "synthetic.name@example.test" },
          { id: "rpt-2", name: "Good report" },
          { id: "rpt-2", name: "Duplicate id" },
          { id: "rpt-3", name: "line\nbreak" },
        ],
      },
    },
  })
  const runtime = runtimeFor(undefined, host)
  const screens = (await run(runtime, "screens_list", {})) as { data: { rows: Record<string, unknown>[] } }
  assert.equal(screens.data.rows.length, 2, "the contact-like id row is dropped")
  assert.deepEqual(screens.data.rows.map((row) => row["id"]), ["8201", "scr-ok"])
  assert.equal(screens.data.rows[0]?.["job_title"], null)
  assert.equal(screens.data.rows[0]?.["active_version"], null)
  assert.equal(screens.data.rows[0]?.["has_pending_changes"], null)
  assert.equal(screens.data.rows[0]?.["pending"], 1)
  assert.equal(screens.data.rows[0]?.["pre_screen"], null)
  assert.equal(screens.data.rows[0]?.["created_at"], null)
  assert.equal(screens.data.rows[0]?.["updated_at"], null)
  assert.equal(screens.data.rows[1]?.["location"], null, "a secret location is cleared")
  assert.equal(JSON.stringify(screens).includes(secret), false, "a secret location is not echoed")
  assert.doesNotMatch(JSON.stringify(screens), /example\.test/)
  const reports = (await run(runtime, "reports_list", {})) as { data: { items: { id: string; text: string }[] } }
  assert.deepEqual(reports.data.items, [{ id: "rpt-2", text: "Good report" }])
  assert.doesNotMatch(JSON.stringify(reports), /example\.test/)
})

test("snapshot answers stay inside their source's byte limit and say truncated when rows are cut", async () => {
  const screens = Array.from({ length: 40 }, (_, index) => ({
    id: `scr-${index}`,
    job_title: `Synthetic role ${"N".repeat(1500)} ${index}`,
    location: "Amsterdam",
    active_version: { version: 1 },
    has_pending_changes: false,
    candidates: { pending: 1, pre_screen: 2, screened: 3, progressed: 4, rejected: 5 },
    created_at: "2026-11-01T09:00:00.000Z",
    updated_at: "2026-11-20T09:00:00.000Z",
  }))
  const provider = createProvider(fakeHost({ answers: { list_screens: { screens, total_count: 40, has_more: true } } }), {
    plugin: manifest.plugin.name,
    package: packageName,
    listMaxBytes: 4096,
  })
  const answer = await provider.screens({ account: "work", now: NOW, call: providerCall() })
  assert.ok(answer.data.rows.length >= 1)
  assert.ok(answer.data.rows.length < 40)
  assert.equal(answer.data.truncated, true)
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= 4096)

  const reports = Array.from({ length: 60 }, (_, index) => ({ id: `rpt-${index}`, name: `Report ${index} ${"R".repeat(300)}` }))
  const reportProvider = createProvider(fakeHost({ answers: { search_reports: { reports, count: 60, has_more: true } } }), {
    plugin: manifest.plugin.name,
    package: packageName,
    listMaxBytes: 4096,
  })
  const listed = await reportProvider.reports({ account: "work", now: NOW, call: providerCall() })
  assert.ok(listed.data.items.length >= 1)
  assert.ok(listed.data.items.length <= 50)
  assert.ok(Buffer.byteLength(JSON.stringify(listed)) <= 4096)
})

test("a malformed snapshot answer is UNAVAILABLE, and probe accepts each declared source", async () => {
  const broken = fakeHost({ answers: { list_screens: { images: [] }, list_application_reviews: {}, search_reports: null } })
  const runtime = runtimeFor(undefined, broken)
  assert.equal(await codeOf(() => run(runtime, "screens_list", {})), "UNAVAILABLE")
  assert.equal(await codeOf(() => run(runtime, "application_reviews_list", {})), "UNAVAILABLE")
  assert.equal(await codeOf(() => run(runtime, "reports_list", {})), "UNAVAILABLE")
  for (const source of ["conversations", "conversations-list", "screens", "application-reviews", "reports"]) {
    const answer = (await run(runtimeFor(), "probe", { source }, "work")) as { source?: string; account?: string }
    assert.equal(answer.account, "work", source)
    assert.equal(answer.source, source, source)
  }
})
