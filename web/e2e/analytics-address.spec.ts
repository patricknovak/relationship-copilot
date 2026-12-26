import { expect, test, type Page } from "@playwright/test";

/**
 * What Google Analytics is told about a page's address. Google's hosts are
 * answered here, never on the network. The stand-in tag does what the real one
 * does with an address: takes the last one it was given (or reads the address
 * bar if it was given none), reports the page before, hears about moves within
 * the site by wrapping history, reports where a form goes, and stays quiet
 * while the property's own off switch is set.
 */
const STAND_IN_TAG = `(function(){
  var off='ga-disable-G-3HE7V5FTSR';
  function send(name, extra){
    if(window[off]) return;
    var given={};
    (window.dataLayer||[]).forEach(function(e){ if(e&&e[0]==='set') Object.assign(given,e[1]); });
    var q=new URLSearchParams(Object.assign({en:name, dl:given.page_location||location.href, dr:given.page_referrer||document.referrer}, extra||{}));
    new Image().src='https://www.google-analytics.com/g/collect?'+q;
  }
  ['pushState','replaceState'].forEach(function(m){
    var was=history[m];
    history[m]=function(){ var before=location.href; was.apply(history,arguments); if(location.href!==before) send('page_view'); };
  });
  addEventListener('popstate',function(){ send('page_view'); });
  document.addEventListener('focusin',function(e){ var f=e.target.form; if(f) send('form_start',{'ep.form_destination':f.action}); });
  send('page_view');
})();`;

const ID = "3f2b8c1e-9d47-4a6b-8e15-0c7d2f9a4b61";
const CODE = "K7WQ2MXR9TPA";

async function withTag(page: Page): Promise<URLSearchParams[]> {
  const hits: URLSearchParams[] = [];
  await page.addInitScript(() => localStorage.setItem("rc-analytics-consent", "granted"));
  await page.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/i, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/collect")) {
      hits.push(url.searchParams);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ contentType: "application/javascript", body: STAND_IN_TAG });
  });
  return hits;
}

const path = (address: string | null) => (address ? address.replace(/^https?:\/\/[^/]+/, "") : address);
const everything = (hits: URLSearchParams[]) => hits.map((h) => decodeURIComponent(h.toString())).join("\n");

test.describe("Page addresses given to analytics", () => {
  test("sign-in reports its path and campaign tags, whatever it leads on to", async ({ page }) => {
    const hits = await withTag(page);
    await page.goto(`/login?next=/invite/${CODE}&utm_source=sak&gclid=a1`);
    await expect.poll(() => hits.length).toBe(1);
    expect(path(hits[0]!.get("dl"))).toBe("/login?utm_source=sak&gclid=a1");

    // The sign-in form reports where it goes, too.
    const email = page.locator("#login-email");
    if (!(await email.isVisible())) await page.getByRole("button", { name: /email/i }).first().click();
    await email.focus();
    await expect.poll(() => hits.some((h) => h.get("en") === "form_start")).toBe(true);
    expect(everything(hits)).not.toMatch(new RegExp(`${CODE}|next=`));
    // And the page itself still knows where to go next.
    expect(page.url()).toContain(`next=/invite/${CODE}`);
  });

  test("a redirect to sign-in, and the page before, are reported without ids", async ({ page }) => {
    const hits = await withTag(page);
    await page.goto(`/connections/${ID}/prompts/${ID}`);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=.*${ID}`));
    await expect.poll(() => hits.length).toBe(1);
    expect(path(hits[0]!.get("dl"))).toBe("/login");

    await page.goto("/login", { referer: new URL(`/invite/${CODE}`, page.url()).href });
    await expect.poll(() => hits.length).toBe(2);
    expect(path(hits[1]!.get("dr"))).toBe("/invite/[id]");
    expect(everything(hits)).not.toMatch(new RegExp(`${CODE}|${ID}|next=`));
  });

  test("moves within the site are tidy, and nothing is sent from inside the app", async ({ page }) => {
    const hits = await withTag(page);
    await page.goto("/questions/mentors");
    await expect.poll(() => hits.length).toBe(1);
    await page.getByRole("link", { name: "Start a connection" }).first().click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await expect.poll(() => hits.length).toBe(2);
    expect(path(hits[1]!.get("dl"))).toBe("/login");

    await page.evaluate((id) => history.pushState(null, "", `/connections/${id}`), ID);
    await page.waitForTimeout(300);
    expect(hits).toHaveLength(2);

    await page.evaluate(() => history.pushState(null, "", "/pricing?error=x"));
    await expect.poll(() => hits.length).toBe(3);
    expect(path(hits[2]!.get("dl"))).toBe("/pricing");
    expect(everything(hits)).not.toMatch(new RegExp(`${ID}|next=`));
  });
});
