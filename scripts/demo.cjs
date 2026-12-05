/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const { spawn } = require("node:child_process");
const { existsSync, readFileSync } = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const defaultProjectId = "demo-rvnb-local";
const firebaseCli = require.resolve("firebase-tools/lib/bin/firebase");
const nextCli = require.resolve("next/dist/bin/next");

function resolveProjectId(source = process.env) {
  const projectId = source.RVNB_DEMO_PROJECT_ID || defaultProjectId;
  if (!/^demo-[a-z0-9][a-z0-9-]{0,48}$/.test(projectId)) {
    throw new Error("RVNB_DEMO_PROJECT_ID must be a demo-prefixed project ID.");
  }
  return projectId;
}

function demoDataDirectory(projectId) {
  if (!/^demo-[a-z0-9][a-z0-9-]{0,48}$/.test(projectId)) {
    throw new Error("Demo snapshot paths require a demo-prefixed project ID.");
  }
  const directory = projectId === defaultProjectId ? ".firebase-demo" : `.firebase-demo-${projectId}`;
  return path.join(root, directory);
}

function demoEnvironment(source = process.env, projectId = resolveProjectId(source)) {
  projectId = resolveProjectId({ RVNB_DEMO_PROJECT_ID: projectId });
  const env = {
    ...source,
    NODE_ENV: "development",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: projectId,
    NEXT_PUBLIC_FIREBASE_API_KEY: "fake-demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "localhost",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${projectId}.appspot.com`,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "123456789",
    NEXT_PUBLIC_FIREBASE_APP_ID: projectId,
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "",
    GOOGLE_GEOCODING_API_KEY: "",
    GCLOUD_PROJECT: projectId,
    GOOGLE_CLOUD_PROJECT: projectId,
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
    FUNCTIONS_EMULATOR_HOST: "127.0.0.1:5001",
    FUNCTIONS_DISCOVERY_TIMEOUT: "60",
    GCE_METADATA_HOST: "127.0.0.1:9",
    FIREBASE_CLI_DISABLE_UPDATE_CHECK: "true",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  delete env.FIREBASE_TOKEN;
  delete env.FIREBASE_CONFIG;
  return env;
}

function run(cli, args, projectId) {
  return spawn(process.execPath, [cli, ...args], {
    cwd: root, env: demoEnvironment(process.env, projectId), stdio: "inherit",
  });
}

function completed(child) {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`Demo process exited with ${signal || code}.`));
    });
  });
}

function assertPortFree(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () => reject(new Error(
      `Port ${port} is already occupied. Refusing to reuse another environment or switch ports.`
    )));
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  });
}

async function waitForEmulators() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch("http://127.0.0.1:4400/emulators", {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        const services = await response.json();
        if (["auth", "firestore", "storage", "functions"].every(
          (name) => services[name]?.host === "127.0.0.1"
        )) return;
      }
    } catch (error) {
      if (!(error instanceof TypeError) && error.name !== "TimeoutError") throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Local demo emulators did not become ready within 120 attempts.");
}

async function exportSnapshot(projectId, dataDirectory) {
  const identity = await fetch("http://127.0.0.1:4400/", {
    signal: AbortSignal.timeout(2000),
  });
  const locator = JSON.parse(readFileSync(path.join(os.tmpdir(), `hub-${projectId}.json`), "utf8"));
  if (!identity.ok || (await identity.json()).pid !== locator.pid) {
    throw new Error(`The local Emulator Hub does not belong to ${projectId}. Export refused.`);
  }
  const response = await fetch("http://127.0.0.1:4400/_admin/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: dataDirectory, initiatedBy: "RVNB demo launcher" }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Demo snapshot export failed: ${await response.text()}`);
  console.log(`[RVNB DEMO] Auth, Firestore, and Storage snapshot saved to ${path.basename(dataDirectory)}.`);
}

async function main(mode) {
  const projectId = resolveProjectId();
  const dataDirectory = demoDataDirectory(projectId);
  const common = ["--project", projectId, "--config", "firebase.demo.json"];
  if (mode === "export") {
    await waitForEmulators();
    await exportSnapshot(projectId, dataDirectory);
    return;
  }
  if (mode !== undefined) throw new Error(`Unknown demo command: ${mode}`);
  await Promise.all([3000, 9099, 8080, 9199, 5001, 4400, 4000, 4500].map(assertPortFree));
  const args = [
    "emulators:start", "--only", "auth,firestore,storage,functions",
    "--export-on-exit", dataDirectory, ...common,
  ];
  if (existsSync(path.join(dataDirectory, "firebase-export-metadata.json"))) {
    args.push("--import", dataDirectory);
    console.log("[RVNB DEMO] Restoring the saved local emulator snapshot.");
  } else {
    console.log("[RVNB DEMO] No snapshot yet. Run npm run demo:seed, then npm run demo:export.");
  }
  const emulators = run(firebaseCli, args, projectId);
  let web;
  let snapshotTimer;
  let exporting = false;
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(snapshotTimer);
    if (web) web.kill("SIGINT");
    emulators.kill("SIGINT");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    await Promise.race([
      waitForEmulators(),
      completed(emulators).then(() => { throw new Error("Emulators exited before startup."); }),
    ]);
    web = run(nextCli, ["dev", "--hostname", "127.0.0.1", "--port", "3000"], projectId);
    console.log("[RVNB DEMO] Synthetic data only: http://localhost:3000 (no Maps keys).");
    snapshotTimer = setInterval(async () => {
      if (exporting) return;
      exporting = true;
      try {
        await exportSnapshot(projectId, dataDirectory);
      } catch (error) {
        console.error(`[RVNB DEMO] Automatic snapshot failed: ${error.message}. Run npm run demo:export before stopping.`);
      } finally {
        exporting = false;
      }
    }, 60000);
    await Promise.race([completed(emulators), completed(web)]);
  } finally {
    stop();
  }
}

if (require.main === module) {
  main(process.argv[2]).catch((error) => {
    console.error(`[RVNB DEMO] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  assertPortFree,
  demoDataDirectory,
  demoEnvironment,
  resolveProjectId,
};
