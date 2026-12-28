"""Ephemeral certificates for the private Linux test network only."""
from datetime import datetime, timedelta, timezone
from ipaddress import ip_address
from http.server import ThreadingHTTPServer
import os
import ssl
import subprocess

from localnet import DNS, namespace, need


class TestTLS(ThreadingHTTPServer):
    """Negotiate TLS in each worker, never on the accept loop."""
    def __init__(self, address, handler, context):
        self.context = context
        super().__init__(address, handler)

    def finish_request(self, request, client_address):
        request.settimeout(15)
        try:
            with self.context.wrap_socket(request, server_side=True) as secure:
                super().finish_request(secure, client_address)
        except (ConnectionError, ssl.SSLError, TimeoutError):
            # A client may cancel an unused connection or reject a certificate.
            # Expected requests are checked by the server and the browser.
            pass


def certificates(tmp, env, *names):
    # A short-lived local fixture. Trust belongs exclusively to the empty
    # NSS database below. Never read or modify a desktop certificate store.
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

    need(env["HOME"] == str(tmp) and tmp.is_dir() and tmp.stat().st_uid == os.getuid()
         and namespace("net") != os.environ["ORLA_OUTER_net"], "Private directory and network required")
    need(all(name == DNS or name.endswith(".orla.test") for name in names) and names,
         "Unexpected certificate name")
    identities = [x509.IPAddress(ip_address(name)) if name == DNS else x509.DNSName(name)
                  for name in names]
    now = datetime.now(timezone.utc)

    def identity(label):
        return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, label)])

    def builder(name, issuer, key, ca):
        return (x509.CertificateBuilder().subject_name(identity(name)).issuer_name(issuer)
                .serial_number(x509.random_serial_number()).public_key(key.public_key())
                .not_valid_before(now - timedelta(minutes=5)).not_valid_after(now + timedelta(hours=1))
                .add_extension(x509.BasicConstraints(ca=ca, path_length=0 if ca else None), critical=True))

    root = ec.generate_private_key(ec.SECP256R1())
    leaf = ec.generate_private_key(ec.SECP256R1())
    label = "Orla temporary test fixture"
    authority = builder(label, identity(label), root, True).sign(root, hashes.SHA256())
    page = (builder(names[0], authority.subject, leaf, False)
            .add_extension(x509.SubjectAlternativeName(identities), critical=False)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .sign(root, hashes.SHA256()))
    pem = serialization.Encoding.PEM
    (tmp / "issuer.pem").write_bytes(authority.public_bytes(pem))
    (tmp / "page.pem").write_bytes(page.public_bytes(pem))
    (tmp / "key.pem").write_bytes(leaf.private_bytes(pem, serialization.PrivateFormat.PKCS8,
                                                     serialization.NoEncryption()))
    db = tmp / ".pki/nssdb"
    db.mkdir(parents=True, mode=0o700)
    certutil = ["certutil", "-d", "sql:" + str(db)]
    subprocess.run([*certutil, "-N", "--empty-password"], env=env, check=True)
    subprocess.run([*certutil, "-A", "-n", label, "-t", "C,,", "-i", str(tmp / "issuer.pem")],
                   env=env, check=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(tmp / "page.pem", tmp / "key.pem")
    return context
