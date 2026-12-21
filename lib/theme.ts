export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "academy-theme";

export const THEME_COLORS: Record<Theme, string> = {
  light: "#f5f4ef",
  dark: "#0a0e13",
};
