const { test, expect } = require("./pw");

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildMarkdownReport(verifiedOrgs, skippedOrgs) {
  const lines = [
    "# Member Dashboard E2E — Organisation Verification Report",
    "",
    `- **Total Active Organisations**: ${verifiedOrgs.length + skippedOrgs.length}`,
    `- **Verified (200 OK)**: ${verifiedOrgs.length}`,
    `- **Skipped (422 — No Peer Group)**: ${skippedOrgs.length}`,
    "",
    `## Verified Organisations (${verifiedOrgs.length})`,
    "",
    "| # | ID | Organisation | ISCO | Member Type | Peer Group | Challenges |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :---: |",
    ...verifiedOrgs.map(
      (o, idx) =>
        `| ${idx + 1} | ${o.id} | ${o.name} | ${o.isco.join(", ") || "—"} | ${
          o.member.join(", ") || "—"
        } | ${o.peer_group || "—"} | ${o.challenges_count} |`
    ),
    "",
    `## Skipped Organisations — No Peer Group (${skippedOrgs.length})`,
    "",
    "| # | ID | Organisation | ISCO | Member Type | Reason |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ...skippedOrgs.map(
      (o, idx) =>
        `| ${idx + 1} | ${o.id} | ${o.name} | ${o.isco.join(", ") || "—"} | ${
          o.member.join(", ") || "—"
        } | ${o.reason} |`
    ),
  ];
  return lines.join("\n");
}

