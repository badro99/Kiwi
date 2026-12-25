import Foundation
import Network

/// The outcome of one connection to a printer. `uncertain` means bytes may
/// already be on paper: the till must not send the same ticket another way.
struct SocketOutcome {
    let ok: Bool
    let code: String?
    let message: String?
    let bytes: Int
    let ms: Int
    var uncertain: Bool = false
}

/// One connection to a printer's raw port, with or without a ticket to send.
/// Only Foundation and Network, so tools/printer-socket-swift-test.mjs compiles
/// this very file on macOS and drives it against loopback printers.
///
/// Two deadlines, the same rules as the bridges (bridge/server.js, RelayClient):
///   · connecting: `timeoutMs` (4 s from the till). Nothing has left yet, so a
///     failure here is plain and the till may try another path;
///   · sending: once the connection is ready the ticket gets
///     max(`timeoutMs`, 8 s). Until 9 Dec 2026 the 4 s connect timer also cut a
///     slow send short and answered « timeout », exactly like a printer that was
///     never reached; the till then sent the same ticket through the bridge or the
///     relay, and the customer left with two receipts. A send that fails or runs
///     out of time is now « send-failed » / « send-timeout » with `uncertain`.
final class SocketAttempt {
    static let minimumSendDeadlineMs = 8000

    private let queue = DispatchQueue(label: "com.kiwios.printer-socket.connection")
    private var connection: NWConnection?
    private var finished = false
    private var sending = false
    private var waitingOutcome: (String, String)?
    private let started = DispatchTime.now().uptimeNanoseconds

    func start(host: String, port: UInt16, data: Data?, timeoutMs: Int, completion: @escaping (SocketOutcome) -> Void) {
        guard let endpointPort = NWEndpoint.Port(rawValue: port) else {
            completion(SocketOutcome(ok: false, code: "bad-args", message: "Hôte ou port invalide.", bytes: 0, ms: 0))
            return
        }
        let connection = NWConnection(host: NWEndpoint.Host(host), port: endpointPort, using: .tcp)
        self.connection = connection

        func finish(ok: Bool, code: String? = nil, message: String? = nil, bytes: Int = 0, uncertain: Bool = false) {
            guard !self.finished else { return }
            self.finished = true
            let elapsed = Int((DispatchTime.now().uptimeNanoseconds - self.started) / 1_000_000)
            connection.stateUpdateHandler = nil
            connection.cancel()
            completion(SocketOutcome(ok: ok, code: code, message: message, bytes: bytes, ms: elapsed, uncertain: uncertain))
        }
        func sendFailed() {
            finish(ok: false, code: "send-failed", message: "Connexion coupée pendant l’envoi à l’imprimante.", uncertain: true)
        }

        connection.stateUpdateHandler = { state in
            switch state {
            case .ready:
                guard let payload = data else {
                    finish(ok: true)
                    return
                }
                guard !self.sending else { return }
                self.sending = true
                let sendDeadline = max(timeoutMs, SocketAttempt.minimumSendDeadlineMs)
                self.queue.asyncAfter(deadline: .now() + .milliseconds(sendDeadline)) {
                    finish(ok: false, code: "send-timeout", message: "L’imprimante n’a pas tout reçu à temps.", uncertain: true)
                }
                connection.send(content: payload, completion: .contentProcessed { error in
                    if error != nil { sendFailed() } else { finish(ok: true, bytes: payload.count) }
                })
            case .waiting(let error):
                if self.sending { sendFailed(); return }
                // Waiting also means « no route » (iPad off Wi-Fi). Only the path says
                // whether iOS refused local network access (Apple TN3179). Until
                // 12 Dec 2026 any wait at the timeout read as a refusal, and a refusal
                // stops the till from searching for its printer (Jon's Burgers).
                let mapped = SocketAttempt.localNetworkDenied(connection) ? SocketAttempt.denied : SocketAttempt.map(error)
                self.waitingOutcome = mapped
                // A printer holds one connection at a time and refuses the next. The
                // answer is final: waiting out the timer only kept the ticket 4 s
                // longer before the till's second try (until 25 Dec 2026).
                if mapped.0 == "local-network-denied" || mapped.0 == "refused" {
                    finish(ok: false, code: mapped.0, message: mapped.1)
                }
            case .failed(let error):
                if self.sending { sendFailed(); return }
                let mapped = SocketAttempt.map(error)
                finish(ok: false, code: mapped.0, message: mapped.1)
            default:
                break
            }
        }

        queue.asyncAfter(deadline: .now() + .milliseconds(timeoutMs)) {
            // The connect timer: once the ticket is on its way, the send deadline rules.
            if self.sending { return }
            if SocketAttempt.localNetworkDenied(connection) {
                finish(ok: false, code: SocketAttempt.denied.0, message: SocketAttempt.denied.1)
            } else if let waiting = self.waitingOutcome {
                finish(ok: false, code: waiting.0, message: waiting.1)
            } else {
                finish(ok: false, code: "timeout", message: "Connexion à l'imprimante expirée.")
            }
        }
        connection.start(queue: queue)
    }

    static let denied = ("local-network-denied", "Accès au réseau local non autorisé.")

    /// Call on the connection's queue. True only when iOS itself refused access.
    static func localNetworkDenied(_ connection: NWConnection) -> Bool {
        guard let path = connection.currentPath, path.status != .satisfied else { return false }
        return path.unsatisfiedReason == .localNetworkDenied
    }

    static func map(_ error: NWError) -> (String, String) {
        // kDNSServiceErr_PolicyDenied: the local network policy blocked the lookup.
        if case .dns(let code) = error, code == -65570 { return denied }
        if case .posix(let code) = error {
            switch code {
            case .ETIMEDOUT: return ("timeout", "Connexion à l'imprimante expirée.")
            case .ECONNREFUSED: return ("refused", "Connexion refusée par l'imprimante.")
            case .EACCES, .EPERM: return ("local-network-denied", "Accès au réseau local non autorisé.")
            case .ENETUNREACH, .EHOSTUNREACH, .EHOSTDOWN: return ("unreachable", "Imprimante inaccessible sur ce réseau.")
            default: return ("unreachable", "Connexion réseau impossible.")
            }
        }
        return ("unreachable", "Connexion réseau impossible.")
    }
}
