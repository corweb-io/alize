import { handleMcpRequest } from "@/lib/mcp/handler";

export const runtime = "nodejs";
export const maxDuration = 60;

// GET and DELETE belong to stateful sessions: the handler answers 405.
export const GET = handleMcpRequest;
export const POST = handleMcpRequest;
export const DELETE = handleMcpRequest;
