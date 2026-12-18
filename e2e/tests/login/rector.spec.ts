// Вход в систему — ректор попадает на «Бүгүн» руководства (очередь дел), а не на экран учителя.
import { expect, loginAs, test, tr } from "../../fixtures/app";

test.describe("login — rector", () => {
  test("AC-1: ректор входит и видит «Бүгүн» руководства с вкладкой «Мониторинг»", async ({ page }) => {
    await loginAs(page, "rector");
    await expect(page.getByRole("heading", { name: tr("rd.mtoday.title"), exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: tr("rd.nav.monitoring"), exact: true })).toBeVisible();
  });
});
