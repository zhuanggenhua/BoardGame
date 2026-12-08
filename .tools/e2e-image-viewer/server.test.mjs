import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mkdir, readFile, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(TOOL_DIR, "..", "..");
const SERVER_ENTRY = join(TOOL_DIR, "server.mjs");
const EVIDENCE_ROOT = join(PROJECT_ROOT, "test-results", "evidence-screenshots");
const STATE_PATH = join(EVIDENCE_ROOT, ".e2e-image-viewer-state.json");

const getFreePort = async () => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : null;
  await new Promise((resolveClose) => server.close(resolveClose));
  assert.ok(port, "must resolve a free TCP port");
  return port;
};

const waitForExit = async (child) => {
  if (!child || child.exitCode !== null) return;
  child.kill();
  await Promise.race([
    once(child, "exit"),
    new Promise((resolveTimeout) => setTimeout(resolveTimeout, 1500)),
  ]);
};

const requestJson = async (port, pathName, options = {}) => {
  const response = await fetch(`http://127.0.0.1:${port}${pathName}`, {
    ...options,
    headers: options.body
      ? { "content-type": "application/json", ...(options.headers ?? {}) }
      : options.headers,
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
};

const runCli = (args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [SERVER_ENTRY, ...args], {
    cwd: PROJECT_ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });
  child.once("error", reject);
  child.once("exit", (code, signal) => resolve({ code, signal, stdout, stderr }));
});

const waitForHealth = async (port, readLogs) => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      return await requestJson(port, "/api/health");
    } catch {
      await new Promise((resolveWait) => setTimeout(resolveWait, 100));
    }
  }
  throw new Error(`viewer server did not become healthy:\n${readLogs()}`);
};

const waitForDown = async (port) => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      await requestJson(port, "/api/health");
    } catch {
      return;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error(`viewer server did not stop on port ${port}`);
};

