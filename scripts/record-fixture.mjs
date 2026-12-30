// Rewrites fixtures/conformance.json from the plugin's deterministic fake Metaview server.
//
//   npm run fixtures
//
// This is a generated synthetic double: every person, conversation and workspace is invented, and the fixture makes no
// signed-in or live-account claim. A real deployment records from two signed-in accounts with
// `npx plugin-kit record --account <alias>`.
import { mkdirSync, writeFileSync } from "node:fs"
import { manifest, packageName } from "../src/manifest.ts"
import { grants } from "../test/support/grants.ts"
import { recordingBus, run, runtimeFor, runtimeWith } from "../test/support/handlers.ts"

const runtime = runtimeFor()
const source = manifest.sources.find((item) => item.kind === "events")
if (source === undefined) throw new Error("the manifest declares no events source")
const sourceName = typeof source.input?.["source"] === "string" ? source.input["source"] : source.id
const since = "2026-11-01T00:00:00.000Z"

const snapshotSources = manifest.sources.filter((item) => item.kind === "snapshot")
if (snapshotSources.length === 0) throw new Error("the manifest declares no snapshot source")

const page = (input) => run(runtime, "events_list", input, input.account ?? "work")
const workPage = await page({ source: sourceName, account: "work", since })
const personalPage = await page({ source: sourceName, account: "personal", since })
const scopedPage = await page({ source: sourceName, account: "work", since, scope: { reports: ["rpt-research"] } })
const emptyPage = await page({ source: sourceName, account: "work", since: "2026-11-24T00:00:00.000Z" })

async function refusal(input, chosen = "work") {
  try {
    await run(runtime, "events_list", input, chosen)
  } catch (error) {
    if (error instanceof Error) return error.message
    throw error
  }
  throw new Error("expected a refusal")
}

const cursorRefusal = await refusal({ source: sourceName, cursor: workPage.cursor }, "personal")
const sourceRefusal = await refusal({ source: "other" })

// Prove owner-swap refusal: signing in a third owner under the `work` alias refuses the old cursor.
const previousOwner = workPage.owner.id
const nextParticipant = "8d1f5c7e-0000-4000-8000-000000000999"
const nextOwner = `metaview:${nextParticipant}`
const swappedRuntime = runtimeWith({
  identities: {
    work: {
      organization_id: 1,
      workspace_name: "Northwind Recruiting (re-authenticated)",
      user_id: 999,
      participant_id: nextParticipant,
      is_admin: false,
      is_paying_plan: true,
      data_access: "You can see the conversations you joined.",
    },
    personal: {
      organization_id: 1,
      workspace_name: "Northwind Recruiting (personal)",
      user_id: 102,
      participant_id: "8d1f5c7e-0000-4000-8000-000000000102",
      is_admin: false,
      is_paying_plan: false,
      data_access: "You can see the conversations you joined or that were shared with you.",
    },
  },
})
const swappedRefusal = await (async () => {
  try {
    await run(swappedRuntime, "events_list", { source: sourceName, cursor: workPage.cursor }, "work")
  } catch (error) {
    if (error instanceof Error) return error.message
    throw error
  }
  throw new Error("expected an owner-swap CURSOR_INVALID refusal")
})()
if (!swappedRefusal.startsWith("CURSOR_INVALID:")) {
  throw new Error(`expected CURSOR_INVALID on owner swap, got: ${swappedRefusal}`)
}

// Prove cross-account isolation: work and personal return distinct owners and only their own account's events.
const workIds = new Set(workPage.events.map((event) => event.external_id))
const personalIds = new Set(personalPage.events.map((event) => event.external_id))
const isolated =
  workPage.owner.id !== personalPage.owner.id &&
  workPage.events.every((event) => event.account === "work") &&
  personalPage.events.every((event) => event.account === "personal") &&
  [...workIds].every((id) => !personalIds.has(id))
if (!isolated) throw new Error("expected work and personal pages to remain isolated")

async function snapshotRefusal(method) {
  try {
    await run(runtime, method, { source: "other" })
  } catch (error) {
    if (error instanceof Error) return error.message
    throw error
  }
  throw new Error("expected a refusal")
}

const probe = await run(runtime, "probe", { source: sourceName }, "work")
const snapshots = {}
for (const item of snapshotSources) {
  const name = typeof item.input?.["source"] === "string" ? item.input["source"] : item.id
  const method = item.method
  const answer = await run(runtime, method, { source: name }, "work")
  const personal = await run(runtime, method, { source: name }, "personal")
  const refused = await snapshotRefusal(method)
  snapshots[item.id] = {
    snapshot: { input: { source: name, account: "work" }, answer },
    cases: [
      { case: "a personal snapshot", input: { source: name, account: "personal" }, expect: "page", answer: personal },
      { case: "an unknown source is refused", input: { source: "other", account: "work" }, expect: "SOURCE_UNKNOWN", refuses: refused },
    ],
    probe: { input: { source: name, account: "work" }, answer: await run(runtime, "probe", { source: name }, "work") },
  }
}
const status = await run(runtime, "status", {})

