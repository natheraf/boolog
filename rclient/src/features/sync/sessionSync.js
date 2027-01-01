// One login session's sync run (ticket #118).
//
// - Tracks run under `Promise.allSettled`, so one failing track never leaves
//   the others hanging and every outcome is inspected.
// - `markSynced` (lastSynced) only advances when every track fulfilled.
// - Every failure is surfaced through `addAlert`; nothing is console-only.
//
// All I/O arrives as deps so the orchestration is testable without IndexedDB,
// axios, or a server.

import { reconcileBooks, verifyBooksSnapshot } from "./reconcile";

const isGoogleSignInError = (error) =>
  error?.response?.status === 409 &&
  error?.response?.data?.message === "Not signed in to Google";

const booksTrack = async (deps) => {
  const loadVerifiedSnapshot = async () => {
    const response = await deps.fetchBookSnapshot();
    const verification = verifyBooksSnapshot(response.data?.response);
    if (verification.verified === false) {
      throw new Error(`books snapshot rejected: ${verification.reason}`);
    }
    return verification.remoteBooks;
  };

  const applyPlan = async (plan) => {
    for (const action of plan.applyLocally) {
      if (action.type === "delete") {
        await deps.deleteBook(action.book);
      } else {
        await deps.setBook(action.book);
      }
    }
  };

  const remoteBooks = await loadVerifiedSnapshot();
  const localBooks = await deps.getAllBooks();
  let plan = reconcileBooks({ localBooks, remoteBooks });
  await applyPlan(plan);

  if (plan.pushToCloud.length === 0) {
    return;
  }
  let pushResponse = await deps.pushBooks(plan.pushToCloud);
  let results = pushResponse.data?.results ?? { stale: 0, errors: [] };

  if (results.stale > 0) {
    // The cloud moved under this device: re-fetch once and re-reconcile
    // against the newer snapshot before giving up.
    deps.addAlert("Sync conflict detected, re-syncing", "info");
    const refreshedSnapshot = await loadVerifiedSnapshot();
    const refreshedLocalBooks = await deps.getAllBooks();
    plan = reconcileBooks({
      localBooks: refreshedLocalBooks,
      remoteBooks: refreshedSnapshot,
    });
    await applyPlan(plan);
    if (plan.pushToCloud.length > 0) {
      pushResponse = await deps.pushBooks(plan.pushToCloud);
      results = pushResponse.data?.results ?? { stale: 0, errors: [] };
    } else {
      // The refreshed snapshot won the conflict: pulling the newer records
      // resolved it, so nothing is stale anymore.
      results = { stale: 0, errors: results.errors };
    }
  }

  if (results.stale > 0) {
    throw new Error(
      `books push rejected ${results.stale} stale write(s) after re-sync`
    );
  }
  if (results.errors.length > 0) {
    throw new Error(
      `books push reported ${results.errors.length} invalid entr(ies): ${results.errors
        .map((error) => error.message)
        .join("; ")}`
    );
  }
};

const driveTrack = async (deps) => {
  if (deps.isDriveWritesEnabled() === false) {
    return;
  }
  let driveList;
  try {
    driveList = await deps.listDriveFiles();
  } catch (error) {
    if (isGoogleSignInError(error)) {
      deps.addAlert("Sign in to Google to sync Drive files", "info");
      return;
    }
    throw error;
  }
  await deps.trimFiles();
  const driveFiles = driveList.data.list.files;
  const driveFileIds = await deps.trimDriveFiles(
    new Map(
      driveFiles
        .filter(
          (driveFile) =>
            driveFile.appProperties?.boologId !== undefined &&
            driveFile.appProperties?.boologId !== null
        )
        .map((driveFile) => [driveFile.appProperties.boologId, driveFile.id])
    )
  );
  const localFiles = await deps.getAllFiles();
  for (const localFile of localFiles) {
    if (driveFileIds.has(localFile._id) === false) {
      await deps.sendOneToDrive(localFile);
    }
    driveFileIds.delete(localFile._id);
  }
  for (const [fileId, driveFileId] of driveFileIds.entries()) {
    await deps.getOneFromDrive(driveFileId, fileId);
  }
};

const settle = (promise) =>
  promise.then(
    () => ({ status: "fulfilled" }),
    (reason) => ({ status: "rejected", reason })
  );

export const runSessionSync = async (deps) => {
  const { addAlert, onTrackFinished, markSynced, now } = deps;
  const report = (name, outcome) => {
    onTrackFinished(name);
    if (outcome.status === "rejected") {
      const reason =
        outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason);
      addAlert(`${name} sync failed: ${reason}`, "error");
      return false;
    }
    return true;
  };

  const firstWave = await Promise.allSettled([
    booksTrack(deps),
    deps.syncEpubData(),
  ]);
  const firstWaveOk = firstWave.map((outcome, index) =>
    report(index === 0 ? "books" : "epub", outcome)
  );

  // The drive track garbage-collects files against the book list, so it only
  // starts once the books track has settled.
  const driveOutcome = await settle(driveTrack(deps));
  const driveOk = report("drive", driveOutcome);

  const ok = firstWaveOk.every(Boolean) && driveOk;
  if (ok) {
    await markSynced(now());
  }
  return { ok };
};