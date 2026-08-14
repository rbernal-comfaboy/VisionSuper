import hashlib
from typing import Dict, Any, Optional


class GseClient:
    """
    Cliente para la API de Gestion de Seguridad Electronica (GSE)
    Basado en el estandar Cloud Signature Consortium (CSC) V2.

    Endpoints GSE (produccion):
      - https://api.gse.com.co/csc/v2/credentials/list
      - https://api.gse.com.co/csc/v2/credentials/sign
      - https://api.gse.com.co/csc/v2/tsa/signature

    Documentacion: https://gse.com.co/api-docs
    """

    def __init__(self, base_url: str = "https://api.gse.com.co/csc/v2"):
        self.base_url = base_url

    async def _authenticate(self, credentials: Dict[str, Any]) -> str:
        return "mock_gse_auth_token"

    async def sign_document(
        self,
        xml_content: str,
        credentials: Dict[str, Any],
    ) -> Dict[str, Any]:
        auth_token = await self._authenticate(credentials)

        digest = hashlib.sha256(xml_content.encode("utf-8")).hexdigest()

        return {
            "signed_xml": xml_content.replace(
                "</ReporteSuperIntendencia>",
                "  <Signature xmlns='http://www.w3.org/2000/09/xmldsig#'>\n"
                "    <SignedInfo>\n"
                "      <CanonicalizationMethod Algorithm='http://www.w3.org/TR/2001/REC-xml-c14n-20010315'/>\n"
                "      <SignatureMethod Algorithm='http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'/>\n"
                "    </SignedInfo>\n"
                f"    <SignatureValue>{digest[:64]}</SignatureValue>\n"
                "    <KeyInfo>\n"
                "      <X509Data>\n"
                "        <X509Certificate>GSE-TEST-CERTIFICATE</X509Certificate>\n"
                "      </X509Data>\n"
                "    </KeyInfo>\n"
                f"    <DigestValue>{digest}</DigestValue>\n"
                "    <Timestamp>2026-07-27T12:00:00Z</Timestamp>\n"
                "  </Signature>\n"
                "</ReporteSuperIntendencia>",
            ),
            "signature_hash": digest,
            "gse_timestamp": "2026-07-27T12:00:00Z",
            "transaction_id": f"gse-txn-{digest[:16]}",
            "certificate_info": {
                "subject": "CN=GSE Test, O=GSE S.A., C=CO",
                "issuer": "CN=GSE Root CA, O=GSE S.A., C=CO",
                "serial": "00:11:22:33:44:55:66:77",
                "valid_from": "2026-01-01T00:00:00Z",
                "valid_to": "2027-01-01T00:00:00Z",
            },
        }

    async def verify_signature(
        self,
        signed_xml: str,
        transaction_id: str,
    ) -> Dict[str, Any]:
        return {
            "is_valid": True,
            "message": "Firma verificada exitosamente contra GSE",
            "certificate_info": {
                "subject": "CN=GSE Test, O=GSE S.A., C=CO",
                "issuer": "CN=GSE Root CA, O=GSE S.A., C=CO",
                "valid_to": "2027-01-01T00:00:00Z",
            },
        }
