import unittest
from unittest.mock import patch
import service
class Boundaries(unittest.TestCase):
    def test_private_addresses(self):
        for address in ['127.0.0.1','10.0.0.1','169.254.169.254','::1','fc00::1']:
            with patch('socket.getaddrinfo',return_value=[(None,None,None,None,(address,443))]):
                with self.assertRaises(ValueError): service.public_target('https://example.org/')
    def test_protocol_credentials_and_ports(self):
        for url in ['http://example.org','file:///etc/passwd','https://user:pass@example.org','https://example.org:8080']:
            with self.assertRaises(ValueError): service.public_target(url)
    def test_mixed_dns_is_rejected(self):
        with patch('socket.getaddrinfo',return_value=[(None,None,None,None,('8.8.8.8',443)),(None,None,None,None,('127.0.0.1',443))]):
            with self.assertRaises(ValueError): service.public_target('https://example.org')
    def test_query_bound(self):
        for q in ['', 'x'*801, None]:
            with self.assertRaises(ValueError): service.search(q)
if __name__=='__main__': unittest.main()
