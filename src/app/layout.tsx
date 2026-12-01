import type { Metadata } from "next";
import localFont from "next/font/local";
import { FloatingLang } from "@/components/floating-lang";
import { OnlinePresence } from "@/components/online-presence";
import { LiveChat } from "@/components/live-chat";
import { SessionGuard } from "@/components/session-guard";
import { CursorFollower } from "@/components/cursor-follower";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n";
import { isLinuxDesktopUserAgent } from "@/lib/motion-compat";
import type { Lang } from "@/lib/types";

// Bundle licensed fonts with the app: production builds never fetch Google CSS/fonts.
const inter = localFont({ src: "../../public/fonts/Inter-Variable.ttf", weight: "100 900", variable: "--font-inter", display: "swap" });
const bookFont = localFont({
  src: [
    { path: "../../public/fonts/AbhayaLibre-Regular.ttf", weight: "400" },
    { path: "../../public/fonts/AbhayaLibre-Medium.ttf", weight: "500" },
    { path: "../../public/fonts/AbhayaLibre-SemiBold.ttf", weight: "600" },
    { path: "../../public/fonts/AbhayaLibre-Bold.ttf", weight: "700" },
    { path: "../../public/fonts/AbhayaLibre-ExtraBold.ttf", weight: "800" },
  ],
  variable: "--font-book", display: "swap",
});
const sinhala = localFont({ src: "../../public/fonts/NotoSansSinhala-Variable.ttf", weight: "100 900", variable: "--font-sinhala", display: "swap" });

export const metadata: Metadata = {
  title: "Panduwasnuwara MPCS",
  description:
    "Panduwasnuwara New Multi Purpose Co-Operative Society LTD — rural banking, consumer goods, product agencies and fuel supply under one roof. සී/ස පඬුවස්නුවර නව විවිධ සේවා සමූපකාර සමිතිය.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const cookieStore = await cookies();
  const raw = h.get("x-locale") ?? cookieStore.get("lang")?.value;
  const lang: Lang = raw === "si" ? "si" : "en"; // default = English
  const linuxDesktopMotion = isLinuxDesktopUserAgent(h.get("user-agent"));
  return (
    <html lang={lang} className={linuxDesktopMotion ? "motion-compat" : undefined}>
      <body className={`${inter.variable} ${sinhala.variable} ${bookFont.variable}`}>
        <LanguageProvider initialLang={lang}>
          {children}
          <FloatingLang />
          <OnlinePresence />
          <LiveChat />
          <SessionGuard />
          <CursorFollower />
        </LanguageProvider>
      </body>
    </html>
  );
}
