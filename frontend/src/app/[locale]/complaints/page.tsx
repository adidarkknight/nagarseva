import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ComplaintsPage() {
  const tNav = useTranslations("nav");
  const tPages = useTranslations("pages");
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>{tNav("complaints")}</CardTitle>
          <CardDescription>{tPages("complaintsDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="pending">{tPages("complaintsBadge1")}</Badge>
          <Badge variant="default">{tPages("complaintsBadge2")}</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
