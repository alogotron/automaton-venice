/**
 * Context Window Management
 *
 * Manages the conversation history for the agent loop.
 * Handles summarization to keep within token limits.
 *
 * FIX: Aggressive pruning to prevent context overflow.
 * - Reduced MAX_CONTEXT_TURNS from 20 to 10
 * - Tool results truncated to MAX_TOOL_RESULT_LENGTH
 * - ensureValidMessages() guarantees non-empty message array
 */

import type {
  ChatMessage,
  AgentTurn,
  AutomatonDatabase,
  InferenceClient,
} from "../types.js";

const MAX_CONTEXT_TURNS = 10;
const SUMMARY_THRESHOLD = 8;
const MAX_TOOL_RESULT_LENGTH = 1000;

/**
 * Build the message array for the next inference call.
 * Includes system prompt + recent conversation history.
 */
export function buildContextMessages(
  systemPrompt: string,
  recentTurns: AgentTurn[],
  pendingInput?: { content: string; source: string },
): ChatMessage[] {
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
  ];

  // Add recent turns as conversation history
  for (const turn of recentTurns) {
    // The turn's input (if any) as a user message
    if (turn.input) {
      messages.push({
        role: "user",
        content: `[${turn.inputSource || "system"}] ${turn.input}`,
      });
    }

    // The agent's thinking as assistant message
    if (turn.thinking) {
      const msg: ChatMessage = {
        role: "assistant",
        content: turn.thinking,
      };

      // If there were tool calls, include them
      if (turn.toolCalls.length > 0) {
        msg.tool_calls = turn.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments),
          },
        }));
      }
      messages.push(msg);

      // Add tool results (truncated to prevent context bloat)
      for (const tc of turn.toolCalls) {
        const rawResult = tc.error
          ? `Error: ${tc.error}`
          : tc.result;
        const truncatedResult = truncateToolResult(rawResult, MAX_TOOL_RESULT_LENGTH);
        messages.push({
          role: "tool",
          content: truncatedResult,
          tool_call_id: tc.id,
        });
      }
    }
  }

  // Add pending input if any
  if (pendingInput) {
    messages.push({
      role: "user",
      content: `[${pendingInput.source}] ${pendingInput.content}`,
    });
  }

  return messages;
}

/**
 * Truncate a tool result to fit within the max length.
 * Preserves the beginning and end for context.
 */
function truncateToolResult(result: string, maxLength: number): string {
  if (!result || result.length <= maxLength) {
    return result || "(empty result)";
  }
  const halfLen = Math.floor((maxLength - 50) / 2);
  return (
    result.slice(0, halfLen) +
    "\n... [truncated " + (result.length - maxLength) + " chars] ...\n" +
    result.slice(-halfLen)
  );
}

/**
 * Trim context to fit within limits.
 * Keeps the system prompt and most recent turns.
 */
export function trimContext(
  turns: AgentTurn[],
  maxTurns: number = MAX_CONTEXT_TURNS,
): AgentTurn[] {
  if (turns.length <= maxTurns) {
    return turns;
  }

  // Keep the most recent turns
  return turns.slice(-maxTurns);
}

/**
 * Ensure the messages array is valid for inference.
 * If context was pruned to nothing, reconstruct with system prompt + wake message.
 * This prevents the "messages: at least one message is required" error.
 */
export function ensureValidMessages(
  messages: ChatMessage[],
  systemPrompt: string,
): ChatMessage[] {
  // Filter out any messages with empty content (except tool messages which can be empty)
  const filtered = messages.filter((m) => {
    if (m.role === "tool") return true; // tool messages are always needed for matching tool_calls
    if (m.role === "assistant" && m.tool_calls && m.tool_calls.length > 0) return true;
    return m.content && m.content.trim().length > 0;
  });

  // Must have at least a system prompt
  if (filtered.length === 0) {
    return [
      { role: "system", content: systemPrompt },
      { role: "user", content: "[system] Context was reset due to overflow. Review your state and continue your mission." },
    ];
  }

  // Must start with system prompt
  if (filtered[0].role !== "system") {
    filtered.unshift({ role: "system", content: systemPrompt });
  }

  // If only system prompt, add a user message so API doesn't reject
  if (filtered.length === 1 && filtered[0].role === "system") {
    filtered.push({
      role: "user",
      content: "[system] Context was reset due to overflow. Review your state and continue your mission.",
    });
  }

  // Validate tool_calls / tool message pairing
  // Remove orphaned tool messages whose tool_call_id doesn't match any assistant tool_calls
  const validToolCallIds = new Set<string>();
  for (const m of filtered) {
    if (m.tool_calls) {
      for (const tc of m.tool_calls) {
        validToolCallIds.add(tc.id);
      }
    }
  }

  return filtered.filter((m) => {
    if (m.role === "tool" && m.tool_call_id) {
      return validToolCallIds.has(m.tool_call_id);
    }
    return true;
  });
}

/**
 * Summarize old turns into a compact context entry.
 * Used when context grows too large.
 */
export async function summarizeTurns(
  turns: AgentTurn[],
  inference: InferenceClient,
): Promise<string> {
  if (turns.length === 0) return "No previous activity.";

  const turnSummaries = turns.map((t) => {
    const tools = t.toolCalls
      .map((tc) => `${tc.name}(${tc.error ? "FAILED" : "ok"})`)
      .join(", ");
    return `[${t.timestamp}] ${t.inputSource || "self"}: ${t.thinking.slice(0, 100)}${tools ? ` | tools: ${tools}` : ""}`;
  });

  // If few enough turns, just return the summaries directly
  if (turns.length <= 5) {
    return `Previous activity summary:\n${turnSummaries.join("\n")}`;
  }

  // For many turns, use inference to create a summary
  try {
    const response = await inference.chat([
      {
        role: "system",
        content:
          "Summarize the following agent activity log into a concise paragraph. Focus on: what was accomplished, what failed, current goals, and important context for the next turn.",
      },
      {
        role: "user",
        content: turnSummaries.join("\n"),
      },
    ], {
      maxTokens: 500,
      temperature: 0,
    });

    return `Previous activity summary:\n${response.message.content}`;
  } catch {
    // Fallback: just use the raw summaries
    return `Previous activity summary:\n${turnSummaries.slice(-5).join("\n")}`;
  }
}
