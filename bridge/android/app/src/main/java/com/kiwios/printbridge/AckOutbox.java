package com.kiwios.printbridge;

import org.json.JSONArray;
import org.json.JSONObject;

/* 1.0.11 · les acquittements qui n'ont pas pu partir.
 *
 * Un « imprimé » perdu (Wi-Fi qui saute juste après l'impression) laissait le
 * ticket « incertain » à la caisse ; un « échec » perdu, un ticket jamais
 * retenté. Ils sont gardés sur la tablette (BridgeStore) et renvoyés, dans
 * l'ordre, avant le poll suivant (BridgeService.flushAcks). Le serveur accepte
 * un « imprimé » tardif sur un ticket incertain (functions/api/print/jobs.js).
 *
 * Aucune dépendance Android : tools/android-bridge-jvm-test.mjs compile et
 * exécute cette classe telle qu'elle est livrée. */
final class AckOutbox {
    static final int MAX = 100;
    static final long TTL_MS = 15 * 60 * 1000L;   // un ticket vit 10 minutes au serveur

    interface Sender { boolean send(JSONObject ack); }

    private AckOutbox() {}

    /* Vrai quand le serveur a tranché : 200, ou un refus définitif (4xx hors
       401, 408 et 429) qu'un nouvel envoi ne changerait pas. */
    static boolean settled(int status) {
        if (status == 200) return true;
        return status >= 400 && status < 500 && status != 401 && status != 408 && status != 429;
    }

    /* La liste plus `ack`, bornée aux MAX plus récents. */
    static JSONArray append(JSONArray list, JSONObject ack) {
        JSONArray next = new JSONArray();
        int n = list == null ? 0 : list.length();
        for (int i = Math.max(0, n + 1 - MAX); i < n; i++) next.put(list.optJSONObject(i));
        next.put(ack);
        return next;
    }

    /* Envoie dans l'ordre et rend ce qui reste. Au premier envoi qui échoue on
       s'arrête (le réseau est encore coupé) : le reste attend le tour suivant.
       Les lignes plus vieilles que TTL_MS ou sans id sont jetées. */
    static JSONArray flush(JSONArray list, long now, Sender sender) {
        JSONArray left = new JSONArray();
        boolean down = false;
        int n = list == null ? 0 : list.length();
        for (int i = 0; i < n; i++) {
            JSONObject a = list.optJSONObject(i);
            if (a == null || a.optString("id").isEmpty()) continue;
            if (now - a.optLong("at", 0L) > TTL_MS) continue;
            if (down || !sender.send(a)) { down = true; left.put(a); }
        }
        return left;
    }
}