function buildHtmlReport(verifiedOrgs, skippedOrgs) {
  const verifiedRows = verifiedOrgs
    .map(
      (o, idx) => `<tr>
        <td>${idx + 1}</td>
        <td>#${o.id}</td>
        <td><strong>${escapeHtml(o.name)}</strong></td>
        <td>${escapeHtml(o.isco.join(", ") || "—")}</td>
        <td>${escapeHtml(o.member.join(", ") || "—")}</td>
        <td><span class="badge pass">${escapeHtml(o.peer_group || "—")}</span></td>
        <td>${o.challenges_count}</td>
      </tr>`
    )
    .join("\n");

  const skippedRows = skippedOrgs
    .map(
      (o, idx) => `<tr>
        <td>${idx + 1}</td>
        <td>#${o.id}</td>
        <td><strong>${escapeHtml(o.name)}</strong></td>
        <td>${escapeHtml(o.isco.join(", ") || "—")}</td>
        <td>${escapeHtml(o.member.join(", ") || "—")}</td>
        <td><span class="badge skip">${escapeHtml(o.reason)}</span></td>
      </tr>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Organisation Verification Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 24px; color: #1f2937; background: #f9fafb; }
    h1, h2 { color: #111827; }
    .cards { display: flex; gap: 16px; margin: 16px 0 28px; flex-wrap: wrap; }
    .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 20px; min-width: 180px; }
    .card .label { font-size: 12px; color: #6b7280; text-transform: uppercase; }
    .card .val { font-size: 26px; font-weight: 700; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e5e7eb; margin-bottom: 32px; font-size: 13px; }
    th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
    th { background: #f3f4f6; font-weight: 600; position: sticky; top: 0; }
    tr:hover { background: #f9fafb; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 500; }
    .badge.pass { background: #dcfce7; color: #166534; }
    .badge.skip { background: #fef3c7; color: #92400e; }
  </style>
</head>
<body>
  <h1>Member Dashboard E2E — Organisation Verification Report</h1>
  <div class="cards">
    <div class="card"><div class="label">Total Active Orgs</div><div class="val">${verifiedOrgs.length + skippedOrgs.length}</div></div>
    <div class="card"><div class="label">Verified (200 OK)</div><div class="val" style="color:#166534">${verifiedOrgs.length}</div></div>
    <div class="card"><div class="label">Skipped (422 No Peer Group)</div><div class="val" style="color:#92400e">${skippedOrgs.length}</div></div>
  </div>
  <h2>Verified Organisations (${verifiedOrgs.length})</h2>
  <table>
    <thead><tr><th>#</th><th>ID</th><th>Organisation</th><th>ISCO</th><th>Member Type</th><th>Peer Group</th><th>Challenges</th></tr></thead>
    <tbody>${verifiedRows}</tbody>
  </table>
  <h2>Skipped Organisations — No Peer Group (${skippedOrgs.length})</h2>
  <table>
    <thead><tr><th>#</th><th>ID</th><th>Organisation</th><th>ISCO</th><th>Member Type</th><th>Reason</th></tr></thead>
    <tbody>${skippedRows}</tbody>
  </table>
</body>
</html>`;
}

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
    const verifiedOrgs = [];

    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Chromium logs 422 responses as console errors; 422 is handled/logged per org below
        if (text.includes("status of 422")) return;
        // Ignore known Ant Design v4 dev-mode deprecation warnings from shared layout components
        if (
          text.includes("[antd: Dropdown] `overlay` is deprecated") ||
          text.includes("[antd: Modal] `visible` will be removed")
        ) {
          return;
        }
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
          const memberTypeIds = Array.isArray(org.member_type)
            ? org.member_type.filter((v) => v !== null && v !== undefined)
            : [];
          const memberNames = Array.isArray(org.member)
            ? org.member.filter(Boolean)
            : [];
          const iscoTypeIds = Array.isArray(org.isco_type)
            ? org.isco_type.filter((v) => v !== null && v !== undefined)
            : [];
          const iscoNames = Array.isArray(org.isco)
            ? org.isco.filter(Boolean)
            : [];
          const memberLabel =
            memberNames.length > 0
              ? memberNames.join(", ")
              : memberTypeIds.join(", ");
          const iscoLabel =
            iscoNames.length > 0
              ? iscoNames.join(", ")
              : iscoTypeIds.join(", ");
          const reason =
            memberTypeIds.length === 0
              ? "No member_type assigned to organisation"
              : `member_type [${memberLabel}] has no peer_group mapping`;

          const msg = `[SKIP] ${org.name} (#${org.id}) | isco=[${
            iscoLabel || "none"
          }] | member_type=[${
            memberLabel || "none"
          }] | reason: ${reason} (${detail})`;
          console.log(msg);
          skippedOrgs.push({
            id: org.id,
            name: org.name,
            isco: iscoNames,
            isco_type_ids: iscoTypeIds,
            member: memberNames,
            member_type_ids: memberTypeIds,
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
        ).toContainText(/GISCO (Peer (Median|Average)|Avg)/i);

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

        let dashJson = null;
        try {
          dashJson = await dashRes.json();
        } catch (_) {
          // ignore JSON parse issues
        }
        const peerGroupName =
          dashJson?.organisation?.peer_group?.name ||
          dashJson?.organisation?.peer_group ||
          null;
        const memberNames = Array.isArray(org.member)
          ? org.member.filter(Boolean)
          : [];
        const iscoNames = Array.isArray(org.isco)
          ? org.isco.filter(Boolean)
          : [];

        console.log(
          `[PASS] ${org.name} (#${org.id}) | isco=[${
            iscoNames.join(", ") || "none"
          }] | member_type=[${
            memberNames.join(", ") || "none"
          }] | peer_group=${peerGroupName || "n/a"} | challenges=${challengeCount}`
        );

        verifiedOrgs.push({
          id: org.id,
          name: org.name,
          isco: iscoNames,
          member: memberNames,
          peer_group: peerGroupName,
          challenges_count: challengeCount,
        });
      });
    }

    console.log(
      `[SUMMARY] Verified ${verifiedOrgs.length} organisations, skipped ${skippedOrgs.length} without peer group.`
    );

    await test.info().attach("organisation-verification-report.md", {
      body: buildMarkdownReport(verifiedOrgs, skippedOrgs),
      contentType: "text/markdown",
    });

    await test.info().attach("organisation-verification-report.html", {
      body: buildHtmlReport(verifiedOrgs, skippedOrgs),
      contentType: "text/html",
    });

    expect(
      verifiedOrgs.length,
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
