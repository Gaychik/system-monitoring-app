import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <Icon name="spinner" size={size} className={cn("shrink-0", className)} />;
}
