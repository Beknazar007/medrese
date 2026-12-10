"""Helpers for tests that go through the real login and real tokens (with the anon_client fixture)."""
from fastapi.testclient import TestClient

LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"
CHANGE_PASSWORD = "/api/v1/auth/change-password"


def login(client: TestClient, username: str, password: str = "password", headers: dict | None = None):
    return client.post(LOGIN, data={"username": username, "password": password}, headers=headers or {})


def token_for(client: TestClient, username: str, password: str = "password") -> str:
    response = login(client, username, password)
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}
