import type { Metadata } from "next";
import { Suspense } from "react";
import { ProCheckout } from "./ProCheckout";

export const metadata: Metadata = { title: "Go Pro" };

export default function ProPage() {
  return (
    <Suspense>
      <ProCheckout />
    </Suspense>
  );
}
