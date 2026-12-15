"""Fenêtre locale. Aucun serveur web, aucune télémétrie."""
from contextlib import closing
import base64
import csv
import json
import os
from pathlib import Path
from queue import Empty, Queue
import subprocess
from threading import Event, Thread
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

from botocore.exceptions import ClientError
from recuperer import executer
from stockage import connexion


def coffre(valeur, ouvrir=False):
    # DPAPI de Windows, lié au compte courant. Aucun secret sur la ligne de commande.
    commande = """
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security
    $data = [Convert]::FromBase64String([Console]::ReadLine())
    $result = [Security.Cryptography.ProtectedData]::ACTION(
        $data, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Write([Convert]::ToBase64String($result))
    """.replace("ACTION", "Unprotect" if ouvrir else "Protect")
    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    result = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command", commande],
                            input=base64.b64encode(valeur)+b"\n", capture_output=True,
                            timeout=20, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    return base64.b64decode(result.stdout.strip(), validate=True)


def resume(s):
    return (f"{s['telechargees']} téléchargées   •   {s['locales']} déjà vérifiées   •   "
            f"{s['restantes']} restantes   •   {s['erreurs']} erreurs\n"
            f"{s['secours']} récupérées du secours   •   {s['orphelines']} sans fiche SQL   •   "
            f"{s['anomalies']} anomalies du principal")


