import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:4000";
const CREDENTIALS = {
  username: process.env.E2E_USERNAME ?? "admin",
  password: process.env.E2E_PASSWORD ?? "admin",
};
const SYNTHETIC_REQUEST = {
  age: 67,
  apache: 25,
  ventilation_hours: 48,
  stay_days: 6,
  diagnosis_1: "Neumonias y bronconeumonias",
  diagnosis_2: "Shock septico",
};

function resolveBrowserPath() {
  const candidates = [
    process.env.CHROME_PATH,
    chromium.executablePath(),
    ...(process.platform === "win32"
      ? [
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        ]
      : process.platform === "darwin"
        ? [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
          ]
        : []),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  const lookup = process.platform === "win32" ? "where" : "which";
  const binaries =
    process.platform === "win32"
      ? ["chrome", "msedge"]
      : [
          "chromium",
          "chromium-browser",
          "google-chrome",
          "google-chrome-stable",
        ];
  for (const binary of binaries) {
    const found = spawnSync(lookup, [binary], { encoding: "utf8" });
    const path = found.stdout?.split(/\r?\n/, 1)[0]?.trim();
    if (found.status === 0 && path && existsSync(path)) return path;
  }

  throw new Error(
    "No se encontró Chromium. Instálalo o define CHROME_PATH con la ruta al navegador.",
  );
}

const baseUrl = new URL(BASE);
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(baseUrl.hostname)) {
  throw new Error(
    "La prueba crea un registro sintético y solo acepta E2E_BASE_URL de loopback.",
  );
}
if (process.env.E2E_ALLOW_DB_WRITES !== "1") {
  throw new Error(
    "La prueba escribe un registro sintético. Define E2E_ALLOW_DB_WRITES=1 para ejecutarla.",
  );
}

const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, passed: Boolean(condition), detail });
  console.log(
    `${condition ? "OK   " : "FALLO"} | ${name}${detail ? ` | ${detail}` : ""}`,
  );
}

function readJson(response) {
  return response.json().catch(() => null);
}

