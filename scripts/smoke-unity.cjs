const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { chromium } = require("playwright");

async function smokeUnity() {
  const server = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"]
  });
  let browser;
  try {
    const [stdout] = await once(server.stdout, "data");
    const port = String(stdout).match(/:(\d+)/)?.[1];
    assert.ok(port, "The game server should report its port.");
    const url = "http://127.0.0.1:" + port;
    const asset = await fetch(url + "/unity/Build/Table.wasm");
    assert.equal(asset.headers.get("content-type"), "application/wasm");
    assert.equal(asset.ok, true);
    await asset.body.cancel();

    browser = await chromium.launch({
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    });
    const [host, guest] = await Promise.all([
      browser.newPage({ viewport: { width: 1280, height: 900 } }),
      browser.newPage({ viewport: { width: 1280, height: 900 } })
    ]);
    await Promise.all([host.goto(url), guest.goto(url)]);
    const timeout = { timeout: 90000 };
    await Promise.all([host, guest].map((page) => page.locator("#unity-canvas.ready").waitFor(timeout)));

    await host.locator("#create-form button").click();
    await host.locator("#invite").waitFor();
    await guest.locator("#room-code").fill(await host.locator("#invite").innerText());
    await guest.locator("#join-form button").click();
    await host.locator("#start").click();
    await Promise.all([host, guest].map((page) => page.locator("#hand button").first().waitFor()));

    for (const page of [host, guest]) {
      if (await page.locator("#opening").isVisible()) {
        await page.locator("#opening").click();
        await page.locator("#color-buttons button").first().click();
      }
    }

    await Promise.race([host, guest].map((page) => page.locator("#draw:enabled").waitFor()));
    const player = await host.locator("#draw").isEnabled() ? host : guest;
    const hand = player.locator("#hand button");
    const before = await hand.count();
    const canvas = player.locator("#unity-canvas");
    const board = await canvas.boundingBox();
    assert.ok(board);
    // The draw pile sits to the right of the camera target, near its vertical midpoint.
    await canvas.click({ position: { x: board.width / 2 + board.height * .084, y: board.height / 2 } });
    await player.waitForFunction((previous) => document.querySelectorAll("#hand button").length === previous + 1, before);
    console.log("Unity WebGL rendered in two clients and sent a 3D draw action through the multiplayer server.");
  } finally {
    await browser?.close();
    server.kill();
  }
}

smokeUnity().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
