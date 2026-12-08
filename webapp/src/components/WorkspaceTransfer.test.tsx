import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import WorkspaceTransfer from "./WorkspaceTransfer";

const mockApi = vi.hoisted(() => vi.fn());
vi.mock("../lib/api", () => ({
  api: mockApi,
  errorText: (error: Error) => error.message,
  jsonOptions: (method: string, payload?: unknown) => ({ method, body: JSON.stringify(payload ?? {}) }),
}));

afterEach(() => { cleanup(); mockApi.mockReset(); });

it("恢复提交后台任务并展示真实文件数和字节数，不切换当前工作区", async () => {
  const queued = { id: "job_restore", kind: "workspace.restore", status: "queued", stage: "queued", created_at: "now" };
  mockApi.mockImplementation(async (path: string) => {
    if (path === "/api/v2/jobs") return { jobs: [] };
    if (path === "/api/workspace/restore") return queued;
    if (path === "/api/v2/jobs/job_restore") return {
      ...queued,
      status: "succeeded",
      stage: "succeeded",
      result: { path: "/Volumes/restored", note: "已恢复到新目录", files: 12, bytes: 34567 },
    };
    throw new Error(path);
  });
  render(<WorkspaceTransfer />);
  fireEvent.change(screen.getByLabelText("新的导出／恢复目录"), { target: { value: "/Volumes/restored" } });
  fireEvent.change(screen.getByLabelText("迁移包目录"), { target: { value: "/Volumes/package" } });
  fireEvent.click(screen.getByText("校验并恢复到新目录"));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith("/api/workspace/restore", {
    method: "POST",
    body: JSON.stringify({ destination: "/Volumes/restored", package: "/Volumes/package" }),
  }));
  expect(await screen.findByText("已恢复到新目录 · /Volumes/restored · 12 个文件 · 34567 字节")).toBeTruthy();
  expect(mockApi).not.toHaveBeenCalledWith("/api/workspace/select", expect.anything());
});

it("重新打开卡片会恢复迁移进度并可请求取消", async () => {
  let cancelled = false;
  const active = {
    id: "job_export",
    kind: "workspace.export",
    status: "running",
    stage: "正在复制并校验文件：2/4 个文件 · 100/400 字节",
    progress: 0.25,
    created_at: "now",
  };
  mockApi.mockImplementation(async (path: string) => {
    if (path === "/api/v2/jobs") return { jobs: [active] };
    if (path === "/api/v2/jobs/job_export") return cancelled ? { ...active, status: "cancelled", stage: "cancelled" } : active;
    if (path === "/api/v2/jobs/job_export/cancel") {
      cancelled = true;
      return { ...active, status: "cancel_requested" };
    }
    throw new Error(path);
  });
  render(<WorkspaceTransfer />);
  expect(await screen.findByText("正在复制并校验文件：2/4 个文件 · 100/400 字节 · 25%")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "取消迁移" }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith("/api/v2/jobs/job_export/cancel", { method: "POST", body: "{}" }));
  expect(await screen.findByText("任务已取消，未保存新的业务结果")).toBeTruthy();
});
