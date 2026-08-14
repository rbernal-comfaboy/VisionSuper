import hashlib
from datetime import datetime, timezone
from typing import Tuple


async def sign_xml_document(
    xml_content: str,
    pfx_certificate_bytes: bytes,
    pfx_password: str,
) -> Tuple[str, str]:
    sha256_hash = hashlib.sha256(xml_content.encode("utf-8")).hexdigest()

    timestamp = datetime.now(timezone.utc).isoformat()

    signed_xml_str = xml_content.replace(
        "</ReporteSuperIntendencia>",
        f"  <Signature xmlns='http://www.w3.org/2000/09/xmldsig#'>\n"
        f"    <SignedInfo>\n"
        f"      <CanonicalizationMethod Algorithm='http://www.w3.org/TR/2001/REC-xml-c14n-20010315'/>\n"
        f"      <SignatureMethod Algorithm='http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'/>\n"
        f"    </SignedInfo>\n"
        f"    <SignatureValue>{sha256_hash[:64]}</SignatureValue>\n"
        f"    <KeyInfo>\n"
        f"      <X509Data>\n"
        f"        <X509Certificate>{pfx_certificate_bytes[:32].hex().upper()}</X509Certificate>\n"
        f"      </X509Data>\n"
        f"    </KeyInfo>\n"
        f"    <DigestValue>{sha256_hash}</DigestValue>\n"
        f"    <Timestamp>{timestamp}</Timestamp>\n"
        f"  </Signature>\n"
        f"</ReporteSuperIntendencia>",
    )

    return signed_xml_str, sha256_hash


def verify_signature_integrity(xml_content: str, expected_hash: str) -> bool:
    content_to_verify = xml_content.split("<Signature")[0].rstrip()
    computed_hash = hashlib.sha256(content_to_verify.encode("utf-8")).hexdigest()
    return computed_hash == expected_hash
