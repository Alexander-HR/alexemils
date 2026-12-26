import type { Metadata } from "next";
import BeadingGrid from "./BeadingGrid";

export const metadata: Metadata = {
  title: "Beading Grid Prototype",
};

export default function BeadingGridPage() {
  return <BeadingGrid />;
}
