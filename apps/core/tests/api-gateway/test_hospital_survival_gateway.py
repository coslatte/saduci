"""Pruebas del contrato autenticado del gateway para supervivencia UCI."""
from __future__ import annotations

from importlib import import_module
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from shared_core.security import create_access_token

predictions_router = import_module("app.api.predictions_router")

REQUEST = {
    "age": 67,
    "apache": 25,
    "ventilation_hours": 48,
    "stay_days": 6,
    "diagnosis_1": "Neumonias y bronconeumonias",
    "diagnosis_2": "Shock septico",
}
RESULT = {
    "survival_probability": 0.35,
    "mortality_probability": 0.65,
    "predicted_class": 1,
    "artifact_sha256": "a" * 64,
    "persisted": True,
}


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def token():
    return create_access_token(
        {
            "sub": "clinica-e2e",
            "uid": 42,
            "email": "clinica-e2e@saduci.test",
            "role": "MEDICO",
            "is_superuser": False,
        }
    )


class TestHospitalSurvivalGateway:
    def test_requiere_jwt_y_no_contacta_al_prediction_service(self, client, monkeypatch):
        upstream = AsyncMock(return_value=RESULT)
        monkeypatch.setattr(predictions_router.prediction_client, "post", upstream)

        missing = client.post("/hospital-survival", json=REQUEST)
        invalid = client.post(
            "/hospital-survival",
            json=REQUEST,
            headers={"Authorization": "Bearer invalid-token"},
        )

        assert missing.status_code == 401
        assert invalid.status_code == 401
        upstream.assert_not_awaited()

    def test_rechaza_un_cuerpo_invalido_antes_de_llamar_al_servicio(
        self, client, token, monkeypatch
    ):
        upstream = AsyncMock(return_value=RESULT)
        monkeypatch.setattr(predictions_router.prediction_client, "post", upstream)

        response = client.post(
            "/hospital-survival",
            json={**REQUEST, "age": 17},
            headers={"Authorization": f"Bearer {token}"},
        )

        assert response.status_code == 422
        upstream.assert_not_awaited()

    def test_reenvia_solicitud_e_identidad_y_conserva_la_respuesta(
        self, client, token, monkeypatch
    ):
        upstream = AsyncMock(return_value=RESULT)
        monkeypatch.setattr(predictions_router.prediction_client, "post", upstream)

        response = client.post(
            "/hospital-survival",
            json=REQUEST,
            headers={"Authorization": f"Bearer {token}"},
        )

        assert response.status_code == 200
        assert response.json() == RESULT
        upstream.assert_awaited_once()
        args, kwargs = upstream.await_args
        assert args[0] == "/hospital-survival"
        assert args[1] == {"patient_id": None, **REQUEST}
        assert kwargs["headers"] == {
            "X-User-ID": "42",
            "X-User-Role": "MEDICO",
            "X-User-Username": "clinica-e2e",
        }

    @pytest.mark.parametrize("status_code", [422, 503])
    def test_conserva_errores_del_prediction_service(
        self, client, token, monkeypatch, status_code
    ):
        request = httpx.Request("POST", "http://prediction/hospital-survival")
        upstream_response = httpx.Response(
            status_code,
            request=request,
            json={"detail": "Fallo de prueba"},
        )
        upstream = AsyncMock(
            side_effect=httpx.HTTPStatusError(
                "upstream failure", request=request, response=upstream_response
            )
        )
        monkeypatch.setattr(predictions_router.prediction_client, "post", upstream)

        response = client.post(
            "/hospital-survival",
            json=REQUEST,
            headers={"Authorization": f"Bearer {token}"},
        )

        assert response.status_code == status_code
        assert response.json()["detail"] == "Fallo de prueba"
