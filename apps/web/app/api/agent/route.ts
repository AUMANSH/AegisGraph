import { run } from "@/lib/engine";
import tools from "@/data/tools.json";

export const runtime = "nodejs";
export async function POST(req: Request) {
  const bad = () =>
    Response.json({ error: "Invalid request" }, { status: 400 });
  if (
    !req.headers.get("content-type")?.includes("application/json") ||
    Number(req.headers.get("content-length")) > 4096
  )
    return bad();
  const raw = await req.text();
  if (raw.length > 4096) return bad();
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return bad();
  }
  if (
    typeof input?.query !== "string" ||
    !input.query.trim() ||
    input.query.length > tools[0].inputSchema.properties.query!.maxLength ||
    Object.keys(input).some(
      (k) => !["query", "limit", "trials", "candidate", "stale"].includes(k),
    ) ||
    (input.stale !== undefined &&
      (!Array.isArray(input.stale) ||
        input.stale.some((t: unknown) => typeof t !== "string")))
  )
    return bad();
  // The public endpoint always uses the analyst role.
  if (req.headers.get("accept") !== "application/x-ndjson")
    return Response.json(run(input));
  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: unknown) =>
        controller.enqueue(
          new TextEncoder().encode(JSON.stringify(value) + "\n"),
        );
      try {
        const result = run(input, (step) => send({ step }));
        send({ result });
      } catch {
        send({ error: "Execution failed" });
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
    },
  });
}
