import type { Metadata } from "next";
import { Moved } from "@/components/Moved";

export const metadata: Metadata = { title: "팟 리밋 POT! · Pot-Limit POT!" };

export default function Page() {
  return <Moved to="/games/plo/potLimit/" body="movedBodyPot" />;
}
