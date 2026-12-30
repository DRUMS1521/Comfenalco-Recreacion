"""PR 1 de endurecimiento: roles de empresas, docs, login, seeds, SECRET_KEY y JWT."""
from fastapi.testclient import TestClient

from app.core.config import settings, validar_secret_key_produccion
from app.core.security import create_access_token
from app.models.empresa import Empresa
from app.services.login_rate_limit import reset_rate_limit
from tests.conftest import SOLICITUD, _user, login


SENSIBLES = (
    "persona_contacto", "celular",
    "observacion", "sucursales",
)
CAMPOS_CATALOGO = {
    "id", "nombre", "nit", "tiene_contacto",
    "municipio", "direccion", "latitud", "longitud", "tiene_ubicacion",
}
CAMPOS_SEDE_CATALOGO = {
    "id", "activa", "etiqueta", "tiene_contacto",
    "municipio", "direccion", "latitud", "longitud", "tiene_ubicacion",
}


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_recreador_403_en_todos_los_endpoints_de_empresas(client, mundo, db):
    empresa = db.query(Empresa).first()
    h = login(client, "recre1")
    rutas = [
        ("get", "/empresas/"),
        ("get", "/empresas/catalogo"),
        ("get", f"/empresas/catalogo/{empresa.id}/sedes"),
        ("get", "/empresas/municipios"),
        ("get", f"/empresas/{empresa.id}"),
        ("get", f"/empresas/{empresa.id}/resumen"),
        ("get", f"/empresas/{empresa.id}/analitica"),
        ("get", f"/empresas/{empresa.id}/actividades"),
        ("post", "/empresas/"),
        ("put", f"/empresas/{empresa.id}"),
        ("delete", f"/empresas/{empresa.id}"),
        ("post", f"/empresas/{empresa.id}/sucursales"),
        ("put", f"/empresas/{empresa.id}/sucursales/1"),
        ("patch", f"/empresas/{empresa.id}/sucursales/1/estado"),
    ]
    cuerpo_empresa = {
        "nombre": "X", "nit": "900111222-3", "direccion": "Cra 1",
        "municipio": "Ibagué", "persona_contacto": "Ana", "celular": "3001234567",
    }
    cuerpo_sucursal = {
        "direccion": "Cra 1", "municipio": "Ibagué",
        "persona_contacto": "Ana", "celular": "3001234567",
    }
    for metodo, ruta in rutas:
        kwargs = {"headers": h}
        if metodo in {"post", "put"}:
            kwargs["json"] = cuerpo_sucursal if "sucursales" in ruta else cuerpo_empresa
        if metodo == "patch":
            kwargs["json"] = {"activa": False}
        r = getattr(client, metodo)(ruta, **kwargs)
        assert r.status_code == 403, (metodo, ruta, r.status_code, r.text)


def test_roles_comerciales_solo_ven_catalogo_minimo(client, mundo, db):
    cotiz = _user(
        db, username="cotiz1", email="cotiz@t.com", full_name="Andrea",
        cargo="Persona de Cotizaciones", is_cotizador=True,
    )
    for username in ("promo1", "cotiz1"):
        h = login(client, username)
        sensible = client.get("/empresas/", headers=h)
        assert sensible.status_code == 403, username
        detalle = client.get("/empresas/1", headers=h)
        assert detalle.status_code == 403, username
        catalogo = client.get("/empresas/catalogo", headers=h)
        assert catalogo.status_code == 200, catalogo.text
        assert catalogo.json()
        for item in catalogo.json():
            assert set(item.keys()) == CAMPOS_CATALOGO
            assert isinstance(item["tiene_contacto"], bool)
            assert isinstance(item["tiene_ubicacion"], bool)
            for campo in SENSIBLES:
                assert campo not in item
    assert cotiz.is_cotizador
    hp = login(client, "promo1")
    empresa = next(e for e in client.get("/empresas/catalogo", headers=hp).json() if e["nombre"] == "Banco Agrario")
    sedes = client.get(f"/empresas/catalogo/{empresa['id']}/sedes", headers=hp)
    assert sedes.status_code == 200, sedes.text
    cuerpo = sedes.json()
    assert set(cuerpo.keys()) == CAMPOS_CATALOGO | {"sucursales"}
    assert isinstance(cuerpo["tiene_contacto"], bool)
    assert isinstance(cuerpo["tiene_ubicacion"], bool)
    for campo in SENSIBLES:
        if campo != "sucursales":
            assert campo not in cuerpo
    for sede in cuerpo["sucursales"]:
        assert set(sede.keys()) <= CAMPOS_SEDE_CATALOGO
        assert isinstance(sede.get("tiene_contacto"), bool)
        assert isinstance(sede.get("tiene_ubicacion"), bool)
        for campo in ("celular", "persona_contacto"):
            assert campo not in sede


