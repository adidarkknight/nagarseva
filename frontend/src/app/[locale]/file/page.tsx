import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function FileComplaintPage() {
  const tNav = useTranslations("nav");
  const tPages = useTranslations("pages");
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>+ {tNav("file")}</CardTitle>
          <CardDescription>{tPages("fileDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="secondary">{tPages("fileBadge1")}</Badge>
          <Badge variant="resolved">{tPages("fileBadge2")}</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
