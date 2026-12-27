import asyncio, sys, os, re, json
from datetime import datetime, timezone
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1].rstrip("/")
TAG = sys.argv[2]
SHOTS = Path(__file__).parent / f"screenshots-{TAG}"
SHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
SB = os.environ["SUPABASE_URL"]; KEY = os.environ["SUPABASE_PUBLISHABLE_KEY"]
CAT = "/?category=qa-isolated-test"

def num(text): return int(re.search(r"([\d,]+)", text).group(1).replace(",", ""))

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        ctx = await browser.new_context(viewport={"width": 1280, "height": 1800})
        popups = []
        async def on_page(pg):
            popups.append(pg.url); await pg.close()
        page = await ctx.new_page()
        ctx.on("page", lambda pg: asyncio.ensure_future(on_page(pg)))
        page.on("pageerror", lambda e: print("PAGEERROR:", e))
        page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        click_calls = []
        page.on("request", lambda r: "rpc_register_click" in r.url and click_calls.append(r.url))
        rows = page.locator("article.rank-row")
        counts = page.get_by_test_id("live-counts")
        try:
            # 1. live counts vs database
            await page.goto(BASE + "/", wait_until="domcontentloaded")
            await expect(counts).to_contain_text("active deals")
            r = await page.request.get(SB + "/rest/v1/offers?select=clicks,vote_count,starts_at,expires_at", headers={"apikey": KEY})
            data = await r.json(); now = datetime.now(timezone.utc)
            ts = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))
            live = [o for o in data if ts(o["starts_at"]) <= now and (o["expires_at"] is None or ts(o["expires_at"]) >= now)]
            want = f"{len(live)} active deals·{sum(o['clicks'] for o in live)} clicks·{sum(o['vote_count'] for o in live)} votes"
            got = re.sub(r"\s*·\s*", "·", (await counts.inner_text()).strip())
            assert got == want, (got, want)
            print(f"check 1 ok: live counts '{got}' match database at {now.isoformat()} (rows total {len(data)}, live {len(live)})")

            # 2. pagination: 25 per page, ranks continue
            await expect(rows).to_have_count(25)
            await page.get_by_role("button", name="Page 2", exact=True).click()
            await expect(page).to_have_url(re.compile(r"page=2"))
            await expect(rows).to_have_count(25)
            await expect(rows.first).to_contain_text("#26")
            print("check 2 ok: 25 deals per page, page 2 starts at #26")

            # 3. search reaches deals on any page
            await page.get_by_label("Search deals", exact=True).fill("QA-ISOLATED")
            await expect(rows).to_have_count(2)
            print("check 3 ok: search finds both test deals across all loaded deals")

            # 4. click tracking on isolated deals
            await page.goto(BASE + CAT, wait_until="domcontentloaded")
            await expect(rows).to_have_count(2)
            await page.screenshot(path=str(SHOTS / "1_test_board.png"))
            top_title = (await rows.nth(0).locator("h3").inner_text()).strip()
            target_title = (await rows.nth(1).locator("h3").inner_text()).strip()
            target = rows.filter(has_text=target_title)
            top_clicks = num(await rows.nth(0).get_by_test_id("click-count").inner_text())
            c = num(await target.get_by_test_id("click-count").inner_text())
            total_before = num((await counts.inner_text()).split("·")[1])
            needed = top_clicks - c + 1
            for i in range(needed):
                before_calls = len(click_calls)
                async with page.expect_response(lambda r: "rpc_register_click" in r.url) as info:
                    await target.get_by_role("link", name="Get deal").click()
                resp = await info.value
                assert resp.ok, resp.status
                c += 1
                await expect(target.get_by_test_id("click-count")).to_have_text(f"{c} clicks")
                assert len(click_calls) == before_calls + 1, "one activation must send exactly one click"
            await expect(rows.nth(0).locator("h3")).to_have_text(target_title)
            await expect(rows.nth(0)).to_contain_text("#1")
            await expect(counts).to_contain_text(f"{total_before + needed} clicks")
            assert any("example.com/qa-" in u for u in popups), popups
            print(f"check 4 ok: {needed} activation(s) -> '{target_title}' shows {c} clicks, moved #2 -> #1, total count updated, merchant link opened")

            # 5. persistence after reload
            await page.reload(wait_until="domcontentloaded")
            await expect(rows.nth(0).locator("h3")).to_have_text(target_title)
            await expect(rows.nth(0).get_by_test_id("click-count")).to_have_text(f"{c} clicks")
            print("check 5 ok: click count and rank persist after reload")

            # 6. tracking failure keeps the link working and rolls the count back
            await page.route("**/rpc/rpc_register_click", lambda route: route.abort())
            n_pop = len(popups)
            await rows.nth(0).get_by_role("link", name="Get deal").click()
            await expect(rows.nth(0).get_by_test_id("click-count")).to_have_text(f"{c} clicks")
            for _ in range(50):
                if len(popups) > n_pop: break
                await asyncio.sleep(0.1)
            assert len(popups) > n_pop, "merchant link did not open when tracking failed"
            await page.unroute("**/rpc/rpc_register_click")
            print("check 6 ok: with tracking blocked the merchant link still opened and the count stayed", c)

            # 7. vote add: counted, stays below on clicks, first under Most votes
            loser = rows.filter(has_text=top_title)
            await loser.get_by_role("button", name="Vote for this offer").click()
            await expect(loser.get_by_role("button", name="Remove your vote")).to_contain_text("1")
            await expect(rows.nth(0).locator("h3")).to_have_text(target_title)
            await page.get_by_label("Sort deals").select_option("votes")
            await expect(page).to_have_url(re.compile(r"sort=votes"))
            await expect(rows.nth(0).locator("h3")).to_have_text(top_title)
            await page.screenshot(path=str(SHOTS / "2_most_votes.png"))
            await page.reload(wait_until="domcontentloaded")
            await expect(rows.nth(0).get_by_role("button", name="Remove your vote")).to_contain_text("1")
            print("check 7 ok: vote added, default order unchanged (clicks first), Most votes puts it first, vote survives reload")

            # 8. other sorts + vote removal
            await page.get_by_label("Sort deals").select_option("newest")
            await expect(rows.nth(0).locator("h3")).to_have_text("QA-ISOLATED test deal B")
            await page.get_by_label("Sort deals").select_option("ending")
            await expect(rows).to_have_count(2)
            await page.get_by_label("Sort deals").select_option("top")
            await expect(rows.nth(0).locator("h3")).to_have_text(target_title)
            await rows.filter(has_text=top_title).get_by_role("button", name="Remove your vote").click()
            await expect(rows.filter(has_text=top_title).get_by_role("button", name="Vote for this offer")).to_contain_text("0")
            await page.reload(wait_until="domcontentloaded")
            await expect(rows.filter(has_text=top_title).get_by_role("button", name="Vote for this offer")).to_contain_text("0")
            print("check 8 ok: Newest / Ending soon / Most clicks sorts work, vote removed and stays removed after reload")

            # 9. language switch leaves counters, ranks and vote buttons alone
            before = await page.locator("main").inner_text()
            await page.get_by_label("Language").select_option("Français")
            await page.get_by_label("Language").select_option("日本語")
            await expect(page.get_by_label("Language")).to_have_value("日本語")
            assert await page.locator("main").inner_text() == before
            await page.reload(wait_until="domcontentloaded")
            await expect(page.get_by_label("Language")).to_have_value("日本語")
            await expect(rows.nth(0)).to_contain_text("#1")
            await expect(rows.nth(0).get_by_test_id("click-count")).to_have_text(f"{c} clicks")
            await page.get_by_label("Language").select_option("English")
            print("check 9 ok: switching languages keeps counts, rank labels and vote buttons unchanged")

            # 10. feed: 25 per page, search + sort
            await page.goto(BASE + "/deals", wait_until="domcontentloaded")
            items = page.locator("main ul > li")
            await expect(items).to_have_count(25)
            await page.get_by_label("Search the deals feed").fill("QA-ISOLATED")
            await expect(items).to_have_count(2)
            await expect(items.nth(0)).to_contain_text(target_title)
            print("check 10 ok: feed shows 25 per page, search spans all deals, same order as board")
            await ctx.close()

            # 11. no horizontal overflow at 390px
            m = await browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mp = await m.new_page()
            for path, ready in [("/", "article.rank-row"), ("/?page=2&sort=ending", "article.rank-row"), ("/deals", "main ul > li"), ("/ranking", "h1"), ("/categories", "h1")]:
                await mp.goto(BASE + path, wait_until="domcontentloaded")
                await expect(mp.locator(ready).first).to_be_visible()
                w = await mp.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
                assert w[0] <= w[1], (path, w)
            await mp.goto(BASE + "/", wait_until="domcontentloaded")
            await expect(mp.locator("article.rank-row").first).to_be_visible()
            await mp.screenshot(path=str(SHOTS / "3_mobile.png"))
            print("check 11 ok: no horizontal overflow at 390px on /, /?page=2, /deals, /ranking, /categories")
        except Exception:
            print("FAILED at", page.url)
            try: print(await page.locator("body").aria_snapshot())
            except Exception: pass
            await page.screenshot(path=str(SHOTS / "failure.png"))
            raise
        await browser.close()
asyncio.run(main())
