import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ProfilePage() {
  const tNav = useTranslations("nav");
  const tPages = useTranslations("pages");
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>{tNav("profile")}</CardTitle>
          <CardDescription>{tPages("profileDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="default">{tPages("profileBadge1")}</Badge>
          <Badge variant="resolved">{tPages("profileBadge2")}</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
