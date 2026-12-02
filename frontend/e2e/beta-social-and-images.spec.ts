import { expect, test } from "@playwright/test";
import path from "node:path";

test("public profiles expose only name and photo and recover from a missing avatar", async ({ page }) => {
    await page.route("**/api/backend/**", async route => {
        const endpoint = new URL(route.request().url()).pathname.replace("/api/backend", "");
        if (endpoint === "/users/2/identity") return route.fulfill({ json: { id: 2, display_name: "تارا نمایشی", avatar_url: "/uploads/avatars/missing.jpg" } });
        if (endpoint.includes("/uploads/avatars/")) return route.fulfill({ status: 404, body: "Missing avatar" });
        return route.fulfill({ status: endpoint === "/auth/refresh" ? 401 : 200, json: [] });
    });
    await page.goto("/users/2");
    await expect(page.getByRole("heading", { name: "تارا نمایشی", exact: true })).toBeVisible();
    const avatar = page.getByRole("img", { name: "عکس پروفایل", exact: true });
    await expect(avatar).toHaveAttribute("src", /image-unavailable\.svg/);
    await expect.poll(() => avatar.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    for (const label of ["شبکه", "رزومه", "خدمات", "درباره من", "ارسال پیام"]) await expect(page.getByText(label, { exact: true })).toHaveCount(0);
});

test("avatar confirmation stays visible and uploads after resizing a short viewport", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 480 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const user = { id: 1, profile: { display_name: "زبان‌آموز آزمایشی" } };
    await page.route("**/api/backend/**", route => {
        const endpoint = new URL(route.request().url()).pathname;
        if (endpoint.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "avatar-test-session" } });
        if (endpoint.endsWith("/users/me") || endpoint.endsWith("/users/me/avatar")) return route.fulfill({ json: user });
        if (endpoint.endsWith("/admin/me")) return route.fulfill({ json: { is_admin: false } });
        return route.fulfill({ json: [] });
    });
    await page.goto("/profile");
    const trigger = page.getByRole("button", { name: "تغییر عکس پروفایل" });
    await expect(trigger).toBeVisible();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), trigger.click()]);
    await chooser.setFiles(path.resolve("public/android-chrome-192x192.png"));

    const editor = page.getByRole("dialog", { name: "تنظیم عکس پروفایل" });
    const confirm = editor.getByRole("button", { name: "تأیید تصویر" });
    await expect(confirm).toBeEnabled();
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await editor.getByRole("slider", { name: "زوم تصویر" }).fill("1.5");
    await page.setViewportSize({ width: 740, height: 300 });
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await expect(editor.getByRole("slider")).toHaveValue("1.5");
    const [upload] = await Promise.all([
        page.waitForRequest(request => request.method() === "POST" && request.url().endsWith("/users/me/avatar")),
        confirm.click(),
    ]);
    expect(upload.headers()["content-type"]).toContain("multipart/form-data");
    expect(upload.postDataBuffer()?.includes(Buffer.from("android-chrome-192x192-adjusted.jpg"))).toBe(true);
    await expect(editor).toBeHidden();
});
