"""Tests hors réseau. Utiliser python -m unittest -v test_export."""
from contextlib import closing
import csv
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import tempfile
from threading import Event
import unittest
from uuid import UUID

from botocore.stub import Stubber

from inventaire import CHAMPS, charger
from recuperer import executer
from stockage import connexion, lister, PRINCIPAL, SECOURS

JPEG = b"\xff\xd8\xfftest"


def fiche(n, data=JPEG, **options):
    r = dict.fromkeys(CHAMPS, "")
    digest = sha256(data).hexdigest()
    ident = str(UUID(int=n))
    key = f"originals/{ident}/{digest}"
    r.update(nom="Dupont", prenom="Alice", photo_id=ident, cle=key, retiree="non",
             octets=str(len(data)), sha256=digest, seau_secours=SECOURS, cle_secours=key,
             version_secours="v:000123456789123456", sha256_secours=digest,
             octets_secours=str(len(data)), secours_verifie="oui")
    r.update(options)
    return r


class Simulation:
    def __init__(self):
        self.objets = {}
        self.copies = {}
        self.appels = []
        self.version = "000123456789123456"

    def get_paginator(self, operation):
        assert operation == "list_objects_v2"
        return self

    def paginate(self, **args):
        assert args == {"Bucket": PRINCIPAL, "Prefix": "originals/"}
        yield {"Contents": [{"Key": key, "Size": len(data), "ETag": '"abc"'}
                            for key, data in self.objets.items()]}

    def get_object(self, **args):
        self.appels.append(args)
        key = args["Key"]
        if args["Bucket"] == SECOURS:
            assert args["VersionId"] == "000123456789123456"
            data = self.copies[key]
            version = self.version
        else:
            assert args["Bucket"] == PRINCIPAL and args["IfMatch"] == '"abc"'
            data = self.objets[key]
            version = ""
        return {"ContentLength": len(data), "Body": BytesIO(data), "VersionId": version}


