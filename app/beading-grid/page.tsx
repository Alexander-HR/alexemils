import type { Metadata } from "next";
import BeadingGrid from "./BeadingGrid";

export const metadata: Metadata = {
  title: "Beading Grid",
};

export default function BeadingGridPage() {
  return <BeadingGrid />;
}
