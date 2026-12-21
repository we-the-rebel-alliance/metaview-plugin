/**
 * `conversations_list`: the `metaview.conversations.list` snapshot, in the contract's snapshot envelope.
 *
 * The source is the `table` output: one row per recent conversation, with its Metaview id, its start, its candidate
 * and interviewer by name, whether Metaview holds a transcript, and its link. It never carries a transcript, a summary,
 * an email or a phone number, and `truncated` says when the row bound or the source's `maxBytes` cut the list short.
 *
 * The source a handler declares is its only input, so a call that names another source is `SOURCE_UNKNOWN` before any
 * read. Nothing is written, and nothing Metaview returns is followed as an instruction.
 */
import type { MethodHandler } from "@we-the-rebel-alliance/plugin-contract/register"
import { LIST_SOURCE } from "../provider/client.ts"
import { refuseInput, refuseSource } from "./shared.ts"
import type { HandlerRuntime } from "./index.ts"

/** The snapshot envelope the contract defines around a source's `data`. */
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

const OUTPUT = {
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

const INPUT = {
  type: "object",
  properties: { source: { type: "string", description: "The one source this method reads." } },
  additionalProperties: false,
} as const

/** `conversations_list`: the alias's latest conversations as the contract's table output. */
export function conversationsListHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description:
      "Read the latest Metaview conversations as the contract's table output: each conversation's id, start, candidate and interviewer by name, whether it has a transcript, and its link, newest first. " +
      "It reads only, carries no transcript, summary, email or phone number, and sets truncated when more rows exist.",
    input: INPUT,
    output: OUTPUT,
    async run(input, call) {
      const named = input["source"]
      if (named !== undefined && typeof named !== "string") refuseInput(["source must be a string"])
      if (typeof named === "string" && named !== LIST_SOURCE) refuseSource(runtime.plugin, named)
      return runtime.provider.list({ account: call.account, now: runtime.clock(), call })
    },
  }
}
