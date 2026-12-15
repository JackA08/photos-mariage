"""Index de reprise local. Aucun nom de fichier distant ne sert de chemin."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unicodedata

from inventaire import extension, nom_windows

BLOC = 1024 * 1024


class Arret(Exception):
    pass


def verifier_arret(stop):
    if stop.is_set():
        raise Arret()


def empreinte(path, stop):
    sha = hashlib.sha256()
    with path.open("rb") as f:
        while data := f.read(BLOC):
            verifier_arret(stop)
            sha.update(data)
    return sha.hexdigest()


def verifier_chemin(path):
    if path.is_symlink() or path.is_junction():
        raise ValueError("Lien ou jonction dans la destination. Choisissez un dossier local sûr.")
    if len(str(path).encode("utf-16-le")) // 2 >= 250:
        raise ValueError("Chemin trop long. Utilisez un dossier court, par exemple D:\\Mariage.")


class Index:
    def __init__(self, root):
        self.root = root
        path = root / ".og-index.sqlite"
        verifier_chemin(path)
        self.db = sqlite3.connect(path)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS invites (inv TEXT PRIMARY KEY, dossier TEXT UNIQUE);
            CREATE TABLE IF NOT EXISTS photos (
                cle TEXT PRIMARY KEY, chemin TEXT UNIQUE, sha TEXT, etag TEXT,
                source TEXT, version TEXT, anomalie TEXT);
        """)
        self.dossiers = dict(self.db.execute("SELECT inv,dossier FROM invites"))
        self.pris = {p.name.casefold() for p in root.iterdir()}
        self.pris.update(s.casefold() for s in self.dossiers.values())
        self.suivant = {}

    def dossier(self, row):
        inv = json.dumps([unicodedata.normalize("NFC", row[k]) for k in ("nom", "prenom", "groupe")])
        if inv not in self.dossiers:
            base = name = nom_windows(row)
            i = 1
            while name.casefold() in self.pris:
                i += 1
                name = f"{base}_{i}"
            self.db.execute("INSERT INTO invites VALUES (?,?)", (inv, name))
            self.dossiers[inv] = name
            self.pris.add(name.casefold())
        name = self.dossiers[inv]
        if Path(name).name != name or name in ("", ".", ".."):
            raise ValueError("Dossier invalide dans l’index.")
        folder = self.root / name
        verifier_chemin(folder)
        verifier_chemin(folder / (name + "_photo_99999.webp"))
        return folder

    def retrouver(self, row, stop):
        folder = self.dossier(row)
        record = self.db.execute("SELECT chemin,sha,etag,source,version,anomalie FROM photos WHERE cle=?",
                                 (row["cle"],)).fetchone()
        if not record:
            return False
        rel, digest, etag, source, version, note = record
        if Path(rel).parent != Path(folder.name) or ":" in rel:
            return False
        path = self.root / rel
        verifier_chemin(path)
        if not path.is_file() or path.stat().st_size != int(row["octets"]):
            return False
        if not row["sha256"] and (not etag or etag != row.get("etag")):
            return False
        if digest != (row["sha256"] or digest) or empreinte(path, stop) != digest:
            return False
        row.update(statut="déjà vérifiée", fichier=rel, sha256_lu=digest, octets_lus=row["octets"],
                   source=source, version_lue=version, integrite=controle(row),
                   anomalie_principal=row.get("anomalie_principal") or note)
        return True

    def publier(self, row, tmp, ext):
        folder = self.dossier(row)
        i = self.suivant.get(folder, 1)
        while True:
            path = folder / f"{folder.name}_photo_{i:03d}.{ext}"
            i += 1
            rel = str(path.relative_to(self.root))
            if path.exists() or path.is_symlink() or self.db.execute(
                    "SELECT 1 FROM photos WHERE chemin=?", (rel,)).fetchone():
                continue
            # Journaliser avant le renommage : après panne, le contenu est revérifié.
            with self.db:
                self.db.execute("""INSERT OR REPLACE INTO photos VALUES (?,?,?,?,?,?,?)""",
                                (row["cle"], rel, row["sha256_lu"], row.get("etag", ""),
                                 row["source"], row["version_lue"], row.get("anomalie_principal", "")))
            try:
                if os.name == "nt":
                    os.rename(tmp, path)  # Windows refuse toute destination existante.
                else:
                    os.link(tmp, path)
                break
            except FileExistsError:
                continue
        self.suivant[folder] = i
        row.update(fichier=rel, statut="téléchargée", integrite=controle(row))


def controle(row):
    if row["photo_id"]:
        return "taille et SHA-256 SQL conformes"
    return "taille et SHA-256 de la clé conformes" if row["sha256"] else "taille S3 seule, SHA-256 local sans référence"


class Invalide(Exception):
    pass


def enregistrer(index, row, body, stop):
    folder = index.dossier(row)
    folder.mkdir(exist_ok=True)
    total = int(row["octets"])
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".og-", suffix=".part", delete=False) as out:
            tmp = Path(out.name)
            sha = hashlib.sha256()
            count = 0
            entete = b""
            while True:
                verifier_arret(stop)
                data = body.read(BLOC)
                if not data:
                    break
                count += len(data)
                if count > total:
                    raise Invalide("taille excessive")
                if len(entete) < 4096:
                    entete += data[:4096-len(entete)]
                sha.update(data)
                out.write(data)
            out.flush()
            os.fsync(out.fileno())
        row.update(sha256_lu=sha.hexdigest(), octets_lus=count)
        if count != total or tmp.stat().st_size != total:
            raise Invalide("taille incorrecte")
        if row["sha256"] and row["sha256"] != sha.hexdigest():
            raise Invalide("SHA-256 incorrect")
        if empreinte(tmp, stop) != sha.hexdigest():
            raise OSError("Relecture du disque non conforme")
        ext = extension(entete)
        if ext == "bin" and row["photo_id"]:
            raise Invalide("format inconnu")
        verifier_arret(stop)
        index.publier(row, tmp, ext)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