class Fenetre:
    def __init__(self, win):
        self.win = win
        win.title("O&G  |  Récupération des originaux")
        win.columnconfigure(0, weight=1)
        self.file = Path(os.environ["LOCALAPPDATA"]) / "OG-Originaux" / "acces.dat"
        self.stop, self.queue = Event(), Queue()
        self.actif = False
        self.csv, self.dest, self.acces, self.secret = [tk.StringVar() for _ in range(4)]
        self.memo = tk.BooleanVar()
        if self.file.exists():
            try:
                a, b = json.loads(coffre(self.file.read_bytes(), True))
                self.acces.set(a)
                self.secret.set(b)
                self.memo.set(True)
            except Exception:
                messagebox.showwarning("Accès", "Accès local illisible. Saisissez de nouveau les clés.")
        f = ttk.Frame(win, padding=24)
        f.grid(sticky="ew")
        f.columnconfigure(0, weight=1)
        ttk.Label(f, text="Récupérer les photos du mariage", font=("Segoe UI", 17, "bold")).grid(sticky="w")
        ttk.Label(f, text="Lecture seule  •  Originaux et photos retirées  •  Contrôle SHA-256").grid(sticky="w")
        self.champs = []
        for i, (titre, var) in enumerate(zip(
                ["1   Inventaire CSV exporté depuis DBeaver", "2   Dossier local ou disque externe",
                 "3   Clé d’accès Scaleway en lecture seule", "Clé secrète"],
                [self.csv, self.dest, self.acces, self.secret])):
            ttk.Label(f, text=titre).grid(sticky="w", pady=(12, 3))
            field = ttk.Entry(f, textvariable=var, width=68, show="•" if i >= 2 else "")
            field.grid(sticky="ew")
            self.champs.append(field)
            if i < 2:
                btn = ttk.Button(f, text="Choisir…", command=lambda pos=i: self.choisir(pos))
                btn.grid(row=3+2*i, column=1, padx=(10, 0))
                self.champs.append(btn)
        memo = ttk.Checkbutton(f, text="Mémoriser les clés chiffrées sur ce compte Windows", variable=self.memo)
        memo.grid(sticky="w", pady=9)
        self.champs.append(memo)
        self.go = ttk.Button(f, text="Télécharger ou reprendre", command=self.depart)
        self.go.grid(sticky="ew", ipady=5)
        self.pause = ttk.Button(f, text="Arrêter", command=self.arreter, state="disabled")
        self.pause.grid(row=11, column=1, padx=(10, 0))
        self.bar = ttk.Progressbar(f)
        self.bar.grid(sticky="ew", columnspan=2, pady=14)
        self.etat = ttk.Label(f, text="Choisissez les fichiers et les accès.", wraplength=570)
        self.etat.grid(sticky="w", columnspan=2)
        self.nombre = ttk.Label(f, text="\n")
        self.nombre.grid(sticky="w", columnspan=2, pady=6)
        win.protocol("WM_DELETE_WINDOW", self.fermer)
        win.after(120, self.poll)

    def choisir(self, i):
        if i:
            path = filedialog.askdirectory()
        else:
            path = filedialog.askopenfilename(filetypes=[("Inventaire", "*.csv")])
        if path:
            (self.dest if i else self.csv).set(path)

    def arreter(self):
        self.stop.set()
        self.etat.config(text="Arrêt demandé. Attendez la fin de la lecture en cours…")

    def fermer(self):
        if self.actif:
            self.arreter()
        else:
            self.win.destroy()

    def boutons(self, actif):
        self.actif = actif
        for item in self.champs + [self.go]:
            item.config(state="disabled" if actif else "normal")
        self.pause.config(state="normal" if actif else "disabled")

    def depart(self):
        args = [v.get().strip() for v in (self.csv, self.dest, self.acces, self.secret)]
        src, dest = map(Path, args[:2])
        if not all(args) or not src.is_file() or not dest.is_dir() or not dest.is_absolute():
            messagebox.showerror("Choix incomplet", "Vérifiez le CSV, le dossier et les deux clés.")
            return
        roots = [Path(os.environ[k]).resolve() for k in ("OneDrive", "OneDriveConsumer", "OneDriveCommercial")
                 if os.environ.get(k)]
        if dest.resolve().drive.startswith("\\\\") or any(dest.resolve().is_relative_to(p) for p in roots):
            messagebox.showerror("Destination", "Choisissez un disque local hors de OneDrive.")
            return
        self.stop.clear()
        self.boutons(True)
        self.bar.config(value=0)
        self.etat.config(text="Préparation…")
        self.nombre.config(text="\n")
        Thread(target=self.travail, args=(*args, self.memo.get()), daemon=False).start()

    def travail(self, src, dest, a, b, memo):
        try:
            if memo:
                self.file.parent.mkdir(parents=True, exist_ok=True)
                self.file.write_bytes(coffre(json.dumps([a, b]).encode()))
            else:
                self.file.unlink(missing_ok=True)
            with closing(connexion(a, b)) as client:
                fin, path, stats = executer(client, src, Path(dest), self.stop,
                                           lambda m, s: self.queue.put(("info", m, s)))
            self.queue.put(("fin", fin, resume(stats) + (f"\n\nRapport dans la destination : {path.name}" if path else "")))
        except (ValueError, csv.Error) as exc:
            self.queue.put(("erreur", "Vérifiez l’inventaire et le chemin.", str(exc)))
        except ClientError as exc:
            self.queue.put(("erreur", "Vérifiez la clé et ses droits de lecture.", exc.response["Error"]["Code"]))
        except Exception as exc:
            self.queue.put(("erreur", "Vérifiez le réseau, le disque et les accès locaux.", type(exc).__name__))

    def poll(self):
        try:
            while True:
                type_, msg, data = self.queue.get_nowait()
                if type_ == "info":
                    self.bar.config(maximum=max(data["total"], 1), value=data["total"]-data["restantes"])
                    self.nombre.config(text=resume(data))
                    self.etat.config(text=msg)
                else:
                    self.boutons(False)
                    self.etat.config(text=msg)
                    dialog = messagebox.showerror if type_ == "erreur" else messagebox.showinfo
                    dialog("O&G", msg + "\n\n" + data)
        except Empty:
            self.win.after(120, self.poll)


if __name__ == "__main__":
    root = tk.Tk()
    Fenetre(root)
    root.mainloop()
