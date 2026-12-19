import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { HOLIDAY_RANGES, HOLIDAYS, SOFT_HOLIDAYS } from "@/lib/holidays";

export const exportAllData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const {
      assertAdminRole,
      fetchAllRows,
      fetchProfileMap,
      fetchHolidayOverrides,
    } = await import("./backup.server");
    await assertAdminRole(context.supabase, context.userId);
    const [rows, profiles, overrides] = await Promise.all([
      fetchAllRows(),
      fetchProfileMap(),
      fetchHolidayOverrides(),
    ]);
    const XLSX = await import("xlsx");
    const attendanceHeader = [
      "nama_siswa","kelas","tempat_magang","no_hp_siswa","no_hp_ortu","no_hp_guru","no_hp_dudi",
      "jenis","tanggal","waktu","nama_lokasi","latitude","longitude","ada_foto",
    ];
    const attendanceData: unknown[][] = [attendanceHeader];
    for (const r of rows) {
      const p = profiles[r.user_id] ?? {};
      attendanceData.push([
        p.nama_siswa, p.kelas, p.tempat_magang, p.no_hp_siswa, p.no_hp_ortu, p.no_hp_guru, p.no_hp_dudi,
        r.jenis, r.tanggal, r.waktu, r.nama_lokasi, r.latitude, r.longitude, r.photo_url ? "ya" : "tidak",
      ]);
    }

    const holidayData: unknown[][] = [
      ["Tipe", "Tanggal Mulai", "Tanggal Sampai", "Tanggal", "Nama Siswa", "Keterangan"],
    ];
    for (const date of HOLIDAYS) {
      holidayData.push(["Libur Nasional", date, date, date, "", "Libur nasional"]);
    }
    for (const date of SOFT_HOLIDAYS) {
      holidayData.push(["Libur Bersyarat", date, date, date, "", "Dihitung libur bagi siswa tanpa catatan absen"]);
    }
    for (const range of HOLIDAY_RANGES) {
      holidayData.push(["Rentang Libur", range.mulai, range.sampai, "", "", "Rentang libur penuh"]);
    }
    for (const override of overrides) {
      const name = profiles[override.siswa_user_id]?.nama_siswa ?? "";
      for (const date of override.tanggal_libur ?? []) {
        holidayData.push(["Libur Pribadi/Kantor", date, date, date, name, "Pengaturan libur siswa"]);
      }
    }

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(attendanceData), "Data Absen");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(holidayData), "Rekap Libur");
    const base64 = XLSX.write(workbook, { bookType: "xlsx", type: "base64" });
    return { xlsx: base64, total: rows.length };
  });

export const listAllPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertAdminRole, fetchAllRows, fetchProfileMap, toPath, signPhotos } =
      await import("./backup.server");
    await assertAdminRole(context.supabase, context.userId);
    const [rows, profiles] = await Promise.all([fetchAllRows(), fetchProfileMap()]);
    const meta: Record<string, string> = {};
    const paths: string[] = [];
    for (const r of rows) {
      const p = toPath(r.photo_url);
      if (!p) continue;
      const nama = (profiles[r.user_id]?.nama_siswa ?? "tanpa-nama").replace(/[^\w\s-]/g, "").trim();
      const ext = p.split(".").pop()?.slice(0, 5) || "jpg";
      meta[p] = `${r.tanggal}/${nama}-${r.jenis}-${r.id.slice(0, 6)}.${ext}`;
      paths.push(p);
    }
    const signed = await signPhotos(paths);
    return signed.map((s) => ({ url: s.url, name: meta[s.path] ?? s.path }));
  });

export const deleteAllPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertAdminRole, removeAllPhotos } = await import("./backup.server");
    await assertAdminRole(context.supabase, context.userId);
    const removed = await removeAllPhotos();
    return { removed };
  });
