/**
 * Handoff card builder: pure functions only.
 * No React, no Paseo runtime imports, so it can be tested offline.
 *
 * The card is the full, untrimmed chronological transcript of user and
 * assistant messages. Tool calls are not included at all. If this session was
 * itself started by a handoff, its injected first message (the previous card)
 * is dropped entirely; everything after it is kept.
 */

export const PREFILL_HEADER = "以下是从上一个会话交接过来的上下文。请基于它继续。";

export const PREFILL_TAIL =
  "先不要执行任何操作。用 3 行复述：做了什么 / 没做什么 / 还挂起什么；然后说明你准备从哪里继续。";

const PAGE_LIMIT = 200;
/** Absolute guard: 40 pages × 200 entries. A session longer than this keeps its newest part only. */
const MAX_PAGES = 40;
/**
 * Shared opening of every handoff card, old (0.2.x "…请基于它继续，不必逐条复述。")
 * and new. A session's first message starting with this is our own injected card.
 */
const CARD_OPENING = "以下是从上一个会话交接过来的上下文。";

export interface TimelineLikeItem {
  type: string;
  [key: string]: unknown;
}

export interface TimelineLikeEntry {
  item: TimelineLikeItem;
  seqStart: number;
  seqEnd: number;
  timestamp?: string;
}

export interface TimelinePageLike {
  entries: TimelineLikeEntry[];
  hasOlder?: boolean;
  epoch?: string;
  startCursor?: { epoch: string; seq: number } | null;
}

export interface FetchPageOptions {
  direction: "tail" | "before";
  cursor?: { epoch: string; seq: number };
  limit: number;
  projection: "canonical";
}

export interface CollectedTimeline {
  entries: TimelineLikeEntry[];
  /** True when the oldest fetched page is the actual start of the session. */
  reachedStart: boolean;
}

export interface HandoffCard {
  card: string;
  messageCount: number;
  droppedCard: boolean;
  estimatedTokens: number;
}

interface Turn {
  user: string;
  assistants: string[];
}

/**
 * ROUGH size estimate for the reader: CJK characters ≈ 1 token each,
 * other characters ≈ 4 per token. Deliberately conservative.
 */
export function estimateTokens(text: string): number {
  const cjk = (text.match(/[⺀-鿿豈-﫿＀-￯]/g) ?? []).length;
  return Math.round(cjk + (text.length - cjk) / 4);
}

function renderTurn(turn: Turn): string {
  const parts: string[] = [];
  if (turn.user) parts.push(`【用户】\n${turn.user}`);
  for (const text of turn.assistants) parts.push(`【助手】\n${text}`);
  return parts.join("\n\n");
}

/**
 * Walks the timeline backwards from the tail until the start of the session
 * is reached, or MAX_PAGES is hit as an absolute guard.
 */
export async function collectTimelineEntries(
  fetchPage: (options: FetchPageOptions) => Promise<TimelinePageLike>,
): Promise<CollectedTimeline> {
  const pages: TimelineLikeEntry[][] = [];
  let cursor: { epoch: string; seq: number } | undefined;
  let reachedStart = false;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    let result: TimelinePageLike;
    try {
      result = await fetchPage({
        direction: cursor ? "before" : "tail",
        ...(cursor ? { cursor } : {}),
        limit: PAGE_LIMIT,
        projection: "canonical",
      });
    } catch (error) {
      if (page === 0) throw error;
      break;
    }

    if (result.entries.length === 0) {
      reachedStart = result.hasOlder !== true;
      break;
    }
    pages.unshift(result.entries);

    if (result.hasOlder === false) {
      reachedStart = true;
      break;
    }

    const first = result.entries[0];
    const next = result.startCursor ?? {
      epoch: result.epoch ?? "",
      seq: first.seqStart,
    };
    if (!next.epoch) break;
    cursor = { epoch: next.epoch, seq: next.seq };
  }

  const seen = new Set<string>();
  const all: TimelineLikeEntry[] = [];
  for (const page of pages) {
    for (const entry of page) {
      const key = `${entry.seqStart}-${entry.seqEnd}-${entry.item.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(entry);
    }
  }
  all.sort((a, b) => a.seqStart - b.seqStart);
  return { entries: all, reachedStart };
}

export function buildHandoffCard(agentId: string, timeline: CollectedTimeline): HandoffCard {
  const { entries, reachedStart } = timeline;
  const turns: Turn[] = [];
  let current: Turn | null = null;
  let droppedCard = false;
  let userCount = 0;
  let assistantCount = 0;

  const openTurn = (): Turn => {
    const turn: Turn = { user: "", assistants: [] };
    turns.push(turn);
    current = turn;
    return turn;
  };

  for (const entry of entries) {
    const item = entry.item;

    if (item.type === "user_message") {
      const text = String(item.text ?? "").trim();
      if (!text) continue;
      // The very first user message of a handoff-started session is the injected
      // previous card: drop it whole. Only when we saw the actual session start.
      if (reachedStart && userCount === 0 && text.startsWith(CARD_OPENING)) {
        droppedCard = true;
        continue;
      }
      userCount += 1;
      openTurn().user = text;
      continue;
    }

    if (item.type === "assistant_message") {
      const text = String(item.text ?? "").trim();
      if (!text) continue;
      assistantCount += 1;
      (current ?? openTurn()).assistants.push(text);
    }
    // Everything else (tool calls, system events, ...) is deliberately not carried.
  }

  const body = turns.map(renderTurn).filter(Boolean).join("\n\n");
  const notes: string[] = [];
  if (droppedCard) notes.push("上一代交接卡已整条丢弃，只保留本会话对话。");
  if (!reachedStart) notes.push("本会话更长，更早的部分未加载；完整原文在源会话。");

  const withoutSize = [
    [PREFILL_HEADER, `【交接来源】来源=${agentId}`, ...notes].join("\n"),
    ...(body ? [body] : []),
    PREFILL_TAIL,
  ].join("\n\n");

  const estimatedTokens = estimateTokens(withoutSize);
  const sizeLine = `【卡片大小】约 ${withoutSize.length.toLocaleString()} 字，粗略 ≈ ${estimatedTokens.toLocaleString()} tokens（不限长，全量带上）`;

  const card = [
    [PREFILL_HEADER, `【交接来源】来源=${agentId}`, sizeLine, ...notes].join("\n"),
    ...(body ? [body] : []),
    PREFILL_TAIL,
  ].join("\n\n");

  return {
    card,
    messageCount: userCount + assistantCount,
    droppedCard,
    estimatedTokens,
  };
}
