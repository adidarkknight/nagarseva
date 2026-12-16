import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getShellMessages } from "@/lib/shell-strings";

export default function ProfilePage() {
  const t = getShellMessages();
  return (
    <div className="h-full overflow-hidden">
      <Card className="h-full overflow-hidden">
        <CardHeader>
          <CardTitle>{t.nav.profile}</CardTitle>
          <CardDescription>Auth, KYC verification, public @username profiles & gamification arrive in Phase 1 & 8.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="default">OTP + KYC (T-007/T-008)</Badge>
          <Badge variant="resolved">Badges & Streaks (T-040)</Badge>
        </CardContent>
      </Card>
    </div>
  );
}