/** Each action's preview input, its preview answer and the answer its commit gives the plan. */
const PLAN_INPUTS = {
  plan_notes: { conversationId: "9001", template: "technical_role_debrief" },
  plan_snippet: { conversationId: 9002, startMs: 40_000, endMs: 65_000, title: "System design trade off", shareScope: "anyone_in_org" },
  plan_report_message: { message: "Build a table of technical debriefs by interviewer over the last 30 days." },
  plan_ai_field: { name: "Notice period", prompt: "Extract the candidate's notice period in weeks.", valueType: "number" },
  plan_sourcing_search: { message: "Senior platform engineer in Amsterdam, Go and Kubernetes." },
  plan_job_post_suggestion: {
    jobPostId: "jp-8c1f",
    commentId: "cm-3a2b",
    action: "accept",
    baseVersionId: "pv-3",
    baseVersionOperationsCount: 4,
    requestId: "resolve-jp-8c1f-cm-3a2b",
  },
  plan_screen_plan: { screenId: "scr-8c1f", baseVersion: 2, companyContext: "A team that builds reliability tools." },
  plan_screen_outreach: {
    screenId: "scr-1",
    baseVersion: 2,
    subject: "Your interview with Northwind",
    deadlineAfterDays: 5,
    deadlineDayKind: "business",
    rejectAtDeadline: false,
  },
  plan_application_review_decision: {
    applicationReviewId: "rev-1",
    candidateIds: ["cand-1", "cand-2"],
    decision: "PROGRESS",
    feedbackText: "Synthetic feedback.",
  },
}

const events = []
const actions = []
for (const action of manifest.actions) {
  const input = PLAN_INPUTS[action.preview]
  if (input === undefined) throw new Error(`no recorded input for ${action.preview}`)
  const planned = await run(runtime, action.preview, input, "work")
  const bus = recordingBus(events)
  // The register adds the planId and keeps `method`; a recorded preview carries only §8's five preview fields.
  const previewAnswer = { output: planned.output, ...(planned.reaches === undefined ? {} : { reaches: planned.reaches }), changes: planned.changes, cost: planned.cost, trust: planned.trust }
  try {
    // §8: a commit answers `{ output, trust }`, and the recorded commit case carries the inner output it answers.
    const committed = await run(runtime, action.commit, { planId: planned.planId }, "work", { bus, plan: planned })
    if (committed?.trust !== "untrusted" || committed.output === undefined) throw new Error(`${action.commit} answered no { output, trust } envelope`)
    actions.push({ id: action.id, preview: { answer: previewAnswer }, commit: { answer: committed.output } })
  } catch (error) {
    if (!(error instanceof Error)) throw error
    // A paid preview is non-executable: its commit refuses before any provider call and records that refusal.
    actions.push({ id: action.id, preview: { answer: previewAnswer }, commit: { answer: null, refused: error.message } })
  }
}

const fixture = {
  plugin: packageName,
  accounts: {
    real: false,
    aliases: ["work", "personal"],
    required: { method: "events_list", code: "ACCOUNT_REQUIRED" },
    unknown: { method: "events_list", account: "nobodyhere", code: "ACCOUNT_UNKNOWN" },
    cursors: [{ method: "events_list", account: "work", other: "personal", code: "CURSOR_INVALID" }],
    ownerSwap: {
      method: "events_list",
      account: "work",
      previousOwner,
      nextOwner,
      code: "CURSOR_INVALID",
    },
    isolation: {
      method: "events_list",
      first: "work",
      second: "personal",
      isolated,
    },
  },
  sources: {
    [source.id]: {
      cases: [
        { case: "a work page", input: { source: sourceName, account: "work", since }, expect: "page", answer: workPage },
        { case: "a personal page", input: { source: sourceName, account: "personal", since }, expect: "page", answer: personalPage },
        {
          case: "only the confirmed report",
          input: { source: sourceName, account: "work", since, scope: { reports: ["rpt-research"] } },
          expect: "page",
          answer: scopedPage,
        },
        { case: "an empty window", input: { source: sourceName, account: "work", since: "2026-11-24T00:00:00.000Z" }, expect: "empty", answer: emptyPage },
        {
          case: "another account's cursor is refused",
          input: { source: sourceName, account: "personal", cursor: workPage.cursor },
          expect: "CURSOR_INVALID",
          refuses: cursorRefusal,
        },
        { case: "an unknown source is refused", input: { source: "other", account: "work" }, expect: "SOURCE_UNKNOWN", refuses: sourceRefusal },
      ],
      probe: { input: { source: sourceName, account: "work" }, answer: probe },
    },
    ...snapshots,
  },
  actions,
  grants,
  rpc: {
    inputs: {
      ...PLAN_INPUTS,
      accounts_add: { alias: "a0123456789ab" },
      accounts_remove: { alias: "a0123456789ab" },
    },
  },
  events: { emitted: [...new Set(events.map((event) => event.event))], status },
  namespace: manifest.plugin.summary,
}

mkdirSync("fixtures", { recursive: true })
writeFileSync("fixtures/conformance.json", `${JSON.stringify(fixture, null, 2)}\n`)
console.log(`recorded fixtures/conformance.json for ${packageName}`)
