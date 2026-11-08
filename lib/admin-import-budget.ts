import "server-only";
import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";

export async function claimImportBudget(db: Firestore, uid: string, minimumIntervalMs = 4000) {
  const ref = db.doc(`adminImportBudgets/${uid}`), lease = randomUUID(), now = Date.now();
  await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() ?? {};
    if (Number(old.lockUntil) > now || now - Number(old.lastAt ?? 0) < minimumIntervalMs) throw new AdminError("Aguarde a importação em andamento antes de continuar.", 429);
    const sameWindow = now - Number(old.windowAt ?? 0) < 3600000;
    if (sameWindow && Number(old.count) >= 200) throw new AdminError("Limite de 200 importações por hora atingido. Continue mais tarde.", 429);
    tx.set(ref, { lease, lockUntil: now + 120000, lastAt: now, windowAt: sameWindow ? old.windowAt : now, count: sameWindow ? Number(old.count ?? 0) + 1 : 1 });
  });
  return () => db.runTransaction(async tx => { if ((await tx.get(ref)).data()?.lease === lease) tx.update(ref, { lockUntil: 0 }); });
}
