import Inspector from "./Inspector";
import gold from "@/data/gold.json";
import ontology from "@/data/ontology.json";

export default function Lakehouse() {
  const safe: Record<string, Record<string, unknown>[]> = structuredClone(gold);
  for (const rule of ontology.policy.roles.analyst.denied) {
    const [table, field] = rule.split(".");
    for (const row of safe[table]) row[field] = "Restricted";
  }
  return <Inspector gold={safe} />;
}
