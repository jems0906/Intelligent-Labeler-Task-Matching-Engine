from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import base64
import hashlib
import hmac
import json
import secrets
from threading import RLock
import time
from typing import Any
from uuid import uuid4


@dataclass(slots=True)
class AuthUser:
    user_id: str
    name: str
    email: str
    created_at: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "user_id": self.user_id,
            "name": self.name,
            "email": self.email,
            "created_at": self.created_at,
        }


class AuthReportService:
    def __init__(self, storage_path: str, secret_key: str) -> None:
        self.storage_path = Path(storage_path)
        self.secret_key = secret_key.encode("utf-8")
        self.lock = RLock()
        self.storage_path.parent.mkdir(parents=True, exist_ok=True)
        self._ensure_store()

    def _ensure_store(self) -> None:
        if not self.storage_path.exists():
            self._write_store({"users": [], "reports": []})

    def _read_store(self) -> dict[str, Any]:
        with self.lock:
            if not self.storage_path.exists():
                return {"users": [], "reports": []}
            return json.loads(self.storage_path.read_text(encoding="utf-8"))

    def _write_store(self, payload: dict[str, Any]) -> None:
        with self.lock:
            self.storage_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def _hash_password(self, password: str, salt: str | None = None) -> dict[str, str]:
        salt = salt or secrets.token_hex(16)
        digest = hashlib.sha256(f"{salt}:{password}".encode("utf-8")).hexdigest()
        return {"salt": salt, "digest": digest}

    def _verify_password(self, password: str, salt: str, digest: str) -> bool:
        candidate = self._hash_password(password=password, salt=salt)["digest"]
        return hmac.compare_digest(candidate, digest)

    def _create_token(self, user: AuthUser) -> str:
        payload = {
            "user_id": user.user_id,
            "email": user.email,
            "exp": int(time.time()) + 60 * 60 * 12,
        }
        payload_encoded = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("utf-8")
        signature = hmac.new(self.secret_key, payload_encoded.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{payload_encoded}.{signature}"

    def _decode_token(self, token: str) -> dict[str, Any]:
        try:
            payload_encoded, signature = token.split(".", 1)
        except ValueError as exc:
            raise ValueError("Invalid token format") from exc

        expected_signature = hmac.new(self.secret_key, payload_encoded.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected_signature):
            raise ValueError("Invalid token signature")

        payload = json.loads(base64.urlsafe_b64decode(payload_encoded.encode("utf-8")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            raise ValueError("Token expired")
        return payload

    def register(self, name: str, email: str, password: str) -> dict[str, Any]:
        store = self._read_store()
        normalized_email = email.strip().lower()
        if any(item["email"] == normalized_email for item in store["users"]):
            raise ValueError("An account with that email already exists")

        password_record = self._hash_password(password)
        user = AuthUser(
            user_id=f"usr_{uuid4().hex[:10]}",
            name=name.strip(),
            email=normalized_email,
            created_at=time.time(),
        )
        store["users"].append({**user.to_dict(), **password_record})
        self._write_store(store)
        return {"user": user.to_dict(), "access_token": self._create_token(user)}

    def login(self, email: str, password: str) -> dict[str, Any]:
        store = self._read_store()
        normalized_email = email.strip().lower()
        for item in store["users"]:
            if item["email"] == normalized_email and self._verify_password(password, item["salt"], item["digest"]):
                user = AuthUser(
                    user_id=item["user_id"],
                    name=item["name"],
                    email=item["email"],
                    created_at=item["created_at"],
                )
                return {"user": user.to_dict(), "access_token": self._create_token(user)}
        raise ValueError("Invalid email or password")

    def current_user(self, token: str) -> dict[str, Any]:
        payload = self._decode_token(token)
        store = self._read_store()
        for item in store["users"]:
            if item["user_id"] == payload["user_id"]:
                return {
                    "user_id": item["user_id"],
                    "name": item["name"],
                    "email": item["email"],
                    "created_at": item["created_at"],
                }
        raise ValueError("User not found")

    def save_report(
        self,
        user_id: str,
        name: str,
        description: str,
        report_type: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        store = self._read_store()
        report = {
            "report_id": f"rpt_{uuid4().hex[:10]}",
            "user_id": user_id,
            "name": name.strip(),
            "description": description.strip(),
            "report_type": report_type,
            "payload": payload,
            "created_at": time.time(),
        }
        store["reports"].append(report)
        self._write_store(store)
        return report

    def list_reports(self, user_id: str) -> list[dict[str, Any]]:
        store = self._read_store()
        reports = [item for item in store["reports"] if item["user_id"] == user_id]
        return sorted(reports, key=lambda item: item["created_at"], reverse=True)

    def delete_report(self, user_id: str, report_id: str) -> None:
        store = self._read_store()
        reports = [item for item in store["reports"] if not (item["user_id"] == user_id and item["report_id"] == report_id)]
        store["reports"] = reports
        self._write_store(store)
