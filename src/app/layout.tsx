import { GeistSans } from "geist/font/sans";
import "./style.css";
export const metadata = { title: "ClientFlow CRM" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={GeistSans.className}>{children}</body>
    </html>
  );
}
