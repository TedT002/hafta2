import type { RolYetkileri } from '../config/baslatma-korumasi.js';
import { queryOne, type Queryable } from './query.js';

// Bağlı oturumun tehlikeli yetki durumunu tek sorguda okur (başlatma koruması, sözleşme 8.3).
// pg_roles/pg_class herkese okunurdur; ek yetki gerekmez. Satır yoksa null (fail-closed karar çağıranda).
//
// Neden session_user? current_user SET ROLE ile değişebilir; bağlantıyı AÇAN kimlik session_user'dır ve
// üyelikleri (pg_has_role ... 'MEMBER') INHERIT/SET ROLE yoluyla erişilebilecek yetkileri gösterir.
// Kendisi (r.oid = session_user rolü) üyelik sayımından hariç tutulur: pg_has_role kendi rolü için de true döner.
export async function mevcutRolYetkileri(db: Queryable): Promise<RolYetkileri | null> {
  return queryOne<RolYetkileri>(
    db,
    `SELECT r.rolsuper,
            r.rolcreaterole,
            r.rolcreatedb,
            r.rolreplication,
            r.rolbypassrls,
            (session_user <> current_user) AS "oturumRoluFarkli",
            EXISTS (
              SELECT 1 FROM pg_roles y
               WHERE y.rolname <> session_user
                 AND (y.rolsuper OR y.rolcreaterole OR y.rolcreatedb OR y.rolreplication OR y.rolbypassrls
                      OR y.rolname IN ('pg_execute_server_program', 'pg_write_server_files',
                                       'pg_read_server_files'))
                 AND pg_has_role(session_user, y.oid, 'MEMBER')
            ) AS "yetkiliUyelik",
            (
              EXISTS (
                SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND pg_has_role(session_user, c.relowner, 'MEMBER')
              )
              OR EXISTS (
                SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname = 'public' AND pg_has_role(session_user, p.proowner, 'MEMBER')
              )
              OR EXISTS (
                SELECT 1 FROM pg_namespace n
                 WHERE n.nspname = 'public' AND pg_has_role(session_user, n.nspowner, 'MEMBER')
              )
            ) AS "semaNesnesiSahibi",
            (has_schema_privilege(session_user, 'public', 'CREATE')
             OR has_database_privilege(session_user, current_database(), 'CREATE')) AS "olusturmaYetkisi"
       FROM pg_roles r
      WHERE r.rolname = current_user`,
  );
}
