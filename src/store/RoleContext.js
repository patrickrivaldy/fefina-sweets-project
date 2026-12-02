"use client";

import { createContext, useContext, useCallback, useEffect, useState } from "react";
import { supabase } from "@/config/supabase";

const RoleContext = createContext({
  role: null,
  pengguna: null,
  loading: true,
  refresh: async () => ({
    status: "unauthenticated",
    role: null,
    pengguna: null,
    error: "",
  }),
});

export const MENU_PER_ROLE = {
  Owner: null,
  Kasir: ["/kasir", "/stok", "/transaksi", "/pengaturan"],
};

export function bolehBuka(role, href) {
  if (role === "Owner") return true;
  const daftar = MENU_PER_ROLE[role];
  if (!Array.isArray(daftar)) return false;
  return daftar.includes(href);
}

export function RoleProvider({ children }) {
  const [role, setRole] = useState(null);
  const [pengguna, setPengguna] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setRole(null);
        setPengguna(null);

        return {
          status: "unauthenticated",
          role: null,
          pengguna: null,
          error: "",
        };
      }

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        setRole(null);
        setPengguna(null);

        return {
          status: "unauthenticated",
          role: null,
          pengguna: null,
          error: "",
        };
      }

      const { data, error: profileError } = await supabase
        .from("pengguna")
        .select("id_pengguna, nama_lengkap, username, role_akses, is_disetujui")
        .eq("auth_id", user.id)
        .eq("is_deleted", false)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!data) {
        setRole(null);
        setPengguna(null);

        return {
          status: "unlinked",
          role: null,
          pengguna: null,
          error: "",
        };
      }

      if (data.is_disetujui !== true) {
        setPengguna(data);
        setRole(null);

        return {
          status: "pending_approval",
          role: null,
          pengguna: data,
          error: "",
        };
      }

      if (
        !data.role_akses ||
        !Object.prototype.hasOwnProperty.call(MENU_PER_ROLE, data.role_akses)
      ) {
        setRole(null);
        setPengguna(data);

        return {
          status: "invalid_role",
          role: null,
          pengguna: data,
          error: "",
        };
      }

      setRole(data.role_akses);
      setPengguna(data);

      return {
        status: "active",
        role: data.role_akses,
        pengguna: data,
        error: "",
      };
    } catch (error) {
      console.error("[RoleContext.refresh] Gagal memverifikasi pengguna:", error);
      setRole(null);
      setPengguna(null);

      return {
        status: "error",
        role: null,
        pengguna: null,
        error: "Profil pengguna tidak dapat diverifikasi. Periksa koneksi atau hubungi Owner.",
      };
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) {
        // Jalankan setelah callback auth selesai agar tidak memicu masalah auth lock.
        Promise.resolve().then(() => refresh());
      }
    });

    return () => subscription.unsubscribe();
  }, [refresh]);

  return (
    <RoleContext.Provider value={{ role, pengguna, loading, refresh }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  return useContext(RoleContext);
}