def test_panel_empresas_sigue_disponible_para_roles_autorizados(client, mundo):
    for username in ("admin", "superadmin", "jefe", "gestor1"):
        h = login(client, username)
        r = client.get("/empresas/", headers=h)
        assert r.status_code == 200, (username, r.text)
        banco = next(e for e in r.json() if e["nombre"] == "Banco Agrario")
        assert banco["nit"]
        resumen = client.get(f"/empresas/{banco['id']}/resumen", headers=h)
        assert resumen.status_code == 200, resumen.text


def test_flujo_comercial_solicitud_sigue_funcionando_con_catalogo(client, mundo):
    hp = login(client, "promo1")
    catalogo = client.get("/empresas/catalogo", params={"q": "Banco"}, headers=hp)
    assert catalogo.status_code == 200, catalogo.text
    empresa = next(e for e in catalogo.json() if e["nombre"] == "Banco Agrario")
    payload = dict(SOLICITUD, empresa=empresa["nombre"], empresa_id=empresa["id"])
    creada = client.post("/solicitudes/", json=payload, headers=hp)
    assert creada.status_code == 201, creada.text
    assert creada.json()["empresa_id"] == empresa["id"]

    hg = login(client, "gestor1")
    cola = client.get("/comercial/cola", headers=hg)
    assert cola.status_code == 200, cola.text
    sid = creada.json()["id"]
    confirmar = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert confirmar.status_code == 200, confirmar.text


def test_docs_y_openapi_disponibles_en_desarrollo(client):
    assert client.get("/docs").status_code == 200
    assert client.get("/redoc").status_code == 200
    assert client.get("/openapi.json").status_code == 200


def test_docs_y_openapi_404_en_produccion(monkeypatch):
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "SECRET_KEY", "clave-produccion-segura-de-32chars!")
    from app.main import crear_app

    aplicacion = crear_app()
    with TestClient(aplicacion) as c:
        for ruta in (
            "/docs", "/redoc", "/openapi.json",
            "/api/docs", "/api/redoc", "/api/openapi.json",
        ):
            r = c.get(ruta)
            assert r.status_code == 404, (ruta, r.status_code, r.text)


def test_docs_404_si_disable_docs(monkeypatch):
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(settings, "DISABLE_DOCS", "true")
    from app.main import crear_app

    aplicacion = crear_app()
    with TestClient(aplicacion) as c:
        assert c.get("/docs").status_code == 404
        assert c.get("/openapi.json").status_code == 404


def test_secret_key_obligatoria_en_produccion():
    casos = [
        "",
        "corta",
        "dev_secret_key_change_in_production",
        "tu_clave_secreta_muy_segura_aqui_cambiar_en_produccion",
        "change_this_in_production",
        "test-secret",
    ]
    for clave in casos:
        try:
            validar_secret_key_produccion(secret=clave, entorno="production")
            raise AssertionError(f"debía fallar con SECRET_KEY={clave!r}")
        except RuntimeError as exc:
            assert "SECRET_KEY" in str(exc)

    validar_secret_key_produccion(
        secret="clave-produccion-segura-de-32chars!",
        entorno="production",
    )
    validar_secret_key_produccion(secret="dev_secret_key_change_in_production", entorno="development")


def test_crear_y_actualizar_usuario_con_password(client, mundo):
    h = login(client, "superadmin")
    creado = client.post(
        "/users/",
        json={
            "username": "nuevo.ok",
            "email": "nuevo.ok@t.com",
            "password": "clave12",
            "full_name": "Nuevo Ok",
            "cargo": "Recreador",
        },
        headers=h,
    )
    assert creado.status_code == 201, creado.text
    user_id = creado.json()["id"]
    assert "password" not in creado.json()
    assert "hashed_password" not in creado.json()

    login_nuevo = client.post("/auth/login", json={"username": "nuevo.ok", "password": "clave12"})
    assert login_nuevo.status_code == 200, login_nuevo.text

    actualizado = client.patch(
        f"/users/{user_id}",
        json={"full_name": "Nuevo Actualizado", "password": "otraClave"},
        headers=h,
    )
    assert actualizado.status_code == 200, actualizado.text
    assert actualizado.json()["full_name"] == "Nuevo Actualizado"

    login_viejo = client.post("/auth/login", json={"username": "nuevo.ok", "password": "clave12"})
    assert login_viejo.status_code == 401
    login_nuevo_clave = client.post("/auth/login", json={"username": "nuevo.ok", "password": "otraClave"})
    assert login_nuevo_clave.status_code == 200, login_nuevo_clave.text


