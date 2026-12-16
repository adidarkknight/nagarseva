"use client";

import { PublicProfileView } from "@/components/profile/PublicProfileView";

export default function UserPublicProfilePage({
  params,
}: {
  params: { locale: string; username: string };
}) {
  return <PublicProfileView username={params.username} />;
}
