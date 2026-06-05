const { chromium } = require("playwright");

/**
 * Attempt to auto-fill a job application on an external portal.
 * Uses Playwright to navigate and fill forms.
 * 
 * Returns a result object with status and any fields that need manual review.
 */
async function autoFillApplication(job, cvData, coverLetter, options = {}) {
  const { headless = false, timeout = 30000 } = options;

  if (!job.applyUrl) {
    return {
      success: false,
      status: "no_url",
      message: "No application URL provided for this job.",
    };
  }

  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  });
  const page = await context.newPage();

  const result = {
    success: false,
    status: "in_progress",
    filledFields: [],
    skippedFields: [],
    requiresManualAction: [],
    screenshotPath: null,
  };

  try {
    await page.goto(job.applyUrl, { waitUntil: "networkidle", timeout });

    // Detect portal type and use appropriate strategy
    const url = page.url();
    const strategy = detectPortalStrategy(url);

    console.log(`Detected portal: ${strategy} for ${url}`);

    switch (strategy) {
      case "linkedin":
        await fillLinkedInApplication(page, cvData, coverLetter, result, timeout);
        break;
      case "workday":
        await fillWorkdayApplication(page, cvData, coverLetter, result, timeout);
        break;
      case "greenhouse":
        await fillGreenhouseApplication(page, cvData, coverLetter, result, timeout);
        break;
      case "lever":
        await fillLeverApplication(page, cvData, coverLetter, result, timeout);
        break;
      default:
        await fillGenericApplication(page, cvData, coverLetter, result, timeout);
    }

    // Take screenshot of current state
    const screenshotPath = `outputs/application_${Date.now()}.png`;
    await page.screenshot({ path: screenshotPath, fullPage: true });
    result.screenshotPath = screenshotPath;
    result.status = "awaiting_confirmation";
    result.message =
      "Form filled. Please review the screenshot and confirm submission.";
  } catch (err) {
    result.status = "error";
    result.error = err.message;
    result.message = "Auto-fill encountered an error: " + err.message;
  }

  // Keep browser open for user review (don't close)
  result.browser = browser;
  result.page = page;

  return result;
}

function detectPortalStrategy(url) {
  if (url.includes("linkedin.com")) return "linkedin";
  if (url.includes("myworkdayjobs.com") || url.includes("workday.com")) return "workday";
  if (url.includes("greenhouse.io")) return "greenhouse";
  if (url.includes("lever.co")) return "lever";
  return "generic";
}

async function fillGenericApplication(page, cvData, coverLetter, result, timeout) {
  // Generic strategy: look for common form fields by label/placeholder/name
  const fieldMappings = [
    { selectors: ['input[name*="name" i]', 'input[placeholder*="name" i]', 'input[id*="name" i]'], value: cvData.name },
    { selectors: ['input[name*="first" i]', 'input[placeholder*="first" i]'], value: cvData.name.split(" ")[0] },
    { selectors: ['input[name*="last" i]', 'input[placeholder*="last" i]'], value: cvData.name.split(" ").slice(1).join(" ") },
    { selectors: ['input[type="email"]', 'input[name*="email" i]'], value: cvData.email },
    { selectors: ['input[type="tel"]', 'input[name*="phone" i]', 'input[name*="mobile" i]'], value: cvData.phone },
    { selectors: ['input[name*="location" i]', 'input[name*="city" i]', 'input[placeholder*="location" i]'], value: cvData.location },
    { selectors: ['textarea[name*="cover" i]', 'textarea[id*="cover" i]', 'textarea[placeholder*="cover" i]'], value: coverLetter },
    { selectors: ['textarea[name*="message" i]', 'textarea[id*="message" i]'], value: coverLetter },
  ];

  for (const { selectors, value } of fieldMappings) {
    if (!value) continue;

    for (const selector of selectors) {
      try {
        const el = await page.$(selector);
        if (el) {
          await el.fill(String(value));
          result.filledFields.push({ selector, value: value.substring(0, 50) });
          break;
        }
      } catch {
        // Field not fillable, skip
      }
    }
  }
}

async function fillGreenhouseApplication(page, cvData, coverLetter, result, timeout) {
  try {
    await page.fill("#first_name", cvData.name.split(" ")[0]);
    result.filledFields.push("first_name");
    await page.fill("#last_name", cvData.name.split(" ").slice(1).join(" "));
    result.filledFields.push("last_name");
    await page.fill("#email", cvData.email);
    result.filledFields.push("email");
    await page.fill("#phone", cvData.phone || "");
    result.filledFields.push("phone");

    // Cover letter
    const coverLetterField = await page.$("#cover_letter_text");
    if (coverLetterField) {
      await coverLetterField.fill(coverLetter);
      result.filledFields.push("cover_letter");
    }

    result.requiresManualAction.push("resume_upload", "submit_button");
  } catch (err) {
    result.skippedFields.push(`Greenhouse fill error: ${err.message}`);
  }
}

async function fillLeverApplication(page, cvData, coverLetter, result, timeout) {
  try {
    await page.fill('input[name="name"]', cvData.name);
    result.filledFields.push("name");
    await page.fill('input[name="email"]', cvData.email);
    result.filledFields.push("email");
    await page.fill('input[name="phone"]', cvData.phone || "");
    result.filledFields.push("phone");

    const coverTextarea = await page.$('textarea[name="comments"]');
    if (coverTextarea) {
      await coverTextarea.fill(coverLetter);
      result.filledFields.push("cover_letter");
    }

    result.requiresManualAction.push("resume_upload", "submit");
  } catch (err) {
    result.skippedFields.push(`Lever fill error: ${err.message}`);
  }
}

async function fillWorkdayApplication(page, cvData, coverLetter, result, timeout) {
  // Workday is heavily React-based, requires more complex interaction
  result.requiresManualAction.push(
    "Workday applications require manual input due to complex form structure.",
    "Please complete the application in the opened browser window."
  );
}

async function fillLinkedInApplication(page, cvData, coverLetter, result, timeout) {
  // LinkedIn Easy Apply
  try {
    const easyApplyBtn = await page.$('button[data-control-name="jobdetails_topcard_inapply"]');
    if (easyApplyBtn) {
      await easyApplyBtn.click();
      await page.waitForTimeout(2000);

      // Fill phone if requested
      const phoneField = await page.$('input[id*="phoneNumber"]');
      if (phoneField && cvData.phone) {
        await phoneField.fill(cvData.phone);
        result.filledFields.push("phone");
      }
    }

    result.requiresManualAction.push("review_and_submit");
  } catch (err) {
    result.skippedFields.push(`LinkedIn fill error: ${err.message}`);
  }
}

/**
 * Submit a pre-filled application (called after user confirms)
 */
async function submitApplication(browser, page, job) {
  try {
    // Look for submit button
    const submitSelectors = [
      'button[type="submit"]',
      'input[type="submit"]',
      'button:has-text("Submit")',
      'button:has-text("Apply")',
      'button:has-text("Send Application")',
    ];

    for (const selector of submitSelectors) {
      const btn = await page.$(selector);
      if (btn) {
        await btn.click();
        await page.waitForNavigation({ timeout: 15000 }).catch(() => {});

        await browser.close();
        return {
          success: true,
          status: "submitted",
          message: "Application submitted successfully!",
          finalUrl: page.url(),
        };
      }
    }

    await browser.close();
    return {
      success: false,
      status: "submit_not_found",
      message: "Could not find submit button. Please submit manually.",
    };
  } catch (err) {
    await browser.close();
    return {
      success: false,
      status: "error",
      error: err.message,
    };
  }
}

module.exports = { autoFillApplication, submitApplication };