test("focus and selected files keep the listing on the requested directory", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-regression-${process.pid}-${Date.now()}`);
  const targetDirRaw = join(tempRoot, "target");
  const newerChildDirRaw = join(targetDirRaw, "latest-child");
  let child = null;

  try {
    await mkdir(newerChildDirRaw, { recursive: true });
    await writeFile(join(targetDirRaw, "focus.png"), "focus");
    await writeFile(join(newerChildDirRaw, "newer.png"), "newer");
    await writeFile(join(targetDirRaw, ".e2e-image-index.json"), JSON.stringify({
      title: "中文验收图组",
      items: [
        {
          path: "focus.png",
          label: "目标验收图",
          description: "只展示本轮 PASS 清单媒体",
        },
      ],
    }, null, 2));

    const future = new Date(Date.now() + 3000);
    await utimes(join(newerChildDirRaw, "newer.png"), future, future);

    const targetDir = await realpath(targetDirRaw);
    const port = await getFreePort();
    const logs = [];
    child = spawn(process.execPath, [SERVER_ENTRY, "--serve", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => logs.push(String(chunk)));
    child.stderr.on("data", (chunk) => logs.push(String(chunk)));

    const health = await waitForHealth(port, () => logs.join(""));
    assert.equal(health.app, "boardgame-e2e-image-viewer");

    await requestJson(port, "/api/register", {
      method: "POST",
      body: JSON.stringify({
        dir: targetDir,
        focus: "focus.png",
        files: ["focus.png"],
      }),
    });

    const explicitList = await requestJson(
      port,
      `/api/list?dir=${encodeURIComponent(targetDir)}&focus=focus.png&show=focus.png`,
    );
    assert.equal(explicitList.directory, targetDir);
    assert.equal(explicitList.autoSelectedDirectory, false);
    assert.equal(explicitList.selectedBy, "requested-focus");
    assert.deepEqual(explicitList.selectedFiles, ["focus.png"]);
    assert.equal(explicitList.directoryTitle, "中文验收图组");
    assert.equal(explicitList.items.length, 1);
    assert.equal(explicitList.items[0].relativePath, "focus.png");
    assert.equal(explicitList.items[0].displayTitle, "目标验收图");

    const registeredList = await requestJson(
      port,
      `/api/list?dir=${encodeURIComponent(targetDir)}`,
    );
    assert.equal(registeredList.directory, targetDir);
    assert.equal(registeredList.autoSelectedDirectory, false);
    assert.equal(registeredList.selectedBy, "registered-focus");
    assert.deepEqual(registeredList.selectedFiles, ["focus.png"]);
    assert.equal(registeredList.items.length, 1);

    const childImage = join(newerChildDirRaw, "newer.png");
    assert.equal((await stat(childImage)).isFile(), true);
  } finally {
    await waitForExit(child);
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("canonical E2E media indexes populate player-facing descriptions", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-canonical-media-${process.pid}-${Date.now()}`);
  let child = null;

  try {
    await mkdir(tempRoot, { recursive: true });
    await writeFile(join(tempRoot, "01-before.jpg"), "image");
    await writeFile(join(tempRoot, ".e2e-image-index.json"), JSON.stringify({
      title: "中文证据目录",
      media: [
        {
          path: "01-before.jpg",
          chainId: "中文链路",
          chainStep: "01",
          sourceRun: "中文运行",
          sourceDir: "中文入口",
          stage: "前态",
          description: "目标对象在前态清楚可见。",
        },
      ],
    }, null, 2));

    const targetDir = await realpath(tempRoot);
    const port = await getFreePort();
    const logs = [];
    child = spawn(process.execPath, [SERVER_ENTRY, "--serve", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => logs.push(String(chunk)));
    child.stderr.on("data", (chunk) => logs.push(String(chunk)));

    await waitForHealth(port, () => logs.join(""));
    const listed = await requestJson(
      port,
      `/api/list?dir=${encodeURIComponent(targetDir)}`,
    );
    assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0].displayTitle, "01 · before");
    assert.equal(listed.items[0].description, "目标对象在前态清楚可见。");
  } finally {
    await waitForExit(child);
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("behavior-only evidence descriptions become the viewer title", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-behavior-title-${process.pid}-${Date.now()}`);
  let child = null;

  try {
    await mkdir(tempRoot, { recursive: true });
    await writeFile(join(tempRoot, "029-tooltip.png"), "image");
    await writeFile(join(tempRoot, "image-index.json"), JSON.stringify({
      title: "法师战争 · 独立端到端",
      items: [
        {
          path: "029-tooltip.png",
          description: "图片表达：玩家悬停生命图标后，属性解释浮层完整出现且没有遮住主操作区。",
        },
      ],
    }, null, 2));

    const targetDir = await realpath(tempRoot);
    const port = await getFreePort();
    const logs = [];
    child = spawn(process.execPath, [SERVER_ENTRY, "--serve", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => logs.push(String(chunk)));
    child.stderr.on("data", (chunk) => logs.push(String(chunk)));

    await waitForHealth(port, () => logs.join(""));
    const listed = await requestJson(
      port,
      `/api/list?dir=${encodeURIComponent(targetDir)}`,
    );
    assert.equal(listed.items.length, 1);
    assert.equal(
      listed.items[0].displayTitle,
      "玩家悬停生命图标后，属性解释浮层完整出现且没有遮住主操作区。",
    );
    assert.equal(listed.items[0].description, "");
  } finally {
    await waitForExit(child);
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("sibling evidence indexes cannot relabel the current directory", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-sibling-index-${process.pid}-${Date.now()}`);
  const staleDir = join(tempRoot, "r4");
  const currentDir = join(tempRoot, "r6");
  let child = null;

  try {
    await mkdir(staleDir, { recursive: true });
    await mkdir(currentDir, { recursive: true });
    await writeFile(join(currentDir, "029-tooltip.png"), "image");
    await writeFile(join(staleDir, "image-index.json"), JSON.stringify({
      items: [
        {
          path: "029-tooltip.png",
          label: "旧 r4 标题",
          description: "旧流程摘要",
        },
      ],
    }, null, 2));
    await writeFile(join(currentDir, "image-index.json"), JSON.stringify({
      items: [
        {
          path: "029-tooltip.png",
          description: "图片表达：玩家悬停生命图标后，属性解释浮层完整出现且没有遮住主操作区。",
        },
      ],
    }, null, 2));

    const targetDir = await realpath(currentDir);
    const port = await getFreePort();
    const logs = [];
    child = spawn(process.execPath, [SERVER_ENTRY, "--serve", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => logs.push(String(chunk)));
    child.stderr.on("data", (chunk) => logs.push(String(chunk)));

    await waitForHealth(port, () => logs.join(""));
    const listed = await requestJson(
      port,
      `/api/list?dir=${encodeURIComponent(targetDir)}`,
    );
    assert.equal(listed.items.length, 1);
    assert.equal(
      listed.items[0].displayTitle,
      "玩家悬停生命图标后，属性解释浮层完整出现且没有遮住主操作区。",
    );
    assert.equal(listed.items[0].description, "");
  } finally {
    await waitForExit(child);
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("media supports byte-range playback for videos", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-range-${process.pid}-${Date.now()}`);
  let child = null;

  try {
    await mkdir(tempRoot, { recursive: true });
    await writeFile(join(tempRoot, "clip.webm"), Buffer.from("0123456789abcdef", "ascii"));
    const targetDir = await realpath(tempRoot);
    const port = await getFreePort();
    const logs = [];
    child = spawn(process.execPath, [SERVER_ENTRY, "--serve", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => logs.push(String(chunk)));
    child.stderr.on("data", (chunk) => logs.push(String(chunk)));

    await waitForHealth(port, () => logs.join(""));
    const registered = await requestJson(port, "/api/register", {
      method: "POST",
      body: JSON.stringify({
        dir: targetDir,
        focus: "clip.webm",
        files: ["clip.webm"],
      }),
    });
    const item = (await requestJson(
      port,
      `/api/list?dir=${encodeURIComponent(targetDir)}`,
    )).items[0];
    assert.ok(item?.url, "registered video must be listed");

    const response = await fetch(`http://127.0.0.1:${port}${item.url}`, {
      headers: { range: "bytes=4-7" },
    });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("accept-ranges"), "bytes");
    assert.equal(response.headers.get("content-range"), "bytes 4-7/16");
    assert.equal(response.headers.get("content-length"), "4");
    assert.equal(await response.text(), "4567");
  } finally {
    await waitForExit(child);
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("concurrent launches reuse one fixed viewer service", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-single-service-${process.pid}-${Date.now()}`);
  let port = null;

  try {
    await mkdir(tempRoot, { recursive: true });
    await writeFile(join(tempRoot, "frame.png"), "frame");
    const targetDir = await realpath(tempRoot);
    port = await getFreePort();

    const [first, second] = await Promise.all([
      runCli(["--dir", targetDir, "--no-open", "--port", String(port)]),
      runCli(["--dir", targetDir, "--no-open", "--port", String(port)]),
    ]);

    assert.equal(first.code, 0, first.stderr);
    assert.equal(second.code, 0, second.stderr);
    assert.match(first.stdout, new RegExp(`VIEWER_URL=http://127\\.0\\.0\\.1:${port}/`));
    assert.match(second.stdout, new RegExp(`VIEWER_URL=http://127\\.0\\.0\\.1:${port}/`));

    const health = await waitForHealth(port, () => `${first.stderr}\n${second.stderr}`);
    const state = JSON.parse(await readFile(STATE_PATH, "utf8"));
    assert.equal(state.server.pid, health.pid);
    assert.equal(state.server.instanceId, health.instanceId);
    assert.equal(existsSync(join(EVIDENCE_ROOT, `.e2e-image-viewer-start-${port}.lock`)), false);

    const status = await runCli(["--status", "--port", String(port)]);
    assert.equal(status.code, 0, status.stderr);
    assert.match(status.stdout, /VIEWER_STATUS=RUNNING/);
    assert.match(status.stdout, new RegExp(`VIEWER_PID=${health.pid}`));

    const stopped = await runCli(["--stop", "--port", String(port)]);
    assert.equal(stopped.code, 0, stopped.stderr);
    assert.match(stopped.stdout, /VIEWER_STOPPED=true/);
    await waitForDown(port);
  } finally {
    if (port !== null) {
      await runCli(["--stop", "--port", String(port)]);
    }
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("bind failure does not overwrite the server state", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const port = await getFreePort();
  const blocker = createServer();

  try {
    blocker.listen(port, "127.0.0.1");
    await once(blocker, "listening");

    const result = await runCli(["--serve", "--port", String(port)]);
    assert.notEqual(result.code, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /EADDRINUSE|address already in use|端口/i);

    const afterState = existsSync(STATE_PATH) ? await readFile(STATE_PATH, "utf8") : null;
    assert.equal(afterState, stateSnapshot);
  } finally {
    await new Promise((resolveClose) => blocker.close(resolveClose));
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});

test("canonical .e2e-image-index entries prefer Chinese transition as displayTitle over English filenames", async () => {
  const hadState = existsSync(STATE_PATH);
  const stateSnapshot = hadState ? await readFile(STATE_PATH, "utf8") : null;
  const tempRoot = join(EVIDENCE_ROOT, `viewer-transition-${process.pid}-${Date.now()}`);
  let child = null;

  try {
    await mkdir(tempRoot, { recursive: true });
    await writeFile(join(tempRoot, "01-map-clash.gif"), "gif");
    await writeFile(join(tempRoot, ".e2e-image-index.json"), JSON.stringify({
      title: "命运支配 · 中文画廊标题",
      media: [
        {
          path: "01-map-clash.gif",
          transition: "双战场自动依次结算动图",
          description: "动图连续呈现深山町与新都结算全过程。",
        },
      ],
    }, null, 2));

    const targetDir = await realpath(tempRoot);
    const port = await getFreePort();
    const logs = [];
    child = spawn(process.execPath, [SERVER_ENTRY, "--serve", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => logs.push(String(chunk)));
    child.stderr.on("data", (chunk) => logs.push(String(chunk)));

    await waitForHealth(port, () => logs.join(""));
    const listed = await requestJson(port, `/api/list?dir=${encodeURIComponent(targetDir)}`);
    assert.equal(listed.directoryTitle, "命运支配 · 中文画廊标题");
    assert.equal(listed.items[0].displayTitle, "双战场自动依次结算动图");
    assert.equal(listed.items[0].description, "动图连续呈现深山町与新都结算全过程。");
  } finally {
    await waitForExit(child);
    await rm(tempRoot, { recursive: true, force: true });
    if (hadState && stateSnapshot !== null) {
      await writeFile(STATE_PATH, stateSnapshot, "utf8");
    } else {
      await rm(STATE_PATH, { force: true });
    }
  }
});
