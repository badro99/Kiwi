package com.kiwios.printersocket;

import java.io.IOException;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.InetSocketAddress;
import java.net.NoRouteToHostException;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/* Un ticket ESC/POS envoyé tout droit à l'imprimante (port 9100), sans import
 * Android pour que tools/printer-socket-jvm-test.mjs l'exécute sur la JVM.
 *
 * Deux règles, les mêmes que les ponts (bridge/server.js, RelayClient.java) :
 *   · l'écriture a une échéance. setSoTimeout ne borne que les lectures : une
 *     imprimante qui n'avale plus rien bloquait write() sans fin, le fil du
 *     plugin et la promesse de la caisse avec (la panne de Pasta Corner, côté
 *     pont, le 26 nov. 2026). Le chien de garde ferme la prise à l'échéance ;
 *   · une fois l'écriture commencée, un échec est INCERTAIN (`uncertain`) : une
 *     partie du ticket a pu sortir, la caisse ne doit pas le renvoyer par un
 *     autre chemin. Une connexion qui échoue reste un échec franc. */
final class SocketSend {
    /** Une écriture n'a jamais moins de 8 s, comme dans les ponts. */
    static final int MIN_WRITE_DEADLINE_MS = 8000;

    private static final ScheduledExecutorService WATCHDOG = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "kiwi-printer-socket-watchdog");
        t.setDaemon(true);
        return t;
    });

    static final class Result {
        final boolean ok;
        final String code;
        final String message;
        final int bytes;
        final boolean uncertain;
        final int ms;

        Result(boolean ok, String code, String message, int bytes, boolean uncertain, int ms) {
            this.ok = ok; this.code = code; this.message = message; this.bytes = bytes; this.uncertain = uncertain; this.ms = ms;
        }
    }

    private SocketSend() {}

    static Socket connect(String host, int port, int timeoutMs) throws IOException {
        Socket socket = new Socket();
        try {
            socket.connect(new InetSocketAddress(host, port), timeoutMs);
            socket.setSoTimeout(timeoutMs);
            return socket;
        } catch (IOException | RuntimeException error) {
            try { socket.close(); } catch (Exception ignored) {}
            throw error;
        }
    }

    static Result send(String host, int port, byte[] data, int timeoutMs) {
        long started = System.nanoTime();
        Socket socket;
        try {
            socket = connect(host, port, timeoutMs);
        } catch (Exception error) {
            return failure(error, false, started);
        }
        final Socket guarded = socket;
        final AtomicBoolean fired = new AtomicBoolean(false);
        ScheduledFuture<?> guard = WATCHDOG.schedule(() -> {
            fired.set(true);
            try { guarded.close(); } catch (Exception ignored) {}
        }, Math.max(timeoutMs, MIN_WRITE_DEADLINE_MS), TimeUnit.MILLISECONDS);
        try {
            OutputStream output = socket.getOutputStream();
            output.write(data);
            output.flush();
        } catch (Exception error) {
            if (fired.get()) return new Result(false, "send-timeout", "L’imprimante n’a pas tout reçu à temps.", 0, true, elapsed(started));
            return new Result(false, "send-failed", "Connexion coupée pendant l’envoi à l’imprimante.", 0, true, elapsed(started));
        } finally {
            guard.cancel(false);
            try { socket.close(); } catch (Exception ignored) {}
        }
        if (fired.get()) return new Result(false, "send-timeout", "L’imprimante n’a pas tout reçu à temps.", 0, true, elapsed(started));
        return new Result(true, null, null, data.length, false, elapsed(started));
    }

    /** Ce que la caisse lit d'un échec sans octet envoyé. */
    static Result failure(Exception error, boolean uncertain, long started) {
        String code, message;
        if (error instanceof SocketTimeoutException) { code = "timeout"; message = "Connexion à l'imprimante expirée."; }
        else if (error instanceof ConnectException) { code = "refused"; message = "Connexion refusée par l'imprimante."; }
        else if (error instanceof NoRouteToHostException || error instanceof UnknownHostException) { code = "unreachable"; message = "Imprimante inaccessible sur ce réseau."; }
        else if (error instanceof SecurityException) { code = "local-network-denied"; message = "Accès au réseau local non autorisé."; }
        else { code = "unreachable"; message = "Connexion réseau impossible."; }
        return new Result(false, code, message, 0, uncertain, elapsed(started));
    }

    private static int elapsed(long started) {
        return (int) ((System.nanoTime() - started) / 1_000_000L);
    }
}
