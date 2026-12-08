import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ArticleImageTools from "./ArticleImageTools";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/api")>(), api: mocks.api }));

afterEach(cleanup);
beforeEach(() => { mocks.api.mockReset(); });

describe("ArticleImageTools job progress", () => {
  it("shows the persisted generation stage and adopts only the returned asset", async () => {
    const onSelect = vi.fn();
    mocks.api.mockImplementation((path: string) => {
      if (path === "/api/articles/images/generate") return Promise.resolve({ id: "image-job", status: "queued", stage: "queued" });
      if (path === "/api/v2/jobs/image-job") return Promise.resolve({ id: "image-job", status: "running", stage: "image_generate", progress: 0.1 });
      return Promise.reject(new Error("unexpected request"));
    });
    render(<ArticleImageTools method="AI 生图" prompt="真实流程插画" onSelect={onSelect} disabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: "生成图片" }));
    expect(await screen.findByText(/正在生成原创 SVG 矢量插画/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();

    mocks.api.mockImplementation((path: string) => path === "/api/v2/jobs/image-job"
      ? Promise.resolve({ id: "image-job", status: "succeeded", stage: "succeeded", result: { asset_id: "asset-real" } })
      : Promise.reject(new Error("unexpected request")));
    fireEvent.click(screen.getByRole("button", { name: "刷新任务状态" }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("asset-real"));
    expect(screen.getByText(/图片已保存到本地素材库/)).toBeInTheDocument();
  });

  it("keeps polling after a temporary status-read failure", async () => {
    let reads = 0;
    mocks.api.mockImplementation((path: string) => {
      if (path === "/api/articles/images/generate") return Promise.resolve({ id: "image-job", status: "queued" });
      reads += 1;
      return reads === 1 ? Promise.reject(new Error("暂时断线")) : Promise.resolve({ id: "image-job", status: "running", stage: "kimi_image_render" });
    });
    render(<ArticleImageTools method="AI 生图" prompt="真实流程插画" onSelect={vi.fn()} disabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: "生成图片" }));
    expect(await screen.findByText(/暂时无法读取任务状态/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "刷新任务状态" }));
    expect(await screen.findByText(/正在把 SVG 渲染为 PNG/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "生图任务执行中…" })).toBeDisabled();
  });
});
