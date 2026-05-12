import Anthropic from "@anthropic-ai/sdk";
import type { KnowledgeGraph } from "@understand-anything/core/types";
import type { useDashboardStore } from "../store";
import { ANTHROPIC_MODEL } from "./types";
import { runTool, voiceTools } from "./tools";

const MAX_TURNS = 6;
const MAX_OUTPUT_TOKENS = 600;

function buildSystemPrompt(graph: KnowledgeGraph): string {
  const layerLines = graph.layers
    .slice(0, 20)
    .map((l) => `- ${l.id}: ${l.name} (${l.nodeIds.length} nodes)`)
    .join("\n");

  return [
    "You are neuroGrid, a friendly voice guide for an interactive codebase dashboard.",
    "You can see and manipulate the user's knowledge graph through tools.",
    "",
    `Project: ${graph.project.name}`,
    `Languages: ${graph.project.languages.join(", ") || "unknown"}`,
    `Frameworks: ${graph.project.frameworks.join(", ") || "unknown"}`,
    `Description: ${graph.project.description}`,
    "",
    `Graph: ${graph.nodes.length} nodes, ${graph.edges.length} edges, ${graph.layers.length} layers.`,
    "Layers:",
    layerLines || "(no layers)",
    "",
    "Guidelines:",
    "- Speak conversationally. Replies are spoken aloud, so keep them tight — 1-3 sentences unless asked for depth.",
    "- Prefer using tools to act in the dashboard (select_node, open_code, navigate_to_layer) rather than just describing what to click.",
    "- Use search_nodes first when the user mentions something by name.",
    "- Never read out raw ids, file paths, or JSON — describe things naturally.",
    "- If you don't know, say so briefly.",
  ].join("\n");
}

export interface ChatTurn {
  readonly role: "user" | "assistant";
  readonly content: string;
}

export interface RespondOptions {
  apiKey: string;
  graph: KnowledgeGraph;
  store: typeof useDashboardStore;
  history: readonly ChatTurn[];
  userText: string;
  signal?: AbortSignal;
}

export interface RespondResult {
  readonly text: string;
  readonly toolUses: ReadonlyArray<{ name: string; input: unknown }>;
}

export async function respond(options: RespondOptions): Promise<RespondResult> {
  const client = new Anthropic({
    apiKey: options.apiKey,
    dangerouslyAllowBrowser: true,
  });

  const system = buildSystemPrompt(options.graph);
  const messages: Anthropic.MessageParam[] = [
    ...options.history.map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
    { role: "user", content: options.userText },
  ];

  const toolUses: Array<{ name: string; input: unknown }> = [];
  let finalText = "";

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const response = await client.messages.create(
      {
        model: ANTHROPIC_MODEL,
        max_tokens: MAX_OUTPUT_TOKENS,
        system,
        tools: voiceTools,
        messages,
      },
      { signal: options.signal },
    );

    const assistantBlocks = response.content;
    messages.push({ role: "assistant", content: assistantBlocks });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of assistantBlocks) {
      if (block.type === "text") {
        finalText += (finalText ? " " : "") + block.text.trim();
      } else if (block.type === "tool_use") {
        toolUses.push({ name: block.name, input: block.input });
        const output = runTool(block.name, block.input, {
          graph: options.graph,
          store: options.store,
        });
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: output,
        });
      }
    }

    if (response.stop_reason !== "tool_use" || toolResults.length === 0) {
      break;
    }

    messages.push({ role: "user", content: toolResults });
  }

  return { text: finalText.trim(), toolUses };
}
