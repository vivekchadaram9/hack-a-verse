import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: { extend: { colors: { brand: "#1E296B", violet: "#6D5DFC", signal: "#10B981", stage: "#0B1020" }, fontFamily: { sans: ["Inter", "Arial", "sans-serif"], display: ["Plus Jakarta Sans", "Inter", "sans-serif"], mono: ["JetBrains Mono", "monospace"] } } },
  plugins: []
};
export default config;
