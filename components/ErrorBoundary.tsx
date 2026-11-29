"use client";

import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Terjadi kendala saat memuat halaman.",
    };
  }

  componentDidCatch(error: Error) {
    console.error("Birthday App Boundary:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF7F0] p-6 text-[#2F2A25]">
          <div className="pastel-panel max-w-md rounded-3xl p-8 text-center">
            <h1 className="font-editorial text-3xl font-semibold">
              Ada Sedikit Kendala
            </h1>
            <p className="mt-2 text-sm text-[#6C655D]">
              Halaman mengalami gangguan singkat. Silakan muat ulang untuk
              melanjutkan perayaan ulang tahun Dhitya.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-full bg-[#668561] px-5 py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] transition-colors"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
