import type { Metadata } from "next";
import { Moved } from "@/components/Moved";
import { movedMetadata } from "@/lib/metadata";

export const metadata: Metadata = movedMetadata("팟 리밋 POT! · Pot-Limit POT!", "/games/plo/potLimit/");

export default function Page() {
  return <Moved to="/games/plo/potLimit/" body="movedBodyPot" />;
}
