"use client";

import * as React from "react";
import { App, ConfigProvider, theme } from "antd";
import type { ThemeConfig } from "antd";
import { useTheme } from "next-themes";

// antd derives shades from these, so they must be literal colours. Keep in sync with src/app/globals.css.
const sharedTokens: ThemeConfig["token"] = {
  colorPrimary: "#10b981", // --primary
  colorLink: "#10b981",
  borderRadius: 10, // --radius (0.625rem)
  fontFamily: "var(--font-jost), -apple-system, system-ui, sans-serif",
};

const appThemes: Record<"light" | "dark", ThemeConfig> = {
  light: {
    algorithm: theme.defaultAlgorithm,
    token: {
      ...sharedTokens,
      colorBgContainer: "#ffffff", // --card
      colorBorder: "#e5e7eb", // --border
      colorBorderSecondary: "#e5e7eb",
      colorText: "#111827", // --foreground
      colorTextSecondary: "#6b7280", // --muted-foreground
    },
  },
  dark: {
    algorithm: theme.darkAlgorithm,
    token: {
      ...sharedTokens,
      colorBgContainer: "#111827", // --card
      colorBgElevated: "#1f2937",
      colorBorder: "#374151", // --border
      colorBorderSecondary: "#374151",
      colorText: "#ffffff", // --foreground
      colorTextSecondary: "#9ca3af", // --muted-foreground
    },
  },
};

/** The app's single antd ConfigProvider, following next-themes' resolved light/dark mode. */
export function AntdThemeProvider({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  // resolvedTheme is unknown during SSR; render light until mounted so server and client markup match.
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const mode = mounted && resolvedTheme === "dark" ? "dark" : "light";

  return (
    <ConfigProvider theme={appThemes[mode]}>
      <App>{children}</App>
    </ConfigProvider>
  );
}
