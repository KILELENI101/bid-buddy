import asyncio
from playwright.async_api import async_playwright, expect
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  page=await b.new_page(viewport={'width':1280,'height':1800})
  held=asyncio.Event()
  async def fail(r):
   await held.wait()
   await r.fulfill(status=500, content_type='application/json',body='{"message":"isolated test failure"}')
  await page.route('**/rest/v1/offers?*',fail)
  try:
   await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
   await expect(page.get_by_test_id('live-counts')).to_contain_text('Loading live counts…')
   print('Loading indicator verified, no false zero counts')
   held.set()
   await expect(page.get_by_test_id('live-counts')).to_contain_text("Couldn't load live counts.")
   await page.unroute('**/rest/v1/offers?*')
   await page.get_by_test_id('live-counts').get_by_role('button',name='Retry',exact=True).click()
   await expect(page.get_by_test_id('live-counts')).to_contain_text('active deals')
   print('Failed fetch shows Retry; Retry recovers actual live counts')
  except Exception:
   print(await page.locator('body').aria_snapshot()); raise
  await b.close()
asyncio.run(main())
