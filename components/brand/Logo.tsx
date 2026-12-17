import Link from "next/link";
import { cn } from "@/lib/utils";
import { PROJECT_NAME } from "@/lib/branding";

interface LogoProps {
  inverted?: boolean;
  compact?: boolean;
  href?: string | null;
  hideSubtitleOnMobile?: boolean;
  className?: string;
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("size-10 shrink-0", className)}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="9" fill="#1f3a5f" />
      <rect
        x="9"
        y="11"
        width="19"
        height="13"
        rx="2"
        fill="none"
        stroke="#f5f4ef"
        strokeWidth="2"
      />
      <path
        d="M15.5 29h7M19 24v5"
        fill="none"
        stroke="#f5f4ef"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M28 12h5M28 16h3" stroke="#f5f4ef" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({
  inverted = false,
  compact = false,
  href = "/",
  hideSubtitleOnMobile = false,
  className,
}: LogoProps) {
  const content = (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "font-display text-[16px] font-bold leading-none tracking-[-0.01em] sm:text-[18px]",
              inverted ? "text-white" : "text-ink",
            )}
          >
            {PROJECT_NAME}
          </span>
          <span
            className={cn(
              "mt-1 text-[9px] font-semibold uppercase tracking-[0.15em]",
              inverted ? "text-white/45" : "text-muted",
              hideSubtitleOnMobile && "hidden sm:block",
            )}
          >
            сервис неисправностей
          </span>
        </span>
      )}
    </span>
  );
  if (!href) return content;
  return (
    <Link href={href} aria-label={`${PROJECT_NAME} — на главную`} className="inline-flex">
      {content}
    </Link>
  );
}
