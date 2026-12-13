import { prepare, share } from "./batch.mjs";

// Uniquement pour une API de recette explicitement autorisée.
const testApi = "";
const element = id => document.getElementById(id);
const source = element("source");
const status = element("status");
const details = element("details");
const send = element("share");
let files = [];

function clearBatch() {
  files = [];
  send.disabled = true;
  details.replaceChildren();
  status.textContent = "";
}

function busy(value) {
  source.disabled = element("prepare").disabled = element("clear").disabled = value;
  send.disabled = value || files.length !== 5;
}

function fixtures(type) {
  return {
    listGallery: () => ({ photos: [1,2,3,4,5].map(id => ({ id })) }),
    getPhotoAccess: id => ({ url: 'https://fixture.invalid/' + id, contentType: type }),
    async read(url) {
      const n = Number(url.slice(-1));
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 800;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = 'hsl(' + n * 65 + ',45%,30%)';
      ctx.fillRect(0,0,800,800);
      ctx.fillStyle = 'white';
      ctx.font = '110px sans-serif';
      ctx.fillText('O&G  ' + n, 190, 440);
      return new Response(await new Promise(resolve => canvas.toBlob(resolve, type)));
    }
  };
}

if (testApi) {
  source.options[2].disabled = false;
  source.options[2].textContent = "Galerie de recette · 5 premiers originaux";
}
source.onchange = element("clear").onclick = clearBatch;
if (!isSecureContext || !navigator.share || !navigator.canShare) {
  element("prepare").disabled = source.disabled = element("clear").disabled = true;
  status.textContent = "Partage de fichiers indisponible. Vérifiez HTTPS et le navigateur.";
}

element("prepare").onclick = async () => {
  clearBatch();
  busy(true);
  status.textContent = "Préparation…";
  try {
    const api = source.value === "gallery"
      ? OGApiClient.create({ provider: "scaleway", baseUrl: testApi })
      : fixtures("image/" + source.value);
    const batch = await prepare(api, api.read, (file, total) => {
      const item = document.createElement("li");
      item.textContent = file.name + " · " + file.size + " octets";
      details.append(item);
      status.textContent = "Total chargé · " + total + " octets";
    });
    if (navigator.canShare({ files: batch })) {
      files = batch;
      status.textContent += " · Lot prêt.";
    } else {
      status.textContent += " · Lot refusé par le navigateur.";
    }
  } catch (error) {
    status.textContent = "Préparation interrompue. " +
      (["Cinq", "Format", "Lot"].includes(error.message?.split(" ")[0])
        ? error.message : "Vérifiez l’accès, le réseau et le type des images.");
  } finally { busy(false); }
};

element("share").onclick = async () => {
  busy(true);
  try {
    await share(files);
    clearBatch();
    status.textContent = "Partage terminé. Enregistrement à vérifier dans Photos.";
  } catch (error) {
    status.textContent = ({
      AbortError: "Annulation ou aucune destination disponible.",
      NotAllowedError: "Partage bloqué. Vérifiez les permissions et retouchez Partager.",
      NotSupportedError: "Ce lot ne peut pas être partagé."
    })[error.name] || "Échec du partage. Réessayez ou libérez le lot.";
  } finally { busy(false); }
};
