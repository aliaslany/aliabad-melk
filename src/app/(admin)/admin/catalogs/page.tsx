import { getDb } from "@/db";
import { getCatalogSnapshot } from "@/modules/catalog/service";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminCatalogsPage() {
  const snapshot = await getCatalogSnapshot(getDb());

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">مناطق جغرافیایی، انواع معامله و انواع ملک</h2>
        <p className="mt-1 text-sm text-ink-muted">
          داده‌های پایه سامانه برای شهرستان علی‌آباد کتول، روستاها و مناطق ییلاقی.
        </p>
      </div>

      <Card>
        <h3 className="text-base font-bold text-ink">مناطق ({snapshot.locations.length})</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {snapshot.locations.map((loc) => (
            <Badge key={loc.id} variant={loc.isActive ? "brand" : "neutral"}>
              {loc.nameFa}
            </Badge>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="text-base font-bold text-ink">انواع معامله ({snapshot.dealTypes.length})</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {snapshot.dealTypes.map((dt) => (
            <Badge key={dt.id} variant={dt.isActive ? "neutral" : "warning"}>
              {dt.nameFa}
            </Badge>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="text-base font-bold text-ink">انواع ملک ({snapshot.propertyTypes.length})</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {snapshot.propertyTypes.map((pt) => (
            <Badge key={pt.id} variant={pt.isActive ? "brand" : "danger"}>
              {pt.nameFa}
            </Badge>
          ))}
        </div>
      </Card>
    </div>
  );
}
