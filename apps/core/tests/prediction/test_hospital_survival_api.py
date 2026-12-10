"""Pruebas de contrato del endpoint de supervivencia y su persistencia."""
from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

import app.main as prediction_main
from app.models.database import get_db
from app.models.entities import PredictionRecord
from app.services import hospital_survival
from shared_core.database import Base

PAYLOAD = {
    "patient_id": "SURVIVAL-E2E-001",
    "age": 67,
    "apache": 25,
    "ventilation_hours": 48,
    "stay_days": 6,
    "diagnosis_1": "Neumonias y bronconeumonias",
    "diagnosis_2": "Shock septico",
}


class DeterministicHospitalModel:
    feature_names_in_ = [
        "Edad",
        "Tiempo exacto de ventilacion",
        "Apache",
        "diag1",
        "diag2",
        "stay",
    ]
    classes_ = [0, 1]
    named_steps = {
        "preprocessor": SimpleNamespace(
            named_transformers_={
                "cat": SimpleNamespace(
                    categories_=[
                        ["Neumonias y bronconeumonias"],
                        ["Shock septico"],
                    ]
                )
            }
        )
    }

    def __init__(self, probabilities: list[float] | None = None):
        self.probabilities = probabilities or [0.35, 0.65]
        self.received_frame = None

    def predict_proba(self, frame):
        self.received_frame = frame.copy()
        return [self.probabilities]

    def predict(self, frame):
        self.received_frame = frame.copy()
        return [1 if self.probabilities[1] >= self.probabilities[0] else 0]


@pytest.fixture
def test_database(tmp_path):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    previous_overrides = prediction_main.app.dependency_overrides.copy()

    def override_get_db():
        with Session(engine) as db:
            yield db

    prediction_main.app.dependency_overrides[get_db] = override_get_db
    yield engine
    prediction_main.app.dependency_overrides.clear()
    prediction_main.app.dependency_overrides.update(previous_overrides)
    engine.dispose()


@pytest.fixture
def deterministic_model(monkeypatch):
    model = DeterministicHospitalModel()
    monkeypatch.setattr(hospital_survival, "load_hospital_model", lambda: model)
    return model


@pytest.fixture
def client(test_database, deterministic_model, monkeypatch):
    from unittest.mock import AsyncMock

    notifier = AsyncMock()
    monkeypatch.setattr(hospital_survival, "notify_gateway", notifier)
    with TestClient(prediction_main.app) as test_client:
        test_client.notifier = notifier
        yield test_client


