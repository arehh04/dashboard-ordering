export interface ToolCall {
  tool: string;
  args: unknown;
}

/**
 * Turns free text into a tool call. Its output is UNTRUSTED: the agent service validates the tool name
 * and arguments against the shared contract schemas before anything is stored or executed.
 * A real LLM-backed provider implements this same interface.
 */
export abstract class ModelProvider {
  abstract interpret(text: string, now: Date): Promise<ToolCall>;
}
