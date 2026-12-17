import { cn } from "@/lib/utils";

interface AvatarProps {
  initials: string;
  size?: "sm" | "md" | "lg";
  tone?: "brand" | "admin" | "dark";
  className?: string;
}

export function Avatar({ initials, size = "md", tone = "brand", className }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-1 ring-line",
        size === "sm" && "size-8 text-[11px]",
        size === "md" && "size-10 text-[12px]",
        size === "lg" && "size-14 text-[16px]",
        tone === "brand" && "bg-[#1f3a5f]",
        tone === "admin" && "bg-[#151a21]",
        tone === "dark" && "bg-night",
        className,
      )}
    >
      {initials}
    </span>
  );
}
