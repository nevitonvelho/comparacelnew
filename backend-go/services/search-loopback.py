#!/usr/bin/env python3
"""Expose the existing private search service only on the API's loopback.

Keep the Go/Node HTTPS-or-loopback URL policy intact; do not publish this port.
"""
import select
import socket
import socketserver
import threading

LIMIT = threading.BoundedSemaphore(16)

def connect_upstream():
    return socket.create_connection(('opensearch', 9200), timeout=5)

class Proxy(socketserver.BaseRequestHandler):
    def handle(self):
        if not LIMIT.acquire(blocking=False):
            return
        try:
            with connect_upstream() as upstream:
                upstream.settimeout(10)
                self.request.settimeout(10)
                peers = {self.request: upstream, upstream: self.request}
                while peers:
                    readable, _, _ = select.select(list(peers), [], [], 120)
                    if not readable:
                        return
                    for source in readable:
                        target = peers[source]
                        data = source.recv(65536)
                        if not data:
                            try:
                                target.shutdown(socket.SHUT_WR)
                            except OSError:
                                pass
                            del peers[source]
                        else:
                            target.sendall(data)
        except OSError:
            # Never print request contents, credentials or search terms.
            pass
        finally:
            LIMIT.release()

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

if __name__ == '__main__':
    with Server(('127.0.0.1', 9200), Proxy) as server:
        server.serve_forever()
