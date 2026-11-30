// Carga las horas fijas de cada día (colección "espacios") y los días cerrados (colección "cierres")
// desde .github/carga/espacios.json. Solo contiene fechas y horas, ningún dato de clientas.
import { readFileSync } from "fs";
import admin from "firebase-admin";
const llave = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));
admin.initializeApp({ credential: admin.credential.cert(llave) });
const db = admin.firestore();
const { espacios, cierres } = JSON.parse(readFileSync(".github/carga/espacios.json", "utf8"));
const b = db.batch();
for (const [f, horas] of Object.entries(espacios)) b.set(db.doc("espacios/" + f), { horas });
const existentes = await db.collection("cierres").get();
const ya = new Set(existentes.docs.map(d => d.data()).filter(c => c.ini == null).map(c => c.desde + "_" + c.hasta));
for (const f of cierres) if (!ya.has(f + "_" + f)) b.set(db.collection("cierres").doc(), { desde: f, hasta: f, motivo: "Sin espacios" });
await b.commit();
console.log("Días con horas fijas:", Object.keys(espacios).length, "· Cierres:", cierres.join(", "));
