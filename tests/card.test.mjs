import test from "node:test";
import assert from "node:assert/strict";

import {
  PREFILL_HEADER,
  buildHandoffCard,
  collectTimelineEntries,
  estimateTokens,
} from "../.tmp-test/card.js";

/* ---------- collectTimelineEntries ---------- */

test("walks backwards to the start and returns entries in order", async () => {
  const calls = [];
  const pages = [
    { entries: [entry("user_message", "c", 5, 5), entry("assistant_message", "d", 6, 6)], hasOlder: true, startCursor: { epoch: "e1", seq: 5 } },
    { entries: [entry("user_message", "a", 1, 1), entry("assistant_message", "b", 2, 2)], hasOlder: false, epoch: "e1" },
  ];

  const result = await collectTimelineEntries(async (options) => {
    calls.push(options);
    return pages.shift();
  });

  assert.deepEqual(result.entries.map((e) => e.seqStart), [1, 2, 5, 6]);
  assert.equal(result.reachedStart, true);
  assert.equal(calls[0].direction, "tail");
  assert.equal(calls[1].direction, "before");
  assert.deepEqual(calls[1].cursor, { epoch: "e1", seq: 5 });
});

test("dedupes entries that appear on two pages", async () => {
  const shared = entry("user_message", "a", 1, 1);
  const pages = [
    { entries: [shared, entry("assistant_message", "b", 2, 2)], hasOlder: true, startCursor: { epoch: "e", seq: 1 } },
    { entries: [shared], hasOlder: false },
  ];

  const result = await collectTimelineEntries(async () => pages.shift());
  assert.equal(result.entries.length, 2);
});

test("stops at the page guard instead of looping forever", async () => {
  let calls = 0;
  const limits = [];
  const result = await collectTimelineEntries(async (options) => {
    calls += 1;
    limits.push(options.limit);
    return { entries: [entry("user_message", `m${calls}`, calls, calls)], hasOlder: true, startCursor: { epoch: "e", seq: calls } };
  });

  assert.equal(calls, 40);
  assert.equal(limits[0], 200);
  assert.equal(result.reachedStart, false);
});

/* ---------- buildHandoffCard ---------- */

test("renders user and assistant turns, drops everything else", () => {
  const { card, messageCount, droppedCard } = buildHandoffCard("agent-1", {
    reachedStart: true,
    entries: [
      entry("user_message", "do the thing", 1, 1),
      entry("tool_call", "ignored", 2, 2),
      entry("assistant_message", "done", 3, 3),
    ],
  });

  assert.equal(droppedCard, false);
  assert.equal(messageCount, 2);
  assert.match(card, /do the thing/);
  assert.match(card, /done/);
  assert.doesNotMatch(card, /ignored/);
  assert.match(card, /agent-1/);
});

test("drops the previous handoff card when the session started with one", () => {
  const previous = `${PREFILL_HEADER}\n【来源】agent-0\nold context`;
  const { card, droppedCard } = buildHandoffCard("agent-1", {
    reachedStart: true,
    entries: [
      entry("user_message", previous, 1, 1),
      entry("assistant_message", "picked up", 2, 2),
      entry("user_message", "next task", 3, 3),
    ],
  });

  assert.equal(droppedCard, true);
  assert.doesNotMatch(card, /old context/);
  assert.match(card, /next task/);
});

test("keeps the first user message when the session start was never reached", () => {
  const maybeCard = `${PREFILL_HEADER} truncated`;
  const { droppedCard } = buildHandoffCard("agent-1", {
    reachedStart: false,
    entries: [entry("user_message", maybeCard, 1, 1)],
  });

  assert.equal(droppedCard, false);
});

test("tool-only stretches still produce a valid card", () => {
  const { card, messageCount } = buildHandoffCard("agent-1", {
    reachedStart: true,
    entries: [entry("tool_call", "x", 1, 1)],
  });

  assert.equal(messageCount, 0);
  assert.match(card, /agent-1/);
  assert.match(card, /3 行/);
});

/* ---------- estimateTokens ---------- */

test("counts CJK characters as one token each", () => {
  assert.equal(estimateTokens("中文"), 2);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("中文ab"), 3);
});

function entry(type, text, seqStart, seqEnd) {
  return { item: { type, text }, seqStart, seqEnd };
}
