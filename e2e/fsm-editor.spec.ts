import { expect, test, type Download, type Page } from "@playwright/test";

async function stubSimulatorApi(page: Page) {
  await page.route("**/api/v1/me", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
}

async function openFsmEditorFromNavbar(page: Page) {
  await page.goto("/");
  const toolsButton = page.getByRole("button", { name: /^tools$/i }).first();

  if (!(await toolsButton.isVisible().catch(() => false))) {
    const drawerToggle = page.locator(".navDrawerButton").first();

    if (await drawerToggle.isVisible().catch(() => false)) {
      await drawerToggle.click();
    }
  }

  await expect(toolsButton).toBeVisible();
  await toolsButton.click();
  await page
    .locator(".menuListItem, .v-list-item, .fsm-toolbar__menu-item")
    .filter({ hasText: "FSM Synthesizer" })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: /fsm synthesizer editor/i })).toBeVisible();
}

async function saveVisibleCanvasEditor(page: Page) {
  await page.locator(".fsm-canvas__editor").getByRole("button", { name: "Save" }).click();
}

async function createState(
  page: Page,
  position: { x: number; y: number },
  options: {
    output?: string;
    isInitial?: boolean;
  } = {},
) {
  await page.locator(".fsm-canvas__backdrop").dblclick({ position });
  await expect(page.getByLabel("State label")).toBeVisible();

  if (options.output !== undefined) {
    await page.getByLabel("State output").fill(options.output);
  }

  if (options.isInitial) {
    await page.getByLabel("Mark state as initial").check();
  }

  await saveVisibleCanvasEditor(page);
}

async function editState(
  page: Page,
  stateName: string,
  options: {
    output?: string;
    isInitial?: boolean;
    isFinal?: boolean;
  },
) {
  await page.getByRole("button", { name: `State ${stateName}` }).dblclick();
  await expect(page.getByLabel("State label")).toBeVisible();

  if (options.output !== undefined) {
    await page.getByLabel("State output").fill(options.output);
  }

  if (options.isInitial !== undefined) {
    if (options.isInitial) {
      await page.getByLabel("Mark state as initial").check();
    } else {
      await page.getByLabel("Mark state as initial").uncheck();
    }
  }

  if (options.isFinal !== undefined) {
    if (options.isFinal) {
      await page.getByLabel("Mark state as final").check();
    } else {
      await page.getByLabel("Mark state as final").uncheck();
    }
  }

  await saveVisibleCanvasEditor(page);
}

async function createTransition(page: Page, fromIndex: number, targetStateName: string, inputLabel: string) {
  const handle = page.getByLabel("Create transition from state").nth(fromIndex);
  const targetState = page.getByRole("button", { name: `State ${targetStateName}` });
  const handleBox = await handle.boundingBox();
  const targetBox = await targetState.boundingBox();

  if (!handleBox || !targetBox) {
    throw new Error("Could not resolve transition drag geometry.");
  }

  await page.mouse.move(
    handleBox.x + handleBox.width / 2,
    handleBox.y + handleBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + targetBox.height / 2,
    { steps: 12 },
  );
  await page.mouse.up();

  await expect(page.getByLabel("Transition input label")).toBeVisible();
  await page.getByLabel("Transition input label").fill(inputLabel);
  await saveVisibleCanvasEditor(page);
}

async function buildTwoStateMachine(page: Page) {
  await createState(page, { x: 260, y: 240 }, { output: "0", isInitial: true });
  await createState(page, { x: 520, y: 240 }, { output: "0" });
  await editState(page, "q1", { output: "1" });

  await createTransition(page, 0, "q0", "0");
  await createTransition(page, 0, "q1", "1");
  await createTransition(page, 1, "q0", "0");
  await createTransition(page, 1, "q1", "1");

  await expect(page.getByText("Ready to Synthesize")).toBeVisible();
}

async function saveDownload(download: Download, fileName: string) {
  const targetPath = `${process.cwd()}/test-results/${fileName}`;
  await download.saveAs(targetPath);
  return targetPath;
}

test.describe("FSM editor", () => {
  test.beforeEach(async ({ page }) => {
    await stubSimulatorApi(page);
  });

  test("opens the FSM editor from the navbar and synthesizes a 2-state machine", async ({ page }) => {
    await openFsmEditorFromNavbar(page);

    const beforeCounts = await page.evaluate(() => ({
      inputs: (globalThis as typeof globalThis & { globalScope?: { Input?: unknown[] } }).globalScope?.Input?.length ?? 0,
      outputs: (globalThis as typeof globalThis & { globalScope?: { Output?: unknown[] } }).globalScope?.Output?.length ?? 0,
      wires: (globalThis as typeof globalThis & { globalScope?: { wires?: unknown[] } }).globalScope?.wires?.length ?? 0,
    }));

    await buildTwoStateMachine(page);
    await page.getByRole("button", { name: /synthesize the fsm into a circuitverse circuit/i }).click();

    await expect(page.getByRole("dialog", { name: /fsm synthesizer editor/i })).toBeHidden();

    const afterCounts = await page.evaluate(() => ({
      inputs: (globalThis as typeof globalThis & { globalScope?: { Input?: unknown[] } }).globalScope?.Input?.length ?? 0,
      outputs: (globalThis as typeof globalThis & { globalScope?: { Output?: unknown[] } }).globalScope?.Output?.length ?? 0,
      wires: (globalThis as typeof globalThis & { globalScope?: { wires?: unknown[] } }).globalScope?.wires?.length ?? 0,
    }));

    expect(afterCounts.inputs).toBeGreaterThan(beforeCounts.inputs);
    expect(afterCounts.outputs).toBeGreaterThan(beforeCounts.outputs);
    expect(afterCounts.wires).toBeGreaterThan(beforeCounts.wires);
  });

  test("exports FSM JSON and restores it through import", async ({ page }) => {
    await openFsmEditorFromNavbar(page);
    await buildTwoStateMachine(page);

    await page.getByRole("button", { name: /^export$/i }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: /export fsm json/i }).click(),
    ]);
    const exportPath = await saveDownload(download, "fsm-export.json");

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: /create a new finite state machine/i }).click();

    await expect(page.getByText("Double-click anywhere to create your first state")).toBeVisible();

    await page.getByRole("button", { name: /^import$/i }).click();
    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("menuitem", { name: /import fsm json/i }).click(),
    ]);
    await fileChooser.setFiles(exportPath);

    await expect(page.getByRole("button", { name: "State q0" })).toBeVisible();
    await expect(page.getByRole("button", { name: "State q1" })).toBeVisible();
    await expect(page.getByText("Ready to Synthesize")).toBeVisible();
  });

  test("saves a logged-out draft to localStorage and restores it after reload", async ({ page }) => {
    await openFsmEditorFromNavbar(page);
    await createState(page, { x: 280, y: 220 }, { output: "0", isInitial: true });

    await page.getByRole("button", { name: /save fsm to the current project or local drafts/i }).click();

    await expect
      .poll(async () =>
        page.evaluate(() =>
          Object.keys(window.localStorage).filter((key) => key.startsWith("cv_fsm_draft_")).length,
        ),
      )
      .toBeGreaterThan(0);

    await page.reload();
    await openFsmEditorFromNavbar(page);

    await expect(page.getByRole("button", { name: "State q0" })).toBeVisible();
  });
});
