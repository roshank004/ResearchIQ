import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ResearchIQ — Evidence, clearly connected",
  description: "A focused research workspace for web and document-grounded answers with traceable sources.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
