"""Seules opérations distantes : ListObjectsV2 et GetObject, à Paris."""
import os

PRINCIPAL = "og-mariage-photos"
SECOURS = "og-mariage-backup-2026"
PREFIXE = "originals/"


def connexion(acces, secret):
    # Ne pas charger un profil AWS, une adresse de service ou un rôle de la machine.
    os.environ.update(AWS_CONFIG_FILE=os.devnull, AWS_SHARED_CREDENTIALS_FILE=os.devnull,
                      AWS_EC2_METADATA_DISABLED="true")
    import boto3
    from botocore.config import Config
    return boto3.session.Session(
        aws_access_key_id=acces, aws_secret_access_key=secret, region_name="fr-par"
    ).client("s3", endpoint_url="https://s3.fr-par.scw.cloud", verify=True,
             config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                           retries={"mode": "standard", "total_max_attempts": 3},
                           connect_timeout=7, read_timeout=35, proxies={}))


def lister(client):
    pages = client.get_paginator("list_objects_v2").paginate(Bucket=PRINCIPAL, Prefix=PREFIXE)
    for page in pages:
        for obj in page.get("Contents", []):
            if obj["Key"].startswith(PREFIXE):
                yield obj["Key"], obj["Size"], obj.get("ETag", "")


def lire(client, ligne, secours):
    if secours:
        return client.get_object(Bucket=SECOURS, Key=ligne["cle_secours"],
                                 VersionId=ligne["version_secours"][2:])
    args = dict(Bucket=PRINCIPAL, Key=ligne["cle"])
    if ligne.get("etag"):
        args["IfMatch"] = ligne["etag"]
    return client.get_object(**args)
