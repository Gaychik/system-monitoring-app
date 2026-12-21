"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { apiRequest } from "@/lib/client/api";
import { cn } from "@/lib/utils";

interface LogoutButtonProps {
  iconOnly?: boolean;
  className?: string;
}

export function LogoutButton({ iconOnly = false, className }: LogoutButtonProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const logout = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      toast({
        title: "Не удалось выйти",
        description: "Проверьте подключение и попробуйте ещё раз.",
        tone: "error",
      });
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void logout()}
      disabled={loading}
      aria-label="Выйти из аккаунта"
      title="Выйти"
      className={cn(
        iconOnly
          ? "icon-button"
          : "btn-ghost",
        !iconOnly && "h-10 px-3 text-[12px]",
        className,
      )}
    >
      {loading ? <Spinner size={16} /> : <Icon name="logout" size={16} />}
      {!iconOnly && "Выйти"}
    </button>
  );
}
