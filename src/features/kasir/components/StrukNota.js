"use client";

import { formatRupiah, formatTanggal } from "@/utils/format";

export default function StrukNota({ data, id = "struk-area" }) {
  if (!data) return null;

  const {
    id_transaksi,
    tanggal,
    items = [],
    subtotal,
    biayaPlatform,
    tipePenjualan,
    diskon,
    total,
    metode,
    uang,
    kembalian,
    tampilkanPembayaran = true,
    statusTransaksi = "Selesai",
  } = data;

  const dibatalkan = statusTransaksi === "Dibatalkan";

  return (
    <div id={id} className="bg-white text-stone-900">
      <div className="mx-auto max-w-[300px] border border-dashed border-stone-300 p-4">
        <div className="text-center leading-tight">
          <p className="text-base font-extrabold tracking-tight">FEFINA SWEETS</p>
          <p className="mt-0.5 text-[11px] text-stone-500">Manisan Buah Kering</p>
          <p className="mt-2 break-all font-mono text-[11px] font-bold">{id_transaksi}</p>
          <p className="text-[11px] text-stone-500">
            {formatTanggal(tanggal, true)} · {tipePenjualan || "-"} · {metode || "-"}
          </p>
          {dibatalkan && (
            <p className="mt-2 border-y border-red-500 py-1 text-[11px] font-extrabold text-red-700">
              TRANSAKSI DIBATALKAN
            </p>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-stone-300" />

        <div className="space-y-2">
          {items.map((it, i) => (
            <div key={`${it.nama_produk}-${i}`} className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs print:flex-nowrap">
              <div className="min-w-0 flex-1">
                <p className="break-words font-bold">{it.nama_produk}</p>
                <p className="text-stone-500">
                  {it.qty} × {formatRupiah(it.harga_jual)}
                </p>
              </div>
              <p className="max-w-full break-words font-bold tabular-nums print:shrink-0">{formatRupiah(it.subtotal)}</p>
            </div>
          ))}
        </div>

        <div className="my-3 border-t border-dashed border-stone-300" />

        <dl className="space-y-1 text-xs tabular-nums">
          <div className="flex justify-between">
            <dt className="text-stone-500">Subtotal</dt>
            <dd className="font-semibold">{formatRupiah(subtotal)}</dd>
          </div>

          {biayaPlatform > 0 && (
            <div className="flex justify-between">
              <dt className="text-stone-500">Platform</dt>
              <dd className="font-semibold">{formatRupiah(biayaPlatform)}</dd>
            </div>
          )}

          {diskon > 0 && (
            <div className="flex justify-between">
              <dt className="text-stone-500">Diskon</dt>
              <dd className="font-semibold">−{formatRupiah(diskon)}</dd>
            </div>
          )}

          <div className="flex justify-between pt-1 text-sm font-extrabold">
            <dt>Total</dt>
            <dd>{formatRupiah(total)}</dd>
          </div>

          {tampilkanPembayaran && uang !== undefined && uang !== null && (
            <>
              <div className="flex justify-between">
                <dt className="text-stone-500">Bayar</dt>
                <dd>{formatRupiah(uang)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone-500">Kembali</dt>
                <dd>{formatRupiah(kembalian || 0)}</dd>
              </div>
            </>
          )}
        </dl>

        <div className="my-3 border-t border-dashed border-stone-300" />
        <p className="text-center text-[11px] text-stone-500">
          {dibatalkan ? "Nota ini telah dibatalkan." : "Terima kasih sudah berbelanja."}
        </p>
      </div>
    </div>
  );
}
