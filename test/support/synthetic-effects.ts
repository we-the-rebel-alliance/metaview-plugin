/**
 * Independent effect and state-transition checks for the programmatic synthetic fixture tests.
 */
import type { SyntheticEffectInput, SyntheticExpectedEffect } from "@we-the-rebel-alliance/plugin-contract/conformance"

type Json = unknown

export const canonicalJson = (value: Json): string => {
  if (value === null) return "null"
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`
  if (typeof value === "object") {
    const record = value as Record<string, Json>
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`
  }
  return JSON.stringify(value)
}

export const sameJson = (left: Json, right: Json): boolean => canonicalJson(left) === canonicalJson(right)

export function atPath(root: Json, path: readonly string[]): { readonly present: boolean; readonly value: Json } {
  let current: Json = root
  for (const key of path) {
    if (typeof current !== "object" || current === null || Array.isArray(current) || !Object.hasOwn(current, key)) {
      return { present: false, value: undefined }
    }
    current = (current as Record<string, Json>)[key]
  }
  return { present: true, value: current }
}

export function withoutPath(value: Json, path: readonly string[]): Json {
  if (path.length === 0) return null
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value
  const record = value as Record<string, Json>
  const [head, ...rest] = path
  if (head === undefined || !Object.hasOwn(record, head)) return value
  const copy: Record<string, Json> = { ...record }
  if (rest.length === 0) delete copy[head]
  else copy[head] = withoutPath(record[head], rest)
  return copy
}

const itemMatches = (item: Json, identity: Readonly<Record<string, Json>>): boolean =>
  typeof item === "object" && item !== null && !Array.isArray(item) && Object.entries(identity).every(([key, value]) => sameJson((item as Record<string, Json>)[key], value))

function locate(container: Json, identity: Readonly<Record<string, Json>>): { readonly matches: Json[]; readonly remainder: Json } {
  if (Array.isArray(container)) {
    const matches: Json[] = []
    const remainder: Json[] = []
    for (const item of container) {
      if (itemMatches(item, identity)) matches.push(item)
      else remainder.push(item)
    }
    return { matches, remainder }
  }
  if (typeof container === "object" && container !== null) {
    const record = container as Record<string, Json>
    const matches = Object.values(record).filter((item) => itemMatches(item, identity))
    const remainder = Object.fromEntries(Object.entries(record).filter(([, item]) => !itemMatches(item, identity)))
    return { matches, remainder }
  }
  return { matches: [], remainder: container }
}

/** The ordered container the transition must produce from the before value. */
function expectedContainer(before: Json, identity: Readonly<Record<string, Json>>, transition: SyntheticExpectedEffect["state"]): Json {
  const hasAfter = "after" in transition
  if (Array.isArray(before)) {
    const matchCount = before.filter((item) => itemMatches(item, identity)).length
    if (matchCount > 1) return before
    if (matchCount === 1) {
      return before.flatMap((item) => {
        if (!itemMatches(item, identity)) return [item]
        return hasAfter ? [transition.after] : []
      })
    }
    return hasAfter ? [...before, transition.after] : before
  }
  if (typeof before === "object" && before !== null) {
    const entries = Object.entries(before as Record<string, Json>)
    const matched = entries.filter(([, item]) => itemMatches(item, identity))
    if (matched.length === 1) {
      return Object.fromEntries(
        entries.flatMap(([key, item]) => {
          if (!itemMatches(item, identity)) return [[key, item]]
          return hasAfter ? [[key, transition.after]] : []
        }),
      )
    }
    if (matched.length === 0 && hasAfter) return { ...(before as Record<string, Json>), inserted: transition.after }
  }
  return before
}

export function stateProblems(before: Json, after: Json, expected: SyntheticExpectedEffect | undefined): string[] {
  if (expected === undefined) return ["no expected effect was declared"]
  const problems: string[] = []
  if (sameJson(before, after)) problems.push("state was unchanged")
  const transition = expected.state
  if (!sameJson(withoutPath(before, transition.path), withoutPath(after, transition.path))) {
    problems.push(`state changed outside ${JSON.stringify(transition.path)}`)
  }
  const beforeAt = atPath(before, transition.path)
  const afterAt = atPath(after, transition.path)
  if (!beforeAt.present || !afterAt.present) {
    problems.push(`state path ${JSON.stringify(transition.path)} is missing`)
    return problems
  }
  if (transition.identity === undefined) {
    if ("before" in transition && !sameJson(beforeAt.value, transition.before)) problems.push("before state differs")
    if ("after" in transition && !sameJson(afterAt.value, transition.after)) problems.push("after state differs")
    return problems
  }
  const beforeSide = locate(beforeAt.value, transition.identity)
  const afterSide = locate(afterAt.value, transition.identity)
  if (!sameJson(beforeSide.remainder, afterSide.remainder)) problems.push("unrelated entries changed")
  if ("before" in transition) {
    if (beforeSide.matches.length !== 1 || !sameJson(beforeSide.matches[0], transition.before)) problems.push("before entity differs")
  } else if (beforeSide.matches.length !== 0) problems.push("before entity was present")
  if ("after" in transition) {
    if (afterSide.matches.length !== 1 || !sameJson(afterSide.matches[0], transition.after)) problems.push("after entity differs")
  } else if (afterSide.matches.length !== 0) problems.push("after entity was present")
  if (Array.isArray(beforeAt.value) && Array.isArray(afterAt.value)) {
    const expected = expectedContainer(beforeAt.value, transition.identity, transition)
    if (!sameJson(afterAt.value, expected)) problems.push("ordered entries changed")
  }
  return problems
}

export function effectProblems(effects: readonly SyntheticEffectInput[], before: Json, after: Json, expected: SyntheticExpectedEffect | undefined): string[] {
  if (expected === undefined) return ["no expected effect was declared"]
  if (effects.length !== 1) return [`recorded ${effects.length} provider effects, not exactly one`]
  const actual = effects[0]
  if (actual === undefined) return ["recorded no provider effect"]
  const problems: string[] = []
  if (actual.operation !== expected.operation) problems.push(`operation ${actual.operation} != ${expected.operation}`)
  if (actual.account !== expected.account) problems.push(`account ${String(actual.account)} != ${expected.account}`)
  if (actual.target !== expected.target) problems.push(`target ${actual.target} != ${expected.target}`)
  problems.push(...stateProblems(before, after, expected))
  return problems
}
