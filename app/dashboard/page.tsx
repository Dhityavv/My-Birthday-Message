import type { Metadata } from "next";
import { OwnerDashboardPage } from "@/components/OwnerDashboardPage";
import { ErrorBoundary } from "@/components/ErrorBoundary";

export const metadata: Metadata = {
  title: "Ruang Pemilik · Dhitya Chapter 18",
  description:
    "Dashboard khusus pemilik untuk mengelola riwayat kado, statistik akumulasi, dan studio lagu ulang tahun Dhitya.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardRoutePage() {
  return (
    <ErrorBoundary>
      <OwnerDashboardPage />
    </ErrorBoundary>
  );
}
