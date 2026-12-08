import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DownloadProbeModal from "./DownloadProbeModal";
import type { Job, TopicItem } from "@/lib/types";

afterEach(cleanup);

const item = { id: "research-xhs", title: "真实作品", platform: "xiaohongshu" } as TopicItem;
const baseJob = { id: "job-probe", kind: "research.probe", aggregate_id: item.id, status: "succeeded", result: { media_kind: "video", title: "真实作品", formats: [{ id: "current", label: "1080P 高清", width: 1080, height: 1920 }] }, error: {} } as unknown as Job;

describe("DownloadProbeModal", () => {
  it("shows a terminal probe failure instead of waiting forever", () => {
    render(<DownloadProbeModal item={item} jobs={[{ ...baseJob, status: "failed", result: {}, error: { code: "XHS_PROBE_FAILED", message: "真实探测失败" } } as Job]} busy={false} onChoose={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("真实探测失败")).toBeInTheDocument();
    expect(screen.queryByText(/正在通过 Kimi CLI/)).not.toBeInTheDocument();
  });

  it("lets the user choose compatibility mode after real probe results", () => {
    const onChoose = vi.fn();
    render(<DownloadProbeModal item={item} jobs={[baseJob]} busy={false} onChoose={onChoose} onClose={vi.fn()} />);
    expect(screen.getByText("1080P 高清")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "兼容优先" }));
    expect(onChoose).toHaveBeenCalledWith("compat");
  });

  it("shows the real probe stage without inventing a percentage", () => {
    render(<DownloadProbeModal item={item} jobs={[{ ...baseJob, status: "running", stage: "kimi_xiaohongshu_probe", progress: 0.08, result: null } as Job]} busy={false} onChoose={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/Kimi 正在探测素材与档位/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("keeps the real download result visible after mode selection", () => {
    const download = { id: "job-download", kind: "research.analyze", aggregate_id: item.id, status: "succeeded", stage: "succeeded", result: { status: "downloaded", local_path: "/tmp/real.mp4", bytes: 2048, duration_seconds: 3.5 }, error: {} } as unknown as Job;
    render(<DownloadProbeModal item={item} jobs={[download, baseJob]} busy={false} onChoose={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("素材已下载并保存")).toBeInTheDocument();
    expect(screen.getByText("/tmp/real.mp4")).toBeInTheDocument();
    expect(screen.getByText(/2048 字节/)).toBeInTheDocument();
    expect(screen.getByText(/3.5 秒/)).toBeInTheDocument();
  });

  it("shows submission errors instead of waiting for a job that was never created", () => {
    render(<DownloadProbeModal item={item} jobs={[]} busy={false} error="网络连接失败" onChoose={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("网络连接失败")).toBeInTheDocument();
    expect(screen.queryByText(/正在通过 Kimi CLI/)).not.toBeInTheDocument();
  });
});