def test_password_minima_en_creacion_y_cambio(client, mundo):
    h = login(client, "superadmin")
    corto = client.post(
        "/users/",
        json={
            "username": "nuevo.corto",
            "email": "corto@t.com",
            "password": "123",
            "cargo": "Recreador",
        },
        headers=h,
    )
    assert corto.status_code == 422, corto.text
    textos = " ".join(item.get("msg") or "" for item in corto.json()["detail"])
    assert "6 caracteres" in textos

    cambio = client.patch(
        f"/users/{mundo['rec1'].id}",
        json={"password": "123"},
        headers=h,
    )
    assert cambio.status_code == 422, cambio.text

    propio = client.post(
        "/auth/cambiar-password",
        json={"password_actual": "test1234", "password_nueva": "123"},
        headers=login(client, "promo1"),
    )
    assert propio.status_code == 422, propio.text


def test_rate_limit_login_429(client, mundo):
    reset_rate_limit()
    for _ in range(5):
        r = client.post("/auth/login", json={"username": "admin", "password": "mala"})
        assert r.status_code == 401, r.text
    bloqueado = client.post("/auth/login", json={"username": "admin", "password": "mala"})
    assert bloqueado.status_code == 429, bloqueado.text
    assert bloqueado.headers.get("retry-after")
    assert "intentos" in (bloqueado.json().get("detail") or "").lower()

    otro = client.post("/auth/login", json={"username": "jefe", "password": "test1234"})
    assert otro.status_code == 200, otro.text

    reset_rate_limit()
    ok = client.post("/auth/login", json={"username": "admin", "password": "test1234"})
    assert ok.status_code == 200, ok.text


def test_login_exitoso_limpia_el_contador(client, mundo):
    reset_rate_limit()
    for _ in range(4):
        r = client.post("/auth/login", json={"username": "admin", "password": "mala"})
        assert r.status_code == 401
    ok = client.post("/auth/login", json={"username": "admin", "password": "test1234"})
    assert ok.status_code == 200
    otra_vez = client.post("/auth/login", json={"username": "admin", "password": "mala"})
    assert otra_vez.status_code == 401


def test_jwt_incluye_tv_y_se_revoca_al_cambiar_password_admin(client, mundo, db):
    h_user = login(client, "promo1")
    me = client.get("/auth/me", headers=h_user)
    assert me.status_code == 200

    h_admin = login(client, "superadmin")
    cambio = client.patch(
        f"/users/{mundo['p1'].id}",
        json={"password": "nuevaClave"},
        headers=h_admin,
    )
    assert cambio.status_code == 200, cambio.text

    revocado = client.get("/auth/me", headers=h_user)
    assert revocado.status_code == 401

    nuevo = client.post("/auth/login", json={"username": "promo1", "password": "nuevaClave"})
    assert nuevo.status_code == 200, nuevo.text
    assert client.get("/auth/me", headers=_auth(nuevo.json()["access_token"])).status_code == 200


def test_cambio_propio_devuelve_token_nuevo_y_revoca_el_anterior(client, mundo):
    viejo = login(client, "gestor1")
    r = client.post(
        "/auth/cambiar-password",
        json={"password_actual": "test1234", "password_nueva": "otraClave"},
        headers=viejo,
    )
    assert r.status_code == 200, r.text
    nuevo = _auth(r.json()["access_token"])
    assert client.get("/auth/me", headers=viejo).status_code == 401
    assert client.get("/auth/me", headers=nuevo).status_code == 200


def test_logout_revoca_el_jwt(client, mundo):
    h = login(client, "jefe")
    assert client.get("/auth/me", headers=h).status_code == 200
    salida = client.post("/auth/logout", headers=h)
    assert salida.status_code == 200, salida.text
    assert client.get("/auth/me", headers=h).status_code == 401
    otra = login(client, "jefe")
    assert client.get("/auth/me", headers=otra).status_code == 200


def test_token_sin_tv_es_rechazado(client, mundo):
    token = create_access_token({"sub": str(mundo["admin"].id), "username": "admin"})
    r = client.get("/auth/me", headers=_auth(token))
    assert r.status_code == 401


def test_seeds_no_tienen_password_fallback_en_codigo():
    from pathlib import Path

    raiz = Path(__file__).resolve().parents[1]
    prohibidos = ("comercial123", "adriana123", "admin123", "promotor123", "recreador123")
    archivos = [
        raiz / "app" / "services" / "seed_comercial.py",
        raiz / "app" / "services" / "seed_directorio.py",
        raiz / "app" / "main.py",
        raiz / "seed_users.py",
    ]
    for archivo in archivos:
        texto = archivo.read_text(encoding="utf-8")
        for clave in prohibidos:
            assert clave not in texto, f"{archivo.name} todavía contiene {clave}"
        assert "PASSWORD_FALLBACK" not in texto
