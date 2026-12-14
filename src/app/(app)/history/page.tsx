import type { Metadata } from "next";
import { HistoryGallery } from "./HistoryGallery";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return <HistoryGallery />;
}
