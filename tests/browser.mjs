import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 180));
  });
  p.setDefaultTimeout(9000);
  await p.goto("http://127.0.0.1:8789");
  const button = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const field = (name) => p.getByLabel(name, { exact: true });
  await button("Business Settings");
  await field("Business name *").fill("SHIVALIK JEWELLERS");
  await button("Save Settings");
  await p.getByText("Business settings saved.").waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await button("Create");
  await field("Customer name *").fill("Browser Test");
  await field("Customer address *").fill("Address");
  await field("Description of goods").fill("Gold Ring");
  await field("Qty").fill("10.500");
  await field("Rate (₹)").fill("12000");
  await button("Add Product");
  await button("Remove Product");
  await field("Description of goods").fill("Gold Ring");
  await field("Qty").fill("10.500");
  await field("Rate (₹)").fill("12000");
  p.on("dialog", (d) => d.accept());
  await p.reload();
  await button("Create");
  assert.equal(await field("Customer name *").inputValue(), "Browser Test");
  for (const width of [320, 390, 768, 1360, 1440]) {
    await p.setViewportSize({ width, height: 844 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow " + width,
    );
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await button("Preview Invoice");
  await p.locator("canvas").first().waitFor();
  await button("Zoom in");
  await p.screenshot({ path: "/tmp/preview.png", fullPage: true });
  await button("Return to editing");
  const dl = p.waitForEvent("download");
  await button("Save & Download PDF");
  await p.getByText("Invoice Generated Successfully").waitFor();
  assert.match((await dl).suggestedFilename(), /^Shivalik-Jewellers-.*\.pdf$/);
  await button("View Recent Transactions");
  await p.getByText("Browser Test").waitFor();
  await button("View Invoice");
  await p.locator("canvas").first().waitFor();
  await button("Back");
  await button("Duplicate as New Invoice");
  assert.equal(await field("Customer name *").inputValue(), "Browser Test");
  await button("Clear Form");
  assert.equal(await field("Customer name *").inputValue(), "");
  assert.deepEqual(errors, []);
  console.log("Browser flow passed");
} finally {
  await browser.close();
}
