import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type BadgeVariant = "brand" | "neutral" | "warning" | "danger";

export function Badge({
  variant = "neutral",
  className,
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        variant === "brand" && "bg-brand-soft text-brand-ink",
        variant === "neutral" && "bg-surface-muted text-ink-muted",
        variant === "warning" && "bg-warning-soft text-warning",
        variant === "danger" && "bg-danger-soft text-danger",
        className
      )}
    >
      {children}
    </span>
  );
}
