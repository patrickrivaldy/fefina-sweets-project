"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCart } from "@/store/CartContext";
import { supabase } from "@/config/supabase";
import { formatRupiah, generateIdTransaksi } from "@/utils/format";
import { PEMBAYARAN_INFO } from "@/constants/app";
import RupiahInput from "@/components/ui/RupiahInput";
import StrukNota from "./StrukNota";
import {
  Minus,
  Plus,
  X,
  Pause,
  RotateCcw,
  Printer,
  Banknote,
  QrCode,
  Landmark,
  Receipt,
  ShoppingCart,
  ChevronUp,
} from "lucide-react";

const TIPE = [
  { value: "Langsung", label: "Toko" },
  { value: "GoFood", label: "GoFood +25%" },
  { value: "GrabFood", label: "Grab +25%" },
];

const METODE = [
  { value: "Tunai", icon: Banknote },
  { value: "QRIS", icon: QrCode },
  { value: "Transfer", icon: Landmark },
];

const HOLD_KEY = "fefina-holds";

function printWithTarget(target) {
  document.body.dataset.printTarget = target;
  const cleanup = () => {
    delete document.body.dataset.printTarget;
  };

  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
}

// Gambar QRIS toko (simpan file di public/qris.png). Kalau belum ada,
// tampil kotak petunjuk agar kasir tahu harus pasang gambar.
function QrisImage() {
  const [hilang, setHilang] = useState(false);
  if (hilang) {
    return (
      <div className="mx-auto mt-2 flex h-44 w-44 flex-col items-center justify-center gap-1 rounded-xl bg-white p-3 text-center ring-1 ring-dashed ring-slate-300">
        <QrCode size={28} className="text-slate-300" />
        <p className="text-[11px] font-bold text-slate-500">Belum ada gambar QRIS</p>
        <p className="text-[10px] leading-snug text-slate-400">Simpan file QRIS sebagai public/qris.png lalu refresh.</p>
      </div>
    );
  }
  return (
    <Image
      src={PEMBAYARAN_INFO.qrisImage}
      alt="QRIS Fefina Sweets"
      width={176}
      height={176}
      onError={() => setHilang(true)}
      className="mx-auto mt-2 h-44 w-44 rounded-xl bg-white object-contain p-2 ring-1 ring-slate-200"
    />
  );
}

