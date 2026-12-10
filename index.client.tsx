import type {
  PluginClientContext,
  PluginComposerPillItemProps,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";

/** How many recent timeline entries to carry into the new session. */
const CONTEXT_LIMIT = 200;
/** How long to wait for the new agent's composer to become addressable. */
const COMPOSER_WAIT_MS = 5000;
const COMPOSER_POLL_MS = 250;

const PREFILL_HEADER =
  "以下是从上一个会话交接过来的上下文。请基于它继续，不必逐条复述。";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function contribute(client: PluginClientContext) {
  const { paseo } = client;

  async function buildTranscript(agentId: string): Promise<string> {
    const page = await paseo.agents.ref(agentId).timeline.refetch({
      direction: "tail",
      limit: CONTEXT_LIMIT,
      projection: "canonical",
    });
    const blocks: string[] = [];
    for (const entry of page.entries) {
      const { item } = entry;
      if (item.type === "user_message" && item.text.trim()) {
        blocks.push(`【用户】\n${item.text.trim()}`);
      } else if (item.type === "assistant_message" && item.text.trim()) {
        blocks.push(`【助手】\n${item.text.trim()}`);
      }
    }
    return blocks.join("\n\n");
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

    const transcript = await buildTranscript(sourceAgentId);

    const provider = source.model ? `${source.provider}/${source.model}` : source.provider;
    const title = `Handoff · ${source.title?.trim() || "未命名会话"}`;

    const created = await paseo.workspaces.ref(workspaceId).agents.create({
      config: {
        provider,
        ...(source.currentModeId ? { modeId: source.currentModeId } : {}),
        ...(source.thinkingOptionId ? { thinkingOptionId: source.thinkingOptionId } : {}),
      },
      title,
      ...(transcript ? { prompt: `${PREFILL_HEADER}\n\n${transcript}` } : {}),
    });

    // The handoff prompt is already sent; take the user to the new session.
    const composer = await waitForComposer(created.id);
    if (composer) {
      await composer.focus().catch(() => undefined);
    }
  }

  function HandoffPill({ agentId, workspaceId }: PluginComposerPillItemProps) {
    if (!workspaceId || !agentId) return null;
    return (
      <ComposerPill
        icon="GitFork"
        label="Handoff"
        title="把当前会话连同上下文分叉到一个新会话"
        onPress={() => handoff(agentId, workspaceId)}
      />
    );
  }

  return client.addComposerPillItem({
    id: "handoff",
    title: "Handoff",
    Component: HandoffPill,
  });
}
