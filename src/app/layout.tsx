import type { Metadata } from "next";
import "./globals.css";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "RVNB",
  description: "Recreational Vehicle Nationwide Booking",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" && (
          <div className="demo-banner" role="note" aria-label="Synthetic demonstration environment">
            RVNB DEMO {"\u2014"} Synthetic Data
          </div>
        )}
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
