import ontology from "@/data/ontology.json";

export async function propose(query: string, secret: string) {
  const metrics = Object.entries(ontology.metrics).map(
    ([metric, { field, aggregate, aliases, groups }]) => ({
      metric,
      field,
      aggregate,
      aliases,
      groups,
    }),
  );
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + secret,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Plan a single read-only analytical query. Synthesize a JSON object with metric, dimension, aggregate and field using only these contracts. Use the first group by default. " +
            JSON.stringify(metrics),
        },
        { role: "user", content: query },
      ],
    }),
  });
  if (!response.ok)
    throw Error(
      "Live planner unavailable. Check your key or disable live mode.",
    );
  const candidate = JSON.parse(
    (await response.json()).choices[0].message.content,
  );
  if (!candidate || typeof candidate !== "object")
    throw Error("Invalid planner response");

  return candidate;
}