export default function CartPanel({ onPaid }) {
  const { cartItems, addToCart, removeFromCart, updateQuantity, clearCart, totalPrice } =
    useCart();
  const [tipe, setTipe] = useState("Langsung");
  const [metode, setMetode] = useState("Tunai");
  const [diskon, setDiskon] = useState("");
  const [uang, setUang] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [struk, setStruk] = useState(null);
  const [holds, setHolds] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem(HOLD_KEY) || "[]");
    } catch {
      return [];
    }
  });
  const [showHolds, setShowHolds] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Ref dikunci secara sinkron agar klik cepat tidak mengirim dua pembayaran
  // sebelum React sempat merender ulang tombol dalam keadaan disabled.
  const paymentLockRef = useRef(false);
  // ID dan fingerprint dipertahankan saat hasil request belum dapat dipastikan.
  const pendingPaymentRef = useRef(null);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileOpen]);

  const persistHolds = (h) => {
    setHolds(h);
    localStorage.setItem(HOLD_KEY, JSON.stringify(h));
  };

  const feeRate = tipe === "Langsung" ? 0 : 0.25;
  const diskonNum = Math.max(0, Number(diskon) || 0);
  const platform = Math.round(totalPrice * feeRate);
  const total = Math.max(0, totalPrice + platform - diskonNum);
  const uangNum = Number(uang) || 0;
  const tunai = metode === "Tunai";
  const cukup = !tunai || uangNum >= total;
  const kembali = tunai ? Math.max(0, uangNum - total) : 0;
  const count = useMemo(
    () => cartItems.reduce((s, i) => s + i.qty, 0),
    [cartItems]
  );

  const hold = () => {
    if (!cartItems.length || busy) return;
    persistHolds([
      ...holds,
      { id: Date.now(), at: new Date().toISOString(), items: cartItems },
    ]);
    clearCart();
    setUang("");
    setDiskon("");
    setMobileOpen(false);
  };

  const restoreHold = (h) => {
    clearCart();
    // kembalikan item satu per satu (addToCart menambah qty bila sudah ada)
    setTimeout(() => {
      h.items.forEach((it) => {
        for (let i = 0; i < it.qty; i++) addToCart(it);
      });
    }, 0);
    persistHolds(holds.filter((x) => x.id !== h.id));
    setShowHolds(false);
    setMobileOpen(false);
  };

  const bayar = async () => {
    if (!cartItems.length || paymentLockRef.current) return;

    paymentLockRef.current = true;
    setBusy(true);
    setError("");

    const snapshot = cartItems.map((item) => ({
      id_produk: item.id_produk,
      nama_produk: item.nama_produk,
      harga_jual: Number(item.harga_jual) || 0,
      qty: Number(item.qty) || 0,
    }));

    const ids = snapshot.map((item) => item.id_produk);
    const fingerprint = JSON.stringify({
      items: [...snapshot]
        .map(({ id_produk, qty }) => ({ id_produk, qty }))
        .sort((a, b) => String(a.id_produk).localeCompare(String(b.id_produk))),
      metode,
      tipe,
      diskon: diskonNum,
    });

    try {
      // Selalu cek stok dan harga terbaru sebelum membuat nota.
      const { data: fresh, error: stockError } = await supabase
        .from("produk")
        .select("id_produk, stok, nama_produk, harga_jual, is_deleted")
        .in("id_produk", ids);

      if (stockError) throw new Error("Gagal memeriksa stok dan harga terbaru: " + stockError.message);

      const freshById = new Map((fresh || []).map((product) => [product.id_produk, product]));
      for (const item of snapshot) {
        const product = freshById.get(item.id_produk);

        if (!product || product.is_deleted) {
          throw new Error(`${item.nama_produk} sudah tidak tersedia. Hapus produk tersebut dari keranjang.`);
        }

        const stockNow = Number(product.stok) || 0;
        const priceNow = Number(product.harga_jual) || 0;

        if (stockNow < item.qty) {
          throw new Error(`${product.nama_produk} tersisa ${stockNow}, sedangkan keranjang meminta ${item.qty}.`);
        }

        // Trigger database menyimpan harga terbaru. Tolak checkout jika harga di
        // keranjang berbeda agar total nota tidak berbeda dari detail penjualan.
        if (priceNow !== item.harga_jual) {
          throw new Error(
            `Harga ${product.nama_produk} berubah dari ${formatRupiah(item.harga_jual)} menjadi ${formatRupiah(priceNow)}. Perbarui keranjang sebelum melanjutkan.`
          );
        }
      }

      const freshSubtotal = snapshot.reduce(
        (sum, item) => sum + item.harga_jual * item.qty,
        0
      );
      const freshPlatform = Math.round(freshSubtotal * feeRate);
      const freshTotal = Math.max(0, freshSubtotal + freshPlatform - diskonNum);

      if (diskonNum > freshSubtotal + freshPlatform) {
        throw new Error("Diskon tidak boleh melebihi subtotal dan biaya platform.");
      }

      const freshCash = Number(uang) || 0;
      if (tunai && freshCash < freshTotal) {
        throw new Error(`Uang kurang ${formatRupiah(freshTotal - freshCash)}.`);
      }

      // Jika request sebelumnya sempat terputus, gunakan ID yang sama.
      // Keranjang/metode/diskon harus sama agar satu ID tidak dipakai untuk nota lain.
      let pending = pendingPaymentRef.current;
      if (pending && pending.fingerprint !== fingerprint) {
        throw new Error(
          "Ada pembayaran sebelumnya yang belum dapat dipastikan. Kembalikan keranjang ke pesanan sebelumnya dan coba verifikasi lagi; jangan membuat transaksi baru."
        );
      }
      if (!pending) {
        pending = {
          id_transaksi: generateIdTransaksi(),
          fingerprint,
        };
        pendingPaymentRef.current = pending;
      }

      const id_transaksi = pending.id_transaksi;
      const metodePembayaran = `${metode} (${tipe})`;
      const expectedDetails = snapshot
        .map((item) => ({ id_produk: item.id_produk, jumlah_beli: item.qty }))
        .sort((a, b) => String(a.id_produk).localeCompare(String(b.id_produk)));

      const isSameDetails = (rows) => {
        const actual = (rows || [])
          .map((row) => ({
            id_produk: row.id_produk,
            jumlah_beli: Number(row.jumlah_beli),
          }))
          .sort((a, b) => String(a.id_produk).localeCompare(String(b.id_produk)));

        return (
          actual.length === expectedDetails.length &&
          actual.every(
            (row, index) =>
              row.id_produk === expectedDetails[index].id_produk &&
              row.jumlah_beli === expectedDetails[index].jumlah_beli
          )
        );
      };

      // Periksa apakah header sudah tersimpan pada percobaan sebelumnya.
      let { data: header, error: headerCheckError } = await supabase
        .from("transaksi_penjualan")
        .select("id_transaksi, total_pembayaran, diskon, metode_pembayaran")
        .eq("id_transaksi", id_transaksi)
        .maybeSingle();

      if (headerCheckError) {
        throw new Error("Status nota belum dapat dipastikan. Jangan ulangi pembayaran dengan ID baru. Coba lagi untuk memeriksa transaksi.");
      }

      if (header) {
        const headerCocok =
          Number(header.total_pembayaran) === freshTotal &&
          Number(header.diskon) === diskonNum &&
          header.metode_pembayaran === metodePembayaran;

        if (!headerCocok) {
          throw new Error("ID transaksi sudah digunakan untuk data pembayaran berbeda. Hentikan proses dan hubungi Owner.");
        }
      } else {
        const { error: insertHeaderError } = await supabase
          .from("transaksi_penjualan")
          .insert([{
            id_transaksi,
            total_pembayaran: freshTotal,
            diskon: diskonNum,
            metode_pembayaran: metodePembayaran,
          }]);

        if (insertHeaderError) {
          // Jika server sempat menyimpan header tetapi respons gagal diterima,
          // verifikasi dengan ID yang sama sebelum memutuskan untuk mengulang.
          const verifyHeader = await supabase
            .from("transaksi_penjualan")
            .select("id_transaksi, total_pembayaran, diskon, metode_pembayaran")
            .eq("id_transaksi", id_transaksi)
            .maybeSingle();

          if (verifyHeader.error) {
            throw new Error("Respons penyimpanan nota tidak dapat dipastikan. Jangan membuat transaksi baru; coba lagi untuk memverifikasi nota yang sama.");
          }

          if (!verifyHeader.data) {
            pendingPaymentRef.current = null;
            throw new Error("Gagal menyimpan nota: " + insertHeaderError.message);
          }

          header = verifyHeader.data;
          const headerCocok =
            Number(header.total_pembayaran) === freshTotal &&
            Number(header.diskon) === diskonNum &&
            header.metode_pembayaran === metodePembayaran;

          if (!headerCocok) {
            throw new Error("ID transaksi sudah digunakan untuk data pembayaran berbeda. Hentikan proses dan hubungi Owner.");
          }
        }
      }

      // Jika detail sudah ada, jangan insert ulang karena trigger detail akan
      // memotong stok. Ini mencegah pemotongan stok dua kali setelah timeout.
      const { data: existingDetails, error: detailCheckError } = await supabase
        .from("detail_transaksi")
        .select("id_produk, jumlah_beli")
        .eq("id_transaksi", id_transaksi);

      if (detailCheckError) {
        throw new Error("Nota tersimpan, tetapi detail belum dapat diverifikasi. Jangan buat transaksi baru; coba lagi untuk melanjutkan nota yang sama.");
      }

      if (existingDetails?.length && !isSameDetails(existingDetails)) {
        throw new Error("Detail pada nota ini berbeda dari keranjang. Proses dihentikan agar stok tidak terpotong dua kali. Hubungi Owner.");
      }

      if (!existingDetails?.length) {
        const details = snapshot.map((item) => ({
          id_transaksi,
          id_produk: item.id_produk,
          jumlah_beli: item.qty,
        }));

        const { error: insertDetailError } = await supabase
          .from("detail_transaksi")
          .insert(details);

        if (insertDetailError) {
          // Cek ulang karena request bisa berhasil di server meski respons
          // jaringan yang diterima browser gagal.
          const verifyDetails = await supabase
            .from("detail_transaksi")
            .select("id_produk, jumlah_beli")
            .eq("id_transaksi", id_transaksi);

          if (verifyDetails.error) {
            throw new Error("Status detail transaksi belum dapat dipastikan. Jangan buat transaksi baru; coba verifikasi lagi dengan keranjang yang sama.");
          }

          if (!isSameDetails(verifyDetails.data)) {
            // Hanya hapus header bila query memastikan tidak ada detail yang
            // tersimpan. Jika penghapusan gagal, pertahankan ID untuk retry.
            if (!verifyDetails.data?.length) {
              const { error: cleanupError } = await supabase
                .from("transaksi_penjualan")
                .delete()
                .eq("id_transaksi", id_transaksi);

              if (!cleanupError) pendingPaymentRef.current = null;
            }
            throw new Error("Gagal menyimpan rincian transaksi: " + insertDetailError.message);
          }
        }
      }

      setStruk({
        id_transaksi,
        tanggal: new Date().toISOString(),
        items: snapshot.map((item) => ({
          nama_produk: item.nama_produk,
          qty: item.qty,
          harga_jual: item.harga_jual,
          subtotal: item.harga_jual * item.qty,
        })),
        subtotal: freshSubtotal,
        biayaPlatform: freshPlatform,
        tipePenjualan: tipe,
        diskon: diskonNum,
        total: freshTotal,
        metode,
        uang: tunai ? freshCash : freshTotal,
        kembalian: tunai ? Math.max(0, freshCash - freshTotal) : 0,
      });

      pendingPaymentRef.current = null;
      clearCart();
      setUang("");
      setDiskon("");
      if (window.matchMedia("(max-width: 1279px)").matches) {
        setMobileOpen(true);
      }
      if (onPaid) onPaid();
    } catch (e) {
      const msg = e?.message || "Pembayaran gagal.";
      setError(msg);
      if (/stok|tersisa|tidak tersedia|harga .* berubah/i.test(msg) && onPaid) onPaid();
    } finally {
      paymentLockRef.current = false;
      setBusy(false);
    }
  };

  const receiptPanel = struk ? (
      <div className="w-full min-w-0 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70 sm:p-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
          Pembayaran berhasil
        </p>
        <p className="tnum mt-1 font-mono text-xs font-bold">{struk.id_transaksi}</p>
        <p className="tnum mt-1 break-words text-2xl font-bold text-emerald-700 sm:text-3xl">
          {formatRupiah(struk.total)}
        </p>
        {struk.kembalian > 0 && (
          <p className="tnum mt-1 text-sm font-bold text-slate-700">
            Kembali {formatRupiah(struk.kembalian)}
          </p>
        )}
        <div className="mt-3">
           <StrukNota data={struk} id="struk-preview" />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => printWithTarget("receipt")}
            className="flex h-12 items-center justify-center gap-2 rounded-lg bg-white text-sm font-bold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
          >
            <Printer size={16} /> Cetak Struk
          </button>
          <button
            type="button"
            onClick={() => { setStruk(null); setMobileOpen(false); }}
            className="h-12 rounded-lg bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800"
          >
            Selesai — Transaksi Baru
          </button>
        </div>
      </div>
  ) : null;

  const cartPanel = (
    <div className="w-full min-w-0 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70 sm:p-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
        Pesanan Aktif
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-0">
        <h2 className="text-xl font-bold tracking-tight">Keranjang Kasir</h2>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setShowHolds(!showHolds)}
            className="flex min-h-10 items-center gap-1.5 rounded-lg bg-[#eff4ff] px-3 text-xs font-bold text-slate-600 hover:bg-slate-200"
            title="Tahan / ambil pesanan"
          >
            <Pause size={13} /> Hold{holds.length > 0 && ` (${holds.length})`}
          </button>
          <button
            type="button"
            onClick={() => {
              if (cartItems.length && window.confirm("Reset keranjang?")) {
                clearCart();
                setUang("");
                setDiskon("");
              }
            }}
            className="flex min-h-10 items-center gap-1.5 rounded-lg bg-red-50 px-3 text-xs font-bold text-red-600 hover:bg-red-100"
          >
            <RotateCcw size={13} /> Reset
          </button>
        </div>
      </div>

      {showHolds && (
        <div className="mt-2 rounded-lg bg-slate-50 p-2.5">
          {holds.length === 0 ? (
            <p className="px-1 py-1 text-xs text-slate-500">
              Belum ada pesanan ditahan.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {holds.map((h) => (
                <li
                  key={h.id}
                  className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-xs ring-1 ring-slate-200"
                >
                  <span className="flex-1 font-semibold">
                    {new Date(h.at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                    {" · "}
                    {h.items.reduce((s, i) => s + i.qty, 0)} item
                  </span>
                  <button
                    type="button"
                    onClick={() => restoreHold(h)}
                    className="min-h-10 rounded-md bg-emerald-700 px-3 py-2 font-bold text-white"
                  >
                    Ambil
                  </button>
                  <button
                    type="button"
                    onClick={() => persistHolds(holds.filter((x) => x.id !== h.id))}
                    className="flex h-10 w-10 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label="Hapus hold"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="nice-scroll mt-3 max-h-[min(34dvh,300px)] space-y-2 overflow-y-auto overscroll-contain xl:max-h-[300px]">
        {cartItems.length === 0 ? (
          <div className="rounded-lg bg-[#eff4ff] p-5 text-center">
            <Receipt size={22} className="mx-auto text-slate-300" />
            <p className="mt-2 text-[13px] font-bold text-slate-600">
              Keranjang kosong
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Klik tombol + pada produk untuk menambah.
            </p>
          </div>
        ) : (
          cartItems.map((it) => {
            const sub = it.harga_jual * it.qty;
            const max = it.qty >= it.stok;
            return (
              <div key={it.id_produk} className="min-w-0 rounded-lg bg-[#eff4ff] p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 truncate text-[13px] font-bold">
                    {it.nama_produk}
                  </p>
                  <button
                    type="button"
                    onClick={() => removeFromCart(it.id_produk)}
                    aria-label="Hapus"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <X size={17} />
                  </button>
                </div>
                <p className="tnum mt-0.5 text-xs text-slate-500">
                  Rp {it.harga_jual.toLocaleString("id-ID")} /pcs
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-0">
                  <span className="flex min-h-11 items-center gap-1 rounded-lg bg-white px-1.5 py-1 ring-1 ring-slate-200">
                    <button
                      type="button"
                      aria-label="Kurangi"
                      disabled={it.qty <= 1}
                      onClick={() => updateQuantity(it.id_produk, it.qty - 1)}
                      className="flex h-10 w-10 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-30"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="tnum w-7 text-center text-[13px] font-bold">
                      {it.qty}
                    </span>
                    <button
                      type="button"
                      aria-label="Tambah"
                      disabled={max}
                      title={max ? `Mentok (${it.stok})` : "Tambah"}
                      onClick={() => updateQuantity(it.id_produk, it.qty + 1)}
                      className="flex h-10 w-10 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-30"
                    >
                      <Plus size={13} />
                    </button>
                  </span>
                  <span className="tnum min-w-0 max-w-full break-words text-right text-sm font-bold">
                    Rp{sub.toLocaleString("id-ID")}
                  </span>
                </div>
              </div>
            );
          }))}
      </div>

      <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
        <div className="flex flex-wrap justify-between gap-x-2">
          <span className="text-slate-500">Subtotal ({count} Item)</span>
          <span className="tnum font-bold">{formatRupiah(totalPrice)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-500">Diskon Promosi</span>
          <span className="flex items-center gap-1">
            <span className="text-xs font-bold text-slate-400">Rp</span>
            <RupiahInput
              value={diskon}
              onChange={setDiskon}
              placeholder="0"
              className="tnum h-10 w-28 rounded-lg bg-[#eff4ff] px-2.5 text-right text-base font-bold outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-600/25"
            />
          </span>
        </div>
        {platform > 0 && (
          <div className="flex flex-wrap justify-between gap-x-2 text-xs text-slate-500">
            <span>Biaya {tipe} 25%</span>
            <span className="tnum font-bold">{formatRupiah(platform)}</span>
          </div>
        )}
      </div>

      <div className="mt-2.5 rounded-xl bg-emerald-50/70 p-3.5 ring-1 ring-emerald-100">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 sm:flex-nowrap">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Pembayaran
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Sudah termasuk {tipe === "Langsung" ? "tanpa biaya platform" : "biaya platform 25%"}
            </p>
          </div>
          <p className="tnum min-w-0 max-w-full break-words text-right text-[clamp(1.2rem,5vw,2rem)] font-bold leading-tight tracking-tight text-emerald-700">
            {formatRupiah(total).replace("Rp", "Rp ")}
          </p>
        </div>
      </div>

      <p className="mb-2 mt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
        Pilih Metode Pembayaran
      </p>
      <div className="grid grid-cols-3 gap-2">
        {METODE.map((m) => {
          const Icon = m.icon;
          const activeM = metode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              onClick={() => setMetode(m.value)}
              className={`flex h-[68px] flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold transition ${
                activeM
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-[#eff4ff] text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Icon size={19} />
              {m.value}
            </button>
          );
        })}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {TIPE.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTipe(t.value)}
              className={`min-h-11 rounded-lg px-1.5 text-[11px] font-bold transition ${
                tipe === t.value
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tunai && (
        <>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-[13px] text-slate-500">Uang Diterima</p>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setUang(String(Math.ceil(total / 50000) * 50000))}
                className="min-h-10 rounded-md bg-[#eff4ff] px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
              >
                Pas Rp {Math.ceil(total / 50000) * 50000 > 0 ? `${Math.ceil(total / 1000)}rb` : ""}
              </button>
              <button
                type="button"
                onClick={() => setUang(String(total))}
                className="min-h-10 rounded-md bg-[#eff4ff] px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
              >
                Uang Pas
              </button>
            </div>
          </div>
          <div className="mt-1.5 flex min-h-12 items-center gap-2 rounded-lg bg-[#eff4ff] px-3.5 py-3">
            <span className="text-sm font-bold text-slate-500">Rp</span>
            <RupiahInput
              value={uang}
              onChange={setUang}
              placeholder="150.000"
              className="tnum w-full bg-transparent text-xl font-bold outline-none placeholder:text-slate-300"
            />
          </div>
          <div className="mt-2 flex items-center justify-between rounded-lg bg-amber-50/60 px-3.5 py-2.5 ring-1 ring-amber-100">
            <span className="text-[13px] text-slate-500">Uang Kembalian</span>
            <span className={`tnum text-lg font-bold ${cukup && uang !== "" ? "text-emerald-700" : "text-slate-400"}`}>
              {uang === "" ? formatRupiah(0) : formatRupiah(kembali)}
            </span>
          </div>
          {uang !== "" && !cukup && (
            <p className="mt-1.5 text-xs font-bold text-red-600">
              Kurang {formatRupiah(total - uangNum)}
            </p>
          )}
        </>
      )}

      {!tunai && (
        <div className="mt-3 rounded-xl bg-emerald-50/70 p-4 text-center ring-1 ring-emerald-100">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {metode === "QRIS" ? "Scan QRIS berikut" : `Transfer ke ${PEMBAYARAN_INFO.bankNama}`}
          </p>
          {metode === "QRIS" ? (
            <>
              <QrisImage />
              <p className="mt-1.5 text-xs font-bold">{PEMBAYARAN_INFO.qrisNama}</p>
            </>
          ) : (
            <div className="mt-2 rounded-lg bg-white px-3 py-2.5 ring-1 ring-slate-200">
              <p className="tnum text-xl font-bold tracking-wider">{PEMBAYARAN_INFO.bankNorek}</p>
              <p className="mt-0.5 text-xs text-slate-500">a.n. {PEMBAYARAN_INFO.bankPemilik} • {PEMBAYARAN_INFO.bankNama}</p>
            </div>
          )}
          <p className="tnum mt-2 text-lg font-bold text-emerald-700">{formatRupiah(total)}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Tunjukkan bukti bayar ke kasir, lalu selesaikan pembayaran.</p>
        </div>
      )}

      {error && (
        <p className="mt-2 rounded-lg bg-red-50 p-2.5 text-xs font-bold text-red-600">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={bayar}
        disabled={!cartItems.length || !cukup || busy}
        className="mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400"
      >
        <Printer size={17} />
        {busy ? "Memproses…" : "Selesaikan Pembayaran"}
      </button>
      <button
        type="button"
        onClick={hold}
        disabled={!cartItems.length || busy}
        title="Tahan keranjang ini (misal pelanggan ke ATM dulu), ambil lagi lewat tombol Hold di atas"
        className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#eff4ff] text-[13px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
      >
        Simpan Pesanan / Hold Bill
      </button>
      <p className="mt-1.5 text-center text-[11px] text-slate-400">Hold = tahan pesanan belum bayar, bisa dilanjut nanti.</p>
    </div>
  );

  return (
    <>
      <div className="hidden min-w-0 xl:block">{struk ? receiptPanel : cartPanel}</div>

      <div className="xl:hidden">
        {!mobileOpen && (struk || cartItems.length > 0 || holds.length > 0) && (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pt-2 shadow-[0_-8px_30px_rgba(15,23,42,0.10)] backdrop-blur-xl pb-[max(env(safe-area-inset-bottom),0.5rem)]">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={struk ? "Lihat struk transaksi" : "Buka keranjang kasir"}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-emerald-700 px-4 py-2.5 text-left text-white shadow-sm active:bg-emerald-800"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ShoppingCart size={20} className="shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-emerald-100">
                    {struk ? "Pembayaran berhasil" : cartItems.length ? `Keranjang aktif · ${count} item` : `Pesanan ditahan · ${holds.length}`}
                  </span>
                  <span className="block truncate text-sm font-bold">
                    {struk ? "Lihat struk transaksi" : cartItems.length ? formatRupiah(total) : "Buka keranjang"}
                  </span>
                </span>
              </span>
              <ChevronUp size={20} className="shrink-0" />
            </button>
          </div>
        )}

        {mobileOpen && (
          <div className="fixed inset-0 z-[70] xl:hidden">
            <button
              type="button"
              aria-label="Tutup keranjang"
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            />
            <section
              role="dialog"
              aria-modal="true"
              aria-label={struk ? "Struk pembayaran" : "Keranjang kasir"}
              className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-slate-50 px-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-2 shadow-2xl"
            >
              <div className="sticky top-0 z-10 mb-2 flex items-center justify-between bg-slate-50/95 pb-2 pt-1 backdrop-blur">
                <span className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Tutup keranjang"
                  className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-600 shadow-sm ring-1 ring-slate-200"
                >
                  <X size={18} />
                </button>
              </div>
              {struk ? receiptPanel : cartPanel}
            </section>
          </div>
        )}
      </div>

      {struk && (
        <div id="struk-print-source" aria-hidden="true">
          <StrukNota data={struk} />
        </div>
      )}
    </>
  );
}
