import type Anthropic from "@anthropic-ai/sdk";
import type { KnowledgeGraph, GraphNode } from "@understand-anything/core/types";
import type { useDashboardStore } from "../store";

type StoreApi = typeof useDashboardStore;

export interface ToolContext {
  graph: KnowledgeGraph;
  store: StoreApi;
}

export const voiceTools: Anthropic.Tool[] = [
  {
    name: "search_nodes",
    description:
      "Search the knowledge graph for nodes matching a free-text query. Returns the top matches with id, type, name, and summary. Use this first when the user asks about something by name.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Free-text search terms" },
        limit: {
          type: "integer",
          description: "Maximum results to return (default 5, max 15)",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "select_node",
    description:
      "Highlight a node in the graph and open its info panel. Call this whenever you want the user to look at a specific node.",
    input_schema: {
      type: "object",
      properties: {
        nodeId: { type: "string", description: "Node id from the graph" },
      },
      required: ["nodeId"],
    },
  },
  {
    name: "open_code",
    description:
      "Open the source code viewer for a node (only works for nodes that have a filePath). Use this when the user asks to see the code.",
    input_schema: {
      type: "object",
      properties: {
        nodeId: { type: "string", description: "Node id from the graph" },
      },
      required: ["nodeId"],
    },
  },
  {
    name: "navigate_to_layer",
    description: "Drill into a logical layer of the graph by its id.",
    input_schema: {
      type: "object",
      properties: {
        layerId: { type: "string", description: "Layer id from the graph" },
      },
      required: ["layerId"],
    },
  },
  {
    name: "navigate_to_overview",
    description: "Return to the top-level overview of the graph.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "start_tour",
    description:
      "Start the guided tour of the project (if the graph has tour steps defined).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "list_layers",
    description:
      "List all layers in the graph with their ids, names, and node counts. Use this when the user asks about the overall structure.",
    input_schema: { type: "object", properties: {} },
  },
];

function pickNodeSummary(node: GraphNode) {
  return {
    id: node.id,
    type: node.type,
    name: node.name,
    summary: node.summary,
    filePath: node.filePath,
    tags: node.tags,
    complexity: node.complexity,
  };
}

export function runTool(
  toolName: string,
  input: unknown,
  context: ToolContext,
): string {
  const params = (input ?? {}) as Record<string, unknown>;
  const state = context.store.getState();

  switch (toolName) {
    case "search_nodes": {
      const query = String(params.query ?? "").trim();
      const limit = Math.min(Number(params.limit ?? 5) || 5, 15);
      if (!query) return JSON.stringify({ error: "query is required" });
      const engine = state.searchEngine;
      if (!engine) return JSON.stringify({ error: "Search engine not ready" });
      const results = engine.search(query).slice(0, limit);
      const nodesById = new Map(context.graph.nodes.map((n) => [n.id, n]));
      return JSON.stringify({
        results: results
          .map((r) => nodesById.get(r.nodeId))
          .filter((n): n is GraphNode => Boolean(n))
          .map(pickNodeSummary),
      });
    }

    case "select_node": {
      const nodeId = String(params.nodeId ?? "");
      const node = context.graph.nodes.find((n) => n.id === nodeId);
      if (!node) return JSON.stringify({ error: `Node ${nodeId} not found` });
      state.navigateToNode(nodeId);
      return JSON.stringify({ ok: true, node: pickNodeSummary(node) });
    }

    case "open_code": {
      const nodeId = String(params.nodeId ?? "");
      const node = context.graph.nodes.find((n) => n.id === nodeId);
      if (!node) return JSON.stringify({ error: `Node ${nodeId} not found` });
      if (!node.filePath) return JSON.stringify({ error: "Node has no source file" });
      state.navigateToNode(nodeId);
      state.openCodeViewer(nodeId);
      return JSON.stringify({ ok: true, filePath: node.filePath });
    }

    case "navigate_to_layer": {
      const layerId = String(params.layerId ?? "");
      const layer = context.graph.layers.find((l) => l.id === layerId);
      if (!layer) return JSON.stringify({ error: `Layer ${layerId} not found` });
      state.drillIntoLayer(layerId);
      return JSON.stringify({
        ok: true,
        layer: { id: layer.id, name: layer.name, nodeCount: layer.nodeIds.length },
      });
    }

    case "navigate_to_overview": {
      state.navigateToOverview();
      return JSON.stringify({ ok: true });
    }

    case "start_tour": {
      if (!context.graph.tour?.length) {
        return JSON.stringify({ error: "No tour is defined for this project" });
      }
      state.startTour();
      return JSON.stringify({ ok: true, steps: context.graph.tour.length });
    }

    case "list_layers": {
      return JSON.stringify({
        layers: context.graph.layers.map((l) => ({
          id: l.id,
          name: l.name,
          description: l.description,
          nodeCount: l.nodeIds.length,
        })),
      });
    }

    default:
      return JSON.stringify({ error: `Unknown tool ${toolName}` });
  }
}
