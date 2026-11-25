"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/layouts/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import EmptyState from "@/components/ui/EmptyState";
import Badge from "@/components/ui/Badge";
import { supabase } from "@/config/supabase";
import { Users, Plus, Pencil, Trash2, Link2, CheckCircle2 } from "lucide-react";

const ROLES = ["Admin", "Kasir", "Owner"];
const PROFILE_FIELDS =
  "id_pengguna, nama_lengkap, username, role_akses, auth_id, is_deleted";

function isMissingApprovalColumn(error) {
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("is_disetujui") &&
    (message.includes("column") ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find"))
  );
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export default function PenggunaPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [approvalSupported, setApprovalSupported] = useState(null);
  const [form, setForm] = useState({
    nama_lengkap: "",
    username: "",
    role_akses: "Kasir",
    auth_id: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      let { data, error: queryError } = await supabase
        .from("pengguna")
        .select(`${PROFILE_FIELDS}, is_disetujui`)
        .or("is_deleted.is.null,is_deleted.eq.false")
        .order("nama_lengkap");

      let hasApprovalColumn = true;
      if (queryError && isMissingApprovalColumn(queryError)) {
        hasApprovalColumn = false;
        const fallback = await supabase
          .from("pengguna")
          .select(PROFILE_FIELDS)
          .or("is_deleted.is.null,is_deleted.eq.false")
          .order("nama_lengkap");
        data = fallback.data;
        queryError = fallback.error;
      }

      if (queryError) throw queryError;
      setRows(data || []);
      setApprovalSupported(hasApprovalColumn);
    } catch {
      setRows([]);
      setError("Gagal memuat data pengguna. Periksa koneksi dan izin akses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(frame);
  }, [load]);

  const filtered = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    if (!keyword) return rows;
    return rows.filter(
      (row) =>
        row.nama_lengkap?.toLowerCase().includes(keyword) ||
        row.username?.toLowerCase().includes(keyword),
    );
  }, [rows, q]);

  const openAdd = () => {
    setEditing(null);
    setForm({ nama_lengkap: "", username: "", role_akses: "Kasir", auth_id: "" });
    setErr("");
    setShowForm(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      nama_lengkap: row.nama_lengkap || "",
      username: row.username || "",
      role_akses: row.role_akses || "Kasir",
      auth_id: row.auth_id || "",
    });
    setErr("");
    setShowForm(true);
  };

  const simpan = async (event) => {
    event.preventDefault();
    setErr("");

    const nama = form.nama_lengkap.trim();
    const username = form.username.trim();
    const authId = form.auth_id.trim();

    if (!nama) return setErr("Nama lengkap wajib diisi.");
    if (!/^[a-zA-Z0-9_.]{3,30}$/.test(username)) {
      return setErr("Username harus 3–30 karakter dan hanya boleh berisi huruf, angka, titik, atau underscore.");
    }
    if (!authId || !isUuid(authId)) {
      return setErr("Auth ID wajib diisi dengan UUID pengguna dari Supabase Authentication.");
    }
    if (!ROLES.includes(form.role_akses)) return setErr("Peran pengguna tidak valid.");

    setBusy(true);
    try {
      const {
        data: { user: currentUser },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError) throw authError;

      if (
        editing?.auth_id &&
        editing.auth_id === currentUser?.id &&
        (form.role_akses !== editing.role_akses || authId !== editing.auth_id)
      ) {
        throw new Error("Peran dan Auth ID akun yang sedang digunakan tidak dapat diubah dari sesi ini.");
      }

      if (editing) {
        const patch = {
          nama_lengkap: nama,
          username,
          role_akses: form.role_akses,
          auth_id: authId,
        };
        const { error: updateError } = await supabase
          .from("pengguna")
          .update(patch)
          .eq("id_pengguna", editing.id_pengguna);
        if (updateError) throw updateError;
      } else {
        // Kolom password pada skema lama masih NOT NULL. Isi dengan nilai acak
        // yang bukan password login; autentikasi tetap dikelola Supabase Auth.
        const legacyPlaceholder = globalThis.crypto?.randomUUID?.();
        if (!legacyPlaceholder) {
          throw new Error("Browser tidak mendukung pembuatan ID aman. Perbarui browser sebelum menambah pengguna.");
        }

        const payload = {
          nama_lengkap: nama,
          username,
          password: `legacy-${legacyPlaceholder}`,
          role_akses: form.role_akses,
          auth_id: authId,
          is_deleted: false,
        };
        if (approvalSupported) payload.is_disetujui = true;

        const { error: insertError } = await supabase.from("pengguna").insert([payload]);
        if (insertError) {
          if (/duplicate|unique|already exists/i.test(insertError.message || "")) {
            throw new Error("Username atau Auth ID sudah digunakan pengguna lain.");
          }
          throw insertError;
        }
      }

      setShowForm(false);
      await load();
    } catch (saveError) {
      setErr(saveError.message || "Gagal menyimpan pengguna.");
    } finally {
      setBusy(false);
    }
  };

  const setujui = async (row) => {
    if (!approvalSupported || busy) return;
    setErr("");
    setBusy(true);
    try {
      const { error: updateError } = await supabase
        .from("pengguna")
        .update({ is_disetujui: true })
        .eq("id_pengguna", row.id_pengguna);
      if (updateError) throw updateError;
      await load();
    } catch (approvalError) {
      setErr(approvalError.message || "Gagal menyetujui akun.");
    } finally {
      setBusy(false);
    }
  };

  const hapus = async (row) => {
    if (busy) return;
    if (!window.confirm(`Nonaktifkan akun "${row.nama_lengkap}"?`)) return;

    setErr("");
    setBusy(true);
    try {
      const {
        data: { user: currentUser },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (row.auth_id && row.auth_id === currentUser?.id) {
        throw new Error("Akun yang sedang digunakan tidak dapat dinonaktifkan dari sesi ini.");
      }

      const { error: deleteError } = await supabase
        .from("pengguna")
        .update({ is_deleted: true })
        .eq("id_pengguna", row.id_pengguna);
      if (deleteError) throw deleteError;
      await load();
    } catch (deleteError) {
      setErr(deleteError.message || "Gagal menonaktifkan pengguna.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="flex w-full flex-col gap-4">
        <PageHeader
          eyebrow="Akses & Staf"
          title="Pengguna"
          subtitle={`${rows.length} staf aktif.`}
          action={
            <button
              type="button"
              onClick={openAdd}
              className="flex h-12 items-center gap-1.5 rounded-lg bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm hover:bg-emerald-800"
            >
              <Plus size={16} /> Tambah
            </button>
          }
        />

        <div className="rounded-xl bg-[#eff4ff] p-3.5 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200/60">
          <b>Pengelolaan akun:</b> buat akun login melalui Supabase Authentication terlebih dahulu,
          lalu salin UID dan tautkan melalui kolom Auth ID. Password login dikelola oleh Supabase Auth,
          bukan melalui tabel profil pengguna.
        </div>

        {approvalSupported === false && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-800">
            Kolom persetujuan akun belum tersedia pada skema database saat ini. Status persetujuan
            tidak dapat dikelola dari halaman ini sampai struktur database diperbarui.
          </div>
        )}

        {err && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
            {err}
          </p>
        )}

        <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/60">
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Cari nama / username…"
            aria-label="Cari pengguna"
            className="h-11 w-full rounded-lg bg-[#eff4ff] px-4 text-sm font-medium outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-600/25 sm:max-w-sm"
          />
        </div>

        {loading ? (
          <div className="rounded-xl bg-white p-10 text-center text-sm text-slate-500 shadow-sm">Memuat…</div>
        ) : error ? (
          <EmptyState icon={<Users size={24} />} title="Gagal memuat" message={error} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Users size={24} />} title="Kosong" message="Belum ada pengguna." />
        ) : (
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {filtered.map((row) => (
              <article key={row.id_pengguna} className="min-w-0 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
                <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-sm font-extrabold text-white">
                    {row.nama_lengkap?.charAt(0)?.toUpperCase() || "U"}
                  </span>
                  <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] leading-tight sm:basis-auto">
                    <p className="truncate text-sm font-bold">{row.nama_lengkap}</p>
                    <p className="truncate font-mono text-xs text-slate-500">@{row.username}</p>
                    <p className={`mt-1 flex items-center gap-1 text-[11px] ${row.auth_id ? "text-emerald-700" : "text-amber-600"}`}>
                      <Link2 size={11} /> {row.auth_id ? "Tertaut ke Auth" : "Belum tertaut"}
                    </p>
                    {approvalSupported && (
                      <p className={`mt-1 text-[11px] font-semibold ${row.is_disetujui === true ? "text-emerald-700" : "text-amber-700"}`}>
                        {row.is_disetujui === true ? "Akun disetujui" : "Menunggu persetujuan"}
                      </p>
                    )}
                  </div>
                  <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
                    <Badge tone={row.role_akses === "Admin" ? "green" : row.role_akses === "Owner" ? "yellow" : "blue"} dot={false}>
                      {row.role_akses || "Kasir"}
                    </Badge>
                    <div className="flex gap-1">
                      {approvalSupported && row.is_disetujui !== true && (
                        <button
                          type="button"
                          onClick={() => setujui(row)}
                          disabled={busy}
                          aria-label={`Setujui ${row.nama_lengkap}`}
                          title="Setujui akun"
                          className="rounded-lg p-3.5 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 sm:p-2"
                        >
                          <CheckCircle2 size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        disabled={busy}
                        aria-label={`Ubah ${row.nama_lengkap}`}
                        className="rounded-lg p-3.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50 sm:p-2"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => hapus(row)}
                        disabled={busy}
                        aria-label={`Nonaktifkan ${row.nama_lengkap}`}
                        className="rounded-lg p-3.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 sm:p-2"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4">
          <form onSubmit={simpan} className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-base font-bold">{editing ? "Ubah Pengguna" : "Tautkan Pengguna"}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Akun harus sudah dibuat di Supabase Authentication. Masukkan UID Auth agar profil dapat dikenali aplikasi.
            </p>
            {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-[13px] font-semibold text-red-600">{err}</p>}
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="nama-lengkap" className="mb-1.5 block text-[13px] font-bold">Nama Lengkap *</label>
                <input id="nama-lengkap" value={form.nama_lengkap} onChange={(event) => setForm((old) => ({ ...old, nama_lengkap: event.target.value }))} disabled={busy} required placeholder="Nama staf" className="h-11 w-full rounded-lg border border-slate-300 px-3.5 text-sm outline-none focus:border-emerald-700 focus:ring-[3px] focus:ring-emerald-600/15" />
              </div>
              <div>
                <label htmlFor="username-pengguna" className="mb-1.5 block text-[13px] font-bold">Username *</label>
                <input id="username-pengguna" value={form.username} onChange={(event) => setForm((old) => ({ ...old, username: event.target.value }))} disabled={busy} required placeholder="kasir01" className="h-11 w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm outline-none focus:border-emerald-700 focus:ring-[3px] focus:ring-emerald-600/15" />
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-bold">Peran</label>
                <div className="grid grid-cols-3 gap-2">
                  {ROLES.map((itemRole) => (
                    <button key={itemRole} type="button" onClick={() => setForm((old) => ({ ...old, role_akses: itemRole }))} disabled={busy} aria-pressed={form.role_akses === itemRole} className={`h-11 rounded-lg text-[13px] font-bold ${form.role_akses === itemRole ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-500"}`}>
                      {itemRole}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="auth-id-pengguna" className="mb-1.5 block text-[13px] font-bold">Auth ID *</label>
                <input id="auth-id-pengguna" value={form.auth_id} onChange={(event) => setForm((old) => ({ ...old, auth_id: event.target.value }))} disabled={busy} required placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" className="h-11 w-full rounded-lg border border-slate-300 px-3.5 font-mono text-xs outline-none focus:border-emerald-700 focus:ring-[3px] focus:ring-emerald-600/15" />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setShowForm(false)} disabled={busy} className="h-12 flex-1 rounded-lg bg-slate-100 text-sm font-bold text-slate-600">Batal</button>
              <button type="submit" disabled={busy} className="h-12 flex-[2] rounded-lg bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">
                {busy ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
