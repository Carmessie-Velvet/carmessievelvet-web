import type { Metadata } from "next";

// The token in the URL is the buyer's only credential: never index the page.
export const metadata: Metadata = {
  title: "Tu apartado",
  robots: { index: false, follow: false },
};

export default function ApartadoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
