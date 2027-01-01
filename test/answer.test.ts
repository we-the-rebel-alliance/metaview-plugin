/**
 * The local transcript answer formatter: exact rendered answers from actual Metaview transcript fields, with no
 * network, model turn or summary as verbatim text.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { renderTranscriptAnswer } from "../src/answer.ts"

const SIMILAR_PASSAGE = "I led the migration by writing the runbook first."
const OTHER_PASSAGE = "I led the migration by writing the checklist first."

function row(options: {
  readonly id: number | string
  readonly url?: string | null
  readonly hasTranscript?: boolean
  readonly transcript?: string
  readonly summary?: string
  readonly candidate?: string
  readonly interviewer?: string
}) {
  return {
    id: options.id,
    url: options.url === undefined ? `https://app.metaview.ai/conversations/${options.id}` : options.url,
    has_transcript: options.hasTranscript ?? true,
    fields: {
      ...(options.transcript === undefined ? {} : { "default:transcript": [{ value: options.transcript, label: "Transcript" }] }),
      ...(options.summary === undefined ? {} : { "default:summary": [{ value: options.summary, label: "Metaview summary" }] }),
      ...(options.candidate === undefined ? {} : { "default:candidate": [{ value: options.candidate, label: "Synthetic Candidate" }] }),
      ...(options.interviewer === undefined ? {} : { "default:interviewer": [{ value: options.interviewer, label: "Synthetic Interviewer" }] }),
    },
  }
}

const WORK_RESPONSE = {
  field_definitions: [
    { field_id: "default:start_time", name: "Start time", type: "date" },
    { field_id: "default:candidate", name: "Candidate", type: "contact" },
    { field_id: "default:interviewer", name: "Interviewer", type: "contact" },
    { field_id: "default:transcript", name: "Transcript", type: "text" },
    { field_id: "default:summary", name: "Summary", type: "text" },
  ],
  conversations: [
    row({
      id: 9801,
      url: "https://app.metaview.ai/conversations/9801?t=12",
      transcript: `Synthetic Candidate Alpha (Candidate) @12:10-12:25: ${SIMILAR_PASSAGE}`,
      summary: `Synthetic summary: ${SIMILAR_PASSAGE}`,
      candidate: "candidate-9801",
      interviewer: "user-9801",
    }),
    row({
      id: 9802,
      transcript: `Synthetic Candidate Beta (Candidate) @12:10-12:25: ${SIMILAR_PASSAGE}`,
      summary: `Synthetic summary with the same passage: ${SIMILAR_PASSAGE}`,
      candidate: "candidate-9802",
    }),
    row({
      id: 9803,
      transcript: `Synthetic Candidate Gamma (Candidate) @15:00-15:12: ${OTHER_PASSAGE}`,
      summary: `Synthetic summary: ${OTHER_PASSAGE}`,
    }),
    row({
      id: 9804,
      url: null,
      hasTranscript: false,
      summary: "Metaview summary only: no captured transcript is available.",
      candidate: "candidate-9804",
    }),
  ],
  total_count: 4,
  has_more: false,
}

const PERSONAL_RESPONSE = {
  conversations: [
    row({
      id: 9811,
      transcript: `Synthetic Candidate Unrelated (Candidate) @00:30-00:42: ${SIMILAR_PASSAGE}`,
      summary: `Unrelated account summary: ${SIMILAR_PASSAGE}`,
      candidate: "candidate-9811",
      interviewer: "user-9811",
    }),
    row({
      id: 9812,
      url: null,
      hasTranscript: false,
      summary: "Metaview summary only: no captured transcript is available.",
    }),
  ],
  total_count: 2,
  has_more: false,
}

test("renders an exact speaker, time range, quote and safe returned link from actual transcript fields", () => {
  const answer = renderTranscriptAnswer({ response: WORK_RESPONSE, conversationId: 9801, quote: SIMILAR_PASSAGE })
  assert.equal(answer.status, "available")
  if (answer.status !== "available") return
  assert.equal(
    answer.text,
    `Synthetic Candidate Alpha (Candidate) @12:10-12:25: "${SIMILAR_PASSAGE}"\nhttps://app.metaview.ai/conversations/9801`,
  )
  assert.deepEqual(answer.excerpts, [
    {
      speaker: "Synthetic Candidate Alpha (Candidate)",
      range: "12:10-12:25",
      quote: SIMILAR_PASSAGE,
      link: "https://app.metaview.ai/conversations/9801",
    },
  ])
  const withoutLink = answer.text.replaceAll(answer.excerpts[0]?.link ?? "", "")
  for (const forbidden of ["9801", "candidate-9801", "user-9801", "Synthetic summary", "summary"]) {
    assert.equal(withoutLink.includes(forbidden), false, `${forbidden} leaked outside the safe link`)
  }
})

test("near-identical passages stay attached to their own speaker, link and conversation", () => {
  const ambiguous = renderTranscriptAnswer({ response: WORK_RESPONSE, quote: SIMILAR_PASSAGE })
  assert.equal(ambiguous.status, "unavailable")
  if (ambiguous.status === "unavailable") {
    assert.equal(ambiguous.reason, "ambiguous")
    assert.match(ambiguous.text, /^Transcript evidence unavailable:/)
  }
  const alpha = renderTranscriptAnswer({ response: WORK_RESPONSE, conversationId: "9801", quote: SIMILAR_PASSAGE })
  const beta = renderTranscriptAnswer({ response: WORK_RESPONSE, speaker: "Synthetic Candidate Beta (Candidate)", quote: SIMILAR_PASSAGE })
  assert.equal(alpha.status, "available")
  assert.equal(beta.status, "available")
  if (alpha.status !== "available" || beta.status !== "available") return
  assert.ok(alpha.text.includes("Synthetic Candidate Alpha (Candidate) @12:10-12:25"))
  assert.ok(alpha.text.includes("https://app.metaview.ai/conversations/9801"))
  assert.ok(beta.text.includes("Synthetic Candidate Beta (Candidate) @12:10-12:25"))
  assert.ok(beta.text.includes("https://app.metaview.ai/conversations/9802"))
  assert.equal(alpha.text.includes("Synthetic Candidate Beta"), false)
  assert.equal(beta.text.includes("Synthetic Candidate Alpha"), false)
})

test("wrong speaker or range, changed text and summary text are explicitly unavailable, never inferred", () => {
  for (const request of [
    { response: WORK_RESPONSE, conversationId: "9801", speaker: "Synthetic Candidate Beta (Candidate)", quote: SIMILAR_PASSAGE },
    { response: WORK_RESPONSE, conversationId: "9801", range: "12:11-12:25", quote: SIMILAR_PASSAGE },
    { response: WORK_RESPONSE, conversationId: "9801", quote: SIMILAR_PASSAGE.replace(/\.$/, "") },
    { response: WORK_RESPONSE, conversationId: "9801", quote: `Synthetic summary: ${SIMILAR_PASSAGE}` },
    { response: WORK_RESPONSE, conversationId: "9804", quote: "Metaview summary only: no captured transcript is available." },
  ]) {
    const answer = renderTranscriptAnswer(request)
    assert.equal(answer.status, "unavailable", JSON.stringify(request))
    if (answer.status === "unavailable") {
      assert.equal(answer.reason, "missing")
      assert.match(answer.text, /^Transcript evidence unavailable:/)
      assert.equal(answer.text.includes("Synthetic Candidate Alpha"), false)
    }
  }
})

test("missing evidence, empty input and unsafe returned links are explicit unavailable answers", () => {
  for (const request of [
    { response: WORK_RESPONSE },
    { response: [] },
    { response: WORK_RESPONSE, quote: "" },
    { response: WORK_RESPONSE, conversationId: "9999", quote: SIMILAR_PASSAGE },
  ]) {
    const answer = renderTranscriptAnswer(request)
    assert.equal(answer.status, "unavailable")
    if (answer.status === "unavailable") assert.match(answer.text, /^Transcript evidence unavailable:/)
  }
  const unsafe = {
    conversations: [
      row({
        id: 9901,
        url: "https://example.test/conversations/9901",
        transcript: `Synthetic Speaker (Candidate) @02:00-02:10: ${OTHER_PASSAGE}`,
      }),
    ],
  }
  const answer = renderTranscriptAnswer({ response: unsafe, quote: OTHER_PASSAGE })
  assert.equal(answer.status, "unavailable")
  if (answer.status === "unavailable") {
    assert.equal(answer.reason, "unsafe-link")
    assert.equal(answer.text.includes("example.test"), false)
  }
})

test("accounts stay separate and private text stays local without network, storage or model calls", () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (() => {
    calls += 1
    throw new Error("the answer formatter must stay local")
  }) as typeof fetch
  try {
    const work = renderTranscriptAnswer({ response: WORK_RESPONSE, conversationId: "9801", quote: SIMILAR_PASSAGE })
    const personal = renderTranscriptAnswer({ response: PERSONAL_RESPONSE, conversationId: "9811", quote: SIMILAR_PASSAGE })
    assert.equal(work.status, "available")
    assert.equal(personal.status, "available")
    if (work.status !== "available" || personal.status !== "available") return
    assert.equal(work.text.includes("Synthetic Candidate Unrelated"), false)
    assert.equal(work.text.includes("conversations/9811"), false)
    assert.equal(personal.text.includes("Synthetic Candidate Alpha"), false)
    assert.equal(personal.text.includes("conversations/9801"), false)
    assert.ok(personal.text.includes("Synthetic Candidate Unrelated (Candidate) @00:30-00:42"))
    assert.ok(personal.text.includes("https://app.metaview.ai/conversations/9811"))
    assert.equal(calls, 0, "the formatter makes no network call")
  } finally {
    globalThis.fetch = originalFetch
  }
})


test("the first speaker boundary keeps a nested speaker-like quote whole", () => {
  const nested = row({
    id: 9900,
    transcript: "Alpha (Candidate) @0:01-0:03: I read Beta (Interviewer) @2:10-2:20: yes",
  })
  const answer = renderTranscriptAnswer({
    response: { conversations: [nested] },
    quote: "I read Beta (Interviewer) @2:10-2:20: yes",
  })
  assert.equal(answer.status, "available")
  if (answer.status !== "available") return
  assert.deepEqual(answer.excerpts, [
    {
      speaker: "Alpha (Candidate)",
      range: "0:01-0:03",
      quote: "I read Beta (Interviewer) @2:10-2:20: yes",
      link: "https://app.metaview.ai/conversations/9900",
    },
  ])
  assert.equal(
    answer.text,
    `Alpha (Candidate) @0:01-0:03: "I read Beta (Interviewer) @2:10-2:20: yes"\nhttps://app.metaview.ai/conversations/9900`,
  )
})

test("malformed ranges, bad seconds, reversed chronology and visibly empty evidence are refused", () => {
  for (const line of [
    "Alpha (Candidate) @0:60-1:00: out of range seconds",
    "Alpha (Candidate) @1:00-0:30: reversed chronology",
    "Alpha (Candidate) @0:01-0:01: zero length chronology",
    "Alpha (Candidate) @0:1-0:03: malformed seconds",
    "Alpha (Candidate) @0:01-0:03:    ",
    "Alpha (Candidate) 0:01-0:03: missing boundary",
  ]) {
    const invalid = row({ id: 9901, transcript: line })
    const answer = renderTranscriptAnswer({ response: { conversations: [invalid] }, conversationId: 9901 })
    assert.equal(answer.status, "unavailable", line)
    if (answer.status === "unavailable") assert.equal(answer.reason, "missing", line)
  }
})

test("contradictory link paths, unidentifiable rows and duplicate rows refuse even on quote-only selectors", () => {
  const contradictory = row({
    id: 1,
    url: "https://app.metaview.ai/conversations/2",
    transcript: `Alpha (Candidate) @0:01-0:03: ${SIMILAR_PASSAGE}`,
  })
  const badLink = renderTranscriptAnswer({ response: { conversations: [contradictory] }, quote: SIMILAR_PASSAGE })
  assert.equal(badLink.status, "unavailable")
  if (badLink.status === "unavailable") assert.equal(badLink.reason, "unsafe-link")

  const good = row({ id: 5, transcript: `Alpha (Candidate) @0:01-0:03: ${SIMILAR_PASSAGE}` })
  const missingId = { url: "https://app.metaview.ai/conversations/6", has_transcript: true, fields: good.fields }
  const unidentifiable = renderTranscriptAnswer({ response: { conversations: [missingId, good] }, quote: SIMILAR_PASSAGE })
  assert.equal(unidentifiable.status, "unavailable")
  if (unidentifiable.status === "unavailable") assert.equal(unidentifiable.reason, "ambiguous")

  const duplicateWithTranscript = row({ id: 7, transcript: `Alpha (Candidate) @0:01-0:03: ${SIMILAR_PASSAGE}` })
  const duplicateWithoutTranscript = row({
    id: 7,
    hasTranscript: false,
    url: null,
    summary: `Metaview summary: ${SIMILAR_PASSAGE}`,
  })
  for (const request of [
    { response: { conversations: [duplicateWithTranscript, duplicateWithoutTranscript] }, quote: SIMILAR_PASSAGE },
    { response: { conversations: [duplicateWithTranscript, duplicateWithoutTranscript] }, conversationId: 7, quote: SIMILAR_PASSAGE },
  ]) {
    const duplicate = renderTranscriptAnswer(request)
    assert.equal(duplicate.status, "unavailable")
    if (duplicate.status === "unavailable") assert.equal(duplicate.reason, "ambiguous")
  }
})


test("unsupported multiline continuation evidence fails closed while genuine CRLF and LF speaker rows remain", () => {
  const continuation = {
    conversations: [
      {
        id: 9910,
        url: "https://app.metaview.ai/conversations/9910",
        has_transcript: true,
        fields: {
          "default:transcript": [{ value: "Alpha (Candidate) @0:01-0:03: I did\nnot agree." }],
        },
      },
    ],
  }
  for (const request of [
    { response: continuation, conversationId: 9910 },
    { response: continuation, quote: "I did" },
    { response: continuation, quote: "I did\nnot agree." },
  ]) {
    const answer = renderTranscriptAnswer(request)
    assert.equal(answer.status, "unavailable")
    if (answer.status === "unavailable") {
      assert.equal(answer.reason, "missing")
      assert.equal(answer.text.includes("I did"), false)
    }
  }

  const multiEntry = {
    conversations: [
      {
        id: 9911,
        url: "https://app.metaview.ai/conversations/9911",
        has_transcript: true,
        fields: {
          "default:transcript": [{ value: "Alpha (Candidate) @0:01-0:03: first line" }, { value: "not a speaker row" }],
        },
      },
    ],
  }
  assert.equal(renderTranscriptAnswer({ response: multiEntry, conversationId: 9911 }).status, "unavailable")

  const genuine = row({
    id: 9912,
    transcript: "Alpha (Candidate) @0:01-0:03: first\r\nBeta (Candidate) @0:04-0:05: second\nGamma (Candidate) @0:06-0:07: third",
  })
  const whole = renderTranscriptAnswer({ response: { conversations: [genuine] }, conversationId: 9912 })
  assert.equal(whole.status, "available")
  if (whole.status === "available") {
    assert.deepEqual(
      whole.excerpts.map((entry) => [entry.speaker, entry.range, entry.quote]),
      [
        ["Alpha (Candidate)", "0:01-0:03", "first"],
        ["Beta (Candidate)", "0:04-0:05", "second"],
        ["Gamma (Candidate)", "0:06-0:07", "third"],
      ],
    )
  }
  const second = renderTranscriptAnswer({ response: { conversations: [genuine] }, quote: "second" })
  assert.equal(second.status, "available")
  if (second.status === "available") assert.equal(second.excerpts[0]?.speaker, "Beta (Candidate)")
})

test("bare CR, Unicode line separators and presentation overrides are refused", () => {
  for (const line of [
    "Alpha (Candidate) @0:01-0:03: I did\rnot agree.",
    "Alpha (Candidate) @0:01-0:03: I did\u2028not agree.",
    "Alpha (Candidate) @0:01-0:03: I did\u2029not agree.",
    "Alpha (Candidate) @0:01-0:03: I did\u0085not agree.",
    "Alpha (Candidate) @0:01-0:03: I did\u202Enot agree.",
    "Alpha \u2066(Candidate) @0:01-0:03: I did not agree.",
    "Alpha (Candidate) @0:01-0:03: I did\u2069not agree.",
  ]) {
    const unsafe = row({ id: 9913, transcript: line })
    for (const request of [
      { response: { conversations: [unsafe] }, conversationId: 9913 },
      { response: { conversations: [unsafe] }, quote: "I did\rnot agree." },
    ]) {
      const answer = renderTranscriptAnswer(request)
      assert.equal(answer.status, "unavailable", line)
      if (answer.status === "unavailable") assert.equal(answer.reason, "missing")
    }
  }
})

test("conflicting lines at the same speaker and equivalent time range refuse before selectors", () => {
  const conflicting = {
    conversations: [
      {
        id: 9920,
        url: "https://app.metaview.ai/conversations/9920",
        has_transcript: true,
        fields: {
          "default:transcript": [
            { value: "Alpha (Candidate) @0:01-0:03: yes" },
            { value: "Alpha (Candidate) @00:01-00:03: no" },
          ],
        },
      },
    ],
  }
  for (const request of [
    { response: conflicting, conversationId: 9920 },
    { response: conflicting, quote: "yes" },
    { response: conflicting, speaker: "Alpha (Candidate)", range: "0:01-0:03", quote: "yes" },
    { response: conflicting, quote: "no" },
  ]) {
    const answer = renderTranscriptAnswer(request)
    assert.equal(answer.status, "unavailable")
    if (answer.status === "unavailable") assert.equal(answer.reason, "ambiguous")
  }
})

test("credential-shaped speaker, quote, id and link evidence is refused without echo or alteration", () => {
  const secret = ["ghp", "12345678"].join("_")
  const speakerSecret = row({
    id: 9930,
    transcript: `${secret} (Candidate) @0:01-0:03: clean quote`,
  })
  const quoteSecret = row({
    id: 9931,
    transcript: `Alpha (Candidate) @0:01-0:03: ${secret} leaked`,
  })
  const idSecret = row({
    id: secret,
    transcript: "Alpha (Candidate) @0:01-0:03: clean quote",
  })
  for (const request of [
    { response: { conversations: [speakerSecret] }, conversationId: 9930 },
    { response: { conversations: [speakerSecret] }, speaker: `${secret} (Candidate)`, quote: "clean quote" },
    { response: { conversations: [quoteSecret] }, conversationId: 9931 },
    { response: { conversations: [quoteSecret] }, quote: `${secret} leaked` },
    { response: { conversations: [idSecret] }, conversationId: secret },
    { response: { conversations: [idSecret] }, quote: "clean quote" },
  ]) {
    const answer = renderTranscriptAnswer(request)
    assert.equal(answer.status, "unavailable")
    if (answer.status === "unavailable") assert.equal(answer.reason, "unsafe-evidence")
    assert.equal(JSON.stringify(answer).includes(secret), false, "credential-shaped evidence is never echoed")
  }
})

test("malformed nested transcript entries fail closed", () => {
  for (const transcript of [[{ value: { nested: "not a string" } }], [{ value: "Alpha (Candidate) @0:01-0:03: ok" }, { value: 7 }], "not an array"]) {
    const malformed = {
      conversations: [
        {
          id: 9940,
          url: "https://app.metaview.ai/conversations/9940",
          has_transcript: true,
          fields: { "default:transcript": transcript },
        },
      ],
    }
    const answer = renderTranscriptAnswer({ response: malformed, conversationId: 9940 })
    assert.equal(answer.status, "unavailable")
  }
})


test("unsupported speaker boundaries fail closed while valid Name (Role) labels and multi-line turns remain", () => {
  const forged = row({
    id: 9950,
    transcript: "Alpha (Candidate) @0:01-0:03: I did\nnot agree @0:04-0:05: ever.",
  })
  for (const request of [
    { response: { conversations: [forged] }, conversationId: 9950 },
    { response: { conversations: [forged] }, conversationId: 9950, quote: "I did" },
    { response: { conversations: [forged] }, quote: "ever." },
    { response: { conversations: [forged] }, speaker: "not agree", quote: "ever." },
  ]) {
    const answer = renderTranscriptAnswer(request)
    assert.equal(answer.status, "unavailable")
    if (answer.status === "unavailable") assert.equal(answer.reason, "missing")
    assert.equal(JSON.stringify(answer).includes("I did"), false)
    assert.equal(JSON.stringify(answer).includes("not agree"), false)
  }
  for (const line of [
    "not agree @0:04-0:05: ever.",
    "Alpha @0:01-0:03: no role",
    "Alpha () @0:01-0:03: empty role",
    "Alpha (Candidate) extra @0:01-0:03: trailing text",
    "Alpha (Candidate @0:01-0:03: unclosed role",
  ]) {
    const bad = row({ id: 9951, transcript: line })
    const answer = renderTranscriptAnswer({ response: { conversations: [bad] }, conversationId: 9951 })
    assert.equal(answer.status, "unavailable", line)
  }

  const genuine = row({
    id: 9952,
    transcript:
      "Dr. Mary-Jane O'Neil (Hiring Manager) @0:01-0:03: first\r\nJosé Álvarez (Candidate) @0:04-0:05: second\nZoë (Interviewer) @0:06-0:07: third",
  })
  const whole = renderTranscriptAnswer({ response: { conversations: [genuine] }, conversationId: 9952 })
  assert.equal(whole.status, "available")
  if (whole.status === "available") {
    assert.deepEqual(
      whole.excerpts.map((entry) => [entry.speaker, entry.quote]),
      [
        ["Dr. Mary-Jane O'Neil (Hiring Manager)", "first"],
        ["José Álvarez (Candidate)", "second"],
        ["Zoë (Interviewer)", "third"],
      ],
    )
  }
  const selected = renderTranscriptAnswer({
    response: { conversations: [genuine] },
    conversationId: 9952,
    speaker: "José Álvarez (Candidate)",
    quote: "second",
  })
  assert.equal(selected.status, "available")
  if (selected.status === "available") assert.equal(selected.excerpts[0]?.range, "0:04-0:05")
})
