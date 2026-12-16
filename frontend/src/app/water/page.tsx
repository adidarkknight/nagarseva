import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getShellMessages } from "@/lib/shell-strings";

export default function WaterPage() {
  const t = getShellMessages();
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>{t.nav.water}</CardTitle>
          <CardDescription>Tanker ordering, smart batching, live tracking & Water Crisis Index arrive in Phase 4.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="secondary">Order Tanker (T-022)</Badge>
          <Badge variant="danger">Crisis Index (T-025)</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
