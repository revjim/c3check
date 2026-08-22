import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Required before any page can name a URL relatively, which the shared-code
  // route does for its canonical and its Open Graph tags. Without it Next drops
  // them and a posted link unfurls with no address of its own.
  metadataBase: new URL(SITE_URL),
  title: {
    default: "c3check, Canadian citizenship by descent, generation by generation",
    template: "%s, c3check",
  },
  description:
    "Work out which paragraph of section 3 of the Citizenship Act applies to each generation of a family line under the Bill C-3 rules. Free, educational, and processed entirely in your browser.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
        <SiteAnalytics />
      </body>
    </html>
  );
}
