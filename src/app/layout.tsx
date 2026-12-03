import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/prefs";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const figures = JetBrains_Mono({ subsets: ["latin"], weight: "500", variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "Wolthers Trips",
  description: "Plan and share Wolthers coffee origin trips",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The class picks the colours before the first paint; no class means Auto (the device decides).
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const classes = [inter.variable, figures.variable, theme === "auto" ? null : theme].filter(Boolean).join(" ");
  return (
    <html lang="en" className={classes}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
