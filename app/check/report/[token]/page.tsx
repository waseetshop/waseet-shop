import type { Metadata } from "next";
import ReportClient from "./report-client";

export const metadata: Metadata = {
  title: "تقرير Waseet Check — وسيط شوب",
  robots: { index: false, follow: false, nocache: true },
};

export default async function ReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ReportClient token={token} />;
}
