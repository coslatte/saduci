"""Inference for the separately supplied hospital survival pipeline."""

import hashlib
import math
import os
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

import joblib
import pandas as pd
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import PredictionRecord
from app.services.notify import notify_gateway
from shared_core.schemas.hospital_survival import HospitalSurvivalRequest, HospitalSurvivalResponse
from shared_core.utils import get_logger

logger = get_logger(__name__)
ARTIFACT_SHA256 = "a488373588d2ae49dc5c29e5ebffddf9fd8db53086ee216597ac403fb29093a9"
FEATURES = ["Edad", "Tiempo exacto de ventilacion", "Apache", "diag1", "diag2", "stay"]


@lru_cache(maxsize=1)
def load_hospital_model():
    configured_path = os.getenv("HOSPITAL_SURVIVAL_MODEL_PATH", "").strip()
    path = (
        Path(configured_path)
        if configured_path
        else Path(__file__).resolve().parents[4] / "artifacts" / "hospital-survival" / "model.pkl"
    )
    try:
        with path.open("rb") as artifact:
            digest = hashlib.file_digest(artifact, "sha256").hexdigest()
        if digest != ARTIFACT_SHA256:
            raise ValueError("El checksum del modelo no coincide")
        model = joblib.load(path)
        if list(model.feature_names_in_) != FEATURES or list(model.classes_) != [0, 1]:
            raise ValueError("El contrato del modelo no coincide")
        return model
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Modelo de supervivencia no disponible") from exc


def hospital_survival_prediction(request: HospitalSurvivalRequest) -> HospitalSurvivalResponse:
    model = load_hospital_model()
    categories = model.named_steps["preprocessor"].named_transformers_["cat"].categories_
    if request.diagnosis_1 not in categories[0] or request.diagnosis_2 not in categories[1]:
        raise HTTPException(status_code=422, detail="Diagnóstico no reconocido por el modelo")
    frame = pd.DataFrame([[request.age, request.ventilation_hours, request.apache,
                           request.diagnosis_1, request.diagnosis_2, request.stay_days]], columns=FEATURES)
    probabilities = model.predict_proba(frame)[0]
    mortality = float(probabilities[list(model.classes_).index(1)])
    if not math.isfinite(mortality) or not 0 <= mortality <= 1:
        raise HTTPException(status_code=500, detail="El modelo devolvió una probabilidad inválida")
    return HospitalSurvivalResponse(
        survival_probability=1 - mortality,
        mortality_probability=mortality,
        predicted_class=int(model.predict(frame)[0]),
        artifact_sha256=ARTIFACT_SHA256,
    )


async def create_hospital_survival_prediction(
    db: Session, request: HospitalSurvivalRequest, user_id: int | None, username: str | None
) -> HospitalSurvivalResponse:
    response = hospital_survival_prediction(request)
    try:
        db.add(PredictionRecord(
            patient_id=request.patient_id or f"PRED-{uuid4().hex[:12].upper()}",
            model_name="hospital_survival",
            features=request.model_dump(mode="json", exclude={"patient_id"}),
            prediction={
                **response.model_dump(mode="json"),
                "probability": response.mortality_probability,
                "predicted_label": "muere" if response.predicted_class == 1 else "vive",
            },
            confidence=response.mortality_probability,
            user_id=user_id,
            created_by=username,
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.error("No se pudo guardar la predicción de supervivencia (%s)", type(exc).__name__)
        response.persisted = False
        return response
    await notify_gateway("prediction_created")
    return response
