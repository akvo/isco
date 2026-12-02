const { test, expect } = require("./pw");

/**
 * Feature 012: Playwright E2E Verification Across All Organisations
 * Iterates all active organisations via the Secretariat Admin switcher on /dashboard
 * and verifies API status, zero runtime errors, challenge collapse/expand,
 * GISCO Avg table/chart, akvo-charts canvas, Print button, and feedback banner.
 * Organisations returning 422 (no mapped member_type / peer_group) are logged and skipped.
 */
test.describe("Member Dashboard — All Organisations E2E", () => {
  test("verifies /dashboard across every active organisation with zero errors", async ({
    page,
  }) => {
    const pageErrors = [];
    const consoleErrors = [];
    const apiFailures = [];
    const skippedOrgs = [];
    let verifiedCount = 0;

    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Chromium logs 422 responses as console errors; 422 is handled/logged per org below
        if (text.includes("status of 422")) return;
        // Ignore Ant Design v4 dev-mode deprecation warnings from shared layout components
        if (text.startsWith("Warning: [antd:")) return;
        consoleErrors.push(text);
      }
    });
    page.on("response", (res) => {
      if (
        res.url().includes("/api/visualization/individual-dashboard") &&
        res.status() >= 400 &&
        res.status() !== 422
      ) {
        apiFailures.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Navigate to /dashboard and wait for both /api/organisation/ and initial dashboard data
    const orgsPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/organisation/") &&
        !res.url().includes("/api/organisation/isco") &&
        res.request().method() === "GET"
    );
    const initialDashPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/visualization/individual-dashboard") &&
        res.request().method() === "GET"
    );

    await page.goto("/dashboard");

    const [orgsRes, initialDashRes] = await Promise.all([
      orgsPromise,
      initialDashPromise,
    ]);
    expect(orgsRes.status()).toBe(200);

    const allOrgs = await orgsRes.json();
    const activeOrgs = (Array.isArray(allOrgs) ? allOrgs : []).filter(
      (o) => o && o.active
    );
    expect(
      activeOrgs.length,
      "Expected at least 1 active organisation from /api/organisation/"
    ).toBeGreaterThan(0);

    const initialStatus = initialDashRes.status();
    let currentOrgId = null;
    if (initialStatus === 200) {
      const initialDashJson = await initialDashRes.json();
      currentOrgId = initialDashJson?.organisation?.id ?? null;
    }

    const switcher = page.getByTestId("secretariat-org-switcher");
    await expect(switcher).toBeVisible();

    // 2. Iterate every active organisation
    for (const org of activeOrgs) {
      await test.step(`Verify organisation: ${org.name} (#${org.id})`, async () => {
        let dashRes = null;

        if (org.id !== currentOrgId) {
          const dashPromise = page.waitForResponse(
            (res) =>
              res.url().includes("/api/visualization/individual-dashboard") &&
              res.request().method() === "GET"
          );

          await switcher.click();
          const searchInput = switcher.locator("input");
          await searchInput.fill(org.name);

          const visibleDropdown = page
            .locator(".ant-select-dropdown:visible")
            .last();
          await expect(visibleDropdown).toBeVisible();

          const targetOption = visibleDropdown
            .locator(".ant-select-item-option")
            .filter({ hasText: org.name })
            .first();
          await targetOption.click();

          dashRes = await dashPromise;
          currentOrgId = org.id;
        } else {
          dashRes = initialDashRes;
        }

        if (dashRes.status() === 422) {
          let detail = "organisation doesn't have peer group";
          try {
            const body = await dashRes.json();
            if (body?.detail) detail = body.detail;
          } catch (_) {
            // keep default message
          }
          const memberTypes = Array.isArray(org.member_type)
            ? org.member_type.filter(Boolean)
            : [];
          const iscoTypes = Array.isArray(org.isco_type)
            ? org.isco_type.filter(Boolean)
            : [];
          const reason =
            memberTypes.length === 0
              ? "No member_type assigned to organisation"
              : `member_type [${memberTypes.join(", ")}] has no peer_group mapping`;

          const msg = `[SKIP] ${org.name} (#${org.id}) | isco=[${
            iscoTypes.join(", ") || "none"
          }] | member_type=[${
            memberTypes.join(", ") || "none"
          }] | reason: ${reason} (${detail})`;
          console.log(msg);
          skippedOrgs.push({
            id: org.id,
            name: org.name,
            isco_type: iscoTypes,
            member_type: memberTypes,
            reason,
            api_detail: detail,
          });
          test.info().annotations.push({
            type: "skip-no-peer-group",
            description: `${org.name} (#${org.id}): ${reason}`,
          });
          return;
        }

        expect(
          dashRes.status(),
          `Expected 200 OK for ${org.name} (#${org.id})`
        ).toBe(200);

        // Wait for skeleton to clear
        await expect(page.locator(".dashboard-skeleton-grid")).toHaveCount(0);

        // Assert Print button is visible
        await expect(page.getByTestId("print-dashboard-btn")).toBeVisible();

        // Assert MemberFeedbackBanner renders without year pills or template download button
        const feedbackBanner = page.getByTestId("member-feedback-banner");
        await expect(feedbackBanner).toBeVisible();
        await expect(feedbackBanner.locator(".feedback-year-pill")).toHaveCount(
          0
        );
        await expect(
          feedbackBanner.getByRole("button", { name: /download/i })
        ).toHaveCount(0);

        // Assert all 4 challenge sections render and can be collapsed/expanded independently
        const challengeToggles = page.locator(
          '[data-testid^="challenge-toggle-"]'
        );
        const challengeCount = await challengeToggles.count();
        expect(
          challengeCount,
          `Expected 4 challenge sections for ${org.name}`
        ).toBe(4);

        // Ensure first challenge is expanded; verify canvas & GISCO Avg table column
        const firstToggle = challengeToggles.first();
        if ((await firstToggle.getAttribute("aria-expanded")) !== "true") {
          await firstToggle.click();
        }
        await expect(firstToggle).toHaveAttribute("aria-expanded", "true");
        await expect(
          page
            .locator(".indicator-chart-card .chart-canvas-wrapper canvas")
            .first()
        ).toBeVisible();
        await expect(
          page.locator(".indicator-compact-table").first()
        ).toContainText(/GISCO Avg/i);

        // Collapse first challenge and verify it collapses independently
        const secondToggle = challengeToggles.nth(1);
        const secondBefore = await secondToggle.getAttribute("aria-expanded");
        await firstToggle.click();
        await expect(firstToggle).toHaveAttribute("aria-expanded", "false");
        await expect(secondToggle).toHaveAttribute(
          "aria-expanded",
          secondBefore
        );

        // Toggle second challenge and verify independent state change
        const expectedSecondAfter = secondBefore === "true" ? "false" : "true";
        await secondToggle.click();
        await expect(secondToggle).toHaveAttribute(
          "aria-expanded",
          expectedSecondAfter
        );
        await expect(firstToggle).toHaveAttribute("aria-expanded", "false");

        // Restore second challenge if collapsed, and restore first challenge expanded
        if (expectedSecondAfter === "true") {
          await secondToggle.click();
          await expect(secondToggle).toHaveAttribute("aria-expanded", "false");
        }
        await firstToggle.click();
        await expect(firstToggle).toHaveAttribute("aria-expanded", "true");

        verifiedCount += 1;
      });
    }

    console.log(
      `[SUMMARY] Verified ${verifiedCount} organisations, skipped ${skippedOrgs.length} without peer group.`
    );

    if (skippedOrgs.length > 0) {
      await test.info().attach("skipped-organisations-no-peer-group.json", {
        body: JSON.stringify(skippedOrgs, null, 2),
        contentType: "application/json",
      });
    }

    expect(
      verifiedCount,
      "Expected at least 1 organisation with a valid peer group to be verified"
    ).toBeGreaterThan(0);
    expect(
      apiFailures,
      `API failures detected: ${apiFailures.join(", ")}`
    ).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(", ")}`).toEqual(
      []
    );
    expect(
      consoleErrors,
      `Console errors detected: ${consoleErrors.join(", ")}`
    ).toEqual([]);
  });
});
