import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { ZodError, z } from "zod";
import type { ServiceContext } from "@/lib/services/context";
import { ServiceError } from "@/lib/services/errors";

/**
 * What a tool does to the user's data; assistants use it to decide when to ask
 * for confirmation.
 * - read: changes nothing
 * - add: creates or records something, and overwrites nothing
 * - change: overwrites, deletes or cancels existing data
 */
type Effect = "read" | "add" | "change";

interface ToolDefinition<Input extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  effect: Effect;
  input: Input;
  run: (args: z.output<Input>) => Promise<unknown>;
}

export interface ToolContext {
  ctx: ServiceContext;
  /** Public origin of the app, for links. */
  origin: string;
  define: <Input extends z.ZodObject>(tool: ToolDefinition<Input>) => void;
}

/** Returned as is instead of being serialized to JSON. */
export class RawResult {
  constructor(readonly content: CallToolResult["content"]) {}
}

function failure(message: string, details?: Record<string, unknown>): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: message, ...details }) }],
  };
}

export function toolContext(
  server: McpServer,
  ctx: ServiceContext,
  origin: string
): ToolContext {
  return {
    ctx,
    origin,
    define({ name, title, description, effect, input, run }) {
      server.registerTool(
        name,
        {
          title,
          description,
          // Unknown fields are refused: silently ignoring a misspelt amount or
          // date would record something the user didn't ask for.
          inputSchema: input.strict() as unknown as z.ZodObject,
          annotations: {
            title,
            readOnlyHint: effect === "read",
            destructiveHint: effect === "change",
            openWorldHint: false,
          },
        },
        async (args): Promise<CallToolResult> => {
          try {
            const result = await run(args as z.output<typeof input>);
            if (result instanceof RawResult) return { content: result.content };
            return { content: [{ type: "text", text: JSON.stringify(result) }] };
          } catch (error) {
            if (error instanceof ServiceError) return failure(error.message, error.details);
            if (error instanceof ZodError) {
              return failure(error.issues[0]?.message ?? "Données invalides");
            }
            console.error(`MCP tool ${name} failed:`, error);
            return failure("Erreur serveur");
          }
        }
      );
    },
  };
}

export const businessId = z
  .guid("Identifiant d'entreprise invalide")
  .describe("Identifiant (id) de l'entreprise concernée, donné par list_businesses");

export const paging = {
  limit: z.number().int().min(1).max(100).default(50).describe("Nombre maximum de résultats"),
  offset: z.number().int().min(0).default(0).describe("Nombre de résultats à ignorer"),
};

/** Calendar day of a Date built from local parts, as YYYY-MM-DD. */
export function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
