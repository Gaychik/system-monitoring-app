import { Icon } from "@/components/ui/Icon";
import type { Provider } from "@/lib/types";

interface ProviderMarkProps {
  provider: Provider;
  size?: number;
  className?: string;
}

/** Знак мессенджера для кнопок входа и профиля. */
export function ProviderMark({ provider, size = 40, className }: ProviderMarkProps) {
  if (provider === "telegram") {
    return (
      <span
        aria-hidden="true"
        className={className}
        style={{
          display: "inline-flex",
          width: size,
          height: size,
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 6,
          background: "#229ed9",
          color: "#ffffff",
        }}
      >
        <Icon name="telegram" size={Math.round(size * 0.52)} />
      </span>
    );
  }

  return (
    // Логотип Max — растровый файл из public/brand.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/max-logo.png"
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={className}
      style={{ width: size, height: size, flexShrink: 0, objectFit: "contain" }}
    />
  );
}
