import importlib.util
from pathlib import Path
import socket
import socketserver
import threading
import unittest

spec = importlib.util.spec_from_file_location('proxy', Path(__file__).resolve().parents[1] / 'services/search-loopback.py')
proxy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(proxy)

class Echo(socketserver.BaseRequestHandler):
    def handle(self):
        data = bytearray()
        while True:
            chunk = self.request.recv(4096)
            if not chunk:
                break
            data.extend(chunk)
        self.request.sendall(b'HTTP/1.1 200 OK\r\n\r\n' + data)

class LoopbackProxy(unittest.TestCase):
    def test_transparent_binary_forwarding_and_half_close(self):
        with socketserver.ThreadingTCPServer(('127.0.0.1', 0), Echo) as backend:
            thread = threading.Thread(target=backend.serve_forever, daemon=True)
            thread.start()
            original = proxy.connect_upstream
            proxy.connect_upstream = lambda: socket.create_connection(backend.server_address, timeout=3)
            try:
                with proxy.Server(('127.0.0.1', 0), proxy.Proxy) as server:
                    runner = threading.Thread(target=server.serve_forever, daemon=True)
                    runner.start()
                    try:
                        with socket.create_connection(server.server_address, timeout=3) as client:
                            value = b'POST /fixture/_search HTTP/1.1\r\nAuthorization: Basic fixture\r\n\r\n\x00\xffbinary'
                            client.sendall(value)
                            client.shutdown(socket.SHUT_WR)
                            reply = bytearray()
                            while True:
                                data = client.recv(4096)
                                if not data:
                                    break
                                reply.extend(data)
                            self.assertEqual(bytes(reply), b'HTTP/1.1 200 OK\r\n\r\n' + value)
                    finally:
                        server.shutdown()
                        runner.join()
            finally:
                proxy.connect_upstream = original
                backend.shutdown()
                thread.join()

if __name__ == '__main__':
    unittest.main()
