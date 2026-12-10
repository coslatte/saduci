from pydantic import BaseModel, ConfigDict, Field


class HospitalSurvivalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    patient_id: str | None = Field(default=None, max_length=100)
    age: int = Field(ge=18, le=100)
    apache: int = Field(ge=0, le=60)
    ventilation_hours: float = Field(ge=0, le=720)
    stay_days: float = Field(ge=0, le=365)
    diagnosis_1: str = Field(min_length=1, max_length=250)
    diagnosis_2: str = Field(min_length=1, max_length=250)


class HospitalSurvivalResponse(BaseModel):
    survival_probability: float = Field(ge=0, le=1)
    mortality_probability: float = Field(ge=0, le=1)
    predicted_class: int
    artifact_sha256: str
    persisted: bool = True