const browser = await chromium.launch({
  executablePath: resolveBrowserPath(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
const anonymousPage = await context.newPage();
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
anonymousPage.on("pageerror", (error) => pageErrors.push(error.message));

try {
  const unauthorized = await anonymousPage.request.post(
    new URL("/api/hospital-survival", BASE).toString(),
    { data: SYNTHETIC_REQUEST },
  );
  check(
    "el BFF rechaza una solicitud sin sesión",
    unauthorized.status() === 401,
  );

  await anonymousPage.goto(new URL("/hospital-survival", BASE).toString(), {
    waitUntil: "domcontentloaded",
  });
  await anonymousPage.waitForURL((url) => url.pathname === "/login", {
    timeout: 10_000,
  });
  check(
    "la página protegida redirige al login",
    new URL(anonymousPage.url()).pathname === "/login",
  );

  await page.goto(new URL("/login", BASE).toString(), {
    waitUntil: "domcontentloaded",
  });
  await page.locator("#login-identifier").waitFor({ timeout: 20_000 });
  await page.fill("#login-identifier", CREDENTIALS.username);
  await page.fill("#login-password", CREDENTIALS.password);
  const loginResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/login" &&
      response.request().method() === "POST",
    { timeout: 20_000 },
  );
  await page.locator('button[type="submit"]').click();
  const loginStatus = (await loginResponse).status();
  check(
    "el login local establece una sesión",
    loginStatus === 200,
    `HTTP ${loginStatus}`,
  );
  if (loginStatus !== 200)
    throw new Error("No se pudo iniciar sesión con las credenciales E2E.");
  await page.waitForURL((url) => url.pathname === "/home", { timeout: 20_000 });

  const navigationLink = page.locator('aside a[href="/hospital-survival"]');
  const navigationCount = await navigationLink.count();
  check("la navegación ofrece acceso a la vista", navigationCount === 1);
  if (navigationCount !== 1)
    throw new Error("No hay un único enlace lateral a Supervivencia en UCI.");
  await navigationLink.click();
  await page.waitForURL((url) => url.pathname === "/hospital-survival", {
    timeout: 15_000,
  });
  await page
    .getByRole("heading", { name: "Supervivencia en UCI", level: 1 })
    .waitFor({
      timeout: 20_000,
    });
  check(
    "la vista muestra sus seis campos",
    (await page.locator("main form input, main form select").count()) === 6,
  );

  let submittedRequests = 0;
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/api/hospital-survival" &&
      request.method() === "POST"
    ) {
      submittedRequests += 1;
    }
  });

  const age = page.locator('input[name="age"]');
  await age.fill("17");
  const requestCountBeforeInvalidSubmit = submittedRequests;
  await page.getByRole("button", { name: "Calcular predicción" }).click();
  check(
    "la validación HTML bloquea una edad fuera de rango",
    !(await age.evaluate((element) => element.checkValidity())) &&
      submittedRequests === requestCountBeforeInvalidSubmit,
  );

  await age.fill(String(SYNTHETIC_REQUEST.age));
  await page
    .locator('input[name="apache"]')
    .fill(String(SYNTHETIC_REQUEST.apache));
  await page
    .locator('input[name="ventilation_hours"]')
    .fill(String(SYNTHETIC_REQUEST.ventilation_hours));
  await page
    .locator('input[name="stay_days"]')
    .fill(String(SYNTHETIC_REQUEST.stay_days));
  await page
    .locator('select[name="diagnosis_1"]')
    .selectOption(SYNTHETIC_REQUEST.diagnosis_1);
  await page
    .locator('select[name="diagnosis_2"]')
    .selectOption(SYNTHETIC_REQUEST.diagnosis_2);

  const predictionsUrl = new URL("/api/predictions", BASE).toString();
  const historyBeforeResponse = await page.request.get(predictionsUrl);
  const historyBefore = await readJson(historyBeforeResponse);
  const historyBeforeItems = Array.isArray(historyBefore?.items)
    ? historyBefore.items
    : [];
  const historyBeforeIds = new Set(
    historyBeforeItems.map((record) => String(record.id)),
  );
  check(
    "el historial responde antes de la predicción",
    historyBeforeResponse.status() === 200,
  );

  const predictionResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/hospital-survival" &&
      response.request().method() === "POST",
    { timeout: 60_000 },
  );
  await page.getByRole("button", { name: "Calcular predicción" }).click();
  const response = await predictionResponse;
  const payload = await readJson(response);
  check(
    "la predicción real responde correctamente",
    response.status() === 200,
    `HTTP ${response.status()}`,
  );

  const sentPayload = response.request().postDataJSON();
  check(
    "el formulario envía las variables y valores del contrato",
    JSON.stringify(sentPayload) === JSON.stringify(SYNTHETIC_REQUEST),
    JSON.stringify(sentPayload),
  );

  const validResult =
    payload &&
    typeof payload.survival_probability === "number" &&
    Number.isFinite(payload.survival_probability) &&
    payload.survival_probability >= 0 &&
    payload.survival_probability <= 1 &&
    payload.persisted === true;
  check("la API devuelve una probabilidad válida y guardada", validResult);
  if (validResult) {
    const resultPanel = page.locator("main section[aria-live='polite']");
    const expectedPercent = `${(payload.survival_probability * 100).toFixed(1)}%`;
    await resultPanel
      .getByText(expectedPercent, { exact: true })
      .waitFor({ timeout: 10_000 });
    check(
      "la vista muestra la probabilidad devuelta por la API",
      (await resultPanel.innerText()).includes(expectedPercent),
    );
    check(
      "la vista confirma el guardado",
      (await resultPanel.innerText()).includes(
        "Resultado guardado en el historial",
      ),
    );
    check(
      "la vista ofrece consultar el historial",
      await resultPanel
        .getByRole("link", { name: "Consultar historial" })
        .isVisible(),
    );

    const historyAfterResponse = await page.request.get(predictionsUrl);
    const historyAfter = await readJson(historyAfterResponse);
    const historyAfterItems = Array.isArray(historyAfter?.items)
      ? historyAfter.items
      : [];
    const savedRecord = historyAfterItems.find(
      (record) =>
        record.model_name === "hospital_survival" &&
        !historyBeforeIds.has(String(record.id)),
    );
    check(
      "el historial contiene el nuevo registro de supervivencia",
      historyAfterResponse.status() === 200 && Boolean(savedRecord),
    );
    if (savedRecord) {
      check(
        "el registro guarda la probabilidad de mortalidad",
        savedRecord.confidence === payload.mortality_probability &&
          savedRecord.prediction?.probability === payload.mortality_probability,
      );
      await resultPanel
        .getByRole("link", { name: "Consultar historial" })
        .click();
      await page.waitForURL((url) => url.pathname === "/records/predictions", {
        timeout: 15_000,
      });
      const savedRow = page
        .getByRole("row")
        .filter({ hasText: savedRecord.patient_id });
      await savedRow.waitFor({ state: "visible", timeout: 20_000 });
      const savedRowText = await savedRow.innerText();
      check(
        "la tabla distingue el desenlace de este modelo",
        savedRowText.includes("Fallece"),
      );
      check(
        "la tabla muestra la probabilidad de mortalidad guardada",
        savedRowText.includes(
          `${(payload.mortality_probability * 100).toFixed(1)}%`,
        ),
      );
      await page.goto(new URL("/hospital-survival", BASE).toString(), {
        waitUntil: "domcontentloaded",
      });
      await page
        .getByRole("heading", { name: "Supervivencia en UCI", level: 1 })
        .waitFor({ timeout: 20_000 });
    }
  }

  const unsavedResponse = {
    survival_probability: 0.61,
    mortality_probability: 0.39,
    predicted_class: 0,
    artifact_sha256: "a".repeat(64),
    persisted: false,
  };
  await page.route("**/api/hospital-survival", async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(unsavedResponse),
      });
      return;
    }
    await route.continue();
  });
  await page.locator('input[name="apache"]').fill("26");
  check(
    "editar una variable descarta el resultado anterior",
    !(
      await page.locator("main section[aria-live='polite']").innerText()
    ).includes("61.0%"),
  );
  const unsavedRequest = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === "/api/hospital-survival" &&
      candidate.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Calcular predicción" }).click();
  await unsavedRequest;
  const resultPanel = page.locator("main section[aria-live='polite']");
  check(
    "un resultado no guardado muestra su aviso",
    (await resultPanel.innerText()).includes(
      "El resultado no pudo guardarse en el historial.",
    ),
  );
  check(
    "un resultado no guardado no enlaza al historial",
    (await resultPanel.getByRole("link").count()) === 0,
  );
  await page.unroute("**/api/hospital-survival");

  await page.route("**/api/hospital-survival", async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "Modelo de supervivencia no disponible",
        }),
      });
      return;
    }
    await route.continue();
  });
  const unavailableRequest = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === "/api/hospital-survival" &&
      candidate.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Calcular predicción" }).click();
  await unavailableRequest;
  await page.getByRole("alert").waitFor({ timeout: 10_000 });
  check(
    "un fallo del servicio se muestra como alerta",
    await page.getByRole("alert").isVisible(),
  );
  check(
    "un fallo no deja visible un resultado anterior",
    !(await resultPanel.innerText()).includes("61.0%"),
  );
  await page.unroute("**/api/hospital-survival");

  await page.setViewportSize({ width: 390, height: 844 });
  const dimensions = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  check(
    "la vista móvil no desborda horizontalmente",
    dimensions.scroll <= dimensions.client + 1,
    JSON.stringify(dimensions),
  );
} catch (error) {
  check(
    "el recorrido E2E termina",
    false,
    error instanceof Error ? error.message : String(error),
  );
} finally {
  await browser.close();
}

check(
  "no aparecen errores JavaScript en la página",
  pageErrors.length === 0,
  pageErrors.join(" | "),
);
const failures = checks.filter((result) => !result.passed);
console.log(`\n=== ${checks.length - failures.length}/${checks.length} OK ===`);
if (failures.length > 0) process.exitCode = 1;
