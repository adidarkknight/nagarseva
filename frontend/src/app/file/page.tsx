import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getShellMessages } from "@/lib/shell-strings";

export default function FileComplaintPage() {
  const t = getShellMessages();
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>+ {t.nav.file}</CardTitle>
          <CardDescription>Multi-step complaint wizard with offline drafts & voice filing arrives in T-013.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="secondary">Voice + Photo Optional</Badge>
          <Badge variant="resolved">Offline Draft Sync</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
