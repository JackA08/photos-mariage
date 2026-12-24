"use strict";
// Les éléments sont ajoutés en fin de section pour conserver les sélecteurs V1.
const layerKey = (l) => "#" + l.screen + " > #" + l.id;
function graphic(key = selected) {
  return project.layers.find((l) => layerKey(l) === key);
}
function blank() {
  return {
    version: 2,
    legacy: false,
    base: "576ea99",
    rules: { all: {} },
    assets: {},
    references: {},
    layers: [],
    fonts: [],
  };
}
function syncLayers() {
  for (const el of doc.querySelectorAll("[data-og-layer]")) {
    if (!project.layers.some((l) => l.id === el.id)) el.remove();
  }
  for (const l of project.layers) {
    let el = doc.getElementById(l.id);
    if (!el) {
      el = doc.createElement("img");
      el.id = l.id;
      el.alt = "";
      el.dataset.ogLayer = "";
      el.draggable = false;
      el.setAttribute("aria-hidden", "true");
      doc.getElementById(l.screen).append(el);
    }
    const url = project.assets[l.asset];
    if (el.getAttribute("src") !== url) el.src = url;
  }
  // Une annulation peut réintroduire une image au milieu de plusieurs plans égaux.
  for (const screen of new Set(project.layers.map((l) => l.screen))) {
    const parent = doc.getElementById(screen);
    const nodes = project.layers
      .filter((l) => l.screen === screen)
      .map((l) => doc.getElementById(l.id));
    const current = parent.querySelectorAll(":scope > [data-og-layer]");
    if (nodes.some((el, i) => el !== current[i])) parent.append(...nodes);
  }
}
function exportHTML() {
  return [
    "<!-- Base 576ea99. Ajouter chaque image une fois à la fin de la section indiquée. Charger propositions.css après style.css, avec les fichiers du ZIP dans le même dossier. Pour les règles text de projet.json, conserver les enfants HTML et remplacer les fragments texte directs ligne par ligne (placeholder des champs). Conserver le SVG du cœur PR34. -->",
    ...project.layers.map(
      (l) =>
        "<!-- #" +
        l.screen +
        ' -->\n<img id="' +
        l.id +
        '" data-og-layer draggable="false" aria-hidden="true" alt="" src="' +
        l.asset +
        '">',
    ),
  ].join("\n");
}
function layerCSS(live) {
  let result = "";
  for (const l of project.layers) {
    const key = layerKey(l);
    result +=
      key +
      " { position:absolute; inset:0 auto auto 0; pointer-events:none; user-select:none; }\n";
    if (live && editing && !l.locked && effective(key)["z-index"] >= 0)
      result += key + " { pointer-events:auto; cursor:move; }\n";
  }
  return result;
}
function updateLayer(values) {
  remember();
  project = {
    ...project,
    layers: project.layers.map((l) =>
      layerKey(l) === selected ? { ...l, ...values } : l,
    ),
  };
  commit();
}
function createLayer(asset, name, background, ratio) {
  const l = {
    id: "og-" + crypto.randomUUID(),
    screen: scene.value,
    name,
    asset,
    locked: false,
  };
  selected = layerKey(l);
  const rule = {
    x: background ? 0 : 30,
    y: background ? 0 : 60,
    width: background ? "100%" : "160px",
    height: background ? "100%" : num(160 / ratio) + "px",
    "object-fit": background ? "cover" : "contain",
    "z-index": background ? "-2" : "1",
  };
  l.initial = { ...rule };
  const rules = {
    ...project.rules,
    all: { ...project.rules.all, [selected]: rule },
  };
  if (scope() !== "all") {
    rule.hidden = true;
    l.initial.hidden = true;
    rules[scope()] = { ...rules[scope()], [selected]: { hidden: false } };
  }
  project = { ...project, layers: [...project.layers, l], rules };
  panel.parentElement.scrollTop = 0;
}
function copyOrDelete(copy) {
  const l = graphic(),
    key = selected;
  const next = {
    ...l,
    id: "og-" + crypto.randomUUID(),
    name: l.name + " · copie",
    locked: false,
  };
  remember();
  const rules = {};
  for (const [s, group] of Object.entries(project.rules)) {
    rules[s] = { ...group };
    if (!group[key]) continue;
    if (copy) rules[s][layerKey(next)] = { ...group[key] };
    else delete rules[s][key];
  }
  project = {
    ...project,
    rules,
    layers: copy
      ? [...project.layers, next]
      : project.layers.filter((a) => a !== l),
  };
  selected = copy ? layerKey(next) : "";
  commit();
}
function stackList() {
  const stack = $("stack");
  stack.replaceChildren();
  const ordered = project.layers
    .filter((l) => l.screen === scene.value)
    .reverse()
    .sort(
      (a, b) =>
        Number(effective(layerKey(b))["z-index"]) -
        Number(effective(layerKey(a))["z-index"]),
    );
  for (const l of ordered) {
    const key = layerKey(l),
      r = effective(key);
    const b = button(
      stack,
      (l.locked ? "🔒 " : "") + (r.hidden ? "Masqué · " : "") + l.name,
      () => {
        if (!editing) interact(true);
        select(key);
      },
    );
    b.title = "Plan " + r["z-index"];
    b.classList.toggle("primary", key === selected);
  }
}
function layerControls(l, r) {
  const name = make("input", make("label", panel, "Nom du calque"));
  name.id = "layerName";
  name.value = l.name;
  name.disabled = l.locked;
  name.onchange = () => updateLayer({ name: name.value.trim() || l.name });
  button(panel, l.locked ? "Déverrouiller" : "Verrouiller", () =>
    updateLayer({ locked: !l.locked }),
  );
  if (l.locked) {
    make("small", panel, "Déverrouillez pour modifier ce calque.");
    return;
  }
  button(panel, r.hidden ? "Afficher" : "Masquer", () =>
    change({ hidden: !r.hidden }),
  );
  button(panel, "Dupliquer", () => copyOrDelete(true));
  button(panel, "Supprimer", () => copyOrDelete(false));
  const plan = parseInt(r["z-index"], 10) || 0;
  const tools = make("div", panel);
  tools.className = "tools";
  for (const [label, z] of [
    ["Derrière", -2],
    ["Devant", 1],
    ["↓ Reculer", plan - 1],
    ["↑ Avancer", plan + 1],
  ]) {
    button(tools, label, () => change({ "z-index": String(z) }));
  }
  const fit = make("select", make("label", panel, "Ajustement"));
  fit.id = "fit";
  for (const [value, title] of Object.entries({
    contain: "Contenir",
    cover: "Couvrir",
    fill: "Étirer",
    "scale-down": "Proportions · sans agrandir",
    none: "Taille originale",
  })) {
    const opt = make("option", fit, title);
    opt.value = value;
  }
  fit.value = r["object-fit"];
  fit.onchange = () => change({ "object-fit": fit.value });
}
function opacityControl(r) {
  const label = make("label", panel);
  const value = make("output", label);
  const slider = make("input", label);
  slider.id = "alpha";
  slider.type = "range";
  slider.min = 0;
  slider.max = 100;
  slider.value = Math.round(
    Number(r.opacity ?? computed(selected).opacity) * 100,
  );
  function show() {
    value.value = "Opacité · " + slider.value + " %";
  }
  show();
  let moving = false;
  slider.oninput = () => {
    if (!moving) remember();
    moving = true;
    show();
    change({ opacity: String(+slider.value / 100) }, false);
  };
  slider.onchange = () => {
    if (moving) commit();
    else change({ opacity: String(+slider.value / 100) });
  };
}
function replacementControl(el, r) {
  if (
    !el.matches(
      ".monogram,button,h1,h2,p,time,label:not(:has(input)),.ornament",
    )
  )
    return;
  const label = make("label", panel, "Remplacer par une image");
  label.className = "button";
  const input = make("input", label);
  input.type = "file";
  input.hidden = true;
  input.id = "replace";
  input.accept = accept;
  input.onchange = () => readImage(input, "replace");
  if (r.replacement)
    button(panel, "Restaurer le composant", () =>
      change({ replacement: null }),
    );
}
// Le texte reste dans le flux et dans l'arbre d'accessibilité. Le visuel n'intercepte aucun clic.
function replacementCSS(key, rule, live, s) {
  if (!Object.hasOwn(rule, "replacement")) return "";
  const image = rule.replacement;
  if (!image) return "";
  const url = live ? project.assets[image] : image;
  let block =
    key +
    ' { -webkit-text-fill-color:transparent !important; text-shadow:none !important; background-image:url("' +
    url +
    '") !important; background-repeat:no-repeat !important; background-position:center !important; background-size:contain !important; }\n' +
    key +
    " > * { opacity:0 !important; }\n";
  if (s === "all")
    for (const [sz, group] of Object.entries(project.rules)) {
      if (sz !== "all" && group[key]?.replacement === null) {
        const [w, h] = sz.split("x");
        block =
          "@media not all and (width:" +
          w +
          "px) and (height:" +
          h +
          "px){" +
          block +
          "}\n";
      }
    }
  return block;
}
function validateV2(data, check, screens) {
  check(Array.isArray(data.layers) && Array.isArray(data.fonts));
  const ids = new Set();
  for (const l of data.layers) {
    check(
      /^og-[a-f0-9-]{36}$/.test(l.id) &&
        !ids.has(l.id) &&
        screens.includes(l.screen),
    );
    ids.add(l.id);
    check(
      typeof l.name === "string" &&
        typeof l.locked === "boolean" &&
        typeof l.asset === "string" &&
        Object.hasOwn(data.assets, l.asset),
    );
    check(
      typeof data.rules.all[layerKey(l)] === "object" &&
        l.initial &&
        ["x", "y", "width", "height", "object-fit", "z-index"].every((p) =>
          Object.hasOwn(l.initial, p),
        ),
    );
    for (const [p, v] of Object.entries(l.initial)) {
      check(
        p === "hidden"
          ? typeof v === "boolean"
          : ["x", "y"].includes(p)
            ? Number.isFinite(v)
            : ["width", "height", "object-fit", "z-index"].includes(p) &&
              validCss(p, v),
      );
    }
  }
  for (const f of data.fonts) {
    check(
      /^OG-[a-f0-9]{20}$/.test(f.family) &&
        !ids.has(f.family) &&
        typeof f.name === "string",
    );
    ids.add(f.family);
    check(
      /^font-[a-f0-9]{20}\.(ttf|otf|woff2?)$/.test(f.file) &&
        f.file.startsWith("font-" + f.family.slice(3) + "."),
    );
    check(/^data:font\/(ttf|otf|woff2?);base64,[A-Za-z0-9+/=]+$/.test(f.data));
  }
}
// Annuler les seules valeurs ajoutées par la PR 33 avant de rejouer un projet
// complet V1. La PR 34 (cœur SVG) reste active dans les deux versions.
const legacyCSS = `
#accueil {translate:none}
#accueil::before {translate:none;width:var(--canopy-width,min(100%,430px));height:auto}
#accueil::after {translate:none;border-color:currentColor}
#accueil .monogram span {rotate:none;width:auto;height:auto;font-family:inherit;font-weight:inherit;letter-spacing:inherit;margin-left:0;color:inherit}
#accueil .ornament {height:auto;font-size:13px;font-family:inherit;font-weight:inherit;gap:8px;translate:none;color:var(--gold)}
#accueil .event-date {letter-spacing:.19em;translate:none}
#accueil time {font-family:inherit;letter-spacing:inherit}
#accueil h1 {font-family:inherit;translate:none}
#accueil .home-actions {width:auto;height:auto;translate:none}
#accueil .primary .icon {width:22px;height:22px;object-fit:fill}
`;
// Ressources prêtes à insérer, embarquées dans l'export comme un import ordinaire.
async function insertPreset(branch) {
  const screen = scene.value;
  let source =
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="44" viewBox="0 0 300 44"><path d="M1 22 H139 M161 22 H299 M143 22 L150 15 157 22 150 29 Z" stroke="#b4854d" stroke-width="1.5" fill="none"/></svg>';
  if (branch) {
    const response = await fetch("/assets/identite/botanique.webp");
    if (!response.ok) throw Error();
    const blob = await response.blob();
    const data = await new Promise((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok(reader.result);
      reader.onerror = fail;
      reader.readAsDataURL(blob);
    });
    source =
      '<svg xmlns="http://www.w3.org/2000/svg" width="768" height="1024" viewBox="0 0 768 1024"><image width="1536" height="1024" href="' +
      data +
      '"/></svg>';
  }
  if (screen !== scene.value) return;
  const file = new File(
    [source],
    branch ? "Branche botanique.svg" : "Filet doré.svg",
    { type: "image/svg+xml" },
  );
  readImage({ files: [file] }, "layer");
}
