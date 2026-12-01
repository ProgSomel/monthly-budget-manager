import "./globals.css";
import { Inter, Space_Grotesk } from "next/font/google";
import { AuthProvider } from "@/lib/AuthContext";

// Replaces the old runtime <link> injection into document.head with
// next/font, which self-hosts and preloads these at build time.
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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
  title: "Budget Manager",
  description: "Track income, expenses, savings, investments, and losses month by month.",
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f5fa" },
    { media: "(prefers-color-scheme: dark)", color: "#080a12" },
  ],
};

// Runs before first paint so the saved (or system) theme is applied without
// a light-mode flash. Kept in sync with lib/theme.js.
const themeScript = `(function(){try{var t=localStorage.getItem('budget:theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
