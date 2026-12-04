import { Home } from "@/components/Home";
import pkg from "../../package.json";

export default function Page() {
  return <Home version={pkg.version} />;
}
