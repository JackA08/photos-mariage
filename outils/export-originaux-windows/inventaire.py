import csv
import re
import unicodedata
from uuid import UUID

from stockage import PREFIXE, SECOURS

CHAMPS = ("photo_id nom prenom groupe cle octets sha256 retiree nom_source type_declare "
          "seau_secours cle_secours version_secours octets_secours sha256_secours secours_verifie").split()
SHA = re.compile("[0-9a-f]{64}")


def charger(path):
    photos, ids = {}, set()
    with open(path, newline="", encoding="utf-8-sig") as src:
        sep = max(",;\t", key=src.readline().count)
        src.seek(0)
        rows = csv.DictReader(src, delimiter=sep, strict=True)
        if sorted(rows.fieldnames or []) != sorted(CHAMPS):
            raise ValueError("En-têtes incorrects. Réexportez le résultat de inventaire.sql.")
        for row in rows:
            try:
                if None in row or None in row.values():
                    raise ValueError()
                key = row["cle"]
                ident = str(UUID(row["photo_id"]))
                row["sha256"] = row["sha256"].lower()
                if (not key.startswith(PREFIXE) or key == PREFIXE or key in photos or ident in ids
                        or not row["octets"].isascii() or not row["octets"].isdigit()
                        or int(row["octets"]) <= 0 or not SHA.fullmatch(row["sha256"])
                        or not row["nom"].strip() or not row["prenom"].strip()
                        or row["retiree"] not in ("oui", "non")):
                    raise ValueError()
                ids.add(ident)
                photos[key] = row
            except ValueError:
                raise ValueError(f"CSV incohérent ou doublon, ligne {rows.line_num}.") from None
    return photos


def secours_valide(row):
    base = f"originals/{row['photo_id']}/{row['sha256']}"
    v = row.get("version_secours", "")
    return (row.get("secours_verifie") == "oui" and row["seau_secours"] == SECOURS
            and row["cle_secours"] in (base, base + ".repair")
            and v.startswith("v:") and v[2:].strip().lower() not in ("", "null")
            and row["octets_secours"] == row["octets"]
            and row["sha256_secours"].lower() == row["sha256"])


def orphelin(key, size):
    digest = key.rsplit("/", 1)[-1].lower()
    return dict(cle=key, octets=str(size), sha256=digest if SHA.fullmatch(digest) else "",
                photo_id="", nom="", prenom="", groupe="", retiree="inconnu")


def extension(data):
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[4:8] == b"ftyp":
        end = min(len(data), int.from_bytes(data[:4], "big"))
        brands = {data[8:12]} | {data[i:i+4] for i in range(16, end-3, 4)}
        if brands & {b"avif", b"avis"}:
            return "avif"
        if brands & {b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis"}:
            return "heic"
        if brands & {b"mif1", b"msf1", b"heif"}:
            return "heif"
    return "bin"


def nom_windows(row):
    if not row["photo_id"]:
        return "_Sans_correspondance"
    name = "_".join(filter(None, (row["nom"], row["prenom"], row["groupe"])))
    name = unicodedata.normalize("NFC", name)
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f\s]+', "_", name)
    name = "".join(c for c in name if unicodedata.category(c) != "Cf")
    name = name.encode("utf-16-le")[:108].decode("utf-16-le", "ignore").strip(" .") or "Invite"
    if re.match(r"^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³]) *(\.|$)", name, re.I):
        name = "_" + name
    return name


def cellule(x):
    # Ne pas laisser un tableur interpréter un nom ou une clé comme formule.
    s = str(x)
    return "'" + s if s.lstrip().startswith(("=", "+", "-", "@")) or s.startswith(("\t", "\r", "\n")) else s


def rapport(path, rows):
    fields = CHAMPS + ("statut source fichier integrite octets_lus sha256_lu "
                       "version_lue anomalie_principal erreur").split()
    with path.open("x", encoding="utf-8-sig", newline="") as out:
        writer = csv.writer(out, delimiter=";")
        writer.writerow(fields)
        for row in rows:
            writer.writerow([cellule(row.get(k, "")) for k in fields])
