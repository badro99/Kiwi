/* Un port libre, demandé au système. Quatre bancs du pont d'impression en
 * tiraient un du numéro de processus (un sur sept pour print-relay) : lancés
 * côte à côte, deux ponts tombaient parfois sur le même port et l'un
 * imprimait chez l'autre (portail de nuit, 23 déc. 2026). */
import net from 'node:net';

export const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});
