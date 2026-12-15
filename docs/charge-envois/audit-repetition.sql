-- DBeaver, connexion lecture seule. Remplacer abcdef12 par le runId autorisé.
-- Une exécution rend uniquement des agrégats. Aucun secret ni lien signé.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '4s';

WITH scope(run_id) AS (VALUES ('abcdef12'::text)),
target AS (
  SELECT p.id, p.idempotency_key, p.status, p.original_object_key, p.original_sha256,
         p.original_size_bytes, p.original_stored_at, b.version_id, b.verified_at,
         b.last_error, coalesce(b.attempts, 0) AS attempts,
         (b.verified_at IS NOT NULL AND b.version_id NOT IN ('', 'null')
          AND b.digest = p.original_sha256 AND b.bytes = p.original_size_bytes) AS copied
  FROM photos p
  CROSS JOIN scope s
  LEFT JOIN s3_backups b ON b.photo_id = p.id
  WHERE s.run_id ~ '^[0-9a-f]{8}$' AND p.guest_first_name = 'OGLOAD'
    AND p.guest_last_name LIKE s.run_id || '-%'
    AND p.original_file_name LIKE 'ogload-' || s.run_id || '-%'
)
SELECT statement_timestamp() AS mesure,
       count(*) AS reservations,
       count(*) FILTER (WHERE original_object_key IS NOT NULL) AS securisees,
       count(*) FILTER (WHERE status = 'ready') AS traitees,
       count(*) FILTER (WHERE copied) AS versions_verifiees,
       count(*) FILTER (WHERE status = 'rejected') AS echec_derives,
       count(*) FILTER (WHERE last_error IS NOT NULL) AS erreur_backup,
       count(*) - count(DISTINCT idempotency_key) AS doublons_idempotence,
       count(original_object_key) - count(DISTINCT original_object_key) AS doublons_objets,
       count(original_sha256) - count(DISTINCT original_sha256) AS doublons_empreinte,
       coalesce(sum(original_size_bytes), 0) AS octets_originaux,
       coalesce(sum(attempts), 0) AS tentatives_backup,
       round((percentile_cont(.95) WITHIN GROUP (
         ORDER BY greatest(0, extract(epoch FROM verified_at - original_stored_at))
       ) FILTER (WHERE copied))::numeric, 2) AS p95_sauvegarde_sql_secondes
FROM target;

-- À lancer ponctuellement, une fois les mesures d'inactivité SQL terminées.
-- La requête SQL elle-même peut réveiller PostgreSQL.
-- SELECT count(*) FILTER (WHERE state = 'active') AS actives, count(*) AS sessions
-- FROM pg_stat_activity WHERE datname = current_database();
ROLLBACK;
