"use client";

import { useParams } from "next/navigation";

import { ComplaintDetailView } from "@/components/complaints/ComplaintDetailView";

export default function ComplaintDetailPage() {
  const params = useParams<{ id: string }>();
  const rawId = typeof params?.id === "string" ? decodeURIComponent(params.id) : "";
  return <ComplaintDetailView idOrTicket={rawId} />;
}
