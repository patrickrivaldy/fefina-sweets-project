import "../assets/globals.css";
import { Plus_Jakarta_Sans } from "next/font/google";
import { CartProvider } from "@/store/CartContext";
import { RoleProvider } from "@/store/RoleContext";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata = {
  title: "Fefina Sweets — POS & Konsinyasi",
  description:
    "Kasir, produk, konsinyasi, keuangan, dan laporan untuk UMKM manisan buah kering.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body className={`${plusJakartaSans.className} antialiased`}>
        <CartProvider>
          <RoleProvider>{children}</RoleProvider>
        </CartProvider>
      </body>
    </html>
  );
}
