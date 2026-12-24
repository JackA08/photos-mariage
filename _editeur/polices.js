"use strict";
const fontFormats = {
  ttf: "truetype",
  otf: "opentype",
  woff: "woff",
  woff2: "woff2",
};
const bundled = {
  "CMU Serif": "cmunrm.ttf",
  "Great Vibes": "GreatVibes-Regular.ttf",
};
const localChecks = new Map();
function fontCSS(live) {
  return project.fonts
    .map(
      (f) =>
        '@font-face { font-family:"' +
        f.family +
        '"; src:url("' +
        (live ? f.data : f.file) +
        '") format("' +
        fontFormats[f.file.split(".").pop()] +
        '"); font-display:swap; }\n',
    )
    .join("");
}
function families(value) {
  return value
    .split(",")
    .map((f) => f.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}
async function availability(name) {
  if (
    [...Object.keys(bundled), ...project.fonts.map((f) => f.family)].some(
      (f) => f.toLowerCase() === name.toLowerCase(),
    )
  )
    return "Embarquée";
  if (
    [
      "serif",
      "sans-serif",
      "monospace",
      "cursive",
      "fantasy",
      "system-ui",
    ].includes(name)
  )
    return "Système";
  if (!localChecks.has(name)) {
    const face = new FontFace("OGProbe", "local(" + JSON.stringify(name) + ")");
    localChecks.set(
      name,
      face.load().then(
        () => "Système",
        () => "Indisponible",
      ),
    );
  }
  return localChecks.get(name);
}
function warnFonts(parent, value) {
  const box = make("small", parent);
  for (const family of families(value)) {
    const tag = make("span", box, family);
    availability(family).then((state) => {
      tag.className =
        state === "Embarquée"
          ? "safe"
          : state === "Système"
            ? "warning"
            : "unavailable";
      tag.textContent =
        (project.fonts.find((f) => f.family === family)?.name || family) +
        " · " +
        state +
        (state === "Système"
          ? " (peut varier selon l’appareil)"
          : state === "Indisponible"
            ? " (substitution)"
            : "");
    });
  }
}
function refreshFonts() {
  const cssText =
    Object.entries(bundled)
      .map(
        ([name, file]) =>
          '@font-face{font-family:"' +
          name +
          '";src:url("/assets/identite/' +
          file +
          '")}',
      )
      .join("") + fontCSS(true);
  if ($("fontStyle").textContent !== cssText)
    $("fontStyle").textContent = cssText;
  const names = new Set([
    ...Object.keys(bundled),
    ...project.fonts.map((f) => f.family),
    "Chillax",
    "Beautiful",
    "Arial",
    "Georgia",
    "Times New Roman",
    "DejaVu Sans",
  ]);
  for (const group of Object.values(project.rules))
    for (const r of Object.values(group))
      if (r["font-family"])
        for (const f of families(r["font-family"])) names.add(f);
  const query = $("localFont").value.trim();
  if (query) names.add(query);
  $("fonts").replaceChildren();
  const list = $("fontList");
  list.replaceChildren();
  for (const family of names) {
    make("option", $("fonts"), family);
    if (!$("fontDialog").open) continue;
    const row = make("div", list);
    row.className = "face";
    const imported = project.fonts.find((f) => f.family === family);
    const use = button(row, "Utiliser", () => {
      $("fontDialog").close();
      change({ "font-family": JSON.stringify(family) });
    });
    use.disabled = true;
    const stateLabel = make("strong", row, (imported?.name || family) + " · ");
    const sample = make("div", row, $("sample").value);
    sample.style.fontFamily = JSON.stringify(family);
    availability(family).then((state) => {
      stateLabel.textContent += state;
      stateLabel.className =
        state === "Embarquée"
          ? "safe"
          : state === "Système"
            ? "warning"
            : "unavailable";
      use.disabled =
        state === "Indisponible" ||
        !selected ||
        !!graphic() ||
        !editing ||
        !validCss("font-family", JSON.stringify(family));
    });
  }
}
async function importFont(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (!Object.hasOwn(fontFormats, ext)) throw Error();
  const bytes = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const id = Array.from(digest.slice(0, 10), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const family = "OG-" + id;
  await new FontFace(family, bytes).load();
  if (project.fonts.some((f) => f.family === family)) return;
  const data = await new Promise((ok, fail) => {
    const reader = new FileReader();
    reader.onerror = fail;
    reader.onload = () => ok(reader.result);
    reader.readAsDataURL(new Blob([bytes], { type: "font/" + ext }));
  });
  if (project.fonts.some((f) => f.family === family)) return;
  remember();
  const font = {
    name: file.name,
    family,
    file: "font-" + id + "." + ext,
    data,
  };
  project = { ...project, fonts: [...project.fonts, font] };
  commit();
}
function setupFonts() {
  $("manageFonts").onclick = () => {
    $("fontDialog").showModal();
    refreshFonts();
  };
  $("localFont").onchange = refreshFonts;
  $("sample").oninput = () =>
    document
      .querySelectorAll(".face div")
      .forEach((el) => (el.textContent = $("sample").value));
  $("uploadFont").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file)
      try {
        await importFont(file);
      } catch {
        alert("Police illisible ou format non pris en charge.");
      }
  };
}
