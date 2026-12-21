import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Welhire Test Labs — Sales",
  description: "Developer-first technical and workplace behavioural assessment engine for hiring teams and ATS/HRIS platforms.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
