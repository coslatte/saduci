"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import {
  FiActivity,
  FiArrowRight,
  FiCheckCircle,
  FiInfo,
} from "react-icons/fi";
import {
  HOSPITAL_SURVIVAL_COPY as copy,
  HOSPITAL_SURVIVAL_DIAGNOSES,
} from "@/constants/hospitalSurvival";
import { extractApiError } from "@/lib/recordsApi";

export default function HospitalSurvivalPage() {
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [persisted, setPersisted] = useState(true);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setResult(null);
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/hospital-survival", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age: Number(data.get("age")),
          apache: Number(data.get("apache")),
          ventilation_hours: Number(data.get("ventilation_hours")),
          stay_days: Number(data.get("stay_days")),
          diagnosis_1: data.get("diagnosis_1"),
          diagnosis_2: data.get("diagnosis_2"),
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(extractApiError(payload, copy.failure));
      }
      if (
        !payload ||
        typeof payload !== "object" ||
        !("survival_probability" in payload) ||
        typeof payload.survival_probability !== "number" ||
        !("persisted" in payload) ||
        typeof payload.persisted !== "boolean" ||
        !Number.isFinite(payload.survival_probability) ||
        payload.survival_probability < 0 ||
        payload.survival_probability > 1
      ) {
        throw new Error(copy.failure);
      }
      setResult(payload.survival_probability);
      setPersisted(payload.persisted);
    } catch (error) {
      setError(error instanceof Error ? error.message : copy.failure);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
      <header className="border-b border-slate-300 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          {copy.title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
          {copy.description}
        </p>
        <p className="mt-3 max-w-3xl border-l-2 border-amber-400 pl-3 text-sm leading-6 text-slate-600">
          {copy.evaluation}
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,1fr)]">
        <form
          onSubmit={submit}
          onChange={() => setResult(null)}
          className="min-w-0 space-y-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="border-b border-slate-100 pb-5">
            <h2 className="text-lg font-semibold text-slate-950">
              {copy.inputsTitle}
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              {copy.inputsDescription}
            </p>
          </div>
          <fieldset disabled={loading} className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["age", copy.fields.age, 18, 100, 50],
                ["apache", copy.fields.apache, 0, 60, 20],
                ["ventilation_hours", copy.fields.ventilation, 0, 720, 24],
                ["stay_days", copy.fields.stay, 0, 365, 5],
              ] as const
            ).map(([name, label, min, max, value]) => (
              <label
                key={name}
                className="space-y-2 text-sm font-medium text-slate-700"
              >
                {label}
                <input
                  className="block w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2.5 font-normal text-slate-900 focus-visible:outline-2 focus-visible:outline-primary-600"
                  name={name}
                  type="number"
                  min={min}
                  max={max}
                  defaultValue={value}
                  required
                />
              </label>
            ))}
            {(
              [
                ["diagnosis_1", copy.fields.diagnosis1],
                ["diagnosis_2", copy.fields.diagnosis2],
              ] as const
            ).map(([name, label]) => (
              <label
                key={name}
                className="space-y-2 text-sm font-medium text-slate-700"
              >
                {label}
                <select
                  className="block w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2.5 font-normal text-slate-900 focus-visible:outline-2 focus-visible:outline-primary-600"
                  name={name}
                >
                  {HOSPITAL_SURVIVAL_DIAGNOSES.map((diagnosis) => (
                    <option key={diagnosis.value} value={diagnosis.value}>
                      {diagnosis.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          <p className="text-xs leading-5 text-slate-500">
            {copy.diagnosisHint}
          </p>
          <button
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-50 sm:w-auto"
            disabled={loading}
            type="submit"
          >
            {loading ? copy.pending : copy.submit}
            {!loading && <FiArrowRight aria-hidden="true" />}
          </button>
        </form>
        <section
          aria-live="polite"
          aria-busy={loading}
          className="min-w-0 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex items-center gap-3 border-b border-slate-100 pb-5">
            <span className="rounded-md bg-primary-50 p-2.5 text-primary-700">
              <FiActivity aria-hidden="true" className="size-5" />
            </span>
            <h2 className="text-lg font-semibold text-slate-950">
              {copy.resultTitle}
            </h2>
          </div>
          {error ? (
            <p
              role="alert"
              className="mt-5 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {error}
            </p>
          ) : result === null ? (
            <p className="py-8 text-sm leading-6 text-slate-500">
              {loading ? copy.pending : copy.resultEmpty}
            </p>
          ) : (
            <div className="space-y-5 pt-5">
              <div>
                <p className="text-sm font-medium text-slate-600">
                  {copy.result}
                </p>
                <p className="mt-2 text-4xl font-semibold tracking-tight tabular-nums text-slate-950">
                  {(result * 100).toFixed(1)}%
                </p>
              </div>
              <div className="flex gap-2 rounded-md bg-slate-50 p-3 text-sm leading-6 text-slate-600">
                <FiInfo aria-hidden="true" className="mt-1 size-4 shrink-0" />
                <p>{copy.notice}</p>
              </div>
              {persisted ? (
                <p className="flex items-center gap-2 text-sm text-emerald-700">
                  <FiCheckCircle aria-hidden="true" />
                  {copy.saved}
                </p>
              ) : (
                <p role="alert" className="text-sm text-red-700">
                  {copy.notSaved}
                </p>
              )}
              {persisted && (
                <Link
                  href="/records/predictions"
                  className="inline-flex items-center gap-2 text-sm font-medium text-primary-700 hover:underline focus-visible:outline-2 focus-visible:outline-primary-600"
                >
                  {copy.history}
                  <FiArrowRight aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
