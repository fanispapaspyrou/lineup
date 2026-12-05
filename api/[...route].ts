import { handleApi, modeFromEnv } from "../server/api/router.js";

// Vercel entry: every /api/* request lands here (maxDuration in vercel.json).
const ctx = { mode: modeFromEnv(process.env) };

export function GET(request: Request): Promise<Response> {
  return handleApi(request, ctx);
}
export function HEAD(request: Request): Promise<Response> {
  return handleApi(request, ctx);
}
export function POST(request: Request): Promise<Response> {
  return handleApi(request, ctx);
}
export function PUT(request: Request): Promise<Response> {
  return handleApi(request, ctx);
}
export function DELETE(request: Request): Promise<Response> {
  return handleApi(request, ctx);
}
