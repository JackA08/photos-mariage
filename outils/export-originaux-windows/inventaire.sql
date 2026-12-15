-- DBeaver : exécuter ce SELECT seul puis exporter TOUT le résultat (CSV UTF-8).
-- Pas de filtre sur le statut ou hidden_at, aucune donnée d'authentification.
SELECT p.id::text AS photo_id, p.guest_last_name AS nom, p.guest_first_name AS prenom,
       ''::text AS groupe, p.original_object_key AS cle,
       p.original_size_bytes::text AS octets, p.original_sha256 AS sha256,
       CASE WHEN p.hidden_at IS NULL THEN 'non' ELSE 'oui' END AS retiree,
       p.original_file_name AS nom_source, p.original_mime_type AS type_declare,
       b.bucket AS seau_secours, b.object_key AS cle_secours,
       'v:' || b.version_id AS version_secours,
       b.bytes::text AS octets_secours, b.digest AS sha256_secours,
       CASE WHEN b.verified_at IS NOT NULL AND b.last_error IS NULL
            THEN 'oui' ELSE 'non' END AS secours_verifie
FROM public.photos AS p
LEFT JOIN public.s3_backups AS b ON b.photo_id = p.id
WHERE p.original_object_key IS NOT NULL
ORDER BY p.created_at, p.id;
