def test_login_success_returns_jwt_and_user(client):
    r = client.post("/auth/login", json={"username": "testadmin", "password": "Admin-pass-123"})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer" and body["access_token"].count(".") == 2
    assert body["user"]["role"] == "admin"
    assert "hashed_password" not in body["user"]


def test_login_wrong_password(client):
    r = client.post("/auth/login", json={"username": "testadmin", "password": "nope-nope"})
    assert r.status_code == 401


def test_protected_route_requires_token(client):
    assert client.get("/machines").status_code == 401
    assert client.get("/machines", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_me_and_profile_update(client, admin_headers):
    assert client.get("/auth/me", headers=admin_headers).json()["username"] == "testadmin"
    r = client.put("/auth/me", headers=admin_headers, json={"full_name": "Root Admin"})
    assert r.status_code == 200 and r.json()["full_name"] == "Root Admin"


def test_password_is_hashed_in_db():
    from app import database
    from app.models import User
    from sqlalchemy import select

    with database.SessionLocal() as db:
        u = db.scalar(select(User).where(User.username == "testadmin"))
        assert u.hashed_password.startswith("$2") and "Admin-pass-123" not in u.hashed_password


def test_form_token_endpoint_for_swagger(client):
    r = client.post("/auth/token", data={"username": "testadmin", "password": "Admin-pass-123"})
    assert r.status_code == 200


def test_rbac_engineer_cannot_manage_users(client, engineer_headers):
    assert client.get("/users", headers=engineer_headers).status_code == 403
    r = client.post("/users", headers=engineer_headers, json={"username": "x1x", "email": "x@x.io", "password": "Password-123"})
    assert r.status_code == 403


def test_admin_user_management_and_validation(client, admin_headers):
    bad = client.post("/users", headers=admin_headers, json={"username": "ab", "email": "not-an-email", "password": "short"})
    assert bad.status_code == 422
    ok = client.post("/users", headers=admin_headers, json={"username": "tmpuser", "email": "tmp@example.com", "password": "Password-123"})
    assert ok.status_code == 201
    dup = client.post("/users", headers=admin_headers, json={"username": "tmpuser", "email": "tmp2@example.com", "password": "Password-123"})
    assert dup.status_code == 409
    uid = ok.json()["user_id"]
    assert client.put(f"/users/{uid}", headers=admin_headers, json={"is_active": False}).json()["is_active"] is False
    assert client.post("/auth/login", json={"username": "tmpuser", "password": "Password-123"}).status_code == 401
    assert client.delete(f"/users/{uid}", headers=admin_headers).status_code == 204


def test_cannot_delete_or_demote_last_admin(client, admin_headers):
    me = client.get("/auth/me", headers=admin_headers).json()
    assert client.delete(f"/users/{me['user_id']}", headers=admin_headers).status_code == 400
    assert client.put(f"/users/{me['user_id']}", headers=admin_headers, json={"role": "engineer"}).status_code == 400
