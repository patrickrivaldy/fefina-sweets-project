"use client";

import { useState } from "react";

export default function AddResellerModal({
  isOpen,
  onClose,
  onSubmit,
  submitting,
}) {
  const [form, setForm] = useState({
    nama_toko: "",
    nama_pemilik: "",
    no_whatsapp: "",
    alamat: "",
  });

  const [formError, setFormError] = useState("");

  if (!isOpen) {
    return null;
  }

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));

    setFormError("");
  };

  const handleClose = () => {
    if (submitting) {
      return;
    }

    setForm({
      nama_toko: "",
      nama_pemilik: "",
      no_whatsapp: "",
      alamat: "",
    });

    setFormError("");
    onClose();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setFormError("");

    if (!form.nama_toko.trim()) {
      setFormError("Nama toko wajib diisi.");
      return;
    }

    if (!form.nama_pemilik.trim()) {
      setFormError("Nama pemilik wajib diisi.");
      return;
    }

    if (!form.no_whatsapp.trim()) {
      setFormError("Nomor WhatsApp wajib diisi.");
      return;
    }

    if (!form.alamat.trim()) {
      setFormError("Alamat wajib diisi.");
      return;
    }

    try {
      await onSubmit({
        nama_toko: form.nama_toko.trim(),
        nama_pemilik: form.nama_pemilik.trim(),
        no_whatsapp: form.no_whatsapp.trim(),
        alamat: form.alamat.trim(),
        is_deleted: false,
      });

      setForm({
        nama_toko: "",
        nama_pemilik: "",
        no_whatsapp: "",
        alamat: "",
      });

      setFormError("");
    } catch (error) {
      console.error(
        "Gagal menambahkan reseller:",
        error
      );

      setFormError(
        error.message ||
          "Reseller gagal ditambahkan."
      );
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Tambah Reseller
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Tambahkan data reseller atau agen konsinyasi.
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-lg px-3 py-2 text-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Tutup"
          >
            ×
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <div className="space-y-5 px-6 py-6">
            {formError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                <p className="text-sm text-red-600">
                  {formError}
                </p>
              </div>
            )}

            {/* Nama Toko */}
            <div>
              <label
                htmlFor="nama_toko"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Nama Toko
              </label>

              <input
                id="nama_toko"
                name="nama_toko"
                type="text"
                value={form.nama_toko}
                onChange={handleChange}
                placeholder="Nama toko reseller"
                disabled={submitting}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="nama_pemilik"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Nama Pemilik
              </label>

              <input
                id="nama_pemilik"
                name="nama_pemilik"
                type="text"
                value={form.nama_pemilik}
                onChange={handleChange}
                placeholder="Nama pemilik"
                disabled={submitting}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-100"
              />
            </div>

            {/* Nomor WhatsApp */}
            <div>
              <label
                htmlFor="no_whatsapp"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                No. WhatsApp
              </label>

              <input
                id="no_whatsapp"
                name="no_whatsapp"
                type="tel"
                value={form.no_whatsapp}
                onChange={handleChange}
                placeholder="08xxxxxxxxxx"
                disabled={submitting}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-100"
              />
            </div>

            {/* Alamat */}
            <div>
              <label
                htmlFor="alamat"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Alamat
              </label>

              <textarea
                id="alamat"
                name="alamat"
                value={form.alamat}
                onChange={handleChange}
                placeholder="Masukkan alamat toko..."
                rows={4}
                disabled={submitting}
                className="w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-5">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Menyimpan..."
                : "Simpan Reseller"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
