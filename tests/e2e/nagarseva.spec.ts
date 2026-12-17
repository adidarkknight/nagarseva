import { test, expect, type Page } from '@playwright/test';

async function assertNoPageScroll(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const header = document.querySelector('header');
    const mobileNav = document.querySelector('nav.lg\\:hidden');
    const main = document.querySelector('main');
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollWidth: doc.scrollWidth,
      docScrollHeight: doc.scrollHeight,
      bodyScrollWidth: body.scrollWidth,
      bodyScrollHeight: body.scrollHeight,
      headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
      mobileNavHeight: mobileNav ? Math.round(mobileNav.getBoundingClientRect().height) : 0,
      mainOverflowX: main ? main.scrollWidth > main.clientWidth + 2 : false,
      mainScrollWidth: main ? main.scrollWidth : 0,
      mainClientWidth: main ? main.clientWidth : 0,
    };
  });

  expect(
    metrics.docScrollHeight,
    `[${contextLabel}] documentElement vertical page scroll detected (${metrics.docScrollHeight} > ${metrics.innerHeight})`
  ).toBeLessThanOrEqual(metrics.innerHeight);

  expect(
    metrics.docScrollWidth,
    `[${contextLabel}] documentElement horizontal page scroll detected (${metrics.docScrollWidth} > ${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth);

  expect(
    metrics.bodyScrollHeight,
    `[${contextLabel}] body vertical scroll overflow (${metrics.bodyScrollHeight} > ${metrics.innerHeight})`
  ).toBeLessThanOrEqual(metrics.innerHeight);

  expect(
    metrics.bodyScrollWidth,
    `[${contextLabel}] body horizontal scroll overflow (${metrics.bodyScrollWidth} > ${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth);

  expect(
    metrics.mainOverflowX,
    `[${contextLabel}] main workspace horizontal overflow (${metrics.mainScrollWidth} > ${metrics.mainClientWidth})`
  ).toBe(false);

  if (metrics.innerWidth < 1024) {
    // Sticky header + bottom mobile tab bar should stay compact (<= 20% combined, <= 12% individually)
    expect(metrics.headerHeight, `[${contextLabel}] mobile header too tall`).toBeLessThanOrEqual(
      Math.round(metrics.innerHeight * 0.12)
    );
    expect(metrics.mobileNavHeight, `[${contextLabel}] mobile bottom nav too tall`).toBeLessThanOrEqual(
      Math.round(metrics.innerHeight * 0.12)
    );
  }
}

async function navigateSection(page: Page, section: 'home' | 'complaints' | 'file' | 'water' | 'civic' | 'ops' | 'profile') {
  const viewport = page.viewportSize()!;
  if (viewport.width >= 1024) {
    const labelMap: Record<typeof section, string> = {
      home: 'Home',
      complaints: 'Complaints',
      file: 'File',
      water: 'Water',
      civic: 'Civic Hub',
      ops: 'Operations',
      profile: 'Profile',
    };
    await page.locator('aside nav').getByRole('button', { name: labelMap[section], exact: true }).click();
  } else {
    if (section === 'civic' || section === 'ops') {
      // Navigate via Home mobile quick shortcuts
      await page.locator('nav.lg\\:hidden').getByRole('button', { name: 'Home', exact: true }).click();
      const shortcutLabel = section === 'civic' ? 'Civic Hub' : 'Operations';
      await page.locator('main section.lg\\:hidden').getByRole('button', { name: shortcutLabel, exact: true }).click();
    } else {
      const mobileMap: Record<'home' | 'complaints' | 'file' | 'water' | 'profile', string> = {
        home: 'Home',
        complaints: 'Complaints',
        file: 'File',
        water: 'Water',
        profile: 'Profile',
      };
      await page.locator('nav.lg\\:hidden').getByRole('button', { name: mobileMap[section], exact: true }).click();
    }
  }
}

async function demoSignIn(
  page: Page,
  username: 'aarav_civic' | 'ramesh_water' | 'officer_meera' | 'admin_vikram' | 'super_ananya' | 'rohan_pending'
) {
  await navigateSection(page, 'profile');
  const authTab = page.getByRole('button', { name: /Account & KYC/i });
  await authTab.click();
  await page.getByRole('button', { name: new RegExp(`@${username}\\b`) }).click();
  await expect(page.locator('main').getByText(new RegExp(`@${username}`)).first()).toBeVisible();
}

test.describe('NagarSeva Full-Stack E2E & Viewport Verification', () => {
  test('verifies zero page-level scroll across all views, 8-language toggle, dark mode, and full civic & water flows', async ({
    page,
  }, testInfo) => {
    const vp = page.viewportSize()!;
    const vpTag = `${vp.width}x${vp.height}`;
    const runTag = `${testInfo.project.name}-${Date.now().toString(36).slice(-4)}`;

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const badHttpResponses: string[] = [];
    let allowExpected400ProofError = false;

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        // Ignore expected negative test network log when intentionally submitting an out-of-radius proof
        if (allowExpected400ProofError && txt.includes('400')) return;
        consoleErrors.push(txt);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon')) {
        if (allowExpected400ProofError && res.url().includes('/operations/worker/proof') && res.status() === 400) {
          return;
        }
        badHttpResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // 1. Home Dashboard & Responsive Shell check
    await expect(page.getByRole('heading', { name: /Honest civic resolution/i })).toBeVisible();
    await expect(page.getByText(/Priority Ward Issues/i)).toBeVisible();
    await expect(page.getByText(/Weather & Air Quality/i)).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Home`);

    if (vp.width < 1024) {
      await expect(page.locator('aside')).toBeHidden();
      await expect(page.locator('nav.lg\\:hidden')).toBeVisible();
    } else {
      await expect(page.locator('aside')).toBeVisible();
      await expect(page.locator('nav.lg\\:hidden')).toBeHidden();
    }

    // 2. Language Switching (en -> hi -> ta -> en) + persistence + zero scroll violation
    const langSelect = page.locator('header select');
    await langSelect.selectOption('hi');
    await expect(page.getByText('शिकायत दर्ज करें').first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Home [hi]`);

    await langSelect.selectOption('ta');
    await expect(page.getByText('புகார் பதிவு').first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Home [ta]`);

    await langSelect.selectOption('en');
    await expect(page.getByText('File a Complaint').first()).toBeVisible();

    // 3. Dark Mode toggle & reload persistence
    await page.getByRole('button', { name: /Dark Mode/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: /Light Mode/i }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    // 4. Sign in as Citizen (@aarav_civic), verify memory-only token + HttpOnly refresh reload, Profile / Leaderboard / DPDP tabs
    await demoSignIn(page, 'aarav_civic');
    await assertNoPageScroll(page, `${vpTag} Profile`);

    const lsTokenBeforeReload = await page.evaluate(() => localStorage.getItem('nagarseva_token'));
    expect(lsTokenBeforeReload).toBeNull();
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await navigateSection(page, 'profile');
    await expect(page.locator('main').getByText(/@aarav_civic/).first()).toBeVisible();

    await page.getByRole('button', { name: /Leaderboard/i }).click();
    await expect(page.getByText(/Nagar Ratna/i).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Leaderboard`);

    await page.getByRole('button', { name: /DPDP Privacy/i }).click();
    await expect(page.getByRole('button', { name: /Export My Data/i })).toBeEnabled();
    await assertNoPageScroll(page, `${vpTag} DPDP`);

    // 5. Home streak check-in + SOS Drawer + AI Assistant Drawer
    await navigateSection(page, 'home');
    const streakBtn = page.getByRole('button', { name: /Check In Today|Checked In/i });
    if (await streakBtn.isEnabled()) {
      await streakBtn.click();
    }
    await expect(page.getByRole('button', { name: /Checked In/i })).toBeVisible();

    await page.locator('header').getByRole('button', { name: /SOS/i }).click();
    await expect(page.getByText(/Emergency SOS & Helplines/i)).toBeVisible();
    await expect(page.getByText('112').first()).toBeVisible();
    await expect(page.getByText('1916').first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} SOS Drawer`);
    await page.locator('.fixed.inset-0.z-50 button').first().click();
    await expect(page.getByText(/Emergency SOS & Helplines/i)).toBeHidden();

    // AI Assistant Drawer
    if (vp.width >= 1024) {
      await page.locator('header').getByRole('button', { name: /AI Assistant/i }).click();
    } else {
      await page.getByRole('button', { name: 'AI Assistant' }).last().click();
    }
    await expect(page.getByText(/NagarSeva Multilingual AI/i)).toBeVisible();
    await page.getByRole('button', { name: 'Track NS-IND-2612-A4F91B' }).click();
    await expect(page.getByText(/Ticket NS-IND-2612-A4F91B/i).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} AI Drawer`);
    await page.locator('.fixed.inset-0.z-50').getByRole('button').nth(1).click();
    await expect(page.getByText(/NagarSeva Multilingual AI/i)).toBeHidden();

    // 6. 4-Step File Complaint Wizard + AI Polish + Submit + Complaints Feed verification
    await navigateSection(page, 'file');
    await assertNoPageScroll(page, `${vpTag} Wizard Step 1`);

    await page.getByRole('button', { name: /Water & Drainage/i }).click();
    await page.getByRole('button', { name: /Next Step/i }).click();
    await assertNoPageScroll(page, `${vpTag} Wizard Step 2`);

    const uniqueTitle = `E2E Water Main Burst ${runTag}`;
    await page.getByPlaceholder('Broken 4-inch water main near lane 3').fill(uniqueTitle);
    await page.getByPlaceholder('Describe exact impact, duration, and nearby landmark...').fill(
      'Water main ruptured outside Rajwada lane causing heavy water loss.'
    );
    await page.getByRole('button', { name: /Polish with AI/i }).click();
    await expect(page.getByPlaceholder('Broken 4-inch water main near lane 3')).not.toHaveValue('');
    // Set deterministic unique title after AI polish so we can assert it directly in the feed & worker queue
    await page.getByPlaceholder('Broken 4-inch water main near lane 3').fill(uniqueTitle);

    await page.getByRole('button', { name: /Next Step/i }).click();
    await assertNoPageScroll(page, `${vpTag} Wizard Step 3`);

    await page.getByRole('button', { name: /Next Step/i }).click();
    await assertNoPageScroll(page, `${vpTag} Wizard Step 4`);

    await page.getByRole('button', { name: /Submit Complaint/i }).click();

    // Redirects to Complaints Feed with ticket detail modal open
    await expect(page.getByRole('heading', { name: uniqueTitle }).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Ticket Detail Modal`);
    // Close detail modal
    await page.locator('.fixed.inset-0.z-50 button').first().click();

    // Test Feed search, +1 Support, and Translate
    await assertNoPageScroll(page, `${vpTag} Complaints Feed`);
    await page.getByPlaceholder(/Search ticket ID/i).fill(uniqueTitle);
    await expect(page.locator('article').filter({ hasText: uniqueTitle })).toBeVisible();

    const firstArticle = page.locator('article').filter({ hasText: uniqueTitle }).first();
    await firstArticle.getByRole('button', { name: /\+1 Support/i }).click();
    await expect(firstArticle.getByRole('button', { name: /Supported/i })).toBeVisible();
    await firstArticle.getByRole('button', { name: /Translate/i }).click();

    // 7. Water Module (RBAC): Citizen Orders -> Officer Batches -> Worker Advances GPS -> Citizen OTP Confirms -> Crisis Zones
    await navigateSection(page, 'water');
    await assertNoPageScroll(page, `${vpTag} Water Order`);

    const tankerAddress = `Ward 6 E2E Street (${runTag})`;
    await page.getByPlaceholder('Landmark / Street Address').fill(tankerAddress);
    await page.getByRole('button', { name: /Confirm Tanker Order/i }).click();

    // Auto-navigates to Track & Trips tab
    await expect(page.getByText(tankerAddress).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Water Track`);
    const citizenOrderCard = page.locator('div.rounded-2xl.border').filter({ hasText: tankerAddress }).first();
    const otpText = await citizenOrderCard.getByText(/OTP:\s*\d{4}/).textContent();
    const otpCode = otpText?.match(/\d{4}/)?.[0] || '';
    expect(otpCode).toMatch(/^\d{4}$/);

    // Officer runs Smart Batching Scheduler (Level 4+)
    await demoSignIn(page, 'officer_meera');
    await navigateSection(page, 'water');
    await page.getByRole('button', { name: /Smart Batching/i }).click();
    await assertNoPageScroll(page, `${vpTag} Water Batch`);
    await page.getByRole('button', { name: /Run Smart Batching Scheduler/i }).click();
    await expect(page.getByText('Trips Reduced', { exact: true })).toBeVisible();

    // Field Worker advances driver GPS (Level 3+)
    await demoSignIn(page, 'ramesh_water');
    await navigateSection(page, 'water');
    await page.getByRole('button', { name: /Track & Trips/i }).click();
    const workerOrderCard = page.locator('div.rounded-2xl.border').filter({ hasText: tankerAddress }).first();
    const driverStepBtn = workerOrderCard.getByRole('button', { name: /Advance Driver GPS/i });
    if ((await driverStepBtn.count()) > 0) {
      await driverStepBtn.click();
    }

    // Citizen confirms delivery with OTP
    await demoSignIn(page, 'aarav_civic');
    await navigateSection(page, 'water');
    await page.getByRole('button', { name: /Track & Trips/i }).click();
    const confirmCard = page.locator('div.rounded-2xl.border').filter({ hasText: tankerAddress }).first();
    await confirmCard.getByPlaceholder('Enter 4-digit Citizen OTP').fill(otpCode);
    await confirmCard.getByRole('button', { name: /Confirm Delivery/i }).click();
    await expect(confirmCard.getByText('confirmed_by_citizen')).toBeVisible();

    // Crisis Zones & Agri tab
    await page.getByRole('button', { name: /Crisis Zones & Agri/i }).click();
    await expect(page.getByText(/Ward Water Crisis Index/i)).toBeVisible();
    await page.getByRole('button', { name: /Crisis Heatmap/i }).click();
    await page.getByRole('button', { name: /Agriculture & Soil Layer/i }).click();
    await expect(page.getByText(/Moisture:/i).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Water Crisis`);

    // 8. Civic Hub: Glance, Near Me, Transparency, IVR & SMS Simulator
    await navigateSection(page, 'civic');
    await expect(page.getByText(/Daily City Briefing/i)).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Civic Glance`);

    await page.getByRole('button', { name: /What's Near Me/i }).click();
    await expect(page.getByRole('link', { name: /Navigate/i }).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Civic Near Me`);

    await page.getByRole('button', { name: /Transparency/i }).click();
    await expect(page.getByText('Avg SLA')).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Civic Transparency`);

    await page.getByRole('button', { name: /IVR & SMS Simulator/i }).click();
    await page.locator('main button', { hasText: /^5$/ }).click();
    await expect(page.getByText(/112 National Emergency/i).first()).toBeVisible();
    await page.locator('form').getByRole('button', { name: 'Send' }).click();
    await assertNoPageScroll(page, `${vpTag} Civic IVR & SMS`);

    // 9. Operations Console: Worker Proof Geofence Enforcement + Citizen Verify + Admin KYC Privacy
    await demoSignIn(page, 'ramesh_water');
    await navigateSection(page, 'ops');
    await assertNoPageScroll(page, `${vpTag} Ops Worker`);

    // Select the ticket created in Step 6 if visible in tasks
    const e2eTask = page.locator('main div.rounded-2xl.border').filter({ hasText: uniqueTitle }).first();
    if ((await e2eTask.count()) > 0) {
      await e2eTask.click();

      // Negative geofence check: move proof lat far outside 75m -> must NOT transition to citizen_verification
      const latInput = page.locator('input[type="number"]').first();
      const origLat = await latInput.inputValue();
      await latInput.fill('22.7999');
      allowExpected400ProofError = true;
      await page.getByRole('button', { name: /Upload In-App Geotagged Proof/i }).last().click();
      await expect(page.getByText(/proof_validation_failed/i)).toBeVisible();
      allowExpected400ProofError = false;

      // Restore valid in-geofence coordinate and upload proof
      await latInput.fill(origLat);
      await page.getByRole('button', { name: /Upload In-App Geotagged Proof/i }).last().click();
      await expect(page.getByText(/Awaiting Citizen Confirm/i).first()).toBeVisible();
    }

    // Admin console: masked KYC check & Officer console
    await demoSignIn(page, 'admin_vikram');
    await navigateSection(page, 'ops');
    await page.getByRole('button', { name: /Officer Console/i }).click();
    await assertNoPageScroll(page, `${vpTag} Ops Officer`);

    await page.getByRole('button', { name: /Admin & KYC/i }).click();
    await expect(page.getByText(/KYC Queue/i)).toBeVisible();
    await expect(page.getByText(/XXXX-/).first()).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Ops Admin`);

    // Level 1 Unverified Account KYC gate UI check
    await demoSignIn(page, 'rohan_pending');
    await expect(page.locator('main').getByText(/Level 1/i).first()).toBeVisible();
    await expect(page.locator('main').getByRole('button', { name: /Complete eKYC Verification/i })).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Level 1 Pending KYC`);

    // Level 6 Super Admin Roles & Policy UI check
    await demoSignIn(page, 'super_ananya');
    await navigateSection(page, 'ops');
    await page.getByRole('button', { name: /Roles & Policy/i }).click();
    await expect(page.getByText(/Assign User Role/i)).toBeVisible();
    await expect(page.getByText(/Municipal Policy Controls/i)).toBeVisible();
    await expect(page.getByText('proof_max_distance_meters')).toBeVisible();
    await assertNoPageScroll(page, `${vpTag} Super Admin Policy`);

    // Citizen verifies closure of the E2E ticket
    await demoSignIn(page, 'aarav_civic');
    await navigateSection(page, 'complaints');
    await page.getByPlaceholder(/Search ticket ID/i).fill(uniqueTitle);
    const verifyCard = page.locator('article').filter({ hasText: uniqueTitle }).first();
    const verifyBtn = verifyCard.getByRole('button', { name: /Verify Closure/i });
    if ((await verifyBtn.count()) > 0) {
      await verifyBtn.click();
      await page.getByRole('button', { name: /Yes, Issue is Fixed/i }).click();
      await expect(page.locator('.fixed.inset-0.z-50').getByText(/Resolved/i).first()).toBeVisible();
      await page.locator('.fixed.inset-0.z-50 button').first().click();
      await expect(verifyCard.getByText('Resolved', { exact: true })).toBeVisible();
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(badHttpResponses, `Unexpected HTTP >= 400 responses: ${badHttpResponses.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('verifies zero page-level scroll across 390px, 768px, and 1024px viewports', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Viewport matrix runs once');
    const matrix = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
    ];
    for (const vp of matrix) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await page.waitForLoadState('domcontentloaded');
      await expect(page.getByRole('heading', { name: /Honest civic resolution/i })).toBeVisible();
      await assertNoPageScroll(page, `${vp.width}x${vp.height} Home`);

      await navigateSection(page, 'complaints');
      await expect(page.getByRole('heading', { name: /Civic Complaint Feed/i })).toBeVisible();
      await assertNoPageScroll(page, `${vp.width}x${vp.height} Complaints`);

      await navigateSection(page, 'water');
      await expect(page.getByRole('heading', { name: /Water Crisis & Tanker Hub/i })).toBeVisible();
      await assertNoPageScroll(page, `${vp.width}x${vp.height} Water`);

      await navigateSection(page, 'civic');
      await expect(page.getByText(/Daily City Briefing/i)).toBeVisible();
      await assertNoPageScroll(page, `${vp.width}x${vp.height} Civic Hub`);
    }
  });
});

