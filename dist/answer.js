import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// @we-the-rebel-alliance/metaview-plugin 0.0.11. Built by scripts/build.mjs; do not edit.

// src/answer.ts
var plain = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var UNAVAILABLE = "Transcript evidence unavailable:";
var MAX_LINK_CHARS = 2048;
function unavailable(reason, detail) {
  return { status: "unavailable", reason, text: `${UNAVAILABLE} ${detail}` };
}
function safeLink(value, conversationId) {
  if (typeof value !== "string") return void 0;
  const raw = value.trim();
  if (raw === "" || raw.length > MAX_LINK_CHARS) return void 0;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "app.metaview.ai" || url.username !== "" || url.password !== "" || url.port !== "") {
      return void 0;
    }
    const match = /^\/conversations\/([A-Za-z0-9._-]+)\/?$/.exec(url.pathname);
    if (match === null || match[1] !== conversationId) return void 0;
    return `https://app.metaview.ai/conversations/${match[1]}`;
  } catch {
    return void 0;
  }
}
function validRange(minutesStart, secondsStart, minutesEnd, secondsEnd) {
  const startSeconds = Number(secondsStart);
  const endSeconds = Number(secondsEnd);
  if (!Number.isSafeInteger(startSeconds) || !Number.isSafeInteger(endSeconds) || startSeconds > 59 || endSeconds > 59) return void 0;
  const startMinutes = Number(minutesStart);
  const endMinutes = Number(minutesEnd);
  if (!Number.isSafeInteger(startMinutes) || !Number.isSafeInteger(endMinutes)) return void 0;
  const start = startMinutes * 60 + startSeconds;
  const end = endMinutes * 60 + endSeconds;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) return void 0;
  return `${minutesStart}:${secondsStart}-${minutesEnd}:${secondsEnd}`;
}
function parseLine(rawLine) {
  const boundary = rawLine.indexOf(" @");
  if (boundary <= 0) return void 0;
  const speaker = rawLine.slice(0, boundary);
  if (speaker.trim() === "") return void 0;
  const rest = rawLine.slice(boundary + 2);
  const match = /^(\d+):(\d{2})-(\d+):(\d{2}): ([\s\S]+)$/.exec(rest);
  if (match === null) return void 0;
  const range = validRange(match[1] ?? "", match[2] ?? "", match[3] ?? "", match[4] ?? "");
  const quote = match[5] ?? "";
  if (range === void 0 || quote.trim() === "") return void 0;
  return { speaker, range, quote };
}
function parseLines(row, conversationKey) {
  const fields = plain(row["fields"]) ? row["fields"] : void 0;
  if (fields === void 0) return [];
  const entries = fields["default:transcript"];
  if (!Array.isArray(entries)) return [];
  const lines = [];
  for (const entry of entries) {
    if (!plain(entry) || typeof entry["value"] !== "string") continue;
    for (const rawLine of entry["value"].split(/\r?\n/)) {
      if (rawLine === "") continue;
      const parsed = parseLine(rawLine);
      if (parsed === void 0) continue;
      lines.push({ row, conversationKey, ...parsed });
    }
  }
  return lines;
}
function identifyRows(conversations) {
  const rows = [];
  const seen = /* @__PURE__ */ new Set();
  for (const raw of conversations) {
    if (!plain(raw)) return { problem: "the answer contains a conversation row that is not an object." };
    const id = raw["id"];
    const conversationKey = typeof id === "string" || typeof id === "number" && Number.isFinite(id) ? String(id) : "";
    if (conversationKey === "" || conversationKey.trim() === "") {
      return { problem: "a conversation row has no identifiable id." };
    }
    if (seen.has(conversationKey)) return { problem: "the answer contains duplicate conversation rows; refusing to choose between them." };
    seen.add(conversationKey);
    rows.push({ row: raw, conversationKey });
  }
  return { rows };
}
function selector(value) {
  if (value === void 0) return void 0;
  if (typeof value !== "string" || value === "") return false;
  return value;
}
function renderExcerpt(excerpt) {
  return `${excerpt.speaker} @${excerpt.range}: "${excerpt.quote}"
${excerpt.link}`;
}
function renderTranscriptAnswer(request) {
  if (!plain(request) || !plain(request.response) || !Array.isArray(request.response["conversations"])) {
    return unavailable("input", "pass one Metaview search_conversations answer object and an exact transcript selection.");
  }
  const conversationId = request.conversationId === void 0 ? void 0 : typeof request.conversationId === "string" || typeof request.conversationId === "number" ? String(request.conversationId) : false;
  if (conversationId === false || conversationId === "") {
    return unavailable("input", "pass a conversation as a non-empty string or number, or omit it.");
  }
  const speaker = selector(request.speaker);
  const range = selector(request.range);
  const quote = selector(request.quote);
  if (speaker === false || range === false || quote === false) {
    return unavailable("input", "pass exact non-empty strings for speaker, time range and quote, or omit them.");
  }
  if (conversationId === void 0 && speaker === void 0 && range === void 0 && quote === void 0) {
    return unavailable("input", "pass an exact quote, speaker, time range or conversation to select transcript evidence.");
  }
  const identified = identifyRows(request.response["conversations"]);
  if ("problem" in identified) return unavailable("ambiguous", identified.problem);
  let candidates = identified.rows;
  if (conversationId !== void 0) {
    candidates = identified.rows.filter((row) => row.conversationKey === conversationId);
    if (candidates.length === 0) return unavailable("missing", "no conversation in this answer matches the requested selection.");
  }
  const availableRows = candidates.filter((row) => row.row["has_transcript"] === true);
  const parsed = [];
  for (const row of availableRows) parsed.push(...parseLines(row.row, row.conversationKey));
  if (parsed.length === 0) {
    return unavailable(
      "missing",
      conversationId === void 0 ? "no captured transcript is available in this answer." : "no captured transcript is available for the selected conversation."
    );
  }
  const matches = parsed.filter(
    (line) => (conversationId === void 0 || line.conversationKey === conversationId) && (speaker === void 0 || line.speaker === speaker) && (range === void 0 || line.range === range) && (quote === void 0 || line.quote === quote)
  );
  if (matches.length === 0) {
    return unavailable("missing", "no transcript line matches the exact requested evidence.");
  }
  if (matches.length > 1) {
    const distinctConversations = new Set(matches.map((line) => line.conversationKey));
    if (!(conversationId !== void 0 && speaker === void 0 && range === void 0 && quote === void 0) || distinctConversations.size > 1) {
      return unavailable("ambiguous", "multiple transcript lines match; provide a speaker, time range or conversation to disambiguate.");
    }
  }
  const excerpts = [];
  for (const line of matches) {
    const link = safeLink(line.row["url"], line.conversationKey);
    if (link === void 0) return unavailable("unsafe-link", "the returned link is not a safe Metaview app link.");
    excerpts.push({ speaker: line.speaker, range: line.range, quote: line.quote, link });
  }
  return { status: "available", text: excerpts.map(renderExcerpt).join("\n\n"), excerpts };
}
export {
  renderTranscriptAnswer
};
