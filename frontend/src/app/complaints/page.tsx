import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getShellMessages } from "@/lib/shell-strings";

export default function ComplaintsPage() {
  const t = getShellMessages();
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>{t.nav.complaints}</CardTitle>
          <CardDescription>Priority-sorted civic feed, +1 support & live timelines arrive in Phase 2.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="pending">Priority Engine (T-014)</Badge>
          <Badge variant="default">Duplicate Detection (T-015)</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
