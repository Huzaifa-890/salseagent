import "./globals.css";
import { Hanken_Grotesk } from "next/font/google";
export const metadata = { title: "IT Reliable - Sales Agent" };

// One considered workhorse face carries both display and body duty - precise, legible,
// built for the numbers and tables this console actually runs on.
const display = Hanken_Grotesk({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-display" });
const body = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body" });

const THEME_INIT = `
(function () {
  try {
    var t = localStorage.getItem("theme");
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
  } catch (e) {}
})();
`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT }} /></head>
      <body>{children}</body>
    </html>
  );
}
