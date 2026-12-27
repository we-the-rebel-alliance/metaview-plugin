/**
 * `accounts_list`, `accounts_add`, and `accounts_remove`: inspect configured Metaview accounts and manage Way B
 * dynamic accounts at runtime without restarting the plugin.
 */
import {
  accountName,
  ACCOUNTS_ADD_SCHEMA,
  ACCOUNTS_REMOVE_SCHEMA,
  type DynamicAccountAddInput,
  type DynamicAccountErrorCode,
  type DynamicAccountRemoveInput,
} from "@we-the-rebel-alliance/plugin-contract/accounts"
import { SourceError, TRUST } from "@we-the-rebel-alliance/plugin-contract/events"
import type { JsonSchema } from "@we-the-rebel-alliance/plugin-contract/manifest"
import type { MethodHandler } from "@we-the-rebel-alliance/plugin-contract/register"
import type { AccountListEntry } from "../accounts.ts"
import type { HandlerRuntime } from "./index.ts"
import { EMPTY, refuseInput } from "./shared.ts"

/** Strict answer schema for `accounts_list`. */
export const ACCOUNTS_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    accounts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          account: { type: "string", minLength: 1 },
          server: { type: "string", minLength: 1 },
          integrationID: { type: "string", minLength: 1 },
          credentialID: { type: "string", minLength: 1 },
          label: { type: "string", minLength: 1 },
          active: { type: "boolean" },
        },
        required: ["account", "server", "active"],
        additionalProperties: false,
      },
    },
    trust: { type: "string", enum: ["untrusted"] },
  },
  required: ["accounts", "trust"],
  additionalProperties: false,
}

/** Strict answer schema for `accounts_add`. */
export const ACCOUNTS_ADD_OUTPUT_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    alias: { type: "string", minLength: 1 },
    name: { type: "string", minLength: 1 },
    addedAt: { type: "string", minLength: 1 },
    label: { type: "string", minLength: 1 },
    ownerId: { type: "string", minLength: 1 },
    problems: { type: "array", items: { type: "string" } },
  },
  required: ["alias", "name", "addedAt", "problems"],
  additionalProperties: false,
}

/** Strict answer schema for `accounts_remove`. */
export const ACCOUNTS_REMOVE_OUTPUT_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    alias: { type: "string", minLength: 1 },
    name: { type: "string", minLength: 1 },
    removed: { type: "boolean", const: true },
    problems: { type: "array", items: { type: "string" } },
  },
  required: ["alias", "name", "removed", "problems"],
  additionalProperties: false,
}

function throwDynamicError(error: { readonly code: DynamicAccountErrorCode; readonly what: string; readonly next: string }): never {
  switch (error.code) {
    case "ACCOUNT_UNKNOWN":
      throw new SourceError({ code: "ACCOUNT_UNKNOWN", what: error.what, next: error.next })
    case "UNSUPPORTED":
      throw new SourceError({ code: "UNAVAILABLE", what: error.what, next: error.next })
    case "ACCOUNT_DUPLICATE":
    case "ACCOUNT_STATIC":
    case "ACCOUNT_INVALID":
      throw new SourceError({ code: "INPUT_INVALID", what: error.what, next: error.next })
  }
}

async function entryFor(runtime: HandlerRuntime, alias: string, call: Parameters<MethodHandler["run"]>[1]): Promise<AccountListEntry> {
  if (runtime.accountDetails !== undefined) return runtime.accountDetails(alias)
  try {
    const identity = await runtime.provider.identity(alias, call)
    return {
      account: alias,
      server: accountName(runtime.plugin, alias),
      label: identity.owner.label,
      active: true,
    }
  } catch {
    return {
      account: alias,
      server: accountName(runtime.plugin, alias),
      active: false,
    }
  }
}

/** `accounts_list`: list every configured or dynamic alias with its server, non-secret label and active state. */
export function accountsHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description: "List every configured Metaview account alias with its server, non-secret label and whether its sign-in is active.",
    input: EMPTY,
    output: ACCOUNTS_SCHEMA,
    async run(input, call) {
      if (typeof input !== "object" || input === null || Array.isArray(input)) {
        refuseInput(["accounts_list input must be an object"])
      }
      const extra = Object.keys(input)
      if (extra.length > 0) {
        refuseInput([`accounts_list takes no input fields; remove ${extra.join(", ")}`])
      }
      const profiles = runtime.getAccounts?.() ?? runtime.accounts
      const accounts = await Promise.all(profiles.map((profile) => entryFor(runtime, profile.alias, call)))
      return { accounts, trust: TRUST }
    },
  }
}

/** `accounts_add`: add a dynamic Metaview account slot without restarting the plugin. */
export function accountsAddHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description: "Add a dynamic Metaview account slot at runtime without restarting the plugin.",
    input: ACCOUNTS_ADD_SCHEMA,
    output: ACCOUNTS_ADD_OUTPUT_SCHEMA,
    async run(input) {
      if (runtime.accountsManager === undefined) {
        throw new SourceError({
          code: "UNAVAILABLE",
          what: "dynamic accounts are not wired in this runtime",
          next: "Start the plugin through OpenCode so storage-backed dynamic accounts are available.",
        })
      }
      if (typeof input !== "object" || input === null || Array.isArray(input)) {
        refuseInput(["accounts_add input must be an object"])
      }
      const result = await runtime.accountsManager.add(input as DynamicAccountAddInput)
      if (!result.ok) throwDynamicError(result)
      const { alias, name, addedAt, label, ownerId, problems } = result.value
      return {
        alias,
        name,
        addedAt,
        ...(label === undefined ? {} : { label }),
        ...(ownerId === undefined ? {} : { ownerId }),
        problems,
      }
    },
  }
}

/** `accounts_remove`: remove one dynamic Metaview account slot while leaving sibling accounts live. */
export function accountsRemoveHandler(runtime: HandlerRuntime): MethodHandler {
  return {
    description: "Remove one dynamic Metaview account slot at runtime while leaving sibling accounts live.",
    input: ACCOUNTS_REMOVE_SCHEMA,
    output: ACCOUNTS_REMOVE_OUTPUT_SCHEMA,
    async run(input) {
      if (runtime.accountsManager === undefined) {
        throw new SourceError({
          code: "UNAVAILABLE",
          what: "dynamic accounts are not wired in this runtime",
          next: "Start the plugin through OpenCode so storage-backed dynamic accounts are available.",
        })
      }
      if (typeof input !== "object" || input === null || Array.isArray(input)) {
        refuseInput(["accounts_remove input must be an object"])
      }
      const result = await runtime.accountsManager.remove(input as unknown as DynamicAccountRemoveInput)
      if (!result.ok) throwDynamicError(result)
      const { alias, name, removed, problems } = result.value
      return { alias, name, removed, problems }
    },
  }
}