class TestHospitalSurvivalEndpoint:
    def test_predice_y_guarda_el_resultado_con_la_identidad_del_gateway(
        self, client, test_database, deterministic_model
    ):
        response = client.post(
            "/hospital-survival",
            json=PAYLOAD,
            headers={"X-User-ID": "42", "X-User-Username": "clinica-e2e"},
        )

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["survival_probability"] == pytest.approx(0.35)
        assert body["mortality_probability"] == pytest.approx(0.65)
        assert body["survival_probability"] + body["mortality_probability"] == pytest.approx(1)
        assert body["predicted_class"] == 1
        assert body["artifact_sha256"] == hospital_survival.ARTIFACT_SHA256
        assert body["persisted"] is True
        assert list(deterministic_model.received_frame.columns) == hospital_survival.FEATURES
        assert deterministic_model.received_frame.iloc[0].tolist() == [
            67,
            48,
            25,
            "Neumonias y bronconeumonias",
            "Shock septico",
            6,
        ]

        with Session(test_database) as db:
            row = db.query(PredictionRecord).filter_by(model_name="hospital_survival").one()

        assert row.patient_id == PAYLOAD["patient_id"]
        assert row.user_id == 42
        assert row.created_by == "clinica-e2e"
        assert row.features == {key: value for key, value in PAYLOAD.items() if key != "patient_id"}
        assert row.confidence == pytest.approx(0.65)
        assert row.prediction["probability"] == pytest.approx(0.65)
        assert row.prediction["predicted_label"] == "muere"
        client.notifier.assert_awaited_once_with("prediction_created")

    @pytest.mark.parametrize(
        "field,value",
        [
            ("age", 17),
            ("age", 101),
            ("apache", -1),
            ("apache", 61),
            ("ventilation_hours", -1),
            ("ventilation_hours", 721),
            ("ventilation_hours", None),
            ("stay_days", -1),
            ("stay_days", 366),
        ],
    )
    def test_rechaza_valores_fuera_de_rango_y_no_guarda(
        self, client, test_database, field, value
    ):
        response = client.post("/hospital-survival", json={**PAYLOAD, field: value})

        assert response.status_code == 422
        with Session(test_database) as db:
            assert db.query(PredictionRecord).count() == 0

    @pytest.mark.parametrize(
        "field,value",
        [
            ("age", 18),
            ("age", 100),
            ("apache", 0),
            ("apache", 60),
            ("ventilation_hours", 0),
            ("ventilation_hours", 720),
            ("stay_days", 0),
            ("stay_days", 365),
        ],
    )
    def test_acepta_los_limites_inclusivos_del_contrato(self, client, field, value):
        response = client.post("/hospital-survival", json={**PAYLOAD, field: value})

        assert response.status_code == 200, response.text
        assert response.json()["persisted"] is True

    def test_clase_cero_corresponde_a_supervivencia(self, client, monkeypatch):
        model = DeterministicHospitalModel([0.8, 0.2])
        monkeypatch.setattr(hospital_survival, "load_hospital_model", lambda: model)

        response = client.post("/hospital-survival", json=PAYLOAD)

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["survival_probability"] == pytest.approx(0.8)
        assert body["mortality_probability"] == pytest.approx(0.2)
        assert body["predicted_class"] == 0

    def test_rechaza_diagnosticos_fuera_del_catalogo_del_modelo(self, client, test_database):
        response = client.post(
            "/hospital-survival",
            json={**PAYLOAD, "diagnosis_1": "Diagnostico no entrenado"},
        )

        assert response.status_code == 422
        with Session(test_database) as db:
            assert db.query(PredictionRecord).count() == 0

    def test_informa_modelo_no_disponible(self, client, monkeypatch):
        monkeypatch.setattr(
            hospital_survival,
            "load_hospital_model",
            lambda: (_ for _ in ()).throw(
                HTTPException(status_code=503, detail="Modelo de supervivencia no disponible")
            ),
        )

        response = client.post("/hospital-survival", json=PAYLOAD)

        assert response.status_code == 503

    def test_rechaza_probabilidad_no_finita(self, client, monkeypatch):
        invalid_model = DeterministicHospitalModel([float("nan"), float("nan")])
        monkeypatch.setattr(hospital_survival, "load_hospital_model", lambda: invalid_model)

        response = client.post("/hospital-survival", json=PAYLOAD)

        assert response.status_code == 500

    def test_fallo_de_commit_se_expone_sin_confirmar_el_guardado(
        self, client, test_database
    ):
        class FailingCommitSession(Session):
            def commit(self):
                raise RuntimeError("commit unavailable")

        def get_failing_db():
            with FailingCommitSession(bind=test_database) as db:
                yield db

        prediction_main.app.dependency_overrides[get_db] = get_failing_db

        response = client.post("/hospital-survival", json=PAYLOAD)

        assert response.status_code == 200
        assert response.json()["persisted"] is False
        with Session(test_database) as db:
            assert db.query(PredictionRecord).count() == 0
        client.notifier.assert_not_awaited()


def test_el_cargador_rechaza_un_checksum_incorrecto(tmp_path, monkeypatch):
    artifact = tmp_path / "model.pkl"
    artifact.write_bytes(b"not the authorized model")
    monkeypatch.setenv("HOSPITAL_SURVIVAL_MODEL_PATH", str(artifact))
    hospital_survival.load_hospital_model.cache_clear()

    try:
        with pytest.raises(HTTPException) as error:
            hospital_survival.load_hospital_model()
    finally:
        hospital_survival.load_hospital_model.cache_clear()

    assert error.value.status_code == 503


def test_el_cargador_rechaza_un_modelo_con_caracteristicas_incompatibles(
    tmp_path, monkeypatch
):
    import hashlib

    artifact = tmp_path / "model.pkl"
    artifact.write_bytes(b"test artifact with a matching checksum")
    monkeypatch.setenv("HOSPITAL_SURVIVAL_MODEL_PATH", str(artifact))
    monkeypatch.setattr(
        hospital_survival,
        "ARTIFACT_SHA256",
        hashlib.sha256(artifact.read_bytes()).hexdigest(),
    )
    monkeypatch.setattr(
        hospital_survival.joblib,
        "load",
        lambda _path: SimpleNamespace(feature_names_in_=["wrong"], classes_=[0, 1]),
    )
    hospital_survival.load_hospital_model.cache_clear()

    try:
        with pytest.raises(HTTPException) as error:
            hospital_survival.load_hospital_model()
    finally:
        hospital_survival.load_hospital_model.cache_clear()

    assert error.value.status_code == 503
