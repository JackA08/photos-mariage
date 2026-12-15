from contextlib import closing
from datetime import datetime
import shutil
import time

from botocore.exceptions import BotoCoreError, ClientError

from inventaire import charger, orphelin, rapport, secours_valide
from local import Arret, Index, Invalide, enregistrer, verifier_arret
from stockage import lire, lister

MARGE = 256 * 1024**2


def cause(exc):
    if isinstance(exc, ClientError):
        return exc.response["Error"]["Code"]
    return str(exc) if isinstance(exc, Invalide) else type(exc).__name__


def transferer(client, index, row, stop):
    for secours in (False, True):
        if not secours and row.get("anomalie_principal"):
            continue
        if secours and not secours_valide(row):
            raise Invalide("aucune version de secours certifiée dans le CSV")
        verifier_arret(stop)
        row.update(source="secours" if secours else "principal", version_lue="",
                   octets_lus="", sha256_lu="")
        try:
            obj = lire(client, row, secours)
            with closing(obj["Body"]) as body:
                row["version_lue"] = obj.get("VersionId", "")
                if secours and row["version_lue"] != row["version_secours"][2:]:
                    raise Invalide("version de secours incorrecte ou absente")
                if obj["ContentLength"] != int(row["octets"]):
                    raise Invalide("taille S3 incorrecte")
                enregistrer(index, row, body, stop)
            return
        except (Invalide, BotoCoreError, ClientError) as exc:
            if secours:
                raise
            row["anomalie_principal"] = cause(exc)


def executer(client, csv_path, root, stop, afficher, espace=lambda p: shutil.disk_usage(p).free):
    photos = charger(csv_path)
    stats = dict(total=0, telechargees=0, locales=0, erreurs=0, orphelines=0, secours=0,
                 restantes=0, anomalies=0)
    dernier = 0

    def info(message, force=False):
        nonlocal dernier
        if force or time.monotonic() - dernier > .15:
            afficher(message, stats.copy())
            dernier = time.monotonic()

    info("Comparaison du CSV et du stockage…", True)
    objets = {}
    try:
        for key, size, etag in lister(client):
            verifier_arret(stop)
            objets[key] = size, etag
            info(f"Inventaire • {len(objets)} objets")
    except Arret:
        return "Inventaire interrompu avant transfert.", None, stats
    for key, (size, etag) in objets.items():
        if key not in photos:
            photos[key] = orphelin(key, size)
            stats["orphelines"] += 1
        photos[key]["etag"] = etag
    for key, row in photos.items():
        row["statut"] = "en attente"
        if key not in objets:
            row["anomalie_principal"] = "absent"
        elif objets[key][0] != int(row["octets"]):
            row["anomalie_principal"] = "taille inventoriée incorrecte"
    stats["total"] = stats["restantes"] = len(photos)
    index = Index(root)
    fin = "Terminé"
    todo = []
    try:
        for n, row in enumerate(photos.values(), 1):
            verifier_arret(stop)
            info(f"Vérification locale • {n} / {len(photos)}")
            if index.retrouver(row, stop):
                stats["locales"] += 1
                stats["restantes"] -= 1
            else:
                todo.append(row)
        index.db.commit()
        besoin = sum(int(r["octets"]) + 4096 for r in todo) + MARGE
        libre = espace(root)
        if todo and libre < besoin:
            fin = f"Espace insuffisant. Il faut {besoin/1e9:.2f} Go, disponibles {libre/1e9:.2f} Go."
        else:
            for n, row in enumerate(todo, 1):
                verifier_arret(stop)
                if espace(root) < int(row["octets"]) + MARGE:
                    fin = "Pause par manque d’espace disque."
                    break
                info(f"Récupération • {n} / {len(todo)}", n == 1)
                try:
                    transferer(client, index, row, stop)
                    stats["telechargees"] += 1
                    stats["secours"] += int(row["source"] == "secours")
                except (Invalide, ClientError, BotoCoreError) as exc:
                    row.update(statut="erreur", erreur=cause(exc), integrite="non validée")
                    stats["erreurs"] += 1
                stats["restantes"] -= 1
    except Arret:
        fin = "Interrompu. Relancez dans le même dossier."
    except OSError as exc:
        fin = f"Écriture ou lecture locale impossible ({exc.errno}). Vérifiez le disque et les droits."
    finally:
        index.db.close()
    stats["anomalies"] = sum(bool(r.get("anomalie_principal")) for r in photos.values())
    out = root / datetime.now().strftime("Rapport_%Y%m%d_%H%M%S_%f.csv")
    rapport(out, photos.values())
    info(fin, True)
    return fin, out, stats
