/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const test = require("node:test");
const { deleteApp, initializeApp } = require("firebase/app");
const {
  applyActionCode,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  getIdTokenResult,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
} = require("firebase/auth");

const projectId = "demo-rvnb-auth-test";
const emulatorUrl = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099"}`;
let app;
let auth;

async function latestVerificationCode(email) {
  const response = await fetch(
    `${emulatorUrl}/emulator/v1/projects/${projectId}/oobCodes`
  );
  assert.equal(response.ok, true, "Auth Emulator OOB-code endpoint must be available");
  const body = await response.json();
  const codes = (body.oobCodes || []).filter(
    (item) => item.email === email && item.requestType === "VERIFY_EMAIL"
  );
  assert.ok(codes.length > 0, "verification email should create an emulator action code");
  return codes[codes.length - 1].oobCode;
}

test.before(() => {
  app = initializeApp(
    { apiKey: "fake-api-key", authDomain: "localhost", projectId },
    `auth-emulator-${randomUUID()}`
  );
  auth = getAuth(app);
  connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
});

test.after(async () => {
  if (auth?.currentUser) await signOut(auth);
  if (app) await deleteApp(app);
});

test("signup, verification resend, token refresh, and existing-user sign-in work in Auth Emulator", async () => {
  const email = `phase2-${randomUUID()}@example.test`;
  const password = randomUUID();
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  assert.equal(credential.user.emailVerified, false);

  await sendEmailVerification(credential.user);
  const firstCode = await latestVerificationCode(email);
  assert.ok(firstCode);

  await sendEmailVerification(credential.user);
  const verificationCode = await latestVerificationCode(email);
  assert.ok(verificationCode);
  assert.equal(credential.user.emailVerified, false);

  await applyActionCode(auth, verificationCode);
  await reload(credential.user);
  const refreshedToken = await getIdTokenResult(credential.user, true);
  assert.equal(refreshedToken.claims.email_verified, true);

  await signOut(auth);
  const existingUser = await signInWithEmailAndPassword(auth, email, password);
  await reload(existingUser.user);
  const existingUserToken = await getIdTokenResult(existingUser.user, true);
  assert.equal(existingUser.user.emailVerified, true);
  assert.equal(existingUserToken.claims.email_verified, true);
});
