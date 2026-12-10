export const HOSPITAL_SURVIVAL_COPY = {
  title: "Supervivencia en UCI",
  description:
    "Introduce los datos del paciente para estimar la probabilidad de supervivencia.",
  failure:
    "No se pudo calcular la predicción. Comprueba los datos y vuelve a intentarlo.",
  pending: "Calculando…",
  submit: "Calcular predicción",
  result: "Probabilidad estimada de supervivencia",
  notSaved: "El resultado no pudo guardarse en el historial.",
  notice:
    "Esta estimación ayuda a la valoración clínica y debe interpretarse junto con el criterio profesional.",
  evaluation:
    "El cuaderno recibido presenta diferencias con el modelo integrado. La correspondencia del artefacto y su validación siguen pendientes de confirmar.",
  inputsTitle: "Datos para la predicción",
  inputsDescription:
    "Completa los seis campos con los datos disponibles del paciente.",
  resultTitle: "Resultado de la predicción",
  resultEmpty:
    "Completa los datos y calcula la predicción para consultar el resultado.",
  diagnosisHint: "Selecciona el diagnóstico principal y el secundario.",
  saved: "Resultado guardado en el historial",
  history: "Consultar historial",
  fields: {
    age: "Edad (años)",
    apache: "APACHE II",
    ventilation: "Ventilación (horas)",
    stay: "Estancia (días)",
    diagnosis1: "Diagnóstico principal",
    diagnosis2: "Diagnóstico secundario",
  },
};

export const HOSPITAL_SURVIVAL_DIAGNOSES = [
  {
    value: "Neumonias y bronconeumonias",
    label: "Neumonías y bronconeumonías",
  },
  { value: "Shock septico", label: "Shock séptico" },
];
