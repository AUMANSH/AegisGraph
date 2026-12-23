import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageTitle } from "@/components/shared";
import data from "@/data/gold.json";
import { replayNetwork } from "@/lib/risk";
import Replay from "./Replay";

export default function Page() {
  return (
    <>
      <PageTitle
        title="Delivery replay"
        desc="Apply observed delivery delays to a synthetic supplier network."
      >
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href="/workbench">
            <ArrowLeft size={15} /> Query console
          </Link>
          <Link className="btn primary" href="/workbench/shipments">
            Analyze your data
          </Link>
        </div>
      </PageTitle>
      <Replay network={replayNetwork(data)} />
    </>
  );
}
