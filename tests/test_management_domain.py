import importlib.util
import json
import socket
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock

spec = importlib.util.spec_from_file_location('management', Path(__file__).resolve().parents[1] / 'deploy/hetzner/activate-management-domain.py')
management = importlib.util.module_from_spec(spec)
spec.loader.exec_module(management)

class ManagementDomainTest(unittest.TestCase):
    def test_dns_requires_only_the_requested_server_address(self):
        for addresses, expected in [([], False), (['1.2.3.4'], False), ([management.EXPECTED_IPV4], True), ([management.EXPECTED_IPV4, '1.2.3.4'], False)]:
            with patch.object(management.socket, 'getaddrinfo', return_value=[(socket.AF_INET, socket.SOCK_STREAM, 0, '', (address, 80)) for address in addresses]):
                self.assertEqual(management.dns_points_here(), expected)
        with patch.object(management.socket, 'getaddrinfo', side_effect=socket.gaierror):
            self.assertFalse(management.dns_points_here())

    def test_missing_dns_does_not_request_certificates_or_change_configuration(self):
        with patch.object(management, 'dns_points_here', return_value=False), patch.object(management, 'command') as command:
            self.assertEqual(management.activate(), 'pending')
            command.assert_not_called()

    def test_ready_domain_is_enabled_only_after_https_health_check(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            files = {key: root / key for key in ['STATE', 'CERTIFICATE', 'TEMPLATE', 'ACTIVE', 'FRONTEND', 'ENVIRONMENT']}
            files['CERTIFICATE'].write_text('certificate-fixture')
            files['TEMPLATE'].write_text('tls configuration')
            files['ACTIVE'].write_text('http configuration')
            files['FRONTEND'].write_text('location = /admin { return 302 /painel; }')
            files['ENVIRONMENT'].write_text('PRIVATE_SETTING="preserve-me"\nADMIN_MANAGEMENT_URL="https://comparacel.com.br/painel"\n')
            with patch.multiple(management, **files), patch.object(management, 'dns_points_here', return_value=True), patch.object(management, 'command') as command, patch.object(management.subprocess, 'run', return_value=MagicMock(returncode=0)), patch.object(management.urllib.request, 'urlopen') as urlopen:
                urlopen.return_value.__enter__.return_value.status = 200
                urlopen.return_value.__enter__.return_value.read.return_value = b'Entrar com Google'
                self.assertEqual(management.activate(), 'activated')
                self.assertEqual(files['ACTIVE'].read_text(), 'tls configuration')
                self.assertIn('location = /admin { return 302 /; }', files['FRONTEND'].read_text())
                self.assertIn('PRIVATE_SETTING="preserve-me"', files['ENVIRONMENT'].read_text())
                self.assertIn('activatedAt', json.loads(files['STATE'].read_text()))
                command.assert_any_call('systemctl', 'disable', '--now', 'comparacel-management-domain.timer')

    def test_invalid_https_rolls_back_and_keeps_the_existing_admin(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            files = {key: root / key for key in ['STATE', 'CERTIFICATE', 'TEMPLATE', 'ACTIVE', 'FRONTEND', 'ENVIRONMENT']}
            files['CERTIFICATE'].write_text('certificate-fixture')
            files['TEMPLATE'].write_text('tls configuration')
            files['ACTIVE'].write_text('http configuration')
            with patch.multiple(management, **files), patch.object(management, 'dns_points_here', return_value=True), patch.object(management, 'command'), patch.object(management.subprocess, 'run', return_value=MagicMock(returncode=0)), patch.object(management.urllib.request, 'urlopen', side_effect=RuntimeError('unhealthy')):
                with self.assertRaises(RuntimeError):
                    management.activate()
                self.assertEqual(files['ACTIVE'].read_text(), 'http configuration')
                self.assertNotIn('activatedAt', json.loads(files['STATE'].read_text()))

if __name__ == '__main__':
    unittest.main()
