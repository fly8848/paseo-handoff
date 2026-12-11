import { useState } from "react";
import type {
  PluginClientContext,
  PluginComposerPillItemProps,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import {
  buildHandoffCard,
  collectTimelineEntries,
  type CollectedTimeline,
  type TimelinePageLike,
} from "./client/card";

const COMPOSER_WAIT_MS = 5_000;
const COMPOSER_POLL_MS = 250;

/** One handoff at a time, across every pill instance. */
let inFlight = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function contribute(client: PluginClientContext) {
  const { paseo } = client;

  async function fetchEntries(agentId: string): Promise<CollectedTimeline> {
    const handle = paseo.agents.ref(agentId);
    return collectTimelineEntries(async (options) => {
      const page = await handle.timeline.refetch(options);
      return page as unknown as TimelinePageLike;
    });
  }

  async function waitForComposer(agentId: string) {
    const deadline = Date.now() + COMPOSER_WAIT_MS;
    for (;;) {
      const [composer] = client.composers({ agentId });
      if (composer) return composer;
      if (Date.now() >= deadline) return undefined;
      await sleep(COMPOSER_POLL_MS);
    }
  }

  async function handoff(sourceAgentId: string, workspaceId: string): Promise<void> {
    const refreshed = await paseo.agents.ref(sourceAgentId).refresh();
    if (!refreshed) throw new Error("找不到当前会话，无法 Handoff。");
    const source = refreshed.agent;

    const entries = await fetchEntries(sourceAgentId);
    const { card } = buildHandoffCard(sourceAgentId, entries);

    const provider = source.model ? `${source.provider}/${source.model}` : source.provider;
    const baseTitle = (source.title?.trim() || "未命名会话").replace(/^Handoff\s*·\s*/i, "");
    const title = `Handoff · ${baseTitle}`;

    const created = await paseo.workspaces.ref(workspaceId).agents.create({
      config: {
        provider,
        ...(source.currentModeId ? { modeId: source.currentModeId } : {}),
        ...(source.thinkingOptionId ? { thinkingOptionId: source.thinkingOptionId } : {}),
      },
      title,
      prompt: card,
    });

    const composer = await waitForComposer(created.id);
    if (composer) {
      await composer.focus().catch(() => undefined);
    }
  }

  function HandoffPill({ agentId, workspaceId }: PluginComposerPillItemProps) {
    const [phase, setPhase] = useState<"idle" | "busy" | "error">("idle");
    const [errorText, setErrorText] = useState<string | null>(null);
    if (!workspaceId || !agentId) return null;

    const label = phase === "busy" ? "交接中…" : phase === "error" ? "交接失败" : "Handoff";
    const title =
      phase === "error" && errorText
        ? errorText
        : "把本会话的对话按时间顺序交接给新会话；上一代交接卡整条丢弃";

    return (
      <ComposerPill
        icon="GitFork"
        label={label}
        title={title}
        disabled={phase === "busy"}
        onPress={async () => {
          if (inFlight) return;
          inFlight = true;
          setPhase("busy");
          setErrorText(null);
          try {
            await handoff(agentId, workspaceId);
            setPhase("idle");
          } catch (error) {
            setErrorText(error instanceof Error ? error.message : String(error));
            setPhase("error");
            setTimeout(() => setPhase("idle"), 5_000);
          } finally {
            inFlight = false;
          }
        }}
      />
    );
  }

  return client.addComposerPillItem({
    id: "handoff",
    title: "Handoff",
    Component: HandoffPill,
  });
}
