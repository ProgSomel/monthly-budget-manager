import "./globals.css";
import { Inter, Space_Grotesk } from "next/font/google";
import { AuthProvider } from "@/lib/AuthContext";

// Replaces the old runtime <link> injection into document.head with
// next/font, which self-hosts and preloads these at build time.
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const metadata = {
  title: "Ledger — Monthly Budget Manager",
  description: "Track income, expenses, savings, investments, and losses month by month.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