class Cas(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.src = self.root / "source.csv"
        self.s3 = Simulation()
        self.stop = Event()
        self.rows = []

    def ajouter(self, n, data=JPEG, **kw):
        r = fiche(n, data, **kw)
        self.s3.objets[r["cle"]] = data
        self.rows.append(r)
        return r["cle"]

    def lancer(self, **kw):
        with self.src.open("w", newline="", encoding="utf-8-sig") as file:
            writer = csv.DictWriter(file, CHAMPS, delimiter=";")
            writer.writeheader()
            writer.writerows(self.rows)
        fin, report, stats = executer(self.s3, self.src, self.root, self.stop, lambda *_: None, **kw)
        with report.open(encoding="utf-8-sig", newline="") as file:
            self.result = list(csv.DictReader(file, delimiter=";"))
        return stats

    def test_formats_et_retrait(self):
        for i, data in enumerate([JPEG, b"\x89PNG\r\n\x1a\n", b"RIFF1234WEBP",
                                  b"\0\0\0\x14ftypmif1abcdheic", b"\0\0\0\x10ftypmif1abcd"]):
            self.ajouter(i, data, retiree="oui", nom_source="faux.txt")
        self.assertEqual(self.lancer()["telechargees"], 5)
        for i, (row, ext) in enumerate(zip(self.result, ["jpg", "png", "webp", "heic", "heif"]), 1):
            p = self.root / row["fichier"]
            self.assertEqual(p.name, f"Dupont_Alice_photo_{i:03d}.{ext}")
            self.assertEqual(p.read_bytes(), self.s3.objets[row["cle"]])
            self.assertEqual(row["retiree"], "oui")

    def test_homonymes_et_caracteres(self):
        for n, name in enumerate(["Élé/na", "Élé:na", "élé/na", "NUL.txt", "=1+2"]):
            self.ajouter(n, nom=name)
        self.ajouter(6, nom="Élé/na", groupe="autre")
        self.assertEqual(self.lancer()["telechargees"], 6)
        dossiers = [Path(r["fichier"]).parent.name.casefold() for r in self.result]
        self.assertEqual(len(set(dossiers)), 6)
        self.assertTrue(dossiers[3].startswith("_"))
        self.assertEqual(self.result[4]["nom"], "'=1+2")

    def test_collision_et_reprise(self):
        self.ajouter(1)
        self.lancer()
        p = self.root / self.result[0]["fichier"]
        self.assertEqual(self.lancer()["locales"], 1)
        self.assertEqual(len(self.s3.appels), 1)
        p.write_bytes(b"X"*len(JPEG))
        obstacle = p.with_name("Dupont_Alice_photo_002.jpg")
        obstacle.write_bytes(b"perso")
        self.assertEqual(self.lancer()["telechargees"], 1)
        self.assertEqual(p.read_bytes(), b"X"*len(JPEG))
        self.assertEqual(obstacle.read_bytes(), b"perso")
        self.assertTrue(self.result[0]["fichier"].endswith("003.jpg"))

    def test_interruption(self):
        self.ajouter(1)
        self.ajouter(2)
        original = self.s3.get_object
        def lire(**args):
            obj = original(**args)
            if len(self.s3.appels) == 2:
                self.stop.set()
            return obj
        self.s3.get_object = lire
        self.assertEqual(self.lancer()["restantes"], 1)
        self.assertFalse(list(self.root.rglob("*.part")))
        self.stop.clear()
        self.assertEqual(self.lancer()["locales"], 1)
        self.assertEqual(len(self.s3.appels), 3)

    def test_absence_et_reparation(self):
        key = self.ajouter(1)
        self.rows[0]["cle_secours"] += ".repair"
        self.s3.copies[key+".repair"] = self.s3.objets.pop(key)
        self.assertEqual(self.lancer()["secours"], 1)
        self.assertEqual(self.result[0]["anomalie_principal"], "absent")
        self.assertEqual(self.lancer()["locales"], 1)

    def test_corruption(self):
        key = self.ajouter(1)
        self.s3.copies[key] = JPEG
        self.s3.objets[key] = JPEG[:-1]+b"!"
        self.assertEqual(self.lancer()["secours"], 1)
        self.assertIn("SHA-256", self.result[0]["anomalie_principal"])
        self.assertEqual((self.root/self.result[0]["fichier"]).read_bytes(), JPEG)

    def test_refus_version(self):
        key = self.ajouter(1)
        self.s3.copies[key] = self.s3.objets.pop(key)
        self.s3.version = "autre"
        self.assertEqual(self.lancer()["erreurs"], 1)
        self.assertFalse(list(self.root.rglob("*.jpg")))

    def test_secours_corrompu(self):
        key = self.ajouter(1)
        self.s3.objets[key] = b""
        self.s3.copies[key] = JPEG[:-1]+b"?"
        self.assertEqual(self.lancer()["erreurs"], 1)
        self.assertFalse(list(self.root.rglob("*.jpg")))

    def test_absence_sans_secours_sur(self):
        for n, kw in enumerate([dict(secours_verifie="non"), dict(version_secours="v:null"),
                                dict(seau_secours="autre"), dict(sha256_secours="x"),
                                dict(octets_secours="99"), dict(cle_secours="autre")]):
            self.ajouter(n, **kw)
        self.s3.objets.clear()
        self.assertEqual(self.lancer()["erreurs"], 6)
        self.assertFalse(self.s3.appels)

    def test_sans_fiche(self):
        self.s3.objets["originals/../../test"] = b"non-identifie"
        self.assertEqual(self.lancer()["orphelines"], 1)
        row = self.result[0]
        self.assertIn("_Sans_correspondance", row["fichier"])
        self.assertIn("sans référence", row["integrite"])
        self.assertEqual(self.lancer()["locales"], 1)

    def test_espace(self):
        self.ajouter(1)
        self.assertEqual(self.lancer(espace=lambda _: 10)["restantes"], 1)
        self.assertFalse(self.s3.appels)

    def test_doublon(self):
        self.ajouter(1)
        self.ajouter(1)
        with self.assertRaises(ValueError):
            self.lancer()
        self.assertFalse(self.s3.appels)

    def test_sdk_pagination(self):
        with closing(connexion("fictif", "fictif")) as client, Stubber(client) as stub:
            args = dict(Bucket=PRINCIPAL, Prefix="originals/")
            stub.add_response("list_objects_v2", dict(IsTruncated=True, NextContinuationToken="page2"), args)
            stub.add_response("list_objects_v2", dict(IsTruncated=False, Contents=[
                dict(Key="originals/a", Size=42)]), dict(**args, ContinuationToken="page2"))
            self.assertEqual(list(lister(client)), [("originals/a", 42, "")])
            stub.assert_no_pending_responses()

    def test_budget_160_go(self):
        for i in range(20_000):
            self.ajouter(i, octets="8000000")
        # La liste S3 ne détermine pas le budget pour les originaux SQL absents.
        self.s3.objets.clear()
        stats = self.lancer(espace=lambda _: 160_000_000_000)
        self.assertEqual(stats["restantes"], 20_000)
        self.assertFalse(self.s3.appels)

    def test_csv_invalide(self):
        self.src.write_text("nom;prenom\nA;B\n", encoding="utf-8")
        with self.assertRaises(ValueError):
            charger(self.src)

    def test_refus_empreinte_orpheline(self):
        self.s3.objets["originals/x/"+"a"*64] = JPEG
        stats = self.lancer()
        self.assertEqual(stats["orphelines"], 1)
        self.assertEqual(stats["erreurs"], 1)
        self.assertFalse(list(self.root.rglob("*.jpg")))

    def test_sdk_lecture_versionnee(self):
        key = self.ajouter(1)
        with closing(connexion("fictif", "fictif")) as client, Stubber(client) as stub:
            self.s3 = client
            stub.add_response("list_objects_v2", dict(IsTruncated=False, Contents=[
                dict(Key=key, Size=len(JPEG), ETag='"abc"')]), dict(Bucket=PRINCIPAL, Prefix="originals/"))
            stub.add_client_error("get_object", "NoSuchKey", http_status_code=404,
                                  expected_params=dict(Bucket=PRINCIPAL, Key=key, IfMatch='"abc"'))
            v = self.rows[0]["version_secours"][2:]
            stub.add_response("get_object", dict(Body=BytesIO(JPEG), ContentLength=len(JPEG), VersionId=v),
                              dict(Bucket=SECOURS, Key=key, VersionId=v))
            self.assertEqual(self.lancer()["secours"], 1)
            self.assertEqual(self.result[0]["anomalie_principal"], "NoSuchKey")
            stub.assert_no_pending_responses()
