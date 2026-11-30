// Pasa a la página los videos nuevos de la carpeta "Videos" del Drive (cada pocos minutos).
// Usa la cuenta de servicio de Firebase (secreto FIREBASE_SERVICE_ACCOUNT); la carpeta tiene que estar
// compartida con el correo de esa cuenta (solo lectura). Los videos se quedan en el Drive.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, statSync, existsSync, readdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { createSign } from "node:crypto";

const CARPETA = "19cjWCoSguZaDYBooTuvedEo4olwqbLzN";
const REG = ".github/drive-procesadas.txt";
const sh = c => execSync(c, { stdio: "inherit" });
const llave = JSON.parse(process.env.LLAVE);

// Token de Google con la cuenta de servicio (solo lectura del Drive)
const b64u = b => Buffer.from(b).toString("base64url");
const ahora = Math.floor(Date.now() / 1000);
const cab = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
const cuerpo = b64u(JSON.stringify({ iss: llave.client_email, scope: "https://www.googleapis.com/auth/drive.readonly", aud: "https://oauth2.googleapis.com/token", iat: ahora, exp: ahora + 3600 }));
const firma = createSign("RSA-SHA256").update(cab + "." + cuerpo).sign(llave.private_key).toString("base64url");
const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${cab}.${cuerpo}.${firma}` }) });
const tok = (await tr.json()).access_token;
if (!tok) { console.log("No se pudo entrar a Google Drive."); process.exit(1); }
const H = { Authorization: "Bearer " + tok };

const q = encodeURIComponent(`'${CARPETA}' in parents and mimeType contains 'video/' and trashed = false`);
const lr = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime,size)&pageSize=100`, { headers: H });
const lista = await lr.json();
if (!lista.files) { console.log("No se pudo leer la carpeta:", JSON.stringify(lista).slice(0, 300), "\nComparte la carpeta Videos con", llave.client_email); process.exit(1); }

const reg = readFileSync(REG, "utf8");
const vistos = new Map(reg.split("\n").filter(l => l && !l.startsWith("#")).map(l => { const [id, mod] = l.split(" · "); return [id.trim(), (mod || "").trim()]; }));
const nuevos = lista.files.filter(f => vistos.get(f.id) !== f.modifiedTime);
if (!nuevos.length) { console.log("Sin videos nuevos."); process.exit(0); }

mkdirSync("img/videos", { recursive: true });
let html = readFileSync("index.html", "utf8");
const usados = () => readdirSync("img/videos").map(n => +(n.match(/^v-(\d+)\.mp4$/)?.[1] || 0));
const hechos = [];
for (const f of nuevos) {
  const previo = reg.split("\n").find(l => l.startsWith(f.id + " "));
  const rutaPrev = previo?.match(/→ (img\/videos\/v-\d+)\.mp4/)?.[1];
  if (+f.size > 1.5e9) { appendFileSync(REG, `${f.id} · ${f.modifiedTime} · Videos → ignorado (más de 1,5 GB)\n`); continue; }
  console.log("Bajando", f.name);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, { headers: H });
  if (!r.ok) { console.log("No se pudo bajar", f.name, r.status); continue; }
  writeFileSync("/tmp/original", Buffer.from(await r.arrayBuffer()));
  const base = rutaPrev || `img/videos/v-${Math.max(0, ...usados()) + 1}`;
  const audio = execSync("ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 /tmp/original").toString().trim() ? "-c:a aac -b:a 96k" : "-an";
  for (const crf of [28, 31, 34]) {
    sh(`ffmpeg -y -loglevel error -i /tmp/original -t 60 -vf "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'" -c:v libx264 -crf ${crf} -preset slow -profile:v main -pix_fmt yuv420p -movflags +faststart ${audio} ${base}.mp4`);
    if (statSync(`${base}.mp4`).size < 15e6) break;
  }
  sh(`ffmpeg -y -loglevel error -ss 1 -i ${base}.mp4 -frames:v 1 -vf "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'" -q:v 4 ${base}.jpg`);
  const titulo = /^(img|vid|video|pxl|mov|wa|screen|grabaci)[\W_]*\d|^\d|^[0-9a-f-]{20,}/i.test(f.name) ? "" : f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 60);
  if (!rutaPrev) html = html.replace("const VIDEOS = [", `const VIDEOS = [\n  { url:"${base}.mp4", poster:"${base}.jpg", titulo:${JSON.stringify(titulo)} },`);
  const linea = `${f.id} · ${f.modifiedTime} · Videos → ${base}.mp4${titulo ? ` (${titulo})` : ""}`;
  if (previo) writeFileSync(REG, readFileSync(REG, "utf8").replace(previo, linea)); else appendFileSync(REG, linea + "\n");
  hechos.push(titulo || f.name);
}
if (!hechos.length) process.exit(0);
writeFileSync("index.html", html);
const sw = readFileSync("sw.js", "utf8").replace(/cs-v(\d+)/, (_, n) => "cs-v" + (+n + 1)); writeFileSync("sw.js", sw);
sh('git config user.name "RBM Solutions (automático)" && git config user.email "rbmsolutions819@users.noreply.github.com"');
sh(`git add img/videos index.html sw.js ${REG}`);
sh(`git commit -m ${JSON.stringify("Videos nuevos del Drive: " + hechos.join(", "))}`);
sh("git push origin HEAD:main && git push origin HEAD:pagina-nueva");
console.log("Publicados:", hechos.join(", "));
