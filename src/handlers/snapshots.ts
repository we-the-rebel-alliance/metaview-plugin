/**
 * The metadata snapshot reads: `screens_list`, `application_reviews_list` and `reports_list`.
 *
 * Each answers the contract's snapshot envelope with its declared output: a `table` of screen or Application Review
 * metadata, counts and timestamps, or a `list` of saved report ids and names. None carries candidate rows, transcripts,
 * summaries, emails or phone numbers; each reports `truncated` when a bound left rows behind. A call that names another
 * source is `SOURCE_UNKNOWN` before any read.
 */
import type { MethodHandler } from "@we-the-rebel-alliance/plugin-contract/register"
import { APPLICATION_REVIEWS_SOURCE, REPORTS_SOURCE, SCREENS_SOURCE } from "../provider/client.ts"
import { refuseInput, refuseSource } from "./shared.ts"
import type { HandlerRuntime } from "./index.ts"

const TABLE_DATA = {
  type: "object",
  properties: {
    columns: {
      type: "array",
      minItems: 1,
      items: {
        anyOf: [
          {
            type: "object",
            properties: { key: { type: "string", minLength: 1 }, label: { type: "string" } },
            required: ["key"],
            additionalProperties: false,
          },
          {
            type: "object",
            properties: {
              name: { type: "string", minLength: 1 },
              type: { type: "string", enum: ["string", "number", "integer", "boolean", "date", "date-time", "json"] },
              label: { type: "string" },
            },
            required: ["name", "type"],
            additionalProperties: false,
          },
        ],
      },
    },
    rows: {
      type: "array",
      items: { type: "object", additionalProperties: { type: ["string", "number", "boolean", "null"] } },
    },
    truncated: { type: "boolean" },
  },
  required: ["columns", "rows", "truncated"],
  additionalProperties: false,
} as const

const TABLE_OUTPUT = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1 },
    data: TABLE_DATA,
    asOf: { type: "string" },
    trust: { type: "string", const: "untrusted" },
  },
  required: ["account", "data", "asOf", "trust"],
  additionalProperties: false,
} as const

const LIST_DATA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      maxItems: 50,
      items: {
        type: "object",
        properties: {
          id: { type: "string", minLength: 1, maxLength: 128 },
          text: { type: "string", maxLength: 200 },
        },
        required: ["id", "text"],
        additionalProperties: false,
      },
    },
    editable: { type: "boolean", const: false },
  },
  required: ["items", "editable"],
  additionalProperties: false,
} as const

const LIST_OUTPUT = {
  type: "object",
  properties: {
    account: { type: "string", minLength: 1 },
    data: LIST_DATA,
    asOf: { type: "string" },
    trust: { type: "string", const: "untrusted" },
  },
  required: ["account", "data", "asOf", "trust"],
  additionalProperties: false,
} as const

const INPUT = {
  type: "object",
  properties: { source: { type: "string", description: "The one source this method reads." } },
  additionalProperties: false,
} as const

function namedSource(runtime: HandlerRuntime, input: Readonly<Record<string, unknown>>, expected: string): void {
  const named = input["source"]
  if (named !== undefined && typeof named !== "string") refuseInput(["source must be a string"])
  if (typeof named === "string" && named !== expected) refuseSource(runtime.plugin, named)
}

/** `screens_list`: the `metaview.screens` snapshot table of screening screens. */
export function screensListHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description:
      "Read Metaview screening screens as the contract's table: id, job title, location, active version, pending changes, stage counts and timestamps. " +
      "Read-only metadata; no candidate rows or contact details, and truncated says when more remain.",
    input: INPUT,
    output: TABLE_OUTPUT,
    async run(input, call) {
      namedSource(runtime, input, SCREENS_SOURCE)
      return runtime.provider.screens({ account: call.account, now: runtime.clock(), call })
    },
  }
}

/** `application_reviews_list`: the `metaview.application-reviews` snapshot table of Application Reviews. */
export function applicationReviewsListHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description:
      "Read Metaview Application Reviews as the contract's table: id, job title, run state, active ICP version, draft and rerank flags, roster counts and timestamps. " +
      "Read-only metadata; never ranked candidates or fit bands, and truncated says when more remain.",
    input: INPUT,
    output: TABLE_OUTPUT,
    async run(input, call) {
      namedSource(runtime, input, APPLICATION_REVIEWS_SOURCE)
      return runtime.provider.applicationReviews({ account: call.account, now: runtime.clock(), call })
    },
  }
}

/** `reports_list`: the `metaview.reports` list snapshot of saved Reports. */
export function reportsListHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description:
      "Read Metaview saved Reports as the contract's list snapshot: report id and name, up to fifty items, marked not editable. " +
      "Read-only metadata; it carries no report configuration, conversation data or contact details.",
    input: INPUT,
    output: LIST_OUTPUT,
    async run(input, call) {
      namedSource(runtime, input, REPORTS_SOURCE)
      return runtime.provider.reports({ account: call.account, now: runtime.clock(), call })
    },
  }
}
